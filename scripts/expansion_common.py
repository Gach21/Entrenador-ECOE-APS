"""Constructores compactos para los módulos de ampliación del banco ECOE."""
from __future__ import annotations

from case_factory import case, exam, history, variant


def commun(plan: str) -> str:
    return f"Responde en frases breves y en su rol, sin entregar el diagnóstico ni el plan. {plan}"


def pc(
    case_id: str,
    title: str,
    topic: str,
    subtopic: str,
    *,
    difficulty: str,
    duration: int,
    tags: list[str],
    setting: str,
    summary: str,
    sources: list[dict[str, str]],
    interviewee: str,
    tasks: list[str],
    story: tuple[str, str, str, str, str, str, str],
    findings: list[tuple[str, str]],
    communication: str,
    knowledge: str,
    diagnosis: str,
    differentials: list[str],
    checklist: list[dict],
    answer: dict,
    teaching: list[str],
    variants: list[dict],
) -> dict:
    return case(
        case_id,
        title,
        topic,
        subtopic,
        difficulty=difficulty,
        duration=duration,
        tags=tags,
        setting=setting,
        summary=summary,
        sources=sources,
        interviewee=interviewee,
        tasks=tasks,
        history=history(*story),
        physical_exam=exam(*findings),
        communication=commun(communication),
        patient_knowledge=knowledge,
        diagnosis=diagnosis,
        differentials=differentials,
        checklist=checklist,
        model_answer=answer,
        teaching_points=teaching,
        variants=variants,
    )


def pv(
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
    story: tuple[str, str, str, str, str, str, str],
    findings: list[tuple[str, str]],
    communication: str,
    knowledge: str,
) -> dict:
    return variant(
        variant_id,
        label,
        name=name,
        age=age,
        gender=gender,
        occupation=occupation,
        voice=voice,
        interviewee=interviewee,
        attitude=attitude,
        opening=opening,
        context=context,
        history=history(*story),
        physical_exam=exam(*findings),
        communication=commun(communication),
        patient_knowledge=knowledge,
    )
