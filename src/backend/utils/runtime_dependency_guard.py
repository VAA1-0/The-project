"""Small, side-effect-free checks for Datascene's core/optional boundaries."""

from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
from typing import Any


def runtime_dependency_status() -> dict[str, Any]:
    """Return public dependency readiness without importing optional runtimes."""
    pydantic_ready = False
    pydantic_version = "unavailable"
    pydantic_error = "Pydantic 2.x is required by FastAPI and Datascene schemas."
    try:
        import pydantic
        pydantic_version = str(getattr(pydantic, "VERSION", getattr(pydantic, "__version__", "unknown")))
        major = int(pydantic_version.split(".", 1)[0])
        pydantic_ready = major == 2
        if pydantic_ready:
            pydantic_error = ""
        else:
            pydantic_error = f"Pydantic 2.x is required; found {pydantic_version}."
    except (ImportError, ModuleNotFoundError, ValueError):
        pass
    face_python_value = str(os.environ.get("VAA1_FACE_PYTHON") or "").strip()
    face_python = Path(face_python_value).expanduser() if face_python_value else None
    face_ready = False
    face_version = "unavailable"
    face_error = "Start Datascene with scripts/start_vaa1_macos.sh to bind vaa1_face."
    if face_python and face_python.is_file():
        probe = "import json,deepface,pydantic; print(json.dumps({'deepface':deepface.__version__,'pydantic':pydantic.__version__}))"
        try:
            result = subprocess.run([str(face_python), "-c", probe], capture_output=True, text=True, timeout=20, check=False)
            if result.returncode == 0:
                versions = json.loads(result.stdout.strip().splitlines()[-1])
                face_version = str(versions.get("deepface") or "unknown")
                face_ready = True
                face_error = ""
            else:
                face_error = "The configured vaa1_face interpreter cannot import its required packages."
        except (OSError, subprocess.TimeoutExpired, json.JSONDecodeError, IndexError):
            face_error = "The configured vaa1_face interpreter failed its bounded readiness probe."
    return {
        "schema": "datascene.runtime_dependency_status.v0.1",
        "core_ready": pydantic_ready,
        "dependencies": {
            "pydantic": {
                "class": "core",
                "ready": pydantic_ready,
                "version": pydantic_version,
                "remediation": pydantic_error,
            },
            "deepface": {
                "class": "optional_detector",
                "ready": face_ready,
                "version": face_version,
                "runtime_python": str(face_python) if face_python else None,
                "activation": "isolated_vaa1_face_worker",
                "core_api_blocking": False,
                "remediation": face_error,
            },
        },
    }


def require_compatible_pydantic() -> None:
    status = runtime_dependency_status()["dependencies"]["pydantic"]
    if not status["ready"]:
        raise RuntimeError(status["remediation"])
