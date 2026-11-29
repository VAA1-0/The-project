import json

import pytest
from urllib.error import URLError

from src.backend.analysis import assistant_provider_adapters as adapters


class _Response:
    def __init__(self, payload):
        self.payload = payload
    def __enter__(self):
        return self
    def __exit__(self, *_args):
        return False
    def read(self, _limit):
        return json.dumps(self.payload).encode()


def test_external_adapter_normalizes_output_without_exposing_secret(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATASCENE_EXTERNAL_API_BASE_URL", "https://provider.example/v1")
    monkeypatch.setenv("DATASCENE_EXTERNAL_API_KEY", "secret-key")
    monkeypatch.setenv("DATASCENE_EXTERNAL_API_MODEL", "model-1")
    monkeypatch.setattr(adapters, "urlopen", lambda request, timeout: _Response({
        "model": "model-1", "choices": [{"message": {"content": "Bounded answer"}}],
        "usage": {"prompt_tokens": 10, "completion_tokens": 5},
    }))
    result = adapters.execute_provider("external_api", prompt="Question", evidence=[], correlation_id="c-1")
    assert result["answer"] == "Bounded answer"
    assert result["normalized"] is True
    assert "secret-key" not in str(result)


def test_remote_plain_http_endpoint_is_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATASCENE_EXTERNAL_API_BASE_URL", "http://provider.example/v1")
    monkeypatch.setenv("DATASCENE_EXTERNAL_API_KEY", "secret-key")
    monkeypatch.setenv("DATASCENE_EXTERNAL_API_MODEL", "model-1")
    with pytest.raises(adapters.ProviderAdapterError, match="must use HTTPS"):
        adapters.provider_config("external_api")


def test_unconfigured_provider_fails_closed(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("DATASCENE_MCP_HTTP_URL", "DATASCENE_MCP_AUTH_TOKEN", "DATASCENE_MCP_TOOL_NAME"):
        monkeypatch.delenv(name, raising=False)
    assert adapters.provider_readiness("mcp_client")["ready"] is False
    with pytest.raises(adapters.ProviderAdapterError, match="not configured"):
        adapters.discover_capabilities("mcp_client")


def test_provider_transport_failure_is_sanitized(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATASCENE_EXTERNAL_API_BASE_URL", "https://provider.example/v1")
    monkeypatch.setenv("DATASCENE_EXTERNAL_API_KEY", "secret-key")
    monkeypatch.setenv("DATASCENE_EXTERNAL_API_MODEL", "model-1")
    monkeypatch.setattr(adapters, "urlopen", lambda *_args, **_kwargs: (_ for _ in ()).throw(URLError("secret transport detail")))
    with pytest.raises(adapters.ProviderAdapterError, match="failed or timed out") as error:
        adapters.execute_provider("external_api", prompt="Question", evidence=[], correlation_id="c-1")
    assert "secret transport detail" not in str(error.value)


def test_invalid_provider_response_fails_closed(monkeypatch: pytest.MonkeyPatch) -> None:
    class InvalidResponse(_Response):
        def read(self, _limit):
            return b"not-json"
    monkeypatch.setenv("DATASCENE_EXTERNAL_API_BASE_URL", "https://provider.example/v1")
    monkeypatch.setenv("DATASCENE_EXTERNAL_API_KEY", "secret-key")
    monkeypatch.setenv("DATASCENE_EXTERNAL_API_MODEL", "model-1")
    monkeypatch.setattr(adapters, "urlopen", lambda *_args, **_kwargs: InvalidResponse({}))
    with pytest.raises(adapters.ProviderAdapterError, match="invalid JSON"):
        adapters.execute_provider("external_api", prompt="Question", evidence=[], correlation_id="c-1")
