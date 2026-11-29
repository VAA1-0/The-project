"""Bounded, deterministic workers for analyst-granted assistance workflows."""

from __future__ import annotations

from collections import Counter
from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import json
from typing import Any, Mapping, Sequence


class AssistanceWorkflowError(ValueError):
    pass


SUPPORTED_ROLES = {
    "workflow_cost_quality_optimization",
    "minimum_sufficient_material",
    "artifact_knowledge_search_collection",
    "governed_report_draft",
    "significance_relevance_explanation",
    "rephrase_confirmed_finding",
    "summarize_confirmed_graph",
    "candidate_for_analyst_review",
}


def _digest(value: Any) -> str:
    return "sha256:" + hashlib.sha256(json.dumps(value, sort_keys=True, default=str).encode()).hexdigest()


def _records(resolution: Mapping[str, Any]) -> list[dict[str, Any]]:
    return [deepcopy(dict(item)) for item in resolution.get("resolved_records") or [] if isinstance(item, Mapping)]


def _excerpt(record: Mapping[str, Any], limit: int = 600) -> str:
    return str(record.get("content") or "").strip()[:limit]


def _cost_quality(records: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    chars = sum(len(str(item.get("content") or "")) for item in records)
    options = [
        {"workflow": "local_confirmed_evidence_synthesis", "relative_cost": "lowest", "quality": "deterministic; limited to supplied records", "recommended": True},
        {"workflow": "external_source_bounded_synthesis", "relative_cost": "metered", "quality": "language synthesis with provider variance", "recommended": False},
    ]
    return {"input_records": len(records), "input_characters": chars, "options": options, "recommendation": options[0]["workflow"]}


def _minimum_material(records: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    ordered = sorted(records, key=lambda item: (len(str(item.get("content") or "")), str(item.get("ref") or "")))
    selected, seen_kinds = [], set()
    for record in ordered:
        kind = str(record.get("claim_type") or record.get("record_kind") or "evidence")
        if kind not in seen_kinds or not selected:
            selected.append(record)
            seen_kinds.add(kind)
    return {"selected_refs": [item.get("ref") for item in selected], "excluded_refs": [item.get("ref") for item in records if item not in selected], "coverage_dimensions": sorted(seen_kinds), "selection_rule": "shortest_source_linked_record_per_available_evidence_dimension"}


def _collection(records: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
    unique = {}
    for record in records:
        unique.setdefault(str(record.get("content_digest") or _digest(record)), record)
    return {"collected": [{"ref": item.get("ref"), "label": item.get("label"), "source_panel": item.get("source_panel"), "content_digest": item.get("content_digest")} for item in unique.values()], "duplicate_count": len(records) - len(unique), "search_scope": "explicitly_resolved_evidence_only", "external_search_performed": False}


def _report(records: Sequence[Mapping[str, Any]], *, significance: bool = False) -> dict[str, Any]:
    lines = [f"- {item.get('label') or item.get('ref')}: {_excerpt(item)}" for item in records]
    heading = "Significance and relevance proposal" if significance else "Governed report draft"
    qualifier = "The supplied evidence indicates" if records else "No source-supported interpretation is available"
    body = f"## {heading}\n\n{qualifier}:\n\n" + ("\n".join(lines) if lines else "- No governed evidence records were resolved.")
    return {"markdown": body, "source_refs": [item.get("ref") for item in records], "claim_count": len(records), "missingness": [] if records else ["governed evidence"]}


def execute_assistance_workflow(*, run: Mapping[str, Any], plan: Mapping[str, Any], grant: Mapping[str, Any], resolution: Mapping[str, Any]) -> dict[str, Any]:
    """Execute one exact granted plan into a noncanonical review proposal."""
    if run.get("state") != "prepared" or run.get("plan_ref") != plan.get("plan_id"):
        raise AssistanceWorkflowError("a prepared run for this exact plan is required")
    if run.get("plan_digest") != grant.get("plan_digest") or grant.get("status") != "granted":
        raise AssistanceWorkflowError("run is not bound to an active exact-plan grant")
    role = str(plan.get("role") or "")
    if role not in SUPPORTED_ROLES:
        raise AssistanceWorkflowError("unsupported workflow role")
    approved = set(grant.get("approved_evidence_refs") or [])
    records = _records(resolution)
    if any(str(item.get("ref") or "") not in approved for item in records):
        raise AssistanceWorkflowError("resolved evidence exceeds the granted references")
    if role == "workflow_cost_quality_optimization": output = _cost_quality(records)
    elif role == "minimum_sufficient_material": output = _minimum_material(records)
    elif role == "artifact_knowledge_search_collection": output = _collection(records)
    elif role == "significance_relevance_explanation": output = _report(records, significance=True)
    elif role in {"governed_report_draft", "rephrase_confirmed_finding", "summarize_confirmed_graph"}: output = _report(records)
    else: output = {"candidate_refs": [item.get("ref") for item in records], "candidate_count": len(records), "review_basis": "resolved_granted_evidence"}
    review_members = []
    if role == "workflow_cost_quality_optimization":
        review_members = [{"member_id": f"workflow-option:{index + 1}", "label": str(item.get("workflow") or "Workflow option"), "evidence_refs": [row.get("ref") for row in records], "proposed_value": item} for index, item in enumerate(output.get("options") or [])]
    elif role == "minimum_sufficient_material":
        review_members = [{"member_id": f"material:{ref}", "label": str(ref), "evidence_refs": [ref], "proposed_value": {"selected_ref": ref}} for ref in output.get("selected_refs") or []]
    elif role == "artifact_knowledge_search_collection":
        review_members = [{"member_id": f"artefact:{item.get('ref')}", "label": str(item.get("label") or item.get("ref")), "evidence_refs": [item.get("ref")], "proposed_value": item} for item in output.get("collected") or []]
    elif role == "candidate_for_analyst_review":
        review_members = [{"member_id": f"candidate:{ref}", "label": str(ref), "evidence_refs": [ref], "proposed_value": {"candidate_ref": ref}} for ref in output.get("candidate_refs") or []]
    review_mode = "cohort" if len(review_members) > 1 else "single"
    return {
        "schema": "datascene.assistance_workflow_result.v0.1", "kind": "assistance_workflow_result",
        "result_id": f"result:{run.get('run_id')}", "run_ref": run.get("run_id"), "plan_ref": plan.get("plan_id"),
        "grant_ref": grant.get("grant_id"), "role": role, "scope": deepcopy(dict(run.get("scope") or {})),
        "evidence_refs": [item.get("ref") for item in records], "evidence_digests": [item.get("content_digest") for item in records],
        "output": output, "output_digest": _digest(output), "completed_at": datetime.now(timezone.utc).isoformat(),
        "review_mode": review_mode,
        "review_members": review_members,
        "clustering_alignment": {
            "framework": "vaa1.constellational_cluster_exploration.v1",
            "review_layer": "corroborated_interpretation" if review_members else "single_proposal",
            "bulk_decision_supported": len(review_members) > 1,
            "member_exceptions_supported": len(review_members) > 1,
            "decision_semantics": ["promote_confirmed", "keep_corroborated", "demote_candidate", "reject"],
        },
        "state": "completed_proposal", "maturity": "proposal", "analyst_review_required": True,
        "promotion_eligible": True,
        "confirmation_route": "assistant_review_card_to_canonical_decision",
        "confirmed_write_route": "canonical_adapter_to_master_schema",
        "canonical_authority": False, "master_schema_write_allowed": False, "learning_eligible": False,
    }
