"""Governed Datascene boundary for LLM, API, and MCP assistance.

Traffic is provenance.  It is never learning material by itself.  Only an
explicit analyst-confirmed canonical decision can be projected into one of
Datascene's approved learning targets.
"""

from __future__ import annotations

from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import json
from typing import Any, Mapping, Sequence


SCHEMA = "datascene.llm_mcp_bridge.v0.2"
LEARNING_PROJECTION_SCHEMA = "datascene.learning_projection.v0.1"

LEARNING_TARGETS = frozenset(
    {
        "detector",
        "multimodal_node_edge_interaction",
        "significance_relevance_report",
        "cost_quality_workflow_optimization",
        "minimum_sufficient_material_selection",
        "artifact_knowledge_search_collection",
        "governed_reporting_significance_relevance_explanation",
        "user_needs_understanding",
    }
)

ASSISTANCE_LEARNING_TARGETS = frozenset(
    {
        "cost_quality_workflow_optimization",
        "minimum_sufficient_material_selection",
        "artifact_knowledge_search_collection",
        "governed_reporting_significance_relevance_explanation",
        "user_needs_understanding",
    }
)

ASSISTANT_ROLES = frozenset(
    {
        "workflow_cost_quality_optimization",
        "minimum_sufficient_material",
        "artifact_knowledge_search_collection",
        "rephrase_confirmed_finding",
        "summarize_confirmed_graph",
        "candidate_for_analyst_review",
        "governed_report_draft",
        "significance_relevance_explanation",
    }
)

ROLE_PLAN_STEPS = {
    "workflow_cost_quality_optimization": (
        "inventory_confirmed_inputs",
        "compare_bounded_workflow_options",
        "estimate_cost_quality_tradeoffs",
        "present_recommended_workflow_for_review",
    ),
    "minimum_sufficient_material": (
        "inventory_available_material",
        "identify_evidence_bearing_segments",
        "test_coverage_and_missingness",
        "present_minimum_sufficient_selection_for_review",
    ),
    "artifact_knowledge_search_collection": (
        "define_search_and_collection_criteria",
        "search_authorized_sources",
        "deduplicate_and_trace_candidates",
        "present_collected_artefacts_for_review",
    ),
    "governed_report_draft": (
        "resolve_confirmed_findings",
        "link_source_evidence",
        "draft_human_language_report",
        "present_report_for_review",
    ),
    "significance_relevance_explanation": (
        "resolve_confirmed_findings",
        "identify_governed_context",
        "draft_significance_and_relevance_explanation",
        "present_explanation_for_review",
    ),
    "rephrase_confirmed_finding": (
        "resolve_confirmed_finding",
        "preserve_claim_and_citations",
        "draft_alternative_wording",
        "present_wording_for_review",
    ),
    "summarize_confirmed_graph": (
        "resolve_confirmed_nodes_and_edges",
        "preserve_conflicts_and_missingness",
        "draft_graph_summary",
        "present_summary_for_review",
    ),
    "candidate_for_analyst_review": (
        "resolve_bounded_candidate_material",
        "link_supporting_and_opposing_evidence",
        "prepare_candidate_without_promotion",
        "present_candidate_for_review",
    ),
}

ASSISTANCE_PROVIDER_PROFILES = {
    "local_datascene": {
        "provider_id": "local_datascene",
        "label": "Datascene local governed assistance",
        "mode": "deterministic_local",
        "ready": True,
        "network_access": False,
        "destinations": ["local"],
        "configuration_status": "ready",
    },
    "external_api": {
        "provider_id": "external_api",
        "label": "External API provider",
        "mode": "external_api",
        "ready": False,
        "network_access": True,
        "destinations": ["approved_api"],
        "configuration_status": "operator_configuration_required",
    },
    "mcp_client": {
        "provider_id": "mcp_client",
        "label": "Approved MCP client",
        "mode": "mcp",
        "ready": False,
        "network_access": True,
        "destinations": ["approved_mcp"],
        "configuration_status": "operator_configuration_required",
    },
}

ASSISTANCE_SETTING_SECTIONS = (
    "models",
    "context_and_evidence",
    "network_and_disclosure",
    "cost_and_quality",
    "retention_and_consent",
    "governance_and_learning",
    "audit_and_export",
)


class LearningProjectionError(ValueError):
    """Raised when non-governed material is offered to Datascene learning."""


def assistance_provider_profiles() -> list[dict[str, Any]]:
    """Return public readiness metadata without credentials or secret material."""
    from .assistant_provider_adapters import provider_readiness

    profiles = []
    for key in sorted(ASSISTANCE_PROVIDER_PROFILES):
        profile = deepcopy(ASSISTANCE_PROVIDER_PROFILES[key])
        if key != "local_datascene":
            runtime = provider_readiness(key)
            if runtime.get("ready") or profile.get("ready") is not True:
                profile.update(runtime)
        profiles.append(profile)
    return profiles


