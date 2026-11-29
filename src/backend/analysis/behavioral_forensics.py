"""Governed Behavioral Forensics projection over source-linked measurements.

The projection never manufactures pose, gaze, intention, emotion, or identity.
It packages measurements already present in the analysis and makes missing
measurement families explicit so the analyst can distinguish absence from a
negative finding.
"""

from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import json
import math
from typing import Any, Iterable, Mapping


SCHEMA = "datascene.behavioral_forensic_profile.v1"
PROFILE_VERSION = "1.0.0"


def _number(value: Any) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def _rows(value: Any) -> list[dict[str, Any]]:
    if isinstance(value, Mapping):
        value = value.get("measurements") or value.get("detections") or value.get("items") or []
    return [dict(row) for row in value or [] if isinstance(row, Mapping)]


def _interval(row: Mapping[str, Any]) -> dict[str, float] | None:
    source = row.get("source_interval") if isinstance(row.get("source_interval"), Mapping) else {}
    start = _number(source.get("start", source.get("start_seconds", row.get("start_seconds", row.get("timestamp")))))
    end = _number(source.get("end", source.get("end_seconds", row.get("end_seconds", start))))
    if start is None:
        return None
    return {"start": start, "end": max(start, end if end is not None else start)}


def _bbox(row: Mapping[str, Any]) -> dict[str, float] | None:
    raw = row.get("bbox") if isinstance(row.get("bbox"), Mapping) else row.get("visual_coordinates")
    if not isinstance(raw, Mapping):
        raw = row.get("coordinates")
    if not isinstance(raw, Mapping):
        return None
    x = _number(raw.get("x", raw.get("x1")))
    y = _number(raw.get("y", raw.get("y1")))
    width = _number(raw.get("w", raw.get("width")))
    height = _number(raw.get("h", raw.get("height")))
    x2, y2 = _number(raw.get("x2")), _number(raw.get("y2"))
    if width is None and x is not None and x2 is not None:
        width = x2 - x
    if height is None and y is not None and y2 is not None:
        height = y2 - y
    if None in {x, y, width, height} or width <= 0 or height <= 0:
        return None
    return {"x": x, "y": y, "w": width, "h": height}


def _keypoints(row: Mapping[str, Any]) -> list[dict[str, Any]]:
    points = row.get("keypoints") or row.get("landmarks") or []
    result = []
    for index, point in enumerate(points if isinstance(points, list) else []):
        if not isinstance(point, Mapping):
            continue
        x, y = _number(point.get("x")), _number(point.get("y"))
        if x is None or y is None:
            continue
        result.append({
            "name": str(point.get("name") or point.get("id") or index),
            "x": x,
            "y": y,
            "confidence": _number(point.get("confidence", point.get("score"))),
            "occluded": bool(point.get("occluded", False)),
            "velocity_x": _number(point.get("velocity_x", point.get("vx"))),
            "velocity_y": _number(point.get("velocity_y", point.get("vy"))),
            "movement": _number(point.get("movement", point.get("displacement"))),
        })
    return result


def _measurement_record(row: Mapping[str, Any], family: str, index: int) -> dict[str, Any] | None:
    interval = _interval(row)
    if not interval:
        return None
    record_id = str(row.get("evidence_id") or row.get("measurement_id") or f"behavioral:{family}:{index}")
    return {
        "record_id": record_id,
        "family": family,
        "label": str(row.get("movement_type") or row.get("action") or row.get("label") or family.replace("_", " ")),
        "source_interval": interval,
        "bbox": _bbox(row),
        "keypoints": _keypoints(row),
        "subject_ref": row.get("narrative_agent_label") or row.get("subject_ref") or row.get("track_id"),
        "confidence": _number(row.get("confidence")),
        "provider": row.get("provider"),
        "provider_version": row.get("provider_version"),
        "authority": str(row.get("authority") or "measured_candidate_evidence"),
        "maturity": str(row.get("maturity") or "candidate_only"),
        "traceback_refs": [str(ref) for ref in row.get("traceback_refs") or [] if ref],
        "measurements": {
            key: row.get(key) for key in (
                "movement_intensity", "normalized_centroid_speed_per_second",
                "normalized_scale_rate_per_second", "joint_angles", "velocity", "acceleration",
            ) if row.get(key) is not None
        },
    }


