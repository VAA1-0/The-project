"""Native acoustic measurements for governed, analyst-reviewed Foley families.

The category schematic routes existing labels into review candidates. It is not
an audio classifier. Family quality is measured from bounded source WAV samples
and never grants semantic identity or maturity.
"""
from __future__ import annotations

import hashlib
import json
import math
import re
import wave
from pathlib import Path
from typing import Any, Iterable, Mapping, Optional, Sequence

import numpy as np


SCHEMA = "vaa1.foley_acoustic_measurement.v1"
PROVIDER = "datascene_native_foley_spectral_embedding"
PROVIDER_VERSION = "1.0.0"
TAXONOMY_SCHEMA = "vaa1.preliminary_foley_taxonomy.v1"
AST_MODEL_ID = "MIT/ast-finetuned-audioset-10-10-0.448"
AST_MODEL_REVISION = "main"
AST_MODEL_LICENSE = "BSD-3-Clause"
AUDIOSET_ONTOLOGY_LICENSE = "CC-BY-SA-4.0"
FOLEY_MIN_SEED_SECONDS = 0.08
FOLEY_MAX_SEED_SECONDS = 1.5
FOLEY_PROLIFERATION_SIMILARITY = 0.82

PRELIMINARY_FOLEY_TAXONOMY = [
    {"id": "weapon_discharge_explosion", "label": "Weapon discharge / explosion", "patterns": ("gun", "gunshot", "shot", "blast", "explosion")},
    {"id": "impact_collision", "label": "Impact / collision", "patterns": ("impact", "bang", "crash", "collision", "hit", "clang", "clank", "thud", "knock", "smash")},
    {"id": "footstep_body_contact", "label": "Footstep / body contact", "patterns": ("footstep", "footsteps", "step", "walk", "run")},
    {"id": "door_mechanism", "label": "Door / mechanism", "patterns": ("door", "lock", "latch", "mechanism", "click", "ding", "bell", "buzzer")},
    {"id": "engine_vehicle", "label": "Engine / vehicle", "patterns": ("engine", "motor", "vehicle", "car", "train")},
    {"id": "human_non_speech", "label": "Human non-speech event", "patterns": ("laugh", "laughter", "applause", "clap", "roar", "cry", "cough")},
    {"id": "object_handling", "label": "Object handling", "patterns": ("handle", "drop", "pick", "glass", "metal", "paper", "rattle", "rustle", "scrape")},
    {"id": "liquid_water", "label": "Liquid / water", "patterns": ("water", "liquid", "splash", "pour", "drip")},
    {"id": "other_reviewable_foley", "label": "Other reviewable Foley", "patterns": ()},
]

EXCLUDED_PRIMARY_KINDS = ("speech", "speaker", "voice", "prosody", "music", "silence")


def preliminary_foley_category(label: Any) -> dict[str, Any]:
    text = str(label or "").strip().lower()
    for category in PRELIMINARY_FOLEY_TAXONOMY[:-1]:
        if any(re.search(rf"(?<![a-z0-9]){re.escape(pattern)}(?![a-z0-9])", text) for pattern in category["patterns"]):
            return {"id": category["id"], "label": category["label"], "status": "review_candidate", "basis": "existing_label_keyword_route"}
    fallback = PRELIMINARY_FOLEY_TAXONOMY[-1]
    return {"id": fallback["id"], "label": fallback["label"], "status": "review_candidate", "basis": "unclassified_reviewable_event"}


def foley_category_from_audioset_predictions(predictions: Iterable[Mapping[str, Any]]) -> Optional[dict[str, Any]]:
    """Map AudioSet output into the small review taxonomy without granting maturity."""
    ranked = sorted(
        ({"label": str(row.get("label") or ""), "score": float(row.get("score") or 0.0)} for row in predictions),
        key=lambda row: -row["score"],
    )
    for row in ranked:
        lowered = row["label"].lower()
        if any(value in lowered for value in EXCLUDED_PRIMARY_KINDS):
            continue
        category = preliminary_foley_category(lowered)
        if category["id"] != "other_reviewable_foley":
            return {**category, "basis": "audioset_ast_candidate", "model_label": row["label"], "model_score": row["score"]}
    return None


def ast_runtime_state(*, model_id: str = AST_MODEL_ID) -> dict[str, Any]:
    try:
        from transformers import AutoConfig
        config = AutoConfig.from_pretrained(model_id, local_files_only=True)
        return {"status": "available_local", "model_id": model_id, "model_revision": AST_MODEL_REVISION, "label_count": len(getattr(config, "id2label", {}) or {})}
    except Exception as exc:
        return {"status": "weights_not_installed", "model_id": model_id, "model_revision": AST_MODEL_REVISION, "reason": type(exc).__name__}


