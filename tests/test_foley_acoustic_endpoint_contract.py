from pathlib import Path


SOURCE = (Path(__file__).resolve().parents[1] / "api_server.py").read_text(encoding="utf-8")


def test_foley_endpoint_persists_private_embeddings_and_public_measurements():
    endpoint = SOURCE.split('async def measure_foley_acoustics_endpoint(', 1)[1].split('\n\n@app.', 1)[0]
    assert 'write_foley_acoustic_measurement' in endpoint
    assert 'public_result.pop("embedding_index", {})' in endpoint
    assert 'foley_acoustic_measurement_completed' in endpoint
    assert 'status["foley_acoustic_measurement"] = public_result' in endpoint
    assert 'persist_analysis_record_for_status(status)' in endpoint


def test_status_rehydrates_latest_public_foley_measurement_without_embeddings():
    status_endpoint = SOURCE.split('async def get_analysis_status(analysis_id: str)', 1)[1]
    assert '"foley_acoustic_measurement": status.get("foley_acoustic_measurement")' in status_endpoint
    assert 'if key != "embedding_index"' in status_endpoint


def test_automatic_recognition_is_local_opt_in_and_excludes_governed_audio_kinds():
    endpoint = SOURCE.split('async def measure_foley_acoustics_endpoint(', 1)[1].split('\n\n@app.', 1)[0]
    assert 'allow_model_download' in endpoint
    assert 'load_ast_recognizer' in endpoint
    assert '("speech", "music", "silence")' in endpoint
    assert 'foley_scan_candidate' in endpoint
    assert 'recognizer is not None' in endpoint
