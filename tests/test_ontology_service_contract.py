import copy
import sys
from pathlib import Path

import pytest

ANALYSIS_DIR = Path(__file__).resolve().parents[1] / "src" / "backend" / "analysis"
sys.path.insert(0, str(ANALYSIS_DIR))

from ontology_service import (  # noqa: E402
    OntologyError,
    list_ontology_packs,
    load_ontology_registry,
    resolve_concept,
    validate_concept_application,
    validate_ontology_registry,
)


def test_forensic_core_pack_loads_and_resolves_hierarchy():
    registry = load_ontology_registry()
    packs = list_ontology_packs(registry)
    assert packs[0] == {
        "pack_id": "datascene.forensic.core",
        "version": "1.0.0",
        "title": "Datascene Forensic Upper Ontology",
        "governance_status": "active",
        "license": "CC-BY-4.0",
        "concept_count": 17,
    }
    assert "datascene.forensic.perspective" in {pack["pack_id"] for pack in packs}
    assert "datascene.forensic.communication" in {pack["pack_id"] for pack in packs}
    perspective_pack = next(
        pack for pack in packs if pack["pack_id"] == "datascene.forensic.perspective"
    )
    assert perspective_pack["concept_count"] == 14
    concept = resolve_concept(registry, "datascene.forensic.core", "causal_claim")
    assert concept["ancestor_concept_ids"] == ["relational_claim", "claim_record", "record"]
    assert concept["epistemic_ceiling"] == "hypothesized"
    assert "causation" in concept["prohibited_inferences"][0]


def test_application_enforces_epistemic_ceiling_and_required_anchors():
    concept = resolve_concept(load_ontology_registry(), "datascene.forensic.core", "behavior_occurrence")
    result = validate_concept_application(
        concept, epistemic_status="inferred", anchor_kinds=["source", "time_or_position"]
    )
    assert result["eligible"] is False
    assert result["missing_anchor_kinds"] == ["actor_or_track"]
    with pytest.raises(OntologyError, match="epistemic ceiling"):
        validate_concept_application(concept, epistemic_status="interpreted", anchor_kinds=[])


def test_registry_rejects_dangling_and_cyclic_hierarchy():
    dangling = load_ontology_registry()
    dangling["ontology_packs"][0]["concepts"][0]["broader_concept_ids"] = ["missing"]
    with pytest.raises(OntologyError, match="dangling broader concept"):
        validate_ontology_registry(dangling)

    cyclic = load_ontology_registry()
    cyclic["ontology_packs"][0]["concepts"][0]["broader_concept_ids"] = ["evidence_record"]
    with pytest.raises(OntologyError, match="Cyclic broader-concept hierarchy"):
        validate_ontology_registry(cyclic)
