"""Governed Scene Card and report projections from reviewed interpretation cohorts.

This module deliberately creates an overlay proposal record.  It never mutates
Scene Cards, reports, or Master Schema.  A projection may only be approved when
its source cohort has already received explicit analyst confirmation.
"""

from __future__ import annotations

from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import json
from typing import Any, Mapping, Sequence


SCHEMA = "datascene.assistant_projection_proposals.v0.1"
DECISIONS = frozenset({"approve_overlay", "keep_proposed", "reject"})


def _text(value: Any) -> str:
    return str(value or "").strip()


def _refs(values: Sequence[Any]) -> list[str]:
    return sorted({_text(value) for value in values if _text(value)})


def build_projection_proposals(
    *, analysis_id: str, cohort_record: Mapping[str, Any], cohort_ids: Sequence[str] = (),
) -> dict[str, Any]:
    """Prepare source-linked projection proposals from non-rejected cohorts."""
    selected = set(_refs(cohort_ids))
    proposals: list[dict[str, Any]] = []
    for cohort in cohort_record.get("cohorts") or []:
        cohort_id = _text(cohort.get("cohort_id"))
        if selected and cohort_id not in selected:
            continue
        if cohort.get("maturity") in {"candidate", "rejected"}:
            continue
        prose = _text(cohort.get("prosaic_interpretation"))
        if not prose:
            continue
        targets = _refs(cohort.get("target_surfaces") or []) or ["report"]
        for target in targets:
            digest = hashlib.sha256(f"{analysis_id}:{cohort_id}:{target}".encode()).hexdigest()[:16]
            proposals.append({
                "projection_id": f"assistant-projection:{digest}",
                "cohort_id": cohort_id,
                "target_ref": target,
                "target_kind": "scene_card" if target.startswith("scene_card:") else "report",
                "proposed_text": prose,
                "maturity": "proposal",
                "source_cohort_maturity": cohort.get("maturity"),
                "evidence_refs": _refs(cohort.get("evidence_refs") or []),
                "lens_refs": _refs(cohort.get("lens_refs") or []),
                "member_exceptions": _refs(cohort.get("member_exceptions") or []),
                "decision": None,
                "approved_overlay": False,
                "canonical_authority": False,
                "master_schema_write_allowed": False,
                "created_at": datetime.now(timezone.utc).isoformat(),
            })
    return {
        "schema": SCHEMA,
        "analysis_id": _text(analysis_id),
        "projections": proposals,
        "governance": {
            "overlay_only": True,
            "canonical_scene_cards_unchanged": True,
            "master_schema_unchanged": True,
            "approval_requires_confirmed_source_cohort": True,
            "traceback_required": True,
        },
    }


def decide_projection(
    record: Mapping[str, Any], *, projection_id: str, decision: str,
    decided_by: str, analyst_confirmed: bool,
) -> dict[str, Any]:
    """Review one projection; approval remains a reversible noncanonical overlay."""
    if decision not in DECISIONS:
        raise ValueError("unsupported projection decision")
    updated = deepcopy(dict(record))
    projection = next(
        (item for item in updated.get("projections") or [] if item.get("projection_id") == projection_id),
        None,
    )
    if projection is None:
        raise ValueError("projection proposal not found")
    if decision == "approve_overlay":
        if not analyst_confirmed:
            raise ValueError("analyst confirmation is required to approve an overlay")
        if projection.get("source_cohort_maturity") != "analyst_confirmed":
            raise ValueError("source cohort must be analyst confirmed before projection approval")
    projection.update({
        "decision": decision,
        "approved_overlay": decision == "approve_overlay",
        "maturity": "analyst_approved_overlay" if decision == "approve_overlay" else ("rejected" if decision == "reject" else "proposal"),
        "canonical_authority": False,
        "master_schema_write_allowed": False,
        "decided_by": _text(decided_by),
        "decided_at": datetime.now(timezone.utc).isoformat(),
        "reversible": True,
    })
    updated["revision_digest"] = hashlib.sha256(
        json.dumps(updated.get("projections") or [], sort_keys=True, default=str).encode()
    ).hexdigest()
    return updated


def approved_projections_for_target(
    record: Mapping[str, Any] | None, *, target_refs: Sequence[str] = (), target_kind: str = "",
) -> list[dict[str, Any]]:
    """Resolve approved overlays without merging them into canonical target data."""
    if not isinstance(record, Mapping):
        return []
    refs = set(_refs(target_refs))
    matches = []
    for raw in record.get("projections") or []:
        if not isinstance(raw, Mapping) or raw.get("approved_overlay") is not True:
            continue
        if raw.get("maturity") != "analyst_approved_overlay":
            continue
        if target_kind and _text(raw.get("target_kind")) != target_kind:
            continue
        if refs and _text(raw.get("target_ref")) not in refs:
            continue
        matches.append(deepcopy(dict(raw)))
    return matches
