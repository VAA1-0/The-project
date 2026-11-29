import pytest

from src.backend.analysis.llm_mcp_bridge import (
    LearningProjectionError,
    assistance_provider_profiles,
    build_assistance_settings_manifest,
    default_assistance_settings,
    build_assistant_suggestion,
    build_assistant_response,
    build_assistant_turn_record,
    build_assistance_plan,
    build_assistance_grant,
    build_assistance_run,
    build_context_bundle,
    build_traffic_provenance,
    build_learning_projection,
    build_proposed_action,
    build_user_communication_record,
    execute_assistant_response,
    migrate_assistant_analysis_state,
    redact_assistant_communications,
    validate_assistance_settings,
    validate_effective_scope,
)
from src.backend.analysis import llm_mcp_bridge


SCOPE = {
    "level": "selection",
    "project_id": "project-1",
    "analysis_id": "analysis-1",
    "hermeneutic_context_id": "context-1",
    "source_id": "source-1",
    "source_revision": "7",
    "start_seconds": 2.0,
    "end_seconds": 14.0,
}


def confirmed_decision(**overrides):
    decision = {
        "schema": "vaa1.canonical_decision.v0",
        "decision_id": "decision-1",
        "authority": "explicit_user_correction",
        "maturity": "analyst_confirmed",
        "review_status": "accepted",
        "validity": "current",
        "projection_status": "active",
    }
    decision.update(overrides)
    return decision


def test_assistant_workflow_roles_are_non_executing_noncanonical_proposals() -> None:
    suggestion = build_assistant_suggestion(
        suggestion_id="suggestion-1",
        role="workflow_cost_quality_optimization",
        scope=SCOPE,
        summary="Use the confirmed visual occurrences before requesting voice analysis.",
        evidence_refs=["evidence-1"],
        expected_cost={"relative": "low"},
        quality_implications=["preserves confirmed identity authority"],
    )

    assert suggestion["maturity"] == "proposal"
    assert suggestion["executes_automatically"] is False
    assert suggestion["canonical_authority"] is False
    assert suggestion["learning_eligible"] is False


def test_full_settings_schema_stays_behind_minimal_chat_surface() -> None:
    manifest = build_assistance_settings_manifest()

    assert manifest["default_interface"]["controls"] == ["model_choice", "chat_field"]
    assert manifest["default_interface"]["advanced_controls_location"] == "settings"
    assert "governance_and_learning" in manifest["sections"]
    assert manifest["governance"]["master_schema_write_from_chat"] is False
    assert manifest["governance"]["raw_traffic_learning_eligible"] is False


def test_context_response_and_action_are_explicit_noncanonical_records() -> None:
    context = build_context_bundle(
        context_id="context-bundle-1",
        scope=SCOPE,
        panel_id="narrative-agent",
        source_revision="7",
        attachment_refs=["node-2", "node-1", "node-1"],
    )
    action = build_proposed_action(
        action_id="action-1",
        scope=SCOPE,
        action_type="correct",
        target_refs=["node-1"],
        summary="Propose a source-linked correction.",
    )
    response = build_assistant_response(
        response_id="response-1",
        scope=SCOPE,
        model_id="local_datascene",
        context_ref=context["context_id"],
        answer="The selected occurrence needs analyst review.",
        evidence_refs=["evidence-1"],
        missing_information=["speaker confirmation"],
        proposed_action_refs=[action["action_id"]],
    )

    assert context["attachment_refs"] == ["node-1", "node-2"]
    assert context["follows_panel_navigation"] is False
    assert action["requires_confirmation"] is True
    assert action["executes_automatically"] is False
    assert response["canonical_authority"] is False
    assert response["master_schema_write_allowed"] is False
    assert response["disclosure_receipt"]["network_access"] is False
    assert response["disclosure_receipt"]["analyst_authorized"] is True
    assert response["learning_eligible"] is False


def test_local_chat_response_invokes_ready_provider_and_withholds_unsupported_claims() -> None:
    context = build_context_bundle(
        context_id="chat-context-1",
        scope={"level": "project", "project_id": "project-1"},
        panel_id="global-source-clock",
        source_revision="7",
        attachment_refs=["analysis:analysis-1", "source-time:analysis-1:2.000"],
    )
    response = execute_assistant_response(
        response_id="chat-response-1",
        provider_id="local_datascene",
        prompt="Who is speaking here?",
        context=context,
    )

    assert response["provider_invoked"] is True
    assert response["claim_status"] == "withheld_missing_evidence"
    assert response["evidence_refs"] == []
    assert response["missing_information"] == ["governed source evidence"]
    assert response["canonical_authority"] is False
    assert response["master_schema_write_allowed"] is False


