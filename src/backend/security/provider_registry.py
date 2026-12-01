"""Persistent non-secret provider configuration with OS/vault-backed credentials."""
from __future__ import annotations

import json
import os
import platform
from pathlib import Path
from typing import Any, Mapping

SERVICE = "datascene.assistant.providers"
PROVIDER_IDS = {"external_api", "mcp_client"}


def _path() -> Path:
    configured = os.getenv("DATASCENE_PROVIDER_REGISTRY_PATH", "").strip()
    return Path(configured) if configured else Path("outputs/system/assistant_provider_registry.json")


def load_registry() -> dict[str, Any]:
    path = _path()
    if not path.exists():
        return {"schema": "datascene.provider_registry.v1", "providers": {}}
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {"schema": "datascene.provider_registry.v1", "providers": {}}
    return value if isinstance(value, dict) else {"schema": "datascene.provider_registry.v1", "providers": {}}


def _keyring():
    try:
        import keyring  # type: ignore
        return keyring
    except ImportError:
        return None


def secure_storage_status() -> dict[str, Any]:
    system = platform.system().lower()
    keyring = _keyring()
    return {
        "platform": system,
        "recommended_mode": "environment_reference" if os.getenv("DATASCENE_DEPLOYMENT_MODE") == "hpc" else "os_keyring",
        "os_keyring_available": keyring is not None,
        "supported_modes": ["os_keyring", "environment_reference"],
    }


def public_registry() -> dict[str, Any]:
    registry = load_registry()
    rows = []
    for provider_id, row in (registry.get("providers") or {}).items():
        if provider_id not in PROVIDER_IDS or not isinstance(row, Mapping):
            continue
        rows.append({k: v for k, v in row.items() if k not in {"secret", "credential"}} | {
            "provider_id": provider_id,
            "credential_configured": bool(resolve_secret(provider_id)),
        })
    return {"schema": registry.get("schema"), "providers": rows, "secure_storage": secure_storage_status()}


def resolve_secret(provider_id: str) -> str:
    row = (load_registry().get("providers") or {}).get(provider_id) or {}
    mode = str(row.get("credential_mode") or "")
    if mode == "environment_reference":
        return os.getenv(str(row.get("credential_env_name") or ""), "").strip()
    if mode == "os_keyring":
        keyring = _keyring()
        if keyring is not None:
            try:
                return str(keyring.get_password(SERVICE, provider_id) or "").strip()
            except Exception:
                return ""
    return ""


def provider_configuration(provider_id: str) -> dict[str, Any]:
    if provider_id not in PROVIDER_IDS:
        return {}
    row = (load_registry().get("providers") or {}).get(provider_id)
    return dict(row) if isinstance(row, Mapping) else {}


def save_provider(provider_id: str, payload: Mapping[str, Any]) -> dict[str, Any]:
    if provider_id not in PROVIDER_IDS:
        raise ValueError("unsupported provider")
    mode = str(payload.get("credential_mode") or "os_keyring")
    if mode not in {"os_keyring", "environment_reference"}:
        raise ValueError("credential mode must be os_keyring or environment_reference")
    endpoint = str(payload.get("endpoint") or "").strip()
    target = str(payload.get("target") or "").strip()
    if not endpoint or not target:
        raise ValueError("endpoint and model/tool are required")
    env_name = str(payload.get("credential_env_name") or "").strip()
    secret = str(payload.get("credential") or "")
    if mode == "environment_reference" and (not env_name or not env_name.replace("_", "").isalnum()):
        raise ValueError("a valid credential environment variable name is required")
    if mode == "os_keyring":
        keyring = _keyring()
        if keyring is None:
            raise RuntimeError("OS credential storage is unavailable in this runtime")
        if secret:
            keyring.set_password(SERVICE, provider_id, secret)
        elif not resolve_secret(provider_id):
            raise ValueError("a credential is required for first-time keyring setup")
    registry = load_registry()
    registry.setdefault("providers", {})[provider_id] = {
        "endpoint": endpoint, "target": target, "credential_mode": mode,
        "credential_env_name": env_name if mode == "environment_reference" else None,
    }
    path = _path(); path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(registry, indent=2, sort_keys=True), encoding="utf-8")
    try: path.chmod(0o600)
    except OSError: pass
    return public_registry()


def delete_credential(provider_id: str) -> None:
    row = provider_configuration(provider_id)
    if row.get("credential_mode") == "os_keyring" and _keyring() is not None:
        try: _keyring().delete_password(SERVICE, provider_id)
        except Exception: pass
