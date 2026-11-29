from src.backend.analysis.confirmed_learning_projection import (
    merge_learning_projections,
    project_confirmed_workflow_result,
)


def _decision():
    return {
        "schema": "vaa1.canonical_decision.v0",
        "decision_id": "decision-1",
        "authority": "explicit_user_confirmation",
        "maturity": "analyst_confirmed",
        "review_status": "accepted",
        "validity": "current",
        "projection_status": "active",
    }


def _result(role="minimum_sufficient_material"):
    return {
        "result_id": "result-1",
        "role": role,
        "scope": {
            "level": "analysis", "project_id": "project-1", "analysis_id": "analysis-1",
            "hermeneutic_context_id": "ticket-1",
        },
        "review_state": "confirmed",
        "maturity": "analyst_confirmed",
        "learning_eligible": False,
        "evidence_refs": ["evidence-2", "evidence-1"],
        "output_digest": "sha256:output",
        "confirmed_member_ids": ["material:evidence-1"],
        "member_exceptions": ["material:evidence-2"],
    }


def test_confirmed_workflow_projects_complete_package_to_role_target():
    projections = project_confirmed_workflow_result(
        analysis_id="analysis-1", result=_result(), canonical_decision=_decision(), approved_by="analyst"
    )
    assert [item["target"] for item in projections] == ["minimum_sufficient_material_selection"]
    assert projections[0]["confirmed_data_refs"] == sorted([
        "result-1", "sha256:output", "decision-1", "material:evidence-1"
    ])
    assert projections[0]["confirmed_package_digest"].startswith("sha256:")
    assert "model_response" in projections[0]["excluded_input_kinds"]


def test_candidate_review_projects_to_detector_and_interaction_learning():
    projections = project_confirmed_workflow_result(
        analysis_id="analysis-1", result=_result("candidate_for_analyst_review"),
        canonical_decision=_decision(), approved_by="analyst",
    )
    assert {item["target"] for item in projections} == {"detector", "multimodal_node_edge_interaction"}


def test_unconfirmed_or_rejected_results_never_project():
    result = _result()
    result.update(review_state="rejected", maturity="rejected")
    assert project_confirmed_workflow_result(
        analysis_id="analysis-1", result=result, canonical_decision=_decision(), approved_by="analyst"
    ) == []


def test_projection_merge_is_idempotent():
    projection = {"projection_id": "learning-1", "target": "detector"}
    assert merge_learning_projections([projection], [projection]) == [projection]