def load_ast_recognizer(*, model_id: str = AST_MODEL_ID, allow_download: bool = False):
    """Load the permissively licensed AST provider; network remains opt-in."""
    import torch
    from transformers import AutoFeatureExtractor, AutoModelForAudioClassification

    extractor = AutoFeatureExtractor.from_pretrained(model_id, local_files_only=not allow_download)
    model = AutoModelForAudioClassification.from_pretrained(model_id, local_files_only=not allow_download)
    model.eval()

    def recognise(samples: np.ndarray, sample_rate: int) -> list[dict[str, Any]]:
        signal = np.asarray(samples, dtype=np.float32)
        target_rate = int(getattr(extractor, "sampling_rate", 16000) or 16000)
        if sample_rate != target_rate and signal.size:
            target_size = max(1, int(round(signal.size * target_rate / sample_rate)))
            signal = np.interp(np.linspace(0, signal.size - 1, target_size), np.arange(signal.size), signal).astype(np.float32)
        inputs = extractor(signal, sampling_rate=target_rate, return_tensors="pt")
        with torch.no_grad():
            logits = model(**inputs).logits[0]
            probabilities = torch.sigmoid(logits)
        top = torch.topk(probabilities, k=min(10, probabilities.numel()))
        labels = model.config.id2label
        return [{"label": str(labels.get(int(index), index)), "score": float(score)} for score, index in zip(top.values, top.indices)]

    recognise.provider = {  # type: ignore[attr-defined]
        "id": "huggingface_ast_audioset", "model_id": model_id, "model_revision": AST_MODEL_REVISION,
        "model_license": AST_MODEL_LICENSE, "ontology": "AudioSet", "ontology_license": AUDIOSET_ONTOLOGY_LICENSE,
        "automatic_maturation": False,
    }
    return recognise


def _normalise(vector: Sequence[float]) -> list[float]:
    values = np.asarray(vector, dtype=np.float64)
    magnitude = float(np.linalg.norm(values))
    if not math.isfinite(magnitude) or magnitude <= 0:
        return []
    return (values / magnitude).astype(float).tolist()


def cosine_similarity(left: Sequence[float], right: Sequence[float]) -> Optional[float]:
    if not left or len(left) != len(right):
        return None
    a, b = np.asarray(left, dtype=np.float64), np.asarray(right, dtype=np.float64)
    denominator = float(np.linalg.norm(a) * np.linalg.norm(b))
    return float(np.dot(a, b) / denominator) if denominator > 0 else None


def _load_pcm(path: Path) -> tuple[np.ndarray, int]:
    with wave.open(str(path), "rb") as handle:
        channels, width, rate, frames = handle.getnchannels(), handle.getsampwidth(), handle.getframerate(), handle.getnframes()
        raw = handle.readframes(frames)
    if width == 1:
        values = (np.frombuffer(raw, dtype=np.uint8).astype(np.float64) - 128.0) / 128.0
    elif width == 2:
        values = np.frombuffer(raw, dtype="<i2").astype(np.float64) / 32768.0
    elif width == 4:
        values = np.frombuffer(raw, dtype="<i4").astype(np.float64) / 2147483648.0
    else:
        raise ValueError(f"Unsupported PCM sample width: {width}")
    if channels > 1:
        values = values.reshape(-1, channels).mean(axis=1)
    return values, rate


