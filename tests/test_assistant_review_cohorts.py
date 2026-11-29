from src.backend.analysis.assistant_review_cohorts import build_review_cohorts, decide_review_cohort


def test_review_candidates_cluster_and_move_through_reversible_second_best_layer() -> None:
    record = build_review_cohorts(
        analysis_id="analysis-1",
        scope={"level": "analysis", "analysis_id": "analysis-1"},
        candidates=[
            {
                "candidate_id": "node-1",
                "cluster_key": "scene-1:institutional-pressure",
                "label": "Institutional pressure",
                "candidate_type": "relation_proposal",
                "evidence_refs": ["evidence:1"],
                "lens_refs": ["lens:forensic", "lens:narrative-structure"],
                "target_surfaces": ["scene_card:scene-1", "report"],
                "prosaic_interpretation": "The scene combines institutional pressure with narrative escalation.",
            },
            {
                "candidate_id": "node-2",
                "cluster_key": "scene-1:institutional-pressure",
                "label": "Institutional pressure",
                "candidate_type": "relation_proposal",
                "evidence_refs": ["evidence:2"],
                "lens_refs": ["lens:narrative-agent"],
                "target_surfaces": ["scene_card:scene-1"],
            },
        ],
    )
    cohort = record["cohorts"][0]
    assert cohort["member_count"] == 2
    assert cohort["maturity"] == "corroborated_interpretation"
    assert cohort["canonical_authority"] is False
    retained = decide_review_cohort(
        record,
        cohort_id=cohort["cohort_id"],
        decision="keep_corroborated",
        decided_by="analyst-1",
        analyst_confirmed=False,
        member_exceptions=["node-2"],
    )
    assert retained["cohorts"][0]["member_exceptions"] == ["node-2"]
    assert retained["cohorts"][0]["reversible"] is True


def test_canonical_cohort_promotion_requires_explicit_analyst_confirmation() -> None:
    record = build_review_cohorts(
        analysis_id="analysis-1",
        scope={"level": "analysis", "analysis_id": "analysis-1"},
        candidates=[{"candidate_id": "node-1", "label": "Role", "evidence_refs": ["evidence:1"]}],
    )
    cohort_id = record["cohorts"][0]["cohort_id"]
    try:
        decide_review_cohort(record, cohort_id=cohort_id, decision="promote_confirmed", decided_by="analyst", analyst_confirmed=False)
        raise AssertionError("promotion should have failed closed")
    except ValueError as exc:
        assert "analyst confirmation" in str(exc)
