"""Provider-neutral analyst accounts, invitations, and scoped governance."""

from __future__ import annotations

import hashlib
import hmac
import json
import secrets
import time
from base64 import urlsafe_b64decode, urlsafe_b64encode
from typing import Any, Dict, Iterable, Mapping


SESSION_SCHEMA = "datascene.auth_session.v1"
ACCESS_SCHEMA = "datascene.access_governance.v1"

ROLE_RIGHTS = {
    "viewer": {"analysis.view"},
    "reviewer": {"analysis.view", "evidence.review", "claim.comment"},
    "analyst": {
        "analysis.view", "evidence.review", "claim.comment", "claim.create",
        "decision.confirm", "decision.correct", "analysis.run",
    },
    "governance_admin": {
        "analysis.view", "evidence.review", "claim.comment", "claim.create",
        "decision.confirm", "decision.correct", "analysis.run",
        "governance.manage", "ontology.activate", "maturity.manage", "blind_review.manage",
    },
    "project_admin": {
        "analysis.view", "evidence.review", "claim.comment", "claim.create",
        "decision.confirm", "decision.correct", "analysis.run",
        "governance.manage", "ontology.activate", "maturity.manage",
        "members.invite", "members.manage", "project.settings.manage", "blind_review.manage",
    },
}


class AccessGovernanceError(ValueError):
    pass


def analyst_id_for_account(issuer: str, subject: str) -> str:
    """Return a stable pseudonymous analyst ID without embedding email or name."""
    material = f"{issuer.strip()}\0{subject.strip()}".encode("utf-8")
    if not issuer.strip() or not subject.strip():
        raise AccessGovernanceError("verified issuer and subject are required")
    return "analyst:" + hashlib.sha256(material).hexdigest()[:24]


def verified_account(payload: Mapping[str, Any]) -> Dict[str, Any]:
    issuer = str(payload.get("issuer") or "").strip()
    subject = str(payload.get("subject") or "").strip()
    method = str(payload.get("method") or "").strip()
    if method not in {"oidc", "local"}:
        raise AccessGovernanceError("sign-in method must be oidc or local")
    if method == "oidc" and payload.get("provider_signature_verified") is not True:
        raise AccessGovernanceError("OIDC sign-in requires a verified provider signature")
    return {
        "analyst_id": analyst_id_for_account(issuer, subject),
        "issuer": issuer,
        "subject": subject,
        "method": method,
        "email": str(payload.get("email") or "").strip() or None,
        "email_verified": bool(payload.get("email_verified")),
        "display_name": str(payload.get("display_name") or "").strip() or None,
    }


def effective_rights(roles: Iterable[str], explicit_rights: Iterable[str] = ()) -> list[str]:
    result = {str(right) for right in explicit_rights if right}
    for role in roles:
        if role not in ROLE_RIGHTS:
            raise AccessGovernanceError(f"unknown access role: {role}")
        result.update(ROLE_RIGHTS[role])
    return sorted(result)


def require_right(member: Mapping[str, Any], right: str) -> None:
    rights = effective_rights(member.get("roles") or [], member.get("explicit_rights") or [])
    if right not in rights:
        raise AccessGovernanceError(f"required right is missing: {right}")


def issue_invitation(
    *,
    actor: Mapping[str, Any],
    email: str,
    project_id: str,
    workspace_id: str,
    roles: Iterable[str],
    ttl_seconds: int = 7 * 24 * 3600,
    now: int | None = None,
) -> tuple[Dict[str, Any], str]:
    require_right(actor, "members.invite")
    normalized_email = email.strip().casefold()
    if "@" not in normalized_email:
        raise AccessGovernanceError("a valid invitation email is required")
    selected_roles = sorted(set(str(role) for role in roles if role))
    effective_rights(selected_roles)  # validates role names
    if "project_admin" in selected_roles and "project_admin" not in (actor.get("roles") or []):
        raise AccessGovernanceError("only a project administrator may invite another project administrator")
    issued_at = int(now if now is not None else time.time())
    token = secrets.token_urlsafe(32)
    invitation = {
        "invitation_id": "invite:" + secrets.token_hex(12),
        "email": normalized_email,
        "project_id": str(project_id),
        "workspace_id": str(workspace_id),
        "roles": selected_roles,
        "invited_by_analyst_id": str(actor.get("analyst_id") or ""),
        "issued_at": issued_at,
        "expires_at": issued_at + max(300, int(ttl_seconds)),
        "token_sha256": hashlib.sha256(token.encode("utf-8")).hexdigest(),
        "status": "pending",
    }
    if not invitation["invited_by_analyst_id"]:
        raise AccessGovernanceError("inviting administrator requires analyst_id")
    return invitation, token


