import json
from pathlib import Path
import subprocess

import pytest

from src.backend.analysis import isolated_expression_runtime as runtime


def test_face_runtime_requires_launcher_binding(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("VAA1_FACE_PYTHON", raising=False)
    with pytest.raises(runtime.IsolatedExpressionRuntimeError, match="not configured"):
        runtime.configured_face_python()


def test_expression_worker_uses_configured_interpreter_and_json_boundary(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    python = tmp_path / "python"
    python.write_text("", encoding="utf-8")
    video = tmp_path / "video.mp4"
    video.write_bytes(b"video")
    output = tmp_path / "expressions.json"
    checkpoint = tmp_path / "checkpoint.json"
    monkeypatch.setenv("VAA1_FACE_PYTHON", str(python))

    def fake_run(command, **kwargs):
        assert command[0] == str(python.resolve())
        assert command[1:3] == ["-m", "src.backend.analysis.expression_detector"]
        assert "--checkpoint" in command
        output.write_text(json.dumps([{"timestamp": 1.0, "dominant_emotion": "neutral"}]), encoding="utf-8")
        return subprocess.CompletedProcess(command, 0, stdout="Results written", stderr="")

    monkeypatch.setattr(runtime.subprocess, "run", fake_run)
    result = runtime.run_isolated_expression_analysis(
        video, interval=0.5, checkpoint_path=checkpoint, output_path=output,
    )
    assert result == [{"timestamp": 1.0, "dominant_emotion": "neutral"}]


def test_expression_worker_failure_is_bounded(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    python = tmp_path / "python"
    python.write_text("", encoding="utf-8")
    video = tmp_path / "video.mp4"
    video.write_bytes(b"video")
    monkeypatch.setenv("VAA1_FACE_PYTHON", str(python))
    monkeypatch.setattr(runtime.subprocess, "run", lambda command, **kwargs: subprocess.CompletedProcess(command, 2, stdout="", stderr="worker error"))
    with pytest.raises(runtime.IsolatedExpressionRuntimeError, match="worker error"):
        runtime.run_isolated_expression_analysis(
            video, interval=1.0, checkpoint_path=tmp_path / "checkpoint.json",
            output_path=tmp_path / "output.json",
        )
