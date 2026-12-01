import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(
  new URL("../app/V2components/components/MenuBar.tsx", import.meta.url),
  "utf8",
);

test("Lenses exposes the six primary analytical domains", () => {
  for (const label of [
    "Forensics",
    "Narrative",
    "Data science",
    "Social",
    "Detections",
    "Source media",
  ]) {
    assert.match(source, new RegExp(`label: \\"${label}\\"`));
  }
  assert.match(source, /Reserved for the forthcoming sociological schema/);
});

test("Project settings retains every relocated administrative capability", () => {
  for (const label of [
    "Analysis setup",
    "Annotation workspace",
    "Master schema",
    "Data maturation",
    "Analysis report",
    "Mission records",
    "Sources & connections",
    "Languages & morphology",
    "AI & automation",
    "Render profiles",
    "People & access",
    "Observability",
  ]) {
    assert.match(source, new RegExp(`label: \\"${label}`));
  }
});

test("Window provides an explicit all-features safety net", () => {
  assert.match(source, /label: "All features"/);
  for (const destination of [
    'openPanel("AnalysisReport"',
    'openPanel("Audio"',
    'openSourceLinkedPanel("ForensicEvidenceBoard"',
    'openPanel("MeaningPlot"',
    'openPanel("SourceMediaMetadata"',
    'openPanel("WebSources"',
    'openPanel("ToolsPanel"',
    'openToolsSection("ai_agent"',
    'openToolsSection("forensic"',
  ]) {
    assert.ok(source.includes(destination), `missing navigation destination: ${destination}`);
  }
});

test("nested menus remain keyboard focusable and recursively rendered", () => {
  assert.match(source, /group-focus-within\/menu-entry:visible/);
  assert.match(source, /<MenuEntries entries=\{entry\.submenu\}/);
});
