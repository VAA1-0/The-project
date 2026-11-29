import builtins

import pytest

from src.backend.analysis import expression_detector
from src.backend.utils import runtime_dependency_guard


def test_pydantic_v2_is_an_explicit_core_dependency() -> None:
    status = runtime_dependency_guard.runtime_dependency_status()
    pydantic = status["dependencies"]["pydantic"]
    assert pydantic["class"] == "core"
    assert pydantic["ready"] is True
    assert pydantic["version"].startswith("2.")
    runtime_dependency_guard.require_compatible_pydantic()


def test_deepface_is_optional_and_does_not_block_module_import() -> None:
    status = runtime_dependency_guard.runtime_dependency_status()
    deepface = status["dependencies"]["deepface"]
    assert deepface["class"] == "optional_detector"
    assert deepface["core_api_blocking"] is False
    assert deepface["activation"] == "isolated_vaa1_face_worker"
    assert expression_detector.ExpressionDetectorDeepFace is not None


def test_missing_deepface_fails_with_actionable_detector_error(monkeypatch: pytest.MonkeyPatch) -> None:
    real_import = builtins.__import__

    def guarded_import(name, *args, **kwargs):
        if name == "deepface":
            raise ModuleNotFoundError("deepface intentionally unavailable")
        return real_import(name, *args, **kwargs)

    monkeypatch.setattr(builtins, "__import__", guarded_import)
    with pytest.raises(expression_detector.DeepFaceUnavailableError, match="face-analysis runtime"):
        expression_detector._load_deepface()


def test_runtime_dependency_endpoint_contract_is_wired() -> None:
    source = open("api_server.py", encoding="utf-8").read()
    assert '"/api/release/runtime-dependencies"' in source
    assert "return runtime_dependency_status()" in source
