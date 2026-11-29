"""Route confirmed Datascene decisions into explicitly governed learning targets."""

from __future__ import annotations

import hashlib
import json
from typing import Any, Mapping, Sequence

from .llm_mcp_bridge import build_learning_projection


WORKFLOW_TARGETS = {
    "workflow_cost_quality_optimization": ("cost_quality_workflow_optimization",),
    "minimum_sufficient_material": ("minimum_sufficient_material_selection",),
    "artifact_knowledge_search_collection": ("artifact_knowledge_search_collection",),
    "governed_report_draft": ("governed_reporting_significance_relevance_explanation",),
    "significance_relevance_explanation": ("governed_reporting_significance_relevance_explanation",),
    "rephrase_confirmed_finding": ("governed_reporting_significance_relevance_explanation",),
    "summarize_confirmed_graph": ("governed_reporting_significance_relevance_explanation",),
    "candidate_for_analyst_review": ("detector", "multimodal_node_edge_interaction"),
}


def _digest(value: Any) -> str:
    return "sha256:" + hashlib.sha256(
        json.dumps(value, sort_keys=True, default=str).encode()
    ).hexdigest()


def project_confirmed_workflow_result(
    *,
    analysis_id: str,
    result: Mapping[str, Any],
    canonical_decision: Mapping[str, Any],
    approved_by: str,
) -> list[dict[str, Any]]:
    """Create target-specific projections from one fully confirmed workflow package."""
    if result.get("review_state") != "confirmed" or result.get("maturity") != "analyst_confirmed":
        return []
    if result.get("learning_eligible") is True:
        raise ValueError("workflow result records remain non-learning provenance")
    if result.get("member_exceptions") and not result.get("confirmed_member_ids"):
        raise ValueError("a confirmed cohort requires confirmed member identities")

    targets = WORKFLOW_TARGETS.get(str(result.get("role") or ""), ())
    evidence_refs = sorted({str(ref) for ref in result.get("evidence_refs") or [] if ref})
    if not targets or not evidence_refs:
        return []
    result_id = str(result.get("result_id") or "")
    confirmed_package = {
        "workflow_result_ref": result_id,
        "output_digest": result.get("output_digest"),
        "canonical_decision_ref": canonical_decision.get("decision_id"),
        "confirmed_member_ids": list(result.get("confirmed_member_ids") or []),
        "member_exceptions": list(result.get("member_exceptions") or []),
        "evidence_refs": evidence_refs,
    }
    confirmed_refs = [
        result_id,
        str(result.get("output_digest") or ""),
        str(canonical_decision.get("decision_id") or ""),
        *[str(item) for item in result.get("confirmed_member_ids") or []],
    ]
    projections = []
    for target in targets:
        projection_id = "learning:" + hashlib.sha256(
            f"{analysis_id}:{canonical_decision.get('decision_id')}:{target}".encode()
        ).hexdigest()[:28]
        projection = build_learning_projection(
            projection_id=projection_id,
            target=target,
            scope=result.get("scope") or {"level": "analysis", "analysis_id": analysis_id},
            canonical_decision=canonical_decision,
            source_evidence_refs=evidence_refs,
            confirmed_data_refs=confirmed_refs,
            approved_by=approved_by,
        )
        projection["confirmed_package_digest"] = _digest(confirmed_package)
        projection["source_kind"] = "confirmed_assistant_workflow_result"
        projections.append(projection)
    return projections


def merge_learning_projections(
    existing: Sequence[Mapping[str, Any]], additions: Sequence[Mapping[str, Any]]
) -> list[dict[str, Any]]:
    """Idempotently merge immutable projections by projection identity."""
    merged = {str(item.get("projection_id")): dict(item) for item in existing if item.get("projection_id")}
    for item in additions:
        projection_id = str(item.get("projection_id") or "")
        if projection_id and projection_id not in merged:
            merged[projection_id] = dict(item)
    return list(merged.values())
