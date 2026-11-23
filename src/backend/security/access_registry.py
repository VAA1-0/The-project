"""Atomic persistence for Datascene analyst accounts and project access."""

from __future__ import annotations

import json
import os
import tempfile
import threading
import time
import hashlib
from pathlib import Path
from typing import Any, Dict, Mapping


REGISTRY_SCHEMA = "datascene.access_registry.v1"
_LOCK = threading.RLock()


def empty_registry() -> Dict[str, Any]:
    return {"schema": REGISTRY_SCHEMA, "accounts": [], "memberships": [], "invitations": [], "blind_reviews": [], "audit_events": []}


def load_registry(path: str | Path) -> Dict[str, Any]:
    target = Path(path)
    with _LOCK:
        if not target.exists():
            return empty_registry()
        payload = json.loads(target.read_text(encoding="utf-8"))
        if payload.get("schema") != REGISTRY_SCHEMA:
            raise ValueError("Unsupported access registry schema")
        return payload


def save_registry(path: str | Path, registry: Mapping[str, Any]) -> None:
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    payload = dict(registry)
    payload["schema"] = REGISTRY_SCHEMA
    with _LOCK:
        descriptor, temporary = tempfile.mkstemp(prefix=".access-registry-", suffix=".json", dir=target.parent)
        try:
            with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
                json.dump(payload, handle, indent=2, sort_keys=True)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temporary, target)
        finally:
            if os.path.exists(temporary):
                os.unlink(temporary)


def upsert_account(registry: Dict[str, Any], account: Mapping[str, Any]) -> Dict[str, Any]:
    analyst_id = str(account.get("analyst_id") or "")
    if not analyst_id:
        raise ValueError("analyst_id is required")
    rows = registry.setdefault("accounts", [])
    existing = next((row for row in rows if row.get("analyst_id") == analyst_id), None)
    safe = {key: account.get(key) for key in ("analyst_id", "issuer", "subject", "method", "email", "email_verified", "display_name")}
    if existing is None:
        rows.append(safe)
    else:
        existing.update(safe)
    return safe


def project_membership(registry: Mapping[str, Any], analyst_id: str, project_id: str, workspace_id: str) -> Dict[str, Any] | None:
    return next((dict(row) for row in registry.get("memberships", []) if row.get("analyst_id") == analyst_id and row.get("project_id") == project_id and row.get("workspace_id") == workspace_id and row.get("membership_status", "active") == "active"), None)


def put_membership(registry: Dict[str, Any], membership: Mapping[str, Any]) -> Dict[str, Any]:
    key = tuple(str(membership.get(field) or "") for field in ("analyst_id", "project_id", "workspace_id"))
    if any(not item for item in key):
        raise ValueError("membership requires analyst_id, project_id and workspace_id")
    rows = registry.setdefault("memberships", [])
    existing = next((row for row in rows if tuple(str(row.get(field) or "") for field in ("analyst_id", "project_id", "workspace_id")) == key), None)
    if existing is None:
        existing = dict(membership)
        rows.append(existing)
    else:
        existing.update(dict(membership))
    return dict(existing)


def project_access_view(registry: Mapping[str, Any], project_id: str, workspace_id: str) -> Dict[str, Any]:
    accounts = {row.get("analyst_id"): row for row in registry.get("accounts", [])}
    members = []
    for membership in registry.get("memberships", []):
        if membership.get("project_id") == project_id and membership.get("workspace_id") == workspace_id:
            account = accounts.get(membership.get("analyst_id"), {})
            members.append({**membership, "email": account.get("email"), "display_name": account.get("display_name")})
    invitations = [{key: value for key, value in row.items() if key != "token_sha256"} for row in registry.get("invitations", []) if row.get("project_id") == project_id and row.get("workspace_id") == workspace_id]
    return {"schema": REGISTRY_SCHEMA, "project_id": project_id, "workspace_id": workspace_id, "members": members, "invitations": invitations}


def append_access_event(registry: Dict[str, Any], *, event_type: str, actor_analyst_id: str, project_id: str, workspace_id: str, details: Mapping[str, Any] | None = None) -> Dict[str, Any]:
    event = {
        "event_id": "access-event:" + hashlib.sha256(f"{time.time_ns()}:{event_type}".encode()).hexdigest()[:24],
        "event_type": event_type,
        "actor_analyst_id": actor_analyst_id,
        "project_id": project_id,
        "workspace_id": workspace_id,
        "recorded_at": int(time.time()),
        "details": dict(details or {}),
    }
    registry.setdefault("audit_events", []).append(event)
    return event