def _line_of_sight_record(row: Mapping[str, Any], index: int) -> dict[str, Any] | None:
    interval = _interval(row)
    origin = row.get("origin") if isinstance(row.get("origin"), Mapping) else {}
    direction = row.get("direction") if isinstance(row.get("direction"), Mapping) else {}
    ox, oy = _number(origin.get("x")), _number(origin.get("y"))
    dx, dy = _number(direction.get("x")), _number(direction.get("y"))
    if not interval or None in {ox, oy, dx, dy}:
        return None
    magnitude = math.hypot(dx, dy)
    if magnitude <= 1e-9:
        return None
    target = row.get("target") if isinstance(row.get("target"), Mapping) else {}
    return {
        "record_id": str(row.get("evidence_id") or row.get("measurement_id") or f"behavioral:line_of_sight:{index}"),
        "family": "line_of_sight",
        "label": str(row.get("label") or "line-of-sight candidate"),
        "source_interval": interval,
        "bbox": _bbox(row),
        "subject_ref": row.get("subject_ref") or row.get("track_id"),
        "origin": {"x": ox, "y": oy},
        "direction": {"x": dx / magnitude, "y": dy / magnitude},
        "cone_degrees": _number(row.get("cone_degrees")),
        "target": {
            "kind": target.get("kind"), "ref": target.get("ref"), "label": target.get("label"),
            "intersection_state": target.get("intersection_state") or "unresolved",
        },
        "occlusion_state": str(row.get("occlusion_state") or "unmeasured"),
        "confidence": _number(row.get("confidence")),
        "provider": row.get("provider"),
        "provider_version": row.get("provider_version"),
        "authority": str(row.get("authority") or "measured_candidate_evidence"),
        "maturity": str(row.get("maturity") or "candidate_only"),
        "traceback_refs": [str(ref) for ref in row.get("traceback_refs") or [] if ref],
        "qualification": "A projected sight ray is not proof of visual attention, eye contact, intention, or meaning.",
    }


def _lip_activity_records(value: Any) -> list[dict[str, Any]]:
    """Project only actually measured lower-face motion records.

    Active-speaker synchrony is a mouth-motion measurement, not proof of
    speech identity. Unmeasured windows are intentionally excluded.
    """
    result: list[dict[str, Any]] = []
    for index, row in enumerate(_rows(value)):
        if str(row.get("state") or row.get("measurement_state") or "").lower() not in {"measured", "confirmed"}:
            continue
        projected = _measurement_record(row, "lip_activity", index)
        if not projected:
            continue
        projected["label"] = "measured mouth-motion / audio synchrony"
        projected["subject_ref"] = row.get("identity_label") or projected.get("subject_ref")
        projected["measurements"].update({
            key: row.get(key) for key in (
                "mouth_audio_correlation", "best_lag_seconds", "face_coverage",
                "measured_frame_pairs", "probability", "quality",
            ) if row.get(key) is not None
        })
        projected["qualification"] = "Mouth motion is measured; it does not by itself confirm speaker identity or semantic content."
        projected["spatially_renderable"] = bool(projected.get("bbox") or projected.get("keypoints"))
        if not projected["spatially_renderable"]:
            projected["qualification"] = (
                "Temporal mouth/audio synchrony candidate only. No visible mouth geometry is attached, "
                "so this record must not be rendered as a lip overlay and does not by itself confirm speaker identity."
            )
        result.append(projected)
    return result


