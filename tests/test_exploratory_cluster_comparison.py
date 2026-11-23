import pytest

from src.backend.analysis.exploratory_cluster_comparison import build_video_cluster_comparison


def record(analysis_id, project_id, schema, decision="confirmed", members=None, start=None):
    return {
        "analysis_id": analysis_id,
        "project_id": project_id,
        "original_filename": f"{analysis_id}.mp4",
        "annotation_corrections": {"proliferation_decisions": [{
            "decision_id": f"decision:{analysis_id}",
            "decision": decision,
            "candidate_label": "Car",
            "governance_status": {
                "schema": schema,
                "member_track_ids": members or ["1"],
                **({"source_interval": {"start": start, "end": start + 1}} if start is not None else {}),
            },
        }]},
    }


def test_comparison_separates_populations_and_missing_families():
    result = build_video_cluster_comparison([
        record("a", "p", "datascene.governed_object_cluster.v1", members=["1", "2"], start=6.28),
        record("b", "p", "datascene.governed_audio_cluster.v1", decision="rejected"),
    ], project_id="p", analysis_ids=["a", "b"])
    assert result["families"] == ["audio", "object"]
    object_cell = next(cell for cell in result["matrix"][0]["cells"] if cell["family"] == "object")
    missing_audio = next(cell for cell in result["matrix"][0]["cells"] if cell["family"] == "audio")
    assert object_cell["mature_members"] == 2
    assert object_cell["member_refs"] == ["1", "2"]
    assert object_cell["representative_source_interval"] == {"start": 6.28, "end": 7.28}
    assert missing_audio["state"] == "missing"
    assert missing_audio["mature_members"] is None
    assert missing_audio["representative_source_interval"] is None


def test_comparison_fails_closed_across_project_boundary():
    with pytest.raises(ValueError, match="Project boundary violation"):
        build_video_cluster_comparison([
            record("a", "p", "datascene.governed_object_cluster.v1"),
            record("b", "foreign", "datascene.governed_object_cluster.v1"),
        ], project_id="p", analysis_ids=["a", "b"])
