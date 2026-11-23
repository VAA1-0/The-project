"""Governed blinded-review projections that preserve authoritative provenance."""

from __future__ import annotations

import hashlib
import hmac
from typing import Any, Dict, Iterable, Mapping


class BlindReviewError(ValueError):
    pass


def reviewer_alias(*, project_id: str, review_id: str, analyst_id: str, secret: str) -> str:
    if not all((project_id, review_id, analyst_id)) or len(secret) < 32:
        raise BlindReviewError("project, review, analyst and a strong secret are required")
    digest = hmac.new(secret.encode(), f"{project_id}\0{review_id}\0{analyst_id}".encode(), hashlib.sha256).hexdigest()
    return "Reviewer-" + digest[:8].upper()


def create_blind_review(*, project_id: str, workspace_id: str, review_id: str, actor: Mapping[str, Any], participant_analyst_ids: Iterable[str], secret: str) -> Dict[str, Any]:
    if "blind_review.manage" not in set(actor.get("effective_rights") or []):
        raise BlindReviewError("blind-review management right is required")
    participants = sorted(set(str(item) for item in participant_analyst_ids if item))
    return {
        "schema": "datascene.blind_review.v1",
        "project_id": project_id,
        "workspace_id": workspace_id,
        "review_id": review_id,
        "status": "blinded",
        "created_by_analyst_id": actor.get("analyst_id"),
        "aliases": {item: reviewer_alias(project_id=project_id, review_id=review_id, analyst_id=item, secret=secret) for item in participants},
        "unblinding_events": [],
    }


def blinded_evidence_view(evidence: Mapping[str, Any], review: Mapping[str, Any]) -> Dict[str, Any]:
    result = dict(evidence)
    analyst_id = str(result.get("analyst_id") or result.get("created_by_analyst_id") or result.get("added_by_analyst_id") or "")
    result.pop("analyst_id", None)
    result.pop("created_by_analyst_id", None)
    result.pop("added_by_analyst_id", None)
    result.pop("analyst_name", None)
    result["reviewer_alias"] = (review.get("aliases") or {}).get(analyst_id, "Reviewer-UNASSIGNED")
    result["authorship_blinded"] = True
    return result


def unblind_review(review: Mapping[str, Any], *, actor: Mapping[str, Any], reason: str, recorded_at: int) -> Dict[str, Any]:
    if "blind_review.manage" not in set(actor.get("effective_rights") or []):
        raise BlindReviewError("blind-review management right is required")
    if not reason.strip():
        raise BlindReviewError("an unblinding reason is required")
    updated = dict(review)
    updated["status"] = "unblinded"
    updated["unblinding_events"] = list(review.get("unblinding_events") or []) + [{"actor_analyst_id": actor.get("analyst_id"), "reason": reason.strip(), "recorded_at": int(recorded_at)}]
    return updated