def build_assistance_settings_manifest() -> dict[str, Any]:
    """Describe the complete under-the-hood surface behind the simple chat UI."""

    return {
        "schema": SCHEMA,
        "kind": "assistance_settings_manifest",
        "default_interface": {
            "controls": ["model_choice", "chat_field"],
            "advanced_controls_location": "settings",
        },
        "sections": list(ASSISTANCE_SETTING_SECTIONS),
        "providers": assistance_provider_profiles(),
        "assistant_roles": sorted(ASSISTANT_ROLES),
        "learning_targets": sorted(LEARNING_TARGETS),
        "governance": {
            "explicit_context_only": True,
            "source_links_required": True,
            "analyst_confirmation_required": True,
            "master_schema_write_from_chat": False,
            "raw_traffic_learning_eligible": False,
            "raw_communication_learning_eligible": False,
        },
    }


def default_assistance_settings(*, scope_id: str = "installation") -> dict[str, Any]:
    """Return restrained, safe defaults for the analyst-facing settings view."""
    return {
        "schema": "datascene.assistance_settings.v0.1",
        "scope_id": _text(scope_id) or "installation",
        "preferred_provider_id": "local_datascene",
        "disclosure_mode": "authorize_each_network_turn",
        "retention": "project",
        "learning_consent": "confirmed_decisions_only",
        "cost_limits": {"per_turn": 0.0, "monthly": 0.0, "currency": "EUR"},
        "audit": {
            "retain_receipts": True,
            "retain_prompts_with_analysis": True,
            "export_enabled": True,
        },
        "governance": {
            "master_schema_write_from_chat": False,
            "raw_traffic_learning_eligible": False,
            "confirmed_learning_only": True,
        },
    }


def validate_assistance_settings(payload: Mapping[str, Any], *, scope_id: str) -> dict[str, Any]:
    """Validate editable preferences without accepting secrets or weaker governance."""
    settings = default_assistance_settings(scope_id=scope_id)
    provider_id = _text(payload.get("preferred_provider_id")) or "local_datascene"
    if provider_id not in ASSISTANCE_PROVIDER_PROFILES:
        raise ValueError("unknown assistant provider")
    retention = _text(payload.get("retention")) or "project"
    if retention not in {"session", "project", "until_withdrawn"}:
        raise ValueError("unsupported assistant retention policy")
    consent = _text(payload.get("learning_consent")) or "confirmed_decisions_only"
    if consent not in {"none", "confirmed_decisions_only", "user_needs_with_consent"}:
        raise ValueError("unsupported learning consent")
    disclosure = _text(payload.get("disclosure_mode")) or "authorize_each_network_turn"
    if disclosure not in {"local_only", "authorize_each_network_turn"}:
        raise ValueError("unsupported disclosure policy")
    raw_costs = payload.get("cost_limits") if isinstance(payload.get("cost_limits"), Mapping) else {}
    costs = {}
    for key in ("per_turn", "monthly"):
        try:
            value = float(raw_costs.get(key, 0.0))
        except (TypeError, ValueError) as exc:
            raise ValueError(f"invalid {key} cost limit") from exc
        if value < 0:
            raise ValueError(f"{key} cost limit cannot be negative")
        costs[key] = value
    raw_audit = payload.get("audit") if isinstance(payload.get("audit"), Mapping) else {}
    settings.update({
        "preferred_provider_id": provider_id,
        "disclosure_mode": disclosure,
        "retention": retention,
        "learning_consent": consent,
        "cost_limits": {**costs, "currency": "EUR"},
        "audit": {
            "retain_receipts": raw_audit.get("retain_receipts") is not False,
            "retain_prompts_with_analysis": raw_audit.get("retain_prompts_with_analysis") is not False,
            "export_enabled": raw_audit.get("export_enabled") is not False,
        },
    })
    return settings


