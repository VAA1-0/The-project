import sys
from pathlib import Path
import pytest

ANALYSIS_DIR = Path(__file__).resolve().parents[1] / "src" / "backend" / "analysis"
sys.path.insert(0, str(ANALYSIS_DIR))
from forensic_evidence_board import EvidenceBoardError, add_claim, add_evidence, character_occurrence_candidates, decide_claim, empty_board, load_board, master_schema_candidates, save_board  # noqa: E402


def board(): return empty_board(project_id="p1", workspace_id="w1", analysis_id="a1")


def test_claim_requires_board_evidence_and_human_decision_reason():
    value = board()
    add_evidence(value, {"id": "e1", "source_id": "s1", "source_version_id": "v1", "modality": "audio"}, analyst_id="analyst:a")
    claim = add_claim(value, {"id": "c1", "statement": "A sound occurs.", "evidence_refs": ["e1"]}, analyst_id="analyst:a")
    decision = decide_claim(value, "c1", decision="confirm", reason="Audited against source.", analyst_id="analyst:b")
    assert claim["maturity_state"] == "confirmed"
    assert decision["analyst_id"] == "analyst:b"
    with pytest.raises(EvidenceBoardError, match="unresolved evidence"):
        add_claim(value, {"id": "c2", "statement": "x", "evidence_refs": ["missing"]}, analyst_id="analyst:a")


def test_master_schema_adoption_marks_visual_rows_without_coordinates_ineligible():
    rows = master_schema_candidates({"object_annotations": [{"annotation_id": "o1", "label": "car"}], "temporal_segments": [{"segment_id": "a1", "event_label": "noise", "start": 1, "end": 2}]}, source_id="s1", source_version_id="v1")
    by_id = {row["id"]: row for row in rows}
    assert by_id["master:object_annotations:o1"]["eligibility"] == "missing_visual_coordinates"
    assert by_id["master:temporal_segments:a1"]["eligibility"] == "eligible_for_review"


def test_master_schema_candidate_uses_confirmed_mapped_label_not_internal_row_key():
    rows = master_schema_candidates({"object_annotations": [{
        "annotation_id": "source-uuid:1776260154762",
        "label_mapping": {
            "raw_label": "Car",
            "mapped_label": "Old Aston Martin",
            "mapping_confidence": 1.0,
            "mapping_status": "analyst_confirmed",
        },
        "authority": "explicit_user_confirmation",
        "maturity": "analyst_confirmed",
    }]}, source_id="s1", source_version_id="v1")
    assert rows[0]["label"] == "Old Aston Martin"
    assert rows[0]["confidence"] == 1.0
    assert rows[0]["label_status"] == "analyst_confirmed"
    assert rows[0]["maturity_state"] == "confirmed"
    assert rows[0]["canonical_ref"]["record_id"] == "source-uuid:1776260154762"


def test_master_schema_candidate_without_semantic_label_gets_readable_placeholder():
    rows = master_schema_candidates({"object_annotations": [{"annotation_id": "opaque-uuid"}]}, source_id="s1", source_version_id="v1")
    assert rows[0]["label"] == "Unnamed object candidate 1"
    assert "opaque-uuid" not in rows[0]["label"]


def test_existing_canonical_bbox_is_joined_before_requesting_new_coordinates():
    rows = master_schema_candidates(
        {"object_annotations": [{
            "annotation_id": "source:object:1",
            "label_mapping": {"mapped_label": "Car", "mapping_status": "analyst_confirmed"},
            "interval": {"start_seconds": 5.75, "end_seconds": 5.75},
        }]},
        source_id="s1",
        source_version_id="v1",
        coordinate_rows=[{
            "id": "source:object:1",
            "coordinates": {"x": .2, "y": .3, "w": .4, "h": .5},
        }],
    )
    assert rows[0]["eligibility"] == "eligible_for_review"
    assert rows[0]["visual_coordinates"] == {
        "coordinate_system": "normalized_0_1", "x": .2, "y": .3, "width": .4, "height": .5,
    }
    assert rows[0]["coordinate_provenance"]["source_artifact"] == "annotation_corrections.manual_visual_annotations"
    assert rows[0]["coordinate_match"]["method"] == "canonical_annotation_id"


