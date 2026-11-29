import pytest

from src.backend.analysis.assistant_workflow_workers import AssistanceWorkflowError, execute_assistance_workflow


def _fixture(role="minimum_sufficient_material"):
    plan = {"plan_id": "plan-1", "role": role}
    grant = {"grant_id": "grant-1", "plan_digest": "sha256:plan", "status": "granted", "approved_evidence_refs": ["evidence:1", "evidence:2"]}
    run = {"run_id": "run-1", "plan_ref": "plan-1", "plan_digest": "sha256:plan", "state": "prepared", "scope": {"level": "analysis", "project_id": "p", "analysis_id": "a", "hermeneutic_context_id": "h"}}
    resolution = {"resolved_records": [
        {"ref": "evidence:1", "record_kind": "visual", "content": "A short confirmed visual record.", "content_digest": "d1"},
        {"ref": "evidence:2", "record_kind": "visual", "content": "A much longer corroborating visual record with the same evidence dimension.", "content_digest": "d2"},
    ]}
    return run, plan, grant, resolution


def test_minimum_material_worker_returns_reviewable_promotable_proposal() -> None:
    result = execute_assistance_workflow(**dict(zip(("run", "plan", "grant", "resolution"), _fixture())))
    assert result["output"]["selected_refs"] == ["evidence:1"]
    assert result["maturity"] == "proposal"
    assert result["promotion_eligible"] is True
    assert result["confirmed_write_route"] == "canonical_adapter_to_master_schema"
    assert result["master_schema_write_allowed"] is False
    assert result["review_mode"] == "single"
    assert result["clustering_alignment"]["framework"] == "vaa1.constellational_cluster_exploration.v1"


def test_worker_rejects_evidence_outside_exact_grant() -> None:
    run, plan, grant, resolution = _fixture("governed_report_draft")
    resolution["resolved_records"].append({"ref": "evidence:outside", "content": "Not granted"})
    with pytest.raises(AssistanceWorkflowError, match="exceeds"):
        execute_assistance_workflow(run=run, plan=plan, grant=grant, resolution=resolution)


@pytest.mark.parametrize("role", ["workflow_cost_quality_optimization", "artifact_knowledge_search_collection", "governed_report_draft", "significance_relevance_explanation"])
def test_requested_workers_complete_without_canonical_write(role: str) -> None:
    run, plan, grant, resolution = _fixture(role)
    result = execute_assistance_workflow(run=run, plan=plan, grant=grant, resolution=resolution)
    assert result["state"] == "completed_proposal"
    assert result["canonical_authority"] is False
    assert result["evidence_refs"] == ["evidence:1", "evidence:2"]


def test_cluster_like_result_uses_exploratory_cohort_review_semantics() -> None:
    run, plan, grant, resolution = _fixture("workflow_cost_quality_optimization")
    result = execute_assistance_workflow(run=run, plan=plan, grant=grant, resolution=resolution)
    assert result["review_mode"] == "cohort"
    assert len(result["review_members"]) == 2
    assert result["clustering_alignment"]["bulk_decision_supported"] is True
    assert result["clustering_alignment"]["member_exceptions_supported"] is True
    assert result["clustering_alignment"]["decision_semantics"] == [
        "promote_confirmed", "keep_corroborated", "demote_candidate", "reject"
    ]
