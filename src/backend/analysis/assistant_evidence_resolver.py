"""Fail-closed evidence resolution for the Datascene assistant.

Resolution is limited to records the analyst explicitly attached.  The resolver
does not search adjacent scenes, related nodes, or an entire analysis.  It
validates analysis ownership, revision and selection bounds, then emits a
digest-bearing receipt suitable for provider disclosure and traceback.
"""

from __future__ import annotations

from copy import deepcopy
import hashlib
import json
from typing import Any, Mapping, Sequence


SCHEMA = "datascene.assistant_evidence_resolution.v0.1"
MAX_RECORDS = 20
MAX_CONTENT_CHARS = 12000


def _text(value: Any) -> str:
    return str(value or "").strip()


def _number(value: Any) -> float | None:
    try:
        result = float(value)
    except (TypeError, ValueError):
        return None
    return result if result >= 0 else None


def _digest(value: Any) -> str:
    encoded = json.dumps(value, sort_keys=True, ensure_ascii=False, default=str).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def resolve_explicit_evidence(
    *, analysis_id: str, scope: Mapping[str, Any], source_revision: str,
    attachment_refs: Sequence[str], attachment_records: Sequence[Mapping[str, Any]],
) -> dict[str, Any]:
    """Resolve only explicitly attached record snapshots within the given scope."""
    allowed_refs = {_text(ref) for ref in attachment_refs if _text(ref)}
    scope_start = _number(scope.get("start_seconds"))
    scope_end = _number(scope.get("end_seconds"))
    resolved: list[dict[str, Any]] = []
    refused: list[dict[str, str]] = []

    for raw in list(attachment_records)[:MAX_RECORDS]:
        record = deepcopy(dict(raw))
        ref = _text(record.get("ref"))
        if not ref or ref not in allowed_refs:
            refused.append({"ref": ref or "missing", "reason": "record was not explicitly attached"})
            continue
        owner = _text(record.get("analysisId") or record.get("analysis_id"))
        if owner and owner != analysis_id:
            refused.append({"ref": ref, "reason": "analysis ownership mismatch"})
            continue
        record_revision = _text(record.get("sourceRevision") or record.get("source_revision"))
        if source_revision and record_revision and record_revision != source_revision:
            refused.append({"ref": ref, "reason": "source revision mismatch"})
            continue
        start = _number(record.get("startSeconds") if "startSeconds" in record else record.get("start_seconds"))
        end = _number(record.get("endSeconds") if "endSeconds" in record else record.get("end_seconds"))
        if scope_start is not None and start is not None and start < scope_start:
            refused.append({"ref": ref, "reason": "record starts outside authorized selection"})
            continue
        if scope_end is not None and end is not None and end > scope_end:
            refused.append({"ref": ref, "reason": "record ends outside authorized selection"})
            continue
        content = _text(record.get("content"))
        if not content:
            refused.append({"ref": ref, "reason": "attached record contains no resolvable content"})
            continue
        content = content[:MAX_CONTENT_CHARS]
        resolved_record = {
            "ref": ref,
            "record_kind": _text(record.get("kind")) or "evidence",
            "label": _text(record.get("label")) or ref,
            "content": content,
            "analysis_id": analysis_id,
            "source_revision": record_revision or source_revision,
            "source_panel": _text(record.get("sourcePanel") or record.get("source_panel")),
            "source_range": {"start_seconds": start, "end_seconds": end},
            "claim_id": _text(record.get("claimId") or record.get("claim_id")),
            "claim_type": _text(record.get("claimType") or record.get("claim_type")),
            "evidence_authority": _text(record.get("evidenceAuthority") or record.get("evidence_authority")) or "panel_snapshot_unconfirmed",
            "traceback_record_ids": sorted({_text(value) for value in record.get("tracebackRecordIds") or record.get("traceback_record_ids") or [] if _text(value)}),
            "resolution_basis": "explicit_attachment_snapshot",
            "canonical_authority": False,
        }
        resolved_record["content_digest"] = _digest(resolved_record)
        resolved.append(resolved_record)

    return {
        "schema": SCHEMA,
        "analysis_id": analysis_id,
        "scope": deepcopy(dict(scope)),
        "source_revision": source_revision,
        "resolved_records": resolved,
        "refused_records": refused,
        "resolution_receipt": {
            "requested_ref_count": len(allowed_refs),
            "resolved_record_count": len(resolved),
            "refused_record_count": len(refused),
            "scope_widened": False,
            "adjacent_records_loaded": False,
            "resolver": "explicit_attachment_v1",
            "record_digests": [item["content_digest"] for item in resolved],
        },
    }
