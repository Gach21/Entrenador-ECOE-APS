from pathlib import Path

import pytest

from app.cases import CaseRepository, deep_merge

ROOT = Path(__file__).resolve().parents[1]
WORKSPACE = ROOT.parent


def test_deep_merge_preserves_base_and_replaces_lists():
    base = {"patient": {"name": "A", "age": 40}, "tasks": ["a", "b"]}
    overrides = {"patient": {"age": 45}, "tasks": ["c"]}
    resolved = deep_merge(base, overrides)
    assert resolved == {"patient": {"name": "A", "age": 45}, "tasks": ["c"]}
    assert base["patient"]["age"] == 40
    assert base["tasks"] == ["a", "b"]


@pytest.fixture(scope="module")
def repository():
    return CaseRepository(ROOT / "data" / "cases", ROOT / "data" / "case_schema.json")


def test_bank_has_expected_size(repository):
    assert len(repository.cases) == 48
    assert repository.variant_count == 96


def test_cases_have_real_sources_and_observable_checklists(repository):
    for case_id, case in repository.cases.items():
        assert case["sources"], case_id
        for source in case["sources"]:
            assert not Path(source["file"]).is_absolute()
            assert (WORKSPACE / source["file"]).is_file(), (case_id, source["file"])
        checklist = case["expected"]["checklist"]
        assert len({item["id"] for item in checklist}) == len(checklist)
        assert len({item["domain"] for item in checklist}) >= 3
        for variant in case["variants"]:
            assert {"patient", "public", "confidential"} <= set(variant["overrides"])
            resolved, selected = repository.resolve(case_id, variant["id"])
            assert selected == variant["id"]
            assert resolved["patient"] != case["patient"]


def test_public_listing_does_not_lead_confidential_content(repository):
    for case in repository.list_cases():
        assert "confidential" not in case
        assert "expected" not in case
        assert "sources" not in case
        assert len(case["variants"]) == 2
