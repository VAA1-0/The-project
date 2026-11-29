"""Execute DeepFace expression analysis in the governed vaa1_face runtime."""

from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
from typing import Any


class IsolatedExpressionRuntimeError(RuntimeError):
    pass


def configured_face_python() -> Path:
    value = str(os.environ.get("VAA1_FACE_PYTHON") or "").strip()
    if not value:
        raise IsolatedExpressionRuntimeError("The vaa1_face runtime is not configured by the Datascene launcher.")
    path = Path(value).expanduser().resolve()
    if not path.is_file():
        raise IsolatedExpressionRuntimeError("The configured vaa1_face Python executable is unavailable.")
    return path


def run_isolated_expression_analysis(
    video_path: str | Path,
    *,
    interval: float,
    checkpoint_path: str | Path,
    output_path: str | Path,
    timeout_seconds: float | None = None,
) -> list[dict[str, Any]]:
    python = configured_face_python()
    video = Path(video_path).resolve()
    checkpoint = Path(checkpoint_path).resolve()
    output = Path(output_path).resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    timeout = timeout_seconds or float(os.environ.get("VAA1_FACE_TIMEOUT_SECONDS") or 7200)
    command = [
        str(python), "-m", "src.backend.analysis.expression_detector", str(video),
        "--interval", str(float(interval)), "--output", str(output),
        "--checkpoint", str(checkpoint),
    ]
    try:
        completed = subprocess.run(
            command, cwd=Path(__file__).resolve().parents[3],
            capture_output=True, text=True, timeout=max(30.0, timeout), check=False,
            env={**os.environ, "VAA1_ISOLATED_CAPABILITY": "face"},
        )
    except subprocess.TimeoutExpired as exc:
        raise IsolatedExpressionRuntimeError("The vaa1_face expression worker timed out.") from exc
    if completed.returncode != 0:
        detail = (completed.stderr or completed.stdout or "worker failed").strip().splitlines()[-1][:500]
        raise IsolatedExpressionRuntimeError(f"The vaa1_face expression worker failed: {detail}")
    try:
        payload = json.loads(output.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise IsolatedExpressionRuntimeError("The vaa1_face worker did not produce valid expression results.") from exc
    if not isinstance(payload, list):
        raise IsolatedExpressionRuntimeError("The vaa1_face worker returned an unsupported result shape.")
    return [dict(item) for item in payload if isinstance(item, dict)]
