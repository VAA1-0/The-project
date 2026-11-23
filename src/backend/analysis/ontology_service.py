"""Versioned, scientifically governed ontology packages for Datascene."""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any, Dict, Iterable, Mapping


DEFAULT_REGISTRY_PATH = (
    Path(__file__).resolve().parents[3] / "docs" / "inventory" / "ontology_registry.json"
)
EPISTEMIC_ORDER = {
    "observed": 0,
    "detected": 1,
    "measured": 2,
    "corroborated": 3,
    "inferred": 4,
    "interpreted": 5,
    "hypothesized": 6,
}


class OntologyError(ValueError):
    pass


def load_ontology_registry(path: str | Path | None = None) -> Dict[str, Any]:
    registry_path = Path(path) if path else DEFAULT_REGISTRY_PATH
    payload = json.loads(registry_path.read_text(encoding="utf-8"))
    validate_ontology_registry(payload)
    return payload


def _packs(payload: Mapping[str, Any]) -> list[Dict[str, Any]]:
    packs = payload.get("ontology_packs")
    if not isinstance(packs, list) or not packs:
        raise OntologyError("ontology_packs must be a non-empty list")
    return packs


def validate_ontology_registry(payload: Mapping[str, Any]) -> None:
    if payload.get("schema") != "datascene.ontology_registry.v1":
        raise OntologyError("Unsupported ontology registry schema")
    pack_keys: set[tuple[str, str]] = set()
    for pack in _packs(payload):
        pack_id = str(pack.get("pack_id") or "").strip()
        version = str(pack.get("version") or "").strip()
        if not pack_id or not version:
            raise OntologyError("Every ontology pack requires pack_id and version")
        key = (pack_id, version)
        if key in pack_keys:
            raise OntologyError(f"Duplicate ontology pack: {pack_id}@{version}")
        pack_keys.add(key)
        if not pack.get("license") or not pack.get("governance_status"):
            raise OntologyError(f"Ontology pack {pack_id}@{version} requires licence and governance status")
        concepts = pack.get("concepts")
        if not isinstance(concepts, list) or not concepts:
            raise OntologyError(f"Ontology pack {pack_id}@{version} requires concepts")
        by_id: Dict[str, Dict[str, Any]] = {}
        for concept in concepts:
            concept_id = str(concept.get("concept_id") or "").strip()
            if not concept_id or concept_id in by_id:
                raise OntologyError(f"Invalid or duplicate concept id in {pack_id}@{version}: {concept_id}")
            if not str(concept.get("preferred_label") or "").strip():
                raise OntologyError(f"Concept {concept_id} requires preferred_label")
            if not str(concept.get("definition") or "").strip():
                raise OntologyError(f"Concept {concept_id} requires a definition")
            ceiling = str(concept.get("epistemic_ceiling") or "")
            if ceiling not in EPISTEMIC_ORDER:
                raise OntologyError(f"Concept {concept_id} has invalid epistemic_ceiling")
            by_id[concept_id] = concept
        for concept_id, concept in by_id.items():
            for broader_id in concept.get("broader_concept_ids", []):
                if broader_id not in by_id:
                    raise OntologyError(f"Concept {concept_id} has dangling broader concept: {broader_id}")
        visiting: set[str] = set()
        visited: set[str] = set()

        def visit(concept_id: str) -> None:
            if concept_id in visiting:
                raise OntologyError(f"Cyclic broader-concept hierarchy at {concept_id}")
            if concept_id in visited:
                return
            visiting.add(concept_id)
            for broader_id in by_id[concept_id].get("broader_concept_ids", []):
                visit(str(broader_id))
            visiting.remove(concept_id)
            visited.add(concept_id)

        for concept_id in by_id:
            visit(concept_id)


def list_ontology_packs(registry: Mapping[str, Any]) -> list[Dict[str, Any]]:
    return [{
        "pack_id": pack["pack_id"],
        "version": pack["version"],
        "title": pack.get("title"),
        "governance_status": pack.get("governance_status"),
        "license": pack.get("license"),
        "concept_count": len(pack.get("concepts") or []),
    } for pack in _packs(registry)]


