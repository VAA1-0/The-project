from pathlib import Path
import sys
import wave

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src" / "backend" / "analysis"))

from media_audio_quality import measure_media_audio_quality  # noqa: E402


def test_media_audio_quality_measures_pcm_without_assigning_a_verdict(tmp_path):
    path = tmp_path / "source.wav"
    samples = np.asarray([0, 32767, -32768, 8192, -8192] * 1600, dtype="<i2")
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(16000)
        handle.writeframes(samples.tobytes())
    artifact = measure_media_audio_quality(path, analysis_id="analysis-a", window_seconds=0.1)
    assert artifact["status"] == "completed_measured"
    assert artifact["summary"]["maximum_clipping_fraction"] > 0
    assert artifact["governance"]["descriptive_measurements_not_distortion_verdicts"] is True
