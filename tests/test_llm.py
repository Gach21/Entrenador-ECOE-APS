from app.llm import OpenAICompatibleClient


def sample_case():
    return {
        "expected": {
            "checklist": [
                {"id": "a", "domain": "Anamnesis", "item": "Pregunta A", "points": 2, "critical": True},
                {"id": "b", "domain": "Manejo", "item": "Indica B", "points": 1, "critical": False},
            ],
            "model_answer": {"summary": "modelo"},
            "teaching_points": ["punto"],
        },
        "sources": [{"title": "fuente", "file": "archivo", "locator": "sección"}],
    }


def test_evaluation_is_scored_from_known_checklist():
    raw = {
        "overall_feedback": "Buen inicio",
        "checklist": [
            {"id": "a", "status": "parcial", "evidence": "pregunta incompleta"},
            {"id": "b", "status": "logrado", "evidence": "indica B"},
            {"id": "inventado", "status": "logrado", "evidence": "no debe contar"},
        ],
        "strengths": ["Interviene"],
    }
    result = OpenAICompatibleClient._normalize_evaluation(raw, sample_case())
    assert result["score"] == {"obtained": 2.0, "maximum": 3, "percentage": 67}
    assert [item["id"] for item in result["checklist"]] == ["a", "b"]
    assert result["critical_omissions"] == []


def test_missing_critical_item_is_explicit():
    result = OpenAICompatibleClient._normalize_evaluation({"checklist": []}, sample_case())
    assert result["score"]["obtained"] == 0
    assert result["critical_omissions"] == ["Pregunta A"]
    assert result["checklist"][0]["status"] == "no_logrado"


def test_extract_json_accepts_code_fence():
    content = '```json\n{"checklist": [], "overall_feedback": "x"}\n```'
    assert OpenAICompatibleClient._extract_json(content).startswith("{")


def test_patient_reply_includes_examiner_physical_exam_instructions(monkeypatch):
    import asyncio
    from app.config import RuntimeConfig

    captured = {}

    async def fake_chat(self, messages, *, temperature, max_tokens, retry=True, attempt=0):
        captured["messages"] = messages
        return "[Examinador]: PA 146/90 mmHg."

    monkeypatch.setattr(OpenAICompatibleClient, "_chat", fake_chat)
    client = OpenAICompatibleClient(RuntimeConfig("key", "https://api.openai.com/v1", "model"))
    case = {
        "patient": {"interviewee": "La propia paciente"},
        "public": {"context": "Control"},
        "confidential": {
            "history": {"current_illness": "Asintomática"},
            "communication": "Breve",
            "patient_knowledge": "Básica",
            "physical_exam": [{"maneuver": "PA", "findings": "146/90 mmHg"}],
        },
    }
    reply = asyncio.run(client.patient_reply(case, [], "Tomo la presión arterial"))
    assert reply == "[Examinador]: PA 146/90 mmHg."
    system_prompt = captured["messages"][0]["content"]
    assert "[Examinador]:" in system_prompt
    assert "146/90 mmHg" in system_prompt
