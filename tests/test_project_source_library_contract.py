from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def test_project_panel_exposes_six_governed_source_families() -> None:
    panel = (ROOT / "src/frontend/app/V2components/components/panels/ProjectPanel.tsx").read_text(encoding="utf-8")

    assert 'title="Video"' in panel
    assert 'title="Text"' in panel
    assert '["Photos", "Audio", "Data"]' in panel
    assert 'title="Web"' in panel
    assert 'data-project-source-group={title.toLowerCase()}' in panel
    assert "video.textSources" in panel
    assert "source.sentence_count" in panel
    assert "video.webSources" in panel
    assert 'window.addEventListener("project-sources-changed", handler)' in panel


def test_local_project_catalogue_projects_sanitized_text_source_metadata() -> None:
    route = (ROOT / "src/frontend/app/api/local-analyses/route.ts").read_text(encoding="utf-8")
    service = (ROOT / "src/frontend/lib/video-service.ts").read_text(encoding="utf-8")
    board = (ROOT / "src/frontend/app/V2components/components/panels/ForensicEvidenceBoardPanel.tsx").read_text(encoding="utf-8")

    assert 'communication_text_sources_manifest.json' in route
    assert "manifest?.analysis_id === analysisId" in route
    assert "manifest?.project_id === recordProjectId" in route
    assert "text_sources: textSources" in route
    assert 'source_media_web_metadata_sources.json' in route
    assert "web_sources: webSources" in route
    assert "paths: source.paths" not in route
    assert "textSources: Array.isArray(info.text_sources) ? info.text_sources : []" in service
    assert "webSources: Array.isArray(info.web_sources) ? info.web_sources : []" in service
    assert board.count('window.dispatchEvent(new CustomEvent("project-sources-changed"))') >= 2