def acoustic_embedding(samples: np.ndarray, sample_rate: int) -> tuple[list[float], dict[str, Any]]:
    """Return a compact native spectral/temporal embedding with no semantic classifier."""
    signal = np.asarray(samples, dtype=np.float64)
    if signal.size < max(64, int(sample_rate * 0.04)):
        raise ValueError("Foley interval is too short for acoustic measurement")
    signal = signal - float(np.mean(signal))
    peak = float(np.max(np.abs(signal)))
    if peak <= 1e-9:
        raise ValueError("Foley interval is silent")
    windowed = signal * np.hanning(signal.size)
    spectrum = np.abs(np.fft.rfft(windowed)) + 1e-12
    power = spectrum * spectrum
    frequencies = np.fft.rfftfreq(signal.size, d=1.0 / sample_rate)
    power_sum = float(np.sum(power))
    centroid = float(np.sum(frequencies * power) / power_sum)
    bandwidth = float(np.sqrt(np.sum(((frequencies - centroid) ** 2) * power) / power_sum))
    cumulative = np.cumsum(power)
    rolloff_index = int(np.searchsorted(cumulative, cumulative[-1] * 0.85))
    rolloff = float(frequencies[min(rolloff_index, frequencies.size - 1)])
    flatness = float(np.exp(np.mean(np.log(spectrum))) / np.mean(spectrum))
    rms = float(np.sqrt(np.mean(signal * signal)))
    zcr = float(np.mean(np.abs(np.diff(np.signbit(signal)))))
    crest = peak / max(rms, 1e-12)
    duration = signal.size / sample_rate
    nyquist = sample_rate / 2.0
    edges = np.geomspace(40.0, max(80.0, nyquist), 17)
    bands = []
    for low, high in zip(edges[:-1], edges[1:]):
        mask = (frequencies >= low) & (frequencies < high)
        bands.append(math.log1p(float(np.sum(power[mask])) / power_sum * 1000.0))
    temporal = np.array_split(np.abs(signal), 8)
    envelope = [float(np.mean(chunk)) for chunk in temporal]
    raw = [rms, zcr, crest / 20.0, duration / 3.0, centroid / nyquist, bandwidth / nyquist, rolloff / nyquist, flatness, *bands, *envelope]
    vector = _normalise(raw)
    return vector, {
        "embedding_dimensions": len(vector), "sample_rate": sample_rate,
        "duration_seconds": duration, "rms": rms, "zero_crossing_rate": zcr,
        "spectral_centroid_hz": centroid, "spectral_bandwidth_hz": bandwidth,
        "spectral_rolloff_85_hz": rolloff, "spectral_flatness": flatness,
        "feature_schema": "rms_zcr_crest_duration_spectral_shape_16_log_bands_8_envelope.v1",
    }