def test_every_character_keyframe_becomes_a_distinct_forensic_occurrence():
    rows = character_occurrence_candidates([{
        "id": "character-track-2", "category": "Identification", "subcategory": "Character",
        "label": "James Bond", "identity_affirmation": "James Bond", "updated_by": "analyst",
        "geometry_keyframes": [
            {"time": 2.0, "coordinates": {"x": .1, "y": .2, "w": .3, "h": .4}, "source": "manual"},
            {"time": 10.0, "coordinates": {"x": .2, "y": .2, "w": .3, "h": .4}, "source": "track"},
        ],
    }], source_id="s1", source_version_id="v1")
    assert len(rows) == 2
    assert [row["temporal_scope"]["start_seconds"] for row in rows] == [2.0, 10.0]
    assert all(row["forensic_artifact_kind"] == "character_occurrence" for row in rows)
    assert all(row["canonical_ref"]["record_id"] == "character-track-2" for row in rows)
    assert rows[1]["coordinate_provenance"]["method"] == "track:bounded_to_source_frame"


def test_legacy_edge_bbox_is_bounded_without_dropping_character_occurrence():
    rows = character_occurrence_candidates([{
        "id": "edge-track", "category": "Identification", "subcategory": "Character", "label": "Character present",
        "geometry_keyframes": [{"time": 3, "coordinates": {"x": 1, "y": 1, "w": .002, "h": .002}, "source": "track"}],
    }], source_id="s1", source_version_id="v1")
    assert len(rows) == 1
    assert rows[0]["visual_coordinates"] == {"coordinate_system": "normalized_0_1", "x": .998, "y": .998, "width": .002, "height": .002}


def test_visual_evidence_cannot_enter_board_without_source_anchor_and_provenance():
    value = board()
    visual = {"id": "e1", "source_id": "s1", "source_version_id": "v1", "modality": "object", "temporal_scope": {"start": 1.0}}
    with pytest.raises(EvidenceBoardError, match="source visual coordinates"):
        add_evidence(value, visual, analyst_id="analyst:a")
    visual["visual_coordinates"] = {"coordinate_system": "normalized_0_1", "x": .1, "y": .2, "width": .3, "height": .4}
    with pytest.raises(EvidenceBoardError, match="coordinate provenance"):
        add_evidence(value, visual, analyst_id="analyst:a")
    visual["coordinate_provenance"] = {"method": "detector_bbox", "source_artifact": "objects.csv", "authority": "automatic_measurement"}
    assert add_evidence(value, visual, analyst_id="analyst:a")["visual_coordinates"]["width"] == .3


def test_claim_perspective_is_evidence_bound_and_analyst_attributed():
    value = board()
    add_evidence(value, {"id": "e1", "source_id": "s1", "source_version_id": "v1", "modality": "audio"}, analyst_id="analyst:a")
    claim = add_claim(value, {"id": "c1", "statement": "An implicit social relation is proposed.", "evidence_refs": ["e1"], "perspective_profile": {"orientation": {"value": "social", "authority": "analyst_assignment", "analyst_id": "analyst:a", "evidence_refs": ["e1"]}, "expression": {"value": "implicit", "authority": "analyst_assignment", "analyst_id": "analyst:a", "evidence_refs": ["e1"], "rationale": "Bounded interaction evidence supports the inference."}}}, analyst_id="analyst:a")
    assert claim["perspective_profile"]["orientation"]["ontology_ref"]["concept_id"] == "social"


def test_board_save_is_atomic_and_reopens_inside_same_boundary(tmp_path):
    value = board()
    add_evidence(value, {"id": "e1", "source_id": "s1", "source_version_id": "v1", "modality": "audio"}, analyst_id="analyst:a")
    path = tmp_path / "board.json"
    save_board(path, value)
    reopened = load_board(path, project_id="p1", workspace_id="w1", analysis_id="a1")
    assert reopened["revision"] == 1 and reopened["evidence"][0]["id"] == "e1"
    with pytest.raises(EvidenceBoardError, match="project_id boundary"):
        load_board(path, project_id="other", workspace_id="w1", analysis_id="a1")