def migrate_assistant_analysis_state(status: dict[str, Any]) -> dict[str, Any]:
    """Bring persisted assistant records onto the current bounded contract.

    This migration is deliberately additive.  It does not invent consent,
    authority, evidence, or canonical decisions for older analyses.
    """
    analysis_id = _text(status.get("analysis_id")) or "installation"
    changed: list[str] = []
    settings = status.get("assistant_settings")
    if not isinstance(settings, Mapping):
        status["assistant_settings"] = default_assistance_settings(scope_id=analysis_id)
        changed.append("assistant_settings")
    elif settings.get("schema") != "datascene.assistance_settings.v0.1":
        status["assistant_settings"] = validate_assistance_settings(settings, scope_id=analysis_id)
        changed.append("assistant_settings")

    list_fields = {
        "assistant_conversation_record": 500,
        "assistant_user_communications": 500,
        "assistant_user_communication_tombstones": 500,
        "assistant_traffic_records": 1000,
        "assistant_workflow_results": 250,
        "confirmed_learning_projections": 1000,
    }
    for field, limit in list_fields.items():
        value = status.get(field)
        if value is None:
            status[field] = []
            changed.append(field)
        elif not isinstance(value, list):
            status[field] = []
            changed.append(field)
        elif len(value) > limit:
            status[field] = value[-limit:]
            changed.append(field)

    consent = status.get("assistant_communication_consent")
    if not isinstance(consent, Mapping):
        status["assistant_communication_consent"] = {
            "schema": "datascene.user_communication_consent.v0.1",
            "consent_id": f"consent:{analysis_id}:user-needs",
            "analysis_id": analysis_id,
            "purposes": ["deliver_requested_assistance"],
            "consent_status": "not_requested",
            "retention": "project",
            "learning_eligible": False,
        }
        changed.append("assistant_communication_consent")

    status["assistant_record_schema"] = "datascene.assistant_analysis_state.v0.2"
    status["assistant_record_migration"] = {
        "schema": "datascene.assistant_record_migration.v0.1",
        "changed_fields": sorted(set(changed)),
        "authority_inferred": False,
        "consent_inferred": False,
    }
    return status


def redact_assistant_communications(
    status: dict[str, Any], *, deleted_at: str, deleted_by: str, reason: str
) -> dict[str, Any]:
    """Remove retained user text while preserving content-free audit proof."""
    communications = status.get("assistant_user_communications")
    communications = communications if isinstance(communications, list) else []
    tombstones = status.get("assistant_user_communication_tombstones")
    tombstones = tombstones if isinstance(tombstones, list) else []
    existing_ids = {str(item.get("communication_id")) for item in tombstones if isinstance(item, Mapping)}
    for record in communications:
        if not isinstance(record, Mapping):
            continue
        communication_id = _text(record.get("communication_id"))
        if communication_id in existing_ids:
            continue
        raw = str(record.get("question_or_message") or "")
        tombstones.append({
            "communication_id": communication_id,
            "content_digest": "sha256:" + hashlib.sha256(raw.encode()).hexdigest(),
            "deleted_at": deleted_at,
            "deleted_by": deleted_by,
            "reason": reason,
            "raw_content_retained": False,
        })
    for turn in status.get("assistant_conversation_record") or []:
        if isinstance(turn, dict) and turn.get("prompt") not in {None, "[governed deletion]"}:
            turn["prompt"] = "[governed deletion]"
            turn["prompt_deleted_at"] = deleted_at
    status["assistant_user_communications"] = []
    status["assistant_user_communication_tombstones"] = tombstones[-500:]
    return {
        "deleted_count": len(communications),
        "tombstones": status["assistant_user_communication_tombstones"],
        "raw_content_retained": False,
    }


def build_context_bundle(
    *,
    context_id: str,
    scope: Mapping[str, Any],
    attachment_refs: Sequence[str],
    panel_id: str | None = None,
    source_revision: str | None = None,
    attachment_records: Sequence[Mapping[str, Any]] = (),
) -> dict[str, Any]:
    """Create the explicit, inspectable context attached to one assistant turn."""

    references = sorted({_text(ref) for ref in attachment_refs if _text(ref)})
    return {
        "schema": SCHEMA,
        "kind": "assistant_context_bundle",
        "context_id": _required_text({"context_id": context_id}, "context_id"),
        "scope": validate_effective_scope(scope),
        "panel_id": _text(panel_id),
        "attachment_refs": references,
        "attachment_records": [
            deepcopy(dict(record))
            for record in attachment_records
            if _text(record.get("ref")) in references
        ],
        "source_revision": _text(source_revision),
        "attachment_mode": "explicit",
        "follows_panel_navigation": False,
        "user_editable": True,
    }