def build_foley_acoustic_measurement(
    analysis_id: str,
    *,
    audio_path: str | Path,
    events: Iterable[Mapping[str, Any]],
    affected_family_ids: Optional[Iterable[str]] = None,
    semantic_recognizer: Any = None,
) -> dict[str, Any]:
    path = Path(audio_path)
    if not path.is_file():
        raise FileNotFoundError(f"Source audio is unavailable: {path}")
    audio, sample_rate = _load_pcm(path)
    source_fingerprint = hashlib.sha256(path.read_bytes()).hexdigest()
    affected = {str(value) for value in affected_family_ids or [] if str(value)}
    measured, missing = [], []
    for index, event in enumerate(events):
        label = str(event.get("applied_label") or event.get("label") or event.get("event_type") or "Foley event")
        primary = str(event.get("event_type") or event.get("type") or event.get("category") or label).lower()
        if any(kind in primary for kind in EXCLUDED_PRIMARY_KINDS):
            continue
        event_id = str(event.get("event_id") or event.get("id") or event.get("candidate_id") or f"foley:{index}")
        try:
            start = float(event.get("start", event.get("start_seconds")))
            end = float(event.get("end", event.get("end_seconds")))
        except (TypeError, ValueError):
            missing.append({"event_id": event_id, "label": label, "status": "missing", "reason": "source_interval_missing"})
            continue
        duration = end - start
        if duration < FOLEY_MIN_SEED_SECONDS:
            missing.append({"event_id": event_id, "label": label, "start": start, "end": end, "status": "missing", "reason": "foley_seed_shorter_than_80ms"})
            continue
        if duration > FOLEY_MAX_SEED_SECONDS:
            missing.append({"event_id": event_id, "label": label, "start": start, "end": end, "status": "missing", "reason": "foley_seed_exceeds_concise_1_5s_boundary"})
            continue
        lo, hi = max(0, int(start * sample_rate)), min(audio.size, int(end * sample_rate))
        semantic_predictions: list[dict[str, Any]] = []
        if semantic_recognizer is not None:
            semantic_predictions = semantic_recognizer(audio[lo:hi], sample_rate)
        category = foley_category_from_audioset_predictions(semantic_predictions) or preliminary_foley_category(label)
        if affected and category["id"] not in affected:
            continue
        try:
            vector, metrics = acoustic_embedding(audio[lo:hi], sample_rate)
        except ValueError as exc:
            missing.append({"event_id": event_id, "label": label, "start": start, "end": end, "status": "missing", "reason": str(exc)})
            continue
        measured.append({
            "event_id": event_id, "label": label, "start": start, "end": end,
            "source_ref": event.get("source_ref") or f"artifact:audio_event_intervals#{event_id}",
            "category": category, "measurement_state": "measured", "metrics": metrics,
            "semantic_predictions": semantic_predictions,
            "embedding": vector,
            "embedding_sha256": hashlib.sha256(json.dumps(vector, separators=(",", ":")).encode()).hexdigest(),
        })
    families = []
    for family_id in sorted({row["category"]["id"] for row in measured}):
        members = [row for row in measured if row["category"]["id"] == family_id]
        centroid = _normalise(np.mean([row["embedding"] for row in members], axis=0).tolist())
        within = [cosine_similarity(row["embedding"], centroid) or 0.0 for row in members]
        ranked = sorted(zip(members, within), key=lambda pair: (-pair[1], pair[0]["event_id"]))
        representative_id = ranked[0][0]["event_id"]
        for member, similarity in zip(members, within):
            member["centroid_similarity"] = similarity
        families.append({
            "family_id": family_id, "label": members[0]["category"]["label"], "status": "review_candidate",
            "member_count": len(members), "cohesion": sum(within) / len(within),
            "representative_event_id": representative_id, "boundary_event_id": ranked[-1][0]["event_id"],
            "centroid": centroid, "members": members,
            "proliferation_candidates": [
                {
                    "event_id": member["event_id"], "anchor_event_id": representative_id,
                    "similarity": similarity, "threshold": FOLEY_PROLIFERATION_SIMILARITY,
                    "status": "candidate_match" if similarity >= FOLEY_PROLIFERATION_SIMILARITY else "below_match_threshold",
                    "automatic_maturation": False,
                }
                for member, similarity in zip(members, within)
                if member["event_id"] != representative_id
            ],
        })
    embedding_index = {row["event_id"]: {"embedding": row["embedding"], "embedding_sha256": row["embedding_sha256"]} for row in measured}
    for family in families:
        competitors = [(other["family_id"], cosine_similarity(family["centroid"], other["centroid"])) for other in families if other is not family]
        nearest = max(competitors, key=lambda value: value[1] if value[1] is not None else -1.0) if competitors else None
        family["nearest_competing_family_id"] = nearest[0] if nearest else None
        family["nearest_competing_similarity"] = nearest[1] if nearest else None
        family["separation"] = 1.0 - nearest[1] if nearest and nearest[1] is not None else None
        family["ambiguity_margin"] = family["cohesion"] - nearest[1] if nearest and nearest[1] is not None else None
    for family in families:
        for member in family["members"]:
            member.pop("embedding", None)
        family.pop("centroid", None)
    return {
        "schema": SCHEMA, "analysis_id": analysis_id, "status": "completed_measured" if measured else "no_measurable_events",
        "provider": {"id": PROVIDER, "version": PROVIDER_VERSION, "runtime": "local_numpy_stdlib_wave", "semantic_classifier": getattr(semantic_recognizer, "provider", None)},
        "source_audio": {"path": str(path), "sha256": source_fingerprint, "sample_rate": sample_rate},
        "taxonomy": {"schema": TAXONOMY_SCHEMA, "status": "preliminary_review_schematic", "categories": [{"id": row["id"], "label": row["label"]} for row in PRELIMINARY_FOLEY_TAXONOMY], "label_routing_is_classification": False},
        "measurement_scope": {"affected_family_ids": sorted(affected), "targeted_recomputation": bool(affected), "unaffected_families_preserved": True, "seed_duration_seconds": {"minimum": FOLEY_MIN_SEED_SECONDS, "maximum": FOLEY_MAX_SEED_SECONDS}, "proliferation_similarity_threshold": FOLEY_PROLIFERATION_SIMILARITY},
        "families": families, "missing_events": missing, "embedding_index": embedding_index,
        "counts": {"measured": len(measured), "missing": len(missing), "families": len(families)},
        "governance": {"acoustic_similarity_is_not_semantic_equivalence": True, "automatic_semantic_recognition_is_candidate_only": True, "automatic_maturation": False, "analyst_confirmation_required": True, "speech_music_silence_excluded": True, "embedding_export_default": "withheld"},
    }


def write_foley_acoustic_measurement(analysis_id: str, *, audio_path: str | Path, events: Iterable[Mapping[str, Any]], output_json_path: str | Path, affected_family_ids: Optional[Iterable[str]] = None, semantic_recognizer: Any = None) -> dict[str, Any]:
    payload = build_foley_acoustic_measurement(analysis_id, audio_path=audio_path, events=events, affected_family_ids=affected_family_ids, semantic_recognizer=semantic_recognizer)
    destination = Path(output_json_path)
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return payload
