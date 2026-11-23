"""Governed Datascene projection for shared forensic claims and evidence.

The forensic package is a consumer of canonical evidence and decisions.  It does
not replace the Master Schema, decision ledger, maturity service, or ontology
registry.
"""

from __future__ import annotations

import copy
from typing import Any, Dict, Iterable, Mapping, Optional

try:
    from .ontology_service import OntologyError, resolve_concept
except ImportError:  # Dependency-free contract-test loading.
    from ontology_service import OntologyError, resolve_concept


SCHEMA = "datascene.forensic_claim_evidence.v0"
VISUAL_MODALITIES = {"video", "image", "object", "pose", "gesture", "face", "scene", "graphics", "narrative_agent"}
COORDINATE_SYSTEMS = {"normalized_0_1", "pixels"}
PERSPECTIVE_VALUES = {
    "person": {"first_person", "second_person", "third_person"},
    "scale": {"micro", "meso", "macro"},
    "orientation": {"intrinsic", "social"},
    "expression": {"implicit", "explicit"},
}


class ForensicProjectionError(ValueError):
    """Raised when a projection would violate a canonical boundary."""


def _text(value: Any, field: str) -> str:
    result = str(value or "").strip()
    if not result:
        raise ForensicProjectionError(f"{field} is required")
    return result


def _number(value: Any, field: str) -> float:
    if isinstance(value, bool):
        raise ForensicProjectionError(f"{field} must be numeric")
    try:
        return float(value)
    except (TypeError, ValueError) as exc:
        raise ForensicProjectionError(f"{field} must be numeric") from exc


def validate_visual_coordinates(value: Mapping[str, Any]) -> Dict[str, Any]:
    coordinate_system = _text(value.get("coordinate_system"), "visual_coordinates.coordinate_system")
    if coordinate_system not in COORDINATE_SYSTEMS:
        raise ForensicProjectionError("visual_coordinates.coordinate_system is unsupported")
    result = {
        "coordinate_system": coordinate_system,
        "x": _number(value.get("x"), "visual_coordinates.x"),
        "y": _number(value.get("y"), "visual_coordinates.y"),
        "width": _number(value.get("width", value.get("w")), "visual_coordinates.width"),
        "height": _number(value.get("height", value.get("h")), "visual_coordinates.height"),
    }
    if min(result["x"], result["y"]) < 0 or min(result["width"], result["height"]) <= 0:
        raise ForensicProjectionError("visual coordinates require non-negative origin and positive extent")
    if coordinate_system == "normalized_0_1":
        if result["x"] + result["width"] > 1 or result["y"] + result["height"] > 1:
            raise ForensicProjectionError("normalized visual coordinates must remain inside the source frame")
    else:
        result["frame_width"] = int(_number(value.get("frame_width"), "visual_coordinates.frame_width"))
        result["frame_height"] = int(_number(value.get("frame_height"), "visual_coordinates.frame_height"))
        if result["frame_width"] <= 0 or result["frame_height"] <= 0:
            raise ForensicProjectionError("pixel coordinates require positive source-frame dimensions")
        if result["x"] + result["width"] > result["frame_width"] or result["y"] + result["height"] > result["frame_height"]:
            raise ForensicProjectionError("pixel visual coordinates must remain inside the source frame")
    if value.get("frame_index") is not None:
        result["frame_index"] = int(_number(value["frame_index"], "visual_coordinates.frame_index"))
    return result


def validate_perspective_profile(
    value: Mapping[str, Any], *, known_evidence_ids: set[str]
) -> Dict[str, Any]:
    """Validate orthogonal, provenance-bearing Evidence Table perspectives."""
    assignments: Dict[str, Any] = {}
    for dimension, allowed in PERSPECTIVE_VALUES.items():
        source = value.get(dimension)
        if source is None:
            continue
        if not isinstance(source, Mapping):
            raise ForensicProjectionError(f"perspective_profile.{dimension} must be an assignment")
        selected = _text(source.get("value"), f"perspective_profile.{dimension}.value")
        if selected not in allowed:
            raise ForensicProjectionError(f"unsupported {dimension} perspective: {selected}")
        authority = _text(source.get("authority"), f"perspective_profile.{dimension}.authority")
        analyst_id = str(source.get("analyst_id") or "").strip() or None
        if authority.startswith("analyst") and not analyst_id:
            raise ForensicProjectionError(
                f"perspective_profile.{dimension}.analyst_id is required for analyst authority"
            )
        refs = [str(item) for item in source.get("evidence_refs", []) if item]
        missing = sorted(set(refs) - known_evidence_ids)
        if missing:
            raise ForensicProjectionError(
                f"perspective_profile.{dimension} has unresolved evidence refs: {missing}"
            )
        rationale = str(source.get("rationale") or "").strip()
        if selected in {"intrinsic", "implicit"} and not rationale:
            raise ForensicProjectionError(f"{selected} perspective requires an explicit rationale")
        assignments[dimension] = {
            "value": selected,
            "ontology_ref": {
                "pack_id": "datascene.forensic.perspective",
                "pack_version": "1.0.0",
                "concept_id": selected,
            },
            "authority": authority,
            "analyst_id": analyst_id,
            "evidence_refs": refs,
            "rationale": rationale or None,
        }
    if not assignments:
        raise ForensicProjectionError("perspective_profile requires at least one dimension")
    return assignments


