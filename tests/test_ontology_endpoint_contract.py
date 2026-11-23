from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def test_ontology_api_exposes_pack_resolution_and_non_writing_evaluation():
    source = (ROOT / "api_server.py").read_text(encoding="utf-8")
    assert '@app.get("/api/ontologies"' in source
    assert '@app.post("/api/ontologies/resolve"' in source
    assert '@app.post("/api/ontologies/evaluate-application"' in source
    assert "validate_concept_application(" in source


def test_forensic_projection_uses_ontology_not_workflow_vocabulary():
    source = (ROOT / "src/backend/analysis/forensic_claim_evidence.py").read_text(encoding="utf-8")
    assert "from .ontology_service import OntologyError, resolve_concept" in source
    assert "resolve_concept(registry, pack_id, concept_id" in source
    assert "resolve_term(registry" not in source
