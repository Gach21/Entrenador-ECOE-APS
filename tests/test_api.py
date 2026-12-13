from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.llm import OpenAICompatibleClient
from app.main import create_app

ROOT = Path(__file__).resolve().parents[1]


class FakeLLM:
    async def patient_reply(self, case, transcript, student_message):
        return "Entiendo. " + case["patient"]["opening"]

    async def evaluate(self, case, transcript, diagnosis, management):
        raw = {
            "overall_feedback": "Evaluación de prueba",
            "checklist": [
                {"id": item["id"], "status": "logrado", "evidence": "Evidencia de prueba"}
                for item in case["expected"]["checklist"]
            ],
            "strengths": ["Prueba"],
        }
        return OpenAICompatibleClient._normalize_evaluation(raw, case)


class FakeTTS:
    available = True

    async def synthesize(self, text, voice):
        return b"fake-mp3"


@pytest.fixture()
def client(tmp_path):
    application = create_app(
        db_path=tmp_path / "test.db",
        llm_client=FakeLLM(),
        tts_service=FakeTTS(),
    )
    with TestClient(application) as test_client:
        yield test_client


def configure(client):
    response = client.post("/api/config", json={
        "api_key": "test-key",
        "base_url": "https://api.openai.com/v1",
        "model": "test-model",
    })
    assert response.status_code == 200


def test_status_and_cases(client):
    status = client.get("/api/status")
    assert status.status_code == 200
    assert status.json()["case_count"] == 48
    assert status.json()["variant_count"] == 96
    assert "api_key" not in status.json()
    cases = client.get("/api/cases").json()
    assert len(cases) == 48


def test_complete_session_flow(client):
    configure(client)
    case = client.get("/api/cases").json()[0]
    start = client.post("/api/sessions", json={
        "case_id": case["id"],
        "variant_id": case["variants"][0]["id"],
        "mode": "practice",
    })
    assert start.status_code == 201
    session = start.json()
    assert "confidential" not in session["case"]
    assert "expected" not in session["case"]
    message = client.post(
        f"/api/sessions/{session['id']}/messages",
        json={"text": "¿Cuál es el motivo de consulta?"},
    )
    assert message.status_code == 200
    assert message.json()["reply"]
    finish = client.post(
        f"/api/sessions/{session['id']}/finish",
        json={"diagnosis": "Hipótesis", "management": "Plan"},
    )
    assert finish.status_code == 200
    assert finish.json()["score"]["percentage"] == 100
    detail = client.get(f"/api/sessions/{session['id']}")
    assert detail.status_code == 200
    assert detail.json()["feedback"]["score"]["percentage"] == 100
    history = client.get("/api/sessions").json()
    assert history[0]["score_percentage"] == 100


def test_list_models_allows_empty_model(client, monkeypatch):
    async def fake_list_models(self):
        return ["model-a", "model-b"]

    monkeypatch.setattr(OpenAICompatibleClient, "list_models", fake_list_models)
    response = client.post(
        "/api/config/models",
        json={"api_key": "test-key", "base_url": "https://api.openai.com/v1", "model": ""},
    )
    assert response.status_code == 200
    assert response.json()["ok"] is True
    assert response.json()["models"] == ["model-a", "model-b"]


def test_shared_daily_limit_and_user_api_bypass(client):
    configure(client)
    case_id = client.get("/api/cases").json()[0]["id"]
    headers_a = {"X-Client-Id": "alumno-a"}
    headers_b = {"X-Client-Id": "alumno-b"}

    for idx in range(5):
        res = client.post("/api/sessions", json={"case_id": case_id}, headers=headers_a)
        assert res.status_code == 201, idx

    status_a = client.get("/api/status", headers=headers_a).json()
    assert status_a["shared_used_today"] == 5
    assert status_a["shared_remaining_today"] == 0

    blocked = client.post("/api/sessions", json={"case_id": case_id}, headers=headers_a)
    assert blocked.status_code == 429

    # Otro compañero sigue teniendo su propia cuota de 5 casos y no ve el historial de A
    other = client.post("/api/sessions", json={"case_id": case_id}, headers=headers_b)
    assert other.status_code == 201
    assert len(client.get("/api/sessions", headers=headers_b).json()) == 1
    assert len(client.get("/api/sessions", headers=headers_a).json()) == 5

    # El alumno A con su propia clave puede continuar sin límite compartido
    user_headers = {
        **headers_a,
        "X-User-Api-Key": "personal-key",
        "X-User-Base-Url": "https://generativelanguage.googleapis.com/v1beta/openai",
        "X-User-Model": "gemini-2.5-flash",
    }
    extra = client.post("/api/sessions", json={"case_id": case_id}, headers=user_headers)
    assert extra.status_code == 201
    status_user = client.get("/api/status", headers=user_headers).json()
    assert status_user["using_user_api"] is True


def test_ai_wait_time_is_tracked_on_messages(client, monkeypatch):
    import asyncio

    configure(client)
    case_id = client.get("/api/cases").json()[0]["id"]
    session = client.post("/api/sessions", json={"case_id": case_id}).json()

    async def slow_reply(case, transcript, student_message):
        await asyncio.sleep(0.05)
        return "Respuesta lenta."

    monkeypatch.setattr(client.app.state.llm, "patient_reply", slow_reply)
    res = client.post(f"/api/sessions/{session['id']}/messages", json={"text": "Hola"})
    assert res.status_code == 200
    stored = client.app.state.sessions.get(session["id"])
    assert stored["ai_wait_ms"] >= 40


def test_stats_endpoints_require_token_and_report_counts(client, monkeypatch):
    monkeypatch.delenv("ECOE_STATS_TOKEN", raising=False)
    assert client.get("/api/stats").status_code == 503

    monkeypatch.setenv("ECOE_STATS_TOKEN", "secreto-123")
    assert client.get("/api/stats?token=malo").status_code == 403

    configure(client)
    case_id = client.get("/api/cases").json()[0]["id"]
    client.post("/api/sessions", json={"case_id": case_id}, headers={"X-Client-Id": "u1"})
    client.post("/api/sessions", json={"case_id": case_id}, headers={"X-Client-Id": "u2"})

    stats = client.get("/api/stats?token=secreto-123")
    assert stats.status_code == 200
    payload = stats.json()
    assert payload["unique_clients_today"] == 2
    assert payload["sessions_today"] == 2
    assert payload["active_last_15m"] == 2

    html_res = client.get("/stats?token=secreto-123")
    assert html_res.status_code == 200
    assert "Uso de ECOE APS" in html_res.text


def test_conversation_requires_api(client):
    case = client.get("/api/cases").json()[0]
    session = client.post("/api/sessions", json={"case_id": case["id"]}).json()
    response = client.post(
        f"/api/sessions/{session['id']}/messages",
        json={"text": "Hola"},
    )
    assert response.status_code == 503


def test_tts_endpoint(client):
    response = client.post("/api/tts", json={
        "text": "Hola, ¿cómo se siente?",
        "voice": "es-CL-CatalinaNeural",
    })
    assert response.status_code == 200
    assert response.content == b"fake-mp3"
    assert response.headers["content-type"] == "audio/mpeg"
