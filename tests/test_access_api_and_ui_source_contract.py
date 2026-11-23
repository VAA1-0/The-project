from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def test_access_api_exposes_protected_project_scoped_operations():
    source = (ROOT / "api_server.py").read_text(encoding="utf-8")
    assert '@app.post("/api/auth/online/session"' in source
    assert '@app.get("/api/admin/access/{project_id}"' in source
    assert '@app.post("/api/admin/access/{project_id}/invitations"' in source
    assert '@app.patch("/api/admin/access/{project_id}/members/{analyst_id}"' in source
    assert "_scoped_member(account, project_id, workspace_id)" in source
    assert '@app.post("/api/admin/access/{project_id}/blind-reviews"' in source
    assert 'blind-reviews/{review_id}/unblind' in source


def test_admin_access_panel_is_registered_and_uses_tab_scoped_session():
    layout = (ROOT / "src/frontend/app/V2components/components/LayoutHost.tsx").read_text(encoding="utf-8")
    panel = (ROOT / "src/frontend/app/V2components/components/panels/AdminAccessPanel.tsx").read_text(encoding="utf-8")
    assert '"AdminAccess"' in layout
    assert "AdminAccessPanel" in layout
    assert 'sessionStorage.getItem("datascene.session")' in panel
    assert "projectId" in panel and "workspaceId" in panel
