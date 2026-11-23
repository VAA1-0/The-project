import sys
from pathlib import Path

SECURITY_DIR = Path(__file__).resolve().parents[1] / "src" / "backend" / "security"
sys.path.insert(0, str(SECURITY_DIR))

from access_registry import (  # noqa: E402
    empty_registry,
    load_registry,
    project_access_view,
    project_membership,
    put_membership,
    save_registry,
    upsert_account,
)


def test_access_registry_round_trip_and_project_boundary(tmp_path):
    path = tmp_path / "access.json"
    registry = empty_registry()
    upsert_account(registry, {"analyst_id": "analyst:1", "email": "a@example.org", "display_name": "A"})
    put_membership(registry, {"analyst_id": "analyst:1", "project_id": "project:1", "workspace_id": "default", "roles": ["analyst"], "membership_status": "active"})
    put_membership(registry, {"analyst_id": "analyst:1", "project_id": "project:2", "workspace_id": "default", "roles": ["viewer"], "membership_status": "active"})
    save_registry(path, registry)
    reopened = load_registry(path)
    assert project_membership(reopened, "analyst:1", "project:1", "default")["roles"] == ["analyst"]
    view = project_access_view(reopened, "project:1", "default")
    assert len(view["members"]) == 1
    assert view["members"][0]["email"] == "a@example.org"
