"""Persistent, project-bound Forensic Evidence Board ledger."""

from __future__ import annotations

import copy
import hashlib
import json
import os
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, Mapping

try:
    from .forensic_claim_evidence import ForensicProjectionError, VISUAL_MODALITIES, validate_perspective_profile, validate_visual_coordinates
except ImportError:
    from forensic_claim_evidence import ForensicProjectionError, VISUAL_MODALITIES, validate_perspective_profile, validate_visual_coordinates


SCHEMA = "datascene.forensic_evidence_board.v1"
CLAIM_STATES = {"draft", "candidate", "confirmed", "contested", "rejected", "superseded"}
EVIDENCE_STATES = {"raw", "candidate", "reviewed", "confirmed", "rejected", "superseded"}


class EvidenceBoardError(ValueError):
    pass


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _required(value: Any, name: str) -> str:
    text = str(value or "").strip()
    if not text:
        raise EvidenceBoardError(f"{name} is required")
    return text


def empty_board(*, project_id: str, workspace_id: str, analysis_id: str) -> Dict[str, Any]:
    return {"schema": SCHEMA, "revision": 0, "project_id": _required(project_id, "project_id"), "workspace_id": _required(workspace_id, "workspace_id"), "analysis_id": _required(analysis_id, "analysis_id"), "evidence": [], "claims": [], "decisions": [], "events": [], "updated_at": _now()}


def load_board(path: str | Path, *, project_id: str, workspace_id: str, analysis_id: str) -> Dict[str, Any]:
    target = Path(path)
    if not target.exists():
        return empty_board(project_id=project_id, workspace_id=workspace_id, analysis_id=analysis_id)
    board = json.loads(target.read_text(encoding="utf-8"))
    if board.get("schema") != SCHEMA:
        raise EvidenceBoardError("unsupported Evidence Board schema")
    for field, expected in (("project_id", project_id), ("workspace_id", workspace_id), ("analysis_id", analysis_id)):
        if board.get(field) != expected:
            raise EvidenceBoardError(f"Evidence Board crosses {field} boundary")
    return board


def save_board(path: str | Path, board: Mapping[str, Any]) -> None:
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    payload = copy.deepcopy(dict(board))
    payload["revision"] = int(payload.get("revision") or 0) + 1
    payload["updated_at"] = _now()
    descriptor, temporary = tempfile.mkstemp(prefix=".forensic-board-", suffix=".json", dir=target.parent)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
            json.dump(payload, handle, indent=2, sort_keys=True, ensure_ascii=False)
            handle.flush(); os.fsync(handle.fileno())
        os.replace(temporary, target)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def _event(board: Dict[str, Any], event_type: str, analyst_id: str, details: Mapping[str, Any]) -> None:
    board.setdefault("events", []).append({"event_id": "forensic-event:" + hashlib.sha256(f"{_now()}:{event_type}:{len(board.get('events', []))}".encode()).hexdigest()[:24], "event_type": event_type, "analyst_id": analyst_id, "recorded_at": _now(), "details": dict(details)})


