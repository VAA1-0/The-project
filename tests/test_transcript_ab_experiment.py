from src.backend.analysis.transcript_ab_experiment import (
    build_ab_report, build_transcript_layers, evaluate_transcript, normalize_evidence_text, runtime_readiness,
)


REFERENCE = {"segments": [{"speaker": "Madeleine", "text": "Well, um, hello world.", "start": 1.0, "end": 3.0, "words": [
    {"word": "Well", "start": 1.0, "end": 1.3, "speaker": "Madeleine"},
    {"word": "um", "start": 1.4, "end": 1.6, "speaker": "Madeleine"},
    {"word": "hello", "start": 2.0, "end": 2.4, "speaker": "Madeleine"},
    {"word": "world", "start": 2.5, "end": 3.0, "speaker": "Madeleine"},
]}]}


def test_metrics_measure_wer_timing_speaker_and_observed_workload():
    hypothesis = {"segments": [{"speaker": "SPEAKER_00", "text": "Well hello word", "words": [
        {"word": "Well", "start": 1.1, "end": 1.4, "speaker": "Madeleine"},
        {"word": "hello", "start": 2.2, "end": 2.6, "speaker": "SPEAKER_00"},
        {"word": "word", "start": 2.7, "end": 3.1, "speaker": "SPEAKER_00"},
    ]}]}
    metrics = evaluate_transcript(hypothesis, REFERENCE)
    assert metrics["word_error_rate"] == 0.5
    assert metrics["edit_counts"]["deletion"] == 1
    assert metrics["edit_counts"]["substitution"] == 1
    assert metrics["timestamp_error"]["matched_word_count"] == 2
    assert metrics["speaker_attribution"]["error_count"] == 1
    assert metrics["correction_workload"]["analyst_minutes"] is None


def test_layers_preserve_raw_and_aligned_and_manual_review_controls_derivation():
    raw = {"segments": [{"text": "  Well   um  ", "start": 1, "end": 2}]}
    aligned = {"segments": [{"text": " Well\u00a0um ", "start": 1.1, "end": 2.1}]}
    layers = build_transcript_layers(raw=raw, aligned=aligned, reviewed=REFERENCE)
    assert layers["raw_transcript"]["payload"] == raw
    assert layers["aligned_transcript"]["payload"] == aligned
    assert layers["normalized_transcript"]["segments"][0]["text"] == "Well um"
    assert layers["reviewed_transcript"]["human_authoritative"] is True
    assert layers["derived_transcript"]["source"] == "reviewed_transcript"
    assert layers["reading_transcript"]["filler_removal_default"] is False


def test_report_compares_same_reference_without_promoting_candidate():
    report = build_ab_report(
        analysis_id="a", baseline=REFERENCE, candidate=REFERENCE,
        reviewed_reference=REFERENCE, source_audio_fingerprint="sha256:audio-fixture",
    )
    assert report["baseline"]["metrics"]["word_error_rate"] == 0
    assert report["candidate"]["metrics"]["word_error_rate"] == 0
    assert report["promotion_policy"].startswith("candidate_never_replaces")
    assert report["candidate_configuration"]["asr_model"] == "large-v3"
    assert report["comparability"]["source_audio_fingerprint"] == "sha256:audio-fixture"


def test_normalization_does_not_remove_fillers_or_rewrite_grammar():
    assert normalize_evidence_text("  I\u00a0 mean,   um, I ain't. ") == "I mean, um, I ain't."
    assert set(runtime_readiness()) >= {"whisperx", "faster_whisper", "model", "audio_contract"}
