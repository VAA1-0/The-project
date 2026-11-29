from src.backend.analysis.behavioral_forensics import build_behavioral_forensic_profile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def test_behavioral_profile_preserves_measurement_authority_and_abstains():
    profile = build_behavioral_forensic_profile({
        "body_movement_detections": {"measurements": [{
            "evidence_id": "movement:1", "start_seconds": 1, "end_seconds": 2,
            "movement_type": "approaching_camera", "bbox": {"x1": .1, "y1": .2, "x2": .4, "y2": .8},
            "authority": "measured_candidate_evidence", "maturity": "candidate_only",
        }]},
    }, analysis_id="analysis-a")
    assert profile["status"] == "partial"
    assert profile["families"]["body_movement"][0]["authority"] == "measured_candidate_evidence"
    assert profile["availability"]["human_pose"] == "unsupported_or_not_measured"
    assert profile["availability"]["line_of_sight"] == "unsupported_or_not_measured"
    assert profile["availability"]["lip_activity"] == "unsupported_or_not_measured"
    assert profile["governance"]["master_schema_write"] == "analyst_confirmation_required"


def test_line_of_sight_requires_explicit_measured_vector():
    profile = build_behavioral_forensic_profile({
        "line_of_sight_measurements": {"measurements": [
            {"measurement_id": "bad", "start_seconds": 1, "origin": {"x": .2, "y": .3}},
            {"measurement_id": "los:1", "start_seconds": 2, "origin": {"x": .2, "y": .3},
             "direction": {"x": 2, "y": 0}, "target": {"kind": "person", "ref": "track:2"}},
        ]},
    }, analysis_id="analysis-a")
    rows = profile["families"]["line_of_sight"]
    assert len(rows) == 1
    assert rows[0]["direction"] == {"x": 1.0, "y": 0.0}
    assert rows[0]["target"]["intersection_state"] == "unresolved"
    assert "not proof" in rows[0]["qualification"]


def test_lip_activity_uses_measured_mouth_motion_only():
    profile = build_behavioral_forensic_profile({
        "lip_activity_measurements": {"measurements": [
            {"source_interval": {"start": 3, "end": 4}, "state": "unmeasured"},
            {"source_interval": {"start": 5, "end": 6}, "state": "measured",
             "identity_label": "candidate speaker", "mouth_audio_correlation": .72,
             "authority": "measured_candidate_evidence"},
        ]},
    }, analysis_id="analysis-a")
    rows = profile["families"]["lip_activity"]
    assert len(rows) == 1
    assert rows[0]["source_interval"]["start"] == 5
    assert rows[0]["measurements"]["mouth_audio_correlation"] == .72
    assert "does not by itself confirm" in rows[0]["qualification"]


def test_behavioral_lens_is_wired_to_api_and_source_video_navigation():
    api = (ROOT / "api_server.py").read_text(encoding="utf-8")
    board = (ROOT / "src/frontend/app/V2components/components/panels/ForensicEvidenceBoardPanel.tsx").read_text(encoding="utf-8")
    video = (ROOT / "src/frontend/app/V2components/components/panels/VideoPanel.tsx").read_text(encoding="utf-8")
    assert '@app.get("/api/forensic-board/{analysis_id}/lenses/behavioral"' in api
    assert 'data-forensic-behavioral-profile="true"' in board
    assert 'eventBus.emit("behavioralForensicFocus"' in board
    assert 'data-behavioral-forensic-overlay="true"' in video
    assert 'eventBus.on<BehavioralForensicFocus>("behavioralForensicFocus"' in video
    assert 'const HUMAN_POSE_BONES' in video
    assert 'markerEnd="url(#behavioral-motion-arrow)"' in video
    assert '{ family: "human_pose", label: "Pose" }' in video
    assert 'eventBus.getLast<string>("videoIdChanged")' in board
    assert 'label: "Movement"' in video
    assert 'label: "Sight"' in video
    assert 'label: "Lips"' in video
    assert 'behavioralForensicProfileChanged' in board
    assert 'behavioralForensicProfileChanged' in video