def add_evidence(board: Dict[str, Any], row: Mapping[str, Any], *, analyst_id: str) -> Dict[str, Any]:
    evidence = copy.deepcopy(dict(row))
    evidence_id = _required(evidence.get("id"), "evidence.id")
    if any(item.get("id") == evidence_id for item in board.get("evidence", [])):
        raise EvidenceBoardError(f"duplicate evidence id: {evidence_id}")
    state = str(evidence.get("maturity_state") or "candidate")
    if state not in EVIDENCE_STATES:
        raise EvidenceBoardError(f"unsupported evidence maturity state: {state}")
    for field in ("source_id", "source_version_id", "modality"):
        evidence[field] = _required(evidence.get(field), f"evidence.{field}")
    if evidence["modality"] in VISUAL_MODALITIES:
        if evidence.get("eligibility") == "missing_visual_coordinates" or not isinstance(evidence.get("visual_coordinates"), Mapping):
            raise EvidenceBoardError("visual evidence requires valid source visual coordinates before board admission")
        try:
            evidence["visual_coordinates"] = validate_visual_coordinates(evidence["visual_coordinates"])
        except ForensicProjectionError as exc:
            raise EvidenceBoardError(str(exc)) from exc
        temporal = evidence.get("temporal_scope") or {}
        if evidence["visual_coordinates"].get("frame_index") is None and temporal.get("start") is None and temporal.get("start_seconds") is None:
            raise EvidenceBoardError("visual evidence requires a frame index or source-time anchor")
        coordinate_provenance = evidence.get("coordinate_provenance")
        if not isinstance(coordinate_provenance, Mapping):
            raise EvidenceBoardError("visual evidence requires coordinate provenance")
        evidence["coordinate_provenance"] = {
            "method": _required(coordinate_provenance.get("method"), "coordinate_provenance.method"),
            "source_artifact": _required(coordinate_provenance.get("source_artifact"), "coordinate_provenance.source_artifact"),
            "authority": _required(coordinate_provenance.get("authority"), "coordinate_provenance.authority"),
        }
    evidence.update({"project_id": board["project_id"], "workspace_id": board["workspace_id"], "analysis_id": board["analysis_id"], "maturity_state": state, "added_by_analyst_id": _required(analyst_id, "analyst_id"), "added_at": _now()})
    board.setdefault("evidence", []).append(evidence)
    _event(board, "evidence_added", analyst_id, {"evidence_id": evidence_id, "maturity_state": state})
    return evidence


def add_claim(board: Dict[str, Any], row: Mapping[str, Any], *, analyst_id: str) -> Dict[str, Any]:
    claim = copy.deepcopy(dict(row))
    claim_id = _required(claim.get("id"), "claim.id")
    if any(item.get("id") == claim_id for item in board.get("claims", [])):
        raise EvidenceBoardError(f"duplicate claim id: {claim_id}")
    statement = _required(claim.get("statement"), "claim.statement")
    refs = [str(item) for item in claim.get("evidence_refs") or [] if item]
    known = {item.get("id") for item in board.get("evidence", [])}
    missing = sorted(set(refs) - known)
    if missing:
        raise EvidenceBoardError(f"claim has unresolved evidence refs: {missing}")
    state = str(claim.get("maturity_state") or "draft")
    if state not in CLAIM_STATES:
        raise EvidenceBoardError(f"unsupported claim maturity state: {state}")
    if claim.get("perspective_profile") is not None:
        if not isinstance(claim["perspective_profile"], Mapping):
            raise EvidenceBoardError("claim.perspective_profile must be an object")
        try:
            claim["perspective_profile"] = validate_perspective_profile(claim["perspective_profile"], known_evidence_ids=known)
        except ForensicProjectionError as exc:
            raise EvidenceBoardError(str(exc)) from exc
    claim.update({"statement": statement, "evidence_refs": refs, "project_id": board["project_id"], "workspace_id": board["workspace_id"], "analysis_id": board["analysis_id"], "maturity_state": state, "created_by_analyst_id": _required(analyst_id, "analyst_id"), "created_at": _now()})
    board.setdefault("claims", []).append(claim)
    _event(board, "claim_added", analyst_id, {"claim_id": claim_id, "maturity_state": state})
    return claim


def decide_claim(board: Dict[str, Any], claim_id: str, *, decision: str, reason: str, analyst_id: str) -> Dict[str, Any]:
    if decision not in {"confirm", "contest", "reject", "supersede"}:
        raise EvidenceBoardError("unsupported claim decision")
    claim = next((item for item in board.get("claims", []) if item.get("id") == claim_id), None)
    if not claim:
        raise EvidenceBoardError("claim was not found")
    if not claim.get("evidence_refs") and decision == "confirm":
        raise EvidenceBoardError("a claim without evidence cannot be confirmed")
    decision_row = {"decision_id": "forensic-decision:" + hashlib.sha256(f"{claim_id}:{_now()}:{decision}".encode()).hexdigest()[:24], "claim_id": claim_id, "decision": decision, "reason": _required(reason, "decision.reason"), "analyst_id": _required(analyst_id, "analyst_id"), "recorded_at": _now()}
    board.setdefault("decisions", []).append(decision_row)
    claim["maturity_state"] = {"confirm": "confirmed", "contest": "contested", "reject": "rejected", "supersede": "superseded"}[decision]
    claim["active_decision_id"] = decision_row["decision_id"]
    _event(board, "claim_decided", analyst_id, {"claim_id": claim_id, "decision_id": decision_row["decision_id"], "decision": decision})
    return decision_row


