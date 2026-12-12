from __future__ import annotations

import copy
import json
import random
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator


def deep_merge(base: dict[str, Any], overrides: dict[str, Any]) -> dict[str, Any]:
    """Fusiona diccionarios sin mutar el original; las listas se reemplazan."""
    result = copy.deepcopy(base)
    for key, value in overrides.items():
        if isinstance(value, dict) and isinstance(result.get(key), dict):
            result[key] = deep_merge(result[key], value)
        else:
            result[key] = copy.deepcopy(value)
    return result


class CaseRepository:
    def __init__(self, cases_dir: Path, schema_path: Path):
        self.cases_dir = cases_dir
        self.schema = json.loads(schema_path.read_text(encoding="utf-8"))
        self.validator = Draft202012Validator(self.schema)
        self.cases: dict[str, dict[str, Any]] = {}
        self._load()

    def _load(self) -> None:
        for path in sorted(self.cases_dir.glob("*.json")):
            payload = json.loads(path.read_text(encoding="utf-8-sig"))
            if not isinstance(payload, list):
                raise ValueError(f"{path.name}: se esperaba un arreglo de casos")
            for case in payload:
                errors = sorted(self.validator.iter_errors(case), key=lambda error: list(error.path))
                if errors:
                    location = "/".join(str(part) for part in errors[0].path) or "raíz"
                    raise ValueError(f"{path.name} ({location}): {errors[0].message}")
                case_id = case["id"]
                if case_id in self.cases:
                    raise ValueError(f"ID de caso duplicado: {case_id}")
                variant_ids = [variant["id"] for variant in case["variants"]]
                if len(variant_ids) != len(set(variant_ids)):
                    raise ValueError(f"Variantes duplicadas en {case_id}")
                for variant in case["variants"]:
                    resolved = deep_merge(case, variant["overrides"])
                    errors = sorted(self.validator.iter_errors(resolved), key=lambda error: list(error.path))
                    if errors:
                        location = "/".join(str(part) for part in errors[0].path) or "raíz"
                        raise ValueError(
                            f"{path.name} ({case_id}/{variant['id']}, {location}): {errors[0].message}"
                        )
                self.cases[case_id] = case
        if not self.cases:
            raise ValueError("No se encontraron casos clínicos")

    @property
    def variant_count(self) -> int:
        return sum(len(case["variants"]) for case in self.cases.values())

    def list_cases(self) -> list[dict[str, Any]]:
        public_fields = (
            "id", "title", "topic", "subtopic", "difficulty", "duration_minutes",
            "tags", "setting", "summary",
        )
        result = []
        for case in sorted(self.cases.values(), key=lambda item: (item["topic"], item["title"])):
            item = {field: copy.deepcopy(case[field]) for field in public_fields}
            item["variants"] = [
                {"id": variant["id"], "label": variant["label"]}
                for variant in case["variants"]
            ]
            result.append(item)
        return result

    def resolve(self, case_id: str, variant_id: str | None = None) -> tuple[dict[str, Any], str]:
        try:
            case = self.cases[case_id]
        except KeyError as error:
            raise KeyError("Caso no encontrado") from error
        variants = case["variants"]
        if variant_id is None:
            variant = random.choice(variants)
        else:
            variant = next((item for item in variants if item["id"] == variant_id), None)
            if variant is None:
                raise KeyError("Variante no encontrada")
        return deep_merge(case, variant["overrides"]), variant["id"]

    @staticmethod
    def public_session_case(case: dict[str, Any]) -> dict[str, Any]:
        patient_fields = ("name", "age", "gender", "occupation", "voice", "interviewee")
        return {
            "id": case["id"],
            "title": case["title"],
            "topic": case["topic"],
            "duration_minutes": case["duration_minutes"],
            "public": copy.deepcopy(case["public"]),
            "patient": {field: copy.deepcopy(case["patient"][field]) for field in patient_fields},
        }