def build_assistant_response(
    *,
    response_id: str,
    scope: Mapping[str, Any],
    model_id: str,
    answer: str,
    context_ref: str,
    evidence_refs: Sequence[str] = (),
    missing_information: Sequence[str] = (),
    proposed_action_refs: Sequence[str] = (),
    provider_invoked: bool = False,
    claim_status: str = "withheld_missing_evidence",
) -> dict[str, Any]:
    """Represent a source-aware response without granting canonical authority."""

    if claim_status not in {"source_supported", "withheld_missing_evidence", "workflow_guidance"}:
        raise ValueError("unsupported assistant response claim status")
    generated_at = datetime.now(timezone.utc).isoformat()
    return {
        "schema": SCHEMA,
        "kind": "assistant_response",
        "response_id": _required_text({"response_id": response_id}, "response_id"),
        "scope": validate_effective_scope(scope),
        "model_id": _required_text({"model_id": model_id}, "model_id"),
        "context_ref": _required_text({"context_ref": context_ref}, "context_ref"),
        "answer": _required_text({"answer": answer}, "answer"),
        "evidence_refs": sorted({_text(ref) for ref in evidence_refs if _text(ref)}),
        "missing_information": [value for value in (_text(v) for v in missing_information) if value],
        "proposed_action_refs": sorted({_text(ref) for ref in proposed_action_refs if _text(ref)}),
        "provider_invoked": bool(provider_invoked),
        "claim_status": claim_status,
        "generated_at": generated_at,
        "maturity": "proposal",
        "canonical_authority": False,
        "master_schema_write_allowed": False,
        "learning_eligible": False,
        "disclosure_receipt": {
            "destination": "local",
            "network_access": False,
            "analyst_authorized": True,
            "attachment_refs": [],
            "disclosed_at": generated_at,
            "authorization_scope": "single_turn",
        },
    }


def execute_assistant_response(
    *,
    response_id: str,
    provider_id: str,
    prompt: str,
    context: Mapping[str, Any],
    disclosure_authorized: bool = False,
    correlation_id: str = "",
    target_id: str = "",
) -> dict[str, Any]:
    """Invoke a ready provider through a fail-closed source-evidence boundary.

    The native provider intentionally produces no analytical claim unless
    resolved governed evidence is supplied. Reference identifiers alone prove
    provenance, not the content of a claim.
    """

    provider = next((item for item in assistance_provider_profiles() if item.get("provider_id") == provider_id), None)
    if provider is None:
        raise ValueError("unknown assistance provider")
    if not provider["ready"]:
        raise ValueError(f"provider is not ready: {provider['configuration_status']}")
    if provider["network_access"] and not disclosure_authorized:
        raise ValueError("explicit analyst authorization is required for network disclosure")
    if context.get("kind") != "assistant_context_bundle":
        raise ValueError("an explicit assistant context bundle is required")
    question = _required_text({"prompt": prompt}, "prompt")
    scope = validate_effective_scope(dict(context.get("scope") or {}))
    context_ref = _required_text(context, "context_id")
    references = sorted({_text(ref) for ref in context.get("attachment_refs") or [] if _text(ref)})
    evidence = [
        ref for ref in references
        if ref.startswith(("evidence:", "canonical:", "decision:", "node:", "edge:"))
    ]
    resolution = context.get("resolved_evidence") if isinstance(context.get("resolved_evidence"), Mapping) else {}
    resolved_records = [dict(item) for item in resolution.get("resolved_records") or [] if isinstance(item, Mapping)]
    resolved_refs = sorted({_text(item.get("ref")) for item in resolved_records if _text(item.get("ref"))})
    external_result = None
    if provider_id != "local_datascene" and resolved_records:
        from .assistant_provider_adapters import execute_provider, provider_config
        if provider_config(provider_id) is not None:
            external_result = execute_provider(
                provider_id, prompt=question, evidence=resolved_records,
                correlation_id=_text(correlation_id) or response_id,
                target_id=_text(target_id),
            )
    if external_result is not None:
        answer = str(external_result["answer"])
        evidence = resolved_refs
        missing = []
        claim_status = "source_supported"
    elif resolved_records:
        summaries = []
        for item in resolved_records[:8]:
            label = _text(item.get("label")) or _text(item.get("ref")) or "Evidence"
            content = (_text(item.get("content")) or "")[:1200]
            summaries.append(f"- {label}: {content}")
        answer = (
            f"I resolved {len(resolved_records)} explicitly attached governed record"
            f"{'s' if len(resolved_records) != 1 else ''} without widening the requested scope.\n\n"
            + "\n".join(summaries)
            + "\n\nThese contents can support a bounded analysis or workflow proposal; they do not change Master Schema authority."
        )
        evidence = resolved_refs
        missing = []
        claim_status = "source_supported"
    elif evidence:
        answer = (
            "The governed references are attached, but their resolved record contents "
            "were not supplied to this provider. I will not infer an analytical answer "
            "from identifiers alone. Open or attach the source-linked records to continue."
        )
        missing = ["resolved governed evidence record contents"]
        claim_status = "withheld_missing_evidence"
    else:
        answer = (
            "I cannot make a source-supported analytical claim from the current analysis "
            "and clock position alone. Attach a governed evidence record, node, edge, or "
            "confirmed decision to continue."
        )
        missing = ["governed source evidence"]
        claim_status = "withheld_missing_evidence"
    response = build_assistant_response(
        response_id=response_id,
        scope=scope,
        model_id=_text(target_id) or provider_id,
        answer=answer,
        context_ref=context_ref,
        evidence_refs=evidence,
        missing_information=missing,
        provider_invoked=True,
        claim_status=claim_status,
    )
    response["request_summary"] = question
    response["provider"] = deepcopy(provider)
    response["disclosure_receipt"] = {
        "destination": provider["destinations"][0],
        "network_access": bool(provider["network_access"]),
        "analyst_authorized": bool(disclosure_authorized) if provider["network_access"] else True,
        "attachment_refs": references,
        "disclosed_at": response["generated_at"],
        "authorization_scope": "single_turn",
    }
    response["evidence_resolution_receipt"] = deepcopy(resolution.get("resolution_receipt") or {})
    if external_result is not None:
        response["provider_execution"] = {
            "normalized": True,
            "model": external_result["model"],
            "usage": deepcopy(external_result["usage"]),
            "estimated_cost": deepcopy(external_result["estimated_cost"]),
            "duration_ms": external_result["duration_ms"],
        }
    return response