def master_schema_candidates(master: Mapping[str, Any], *, source_id: str, source_version_id: str, coordinate_rows: Iterable[Mapping[str, Any]] = ()) -> list[Dict[str, Any]]:
    """Expose selected canonical rows as candidates without changing their authority."""
    candidates: list[Dict[str, Any]] = []
    coordinate_index = {
        str(item.get("id")): item
        for item in coordinate_rows
        if isinstance(item, Mapping) and item.get("id")
    }
    collections = {
        "temporal_segments": "audio",
        "expression_annotations": "face",
        "object_annotations": "object",
        "track_annotations": "object",
        "character_definition_annotations": "narrative_agent",
        "character_role_annotations": "narrative_agent",
        "genre_annotations": "metadata",
    }

    def analyst_label(source: Mapping[str, Any], *, modality: str, index: int) -> str:
        """Project the mature semantic label; never expose a storage key as UI copy."""
        label_mapping = source.get("label_mapping") if isinstance(source.get("label_mapping"), Mapping) else {}
        candidates = (
            source.get("display_label"),
            source.get("event_label"),
            source.get("label"),
            label_mapping.get("mapped_label"),
            label_mapping.get("raw_label"),
            source.get("genre_label"),
            source.get("role_label"),
            source.get("name"),
            source.get("class_name"),
        )
        for value in candidates:
            text = str(value or "").strip()
            if text:
                return text
        return f"Unnamed {modality} candidate {index + 1}"

    for collection, modality in collections.items():
        for index, source in enumerate(master.get(collection) or []):
            if not isinstance(source, Mapping):
                continue
            label_mapping = source.get("label_mapping") if isinstance(source.get("label_mapping"), Mapping) else {}
            source_row_id = next((str(source.get(key)) for key in ("annotation_id", "segment_id", "track_id", "id") if source.get(key)), f"{collection}:{index}")
            authority = source.get("authority") or (source.get("provenance") or {}).get("source_type")
            source_maturity = str(source.get("maturity") or "")
            label_status = str(label_mapping.get("mapping_status") or "")
            is_confirmed = authority in {"explicit_user_confirmation", "manual_confirmation"} or source_maturity in {"analyst_confirmed", "confirmed", "mature"} or label_status in {"analyst_confirmed", "confirmed"}
            row = {"id": f"master:{collection}:{source_row_id}", "source_id": source_id, "source_version_id": source_version_id, "modality": modality, "maturity_state": "confirmed" if is_confirmed else "candidate", "canonical_ref": {"artifact": "vaa1_annotation_master_schema", "collection": collection, "record_id": source_row_id}, "temporal_scope": source.get("interval") or {"start": source.get("start"), "end": source.get("end")}, "label": analyst_label(source, modality=modality, index=index), "confidence": source.get("confidence") if source.get("confidence") is not None else label_mapping.get("mapping_confidence"), "authority": authority, "source_maturity": source.get("maturity"), "label_status": label_mapping.get("mapping_status")}
            geometry = source.get("geometry") if isinstance(source.get("geometry"), Mapping) else {}
            coordinates = source.get("visual_coordinates") or source.get("bbox") or source.get("bounding_box") or geometry.get("visual_coordinates") or geometry.get("bbox")
            coordinate_source = "vaa1_annotation_master_schema"
            coordinate_authority = source.get("authority") or "referenced_source"
            if not coordinates:
                correction = coordinate_index.get(source_row_id)
                correction_coordinates = correction.get("coordinates") if isinstance(correction, Mapping) and isinstance(correction.get("coordinates"), Mapping) else None
                if correction_coordinates:
                    coordinates = {
                        "coordinate_system": "normalized_0_1",
                        "x": correction_coordinates.get("x"),
                        "y": correction_coordinates.get("y"),
                        "width": correction_coordinates.get("width", correction_coordinates.get("w")),
                        "height": correction_coordinates.get("height", correction_coordinates.get("h")),
                    }
                    coordinate_source = "annotation_corrections.manual_visual_annotations"
                    coordinate_authority = "analyst_confirmation"
                    row["coordinate_match"] = {"method": "canonical_annotation_id", "record_id": source_row_id}
            if coordinates:
                row["visual_coordinates"] = coordinates
                row["coordinate_provenance"] = {"method": "canonical_annotation_id" if coordinate_source.startswith("annotation_corrections") else "master_schema_reference", "source_artifact": coordinate_source, "authority": coordinate_authority}
            if modality in {"face", "object"} and not coordinates:
                row["eligibility"] = "missing_visual_coordinates"
            else:
                row["eligibility"] = "eligible_for_review"
            candidates.append(row)
    return candidates


