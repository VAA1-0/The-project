"""Fail-closed external API and MCP adapters for governed assistance.

Secrets are read from the process environment and are never returned by this
module. Provider output is normalized before it crosses into Datascene.
"""

from __future__ import annotations

from dataclasses import dataclass
import json
import os
import time
from typing import Any, Mapping, Sequence
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen


class ProviderAdapterError(RuntimeError):
    """A sanitized provider failure safe to expose to the application."""


@dataclass(frozen=True)
class ProviderConfig:
    provider_id: str
    endpoint: str
    model_or_tool: str
    secret: str
    timeout_seconds: float


def _env(name: str) -> str:
    return str(os.environ.get(name) or "").strip()


def _timeout() -> float:
    try:
        return min(60.0, max(1.0, float(_env("DATASCENE_ASSISTANT_TIMEOUT_SECONDS") or 30)))
    except ValueError:
        return 30.0


def _approved_endpoint(value: str) -> str:
    parsed = urlparse(value)
    if parsed.scheme not in {"https", "http"} or not parsed.netloc or parsed.username or parsed.password:
        raise ProviderAdapterError("provider endpoint is not an approved HTTP(S) destination")
    if parsed.scheme == "http" and parsed.hostname not in {"127.0.0.1", "localhost", "::1"}:
        raise ProviderAdapterError("non-local provider endpoints must use HTTPS")
    return value.rstrip("/")


def provider_config(provider_id: str) -> ProviderConfig | None:
    from src.backend.security.provider_registry import provider_configuration, resolve_secret
    stored = provider_configuration(provider_id)
    if provider_id == "external_api":
        endpoint, secret, model = (str(stored.get("endpoint") or _env("DATASCENE_EXTERNAL_API_BASE_URL")), resolve_secret(provider_id) or _env("DATASCENE_EXTERNAL_API_KEY"), str(stored.get("target") or _env("DATASCENE_EXTERNAL_API_MODEL")))
    elif provider_id == "mcp_client":
        endpoint, secret, model = (str(stored.get("endpoint") or _env("DATASCENE_MCP_HTTP_URL")), resolve_secret(provider_id) or _env("DATASCENE_MCP_AUTH_TOKEN"), str(stored.get("target") or _env("DATASCENE_MCP_TOOL_NAME")))
    else:
        return None
    if not endpoint or not model or (provider_id == "external_api" and not secret):
        return None
    return ProviderConfig(provider_id, _approved_endpoint(endpoint), model, secret, _timeout())


def provider_readiness(provider_id: str) -> dict[str, Any]:
    try:
        config = provider_config(provider_id)
    except ProviderAdapterError as exc:
        return {"ready": False, "configuration_status": str(exc), "credential_source": "environment"}
    return {
        "ready": config is not None,
        "configuration_status": "configured" if config else "operator_configuration_required",
        "credential_source": "environment",
    }


def _request_json(config: ProviderConfig, *, url: str, payload: Mapping[str, Any] | None = None) -> tuple[dict[str, Any], float]:
    headers = {"accept": "application/json", "content-type": "application/json"}
    if config.secret:
        headers["authorization"] = f"Bearer {config.secret}"
    request = Request(url, data=json.dumps(dict(payload)).encode("utf-8") if payload is not None else None, headers=headers, method="POST" if payload is not None else "GET")
    started = time.perf_counter()
    try:
        with urlopen(request, timeout=config.timeout_seconds) as response:
            raw = response.read(10_000_000)
    except HTTPError as exc:
        raise ProviderAdapterError(f"provider returned HTTP {exc.code}") from exc
    except (URLError, TimeoutError) as exc:
        raise ProviderAdapterError("provider request failed or timed out") from exc
    try:
        value = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ProviderAdapterError("provider returned an invalid JSON response") from exc
    if not isinstance(value, dict):
        raise ProviderAdapterError("provider returned an unsupported response shape")
    return value, (time.perf_counter() - started) * 1000.0