def _select_pack(registry: Mapping[str, Any], pack_id: str, version: str | None) -> Dict[str, Any]:
    matches = [pack for pack in _packs(registry) if pack.get("pack_id") == pack_id and (version is None or pack.get("version") == version)]
    if not matches:
        raise OntologyError(f"Unknown ontology pack: {pack_id}{'@' + version if version else ''}")
    if version is None:
        active = [pack for pack in matches if pack.get("governance_status") == "active"]
        if len(active) != 1:
            raise OntologyError(f"Ontology pack version is ambiguous: {pack_id}")
        return active[0]
    return matches[0]


def resolve_concept(
    registry: Mapping[str, Any],
    pack_id: str,
    concept_id: str,
    *,
    version: str | None = None,
    follow_replacement: bool = True,
) -> Dict[str, Any]:
    pack = _select_pack(registry, pack_id, version)
    concepts = {str(item["concept_id"]): item for item in pack["concepts"]}
    requested = concept_id
    concept = concepts.get(concept_id)
    if concept is None:
        raise OntologyError(f"Unknown ontology concept: {pack_id}:{concept_id}")
    replacement_path: list[str] = []
    while follow_replacement and concept.get("deprecated") and concept.get("replaced_by"):
        replacement_path.append(str(concept["concept_id"]))
        replacement = str(concept["replaced_by"])
        if replacement in replacement_path or replacement not in concepts:
            raise OntologyError(f"Invalid replacement lineage: {pack_id}:{requested}")
        concept = concepts[replacement]
    ancestors: list[str] = []
    frontier = list(concept.get("broader_concept_ids") or [])
    while frontier:
        parent = str(frontier.pop(0))
        if parent in ancestors:
            continue
        ancestors.append(parent)
        frontier.extend(concepts[parent].get("broader_concept_ids") or [])
    return {
        "pack_id": pack_id,
        "pack_version": pack["version"],
        "requested_concept_id": requested,
        "concept_id": concept["concept_id"],
        "preferred_label": concept["preferred_label"],
        "definition": concept["definition"],
        "concept_kind": concept["concept_kind"],
        "broader_concept_ids": list(concept.get("broader_concept_ids") or []),
        "ancestor_concept_ids": ancestors,
        "epistemic_ceiling": concept["epistemic_ceiling"],
        "applicable_lenses": list(concept.get("applicable_lenses") or []),
        "required_anchor_kinds": list(concept.get("required_anchor_kinds") or []),
        "prohibited_inferences": list(concept.get("prohibited_inferences") or []),
        "deprecated": bool(concept.get("deprecated")),
        "replacement_path": replacement_path,
        "license": pack["license"],
        "governance_status": pack["governance_status"],
    }


def validate_concept_application(
    concept: Mapping[str, Any], *, epistemic_status: str, anchor_kinds: Iterable[str]
) -> Dict[str, Any]:
    status = str(epistemic_status or "")
    if status not in EPISTEMIC_ORDER:
        raise OntologyError(f"Unsupported epistemic status: {status}")
    ceiling = str(concept.get("epistemic_ceiling") or "")
    if EPISTEMIC_ORDER[status] > EPISTEMIC_ORDER[ceiling]:
        raise OntologyError(f"{concept.get('concept_id')} cannot be asserted above its epistemic ceiling {ceiling}")
    available = {str(item) for item in anchor_kinds if item}
    required = {str(item) for item in concept.get("required_anchor_kinds", []) if item}
    missing = sorted(required - available)
    return {
        "eligible": not missing,
        "missing_anchor_kinds": missing,
        "epistemic_status": status,
        "epistemic_ceiling": ceiling,
    }


def public_ontology_registry(registry: Mapping[str, Any]) -> Dict[str, Any]:
    return copy.deepcopy(dict(registry))
