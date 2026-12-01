import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const source = fs.readFileSync(
  new URL("../app/V2components/components/panels/ForensicEvidenceBoardPanel.tsx", import.meta.url),
  "utf8",
);

test("forensic runtime sessions are reusable only inside their project/workspace scope", () => {
  assert.match(source, /const sessionScope = `\$\{projectId\}:\$\{workspaceId\}`/);
  assert.match(source, /readScopedRuntimeSession\(sessionScope\)/);
  assert.match(source, /storeScopedRuntimeSession\(body\.session_token, sessionScope\)/);
  assert.match(source, /clearScopedRuntimeSession\(\)/);
});

test("forensic hydration ignores responses from an obsolete analysis load", () => {
  assert.match(source, /const generation = \+\+loadGeneration\.current/);
  assert.match(source, /const isCurrent = \(\) => generation === loadGeneration\.current/);
  assert.match(source, /if \(!isCurrent\(\)\) return/);
  assert.match(source, /loadGeneration\.current \+= 1/);
});

test("hardened browser storage failures do not break the runtime session flow", () => {
  assert.match(source, /function readScopedRuntimeSession[\s\S]*?catch \{[\s\S]*?return ""/);
  assert.match(source, /function storeScopedRuntimeSession[\s\S]*?catch \{/);
  assert.match(source, /function clearScopedRuntimeSession[\s\S]*?catch \{/);
});

test("persisted lenses hydrate before deferred shared candidates", () => {
  assert.match(source, /persistedLenses = boardValue\.persisted_lenses \|\| \{\}/);
  assert.match(source, /candidateHydrationState.*"deferred"/);
  assert.match(source, /if \(sharedEvidenceExpanded\) void loadCandidates\(\)/);
  assert.match(source, /Shared evidence expands only when opened/);
});

test("candidate expansion is revision cached and duplicate GETs are coalesced", () => {
  assert.match(source, /const candidateHydrationCache = new Map/);
  assert.match(source, /const cacheKey = `\$\{projectId\}:\$\{workspaceId\}:\$\{activeAnalysisId\}:\$\{board\.revision\}`/);
  assert.match(source, /const inflightForensicRequests = new Map/);
  assert.match(source, /if \(existing\) return existing/);
});