def character_occurrence_candidates(
    rows: Iterable[Mapping[str, Any]], *, source_id: str, source_version_id: str
) -> list[Dict[str, Any]]:
    """Project every governed character occurrence/keyframe, not one family exemplar."""
    projected: list[Dict[str, Any]] = []

    def bounded_region(value: Mapping[str, Any]) -> Dict[str, float] | None:
        try:
            width = min(1.0, max(0.000001, float(value.get("width", value.get("w")))))
            height = min(1.0, max(0.000001, float(value.get("height", value.get("h")))))
            x = min(max(0.0, float(value.get("x"))), 1.0 - width)
            y = min(max(0.0, float(value.get("y"))), 1.0 - height)
        except (TypeError, ValueError):
            return None
        return {"x": x, "y": y, "width": width, "height": height}

    for row_index, source in enumerate(rows):
        if not isinstance(source, Mapping):
            continue
        category = str(source.get("category") or "").strip().lower()
        subcategory = str(source.get("subcategory") or "").strip().lower()
        affirmed = str(source.get("identity_affirmation") or source.get("narrative_agent_affirmation") or "").strip()
        label = affirmed or str(source.get("custom_label") or source.get("label") or "").strip()
        is_character = bool(affirmed) or (category == "identification" and subcategory == "character")
        if not is_character or not label:
            continue
        parent_id = str(source.get("id") or f"manual-character:{row_index}")
        keyframes = [item for item in source.get("geometry_keyframes") or [] if isinstance(item, Mapping)]
        occurrences = keyframes or [{"time": source.get("timestamp_seconds", source.get("start_seconds")), "coordinates": source.get("coordinates"), "source": "manual_annotation"}]
        for occurrence_index, occurrence in enumerate(occurrences):
            coordinates = occurrence.get("coordinates") if isinstance(occurrence.get("coordinates"), Mapping) else None
            source_time = occurrence.get("time")
            if source_time is None:
                source_time = source.get("timestamp_seconds", source.get("start_seconds"))
            region = bounded_region(coordinates) if coordinates else None
            if not region or source_time is None:
                continue
            occurrence_id = f"manual-character-occurrence:{parent_id}:{occurrence_index}:{float(source_time):.3f}"
            projected.append({
                "id": occurrence_id,
                "source_id": source_id,
                "source_version_id": source_version_id,
                "modality": "narrative_agent",
                "forensic_artifact_kind": "character_occurrence",
                "maturity_state": "confirmed" if affirmed or source.get("updated_by") == "analyst" else "candidate",
                "canonical_ref": {"artifact": "annotation_corrections.manual_visual_annotations", "collection": "manual_visual_annotations", "record_id": parent_id},
                "parent_annotation_id": parent_id,
                "occurrence_index": occurrence_index,
                "temporal_scope": {"start_seconds": float(source_time), "end_seconds": float(source_time), "clock_id": "source_media.clock"},
                "label": label,
                "authority": "explicit_user_confirmation" if affirmed or source.get("updated_by") == "analyst" else "governed_visual_annotation",
                "visual_coordinates": {
                    "coordinate_system": "normalized_0_1",
                    **region,
                },
                "coordinate_provenance": {
                    "method": f"{str(occurrence.get('source') or 'manual_annotation_keyframe')}:bounded_to_source_frame",
                    "source_artifact": "annotation_corrections.manual_visual_annotations",
                    "authority": "analyst_confirmation" if affirmed or source.get("updated_by") == "analyst" else "governed_annotation",
                },
                "eligibility": "eligible_for_review",
            })
    return projected
