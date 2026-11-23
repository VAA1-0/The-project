import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");

function read(relativePath) {
  return readFileSync(resolve(root, relativePath), "utf8");
}

function quotedValues(source) {
  return [...source.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
}

function unique(values) {
  return [...new Set(values)];
}

const apiService = read("lib/api-service.ts");
const videoNavigation = read("lib/video-navigation.ts");
const videoPanel = read("app/V2components/components/panels/VideoPanel.tsx");
const toolsPanel = read("app/V2components/components/panels/ToolsPanel.tsx");
const ocrPanel = read("app/V2components/components/panels/OCRPanel.tsx");
const expressionPanel = read("app/V2components/components/panels/ExpressionPanel.tsx");
const expressionWeighting = read("lib/expression-weighting.ts");
const posAnalyzePanel = read("app/V2components/components/panels/POSAnalyzePanel.tsx");
const posMatrixPanel = read("app/V2components/components/panels/POSMatrixPanel.tsx");
const quantAnalysisPanel = read("app/V2components/components/panels/QuantitativeAnalysisPanel.tsx");
const quantMatrixPanel = read("app/V2components/components/panels/QuantMatrixPanel.tsx");

test("named Narrative Agent authority outranks a newer generic BBox placeholder", () => {
  assert.match(videoPanel, /function manualNarrativeAgentAuthorityRank/);
  assert.match(videoPanel, /"character present"/);
  assert.match(videoPanel, /A placeholder is review labour, never a revision of explicit human/);
  assert.match(videoPanel, /manualNarrativeAgentAuthorityRank\(right\)[\s\S]*manualNarrativeAgentAuthorityRank\(left\)/);
  assert.match(
    videoPanel,
    /function narrativeAgentOccurrenceBelongsToObjectBox[\s\S]*centreX >= objectBox\.x/,
    "a smaller confirmed Narrative Agent occurrence must associate with its containing person track",
  );
  assert.match(
    videoPanel,
    /spatialNarrativeAgentOverlayLabel \|\|[\s\S]*manualOverrideOverlayLabel/,
    "a named source-linked Narrative Agent occurrence must outrank a generic manual person placeholder",
  );
  assert.match(
    videoPanel,
    /manualNarrativeAgentAuthorityRank\(item\) === 0[\s\S]*namedNarrativeAgentAuthority[\s\S]*label: renderedManualLabel/,
    "the manual overlay layer must replace a generic placeholder label with the named mature occurrence",
  );
});

test("a named Narrative Agent occurrence relabels its overlapping person BBox", () => {
  assert.match(videoPanel, /const namedNarrativeAgentAuthority = manualNarrativeAgentAuthorityRank\(item\) === 0/);
  assert.match(videoPanel, /narrativeAgentOccurrenceBelongsToObjectBox\(resolvedBox, candidateBox\)/);
  assert.match(videoPanel, /const renderedManualLabel = resolveManualVisualDisplayLabel/);
  assert.match(videoPanel, /label: renderedManualLabel/);
  assert.match(videoPanel, /narrative_agent_recognition: namedNarrativeAgentAuthority/);
  assert.match(
    videoPanel,
    /const matureNarrativeAgentSuppliesTitle = Boolean\([\s\S]*?master_schema_mature_label[\s\S]*?narrative_agent_recognition/,
  );
  assert.match(
    videoPanel,
    /const compactOverlayLabel =\s*!matureNarrativeAgentSuppliesTitle &&/,
  );
});
const speechPanel = read("app/V2components/components/panels/SpeechToTextPanel.tsx");
const timeBankPanel = read("app/V2components/components/panels/TimeBankPanel.tsx");
const meaningPlotPanel = read("app/V2components/components/panels/MeaningPlotPanel.tsx");
const sourceMediaPanel = read("app/V2components/components/panels/SourceMediaMetadataPanel.tsx");
const globalsCss = read("styles/globals.css");
const objPanel = read("app/V2components/components/panels/OBJDetectionPanel.tsx");
const layoutHost = read("app/V2components/components/LayoutHost.tsx");
const menuBar = read("app/V2components/components/MenuBar.tsx");
const masterSchemaPanel = read("app/V2components/components/panels/MasterSchemaPanel.tsx");
const dataMaturationPanel = read("app/V2components/components/panels/DataMaturationPanel.tsx");
const statsKitPanel = read("app/V2components/components/panels/StatsKitPanel.tsx");
const searchPanel = read("app/V2components/components/panels/SearchPanel.tsx");
const nativeStatisticalStrip = read("app/V2components/components/NativeStatisticalInterpretationStrip.tsx");

test("native statistical interpretations retain precise terms across governed panels", () => {
  assert.match(statsKitPanel, /data-vaa1-run-statistical-interpretation="true"/);
  assert.match(statsKitPanel, /Find statistical patterns/);
  assert.match(statsKitPanel, /runStatisticalInterpretation/);
  assert.match(nativeStatisticalStrip, /data-vaa1-open-statistical-pattern-in-workbench/);
  assert.match(nativeStatisticalStrip, /Cross-signal associations/);
  assert.match(nativeStatisticalStrip, /Baseline median/);
  assert.match(nativeStatisticalStrip, /Robust z/);
  for (const [name, source] of [
    ["StatsKit", statsKitPanel],
    ["Search", searchPanel],
    ["Scene Cards", sceneCardPanel],
    ["Narrative Agent", masterSchemaPanel],
    ["Meaning\/Plot", meaningPlotPanel],
    ["Data Maturation", dataMaturationPanel],
  ]) {
    assert.match(source, /NativeStatisticalInterpretationStrip/, `${name} must consume the governed statistical projection`);
  }
});

test("POS and Quant repeated terms retain source order and per-term occurrence numbers", () => {
  assert.match(
    posAnalyzePanel,
    /slice\(0, index \+ 1\)[\s\S]*toLocaleLowerCase\(\)[\s\S]*\{word\} · \{occurrence\}/,
    "POS analysis must number each repeated term within its displayed data array",
  );
  assert.match(
    posMatrixPanel,
    /normalizedWords[\s\S]*slice\(0, index \+ 1\)[\s\S]*segmentIndex - right\.segmentIndex[\s\S]*· \{entry\.occurrence\}/,
    "POS matrix must source-order occurrences and number repetitions per normalized term",
  );
  for (const source of [quantAnalysisPanel, quantMatrixPanel]) {
    assert.match(
      source,
      /\.sort\([\s\S]*segmentNavigationTime[\s\S]*\{fallbackNeedle \|\| "term"\} · \{index \+ 1\}/,
      "Quant evidence must be source-ordered and visibly numbered within each term array",
    );
  }
});

test("no-face expression samples remain audit gaps and never become zero-score labels", () => {
  assert.match(
    expressionWeighting,
    /hasExpressionSourceEvidence[\s\S]*quality !== "no_face"[\s\S]*expression_evidence\?\.level !== "none"/,
    "the shared expression boundary must reject no-face and no-evidence samples",
  );
  assert.match(
    expressionWeighting,
    /sourceEvidenceAvailable[\s\S]*label: "unavailable", score: 0/,
    "an all-zero expression family must resolve to unavailable rather than its first label",
  );
  assert.match(
    videoService,
    /correctedExpressionSamples\.filter\([\s\S]*hasExpressionSourceEvidence[\s\S]*expressionSamplingCoverage/,
    "no-face samples must be removed before expression data reaches downstream consumers",
  );
  assert.match(
    expressionPanel,
    /source-linked[\s\S]*no-face[\s\S]*sampling gaps excluded/,
    "Expressions must retain a quiet audit count for excluded sampling gaps",
  );
});

test("measured visual detections surface in Visual cues, Cinematic cues, and StatsKit", () => {
  assert.match(
    videoPanel,
    /zone\.brightness[\s\S]*zone\.brightness_value[\s\S]*brightnessValues\.push/,
    "Visual cues must consume the persisted numeric brightness field",
  );
  assert.match(
    videoPanel,
    /brightness \$\{tone\.brightness\.toFixed\(1\)\}[\s\S]*contrast \$\{tone\.contrast\.toFixed\(1\)\}[\s\S]*entropy \$\{tone\.luminance_entropy\.toFixed\(2\)\}/,
    "Visual cues must visibly surface measured brightness, contrast, and entropy",
  );
  assert.match(
    toolsPanel,
    /Measured shot boundaries[\s\S]*Measured visual tone[\s\S]*openSharedVideoAtTime/,
    "Cinematic cues must expose source-navigable measured shot and visual-tone rows",
  );
  assert.match(
    statsKitPanel,
    /mean brightness \/ contrast \/ saturation \/ color entropy[\s\S]*brightness \/ contrast distribution/,
    "StatsKit must compute real visual measurement rows rather than readiness alone",
  );
  assert.match(
    statsKitPanel,
    /Use governed frame-window measurements for visual distributions/,
    "StatsKit must stop requesting extraction when governed spatial-tone rows exist",
  );
  assert.match(
    statsKitPanel,
    /Category[\s\S]*Subcategory[\s\S]*Find entry[\s\S]*Governed measured source layer/,
    "StatsKit readiness must provide category, subcategory, search, and governed-layer navigation",
  );
  assert.match(
    statsKitPanel,
    /shot_boundaries\.json[\s\S]*spatial_tone_scan\.json/,
    "StatsKit evidence inspection must expose timed shot and visual-tone source records",
  );
  assert.match(
    statsKitPanel,
    /basis\.includes\("visual shot"\)[\s\S]*!basis\.includes\("visual scene"\)[\s\S]*"shot_boundary"/,
    "taxonomy visual-shot rows must resolve governed shot anchors without conflating scene rows",
  );
});

test("Visual cues uses a top alphabetical selector without replacing the Video panel", () => {
  assert.match(
    toolsPanel,
    /const VISUAL_CUE_INSPECTOR_OPTIONS = \[[\s\S]*Color regime[\s\S]*Corner scan[\s\S]*Depth scan[\s\S]*Frame class[\s\S]*Human presence[\s\S]*Lighting[\s\S]*Margin scan[\s\S]*Motion scan[\s\S]*Shot size[\s\S]*Spatial scan[\s\S]*Text\/graphic[\s\S]*Tone scan[\s\S]*Transition scan[\s\S]*Visual clutter/,
    "cue inspector choices must be alphabetical",
  );
  assert.match(
    toolsPanel,
    /Open cue inspector[\s\S]*Select visual cue[\s\S]*VISUAL_CUE_INSPECTOR_OPTIONS\.map/,
    "the cue selector must be at the top of the inspector workspace",
  );
  const inspectorBlock = toolsPanel.match(
    /\{activeVisualView === "inspectors"[\s\S]*?\{activeWorkspace === "forensic"/,
  )?.[0] || "";
  assert.doesNotMatch(
    inspectorBlock,
    /openPanel\("VideoPanel"\)/,
    "opening a cue must target the existing Video panel rather than replacing or duplicating it",
  );
  assert.doesNotMatch(
    inspectorBlock,
    /eventBus\.emit\("videoIdChanged"/,
    "opening a cue must not reset the already-selected Video media",
  );
  assert.doesNotMatch(
    inspectorBlock,
    /eventBus\.emit\("visualCueOpen"/,
    "Tools must own cue results instead of switching the Video panel into inspector mode",
  );
  assert.match(
    inspectorBlock,
    /activeVisualCueEntries[\s\S]*publishSourceTime/,
    "non-color cue families must render source-linked Tools records with explicit video seeking",
  );
  assert.match(
    toolsPanel,
    /activeVisualCueInspector === "frame"[\s\S]*activeVisualCueInspector === "tone"[\s\S]*activeVisualCueInspector === "lighting"[\s\S]*activeVisualCueInspector === "text"/,
    "measured frame, tone, lighting, and OCR cue projections must be populated in Tools",
  );
  assert.match(
    toolsPanel,
    /adaptiveVisualSamples[\s\S]*activeVisualCueInspector === "frame"[\s\S]*activeVisualCueInspector === "lighting"[\s\S]*activeVisualCueInspector === "motion"[\s\S]*activeVisualCueInspector === "transition"[\s\S]*activeVisualCueInspector === "spatial"/,
    "adaptive temporal measurements must feed every cadence-sensitive cue inspector",
  );
  assert.match(
    toolsPanel,
    /adaptiveMotionEvidenceSamples[\s\S]*motionSceneBasis\?\.motionEvidence\?\.samples\?\.length[\s\S]*adaptiveMotionEvidenceSamples/,
    "Cinematic motion must fall back to the same adaptive measurement rows as Motion scan",
  );
  assert.match(
    toolsPanel,
    /key: "adaptive-motion"[\s\S]*label: "Measured motion"/,
    "Cinematic clue timelines must expose the adaptive motion measurements",
  );
  assert.match(
    statsKitPanel,
    /adaptiveVisualScan\?\.samples[\s\S]*frame_delta[\s\S]*changed_fraction/,
    "StatsKit motion statistics must consume adaptive motion when legacy motion is absent",
  );
  assert.match(
    inspectorBlock,
    /Source time[\s\S]*Evidence[\s\S]*Open source[\s\S]*Source interval[\s\S]*Authority[\s\S]*Correct/,
    "cue evidence must use governable source-linked rows rather than preview widgets",
  );
  assert.match(
    inspectorBlock,
    /Rows \{visualCuePage \* VISUAL_CUE_PAGE_SIZE \+ 1\}[\s\S]*Previous[\s\S]*Page \{visualCuePage \+ 1\} of \{activeVisualCuePageCount\}[\s\S]*Next/,
    "the complete cue array must be pageable in source order",
  );
  assert.doesNotMatch(
    toolsPanel,
    /colorRegimeSamples\.map[\s\S]*?\.slice\(0, 12\)|activeVisualCueEntries\.slice\(0, 40\)|objects\.slice\(0, 120\)/,
    "visual cue arrays must not be silently truncated to a preview subset",
  );
  assert.match(
    toolsPanel,
    /function ManualAnnotationLeafSection[\s\S]*<Collapsible[\s\S]*<CollapsibleTrigger[\s\S]*<CollapsibleContent/,
    "manual annotation support lists must begin as collapsed disclosures",
  );
  assert.match(
    toolsPanel,
    /Motion and scene basis[\s\S]*Open[\s\S]*<CollapsibleContent/,
    "Motion and scene basis must begin collapsed",
  );
});

test("cinematic evidence uses Datascene context actions and inline correction", () => {
  assert.match(
    toolsPanel,
    /onContextMenu=\{\(event\)[\s\S]*setCinematicContextMenu[\s\S]*Datascene evidence context menu/,
    "measured cinematic rows must intercept right-click with Datascene evidence actions",
  );
  assert.match(
    toolsPanel,
    /data-vaa1-cinematic-inline-correction/,
    "cinematic correction must remain attached to the selected evidence row",
  );
  assert.match(
    toolsPanel,
    /data-vaa1-context-regime-base="meaning-network"[\s\S]*Copy evidence[\s\S]*Open sheet[\s\S]*Matcher: find constellations[\s\S]*Quick confirm[\s\S]*Jump to source[\s\S]*Open traceback/,
    "cinematic evidence must use the established Meaning Network right-click regime base",
  );
  assert.doesNotMatch(
    toolsPanel,
    /window\.prompt\("Set analyst override for cinematic clue:/,
    "cinematic correction must not use a blocking browser prompt",
  );
});

test("the Datascene panel shell owns the default right-click fallback", () => {
  assert.match(
    layoutHost,
    /data-vaa1-default-context-regime[\s\S]*data-vaa1-context-regime-base="meaning-network"[\s\S]*Copy content[\s\S]*Open sheet[\s\S]*Matcher: find constellations[\s\S]*Quick confirm[\s\S]*Jump to source[\s\S]*Open traceback/,
    "all GoldenLayout panels must inherit a Datascene fallback instead of the browser context menu",
  );
  assert.match(layoutHost, /Select a governed evidence record to enable this action/, "unsupported fallback actions must remain explicitly disabled");
});

test("Tools repairs selected-analysis context from the stable Video panel", () => {
  assert.match(
    toolsPanel,
    /eventBus\.on\("activeAnalysisContext", handler\)[\s\S]*eventBus\.getLast<string>\("videoIdChanged"\)[\s\S]*eventBus\.emit\("activeAnalysisContextRequest", null\)/,
    "Tools must recover the active analysis when it mounts after the selection event",
  );
  assert.match(
    videoPanel,
    /activeAnalysisContextRequest[\s\S]*eventBus\.emit\("activeAnalysisContext", videoId\)/,
    "Video must answer context requests without reloading or replacing its media",
  );
});

test("manual visual identities proliferate as source-timed Character Timeline marks", () => {
  assert.match(
    videoService,
    /nativeAnnotations\.forEach[\s\S]*identity_affirmation[\s\S]*category: "identity"[\s\S]*manual_visual\.identity_affirmation/,
    "every mature Identification or object annotation must project separately as an identity occurrence",
  );
  assert.match(
    videoService,
    /source_annotation_ref: annotationId[\s\S]*source_object_ref[\s\S]*geometry_preserved_on_manual_annotation: true[\s\S]*data_maturation_proliferation: "confirmed_identity_occurrence"/,
    "the identity projection must retain its source annotation, geometry traceback, and maturation route",
  );
  assert.match(
    meaningPlotPanel,
    /canonicalLabel[\s\S]*narrativeAgentProfileAliases[\s\S]*hasSourceTime[\s\S]*characterTimelineGroups/,
    "Character Timeline must merge mature aliases into canonical rows and count only source-timed marks",
  );
  assert.match(
    masterSchemaPanel,
    /Confirmed visual identity occurrences[\s\S]*manual_visual\.identity_affirmation[\s\S]*ConfirmedVisualIdentityStrip/,
    "Master Schema must visibly retain the source-timed identity projection in the proliferation loop",
  );
  assert.match(
    masterSchemaPanel,
    /data-vaa1-master-schema-visual-identity-occurrences="true"[\s\S]*source_object_ref/,
    "the Master Schema identity surface must retain its linked geometry-bearing object reference",
  );
});
const audioPanel = read("app/V2components/components/panels/AudioPanel.tsx");
const adminObservabilityPanel = read("app/V2components/components/panels/AdminObservabilityPanel.tsx");
const sceneCardPanel = read("app/V2components/components/panels/SceneCardPanel.tsx");
const tracebackDrawerPanel = read("app/V2components/components/panels/TracebackDrawerPanel.tsx");
const localAnalysisDownloadRoute = read(
  "app/api/local-analysis/[analysisId]/download/[fileType]/route.ts",
);
const secondOrderAffirmations = read(
  "app/V2components/components/panels/SecondOrderLabelAffirmations.tsx",
);
const videoService = read("lib/video-service.ts");
const sourceClock = read("lib/source-clock.ts");
const manualAnnotationTaxonomy = read("lib/manual-annotation-taxonomy.ts");
const evidenceAuthority = read("lib/evidence-authority.ts");
const bboxAuthority = read("lib/bbox-authority.ts");
const annotationCorrections = read("lib/annotation-corrections.ts");
const sceneGovernance = read("lib/scene-governance.ts");
const statsKitAgent = read("../backend/analysis/statskit_agent.py");
const apiServer = read("../../api_server.py");

function manualCategoryUnion() {
  const block = apiService.match(
    /export interface ManualVisualAnnotation[\s\S]*?category:\s*([\s\S]*?);/,
  )?.[1];
  assert.ok(block, "ManualVisualAnnotation.category union was not found");
  return unique(quotedValues(block));
}

function nativeAnnotationCategories() {
  const block = manualAnnotationTaxonomy.match(
    /const NATIVE_ANNOTATION_CATEGORIES[\s\S]*?=\s*\[([\s\S]*?)\];/,
  )?.[1];
  assert.ok(block, "NATIVE_ANNOTATION_CATEGORIES was not found");
  return unique(quotedValues(block));
}

function forensicIntentOptions(source) {
  const block = source.match(
    /const FORENSIC_ROI_INTENT_OPTIONS[\s\S]*?=\s*\[([\s\S]*?)\];/,
  )?.[1];
  assert.ok(block, "FORENSIC_ROI_INTENT_OPTIONS was not found");
  return unique(
    [...block.matchAll(/value:\s*"([^"]+)"/g)].map((match) => match[1]),
  );
}

function toolsLeafCategories() {
  const block = toolsPanel.match(
    /const MANUAL_LEAF_NAV_OPTIONS[\s\S]*?=\s*\[([\s\S]*?)\];/,
  )?.[1];
  assert.ok(block, "MANUAL_LEAF_NAV_OPTIONS was not found");
  return unique(
    [...block.matchAll(/category:\s*"([^"]+)"/g)].map((match) => match[1]),
  );
}

function toolsLeafPanelTypes() {
  const block = toolsPanel.match(
    /const MANUAL_LEAF_NAV_OPTIONS[\s\S]*?=\s*\[([\s\S]*?)\];/,
  )?.[1];
  assert.ok(block, "MANUAL_LEAF_NAV_OPTIONS was not found");
  return unique(
    [...block.matchAll(/panelType:\s*"([^"]+)"/g)].map((match) => match[1]),
  );
}

function layoutLeafConfigs() {
  const block = layoutHost.match(
    /const MANUAL_LEAF_PANEL_CONFIGS\s*=\s*\[([\s\S]*?)\];/,
  )?.[1];
  assert.ok(block, "MANUAL_LEAF_PANEL_CONFIGS was not found");

  return [...block.matchAll(/componentType:\s*"([^"]+)"[\s\S]*?category:\s*"([^"]+)"/g)].map(
    (match) => ({
      componentType: match[1],
      category: match[2],
    }),
  );
}

function registeredPanelTypes() {
  const explicitFactories = [
    ...layoutHost.matchAll(/registerComponentFactoryFunction\(\s*"([^"]+)"/g),
  ].map((match) => match[1]);

  return unique([
    ...explicitFactories,
    ...layoutLeafConfigs().map((config) => config.componentType),
  ]);
}

function keyExistsForCategoryInSubcategoryMap(category) {
  const block = manualAnnotationTaxonomy.match(
    /const NATIVE_ANNOTATION_SUBCATEGORIES[\s\S]*?=\s*\{([\s\S]*?)\};/,
  )?.[1];
  assert.ok(block, "NATIVE_ANNOTATION_SUBCATEGORIES was not found");

  const escaped = category.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const quotedKey = new RegExp(`"${escaped}"\\s*:`);
  const bareKey = new RegExp(`(^|\\n)\\s*${escaped}\\s*:`);
  return quotedKey.test(block) || bareKey.test(block);
}

test("manual annotation categories stay aligned across type, video UI, and Tools navigation", () => {
  const canonical = manualCategoryUnion();

  assert.deepEqual(nativeAnnotationCategories(), canonical);
  assert.deepEqual(toolsLeafCategories(), canonical);
});

test("manual annotation categories stay alphabetized for governance dropdowns", () => {
  const canonical = manualCategoryUnion();
  const sorted = [...canonical].sort((left, right) => left.localeCompare(right));

  assert.deepEqual(canonical, sorted);
});

test("every manual category has subcategory support in the native video annotator", () => {
  for (const category of manualCategoryUnion()) {
    assert.equal(
      keyExistsForCategoryInSubcategoryMap(category),
      true,
      `${category} is missing from NATIVE_ANNOTATION_SUBCATEGORIES`,
    );
  }
});

test("Tools leaf routes point only to registered GoldenLayout panels", () => {
  const validPanels = registeredPanelTypes();

  for (const panelType of toolsLeafPanelTypes()) {
    assert.equal(
      validPanels.includes(panelType),
      true,
      `${panelType} is not registered in LayoutHost`,
    );
  }
});

test("every manual category has a Master Schema leaf panel available", () => {
  const categoriesFromType = manualCategoryUnion();
  const categoriesFromLeaves = layoutLeafConfigs().map((config) => config.category);

  assert.deepEqual(categoriesFromLeaves, categoriesFromType);
  assert.match(
    layoutHost,
    /new ReactComponentWrapper\(\s*container,\s*MasterSchemaPanel,[\s\S]*?category:\s*leaf\.category/,
    "manual leaf panels must render through MasterSchemaPanel with category filtering",
  );
});

test("forensic ROI intent options stay aligned across Tools and Video panels", () => {
  const toolsIntents = forensicIntentOptions(toolsPanel);
  const videoIntents = forensicIntentOptions(videoPanel);

  assert.deepEqual(toolsIntents, videoIntents);
  assert.equal(
    toolsIntents.includes("micro_expression"),
    true,
    "micro_expression forensic intent must remain available in both panels",
  );
});

test("Objects panel remains a leaf, not the master schema sink", () => {
  assert.match(
    videoService,
    /entry\.category === "OBJ" \|\| entry\.category === "Movement" \|\| isExpressionOwnerPersonRequest\(entry\)/,
    "manual OBJ annotations and explicit expression-owner person requests should be converted into DetectedObject rows",
  );

  assert.match(
    videoService,
    /function groupManualVisualAnnotationsByCategory/,
    "manual annotations must remain grouped by category for Master Schema and leaf panels",
  );
});

test("manual bbox geometry stays timestamp scoped", () => {
  assert.match(
    apiService,
    /geometry_keyframes\?:\s*Array<\{\s*time:\s*number;[\s\S]*?coordinates:/,
    "manual visual annotations must support timestamped bbox keyframes",
  );

  assert.match(
    videoPanel,
    /type OverlayGeometryDraft\s*=\s*\{[\s\S]*?box:\s*DraftBox;[\s\S]*?time:\s*number;/,
    "temporary bbox drag state must store the timestamp it belongs to",
  );

  assert.match(
    videoPanel,
    /Math\.abs\(draft\.time - currentTime\)\s*<=\s*0\.075/,
    "temporary bbox drafts must not override keyframe geometry at other timestamps",
  );

  assert.match(
    videoPanel,
    /const getOverlayGeometryDraftForEditing = React\.useCallback[\s\S]*selectedOverlayKey === overlayKey[\s\S]*activeOverlayEditorKey === overlayKey[\s\S]*overlayGeometryDrag\?\.overlayKey === overlayKey/,
    "selected or actively dragged bbox drafts must remain visible long enough to be saved",
  );

  assert.match(
    videoPanel,
    /setPendingOverlayGeometryAutoSave\(\{[\s\S]*overlayKey: overlayGeometryDrag\.overlayKey[\s\S]*box: draft\.box[\s\S]*time: draft\.time/,
    "bbox drag release must queue the analyst's resized geometry for automatic save",
  );

  assert.match(
    videoPanel,
    /const geometryDraft = getOverlayGeometryDraftForEditing\(overlay\.key\);[\s\S]*const expressionBox = geometryDraft\?\.box \|\| getOverlayNormalizedBox\(overlay\);[\s\S]*geometryDraft\?\.time \?\? getOverlayInteractionTime\(overlay\)/,
    "BBox/ROI save must use the manual drag geometry and keyframe time when a draft exists",
  );

  assert.match(
    videoPanel,
    /void saveSelectedIndication\(overlay, \{[\s\S]*\.\.\.edit,[\s\S]*start: Number\(autoSaveStart\.toFixed\(3\)\),[\s\S]*end: Number\(autoSaveEnd\.toFixed\(3\)\),/,
    "automatic bbox geometry save must reuse the shared manual BBox/ROI save path",
  );

  assert.match(
    videoPanel,
    /BBOX_GEOMETRY_AUTO_SAVE_WINDOW_SECONDS = 0\.24/,
    "automatic bbox geometry saves need a small frame window so scrub/playback quantization does not drop the correction",
  );

  assert.match(
    videoPanel,
    /pendingOverlayGeometryAutoSave\.time - BBOX_GEOMETRY_AUTO_SAVE_WINDOW_SECONDS \/ 2[\s\S]*pendingOverlayGeometryAutoSave\.time \+ BBOX_GEOMETRY_AUTO_SAVE_WINDOW_SECONDS \/ 2[\s\S]*void saveSelectedIndication\(overlay, \{[\s\S]*start: Number\(autoSaveStart\.toFixed\(3\)\),[\s\S]*end: Number\(autoSaveEnd\.toFixed\(3\)\),/,
    "automatic bbox geometry saves must persist a bounded frame-window interval around the dragged timestamp",
  );

  assert.match(
    videoPanel,
    /resolveAuthoritativeManualGeometryAtTime/,
    "VideoPanel must delegate manual bbox geometry resolution to the shared authority boundary",
  );

  assert.match(
    bboxAuthority,
    /MANUAL_GEOMETRY_INTERPOLATION_MAX_GAP_SECONDS/,
    "manual bbox geometry must not interpolate freely across distant timestamps or cuts",
  );

  assert.match(
    bboxAuthority,
    /const exactManualKeyframe = merged\.find\([\s\S]*Math\.abs\(keyframe\.time - timestamp\) <=[\s\S]*MANUAL_GEOMETRY_KEYFRAME_REPLACE_TOLERANCE_SECONDS[\s\S]*return normalizeDraftBox\(exactManualKeyframe\.coordinates\);/,
    "manual geometry resolution must snap to exact analyst keyframes instead of drifting through interpolation near the saved frame",
  );

  assert.match(
    bboxAuthority,
    /const exactManualKeyframe = merged\.find\([\s\S]*if \(exactManualKeyframe\) \{[\s\S]*return normalizeDraftBox\(exactManualKeyframe\.coordinates\);[\s\S]*const before = \[\.\.\.merged\]\.reverse\(\)\.find/,
    "manual geometry resolution must prefer exact analyst keyframes before any scaling/interpolation is considered",
  );

  assert.match(
    videoPanel,
    /const sameAssertionTrackManualCandidates = trackManualCandidates\.filter\(\(item\) => \{[\s\S]*item\.category !== edit\.category[\s\S]*resolveManualVisualDisplayLabel\(item\)[\s\S]*normalizeEvidenceLabel\(label\)[\s\S]*const overlappingSameAssertionManual = sameAssertionTrackManualCandidates/,
    "same-track bbox correction reuse must be limited to the same governed assertion, so a later character confirmation cannot replace the previous manual interval",
  );

  assert.match(
    videoPanel,
    /const overlappingSameAssertionManual = sameAssertionTrackManualCandidates[\s\S]*MANUAL_INTERVAL_EDGE_TOLERANCE_SECONDS[\s\S]*const existingManual =[\s\S]*allManualVisualAnnotations\.find\(\(item\) => item\.id === annotationId\)[\s\S]*overlappingSameAssertionManual[\s\S]*overlay\.modality === "manual"/,
    "normal BBox/ROI Save may update an exact or overlapping same-assertion record, but must create a new record for a sequential manual-timed assertion",
  );

  assert.match(
    videoPanel,
    /const trackManualCandidates =[\s\S]*manualObjectCorrectionTargetId\(item\) === targetCandidateId/,
    "manual bbox keyframe sequence merging must be limited to the same object correction target",
  );

  assert.doesNotMatch(
    videoPanel,
    /nearbyTrackManual/,
    "nearby same-track BBox/ROI saves must not collapse separate analyst-timed annotations into one manual record",
  );

  assert.match(
    videoPanel,
    /const persistenceStart = start;[\s\S]*const persistenceEnd = end;[\s\S]*start: persistenceStart,[\s\S]*end: persistenceEnd,[\s\S]*anchorTime:\s*keyframeTime/,
    "normal BBox/ROI Save must persist the resolved analyst In/Out interval instead of widening it with stale saved bounds",
  );

  assert.doesNotMatch(
    videoPanel,
    /Math\.min\(start,\s*existingBounds\.start\)|Math\.max\(end,\s*existingBounds\.end/,
    "manual BBox/ROI time corrections must not be unioned with the previous saved interval",
  );

  assert.match(
    bboxAuthority,
    /keyframe\.source !== "track"/,
    "raw track keyframes must not be treated as manual geometry authority",
  );

  assert.match(
    bboxAuthority,
    /export function detectedObjectToNormalizedBox[\s\S]*const appearsNormalized =[\s\S]*Math\.max\(x1, y1, x2, y2\) <= 1\.5[\s\S]*const scaleX = appearsNormalized \? 1 : width[\s\S]*const scaleY = appearsNormalized \? 1 : height/,
    "detected object normalization must preserve already-normalized manual bbox coordinates instead of scaling them twice",
  );

  assert.match(
    videoPanel,
    /allManualVisualAnnotations\.find\(\(item\) => item\.id === annotationId\)/,
    "saving an object-backed bbox must load existing manual keyframes before adding a new timestamp",
  );

  assert.match(
    videoPanel,
    /saveNativeVisualAnnotation[\s\S]*const annotation = buildManualBBoxRoiAnnotation\(\{[\s\S]*targetType:\s*"native_annotation"[\s\S]*source_range_source:\s*"native_video_annotation"[\s\S]*native_annotation:\s*true/,
    "native BBox saves must use the shared BBox/ROI authority builder instead of a panel-local schema",
  );

  assert.doesNotMatch(
    videoPanel,
    /metadata_correlation:\s*null/,
    "native BBox saves must not bypass governance metadata with a null metadata correlation",
  );

  assert.match(
    bboxAuthority,
    /source_track_keyframes_retained_for_traceback/,
    "object-backed bbox saves must retain raw track keyframes as traceback metadata, not authoritative manual geometry",
  );

  assert.match(
    bboxAuthority,
    /bounds\.duration <= Number\.EPSILON[\s\S]*currentTime === bounds\.timestamp/,
    "manual point annotations must only surface at their allotted timestamp",
  );

  assert.match(
    bboxAuthority,
    /currentTime >= bounds\.start &&[\s\S]*currentTime <= bounds\.end/,
    "manual interval annotations must only surface inside their allotted in/out time",
  );

  assert.match(
    videoPanel,
    /const isManualAnnotationVisibleInSelectedWorkspace = React\.useCallback\(/,
    "selected manual annotations must support an explicit editing workspace",
  );

  assert.match(
    videoPanel,
    /selectedOverlayTimelinePadding\[selectedOverlayKey\]/,
    "selected manual annotation workspace visibility must include the expanded bbox slider workspace",
  );

  assert.match(
    videoPanel,
    /selectedOverlaySnapshot[\s\S]*!overlays\.some\(\(overlay\) => overlay\.key === selectedOverlayKey\)/,
    "selected object bbox must stay pinned while the analyst scrubs inside the expanded workspace",
  );

  assert.match(
    videoPanel,
    /type OverlayBox = \{[\s\S]*normalizedBox\?: DraftBox/,
    "overlay boxes must be allowed to carry normalized source-video authority instead of only projected pixels",
  );

  assert.match(
    videoPanel,
    /const fallback = overlayBoxToNormalizedBox\(overlay, videoWidth, videoHeight\)/,
    "video overlay rendering must resolve normalized source-video coordinates through bbox authority",
  );

  assert.match(
    videoPanel,
    /key: `manual-\$\{item\.id \|\| index\}`[\s\S]*normalizedBox: normalizeDraftBox\(resolvedBox\)/,
    "manual BBox/ROI overlays must render directly from normalized analyst geometry",
  );

  assert.match(
    videoPanel,
    /const manualOverridesByObjectTrack = new Map<string, ManualVisualAnnotation\[]>/,
    "manual object-track corrections must be tracked as time-aware sets, not a single override per track",
  );

  assert.match(
    videoPanel,
    /chooseLatestManualCorrection\(\s*trackMatches,[\s\S]*currentTime,[\s\S]*isManualAnnotationVisibleInSelectedWorkspace/,
    "video overlays must choose the latest active manual correction for a track by time/workspace",
  );

  assert.match(
    videoPanel,
    /isManualAnnotationVisibleAtTime\(selectedManual, currentTime\) \|\|\s*isManualAnnotationVisibleInSelectedWorkspace\(selectedManual\)/,
    "selected manual annotations should remain visible inside their active edit workspace",
  );

  assert.doesNotMatch(
    videoPanel,
    /const scrubAndExtendSelectedOverlay[\s\S]*?if \(!overdraftActive\) \{\s*return;\s*\}/,
    "selected bbox timeline scrubbing should keep extending the active edit when the scrub moves outside saved bounds",
  );

  assert.match(
    videoPanel,
    /const workspaceStart = clamp\(\s*intervalStart - Math\.max\(0, timelinePadding\.before\)/,
    "selected bbox slider should allow an explicit temporary workspace before the saved interval",
  );

  assert.match(
    videoPanel,
    /const workspaceEnd = clamp\(\s*intervalEnd \+ Math\.max\(0, timelinePadding\.after\)/,
    "selected bbox slider should allow an explicit temporary workspace after the saved interval",
  );

  assert.match(
    videoPanel,
    /setSelectedOverlayTimelinePadding\(\(current\) => \{[\s\S]*before: existing\.before \+ continuationSeconds,[\s\S]*after: existing\.after \+ continuationSeconds,/,
    "Extend in should add requested temporary slider workspace before and after the selected interval",
  );

  assert.match(
    videoPanel,
    /const \[selectedOverlayTimeDrag, setSelectedOverlayTimeDrag\]/,
    "bbox time framing should support one drag gesture over the slider",
  );

  assert.match(
    videoPanel,
    /finishSelectedOverlayTimeDraw\(overlay\.key, scrubValue\)/,
    "releasing the selected bbox slider should commit the drawn in/out interval",
  );

  assert.match(
    videoPanel,
    /const resolveEditWithTimeInputDrafts = React\.useCallback/,
    "BBox/ROI Save must resolve visible typed In/Out drafts before persisting",
  );

  assert.match(
    videoPanel,
    /void saveSelectedIndication\(overlay, nextEdit\)/,
    "BBox/ROI Save must persist the resolved typed interval, not a stale edit object",
  );

  assert.match(
    bboxAuthority,
    /export function buildManualCorrectionGeometryKeyframes[\s\S]*existingKeyframes[\s\S]*source: "manual" as const[\s\S]*safeAnchor/,
    "Saved BBox/ROI corrections must preserve analyst keyframes and add each reshape as manual authority",
  );

  assert.match(
    videoPanel,
    /const annotation = buildManualBBoxRoiAnnotation\(\{[\s\S]*analysisId:\s*videoId,[\s\S]*annotationId,[\s\S]*existingManual,[\s\S]*box:\s*governedBox,[\s\S]*start:\s*persistenceStart,[\s\S]*end:\s*persistenceEnd,[\s\S]*anchorTime:\s*keyframeTime/,
    "Video BBox/ROI Save must delegate the analyst-resolved interval geometry to the shared authority builder",
  );

  assert.match(
    videoPanel,
    /buildManualBBoxRoiAnnotation\(\{[\s\S]*applyScope,[\s\S]*sourceTrackKeyframes:\s*trackKeyframes,[\s\S]*confirmationFields:/,
    "Video BBox/ROI Save must pass scope, traceback track keyframes, and confirmation metadata through the shared authority builder",
  );

  assert.match(
    bboxAuthority,
    /bbox_roi_governance_schema: "vaa1\.bbox_roi_governance\.v1"[\s\S]*interpolation_policy:[\s\S]*allowed: true[\s\S]*manual_confirmation_required_for_cross_boundary: true/,
    "Saved BBox/ROI corrections may interpolate only between governed manual keyframes",
  );

  assert.match(
    bboxAuthority,
    /const confirmedFields = \{[\s\S]*time_interval: true,[\s\S]*geometry: true,[\s\S]*label: true,[\s\S]*confirmed_fields: confirmedFields/,
    "Saved BBox/ROI confirmation events must explicitly confirm time, geometry, and label",
  );

  assert.match(
    videoPanel,
    /void saveSelectedIndicationAtFrame\([\s\S]*overlay,[\s\S]*nextEdit,[\s\S]*workingFrameTime/,
    "BBox/ROI Save here must stretch from the resolved typed interval before saving",
  );

  assert.match(
    videoPanel,
    /const scrubSelectedOverlayTo[\s\S]*holdVideoPausedForBBoxNavigation\(\)[\s\S]*jumpToTime\(safeTime\)[\s\S]*holdVideoPausedForBBoxNavigation\(\)/,
    "BBox/ROI timeline scrubbing must hold playback instead of letting video controls start rolling",
  );

  assert.match(
    videoPanel,
    /bboxNavigationPauseLockRef[\s\S]*onPlay=\{\(\) => \{[\s\S]*bboxNavigationPauseLockRef\.current[\s\S]*videoRef\.current\?\.pause\(\)/,
    "BBox/ROI navigation must reject stray play events during bbox timeline seeking",
  );

  assert.match(
    videoPanel,
    /controls=\{false\}[\s\S]*data-vaa1-video-frame-fullscreen/,
    "video overlays must not depend on browser-native controls that can be covered by BBox layers",
  );

  assert.match(
    videoPanel,
    /nominalFrameStep[\s\S]*sourceTimebase\?\.frame_rate_mode[\s\S]*frameStepLabel/,
    "analysis transport should derive its frame-step unit from the governed source timebase",
  );

  assert.match(
    videoPanel,
    /primaryPlaybackRate[\s\S]*0\.25[\s\S]*0\.5[\s\S]*1[\s\S]*2[\s\S]*4/,
    "analysis transport should expose slow and fast playback rates for repeated evidence review",
  );

  assert.match(
    videoPanel,
    /seekByAnalysisStep\(step\.delta\)/,
    "fine seek buttons should pause-and-step through the governed analysis transport",
  );

  assert.match(
    videoPanel,
    /type LockedForensicRoi = \{[\s\S]*box: DraftBox;[\s\S]*videoId\?: string;[\s\S]*time\?: number;/,
    "locked ROI overlays must carry video/time scope instead of rendering as global boxes",
  );

  assert.match(
    videoPanel,
    /const visibleLockedForensicRoiBox = useMemo\(\(\) => \{/,
    "locked ROI overlays must resolve through scoped visibility before rendering",
  );

  assert.match(
    videoPanel,
    /setLockedForensicRoiBox\(null\);[\s\S]*setNativeAnnotationMode\(true\)/,
    "opening native annotation mode must clear stale locked ROI overlays",
  );

  assert.match(
    videoPanel,
    /const minSize = 0\.004/,
    "bbox resize should allow analyst-scale small boxes without coarse minimum sizing",
  );

  assert.match(
    videoPanel,
    /onPointerDown=\{\(event\) => \{[\s\S]*beginOverlayGeometryDrag\(event, overlay, "move"\)/,
    "editable bbox overlays should reserve first pointer contact for drag/move editing",
  );

  const bboxSingleClickHandler = videoPanel.match(
    /onClick=\{\(event\) => \{([\s\S]*?)\n\s*\}\}/,
  )?.[1];
  assert.ok(bboxSingleClickHandler, "bbox single-click handler was not found");
  assert.doesNotMatch(
    bboxSingleClickHandler,
    /openEvidencePanelForOverlay|setActiveOverlayEditorKey\(overlay\.key\)/,
    "single-click must only select/grab a bbox, not open the BBox/ROI navigation hub",
  );

  assert.match(
    videoPanel,
    /onDoubleClick=\{\(event\) => \{[\s\S]*openEvidencePanelForOverlay\(overlay\)/,
    "bbox evidence navigation should open on double-click, not first touch",
  );

  assert.match(
    videoPanel,
    /selected && activeOverlayEditorKey === overlay\.key/,
    "BBox/ROI navigation hub must render only after explicit double-click/editor activation",
  );

  assert.match(
    videoPanel,
    /data-vaa1-bbox-roi-move-handle="true"[\s\S]*beginOverlayGeometryDrag\(event, overlay, "move"\)/,
    "open BBox/ROI navigation must keep a dedicated move handle so the bbox remains spatially draggable",
  );

  assert.match(
    videoPanel,
    /event\.currentTarget\.setPointerCapture\?\.\(event\.pointerId\)/,
    "bbox drag must capture the pointer so horizontal movement is not lost while repositioning",
  );

  assert.match(
    videoPanel,
    /clientPointToNormalizedVideoPoint\(\{[\s\S]*clientX,[\s\S]*clientY,[\s\S]*elementRect: videoElementRect,[\s\S]*contentRect: renderedVideoRect/,
    "bbox drag coordinates must normalize through the shared rendered video content projection",
  );

  assert.match(
    videoPanel,
    /new ResizeObserver\(\(\) => scheduleRenderedVideoRectUpdate\(\)\)/,
    "BBox overlays must recompute rendered video geometry when the panel or video element is dynamically resized",
  );

  assert.match(
    videoPanel,
    /controlsList="nofullscreen"[\s\S]*data-vaa1-video-frame-fullscreen="true"/,
    "fullscreen must be routed through the VAA1 video workspace so overlays remain visible",
  );

  assert.match(
    videoPanel,
    /document\.addEventListener\("fullscreenchange", handleFullscreenChange\)/,
    "fullscreen transitions must refresh the rendered video rectangle for proportional bbox placement",
  );

  assert.match(
    videoPanel,
    /editableOverlay \|\| !overlapsVideoControls[\s\S]*\? "pointer-events-auto"[\s\S]*: "pointer-events-none"/,
    "editable bbox overlays must remain draggable even when they overlap the browser video controls area",
  );

  assert.doesNotMatch(
    videoPanel,
    /jumpToTime\(nextStart\)|jumpToTime\(nextEnd\)/,
    "Extend in/out must not seek playback away from the analyst's current frame",
  );

  assert.doesNotMatch(
    videoPanel,
    /Math\.min\(start, end\)\s*-\s*0\.2/,
    "object override visibility must not use an early pre-roll before the analyst in time",
  );

  assert.doesNotMatch(
    videoPanel,
    /spanStart - 0\.06/,
    "raw object overlays must not surface before their actual start timestamp",
  );

  assert.match(
    bboxAuthority,
    /const analystKeyframes = manualKeyframes\.filter\([\s\S]*keyframe\.source !== "track"[\s\S]*analystKeyframes\.length > 0 \? analystKeyframes : trackKeyframes/,
    "manual bbox keyframes must become the timing/geometry authority without raw OBJ track keyframes",
  );

  assert.doesNotMatch(
    videoPanel,
    /Math\.abs\(\(item\.timestamp \?\? spanStart\) - currentTime\)\s*<=\s*0\.35/,
    "point detections must not surface symmetrically before their actual timestamp",
  );

  assert.match(
    videoPanel,
    /clearOverlayEditingWorkspace\(\[overlay\.key,\s*`manual-\$\{annotation\.id\}`\]\)/,
    "saving an indication must clear temporary bbox workspace so saved keyframes become authoritative",
  );

  assert.doesNotMatch(
    videoPanel,
    /source:\s*"indication_editor"/,
    "saving a video bbox indication should close locally without forcing a surprise panel focus jump",
  );
});

test("bbox coordinate projection is centralized before rendered overlays", () => {
  assert.match(
    bboxAuthority,
    /export function getTrueVideoContentRect\(/,
    "bbox authority must expose the single video content rectangle projection utility",
  );

  assert.match(
    bboxAuthority,
    /elementRatio > videoRatio[\s\S]*xOffset = \(elementWidth - renderWidth\) \/ 2[\s\S]*yOffset = \(elementHeight - renderHeight\) \/ 2/,
    "projection utility must strip letterboxing and pillarboxing from the HTML video element",
  );

  assert.match(
    bboxAuthority,
    /export function clientPointToNormalizedVideoPoint\(/,
    "pointer-to-bbox coordinates must be normalized through bbox authority, not panel-local DOM math",
  );

  assert.match(
    bboxAuthority,
    /export function projectNormalizedBoxToVideoContent\(/,
    "visible overlay pixels must be projected from normalized canonical geometry through bbox authority",
  );

  assert.match(
    bboxAuthority,
    /export function overlayBoxToNormalizedBox\([\s\S]*overlay\.normalizedBox[\s\S]*normalizeDraftBox\(overlay\.normalizedBox\)[\s\S]*overlay\.x \/ safeVideoWidth/,
    "legacy overlay pixel fallbacks must be normalized by bbox authority, not the VideoPanel render path",
  );

  assert.match(
    videoPanel,
    /setRenderedVideoRect\(getTrueVideoContentRectForElement\(videoElement\)\)/,
    "VideoPanel resize/fullscreen updates must use the shared true video content rect",
  );

  assert.match(
    videoPanel,
    /clientPointToNormalizedVideoPoint\(\{[\s\S]*contentRect: renderedVideoRect/,
    "BBox drag coordinates must use the shared content-rect point projection",
  );

  assert.match(
    videoPanel,
    /projectNormalizedBoxToVideoContent\(\s*normalizedBox,\s*renderedVideoRect,\s*\)/,
    "overlay pixel measurements must come from the shared normalized-box projection",
  );

  assert.doesNotMatch(
    videoPanel,
    /function getRenderedVideoRect\(/,
    "VideoPanel must not keep a duplicate video content rectangle calculator",
  );

  assert.doesNotMatch(
    videoPanel,
    /function mergeGeometryKeyframes\(/,
    "manual geometry keyframe merging must be owned by bbox authority",
  );

  for (const helper of [
    "manualAnnotationBBoxFingerprint",
    "manualAnnotationTimeScopeKey",
    "calculateDraftBoxIoU",
    "calculateDraftBoxCenterDistance",
    "synthesizePersonBoxFromExpression",
    "geometryToNormalizedBox",
    "overlayBoxToNormalizedBox",
    "isSameSpaceBoxMatch",
    "analystManualAuthoritySuppressesObjectBox",
  ]) {
    assert.match(
      bboxAuthority,
      new RegExp(`export function ${helper}\\(`),
      `${helper} must be exported by bbox authority`,
    );
    assert.doesNotMatch(
      videoPanel,
      new RegExp(`function ${helper}\\(`),
      `${helper} must not be reimplemented inside VideoPanel`,
    );
  }

  assert.doesNotMatch(
    objPanel,
    /function normalizeObjectBox\(/,
    "Objects panel must use bbox authority object-box normalization instead of panel-local geometry conversion",
  );
});

test("bbox save paths install backend canonical corrections immediately", () => {
  assert.match(
    videoPanel,
    /const applySavedAnnotationCorrections = React\.useCallback/,
    "VideoPanel must have a canonical correction response installer",
  );

  assert.match(
    videoPanel,
    /const savedCorrections = await VideoService\.saveAnnotationCorrections\([\s\S]*?applySavedAnnotationCorrections\(savedCorrections\);/,
    "VideoPanel saves must immediately install returned backend corrections",
  );

  assert.match(
    objPanel,
    /const applySavedAnnotationCorrections = React\.useCallback/,
    "Objects panel must have a canonical correction response installer",
  );

  assert.match(
    objPanel,
    /const savedCorrections = await VideoService\.saveAnnotationCorrections\([\s\S]*?applySavedAnnotationCorrections\(savedCorrections\);/,
    "Objects panel saves must immediately install returned backend corrections",
  );

  assert.match(
    annotationCorrections,
    /export function requireSavedManualVisualAnnotation/,
    "manual visual saves must have a shared canonical-return validator",
  );

  assert.match(
    videoPanel,
    /requireSavedManualVisualAnnotation\([\s\S]*savedCorrections,[\s\S]*annotation\.id,[\s\S]*"BBox\/ROI indication"/,
    "VideoPanel BBox/ROI Save must verify the backend returned the saved annotation before clearing UI state",
  );

  assert.match(
    objPanel,
    /requireSavedManualVisualAnnotation\([\s\S]*savedCorrections,[\s\S]*annotation\.id,[\s\S]*"Objects BBox\/ROI indication"/,
    "Objects panel BBox/ROI Save must verify the backend returned the saved annotation before clearing UI state",
  );

  assert.match(
    videoPanel,
    /setNativeSaveMessage\(`Could not save BBox\/ROI indication: \$\{message\}`\)/,
    "VideoPanel BBox/ROI Save must report the exact canonical-save failure path",
  );

  assert.match(
    objPanel,
    /setObjectActionMessage\(`Could not save indication: \$\{message\}`\)/,
    "Objects panel BBox/ROI Save must report the exact canonical-save failure path",
  );

  assert.doesNotMatch(
    videoPanel,
    /await VideoService\.saveAnnotationCorrections\(videoId, nextCorrections\);\s*const refreshed = await VideoService\.refreshAnalysis/,
    "VideoPanel must not discard the canonical save response before refresh",
  );

  assert.doesNotMatch(
    objPanel,
    /await VideoService\.saveAnnotationCorrections\(videoId, nextCorrections\);\s*const refreshed = await VideoService\.refreshAnalysis/,
    "Objects panel must not discard the canonical save response before refresh",
  );
});

test("correction hydration cannot hold the write lock during source fingerprinting", () => {
  const route = readFileSync(
    new URL("../app/api/local-analysis/[analysisId]/download/[fileType]/route.ts", import.meta.url),
    "utf8",
  );
  const binding = route.indexOf(
    "context = await readCorrectionSourceBinding(analysisId, governedContext.project_id)",
  );
  const lock = route.indexOf("return await withCorrectionWriteLock(analysisId", binding);
  const correctionRead = route.indexOf("const corrections = await readRichestAnnotationCorrections", lock);
  assert.ok(binding >= 0 && lock > binding && correctionRead > lock,
    "source binding must resolve before the short correction snapshot lock");
});

test("Objects installs canonical BBox confirmations from the correction event payload", () => {
  assert.match(
    objPanel,
    /payload: string \| \{ analysisId: string; corrections\?: AnnotationCorrections \}/,
    "Objects correction listener must accept the canonical committed bundle",
  );
  assert.match(
    objPanel,
    /payload\.corrections[\s\S]*applySavedAnnotationCorrections\(payload\.corrections\)/,
    "Objects must project a Video BBox confirmation without waiting for full analysis hydration",
  );
  assert.match(
    objPanel,
    /confirmedObjectTrackIds[\s\S]*leftConfirmed[\s\S]*return leftConfirmed \? -1 : 1/,
    "Objects must keep an analyst-confirmed source track above the raw same-beat detector queue",
  );
  assert.match(
    objPanel,
    /Analyst confirmed · detector confidence/,
    "Objects must distinguish analyst authority from the model confidence of its source detection",
  );
  assert.match(
    objPanel,
    /metadata_correlation\?\.target_id[\s\S]*eventBus\.on\("videoEvidenceSelected", handler\)/,
    "Objects must select the exact source track chosen in Video rather than another detection on the same beat",
  );
});

test("a corrected BBox interval vetoes stale same-track identity projections", () => {
  assert.match(
    videoPanel,
    /manualIntervalExcludesCurrentTime[\s\S]*manualOverridesByObjectTrack[\s\S]*!manualOverrideActive/,
    "an out-of-interval manual correction must establish a hard projection boundary",
  );
  for (const downstream of [
    "narrativeAgentOverride",
    "masterSchemaMatureOverride",
    "matureProliferatedOverride",
    "reviewProliferatedCandidate",
    "backendProjection",
  ]) {
    const start = videoPanel.indexOf(`const ${downstream}`);
    assert.ok(start >= 0, `${downstream} resolver is missing`);
    assert.match(
      videoPanel.slice(start, start + 1800),
      /manualIntervalExcludesCurrentTime/,
      `${downstream} must not resurrect a user-corrected identity outside its interval`,
    );
  }
  assert.match(
    objPanel,
    /broadScopeOverrides[\s\S]*overlapping\.length > 0 \? overlapping : broadScopeOverrides[\s\S]*candidates\.length === 0[\s\S]*return undefined/,
    "Objects must not use an interval-scoped identity as a fallback outside its corrected time",
  );
});

test("associated analytical panels accept canonical correction event envelopes", () => {
  for (const panel of [objPanel, masterSchemaPanel, meaningPlotPanel, dataMaturationPanel]) {
    assert.match(
      panel,
      /typeof payload === "string" \? payload : payload(?:\?)?\.analysisId/,
      "associated panels must refresh for the canonical {analysisId, corrections} event",
    );
  }
});

test("BBox save suppresses duplicate in-flight commits for one overlay", () => {
  assert.match(
    videoPanel,
    /indicationSaveInFlightRef\.current\.has\(overlay\.key\)[\s\S]*Saving this BBox\/ROI confirmation/,
  );
  assert.match(
    videoPanel,
    /indicationSaveInFlightRef\.current\.add\(overlay\.key\)/,
  );
  assert.match(
    videoPanel,
    /indicationSaveInFlightRef\.current\.delete\(overlay\.key\)/,
  );
});

test("manual annotation panels use shared VAA1 video navigation helpers", () => {
  assert.match(
    videoNavigation,
    /export function openManualAnnotationInVideo/,
    "shared manual video navigation helper must exist",
  );

  assert.match(
    videoNavigation,
    /focusVideoPanel\?:\s*boolean/,
    "manual annotation sync must support updating video evidence without stealing panel focus",
  );

  assert.match(
    videoNavigation,
    /export function closeManualAnnotationInVideo/,
    "manual annotation editor close state must sync to the video bbox editor",
  );

  assert.match(
    videoPanel,
    /eventBus\.on\("videoIndicationEditClose"/,
    "VideoPanel must close the matching bbox editor when a linked annotation editor closes",
  );

  for (const source of [
    masterSchemaPanel,
    toolsPanel,
    ocrPanel,
    expressionPanel,
    speechPanel,
    objPanel,
  ]) {
    assert.match(
      source,
      /openManualAnnotationInVideo\(/,
      "manual annotation panels should use shared video navigation",
    );
  }

  assert.match(
    objPanel,
    /openObjectIndicationInVideo\(/,
    "object indication editing should use shared video navigation",
  );
});

test("detection and analysis panels use shared VAA1 video seek navigation", () => {
  assert.match(
    videoNavigation,
    /export function openVideoAtTime/,
    "shared video seek helper must exist",
  );

  for (const source of [
    ocrPanel,
    expressionPanel,
    speechPanel,
    toolsPanel,
    posAnalyzePanel,
    posMatrixPanel,
    quantAnalysisPanel,
    quantMatrixPanel,
    timeBankPanel,
  ]) {
    assert.match(
      source,
      /openVideoAtTime|openSharedVideoAtTime/,
      "detection and analysis panels should use shared video seek navigation",
    );
  }
});

test("Transcript panel text words remain linked to source video time", () => {
  assert.match(
    speechPanel,
    /const openTranscriptRowAtSourceTime = \(row: any\) => \{[\s\S]*!rowHasTimingAuthority\(row\)[\s\S]*const start = Number\(row\?\.start\);[\s\S]*Number\.isFinite\(start\)[\s\S]*openVideoAtTime\(videoId, start\);[\s\S]*\};/,
    "Transcript panel must centralize transcript row navigation through the shared video seek helper only after source timing is valid",
  );
  assert.match(
    speechPanel,
    /onClick=\{\(event\) => \{[\s\S]*event\.stopPropagation\(\);[\s\S]*openTranscriptRowAtSourceTime\(row\);[\s\S]*setSelectedWord\(cleanedWord\);/,
    "clicking visible transcript words must seek the source video before selecting text for correction",
  );
  assert.match(
    speechPanel,
    /onClick=\{\(\) => \{[\s\S]*openTranscriptRowAtSourceTime\(row\);[\s\S]*\}\}/,
    "clicking the transcript row must seek the same operational source time as the word text",
  );
});

test("Transcript panel surfaces degraded backend timing repair state", () => {
  assert.match(
    videoService,
    /function transcriptQualityForDisplay\([\s\S]*repairState\?\.quality_after \|\| repairState\?\.quality_before \|\| repairState\?\.quality/,
    "video service must fall back to backend transcript repair quality when the transcript artifact lacks embedded quality",
  );
  assert.match(
    videoService,
    /transcriptQuality: transcriptQualityForDisplay\(transcriptData, status\)/,
    "Transcript panel metadata must receive the authoritative display quality from transcript or repair state",
  );
});

test("Audio prosody follows corrected transcript operational clock without double-shifting repaired timing", () => {
  assert.match(
    videoService,
    /function shouldApplyTranscriptClockOffset\(transcript: TranscriptSegment\[\]\): boolean \{[\s\S]*return !transcript\.some\(segmentHasRepairedTimingAuthority\)/,
    "frontend must skip the legacy global offset when transcript rows already carry repaired timing authority",
  );
  assert.match(
    videoService,
    /function segmentHasRepairedTimingAuthority\(segment: TranscriptSegment\): boolean \{[\s\S]*authority === "original_whisper_timecode"[\s\S]*status === "original_whisper_timecode"/,
    "only original Whisper or manual transcript rows must be treated as already clock-corrected",
  );
  assert.match(
    videoService,
    /function segmentHasRepairedTimingAuthority\(segment: TranscriptSegment\): boolean \{[\s\S]*"inherited_after_vad_anchor"[\s\S]*return false;[\s\S]*authority === "original_whisper_timecode"/,
    "inherited VAD projection rows must be denied before Whisper/manual rows are accepted as source timing authority",
  );
  assert.match(
    videoService,
    /function applyTranscriptClockOffsetToAudioProsody\([\s\S]*transcript: TranscriptSegment\[\] = \[\][\s\S]*if \(!shouldApplyTranscriptClockOffset\(transcript\)\) \{[\s\S]*return cues/,
    "audio prosody cues must not be shifted again when regenerated from repaired transcript timing",
  );
  assert.match(
    videoService,
    /const correctedAudioProsody =[\s\S]*applyTranscriptClockOffsetToAudioProsody\([\s\S]*audioProsodyData\.value,[\s\S]*corrections,[\s\S]*correctedTranscript/,
    "loaded analysis data must pass transcript timing authority into audio prosody normalization",
  );
  assert.match(
    videoService,
    /transcriptTimingRepairCacheKey\(status\)[\s\S]*cached\.transcriptTimingRepairKey[\s\S]*transcriptTimingRepairKey: timingRepairCacheKey/,
    "analysis cache must invalidate when backend transcript timing repair state changes",
  );
  assert.match(
    videoService,
    /rawTranscriptPayloadLooksLikeScaffold[\s\S]*index \* 2[\s\S]*Authoritative local transcript fallback failed/,
    "transcript loading must reject a successful stale 0,2,4,6 scaffold payload and try the authoritative local artifact",
  );
  assert.match(
    localAnalysisDownloadRoute,
    /authoritativeTranscriptPath[\s\S]*transcriptPayloadHasTimingAuthority[\s\S]*fileType === "transcript"/,
    "local transcript download route must also prefer authoritative repaired timing over stale scaffold artifacts",
  );
  assert.match(
    speechPanel,
    /transcriptRowsLookLikeScaffold[\s\S]*loadAuthoritativeTranscriptRows[\s\S]*rejected scaffold transcript rows; surfaced original Whisper timecode artifact/,
    "Transcript panel must replace stale scaffold rows with the authoritative Whisper transcript before rendering",
  );
  assert.match(
    speechPanel,
    /transcriptSourceBlocked[\s\S]*recovered transcript text spans are displayed[\s\S]*scaffold timestamps are quarantined/,
    "Transcript panel must not render spoken scaffold rows if a stale source still reaches the component",
  );
});

test("linked evidence authority is centralized before panel navigation", () => {
  assert.match(
    evidenceAuthority,
    /export type ResolvedEvidenceItem = \{/,
    "panel-facing evidence must have one resolved contract",
  );

  assert.match(
    evidenceAuthority,
    /export type EvidenceNavigationState = \{/,
    "active evidence navigation must be represented as shared state",
  );

  assert.match(
    evidenceAuthority,
    /export const EVIDENCE_AUTHORITY_ORDER[\s\S]*raw_detection:\s*10,[\s\S]*grouped_detection:\s*20,[\s\S]*manual_annotation:\s*30,[\s\S]*manual_correction:\s*40,/,
    "manual correction must outrank manual annotation, grouped detection, and raw detection",
  );

  assert.match(
    evidenceAuthority,
    /export function resolveManualVisualEvidence/,
    "manual annotations and corrections must resolve through the evidence authority layer",
  );

  assert.match(
    evidenceAuthority,
    /export function resolveDetectedObjectEvidence/,
    "raw and grouped detections must resolve through the evidence authority layer",
  );

  assert.match(
    evidenceAuthority,
    /export function resolveAuthoritativeEvidence/,
    "panels must be able to request the authoritative evidence candidate instead of rebuilding authority locally",
  );

  assert.match(
    evidenceAuthority,
    /metadata_correlation[\s\S]*\?\s*"manual_correction"[\s\S]*:\s*"manual_annotation"/,
    "manual annotations linked to source evidence must be treated as manual corrections",
  );
});

test("video bbox labels consume Master Schema maturity before raw detector labels", () => {
  assert.match(
    videoService,
    /vaa1_annotation_master_schema\?: unknown;/,
    "analysis status must expose the Master Schema artifact to the frontend service",
  );

  assert.match(
    videoService,
    /masterSchemaScopedRecords\([\s\S]*masterSchemaObjectRecords\(masterSchema\)[\s\S]*masterSchema[\s\S]*analysisId/,
    "resolved evidence must include analysis-scoped Master Schema object and track records",
  );

  assert.match(
    videoPanel,
    /function buildMatureObjectOverlayLookup/,
    "VideoPanel must build a mature object lookup from resolved Master Schema evidence",
  );

  assert.match(
    videoPanel,
    /masterSchemaMatureOverride[\s\S]*matureProliferatedOverride/,
    "BBox overlays must consult Master Schema mature labels before proliferation/raw fallbacks",
  );

  assert.match(
    videoPanel,
    /master_schema_mature_label/,
    "BBox source items must carry the chosen Master Schema label for traceback",
  );

  assert.match(
    videoPanel,
    /masterSchemaRecordHasFiniteTimeAnchor/,
    "Master Schema overlay labels must require a finite source time anchor before painting onto video frames",
  );

  assert.match(
    videoPanel,
    /currentTime < Math\.min\(start, end\)[\s\S]*currentTime > Math\.max\(start, end\)/,
    "Master Schema overlay labels must deactivate exactly outside their allotted start/end interval",
  );

  assert.match(
    videoPanel,
    /buildManualTrackMatureAuthority\([\s\S]*allManualVisualAnnotations,[\s\S]*currentTime,[\s\S]*\)/,
    "manual track authority must be resolved at the current video time, not across the whole raw track",
  );

  assert.match(
    videoPanel,
    /const manualTrackAuthority = \(\(\) => \{[\s\S]*manualTrackMatureAuthority\.get\(trackId\)[\s\S]*resolveManualGeometryAtTime\(sourceItem, currentTime\)[\s\S]*isSameSpaceBoxMatch\(objectNormalizedBox, authorityBox\)/,
    "manual track authority must prove the same local bbox occurrence, so one track id cannot eat unrelated detections in the same dialogue or scene",
  );

  assert.match(
    videoPanel,
    /manualAnnotationTimeScopeKey/,
    "object-backed bbox annotation ids must include the analyst-confirmed time interval",
  );

  assert.match(
    videoPanel,
    /manualAnnotationBBoxFingerprint/,
    "object-backed bbox annotation ids must include a bbox fingerprint so new scene confirmations do not overwrite previous scene agents",
  );

  assert.match(
    bboxAuthority,
    /metadata_correlation\?\.apply_scope[\s\S]*track_family[\s\S]*narrative_agent_family/,
    "manual object target authority must only become track-wide when the analyst explicitly chooses a wide apply scope",
  );

  assert.match(
    bboxAuthority,
    /export function manualObjectMatureAuthorityTargetId\([\s\S]*!\[[\s\S]*track_family[\s\S]*narrative_agent_family[\s\S]*current_continuity_segment[\s\S]*current_scene[\s\S]*\.includes\(scope\)[\s\S]*return null/,
    "mature track authority must reject empty or this-interval-only scope so track ids cannot imperialise future identities",
  );

  assert.match(
    bboxAuthority,
    /const targetId = manualObjectMatureAuthorityTargetId\(item\)/,
    "manual track mature authority must use the explicit broad-scope target resolver, not the general geometry target id",
  );

  assert.match(
    bboxAuthority,
    /export function manualObjectCorrectionTargetId/,
    "interval-scoped object corrections must still resolve their target track without becoming track-wide authority",
  );

  assert.match(
    videoPanel,
    /const targetId = manualObjectCorrectionTargetId\(item\)/,
    "Video BBox overlays must apply this-interval object corrections to the matching raw track",
  );

  assert.match(
    bboxAuthority,
    /export function analystManualAuthoritySuppressesObjectBox/,
    "analyst manual BBox authority must have an explicit suppression boundary for raw object overlays",
  );

  assert.match(
    videoPanel,
    /item\.sourceType === "manual_visual" && overlayToggles\.manual[\s\S]*return;/,
    "manual visual annotations must not re-enter the video surface as object detections while manual overlays are active",
  );

  assert.match(
    videoPanel,
    /const analystManualAuthorityActive =[\s\S]*activeManualSpatialOverrides\.some[\s\S]*analystManualAuthoritySuppressesObjectBox[\s\S]*if \(analystManualAuthorityActive && overlayToggles\.manual\) \{[\s\S]*return;/,
    "raw object overlays must become traceback-only when an analyst correction governs the same visual space",
  );

  assert.match(
    videoPanel,
    /manualObjectCorrectionTargetId\(overlay\.sourceItem as ManualVisualAnnotation\)/,
    "editing an existing manual object correction must preserve its object target id",
  );

  assert.match(
    videoPanel,
    /buildManualBBoxRoiAnnotation\(\{[\s\S]*annotationId,[\s\S]*existingManual,/,
    "saving a revised interval-scoped object correction must update the existing manual annotation instead of creating duplicate track corrections",
  );

  assert.match(
    videoService,
    /rule\.target_track_id !== undefined[\s\S]*Number\(rule\.target_track_id\) !== Number\(context\.trackId\)[\s\S]*return false;/,
    "scoped object correction rules must not return on track id before checking their time window",
  );
});

test("manual OBJ corrections outrank stale narrative-agent labels on object bboxes", () => {
  assert.match(
    videoPanel,
    /function isObjectManualOverride/,
    "Video overlays must identify active OBJ manual corrections",
  );

  assert.match(
    videoPanel,
    /if \(objectManualOverrideActive \|\| localOverride\) \{\s*return undefined;\s*\}/,
    "active OBJ corrections must suppress stale narrative-agent recognition for the same bbox",
  );

  assert.match(
    videoPanel,
    /const objectOverlayLabel =[\s\S]*localOverlayLabel \|\|[\s\S]*manualOverrideOverlayLabel \|\|[\s\S]*manualTrackOverlayLabel \|\|[\s\S]*narrativeAgentOverlayLabel/,
    "manual object labels must render before narrative-agent labels in bbox headers",
  );

  assert.match(
    videoPanel,
    /function chooseLatestManualCorrection[\s\S]*manualAnnotationUpdatedAt\(right\)[\s\S]*manualAnnotationUpdatedAt\(left\)/,
    "Video overlays must choose the latest visible manual correction when duplicate object corrections exist",
  );

  assert.match(
    videoPanel,
    /const activeTrackManual = chooseLatestManualCorrection\([\s\S]*trackMatches,[\s\S]*currentTime,[\s\S]*isManualAnnotationVisibleInSelectedWorkspace/,
    "Object overlays must not pick the first stale manual correction for a corrected track",
  );

  assert.match(
    videoPanel,
    /const resolvedNormalizedBox =[\s\S]*resolveManualGeometryAtTime\(manualOverride, currentTime\)[\s\S]*: objectNormalizedBox/,
    "object overlays governed by manual corrections must keep normalized analyst geometry through projection",
  );

  assert.match(
    videoPanel,
    /normalizedBox: resolvedNormalizedBox[\s\S]*normalizeDraftBox\(resolvedNormalizedBox\)/,
    "object overlays must not lose normalized coordinates when displayed in the Video Panel",
  );

  assert.match(
    videoPanel,
    /const authoritativeObjectManualIds = new Set<string>\(\)[\s\S]*manualOverlaySource = manualVisualAnnotations\.filter/,
    "Manual overlay rendering must suppress stale duplicate manual corrections for the same object target",
  );

  assert.match(
    videoPanel,
    /displayLabel:\s*manualOverrideOverlayLabel \|\| unresolvedOverlayLabel/,
    "active manual object overrides must surface their label in sourceItem displayLabel",
  );

  assert.match(
    objPanel,
    /const manualOverride = getManualOverrideForObject\(obj\)/,
    "Objects panel rows must use the selected authoritative manual override, not the raw override array",
  );

  assert.match(
    objPanel,
    /buildManualBBoxRoiAnnotation\(\{[\s\S]*analysisId:\s*videoId,[\s\S]*annotationId,[\s\S]*box:\s*governedBox/,
    "Objects panel BBox saves must delegate governed manual geometry to the shared authority builder",
  );

  assert.match(
    bboxAuthority,
    /export function buildManualBBoxRoiAnnotation[\s\S]*geometry_keyframes:\s*geometryKeyframes/,
    "Shared BBox/ROI authority builder must persist manual geometry keyframes as authority",
  );

  assert.match(
    bboxAuthority,
    /coordinates:\s*governedBox,[\s\S]*bbox_roi_governance_schema:\s*"vaa1\.bbox_roi_governance\.v1"/,
    "Shared BBox/ROI authority builder must persist governed geometry and schema metadata",
  );

  assert.match(
    bboxAuthority,
    /manual_confirmation_event:[\s\S]*authority_level: "manual_correction"/,
    "Shared BBox/ROI authority builder must persist manual correction confirmation metadata",
  );

  assert.match(
    objPanel,
    /resolveObjectDraftWithTimeInputs/,
    "Objects panel BBox Save must resolve visible typed In/Out drafts before persisting",
  );
});

test("saving bbox annotations closes the editor and clears selected workspace state", () => {
  assert.match(
    videoPanel,
    /setNativeAnnotationMode\(false\);[\s\S]*setSelectedWorkspaceAnnotationId\(null\);[\s\S]*setSelectedOverlayKey\(null\);[\s\S]*setSelectedOverlaySnapshot\(null\);/,
    "saving a newly drawn native bbox must close the bbox editor instead of reselecting it",
  );

  assert.match(
    videoPanel,
    /closeSelectedOverlayEditor\(overlay\.key\);[\s\S]*clearOverlayEditingWorkspace\(\[overlay\.key, `manual-\$\{annotation\.id\}`\]\);[\s\S]*setSelectedWorkspaceAnnotationId\(null\);[\s\S]*setSelectedOverlayKey\(null\);[\s\S]*setSelectedOverlaySnapshot\(null\);/,
    "saving an edited bbox indication must clear selected workspace state so stale anchors cannot remain active",
  );
});

test("video bbox labels keep mature narrative-agent identity above plot cues", () => {
  assert.match(
    videoPanel,
    /function buildMatureSubjectOverlayLookup/,
    "VideoPanel must build a target-bound subject lookup from resolved Master Schema evidence",
  );

  assert.match(
    videoPanel,
    /narrativeAgentOverride[\s\S]*localOverride[\s\S]*masterSchemaMatureOverride[\s\S]*matureProliferatedOverride/,
    "BBox overlays must prioritize Narrative Agent Recognition before object labels, plot proliferation, or raw labels",
  );

  assert.match(
    videoPanel,
    /roleLabelForNarrativeAgent/,
    "BBox subject labels must be able to append mature character-role metadata such as The Protagonist",
  );

  assert.match(
    videoPanel,
    /hasNarrativeAgentRecognition[\s\S]*\?\s*""[\s\S]*identityLabel/,
    "second-order Identification/Role cues must not replace a confirmed narrative-agent bbox label",
  );

  assert.match(
    videoPanel,
    /narrative_agent_recognition/,
    "BBox source items must carry narrative-agent provenance for traceback",
  );
});

test("Master Schema surfaces the user-confirmed anchor confirmation program", () => {
  assert.match(
    videoService,
    /export interface MasterSchemaMaturityAudit/,
    "frontend analysis data must type the Master Schema maturity audit",
  );

  assert.match(
    videoService,
    /masterSchemaMaturityAudit:\s*masterSchemaMaturityAudit\(/,
    "video service must expose the audit on panel-facing analysis metadata",
  );

  assert.match(
    masterSchemaPanel,
    /function ConfirmationProgramStrip/,
    "Master Schema panel must render the confirmation program strip",
  );

  assert.match(
    masterSchemaPanel,
    /Analyst Confirmations/,
    "Master Schema panel must name user-confirmed evidence in analyst-facing language",
  );

  assert.match(
    masterSchemaPanel,
    /Concise Pattern Confirmations/,
    "Master Schema panel must surface concise program-wide confirmation families",
  );
});

test("Master Schema is the mature subject source for narrative agents", () => {
  assert.match(
    videoService,
    /masterSchemaNarrativeAgentRecords/,
    "frontend service must resolve Master Schema narrative-agent and character-role records",
  );

  assert.match(
    videoService,
    /narrative_agent_profile_annotations/,
    "Master Schema narrative-agent profiles must be promoted into resolved evidence",
  );

  assert.match(
    videoService,
    /character_role_annotations/,
    "Master Schema character-role metadata must be promoted into resolved evidence",
  );

  assert.match(
    videoService,
    /manualAnnotationNarrativeAgentRecords/,
    "manual Identification/Role annotations must be promoted into the resolved subject authority stream",
  );

  assert.match(
    videoService,
    /hasManualSubjectAffirmation/,
    "manual identity or role affirmations must surface as subjects even when stored under another annotation category",
  );

  assert.match(
    videoService,
    /master_schema\.review_layer\.manual_subject_annotation/,
    "manual subject indications must keep Master Schema review-layer provenance",
  );

  assert.match(
    videoService,
    /manualTargetId[\s\S]*timestamp_seconds[\s\S]*targetId:\s*manualTargetId \|\| item\.id/,
    "manual subject promotion must preserve target/time-bound James Bond indications instead of deduping only by character name",
  );

  assert.match(
    masterSchemaPanel,
    /Known Character Profiles/,
    "Master Schema panel must visibly surface governed character profiles",
  );

  assert.match(
    meaningPlotPanel,
    /masterSchemaNarrativeAgentProfiles/,
    "Meaning / Plot must read Narrative Agent Profiles from Master Schema first",
  );

  assert.match(
    meaningPlotPanel,
    /narrativeAgentProfiles\.length\s*\?\s*\[\]/,
    "Meaning / Plot must suppress unknown participant fallback when governed profiles exist",
  );

  assert.match(
    meaningPlotPanel,
    /isUnknownAgentLabel/,
    "Meaning / Plot must reject unknown participant labels before building character governance rows",
  );

  assert.match(
    meaningPlotPanel,
    /sceneCardProfiles/,
    "Meaning / Plot must include Scene Card subjects after Master Schema and Source Media metadata",
  );
});

test("Meaning Plot keeps confirmation families anchor-aware", () => {
  assert.match(
    meaningPlotPanel,
    /function MeaningPlotConfirmationStrip/,
    "Meaning / Plot must expose a confirmation strip for mature meaning proliferation",
  );

  assert.match(
    meaningPlotPanel,
    /Anchor-Aware Meaning Confirmation/,
    "Meaning / Plot must name anchor-aware confirmation in the UI",
  );

  assert.match(
    meaningPlotPanel,
    /narrative_structure_meaning_plot_confirmation/,
    "Meaning / Plot must surface the narrative structure confirmation family",
  );

  assert.match(
    meaningPlotPanel,
    /mise_en_scene_level_understanding/,
    "Meaning / Plot must surface the mise-en-scene understanding confirmation family",
  );
});

test("Meaning Plot character paths keep dramatic archetypes electable", () => {
  assert.match(
    meaningPlotPanel,
    /const DRAMATIC_ARCHETYPE_LENSES/,
    "Meaning / Plot must define dramatic archetype lenses for Character Paths",
  );

  assert.match(
    meaningPlotPanel,
    /Dramatic Archetype Readings/,
    "Character Paths must visibly surface dramatic archetype readings",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-plot-section-jumps="true"/,
    "Character Paths must expose in-panel jumps so lower archetype readings remain reachable",
  );

  assert.match(
    meaningPlotPanel,
    /scrollCharacterPathSection\(dramaticArchetypeReadingsRef\)[\s\S]*Dramatic archetypes/,
    "Dramatic archetype readings must be directly navigable from the Character Paths header",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-plot-dramatic-archetypes="true"/,
    "Dramatic archetype readings must expose a stable scroll target",
  );

  assert.match(
    meaningPlotPanel,
    /panelType:\s*"ManualIdentification"/,
    "Meaning / Plot Character Paths must bridge back to the Narrative Agent panel",
  );

  assert.match(
    meaningPlotPanel,
    /Cross-tradition interpretive lenses; not fixed Narrative Agent labels/,
    "archetypes must remain electable readings rather than imposed Narrative Agent definitions",
  );

  assert.match(
    meaningPlotPanel,
    /Performed agency/,
    "dramatic archetype copy should use agency language instead of identity-first language",
  );

  assert.match(
    meaningPlotPanel,
    /tradition:\s*"Proppian"/,
    "dramatic archetypes must include non-Shakespearean traditions",
  );

  assert.match(
    meaningPlotPanel,
    /tradition:\s*"Jungian \/ Mythic"/,
    "dramatic archetypes must include symbolic/mythic readings",
  );

  assert.match(
    meaningPlotPanel,
    /sortParticipantGroupsByArchetype/,
    "selecting an archetype lens must change participant ranking in the analyzed context",
  );

  assert.match(
    meaningPlotPanel,
    /strongest:/,
    "selected archetype lenses must surface contextual insight, not only buttons",
  );

  assert.match(
    meaningPlotPanel,
    /participantTopArchetypes/,
    "participant rows should show archetype signal companions",
  );

  assert.match(
    meaningPlotPanel,
    /buildParticipantGroupsWithMetadataProfiles/,
    "Character Paths must seed the character list from media metadata Narrative Agent Profiles",
  );

  assert.match(
    meaningPlotPanel,
    /Metadata-seeded Narrative Agent Profile/,
    "metadata-seeded agents must remain visible before detected cues surface",
  );

  assert.match(
    meaningPlotPanel,
    /narrativeLensReadingsFromAnalysis/,
    "Meaning / Plot must consume governed narrative lens reading artifacts, not only local second-order terms",
  );

  assert.match(
    meaningPlotPanel,
    /characterPathReadingsFromAnalysis/,
    "Character Paths must consume governed character path reading artifacts",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-character-path-reading-artifact="true"/,
    "Character Paths must expose a stable governed artifact surface",
  );

  assert.match(
    meaningPlotPanel,
    /scenePresenceReadings/,
    "scene-presence indicators must stay navigable from governed character path readings",
  );

  assert.match(
    meaningPlotPanel,
    /INTERPRETIVE_READING_UI_CONFIG/,
    "Meaning / Plot must keep interpretive lens visibility configurable before manual polishing",
  );

  assert.match(
    meaningPlotPanel,
    /readingCanSurface/,
    "Meaning / Plot must gate readings by maturity before surfacing interpretive prose",
  );
});

test("Narrative Agent panel owns Character Paths home", () => {
  assert.match(
    masterSchemaPanel,
    /function NarrativeAgentCharacterPathsHome/,
    "Narrative Agent panel must define the Character Paths home",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-character-paths="true"/,
    "Narrative Agent Character Paths must expose a stable surface",
  );

  assert.match(
    masterSchemaPanel,
    /Start with one character, then inspect what Datascene knows, what is missing, and what should be confirmed next/,
    "Character Paths must be described as a character-first Narrative Agent workspace",
  );

  assert.match(
    masterSchemaPanel,
    /Open plot map/,
    "Narrative Agent panel must keep Meaning / Plot available as an optional map action",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-review-compass="true"/,
    "Narrative Agent panel must expose a stable review compass for usability",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-single-profile-selector="true"/,
    "Narrative Agent panel must expose a single-profile selector instead of dumping all agents at once",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-profile-dropdown="true"/,
    "Narrative Agent panel must use a dropdown to select one canonical agent profile",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-graph-context-menu="true"[\s\S]*Open annotation sheet[\s\S]*Jump to source[\s\S]*Open traceback/,
    "Narrative Agent graph must reuse the Meaning Network right-click navigation grammar",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-graph-edge-context-menu="true"/,
    "Narrative Agent graph edges must expose the same context navigation as nodes",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-graph-annotation-sheet="true"[\s\S]*Narrative Agent annotation sheet \/ \{graphAnnotationSheet\.kind\}/,
    "Narrative Agent graph nodes and edges must open a dedicated annotation sheet",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-statskit-significance-relevance-surface="true"/,
    "Narrative Agent panel must surface StatsKit, SignificanceKit, and RelevanceRadar for the selected character",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-statskit-source-signals="true"/,
    "StatsKit surface must expose concrete source, manual, sample, and graph signals instead of a decorative shell",
  );

  assert.match(
    masterSchemaPanel,
    /Source handles[\s\S]*Manual anchors[\s\S]*Samples[\s\S]*Graph support/,
    "StatsKit source signals must name the concrete evidence counts used by the surface",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-relevance-radar-dimensions="true"/,
    "RelevanceRadar must expose traceable relevance dimensions for the selected character",
  );

  assert.match(
    masterSchemaPanel,
    /task_fit[\s\S]*source_strength[\s\S]*comparative_value[\s\S]*interpretive_value/,
    "RelevanceRadar dimensions must include task, source, comparison, and interpretation scores",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-significancekit-claims="true"/,
    "SignificanceKit must expose a character significance claim surface",
  );
  assert.match(
    masterSchemaPanel,
    /Macro[\s\S]*Meso[\s\S]*Micro/,
    "SignificanceKit must expose macro, meso, and micro character significance claims",
  );

  assert.match(
    layoutHost,
    /import StatsKitPanel from "\.\/panels\/StatsKitPanel"/,
    "StatsKit must be imported as a first-class panel",
  );

  assert.match(
    layoutHost,
    /StatsKit:\s*"StatsKit"/,
    "StatsKit must have a panel title in LayoutHost",
  );

  assert.match(
    layoutHost,
    /registerComponentFactoryFunction\(\s*"StatsKit"/,
    "StatsKit must be registered as an openable GoldenLayout panel",
  );

  assert.match(
    layoutHost,
    /import AdminObservabilityPanel from "\.\/panels\/AdminObservabilityPanel"/,
    "Admin Observability must be imported as the under-the-hood developer leaf",
  );

  assert.match(
    layoutHost,
    /AdminObservability:\s*"Admin \/ Observability"[\s\S]*registerComponentFactoryFunction\(\s*"AdminObservability"/,
    "Admin Observability must be registered as an openable GoldenLayout panel",
  );

  assert.match(
    toolsPanel,
    /data-vaa1-open-statskit-panel="true"/,
    "Tools panel must expose a program-level StatsKit entry point",
  );

  assert.match(
    toolsPanel,
    /data-vaa1-open-admin-observability="true"[\s\S]*openPanel\("AdminObservability"/,
    "Tools panel must expose the under-the-hood Admin Observability entry point",
  );

  assert.match(
    menuBar,
    /label:\s*"StatsKit"[\s\S]*openSourceLinkedPanel\("StatsKit"\)/,
    "Upper menu must expose StatsKit as a first-class source-linked panel",
  );

  assert.match(
    menuBar,
    /label:\s*"Admin \/ Observability"[\s\S]*openSourceLinkedPanel\("AdminObservability"\)/,
    "Upper menu must expose Admin Observability as a developer-facing leaf",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-statskit-panel="true"/,
    "StatsKit panel must expose a stable program-level surface",
  );

  assert.match(
    adminObservabilityPanel,
    /data-vaa1-admin-observability-panel="true"[\s\S]*data-vaa1-admin-observability-navigation-contract="true"/,
    "Admin Observability panel must expose a stable under-the-hood navigation surface",
  );

  assert.match(
    adminObservabilityPanel,
    /data-vaa1-admin-performance-observability-contract="true"[\s\S]*data-vaa1-admin-maturation-economics-contract="true"/,
    "Admin Observability must pair performance observability with data maturation economics",
  );

  assert.match(
    statsKitPanel,
    /getSourceMediaMetadata[\s\S]*runStatsKit/,
    "StatsKit panel must load real source metadata and call the backend StatsKit route",
  );

  assert.match(
    statsKitPanel,
    /VideoService\.getAnalysis[\s\S]*buildMasterSchemaStatsAudit/,
    "StatsKit must load full analysis data and derive category counts through the Master Schema audit",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-statskit-master-schema-category-audit="true"/,
    "StatsKit must expose which listed categories were found in Master Schema, entity registry, or raw substrate",
  );

  assert.match(
    statsKitPanel,
    /rawDetectedObjects\[class_name=person\][\s\S]*auditById\.get\("persons"\)/,
    "StatsKit person counts must audit raw person detections instead of reporting zero when detections exist",
  );

  assert.match(
    statsKitPanel,
    /Scene Cards and scene intervals are excluded:[\s\S]*mise_en_scene_scene_cards\.scene_cards/,
    "StatsKit must keep governed Scene Cards separate from measured camera-shot counts",
  );

  assert.match(
    statsKitPanel,
    /Taxonomy \/ Attribute readiness[\s\S]*EMPIRICAL_TAXONOMY_ATTRIBUTES\.map/,
    "StatsKit must expose the complete empirical taxonomy instead of a hand-selected measured subset",
  );

  assert.match(
    statsKitPanel,
    /\["Aristotle", "aristotelian"\][\s\S]*\["Booker", "bookerian"\][\s\S]*\["Campbell", "campbellian"\][\s\S]*\["Freytag", "freytagian"\][\s\S]*\["Frye", "fryean"\]/,
    "StatsKit must expose plot-lens reading counts as explicit statistics",
  );

  assert.match(
    statsKitPanel,
    /Performed agency \/ Shakespearean[\s\S]*Narrative function \/ Proppian[\s\S]*Symbolic shadow \/ Jungian \/ Mythic[\s\S]*Actant relation \/ Greimasian[\s\S]*Motive scene \/ Burkean \/ Dramatistic/,
    "StatsKit must expose framework-explicit character and agency statistics without fabricating absent readings",
  );

  assert.match(
    statsKitPanel,
    /Source annotations[\s\S]*userAnnotationValueCount\(metadata\)[\s\S]*POS tagged tokens[\s\S]*Quant tokens/,
    "StatsKit must keep analyst-authored source annotations and POS/Quant layers visible",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-statskit-inline-evidence="true"[\s\S]*publishSourceTime/,
    "StatsKit row inspection must stay inline and seek timed evidence on the existing video surface",
  );

  assert.match(
    statsKitPanel,
    /eventBus\.getLast<unknown>\("videoIdChanged"\)[\s\S]*data-vaa1-statskit-close-inline-evidence="true"/,
    "StatsKit must recover the current analysis when a restored panel mounts and let inline evidence close independently",
  );

  assert.match(
    statsKitPanel,
    /INLINE_EVIDENCE_PAGE_SIZE = 12[\s\S]*data-vaa1-statskit-inline-evidence-pagination="true"[\s\S]*Previous[\s\S]*Next/,
    "Dense inline evidence must provide local previous/next pagination instead of truncating after twelve records",
  );

  assert.match(
    statsKitPanel,
    /speechDurationSeconds[\s\S]*median\(timedTranscriptDurations\(analysisData\)\)/,
    "StatsKit must compute speech duration and median speaking turn from timed transcript intervals when available",
  );

  assert.match(
    statsKitPanel,
    /variance\(speakingTempoValues\(analysisData\)\)[\s\S]*variance\(expressionToneValues\(analysisData\)\)[\s\S]*variance\(motionIntensityValues\(analysisData\)\)/,
    "StatsKit must compute variance from existing tempo, expression, and motion time series instead of leaving all Level I variation rows empty",
  );

  assert.match(
    statsKitPanel,
    /stdDev\(speakerDurationValues\(analysisData\)\)[\s\S]*stdDev\(shotDurationValues\(analysisData\)\)[\s\S]*stdDev\(motionIntensityValues\(analysisData\)\)/,
    "StatsKit must compute standard deviation from existing speaker, shot/scene, and motion distributions",
  );

  assert.match(
    statsKitPanel,
    /audioProsody\.sound_environment\[music\/song\/score\][\s\S]*spatialToneScan zone tone\/brightness\/saturation/,
    "StatsKit color and music rows must inspect existing spatial tone and audio environment layers before claiming zero",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-statskit-source-layer-delivery-plan="true"/,
    "StatsKit must expose the required source-layer delivery plan, not only missing-data symptoms",
  );

  assert.match(
    statsKitPanel,
    /True shot-boundary intervals[\s\S]*Audio event intervals: speech \/ silence \/ noise \/ music[\s\S]*Music and sound classifier output over time[\s\S]*Color \/ brightness \/ contrast frame-window extraction[\s\S]*Speaker-linked diarization turns/,
    "StatsKit delivery plan must name the true shot, audio event, sound/music, color, and speaker-linked diarization layers",
  );

  assert.match(
    statsKitPanel,
    /shot duration distributions[\s\S]*speech\/silence\/noise\/music ratios[\s\S]*music intensity x expression[\s\S]*brightness distributions[\s\S]*speaker dominance/,
    "StatsKit delivery plan must connect missing layers to StatsKit, SignificanceKit, and RelevanceRadar outputs",
  );

  assert.match(
    statsKitPanel,
    /buildSignificanceRelevanceSchemaBundle[\s\S]*StatsKit[\s\S]*SignificanceKit[\s\S]*RelevanceRadar/,
    "StatsKit panel must build the actual SignificanceKit and RelevanceRadar JSON contract objects",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-statskit-selectable-row="true"/,
    "StatsKit workbench rows must be selectable visualization subjects",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-statskit-workbench-table-uses-panel-height="true"/,
    "StatsKit workbench table must use the visible panel height instead of an artificially short inner scroll area",
  );

  assert.match(
    audioPanel,
    /data-vaa1-panel="audio-workbench"[\s\S]*data-vaa1-audio-section="speech-activity"[\s\S]*data-vaa1-audio-section="prosody"[\s\S]*data-vaa1-audio-section="music-sound"[\s\S]*data-vaa1-audio-section="lyrics"[\s\S]*data-vaa1-audio-section="foley-sampling"[\s\S]*data-vaa1-audio-section="recognition-governance"/,
    "Audio panel must be a multi-section workbench for speech, prosody, music, lyrics, foley sampling, and recognition governance",
  );
  assert.match(
    audioPanel,
    /data-vaa1-audio-section="governed-sound-intervals"[\s\S]*Source time|Governed music, noise, and silence intervals[\s\S]*Open source[\s\S]*Rows \{governedEventPage \* GOVERNED_AUDIO_PAGE_SIZE \+ 1\}[\s\S]*Previous[\s\S]*Next/,
    "music, noise, and silence evidence must use complete pageable governed rows with source navigation",
  );
  assert.doesNotMatch(
    audioPanel,
    /data-vaa1-audio-section="speaker-linked-diarization"|Speaker cluster|cluster only · (?:identity|Narrative Agent) unconfirmed/,
    "technical diarization labels must not survive as analyst-facing analytical categories",
  );

  assert.match(
    audioPanel,
    /publishSourceTime\(context\?\.analysisId[\s\S]*jumpTo\(event\.start, \{ analysisId[\s\S]*jumpTo\(cue\.start, \{ analysisId/,
    "Audio workbench rows must navigate the source video through the shared timeline event",
  );

  assert.match(
    audioPanel,
    /audioEventsFromStatus[\s\S]*audio_prosody[\s\S]*music_lyrics_analysis[\s\S]*audio_sample_clouds/,
    "Audio workbench must surface event intervals, prosody, music/lyrics, and audio recognition sample layers",
  );

  assert.match(
    audioPanel,
    /sampleCloudRowsFromStatus[\s\S]*audio_sample_clouds[\s\S]*license-free transcript only[\s\S]*data-vaa1-audio-source-media-link="true"/,
    "Audio workbench must expose source media traceability and sample-cloud fallbacks instead of mute empty sections",
  );

  assert.match(
    audioPanel,
    /VideoService\.getAnalysis[\s\S]*transcriptRowsFromAnalysisData[\s\S]*transcriptTimingAudit[\s\S]*data-vaa1-audio-waveform-strip="true"/,
    "Audio workbench must pull transcript rows, audit timing maturity, and expose an energy/waveform strip",
  );

  assert.match(
    audioPanel,
    /audioEventsFromMatureTranscript[\s\S]*global anchor only[\s\S]*per-line sync needed[\s\S]*technical speech segmentation only[\s\S]*alignSampleRowsToTranscript[\s\S]*prosodyCuesFromAnalysisData/,
    "Audio workbench must distinguish a reliable first-speech anchor from source-locked per-line timing",
  );

  assert.match(
    audioPanel,
    /data-vaa1-audio-timing-audit="global-anchor-only"[\s\S]*rows share one duration pattern[\s\S]*coverage/,
    "Audio workbench must visibly warn when transcript rows are scaffolded or degraded after a global clock offset",
  );

  assert.match(
    audioPanel,
    /knownNarrativeAgentOptions[\s\S]*narrative_agent_profiles[\s\S]*character_definitions[\s\S]*character_roles[\s\S]*reference_speakers[\s\S]*Confirm as known narrative agent/,
    "Audio workbench narrative-agent confirmations must use the pre-existing known character / narrative-agent pool",
  );

  assert.match(
    audioPanel,
    /upsertMasterSchemaPresenceIntervalForManualAnnotation[\s\S]*data-vaa1-audio-row-actions="true"[\s\S]*data-vaa1-audio-narrative-agent-confirmation="true"[\s\S]*persistAudioDecision\(target, "agent", label\)/,
    "Audio workbench rows must be confirmable as narrative-agent evidence and feed the Master Schema feedback loop",
  );

  assert.match(
    audioPanel,
    /target\.rowType\.startsWith\("speech"\)[\s\S]*data-vaa1-vad-new-narrative-agent="true"[\s\S]*placeholder="New Narrative Agent"[\s\S]*persistAudioDecision\(target, "agent", newNarrativeAgent\.trim\(\)\)/,
    "source-timed VAD and speech rows must accept a first-time Narrative Agent without promoting raw VAD confidence",
  );

  assert.match(
    audioPanel,
    /data-vaa1-audio-foley-sampling="true"[\s\S]*gun shot[\s\S]*laughter[\s\S]*roar[\s\S]*applause\/applauds[\s\S]*proliferating labels across the data array/,
    "Audio workbench must expose reviewed foley sampling candidates for local proliferation workflows",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-statskit-workbench-collapsible="true"/,
    "StatsKit workbench table must be collapsible when the analyst is focused on other panel surfaces",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-statskit-row-plot-checkbox="true"/,
    "StatsKit rows must expose checkboxes for plotting more than one statistic on the same visualization",
  );

  assert.match(
    statsKitPanel,
    /selectedStatsForVisualization[\s\S]*selectedVisualizationData\(visualizationRows, visualization, visibleStatsRows\)/,
    "StatsKit visualization must be driven by the checked multi-row selection, with active-row fallback",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-statskit-column-controls="true"[\s\S]*data-vaa1-statskit-column-width-slider="true"/,
    "StatsKit workbench columns must expose adjustable width controls",
  );

  assert.doesNotMatch(
    statsKitPanel,
    /max-h-\[520px\]/,
    "StatsKit workbench table must not be capped at the old short 520px height",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-statskit-selected-stat-inspector="true"/,
    "StatsKit must expose a selected-stat inspector with method, evidence, required layer, and visualization eligibility",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-statskit-missing-data-audit="true"[\s\S]*Why not surfaced[\s\S]*Next data action/,
    "StatsKit must audit missing data layers and explain why rows have not surfaced",
  );

  assert.match(
    statsKitPanel,
    /requiredLayer[\s\S]*visualizationTypes[\s\S]*sourceAction/,
    "StatsKit row records must carry required source layer, visualization eligibility, and source navigation action",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-significance-relevance-json-schema-bundle="true"/,
    "StatsKit panel must visibly expose the Significance/Relevance JSON schema object bundle",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-statskit-visualization="true"[\s\S]*data-vaa1-statskit-box-collapsible="true"/,
    "StatsKit visualization must be collapsible even when it is justified as an open working surface",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-statskit-layout-slot="A"[\s\S]*data-vaa1-statskit-layout-slot="B"[\s\S]*data-vaa1-statskit-layout-slot="C"/,
    "StatsKit must declare a full-width primary sequence for the workbench, visualization, and supporting scanner",
  );

  assert.match(
    statsKitPanel,
    /order-6[\s\S]*data-vaa1-statskit-layout-slot="D"[\s\S]*Significance workbench/,
    "Significance workbench must remain a secondary disclosure after the primary analytical surfaces",
  );

  assert.match(
    statsKitPanel,
    /order-2 rounded[\s\S]*data-vaa1-statskit-visualization="true"[\s\S]*data-vaa1-statskit-layout-slot="B"/,
    "Visualization must occupy a full-width secondary disclosure instead of permanently reducing workbench width",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-statskit-check-all="true"/,
    "Stats workbench must expose a check-all control",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-significance-workbench-check-all="true"/,
    "Significance workbench must expose a check-all control",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-relevance-scanner-check-all="true"/,
    "Relevance scanner must expose a check-all control",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-statskit-check-all="true"[\s\S]*data-vaa1-relevance-scanner-check-all="true"[\s\S]*data-vaa1-significance-workbench-check-all="true"/,
    "Stats, Significance, and Relevance dropdowns must all expose check-all controls",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-statskit-row-plot-checkbox="true"[\s\S]*data-vaa1-relevance-scanner-row-checkbox="true"[\s\S]*data-vaa1-significance-workbench-row-checkbox="true"/,
    "Stats, Significance, and Relevance rows must all expose plot checkboxes for visualization selection",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-visualization-target-selector="true"[\s\S]*Stats workbench[\s\S]*Significance workbench[\s\S]*Relevance scanner/,
    "StatsKit visualization modes must be targetable to Stats, Significance, and Relevance data",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-operational-visualization-renderer="true"[\s\S]*data-vaa1-visualization-target=\{visualizationTarget\}/,
    "StatsKit must use one operational renderer instead of a bar-chart-only visualization block",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-visualization-mode-selector="true"[\s\S]*VISUALIZATION_MODE_OPTIONS\.filter[\s\S]*\.map/,
    "StatsKit must surface the complete visualization registry inside the Visualization disclosure",
  );

  assert.match(
    statsKitPanel,
    /bar_chart[\s\S]*percent_bars[\s\S]*duration_bars[\s\S]*histogram[\s\S]*boxplot[\s\S]*heatmap[\s\S]*timeline[\s\S]*network_graph[\s\S]*table/,
    "StatsKit must register bars, distributions, heatmap, timeline, network, and table modes",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-visualization-mode-table="true"[\s\S]*data-vaa1-visualization-mode-histogram="true"[\s\S]*data-vaa1-visualization-mode-boxplot="true"[\s\S]*data-vaa1-visualization-mode-heatmap="true"[\s\S]*data-vaa1-visualization-mode-timeline="true"[\s\S]*data-vaa1-visualization-mode-network="true"[\s\S]*data-vaa1-visualization-mode-bars="true"/,
    "StatsKit must operationalize every visualization mode, not only bar charts",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-stats-metadata-view="true"[\s\S]*schema coverage, audits, source-layer plan, and JSON contracts[\s\S]*data-vaa1-statskit-master-schema-category-audit="true"[\s\S]*data-vaa1-statskit-schema-coverage="true"[\s\S]*data-vaa1-significance-relevance-delivery-audit="true"/,
    "StatsKit audit and schema surfaces must be grouped under one Stats metadata view rather than competing with operational workbenches",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-relevance-scanner="true"[\s\S]*data-vaa1-relevance-scanner-default-collapsed="true"/,
    "Relevance scanner must default collapsed until it delivers operational review value",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-relevance-scanner-selectable-row="true"[\s\S]*data-vaa1-relevance-scanner-row-inspector="true"/,
    "Relevance scanner rows must be selectable and expose evidence/status inspection instead of a static metadata parade",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-significance-relevance-delivery-audit="true"/,
    "StatsKit must visibly audit why SignificanceKit and RelevanceRadar are only partially delivered",
  );

  assert.match(
    statsKitPanel,
    /counter_evidence[\s\S]*click_dimension_to_filter_results[\s\S]*schema-shaped but not yet fully operational/,
    "StatsKit must name the missing SignificanceKit/RelevanceRadar schema behavior instead of presenting empty shells as substance",
  );

  assert.match(
    statsKitPanel,
    /type SignificancePerspective[\s\S]*position:[\s\S]*orientation:[\s\S]*expression:[\s\S]*audience_profile:/,
    "SignificanceKit claims must carry the schema's perspective, orientation, expression, and audience fields",
  );

  assert.match(
    statsKitPanel,
    /significance_vector:[\s\S]*evidence_support:[\s\S]*primaryEvidenceCount[\s\S]*counterEvidenceCount/,
    "SignificanceKit claims must expose significance vector and evidence support substance",
  );

  assert.match(
    statsKitPanel,
    /Significance workbench[\s\S]*data-vaa1-significance-workbench-filters="true"[\s\S]*Perspective[\s\S]*Orientation[\s\S]*Expression[\s\S]*Dimension/,
    "SignificanceKit must be operationalized as a filterable schema workbench, not only a claim table",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-significance-workbench-row="true"[\s\S]*data-vaa1-significance-workbench-inspector="true"[\s\S]*SignificanceClaim\.scope \/ perspective \/ significance_vector \/ evidence_support/,
    "Significance workbench rows must be selectable and inspect the actual SignificanceClaim schema paths",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-statskit-comparison-studio-workflow="true"[\s\S]*setStudioStep\(step\)[\s\S]*data-vaa1-statskit-active-studio-step=\{studioStep\}/,
    "StatsKit Comparison Studio workflow buttons must switch an active operational studio step, not only highlight labels",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-statskit-matrix-step-workspace="true"[\s\S]*data-vaa1-statskit-quality-step-workspace="true"[\s\S]*data-vaa1-statskit-analyses-step-workspace="true"[\s\S]*data-vaa1-statskit-diagnostics-step-workspace="true"[\s\S]*data-vaa1-statskit-variants-step-workspace="true"/,
    "StatsKit Comparison Studio matrix, quality, analyses, diagnostics, and variants steps must render distinct active workspaces",
  );

  assert.match(
    statsKitPanel,
    /Define corpus[\s\S]*Define unit of analysis[\s\S]*Select variables[\s\S]*Build feature matrix[\s\S]*Inspect data quality[\s\S]*Run analyses[\s\S]*Inspect diagnostics[\s\S]*Compare variants[\s\S]*Interpret results[\s\S]*Trace back to source[\s\S]*Export reproducible package/,
    "StatsKit Comparison Studio active step workspace must expose distinct functional content for every workflow step",
  );

  assert.match(
    statsKitPanel,
    /visualizationTarget === "comparison"[\s\S]*<option value="comparison">Comparison studio<\/option>/,
    "StatsKit Comparison Studio must be available as a visualization target for comparison outputs",
  );

  assert.match(
    statsKitPanel,
    /statLabel: "expressions detected"[\s\S]*Master Schema expression audit/,
    "StatsKit must report expression evidence as expressions, not unsupported emotion detection",
  );

  assert.doesNotMatch(
    statsKitPanel,
    /statLabel: "emotions detected"/,
    "StatsKit must not label expression evidence as emotion detection",
  );

  assert.match(
    statsKitPanel,
    /speakerNames\.size > 1 \? speakerNames\.size : 0[\s\S]*Only one transcript speaker label is visible; treated as an unresolved transcript proxy/,
    "StatsKit speaker counts must not accept a single transcript speaker label as mature speaker recognition",
  );

  assert.match(
    statsKitPanel,
    /data-vaa1-statskit-interpretation-step-workspace="true"[\s\S]*Analysis interpretation[\s\S]*Interpretation support[\s\S]*data-vaa1-statskit-traceback-step-workspace="true"[\s\S]*Traceback graph[\s\S]*datascene:\/\/analysis\/\$\{row\.analysisId\}\/statskit/,
    "StatsKit Comparison Studio interpretation and traceback steps must expose distinct claim and provenance workspaces",
  );

  assert.doesNotMatch(
    statsKitPanel,
    /DEMO_/,
    "StatsKit panel must not use demo-only evidence constants",
  );

  assert.match(
    apiService,
    /async runStatsKit/,
    "Frontend API service must expose the StatsKit run endpoint",
  );

  assert.match(
    apiServer,
    /@app\.post\("\/api\/analysis\/\{analysis_id\}\/statskit\/run"/,
    "Backend must expose the program-level StatsKit run endpoint",
  );

  assert.match(
    statsKitAgent,
    /outputs"\)\s*\/\s*"transcripts"/,
    "StatsKit agent must look in the shared transcript output directory",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-single-profile-view="true"/,
    "Narrative Agent panel must render one selected character profile at a time",
  );

  assert.match(
    masterSchemaPanel,
    /rowKey: `confirmed-occurrence:\$\{occurrenceKey\}`/,
    "each manually confirmed BBox geometry track must remain a distinct Narrative Agent occurrence",
  );

  assert.match(
    masterSchemaPanel,
    /splitNarrativeAgentLabels[\s\S]*split\(\/\[,;\\n\]\+\//,
    "aggregate character-label strings must be split before entering Narrative Agent rows",
  );

  assert.match(
    masterSchemaPanel,
    /duplicateLabelCount > 1[\s\S]*confirmed occurrence/,
    "same-label Narrative Agents must remain distinguishable in the selector",
  );

  assert.match(
    meaningPlotPanel,
    /key=\{`\$\{activeSceneKey\}:\$\{row\.profileKey\}:line:\$\{line\.start\}:\$\{lineIndex\}`\}/,
    "repeated transcript lines in scene-agent rows must retain unique React child keys",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-operational-actions="true"[\s\S]*Review evidence[\s\S]*Review scenes[\s\S]*Interpret character[\s\S]*Govern next actions[\s\S]*Inspect analytical support/,
    "Narrative Agent workbench must expose concrete character-governance actions",
  );

  assert.match(
    masterSchemaPanel,
    /focusWorkspaceSection[\s\S]*section\.open = true[\s\S]*scrollIntoView/,
    "Narrative Agent workbench actions must open and focus their operational surface",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-timeline-strip="true"/,
    "Narrative Agent panel must expose a simple one-agent timeline strip",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-timeline-handle=\{handle\.kind\}/,
    "Narrative Agent timeline strip must render clickable source, scene, and cue handles",
  );

  assert.match(
    masterSchemaPanel,
    /sourceItems[\s\S]*timeSupportsFromSourceItem[\s\S]*kind:\s*"occurrence"/,
    "Narrative Agent timeline must preserve all merged source evidence items and render occurrence handles beyond the first source item",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-timeline-cursor-line="true"/,
    "Narrative Agent timeline must expose a visible cursor synchronized to source video time",
  );

  assert.match(
    masterSchemaPanel,
    /subscribeSourceTime\(videoId, handler\)/,
    "Narrative Agent timeline cursor must use the shared source-video timeline event",
  );

  assert.match(
    masterSchemaPanel,
    /narrativeAgentNearestTimelineHandles[\s\S]*data-vaa1-narrative-agent-timeline-near-cursor="true"/,
    "Narrative Agent timeline must provide a readable near-cursor handle lane instead of relying on dense rail labels",
  );

  assert.match(
    masterSchemaPanel,
    /narrativeAgentHandleRailGlyph[\s\S]*className=\{`absolute top-1\/2 flex h-4 w-4/,
    "Narrative Agent rail handles must render as compact markers so the timeline remains navigable",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-timeline-handle-commits-presence="true"/,
    "Narrative Agent timeline handles must commit governed presence intervals, not only navigate",
  );

  assert.match(
    masterSchemaPanel,
    /openVideoAtTime\(videoId, handle\.time\)[\s\S]*onCommitTimelineHandle\(\{ row: selectedRow, handle \}\)/,
    "Narrative Agent timeline handles must request a saved handle and still navigate to source video time",
  );

  assert.match(
    masterSchemaPanel,
    /onCommitTimelineHandle=\{\(commit\) => \{[\s\S]*commitNarrativeAgentTimelineHandle\(commit\)/,
    "Narrative Agent timeline handle commit requests must route to the Master Schema save path",
  );

  assert.match(
    masterSchemaPanel,
    /buildNarrativeAgentTimelinePresenceInterval[\s\S]*master_schema_surface:\s*"narrative_agent_profile_annotations"[\s\S]*source_range_source:\s*"narrative_agent_timeline_handle"/,
    "Narrative Agent timeline handle saves must produce Master Schema presence intervals for the Narrative Agent surface",
  );

  assert.match(
    masterSchemaPanel,
    /upsertMasterSchemaPresenceInterval\(existingCorrections, interval/,
    "Narrative Agent timeline handles must use the shared Master Schema presence interval upsert engine",
  );

  assert.match(
    masterSchemaPanel,
    /presenceIntervals:[\s\S]*master_schema_presence_intervals[\s\S]*Master Schema Narrative Agent handle[\s\S]*timeline handle/,
    "Narrative Agent timeline and graph must rehydrate saved Master Schema handle intervals",
  );

  assert.match(
    masterSchemaPanel,
    /retimeManualVisualAnnotationsFromPresenceInterval\([\s\S]*nextCorrectionsBase,[\s\S]*interval/,
    "Narrative Agent timeline handles must retime linked manual visual annotations through the same presence interval path",
  );

  assert.match(
    meaningPlotPanel,
    /upsertMasterSchemaPresenceInterval\(existing, interval/,
    "Meaning Network graph handles must use the same shared Master Schema presence interval upsert engine",
  );

  assert.match(
    annotationCorrections,
    /export function upsertMasterSchemaPresenceInterval/,
    "Master Schema presence interval upsert must be shared between Meaning Network and Narrative Agent handles",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-timeline-open-meaning-network="true"/,
    "Narrative Agent timeline strip must hand fuller continuity review to Meaning Network",
  );

  assert.match(
    masterSchemaPanel,
    /type NarrativeAgentGraphNode[\s\S]*kind:\s*"agent" \| "source" \| "scene" \| "cue" \| "occurrence"/,
    "Narrative Agent panel must model a real one-agent graph with agent, source, scene, cue, and occurrence nodes",
  );

  assert.match(
    masterSchemaPanel,
    /function buildNarrativeAgentGraphModel[\s\S]*scene_presence[\s\S]*source_anchor[\s\S]*cue_support[\s\S]*occurrence_support/,
    "Narrative Agent graph must build typed evidence edges instead of rendering nominal labels only",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-operational-graph="true"/,
    "Narrative Agent panel must render an operational graph surface",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-graph-node=\{node\.kind\}/,
    "Narrative Agent graph must render interactive typed nodes",
  );

  assert.match(
    masterSchemaPanel,
    /selectNarrativeAgentGraphNode[\s\S]*seekNarrativeAgentGraphSource\(videoId, node\.time\)[\s\S]*narrativeAgentGraphNodeSelected/,
    "Narrative Agent graph node selection must seek source video without changing panel focus and emit a governed selection event",
  );

  assert.match(
    masterSchemaPanel,
    /function seekNarrativeAgentGraphSource[\s\S]*publishSourceTime[\s\S]*narrativeAgentGraphSourceSeekRequested[\s\S]*focus_panel_changed:\s*false/,
    "Narrative Agent graph source seeking must use the loaded source-video clock instead of opening another panel",
  );

  assert.doesNotMatch(
    masterSchemaPanel,
    /selectNarrativeAgentGraphNode[\s\S]{0,500}openVideoAtTime/,
    "Narrative Agent graph node selection must not call the panel-opening video navigation helper",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-graph-node-handle-label="true"[\s\S]*formatSeconds\(node\.time\)/,
    "Narrative Agent graph nodes must visibly surface their handle time instead of generic node labels only",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-graph-node-start-handle="true"[\s\S]*data-vaa1-narrative-agent-graph-node-end-handle="true"[\s\S]*data-vaa1-narrative-agent-graph-node-duration-bar="true"/,
    "Narrative Agent graph nodes must expose visible stretchable start/end handles on the nodes themselves",
  );

  assert.match(
    masterSchemaPanel,
    /startNarrativeAgentGraphNodeHandleDrag[\s\S]*setGraphNodeHandleDrag/,
    "Narrative Agent graph node handles must drag in place and update the governed presence draft without panel navigation",
  );

  assert.match(
    masterSchemaPanel,
    /const handlePointerMove[\s\S]*setGraphDurationDrafts[\s\S]*narrativeAgentGraphNodeHandleDragged[\s\S]*window\.addEventListener\("pointermove", handlePointerMove\)/,
    "Narrative Agent graph node handle dragging must update the presence draft and emit a governed drag event",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-graph-open-annotation-card="true"/,
    "Narrative Agent graph must expose an annotation-card action",
  );

  assert.match(
    masterSchemaPanel,
    /openSelectedAgentAnnotationCard[\s\S]*nodeId[\s\S]*sourcePanel:\s*"NarrativeAgentPanel"[\s\S]*narrativeAgentGraphAnnotationCardRequested/,
    "Narrative Agent graph must request the selected agent's annotation card through the shared Meaning Network sheet path",
  );

  assert.doesNotMatch(
    masterSchemaPanel,
    /openSelectedAgentAnnotationCard[\s\S]{0,900}openPanel\("MeaningPlot"/,
    "Narrative Agent graph annotation-card handoff must not navigate away from the current panel",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-graph-selection-card="true"[\s\S]*data-vaa1-narrative-agent-graph-jump-source="true"/,
    "Narrative Agent graph must expose a selected-node work card with source jump action",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-graph-fast-presence-editor="true"[\s\S]*data-vaa1-narrative-agent-graph-draggable-duration-handle="true"[\s\S]*data-vaa1-narrative-agent-graph-fast-confirm-presence="true"/,
    "Narrative Agent graph must support fast draggable presence-length confirmation in place",
  );

  assert.match(
    masterSchemaPanel,
    /confirmSelectedGraphNodePresence[\s\S]*onCommitTimelineHandle\(\{[\s\S]*quick-presence/,
    "Narrative Agent graph fast confirmation must reuse the governed timeline-handle save path",
  );

  assert.match(
    masterSchemaPanel,
    /analysisDataRef[\s\S]*currentAnalysis[\s\S]*currentAnalysis\.analysisId[\s\S]*setAnalysisData\(null\)/,
    "Narrative Agent panel must keep current analysis visible during same-video background refreshes",
  );

  assert.match(
    masterSchemaPanel,
    /isLoading && !analysisData[\s\S]*data-vaa1-master-schema-background-refresh="true"/,
    "Narrative Agent panel must show only a small background refresh state when current data is still usable",
  );

  assert.match(
    masterSchemaPanel,
    /VideoService\.saveAnnotationCorrections\(videoId, nextCorrections\)[\s\S]*setAnalysisData\(\(current:[\s\S]*annotationCorrections:\s*nextCorrections/,
    "Narrative Agent fast handle saves must update local corrections optimistically instead of reloading the panel",
  );

  assert.match(
    masterSchemaPanel,
    /suppressNextLocalCorrectionRefreshRef\.current = true[\s\S]*broadcastAnalysisCorrectionRefresh\(videoId\)/,
    "Narrative Agent fast handle saves must suppress their own correction-refresh reload",
  );

  assert.match(
    masterSchemaPanel,
    /const NARRATIVE_AGENT_ARCHETYPE_LENSES/,
    "Narrative Agent panel must keep dramatic archetype readings available",
  );

  assert.match(
    masterSchemaPanel,
    /const \[activeNarrativeAgentArchetypeLens, setActiveNarrativeAgentArchetypeLens\]/,
    "Narrative Agent archetype readings must be local panel state, not navigation-only buttons",
  );

  assert.match(
    masterSchemaPanel,
    /buildNarrativeAgentGraphModel\(selectedRow, selectedTimelineHandles, activeNarrativeAgentArchetypeLens\)/,
    "Narrative Agent graph must rebuild from the selected dramatic archetype lens",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-graph-active-lens=\{activeNarrativeAgentArchetypeLens\}/,
    "Narrative Agent graph must expose the active archetype lens as a stable UI contract",
  );

  assert.match(
    masterSchemaPanel,
    /setActiveNarrativeAgentArchetypeLens\(lens\.id\)[\s\S]*narrativeAgentArchetypeLensChanged[\s\S]*focus_panel_changed:\s*false/,
    "Dramatic archetype buttons must update the Narrative Agent panel in place without changing panel focus",
  );

  assert.doesNotMatch(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-archetype-local-control="true"[\s\S]{0,900}openPanel\("MeaningPlot"/,
    "Dramatic archetype local controls must not throw the analyst into Meaning / Plot",
  );

  assert.match(
    masterSchemaPanel,
    /Interpretive readings stay separate from agent identity/,
    "Dramatic archetypes must stay interpretive readings, not agent identity labels",
  );

  assert.match(
    masterSchemaPanel,
    /function PanelDropdownSection[\s\S]*data-vaa1-headline-dropdown="true"/,
    "Narrative Agent list-heavy work areas must share a headline dropdown primitive",
  );

  assert.match(
    masterSchemaPanel,
    /title="Evidence Reliability"[\s\S]*title="Analyst Confirmations"[\s\S]*title="Known Character Profiles"[\s\S]*title="Suggested Matches"/,
    "Narrative Agent support evidence areas must collapse under plain-language headline dropdowns",
  );

  assert.match(
    masterSchemaPanel,
    /title="Suggested Labels"[\s\S]*title="Character Candidates"[\s\S]*title=\{category === "Identification" \? "Source Annotations"/,
    "Narrative Agent lower review, candidate, and manual annotation lists must be individually collapsible",
  );

  assert.match(
    masterSchemaPanel,
    /sectionId="narrative-agent-character-selection"[\s\S]*layoutOrder="order-1"[\s\S]*sectionId="narrative-agent-analysis-actions"[\s\S]*layoutOrder="order-2"/,
    "Narrative Agent primary work areas must start with character selection and operational actions",
  );

  assert.match(
    masterSchemaPanel,
    /sectionId="narrative-agent-character-evidence"[\s\S]*layoutOrder="order-3"/,
    "Narrative Agent evidence must be the primary working surface after operational actions",
  );

  assert.match(
    masterSchemaPanel,
    /sectionId="narrative-agent-interpretation"[\s\S]*layoutOrder="order-4"/,
    "Narrative Agent interpretation must follow source evidence",
  );

  assert.match(
    masterSchemaPanel,
    /sectionId="narrative-agent-analytical-metadata"[\s\S]*layoutOrder="order-6"[\s\S]*sectionId="narrative-agent-matching-memory"[\s\S]*layoutOrder="order-7"/,
    "Narrative Agent analytical metadata and matching support must remain secondary disclosures",
  );

  assert.match(
    masterSchemaPanel,
    /buildNarrativeAgentPathRows/,
    "Narrative Agent Character Paths must read governed agent rows from shared analysis data",
  );

  assert.match(
    videoService,
    /analysisId:\s*id/,
    "VideoService analysis data must carry the active analysis id so panels can reject stale cross-analysis payloads",
  );

  assert.match(
    videoService,
    /masterSchemaScopedRecords[\s\S]*schemaAnalysisId === analysisId[\s\S]*recordAnalysisId === analysisId/,
    "Master Schema resolved evidence must reject records from a foreign analysis id",
  );

  assert.match(
    masterSchemaPanel,
    /setAnalysisData\(null\)[\s\S]*VideoService\.getAnalysis\(requestedVideoId\)[\s\S]*nextAnalysisData\.analysisId[\s\S]*nextAnalysisData\.analysisId !== requestedVideoId/,
    "Narrative Agent panel must clear stale data and reject late analysis responses from another saved work",
  );

  assert.match(
    masterSchemaPanel,
    /category === "Identification"[\s\S]*<NarrativeAgentCharacterPathsHome/,
    "Character Paths home must render in the Narrative Agent / Identification panel",
  );
});

test("Meaning Plot character paths expose scene-based narrative agent browsing", () => {
  assert.match(
    sceneGovernance,
    /masterSchemaTemporalSegmentsFromAnalysis/,
    "frontend panels must share a Master Schema-first scene segment reader",
  );

  assert.match(
    meaningPlotPanel,
    /matureSceneSegmentsFromAnalysis\(analysisData\)/,
    "Meaning / Plot must consume mature scene segments before deriving scene windows",
  );

  assert.match(
    toolsPanel,
    /matureSceneSegmentsFromAnalysis\(analysisData\)/,
    "Scene leaf tooling must consume mature scene segments from the shared scene governance helper",
  );

  assert.match(
    read("app/V2components/components/panels/SceneCardPanel.tsx"),
    /governed scene/,
    "Scene Cards must disclose governed scene count when card materialization lags Master Schema scene understanding",
  );

  assert.match(
    meaningPlotPanel,
    /Scene Agent Browser/,
    "Meaning / Plot must expose a scene browser for Narrative Agent Profiles",
  );

  assert.match(
    meaningPlotPanel,
    /Add to scene/,
    "scene browser must let analysts stage Narrative Agent Profiles into scenes",
  );

  assert.match(
    meaningPlotPanel,
    /lineMatchesProfile/,
    "scene browser must surface agent-linked transcript lines",
  );

  assert.match(
    meaningPlotPanel,
    /expressionSamplesForSceneAgent/,
    "scene browser must surface agent-linked expression samples",
  );

  assert.match(
    meaningPlotPanel,
    /agent_persistence_scene_cut/,
    "scene browser must expose agent persistence signals",
  );

  assert.match(
    meaningPlotPanel,
    /Characters By Scene/,
    "Meaning / Plot must expose a collapsed governance list of characters by scene",
  );

  assert.match(
    meaningPlotPanel,
    /fallbackSceneSegmentsFromInstructions/,
    "scene governance must derive browsable evidence windows when formal scene segments are absent",
  );

  assert.match(
    meaningPlotPanel,
    /sceneSegmentsAreDerived/,
    "the UI must disclose derived evidence windows instead of silently hiding scene browsing",
  );

  assert.match(
    meaningPlotPanel,
    /participantRows/,
    "character-by-scene governance must fall back to surfaced participants when metadata profiles are absent",
  );

  assert.match(
    meaningPlotPanel,
    /openCharacterSceneProfiles/,
    "character scene rows must be independently expandable",
  );

  assert.match(
    meaningPlotPanel,
    /toggleProfileSceneActivation/,
    "Characters By Scene must provide in-place multi-scene activation switches per character",
  );

  assert.match(
    meaningPlotPanel,
    /\$\{profileKey\}:scene-switch/,
    "scene activation switches must render under each character row rather than navigating away",
  );

  assert.match(
    meaningPlotPanel,
    /sceneSegments\.map/,
    "scene browsing must expose the whole scene array instead of a sliced subset",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-plot-panel-scroll="true"/,
    "Meaning / Plot body must expose scrolling so child panels can reveal full data arrays",
  );
});

test("Scene Cards bridge to interpretive lens readings", () => {
  assert.match(
    sceneCardPanel,
    /data-vaa1-scene-card-interpretive-readings="true"/,
    "Scene Cards must expose a stable bridge for scene-scoped interpretive readings",
  );

  assert.match(
    sceneCardPanel,
    /interpretiveReadingsFromStatus/,
    "Scene Cards must read governed interpretive artifacts from analysis status",
  );

  assert.match(
    sceneCardPanel,
    /navigateToInterpretiveReading/,
    "Scene Card readings must remain navigable back to source evidence and Meaning / Plot",
  );

  assert.match(
    sceneCardPanel,
    /readingCanSurface/,
    "Scene Cards must gate interpretive readings by maturity before surfacing them",
  );

  assert.match(
    videoService,
    /narrativeLensReading:\s*status\.narrative_lens_reading/,
    "VideoService must carry narrative lens readings into panel analysis data",
  );

  assert.match(
    videoService,
    /characterPathReading:\s*status\.character_path_reading/,
    "VideoService must carry character path readings into panel analysis data",
  );
});

test("Narrative Agent Profiles expose agent narrative analytic layers", () => {
  assert.match(
    sourceMediaPanel,
    /Agent Narrative Profiles track an agent path through narrative time/,
    "Narrative Agent Profiles must explain agent path and narrative context maturation",
  );

  assert.match(
    sourceMediaPanel,
    /const AGENT_NARRATIVE_PROFILE_LAYERS/,
    "Narrative Agent Profiles must define path, context, network, and evidence layers",
  );

  assert.match(
    sourceMediaPanel,
    /Agent Narrative Profile/,
    "Source Media metadata must visibly surface Agent Narrative Profile layers",
  );

  assert.match(
    sourceMediaPanel,
    /Cross-tradition readings/,
    "Narrative Agent Profiles must make dramatic readings available in-profile",
  );

  assert.match(
    sourceMediaPanel,
    /tradition:\s*"Greimasian"/,
    "Narrative Agent Profile readings must support actant-network interpretation",
  );

  assert.match(
    sourceMediaPanel,
    /tradition:\s*"Burkean \/ Dramatistic"/,
    "Narrative Agent Profile readings must support motive-scene interpretation",
  );

  assert.match(
    sourceMediaPanel,
    /not imposed as Narrative Agent labels/,
    "Narrative Agent Profile readings must remain electable rather than fixed Narrative Agent definitions",
  );

  assert.match(
    sourceMediaPanel,
    /Narrative Agent refs/,
    "Narrative Agent Profile evidence trails should not expose identification-first wording",
  );
});

test("Narrative Agent lens workspace exposes source-bound agency annotation governance", () => {
  assert.match(
    meaningPlotPanel,
    /data-vaa1-narrative-agent-lens-matrix="true"/,
    "Narrative Agent lenses must expose an operational interpretation matrix inside the panel",
  );

  for (const expected of [
    "Macro narrative agency",
    "Meso scene agency",
    "Micro situational agency",
    "Intrinsic",
    "External",
    "Implicit",
    "Explicit",
    "Agent POV",
    "Other agents' POV",
    "Viewer POV",
  ]) {
    assert.match(
      meaningPlotPanel,
      new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
      `Narrative Agent lens matrix must surface ${expected}`,
    );
  }

  assert.match(
    meaningPlotPanel,
    /data-vaa1-narrative-agent-character-annotation-toolkit="true"/,
    "Narrative Agent panel must expose a compact character annotation toolkit",
  );

  assert.match(
    meaningPlotPanel,
    /node-level annotation - identity, role, motive, affect/,
    "Character annotation toolkit must include node-level annotation capacity",
  );

  assert.match(
    meaningPlotPanel,
    /edge-level annotation - relation, power, conflict, help/,
    "Character annotation toolkit must include edge-level annotation capacity",
  );

  assert.match(
    meaningPlotPanel,
    /source-bound annotation - time, BBox\/ROI, transcript, audio/,
    "Character annotation toolkit must preserve source-bound Datascene evidence",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-narrative-agent-negative-evidence="true"/,
    "Narrative Agent panel must make negative and absent evidence first-class",
  );

  assert.match(
    meaningPlotPanel,
    /misdetected \/ not this agent/,
    "Narrative Agent panel must let analysts mark misdetections",
  );

  assert.match(
    meaningPlotPanel,
    /absent but structurally relevant/,
    "Narrative Agent panel must let analysts track structural absence",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-narrative-agent-dossier="true"/,
    "Narrative Agent panel must expose dossier-style mature evidence summaries",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-narrative-agent-confidence-provenance="true"/,
    "Narrative Agent panel must surface confidence and provenance governance",
  );
});

test("timestamped overlay geometry stays scoped to one analysis and timestamp", () => {
  assert.match(
    videoPanel,
    /type LockedForensicRoi = \{[\s\S]*box: DraftBox;[\s\S]*videoId\?: string;[\s\S]*time\?: number;/,
    "locked ROI overlays must include analysis/video and timestamp ownership",
  );

  assert.match(
    videoPanel,
    /lockedForensicRoiBox\.videoId && lockedForensicRoiBox\.videoId !== videoId/,
    "locked ROI overlays must not render on a different active analysis/video",
  );

  assert.match(
    videoPanel,
    /Math\.abs\(currentTime - lockedForensicRoiBox\.time\) > 1/,
    "locked ROI overlays must not render at unrelated timestamps",
  );

  assert.match(
    bboxAuthority,
    /buildManualCorrectionGeometryKeyframes\(\{[\s\S]*start:\s*intervalStart,[\s\S]*end:\s*intervalEnd,[\s\S]*box:\s*governedBox,[\s\S]*anchorTime:\s*safeAnchor,[\s\S]*existingKeyframes/,
    "saved bbox geometry must bind each analyst reshape to its own manual correction keyframe",
  );

  assert.match(
    videoPanel,
    /allManualVisualAnnotations\.find\(\(item\) => item\.id === annotationId\)/,
    "saving later geometry must load the existing annotation before superseding its governed correction state",
  );

  assert.match(
    bboxAuthority,
    /span <= MANUAL_GEOMETRY_INTERPOLATION_MAX_GAP_SECONDS/,
    "manual bbox interpolation must be bounded so later boxes cannot smear across cuts",
  );
});

test("one evidence occurrence can participate in multiple independent tracks", () => {
  assert.match(
    evidenceAuthority,
    /export type EvidenceTrackType =[\s\S]*"Identification"[\s\S]*"Interaction"[\s\S]*"Action"[\s\S]*"Role"[\s\S]*"Scene"/,
    "evidence tracks must cover different analyst scopes, not only object tracking",
  );

  assert.match(
    evidenceAuthority,
    /export type EvidenceTrackScope =[\s\S]*"continuous"[\s\S]*"episodic"[\s\S]*"non_contiguous"[\s\S]*"interpretive"/,
    "evidence tracks must support episodic and non-contiguous narrative structure",
  );

  assert.match(
    evidenceAuthority,
    /export type EvidenceTrackMembership = \{[\s\S]*occurrenceId: string;[\s\S]*trackId: string;[\s\S]*relation: EvidenceTrackRelation;/,
    "track membership must be separate from the occurrence so one detection can join many tracks",
  );

  assert.match(
    evidenceAuthority,
    /trackMemberships: EvidenceTrackMembership\[\];/,
    "evidence occurrence must store an array of track memberships",
  );

  assert.match(
    evidenceAuthority,
    /export function addEvidenceTrackMembership\([\s\S]*trackMemberships: \[\.\.\.existing, membership\]/,
    "adding a membership must preserve existing memberships instead of replacing the track",
  );

  assert.doesNotMatch(
    evidenceAuthority,
    /trackId:\s*string;\s*\/\/\s*single|singleTrack|primaryTrackOnly/,
    "evidence authority must not encode a single-track-only assumption",
  );
});

test("audio sample clouds stay exposed as governed analysis artifacts", () => {
  assert.match(
    apiService,
    /audio_sample_clouds\?: AudioSampleClouds \| null;/,
    "analysis status must expose governed audio sample clouds to panels",
  );

  assert.match(
    apiService,
    /audio_sample_clouds: "Audio Sample Clouds \(JSON\)"/,
    "audio sample clouds must have a user-facing download label",
  );

  assert.match(
    apiService,
    /audio_sample_clouds: "\.json"/,
    "audio sample clouds must remain a JSON artifact",
  );

  assert.match(
    apiService,
    /authority_order\?: string\[\];/,
    "audio sample clouds must carry their sample authority order",
  );
});

test("audio sample maturation economics governs reuse and dense-pass decisions", () => {
  assert.match(
    dataMaturationPanel,
    /data-vaa1-audio-maturation-economics="true"/,
    "Data Maturation must surface measured audio sample economics",
  );
  assert.match(
    dataMaturationPanel,
    /audioReusableSamples[\s\S]*audioUniqueSamples[\s\S]*audioDuplicateSamples[\s\S]*audioDenseRecommendation/,
    "Data Maturation must distinguish reusable, unique, duplicate, and dense-pass state",
  );
  assert.match(
    statsKitPanel,
    /dense_analysis_policy[\s\S]*reusableAudioSamples[\s\S]*uniqueAudioSamples[\s\S]*duplicateAudioSamples/,
    "StatsKit must consume the canonical audio sample economics projection",
  );
  assert.match(
    apiService,
    /maturation_economics\?:[\s\S]*dense_analysis_policy\?:[\s\S]*targeted_dense_pass_recommended/,
    "frontend analysis contracts must expose the governed dense-analysis policy",
  );
});

test("governed audio intervals and diarization proliferate to operational panels", () => {
  assert.match(
    audioPanel,
    /governedNonSpeechEvents[\s\S]*alignedSpeechEvents[\s\S]*sort/,
    "transcript alignment must preserve governed music, noise, and silence intervals",
  );
  assert.match(
    videoService,
    /canonicalAudioEventIntervals\(status\) \|\| masterSchemaAudioEvents/,
    "the analysis model must prefer the canonical persisted audio interval artifact",
  );
  assert.match(
    videoPanel,
    /audioEventIntervals\?\.intervals[\s\S]*audioDiarization\?\.speaker_turns[\s\S]*Speaker turn/,
    "Video must project audio events and speaker turns onto its audio lane",
  );
  assert.match(
    speechPanel,
    /linkedSpeakerTurn[\s\S]*Diarization:/,
    "Transcript rows must expose their overlapping measured speaker cluster",
  );
  assert.match(
    audioPanel,
    /openPanelRequest[\s\S]*audioEvidenceFocus[\s\S]*evidenceId[\s\S]*reviewState/,
    "audio detections must open the stable Video panel with their governed source interval",
  );
  assert.match(
    videoPanel,
    /eventBus\.on\("audioEvidenceFocus"[\s\S]*data-vaa1-focused-audio-evidence="true"[\s\S]*focusedAudioEvidence\.source[\s\S]*focusedAudioEvidence\.reviewState/,
    "Video must visibly retain the selected audio evidence and its review authority",
  );
  assert.match(
    dataMaturationPanel,
    /category\) === "Audio"[\s\S]*audio sample and graph projection required[\s\S]*queue: "sampling"/,
    "Data Maturation must expose confirmed Audio annotations in its sampling lane",
  );
  assert.match(
    statsKitPanel,
    /adaptive-visual-measurements[\s\S]*speaker-diarization-turns[\s\S]*audio-sampling-and-confirmation/,
    "StatsKit must audit canonical visual, diarization, and matured audio sampling rows",
  );
  assert.match(
    apiServer,
    /event_interval_count[\s\S]*speaker_turn_count[\s\S]*confirmed_narrative_agent_audio_anchor_count/,
    "multimodal interpretation must receive actual audio intervals, turns, and confirmed anchors",
  );
});

test("Narrative Agent triangulation stays exposed as a governed analysis artifact", () => {
  assert.match(
    apiService,
    /identity_triangulation\?: IdentityTriangulationStatus \| null;/,
    "analysis status must expose identity triangulation summary to panels",
  );

  assert.match(
    apiService,
    /identity_triangulation: "Narrative Agent Triangulation Bundle \(JSON\)"/,
    "Narrative Agent triangulation must have a user-facing download label",
  );

  assert.match(
    apiService,
    /identity_triangulation: "\.json"/,
    "identity triangulation must remain a JSON artifact",
  );
});

test("forensic traceback exposes a navigable tree contract", () => {
  assert.match(
    apiService,
    /traceback_tree_path\?: string;/,
    "forensic render jobs must expose the traceback tree artifact path",
  );

  assert.match(
    apiService,
    /export interface ForensicTracebackTree \{[\s\S]*traceback_tree_schema: string;[\s\S]*nodes\?: Array/,
    "frontend API types must include the traceback tree node contract",
  );

  assert.match(
    apiService,
    /Promise<\{ traceback: ForensicTracebackRecord; tree\?: ForensicTracebackTree \| null \}>/,
    "traceback fetch must return both the flat record and tree payload",
  );
});

test("second-order labels surface as governed affirmations without confirmation tax", () => {
  assert.match(
    apiService,
    /export interface SecondOrderLabelProliferationPlan/,
    "frontend API types must expose the second-order proliferation plan",
  );

  assert.match(
    videoService,
    /secondOrderLabelProliferation: status\.second_order_label_proliferation \|\| null/,
    "video service must carry the proliferation plan into analysis data",
  );

  assert.match(
    secondOrderAffirmations,
    /analyst_confirmation_is_not_required_for_every_candidate/,
    "second-order UI must preserve the no confirmation tax governance flag",
  );

  assert.match(
    secondOrderAffirmations,
    /manual override remains available/i,
    "second-order labels must tell analysts manual override remains authoritative",
  );

  assert.match(
    videoPanel,
    /surface="bbox_roi_overlay"/,
    "BBox/ROI editor must surface second-order affirmation chips",
  );

  assert.match(
    objPanel,
    /surface="objects_panel"/,
    "Objects panel must surface second-order affirmation chips",
  );

  assert.match(
    masterSchemaPanel,
    /SecondOrderLabelReviewTray/,
    "Master Schema must expose the batch review tray for second-order labels",
  );
});

test("meaning plot panel keeps second-order visualizations navigable to source", () => {
  assert.match(
    layoutHost,
    /MeaningPlotPanel/,
    "layout host must register the Meaning / Plot panel",
  );

  assert.match(
    meaningPlotPanel,
    /openVideoAtTime/,
    "meaning plot candidates must navigate back to the source video timestamp",
  );

  assert.match(
    meaningPlotPanel,
    /source_evidence_refs/,
    "meaning plot candidates must surface source evidence references",
  );

  assert.match(
    meaningPlotPanel,
    /Aristotle[\s\S]*Freytag[\s\S]*Campbell[\s\S]*Frye[\s\S]*Booker/,
    "meaning plot panel must expose alternative plot lenses",
  );
});

test("evidence proliferation launch remains governed and analyst initiated", () => {
  assert.match(
    videoPanel,
    /Proliferate/,
    "BBox/ROI editor must expose an analyst-initiated proliferation action",
  );

  assert.match(
    videoPanel,
    /evidenceProliferationRequested/,
    "proliferation launch must emit a shared event for future review surfaces",
  );

  assert.match(
    videoPanel,
    /manual_correction_wins:\s*true/,
    "proliferation requests must preserve manual correction authority",
  );

  assert.match(
    videoPanel,
    /evidence_linked_not_timeline_linear:\s*true/,
    "proliferation requests must not assume linear story or detection order",
  );

  assert.match(
    videoPanel,
    /outputs_are_candidates_until_verified_by_evidence:\s*true/,
    "proliferation outputs must remain candidates until supported by evidence",
  );

  assert.match(
    apiService,
    /proliferation_allowed\?:\s*boolean/,
    "frontend API types must expose whether a candidate may actually proliferate",
  );

  assert.match(
    apiService,
    /master_object_projection\?:/,
    "proliferation candidates must carry the Master Schema governance projection",
  );

  assert.match(
    apiService,
    /refreshEvidenceProliferationMatcher/,
    "frontend API must expose an analyst-triggered open-topology matcher refresh",
  );

  assert.match(
    videoPanel,
    /openTopologyMatcherRefreshRequested/,
    "right-click evidence regimes must be able to launch an open-topology matcher refresh",
  );

  assert.match(
    videoPanel,
    /refreshEvidenceProliferationMatcher\(videoId/,
    "Video panel right-click matcher refresh must call the governed backend refresh endpoint",
  );

  assert.match(
    videoPanel,
    /function isReviewableProliferationCandidate/,
    "BBox/ROI overlays must distinguish reviewable near matches from mature projections",
  );

  assert.match(
    videoPanel,
    /to_be_confirmed_or_canceled/,
    "near matches must surface as confirm-or-cancel candidates instead of hidden backend options",
  );

  assert.match(
    videoPanel,
    /proliferated_review_candidate/,
    "BBox/ROI source items must preserve review candidate data for inspection and traceback",
  );

  assert.match(
    apiService,
    /proliferation_decisions\?:\s*ProliferationDecision\[\]/,
    "annotation corrections must persist proliferation confirm/cancel decisions",
  );

  assert.match(
    videoPanel,
    /recordProliferationCandidateDecision/,
    "BBox/ROI review candidates must support durable analyst decisions",
  );

  assert.match(
    videoPanel,
    /evidenceProliferationCandidateDecided/,
    "candidate decisions must emit an event for downstream propagation surfaces",
  );

  assert.match(
    videoPanel,
    /Confirmed proliferation candidate/,
    "confirmed candidates must create scoped mature correction rules",
  );
});

test("Data Maturation governance panel exposes dynamic proliferation control", () => {
  assert.match(
    layoutHost,
    /import DataMaturationPanel from "\.\/panels\/DataMaturationPanel"/,
    "layout host must import the Data Maturation governance panel",
  );

  assert.ok(
    registeredPanelTypes().includes("DataMaturation"),
    "Data Maturation must be registered as an openable GoldenLayout panel",
  );

  assert.match(
    layoutHost,
    /DataMaturation:\s*"Maturation"/,
    "Data Maturation must have a visible workspace title",
  );

  assert.match(
    menuBar,
    /openSchemaPanel\("DataMaturation"\)/,
    "Lenses menu must open Data Maturation with the active analysis context",
  );

  assert.match(
    toolsPanel,
    /data-vaa1-open-data-maturation="true"/,
    "Tools governance console must provide a Data Maturation entry point",
  );

  assert.match(
    dataMaturationPanel,
    /data-vaa1-data-maturation-panel="true"/,
    "Data Maturation panel must expose a stable panel hook",
  );

  assert.match(
    dataMaturationPanel,
    /data-vaa1-constellational-maturity-contract="true"[\s\S]*data-vaa1-constellational-proof-threshold="0\.99"[\s\S]*three independent modalities[\s\S]*no unresolved conflict[\s\S]*remains a candidate/,
    "Data Maturation must expose the governed constellational maturity gate rather than confidence-only truth",
  );

  assert.match(
    dataMaturationPanel,
    /h-full overflow-auto bg-\[#222222\] text-slate-300/,
    "Data Maturation must use the shared calm governance work surface",
  );

  assert.match(
    dataMaturationPanel,
    /<details[\s\S]*data-vaa1-data-maturation-lane=\{dataAttr\}[\s\S]*<summary/,
    "Maturation lanes must be single-row disclosures rather than dashboard cards",
  );

  assert.match(
    dataMaturationPanel,
    /divide-y divide-white\/8 border-t border-white\/8 bg-\[#222222\]/,
    "Maturation functional categories must use smooth global separators",
  );

  assert.match(
    dataMaturationPanel,
    /data-vaa1-data-maturation-dynamic-controls="true"/,
    "Data Maturation panel must expose guarded, dynamic, and research postures",
  );

  assert.match(
    dataMaturationPanel,
    /unresolvedPersonTrack[\s\S]*identity linkage required[\s\S]*canConfirm: timeRange\.start !== null && Boolean\(candidateBBox\) && !unresolvedPersonTrack/,
    "unresolved generic person tracks must not be promotable without canonical identity and BBox linkage",
  );

  assert.match(
    dataMaturationPanel,
    /Confirmation blocked: resolve source BBox and canonical identity linkage first/,
    "blocked track confirmation must explain its missing governance prerequisites",
  );

  assert.match(
    dataMaturationPanel,
    /catch \(error\)[\s\S]*Decision failed:/,
    "maturation decisions must surface persistence failures instead of failing silently",
  );

  assert.match(
    dataMaturationPanel,
    /candidate-rich, mature-write-light/i,
    "Data Maturation panel must diagnose conservative candidate accumulation",
  );

  assert.match(
    dataMaturationPanel,
    /data-vaa1-data-maturation-constellation-lane=\{constellationLane/,
    "Data Maturation panel must surface constellational co-occurrence as a lane",
  );

  assert.match(
    dataMaturationPanel,
    /data-vaa1-data-maturation-non-user-candidate-lane=\{nonUserCandidateLane/,
    "Data Maturation panel must surface non-user-confirmed candidate governance",
  );

  assert.match(
    dataMaturationPanel,
    /data-vaa1-data-maturation-audiovisual-source-sampling-lane=\{/,
    "Data Maturation panel must surface audiovisual source sampling as an operationalization gap",
  );

  assert.match(
    dataMaturationPanel,
    /source\.sourceSamples/,
    "Data Maturation panel must count explicit audiovisual source samples",
  );

  assert.match(
    dataMaturationPanel,
    /source\.audioSampleClouds/,
    "Data Maturation panel must count audio sample clouds as source sampling substrate",
  );

  assert.match(
    dataMaturationPanel,
    /data-vaa1-data-maturation-live-proliferation-bus-lane=\{/,
    "Data Maturation panel must surface the live proliferation bus as the v2 delivery requirement",
  );

  assert.match(
    dataMaturationPanel,
    /records=\{metrics\.governanceMatrixRows\.filter[\s\S]*data-vaa1-data-maturation-lane-record=\{row\.id\}[\s\S]*formatTimeRange\(row\.timeRange\)[\s\S]*row\.authority[\s\S]*row\.maturity/,
    "Maturation governance lanes must expose their existing operational records with time and authority",
  );

  assert.match(
    dataMaturationPanel,
    /No operational records are currently available\./,
    "empty governance lanes must report an honest unavailable state",
  );

  assert.match(
    dataMaturationPanel,
    /Matcher output[\s\S]*candidate-only[\s\S]*promotion decision exists/,
    "Data Maturation panel must preserve candidate-is-not-promotion governance language",
  );

  assert.match(
    dataMaturationPanel,
    /source\.evidenceProliferationMatches/,
    "Data Maturation panel must read proliferation matcher candidates",
  );

  assert.match(
    dataMaturationPanel,
    /corrections\.proliferation_decisions/,
    "Data Maturation panel must read durable proliferation decisions",
  );

  assert.match(
    dataMaturationPanel,
    /openGovernedPanel\("MeaningNetwork"\)/,
    "Data Maturation panel must link directly to the Meaning Network graph",
  );

  assert.match(
    dataMaturationPanel,
    /data-vaa1-data-maturation-governance-matrix="true"/,
    "Data Maturation panel must expose a governance matrix for inspectable mature claims and candidates",
  );

  assert.match(
    dataMaturationPanel,
    /data-vaa1-data-maturation-local-issue-drawer="true"/,
    "Data Maturation Inspect actions must resolve inside a local governance issue drawer",
  );

  assert.match(
    dataMaturationPanel,
    /data-vaa1-data-maturation-sticky-decision-drawer="true"/,
    "Maturation decision controls must stay visible while the analyst works down the queue",
  );

  assert.match(
    dataMaturationPanel,
    /data-vaa1-data-maturation-queue-filter=\{queue\}/,
    "Maturation must expose queue filters instead of forcing lane-to-matrix scrolling guesswork",
  );

  assert.ok(
    dataMaturationPanel.indexOf('data-vaa1-data-maturation-governance-matrix="true"') <
      dataMaturationPanel.indexOf('data-vaa1-data-maturation-lane={dataAttr}'),
    "Maturation must surface the active decision queue before explanatory governance lanes",
  );

  assert.match(
    dataMaturationPanel,
    /data-vaa1-data-maturation-governance-matrix="true"[\s\S]*data-vaa1-data-maturation-row-confirm="true"[\s\S]*data-vaa1-data-maturation-row-stage-annotation="true"[\s\S]*data-vaa1-data-maturation-row-defer="true"/,
    "The active queue itself must expose confirm, stage, and defer actions without requiring an upper-panel drawer jump",
  );

  assert.match(
    dataMaturationPanel,
    /const \[activeQueue, setActiveQueue\] = useState<MaturationQueue>\("confirmations"\)/,
    "Maturation must open on the mature-data confirmation queue rather than burying review work below manual anchors",
  );

  assert.match(
    dataMaturationPanel,
    /function searchRowTimeRange/,
    "Content Search review candidates must be converted into source-timed governance rows",
  );

  assert.match(
    dataMaturationPanel,
    /isConfirmableCluster[\s\S]*\? "confirmations"[\s\S]*: "patterns"/,
    "Maturation must separate explicit confirmable clusters from raw detected source patterns",
  );

  assert.match(
    dataMaturationPanel,
    /data-vaa1-data-maturation-quick-decision="stage-annotation"/,
    "Detected patterns must stage annotation instead of pretending to confirm mature data",
  );

  assert.match(
    dataMaturationPanel,
    /BBox confirmations/,
    "Maturation must expose the timebound BBox confirmation queue as a first-class surface",
  );

  assert.match(
    dataMaturationPanel,
    /manualVisualAnnotations\.forEach[\s\S]*governed-bbox:[\s\S]*governed label:[\s\S]*queue: "bbox"/,
    "the BBox view must include canonical governed manual BBoxes, not only detector candidates",
  );

  assert.match(
    dataMaturationPanel,
    /bboxConfirmationCandidate[\s\S]*detectedObjects[\s\S]*rawDetectedObjects/,
    "Maturation must harvest BBox confirmation rows from the same object detections used by the video overlay",
  );

  assert.match(
    dataMaturationPanel,
    /function buildBBoxConfirmationAggregates/,
    "BBox confirmation rows must be derived as individual detection evidence",
  );

  assert.match(
    dataMaturationPanel,
    /function bboxSpatialBucket/,
    "BBox confirmation aggregation must group untracked frame detections by coarse source-space position",
  );

  assert.match(
    dataMaturationPanel,
    /const spatialKey = bboxSpatialBucket\(bbox\)[\s\S]*timeRange\.start\.toFixed\(3\)/,
    "BBox confirmation identity must prioritize source time and coordinates",
  );

  assert.match(
    dataMaturationPanel,
    /Label candidate:[\s\S]*matures this detection only/,
    "a governed label may mature its individual detection without silently relabeling a track",
  );

  assert.match(
    dataMaturationPanel,
    /item\.candidate_id\)\.startsWith\("tracked_object:"\)[\s\S]*return/,
    "untrusted track hypotheses must stay out of the Maturation confirmation queue",
  );

  assert.match(
    dataMaturationPanel,
    /data-vaa1-data-maturation-context-menu="true"[\s\S]*Inspect detection[\s\S]*Jump to source[\s\S]*Open annotation sheet[\s\S]*Open traceback/,
    "Maturation rows must expose Datascene right-click evidence navigation",
  );

  assert.match(
    dataMaturationPanel,
    /canStageAnnotation: true[\s\S]*queue: "bbox"/,
    "BBox confirmation rows must be source-linked staging candidates, not mature proliferation confirmations",
  );

  assert.match(
    dataMaturationPanel,
    /audioProsodyCues[\s\S]*queue: "patterns"/,
    "Audio prosody detections must participate in the detected-pattern staging queue",
  );

  assert.match(
    dataMaturationPanel,
    /const selectGovernanceRow[\s\S]*openVideoAtTime\(videoId, row\.timestamp\)/,
    "Selecting a timebound governance row must immediately align the video panel to source time",
  );

  assert.match(
    dataMaturationPanel,
    /setRefreshNonce\(\(current\) => current \+ 1\)[\s\S]*analysisCorrectionsChanged/,
    "Maturation must listen for correction refresh events emitted by BBox/ROI or manual annotation saves",
  );

  assert.match(
    dataMaturationPanel,
    /VideoService\.getAnalysis\(videoId\)[\s\S]*\[refreshNonce, videoId\]/,
    "Maturation must reload when BBox/ROI or manual annotation saves emit correction refresh events",
  );

  assert.match(
    dataMaturationPanel,
    /setSelectedIssue\(issueFromQualityTicket\(ticket\)\)/,
    "Quality Agent Inspect must stay in Maturation before offering aligned panels",
  );

  assert.match(
    dataMaturationPanel,
    /data-vaa1-data-maturation-aligned-panel-action=\{panel\}/,
    "Aligned panels must remain explicit secondary actions from the local issue drawer",
  );

  assert.match(
    dataMaturationPanel,
    /data-vaa1-data-maturation-quick-decision-console="true"/,
    "Maturation Inspect must expose a local quick-decision console instead of only cross-panel navigation",
  );

  assert.match(
    dataMaturationPanel,
    /data-vaa1-data-maturation-quick-decision="confirm"/,
    "Maturation must provide a local Confirm proliferation action for anchored candidates",
  );

  assert.match(
    dataMaturationPanel,
    /data-vaa1-data-maturation-open-source-at-time="true"/,
    "Maturation must align the video panel through a source-time jump action",
  );

  assert.match(
    dataMaturationPanel,
    /data-vaa1-data-maturation-source-box-status=/,
    "Maturation must show whether the selected issue has BBox/ROI authority",
  );

  assert.match(
    dataMaturationPanel,
    /data-vaa1-data-maturation-cluster-scanner-context="true"/,
    "Maturation must expose candidate, cluster, and SOM/scanner context inside the local case drawer",
  );

  assert.match(
    dataMaturationPanel,
    /source_anchors:\s*\[/,
    "Local proliferation decisions must persist source anchors for timebound and coordinate-bound review",
  );

  assert.match(
    dataMaturationPanel,
    /projection_targets:\s*confirmed[\s\S]*"VideoPanel"[\s\S]*"Audio"[\s\S]*"Transcript"[\s\S]*proliferates_to:\s*confirmed/,
    "Confirmed proliferation must explicitly target source-timed panels as mature-data surfaces",
  );

  assert.match(
    dataMaturationPanel,
    /formatTimeRange\(row\.timeRange\)/,
    "Governance matrix rows must display source time before the analyst opens another panel",
  );

  assert.match(
    dataMaturationPanel,
    /formatBBox\(row\.bbox\)/,
    "Governance matrix rows must display BBox\\/ROI authority before the analyst opens another panel",
  );

  assert.match(
    dataMaturationPanel,
    /buildGovernanceMatrixRows\([\s\S]*manual_visual_annotations[\s\S]*proliferation_decisions[\s\S]*masterSchemaResolvedEvidence[\s\S]*evidenceProliferationMatches/,
    "governance matrix rows must be derived from manual anchors, durable decisions, mature evidence, and matcher candidates",
  );

  assert.match(
    dataMaturationPanel,
    /data-vaa1-data-maturation-quality-agent-tray="true"/,
    "Data Maturation panel must expose an audit-only Quality Agent review tray",
  );

  assert.match(
    dataMaturationPanel,
    /These tickets warn[\s\S]*They do not overwrite mature data/,
    "Quality Agent tray must remain audit-only and must not silently overwrite mature data",
  );

  assert.match(
    dataMaturationPanel,
    /candidate-without-decision-ledger/,
    "Quality Agent tray must flag candidate evidence without durable promotion/cancel/defer decisions",
  );

  assert.match(
    dataMaturationPanel,
    /source-sampling-not-operationalized/,
    "Quality Agent tray must flag missing audiovisual source sampling substrate",
  );

  assert.match(
    dataMaturationPanel,
    /function temporalCoverageAudit\([\s\S]*manual_visual_annotations[\s\S]*rawDetectedObjects[\s\S]*transcriptTimeline[\s\S]*sourceSamples/,
    "Data Maturation must audit temporal evidence coverage across annotations, detections, transcript, audio, and samples",
  );

  assert.match(
    dataMaturationPanel,
    /late-video-evidence-dropoff/,
    "Quality Agent tray must flag dramatic late-video evidence drop-off for review",
  );

  assert.match(
    apiService,
    /const artifactUrl = localAnalysisUrl\(analysisId, "\/download\/annotation_corrections"\)[\s\S]*method: "POST"[\s\S]*verificationResponse = await fetch\(localAnalysisUrl/,
    "Annotation correction saves must commit and verify through the canonical project-bound local sidecar",
  );

  assert.match(
    read("app/api/local-analysis/[analysisId]/download/[fileType]/route.ts"),
    /export async function POST[\s\S]*fileType !== "annotation_corrections"/,
    "Local saved analyses must accept annotation-corrections writes so BBox/ROI saves can close and refresh",
  );
  assert.match(
    read("app/api/local-analysis/[analysisId]/download/[fileType]/route.ts"),
    /annotation_corrections: corrections/,
    "Local annotation-corrections writes must project the committed corrections into the response",
  );
});

test("Narrative Agent panel lands mature-data proliferation provenance", () => {
  assert.match(
    masterSchemaPanel,
    /liveMatureDataProliferationAudit/,
    "Narrative Agent panel must read the live Mature Data Proliferation audit",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-proliferation-provenance="true"/,
    "Narrative Agent panel must expose a local provenance surface for identity proliferation",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-audiovisual-memory="true"/,
    "Narrative Agent provenance must explicitly surface audiovisual identity memory",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-multi-visual-samples="true"/,
    "Narrative Agent provenance must show that central characters can have multiple visual samples",
  );

  assert.match(
    masterSchemaPanel,
    /clothing, lighting, scale, and scene changes/,
    "Narrative Agent provenance must document appearance variation instead of treating one look as global identity",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-narrative-agent-constellational-matching-governance="true"/,
    "Narrative Agent panel must expose constellational matching governance alongside provenance",
  );

  assert.match(
    masterSchemaPanel,
    /narrativeAgentIdentityContinuityCandidates\(analysisData\)/,
    "Narrative Agent panel must surface continuity candidates created by the proliferation bus",
  );
});

test("Datascene Meaning Network remains available for mature scene presence proliferation", () => {
  assert.match(
    apiService,
    /datascene_meaning_network\?:\s*Record<string, unknown> \| null/,
    "frontend API status must expose the datascene meaning network artifact",
  );

  assert.match(
    videoService,
    /datasceneMeaningNetwork\?:\s*Record<string, unknown> \| null/,
    "analysis data must carry the datascene meaning network for panels",
  );

  assert.match(
    videoService,
    /datasceneMeaningNetwork:\s*status\.datascene_meaning_network \|\| null/,
    "video service must map backend datascene meaning network status into analysis data",
  );

  assert.match(
    videoService,
    /datascene_meaning_network:\s*status\.datascene_meaning_network \|\| null/,
    "raw analysis JSON must retain the datascene meaning network for traceback and downloads",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-panel-tools="true"/,
    "Meaning / Plot must surface the Meaning Network panel tooling contract",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-add-node="true"/,
    "Meaning Network tooling must support fast new-node creation",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-quick-confirm="true"/,
    "Meaning Network node markers must support fast manual confirmation",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-copy-anchor="true"/,
    "Meaning Network node markers must support copying known anchors",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-paste-anchor="true"/,
    "Meaning Network tooling must support pasting known nodes to new coordinates",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-edge-marker="true"/,
    "Meaning Network edge markers must stay visible and navigable",
  );

  assert.match(
    meaningPlotPanel,
    /onContextMenu=\{\(event\) => openMeaningNetworkEdgeContextMenu\(event, edge\)\}/,
    "Meaning Network graph edges must expose the same VAA1 context menu workflow as nodes",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-context-matcher="true"/,
    "Meaning Network node and edge context menus must expose focused matcher discovery",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-matcher-source-preview="true"/,
    "Matcher candidates must expose source-video previews for analyst verification",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-matcher-thumbnail-grid="true"/,
    "Matcher candidates must render as a large checkable thumbnail gallery",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-matcher-visual-gallery="true"/,
    "Matcher review must provide a visual-identity-first evidence filter",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-matcher-section=\{section\.dataAttribute\}/,
    "Matcher review must separate known samples, confirmable detections, and contextual support",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-matcher-constellation-memory="true"/,
    "Matcher review must expose mature constellation memory when confirmed anchors affect candidate confidence",
  );

  assert.match(
    meaningPlotPanel,
    /meaningNetworkMatcherCandidateRole\(item\.candidate\) === "identity_candidate"/,
    "Only explicit identity candidates may enter the governed matcher decision ledger",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-matcher-preview-bbox="true"/,
    "Visual matcher previews must render linked normalized BBox geometry when available",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-matcher-second-screen="true"/,
    "Matcher candidates must support opening linked source video on a second panel",
  );

  assert.match(
    meaningPlotPanel,
    /setMeaningNetworkMatcherSelections/,
    "Matcher review must stage several candidate decisions before persistence",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-matcher-save-round="true"/,
    "Matcher review must save one governed multi-candidate review round",
  );

  assert.match(
    meaningPlotPanel,
    /"user_confirmed_truth"/,
    "Confirmed matcher candidates must become user-confirmed truth before propagation",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-graph-panel="true"/,
    "Meaning Network must render as a graph panel, not only as a row of buttons",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-graph-node="true"/,
    "Meaning Network graph nodes must be visible interactive markers",
  );

  assert.match(
    meaningPlotPanel,
    /onContextMenu=\{\(event\) => openMeaningNetworkNodeContextMenu\(event, node\)\}/,
    "Meaning Network graph nodes must replace the browser context menu with VAA1 analyst tools",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-context-menu="true"/,
    "Meaning Network right-click must open a VAA1 context menu",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-context-copy-item="true"/,
    "Meaning Network context menu must copy whole nodes or edges",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-context-copy-content="true"/,
    "Meaning Network context menu must copy node or edge content separately from the graph item",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-context-paste-content="true"/,
    "Meaning Network context menu must paste copied content onto existing nodes",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-context-traceback="true"/,
    "Meaning Network context menu must expose traceback as a first-class analyst action",
  );

  assert.match(
    meaningPlotPanel,
    /openMeaningNetworkTraceback[\s\S]*tracebackOpenRequested/,
    "Meaning Network traceback context actions must open the shared traceback drawer",
  );

  assert.match(
    meaningPlotPanel,
    /quickConfirmMeaningNetworkNode/,
    "Meaning Network nodes must offer a quick confirm control for analyst maturation",
  );

  assert.match(
    meaningPlotPanel,
    /meaning-network-quick-confirm/,
    "Meaning Network quick confirm must persist as a governed proliferation decision",
  );

  assert.match(
    meaningPlotPanel,
    /authority_level:\s*"manual_confirmation"/,
    "Meaning Network quick confirm must persist manual confirmation authority",
  );

  assert.match(
    meaningPlotPanel,
    /raw_detection_retained_as:\s*"traceback_only"/,
    "Meaning Network quick confirm must preserve old detector state as traceback rather than active truth",
  );

  assert.match(
    meaningPlotPanel,
    /VideoService\.saveAnnotationCorrections[\s\S]*VideoService\.refreshAnalysis/,
    "Meaning Network quick confirm must refresh mature projections after saving governed corrections",
  );

  assert.match(
    meaningPlotPanel,
    /masterRecordToMeaningNode/,
    "Meaning Network must surface Master Schema records as graph and timeline nodes",
  );

  assert.match(
    meaningPlotPanel,
    /master_schema_narrative_agents/,
    "Meaning Network must group Master Schema Narrative Agent nodes for review",
  );

  assert.match(
    meaningPlotPanel,
    /master_schema_objects/,
    "Meaning Network must group Master Schema object nodes for review",
  );

  assert.match(
    meaningPlotPanel,
    /tracks_same_entity_as/,
    "Meaning Network must expose probable object-agent continuity relations",
  );

  assert.match(
    meaningPlotPanel,
    /function dedupeMeaningNetworkEdges\(edges: MeaningNetworkEdge\[\]\): MeaningNetworkEdge\[\][\s\S]*const byId = new Map<string, MeaningNetworkEdge>/,
    "Meaning Network edges must be deduped before rendering so duplicate edge ids do not flood React with key warnings",
  );

  assert.match(
    meaningPlotPanel,
    /dedupeMeaningNetworkEdges\(\[[\s\S]*\.\.\.masterSchemaMeaningEdges,[\s\S]*\.\.\.\(\(datasceneMeaningNetwork\?\.meaning_network\?\.edges \|\| \[\]\) as MeaningNetworkEdge\[\]\),[\s\S]*\.\.\.draftMeaningNetworkEdges/,
    "Meaning Network must dedupe merged Master Schema, Datascene, and draft edge sources through one shared edge list",
  );

  assert.match(
    meaningPlotPanel,
    /dedupeMeaningNetworkEvidenceRefs\(\[[\s\S]*\.\.\.\(existing\.evidence_refs \|\| \[\]\),[\s\S]*\.\.\.\(normalizedEdge\.evidence_refs \|\| \[\]\),/,
    "Meaning Network edge dedupe must preserve evidence and traceback refs instead of dropping duplicate-edge provenance",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-whole-timeline="true"/,
    "Meaning Network must provide a whole timeline view over governed scenes and evidence",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-scene-timeline="true"/,
    "Meaning Network must provide a closer scene timeline view",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-character-timeline="true"/,
    "Meaning Network must provide Narrative Agent timeline views",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-expanded=\{meaningNetworkExpanded \? "true" : "false"\}/,
    "Meaning Network must support a larger workbench mode for holistic timeline review",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-scrollable-graph="true"/,
    "Meaning Network graph must be scrollable when mature evidence density grows",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-bounded-workbench="true"/,
    "Embedded Meaning Network workbench must stay internally scrollable in crowded layouts",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-plot-panel-scroll="true"/,
    "Meaning / Plot must expose panel-level scrolling so lower evidence surfaces remain reachable",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-sticky-action-rail="true"/,
    "Meaning Network lower action affordances must remain reachable when the graph is crowded",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-continuity-lane="true"/,
    "Meaning Network must expose a continuity lane for candidate, confirmed, rejected, and conflict edges",
  );

  assert.match(
    meaningPlotPanel,
    /function meaningNetworkContinuityState[\s\S]*candidate_continuity[\s\S]*confirmed_continuity[\s\S]*rejected_continuity[\s\S]*conflict|function meaningNetworkContinuityState[\s\S]*rejected_continuity[\s\S]*conflict[\s\S]*confirmed_continuity[\s\S]*candidate_continuity/,
    "Meaning Network continuity rows must keep continuity states separate from BBox relabel authority",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-narrative-agent-appearance-table="true"/,
    "Meaning Network workbench must expose a Narrative Agent appearance review table",
  );

  assert.match(
    meaningPlotPanel,
    /type NarrativeAgentAppearanceReviewRow = \{[\s\S]*state: "confirmed" \| "candidate" \| "conflict"/,
    "Narrative Agent appearance rows must distinguish confirmed, candidate, and conflict appearances",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-narrative-agent-semantic-readiness="true"/,
    "Meaning Network workbench must expose Narrative Agent semantic readiness",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-narrative-agent-visual-pattern-samples="true"/,
    "Narrative Agent semantic readiness must surface visual pattern sample status from the start",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-narrative-agent-audio-pattern-samples="true"/,
    "Narrative Agent semantic readiness must surface audio pattern sample status from the start",
  );

  assert.match(
    meaningPlotPanel,
    /NARRATIVE_AGENT_VOCAL_AFFECT_REGISTRY[\s\S]*positive:\s*\[[\s\S]*negative:\s*\[[\s\S]*regulating:\s*\[[\s\S]*ambivalent:\s*\[/,
    "Narrative Agent vocal-affect readiness must keep positive, negative, regulating, and ambivalent registries on equal footing",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-narrative-agent-balanced-vocal-affect-registry="true"/,
    "Narrative Agent semantic readiness must visibly reject a stress/emphasis-only audio-affect model",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-narrative-agent-master-time-contract="true"/,
    "Narrative Agent semantic readiness must state that visual, vocal, transcript, and scene presence evidence share Master time",
  );

  assert.match(
    meaningPlotPanel,
    /masterTimeLabel:\s*row\.timeLabel/,
    "Narrative Agent semantic readiness rows must derive their Master time label from the source evidence time label",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-narrative-agent-transcript-interpretation-samples="true"/,
    "Narrative Agent semantic readiness must include transcript interpretation samples on the same Master time surface",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-narrative-agent-scene-presence-prose="true"/,
    "Narrative Agent semantic readiness must include simple scene-presence prose",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-node-list-scroll="true"/,
    "Meaning Network node marker lists must be independently scrollable when hundreds of detections surface",
  );

  assert.match(
    meaningPlotPanel,
    /reviewableMeaningNetworkNodes\.map/,
    "Meaning Network node marker lists must not be hard-capped before scrolling can reveal all reviewable nodes",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-edge-list-scroll="true"/,
    "Meaning Network edge marker lists must be independently scrollable when hundreds of detections surface",
  );

  assert.match(
    meaningPlotPanel,
    /reviewableMeaningNetworkEdges\.map/,
    "Meaning Network edge marker lists must not be hard-capped before scrolling can reveal all reviewable edges",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-resizable-workspace=\{meaningNetworkExpanded \? "true" : "false"\}/,
    "Meaning Network expanded mode must behave as a resizable workspace, not a cramped embedded strip",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-open-own-panel="true"/,
    "Meaning Network must expose a fullscreen workspace affordance",
  );

  assert.match(
    meaningPlotPanel,
    /onClick=\{\(\) => setMeaningNetworkExpanded\(true\)\}[\s\S]{0,500}data-vaa1-meaning-network-fullscreen-preserves-instance="true"/,
    "Meaning Network fullscreen must expand the mounted graph instance so loaded data and review state survive",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-wheel-zoom="true"/,
    "Meaning Network graph must support mouse-wheel zoom for close inspection",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-zoom-controls="true"/,
    "Meaning Network graph must expose non-wheel zoom controls",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-zoom-in="true"/,
    "Meaning Network graph must expose zoom-in control",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-zoom-out="true"/,
    "Meaning Network graph must expose zoom-out control",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-paintable-scene="true"/,
    "Meaning Network scenes must render as paintable timeline spans, not only isolated nodes",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-node-presence-bar="true"/,
    "Meaning Network graph nodes must render time-anchored presence bars",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-stretchable-node-presence="true"/,
    "Meaning Network node presence bars must expose stretch handles for analyst duration correction",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-draggable-node-presence="true"/,
    "Meaning Network node presence bars must be draggable along the scene timeline",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-single-click-selects="true"/,
    "Meaning Network graph nodes must select and activate handles on single click instead of opening another panel",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-single-click-source-verifies="true"/,
    "Meaning Network graph nodes must remain attached to video source verification on single click",
  );

  assert.match(
    meaningPlotPanel,
    /meaningNetworkVerificationRange/,
    "Meaning Network navigation must resolve source time from evidence, mature presence intervals, or active scene fallback",
  );

  assert.match(
    meaningPlotPanel,
    /meaningNetworkSourceVerified/,
    "Meaning Network source verification must emit a traceable event before source-missing review",
  );

  assert.match(
    meaningPlotPanel,
    /range_source/,
    "Meaning Network source verification must identify whether the timestamp came from source evidence or a governed presence override",
  );

  assert.match(
    meaningPlotPanel,
    /source_traceback_refs/,
    "Meaning Network source verification must preserve traceback references for mature proliferation",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-source-verifying-click="true"/,
    "Meaning Network presence bars must seek the source video when clicked",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-double-click-opens-sheet="true"/,
    "Meaning Network nodes and edges must advertise double-click sheet navigation",
  );

  assert.match(
    meaningPlotPanel,
    /generic_narrative_agent_view_opened:\s*false/,
    "Double-clicking a Meaning Network node or edge must not open the general Narrative Agent overview",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-sheet="true"/,
    "Double-clicking a Meaning Network node or edge must open a specific Meaning Sheet",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-sheet-specific-storyline="true"/,
    "Narrative Agent node sheets must expose a specific storyline leaf action",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-agent-annotation-card="true"/,
    "Narrative Agent nodes must open an annotation card in the Meaning Network sheet",
  );

  assert.match(
    meaningPlotPanel,
    /narrativeAgentAnnotationCardRowsForNode[\s\S]*characterTimelineGroups[\s\S]*renamedMeaningNetworkMarkers/,
    "Narrative Agent annotation cards must gather related detections and annotations for the selected node",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-agent-annotation-card-row=\{row\.state\}/,
    "Narrative Agent annotation cards must render each related detection or annotation as an inspectable row",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-agent-annotation-card-jump="true"[\s\S]*navigateToMeaningNetworkEvidence\(row\.node\)/,
    "Narrative Agent annotation card rows must jump back to their source evidence",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-agent-annotation-card-confirm="true"[\s\S]*quickConfirmMeaningNetworkNode\(row\.node\)/,
    "Narrative Agent annotation card rows must allow confirmation through the existing governed node save path",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-agent-annotation-card-edit="true"[\s\S]*renameMeaningNetworkNode\(row\.node\)/,
    "Narrative Agent annotation card rows must expose an edit action for the linked node label",
  );

  assert.match(
    meaningPlotPanel,
    /focusNarrativeAgentNodeId[\s\S]*focusNarrativeAgentLabel/,
    "Meaning Network must accept a focused Narrative Agent request from the Narrative Agent graph",
  );

  assert.match(
    meaningPlotPanel,
    /openNarrativeAgentAnnotationCardForRequest[\s\S]*setMeaningNetworkViewMode\("graph"\)[\s\S]*setSelectedMeaningNetworkNodeId\(node\.node_id\)[\s\S]*setMeaningNetworkSheet\(\{ kind: "node", node \}\)/,
    "Meaning Network must focus the selected Narrative Agent node sheet as an annotation card without forcing a full-screen graph",
  );

  assert.doesNotMatch(
    meaningPlotPanel,
    /openNarrativeAgentAnnotationCardForRequest[\s\S]{0,900}setMeaningNetworkExpanded\(true\)/,
    "Narrative Agent graph annotation-card requests must not trap the dashboard in the expanded Meaning Network overlay",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-close-overlay="true"/,
    "Expanded Meaning Network graph must expose an in-panel close control",
  );

  assert.match(
    meaningPlotPanel,
    /closeMeaningNetworkOverlay[\s\S]*setMeaningNetworkExpanded\(false\)[\s\S]*meaningNetworkOverlayClosed/,
    "Meaning Network graph close must collapse the overlay and emit a traceable close event",
  );

  assert.match(
    meaningPlotPanel,
    /event\.key !== "Escape"[\s\S]*closeMeaningNetworkOverlay\(\)/,
    "Expanded Meaning Network graph must close with Escape when focus is not in an editor field",
  );

  assert.match(
    meaningPlotPanel,
    /eventBus\.on\("narrativeAgentGraphAnnotationCardRequested", handler\)/,
    "Meaning Network must listen for Narrative Agent graph annotation-card requests",
  );

  assert.match(
    meaningPlotPanel,
    /meaningNetworkNarrativeAgentAnnotationCardOpened/,
    "Meaning Network must emit a traceable event when a Narrative Agent graph request opens the annotation card",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-edge-explanation="true"/,
    "Meaning Network edge sheets must expose a plain-language edge explanation",
  );

  assert.match(
    meaningPlotPanel,
    /persistMeaningNetworkEdgeDecision[\s\S]*proliferation_decisions/,
    "Meaning Network edge confirm or reject actions must persist as governed correction decisions",
  );

  assert.match(
    meaningPlotPanel,
    /plain_language_meaning/,
    "Meaning Network edge decisions must preserve the analyst-facing edge reading",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-sfl-sheet="true"/,
    "Meaning Network node and edge sheets must expose SFL reading confirmation controls",
  );

  assert.match(
    meaningPlotPanel,
    /type MeaningNetworkInterpretiveReadingRecord = \{[\s\S]*schema:\s*"vaa1\.meaning_network_interpretive_reading\.v1"[\s\S]*reading_id:\s*string;[\s\S]*target_kind:[\s\S]*taxonomy_path:\s*string;[\s\S]*plain_language_meaning:\s*string;[\s\S]*source_traceback_refs:\s*string\[\];[\s\S]*user_correction_stands:\s*true/,
    "Meaning Network readings must persist as complete governed reading schemas, not partial SFL fragments",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-reading-ledger="true"/,
    "Meaning Network sheets must render a ledger of multiple saved readings for the same node or edge",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-reading-add-candidate="true"/,
    "Meaning Network sheets must let analysts add candidate readings without excluding other reading categories",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-reading-row="ideational"[\s\S]*data-vaa1-meaning-network-reading-row="interpersonal"[\s\S]*data-vaa1-meaning-network-reading-row="textual"[\s\S]*data-vaa1-meaning-network-reading-row="virtues"[\s\S]*data-vaa1-meaning-network-reading-row="vices"/,
    "Meaning Network sheets must expose every main reading category as its own operational row",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-reading-row="interpersonal"[\s\S]*Relation[\s\S]*Judgement group[\s\S]*Judgement value/,
    "Meaning Network interpersonal readings must align relation, judgement group, and judgement value subcategory controls",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-compact-source="true"[\s\S]*data-vaa1-meaning-network-compact-traceback="true"/,
    "Meaning Network source verification and traceback must stay compact metadata, not large widgets",
  );

  assert.match(
    meaningPlotPanel,
    /decision_id:\s*`meaning-network-reading:\$\{readingRecord\.reading_id\}`[\s\S]*candidate_id:\s*readingRecord\.reading_id/,
    "Meaning Network reading decisions must be keyed by a complete reading id so one node can hold several readings",
  );

  assert.doesNotMatch(
    meaningPlotPanel,
    /decision_id:\s*`meaning-network-sfl:\$\{kind\}:\$\{id\}`/,
    "Meaning Network readings must not use one overwrite-prone SFL decision id per node",
  );

  assert.match(
    meaningPlotPanel,
    /type MeaningNetworkReadingDecision = "confirmed" \| "canceled" \| "deferred" \| "inspected"/,
    "Meaning Network reading saves must distinguish candidate, confirmed, rejected, and deferred schema states",
  );

  assert.match(
    meaningPlotPanel,
    /maturity_result:\s*meaningNetworkReadingMaturityResult\(decision\)/,
    "Meaning Network reading maturity results must be derived from the reading decision, not a binary SFL category",
  );

  assert.match(
    meaningPlotPanel,
    /const isConfirmedReading = decision === "confirmed"[\s\S]*proliferation_allowed:\s*isConfirmedReading/,
    "Meaning Network candidate readings must stay complete but must not proliferate until confirmed",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-reading-row="vices"[\s\S]*Vice family[\s\S]*Vice axis[\s\S]*Vice value/,
    "Meaning Network sheets must expose vices as a main category with aligned subcategory controls",
  );

  assert.match(
    meaningPlotPanel,
    /MEANING_NETWORK_SFL_VICE_FAMILY_LABELS[\s\S]*meaningNetworkViceAxisLabel[\s\S]*data-vaa1-meaning-network-sfl-vice-family-select/,
    "Meaning Network vice rows must surface vice-facing family and axis attributes, not virtue-facing labels",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-sfl-confirmation-relation-select="true"/,
    "Meaning Network SFL sheets must expose confirm/reject/alignment relations from the schema",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-sfl-judgement-group-select="true"/,
    "Meaning Network SFL sheets must route interpersonal readings through judgement groups",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-sfl-virtue-family-select="true"/,
    "Meaning Network SFL sheets must route virtue readings through virtue families",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-sfl-virtue-axis-select="true"/,
    "Meaning Network SFL sheets must route virtue readings through virtue axes",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-sfl-virtue-vice-select="true"[\s\S]*data-vaa1-meaning-network-sfl-vice-value-select="true"/,
    "Meaning Network SFL sheets must let analysts select virtue and vice values separately",
  );

  assert.match(
    meaningPlotPanel,
    /persistMeaningNetworkSflDecision[\s\S]*proliferation_decisions/,
    "Meaning Network SFL confirmations must persist as governed correction decisions",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-proliferation-feedback="true"/,
    "Meaning Network confirmations must show a visible saved/proliferation receipt",
  );

  assert.match(
    meaningPlotPanel,
    /Data Maturity Proliferation/,
    "Meaning Network save feedback must explicitly name the Data Maturity Proliferation regime",
  );

  assert.match(
    meaningPlotPanel,
    /resetMeaningNetworkReviewFrame[\s\S]*setMeaningNetworkSheet\(null\)[\s\S]*setSelectedMeaningNetworkNodeId\(null\)[\s\S]*setMeaningNetworkViewMode\("graph"\)/,
    "Meaning Network saves must clear the active node or sheet and return the workbench to the basic graph view",
  );

  assert.match(
    meaningPlotPanel,
    /candidate_reading_contributes_to_plot_structure/,
    "Confirmed SFL readings must be marked as contributing to Plot Structure",
  );

  assert.match(
    meaningPlotPanel,
    /taxonomy_path/,
    "Confirmed SFL readings must persist their full schema taxonomy path",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-active-handle=\{selected \? "true" : "false"\}/,
    "Meaning Network handle visibility must be governed by active node selection",
  );

  assert.match(
    meaningPlotPanel,
    /persistMeaningNetworkPresenceInterval/,
    "Dragged Meaning Network presence intervals must persist as mature correction records",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-master-schema-presence-anchor="true"/,
    "Meaning Network presence bars must be framed as Master Schema presence anchors",
  );

  assert.match(
    meaningPlotPanel,
    /meaningNetworkNodePriority/,
    "Meaning Network graph density control must preserve scenes and on-camera agents before spoken-word crowding",
  );

  assert.match(
    meaningPlotPanel,
    /meaningNetworkCanonicalNodeType/,
    "Meaning Network lane routing must normalize backend node type variants before deciding on-camera agent lanes",
  );

  assert.match(
    meaningPlotPanel,
    /narrativeAgentProfileToMeaningNode/,
    "Meaning Network must seed on-camera Narrative Agent lanes from governed Narrative Agent profiles",
  );

  assert.match(
    meaningPlotPanel,
    /narrative_agent_profile_id/,
    "Meaning Network presence intervals must retain the governed Narrative Agent profile id for Master Schema sync",
  );

  assert.match(
    meaningPlotPanel,
    /master_schema_surface:\s*"narrative_agent_profile_annotations"/,
    "Narrative Agent presence edits must point back to the Master Schema Narrative Agent profile surface",
  );

  assert.match(
    meaningPlotPanel,
    /narrativeAgentProfilePresenceUpdated/,
    "Meaning Network edits must notify Narrative Agent profile/card surfaces after Master Schema presence updates",
  );

  assert.match(
    meaningPlotPanel,
    /meaningNetworkPresenceHandleScrubbed/,
    "Meaning Network presence handles must scrub the source video while an analyst drags timing",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-handle-live-video-scrub="true"/,
    "Meaning Network presence handles must advertise live video scrubbing",
  );

  assert.match(
    meaningPlotPanel,
    /eventBus\.on\("analysisCorrectionsChanged", correctionsHandler\)/,
    "Meaning / Plot must refresh when other panels commit Master Schema correction updates",
  );

  assert.match(
    sourceMediaPanel,
    /eventBus\.on\("narrativeAgentProfilePresenceUpdated", metadataHandler\)/,
    "Narrative Agent profile cards must refresh when Meaning Network presence edits update profile timing",
  );

  assert.match(
    sourceMediaPanel,
    /data-vaa1-narrative-agent-card-presence-from-meaning-network="true"/,
    "Narrative Agent profile cards must display Meaning Network handle-derived presence intervals",
  );

  assert.match(
    sourceMediaPanel,
    /apiService\.getAnnotationCorrections\(videoId\)/,
    "Narrative Agent profile cards must read Master Schema correction intervals, not only local metadata",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-master-schema-presence-interval-sync="true"/,
    "Master Schema subjects must expose Meaning Network presence interval synchronization",
  );

  assert.match(
    masterSchemaPanel,
    /master_schema_presence_intervals/,
    "Master Schema panel must read canonical presence intervals from annotation corrections",
  );

  assert.match(
    meaningPlotPanel,
    /lane_id:\s*"on_camera_agents"/,
    "Narrative Agent profile nodes must be explicitly routed to the on-camera agents lane",
  );

  assert.match(
    layoutHost,
    /registerComponentFactoryFunction\(\s*"MeaningNetwork"/,
    "Meaning Network must be available as its own GoldenLayout panel, not only an embedded subfield",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-dedicated-panel=\{dedicatedMeaningNetworkPanel \? "true" : "false"\}/,
    "Meaning Network dedicated panel mode must advertise its full-panel state",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-video-sync-cursor="true"/,
    "Meaning Network must expose a timeline cursor synchronized with the video",
  );

  assert.match(
    meaningPlotPanel,
    /meaningNetworkCursorChanged/,
    "Meaning Network cursor movement must emit a sync event for graph-video navigation",
  );

  assert.match(
    meaningPlotPanel,
    /off_camera_presence/,
    "Meaning Network must support off-camera or presumed scene presence tracks",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-add-lane="true"/,
    "Meaning Network must allow analysts to add custom timeline lanes",
  );

  assert.match(
    meaningPlotPanel,
    /spoken_word[\s\S]*prosody/,
    "Meaning Network must place spoken word and prosody evidence onto the shared timeline",
  );

  assert.match(
    apiService,
    /master_schema_presence_intervals\?:/,
    "annotation corrections must persist Master Schema presence intervals",
  );

  assert.match(
    apiService,
    /source_verification_status\?:/,
    "persisted Master Schema presence intervals must carry source verification status",
  );

  assert.match(
    apiService,
    /source_evidence_refs\?:/,
    "persisted Master Schema presence intervals must carry source evidence references",
  );

  assert.match(
    apiService,
    /source_traceback_refs\?:/,
    "persisted Master Schema presence intervals must carry source traceback references",
  );

  assert.match(
    apiService,
    /meaning_network_custom_lanes\?:/,
    "annotation corrections must persist analyst-defined Meaning Network lanes",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-show-all-scenes="true"/,
    "Meaning Network must let analysts reset scene focus after isolating a scene",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-add-scene="true"/,
    "Meaning Network must expose a navigable add-scene operation",
  );

  assert.match(
    meaningPlotPanel,
    /data-vaa1-meaning-network-delete-scene="true"/,
    "Meaning Network must expose a navigable delete-scene operation",
  );

  assert.match(
    meaningPlotPanel,
    /meaningNetworkEvidenceTimeRange/,
    "Meaning Network node and edge markers must only navigate to video when a real source time range exists",
  );

  assert.match(
    meaningPlotPanel,
    /meaningNetworkSourceAnchorMissing/,
    "Meaning Network must route source-missing nodes to governed review instead of fake frame zero",
  );

  assert.match(
    meaningPlotPanel,
    /fallbackPanel:\s*"MeaningNetworkSheet"/,
    "Source-missing Meaning Network nodes must stay in the node or edge sheet instead of opening a dead Master Schema view",
  );

  assert.match(
    meaningPlotPanel,
    /generic_master_schema_view_opened:\s*false/,
    "Source-missing Meaning Network navigation must not open the generic Master Schema panel",
  );

  assert.match(
    meaningPlotPanel,
    /meaningNetworkLayoutSceneFallback/,
    "Meaning Network graph layout must only use scene fallback while a scene timeline or scene focus is active",
  );

  assert.match(
    meaningPlotPanel,
    /timelineDomain/,
    "Meaning Network graph layout must keep a whole-media time domain separate from focused scene fallback",
  );

  assert.doesNotMatch(
    meaningPlotPanel,
    /if \(!range && isNarrativeAgentMeaningNode\(node\)\) \{\s*return true;\s*\}/,
    "Untimed Narrative Agent nodes must not be treated as overlapping every scene",
  );
});

test("BBox/ROI editor behaves as an evidence navigation hub", () => {
  assert.match(
    videoPanel,
    /data-vaa1-bbox-roi-evidence-hub="true"/,
    "BBox/ROI editor must expose the evidence navigation hub surface",
  );

  assert.match(
    videoPanel,
    /BBOX_ROI_EVIDENCE_HUB_SECTIONS[\s\S]*Evidence[\s\S]*Narrative Agent[\s\S]*Relations[\s\S]*Traceback & Authority[\s\S]*Operations/,
    "BBox/ROI hub must group actions by evidence dimensions instead of one flat category menu",
  );

  assert.match(
    videoPanel,
    /selectedEditUsesNarrativeAgentPicker\s*=[\s\S]*edit\.category === "Identification"/,
    "BBox/ROI Narrative Agent choices must be gated to Identification work",
  );

  assert.match(
    videoPanel,
    /data-vaa1-bbox-roi-open-evidence-label="true"/,
    "BBox/ROI non-agent categories must keep a generic evidence-label input",
  );

  assert.match(
    videoPanel,
    /data-vaa1-native-open-evidence-label="true"/,
    "native OBJ/OCR/custom annotations must keep generic evidence labels instead of character pickers",
  );

  assert.match(
    videoPanel,
    /BBOX_ROI_RELATION_QUICK_ACTIONS[\s\S]*speaking to[\s\S]*flirting with[\s\S]*making out with[\s\S]*leading[\s\S]*cooperating with/,
    "BBox/ROI hub must expose relational quick actions across positive, intimate, and analytic social phenomena",
  );

  assert.match(
    videoPanel,
    /BBOX_ROI_ACTION_QUICK_ACTIONS[\s\S]*sitting[\s\S]*walking[\s\S]*driving\/riding[\s\S]*running[\s\S]*swimming[\s\S]*jumping[\s\S]*climbing[\s\S]*pulling[\s\S]*taking[\s\S]*handing/,
    "BBox/ROI hub must expose basic action and movement quick annotations",
  );

  assert.match(
    videoPanel,
    /quickAnnotations:[\s\S]*\[\]/,
    "BBox/ROI quick annotations must default to an additive empty set",
  );

  assert.match(
    videoPanel,
    /data-vaa1-quick-annotation-active=\{active \? "true" : "false"\}/,
    "BBox/ROI quick annotations must show their active multi-select state",
  );

  assert.match(
    videoPanel,
    /quickAnnotations:\s*edit\.quickAnnotations/,
    "Saved BBox/ROI manual confirmation must persist additive quick annotations",
  );

  assert.match(
    bboxAuthority,
    /quick_annotations:\s*quickAnnotations/,
    "Shared BBox/ROI authority builder must persist additive quick annotations",
  );

  assert.match(
    videoPanel,
    /applyScope:[\s\S]*"this_interval_only"/,
    "BBox/ROI manual correction scope must default to this interval only",
  );

  assert.match(
    bboxAuthority,
    /apply_scope:\s*applyScope/,
    "Saved BBox/ROI manual confirmation must persist the selected apply scope",
  );

  assert.match(
    videoPanel,
    /scopeRequiresConfirmation[\s\S]*window\.confirm/,
    "Dangerous BBox/ROI propagation scopes must require explicit confirmation",
  );

  assert.match(
    bboxAuthority,
    /manual_confirmation_event[\s\S]*manual_bbox_roi_confirmation[\s\S]*old_states_retained_as:\s*"traceback_provenance"/,
    "BBox/ROI saves must record manual confirmation events and retain old history as traceback provenance",
  );

  assert.match(
    videoPanel,
    /nativeVisualAnnotationSaved/,
    "saving a native visual annotation must emit a live update event for mature downstream surfaces",
  );

  assert.match(
    videoPanel,
    /meaningNetworkPresenceManualOverlays/,
    "Video panel must surface source-anchored Meaning Network presence intervals as governed BBox overlays",
  );

  assert.match(
    videoPanel,
    /meaning_network_presence_interval/,
    "Meaning Network-derived video BBoxes must retain their presence interval provenance",
  );

  assert.match(
    meaningPlotPanel,
    /eventBus\.on\("nativeVisualAnnotationSaved", handler\)/,
    "Meaning Network must consume native annotation saves as live node updates",
  );

  assert.match(
    meaningPlotPanel,
    /manual_visual_annotations/,
    "Meaning Network live native annotation nodes must point back to the Master Schema manual annotation surface",
  );

  assert.doesNotMatch(
    videoPanel,
    /const visibleTime =\s*const visibleTime =/,
    "BBox/ROI interaction timing must not contain duplicate ghost refresh/timing declarations",
  );

  assert.match(
    videoPanel,
    /useVisibleObjectTime[\s\S]*overlay\.modality === "object"/,
    "Object BBox/ROI correction timing must prefer the visible interaction time when detector bounds are stale",
  );

  assert.match(
    videoPanel,
    /setSelectedWorkspaceAnnotationId\(null\)/,
    "Saved manual BBox/ROI corrections must clear selected workspace state after persistence",
  );

  assert.match(
    videoPanel,
    /setSelectedOverlayKey\(null\)/,
    "Saved manual BBox/ROI corrections must close the active overlay instead of falling back to stale detector labels",
  );

  assert.match(
    videoPanel,
    /masterSchemaManualCorrectionCommitted[\s\S]*partial_propagation_allowed:\s*false/,
    "Manual BBox/ROI corrections must emit a Master Schema propagation event that disallows partial propagation",
  );

  assert.match(
    annotationCorrections,
    /buildMasterSchemaPresenceIntervalForManualAnnotation/,
    "Manual BBox/ROI corrections must be able to create the Master Schema presence anchor they feed",
  );

  assert.match(
    annotationCorrections,
    /manualVisualAnnotationPresenceNodeId/,
    "Manual BBox/ROI and Meaning Network presence intervals must share a stable node id rhythm",
  );

  assert.match(
    videoPanel,
    /upsertMasterSchemaPresenceIntervalForManualAnnotation\([\s\S]*upsertManualVisualAnnotation\(/,
    "BBox/ROI saves must update manual visual annotations and Master Schema presence intervals together",
  );

  assert.match(
    videoPanel,
    /interval\.source_evidence_refs\?\.some\([\s\S]*manual_visual_annotation/,
    "Video BBox visibility must honor Master Schema presence anchors linked to manual annotations regardless of source panel",
  );

  assert.match(
    meaningPlotPanel,
    /const sourceEvidenceRefs = interval\.source_evidence_refs\?\.length[\s\S]*interval\.source_evidence_refs/,
    "Meaning Network nodes rebuilt from Master Schema intervals must keep the original BBox evidence refs",
  );

  assert.match(
    meaningPlotPanel,
    /retimeManualVisualAnnotationsFromPresenceInterval\([\s\S]*nextCorrectionsBase,[\s\S]*interval/,
    "Meaning Network handle edits must retime linked manual BBox annotations while persisting Master Schema intervals",
  );

  assert.match(
    annotationCorrections,
    /master_schema_presence_interval_id:[\s\S]*interval\.id/,
    "Manual BBox annotations retimed from Master Schema must remember the governing presence interval",
  );

  assert.match(
    annotationCorrections,
    /removeManualVisualAnnotation[\s\S]*master_schema_presence_intervals:[\s\S]*manualVisualAnnotationPresenceIntervalId\(entryId\)[\s\S]*manual_visual_annotation/,
    "Removing a manual BBox must remove its Master Schema presence anchor so Meaning Network cannot keep a ghost interval",
  );

  assert.match(
    videoPanel,
    /restoreEvidenceToAnalysis[\s\S]*upsertMasterSchemaPresenceIntervalForManualAnnotation\([\s\S]*upsertManualVisualAnnotation/,
    "Restoring raw/provenance evidence must create a manual BBox and Master Schema presence anchor together",
  );

  assert.match(
    videoPanel,
    /restoreEvidenceToAnalysis[\s\S]*const annotation = buildManualBBoxRoiAnnotation\(\{[\s\S]*analysisId:\s*targetVideoId,[\s\S]*authorityState:\s*"manual_restored"[\s\S]*source_range_source:\s*"restore_to_analysis"[\s\S]*provenance_restore:\s*true/,
    "Restoring raw/provenance evidence must use the shared BBox/ROI authority builder while preserving restore provenance",
  );

  assert.match(
    videoPanel,
    /DROP_CORRECTION_VALUE[\s\S]*filteredOverrides[\s\S]*timeOverlaps/,
    "Restoring raw/provenance evidence must clear the matching drop suppression instead of leaving the source hidden",
  );

  assert.match(
    videoPanel,
    /data-vaa1-bbox-restore-to-analysis="true"/,
    "BBox/ROI evidence operations must expose Restore to analysis next to raw detection Drop",
  );

  assert.match(
    videoPanel,
    /const droppedEvidenceRepository = useMemo<DroppedEvidenceRepositoryItem\[\]>/,
    "VideoPanel must build an actual dropped evidence repository from suppression correction rules",
  );

  assert.match(
    videoPanel,
    /data-vaa1-dropped-evidence-repository="true"/,
    "Dropped detections must be browsable from a dedicated repository surface",
  );

  assert.match(
    videoPanel,
    /id="vaa1-dropped-evidence-picker"[\s\S]*role="listbox"[\s\S]*data-vaa1-dropped-evidence-restore="true"/,
    "Dropped evidence repository picker must expose a selected Restore action without expanding the video layout",
  );

  assert.match(
    videoPanel,
    /openTracebackForDroppedEvidence[\s\S]*sourcePanel: "DroppedEvidenceRepository"/,
    "Dropped evidence repository rows must preserve traceback navigation for each source item",
  );

  assert.match(
    videoPanel,
    /restoreDroppedEvidence[\s\S]*sourcePanel: "DroppedEvidenceRepository"/,
    "Dropped evidence repository restore actions must route through the governed restore writer",
  );

  assert.match(
    videoPanel,
    /restoreEvidenceToAnalysisRequested/,
    "VideoPanel must accept restore requests from provenance surfaces such as Traceback",
  );

  assert.match(
    tracebackDrawerPanel,
    /data-vaa1-action="restore-to-analysis"/,
    "Traceback drawer must expose Restore to analysis for raw/provenance evidence",
  );

  assert.match(
    tracebackDrawerPanel,
    /restoreEvidenceToAnalysisRequested/,
    "Traceback drawer restore must route through the VideoPanel correction authority writer",
  );
});

test("Master Schema Narrative Agent authority surfaces are navigable evidence anchors", () => {
  assert.match(
    masterSchemaPanel,
    /data-vaa1-master-schema-subject-navigation="true"/,
    "Master Schema Subject Authority cards must be clickable evidence navigation entries",
  );

  assert.match(
    masterSchemaPanel,
    /onContextMenu=\{\(event\) => openSubjectTraceback\(event, subject\)\}/,
    "governed subject cards must expose a secondary traceback path",
  );

  assert.match(
    masterSchemaPanel,
    /masterSchemaEvidenceNavigationRequested/,
    "Master Schema evidence clicks must emit a shared navigation event",
  );

  assert.match(
    masterSchemaPanel,
    /ANCHOR_SURFACE_NAVIGATION[\s\S]*panel_corrections[\s\S]*bbox_roi_corrections[\s\S]*metadata_corrections[\s\S]*narrative_agent_profiles/,
    "User Confirmed Anchor surfaces must map to concrete navigation targets",
  );

  assert.match(
    masterSchemaPanel,
    /openConfirmationFamily[\s\S]*concise_pattern_confirmation[\s\S]*setLocalInspection/,
    "Concise Pattern Confirmation chips must inspect locally before optional traceback evidence",
  );

  assert.match(
    masterSchemaPanel,
    /data-vaa1-manual-narrative-agent-row-navigation=\{[\s\S]*group\.category === "Identification"/,
    "manual Narrative Agent rows must keep their direct video/BBox navigation affordance visible to tests",
  );
});

test("GoldenLayout leaf tabs stay on one compact row", () => {
  assert.match(
    globalsCss,
    /\.lm_header[\s\S]*white-space:\s*nowrap/,
    "GoldenLayout headers must prevent leaf tabs from wrapping into a second row",
  );

  assert.match(
    globalsCss,
    /\.lm_header \.lm_tab \.lm_title[\s\S]*text-overflow:\s*ellipsis/,
    "long leaf panel labels must truncate instead of bleeding beyond the tab layout",
  );
});

test("BBox/ROI object pipeline never promotes raw track labels as display truth", () => {
  assert.match(
    videoService,
    /function governedObjectDisplayLabel/,
    "VideoService must centralize object display-label governance before panel rendering",
  );

  assert.doesNotMatch(
    videoService,
    /displayLabel:\s*`\$\{item\.class_name\} track \$\{nextTrackId\}`/,
    "grouped object tracks must not mint raw '<class> track N' display labels",
  );

  assert.doesNotMatch(
    videoPanel,
    /displayLabel:\s*`Person track x/,
    "VideoPanel duplicate grouping must not mint Person track display labels",
  );

  assert.doesNotMatch(
    videoPanel,
    /displayLabel:\s*item\.displayLabel \|\| "Person track/,
    "VideoPanel fallback objects must not preserve Person track display labels",
  );

  assert.match(
    videoPanel,
    /function isRawDetectionLikeLabel[\s\S]*startsWith\("person track"\)/,
    "VideoPanel must recognize raw track labels as unsafe user-facing labels",
  );

  assert.match(
    videoPanel,
    /record\.category === "object"[\s\S]*!isRawDetectionLikeLabel\(record\.label\)[\s\S]*record\.authority !== "raw_detection"/,
    "Master Schema object lookup must reject raw-like labels even if they arrive with interpreted authority",
  );

  assert.match(
    videoPanel,
    /unresolvedObjectConfirmationLabel\(item\)/,
    "unresolved detections must render through the governed unresolved-label path",
  );

  assert.match(
    videoPanel,
    /return "Narrative Agent unresolved"/,
    "an unresolved person BBox must state the unresolved Narrative Agent claim",
  );

  assert.doesNotMatch(
    videoPanel,
    /function unresolvedObjectConfirmationLabel[\s\S]{0,500}item\.confidence/,
    "person-presence confidence must not masquerade as Narrative Agent attribution confidence",
  );

  assert.match(
    videoPanel,
    /if \(rawLabel && !trackId\)/,
    "mature raw-label lookup must not index track-scoped object labels that can bleed across scenes",
  );

  assert.match(
    videoPanel,
    /if \(override\.trackId !== undefined\)[\s\S]*return sameTrack/,
    "local object label overrides with a track id must only apply to that track",
  );

  assert.match(
    videoPanel,
    /if \(targetIds\.length === 0\)[\s\S]*matureObjectOverlayLookup\.byRawLabel/,
    "raw-label mature object fallback must only apply when no object track target exists",
  );
});

test("expression identity saves anchor to nearby person geometry", () => {
  assert.match(
    videoPanel,
    /const findExpressionPersonAnchor = React\.useCallback/,
    "VideoPanel must find a nearby person/object anchor before saving expression-derived identities",
  );

  assert.match(
    videoPanel,
    /expressionPersonAnchor \|\| synthesizedExpressionOwnerBox \|\| targetCandidateId[\s\S]*\? "object"/,
    "expression-derived Identification saves must correlate to the person/object target, not the raw expression event",
  );

  assert.match(
    videoPanel,
    /expressionPersonAnchor\?\.box \|\| synthesizedExpressionOwnerBox \|\| expressionBox/,
    "expression-derived Identification saves must persist anchored or synthesized person geometry, not the raw expression box when orphaned",
  );

  assert.match(
    videoPanel,
    /EXPRESSION_IDENTITY_ANCHOR_WINDOW_SECONDS/,
    "expression-derived identities must save a durable confirmation window instead of a one-frame expression point",
  );

  assert.match(
    videoPanel,
    /source_expression_key/,
    "anchored expression saves must retain provenance back to the source expression box",
  );

  assert.match(
    apiService,
    /source_expression_key\?: string/,
    "ManualVisualAnnotation metadata must type expression provenance so it survives save/load",
  );

  assert.match(
    bboxAuthority,
    /export function synthesizePersonBoxFromExpression/,
    "orphan expression boxes must synthesize a person-sized owner bbox instead of becoming the person bbox themselves",
  );

  assert.match(
    videoPanel,
    /source_expression_owner_request:\s*Boolean\(synthesizedExpressionOwnerBox\)/,
    "orphan expression-owner saves must initiate and persist a person detection request marker",
  );

  assert.match(
    videoPanel,
    /expressionOwnerPersonDetectionRequested/,
    "orphan expression-owner saves must broadcast the new person detection request for other UI surfaces",
  );

  assert.match(
    videoService,
    /function isExpressionOwnerPersonRequest/,
    "VideoService must surface expression-owner requests as person objects in the object pipeline",
  );

  assert.match(
    videoService,
    /entry\.category === "OBJ" \|\| entry\.category === "Movement" \|\| isExpressionOwnerPersonRequest\(entry\)/,
    "manual expression-owner requests must participate in OBJ/person overlays without changing the source expression evidence",
  );

  assert.match(
    apiService,
    /source_expression_owner_request\?: boolean/,
    "ManualVisualAnnotation metadata must type expression-owner person request provenance",
  );
});

test("Narrative Agent maturity policy language is reflected in UI surfaces", () => {
  const narrativePolicy = read("../../docs/vaa_1_narrative_agent_maturity_corrections.md");

  assert.match(
    narrativePolicy,
    /An expression bbox is not itself a person bbox/,
    "semantic policy must define the expression-owner person request rule",
  );

  assert.match(
    objPanel,
    /Detector substrate:/,
    "Objects UI should present raw detector values as substrate, not semantic truth",
  );

  assert.match(
    masterSchemaPanel,
    /Confirmed Narrative Agent label/,
    "Master Schema identity promotion UI should use Narrative Agent language",
  );

  assert.match(
    sourceMediaPanel,
    /Narrative Agent label/,
    "Source metadata speaker/agent UI should use Narrative Agent language",
  );

  assert.match(
    menuBar,
    /Narrative Agent Leaf/,
    "Top navigation should expose the legacy Identification leaf as Narrative Agent",
  );

  assert.match(
    layoutHost,
    /title:\s*"Narrative Agent"/,
    "GoldenLayout leaf title should expose the legacy Identification category as Narrative Agent",
  );

  assert.match(
    layoutHost,
    /normalizeLegacyLayoutLabels/,
    "Saved GoldenLayout workspaces should migrate legacy panel labels on restore",
  );

  assert.match(
    layoutHost,
    /layoutContainsComponent\(restoredLayout,\s*"VideoPanel"\)/,
    "Saved GoldenLayout workspaces must not restore without the Video panel",
  );

  assert.match(
    layoutHost,
    /Manual \$\{manualCategoryDisplayLabel\(leaf\.category\)\} annotations/,
    "Manual leaf descriptions should use analyst-facing Narrative Agent labels",
  );

  assert.match(
    videoPanel,
    /value:\s*"identification", label:\s*"Narrative Agent"/,
    "Video ROI intent label should use Narrative Agent while preserving the legacy intent value",
  );

  assert.match(
    toolsPanel,
    /Manual Narrative Agent annotations/,
    "Tools manual leaf copy should use Narrative Agent language",
  );

  assert.match(
    apiService,
    /identity_triangulation: "Narrative Agent Triangulation Bundle \(JSON\)"/,
    "Download labels should use Narrative Agent language for legacy identity artifacts",
  );
});

test("Traceback drawer is a calm navigable source-chain surface", () => {
  assert.match(
    layoutHost,
    /TracebackDrawerPanel/,
    "LayoutHost must register the Traceback drawer panel",
  );

  assert.match(
    tracebackDrawerPanel,
    /data-vaa1-panel="traceback-drawer"/,
    "Traceback drawer must expose the stable panel selector",
  );

  assert.match(
    tracebackDrawerPanel,
    /data-vaa1-traceback-section="claim-header"/,
    "Traceback drawer must render the mature-claim header section",
  );

  assert.match(
    tracebackDrawerPanel,
    /data-vaa1-traceback-section="source-chain"/,
    "Traceback drawer must render the source chain section",
  );

  assert.match(
    tracebackDrawerPanel,
    /data-vaa1-traceback-section="evidence-tree"/,
    "Traceback drawer must render the calm evidence tree visualization",
  );

  assert.match(
    tracebackDrawerPanel,
    /data-vaa1-traceback-section="entity-timeline"/,
    "Traceback drawer must render the same-entity timeline visualization",
  );

  assert.match(
    tracebackDrawerPanel,
    /manualAuthority[\s\S]*\? 1/,
    "Manual Narrative Agent authority must display as 100% analyst confidence",
  );

  assert.match(
    tracebackDrawerPanel,
    /data-vaa1-action="jump-to-video-time"/,
    "Traceback drawer must expose one-click source navigation",
  );

  assert.match(
    videoPanel,
    /data-vaa1-traceback-button="true"/,
    "BBox/ROI overlays must expose a traceback affordance",
  );

  assert.match(
    videoPanel,
    /tracebackOpenRequested/,
    "VideoPanel must open the drawer with inline traceback payloads",
  );

  assert.match(
    videoPanel,
    /onContextMenu=\{\(event\) => \{[\s\S]*openTracebackForOverlay\(overlay, edit\)/,
    "BBox/ROI overlays must preserve the right-click traceback principle",
  );

  assert.match(
    sceneCardPanel,
    /openPanel\("TracebackDrawer"/,
    "Scene evidence traceback must open the shared drawer instead of an alert",
  );

  assert.doesNotMatch(
    sceneCardPanel,
    /window\.alert\([\s\S]*Evidence:/,
    "Scene evidence traceback must not use the old alert visualization",
  );
});

test("Video panel swaps loaded media atomically without duplicate preload frames", () => {
  assert.match(
    videoPanel,
    /const analysisPromise = VideoService\.getAnalysis\(videoId\);[\s\S]*const mediaSource = await loadVideoSource\(videoId\)/,
    "VideoPanel must start analysis hydration while prioritizing the playable source shell",
  );

  assert.match(
    videoPanel,
    /setIsLoading\(true\);\s*setBlobMissing\(false\);\s*try/,
    "VideoPanel must not blank the current stable media surface while a replacement analysis is loading",
  );

  assert.match(
    videoPanel,
    /\{videoUrl && \(!showCompareInPanel \|\| !compareSource\) \? \(/,
    "VideoPanel must keep an existing playable video surface ahead of transient loading copy",
  );

  assert.doesNotMatch(
    videoPanel,
    /Loading video\.\.\./,
    "VideoPanel should not show the old raw loading-video text frame",
  );
});

test("Video source recovery remounts stalled media and preserves pending navigation", () => {
  assert.match(videoPanel, /source_load=\$\{Date\.now\(\)\.toString\(36\)\}/);
  assert.match(videoPanel, /preload="auto"/);
  assert.match(
    videoPanel,
    /onLoadedMetadata[\s\S]*pendingTime[\s\S]*videoRef\.current\.currentTime = pendingTime/,
    "a navigation received before media metadata must be applied once the source becomes seekable",
  );
});

test("browser refresh shortcuts remain reserved for the browser", () => {
  assert.match(
    videoPanel,
    /event\.defaultPrevented \|\| event\.metaKey \|\| event\.ctrlKey \|\| event\.altKey/,
    "global video keyboard shortcuts must leave Cmd/Ctrl browser shortcuts alone",
  );

  assert.doesNotMatch(
    `${videoPanel}\n${meaningPlotPanel}\n${menuBar}\n${layoutHost}`,
    /(?:metaKey|ctrlKey)[\s\S]{0,160}key(?:\.toLowerCase\(\))?\s*={0,2}={0,1}\s*["']r["'][\s\S]{0,160}preventDefault\(\)/i,
    "VAA1 must not intercept Cmd/Ctrl+R refresh",
  );

  assert.match(
    menuBar,
    /Reload UI \/ Refresh Workspace/,
    "the menu must expose an explicit reload path when HMR does not surface new frontend changes",
  );
});

test("BBox overlays consume quiet backend compatibility projections with local fallback", () => {
  assert.match(
    videoPanel,
    /VideoService\.getProjectedSubjectStates\([\s\S]*visibleProjectionSubjectRefs/,
    "VideoPanel must request visible BBox projections in one bounded batch",
  );
  assert.match(
    videoPanel,
    /manualOverrideOverlayLabel\s*\|\|[\s\S]*manualTrackOverlayLabel\s*\|\|[\s\S]*backendProjectionOverlayLabel/,
    "analyst BBox corrections must outrank compatible backend projections",
  );
  assert.match(
    videoPanel,
    /\.catch\(\(\) => \{[\s\S]*setBackendProjectionBySubject\(\(current\) =>[\s\S]*Object\.keys\(current\)\.length === 0 \? current : \{\}/,
    "projection unavailability must fall back quietly without a toast or banner",
  );
  assert.doesNotMatch(
    videoPanel,
    /Projected states unavailable[\s\S]{0,200}(toast|alert\()/,
    "projection diagnostics must not become a screaming UI notification",
  );
  assert.match(
    videoPanel,
    /visibleProjectionSubjectRefsKey[\s\S]*Object\.keys\(current\)\.length === 0 \? current : \{\}/,
    "projection effects must use stable dependencies and equality-guarded empty state",
  );
});

test("BBox saves leave canonical synchronization to the atomic backend boundary", () => {
  assert.match(
    videoPanel,
    /saveAnnotationCorrections[\s\S]*requireSavedManualVisualAnnotation/,
    "BBox saves must verify the backend-persisted compatibility response",
  );
  assert.doesNotMatch(
    videoPanel,
    /VideoService\.createCanonicalDecision\(videoId/,
    "panels must not independently dual-write canonical authority after compatibility persistence",
  );
});

test("Meaning Network and Master Schema consume shared canonical claim projections", () => {
  assert.match(
    meaningPlotPanel,
    /getProjectedCanonicalClaims[\s\S]*meaning_network\.relationship[\s\S]*setConfirmedMeaningNetworkEdges/,
    "Meaning Network must hydrate relationship governance from canonical projection",
  );
  assert.match(
    masterSchemaPanel,
    /getProjectedCanonicalClaims[\s\S]*narrative_agent\.assignment[\s\S]*canonicalClaims/,
    "Master Schema Narrative Agent paths must consume canonical projections",
  );
});

test("Video and Maturation keep governed BBox focus bidirectional", () => {
  assert.match(
    videoPanel,
    /emit<GovernedBBoxFocus>\("governedBBoxFocusChanged"[\s\S]*evidenceId:[\s\S]*bbox:/,
    "selecting a Video BBox must publish its governed identity and geometry",
  );
  assert.match(
    dataMaturationPanel,
    /on<GovernedBBoxFocus>\("governedBBoxFocusChanged"[\s\S]*setActiveQueue\("bbox"\)/,
    "Maturation must consume Video BBox focus and activate the BBox queue",
  );
  assert.match(
    dataMaturationPanel,
    /source: "DataMaturation"[\s\S]*evidenceId: row\.sourceRef \|\| row\.id/,
    "selecting a Maturation BBox must publish the canonical source reference",
  );
  assert.match(
    videoPanel,
    /focus\.source === "VideoPanel"[\s\S]*setPendingGovernedBBoxFocus[\s\S]*setSelectedOverlayKey\(match\.key\)/,
    "Video must consume Maturation focus without reflecting its own event",
  );
  assert.match(
    dataMaturationPanel,
    /exactReference[\s\S]*timeOverlap[\s\S]*normalizedBBoxIoU[\s\S]*labelSupport[\s\S]*score:/,
    "Video-to-Maturation focus must rank canonical reference, source time, geometry, and governed label",
  );
  assert.match(
    videoPanel,
    /exactReference[\s\S]*calculateDraftBoxIoU[\s\S]*labelSupport[\s\S]*eligible/,
    "Maturation-to-Video focus must recover compatibility projections without track-id matching",
  );
  assert.match(
    dataMaturationPanel,
    /data-vaa1-data-maturation-governance-row-selected=\{selectedIssue\.id === row\.id\}/,
    "the resolved Maturation row must expose a live selected state",
  );
  assert.match(
    dataMaturationPanel,
    /queueRows\.findIndex\(\(row\) => row\.id === promotedGovernanceRowId\)[\s\S]*queueRows\[promotedIndex\]/,
    "a BBox sought from Video must become the first visible Maturation row",
  );
  assert.match(
    dataMaturationPanel,
    /setPromotedGovernanceRowId\(match\.id\)/,
    "the resolved Video focus must identify the Maturation row to promote",
  );
  assert.match(
    dataMaturationPanel,
    /scrollIntoView\(\{ block: "start" \}\)/,
    "the sought Maturation row must align to the start of the visible worktable",
  );
});

test("Maturation owns BBox navigation while its confirmation worktable is open", () => {
  assert.match(
    dataMaturationPanel,
    /emit\("maturationWorkbenchActive", true\)[\s\S]*emit\("maturationWorkbenchActive", false\)/,
    "Maturation must publish the lifetime of its active worktable",
  );
  assert.match(
    videoPanel,
    /getLast<boolean>\("maturationWorkbenchActive"\)[\s\S]*publishSourceTime[\s\S]*return;/,
    "Video BBox navigation must seek without opening a replacement panel during maturation",
  );
  assert.match(
    dataMaturationPanel,
    /formatPreciseSourceTime,[\s\S]*from "@\/lib\/source-clock"[\s\S]*formatPreciseSourceTime\(range\.start\)/,
    "Maturation must use the Video panel minute-second-millisecond source clock",
  );
  assert.match(
    videoPanel,
    /formatPreciseSourceTime,[\s\S]*from "@\/lib\/source-clock"[\s\S]*return formatPreciseSourceTime\(value\)/,
    "Video and Maturation must consume the same precise source-clock implementation",
  );
  assert.doesNotMatch(
    dataMaturationPanel,
    /label:\s*`\$\{(?:timeRange\.start|item\.start)\.toFixed\(3\)/,
    "Maturation row labels must not bypass the shared source clock with raw seconds",
  );
});

test("program-wide source time names one confirmed clock authority", () => {
  assert.match(
    sourceClock,
    /CANONICAL_SOURCE_CLOCK_ID = "source_media\.clock"/,
    "the frontend source-clock contract must name the backend canonical clock",
  );
  assert.match(
    apiService,
    /resolveSourceClock[\s\S]*\/source-clock\/resolve/,
    "the canonical backend clock resolver must be available through the frontend API boundary",
  );
  assert.match(
    dataMaturationPanel,
    /VideoService\.resolveSourceClock[\s\S]*clock_id: CANONICAL_SOURCE_CLOCK_ID[\s\S]*apply_invalidation: false/,
    "Maturation navigation must verify its displayed interval against clock authority without mutating evidence",
  );
  assert.match(
    videoPanel,
    /clockId: CANONICAL_SOURCE_CLOCK_ID[\s\S]*focus\.clockId !== CANONICAL_SOURCE_CLOCK_ID/,
    "cross-panel BBox focus must identify and enforce the canonical source clock",
  );
});

test("Maturation context menu opens a source-bound BBox annotation sheet", () => {
  assert.match(
    dataMaturationPanel,
    /const openAnnotationSheet[\s\S]*setAnnotationSheet\(\{ row, annotation \}\)/,
    "the context command must open Maturation's local governed annotation sheet",
  );
  assert.match(
    dataMaturationPanel,
    /MATURATION_TAXONOMY_DIMENSIONS[\s\S]*virtue_strength[\s\S]*Maturation annotation sheet[\s\S]*Save taxonomy/,
    "the sheet must expose the broader governed taxonomy, including virtues and vices",
  );
  for (const branch of [
    "shakespearean_performativity",
    "proppian_function",
    "jungian_symbolic",
    "greimasian_actant",
    "burkean_motive",
    "continuity_state",
    "vocal_affect",
    "match_basis",
  ]) {
    assert.match(dataMaturationPanel, new RegExp(branch), `Maturation is missing ${branch}`);
  }
  assert.match(
    dataMaturationPanel,
    /MATURATION_TAXONOMY_DIMENSIONS\.map\(\(\{ key, label, options \}\)[\s\S]*<select[\s\S]*options\.map/,
    "Narrative Agent schema rows must provide operational dropdown choices",
  );
  assert.match(
    dataMaturationPanel,
    /BBox annotation classification[\s\S]*NATIVE_ANNOTATION_CATEGORIES/,
    "Maturation must expose the same category, subcategory, and label choices as BBox navigation",
  );
  assert.match(dataMaturationPanel, /NATIVE_ANNOTATION_SUBCATEGORIES\[entry\.category\]/);
  assert.match(dataMaturationPanel, /NATIVE_ANNOTATION_LABELS\[`\$\{entry\.category\}::\$\{entry\.subcategory\}`\]/);
  assert.match(
    dataMaturationPanel,
    /bboxClassificationDrafts\.map[\s\S]*Add classification/,
    "BBox classification must support multiple independently governed category entries",
  );
  assert.match(dataMaturationPanel, /bbox_classification_entries: classificationEntries/);
  assert.match(
    dataMaturationPanel,
    /sourceWidth[\s\S]*sourceHeight[\s\S]*timeOverlap[\s\S]*spatialOverlap/,
    "detector rows must recover their governed source BBox by canonical source time and spatial overlap",
  );
  assert.match(
    dataMaturationPanel,
    /option === "Identification" \? "Narrative Agent"[\s\S]*Enter governed agent name/,
    "Maturation must name a governed Narrative Agent rather than exposing an Identification-only state",
  );
  assert.match(dataMaturationPanel, /identity_affirmation: narrativeAgentName/);
  assert.match(
    dataMaturationPanel,
    /governedNarrativeAgentLabels\(analysisData\)[\s\S]*data-vaa1-golden-narrative-agent-menu/,
    "Maturation must consume the analysis-scoped governed Narrative Agent registry",
  );
  assert.match(videoPanel, /governedNarrativeAgentLabels\(analysisData\)/);
  assert.match(
    dataMaturationPanel,
    /data-vaa1-maturation-source-time-correction[\s\S]*On-screen start[\s\S]*On-screen end/,
    "Maturation must expose precise occurrence-scoped source-time correction",
  );
  assert.match(
    dataMaturationPanel,
    /source_time_corrections:[\s\S]*previous_start_seconds[\s\S]*corrected_start_seconds[\s\S]*explicit_user_correction/,
    "source-time corrections must retain the previous interval for traceback",
  );
  assert.match(
    videoPanel,
    /sourceChanged[\s\S]*navigationRequestedAtRef[\s\S]*setVideoTimeLine\(0\)/,
    "a newly opened analysis must start at canonical zero unless its navigation transaction supplies a source time",
  );
  assert.match(
    manualAnnotationTaxonomy,
    /"Genre::Media genre"[\s\S]*"Genre::Media subgenre"[\s\S]*"Genre::Situational genre"[\s\S]*"Genre::Situational subgenre"/,
    "Genre branches must resolve to populated canonical label registries",
  );
  assert.match(
    videoPanel,
    /from "@\/lib\/manual-annotation-taxonomy"/,
    "Video and Maturation must share one BBox annotation taxonomy",
  );
  assert.match(
    dataMaturationPanel,
    /const editSourceBBox[\s\S]*openManualAnnotationInVideo[\s\S]*forensicRegionDraftOpen/,
    "source geometry editing must remain a separate explicit operation",
  );
  assert.match(
    dataMaturationPanel,
    /saveMaturationAnnotationSheet[\s\S]*quick_annotations:[\s\S]*VideoService\.saveAnnotationCorrections/,
    "taxonomy values must persist on the governed source annotation",
  );
  assert.match(
    dataMaturationPanel,
    /openAnnotationSheet\(contextMenu\.row\)[\s\S]{0,500}Open annotation sheet/,
    "the right-click command must invoke the annotation-sheet operation",
  );
});