def discover_capabilities(provider_id: str) -> dict[str, Any]:
    config = provider_config(provider_id)
    if config is None:
        raise ProviderAdapterError("provider is not configured")
    if provider_id == "external_api":
        response, duration = _request_json(config, url=f"{config.endpoint}/models")
        models = [str(item.get("id")) for item in response.get("data") or [] if isinstance(item, Mapping) and item.get("id")]
        return {"provider_id": provider_id, "models": models, "selected_model": config.model_or_tool, "duration_ms": round(duration, 3)}
    response, duration = _request_json(config, url=config.endpoint, payload={"jsonrpc": "2.0", "id": "datascene-capabilities", "method": "tools/list", "params": {}})
    tools = [str(item.get("name")) for item in (response.get("result") or {}).get("tools") or [] if isinstance(item, Mapping) and item.get("name")]
    return {"provider_id": provider_id, "tools": tools, "selected_tool": config.model_or_tool, "duration_ms": round(duration, 3)}


def execute_provider(
    provider_id: str, *, prompt: str, evidence: Sequence[Mapping[str, Any]], correlation_id: str,
    target_id: str = "",
) -> dict[str, Any]:
    config = provider_config(provider_id)
    if config is None:
        raise ProviderAdapterError("provider is not configured")
    selected_target = str(target_id or config.model_or_tool).strip()
    if selected_target != config.model_or_tool:
        capabilities = discover_capabilities(provider_id)
        advertised = capabilities.get("models") if provider_id == "external_api" else capabilities.get("tools")
        if selected_target not in (advertised or []):
            raise ProviderAdapterError("selected model or tool is not advertised by the configured provider")
    bounded_evidence = [{"ref": str(item.get("ref") or ""), "content": str(item.get("content") or "")[:4000]} for item in evidence[:20]]
    if provider_id == "external_api":
        payload = {"model": selected_target, "messages": [{"role": "system", "content": "Use only the supplied governed evidence. State missing support explicitly."}, {"role": "user", "content": json.dumps({"question": prompt, "evidence": bounded_evidence}, ensure_ascii=False)}]}
        response, duration = _request_json(config, url=f"{config.endpoint}/chat/completions", payload=payload)
        choices = response.get("choices") or []
        answer = str(((choices[0] if choices else {}).get("message") or {}).get("content") or "").strip()
        usage = response.get("usage") if isinstance(response.get("usage"), Mapping) else {}
        model = str(response.get("model") or selected_target)
    else:
        payload = {"jsonrpc": "2.0", "id": correlation_id, "method": "tools/call", "params": {"name": selected_target, "arguments": {"prompt": prompt, "evidence": bounded_evidence}}}
        response, duration = _request_json(config, url=config.endpoint, payload=payload)
        if response.get("error"):
            raise ProviderAdapterError("MCP provider returned a tool error")
        content = (response.get("result") or {}).get("content") or []
        answer = "\n".join(str(item.get("text") or "") for item in content if isinstance(item, Mapping) and item.get("type") == "text").strip()
        usage, model = {}, selected_target
    if not answer:
        raise ProviderAdapterError("provider returned no usable text content")
    prompt_tokens, completion_tokens = int(usage.get("prompt_tokens") or 0), int(usage.get("completion_tokens") or 0)
    try:
        estimated_cost = prompt_tokens * float(_env("DATASCENE_EXTERNAL_INPUT_EUR_PER_MILLION") or 0) / 1_000_000 + completion_tokens * float(_env("DATASCENE_EXTERNAL_OUTPUT_EUR_PER_MILLION") or 0) / 1_000_000
    except ValueError:
        estimated_cost = 0.0
    return {"answer": answer, "model": model, "usage": {"prompt_tokens": prompt_tokens, "completion_tokens": completion_tokens}, "estimated_cost": {"amount": round(estimated_cost, 8), "currency": "EUR"}, "duration_ms": round(duration, 3), "normalized": True}
