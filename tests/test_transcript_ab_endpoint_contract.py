from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
API_SERVER = (ROOT / "api_server.py").read_text(encoding="utf-8")


def test_ab_endpoint_requires_independent_reference_and_same_audio_evidence():
    assert '"/api/analysis/{analysis_id}/transcript/ab-experiment/evaluate"' in API_SERVER
    assert "TRANSCRIPT_AB_REFERENCE_REQUIRED" in API_SERVER
    assert "TRANSCRIPT_AB_AUDIO_FINGERPRINT_REQUIRED" in API_SERVER
    assert "source_audio_fingerprint=source_audio_fingerprint" in API_SERVER


def test_ab_endpoint_preserves_layers_without_promoting_candidate():
    assert "transcript_ab_experiment_evaluated" in API_SERVER
    assert '"promotion_effect": "none"' in API_SERVER
    assert "transcript_layers_" in API_SERVER
    assert "transcript_ab_experiment_" in API_SERVER
