"""Utilidades para mantener el banco ECOE; los JSON generados son la fuente de la app."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]


def source(title: str, file: str, locator: str) -> dict[str, str]:
    return {"title": title, "file": file, "locator": locator}


def history(current: str, associated: str, past: str, medications: str, social: str, function: str, red_flags: str) -> dict[str, str]:
    return {
        "current_illness": current,
        "associated_symptoms": associated,
        "past_history": past,
        "medications_allergies": medications,
        "family_social": social,
        "function": function,
        "red_flags": red_flags,
    }


def exam(*pairs: tuple[str, str]) -> list[dict[str, str]]:
    return [{"maneuver": maneuver, "findings": findings} for maneuver, findings in pairs]


def items(*values: tuple) -> list[dict[str, Any]]:
    result = []
    for value in values:
        item_id, domain, text, points, *critical = value
        result.append({
            "id": item_id,
            "domain": domain,
            "item": text,
            "points": points,
            "critical": bool(critical and critical[0]),
        })
    return result


def model(
    summary: str,
    *,
    studies: list[str] | None = None,
    treatment: list[str] | None = None,
    education: list[str] | None = None,
    follow_up: list[str] | None = None,
    referral: list[str] | None = None,
) -> dict[str, Any]:
    return {
        "summary": summary,
        "studies": studies or [],
        "treatment": treatment or [],
        "education": education or [],
        "follow_up": follow_up or [],
        "referral": referral or [],
    }


def variant(
    variant_id: str,
    label: str,
    *,
    name: str,
    age: int,
    gender: str,
    occupation: str,
    voice: str,
    interviewee: str,
    attitude: str,
    opening: str,
    context: str,
    history: dict[str, Any],
    communication: str,
    patient_knowledge: str | None = None,
    physical_exam: list[dict[str, str]] | None = None,
    expected: dict[str, Any] | None = None,
) -> dict[str, Any]:
    confidential: dict[str, Any] = {"history": history, "communication": communication}
    if patient_knowledge is not None:
        confidential["patient_knowledge"] = patient_knowledge
    if physical_exam is not None:
        confidential["physical_exam"] = physical_exam
    overrides: dict[str, Any] = {
        "patient": {
            "name": name,
            "age": age,
            "gender": gender,
            "occupation": occupation,
            "voice": voice,
            "interviewee": interviewee,
            "attitude": attitude,
            "opening": opening,
        },
        "public": {"context": context},
        "confidential": confidential,
    }
    if expected is not None:
        overrides["expected"] = expected
    return {"id": variant_id, "label": label, "overrides": overrides}


def case(
    case_id: str,
    title: str,
    topic: str,
    subtopic: str,
    *,
    difficulty: str = "Intermedio",
    duration: int = 10,
    tags: list[str],
    setting: str,
    summary: str,
    sources: list[dict[str, str]],
    interviewee: str,
    tasks: list[str],
    history: dict[str, Any],
    physical_exam: list[dict[str, str]],
    communication: str,
    patient_knowledge: str,
    diagnosis: str,
    differentials: list[str],
    checklist: list[dict[str, Any]],
    model_answer: dict[str, Any],
    teaching_points: list[str],
    variants: list[dict[str, Any]],
) -> dict[str, Any]:
    return {
        "id": case_id,
        "title": title,
        "topic": topic,
        "subtopic": subtopic,
        "difficulty": difficulty,
        "duration_minutes": duration,
        "tags": tags,
        "setting": setting,
        "summary": summary,
        "sources": sources,
        "patient": {
            "name": "Paciente de plantilla",
            "age": 0,
            "gender": "Según variante",
            "occupation": "Según variante",
            "voice": "es-CL-CatalinaNeural",
            "interviewee": interviewee,
            "attitude": "Definida por la variante seleccionada",
            "opening": "La presentación inicial depende de la variante seleccionada.",
        },
        "public": {
            "context": "Consulta ambulatoria; el contexto específico se entrega al iniciar la variante.",
            "candidate_instructions": "Realice una entrevista centrada en la persona, solicite los hallazgos de examen que considere pertinentes y formule una conducta segura y resolutiva en APS.",
            "tasks": tasks,
        },
        "confidential": {
            "history": history,
            "physical_exam": physical_exam,
            "communication": communication,
            "patient_knowledge": patient_knowledge,
        },
        "expected": {
            "diagnosis": diagnosis,
            "differentials": differentials,
            "checklist": checklist,
            "model_answer": model_answer,
            "teaching_points": teaching_points,
        },
        "variants": variants,
    }


def save(filename: str, cases: list[dict[str, Any]]) -> None:
    destination = ROOT / "data" / "cases" / filename
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(cases, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{filename}: {len(cases)} casos, {sum(len(c['variants']) for c in cases)} variantes")
