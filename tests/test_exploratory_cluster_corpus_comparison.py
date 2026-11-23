import pytest

from src.backend.analysis.exploratory_cluster_corpus_comparison import assess_cluster_corpus_edition_freshness, build_cluster_corpus_edition, build_corpus_cluster_comparison, build_portable_corpus_comparison_bundle, validate_portable_corpus_comparison_bundle


def record(analysis_id, project_id, family="object", members=None):
    return {"analysis_id": analysis_id, "project_id": project_id, "original_filename": f"{analysis_id}.mp4", "annotation_corrections": {"proliferation_decisions": [{"decision": "confirmed", "candidate_label": "Car", "governance_status": {"schema": f"datascene.governed_{family}_cluster.v1", "member_track_ids": members or ["1"]}}]}}


def test_versioned_editions_compare_without_flattening_video_contributors():
    first = build_cluster_corpus_edition([record("a", "p", members=["1", "2"])], project_id="p", analysis_ids=["a"], title="First")
    second = build_cluster_corpus_edition([record("b", "p"), record("c", "p")], project_id="p", analysis_ids=["b", "c"], title="Second")
    result = build_corpus_cluster_comparison([first, second], project_id="p", edition_ids=[first["edition_id"], second["edition_id"]])
    assert result["matrix"][0]["cells"][0]["mature_members"] == 2
    assert result["matrix"][1]["cells"][0]["video_denominator"] == 2
    assert len(result["matrix"][1]["cells"][0]["contributors"]) == 2
    assert "cohesion" in result["matrix"][0]["cells"][0]["unsupported_measures"]
    measures = result["matrix"][1]["cells"][0]["measurements"]
    assert measures["accepted_evidence"]["video_coverage"]["value"] == 1.0
    assert measures["accepted_evidence"]["recurrence"]["clusters_per_contributing_video"] == 1.0
    assert measures["exploratory_candidates"]["candidate_share"]["denominator"] == 2
    assert measures["temporal_distribution"]["status"] == "unsupported"
    assert measures["unsupported"]["cohesion"]["status"] == "unsupported"
    diagnostic = result["diagnostics"][0]
    assert diagnostic["status"] == "descriptive_candidate"
    assert diagnostic["significance"]["status"] == "unsupported"
    assert diagnostic["relevance"]["status"] == "candidate"
    assert diagnostic["proposition"]["semantic_equivalence_granted"] is False
    assert diagnostic["proposition"]["automatic_maturation"] is False
    assert len(diagnostic["finding"]["scope"]["cell_refs"]) == 2


def test_diagnostic_withholds_proposition_when_only_one_current_cell_remains():
    first = build_cluster_corpus_edition([record("a", "p")], project_id="p", analysis_ids=["a"])
    second = build_cluster_corpus_edition([record("b", "p")], project_id="p", analysis_ids=["b"])
    second["freshness"] = {"affected_families": ["object"], "affected_cells": []}
    result = build_corpus_cluster_comparison([first, second], project_id="p", edition_ids=[first["edition_id"], second["edition_id"]])
    diagnostic = result["diagnostics"][0]
    assert diagnostic["status"] == "insufficient_comparable_editions"
    assert diagnostic["proposition"]["status"] == "withheld"
    assert diagnostic["quality"]["stale_edition_ids"] == [second["edition_id"]]


def test_corpus_comparison_fails_closed_at_project_boundary():
    first = build_cluster_corpus_edition([record("a", "p")], project_id="p", analysis_ids=["a"])
    foreign = build_cluster_corpus_edition([record("b", "q")], project_id="q", analysis_ids=["b"])
    with pytest.raises(ValueError, match="Project boundary"):
        build_corpus_cluster_comparison([first, foreign], project_id="p", edition_ids=[first["edition_id"], foreign["edition_id"]])


def test_correction_invalidates_only_changed_family_cell_without_mutating_edition():
    frozen_record = record("a", "p", members=["1", "2"])
    frozen_record["annotation_corrections"]["correction_generation"] = "g1"
    edition = build_cluster_corpus_edition([frozen_record], project_id="p", analysis_ids=["a"])
    current = record("a", "p", members=["1", "2", "3"])
    current["annotation_corrections"]["correction_generation"] = "g2"
    freshness = assess_cluster_corpus_edition_freshness(edition, [current])
    assert freshness["status"] == "stale"
    assert freshness["affected_families"] == ["object"]
    assert edition["video_accounts"][0]["families"][0]["mature_members"] == 2
    edition["freshness"] = freshness
    comparison_peer = build_cluster_corpus_edition([current], project_id="p", analysis_ids=["a"])
    result = build_corpus_cluster_comparison([edition, comparison_peer], project_id="p", edition_ids=[edition["edition_id"], comparison_peer["edition_id"]])
    assert result["matrix"][0]["cells"][0]["freshness"] == "stale"
    assert result["matrix"][0]["cells"][0]["measurements"]["accepted_evidence"]["video_coverage"]["status"] == "recompute_required"


def test_new_correction_generation_with_same_cluster_account_does_not_stale_cells():
    frozen = record("a", "p")
    frozen["annotation_corrections"]["correction_generation"] = "g1"
    edition = build_cluster_corpus_edition([frozen], project_id="p", analysis_ids=["a"])
    current = record("a", "p")
    current["annotation_corrections"]["correction_generation"] = "g2"
    freshness = assess_cluster_corpus_edition_freshness(edition, [current])
    assert freshness["status"] == "superseded_inputs_equivalent"
    assert freshness["affected_cells"] == []


def test_new_disclosure_field_does_not_falsely_stale_legacy_edition():
    frozen = record("a", "p")
    edition = build_cluster_corpus_edition([frozen], project_id="p", analysis_ids=["a"])
    del edition["video_accounts"][0]["families"][0]["member_refs"]
    freshness = assess_cluster_corpus_edition_freshness(edition, [frozen])
    assert freshness["status"] == "current"
    assert freshness["affected_cells"] == []


def test_portable_comparison_round_trip_reproduces_exact_definition():
    first = build_cluster_corpus_edition([record("a", "p")], project_id="p", analysis_ids=["a"])
    second = build_cluster_corpus_edition([record("b", "p")], project_id="p", analysis_ids=["b"])
    comparison = build_corpus_cluster_comparison([first, second], project_id="p", edition_ids=[first["edition_id"], second["edition_id"]])
    bundle = build_portable_corpus_comparison_bundle(comparison, [first, second])
    receipt = validate_portable_corpus_comparison_bundle(bundle, expected_project_id="p")
    assert receipt["comparison_id"] == comparison["comparison_id"]
    assert receipt["edition_ids"] == comparison["edition_ids"]


def test_portable_comparison_rejects_tampering_and_foreign_project():
    first = build_cluster_corpus_edition([record("a", "p")], project_id="p", analysis_ids=["a"])
    second = build_cluster_corpus_edition([record("b", "p")], project_id="p", analysis_ids=["b"])
    comparison = build_corpus_cluster_comparison([first, second], project_id="p", edition_ids=[first["edition_id"], second["edition_id"]])
    bundle = build_portable_corpus_comparison_bundle(comparison, [first, second])
    bundle["editions"][0]["title"] = "tampered"
    with pytest.raises(ValueError, match="integrity"):
        validate_portable_corpus_comparison_bundle(bundle, expected_project_id="p")
    clean = build_portable_corpus_comparison_bundle(comparison, [first, second])
    with pytest.raises(ValueError, match="project boundary"):
        validate_portable_corpus_comparison_bundle(clean, expected_project_id="q")
