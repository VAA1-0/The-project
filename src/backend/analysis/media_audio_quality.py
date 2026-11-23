"""Governed descriptive measurements for PCM source audio quality."""

from __future__ import annotations

import json
import os
import tempfile
import wave
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict

import numpy as np


SCHEMA = "vaa1.media_audio_quality.v1"


def _atomic_json(path: Path, payload: Dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(prefix=f".{path.name}.", dir=path.parent)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
            json.dump(payload, handle, indent=2, ensure_ascii=False)
            handle.write("\n")
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def measure_media_audio_quality(
    audio_path: str | Path,
    *,
    analysis_id: str,
    window_seconds: float = 1.0,
    output_path: str | Path | None = None,
) -> Dict[str, Any]:
    """Measure clipping and level statistics without assigning a defect verdict."""
    source = Path(audio_path)
    if not source.is_file():
        raise FileNotFoundError(f"Source audio not found: {source}")
    with wave.open(str(source), "rb") as handle:
        sample_rate = int(handle.getframerate())
        channels = int(handle.getnchannels())
        sample_width = int(handle.getsampwidth())
        frame_count = int(handle.getnframes())
        raw = handle.readframes(frame_count)
    if sample_width != 2:
        raise ValueError("Media audio quality currently requires 16-bit PCM WAV")
    samples = np.frombuffer(raw, dtype="<i2").astype(np.float32)
    if channels > 1:
        samples = samples.reshape(-1, channels).mean(axis=1)
    samples /= 32768.0
    window_size = max(1, int(sample_rate * max(0.1, window_seconds)))
    rows = []
    for offset in range(0, len(samples), window_size):
        window = samples[offset : offset + window_size]
        if not window.size:
            continue
        rms = float(np.sqrt(np.mean(window * window)))
        peak = float(np.max(np.abs(window)))
        rows.append({
            "start": round(offset / sample_rate, 6),
            "end": round(min(len(samples), offset + window_size) / sample_rate, 6),
            "rms": round(rms, 8),
            "peak": round(peak, 8),
            "clipping_fraction": round(float(np.mean(np.abs(window) >= (32767.0 / 32768.0))), 10),
            "dc_offset": round(float(np.mean(window)), 8),
            "crest_factor": round(peak / max(rms, 1e-12), 6),
            "authority": "measured_automatic_detection",
        })

    def mean(field: str) -> float | None:
        values = [float(row[field]) for row in rows]
        return round(float(np.mean(values)), 8) if values else None

    payload = {
        "schema": SCHEMA,
        "analysis_id": analysis_id,
        "status": "completed_measured",
        "method": "PCM amplitude window measurement",
        "source_audio_path": str(source),
        "source_clock": "source_media.clock",
        "parameters": {"window_seconds": window_seconds, "sample_rate": sample_rate, "channels": channels},
        "samples": rows,
        "summary": {
            "sample_count": len(rows),
            "mean_rms": mean("rms"),
            "maximum_peak": max((row["peak"] for row in rows), default=None),
            "mean_clipping_fraction": mean("clipping_fraction"),
            "maximum_clipping_fraction": max((row["clipping_fraction"] for row in rows), default=None),
            "mean_dc_offset": mean("dc_offset"),
            "mean_crest_factor": mean("crest_factor"),
        },
        "governance": {
            "descriptive_measurements_not_distortion_verdicts": True,
            "absence_of_sample_clipping_does_not_establish_pristine_audio": True,
            "source_timed": True,
        },
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }
    if output_path:
        _atomic_json(Path(output_path), payload)
    return payload