def accept_invitation(
    invitation: Mapping[str, Any], token: str, account: Mapping[str, Any], *, now: int | None = None
) -> Dict[str, Any]:
    timestamp = int(now if now is not None else time.time())
    if invitation.get("status") != "pending" or timestamp > int(invitation.get("expires_at") or 0):
        raise AccessGovernanceError("invitation is unavailable or expired")
    actual_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    if not hmac.compare_digest(actual_hash, str(invitation.get("token_sha256") or "")):
        raise AccessGovernanceError("invitation token is invalid")
    invited_email = str(invitation.get("email") or "").casefold()
    account_email = str(account.get("email") or "").casefold()
    if not account.get("email_verified") or account_email != invited_email:
        raise AccessGovernanceError("invitation requires the verified invited email")
    return {
        "analyst_id": str(account.get("analyst_id") or ""),
        "project_id": invitation["project_id"],
        "workspace_id": invitation["workspace_id"],
        "roles": list(invitation.get("roles") or []),
        "explicit_rights": [],
        "membership_status": "active",
        "invitation_id": invitation["invitation_id"],
    }


def update_member_governance(
    *, actor: Mapping[str, Any], member: Mapping[str, Any], roles: Iterable[str], explicit_rights: Iterable[str] = ()
) -> Dict[str, Any]:
    require_right(actor, "members.manage")
    selected_roles = sorted(set(str(role) for role in roles if role))
    rights = effective_rights(selected_roles, explicit_rights)
    if "project_admin" in selected_roles and "project_admin" not in (actor.get("roles") or []):
        raise AccessGovernanceError("only a project administrator may grant project_admin")
    updated = dict(member)
    updated["roles"] = selected_roles
    updated["explicit_rights"] = sorted(set(str(item) for item in explicit_rights if item))
    updated["effective_rights"] = rights
    updated["governance_updated_by"] = actor.get("analyst_id")
    return updated


def issue_session(account: Mapping[str, Any], secret: str, *, ttl_seconds: int = 12 * 3600, now: int | None = None) -> str:
    if len(secret) < 32:
        raise AccessGovernanceError("session signing secret must contain at least 32 characters")
    issued_at = int(now if now is not None else time.time())
    payload = {
        "schema": SESSION_SCHEMA,
        "analyst_id": str(account.get("analyst_id") or ""),
        "issuer": str(account.get("issuer") or ""),
        "subject": str(account.get("subject") or ""),
        "method": str(account.get("method") or ""),
        "issued_at": issued_at,
        "expires_at": issued_at + max(300, int(ttl_seconds)),
        "nonce": secrets.token_hex(12),
    }
    if not payload["analyst_id"]:
        raise AccessGovernanceError("signed-in account requires analyst_id")
    body = urlsafe_b64encode(json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()).rstrip(b"=")
    signature = hmac.new(secret.encode(), body, hashlib.sha256).digest()
    return body.decode() + "." + urlsafe_b64encode(signature).rstrip(b"=").decode()


def verify_session(token: str, secret: str, *, now: int | None = None) -> Dict[str, Any]:
    try:
        body_text, signature_text = token.split(".", 1)
        body = body_text.encode()
        signature = urlsafe_b64decode(signature_text + "=" * (-len(signature_text) % 4))
        canonical_signature = urlsafe_b64encode(signature).rstrip(b"=").decode()
        if not hmac.compare_digest(signature_text, canonical_signature):
            raise AccessGovernanceError("session token encoding is invalid")
        expected = hmac.new(secret.encode(), body, hashlib.sha256).digest()
        if not hmac.compare_digest(signature, expected):
            raise AccessGovernanceError("session signature is invalid")
        payload = json.loads(urlsafe_b64decode(body_text + "=" * (-len(body_text) % 4)))
    except (ValueError, json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise AccessGovernanceError("session token is invalid") from exc
    if payload.get("schema") != SESSION_SCHEMA:
        raise AccessGovernanceError("session schema is invalid")
    timestamp = int(now if now is not None else time.time())
    if timestamp > int(payload.get("expires_at") or 0):
        raise AccessGovernanceError("session has expired")
    return payload
