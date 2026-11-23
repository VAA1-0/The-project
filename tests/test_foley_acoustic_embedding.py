import math
import struct
import tempfile
import wave
from pathlib import Path

from src.backend.analysis.foley_acoustic_embedding import build_foley_acoustic_measurement, foley_category_from_audioset_predictions, preliminary_foley_category


def write_wave(path: Path):
    rate = 16000
    values = []
    for index in range(rate * 3):
        t = index / rate
        frequency = 180 if t < 1 else 700 if t < 2 else 2200
        values.append(struct.pack("<h", int(22000 * math.sin(2 * math.pi * frequency * t))))
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(1); handle.setsampwidth(2); handle.setframerate(rate); handle.writeframes(b"".join(values))


def test_preliminary_categories_are_review_routes_not_classification():
    assert preliminary_foley_category("gunshot")["id"] == "weapon_discharge_explosion"
    assert preliminary_foley_category("door closes")["id"] == "door_mechanism"
    assert preliminary_foley_category("Clang")["id"] == "impact_collision"
    assert preliminary_foley_category("Dubstep")["id"] == "other_reviewable_foley"
    assert preliminary_foley_category("unknown point sound")["status"] == "review_candidate"
    prediction = foley_category_from_audioset_predictions([{"label": "Music", "score": 0.99}, {"label": "Door", "score": 0.8}])
    assert prediction["id"] == "door_mechanism"
    assert prediction["basis"] == "audioset_ast_candidate"


def test_native_motor_measures_bounded_events_and_excludes_music():
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "source.wav"
        write_wave(path)
        result = build_foley_acoustic_measurement("a", audio_path=path, events=[
            {"event_id": "shot-1", "label": "gunshot", "event_type": "foley", "start": 0, "end": 0.9},
            {"event_id": "shot-2", "label": "gunshot", "event_type": "foley", "start": 0.1, "end": 0.95},
            {"event_id": "door-1", "label": "door closes", "event_type": "foley", "start": 1, "end": 1.9},
            {"event_id": "music-1", "label": "score", "event_type": "music", "start": 2, "end": 2.9},
        ])
    assert result["status"] == "completed_measured"
    assert result["counts"] == {"measured": 3, "missing": 0, "families": 2}
    assert result["taxonomy"]["label_routing_is_classification"] is False
    assert result["governance"]["automatic_maturation"] is False
    shot = next(row for row in result["families"] if row["family_id"] == "weapon_discharge_explosion")
    assert shot["cohesion"] > 0.9
    assert shot["nearest_competing_family_id"] == "door_mechanism"
    assert "embedding" not in shot["members"][0]
    assert len(result["embedding_index"]["shot-1"]["embedding"]) == 32


def test_targeted_recomputation_preserves_unaffected_families():
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "source.wav"
        write_wave(path)
        result = build_foley_acoustic_measurement("a", audio_path=path, affected_family_ids=["door_mechanism"], events=[
            {"event_id": "shot", "label": "gunshot", "event_type": "foley", "start": 0, "end": 0.9},
            {"event_id": "door", "label": "door", "event_type": "foley", "start": 1, "end": 1.9},
        ])
    assert [row["family_id"] for row in result["families"]] == ["door_mechanism"]
    assert result["measurement_scope"]["targeted_recomputation"] is True
    assert result["measurement_scope"]["unaffected_families_preserved"] is True


def test_injected_semantic_recognizer_remains_candidate_and_records_predictions():
    def recognizer(samples, sample_rate):
        return [{"label": "Door", "score": 0.87}, {"label": "Music", "score": 0.4}]
    recognizer.provider = {"id": "test_ast", "model_license": "BSD-3-Clause"}
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "source.wav"
        write_wave(path)
        result = build_foley_acoustic_measurement("a", audio_path=path, semantic_recognizer=recognizer, events=[
            {"event_id": "unknown", "label": "unknown", "event_type": "foley", "start": 1, "end": 1.9},
        ])
    assert result["families"][0]["family_id"] == "door_mechanism"
    assert result["families"][0]["status"] == "review_candidate"
    assert result["families"][0]["members"][0]["semantic_predictions"][0]["label"] == "Door"
    assert result["provider"]["semantic_classifier"]["model_license"] == "BSD-3-Clause"
    assert result["governance"]["automatic_maturation"] is False


def test_long_speaker_like_windows_are_not_admitted_as_foley_seeds():
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "source.wav"
        write_wave(path)
        result = build_foley_acoustic_measurement("a", audio_path=path, events=[
            {"event_id": "speaker-window", "label": "speaker_00", "event_type": "foley", "start": 0, "end": 2.0},
        ])
    assert result["counts"]["measured"] == 0
    assert result["missing_events"][0]["reason"] == "foley_seed_exceeds_concise_1_5s_boundary"


def test_repeat_events_are_proliferation_candidates_not_automatic_maturity():
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "source.wav"
        write_wave(path)
        result = build_foley_acoustic_measurement("a", audio_path=path, events=[
            {"event_id": "shot-1", "label": "gunshot", "event_type": "foley", "start": 0, "end": 0.8},
            {"event_id": "shot-2", "label": "gunshot", "event_type": "foley", "start": 0.1, "end": 0.9},
        ])
    family = result["families"][0]
    assert family["proliferation_candidates"][0]["status"] == "candidate_match"
    assert family["proliferation_candidates"][0]["automatic_maturation"] is False