def build_assistant_turn_record(
    *,
    turn_id: str,
    analysis_id: str,
    prompt: str,
    context: Mapping[str, Any],
    response: Mapping[str, Any],
) -> dict[str, Any]:
    """Build the durable, inspectable analysis record for one chat turn.

    Conversation is audit material, not canonical analysis truth and not a
    learning example. Promotion remains a separate analyst-confirmed action.
    """

    return {
        "schema": SCHEMA,
        "kind": "assistant_turn_record",
        "turn_id": _required_text({"turn_id": turn_id}, "turn_id"),
        "analysis_id": _required_text({"analysis_id": analysis_id}, "analysis_id"),
        "recorded_at": datetime.now(timezone.utc).isoformat(),
        "prompt": _required_text({"prompt": prompt}, "prompt"),
        "context": deepcopy(dict(context)),
        "response": deepcopy(dict(response)),
        "evidence_refs": sorted({_text(ref) for ref in response.get("evidence_refs") or [] if _text(ref)}),
        "canonical_authority": False,
        "master_schema_write_allowed": False,
        "learning_eligible": False,
        "analyst_confirmation_required_for_promotion": True,
    }


def build_traffic_provenance(
    *,
    traffic_id: str,
    correlation_id: str,
    channel: str,
    scope: Mapping[str, Any],
    provider_id: str,
    destination: str,
    started_at: str,
    completed_at: str,
    duration_ms: float,
    request_material: Mapping[str, Any],
    response_state: str,
    response_material: Mapping[str, Any] | None = None,
    disclosed_record_refs: Sequence[str] = (),
    disclosed_record_digests: Sequence[str] = (),
    failure_code: str | None = None,
    usage: Mapping[str, Any] | None = None,
    estimated_cost: Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    """Create a content-free transport receipt suitable for durable audit.

    Request and response bodies are reduced to deterministic digests here and
    are never copied into the record. Traffic remains permanently ineligible
    for learning, including successful model responses.
    """
    if channel not in {"internal", "api", "mcp"}:
        raise ValueError("unsupported traffic channel")
    if destination not in {"local", "approved_api", "approved_mcp"}:
        raise ValueError("unsupported traffic destination")
    if response_state not in {"succeeded", "failed", "cancelled", "withheld"}:
        raise ValueError("unsupported traffic response state")

    def digest(value: Mapping[str, Any]) -> str:
        encoded = json.dumps(dict(value), sort_keys=True, separators=(",", ":"), default=str).encode("utf-8")
        return f"sha256:{hashlib.sha256(encoded).hexdigest()}"

    record = {
        "schema": SCHEMA,
        "kind": "traffic_provenance",
        "traffic_id": _required_text({"traffic_id": traffic_id}, "traffic_id"),
        "correlation_id": _required_text({"correlation_id": correlation_id}, "correlation_id"),
        "channel": channel,
        "scope": validate_effective_scope(scope),
        "provider_id": _required_text({"provider_id": provider_id}, "provider_id"),
        "destination": destination,
        "started_at": _required_text({"started_at": started_at}, "started_at"),
        "completed_at": _required_text({"completed_at": completed_at}, "completed_at"),
        "duration_ms": max(0.0, round(float(duration_ms), 3)),
        "request_digest": digest(request_material),
        "response_state": response_state,
        "disclosed_record_refs": sorted({_text(ref) for ref in disclosed_record_refs if _text(ref)}),
        "disclosed_record_digests": sorted({_text(value) for value in disclosed_record_digests if _text(value)}),
        "raw_payload_retained": False,
        "learning_eligible": False,
    }
    if response_material is not None:
        record["response_digest"] = digest(response_material)
    if _text(failure_code):
        record["failure_code"] = _text(failure_code)
    if usage is not None:
        record["usage"] = deepcopy(dict(usage))
    if estimated_cost is not None:
        record["estimated_cost"] = deepcopy(dict(estimated_cost))
    return record


def build_proposed_action(
    *,
    action_id: str,
    scope: Mapping[str, Any],
    action_type: str,
    target_refs: Sequence[str],
    summary: str,
) -> dict[str, Any]:
    """Create an inspectable action handoff that cannot execute by itself."""

    if action_type not in {"navigate", "search", "collect", "annotate", "correct", "export", "run_workflow"}:
        raise ValueError("unsupported proposed action type")
    return {
        "schema": SCHEMA,
        "kind": "assistant_proposed_action",
        "action_id": _required_text({"action_id": action_id}, "action_id"),
        "scope": validate_effective_scope(scope),
        "action_type": action_type,
        "target_refs": sorted({_text(ref) for ref in target_refs if _text(ref)}),
        "summary": _required_text({"summary": summary}, "summary"),
        "status": "proposed",
        "requires_confirmation": True,
        "executes_automatically": False,
        "master_schema_write_allowed": False,
        "learning_eligible": False,
    }


def _text(value: Any) -> str | None:
    text = str(value).strip() if value is not None else ""
    return text or None


def _required_text(record: Mapping[str, Any], key: str) -> str:
    value = _text(record.get(key))
    if not value:
        raise LearningProjectionError(f"{key} is required")
    return value


def validate_effective_scope(scope: Mapping[str, Any]) -> dict[str, Any]:
    """Return a bounded execution scope suitable for retrieval enforcement."""

    level = _required_text(scope, "level")
    if level not in {
        "installation",
        "workspace",
        "project",
        "analysis",
        "source",
        "selection",
    }:
        raise LearningProjectionError(f"unsupported scope level: {level}")

    bounded = deepcopy(dict(scope))
    if level in {"project", "analysis", "source", "selection"}:
        _required_text(scope, "project_id")
    if level in {"analysis", "source", "selection"}:
        _required_text(scope, "analysis_id")
        _required_text(scope, "hermeneutic_context_id")
    if level in {"source", "selection"}:
        _required_text(scope, "source_id")
        _required_text(scope, "source_revision")
    if level == "selection":
        start = scope.get("start_seconds")
        end = scope.get("end_seconds")
        if not isinstance(start, (int, float)) or not isinstance(end, (int, float)):
            raise LearningProjectionError("selection scope requires numeric source times")
        if start < 0 or end <= start:
            raise LearningProjectionError("selection scope must have start < end")
    return bounded


def build_assistant_suggestion(
    *,
    suggestion_id: str,
    role: str,
    scope: Mapping[str, Any],
    summary: str,
    evidence_refs: Sequence[str] = (),
    expected_cost: Mapping[str, Any] | None = None,
    quality_implications: Sequence[str] = (),
) -> dict[str, Any]:
    """Build a non-executing, non-canonical assistant proposal."""

    if role not in ASSISTANT_ROLES:
        raise ValueError(f"unsupported assistant role: {role}")
    return {
        "schema": SCHEMA,
        "kind": "assistant_suggestion",
        "suggestion_id": suggestion_id,
        "role": role,
        "scope": validate_effective_scope(scope),
        "summary": summary,
        "evidence_refs": list(evidence_refs),
        "expected_cost": dict(expected_cost or {}),
        "quality_implications": list(quality_implications),
        "maturity": "proposal",
        "executes_automatically": False,
        "canonical_authority": False,
        "learning_eligible": False,
    }


def build_assistance_plan(
    *,
    plan_id: str,
    suggestion: Mapping[str, Any],
    evidence_refs: Sequence[str],
    cost_limit: Mapping[str, Any] | None = None,
    disclosure_destination: str = "local",
) -> dict[str, Any]:
    """Create an inspectable plan preview; this does not grant execution."""

    if suggestion.get("kind") != "assistant_suggestion":
        raise ValueError("an AI Tools assistant suggestion is required")
    if suggestion.get("maturity") != "proposal":
        raise ValueError("only a proposal can be planned")
    if suggestion.get("executes_automatically") is not False:
        raise ValueError("suggestion must prohibit automatic execution")
    role = _required_text(suggestion, "role")
    if role not in ROLE_PLAN_STEPS:
        raise ValueError(f"unsupported assistant role: {role}")
    references = sorted({_text(ref) for ref in evidence_refs if _text(ref)})
    scope = validate_effective_scope(dict(suggestion.get("scope") or {}))
    if disclosure_destination not in {"local", "approved_api", "approved_mcp"}:
        raise ValueError("unsupported disclosure destination")
    return {
        "schema": SCHEMA,
        "kind": "assistance_plan",
        "plan_id": plan_id,
        "suggestion_ref": _required_text(suggestion, "suggestion_id"),
        "role": role,
        "scope": scope,
        "steps": list(ROLE_PLAN_STEPS[role]),
        "evidence_refs": references,
        "cost_limit": dict(cost_limit or suggestion.get("expected_cost") or {}),
        "disclosure_preview": {
            "destination": disclosure_destination,
            "evidence_refs": references,
            "requires_separate_authorization": disclosure_destination != "local",
        },
        "quality_safeguards": [
            "source_evidence_required",
            "missingness_preserved",
            "analyst_review_required",
            "master_schema_write_prohibited",
        ],
        "status": "preview",
        "authorized": False,
        "executes_automatically": False,
        "canonical_authority": False,
        "learning_eligible": False,
    }


def build_assistance_grant(
    *,
    grant_id: str,
    plan: Mapping[str, Any],
    approved_by: str,
    analyst_confirmed: bool,
) -> dict[str, Any]:
    """Authorize one exact plan revision without starting its execution."""

    if not analyst_confirmed:
        raise ValueError("explicit analyst confirmation is required")
    if plan.get("kind") != "assistance_plan" or plan.get("status") != "preview":
        raise ValueError("an assistance plan preview is required")
    if plan.get("authorized") is not False or plan.get("executes_automatically") is not False:
        raise ValueError("only an unauthorized, non-executing plan can be granted")
    analyst = _text(approved_by)
    if not analyst:
        raise ValueError("approved_by is required")
    plan_id = _required_text(plan, "plan_id")
    plan_digest = assistance_plan_digest(plan)
    disclosure = dict(plan.get("disclosure_preview") or {})
    return {
        "schema": SCHEMA,
        "kind": "assistance_grant",
        "grant_id": grant_id,
        "plan_ref": plan_id,
        "plan_digest": plan_digest,
        "scope": validate_effective_scope(dict(plan.get("scope") or {})),
        "approved_evidence_refs": list(disclosure.get("evidence_refs") or []),
        "approved_cost_limit": dict(plan.get("cost_limit") or {}),
        "approved_destination": _required_text(disclosure, "destination"),
        "approved_by": analyst,
        "approved_at": datetime.now(timezone.utc).isoformat(),
        "status": "granted",
        "execution_started": False,
        "canonical_authority": False,
        "master_schema_write_allowed": False,
        "learning_eligible": False,
    }


def assistance_plan_digest(plan: Mapping[str, Any]) -> str:
    """Return the stable digest used to bind grants and runs to one exact plan."""

    canonical_plan = json.dumps(dict(plan), sort_keys=True, separators=(",", ":"))
    return "sha256:" + hashlib.sha256(canonical_plan.encode("utf-8")).hexdigest()


def build_assistance_run(
    *,
    run_id: str,
    plan: Mapping[str, Any],
    grant: Mapping[str, Any],
    entry_point: str,
    idempotency_key: str,
    correlation_id: str,
    provider_id: str = "local_datascene",
) -> dict[str, Any]:
    """Prepare a verified run receipt without dispatching provider traffic."""

    if plan.get("kind") != "assistance_plan":
        raise ValueError("an assistance plan is required")
    if grant.get("kind") != "assistance_grant" or grant.get("status") != "granted":
        raise ValueError("an active assistance grant is required")
    if grant.get("plan_ref") != plan.get("plan_id"):
        raise ValueError("grant does not reference this plan")
    expected_digest = assistance_plan_digest(plan)
    if grant.get("plan_digest") != expected_digest:
        raise ValueError("plan changed after authorization")
    if grant.get("execution_started") is not False:
        raise ValueError("grant is already associated with execution")
    if entry_point not in {"internal", "api", "mcp"}:
        raise ValueError("unsupported run entry point")
    provider = next((item for item in assistance_provider_profiles() if item.get("provider_id") == provider_id), None)
    if provider is None:
        raise ValueError("unknown assistance provider")
    approved_destination = str(grant.get("approved_destination") or "")
    if approved_destination not in provider["destinations"]:
        raise ValueError("provider does not support the authorized destination")
    if not provider["ready"]:
        raise ValueError(
            f"provider is not ready: {provider['configuration_status']}"
        )
    key = _text(idempotency_key)
    correlation = _text(correlation_id)
    if not key or not correlation:
        raise ValueError("idempotency_key and correlation_id are required")
    return {
        "schema": SCHEMA,
        "kind": "assistance_run",
        "run_id": run_id,
        "plan_ref": _required_text(plan, "plan_id"),
        "plan_digest": expected_digest,
        "grant_ref": _required_text(grant, "grant_id"),
        "scope": validate_effective_scope(dict(plan.get("scope") or {})),
        "entry_point": entry_point,
        "idempotency_key": key,
        "correlation_id": correlation,
        "provider": deepcopy(provider),
        "state": "prepared",
        "prepared_at": datetime.now(timezone.utc).isoformat(),
        "network_dispatched": False,
        "provider_invoked": False,
        "output_maturity_ceiling": "proposal",
        "master_schema_write_allowed": False,
        "learning_eligible": False,
    }


def build_user_communication_record(
    *,
    communication_id: str,
    scope: Mapping[str, Any],
    question_or_message: str,
    purposes: Sequence[str],
    consent_status: str,
    retention: str = "session",
) -> dict[str, Any]:
    """Collect user communication without making raw text learning-eligible."""

    allowed_purposes = {"deliver_requested_assistance", "user_needs_research"}
    normalized_purposes = sorted({_text(value) for value in purposes if _text(value)})
    if not normalized_purposes or not set(normalized_purposes).issubset(allowed_purposes):
        raise ValueError("unsupported or missing communication purpose")
    if consent_status not in {"not_requested", "granted", "declined", "withdrawn"}:
        raise ValueError("unsupported consent status")
    if "user_needs_research" in normalized_purposes and consent_status != "granted":
        raise ValueError("user-needs research requires explicit consent")
    if retention not in {"session", "project", "until_withdrawn"}:
        raise ValueError("unsupported communication retention")
    message = _text(question_or_message)
    if not message:
        raise ValueError("question_or_message is required")
    return {
        "schema": SCHEMA,
        "kind": "user_communication",
        "communication_id": communication_id,
        "scope": validate_effective_scope(scope),
        "question_or_message": message,
        "purposes": normalized_purposes,
        "consent_status": consent_status,
        "retention": retention,
        "user_accessible": True,
        "deletion_supported": True,
        "learning_eligible": False,
    }


def build_learning_projection(
    *,
    projection_id: str,
    target: str,
    scope: Mapping[str, Any],
    canonical_decision: Mapping[str, Any],
    source_evidence_refs: Sequence[str],
    confirmed_data_refs: Sequence[str] = (),
    consent_refs: Sequence[str] = (),
    approved_by: str,
) -> dict[str, Any]:
    """Project a confirmed decision—not model traffic—into approved learning.

    The function deliberately accepts no prompt, model response, candidate, or
    transport payload.  Those records can be linked in the audit ledger but
    cannot serve as learning material.
    """

    if target not in LEARNING_TARGETS:
        raise LearningProjectionError(f"unsupported learning target: {target}")
    if canonical_decision.get("schema") != "vaa1.canonical_decision.v0":
        raise LearningProjectionError("a Datascene canonical decision is required")
    if canonical_decision.get("authority") not in {
        "explicit_user_correction", "explicit_user_confirmation"
    }:
        raise LearningProjectionError("learning requires explicit user authority")
    if canonical_decision.get("maturity") != "analyst_confirmed":
        raise LearningProjectionError("learning requires analyst-confirmed maturity")
    if canonical_decision.get("review_status") != "accepted":
        raise LearningProjectionError("learning requires an accepted review")
    if canonical_decision.get("validity") != "current":
        raise LearningProjectionError("learning requires a current decision")
    if canonical_decision.get("projection_status") != "active":
        raise LearningProjectionError("learning requires an active projection")

    decision_id = _required_text(canonical_decision, "decision_id")
    analyst = _text(approved_by)
    if not analyst:
        raise LearningProjectionError("approved_by is required")
    evidence = sorted({_text(ref) for ref in source_evidence_refs if _text(ref)})
    if not evidence:
        raise LearningProjectionError("source evidence is required")
    confirmed_data = sorted({_text(ref) for ref in confirmed_data_refs if _text(ref)})
    if target in ASSISTANCE_LEARNING_TARGETS and not confirmed_data:
        raise LearningProjectionError(
            "assistance learning requires the complete confirmed data package"
        )
    consents = sorted({_text(ref) for ref in consent_refs if _text(ref)})
    if target == "user_needs_understanding" and not consents:
        raise LearningProjectionError(
            "user-needs learning requires explicit consent references"
        )

    return {
        "schema": LEARNING_PROJECTION_SCHEMA,
        "projection_id": projection_id,
        "target": target,
        "scope": validate_effective_scope(scope),
        "canonical_decision_ref": decision_id,
        "source_evidence_refs": evidence,
        "confirmed_data_refs": confirmed_data,
        "consent_refs": consents,
        "approved_by": analyst,
        "eligible": True,
        "input_authority": "analyst_confirmed_source_evidence",
        "excluded_input_kinds": [
            "raw_mcp_traffic",
            "raw_api_traffic",
            "model_response",
            "unsupported_deduction",
            "rejected_candidate",
            "unconfirmed_cluster",
        ],
    }
