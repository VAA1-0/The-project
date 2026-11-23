import sys
from pathlib import Path

import pytest

ANALYSIS_DIR = Path(__file__).resolve().parents[1] / "src" / "backend" / "analysis"
sys.path.insert(0, str(ANALYSIS_DIR))

from forensic_claim_evidence import (  # noqa: E402
    ForensicProjectionError,
    project_forensic_claim_evidence,
)
from ontology_service import load_ontology_registry  # noqa: E402


def _evidence(**updates):
    row = {
        "id": "evidence:face:1",
        "source_id": "source:film",
        "source_version_id": "source-version:1",
        "modality": "face",
        "visual_coordinates": {
            "coordinate_system": "normalized_0_1",
            "x": 0.1,
            "y": 0.2,
            "width": 0.3,
            "height": 0.4,
            "frame_index": 24,
        },
        "concept_refs": [
            {"pack_id": "forensic.behavior", "pack_version": "1.0", "concept_id": "observed_action"}
        ],
    }
    row.update(updates)
    return row


def _project(evidence=None, claims=None):
    return project_forensic_claim_evidence(
        project_id="project:bond",
        analysis_id="analysis:no-time-to-die",
        workspace_id="default",
        analyst_id="analyst:petteri",
        evidence=evidence if evidence is not None else [_evidence()],
        claims=claims if claims is not None else [{
            "id": "claim:1",
            "statement": "A source-bound action is visible.",
            "evidence_refs": ["evidence:face:1"],
            "canonical_decision_refs": [],
            "concept_refs": [],
        }],
        registry=load_ontology_registry(),
    )


def test_projects_bound_claim_evidence_and_surfaces_ontology_gap():
    result = _project()
    assert result["schema"] == "datascene.forensic_claim_evidence.v0"
    assert result["claims"][0]["projection_only"] is True
    assert result["evidence"][0]["visual_coordinates"]["frame_index"] == 24
    assert result["capability_gaps"] == [{
        "kind": "ontology_term_unresolved",
        "concept_ref": "forensic.behavior@1.0:observed_action",
    }]


def test_resolves_operational_datascene_ontology_concept():
    row = _evidence(
        concept_refs=[{"pack_id": "datascene.forensic.core", "pack_version": "1.0.0", "concept_id": "behavior_occurrence"}]
    )
    assert _project(evidence=[row])["evidence"][0]["concept_refs"][0]["resolution_status"] == "resolved"


def test_visual_evidence_requires_source_coordinates():
    row = _evidence()
    row.pop("visual_coordinates")
    with pytest.raises(ForensicProjectionError, match="requires source visual_coordinates"):
        _project(evidence=[row])


def test_rejects_out_of_frame_coordinates():
    row = _evidence(visual_coordinates={
        "coordinate_system": "normalized_0_1", "x": 0.9, "y": 0.2, "width": 0.2, "height": 0.4
    })
    with pytest.raises(ForensicProjectionError, match="inside the source frame"):
        _project(evidence=[row])


def test_rejects_cross_project_evidence_and_unresolved_claim_refs():
    with pytest.raises(ForensicProjectionError, match="crosses project_id boundary"):
        _project(evidence=[_evidence(project_id="project:other")])
    with pytest.raises(ForensicProjectionError, match="unresolved evidence refs"):
        _project(claims=[{"id": "claim:bad", "evidence_refs": ["evidence:missing"]}])


def test_perspectives_are_orthogonal_and_analyst_attributed():
    claim = {
        "id": "claim:perspective",
        "statement": "A socially situated implicit action is viewed at micro scale.",
        "evidence_refs": ["evidence:face:1"],
        "perspective_profile": {
            "person": {"value": "third_person", "authority": "analyst_confirmation", "analyst_id": "analyst:petteri", "evidence_refs": ["evidence:face:1"]},
            "scale": {"value": "micro", "authority": "analyst_confirmation", "analyst_id": "analyst:petteri", "evidence_refs": ["evidence:face:1"]},
            "orientation": {"value": "social", "authority": "analyst_confirmation", "analyst_id": "analyst:petteri", "evidence_refs": ["evidence:face:1"]},
            "expression": {"value": "implicit", "authority": "analyst_confirmation", "analyst_id": "analyst:petteri", "evidence_refs": ["evidence:face:1"], "rationale": "The relation is inferred from bounded interaction evidence."}
        }
    }
    result = _project(claims=[claim])
    assert result["analyst_ref"] == {"analyst_id": "analyst:petteri"}
    assert result["claims"][0]["perspective_profile"]["person"]["value"] == "third_person"


def test_intrinsic_or_implicit_perspective_requires_rationale_and_analyst_id():
    base = {"id": "claim:p", "evidence_refs": ["evidence:face:1"]}
    with pytest.raises(ForensicProjectionError, match="analyst_id is required"):
        _project(claims=[{**base, "perspective_profile": {"person": {"value": "first_person", "authority": "analyst_confirmation"}}}])
    with pytest.raises(ForensicProjectionError, match="intrinsic perspective requires an explicit rationale"):
        _project(claims=[{**base, "perspective_profile": {"orientation": {"value": "intrinsic", "authority": "classifier", "evidence_refs": []}}}])