def test_local_chat_uses_resolved_contents_without_granting_canonical_authority() -> None:
    context = build_context_bundle(
        context_id="chat-context-resolved",
        scope={"level": "project", "project_id": "project-1"},
        attachment_refs=["node:one"],
    )
    context["resolved_evidence"] = {
        "resolved_records": [{"ref": "node:one", "label": "Scene claim", "content": "The confirmed scene record identifies the speaker."}],
        "resolution_receipt": {"resolved_record_count": 1, "scope_widened": False},
    }
    response = execute_assistant_response(
        response_id="chat-response-resolved", provider_id="local_datascene",
        prompt="What does the attached record say?", context=context,
    )
    assert response["claim_status"] == "source_supported"
    assert response["evidence_refs"] == ["node:one"]
    assert "identifies the speaker" in response["answer"]
    assert response["canonical_authority"] is False
    assert response["evidence_resolution_receipt"]["scope_widened"] is False


def test_assistant_turn_record_is_inspectable_but_noncanonical() -> None:
    context = build_context_bundle(
        context_id="chat-context-record",
        scope={
            "level": "analysis",
            "project_id": "project-1",
            "analysis_id": "analysis-1",
            "hermeneutic_context_id": "context-1",
        },
        panel_id="global-source-clock",
        attachment_refs=["analysis:analysis-1", "evidence:one"],
        attachment_records=[{"ref": "evidence:one", "label": "Evidence one", "startSeconds": 2.0}],
    )
    response = build_assistant_response(
        response_id="chat-response-record",
        scope=context["scope"],
        model_id="local_datascene",
        context_ref=context["context_id"],
        answer="A governed proposal.",
        evidence_refs=["evidence:one"],
    )
    turn = build_assistant_turn_record(
        turn_id="turn-1",
        analysis_id="analysis-1",
        prompt="What is significant here?",
        context=context,
        response=response,
    )
    assert turn["prompt"] == "What is significant here?"
    assert turn["response"]["response_id"] == "chat-response-record"
    assert turn["evidence_refs"] == ["evidence:one"]
    assert turn["context"]["attachment_records"][0]["label"] == "Evidence one"
    assert turn["canonical_authority"] is False
    assert turn["learning_eligible"] is False
    assert turn["analyst_confirmation_required_for_promotion"] is True


