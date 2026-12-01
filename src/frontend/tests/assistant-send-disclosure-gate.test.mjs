import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const source = fs.readFileSync(
  new URL("../app/V2components/components/GlobalAssistantField.tsx", import.meta.url),
  "utf8",
);

test("network Send remains actionable while disclosure stays fail-closed", () => {
  assert.match(source, /if \(requiresDisclosureAuthorization && !disclosureAuthorized\) \{[\s\S]*setOpen\(true\)[\s\S]*Authorize this network turn/);
  assert.doesNotMatch(source, /disabled=\{!draft\.trim\(\) \|\| loading \|\| \(requiresDisclosureAuthorization && !disclosureAuthorized\)\}/);
  assert.match(source, /disclosure_authorized: requiresDisclosureAuthorization \? disclosureAuthorized : false/);
});

test("both Send controls reject an unavailable provider target", () => {
  const gates = source.match(/disabled=\{!draft\.trim\(\) \|\| loading \|\| \(modelId !== "local_datascene" && !availableTargets\.includes\(targetId\)\)\}/g) || [];
  assert.equal(gates.length, 2);
});

test("assistant exposes an explicit current-time evidence attachment action", () => {
  assert.match(source, /getAiToolsEvidenceAtTime/);
  assert.match(source, /aria-label="Attach mature evidence at the current source time"/);
  assert.match(source, /Attach mature evidence at/);
  assert.match(source, /data-vaa1-assistant-attach-current-evidence="true"/);
});
