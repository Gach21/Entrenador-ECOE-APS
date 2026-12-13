from __future__ import annotations

from datetime import datetime
from pathlib import Path
import time
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles

from .cases import CaseRepository
from .config import RuntimeConfig, clean_base_url
from .llm import LLMError, OpenAICompatibleClient
from .models import (
    ApiConfigRequest,
    ApiModelsRequest,
    FinishSessionRequest,
    MessageRequest,
    StartSessionRequest,
    TtsRequest,
)
from .sessions import SessionStore
from .tts import EdgeTtsService

PROJECT_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(PROJECT_ROOT / ".env")


def create_app(
    *,
    cases_dir: Path | None = None,
    db_path: Path | None = None,
    llm_client: Any | None = None,
    tts_service: Any | None = None,
) -> FastAPI:
    application = FastAPI(title="ECOE APS", version="1.0.0")
    config = RuntimeConfig.from_env()
    repository = CaseRepository(
        cases_dir or PROJECT_ROOT / "data" / "cases",
        PROJECT_ROOT / "data" / "case_schema.json",
    )
    application.state.config = config
    application.state.repository = repository
    application.state.sessions = SessionStore(db_path or PROJECT_ROOT / "data" / "ecoe.db")
    application.state.llm = llm_client or OpenAICompatibleClient(config)
    application.state.tts = tts_service or EdgeTtsService()

    def client_id_from(request: Request) -> str:
        return (request.headers.get("x-client-id") or "").strip()[:100]

    def user_config_from(request: Request) -> RuntimeConfig | None:
        api_key = (request.headers.get("x-user-api-key") or "").strip()
        base_url = (request.headers.get("x-user-base-url") or "").strip()
        model = (request.headers.get("x-user-model") or "").strip()
        if not (api_key and base_url and model):
            return None
        return RuntimeConfig(
            api_key=api_key,
            base_url=clean_base_url(base_url),
            model=model,
            daily_shared_limit=config.daily_shared_limit,
        )

    def status_payload(request: Request | None = None) -> dict[str, Any]:
        cid = client_id_from(request) if request else ""
        user_cfg = user_config_from(request) if request else None
        used_today = application.state.sessions.shared_used_today(cid)
        remaining_today = max(0, config.daily_shared_limit - used_today)
        base = config.public()
        if user_cfg and user_cfg.api_configured:
            base["api_configured"] = True
            base["base_url"] = user_cfg.base_url
            base["model"] = user_cfg.model
            base["using_user_api"] = True
        else:
            base["using_user_api"] = False
        return {
            **base,
            "shared_used_today": used_today,
            "shared_remaining_today": remaining_today,
            "tts_available": application.state.tts.available,
            "case_count": len(repository.cases),
            "variant_count": repository.variant_count,
        }

    def get_session(session_id: str, client_id: str = "") -> dict[str, Any]:
        try:
            session = application.state.sessions.get(session_id)
        except KeyError as error:
            raise HTTPException(status_code=404, detail=str(error)) from error
        if session["client_id"] and session["client_id"] != client_id:
            raise HTTPException(status_code=404, detail="Sesión no encontrada")
        return session

    def require_api(effective_config: RuntimeConfig | None = None) -> None:
        target = effective_config or config
        if not target.api_configured:
            raise HTTPException(
                status_code=503,
                detail="Configura la URL, el modelo y la clave API para usar esta función.",
            )

    def llm_for(request: Request) -> tuple[Any, RuntimeConfig]:
        user_cfg = user_config_from(request)
        if user_cfg and user_cfg.api_configured:
            client = llm_client if llm_client is not None else OpenAICompatibleClient(user_cfg)
            return client, user_cfg
        return application.state.llm, config

    def candidate_config(payload: ApiConfigRequest | ApiModelsRequest) -> RuntimeConfig:
        return RuntimeConfig(
            api_key=str(payload.api_key).strip(),
            base_url=clean_base_url(str(payload.base_url)),
            model=payload.model.strip(),
        )

    @application.get("/api/status")
    async def status(request: Request) -> dict[str, Any]:
        return status_payload(request)

    @application.post("/api/config")
    async def configure(payload: ApiConfigRequest, request: Request) -> dict[str, Any]:
        config.update(str(payload.api_key), str(payload.base_url), payload.model)
        return status_payload(request)

    @application.post("/api/config/test")
    async def test_configuration(payload: ApiConfigRequest) -> dict[str, Any]:
        return await OpenAICompatibleClient(candidate_config(payload), timeout=25.0).probe()

    @application.post("/api/config/models")
    async def configuration_models(payload: ApiModelsRequest) -> dict[str, Any]:
        client = OpenAICompatibleClient(candidate_config(payload), timeout=25.0)
        try:
            models = await client.list_models()
        except LLMError as error:
            return {
                "ok": False,
                "models": [],
                "status": error.status,
                "message": str(error),
            }
        return {
            "ok": True,
            "models": models,
            "status": 200,
            "message": f"{len(models)} modelo(s) disponibles en el proveedor.",
        }

    @application.get("/api/cases")
    async def list_cases() -> list[dict[str, Any]]:
        return repository.list_cases()

    @application.get("/api/sessions")
    async def recent_sessions(request: Request) -> list[dict[str, Any]]:
        return application.state.sessions.recent(repository, client_id=client_id_from(request))

    @application.get("/api/sessions/{session_id}")
    async def session_detail(session_id: str, request: Request) -> dict[str, Any]:
        session = get_session(session_id, client_id_from(request))
        try:
            case, _ = repository.resolve(session["case_id"], session["variant_id"])
        except KeyError as error:
            raise HTTPException(status_code=404, detail=str(error)) from error
        return {
            "id": session["id"],
            "case": repository.public_session_case(case),
            "variant_id": session["variant_id"],
            "mode": session["mode"],
            "started_at": session["started_at"],
            "ended_at": session["ended_at"],
            "transcript": session["transcript"],
            "diagnosis": session["diagnosis"],
            "management": session["management"],
            "feedback": session["feedback"],
        }

    @application.post("/api/sessions", status_code=201)
    async def start_session(payload: StartSessionRequest, request: Request) -> dict[str, Any]:
        cid = client_id_from(request)
        user_cfg = user_config_from(request)
        using_user_api = bool(user_cfg and user_cfg.api_configured)
        if not using_user_api and config.api_configured:
            used_today = application.state.sessions.shared_used_today(cid)
            if used_today >= config.daily_shared_limit:
                raise HTTPException(
                    status_code=429,
                    detail=(
                        f"Ya usaste tus {config.daily_shared_limit} casos diarios con la API compartida. "
                        "Ingresa tu propia clave API gratuita en Configurar API para seguir practicando hoy."
                    ),
                )
        try:
            case, variant_id = repository.resolve(payload.case_id, payload.variant_id)
        except KeyError as error:
            raise HTTPException(status_code=404, detail=str(error)) from error
        session = application.state.sessions.create(
            case["id"],
            variant_id,
            payload.mode,
            case["patient"]["opening"],
            client_id=cid,
            used_shared_api=not using_user_api,
        )
        return {
            "id": session["id"],
            "case": repository.public_session_case(case),
            "variant_id": variant_id,
            "mode": session["mode"],
            "started_at": session["started_at"],
            "opening": session["transcript"][0],
        }

    @application.post("/api/sessions/{session_id}/messages")
    async def send_message(session_id: str, payload: MessageRequest, request: Request) -> dict[str, Any]:
        session = get_session(session_id, client_id_from(request))
        if session["ended_at"]:
            raise HTTPException(status_code=409, detail="La estación ya fue finalizada")
        case, _ = repository.resolve(session["case_id"], session["variant_id"])
        started = datetime.fromisoformat(session["started_at"])
        elapsed = max(
            0,
            int(
                (datetime.now(started.tzinfo) - started).total_seconds()
                - (session.get("ai_wait_ms", 0) / 1000.0)
            ),
        )
        if session["mode"] == "exam" and elapsed >= case["duration_minutes"] * 60:
            raise HTTPException(status_code=409, detail="El tiempo de la estación ha finalizado")
        client, effective_config = llm_for(request)
        require_api(effective_config)
        student_text = payload.text.strip()
        llm_started = time.perf_counter()
        try:
            reply = await client.patient_reply(
                case, session["transcript"], student_text
            )
        except LLMError as error:
            raise HTTPException(status_code=502, detail=str(error)) from error
        llm_ms = max(0, int((time.perf_counter() - llm_started) * 1000))
        application.state.sessions.append_exchange(
            session_id, student_text, reply, ai_wait_ms=llm_ms
        )
        return {"reply": reply, "elapsed_seconds": elapsed}

    @application.post("/api/sessions/{session_id}/finish")
    async def finish_session(session_id: str, payload: FinishSessionRequest, request: Request) -> dict[str, Any]:
        session = get_session(session_id, client_id_from(request))
        if session["feedback"]:
            return session["feedback"]
        client, effective_config = llm_for(request)
        require_api(effective_config)
        case, _ = repository.resolve(session["case_id"], session["variant_id"])
        try:
            feedback = await client.evaluate(
                case,
                session["transcript"],
                payload.diagnosis.strip(),
                payload.management.strip(),
            )
        except LLMError as error:
            raise HTTPException(status_code=502, detail=str(error)) from error
        application.state.sessions.finish(
            session_id,
            payload.diagnosis.strip(),
            payload.management.strip(),
            feedback,
        )
        return feedback

    @application.post("/api/tts")
    async def synthesize(payload: TtsRequest) -> Response:
        try:
            audio = await application.state.tts.synthesize(payload.text.strip(), payload.voice)
        except Exception as error:
            raise HTTPException(status_code=502, detail=f"No fue posible generar la voz: {error}") from error
        return Response(content=audio, media_type="audio/mpeg")

    static_dir = PROJECT_ROOT / "static"
    application.mount("/", StaticFiles(directory=static_dir, html=True), name="static")
    return application


app = create_app()