def test_network_provider_requires_single_turn_disclosure_authorization(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setitem(llm_mcp_bridge.ASSISTANCE_PROVIDER_PROFILES["external_api"], "ready", True)
    context = build_context_bundle(
        context_id="network-context",
        scope={"level": "project", "project_id": "project-1"},
        attachment_refs=["evidence:one"],
    )
    with pytest.raises(ValueError, match="explicit analyst authorization"):
        execute_assistant_response(
            response_id="network-response-denied",
            provider_id="external_api",
            prompt="Review this evidence.",
            context=context,
        )
    response = execute_assistant_response(
        response_id="network-response-authorized",
        provider_id="external_api",
        prompt="Review this evidence.",
        context=context,
        disclosure_authorized=True,
    )
    assert response["disclosure_receipt"]["analyst_authorized"] is True
    assert response["disclosure_receipt"]["authorization_scope"] == "single_turn"


def test_chat_response_rejects_unready_external_provider() -> None:
    context = build_context_bundle(
        context_id="chat-context-2",
        scope={"level": "installation"},
        attachment_refs=[],
    )
    with pytest.raises(ValueError, match="provider is not ready"):
        execute_assistant_response(
            response_id="chat-response-2",
            provider_id="external_api",
            prompt="Summarize this.",
            context=context,
        )


def test_assistance_plan_is_reviewable_but_unauthorized_and_nonexecuting() -> None:
    suggestion = build_assistant_suggestion(
        suggestion_id="suggestion-plan-1",
        role="minimum_sufficient_material",
        scope=SCOPE,
        summary="Find the smallest sufficient source selection.",
        evidence_refs=["evidence-1"],
        expected_cost={"relative": "low"},
    )
    plan = build_assistance_plan(
        plan_id="plan-1",
        suggestion=suggestion,
        evidence_refs=["evidence-1"],
        disclosure_destination="local",
    )

    assert plan["status"] == "preview"
    assert plan["authorized"] is False
    assert plan["executes_automatically"] is False
    assert plan["canonical_authority"] is False
    assert plan["learning_eligible"] is False
    assert "test_coverage_and_missingness" in plan["steps"]
    assert plan["disclosure_preview"]["requires_separate_authorization"] is False


def test_external_plan_disclosure_is_visible_and_requires_separate_authorization() -> None:
    suggestion = build_assistant_suggestion(
        suggestion_id="suggestion-plan-2",
        role="artifact_knowledge_search_collection",
        scope=SCOPE,
        summary="Collect bounded source artefacts.",
    )
    plan = build_assistance_plan(
        plan_id="plan-2",
        suggestion=suggestion,
        evidence_refs=["evidence-1"],
        disclosure_destination="approved_mcp",
    )

    assert plan["disclosure_preview"]["destination"] == "approved_mcp"
    assert plan["disclosure_preview"]["requires_separate_authorization"] is True


def test_explicit_confirmation_grants_exact_plan_without_executing_it() -> None:
    suggestion = build_assistant_suggestion(
        suggestion_id="suggestion-grant-1",
        role="workflow_cost_quality_optimization",
        scope=SCOPE,
        summary="Compare bounded workflows.",
    )
    plan = build_assistance_plan(
        plan_id="plan-grant-1",
        suggestion=suggestion,
        evidence_refs=["evidence-1"],
        cost_limit={"relative": "low"},
    )
    grant = build_assistance_grant(
        grant_id="grant-1",
        plan=plan,
        approved_by="analyst-1",
        analyst_confirmed=True,
    )

    assert grant["status"] == "granted"
    assert grant["plan_digest"].startswith("sha256:")
    assert grant["execution_started"] is False
    assert grant["master_schema_write_allowed"] is False
    assert grant["learning_eligible"] is False


def test_grant_rejects_implicit_or_missing_confirmation() -> None:
    suggestion = build_assistant_suggestion(
        suggestion_id="suggestion-grant-2",
        role="governed_report_draft",
        scope=SCOPE,
        summary="Draft from governed findings.",
    )
    plan = build_assistance_plan(
        plan_id="plan-grant-2", suggestion=suggestion, evidence_refs=[]
    )
    with pytest.raises(ValueError, match="explicit analyst confirmation"):
        build_assistance_grant(
            grant_id="grant-2",
            plan=plan,
            approved_by="analyst-1",
            analyst_confirmed=False,
        )


def test_prepared_run_is_digest_bound_and_does_not_dispatch() -> None:
    suggestion = build_assistant_suggestion(
        suggestion_id="suggestion-run-1",
        role="significance_relevance_explanation",
        scope=SCOPE,
        summary="Explain confirmed significance.",
    )
    plan = build_assistance_plan(
        plan_id="plan-run-1", suggestion=suggestion, evidence_refs=["evidence-1"]
    )
    grant = build_assistance_grant(
        grant_id="grant-run-1", plan=plan, approved_by="analyst-1", analyst_confirmed=True
    )
    run = build_assistance_run(
        run_id="run-1",
        plan=plan,
        grant=grant,
        entry_point="internal",
        idempotency_key="project-1:plan-run-1:attempt-1",
        correlation_id="correlation-1",
    )

    assert run["state"] == "prepared"
    assert run["plan_digest"] == grant["plan_digest"]
    assert run["network_dispatched"] is False
    assert run["provider_invoked"] is False
    assert run["provider"]["provider_id"] == "local_datascene"
    assert run["provider"]["network_access"] is False
    assert run["output_maturity_ceiling"] == "proposal"
    assert run["master_schema_write_allowed"] is False


def test_run_rejects_a_plan_changed_after_authorization() -> None:
    suggestion = build_assistant_suggestion(
        suggestion_id="suggestion-run-2",
        role="minimum_sufficient_material",
        scope=SCOPE,
        summary="Select material.",
    )
    plan = build_assistance_plan(
        plan_id="plan-run-2", suggestion=suggestion, evidence_refs=["evidence-1"]
    )
    grant = build_assistance_grant(
        grant_id="grant-run-2", plan=plan, approved_by="analyst-1", analyst_confirmed=True
    )
    changed_plan = {**plan, "evidence_refs": ["evidence-2"]}
    with pytest.raises(ValueError, match="plan changed after authorization"):
        build_assistance_run(
            run_id="run-2",
            plan=changed_plan,
            grant=grant,
            entry_point="api",
            idempotency_key="attempt-1",
            correlation_id="correlation-2",
        )


def test_external_providers_fail_closed_until_configured() -> None:
    profiles = {row["provider_id"]: row for row in assistance_provider_profiles()}
    assert profiles["local_datascene"]["ready"] is True
    assert profiles["external_api"]["ready"] is False
    assert profiles["mcp_client"]["ready"] is False
    assert profiles["external_api"]["configuration_status"] == "operator_configuration_required"


@pytest.mark.parametrize(
    "role",
    [
        "minimum_sufficient_material",
        "artifact_knowledge_search_collection",
        "significance_relevance_explanation",
    ],
)
def test_requested_assistance_roles_are_supported(role: str) -> None:
    assert build_assistant_suggestion(
        suggestion_id=f"suggestion-{role}",
        role=role,
        scope=SCOPE,
        summary="Analyst-facing proposal",
    )["role"] == role


def test_only_confirmed_source_evidence_can_enter_detector_learning() -> None:
    projection = build_learning_projection(
        projection_id="learning-1",
        target="detector",
        scope=SCOPE,
        canonical_decision=confirmed_decision(),
        source_evidence_refs=["evidence-2", "evidence-1", "evidence-1"],
        approved_by="analyst-1",
    )

    assert projection["eligible"] is True
    assert projection["source_evidence_refs"] == ["evidence-1", "evidence-2"]
    assert projection["input_authority"] == "analyst_confirmed_source_evidence"
    assert "model_response" in projection["excluded_input_kinds"]


@pytest.mark.parametrize(
    "target",
    [
        "cost_quality_workflow_optimization",
        "minimum_sufficient_material_selection",
        "artifact_knowledge_search_collection",
        "governed_reporting_significance_relevance_explanation",
        "user_needs_understanding",
    ],
)
def test_assistance_learning_uses_the_complete_confirmed_data_package(target: str) -> None:
    projection = build_learning_projection(
        projection_id=f"learning-{target}",
        target=target,
        scope=SCOPE,
        canonical_decision=confirmed_decision(),
        source_evidence_refs=["evidence-1"],
        confirmed_data_refs=["confirmed-output-2", "confirmed-output-1"],
        consent_refs=["consent-1"] if target == "user_needs_understanding" else [],
        approved_by="analyst-1",
    )

    assert projection["confirmed_data_refs"] == [
        "confirmed-output-1",
        "confirmed-output-2",
    ]
    assert projection["input_authority"] == "analyst_confirmed_source_evidence"


def test_assistance_learning_rejects_an_incomplete_confirmed_data_package() -> None:
    with pytest.raises(LearningProjectionError, match="complete confirmed data package"):
        build_learning_projection(
            projection_id="learning-incomplete-workflow",
            target="cost_quality_workflow_optimization",
            scope=SCOPE,
            canonical_decision=confirmed_decision(),
            source_evidence_refs=["evidence-1"],
            approved_by="analyst-1",
        )


def test_user_communication_is_collected_but_not_raw_learning_material() -> None:
    record = build_user_communication_record(
        communication_id="communication-1",
        scope=SCOPE,
        question_or_message="How can I inspect only the relevant scenes?",
        purposes=["deliver_requested_assistance", "user_needs_research"],
        consent_status="granted",
        retention="until_withdrawn",
    )

    assert record["learning_eligible"] is False
    assert record["user_accessible"] is True
    assert record["deletion_supported"] is True


def test_user_needs_collection_and_learning_require_consent() -> None:
    with pytest.raises(ValueError, match="explicit consent"):
        build_user_communication_record(
            communication_id="communication-2",
            scope=SCOPE,
            question_or_message="A question",
            purposes=["user_needs_research"],
            consent_status="declined",
        )

    with pytest.raises(LearningProjectionError, match="explicit consent references"):
        build_learning_projection(
            projection_id="learning-user-needs",
            target="user_needs_understanding",
            scope=SCOPE,
            canonical_decision=confirmed_decision(),
            source_evidence_refs=["evidence-1"],
            confirmed_data_refs=["confirmed-user-need-1"],
            approved_by="analyst-1",
        )


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("authority", "model_generated"),
        ("maturity", "proposal"),
        ("review_status", "rejected"),
        ("validity", "stale"),
        ("projection_status", "inactive"),
    ],
)
def test_unconfirmed_rejected_or_model_authority_cannot_enter_learning(field, value) -> None:
    with pytest.raises(LearningProjectionError):
        build_learning_projection(
            projection_id="learning-rejected",
            target="multimodal_node_edge_interaction",
            scope=SCOPE,
            canonical_decision=confirmed_decision(**{field: value}),
            source_evidence_refs=["evidence-1"],
            approved_by="analyst-1",
        )


