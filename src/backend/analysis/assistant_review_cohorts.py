"""Governed cohort review for AI-supported interpretations.

The corroborated interpretation layer is deliberately below analyst-confirmed
authority and above an unreviewed candidate. Cohort decisions are reversible;
member exceptions preserve the ability to split a heterogeneous cluster.
"""

from __future__ import annotations

from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import json
import re
from typing import Any, Mapping, Sequence


SCHEMA = "datascene.assistant_review_cohorts.v0.1"
SECOND_BEST_MATURITY = "corroborated_interpretation"
DECISIONS = frozenset({"promote_confirmed", "keep_corroborated", "demote_candidate", "reject"})


def _text(value: Any) -> str:
    return str(value or "").strip()


def _references(values: Sequence[Any]) -> list[str]:
    return sorted({_text(value) for value in values if _text(value)})


def _cluster_key(candidate: Mapping[str, Any]) -> str:
    explicit = _text(candidate.get("cluster_key"))
    if explicit:
        return explicit
    label = re.sub(r"[^a-z0-9]+", "-", _text(candidate.get("label")).lower()).strip("-")
    targets = ",".join(_references(candidate.get("target_surfaces") or []))
    return f"{_text(candidate.get('candidate_type')) or 'interpretation'}:{targets}:{label or 'unlabelled'}"


def build_review_cohorts(
    *,
    analysis_id: str,
    scope: Mapping[str, Any],
    candidates: Sequence[Mapping[str, Any]],
) -> dict[str, Any]:
    """Cluster review candidates by governed semantic/target key."""

    groups: dict[str, list[dict[str, Any]]] = {}
    for index, raw in enumerate(candidates):
        candidate = deepcopy(dict(raw))
        candidate_id = _text(candidate.get("candidate_id")) or f"candidate:{index + 1}"
        candidate["candidate_id"] = candidate_id
        candidate["evidence_refs"] = _references(candidate.get("evidence_refs") or [])
        candidate["lens_refs"] = _references(candidate.get("lens_refs") or [])
        candidate["target_surfaces"] = _references(candidate.get("target_surfaces") or [])
        candidate["maturity"] = "candidate"
        candidate["canonical_authority"] = False
        groups.setdefault(_cluster_key(candidate), []).append(candidate)

    cohorts: list[dict[str, Any]] = []
    for key, members in sorted(groups.items()):
        evidence_refs = _references([ref for member in members for ref in member["evidence_refs"]])
        lens_refs = _references([ref for member in members for ref in member["lens_refs"]])
        target_surfaces = _references([value for member in members for value in member["target_surfaces"]])
        digest = hashlib.sha256(f"{analysis_id}:{key}".encode("utf-8")).hexdigest()[:16]
        cohorts.append({
            "cohort_id": f"review-cohort:{digest}",
            "cluster_key": key,
            "clustering_method": "governed_semantic_target_key_v1",
            "label": _text(members[0].get("label")) or key,
            "member_count": len(members),
            "members": members,
            "evidence_refs": evidence_refs,
            "lens_refs": lens_refs,
            "target_surfaces": target_surfaces,
            "prosaic_interpretation": _text(members[0].get("prosaic_interpretation")),
            "maturity": SECOND_BEST_MATURITY if evidence_refs else "candidate",
            "authority_rank": "below_analyst_confirmed_above_candidate",
            "canonical_authority": False,
            "decision": None,
            "member_exceptions": [],
            "updated_at": datetime.now(timezone.utc).isoformat(),
        })
    return {
        "schema": SCHEMA,
        "analysis_id": _text(analysis_id),
        "scope": deepcopy(dict(scope)),
        "cohorts": cohorts,
        "governance": {
            "human_confirmation_highest_authority": True,
            "cohort_review_supported": True,
            "member_exceptions_supported": True,
            "scene_card_and_report_projection_requires_decision": True,
        },
    }


def decide_review_cohort(
    record: Mapping[str, Any],
    *,
    cohort_id: str,
    decision: str,
    decided_by: str,
    analyst_confirmed: bool,
    member_exceptions: Sequence[str] = (),
) -> dict[str, Any]:
    """Apply one reversible cohort decision without erasing member lineage."""

    if decision not in DECISIONS:
        raise ValueError("unsupported cohort decision")
    if decision == "promote_confirmed" and not analyst_confirmed:
        raise ValueError("analyst confirmation is required for canonical promotion")
    updated = deepcopy(dict(record))
    cohorts = updated.get("cohorts") or []
    cohort = next((item for item in cohorts if item.get("cohort_id") == cohort_id), None)
    if cohort is None:
        raise ValueError("review cohort not found")
    member_ids = {str(item.get("candidate_id")) for item in cohort.get("members") or []}
    exceptions = _references(member_exceptions)
    if any(value not in member_ids for value in exceptions):
        raise ValueError("member exception does not belong to cohort")
    maturity = {
        "promote_confirmed": "analyst_confirmed",
        "keep_corroborated": SECOND_BEST_MATURITY,
        "demote_candidate": "candidate",
        "reject": "rejected",
    }[decision]
    cohort.update({
        "decision": decision,
        "maturity": maturity,
        "canonical_authority": decision == "promote_confirmed",
        "member_exceptions": exceptions,
        "decided_by": _text(decided_by),
        "decided_at": datetime.now(timezone.utc).isoformat(),
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "reversible": True,
    })
    updated["revision_digest"] = hashlib.sha256(
        json.dumps(updated.get("cohorts") or [], sort_keys=True, default=str).encode("utf-8")
    ).hexdigest()
    return updated
