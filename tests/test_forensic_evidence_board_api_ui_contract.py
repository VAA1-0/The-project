from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_board_api_is_project_scoped_and_exposes_governed_operations():
    source = (ROOT / "api_server.py").read_text(encoding="utf-8")
    assert '@app.get("/api/forensic-board/{analysis_id}"' in source
    assert 'master-schema-candidates' in source
    assert '@app.post("/api/forensic-board/{analysis_id}/evidence"' in source
    assert 'claims/{claim_id}/decisions' in source
    assert "_forensic_board_context" in source


def test_board_panel_is_registered_with_coordinate_recovery_and_source_navigation():
    panel = (ROOT / "src/frontend/app/V2components/components/panels/ForensicEvidenceBoardPanel.tsx").read_text(encoding="utf-8")
    layout = (ROOT / "src/frontend/app/V2components/components/LayoutHost.tsx").read_text(encoding="utf-8")
    assert '"ForensicEvidenceBoard"' in layout
    assert 'eventBus.emit("forensicRoiToolOpen"' in panel
    assert 'eventBus.emit("openPanelRequest", { panelType: "VideoPanel"' in panel
    assert 'eventBus.on("forensicRegionSelected"' in panel
    assert 'Saving source coordinates and admitting the evidence' in panel
    assert 'Coordinates saved. The evidence is operational on the board now.' in panel
    assert "publishSourceTime(activeAnalysisId, seconds)" in panel
    assert "missing_visual_coordinates" in panel
    assert "/api/auth/local/runtime-session" in panel
    assert 'setHydrationState("ready")' in panel
    assert 'sessionStorage.removeItem("datascene.session")' in panel
    assert 'subscribeSourceTime(activeAnalysisId' in panel
    assert 'data-source-clock-current' in panel
    assert 'Add to board' in panel
    assert 'confirmed · ready to reference' in panel
    assert 'data-forensic-evidence-sheet="true"' in panel
    assert 'eventBus.emit("governedBBoxFocusChanged"' in panel
    assert 'Show source and BBox' in panel
    assert 'Canonical traceback' in panel
    assert 'Clear selection' in panel
    assert 'data-selected={selectedCandidateId === row.id' in panel
    assert 'if (selectedCandidateId === row.id)' in panel
    assert 'showSource(selectedCandidate)' in panel
    assert 'selected for the claim workspace' in panel
    assert 'data-forensic-claims="true"' in panel
    assert 'Claim saved to Board revision' in panel
    assert 'Decision traceback' in panel
    assert '@app.get("/api/forensic-board/{analysis_id}/lenses/media"' in (ROOT / "api_server.py").read_text(encoding="utf-8")
    assert '@app.get("/api/forensic-board/{analysis_id}/lenses/communication"' in (ROOT / "api_server.py").read_text(encoding="utf-8")
    assert 'data-forensic-media-lens="true"' in panel
    assert 'data-forensic-communication-lens="true"' in panel
    assert 'data-forensic-communication-profile="true"' in panel
    assert 'data-forensic-media-profile="true"' in panel
    assert 'Technical and aesthetic description of the source' in panel
    assert 'profile.families.map' in panel
    assert 'Timestamped observations' in panel
    assert '>Add to board</button>' in panel
    assert '/lenses/media?' in panel
    assert 'const [boardValue, candidateValue] = await Promise.all' in panel
    assert 'setMediaLensState("unavailable")' in panel
    assert 'Existing Board evidence remains unchanged.' in panel
    assert 'data-forensic-source-timeline="true"' in panel
    assert 'Character occurrences' in panel
    assert 'Every governed occurrence remains a distinct source-linked Forensic artefact.' in panel
    assert 'function PanelDropdown' in panel
    assert 'title="Source timeline"' in panel
    assert 'title="Media lens"' in panel
    assert 'title="Evidence Board overview"' in panel
    assert 'title="Evidence candidates"' in panel
    assert 'title="Selected source evidence"' in panel
    assert 'title="Create evidence-linked claim"' in panel
    assert 'title="Claims and decisions"' in panel
    assert "panelNavigation" not in panel
    assert '<details open={expanded}' in panel
    assert 'onToggle={event => setExpanded(event.currentTarget.open)}' in panel
    assert 'initiallyOpen><section data-forensic-evidence-sheet="true"' in panel
    assert 'Evidence scope' in panel
    assert 'Maturity view' in panel
    assert 'data-communication-presenter-editor="true"' in panel
    assert 'title="Open data attribute"' in panel
    assert ': "Save"}</button>' in panel
    assert '>Drop</button>' in panel
    assert '/narrative-agent-continuity/evidence' in panel
    assert 'modality: "transcript_audio"' in panel
    assert 'saved as mature data' in panel
    assert 'aria-label="Known characters"' in panel
    assert '>Open field…</option>' in panel
    assert 'aria-label="Open presenter field"' in panel
    assert 'forensic_artifact_kind === "character_occurrence" && mature' in panel
    assert 'person track\\s*\\d+' in panel
    assert 'aria-label="Class attribute"' in panel
    assert 'aria-label="Evidence attribute"' in panel
    assert 'aria-label="Basis attribute"' in panel
    assert '/communication-attribute-corrections' in panel
    assert '@app.post("/api/projects/{project_id}/communication-attribute-corrections"' in (ROOT / "api_server.py").read_text(encoding="utf-8")


def test_local_program_session_is_loopback_only_and_project_scoped():
    source = (ROOT / "api_server.py").read_text(encoding="utf-8")
    assert '@app.post("/api/auth/local/runtime-session"' in source
    assert 'client_host not in {"127.0.0.1", "::1", "localhost", "testclient"}' in source
    assert '"project_id": project_id' in source
    assert '"workspace_id": workspace_id' in source