def test_raw_traffic_is_not_an_accepted_learning_target() -> None:
    with pytest.raises(LearningProjectionError, match="unsupported learning target"):
        build_learning_projection(
            projection_id="learning-traffic",
            target="mcp_traffic",
            scope=SCOPE,
            canonical_decision=confirmed_decision(),
            source_evidence_refs=["evidence-1"],
            approved_by="analyst-1",
        )


def test_analysis_and_selection_scopes_require_hermeneutic_and_source_revisions() -> None:
    with pytest.raises(LearningProjectionError, match="hermeneutic_context_id"):
        validate_effective_scope(
            {"level": "analysis", "project_id": "p", "analysis_id": "a"}
        )
    with pytest.raises(LearningProjectionError, match="source_revision"):
        validate_effective_scope(
            {
                "level": "source",
                "project_id": "p",
                "analysis_id": "a",
                "hermeneutic_context_id": "h",
                "source_id": "s",
            }
        )


def test_restrained_assistant_settings_preserve_non_negotiable_governance() -> None:
    defaults = default_assistance_settings(scope_id="analysis-1")
    assert defaults["preferred_provider_id"] == "local_datascene"
    assert defaults["learning_consent"] == "confirmed_decisions_only"
    settings = validate_assistance_settings(
        {
            "preferred_provider_id": "local_datascene",
            "disclosure_mode": "local_only",
            "retention": "session",
            "learning_consent": "confirmed_decisions_only",
            "cost_limits": {"per_turn": 1.5, "monthly": 20},
            "audit": {"retain_receipts": True, "retain_prompts_with_analysis": False},
            "governance": {"master_schema_write_from_chat": True},
        },
        scope_id="analysis-1",
    )
    assert settings["retention"] == "session"
    assert settings["audit"]["retain_prompts_with_analysis"] is False
    assert settings["governance"]["master_schema_write_from_chat"] is False
    assert settings["governance"]["raw_traffic_learning_eligible"] is False