def _confirmed_narrative_agent_records(value: Any) -> list[dict[str, Any]]:
    """Project analyst-confirmed identities ahead of detector additions."""
    rows = value.get("manual_visual_annotations") if isinstance(value, Mapping) else []
    result: list[dict[str, Any]] = []
    for index, row in enumerate(rows or []):
        if not isinstance(row, Mapping):
            continue
        identity = row.get("identity_affirmation") or row.get("narrative_agent_affirmation")
        correlation = row.get("metadata_correlation") if isinstance(row.get("metadata_correlation"), Mapping) else {}
        event = correlation.get("manual_confirmation_event") if isinstance(correlation.get("manual_confirmation_event"), Mapping) else {}
        confirmed_fields = event.get("confirmed_fields") if isinstance(event.get("confirmed_fields"), Mapping) else {}
        generic_identity = str(identity or "").strip().lower() in {
            "character present", "person", "person present", "unknown", "unresolved"
        }
        analyst_confirmed = bool(
            identity
            and not generic_identity
            and (
                row.get("updated_by") == "analyst"
                or correlation.get("authority_state") == "manual_correction"
                or confirmed_fields.get("narrative_agent") is True
            )
        )
        interval = _interval(row)
        if not analyst_confirmed or not interval:
            continue
        refs = [str(row.get("id") or f"manual-visual-annotation:{index}")]
        if event.get("event_id"):
            refs.append(str(event["event_id"]))
        result.append({
            "record_id": f"behavioral:narrative-agent:{refs[0]}",
            "family": "narrative_agent_presence",
            "label": "analyst-confirmed Narrative Agent",
            "source_interval": interval,
            "bbox": _bbox(row),
            "keypoints": [],
            "subject_ref": str(identity),
            "confidence": 1.0,
            "authority": "analyst_confirmation",
            "maturity": "mature_confirmed",
            "traceback_refs": refs,
            "spatially_renderable": bool(_bbox(row)),
            "qualification": "Confirmed analysis data; retained above measured and model-generated candidates.",
        })
    return result


def build_behavioral_forensic_profile(artifacts: Mapping[str, Any], *, analysis_id: str) -> dict[str, Any]:
    narrative_agents = _confirmed_narrative_agent_records(artifacts.get("annotation_corrections"))
    movement = [record for i, row in enumerate(_rows(artifacts.get("body_movement_detections"))) if (record := _measurement_record(row, "body_movement", i))]
    pose = [record for i, row in enumerate(_rows(artifacts.get("pose_detections"))) if (record := _measurement_record(row, "human_pose", i))]
    gesture = [record for i, row in enumerate(_rows(artifacts.get("gesture_action_candidates"))) if (record := _measurement_record(row, "gesture_action", i))]
    interaction = [record for i, row in enumerate(_rows(artifacts.get("behavioral_interaction_candidates"))) if (record := _measurement_record(row, "interaction", i))]
    lips = _lip_activity_records(artifacts.get("lip_activity_measurements"))
    sight = [record for i, row in enumerate(_rows(artifacts.get("line_of_sight_measurements"))) if (record := _line_of_sight_record(row, i))]
    families = {
        "narrative_agent_presence": narrative_agents,
        "body_movement": movement,
        "human_pose": pose,
        "line_of_sight": sight,
        "gesture_action": gesture,
        "interaction": interaction,
        "lip_activity": lips,
    }
    maturity_rank = {"mature_confirmed": 0, "confirmed": 1, "candidate_only": 2}
    timeline = sorted(
        (record for rows in families.values() for record in rows),
        key=lambda row: (maturity_rank.get(str(row.get("maturity")), 2), row["source_interval"]["start"], row["record_id"]),
    )
    availability = {family: ("measured" if rows else "unsupported_or_not_measured") for family, rows in families.items()}
    digest = hashlib.sha256(json.dumps(timeline, sort_keys=True, separators=(",", ":"), default=str).encode()).hexdigest()
    return {
        "schema": SCHEMA,
        "profile_version": PROFILE_VERSION,
        "analysis_id": analysis_id,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "profile_sha256": digest,
        "status": "completed" if all(families.values()) else "partial" if timeline else "not_available",
        "summary": {
            "available_fields": sum(bool(rows) for rows in families.values()),
            "measurement_count": len(timeline),
            "source_timed": sum(bool(row.get("source_interval")) for row in timeline),
            "spatially_anchored": sum(bool(row.get("bbox") or row.get("keypoints") or row.get("origin")) for row in timeline),
            "candidate_only": sum(row.get("maturity") == "candidate_only" for row in timeline),
            "mature_confirmed": sum(row.get("maturity") == "mature_confirmed" for row in timeline),
        },
        "availability": availability,
        "families": families,
        "timeline": timeline,
        "governance": {
            "projection_only": True,
            "raw_measurements_preserved": True,
            "master_schema_write": "analyst_confirmation_required",
            "semantic_inference": "never_from_pose_or_sight_geometry_alone",
            "abstention_is_visible": True,
        },
        "limitations": [
            "Missing families mean unsupported or not measured, not absence of behaviour.",
            "Pose does not establish identity, intention, emotion, or communicative meaning.",
            "Line of sight does not establish attention, eye contact, intention, or meaning.",
        ],
    }
