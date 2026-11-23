"""Governed transcript A/B evaluation and layer construction.

The experiment never replaces the operational transcript. Raw ASR, aligned,
normalised, reviewed and derived projections remain distinct artifacts. Manual
review is the only reference authority for quality metrics and downstream text.
"""
from __future__ import annotations

import hashlib
import importlib.util
import json
import os
import re
import subprocess
import unicodedata
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Mapping, Optional, Sequence


EXPERIMENT_SCHEMA = "vaa1.transcript_ab_experiment.v1"
LAYER_SCHEMA = "vaa1.governed_transcript_layers.v1"
WORD_RE = re.compile(r"[^\W_]+(?:['’][^\W_]+)?", re.UNICODE)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _fingerprint(value: Any) -> str:
    payload = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def normalize_evidence_text(value: Any) -> str:
    """Conservative NFC/whitespace normalization; no lexical rewriting."""
    text = unicodedata.normalize("NFC", str(value or ""))
    text = text.replace("\u00a0", " ")
    return re.sub(r"\s+", " ", text).strip()


def evaluation_tokens(value: Any) -> list[str]:
    return [token.lower().replace("’", "'") for token in WORD_RE.findall(normalize_evidence_text(value))]


def flatten_words(transcript: Mapping[str, Any]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for segment_index, segment in enumerate(transcript.get("segments") or []):
        if not isinstance(segment, Mapping):
            continue
        words = segment.get("words") if isinstance(segment.get("words"), list) else []
        if words:
            for word_index, word in enumerate(words):
                if not isinstance(word, Mapping):
                    continue
                token_rows = evaluation_tokens(word.get("word") or word.get("text"))
                if not token_rows:
                    continue
                rows.append({
                    "token": token_rows[0], "text": word.get("word") or word.get("text"),
                    "start": word.get("start"), "end": word.get("end"),
                    "speaker": word.get("speaker") or segment.get("speaker"),
                    "segment_index": segment_index, "word_index": word_index,
                })
            continue
        tokens = evaluation_tokens(segment.get("text"))
        start, end = segment.get("start"), segment.get("end")
        duration = (float(end) - float(start)) if isinstance(start, (int, float)) and isinstance(end, (int, float)) else None
        for word_index, token in enumerate(tokens):
            fraction_left = word_index / max(1, len(tokens))
            fraction_right = (word_index + 1) / max(1, len(tokens))
            rows.append({
                "token": token, "text": token,
                "start": float(start) + duration * fraction_left if duration is not None else None,
                "end": float(start) + duration * fraction_right if duration is not None else None,
                "speaker": segment.get("speaker"), "segment_index": segment_index,
                "word_index": word_index, "timing_is_interpolated": duration is not None,
            })
    return rows


@dataclass(frozen=True)
class AlignmentOp:
    operation: str
    reference_index: Optional[int]
    hypothesis_index: Optional[int]


def align_token_sequences(reference: Sequence[str], hypothesis: Sequence[str]) -> list[AlignmentOp]:
    rows, cols = len(reference) + 1, len(hypothesis) + 1
    costs = [[0] * cols for _ in range(rows)]
    back: list[list[tuple[str, Optional[int], Optional[int]] | None]] = [[None] * cols for _ in range(rows)]
    for i in range(1, rows):
        costs[i][0], back[i][0] = i, ("deletion", i - 1, None)
    for j in range(1, cols):
        costs[0][j], back[0][j] = j, ("insertion", None, j - 1)
    for i in range(1, rows):
        for j in range(1, cols):
            same = reference[i - 1] == hypothesis[j - 1]
            candidates = [
                (costs[i - 1][j - 1] + (0 if same else 1), "equal" if same else "substitution", i - 1, j - 1),
                (costs[i - 1][j] + 1, "deletion", i - 1, None),
                (costs[i][j - 1] + 1, "insertion", None, j - 1),
            ]
            best = min(candidates, key=lambda row: (row[0], 0 if row[1] in {"equal", "substitution"} else 1))
            costs[i][j], back[i][j] = best[0], best[1:]
    operations: list[AlignmentOp] = []
    i, j = len(reference), len(hypothesis)
    while i or j:
        operation, ref_index, hyp_index = back[i][j] or ("equal", i - 1, j - 1)
        operations.append(AlignmentOp(operation, ref_index, hyp_index))
        if operation in {"equal", "substitution"}: i, j = i - 1, j - 1
        elif operation == "deletion": i -= 1
        else: j -= 1
    return list(reversed(operations))


def evaluate_transcript(hypothesis: Mapping[str, Any], reviewed_reference: Mapping[str, Any]) -> dict[str, Any]:
    reference_words, hypothesis_words = flatten_words(reviewed_reference), flatten_words(hypothesis)
    operations = align_token_sequences(
        [row["token"] for row in reference_words], [row["token"] for row in hypothesis_words],
    )
    counts = {name: sum(op.operation == name for op in operations) for name in ("equal", "substitution", "deletion", "insertion")}
    reference_count = len(reference_words)
    timestamp_errors, speaker_errors, speaker_comparisons = [], 0, 0
    for operation in operations:
        if operation.operation != "equal" or operation.reference_index is None or operation.hypothesis_index is None:
            continue
        ref, hyp = reference_words[operation.reference_index], hypothesis_words[operation.hypothesis_index]
        if all(isinstance(row.get(key), (int, float)) for row in (ref, hyp) for key in ("start", "end")):
            timestamp_errors.append((abs(float(ref["start"]) - float(hyp["start"])) + abs(float(ref["end"]) - float(hyp["end"]))) / 2)
        if ref.get("speaker") and hyp.get("speaker"):
            speaker_comparisons += 1
            speaker_errors += int(str(ref["speaker"]) != str(hyp["speaker"]))
    lexical_edits = counts["substitution"] + counts["deletion"] + counts["insertion"]
    return {
        "reference_word_count": reference_count,
        "hypothesis_word_count": len(hypothesis_words),
        "word_error_rate": lexical_edits / reference_count if reference_count else None,
        "edit_counts": counts,
        "timestamp_error": {
            "matched_word_count": len(timestamp_errors),
            "mean_absolute_boundary_error_seconds": sum(timestamp_errors) / len(timestamp_errors) if timestamp_errors else None,
        },
        "speaker_attribution": {
            "compared_word_count": speaker_comparisons,
            "error_count": speaker_errors,
            "error_rate": speaker_errors / speaker_comparisons if speaker_comparisons else None,
        },
        "correction_workload": {
            "lexical_edit_count": lexical_edits,
            "speaker_reassignment_count": speaker_errors,
            "total_observed_corrections": lexical_edits + speaker_errors,
            "analyst_minutes": None,
            "analyst_minutes_status": "requires_observed_interaction_receipts",
        },
    }


def build_transcript_layers(
    *, raw: Mapping[str, Any], aligned: Mapping[str, Any], reviewed: Optional[Mapping[str, Any]] = None,
) -> dict[str, Any]:
    reviewed_payload = dict(reviewed or aligned)
    normalized_segments = [
        {**dict(segment), "text": normalize_evidence_text(segment.get("text"))}
        for segment in aligned.get("segments") or [] if isinstance(segment, Mapping)
    ]
    return {
        "schema": LAYER_SCHEMA, "created_at": _now_iso(),
        "authority_order": ["reviewed_transcript", "aligned_transcript", "raw_transcript"],
        "raw_transcript": {"immutable": True, "fingerprint": _fingerprint(raw), "payload": dict(raw)},
        "aligned_transcript": {"immutable": True, "fingerprint": _fingerprint(aligned), "payload": dict(aligned)},
        "normalized_transcript": {"lexical_rewriting": False, "segments": normalized_segments},
        "reviewed_transcript": {"human_authoritative": reviewed is not None, "payload": reviewed_payload},
        "verbatim_evidence_transcript": {"source": "reviewed_transcript" if reviewed is not None else "aligned_transcript", "payload": reviewed_payload},
        "reading_transcript": {
            "status": "separate_projection_not_generated", "filler_removal_default": False,
            "grammatical_rewrite_default": False, "must_not_replace_verbatim": True,
        },
        "derived_transcript": {
            "source": "reviewed_transcript" if reviewed is not None else "aligned_transcript",
            "consumers": ["words", "sentences", "speaker_turns", "topic_passages", "pos", "ner", "narrative_agent_speech_evidence"],
            "invalidation_rule": "manual_review_change_invalidates_all_derived_consumers",
        },
    }


def runtime_readiness() -> dict[str, Any]:
    capability_python = Path(os.environ.get("VAA1_WHISPERX_PYTHON") or "")
    capability = {"status": "not_configured", "python": None}
    if capability_python.is_file():
        capability = {"status": "configured", "python": str(capability_python)}
        try:
            probe_environment = dict(os.environ)
            probe_environment["USE_TF"] = "0"
            probe = subprocess.run(
                [str(capability_python), "-c", "import whisperx,faster_whisper,torch; print(torch.__version__)"],
                check=True, capture_output=True, text=True, timeout=60, env=probe_environment,
            )
            capability.update({"status": "available", "torch": probe.stdout.strip()})
        except (OSError, subprocess.SubprocessError) as exc:
            capability.update({"status": "unavailable", "reason": f"{type(exc).__name__}: {exc}"})
    isolated_available = capability.get("status") == "available"
    return {
        "whisperx": "available_isolated" if isolated_available else ("available_in_core" if importlib.util.find_spec("whisperx") else "not_installed"),
        "faster_whisper": "available_isolated" if isolated_available else ("available_in_core" if importlib.util.find_spec("faster_whisper") else "not_installed"),
        "ffmpeg": "required_external_binary",
        "model": "large-v3", "audio_contract": "mono_pcm_s16le_16000hz",
        "diarization": "optional_gated_provider; analyst correction remains authoritative",
        "isolated_runtime": capability,
    }


def build_ab_report(
    *, analysis_id: str, baseline: Mapping[str, Any], candidate: Mapping[str, Any], reviewed_reference: Mapping[str, Any],
    source_audio_fingerprint: str,
    candidate_configuration: Optional[Mapping[str, Any]] = None,
) -> dict[str, Any]:
    baseline_metrics = evaluate_transcript(baseline, reviewed_reference)
    candidate_metrics = evaluate_transcript(candidate, reviewed_reference)
    return {
        "schema": EXPERIMENT_SCHEMA, "analysis_id": analysis_id, "created_at": _now_iso(),
        "experiment_status": "measured_against_reviewed_reference",
        "baseline": {"label": "Datascene present transcription", "metrics": baseline_metrics, "fingerprint": _fingerprint(baseline)},
        "candidate": {"label": "WhisperX large-v3 + language alignment", "metrics": candidate_metrics, "fingerprint": _fingerprint(candidate)},
        "candidate_configuration": {
            "asr_model": "large-v3", "inference_backend": "faster-whisper", "word_alignment": True,
            "diarization": True, "language_mode": "automatic_or_analysis_setup_fixed",
            **dict(candidate_configuration or {}),
        },
        "comparability": {
            "same_audio_required": True,
            "source_audio_fingerprint": source_audio_fingerprint,
            "same_reviewed_reference_required": True,
            "reviewed_reference_fingerprint": _fingerprint(reviewed_reference),
            "raw_outputs_preserved_separately": True,
        },
        "promotion_policy": "candidate_never_replaces_operational_transcript_without_analyst_decision",
    }


def write_ab_report(path: str | Path, payload: Mapping[str, Any]) -> None:
    destination = Path(path)
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
