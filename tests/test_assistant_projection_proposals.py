from src.backend.analysis.assistant_projection_proposals import approved_projections_for_target, build_projection_proposals, decide_projection


def _cohorts(maturity: str = "analyst_confirmed") -> dict:
    return {"cohorts": [{
        "cohort_id": "cohort:1", "maturity": maturity,
        "prosaic_interpretation": "Forensic discontinuity coincides with narrative escalation.",
        "target_surfaces": ["scene_card:scene-3", "report"],
        "evidence_refs": ["evidence:1"], "lens_refs": ["lens:forensic", "lens:narrative"],
        "member_exceptions": [],
    }]}


def test_projection_proposals_preserve_traceback_and_do_not_write_canonical_data() -> None:
    record = build_projection_proposals(analysis_id="a1", cohort_record=_cohorts())
    assert len(record["projections"]) == 2
    scene = next(item for item in record["projections"] if item["target_kind"] == "scene_card")
    assert scene["target_ref"] == "scene_card:scene-3"
    assert scene["evidence_refs"] == ["evidence:1"]
    assert scene["canonical_authority"] is False
    assert record["governance"]["master_schema_unchanged"] is True


def test_overlay_approval_requires_confirmed_cohort_and_explicit_analyst_confirmation() -> None:
    record = build_projection_proposals(analysis_id="a1", cohort_record=_cohorts("corroborated_interpretation"))
    projection_id = record["projections"][0]["projection_id"]
    try:
        decide_projection(record, projection_id=projection_id, decision="approve_overlay", decided_by="analyst", analyst_confirmed=True)
        raise AssertionError("unconfirmed cohort projection should fail closed")
    except ValueError as exc:
        assert "source cohort" in str(exc)
    confirmed = build_projection_proposals(analysis_id="a1", cohort_record=_cohorts())
    projection_id = confirmed["projections"][0]["projection_id"]
    approved = decide_projection(confirmed, projection_id=projection_id, decision="approve_overlay", decided_by="analyst", analyst_confirmed=True)
    assert approved["projections"][0]["approved_overlay"] is True
    assert approved["projections"][0]["canonical_authority"] is False
    selected = approved_projections_for_target(approved, target_refs=[approved["projections"][0]["target_ref"]], target_kind=approved["projections"][0]["target_kind"])
    assert len(selected) == 1
    assert approved_projections_for_target(record, target_kind="scene_card") == []
