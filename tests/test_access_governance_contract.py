import sys
from pathlib import Path

import pytest

SECURITY_DIR = Path(__file__).resolve().parents[1] / "src" / "backend" / "security"
sys.path.insert(0, str(SECURITY_DIR))

from access_governance import (  # noqa: E402
    AccessGovernanceError,
    accept_invitation,
    analyst_id_for_account,
    effective_rights,
    issue_invitation,
    issue_session,
    update_member_governance,
    verified_account,
    verify_session,
)


def _admin():
    return {"analyst_id": "analyst:admin", "roles": ["project_admin"]}


def test_online_account_requires_verified_provider_and_generates_stable_analyst_id():
    payload = {"issuer": "https://login.example", "subject": "user-42", "method": "oidc", "provider_signature_verified": True, "email": "a@example.org", "email_verified": True}
    account = verified_account(payload)
    assert account["analyst_id"] == analyst_id_for_account(payload["issuer"], payload["subject"])
    with pytest.raises(AccessGovernanceError, match="provider signature"):
        verified_account({**payload, "provider_signature_verified": False})


def test_signed_session_propagates_analyst_id_and_rejects_tampering():
    account = verified_account({"issuer": "datascene.local", "subject": "local-user", "method": "local"})
    secret = "s" * 32
    token = issue_session(account, secret, now=1000)
    assert verify_session(token, secret, now=1100)["analyst_id"] == account["analyst_id"]
    with pytest.raises(AccessGovernanceError, match="signature|invalid"):
        verify_session(token[:-1] + ("A" if token[-1] != "A" else "B"), secret, now=1100)


def test_admin_invites_verified_email_into_only_the_scoped_project():
    invitation, token = issue_invitation(actor=_admin(), email="Analyst@example.org", project_id="project:1", workspace_id="default", roles=["analyst"], now=1000)
    account = verified_account({"issuer": "https://login.example", "subject": "u1", "method": "oidc", "provider_signature_verified": True, "email": "analyst@example.org", "email_verified": True})
    membership = accept_invitation(invitation, token, account, now=1100)
    assert membership["project_id"] == "project:1"
    assert membership["analyst_id"] == account["analyst_id"]
    with pytest.raises(AccessGovernanceError, match="verified invited email"):
        accept_invitation(invitation, token, {**account, "email": "other@example.org"}, now=1100)


def test_governance_rights_are_role_derived_and_admin_scoped():
    member = {"analyst_id": "analyst:1", "project_id": "project:1", "roles": ["viewer"]}
    updated = update_member_governance(actor=_admin(), member=member, roles=["governance_admin"])
    assert "governance.manage" in updated["effective_rights"]
    assert "members.manage" not in effective_rights(["governance_admin"])
    with pytest.raises(AccessGovernanceError, match="required right"):
        update_member_governance(actor={"analyst_id": "analyst:viewer", "roles": ["viewer"]}, member=member, roles=["analyst"])