def resolve_ontology_reference(
    concept_ref: Mapping[str, Any], registry: Optional[Dict[str, Any]] = None
) -> Dict[str, Any]:
    pack_id = _text(concept_ref.get("pack_id"), "concept_ref.pack_id")
    concept_id = _text(concept_ref.get("concept_id"), "concept_ref.concept_id")
    version = str(concept_ref.get("pack_version") or "").strip() or None
    result = {
        "pack_id": pack_id,
        "pack_version": version,
        "concept_id": concept_id,
        "resolution_status": "unresolved_registry",
    }
    if registry is None:
        return result
    try:
        resolved = resolve_concept(registry, pack_id, concept_id, version=version)
    except OntologyError:
        return result
    return {**resolved, "resolution_status": "resolved"}


def project_forensic_claim_evidence(
    *,
    project_id: str,
    analysis_id: str,
    workspace_id: str,
    analyst_id: str,
    evidence: Iterable[Mapping[str, Any]],
    claims: Iterable[Mapping[str, Any]],
    registry: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Create a deterministic, non-authoritative forensic projection."""

    boundary = {
        "project_id": _text(project_id, "project_id"),
        "analysis_id": _text(analysis_id, "analysis_id"),
        "workspace_id": _text(workspace_id, "workspace_id"),
    }
    analyst_ref = {"analyst_id": _text(analyst_id, "analyst_id")}
    projected_evidence = []
    evidence_ids: set[str] = set()
    for source in evidence:
        row = copy.deepcopy(dict(source))
        evidence_id = _text(row.get("id"), "evidence.id")
        if evidence_id in evidence_ids:
            raise ForensicProjectionError(f"duplicate evidence id: {evidence_id}")
        evidence_ids.add(evidence_id)
        for key, expected in boundary.items():
            actual = str(row.get(key) or expected)
            if actual != expected:
                raise ForensicProjectionError(f"evidence {evidence_id} crosses {key} boundary")
            row[key] = expected
        row["source_id"] = _text(row.get("source_id"), f"evidence {evidence_id}.source_id")
        row["source_version_id"] = _text(
            row.get("source_version_id"), f"evidence {evidence_id}.source_version_id"
        )
        modality = _text(row.get("modality"), f"evidence {evidence_id}.modality")
        row["modality"] = modality
        if modality in VISUAL_MODALITIES:
            coordinates = row.get("visual_coordinates")
            if not isinstance(coordinates, Mapping):
                raise ForensicProjectionError(
                    f"visual evidence {evidence_id} requires source visual_coordinates"
                )
            row["visual_coordinates"] = validate_visual_coordinates(coordinates)
        concept_refs = row.get("concept_refs") or []
        if not isinstance(concept_refs, list):
            raise ForensicProjectionError(f"evidence {evidence_id}.concept_refs must be a list")
        row["concept_refs"] = [resolve_ontology_reference(item, registry) for item in concept_refs]
        row["projection_authority"] = "canonical_source_reference"
        projected_evidence.append(row)

    projected_claims = []
    claim_ids: set[str] = set()
    for source in claims:
        row = copy.deepcopy(dict(source))
        claim_id = _text(row.get("id"), "claim.id")
        if claim_id in claim_ids:
            raise ForensicProjectionError(f"duplicate claim id: {claim_id}")
        claim_ids.add(claim_id)
        for key, expected in boundary.items():
            actual = str(row.get(key) or expected)
            if actual != expected:
                raise ForensicProjectionError(f"claim {claim_id} crosses {key} boundary")
            row[key] = expected
        refs = [str(item) for item in row.get("evidence_refs", []) if item]
        missing = sorted(set(refs) - evidence_ids)
        if missing:
            raise ForensicProjectionError(f"claim {claim_id} has unresolved evidence refs: {missing}")
        row["evidence_refs"] = refs
        row["concept_refs"] = [
            resolve_ontology_reference(item, registry) for item in (row.get("concept_refs") or [])
        ]
        row["canonical_decision_refs"] = [
            str(item) for item in row.get("canonical_decision_refs", []) if item
        ]
        if row.get("perspective_profile") is not None:
            if not isinstance(row["perspective_profile"], Mapping):
                raise ForensicProjectionError(f"claim {claim_id}.perspective_profile must be an object")
            row["perspective_profile"] = validate_perspective_profile(
                row["perspective_profile"], known_evidence_ids=evidence_ids
            )
        row["projection_only"] = True
        projected_claims.append(row)

    unresolved = sorted({
        f"{ref['pack_id']}@{ref.get('pack_version') or '?'}:{ref['concept_id']}"
        for row in projected_evidence + projected_claims
        for ref in row.get("concept_refs", [])
        if ref.get("resolution_status") != "resolved"
    })
    return {
        "schema": SCHEMA,
        **boundary,
        "analyst_ref": analyst_ref,
        "canonical_authority": {
            "master_schema": "referenced_not_replaced",
            "decision_ledger": "referenced_not_replaced",
            "maturity_system": "referenced_not_replaced",
            "ontology_registry": "resolved_when_available",
        },
        "evidence": projected_evidence,
        "claims": projected_claims,
        "capability_gaps": [
            {"kind": "ontology_term_unresolved", "concept_ref": item} for item in unresolved
        ],
    }