def test_traffic_provenance_is_content_free_and_never_learning_material() -> None:
    record = build_traffic_provenance(
        traffic_id="traffic-1", correlation_id="correlation-1", channel="api",
        scope=SCOPE, provider_id="external_api", destination="approved_api",
        started_at="2026-11-28T10:00:00+00:00", completed_at="2026-11-28T10:00:01+00:00",
        duration_ms=1000, request_material={"prompt": "sensitive prompt"},
        response_material={"answer": "sensitive answer"}, response_state="succeeded",
        disclosed_record_refs=["evidence:1"], disclosed_record_digests=["sha256:abc"],
    )
    assert record["request_digest"].startswith("sha256:")
    assert record["response_digest"].startswith("sha256:")
    assert "sensitive prompt" not in str(record)
    assert "sensitive answer" not in str(record)
    assert record["raw_payload_retained"] is False
    assert record["learning_eligible"] is False


def test_legacy_assistant_state_migrates_without_inventing_consent_or_authority() -> None:
    status = {"analysis_id": "analysis-legacy", "assistant_settings": {"retention": "project"}}
    migrated = migrate_assistant_analysis_state(status)
    assert migrated["assistant_settings"]["learning_consent"] == "confirmed_decisions_only"
    assert migrated["assistant_communication_consent"]["consent_status"] == "not_requested"
    assert migrated["assistant_record_migration"]["authority_inferred"] is False
    assert migrated["assistant_record_migration"]["consent_inferred"] is False
    assert migrated["assistant_conversation_record"] == []


def test_governed_communication_deletion_redacts_prompts_and_is_idempotent() -> None:
    status = {
        "assistant_user_communications": [{"communication_id": "c-1", "question_or_message": "private question"}],
        "assistant_conversation_record": [{"turn_id": "t-1", "prompt": "private question"}],
    }
    first = redact_assistant_communications(status, deleted_at="2026-11-29T10:00:00Z", deleted_by="analyst", reason="withdrawn")
    second = redact_assistant_communications(status, deleted_at="2026-11-29T10:01:00Z", deleted_by="analyst", reason="withdrawn")
    assert first["deleted_count"] == 1
    assert second["deleted_count"] == 0
    assert len(status["assistant_user_communication_tombstones"]) == 1
    assert status["assistant_conversation_record"][0]["prompt"] == "[governed deletion]"
    assert "private question" not in str(status)
