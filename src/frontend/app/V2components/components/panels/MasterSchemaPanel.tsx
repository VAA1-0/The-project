
import { publishSourceTime, subscribeSourceTime } from "@/lib/source-clock-events";

import { sourceTimeBoundary } from "@/lib/source-clock";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { eventBus } from "@/lib/golden-layout-lib/eventBus";
import {
  VideoService,
  type AnalysisData,
  type MatureEvidenceAuthority,
  type MasterSchemaResolvedEvidenceRecord,
} from "@/lib/video-service";
import { apiService } from "@/lib/api-service";
import type {
  AnnotationCorrections,
  EvidenceProliferationCandidate,
  EvidenceProliferationMatchSummary,
  IdentityCandidate,
  IdentityCandidateLedger,
  ManualVisualAnnotation,
  ProliferationDecision,
  ProjectedCanonicalClaim,
  SecondOrderLabelInstruction,
} from "@/lib/api-service";
import {
  broadcastAnalysisCorrectionRefresh,
  pushCorrectionSnapshot,
  removeManualVisualAnnotation,
  retimeManualVisualAnnotationsFromPresenceInterval,
  upsertManualVisualAnnotation,
  upsertMasterSchemaPresenceInterval,
  upsertMasterSchemaPresenceIntervalForManualAnnotation,
} from "@/lib/annotation-corrections";
import {
  closeManualAnnotationInVideo,
  openManualAnnotationInVideo,
  openVideoAtTime,
} from "@/lib/video-navigation";
import { matureSceneSegmentsFromAnalysis } from "@/lib/scene-governance";
import {
  governedNarrativeAgentLabels,
  visualLineupNarrativeAgentLabels,
} from "@/lib/narrative-agent-registry";
import { getBrowserStorageItem, setBrowserStorageItem } from "@/lib/browser-storage";
import { useLayoutHost } from "../LayoutHost";
import NativeStatisticalInterpretationStrip from "../NativeStatisticalInterpretationStrip";
import NarrativeAgentContinuityWorkbench from "../NarrativeAgentContinuityWorkbench";
import { SecondOrderLabelReviewTray } from "./SecondOrderLabelAffirmations";

const CATEGORY_ORDER: ManualVisualAnnotation["category"][] = [
  "Action",
  "Audio",
  "Cinematic Cues",
  "Expressions",
  "Genre",
  "Identification",
  "Interaction",
  "Metadata",
  "Movement",
  "Notes",
  "OBJ",
  "OCR",
  "Role",
  "Scene",
  "Transcription",
];

const MANUAL_SUBCATEGORIES: Record<ManualVisualAnnotation["category"], string[]> = {
  Action: ["Action"],
  Audio: ["Ambience", "Foley", "Music", "Prosody", "Sound event", "Speaker-state"],
  "Cinematic Cues": ["Composition", "Lighting", "Shot size", "Transition"],
  Expressions: ["Emotion", "Expression"],
  Genre: [
    "Media genre",
    "Media subgenre",
    "Situational genre",
    "Situational subgenre",
    "Situational taxonomy",
  ],
  Identification: ["Character", "Identity"],
  Interaction: ["Exchange", "Interaction"],
  Metadata: ["Context", "Correlation"],
  Movement: ["Camera movement", "Subject movement"],
  Notes: ["Timestamped note"],
  OBJ: ["Object label"],
  OCR: ["Visible text"],
  Role: ["Role affirmation"],
  Scene: ["Location", "Scene type"],
  Transcription: ["Speech content", "Transcript note"],
};

type LeafAnnotationDraft = {
  category: ManualVisualAnnotation["category"];
  subcategory: string;
  label: string;
  identityAffirmation: string;
  roleAffirmation: string;
  start: number;
  end: number;
  note: string;
};

type EvidenceTracebackSourceRefs = {
  media_id?: string;
  video_time?: number;
  time_range?: { start?: number; end?: number };
  bbox_id?: string | null;
  roi_id?: string | null;
  annotation_id?: string | null;
  metadata_id?: string | null;
  detector_run_id?: string | null;
};

type EvidenceNavigationTarget = {
  id: string;
  label: string;
  evidenceType: string;
  sourcePanel: string;
  start?: number;
  end?: number;
  sourceRefs?: EvidenceTracebackSourceRefs;
  sourceItem?: Record<string, unknown>;
  openPanelType?: string;
  focusSurface?: string;
};

type ScenePresenceSupport = "source" | "manual" | "cue" | "scene_ref" | "profile";

type NarrativeAgentPathRow = {
  key: string;
  label: string;
  aliases: string[];
  sourceLabels: string[];
  profileIds: string[];
  source: string;
  role?: string;
  start?: number;
  end?: number;
  sceneCount: number;
  manualCount: number;
  cueCount: number;
  evidenceChips: string[];
  cues: SecondOrderLabelInstruction[];
  sceneRefs: Array<string | number>;
  scenePresence: Array<{
    sceneIndex: number;
    sceneLabel: string;
    start: number;
    end: number;
    support: ScenePresenceSupport;
  }>;
  sourceItem?: Record<string, unknown>;
  sourceItems: Record<string, unknown>[];
};

type NarrativeAgentTimelineHandle = {
  key: string;
  label: string;
  kind: "source" | "scene" | "cue" | "occurrence";
  time: number;
  end?: number;
  title: string;
};

type NarrativeAgentTimelineHandleCommit = {
  row: NarrativeAgentPathRow;
  handle: NarrativeAgentTimelineHandle;
};

type NarrativeAgentVisualLineupAssignment = {
  candidate: EvidenceProliferationCandidate;
  agentLabel: string;
  sourceAgentLabel: string;
};

type NarrativeAgentFamilyGovernanceAction = {
  operation: "create" | "rename" | "merge";
  sourceLabel?: string;
  targetLabel: string;
};

type NarrativeAgentGraphNode = {
  id: string;
  label: string;
  kind: "agent" | "source" | "scene" | "cue" | "occurrence";
  time?: number;
  end?: number;
  x: number;
  y: number;
  handle?: NarrativeAgentTimelineHandle;
  scene?: NarrativeAgentPathRow["scenePresence"][number];
};

type NarrativeAgentGraphEdge = {
  id: string;
  source: string;
  target: string;
  kind: "source_anchor" | "scene_presence" | "cue_support" | "occurrence_support";
  label: string;
};

type NarrativeAgentGraphModel = {
  nodes: NarrativeAgentGraphNode[];
  edges: NarrativeAgentGraphEdge[];
};

type NarrativeAgentGraphContextMenu = {
  x: number;
  y: number;
  kind: "node" | "edge";
  node?: NarrativeAgentGraphNode;
  edge?: NarrativeAgentGraphEdge;
};

type NarrativeAgentGraphAnnotationSheet = {
  kind: "node" | "edge";
  node?: NarrativeAgentGraphNode;
  edge?: NarrativeAgentGraphEdge;
};

type NarrativeAgentRelevanceDimension = {
  id:
    | "task_fit"
    | "source_strength"
    | "novelty"
    | "comparative_value"
    | "interpretive_value"
    | "actionability";
  label: string;
  score: number;
  reason: string;
  evidenceCount: number;
  sourceTime?: number;
};

type NarrativeAgentSignificanceClaim = {
  level: "Macro" | "Meso" | "Micro";
  title: string;
  text: string;
  evidenceCount: number;
  sourceTime?: number;
};

type NarrativeAgentRelevanceSurface = {
  overallScore: number;
  context: {
    analystGoal: string;
    targetAudience: string;
    scope: string;
    activeLens: string;
  };
  statsSignals: Array<{
    label: string;
    value: string | number;
    detail: string;
  }>;
  dimensions: NarrativeAgentRelevanceDimension[];
  significanceClaims: NarrativeAgentSignificanceClaim[];
  firstSourceTime?: number;
};

const NARRATIVE_AGENT_ARCHETYPE_LENSES = [
  {
    id: "shakespearean_performativity",
    label: "Performed agency",
    tradition: "Shakespearean",
    description: "Public role, private motive, status pressure, and rhetorical agency.",
    graphDescription: "Macro role and public action sit near the agent; private motive and scene pressure stay inspectable below.",
  },
  {
    id: "proppian_function",
    label: "Narrative function",
    tradition: "Proppian",
    description: "Helper, opponent, donor, dispatcher, false hero, or task relation.",
    graphDescription: "Scene and occurrence nodes are arranged as task functions around helper, opponent, and quest movement.",
  },
  {
    id: "jungian_symbolic",
    label: "Symbolic shadow",
    tradition: "Jungian / Mythic",
    description: "Shadow, mentor, trickster, mask, projection, or symbolic relation.",
    graphDescription: "Cue nodes are pulled forward as symbolic signals while source and scene anchors remain traceable.",
  },
  {
    id: "greimasian_actant",
    label: "Actant relation",
    tradition: "Greimasian",
    description: "Subject, object, sender, receiver, helper, opponent, and goal structure.",
    graphDescription: "Relations spread into actant lanes so helpers, opponents, sender/receiver pressure, and object pursuit can be compared.",
  },
  {
    id: "burkean_motive",
    label: "Motive scene",
    tradition: "Burkean / Dramatistic",
    description: "Act, scene, agent, agency, purpose, guilt, and motive.",
    graphDescription: "Act, scene, agency, and purpose cues are separated so motive can be read against situation.",
  },
];

type NarrativeAgentArchetypeLens = typeof NARRATIVE_AGENT_ARCHETYPE_LENSES[number];
type NarrativeAgentArchetypeLensId = typeof NARRATIVE_AGENT_ARCHETYPE_LENSES[number]["id"];

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function numberFrom(value: unknown): number | undefined {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : undefined;
}

function stringFrom(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function normalizeAgentKey(value: unknown): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function uniqueStrings(values: unknown[]): string[] {
  return Array.from(
    new Set(
      values
        .map((value) => stringFrom(value))
        .filter((value): value is string => Boolean(value)),
    ),
  );
}

function arrayStringsFromUnknown(value: unknown): string[] {
  return Array.isArray(value) ? uniqueStrings(value) : [];
}

function narrativeAgentAliasKeys(values: unknown[]): string[] {
  return uniqueStrings(values)
    .map(normalizeAgentKey)
    .filter(Boolean);
}

function labelsLikelySameNarrativeAgent(left: string, right: string): boolean {
  const leftKey = normalizeAgentKey(left);
  const rightKey = normalizeAgentKey(right);
  if (!leftKey || !rightKey) return false;
  if (leftKey === rightKey) return true;
  const leftTokens = leftKey.split(" ");
  const rightTokens = rightKey.split(" ");
  const shorter = leftTokens.length <= rightTokens.length ? leftTokens : rightTokens;
  const longer = leftTokens.length <= rightTokens.length ? rightTokens : leftTokens;
  if (shorter.length === 1 && shorter[0].length < 4) return false;
  return shorter.every((token) => longer.includes(token));
}

function splitNarrativeAgentLabels(label: string): string[] {
  const labels = label
    .split(/[,;\n]+/)
    .map((value) => value.trim())
    .filter(Boolean);
  return labels.length > 0 ? uniqueStrings(labels) : [];
}

function secondsFromInstruction(instruction: SecondOrderLabelInstruction): number {
  const span = instruction.time_span;
  return sourceTimeBoundary(span, "start") ?? 0;
}

function instructionTouchesAgent(
  instruction: SecondOrderLabelInstruction,
  label: string,
): boolean {
  const labelKey = normalizeAgentKey(label);
  if (!labelKey) return false;
  const participants = instruction.participants_involved || [];
  const targetText = normalizeAgentKey([
    instruction.target_label_family,
    instruction.candidate_label,
    instruction.status,
    ...participants,
  ].join(" "));
  return targetText.includes(labelKey) || participants.some((participant) => {
    const participantKey = normalizeAgentKey(participant);
    return participantKey === labelKey || participantKey.includes(labelKey) || labelKey.includes(participantKey);
  });
}

function narrativeAgentLabelFromRecord(
  record: MasterSchemaResolvedEvidenceRecord,
): string {
  const metadata = asRecord(record.metadata);
  return (
    stringFrom(metadata.narrative_agent_name) ||
    stringFrom(metadata.character_name) ||
    stringFrom(metadata.agent_label) ||
    stringFrom(metadata.current_label) ||
    stringFrom(record.label) ||
    "Narrative Agent"
  );
}

function narrativeAgentLabelFromProfile(profile: Record<string, unknown>): string {
  const performer = asRecord(profile.attached_performer_metadata);
  return (
    stringFrom(profile.narrative_agent_name) ||
    stringFrom(profile.character_name) ||
    stringFrom(profile.current_label) ||
    stringFrom(performer.actor_name) ||
    stringFrom(profile.profile_id) ||
    "Narrative Agent"
  );
}

function narrativeAgentProfileEvidenceChips(profile: Record<string, unknown>): string[] {
  const slots = asRecord(profile.evidence_slots);
  return [
    [slots.lines, "lines"],
    [slots.audio_samples, "audio"],
    [slots.visual_patterns, "visual"],
    [slots.identification_refs, "ID"],
    [slots.scene_links, "scene"],
    [slots.meaning_plot_refs, "meaning/plot"],
  ]
    .filter(([items]) => Array.isArray(items) && items.length > 0)
    .map(([items, label]) => `${label} ${Array.isArray(items) ? items.length : ""}`.trim());
}

function narrativeAgentAliasesFromSource(
  label: string,
  sourceItem?: Record<string, unknown>,
): string[] {
  const source = asRecord(sourceItem);
  const metadata = asRecord(source.metadata);
  const performer = asRecord(source.attached_performer_metadata);
  const sourceMetadata = asRecord(source.source_metadata);
  return uniqueStrings([
    label,
    source.narrative_agent_name,
    source.character_name,
    source.current_label,
    source.agent_label,
    source.identity_affirmation,
    source.custom_label,
    source.label,
    performer.actor_name,
    metadata.narrative_agent_name,
    metadata.character_name,
    metadata.agent_label,
    metadata.current_label,
    metadata.identity_affirmation,
    metadata.custom_label,
    metadata.label,
    ...arrayStringsFromUnknown(source.aliases),
    ...arrayStringsFromUnknown(source.alias_labels),
    ...arrayStringsFromUnknown(source.character_aliases),
    ...arrayStringsFromUnknown(source.known_aliases),
    ...arrayStringsFromUnknown(source.alternative_labels),
    ...arrayStringsFromUnknown(source.previous_labels),
    ...arrayStringsFromUnknown(metadata.aliases),
    ...arrayStringsFromUnknown(metadata.alias_labels),
    ...arrayStringsFromUnknown(metadata.character_aliases),
    ...arrayStringsFromUnknown(metadata.known_aliases),
    ...arrayStringsFromUnknown(metadata.alternative_labels),
    ...arrayStringsFromUnknown(metadata.previous_labels),
    ...arrayStringsFromUnknown(sourceMetadata.aliases),
    ...arrayStringsFromUnknown(sourceMetadata.alias_labels),
    ...arrayStringsFromUnknown(sourceMetadata.character_aliases),
  ]);
}

function narrativeAgentProfileIdsFromSource(sourceItem?: Record<string, unknown>): string[] {
  const source = asRecord(sourceItem);
  const metadata = asRecord(source.metadata);
  return uniqueStrings([
    source.profile_id,
    source.narrative_agent_profile_id,
    source.character_id,
    metadata.profile_id,
    metadata.narrative_agent_profile_id,
    metadata.character_id,
  ]);
}

function findNarrativeAgentRowKey(
  rows: Map<string, NarrativeAgentPathRow>,
  label: string,
  aliases: string[],
  profileIds: string[],
): string {
  const labelKey = normalizeAgentKey(label);
  const aliasKeys = new Set(narrativeAgentAliasKeys([label, ...aliases]));
  if (labelKey && rows.has(labelKey)) return labelKey;
  for (const [key, row] of rows.entries()) {
    const rowAliasKeys = new Set(narrativeAgentAliasKeys([row.label, ...row.aliases]));
    const sharesProfile = profileIds.some((profileId) => row.profileIds.includes(profileId));
    const sharesAlias = [...aliasKeys].some((aliasKey) => rowAliasKeys.has(aliasKey));
    const likelySame = [row.label, ...row.aliases].some((rowLabel) =>
      [label, ...aliases].some((candidateLabel) =>
        labelsLikelySameNarrativeAgent(rowLabel, candidateLabel),
      ),
    );
    if (sharesProfile || sharesAlias || likelySame) return key;
  }
  return labelKey;
}

function arrayFromUnknown(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function sceneRefsFromUnknown(value: unknown): Array<string | number> {
  return arrayFromUnknown(value)
    .map((item) => {
      if (typeof item === "string" || typeof item === "number") return item;
      const record = asRecord(item);
      return (
        stringFrom(record.scene_id) ||
        numberFrom(record.scene_index) ||
        numberFrom(record.index) ||
        stringFrom(record.id)
      );
    })
    .filter((item): item is string | number => item !== undefined && item !== null && item !== "");
}

function timeSupportsFromSourceItem(
  item?: Record<string, unknown>,
): Array<{ start: number; end?: number; support: ScenePresenceSupport }> {
  if (!item) return [];
  const start = numberFrom(
    item.start ??
      item.start_seconds ??
      item.timestamp_seconds ??
      item.time_start ??
      asRecord(item.time_interval).start ??
      asRecord(item.time_interval).start_seconds,
  );
  const end = numberFrom(
    item.end ??
      item.end_seconds ??
      item.time_end ??
      asRecord(item.time_interval).end ??
      asRecord(item.time_interval).end_seconds,
  );
  if (start === undefined) return [];
  return [{
    start,
    end,
    support: item.category === "Identification" ? "manual" : "source",
  }];
}

function upsertNarrativeAgentPathRow(
  rows: Map<string, NarrativeAgentPathRow>,
  patch: Partial<NarrativeAgentPathRow> & {
    label: string;
    source: string;
    rowKey?: string;
  },
) {
  const aliases = uniqueStrings([
    ...(patch.aliases || []),
    ...narrativeAgentAliasesFromSource(patch.label, patch.sourceItem),
  ]);
  const profileIds = uniqueStrings([
    ...(patch.profileIds || []),
    ...narrativeAgentProfileIdsFromSource(patch.sourceItem),
  ]);
  const key = patch.rowKey || findNarrativeAgentRowKey(rows, patch.label, aliases, profileIds);
  if (!key) return;
  const existing = rows.get(key);
  const sourceLabels = uniqueStrings([
    ...(existing?.sourceLabels || []),
    ...(patch.sourceLabels || []),
    patch.label,
  ]);
  const nextAliases = uniqueStrings([
    ...(existing?.aliases || []),
    ...aliases,
    patch.label,
  ]);
  const nextProfileIds = uniqueStrings([
    ...(existing?.profileIds || []),
    ...profileIds,
  ]);
  const sourceItems = [
    ...(existing?.sourceItems || []),
    ...(patch.sourceItems || []),
    ...(patch.sourceItem ? [patch.sourceItem] : []),
  ];
  const next: NarrativeAgentPathRow = {
    key,
    label: existing?.label || patch.label,
    aliases: nextAliases,
    sourceLabels,
    profileIds: nextProfileIds,
    source: existing?.source || patch.source,
    role: patch.role || existing?.role,
    start:
      existing?.start !== undefined && patch.start !== undefined
        ? Math.min(existing.start, patch.start)
        : existing?.start ?? patch.start,
    end:
      existing?.end !== undefined && patch.end !== undefined
        ? Math.max(existing.end, patch.end)
        : existing?.end ?? patch.end,
    sceneCount: Math.max(existing?.sceneCount || 0, patch.sceneCount || 0),
    manualCount: (existing?.manualCount || 0) + (patch.manualCount || 0),
    cueCount: existing?.cueCount || patch.cueCount || 0,
    evidenceChips: Array.from(
      new Set([...(existing?.evidenceChips || []), ...(patch.evidenceChips || [])]),
    ),
    cues: existing?.cues || patch.cues || [],
    sceneRefs: Array.from(new Set([...(existing?.sceneRefs || []), ...(patch.sceneRefs || [])])),
    scenePresence: [...(existing?.scenePresence || []), ...(patch.scenePresence || [])],
    sourceItem: existing?.sourceItem || patch.sourceItem,
    sourceItems,
  };
  rows.set(key, next);
}

function buildNarrativeAgentPathRows(
  analysisData: any,
  canonicalClaims: ProjectedCanonicalClaim[] = [],
  activeAnalysisId = "",
): NarrativeAgentPathRow[] {
  const rows = new Map<string, NarrativeAgentPathRow>();
  const records: MasterSchemaResolvedEvidenceRecord[] =
    analysisData?.masterSchemaResolvedEvidence?.records || [];
  const instructions: SecondOrderLabelInstruction[] =
    analysisData?.secondOrderLabelProliferation?.instructions || [];
  const sceneSegments = matureSceneSegmentsFromAnalysis(analysisData);
  const manualIdentification: ManualVisualAnnotation[] =
    analysisData?.manualAnnotationsByCategory?.Identification || [];
  const presenceIntervals: MeaningNetworkPresenceInterval[] =
    analysisData?.annotationCorrections?.master_schema_presence_intervals || [];
  const narrativeAgentProfiles: Record<string, unknown>[] =
    analysisData?.metadata?.sourceMediaMetadata?.user_annotations?.narrative_agent_profiles ||
    analysisData?.sourceMediaMetadata?.user_annotations?.narrative_agent_profiles ||
    [];
  const continuityMembers = narrativeAgentContinuityMembers(analysisData, activeAnalysisId);

  for (const record of records) {
    if (!["narrative_agent_profile", "character_role", "identity"].includes(record.category)) {
      continue;
    }
    const metadata = asRecord(record.metadata);
    const labels = splitNarrativeAgentLabels(narrativeAgentLabelFromRecord(record));
    labels.forEach((label) => {
      upsertNarrativeAgentPathRow(rows, {
        label,
        source: record.category === "narrative_agent_profile"
          ? "Master Schema Narrative Agent Profile"
          : "Master Schema evidence",
        role: stringFrom(metadata.role) || stringFrom(metadata.role_label),
        start: record.start,
        end: record.end,
        sceneCount: Array.isArray(metadata.scene_refs) ? metadata.scene_refs.length : 0,
        sceneRefs: sceneRefsFromUnknown(metadata.scene_refs),
        evidenceChips: record.category === "identity" ? ["Narrative Agent evidence"] : ["Master Schema"],
        sourceItem: record as unknown as Record<string, unknown>,
      });
    });
  }

  for (const profile of narrativeAgentProfiles) {
    const label = narrativeAgentLabelFromProfile(profile);
    upsertNarrativeAgentPathRow(rows, {
      label,
      source: "Source Media Narrative Agent Profile",
      role:
        Array.isArray(asRecord(profile.source_metadata).role_labels)
          ? (asRecord(profile.source_metadata).role_labels as string[])[0]
          : stringFrom(asRecord(profile.source_metadata).role_description),
      sceneCount:
        Array.isArray(asRecord(profile.evidence_slots).scene_links)
          ? (asRecord(profile.evidence_slots).scene_links as unknown[]).length
          : 0,
      sceneRefs: sceneRefsFromUnknown(asRecord(profile.evidence_slots).scene_links),
      evidenceChips: narrativeAgentProfileEvidenceChips(profile),
      sourceItem: profile,
    });
  }

  for (const annotation of manualIdentification) {
    const label =
      annotation.identity_affirmation ||
      annotation.custom_label ||
      annotation.label ||
      "Narrative Agent annotation";
    const metadata = asRecord(annotation.metadata_correlation);
    const occurrenceKey = stringFrom(metadata.geometry_track_id) || annotation.id;
    upsertNarrativeAgentPathRow(rows, {
      rowKey: `confirmed-occurrence:${occurrenceKey}`,
      label,
      source: "Manual Narrative Agent annotation",
      role: annotation.role_affirmation,
      start: numberFrom(annotation.start_seconds ?? annotation.timestamp_seconds),
      end: numberFrom(annotation.end_seconds),
      manualCount: 1,
      sceneRefs: [],
      evidenceChips: ["manual correction"],
      sourceItem: annotation as unknown as Record<string, unknown>,
    });
  }

  for (const member of continuityMembers) {
    const label = stringFrom(member.narrative_agent_label) || "Narrative Agent";
    const interval = asRecord(member.source_interval);
    const occurrenceId = stringFrom(member.occurrence_id) || `continuity:${label}:${numberFrom(interval.start) || 0}`;
    const sceneId = stringFrom(member.scene_id);
    upsertNarrativeAgentPathRow(rows, {
      rowKey: `continuity-occurrence:${occurrenceId}`,
      label,
      source: "Canonical Narrative Agent continuity",
      start: numberFrom(interval.start),
      end: numberFrom(interval.end),
      manualCount: stringFrom(member.authority) === "explicit_analyst_confirmation" ? 1 : 0,
      sceneRefs: sceneId ? [sceneId] : [],
      evidenceChips: [`${stringFrom(member.evidence_modality) || "source"} 1`, "mature continuity"],
      sourceItem: {
        ...member,
        id: occurrenceId,
        category: "Identification",
        start_seconds: numberFrom(interval.start),
        end_seconds: numberFrom(interval.end),
        maturity: "mature",
        master_schema_status: "mature_user_confirmation",
      },
    });
  }

  for (const interval of presenceIntervals) {
    const isNarrativeAgentInterval =
      interval.node_type === "narrative_agent" ||
      interval.lane_id === "on_camera_agents" ||
      interval.master_schema_surface === "narrative_agent_profile_annotations" ||
      Boolean(interval.narrative_agent_profile_id);
    if (!isNarrativeAgentInterval) continue;
    const label =
      interval.label ||
      interval.narrative_agent_profile_id ||
      interval.node_id ||
      "Narrative Agent handle";
    upsertNarrativeAgentPathRow(rows, {
      label,
      source: "Master Schema Narrative Agent handle",
      start: interval.start_seconds,
      end: interval.end_seconds,
      manualCount: interval.authority_level === "manual_correction" ? 1 : 0,
      sceneRefs: [],
      profileIds: interval.narrative_agent_profile_id ? [interval.narrative_agent_profile_id] : [],
      evidenceChips: ["timeline handle"],
      sourceItem: {
        ...interval,
        category: "Identification",
        narrative_agent_profile_id: interval.narrative_agent_profile_id,
        profile_id: interval.narrative_agent_profile_id,
        label,
        start_seconds: interval.start_seconds,
        end_seconds: interval.end_seconds,
      } as Record<string, unknown>,
    });
  }

  for (const claim of canonicalClaims) {
    if (
      claim.projection_status !== "projected" ||
      claim.property !== "narrative_agent.assignment" ||
      typeof claim.projected_value !== "string"
    ) {
      continue;
    }
    const scope = claim.scope || {};
    upsertNarrativeAgentPathRow(rows, {
      label: claim.projected_value,
      source: "Canonical decision projection",
      start: numberFrom(scope.start_seconds),
      end: numberFrom(scope.end_seconds),
      manualCount: 1,
      sceneRefs: [],
      evidenceChips: ["canonical decision"],
      sourceItem: claim as unknown as Record<string, unknown>,
    });
  }

  for (const label of governedNarrativeAgentLabels(analysisData)) {
    splitNarrativeAgentLabels(label).forEach((individualLabel) => upsertNarrativeAgentPathRow(rows, {
      label: individualLabel,
      source: "Shared Narrative Agent registry",
      sceneRefs: [],
      evidenceChips: ["governed registry"],
      sourceItem: { label: individualLabel, category: "Identification", registry: "analysis-scoped" },
    }));
  }

  const rowValues = [...rows.values()];
  const manuallyConfirmedLabels = new Set(
    rowValues
      .filter((row) => row.manualCount > 0)
      .map((row) => normalizeAgentKey(row.label)),
  );
  const nextRows = rowValues
    .filter(
      (row) =>
        row.manualCount > 0 ||
        !manuallyConfirmedLabels.has(normalizeAgentKey(row.label)),
    )
    .map((row) => {
    const matchingContinuityMembers = continuityMembers.filter(
      (member) => normalizeAgentKey(member.narrative_agent_label) === normalizeAgentKey(row.label),
    );
    const continuitySourceItems = matchingContinuityMembers.map((member) => {
      const interval = asRecord(member.source_interval);
      return {
        ...member,
        id: stringFrom(member.occurrence_id),
        category: "Identification",
        start_seconds: numberFrom(interval.start),
        end_seconds: numberFrom(interval.end),
        maturity: "mature",
        master_schema_status: "mature_user_confirmation",
      } as Record<string, unknown>;
    });
    const cues = instructions.filter((instruction) => instructionTouchesAgent(instruction, row.label));
    const cueStart = cues
      .map(secondsFromInstruction)
      .filter((value) => Number.isFinite(value))
      .sort((left, right) => left - right)[0];
    const sourceItems = [
      ...(row.sourceItems.length ? row.sourceItems : [row.sourceItem].filter(Boolean) as Record<string, unknown>[]),
      ...continuitySourceItems,
    ];
    const supportTimes = [
      ...sourceItems.flatMap(timeSupportsFromSourceItem),
      ...cues.map((cue) => ({
        start: secondsFromInstruction(cue),
        end: cue.time_span?.end_ms !== undefined
          ? Number(cue.time_span.end_ms) / 1000
          : numberFrom(cue.time_span?.end),
        support: "cue" as const,
      })),
    ].filter((support) => Number.isFinite(support.start));
    const scenePresence = sceneSegments
      .filter((scene) => {
        const sceneRefKeys = [
          scene.scene_index,
          String(scene.scene_index),
          scene.scene_id,
        ].filter((value) => value !== undefined && value !== null);
        const hasSceneRef = row.sceneRefs.some((ref) =>
          sceneRefKeys.some((key) => String(key) === String(ref)),
        );
        if (hasSceneRef) return true;
        return supportTimes.some((support) => {
          const supportEnd = support.end ?? support.start;
          return support.start <= scene.end && supportEnd >= scene.start;
        });
      })
      .map((scene) => {
        const support = supportTimes.find((item) => {
          const supportEnd = item.end ?? item.start;
          return item.start <= scene.end && supportEnd >= scene.start;
        });
        return {
          sceneIndex: scene.scene_index,
          sceneLabel: `S${scene.scene_index}`,
          start: scene.start,
          end: scene.end,
          support: (support?.support || (row.sceneRefs.length ? "scene_ref" : "profile")) as ScenePresenceSupport,
        };
      })
      .slice(0, 12);
    return {
      ...row,
      sourceItems,
      cues,
      cueCount: cues.length,
      start: supportTimes.length
        ? Math.min(...supportTimes.map((support) => support.start))
        : row.start ?? cueStart,
      sceneCount: Math.max(row.sceneCount, scenePresence.length),
      scenePresence,
      evidenceChips: uniqueStrings([
        ...(row.evidenceChips.length ? row.evidenceChips : ["profile"]),
        ...matchingContinuityMembers.map((member) => `${stringFrom(member.evidence_modality) || "source"} 1`),
        ...(matchingContinuityMembers.length ? ["mature continuity"] : []),
      ]),
    };
  });

  return nextRows.sort((left, right) => {
    const supportDelta =
      right.manualCount + right.cueCount + right.sceneCount -
      (left.manualCount + left.cueCount + left.sceneCount);
    if (supportDelta !== 0) return supportDelta;
    return left.label.localeCompare(right.label);
  });
}

function sourceRefId(
  metadata: Record<string, unknown>,
  keys: string[],
): string | null {
  for (const key of keys) {
    const value = metadata[key];
    if (value !== undefined && value !== null && value !== "") {
      return String(value);
    }
  }
  return null;
}

function buildRecordSourceRefs(
  videoId: string,
  record: MasterSchemaResolvedEvidenceRecord,
): EvidenceTracebackSourceRefs {
  const metadata = asRecord(record.metadata);
  const start = numberFrom(record.start ?? metadata.time_start ?? metadata.start_seconds);
  const end = numberFrom(record.end ?? metadata.time_end ?? metadata.end_seconds);
  return {
    media_id: videoId,
    video_time: start,
    time_range: start !== undefined || end !== undefined ? { start, end } : undefined,
    bbox_id: sourceRefId(metadata, ["bbox_id", "source_bbox_id", "track_id"]),
    roi_id: sourceRefId(metadata, ["roi_id", "source_roi_id"]),
    annotation_id: record.targetId || sourceRefId(metadata, ["annotation_id"]),
    metadata_id: sourceRefId(metadata, ["metadata_id", "profile_id", "character_id"]),
    detector_run_id: sourceRefId(metadata, ["detector_run_id", "run_id"]),
  };
}

function emitEvidenceTraceback(videoId: string, target: EvidenceNavigationTarget) {
  const sourceRefs = target.sourceRefs || {
    media_id: videoId,
    video_time: target.start,
    time_range:
      target.start !== undefined || target.end !== undefined
        ? { start: target.start, end: target.end }
        : undefined,
    metadata_id: target.id,
  };
  const payload = {
    videoId,
    sourcePanel: target.sourcePanel,
    claim_id: target.id,
    claim_label: target.label,
    claim_type: target.evidenceType,
    claim_status: "mature",
    maturity_level: target.evidenceType,
    authority_level: "master_schema",
    authority_source: target.sourcePanel,
    review_status: "reviewable",
    source_refs: sourceRefs,
    sourceItem: target.sourceItem || {},
  };
  eventBus.emit("openPanelRequest", {
    panelType: "TracebackDrawer",
    panelProps: { payload },
  });
  eventBus.emit("tracebackOpenRequested", payload);
}

function openEvidenceNavigation(videoId: string, target: EvidenceNavigationTarget) {
  eventBus.emit("masterSchemaEvidenceNavigationRequested", {
    videoId,
    evidenceType: target.evidenceType,
    evidenceId: target.id,
    label: target.label,
    sourceRefs: target.sourceRefs,
    focusSurface: target.focusSurface,
  });
  if (target.openPanelType) {
    eventBus.emit("openPanelRequest", {
      panelType: target.openPanelType,
      panelProps: videoId ? { videoId } : {},
    });
  }
  if (videoId && target.start !== undefined) {
    openVideoAtTime(videoId, target.start);
  }
  if (target.sourceRefs?.bbox_id || target.sourceRefs?.roi_id) {
    eventBus.emit("videoEvidenceSelected", {
      videoId,
      panelType: "MasterSchema",
      overlayKey: target.sourceRefs.bbox_id || target.sourceRefs.roi_id,
      modality: target.sourceRefs.bbox_id ? "bbox" : "roi",
      timestamp: target.start,
      label: target.label,
      sourceItem: target.sourceItem,
      navigationState: {
        activeTime: target.start,
        timeRange: target.sourceRefs.time_range,
        geometry: target.sourceRefs.bbox_id ? "bbox" : "roi",
      },
    });
  } else if (target.openPanelType === "SourceMediaMetadata") {
    eventBus.emit("sourceMediaMetadataFocusRequested", {
      videoId,
      evidenceId: target.id,
      label: target.label,
    });
  }
}

function firstSubcategory(category: ManualVisualAnnotation["category"]): string {
  return MANUAL_SUBCATEGORIES[category]?.[0] || "";
}

function manualCategoryDisplayLabel(category: ManualVisualAnnotation["category"]): string {
  return category === "Identification" ? "Narrative Agent" : category;
}

function manualSubcategoryDisplayLabel(
  category: ManualVisualAnnotation["category"],
  subcategory: string,
): string {
  if (category !== "Identification") return subcategory;
  if (subcategory === "Identity") return "Agent label";
  if (subcategory === "Character") return "Character / Agent";
  return subcategory;
}

function buildLeafDraft(item: ManualVisualAnnotation): LeafAnnotationDraft {
  const start =
    typeof item.start_seconds === "number"
      ? item.start_seconds
      : item.timestamp_seconds || 0;
  const end =
    typeof item.end_seconds === "number"
      ? item.end_seconds
      : item.timestamp_seconds || start;
  return {
    category: item.category,
    subcategory: item.subcategory || firstSubcategory(item.category),
    label:
      item.custom_label ||
      item.identity_affirmation ||
      item.role_affirmation ||
      item.label ||
      "",
    identityAffirmation: item.identity_affirmation || "",
    roleAffirmation: item.role_affirmation || "",
    start: Math.max(0, Math.min(start, end)),
    end: Math.max(start, end),
    note: item.open_note || "",
  };
}

function resolveLeafLabel(draft: LeafAnnotationDraft): string {
  const label = draft.label.trim();
  if (label) return label;
  if (draft.category === "Identification") return "Character present";
  if (draft.category === "OBJ") return "Object present";
  if (draft.category === "OCR") return "Visible text";
  return `${draft.category} indication`;
}

function formatSeconds(value?: number) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return "time n/a";
  }
  const safeValue = Math.max(0, value);
  const minutes = Math.floor(safeValue / 60);
  const seconds = Math.floor(safeValue % 60);
  const milliseconds = Math.floor((safeValue - Math.floor(safeValue)) * 1000);
  return `${minutes}:${String(seconds).padStart(2, "0")}.${String(milliseconds).padStart(3, "0")}`;
}

function formatNarrativeAgentTimeRange(time: unknown): string {
  const record = asRecord(time);
  const start = numberFrom(record.start ?? record.time_start);
  const end = numberFrom(record.end ?? record.time_end);
  if (start === undefined) return "source time pending";
  if (end === undefined || end === start) return formatSeconds(start);
  return `${formatSeconds(start)}-${formatSeconds(end)}`;
}

function narrativeAgentProliferationAudit(analysisData: unknown): Record<string, unknown> {
  const source = asRecord(analysisData);
  return asRecord(source.liveMatureDataProliferationAudit);
}

function narrativeAgentIdentityMemories(analysisData: unknown): Record<string, unknown>[] {
  return arrayFromUnknown(
    narrativeAgentProliferationAudit(analysisData).narrative_agent_identity_memories,
  ).map(asRecord);
}

function narrativeAgentContinuityMembers(
  analysisData: unknown,
  activeAnalysisId = "",
): Record<string, unknown>[] {
  const projection = asRecord(asRecord(analysisData).narrativeAgentContinuityProjection);
  const collection = asRecord(projection.canonical_collection);
  return arrayFromUnknown(collection.members)
    .map(asRecord)
    .filter((member) => !activeAnalysisId || stringFrom(member.analysis_id) === activeAnalysisId);
}

function narrativeAgentIdentityContinuityCandidates(analysisData: unknown): Record<string, unknown>[] {
  return arrayFromUnknown(
    narrativeAgentProliferationAudit(analysisData).identity_continuity_candidates,
  ).map(asRecord);
}

function narrativeAgentMetaAnchor(memory: Record<string, unknown> | undefined): Record<string, unknown> {
  return asRecord(memory?.meta_anchor);
}

function narrativeAgentMemoryMatchesRow(
  memory: Record<string, unknown>,
  row: NarrativeAgentPathRow,
): boolean {
  const memoryLabels = [
    memory.canonical_label,
    ...arrayStringsFromUnknown(memory.aliases),
  ].map(normalizeAgentKey).filter(Boolean);
  const canonicalRowLabel = normalizeAgentKey(row.label);
  return Boolean(canonicalRowLabel && memoryLabels.includes(canonicalRowLabel));
}

function narrativeAgentIdentityMemoryForRow(
  analysisData: unknown,
  row?: NarrativeAgentPathRow,
): Record<string, unknown> | undefined {
  const memories = narrativeAgentIdentityMemories(analysisData);
  if (!row) return memories[0];
  const existing = memories.find((memory) => narrativeAgentMemoryMatchesRow(memory, row));
  const continuityProjection = asRecord(asRecord(analysisData).narrativeAgentContinuityProjection);
  const collection = asRecord(continuityProjection.canonical_collection);
  const projectionLabel = normalizeAgentKey(collection.narrative_agent_label);
  const rowLabels = [row.label].map(normalizeAgentKey);
  const matchesProjection = Boolean(projectionLabel && rowLabels.includes(projectionLabel));
  if (!matchesProjection) return existing;
  const continuityAudioSlots = narrativeAgentContinuityMembers(analysisData)
    .filter((member) => ["audio", "transcript_audio"].includes(stringFrom(member.evidence_modality) || ""))
    .map((member) => ({
      sample_id: stringFrom(member.occurrence_id),
      sample_state: "mature_user_confirmation",
      authority: stringFrom(member.authority),
      modality: stringFrom(member.evidence_modality),
      analysis_id: stringFrom(member.analysis_id),
      time: {
        start: numberFrom(asRecord(member.source_interval).start),
        end: numberFrom(asRecord(member.source_interval).end),
      },
      traceback_refs: arrayFromUnknown(member.traceback_refs),
    }));
  const existingAudio = arrayFromUnknown(existing?.audio_sample_slots).map(asRecord);
  const audioById = new Map<string, Record<string, unknown>>();
  [...existingAudio, ...continuityAudioSlots].forEach((slot, index) => {
    audioById.set(stringFrom(slot.sample_id) || `audio-slot:${index}`, slot);
  });
  return {
    ...(existing || {}),
    agent_id: stringFrom(existing?.agent_id) || stringFrom(collection.narrative_agent_key),
    canonical_label: stringFrom(existing?.canonical_label) || stringFrom(collection.narrative_agent_label),
    aliases: uniqueStrings([
      ...arrayStringsFromUnknown(existing?.aliases),
      stringFrom(collection.narrative_agent_label),
    ]),
    audio_sample_slots: [...audioById.values()],
    continuity_revision: stringFrom(continuityProjection.revision),
    continuity_hydrated: continuityAudioSlots.length > 0,
  };
}

function confirmedVisualLineupSlotsForRow(
  analysisData: unknown,
  row: NarrativeAgentPathRow,
): Record<string, unknown>[] {
  const data = analysisData as AnalysisData;
  // Mature projection is identity authority. Only the canonical governed row
  // label may receive it; broad descriptive/source aliases are discovery aids
  // and must never distribute one confirmation across several families.
  const rowKeys = [row.label].map(normalizeAgentKey).filter(Boolean);
  const latestByCandidate = new Map<string, ProliferationDecision>();
  (data?.annotationCorrections?.proliferation_decisions || []).forEach((decision) => {
    if (
      decision.decision === "confirmed" &&
      String(decision.decision_id || "").startsWith("narrative-agent-visual-lineup:")
    ) latestByCandidate.set(decision.candidate_id || decision.target_evidence_id || decision.decision_id, decision);
  });
  return [...latestByCandidate.values()].flatMap((decision) => {
    if (
      decision.decision !== "confirmed" ||
      !String(decision.decision_id || "").startsWith("narrative-agent-visual-lineup:") ||
      !rowKeys.includes(normalizeAgentKey(decision.applied_label || decision.cluster_key))
    ) return [];
    const anchor = asRecord(decision.source_anchors?.[0]);
    const start = numberFrom(anchor.start_seconds);
    if (start === undefined) return [];
    return [{
      sample_id: decision.candidate_id || decision.target_evidence_id || decision.decision_id,
      sample_state: "mature_user_confirmation",
      authority: decision.authority_level || "manual_confirmation",
      modality: "visual",
      analysis_id: data.analysisId,
      time: {
        start,
        end: numberFrom(anchor.end_seconds) ?? start,
      },
      bbox: anchor.geometry,
      traceback_refs: decision.source_traceback_refs || [],
      confirmation_receipt: {
        decision_id: decision.decision_id,
        created_at: decision.created_at,
        decision_reason: decision.decision_reason,
        confirmed_narrative_agent: decision.applied_label,
      },
    }];
  });
}

function confirmedManualVisualSlotsForRow(
  analysisData: unknown,
  row: NarrativeAgentPathRow,
): Record<string, unknown>[] {
  const data = analysisData as AnalysisData;
  const rowKeys = [row.label].map(normalizeAgentKey).filter(Boolean);
  return (data?.manualAnnotationsByCategory?.Identification || []).flatMap((annotation) => {
    const annotationKeys = [
      annotation.identity_affirmation,
      annotation.narrative_agent_affirmation,
      annotation.custom_label,
      annotation.label,
    ].map(normalizeAgentKey).filter(Boolean);
    if (!annotationKeys.some((key) => rowKeys.includes(key))) return [];
    const start = numberFrom(annotation.start_seconds ?? annotation.timestamp_seconds);
    if (start === undefined) return [];
    const correlation = asRecord(annotation.metadata_correlation);
    return [{
      sample_id: annotation.id,
      sample_state: "mature_user_confirmation",
      authority: "manual_confirmation",
      modality: "visual",
      analysis_id: data.analysisId,
      time: {
        start,
        end: numberFrom(annotation.end_seconds) ?? start,
      },
      bbox: annotation.coordinates,
      traceback_refs: [annotation.id],
      confirmation_receipt: {
        decision_id: annotation.id,
        confirmed_narrative_agent: annotation.identity_affirmation || annotation.narrative_agent_affirmation || annotation.custom_label || annotation.label,
        detector_track_id: correlation.target_id || correlation.geometry_track_id || correlation.track_id,
        detector_track_label: correlation.target_label,
        authority_source: "manual_visual_annotation",
      },
    }];
  });
}

function narrativeAgentVisualSlotsForRow(
  analysisData: unknown,
  row: NarrativeAgentPathRow,
): Record<string, unknown>[] {
  const memory = narrativeAgentIdentityMemoryForRow(analysisData, row);
  const slots = [
    ...arrayFromUnknown(memory?.visual_sample_slots).map(asRecord),
    ...confirmedManualVisualSlotsForRow(analysisData, row),
    ...confirmedVisualLineupSlotsForRow(analysisData, row),
  ];
  return [...new Map(slots.map((slot, index) => {
    const record = asRecord(slot);
    const time = asRecord(record.time);
    const start = numberFrom(time.start ?? time.time_start);
    const end = numberFrom(time.end ?? time.time_end) ?? start;
    const box = narrativeAgentVisualBbox(record.bbox);
    // A decision receipt and its materialized Master Schema annotation have
    // different IDs but represent one governed occurrence. Deduplicate by the
    // source-time/BBox identity that the analyst actually confirmed.
    const occurrenceKey = start === undefined || !box
      ? stringFrom(record.sample_id) || `visual-slot:${index}`
      : [start.toFixed(3), end?.toFixed(3), box.x.toFixed(3), box.y.toFixed(3), box.width.toFixed(3), box.height.toFixed(3)].join(":");
    return [occurrenceKey, slot];
  })).values()];
}

function narrativeAgentFamilyGovernance(
  analysisData: unknown,
): { aliases: Map<string, string>; createdLabels: string[] } {
  const data = analysisData as AnalysisData;
  const aliases = new Map<string, string>();
  const createdLabels: string[] = [];
  (data?.annotationCorrections?.proliferation_decisions || []).forEach((decision) => {
    if (decision.decision !== "confirmed" || !String(decision.decision_id || "").startsWith("narrative-agent-family-governance:")) return;
    const target = stringFrom(decision.applied_label);
    const source = stringFrom(decision.candidate_label);
    if (!target) return;
    createdLabels.push(target);
    if (source && normalizeAgentKey(source) !== normalizeAgentKey(target)) aliases.set(normalizeAgentKey(source), target);
  });
  return { aliases, createdLabels: uniqueStrings(createdLabels) };
}

function narrativeAgentVisualTrackKey(value: unknown): string | undefined {
  const source = String(value || "").toLowerCase();
  const match = source.match(/(?:person|track)(?::|\s|-)*(\d+)/);
  return match?.[1] ? `person-track:${match[1]}` : undefined;
}

function narrativeAgentVisualIntervalAndGeometryMatch(
  candidate: EvidenceProliferationCandidate,
  startValue: unknown,
  endValue: unknown,
  geometryValue: unknown,
): boolean {
  const candidateStart = numberFrom(candidate.time?.start);
  const candidateEnd = numberFrom(candidate.time?.end) ?? candidateStart;
  const confirmedStart = numberFrom(startValue);
  const confirmedEnd = numberFrom(endValue) ?? confirmedStart;
  if (candidateStart === undefined || confirmedStart === undefined) return false;
  const timeOverlaps = candidateStart <= (confirmedEnd ?? confirmedStart) + 0.2
    && confirmedStart <= (candidateEnd ?? candidateStart) + 0.2;
  if (!timeOverlaps) return false;
  const candidateBox = narrativeAgentVisualBbox(candidate.geometry);
  const confirmedBox = narrativeAgentVisualBbox(geometryValue);
  if (!candidateBox || !confirmedBox) return false;
  const left = Math.max(candidateBox.x, confirmedBox.x);
  const top = Math.max(candidateBox.y, confirmedBox.y);
  const right = Math.min(candidateBox.x + candidateBox.width, confirmedBox.x + confirmedBox.width);
  const bottom = Math.min(candidateBox.y + candidateBox.height, confirmedBox.y + confirmedBox.height);
  const intersection = Math.max(0, right - left) * Math.max(0, bottom - top);
  const smallerArea = Math.min(
    candidateBox.width * candidateBox.height,
    confirmedBox.width * confirmedBox.height,
  );
  return smallerArea > 0 && intersection / smallerArea >= 0.45;
}

function confirmedNarrativeAgentRowForCandidate(
  analysisData: unknown,
  rows: NarrativeAgentPathRow[],
  candidate: EvidenceProliferationCandidate,
  exactOccurrenceOnly = false,
): NarrativeAgentPathRow | undefined {
  const candidateTrackKeys = uniqueStrings([
    narrativeAgentVisualTrackKey(candidate.evidence_id),
    narrativeAgentVisualTrackKey(candidate.candidate_id),
    narrativeAgentVisualTrackKey(candidate.provenance?.detector_track_uid),
    narrativeAgentVisualTrackKey(candidate.label),
  ]);
  const data = analysisData as AnalysisData;
  const stableCandidateIds = new Set(uniqueStrings([candidate.evidence_id, candidate.candidate_id]));
  return rows.find((row) => {
    const rowKeys = [row.label].map(normalizeAgentKey).filter(Boolean);
    const confirmedByManualBbox = (data?.manualAnnotationsByCategory?.Identification || []).some((annotation) => {
      const labelKeys = [annotation.identity_affirmation, annotation.custom_label, annotation.label].map(normalizeAgentKey).filter(Boolean);
      if (!labelKeys.some((key) => rowKeys.includes(key))) return false;
      const correlation = asRecord(annotation.metadata_correlation);
      const annotationTrackKeys = uniqueStrings([
        narrativeAgentVisualTrackKey(correlation.geometry_track_id),
        narrativeAgentVisualTrackKey(correlation.detector_track_uid),
        narrativeAgentVisualTrackKey(correlation.track_id),
        narrativeAgentVisualTrackKey(correlation.target_id),
        narrativeAgentVisualTrackKey(correlation.target_label),
        narrativeAgentVisualTrackKey(annotation.id),
        narrativeAgentVisualTrackKey(annotation.label),
      ]);
      const trackMatches = annotationTrackKeys.some((key) => candidateTrackKeys.includes(key));
      const intervalAndGeometryMatch = narrativeAgentVisualIntervalAndGeometryMatch(
        candidate,
        annotation.start_seconds ?? annotation.timestamp_seconds,
        annotation.end_seconds ?? annotation.timestamp_seconds,
        annotation.coordinates,
      );
      return intervalAndGeometryMatch || (!exactOccurrenceOnly && trackMatches);
    });
    if (confirmedByManualBbox) return true;
    const confirmedByDecision = (data?.annotationCorrections?.proliferation_decisions || []).some((decision) => {
      if (decision.decision !== "confirmed" || !rowKeys.includes(normalizeAgentKey(decision.applied_label || decision.cluster_key))) return false;
      const decisionIds = uniqueStrings([decision.candidate_id, decision.target_evidence_id]);
      if (decisionIds.some((id) => stableCandidateIds.has(id))) return true;
      const anchor = asRecord(decision.source_anchors?.[0]);
      return narrativeAgentVisualIntervalAndGeometryMatch(
        candidate,
        anchor.start_seconds,
        anchor.end_seconds,
        anchor.geometry,
      );
    });
    if (confirmedByDecision) return true;
    return narrativeAgentVisualSlotsForRow(analysisData, row).some((slot) => {
      const record = asRecord(slot);
      const receipt = asRecord(record.confirmation_receipt);
      const slotId = stringFrom(record.sample_id);
      if (slotId && stableCandidateIds.has(slotId)) return true;
      const slotTrackKeys = uniqueStrings([
        narrativeAgentVisualTrackKey(record.sample_id),
        narrativeAgentVisualTrackKey(receipt.decision_id),
      ]);
      if (!exactOccurrenceOnly && slotTrackKeys.some((key) => candidateTrackKeys.includes(key))) return true;
      const time = asRecord(record.time);
      return narrativeAgentVisualIntervalAndGeometryMatch(
        candidate,
        time.start ?? time.time_start,
        time.end ?? time.time_end,
        record.bbox,
      );
    });
  });
}

function narrativeAgentVisualBbox(value: unknown): { x: number; y: number; width: number; height: number } | null {
  const raw = asRecord(value);
  const source = asRecord(raw.bbox || raw.roi || raw);
  const x = numberFrom(source.x ?? source.left ?? source.x1);
  const y = numberFrom(source.y ?? source.top ?? source.y1);
  const width = numberFrom(
    source.width ?? source.w ?? (
      x !== undefined && numberFrom(source.x2) !== undefined
        ? (numberFrom(source.x2) as number) - x
        : undefined
    ),
  );
  const height = numberFrom(
    source.height ?? source.h ?? (
      y !== undefined && numberFrom(source.y2) !== undefined
        ? (numberFrom(source.y2) as number) - y
        : undefined
    ),
  );
  if (x === undefined || y === undefined || width === undefined || height === undefined) return null;
  if (Math.max(x, y, width, height) > 1.5 || width <= 0 || height <= 0) return null;
  return {
    x: Math.max(0, Math.min(1, x)),
    y: Math.max(0, Math.min(1, y)),
    width: Math.max(0.01, Math.min(1, width)),
    height: Math.max(0.01, Math.min(1, height)),
  };
}

function isUnresolvedNarrativeAgentLabel(value: unknown): boolean {
  const label = normalizeAgentKey(value);
  return !label || [
    "character present",
    "unidentified person",
    "unknown character",
    "unknown person",
    "person",
    "confirm narrative agent",
  ].includes(label) || label.startsWith("confirm narrative agent ");
}

function rawNarrativeAgentVisualCandidates(analysisData: unknown): EvidenceProliferationCandidate[] {
  const data = analysisData as AnalysisData;
  const metadata = asRecord(data?.metadata?.sourceMediaMetadata);
  const frameWidth = numberFrom(metadata.width) || 1280;
  const frameHeight = numberFrom(metadata.height) || 720;
  const representatives = new Map<string, (typeof data.rawDetectedObjects)[number]>();
  // Every measured occurrence must face lineup governance. JPEG crops are
  // lazy-loaded, so retaining distinct source-time/BBox observations no longer
  // creates the live-decoder failure caused by the former video thumbnails.
  const objects = [...(data?.detectedObjects || []), ...(data?.rawDetectedObjects || [])]
    .filter((object) => String(object.raw_class_name || object.class_name || "").toLowerCase() === "person")
    // A visible person occurrence must not disappear merely because a detector
    // did not assign a track. Manual/native Identification boxes and untracked
    // detections are first-class review labour too.
    .filter((object) => !object.identityAffirmation);
  objects.forEach((object) => {
    const start = numberFrom(object.startTimestamp ?? object.timestamp) ?? 0;
    const box = object.bbox;
    const occurrenceKey = [
      object.sourceAnnotationId,
      object.detectorTrackUid,
      object.trackId,
      start.toFixed(3),
      box?.x1, box?.y1, box?.x2, box?.y2,
    ].filter((value) => value !== undefined && value !== null).join(":");
    const key = `occurrence:${occurrenceKey}`;
    const existing = representatives.get(key);
    if (!existing || Number(object.confidence || 0) > Number(existing.confidence || 0)) representatives.set(key, object);
  });
  const objectCandidates = [...representatives.entries()].flatMap(([trackKey, object]) => {
    const bbox = object.bbox;
    if (!bbox) return [];
    const x1 = numberFrom(bbox.x1);
    const y1 = numberFrom(bbox.y1);
    const x2 = numberFrom(bbox.x2);
    const y2 = numberFrom(bbox.y2);
    if (x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined) return [];
    const start = numberFrom(object.startTimestamp ?? object.timestamp) ?? 0;
    const end = numberFrom(object.endTimestamp) ?? start + 0.5;
    const evidenceId = `raw-person-candidate:${trackKey}`;
    const alreadyNormalized = Math.max(Math.abs(x1), Math.abs(y1), Math.abs(x2), Math.abs(y2)) <= 1.5;
    return [{
      candidate_id: evidenceId,
      evidence_id: evidenceId,
      label: object.displayLabel || `Unconfirmed person ${trackKey.replace("track:", "track ")}`,
      category: "person",
      candidate_role: "identity_candidate",
      source_panel: "objects_panel",
      time: { start, end },
      geometry: {
        geometry_type: "bbox",
        coordinate_system: "normalized",
        bbox: {
          x: Math.max(0, Math.min(1, alreadyNormalized ? x1 : x1 / frameWidth)),
          y: Math.max(0, Math.min(1, alreadyNormalized ? y1 : y1 / frameHeight)),
          width: Math.max(0.001, Math.min(1, alreadyNormalized ? x2 - x1 : (x2 - x1) / frameWidth)),
          height: Math.max(0.001, Math.min(1, alreadyNormalized ? y2 - y1 : (y2 - y1) / frameHeight)),
        },
      },
      match_score: Number(object.confidence || 0),
      review_state: "candidate_review_required",
      provenance: {
        source: object.sourceType === "manual_visual" ? "manual_visual_annotations" : "rawDetectedObjects",
        source_annotation_id: object.sourceAnnotationId,
        detector_provider: object.detectorProvider,
        detector_run_id: object.detectorRunId,
        detector_track_uid: object.detectorTrackUid,
        raw_detection_preserved: true,
      },
    } as EvidenceProliferationCandidate];
  });
  const manualCandidates = (data?.manualAnnotationsByCategory?.Identification || []).flatMap((annotation) => {
    const governedLabel = annotation.identity_affirmation || annotation.narrative_agent_affirmation;
    if (!isUnresolvedNarrativeAgentLabel(governedLabel)) return [];
    const bbox = narrativeAgentVisualBbox(annotation.coordinates);
    const start = numberFrom(annotation.start_seconds ?? annotation.timestamp_seconds);
    if (!bbox || start === undefined) return [];
    const end = numberFrom(annotation.end_seconds) ?? start;
    const correlation = asRecord(annotation.metadata_correlation);
    const evidenceId = `manual-visual-candidate:${annotation.id}`;
    return [{
      candidate_id: evidenceId,
      evidence_id: evidenceId,
      label: isUnresolvedNarrativeAgentLabel(annotation.label) ? "Unidentified Narrative Agent" : annotation.label,
      category: "person",
      candidate_role: "identity_candidate",
      source_panel: "manual_visual_annotations",
      time: { start, end },
      geometry: { geometry_type: "bbox", coordinate_system: "normalized", bbox },
      match_score: numberFrom(correlation.match_score) ?? 0,
      review_state: "candidate_review_required",
      evidence_refs: [{ source_type: "manual_visual_annotation", source_id: annotation.id }],
      provenance: {
        source: "manual_visual_annotations",
        source_annotation_id: annotation.id,
        detector_track_uid: correlation.detector_track_uid || correlation.geometry_track_id || correlation.track_id,
        traceback_ref: annotation.id,
        raw_detection_preserved: true,
      },
    } as EvidenceProliferationCandidate];
  });
  return [...new Map([...objectCandidates, ...manualCandidates].map((candidate) => [
    String(candidate.evidence_id || candidate.candidate_id),
    candidate,
  ])).values()];
}

function NarrativeAgentFaceThumbnail({
  videoId,
  start,
  bbox,
  label,
  state,
  reviewSize = false,
  onOpen,
}: {
  videoId: string;
  start: number;
  end?: number;
  bbox?: unknown;
  label: string;
  state: "mature" | "candidate" | "selected";
  reviewSize?: boolean;
  onOpen: () => void;
}) {
  const [isInspecting, setIsInspecting] = useState(false);
  const normalized = narrativeAgentVisualBbox(bbox);
  const cropUrl = apiService.objectSourceCropUrl(videoId, start, normalized ? {
    x1: normalized.x,
    y1: normalized.y,
    x2: normalized.x + normalized.width,
    y2: normalized.y + normalized.height,
  } : undefined);
  return (
    <div className={`group relative shrink-0 ${reviewSize ? "h-16 w-16" : "h-14 w-14"}`} data-vaa1-narrative-agent-thumbnail-shell="true">
      <button
        type="button"
        className={`group relative overflow-hidden rounded border bg-black text-left ${reviewSize ? "h-16 w-16" : "h-14 w-14"} ${
        state === "mature"
          ? "border-emerald-700/70"
          : state === "selected"
            ? "border-cyan-300 ring-1 ring-cyan-400/60"
            : "border-slate-700 hover:border-cyan-700"
      }`}
      title={`${label} · ${formatSeconds(start)} · open source`}
      aria-label={`Open ${label} visual occurrence at ${formatSeconds(start)}`}
      onClick={onOpen}
        data-vaa1-narrative-agent-face-thumbnail="true"
      >
        {/* A bounded, authenticated API crop cannot use Next Image's static loader. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={cropUrl}
          alt=""
          loading="lazy"
          decoding="async"
          className="pointer-events-none h-full w-full object-cover"
          data-vaa1-source-linked-jpeg-crop="true"
        />
        <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-black/80 px-1 py-0.5 text-[8px] text-slate-100">
          {formatSeconds(start)}
        </span>
        {state === "mature" ? (
          <span className="pointer-events-none absolute right-0.5 top-0.5 rounded bg-emerald-900/90 px-1 text-[8px] text-emerald-100">mature</span>
        ) : null}
      </button>
      <button
        type="button"
        className="absolute bottom-3.5 right-0.5 rounded bg-black/75 px-1 text-[9px] text-slate-200 opacity-0 transition-opacity hover:bg-slate-800 group-hover:opacity-100 focus:opacity-100"
        aria-label={`Inspect larger still for ${label} at ${formatSeconds(start)}`}
        title="Inspect larger still"
        onClick={(event) => {
          event.stopPropagation();
          setIsInspecting(true);
        }}
        data-vaa1-narrative-agent-thumbnail-inspect="true"
      >
        ⤢
      </button>
      {isInspecting ? (
        <div
          className="fixed inset-0 z-[1000] grid place-items-center bg-black/70 p-6"
          role="dialog"
          aria-modal="true"
          aria-label={`${label} source still`}
          onClick={() => setIsInspecting(false)}
          data-vaa1-narrative-agent-thumbnail-lightbox="true"
        >
          <div className="w-[min(420px,90vw)] rounded border border-slate-600 bg-[#111] p-3 shadow-2xl" onClick={(event) => event.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cropUrl} alt={`${label} at ${formatSeconds(start)}`} className="max-h-[65vh] w-full rounded bg-black object-contain" />
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="truncate text-[11px] text-slate-200">{label} · {formatSeconds(start)}</span>
              <div className="flex gap-1">
                <button type="button" className="rounded border border-cyan-800 px-2 py-1 text-[10px] text-cyan-100" onClick={() => { setIsInspecting(false); onOpen(); }}>
                  Open in video
                </button>
                <button type="button" className="rounded border border-slate-700 px-2 py-1 text-[10px] text-slate-300" onClick={() => setIsInspecting(false)}>
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function NarrativeAgentVisualClusterLineup({
  analysisData,
  rows,
  videoId,
  onCommit,
  onGovernFamilies,
}: {
  analysisData: unknown;
  rows: NarrativeAgentPathRow[];
  selectedRow?: NarrativeAgentPathRow;
  videoId: string;
  onCommit: (assignments: NarrativeAgentVisualLineupAssignment[]) => Promise<void>;
  onGovernFamilies: (action: NarrativeAgentFamilyGovernanceAction) => Promise<void>;
}) {
  const [assignments, setAssignments] = useState<Record<string, {
    candidate: EvidenceProliferationCandidate;
    rowKey: string;
    sourceRowKey: string;
    score: number;
    analystStaged?: boolean;
  }>>({});
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<Record<string, boolean>>({});
  const [isScanning, setIsScanning] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState("Ready to compare source-linked visual candidates.");
  const [newFamilyLabel, setNewFamilyLabel] = useState("");
  const [editingRowKey, setEditingRowKey] = useState("");
  const [rowLabelDraft, setRowLabelDraft] = useState("");
  const [mergeTargetKey, setMergeTargetKey] = useState("");
  const [stagedMatureIds, setStagedMatureIds] = useState<Record<string, boolean>>({});
  const [lineupRowOrder, setLineupRowOrder] = useState<string[]>([]);
  const [collapsedLineupRows, setCollapsedLineupRows] = useState<Record<string, boolean>>({});
  const [loadedLineupPreferenceKey, setLoadedLineupPreferenceKey] = useState("");
  const automaticScanKey = useRef("");

  const lineupRows = useMemo(() => {
    const unique = new Map<string, NarrativeAgentPathRow>();
    const familyGovernance = narrativeAgentFamilyGovernance(analysisData);
    const canonicalLabel = (label: string) => {
      let resolved = label;
      const visited = new Set<string>();
      while (familyGovernance.aliases.has(normalizeAgentKey(resolved)) && !visited.has(normalizeAgentKey(resolved))) {
        visited.add(normalizeAgentKey(resolved));
        resolved = familyGovernance.aliases.get(normalizeAgentKey(resolved)) || resolved;
      }
      return resolved;
    };
    const governedLabels = uniqueStrings([
      ...visualLineupNarrativeAgentLabels(analysisData as AnalysisData).map(canonicalLabel),
      ...familyGovernance.createdLabels,
    ]);
    const governedKeys = new Set(governedLabels.map(normalizeAgentKey));
    const preferred = [...rows].sort((left, right) => {
      const leftGoverned = governedKeys.has(normalizeAgentKey(left.label)) ? 1 : 0;
      const rightGoverned = governedKeys.has(normalizeAgentKey(right.label)) ? 1 : 0;
      return rightGoverned - leftGoverned || left.label.localeCompare(right.label);
    });
    preferred.forEach((row) => {
      const label = canonicalLabel(row.label);
      const key = normalizeAgentKey(label);
      if (key && governedKeys.has(key)) {
        const existing = unique.get(key);
        unique.set(key, existing ? {
          ...existing,
          aliases: uniqueStrings([...existing.aliases, row.label, ...row.aliases]),
          sourceLabels: uniqueStrings([...existing.sourceLabels, row.label, ...row.sourceLabels]),
        } : {
          ...row,
          key: `governed-agent:${key}`,
          label,
          aliases: uniqueStrings([row.label, ...row.aliases].filter((value) => normalizeAgentKey(value) !== key)),
          sourceLabels: uniqueStrings([row.label, ...row.sourceLabels]),
        });
      }
    });
    governedLabels.forEach((label) => {
      const key = normalizeAgentKey(label);
      if (!key || unique.has(key)) return;
      unique.set(key, {
        key: `governed-agent:${key}`,
        label,
        aliases: [], sourceLabels: [], profileIds: [],
        source: "Shared Narrative Agent registry",
        sceneCount: 0, manualCount: 0, cueCount: 0,
        evidenceChips: ["governed registry"], cues: [], sceneRefs: [],
        scenePresence: [], sourceItems: [],
      });
    });
    return [...unique.values()];
  }, [analysisData, rows]);
  const unresolvedRow: NarrativeAgentPathRow = {
    key: "__unresolved__",
    label: "Unresolved / competing",
    aliases: [],
    sourceLabels: [],
    profileIds: [],
    source: "No Narrative Agent family has a sufficient lead",
    sceneCount: 0,
    manualCount: 0,
    cueCount: 0,
    evidenceChips: [],
    cues: [],
    sceneRefs: [],
    scenePresence: [],
    sourceItems: [],
  };
  const lineupPreferenceKey = `vaa1.narrative-agent-visual-lineup:${videoId || "unselected"}`;
  useEffect(() => {
    try {
      const saved = JSON.parse(getBrowserStorageItem(lineupPreferenceKey) || "{}");
      setLineupRowOrder(Array.isArray(saved.order) ? saved.order.filter((key: unknown) => typeof key === "string") : []);
      setCollapsedLineupRows(saved.collapsed && typeof saved.collapsed === "object" ? saved.collapsed : {});
    } catch {
      setLineupRowOrder([]);
      setCollapsedLineupRows({});
    }
    setLoadedLineupPreferenceKey(lineupPreferenceKey);
  }, [lineupPreferenceKey]);
  useEffect(() => {
    if (loadedLineupPreferenceKey !== lineupPreferenceKey) return;
    setBrowserStorageItem(lineupPreferenceKey, JSON.stringify({
      order: lineupRowOrder,
      collapsed: collapsedLineupRows,
    }));
  }, [collapsedLineupRows, lineupPreferenceKey, lineupRowOrder, loadedLineupPreferenceKey]);
  const orderedLineupRows = useMemo(() => {
    const position = new Map(lineupRowOrder.map((key, index) => [key, index]));
    return [...lineupRows].sort((left, right) => {
      const leftPosition = position.get(left.key);
      const rightPosition = position.get(right.key);
      if (leftPosition !== undefined && rightPosition !== undefined) return leftPosition - rightPosition;
      if (leftPosition !== undefined) return -1;
      if (rightPosition !== undefined) return 1;
      return 0;
    });
  }, [lineupRowOrder, lineupRows]);
  // Keep the unassigned review queue fixed above the analyst-ordered governed
  // families so candidates never appear absent while discrimination runs.
  const displayRows = [unresolvedRow, ...orderedLineupRows];
  const immediateCandidates = useMemo(
    () => rawNarrativeAgentVisualCandidates(analysisData),
    [analysisData],
  );

  useEffect(() => {
    // GoldenLayout can retain this panel instance while the analyst opens a
    // different saved video. Review state is analysis-local and must never
    // carry candidates or selections across that source boundary.
    setAssignments({});
    setSelectedCandidateIds({});
    setStagedMatureIds({});
    automaticScanKey.current = "";
    setMessage("Ready to compare source-linked visual candidates.");
  }, [videoId]);

  useEffect(() => {
    if (!immediateCandidates.length) return;
    setAssignments((current) => {
      const next = { ...current };
      immediateCandidates.forEach((candidate) => {
        const id = String(candidate.evidence_id || candidate.candidate_id);
        const exactConfirmedRow = confirmedNarrativeAgentRowForCandidate(analysisData, lineupRows, candidate, true);
        const authorityRow = confirmedNarrativeAgentRowForCandidate(analysisData, lineupRows, candidate);
        if (exactConfirmedRow) {
          delete next[id];
        } else if (!next[id]) next[id] = {
          candidate,
          rowKey: authorityRow?.key || unresolvedRow.key,
          sourceRowKey: authorityRow?.key || unresolvedRow.key,
          score: authorityRow ? 1 : Number(candidate.match_score ?? -1),
        };
      });
      return next;
    });
  }, [analysisData, immediateCandidates, lineupRows, unresolvedRow.key]);

  const scanLineups = async () => {
    if (!videoId || lineupRows.length === 0) return;
    setIsScanning(true);
    setMessage(`Comparing visual evidence for ${lineupRows.length} Narrative Agent families...`);
    try {
      // Candidate harvesting is artifact-wide. Running the same open-topology
      // query once per family delayed the work queue by roughly one backend
      // round trip per character while returning the same person occurrences.
      const harvestRow = lineupRows.find((row) =>
        narrativeAgentVisualSlotsForRow(analysisData, row).length > 0,
      ) || lineupRows[0];
      const harvestAnchor = asRecord(narrativeAgentVisualSlotsForRow(analysisData, harvestRow)[0]);
      const harvestTime = asRecord(harvestAnchor.time);
      const harvestStart = numberFrom(harvestTime.start ?? harvestTime.time_start ?? harvestRow.start);
      const harvestEnd = numberFrom(harvestTime.end ?? harvestTime.time_end ?? harvestRow.end ?? harvestStart);
      const result = await apiService.matchEvidenceProliferation(videoId, {
        request_id: `narrative-agent-visual-lineup:artifact-candidates:${Date.now()}`,
        created_at: new Date().toISOString(),
        video_id: videoId,
        evidence: {
          overlay_key: stringFrom(harvestAnchor.sample_id) || harvestRow.key,
          label: harvestRow.label,
          source_label: harvestRow.label,
          category: "narrative_agent_profile",
          source_panel: "NarrativeAgentPanel",
          interval: harvestStart === undefined ? undefined : { start: harvestStart, end: harvestEnd ?? harvestStart },
          geometry: harvestAnchor.bbox,
          evidence_refs: arrayFromUnknown(harvestAnchor.traceback_refs),
        },
        scope: "same_video_open_topology",
        target: "character_continuity",
        governance: {
          manual_correction_wins: true,
          source_anchor_required_for_promotion: true,
          candidate_only_until_decision: true,
          visual_cluster_lineup: true,
          artifact_wide_candidate_harvest: true,
        },
      });
      const candidatesByEvidence = new Map<string, EvidenceProliferationCandidate>();
      const matureEvidenceIds = new Set(lineupRows.flatMap((row) => {
        return narrativeAgentVisualSlotsForRow(analysisData, row)
          .map((slot) => stringFrom(asRecord(slot).sample_id))
          .filter(Boolean);
      }));
      immediateCandidates.forEach((candidate) => {
        const stableEvidenceId = String(candidate.evidence_id || candidate.candidate_id);
        if (
          !matureEvidenceIds.has(stableEvidenceId)
          && !confirmedNarrativeAgentRowForCandidate(analysisData, lineupRows, candidate, true)
        ) candidatesByEvidence.set(stableEvidenceId, candidate);
      });
      (result.candidates || [])
          .filter((candidate) => candidate.candidate_role === "identity_candidate")
          .filter((candidate) => numberFrom(candidate.time?.start) !== undefined)
          .filter((candidate) => narrativeAgentVisualBbox(candidate.geometry))
          .forEach((candidate) => {
            const stableEvidenceId = String(candidate.evidence_id || candidate.candidate_id);
            if (matureEvidenceIds.has(stableEvidenceId)) return;
            if (confirmedNarrativeAgentRowForCandidate(analysisData, lineupRows, candidate, true)) return;
            if (!candidatesByEvidence.has(stableEvidenceId)) {
              candidatesByEvidence.set(stableEvidenceId, candidate);
            }
          });
      // Surface the review labour immediately. Facial discrimination may be
      // slower or unavailable; neither condition is permission to hide valid
      // source-linked candidates from the analyst.
      setAssignments((current) => {
        const harvested = Object.fromEntries([...candidatesByEvidence.entries()].map(([id, candidate]) => [id, {
          candidate,
          rowKey: unresolvedRow.key,
          sourceRowKey: unresolvedRow.key,
          score: -1,
        }]));
        // Background comparison is advisory. It must never overwrite an
        // analyst move made while the asynchronous motor is still running.
        Object.entries(current).forEach(([id, assignment]) => {
          if (assignment.analystStaged) harvested[id] = assignment;
        });
        return harvested;
      });
      setMessage(`${candidatesByEvidence.size} unconfirmed visual candidates harvested; measuring their best prospective Narrative Agent rows...`);
      const faceMeasurement = await apiService.measureNarrativeAgentFaces(videoId, {
        request_id: `narrative-agent-face-discrimination:${videoId}:${Date.now()}`,
        families: lineupRows.map((row) => {
          return {
            // The measurement motor must return semantic family keys. UI row
            // keys may be occurrence identifiers and are not identity labels.
            key: normalizeAgentKey(row.label),
            label: row.label,
            seeds: narrativeAgentVisualSlotsForRow(analysisData, row).map((slot, index) => {
              const anchor = asRecord(slot);
              const time = asRecord(anchor.time);
              return {
                evidence_id: stringFrom(anchor.sample_id) || `${row.key}:visual-seed:${index}`,
                time: {
                  start: numberFrom(time.start ?? time.time_start),
                  end: numberFrom(time.end ?? time.time_end),
                },
                geometry: anchor.bbox,
              };
            }),
          };
        }),
        candidates: [...candidatesByEvidence.entries()].map(([evidenceId, candidate]) => ({
          evidence_id: evidenceId,
          time: candidate.time,
          geometry: candidate.geometry,
        })),
      });
      const bestByCandidate = new Map<string, {
        candidate: EvidenceProliferationCandidate;
        rowKey: string;
        sourceRowKey: string;
        score: number;
      }>();
      let unresolvedCount = 0;
      const measurements = new Map(
        (faceMeasurement.candidates || []).map((measurement) => [measurement.evidence_id, measurement]),
      );
      candidatesByEvidence.forEach((candidate, stableEvidenceId) => {
        const measurement = measurements.get(stableEvidenceId);
        const measuredFamilyKey = normalizeAgentKey(stringFrom(measurement?.best_family_key));
        const prospectiveRow = lineupRows.find((row) => normalizeAgentKey(row.label) === measuredFamilyKey);
        const authorityRow = confirmedNarrativeAgentRowForCandidate(analysisData, lineupRows, candidate);
        // A measured best match belongs on its prospective row even when it
        // is below the confirmation threshold. Thresholds govern maturity,
        // not whether the analyst may inspect and correct a probability-led
        // candidate placement.
        const rowKey: string = authorityRow?.key || prospectiveRow?.key || unresolvedRow.key;
        if (rowKey === unresolvedRow.key) unresolvedCount += 1;
        const measuredCandidate: EvidenceProliferationCandidate = {
          ...candidate,
          geometry: measurement?.face_geometry || candidate.geometry,
          match_score: measurement?.cosine_similarity ?? undefined,
          provenance: {
            ...(candidate.provenance || {}),
            face_measurement_state: measurement?.measurement_state || faceMeasurement.status,
            face_embedding_dimensions: measurement?.embedding_dimensions,
            face_embedding_sha256: measurement?.embedding_sha256,
            facial_landmarks: measurement?.landmarks,
            similarity_metric: "cosine_similarity_not_probability",
            exclusion_reason: measurement?.exclusion_reason,
            placement_authority: authorityRow ? "user_confirmed_narrative_agent_track" : "measured_face_similarity",
          },
        };
        bestByCandidate.set(stableEvidenceId, {
          candidate: measuredCandidate,
          rowKey,
          sourceRowKey: authorityRow?.key || prospectiveRow?.key || unresolvedRow.key,
          score: authorityRow ? 1 : (measurement?.cosine_similarity ?? -1),
        });
      });
      setAssignments((current) => {
        const measured = Object.fromEntries([...bestByCandidate.entries()].map(([id, item]) => [id, item]));
        Object.entries(current).forEach(([id, assignment]) => {
          if (assignment.analystStaged) measured[id] = assignment;
        });
        return measured;
      });
      setMessage(
        faceMeasurement.status === "completed_measured"
          ? `${faceMeasurement.measured_candidate_count || 0}/${bestByCandidate.size} candidates received measured landmarks and embeddings; ${faceMeasurement.eligible_candidate_count || 0} discriminate a Narrative Agent family and ${unresolvedCount} remain unresolved.`
          : `${faceMeasurement.message || "Facial measurement is unavailable."} ${faceMeasurement.runtime?.installation_command || ""}`.trim(),
      );
    } catch (error) {
      setMessage(error instanceof Error ? `Visual lineup failed: ${error.message}` : "Visual lineup failed.");
    } finally {
      setIsScanning(false);
    }
  };

  const scanSignature = `${videoId}:${lineupRows.map((row) => row.key).join("|")}`;
  useEffect(() => {
    if (!videoId || !lineupRows.length || automaticScanKey.current === scanSignature) return;
    automaticScanKey.current = scanSignature;
    void scanLineups();
    // The signature deliberately governs one automatic scan per artifact and
    // canonical family set; the visible button remains an explicit rescan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanSignature]);

  const persistAssignments = async (
    candidateIds: string[],
    toCommit: NarrativeAgentVisualLineupAssignment[],
    actionLabel = "confirmation",
  ) => {
    if (!toCommit.length) return;
    setIsSaving(true);
    setMessage(`Saving ${toCommit.length} governed Narrative Agent ${actionLabel}${toCommit.length === 1 ? "" : "s"}...`);
    try {
      await onCommit(toCommit);
      setAssignments((current) => {
        const next = { ...current };
        candidateIds.forEach((candidateId) => delete next[candidateId]);
        return next;
      });
      setStagedMatureIds((current) => {
        const next = { ...current };
        candidateIds.forEach((candidateId) => {
          const confirmedId = String(assignments[candidateId]?.candidate.evidence_id || assignments[candidateId]?.candidate.candidate_id || candidateId.replace(/^mature-revision:/, ""));
          if (confirmedId) delete next[confirmedId];
        });
        return next;
      });
      setSelectedCandidateIds({});
      setMessage(`${toCommit.length} ${actionLabel}${toCommit.length === 1 ? "" : "s"} saved to Master Schema and associated consumers.`);
    } catch (error) {
      setMessage(error instanceof Error ? `Visual confirmation failed: ${error.message}` : "Visual confirmation failed.");
    } finally {
      setIsSaving(false);
    }
  };

  const confirmAssignments = async (candidateIds: string[]) => {
    const toCommit = candidateIds.flatMap((candidateId) => {
      const assignment = assignments[candidateId];
      const row = lineupRows.find((item) => item.key === assignment?.rowKey);
      const sourceRow = lineupRows.find((item) => item.key === assignment?.sourceRowKey);
      return assignment && row ? [{
        candidate: assignment.candidate,
        agentLabel: row.label,
        sourceAgentLabel: sourceRow?.label || row.label,
      }] : [];
    });
    await persistAssignments(candidateIds, toCommit);
  };

  return (
    <div data-vaa1-narrative-agent-visual-cluster-lineup="true">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[10px] leading-relaxed text-slate-400">
          Compact source-linked face/person crops are compared by expected Narrative Agent. Dropping a candidate onto a Narrative Agent row confirms it immediately; checkbox selection remains available for batch confirmation. Competing matches remain unresolved.
        </div>
        <button
          type="button"
          disabled={isScanning || isSaving || lineupRows.length === 0}
          className="rounded border border-cyan-800/70 bg-cyan-950/20 px-2 py-1 text-[9px] text-cyan-100 hover:bg-cyan-950/35 disabled:cursor-not-allowed disabled:opacity-40"
          onClick={() => void scanLineups()}
          data-vaa1-narrative-agent-visual-lineup-scan="true"
        >
          {isScanning ? "Comparing..." : "Explore visual lineups"}
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1" data-vaa1-narrative-agent-family-governance="true">
        <input
          value={newFamilyLabel}
          onChange={(event) => setNewFamilyLabel(event.target.value)}
          placeholder="New Narrative Agent, e.g. Police officer"
          className="min-w-64 flex-1 rounded border border-slate-700 bg-black px-2 py-1 text-[10px] text-slate-100 placeholder:text-slate-600"
          aria-label="New Narrative Agent row title"
        />
        <button
          type="button"
          disabled={!newFamilyLabel.trim() || isSaving}
          className="rounded border border-cyan-800 px-2 py-1 text-[9px] text-cyan-100 disabled:opacity-40"
          onClick={() => {
            const targetLabel = newFamilyLabel.trim();
            void onGovernFamilies({ operation: "create", targetLabel }).then(() => {
              setNewFamilyLabel("");
              setMessage(`Created governed Narrative Agent row ${targetLabel}; it is available to associated panels.`);
            });
          }}
        >
          Add Narrative Agent row
        </button>
      </div>
      <div className="mt-2 space-y-1.5">
        {displayRows.map((row) => {
          const anchors = Array.from(new Map(
            narrativeAgentVisualSlotsForRow(analysisData, row)
              .map(asRecord)
              .map((anchor, index) => [stringFrom(anchor.sample_id) || JSON.stringify(anchor.time) || String(index), anchor]),
          ).values());
          const candidates = Object.entries(assignments).filter(([, assignment]) => assignment.rowKey === row.key);
          const selectedInRow = candidates
            .filter(([candidateId]) => selectedCandidateIds[candidateId])
            .map(([candidateId]) => candidateId);
          const rowCollapsed = Boolean(collapsedLineupRows[row.key]);
          return (
            <div
              key={`visual-lineup:${row.key}`}
              className="rounded border border-white/8 bg-[#111] px-2 py-2"
              data-vaa1-narrative-agent-visual-lineup-row={row.label}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
              }}
              onDrop={(event) => {
                event.preventDefault();
                const lineupRowPayload = event.dataTransfer.getData("application/x-datascene-narrative-agent-lineup-row");
                if (lineupRowPayload && row.key !== unresolvedRow.key) {
                  const sourceKey = lineupRowPayload;
                  if (sourceKey !== row.key && lineupRows.some((item) => item.key === sourceKey)) {
                    const currentOrder = orderedLineupRows.map((item) => item.key);
                    const sourceIndex = currentOrder.indexOf(sourceKey);
                    const targetIndex = currentOrder.indexOf(row.key);
                    if (sourceIndex >= 0 && targetIndex >= 0) {
                      currentOrder.splice(sourceIndex, 1);
                      currentOrder.splice(targetIndex, 0, sourceKey);
                      setLineupRowOrder(currentOrder);
                      setMessage("Narrative Agent lineup order saved for this analysis.");
                    }
                  }
                  return;
                }
                const maturePayload = event.dataTransfer.getData("application/x-datascene-narrative-agent-mature");
                if (maturePayload && row.key !== unresolvedRow.key) {
                  try {
                    const payload = JSON.parse(maturePayload) as { id: string; sourceRowKey: string; start: number; end: number; geometry?: Record<string, unknown>; label: string };
                    const revisionId = `mature-revision:${payload.id}`;
                    const sourceRow = lineupRows.find((item) => item.key === payload.sourceRowKey);
                    void persistAssignments([revisionId], [{
                      candidate: {
                          candidate_id: payload.id,
                          evidence_id: payload.id,
                          label: payload.label,
                          category: "person",
                          candidate_role: "identity_candidate",
                          source_panel: "NarrativeAgentPanel",
                          time: { start: payload.start, end: payload.end },
                          geometry: payload.geometry,
                          review_state: "candidate_review_required",
                          provenance: { mature_revision: true, prior_confirmation_preserved: true, source_annotation_id: payload.id },
                      },
                      agentLabel: row.label,
                      sourceAgentLabel: sourceRow?.label || payload.label,
                    }], "drag correction");
                  } catch {
                    setMessage("The mature confirmation could not be corrected.");
                  }
                  return;
                }
                const batchPayload = event.dataTransfer.getData("application/x-datascene-narrative-agent-candidate-batch");
                let candidateIds: string[] = [];
                if (batchPayload) {
                  try {
                    candidateIds = (JSON.parse(batchPayload) as string[]).filter((candidateId) => assignments[candidateId]);
                  } catch {
                    candidateIds = [];
                  }
                }
                const candidateId = event.dataTransfer.getData("application/x-datascene-narrative-agent-candidate");
                if (!candidateIds.length && candidateId && assignments[candidateId]) candidateIds = [candidateId];
                if (!candidateIds.length) return;
                if (row.key !== unresolvedRow.key) {
                  const droppedAssignments = candidateIds.flatMap((id) => {
                    const assignment = assignments[id];
                    const sourceRow = lineupRows.find((item) => item.key === assignment?.rowKey);
                    return assignment ? [{
                      candidate: assignment.candidate,
                      agentLabel: row.label,
                      sourceAgentLabel: sourceRow?.label || row.label,
                    }] : [];
                  });
                  void persistAssignments(candidateIds, droppedAssignments, "drag confirmation");
                  return;
                }
                setAssignments((current) => ({
                  ...current,
                  ...Object.fromEntries(candidateIds.map((id) => [id, {
                    ...current[id],
                    rowKey: row.key,
                    analystStaged: true,
                  }])),
                }));
                setSelectedCandidateIds((current) => {
                  const next = { ...current };
                  candidateIds.forEach((id) => {
                    next[id] = row.key !== unresolvedRow.key;
                  });
                  return next;
                });
                setMessage(
                  `${candidateIds.length} candidate${candidateIds.length === 1 ? "" : "s"} returned to the unresolved row; assign them to a Narrative Agent family before confirmation.`,
                );
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  {row.key !== unresolvedRow.key ? (
                    <button
                      type="button"
                      draggable
                      className="cursor-grab rounded border border-slate-700 px-1 py-0.5 text-[9px] text-slate-400 hover:border-cyan-700 hover:text-cyan-200 active:cursor-grabbing"
                      aria-label={`Drag ${row.label} lineup row to reorder`}
                      title="Drag to reorder this lineup row"
                      onDragStart={(event) => {
                        event.stopPropagation();
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData("application/x-datascene-narrative-agent-lineup-row", row.key);
                      }}
                      data-vaa1-narrative-agent-lineup-row-drag-handle="true"
                    >
                      ⋮⋮
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="grid h-5 w-5 shrink-0 place-items-center rounded border border-slate-700 text-[10px] text-slate-300 hover:border-cyan-700 hover:text-cyan-100"
                    onClick={() => setCollapsedLineupRows((current) => ({ ...current, [row.key]: !current[row.key] }))}
                    aria-expanded={!rowCollapsed}
                    aria-label={`${rowCollapsed ? "Expand" : "Collapse"} ${row.label} lineup row`}
                    data-vaa1-narrative-agent-lineup-row-collapse="true"
                  >
                    {rowCollapsed ? "▸" : "▾"}
                  </button>
                  <div className="min-w-0">
                  {row.key !== unresolvedRow.key && editingRowKey === row.key ? (
                    <div className="flex flex-wrap items-center gap-1">
                      <input value={rowLabelDraft} onChange={(event) => setRowLabelDraft(event.target.value)} className="min-w-36 rounded border border-slate-700 bg-black px-1.5 py-1 text-[10px] text-slate-100" aria-label={`Edit ${row.label} Narrative Agent row title`} />
                      <button type="button" className="rounded border border-cyan-800 px-1.5 py-1 text-[9px] text-cyan-100" onClick={() => void onGovernFamilies({ operation: "rename", sourceLabel: row.label, targetLabel: rowLabelDraft }).then(() => { setEditingRowKey(""); setMessage(`Renamed ${row.label} to ${rowLabelDraft}; aliases and associated consumers retained.`); })}>Save title</button>
                      <select value={mergeTargetKey} onChange={(event) => setMergeTargetKey(event.target.value)} className="rounded border border-slate-700 bg-black px-1 py-1 text-[9px] text-slate-200" aria-label={`Merge ${row.label} into another Narrative Agent`}>
                        <option value="">Merge into…</option>
                        {lineupRows.filter((item) => item.key !== row.key).map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
                      </select>
                      <button type="button" disabled={!mergeTargetKey} className="rounded border border-amber-800 px-1.5 py-1 text-[9px] text-amber-100 disabled:opacity-40" onClick={() => {
                        const target = lineupRows.find((item) => item.key === mergeTargetKey);
                        if (target) void onGovernFamilies({ operation: "merge", sourceLabel: row.label, targetLabel: target.label }).then(() => { setEditingRowKey(""); setMergeTargetKey(""); setMessage(`Merged ${row.label} into ${target.label}; the former title remains an alias.`); });
                      }}>Merge</button>
                      <button type="button" className="px-1 text-[9px] text-slate-400" onClick={() => setEditingRowKey("")}>Cancel</button>
                    </div>
                  ) : (
                    <button type="button" disabled={row.key === unresolvedRow.key} className="truncate text-left text-[10px] font-medium text-slate-100 hover:text-cyan-200 disabled:text-slate-100" onClick={() => { setEditingRowKey(row.key); setRowLabelDraft(row.label); setMergeTargetKey(""); }} title={row.key === unresolvedRow.key ? undefined : "Rename or merge this Narrative Agent row"}>{row.label}</button>
                  )}
                  <div className="text-[8px] text-slate-500">{anchors.length} mature · {candidates.length} candidate</div>
                  </div>
                </div>
                {row.key === unresolvedRow.key ? (
                  <div className="flex items-center gap-1 text-[9px] text-slate-400">
                    <span>{selectedInRow.length} active</span>
                    <button type="button" disabled={!selectedInRow.length} className="rounded border border-slate-700 px-2 py-1 disabled:opacity-35" onClick={() => setSelectedCandidateIds((current) => Object.fromEntries(Object.entries(current).map(([id, active]) => [id, selectedInRow.includes(id) ? false : active])))}>Clear</button>
                  </div>
                ) : <button
                  type="button"
                  disabled={!selectedInRow.length || isSaving}
                  className="rounded border border-emerald-800/70 px-2 py-1 text-[9px] text-emerald-100 disabled:cursor-not-allowed disabled:opacity-35"
                  onClick={() => void confirmAssignments(selectedInRow)}
                >
                  Confirm selected ({selectedInRow.length})
                </button>}
              </div>
              {!rowCollapsed ? <div className="mt-1.5 grid min-h-16 grid-cols-[repeat(auto-fill,4rem)] content-start gap-1.5 pb-1" data-vaa1-narrative-agent-visual-thumbnail-row="true" data-vaa1-lineup-volume-layout="wrapping-grid">
                {anchors.filter((anchor) => !stagedMatureIds[stringFrom(anchor.sample_id) || ""]).map((anchor, index) => {
                  const time = asRecord(anchor.time);
                  const start = numberFrom(time.start ?? time.time_start);
                  const end = numberFrom(time.end ?? time.time_end);
                  return start === undefined ? null : (
                    <div
                      key={stringFrom(anchor.sample_id) || `${row.key}:anchor:${index}`}
                      draggable
                      className="cursor-grab active:cursor-grabbing"
                      title="Drag this mature confirmation to another Narrative Agent row to confirm the correction immediately"
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData("application/x-datascene-narrative-agent-mature", JSON.stringify({ id: stringFrom(anchor.sample_id) || `${row.key}:anchor:${index}`, sourceRowKey: row.key, start, end: end ?? start, geometry: anchor.bbox, label: row.label }));
                      }}
                      data-vaa1-revisable-mature-narrative-agent="true"
                    >
                      <NarrativeAgentFaceThumbnail videoId={videoId} start={start} end={end} bbox={anchor.bbox} label={`${row.label} mature visual sample`} state="mature" onOpen={() => openVideoAtTime(videoId, start)} />
                    </div>
                  );
                })}
                {candidates.map(([candidateId, assignment]) => {
                  const start = numberFrom(assignment.candidate.time?.start);
                  const end = numberFrom(assignment.candidate.time?.end);
                  if (start === undefined) return null;
                  const selected = Boolean(selectedCandidateIds[candidateId]);
                  return (
                    <div
                      key={candidateId}
                      draggable
                      className="relative shrink-0 cursor-grab active:cursor-grabbing"
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = "move";
                        const activeIds = selectedCandidateIds[candidateId]
                          ? Object.keys(selectedCandidateIds).filter((id) => selectedCandidateIds[id] && assignments[id]?.rowKey === row.key)
                          : [candidateId];
                        event.dataTransfer.setData("application/x-datascene-narrative-agent-candidate", candidateId);
                        event.dataTransfer.setData("application/x-datascene-narrative-agent-candidate-batch", JSON.stringify(activeIds));
                      }}
                      data-vaa1-narrative-agent-visual-draggable-candidate="true"
                    >
                      <NarrativeAgentFaceThumbnail
                        videoId={videoId}
                        start={start}
                        end={end}
                        bbox={assignment.candidate.geometry}
                        label={`${row.label} candidate`}
                        state={selected ? "selected" : "candidate"}
                        reviewSize={row.key === unresolvedRow.key}
                        onOpen={() => openVideoAtTime(videoId, start)}
                      />
                      <button
                        type="button"
                        className={`absolute left-0.5 top-0.5 grid h-4 w-4 place-items-center rounded border text-[9px] ${
                          selected
                            ? "border-cyan-200 bg-cyan-700 text-white"
                            : "border-slate-400 bg-black/75 text-transparent"
                        }`}
                        aria-label={`${selected ? "Unselect" : "Select"} ${row.label} candidate at ${formatSeconds(start)}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelectedCandidateIds((current) => ({ ...current, [candidateId]: !current[candidateId] }));
                        }}
                      >
                        ✓
                      </button>
                      {assignment.score >= -0.5 ? (
                        <span className="absolute bottom-0.5 right-0.5 rounded bg-black/85 px-1 text-[7px] text-slate-200" title="Measured SFace cosine similarity; not a calibrated probability">
                          cos {assignment.score.toFixed(3)}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
                {!anchors.length && !candidates.length ? (
                  <div className="flex items-center rounded border border-dashed border-slate-800 px-2 text-[9px] text-slate-600">
                    No source-linked visual samples yet.
                  </div>
                ) : null}
              </div> : null}
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[9px] text-slate-500">
        <span role="status">{message}</span>
        <button
          type="button"
          disabled={!Object.values(selectedCandidateIds).some(Boolean) || isSaving}
          className="rounded border border-emerald-800/70 bg-emerald-950/15 px-2 py-1 text-emerald-100 disabled:cursor-not-allowed disabled:opacity-35"
          onClick={() => void confirmAssignments(Object.keys(selectedCandidateIds).filter((id) => selectedCandidateIds[id]))}
          data-vaa1-narrative-agent-visual-lineup-confirm-all="true"
        >
          Confirm all selected ({Object.values(selectedCandidateIds).filter(Boolean).length})
        </button>
      </div>
    </div>
  );
}

function narrativeAgentContinuityCandidatesForMemory(
  analysisData: unknown,
  memory?: Record<string, unknown>,
): Record<string, unknown>[] {
  const candidates = narrativeAgentIdentityContinuityCandidates(analysisData);
  if (!memory) return candidates.slice(0, 4);
  const agentId = stringFrom(memory.agent_id);
  const label = normalizeAgentKey(memory.canonical_label);
  return candidates.filter((candidate) => {
    const candidateAgentId = stringFrom(candidate.agent_id);
    const candidateLabel = normalizeAgentKey(candidate.candidate_label);
    return (
      (agentId && candidateAgentId === agentId) ||
      (label && candidateLabel === label)
    );
  });
}

function narrativeAgentTimelineHandles(row: NarrativeAgentPathRow): NarrativeAgentTimelineHandle[] {
  const handles: NarrativeAgentTimelineHandle[] = [];
  const sourceItems = row.sourceItems.length ? row.sourceItems : [row.sourceItem].filter(Boolean) as Record<string, unknown>[];
  sourceItems
    .flatMap((item, index) =>
      timeSupportsFromSourceItem(item).map((support) => ({
        key: `${row.key}:timeline:occurrence:${index}:${support.start}`,
        label: support.support === "manual" ? "manual" : "seen",
        kind: "occurrence" as const,
        time: support.start,
        end: support.end,
        title: `${support.support} occurrence ${formatSeconds(support.start)}-${formatSeconds(support.end ?? support.start)}`,
      })),
    )
    .slice(0, 24)
    .forEach((handle) => handles.push(handle));
  if (row.start !== undefined) {
    handles.push({
      key: `${row.key}:timeline:source:${row.start}`,
      label: "source",
      kind: "source",
      time: row.start,
      end: row.end,
      title: `Source anchor ${formatSeconds(row.start)}`,
    });
  }
  row.scenePresence.slice(0, 8).forEach((scene) => {
    handles.push({
      key: `${row.key}:timeline:scene:${scene.sceneIndex}:${scene.start}`,
      label: scene.sceneLabel,
      kind: "scene",
      time: scene.start,
      end: scene.end,
      title: `${scene.sceneLabel} ${scene.support} support ${formatSeconds(scene.start)}-${formatSeconds(scene.end)}`,
    });
  });
  row.cues.slice(0, 8).forEach((cue) => {
    const cueTime = secondsFromInstruction(cue);
    handles.push({
      key: `${row.key}:timeline:cue:${cue.instruction_id}`,
      label: "cue",
      kind: "cue",
      time: cueTime,
      title: `${cue.candidate_label || "cue"} ${formatSeconds(cueTime)}`,
    });
  });
  return handles
    .filter((handle) => Number.isFinite(handle.time))
    .sort((left, right) => left.time - right.time);
}

function narrativeAgentTimelinePosition(
  handle: NarrativeAgentTimelineHandle,
  handles: NarrativeAgentTimelineHandle[],
): number {
  return narrativeAgentTimelinePositionForTime(handle.time, handles);
}

function narrativeAgentTimelinePositionForTime(
  time: number,
  handles: NarrativeAgentTimelineHandle[],
): number {
  const times = [...handles.map((item) => item.time), time].filter((value) => Number.isFinite(value));
  if (times.length <= 1) return 50;
  const min = Math.min(...times);
  const max = Math.max(...times);
  const span = Math.max(max - min, 1);
  return Math.min(98, Math.max(2, ((time - min) / span) * 96 + 2));
}

function narrativeAgentTimelineDomain(
  handles: NarrativeAgentTimelineHandle[],
): { start: number; end: number } | null {
  const times = handles.flatMap((handle) => [handle.time, handle.end]).filter((time): time is number =>
    typeof time === "number" && Number.isFinite(time),
  );
  if (!times.length) return null;
  return { start: Math.min(...times), end: Math.max(...times) };
}

function narrativeAgentNearestTimelineHandles(
  handles: NarrativeAgentTimelineHandle[],
  cursorTime: number,
  limit = 5,
): NarrativeAgentTimelineHandle[] {
  return [...handles]
    .sort((left, right) =>
      Math.abs(left.time - cursorTime) - Math.abs(right.time - cursorTime) ||
      left.time - right.time,
    )
    .slice(0, limit)
    .sort((left, right) => left.time - right.time);
}

function narrativeAgentHandleRailGlyph(handle: NarrativeAgentTimelineHandle): string {
  if (handle.kind === "scene") return handle.label.replace(/^S/i, "");
  if (handle.kind === "source") return "S";
  return "";
}

function narrativeAgentGraphNodeTone(kind: NarrativeAgentGraphNode["kind"]): string {
  if (kind === "agent") return "border-cyan-400 bg-cyan-950 text-cyan-100";
  if (kind === "scene") return "border-emerald-500 bg-emerald-950 text-emerald-100";
  if (kind === "source") return "border-sky-500 bg-sky-950 text-sky-100";
  if (kind === "cue") return "border-violet-500 bg-violet-950 text-violet-100";
  return "border-amber-500 bg-amber-950 text-amber-100";
}

function narrativeAgentArchetypeLensById(lensId: NarrativeAgentArchetypeLensId) {
  return NARRATIVE_AGENT_ARCHETYPE_LENSES.find((lens) => lens.id === lensId) ||
    NARRATIVE_AGENT_ARCHETYPE_LENSES[0];
}

function narrativeAgentLensY(
  lensId: NarrativeAgentArchetypeLensId,
  kind: NarrativeAgentGraphNode["kind"],
  index: number,
): number {
  if (lensId === "shakespearean_performativity") {
    if (kind === "agent") return 48;
    if (kind === "scene") return 20;
    if (kind === "source") return 66;
    if (kind === "cue") return 82;
    return index % 2 === 0 ? 36 : 58;
  }
  if (lensId === "proppian_function") {
    if (kind === "agent") return 44;
    if (kind === "scene") return 18;
    if (kind === "source") return 78;
    if (kind === "cue") return 62;
    return 32 + (index % 3) * 16;
  }
  if (lensId === "jungian_symbolic") {
    if (kind === "agent") return 54;
    if (kind === "scene") return 72;
    if (kind === "source") return 82;
    if (kind === "cue") return 24 + (index % 2) * 10;
    return 44;
  }
  if (lensId === "greimasian_actant") {
    if (kind === "agent") return 50;
    if (kind === "scene") return 18 + (index % 2) * 12;
    if (kind === "source") return 82;
    if (kind === "cue") return 68;
    return 34 + (index % 4) * 10;
  }
  if (lensId === "burkean_motive") {
    if (kind === "agent") return 46;
    if (kind === "scene") return 30;
    if (kind === "source") return 76;
    if (kind === "cue") return 62;
    return index % 2 === 0 ? 18 : 86;
  }
  return kind === "agent" ? 50 : kind === "scene" ? 22 : kind === "source" ? 66 : kind === "cue" ? 82 : 72;
}

function narrativeAgentGraphNodeShortLabel(node: NarrativeAgentGraphNode): string {
  if (node.kind === "agent") return "Agent";
  if (node.kind === "scene") return node.label.replace(/^S/i, "S");
  if (node.kind === "source") return "Src";
  if (node.kind === "cue") return "Cue";
  return "Seen";
}

function narrativeAgentGraphNodeHandleLabel(node: NarrativeAgentGraphNode): string {
  const prefix = narrativeAgentGraphNodeShortLabel(node);
  if (node.time === undefined) return prefix;
  return `${prefix} ${formatSeconds(node.time)}`;
}

function seekNarrativeAgentGraphSource(videoId: string, time: number) {
  const timestamp = Math.max(0, Number(time || 0));
  publishSourceTime(videoId, timestamp);
  eventBus.emit("narrativeAgentGraphSourceSeekRequested", {
    videoId,
    timestamp,
    source_panel: "NarrativeAgentPanel",
    focus_panel_changed: false,
  });
}

function buildNarrativeAgentGraphModel(
  row: NarrativeAgentPathRow,
  handles: NarrativeAgentTimelineHandle[],
  activeLensId: NarrativeAgentArchetypeLensId = "shakespearean_performativity",
): NarrativeAgentGraphModel {
  const agentNodeId = `agent:${row.key}`;
  const nodes: NarrativeAgentGraphNode[] = [{
    id: agentNodeId,
    label: row.label,
    kind: "agent",
    x: 50,
    y: narrativeAgentLensY(activeLensId, "agent", 0),
    time: row.start,
    end: row.end,
  }];
  const edges: NarrativeAgentGraphEdge[] = [];
  const addNode = (node: NarrativeAgentGraphNode, edge: Omit<NarrativeAgentGraphEdge, "id" | "source" | "target">) => {
    if (!nodes.some((item) => item.id === node.id)) {
      nodes.push(node);
    }
    edges.push({
      id: `edge:${agentNodeId}:${node.id}:${edge.kind}`,
      source: agentNodeId,
      target: node.id,
      ...edge,
    });
  };

  row.scenePresence.slice(0, 6).forEach((scene, index) => {
    const x = 12 + index * (76 / Math.max(1, Math.min(5, row.scenePresence.length - 1)));
    addNode(
      {
        id: `scene:${row.key}:${scene.sceneIndex}:${scene.start}`,
        label: scene.sceneLabel,
        kind: "scene",
        x,
        y: narrativeAgentLensY(activeLensId, "scene", index),
        time: scene.start,
        end: scene.end,
        scene,
      },
      {
        kind: "scene_presence",
        label: scene.support,
      },
    );
  });

  handles
    .filter((handle) => handle.kind !== "scene")
    .slice(0, 10)
    .forEach((handle, index, selectedHandles) => {
      const x = 10 + index * (80 / Math.max(1, selectedHandles.length - 1));
      const nodeKind = handle.kind === "source"
        ? "source"
        : handle.kind === "cue"
          ? "cue"
          : "occurrence";
      const y = narrativeAgentLensY(activeLensId, nodeKind, index);
      const kind = handle.kind === "source"
        ? "source_anchor"
        : handle.kind === "cue"
          ? "cue_support"
          : "occurrence_support";
      addNode(
        {
          id: `handle:${handle.key}`,
          label: handle.label,
          kind: handle.kind,
          x,
          y,
          time: handle.time,
          end: handle.end,
          handle,
        },
        {
          kind,
          label: handle.label,
        },
      );
    });

  const timedNodes = nodes.filter((node) => node.kind !== "agent" && node.time !== undefined);
  const times = timedNodes.map((node) => Number(node.time));
  const minimumTime = times.length ? Math.min(...times) : 0;
  const maximumTime = times.length ? Math.max(...times) : minimumTime + 1;
  const span = Math.max(0.001, maximumTime - minimumTime);
  const laneY: Record<NarrativeAgentGraphNode["kind"], number> = {
    agent: 10,
    source: 30,
    scene: 50,
    occurrence: 70,
    cue: 88,
  };
  const linearNodes = nodes.map((node) => ({
    ...node,
    x: node.kind === "agent" || node.time === undefined
      ? 5
      : 10 + ((Number(node.time) - minimumTime) / span) * 84,
    y: laneY[node.kind],
  }));
  return { nodes: linearNodes, edges };
}

function clampNarrativeAgentScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function formatNarrativeAgentScore(value: number): string {
  return `${Math.round(clampNarrativeAgentScore(value) * 100)}%`;
}

function narrativeAgentPlural(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function buildNarrativeAgentRelevanceSurface({
  row,
  activeLens,
  graphModel,
  timelineHandles,
  visualSampleSlots,
  audioSampleSlots,
  audiovisualSampleSlots,
  continuityCandidates,
  recommendationsCount,
}: {
  row: NarrativeAgentPathRow;
  activeLens: NarrativeAgentArchetypeLens;
  graphModel: NarrativeAgentGraphModel;
  timelineHandles: NarrativeAgentTimelineHandle[];
  visualSampleSlots: Record<string, unknown>[];
  audioSampleSlots: Record<string, unknown>[];
  audiovisualSampleSlots: Record<string, unknown>[];
  continuityCandidates: Record<string, unknown>[];
  recommendationsCount: number;
}): NarrativeAgentRelevanceSurface {
  const sceneCount = Math.max(row.sceneCount || 0, row.scenePresence.length);
  const manualCount = Math.max(row.manualCount || 0, row.sourceItems.length);
  const cueCount = Math.max(row.cueCount || 0, row.cues.length);
  const sampleCount = visualSampleSlots.length + audioSampleSlots.length + audiovisualSampleSlots.length;
  const sourceHandleCount = timelineHandles.length;
  const graphEvidenceCount = graphModel.nodes.length + graphModel.edges.length;
  const firstSourceTime = numberFrom(
    row.start ??
      row.scenePresence[0]?.start ??
      timelineHandles[0]?.time ??
      asRecord(visualSampleSlots[0]?.time).start ??
      asRecord(audioSampleSlots[0]?.time).start ??
      asRecord(audiovisualSampleSlots[0]?.time).start,
  );
  const taskFit = clampNarrativeAgentScore(
    0.2 + sceneCount * 0.09 + cueCount * 0.035 + graphModel.edges.length * 0.025,
  );
  const sourceStrength = clampNarrativeAgentScore(
    0.12 + manualCount * 0.12 + sourceHandleCount * 0.04 + sampleCount * 0.08,
  );
  const novelty = clampNarrativeAgentScore(
    0.35 + continuityCandidates.length * 0.08 + Math.max(0, row.sourceLabels.length - 1) * 0.05,
  );
  const comparativeValue = clampNarrativeAgentScore(
    0.2 + row.sourceLabels.length * 0.06 + sceneCount * 0.06 + continuityCandidates.length * 0.06,
  );
  const interpretiveValue = clampNarrativeAgentScore(
    0.18 + cueCount * 0.05 + sceneCount * 0.08 + graphEvidenceCount * 0.015,
  );
  const actionability = clampNarrativeAgentScore(
    recommendationsCount > 0 ? 0.72 + recommendationsCount * 0.035 : 0.88,
  );
  const dimensions: NarrativeAgentRelevanceDimension[] = [
    {
      id: "task_fit",
      label: "Task fit",
      score: taskFit,
      reason: `${row.label} has ${narrativeAgentPlural(sceneCount, "scene")} and ${narrativeAgentPlural(cueCount, "cue")} available for narrative analysis.`,
      evidenceCount: sceneCount + cueCount,
      sourceTime: firstSourceTime,
    },
    {
      id: "source_strength",
      label: "Source strength",
      score: sourceStrength,
      reason: `${narrativeAgentPlural(sourceHandleCount, "source handle")} and ${narrativeAgentPlural(manualCount, "confirmed item")} support this profile.`,
      evidenceCount: sourceHandleCount + manualCount,
      sourceTime: firstSourceTime,
    },
    {
      id: "novelty",
      label: "Novelty",
      score: novelty,
      reason: `${narrativeAgentPlural(continuityCandidates.length, "continuity candidate")} can change what Datascene knows about this character.`,
      evidenceCount: continuityCandidates.length,
      sourceTime: firstSourceTime,
    },
    {
      id: "comparative_value",
      label: "Comparative value",
      score: comparativeValue,
      reason: `${narrativeAgentPlural(row.sourceLabels.length, "label")} and ${narrativeAgentPlural(sceneCount, "scene")} allow comparison across appearances.`,
      evidenceCount: row.sourceLabels.length + sceneCount,
      sourceTime: firstSourceTime,
    },
    {
      id: "interpretive_value",
      label: "Interpretive value",
      score: interpretiveValue,
      reason: `${activeLens.tradition} currently reads this character through ${activeLens.description.toLowerCase()}`,
      evidenceCount: cueCount + graphEvidenceCount,
      sourceTime: firstSourceTime,
    },
    {
      id: "actionability",
      label: "Actionability",
      score: actionability,
      reason: recommendationsCount > 0
        ? `${narrativeAgentPlural(recommendationsCount, "next step")} can strengthen the profile.`
        : "The basic profile is ready for first-pass interpretation.",
      evidenceCount: recommendationsCount,
      sourceTime: firstSourceTime,
    },
  ];
  const overallScore = clampNarrativeAgentScore(
    dimensions.reduce((sum, dimension) => sum + dimension.score, 0) / Math.max(1, dimensions.length),
  );
  return {
    overallScore,
    context: {
      analystGoal: "narrative analysis",
      targetAudience: "analyst",
      scope: "video",
      activeLens: activeLens.tradition,
    },
    statsSignals: [
      {
        label: "Source handles",
        value: sourceHandleCount,
        detail: "time-linked scene, cue, and source anchors",
      },
      {
        label: "Manual anchors",
        value: manualCount,
        detail: "confirmed or governed character evidence",
      },
      {
        label: "Samples",
        value: `${visualSampleSlots.length}/${audioSampleSlots.length}/${audiovisualSampleSlots.length}`,
        detail: "visual / audio / audiovisual memory slots",
      },
      {
        label: "Graph support",
        value: `${graphModel.nodes.length}/${graphModel.edges.length}`,
        detail: "nodes / edges in this character view",
      },
      {
        label: "Candidates",
        value: continuityCandidates.length,
        detail: "reviewable continuity candidates",
      },
    ],
    dimensions,
    significanceClaims: [
      {
        level: "Macro",
        title: "Narrative agency",
        text: `${row.label} is represented as a character-level agent across ${narrativeAgentPlural(sceneCount, "scene")}.`,
        evidenceCount: sceneCount + manualCount,
        sourceTime: firstSourceTime,
      },
      {
        level: "Meso",
        title: "Scene agency",
        text: `The selected lens organizes this character through ${activeLens.tradition} scene relations and source-linked handles.`,
        evidenceCount: graphModel.edges.length,
        sourceTime: firstSourceTime,
      },
      {
        level: "Micro",
        title: "Situational agency",
        text: `${narrativeAgentPlural(cueCount, "cue")} and ${narrativeAgentPlural(sourceHandleCount, "handle")} can anchor speaking, listening, looking, and action claims.`,
        evidenceCount: cueCount + sourceHandleCount,
        sourceTime: firstSourceTime,
      },
    ],
    firstSourceTime,
  };
}

function narrativeAgentPathProfileId(row: NarrativeAgentPathRow): string | undefined {
  const source = asRecord(row.sourceItem);
  const metadata = asRecord(source.metadata);
  return stringFrom(source.profile_id) ||
    stringFrom(metadata.profile_id) ||
    stringFrom(source.narrative_agent_profile_id) ||
    stringFrom(metadata.narrative_agent_profile_id);
}

function narrativeAgentPathNodeId(row: NarrativeAgentPathRow): string {
  const profileId = narrativeAgentPathProfileId(row);
  if (profileId) return `profile:narrative-agent:${profileId}`;
  return `narrative-agent-path:${row.key}`;
}

function narrativeAgentHandleSourceEvidenceRef(
  row: NarrativeAgentPathRow,
  handle: NarrativeAgentTimelineHandle,
) {
  const source = asRecord(row.sourceItem);
  const metadata = asRecord(source.metadata);
  const sourceId =
    stringFrom(source.id) ||
    stringFrom(source.annotation_id) ||
    stringFrom(source.profile_id) ||
    stringFrom(metadata.profile_id) ||
    `${row.key}:${handle.kind}:${handle.time}`;
  const sourceType = row.source.includes("Manual")
    ? "manual_visual_annotation"
    : row.source.includes("Source Media")
      ? "source_media_narrative_agent_profile"
      : "master_schema_narrative_agent";
  return {
    evidence_id: sourceId,
    source_type: sourceType,
    time_range: {
      start: handle.time,
      end: handle.end ?? handle.time,
    },
    traceback_record_id: `traceback:${sourceId}`,
    confidence: 1,
  };
}

function buildNarrativeAgentTimelinePresenceInterval(
  row: NarrativeAgentPathRow,
  handle: NarrativeAgentTimelineHandle,
  options?: { now?: string },
): MeaningNetworkPresenceInterval {
  const start = Math.max(0, Math.min(handle.time, handle.end ?? handle.time));
  const end = Math.max(start + 0.05, Math.max(handle.time, handle.end ?? handle.time));
  const nodeId = narrativeAgentPathNodeId(row);
  const profileId = narrativeAgentPathProfileId(row);
  const evidenceRef = narrativeAgentHandleSourceEvidenceRef(row, handle);
  return {
    id: `meaning-network-presence:${nodeId}`,
    node_id: nodeId,
    node_type: "narrative_agent",
    label: row.label,
    narrative_agent_profile_id: profileId,
    master_schema_surface: "narrative_agent_profile_annotations",
    lane_id: "on_camera_agents",
    presence_mode: "on_camera",
    start_seconds: Number(start.toFixed(3)),
    end_seconds: Number(end.toFixed(3)),
    authority_level: "manual_correction",
    source_panel: "NarrativeAgentPanel",
    source_profile_surface: "NarrativeAgentProfiles",
    source_verification_status: "source_time_resolved",
    source_range_source: "narrative_agent_timeline_handle",
    source_evidence_refs: [evidenceRef],
    source_traceback_refs: [evidenceRef.traceback_record_id],
    propagation_required: true,
    partial_propagation_allowed: false,
    proliferates_to: [
      "master_schema",
      "meaning_network",
      "narrative_agent_cards",
      "video_panel",
      "bbox_roi_panel",
      "scene_card_panel",
    ],
    updated_at: options?.now || new Date().toISOString(),
    updated_by: "analyst",
  };
}

type MeaningNetworkPresenceInterval = NonNullable<AnnotationCorrections["master_schema_presence_intervals"]>[number];

function normalizePresenceMatch(value: unknown): string {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function presenceIntervalsForMasterSubject(
  intervals: MeaningNetworkPresenceInterval[],
  subject: MasterSchemaResolvedEvidenceRecord,
) {
  const subjectId = normalizePresenceMatch(subject.id);
  const subjectLabel = normalizePresenceMatch(subject.label);
  const sourceItem = subject as unknown as Record<string, unknown>;
  const profileId = normalizePresenceMatch(
    sourceItem.profile_id ||
      sourceItem.narrative_agent_profile_id ||
      (sourceItem.attributes as Record<string, unknown> | undefined)?.profile_id ||
      (sourceItem.attributes as Record<string, unknown> | undefined)?.narrative_agent_profile_id,
  );
  return intervals.filter((interval) => {
    const intervalProfileId = normalizePresenceMatch(interval.narrative_agent_profile_id);
    const intervalLabel = normalizePresenceMatch(interval.label);
    const intervalNodeId = normalizePresenceMatch(interval.node_id);
    return Boolean(
      (profileId && (intervalProfileId === profileId || intervalNodeId.includes(profileId))) ||
        (subjectId && intervalNodeId.includes(subjectId)) ||
        (subjectLabel && (intervalLabel.includes(subjectLabel) || intervalNodeId.includes(subjectLabel))),
    );
  });
}

function parseTimeInput(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (!trimmed.includes(":")) {
    const seconds = Number(trimmed);
    return Number.isFinite(seconds) ? seconds : null;
  }
  const [minutesPart, secondsPart] = trimmed.split(":");
  const minutes = Number(minutesPart);
  const seconds = Number(secondsPart);
  if (!Number.isFinite(minutes) || !Number.isFinite(seconds)) {
    return null;
  }
  return minutes * 60 + seconds;
}

function getManualAnnotationTitle(item: ManualVisualAnnotation): string {
  if (item.category === "Identification") {
    return (
      item.identity_affirmation ||
      item.custom_label ||
      item.label ||
      "Narrative Agent annotation"
    );
  }
  if (item.category === "Role") {
    return (
      item.role_affirmation ||
      item.identity_affirmation ||
      item.custom_label ||
      item.label ||
      "Role annotation"
    );
  }
  if (item.category === "Audio") {
    return (
      item.audio_foley_note ||
      item.custom_label ||
      item.label ||
      "Audio annotation"
    );
  }
  return item.label || item.custom_label || "Manual annotation";
}

function getManualAnnotationDetail(item: ManualVisualAnnotation): string {
  const details = [
    item.subcategory || "Unspecified subcategory",
    item.label && item.label !== getManualAnnotationTitle(item) ? item.label : "",
    item.identity_affirmation && item.category !== "Identification"
      ? `Narrative Agent: ${item.identity_affirmation}`
      : "",
    item.role_affirmation && item.category !== "Role"
      ? `role: ${item.role_affirmation}`
      : "",
    item.teaches_regime ? "teaches regime" : "",
  ].filter(Boolean);

  return details.join(" • ");
}

function AutomaticEvidenceSection({
  category,
  analysisData,
  videoId,
  identityLedger,
  identityActionMessage,
  isIdentityActionBusy,
  identityDrafts,
  onCreateIdentityCandidates,
  onIdentityDraftChange,
  onPromoteIdentityCandidate,
}: {
  category?: ManualVisualAnnotation["category"];
  analysisData: any;
  videoId?: string;
  identityLedger?: IdentityCandidateLedger | null;
  identityActionMessage?: string;
  isIdentityActionBusy?: boolean;
  identityDrafts?: Record<string, string>;
  onCreateIdentityCandidates?: () => void;
  onIdentityDraftChange?: (candidateId: string, value: string) => void;
  onPromoteIdentityCandidate?: (candidate: IdentityCandidate, label: string) => void;
}) {
  if (category === "Identification") {
    const candidates = identityLedger?.candidates || [];
    const openCandidateEvidence = (candidate: IdentityCandidate) => {
      if (!videoId) return;
      const evidence = candidate.evidence || {};
      const start = numberFrom(evidence.time_start);
      const end = numberFrom(evidence.time_end);
      const label =
        candidate.promoted_identity ||
        candidate.candidate_label ||
        candidate.candidate_id;
      const target: EvidenceNavigationTarget = {
        id: candidate.candidate_id,
        label,
        evidenceType: "narrative_agent_refinement_candidate",
        sourcePanel: "ManualIdentification",
        start,
        end,
        openPanelType: "ManualIdentification",
        focusSurface: "narrative_agent_refinement_candidates",
        sourceRefs: {
          media_id: videoId,
          video_time: start,
          time_range: start !== undefined || end !== undefined ? { start, end } : undefined,
          bbox_id:
            evidence.track_id !== undefined && evidence.track_id !== null
              ? String(evidence.track_id)
              : null,
          annotation_id:
            evidence.annotation_id !== undefined && evidence.annotation_id !== null
              ? String(evidence.annotation_id)
              : candidate.candidate_id,
        },
        sourceItem: candidate as unknown as Record<string, unknown>,
      };
      openEvidenceNavigation(videoId, target);
      emitEvidenceTraceback(videoId, target);
    };
    return (
      <section className="mb-2 rounded border border-slate-800 bg-slate-950/20">
        <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
          <h3 className="text-[11px] font-semibold text-slate-200">
            Narrative Agent refinement candidates
          </h3>
          <span className="text-[10px] text-[var(--ui-passive-text)]">
            {candidates.length}
          </span>
        </div>
        <div className="space-y-2 p-2">
          {candidates.length === 0 ? (
            <div className="rounded border border-slate-800 bg-[#111214] px-2 py-1.5 text-[10px] text-[var(--ui-passive-text)]">
              No Narrative Agent candidates prepared for this analysis.
            </div>
          ) : (
            candidates.map((candidate) => (
              <div
                key={candidate.candidate_id}
                role="button"
                tabIndex={0}
                className="rounded border border-slate-800 bg-[#111214] px-2 py-2 text-[10px] text-slate-200"
                onClick={() => openCandidateEvidence(candidate)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    openCandidateEvidence(candidate);
                  }
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-medium">
                      {candidate.promoted_identity ||
                        candidate.candidate_label ||
                        candidate.candidate_id}
                    </div>
                    <div className="mt-0.5 text-[var(--ui-passive-text)]">
                      {candidate.evidence?.annotation_type || "annotation"}{" "}
                      {candidate.evidence?.track_id
                        ? `track ${candidate.evidence.track_id}`
                        : candidate.evidence?.annotation_id || ""}
                      {candidate.evidence?.time_start !== undefined
                        ? ` • ${formatSeconds(candidate.evidence.time_start)}`
                        : ""}
                    </div>
                  </div>
                  <span className="shrink-0 rounded border border-slate-700 px-1.5 py-0.5 text-[9px] text-slate-300">
                    {candidate.review_state || "unreviewed"}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <input
                    onClick={(event) => event.stopPropagation()}
                    value={
                      identityDrafts?.[candidate.candidate_id] ??
                      candidate.promoted_identity ??
                      ""
                    }
                    onChange={(event) =>
                      onIdentityDraftChange?.(
                        candidate.candidate_id,
                        event.target.value,
                      )
                    }
                    disabled={
                      isIdentityActionBusy || candidate.review_state === "promoted"
                    }
                    placeholder="Confirmed Narrative Agent label"
                    className="min-w-0 flex-1 rounded border border-slate-700 bg-[#171717] px-2 py-1 text-[10px] text-slate-100 outline-none focus:border-emerald-500/50 disabled:cursor-not-allowed disabled:opacity-50"
                  />
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onPromoteIdentityCandidate?.(
                        candidate,
                        identityDrafts?.[candidate.candidate_id] ||
                          candidate.promoted_identity ||
                          "",
                      );
                    }}
                    disabled={
                      isIdentityActionBusy ||
                      candidate.review_state === "promoted" ||
                      !(
                        identityDrafts?.[candidate.candidate_id] ||
                        candidate.promoted_identity ||
                        ""
                      ).trim()
                    }
                    className="shrink-0 rounded border border-emerald-500/30 bg-emerald-950/20 px-2 py-1 text-[10px] text-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Promote
                  </button>
                </div>
                <div className="mt-1 text-[var(--ui-passive-text)]">
                  Visual, cinematic, speaker, and reference evidence slots are reserved.
                </div>
              </div>
            ))
          )}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-[var(--ui-passive-text)]">
              {identityActionMessage || identityLedger?.status || "Candidate review ready."}
            </span>
            <button
              type="button"
              disabled={isIdentityActionBusy}
              className="rounded border border-cyan-500/30 bg-cyan-950/20 px-2 py-1 text-[10px] text-cyan-100 disabled:cursor-not-allowed disabled:opacity-50"
              onClick={onCreateIdentityCandidates}
            >
              Refresh candidates
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (category === "Audio") {
    const audioProsody = analysisData?.audioProsody || [];
    return (
      <section className="mb-2 rounded border border-slate-800 bg-slate-950/20">
        <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
          <h3 className="text-[11px] font-semibold text-slate-200">
            Automatic audio evidence
          </h3>
          <span className="text-[10px] text-[var(--ui-passive-text)]">
            {audioProsody.length}
          </span>
        </div>
        <div className="space-y-1 p-2">
          {audioProsody.length === 0 ? (
            <div className="rounded border border-slate-800 bg-[#111214] px-2 py-1.5 text-[10px] text-[var(--ui-passive-text)]">
              No automatic audio prosody cues available.
            </div>
          ) : (
            audioProsody.map((cue: any) => (
              <button
                key={cue.cue_id || `${cue.start}-${cue.end}`}
                type="button"
                className="block w-full rounded border border-slate-800 bg-[#111214] px-2 py-1.5 text-left text-[10px] text-slate-200 hover:bg-slate-900/60"
                onClick={() =>
                  publishSourceTime(videoId, Number(cue.start || 0))
                }
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium">
                    {cue.sound_environment?.label || "Audio cue"}
                  </span>
                  <span className="shrink-0 text-[var(--ui-passive-text)]">
                    {formatSeconds(cue.start)}-{formatSeconds(cue.end)}
                  </span>
                </div>
                <div className="mt-0.5 text-[var(--ui-passive-text)]">
                  Pace {cue.pace?.label || "n/a"} • Rhythm{" "}
                  {cue.rhythm_profile?.label || "n/a"} • Tonality{" "}
                  {cue.tonality_profile?.label || "n/a"}
                </div>
              </button>
            ))
          )}
        </div>
      </section>
    );
  }

  if (category === "Genre") {
    const sourceAnnotations = analysisData?.metadata?.sourceAnnotations || {};
    const rows = [
      ["Media genre", sourceAnnotations.genre],
      ["Media subgenre", sourceAnnotations.genre_subtype],
      ["Situational genre", sourceAnnotations.situational_genre],
      ["Situational subgenre", sourceAnnotations.situational_subtype],
    ].filter(([, value]) => value);

    return (
      <section className="mb-2 rounded border border-slate-800 bg-slate-950/20">
        <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
          <h3 className="text-[11px] font-semibold text-slate-200">
            Source genre evidence
          </h3>
          <span className="text-[10px] text-[var(--ui-passive-text)]">
            {rows.length}
          </span>
        </div>
        <div className="space-y-1 p-2">
          {rows.length === 0 ? (
            <div className="rounded border border-slate-800 bg-[#111214] px-2 py-1.5 text-[10px] text-[var(--ui-passive-text)]">
              No source-level genre annotations available.
            </div>
          ) : (
            rows.map(([label, value]) => (
              <div
                key={label}
                className="rounded border border-slate-800 bg-[#111214] px-2 py-1.5 text-[10px] text-slate-200"
              >
                <div className="font-medium">{value}</div>
                <div className="mt-0.5 text-[var(--ui-passive-text)]">
                  {label}
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    );
  }

  return null;
}

function MatureEvidenceStrip({ analysisData }: { analysisData: AnalysisData | null }) {
  const resolved = analysisData?.masterSchemaResolvedEvidence;
  if (!resolved) return null;
  const labels: Record<string, string> = {
    manual_correction: "Manual corrections",
    manual_annotation: "Manual annotations",
    mature_triangulated: "Triangulated",
    interpreted_detection: "Interpreted",
    raw_detection: "Raw",
  };
  const order: MatureEvidenceAuthority[] = resolved.authorityOrder || [];
  const counts = resolved.counts || {};
  return (
    <details className="mb-2 rounded border border-emerald-500/20 bg-emerald-950/10">
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-3 py-2 marker:hidden">
        <div>
          <div className="text-[11px] font-semibold text-emerald-200">
            Evidence reliability
          </div>
          <div className="mt-0.5 text-[10px] text-[var(--ui-passive-text)]">
            Master Schema first-read layer; raw repositories remain preserved.
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {order.map((authority) => (
            <span
              key={authority}
              className="rounded border border-slate-700 bg-[#111214] px-2 py-1 text-[10px] text-slate-200"
            >
              {labels[authority] || authority}: {counts[authority] || 0}
            </span>
          ))}
        </div>
      </summary>
    </details>
  );
}

function ConfirmedVisualIdentityStrip({
  analysisData,
  videoId,
}: {
  analysisData: AnalysisData | null;
  videoId: string;
}) {
  const records = (analysisData?.masterSchemaResolvedEvidence?.records || []).filter(
    (record) =>
      record.category === "identity" &&
      record.maturityRoute === "manual_visual.identity_affirmation",
  );
  if (records.length === 0) {
    return (
      <div className="px-3 py-2 text-[10px] text-[var(--ui-passive-text)]">
        No source-timed visual identity confirmations are available yet.
      </div>
    );
  }
  return (
    <div
      className="divide-y divide-white/5"
      data-vaa1-master-schema-visual-identity-occurrences="true"
    >
      {records.map((record) => (
        <button
          key={record.id}
          type="button"
          onClick={() => openVideoAtTime(videoId, Number(record.start || 0))}
          className="block w-full px-3 py-2 text-left hover:bg-white/[0.025]"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] text-slate-100">{record.label}</span>
            <span className="text-[10px] text-cyan-200">
              {Number(record.start || 0).toFixed(3)}s
            </span>
          </div>
          <div className="mt-1 text-[10px] text-[var(--ui-passive-text)]">
            manual confirmation · identity occurrence · source object{" "}
            {String(record.metadata?.source_object_ref || record.targetId || "")}
          </div>
        </button>
      ))}
    </div>
  );
}

function SpeakerAssignmentStrip({
  analysisData,
  videoId,
}: {
  analysisData: AnalysisData | null;
  videoId: string;
}) {
  const records = (analysisData?.masterSchemaResolvedEvidence?.records || []).filter(
    (record) =>
      record.category === "speaker_assignment" ||
      record.category === "speaker_audio_profile_candidate" ||
      record.category === "narrative_agent_prosody" ||
      record.category === "audio_source_prosody",
  );
  const continuityAudio = narrativeAgentContinuityMembers(analysisData, videoId)
    .filter((member) => ["audio", "transcript_audio"].includes(stringFrom(member.evidence_modality) || ""));
  if (records.length === 0 && continuityAudio.length === 0) {
    return (
      <div className="px-3 py-2 text-[10px] text-[var(--ui-passive-text)]">
        No governed speaker assignments have been saved from Transcript yet.
      </div>
    );
  }
  return (
    <div className="divide-y divide-white/5" data-vaa1-master-schema-speaker-assignments="true">
      {continuityAudio.map((member) => {
        const interval = asRecord(member.source_interval);
        const start = numberFrom(interval.start) || 0;
        const end = numberFrom(interval.end) ?? start;
        return <button
          key={`continuity-audio:${stringFrom(member.occurrence_id)}`}
          type="button"
          onClick={() => openVideoAtTime(videoId, start)}
          className="grid w-full grid-cols-[minmax(150px,1fr)_auto] gap-3 px-3 py-2 text-left hover:bg-white/[0.035]"
          data-vaa1-continuity-audio-occurrence="true"
        >
          <span><span className="block text-[11px] text-slate-100">{stringFrom(member.narrative_agent_label)}</span><span className="mt-0.5 block text-[9px] text-emerald-200">Mature confirmed audio occurrence · {stringFrom(member.authority)}</span></span>
          <span className="text-[10px] text-cyan-200">{formatSeconds(start)}–{formatSeconds(end)}</span>
        </button>;
      })}
      {records.map((record) => {
        const isProfile = record.category === "speaker_audio_profile_candidate";
        const isProsody =
          record.category === "narrative_agent_prosody" ||
          record.category === "audio_source_prosody";
        const start = Number(record.start || 0);
        const end = Number(record.end ?? start);
        return (
          <button
            key={record.id}
            type="button"
            onClick={() => openVideoAtTime(videoId, start)}
            className="grid w-full grid-cols-[minmax(150px,1fr)_auto] gap-3 px-3 py-2 text-left hover:bg-white/[0.035]"
          >
            <span>
              <span className="block text-[11px] text-slate-200">{record.label}</span>
              <span className="block text-[10px] text-slate-500">
                {isProsody
                  ? record.category === "narrative_agent_prosody"
                    ? "Governed Narrative Agent prosody"
                    : "Governed audio-source prosody"
                  : isProfile
                  ? "Voice-profile sample candidate · review required"
                  : record.metadata?.relation === "classified_as_audio_source"
                    ? "Confirmed audio source class"
                    : "Confirmed speaker assignment"}
              </span>
            </span>
            <span className="font-mono text-[10px] text-slate-400">
              {formatSeconds(start)}–{formatSeconds(end)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function formatAuditLabel(value: string): string {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (match) => match.toUpperCase());
}

const ANCHOR_SURFACE_NAVIGATION: Record<
  string,
  { panelType: string; evidenceType: string; focusSurface: string; label: string }
> = {
  panel_corrections: {
    panelType: "MasterSchema",
    evidenceType: "manual_panel_corrections",
    focusSurface: "panel_corrections",
    label: "Panel Corrections",
  },
  bbox_roi_corrections: {
    panelType: "VideoPanel",
    evidenceType: "bbox_roi_corrections",
    focusSurface: "bbox_roi_corrections",
    label: "Bbox Roi Corrections",
  },
  metadata_corrections: {
    panelType: "SourceMediaMetadata",
    evidenceType: "metadata_corrections",
    focusSurface: "metadata_corrections",
    label: "Metadata Corrections",
  },
  narrative_agent_profiles: {
    panelType: "ManualIdentification",
    evidenceType: "narrative_agent_profiles",
    focusSurface: "narrative_agent_profiles",
    label: "Narrative Agent Profiles",
  },
};

function surfaceNavigation(surface: { surface?: string; route?: string }) {
  const key = (surface.surface || surface.route || "").toLowerCase();
  return ANCHOR_SURFACE_NAVIGATION[key] || {
    panelType: "TracebackDrawer",
    evidenceType: key || "user_confirmed_anchor",
    focusSurface: key || "user_confirmed_anchor",
    label: formatAuditLabel(surface.surface || surface.route || "Anchor surface"),
  };
}

function ConfirmationProgramStrip({
  analysisData,
  videoId,
}: {
  analysisData: AnalysisData | null;
  videoId: string;
}) {
  const [localInspection, setLocalInspection] = useState<{
    id: string;
    label: string;
    kind: "anchor" | "family" | "program";
    status?: string;
    route?: string;
    note: string;
    target: EvidenceNavigationTarget;
  } | null>(null);
  const audit = analysisData?.metadata?.masterSchemaMaturityAudit;
  const anchor = audit?.user_confirmed_anchor;
  const program = audit?.confirmation_program;
  if (!anchor && !program) return null;
  const anchorSurfaces = anchor?.anchor_surfaces || [];
  const families = program?.confirmation_families || [];
  const openAnchorSurface = (surface: { surface?: string; status?: string; route?: string }) => {
    const navigation = surfaceNavigation(surface);
    const target: EvidenceNavigationTarget = {
      id: surface.surface || surface.route || navigation.focusSurface,
      label: navigation.label,
      evidenceType: navigation.evidenceType,
      sourcePanel: "MasterSchema",
      openPanelType: navigation.panelType === "TracebackDrawer" ? undefined : navigation.panelType,
      focusSurface: navigation.focusSurface,
      sourceRefs: { media_id: videoId, metadata_id: surface.route || surface.surface || null },
      sourceItem: surface as Record<string, unknown>,
    };
    setLocalInspection({
      id: target.id,
      label: navigation.label,
      kind: "anchor",
      status: surface.status || "pending",
      route: surface.route || surface.surface,
      note: "This tells Datascene which analyst-confirmed evidence can be trusted before wider matching or character interpretation.",
      target,
    });
  };
  const openConfirmationFamily = (family: string) => {
    const target: EvidenceNavigationTarget = {
      id: `confirmation_family:${family}`,
      label: formatAuditLabel(family),
      evidenceType: "concise_pattern_confirmation",
      sourcePanel: "MasterSchema",
      openPanelType: "TracebackDrawer",
      focusSurface: family,
      sourceRefs: { media_id: videoId, metadata_id: family },
      sourceItem: {
        confirmation_family: family,
        consults_user_confirmed_anchor: program?.consults_user_confirmed_anchor,
      },
    };
    setLocalInspection({
      id: target.id,
      label: formatAuditLabel(family),
      kind: "family",
      status: program?.consults_user_confirmed_anchor ? "uses confirmed anchors" : "anchor consultation pending",
      route: family,
      note: "This confirmation family describes what kind of character evidence should consult already-confirmed anchors before becoming mature data.",
      target,
    });
  };
  const inspectProgram = () => {
    const target: EvidenceNavigationTarget = {
      id: "user_confirmed_anchor",
      label: program?.consults_user_confirmed_anchor
        ? "Confirmed anchors are active"
        : "Anchor consultation pending",
      evidenceType: "user_confirmed_anchor",
      sourcePanel: "MasterSchema",
      focusSurface: "user_confirmed_anchor",
      sourceRefs: { media_id: videoId, metadata_id: "user_confirmed_anchor" },
      sourceItem: asRecord(audit),
    };
    setLocalInspection({
      id: target.id,
      label: target.label,
      kind: "program",
      status: program?.consults_user_confirmed_anchor ? "active" : "pending",
      route: "user_confirmed_anchor",
      note: anchor?.principle || "User confirmed corrections and annotations anchor mature sense-making.",
      target,
    });
  };
  return (
    <details className="mb-2 rounded border border-cyan-500/20 bg-cyan-950/10">
      <summary className="flex cursor-pointer list-none flex-wrap items-start justify-between gap-3 px-3 py-2 marker:hidden">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-cyan-200">
            Analyst confirmations
          </div>
          <div className="mt-0.5 max-w-3xl text-[10px] text-[var(--ui-passive-text)]">
            {anchor?.principle ||
              "User confirmed corrections and annotations anchor mature sense-making."}
          </div>
        </div>
        <span className="shrink-0 text-[10px] text-cyan-100">
          {anchorSurfaces.length} surfaces · {families.length} families
        </span>
      </summary>
      <div className="border-t border-cyan-900/40 px-3 py-2">
      <button type="button" className="rounded border border-cyan-700/60 bg-[#111214] px-2 py-1 text-[10px] text-cyan-100" onClick={inspectProgram}>
        Inspect confirmed anchors
      </button>
      {localInspection ? (
        <div
          className="mt-2 rounded border border-cyan-800/60 bg-cyan-950/20 px-2 py-2"
          data-vaa1-user-confirmed-anchor-local-inspection="true"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] font-semibold text-cyan-100">
                {localInspection.label}
              </div>
              <div className="mt-0.5 text-[10px] leading-relaxed text-[var(--ui-passive-text)]">
                {localInspection.note}
              </div>
            </div>
            <span className="shrink-0 rounded border border-cyan-700/60 bg-[#101010] px-1.5 py-0.5 text-[9px] uppercase tracking-[0.12em] text-cyan-100">
              {localInspection.status || localInspection.kind}
            </span>
          </div>
          <div className="mt-2 grid gap-1.5 sm:grid-cols-3">
            <div className="rounded border border-slate-800 bg-[#101010] px-2 py-1">
              <div className="text-[8px] uppercase tracking-[0.12em] text-slate-500">What this is</div>
              <div className="mt-0.5 text-[10px] text-slate-200">{localInspection.kind}</div>
            </div>
            <div className="rounded border border-slate-800 bg-[#101010] px-2 py-1">
              <div className="text-[8px] uppercase tracking-[0.12em] text-slate-500">Where it applies</div>
              <div className="mt-0.5 truncate text-[10px] text-slate-200">{localInspection.route || "anchor program"}</div>
            </div>
            <div className="rounded border border-slate-800 bg-[#101010] px-2 py-1">
              <div className="text-[8px] uppercase tracking-[0.12em] text-slate-500">Panel behavior</div>
              <div className="mt-0.5 text-[10px] text-slate-200">stays here unless opened</div>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              type="button"
              className="rounded border border-cyan-700/70 bg-[#101010] px-2 py-1 text-[10px] text-cyan-100 hover:bg-cyan-950/30"
              onClick={() => openEvidenceNavigation(videoId, localInspection.target)}
            >
              Open linked source
            </button>
            <button
              type="button"
              className="rounded border border-slate-700 bg-[#101010] px-2 py-1 text-[10px] text-slate-200 hover:border-cyan-700"
              onClick={() => emitEvidenceTraceback(videoId, localInspection.target)}
            >
              Open Traceback
            </button>
            <button
              type="button"
              className="rounded border border-slate-700 bg-[#101010] px-2 py-1 text-[10px] text-slate-300 hover:border-slate-500"
              onClick={() => setLocalInspection(null)}
            >
              Clear
            </button>
          </div>
        </div>
      ) : null}
      {anchorSurfaces.length > 0 && (
        <div className="mt-2 grid gap-1.5 sm:grid-cols-2 xl:grid-cols-4">
          {anchorSurfaces.map((surface) => {
            const navigation = surfaceNavigation(surface);
            return (
            <button
              key={surface.surface || surface.route}
              type="button"
              onClick={() => openAnchorSurface(surface)}
              className="rounded border border-slate-800 bg-[#111214] px-2 py-1.5"
            >
              <div className="text-[10px] font-medium text-slate-200">
                {navigation.label}
              </div>
              <div className="mt-0.5 text-[9px] uppercase tracking-[0.12em] text-cyan-200/80">
                {surface.status || "pending"}
              </div>
            </button>
          )})}
        </div>
      )}
      {families.length > 0 && (
        <div className="mt-2">
          <div className="mb-1 text-[10px] font-medium uppercase tracking-[0.12em] text-slate-400">
            Concise Pattern Confirmations
          </div>
          <div className="flex flex-wrap gap-1.5">
            {families.map((family) => (
              <button
                key={family}
                type="button"
                onClick={() => openConfirmationFamily(family)}
                className="rounded border border-slate-700 bg-[#111214] px-2 py-1 text-[10px] text-slate-200 hover:border-cyan-400/70 hover:bg-cyan-950/30"
              >
                {formatAuditLabel(family)}
              </button>
            ))}
          </div>
        </div>
      )}
      </div>
    </details>
  );
}

function masterSubjectRecords(
  analysisData: AnalysisData | null,
): MasterSchemaResolvedEvidenceRecord[] {
  return (analysisData?.masterSchemaResolvedEvidence?.records || []).filter((record) =>
    ["narrative_agent_profile", "character_role"].includes(record.category),
  );
}

function MasterSchemaSubjectStrip({
  analysisData,
  videoId,
}: {
  analysisData: AnalysisData | null;
  videoId: string;
}) {
  const subjects = masterSubjectRecords(analysisData);
  const presenceIntervals = analysisData?.annotationCorrections?.master_schema_presence_intervals || [];
  if (subjects.length === 0) {
    return null;
  }
  const openSubject = (subject: MasterSchemaResolvedEvidenceRecord) => {
    const sourceRefs = buildRecordSourceRefs(videoId, subject);
    const hasTime = subject.start !== undefined || sourceRefs.video_time !== undefined;
    const hasGeometry = Boolean(sourceRefs.bbox_id || sourceRefs.roi_id);
    const target: EvidenceNavigationTarget = {
      id: subject.id,
      label: subject.label,
      evidenceType: "narrative_agent",
      sourcePanel: subject.sourcePanel || "MasterSchema",
      start: numberFrom(subject.start ?? sourceRefs.video_time),
      end: numberFrom(subject.end ?? sourceRefs.time_range?.end),
      openPanelType:
        hasTime || hasGeometry ? "ManualIdentification" : "SourceMediaMetadata",
      focusSurface: "master_schema_subject_authority",
      sourceRefs,
      sourceItem: subject as unknown as Record<string, unknown>,
    };
    openEvidenceNavigation(videoId, target);
  };
  const openSubjectTraceback = (
    event: React.MouseEvent,
    subject: MasterSchemaResolvedEvidenceRecord,
  ) => {
    event.preventDefault();
    emitEvidenceTraceback(videoId, {
      id: subject.id,
      label: subject.label,
      evidenceType: "narrative_agent",
      sourcePanel: subject.sourcePanel || "MasterSchema",
      start: numberFrom(subject.start),
      end: numberFrom(subject.end),
      sourceRefs: buildRecordSourceRefs(videoId, subject),
      sourceItem: subject as unknown as Record<string, unknown>,
    });
  };
  return (
    <details className="mb-2 rounded border border-cyan-500/20 bg-cyan-950/10">
      <summary className="flex cursor-pointer list-none flex-wrap items-start justify-between gap-2 px-3 py-2 marker:hidden">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-cyan-200">
            Known character profiles
          </div>
          <div className="mt-0.5 text-[10px] text-[var(--ui-passive-text)]">
            Governed Narrative Agent Profiles and character-role metadata are the mature subject source for downstream panels.
          </div>
        </div>
        <span className="shrink-0 rounded border border-cyan-700/60 bg-[#111214] px-2 py-1 text-[10px] text-cyan-100">
          {subjects.length} governed subject{subjects.length === 1 ? "" : "s"}
        </span>
      </summary>
      <div className="grid gap-1.5 border-t border-cyan-900/40 p-2 md:grid-cols-2 xl:grid-cols-3">
        {subjects.slice(0, 18).map((subject) => {
          const subjectPresenceIntervals = presenceIntervalsForMasterSubject(presenceIntervals, subject);
          return (
          <button
            key={subject.id}
            type="button"
            data-vaa1-master-schema-subject-navigation="true"
            data-vaa1-master-schema-presence-interval-sync="true"
            onClick={() => openSubject(subject)}
            onContextMenu={(event) => openSubjectTraceback(event, subject)}
            className="rounded border border-slate-800 bg-[#111214] px-2 py-1.5 text-left hover:border-cyan-400/70 hover:bg-cyan-950/25"
          >
            <div className="truncate text-[10px] font-medium text-slate-100">
              {subject.label}
            </div>
            <div className="mt-0.5 truncate text-[9px] text-[var(--ui-passive-text)]">
              {subject.category.replaceAll("_", " ")} / {subject.maturityRoute || "master schema"}
            </div>
            {subjectPresenceIntervals.length > 0 ? (
              <div className="mt-1 flex flex-wrap gap-1">
                {subjectPresenceIntervals.slice(0, 2).map((interval) => (
                  <span
                    key={interval.id || `${interval.node_id}:${interval.start_seconds}`}
                    className="rounded border border-emerald-800/70 bg-emerald-950/20 px-1 py-0.5 text-[8px] text-emerald-100"
                    title={`${interval.source_panel || "MeaningNetwork"} / ${interval.authority_level || "candidate"}`}
                  >
                    {formatSeconds(interval.start_seconds)}-{formatSeconds(interval.end_seconds)}
                  </span>
                ))}
              </div>
            ) : null}
          </button>
        );})}
      </div>
    </details>
  );
}

function MatureProliferationMatchStrip({
  matches,
  videoId,
}: {
  matches?: EvidenceProliferationMatchSummary[];
  videoId: string;
}) {
  const visibleMatches = (matches || []).filter(
    (match) => match.request_id || match.candidate_count,
  );
  if (visibleMatches.length === 0) {
    return null;
  }
  return (
    <details className="mb-2 rounded border border-amber-500/20 bg-amber-950/10">
      <summary className="flex cursor-pointer list-none flex-wrap items-start justify-between gap-2 px-3 py-2 marker:hidden">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-amber-200">
            Suggested matches
          </div>
          <div className="mt-0.5 text-[10px] text-[var(--ui-passive-text)]">
            Mature evidence matches remain candidate support until source evidence confirms them.
          </div>
        </div>
        <span className="shrink-0 rounded border border-amber-700/60 bg-[#111214] px-2 py-1 text-[10px] text-amber-100">
          {visibleMatches.length} run{visibleMatches.length === 1 ? "" : "s"}
        </span>
      </summary>
      <div className="grid gap-1.5 border-t border-amber-900/40 p-2 md:grid-cols-2 xl:grid-cols-3">
        {visibleMatches.slice(0, 12).map((match, index) => {
          const requestId = match.request_id || `proliferation_match:${index}`;
          const candidateCount = Number(match.candidate_count || 0);
          const label = `${candidateCount} candidate${
            candidateCount === 1 ? "" : "s"
          } / ${match.status || "completed"}`;
          return (
            <button
              key={requestId}
              type="button"
              data-vaa1-proliferation-match-navigation="true"
              className="rounded border border-slate-800 bg-[#111214] px-2 py-1.5 text-left hover:border-amber-400/70 hover:bg-amber-950/25"
              onClick={() =>
                emitEvidenceTraceback(videoId, {
                  id: requestId,
                  label,
                  evidenceType: "evidence_proliferation_match",
                  sourcePanel: "MasterSchema",
                  sourceRefs: {
                    media_id: videoId,
                    metadata_id: requestId,
                  },
                  sourceItem: {
                    ...match,
                    governance: {
                      outputs_are_candidates_until_supported_by_evidence: true,
                      manual_correction_wins: true,
                      traceback_required: true,
                    },
                  },
                })
              }
            >
              <div className="truncate text-[10px] font-medium text-slate-100">
                {label}
              </div>
              <div className="mt-0.5 truncate text-[9px] text-[var(--ui-passive-text)]">
                {requestId}
              </div>
            </button>
          );
        })}
      </div>
    </details>
  );
}

function PanelDropdownSection({
  title,
  summary,
  count,
  defaultOpen = false,
  sectionId,
  layoutOrder = "",
  quiet = false,
  hidden = false,
  bodyOnly = false,
  children,
}: {
  title: string;
  summary?: string;
  count?: string | number;
  defaultOpen?: boolean;
  sectionId?: string;
  layoutOrder?: string;
  quiet?: boolean;
  hidden?: boolean;
  bodyOnly?: boolean;
  children: React.ReactNode;
}) {
  if (hidden) return null;

  if (bodyOnly) {
    return (
      <section
        id={sectionId}
        className={`${layoutOrder} shrink-0 border-b border-white/8 bg-[#222222]`}
        data-vaa1-feature-surface="true"
      >
        <div className="flex items-start justify-between gap-2 border-b border-white/8 bg-[#1d1d1d] px-3 py-2">
          <div className="min-w-0">
            <h3 className="text-[10px] font-medium uppercase tracking-[0.12em] text-slate-300">{title}</h3>
            {summary ? <p className="mt-0.5 max-w-[90ch] text-[9px] leading-relaxed text-slate-500">{summary}</p> : null}
          </div>
          {count !== undefined ? (
            <span className="shrink-0 rounded-full border border-white/10 bg-[#101010] px-2 py-1 text-[9px] tabular-nums text-slate-300">{count}</span>
          ) : null}
        </div>
        <div>{children}</div>
      </section>
    );
  }

  return (
    <details
      id={sectionId}
      className={quiet
        ? `${layoutOrder} group shrink-0 border-b border-white/8 bg-[#222222]`
        : `${layoutOrder} mb-2 rounded border border-slate-800 bg-slate-950/20`}
      open={defaultOpen ? true : undefined}
      data-vaa1-headline-dropdown="true"
      data-vaa1-quiet-governance-section={quiet ? "true" : undefined}
    >
      <summary className={quiet
        ? "flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 marker:content-none hover:bg-white/[0.025]"
        : "flex cursor-pointer list-none items-center justify-between gap-2 border-b border-slate-800 px-3 py-2 text-[11px] font-semibold text-slate-200 marker:content-none"}
      >
        <span className="min-w-0">
          <span className={quiet ? "block text-[11px] font-medium uppercase tracking-[0.14em] text-slate-400" : "block text-cyan-200"}>
            {title}
          </span>
          {summary ? (
            <span className={quiet
              ? "mt-1 hidden max-w-[90ch] text-[9px] font-normal normal-case leading-relaxed text-[var(--ui-passive-text)] group-open:block"
              : "mt-0.5 block text-[9px] font-normal normal-case leading-relaxed text-[var(--ui-passive-text)]"}
            >
              {summary}
            </span>
          ) : null}
        </span>
        {count !== undefined ? (
          <span className={quiet
            ? "shrink-0 rounded-full border border-white/10 bg-[#101010] px-2 py-1 text-[10px] font-normal tabular-nums text-slate-300"
            : "shrink-0 rounded border border-slate-700 bg-[#101010] px-1.5 py-0.5 text-[9px] font-normal text-slate-300"}
          >
            {count}
          </span>
        ) : null}
      </summary>
      <div className={quiet ? "space-y-2 bg-[#222222] px-3 py-2 text-slate-300" : "p-2"} data-vaa1-headline-dropdown-body="true">
        {children}
      </div>
    </details>
  );
}

function NarrativeAgentReadingRow({
  label,
  value,
  detail,
  onClick,
}: {
  label: string;
  value?: React.ReactNode;
  detail?: React.ReactNode;
  onClick?: () => void;
}) {
  const content = (
    <>
      <span className="min-w-0 text-[10px] font-medium text-slate-300">{label}</span>
      {detail ? <span className="min-w-0 max-w-[68ch] text-[9px] leading-[1.45] text-slate-400">{detail}</span> : <span />}
      {value !== undefined || onClick ? (
        <span className="flex shrink-0 items-center justify-end gap-2 text-right font-mono text-[9px] text-slate-300">
          {value !== undefined ? <span>{value}</span> : null}
          {onClick ? <span className="text-cyan-200">Open source</span> : null}
        </span>
      ) : null}
    </>
  );
  const className = "grid w-full grid-cols-[minmax(120px,0.7fr)_minmax(220px,1.8fr)_auto] items-baseline gap-x-3 border-b border-white/8 px-1 py-2 text-left last:border-b-0";
  return onClick ? (
    <button type="button" className={`${className} hover:bg-slate-900/40`} onClick={onClick}>{content}</button>
  ) : (
    <div className={className}>{content}</div>
  );
}

function NarrativeAgentCharacterPathsHome({
  analysisData,
  canonicalClaims,
  videoId,
  openPanel,
  onCommitTimelineHandle,
  onCommitVisualLineup,
  onGovernVisualFamilies,
}: {
  analysisData: any;
  canonicalClaims: ProjectedCanonicalClaim[];
  videoId: string;
  openPanel: (panelType: string, panelProps?: any) => void;
  onCommitTimelineHandle: (commit: NarrativeAgentTimelineHandleCommit) => void;
  onCommitVisualLineup: (assignments: NarrativeAgentVisualLineupAssignment[]) => Promise<void>;
  onGovernVisualFamilies: (action: NarrativeAgentFamilyGovernanceAction) => Promise<void>;
}) {
  const rows = useMemo(
    () => buildNarrativeAgentPathRows(analysisData, canonicalClaims, videoId),
    [analysisData, canonicalClaims, videoId],
  );
  const [selectedAgentKey, setSelectedAgentKey] = useState("");
  const [comparisonAgentKey, setComparisonAgentKey] = useState("");
  const [activeWorkspaceView, setActiveWorkspaceView] = useState<"confirm" | "compare" | "function">("confirm");
  const [activeWorkspaceTool, setActiveWorkspaceTool] = useState<"next" | "evidence" | "analysis" | "visual" | "memory" | "role" | "metrics">("next");
  const [activeNarrativeAgentArchetypeLens, setActiveNarrativeAgentArchetypeLens] =
    useState<NarrativeAgentArchetypeLensId>("shakespearean_performativity");
  const [selectedGraphNodeId, setSelectedGraphNodeId] = useState("");
  const [graphContextMenu, setGraphContextMenu] = useState<NarrativeAgentGraphContextMenu | null>(null);
  const [graphAnnotationSheet, setGraphAnnotationSheet] = useState<NarrativeAgentGraphAnnotationSheet | null>(null);
  const [graphDurationDrafts, setGraphDurationDrafts] = useState<Record<string, { start: number; end: number }>>({});
  const [graphNodeHandleDrag, setGraphNodeHandleDrag] = useState<{
    nodeId: string;
    handle: "start" | "end";
    originX: number;
    originStart: number;
    originEnd: number;
    secondsPerPixel: number;
  } | null>(null);
  const [videoTimelineCursor, setVideoTimelineCursor] = useState(0);
  const graphCanvasRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!rows.length) {
      if (selectedAgentKey) setSelectedAgentKey("");
      return;
    }
    if (!selectedAgentKey || !rows.some((row) => row.key === selectedAgentKey)) {
      setSelectedAgentKey(rows[0].key);
    }
  }, [rows, selectedAgentKey]);
  useEffect(() => {
    const handler = (payload: { analysisId?: string; label?: string; source?: string }) => {
      if (payload.analysisId !== videoId || payload.source === "character_evidence_graph") return;
      const key = normalizeAgentKey(payload.label || "");
      const matching = rows.find((row) => normalizeAgentKey(row.label) === key);
      if (matching && matching.key !== selectedAgentKey) {
        setSelectedAgentKey(matching.key);
        setSelectedGraphNodeId("");
        setGraphAnnotationSheet(null);
        setGraphContextMenu(null);
      }
    };
    eventBus.on("narrativeAgentSelectionChanged", handler);
    return () => eventBus.off("narrativeAgentSelectionChanged", handler);
  }, [rows, selectedAgentKey, videoId]);
  const selectedRow = rows.find((row) => row.key === selectedAgentKey) || rows[0];
  const comparisonRow = rows.find((row) => row.key === comparisonAgentKey) || rows.find((row) => row.key !== selectedRow?.key);
  const selectedTimelineHandles = selectedRow ? narrativeAgentTimelineHandles(selectedRow) : [];
  const activeNarrativeAgentArchetype = narrativeAgentArchetypeLensById(activeNarrativeAgentArchetypeLens);
  const selectedGraphModel = selectedRow
    ? buildNarrativeAgentGraphModel(selectedRow, selectedTimelineHandles, activeNarrativeAgentArchetypeLens)
    : { nodes: [], edges: [] };
  const selectedGraphNode =
    selectedGraphModel.nodes.find((node) => node.id === selectedGraphNodeId) ||
    selectedGraphModel.nodes[0];
  const selectedGraphNodeDraft = selectedGraphNode?.time !== undefined
    ? graphDurationDrafts[selectedGraphNode.id] || {
        start: selectedGraphNode.time,
        end: Math.max(selectedGraphNode.end ?? selectedGraphNode.time + 2, selectedGraphNode.time + 0.05),
      }
    : null;
  const selectedTimelineDomain = narrativeAgentTimelineDomain(selectedTimelineHandles);
  const selectedTimelineCursorLeft = selectedTimelineHandles.length
    ? narrativeAgentTimelinePositionForTime(videoTimelineCursor, selectedTimelineHandles)
    : 50;
  const selectedNearbyTimelineHandles = narrativeAgentNearestTimelineHandles(
    selectedTimelineHandles,
    videoTimelineCursor,
  );
  const selectedIdentityMemory = narrativeAgentIdentityMemoryForRow(analysisData, selectedRow);
  const selectedIdentityContinuityCandidates = narrativeAgentContinuityCandidatesForMemory(
    analysisData,
    selectedIdentityMemory,
  );
  const selectedVisualSampleSlots = arrayFromUnknown(
    selectedIdentityMemory?.visual_sample_slots,
  ).map(asRecord);
  const selectedAudioSampleSlots = arrayFromUnknown(
    selectedIdentityMemory?.audio_sample_slots,
  ).map(asRecord);
  const selectedAudiovisualSampleSlots = arrayFromUnknown(
    selectedIdentityMemory?.audiovisual_sample_slots,
  ).map(asRecord);
  const selectedCharacterRecommendations = selectedRow ? [
    ...(!selectedIdentityMemory ? [{
      title: "Create identity memory",
      detail: "Confirm this character on a time and BBox/ROI anchored source sample so future matches have a trusted reference.",
      action: "Use a visible source handle or BBox confirmation.",
    }] : []),
    ...(selectedVisualSampleSlots.length === 0 ? [{
      title: "Add visual samples",
      detail: "The character needs one or more source-linked visual samples, especially if clothing or setting changes between scenes.",
      action: "Open a source moment where the face or body is visible.",
    }] : []),
    ...(selectedAudioSampleSlots.length === 0 ? [{
      title: "Add audio samples",
      detail: "Voice and speech evidence should participate in character continuity, not only visual matching.",
      action: "Use a speaking moment or transcript-linked audio cue.",
    }] : []),
    ...(selectedRow.scenePresence.length === 0 ? [{
      title: "Mark scene presence",
      detail: "Scene-level presence helps Datascene understand where the character matters even before every BBox is resolved.",
      action: "Confirm the character in at least one governed scene.",
    }] : []),
    ...(selectedRow.manualCount === 0 ? [{
      title: "Add analyst confirmation",
      detail: "No manual confirmation is attached to this profile yet. A single good confirmation can strengthen downstream matching.",
      action: "Confirm a source-time annotation for this character.",
    }] : []),
    ...(selectedIdentityContinuityCandidates.length > 0 ? [{
      title: "Review possible matches",
      detail: `${selectedIdentityContinuityCandidates.length} continuity candidate${selectedIdentityContinuityCandidates.length === 1 ? "" : "s"} can be checked against this character.`,
      action: "Open the graph/source handles and compare candidates.",
    }] : []),
  ].slice(0, 4) : [];
  const selectedRelevanceSurface = selectedRow ? buildNarrativeAgentRelevanceSurface({
    row: selectedRow,
    activeLens: activeNarrativeAgentArchetype,
    graphModel: selectedGraphModel,
    timelineHandles: selectedTimelineHandles,
    visualSampleSlots: selectedVisualSampleSlots,
    audioSampleSlots: selectedAudioSampleSlots,
    audiovisualSampleSlots: selectedAudiovisualSampleSlots,
    continuityCandidates: selectedIdentityContinuityCandidates,
    recommendationsCount: selectedCharacterRecommendations.length,
  }) : null;
  const selectedProfileMaturity = selectedRow ? [
    {
      id: "profile",
      label: "Profile",
      state: selectedRow.profileIds.length > 0 ? "mature" : "candidate",
      detail: selectedRow.profileIds.length > 0
        ? `${selectedRow.profileIds.length} governed profile record${selectedRow.profileIds.length === 1 ? "" : "s"}`
        : "Candidate identity only",
    },
    {
      id: "visual",
      label: "Visual",
      state: selectedVisualSampleSlots.length > 0 ? "measured" : "missing",
      detail: selectedVisualSampleSlots.length > 0
        ? `${selectedVisualSampleSlots.length} source-linked visual sample${selectedVisualSampleSlots.length === 1 ? "" : "s"}`
        : "No source-linked visual samples",
    },
    {
      id: "voice",
      label: "Voice",
      state: selectedAudioSampleSlots.length > 0 || selectedAudiovisualSampleSlots.length > 0 ? "measured" : "missing",
      detail: selectedAudioSampleSlots.length > 0 || selectedAudiovisualSampleSlots.length > 0
        ? `${selectedAudioSampleSlots.length + selectedAudiovisualSampleSlots.length} source-linked audio sample${selectedAudioSampleSlots.length + selectedAudiovisualSampleSlots.length === 1 ? "" : "s"}`
        : "No source-linked voice samples",
    },
    {
      id: "continuity",
      label: "Continuity",
      state: selectedRow.scenePresence.length > 0 ? "measured" : selectedIdentityContinuityCandidates.length > 0 ? "candidate" : "missing",
      detail: selectedRow.scenePresence.length > 0
        ? `${selectedRow.scenePresence.length} source-linked scene occurrence${selectedRow.scenePresence.length === 1 ? "" : "s"}`
        : selectedIdentityContinuityCandidates.length > 0
          ? `${selectedIdentityContinuityCandidates.length} candidate match${selectedIdentityContinuityCandidates.length === 1 ? "" : "es"}`
          : "No continuity evidence",
    },
    {
      id: "authority",
      label: "Confirmed",
      state: selectedRow.manualCount > 0 ? "mature" : "missing",
      detail: selectedRow.manualCount > 0
        ? `${selectedRow.manualCount} analyst confirmation${selectedRow.manualCount === 1 ? "" : "s"}`
        : "No analyst confirmation",
    },
  ] as const : [];
  const selectedProfilePopulatedDimensions = selectedProfileMaturity.filter((dimension) => dimension.state !== "missing").length;
  const selectedProfileMatureDimensions = selectedProfileMaturity.filter((dimension) => dimension.state === "mature").length;
  useEffect(() => {
    const handler = (time: number) => {
      const next = Number(time);
      if (Number.isFinite(next)) {
        setVideoTimelineCursor(Math.max(0, next));
      }
    };
    const unsubscribeClock = subscribeSourceTime(videoId, handler);
    return () => unsubscribeClock();
  }, [videoId]);
  useEffect(() => {
    if (!selectedGraphModel.nodes.length) {
      if (selectedGraphNodeId) setSelectedGraphNodeId("");
      return;
    }
    if (!selectedGraphNodeId || !selectedGraphModel.nodes.some((node) => node.id === selectedGraphNodeId)) {
      setSelectedGraphNodeId(selectedGraphModel.nodes[0].id);
    }
  }, [selectedGraphModel.nodes, selectedGraphNodeId]);
  const openSelectedAgentAnnotationCard = () => {
    if (!selectedRow) return;
    const nodeId = narrativeAgentPathNodeId(selectedRow);
    const payload = {
      videoId,
      nodeId,
      label: selectedRow.label,
      sourcePanel: "NarrativeAgentPanel",
    };
    eventBus.emit("narrativeAgentGraphAnnotationCardRequested", payload);
  };
  const selectNarrativeAgentGraphNode = (node: NarrativeAgentGraphNode) => {
    setSelectedGraphNodeId(node.id);
    if (node.time !== undefined) {
      const nodeTime = node.time;
      setGraphDurationDrafts((current) => ({
        ...current,
        [node.id]: current[node.id] || {
          start: nodeTime,
          end: Math.max(node.end ?? nodeTime + 2, nodeTime + 0.05),
        },
      }));
    }
    if (videoId && node.time !== undefined) {
      seekNarrativeAgentGraphSource(videoId, node.time);
    }
    eventBus.emit("narrativeAgentGraphNodeSelected", {
      videoId,
      row_key: selectedRow?.key,
      label: selectedRow?.label,
      node_id: node.id,
      node_kind: node.kind,
      timestamp: node.time,
      end_timestamp: node.end,
      source_panel: "NarrativeAgentPanel",
    });
  };
  const graphEdgeNodes = (edge: NarrativeAgentGraphEdge) => ({
    source: selectedGraphModel.nodes.find((node) => node.id === edge.source),
    target: selectedGraphModel.nodes.find((node) => node.id === edge.target),
  });
  const graphItemSourceTime = (item: NarrativeAgentGraphNode | NarrativeAgentGraphEdge) => {
    if ("kind" in item && "x" in item) return item.time;
    const nodes = graphEdgeNodes(item as NarrativeAgentGraphEdge);
    return nodes.target?.time ?? nodes.source?.time;
  };
  const openNarrativeAgentGraphContextMenu = (
    event: React.MouseEvent,
    item: NarrativeAgentGraphNode | NarrativeAgentGraphEdge,
    kind: "node" | "edge",
  ) => {
    event.preventDefault();
    event.stopPropagation();
    if (kind === "node") selectNarrativeAgentGraphNode(item as NarrativeAgentGraphNode);
    setGraphContextMenu({
      x: event.clientX,
      y: event.clientY,
      kind,
      node: kind === "node" ? item as NarrativeAgentGraphNode : undefined,
      edge: kind === "edge" ? item as NarrativeAgentGraphEdge : undefined,
    });
  };
  const openNarrativeAgentGraphSheet = (
    item: NarrativeAgentGraphNode | NarrativeAgentGraphEdge,
    kind: "node" | "edge",
  ) => {
    setGraphAnnotationSheet({
      kind,
      node: kind === "node" ? item as NarrativeAgentGraphNode : undefined,
      edge: kind === "edge" ? item as NarrativeAgentGraphEdge : undefined,
    });
    setGraphContextMenu(null);
    eventBus.emit("narrativeAgentGraphAnnotationSheetOpened", {
      videoId,
      row_key: selectedRow?.key,
      lens_id: activeNarrativeAgentArchetypeLens,
      item_kind: kind,
      node_id: kind === "node" ? (item as NarrativeAgentGraphNode).id : undefined,
      edge_id: kind === "edge" ? (item as NarrativeAgentGraphEdge).id : undefined,
      source_panel: "NarrativeAgentPanel",
    });
  };
  const openNarrativeAgentGraphTraceback = (
    item: NarrativeAgentGraphNode | NarrativeAgentGraphEdge,
    kind: "node" | "edge",
  ) => {
    const sourceTime = graphItemSourceTime(item);
    const label = kind === "node"
      ? (item as NarrativeAgentGraphNode).label
      : (item as NarrativeAgentGraphEdge).label;
    const payload = {
      videoId,
      sourcePanel: "NarrativeAgentPanel",
      claim_id: kind === "node" ? (item as NarrativeAgentGraphNode).id : (item as NarrativeAgentGraphEdge).id,
      claim_label: label,
      claim_type: kind === "node" ? `narrative_agent_${(item as NarrativeAgentGraphNode).kind}` : "narrative_agent_relation",
      claim_status: "reviewable",
      maturity_level: "governed_projection",
      authority_level: "canonical_projection",
      review_status: "reviewable",
      source_refs: sourceTime === undefined ? {} : { time_range: { start: sourceTime, end: sourceTime } },
      sourceItem: item,
      lens_id: activeNarrativeAgentArchetypeLens,
    };
    eventBus.emit("openPanelRequest", { panelType: "TracebackDrawer", panelProps: { payload } });
    eventBus.emit("tracebackOpenRequested", payload);
    setGraphContextMenu(null);
  };
  const updateSelectedGraphNodeDraft = (patch: Partial<{ start: number; end: number }>) => {
    if (!selectedGraphNode || selectedGraphNode.time === undefined) return;
    setGraphDurationDrafts((current) => {
      const existing = current[selectedGraphNode.id] || selectedGraphNodeDraft || {
        start: selectedGraphNode.time || 0,
        end: Math.max(selectedGraphNode.end ?? (selectedGraphNode.time || 0) + 2, (selectedGraphNode.time || 0) + 0.05),
      };
      const start = Math.max(0, patch.start ?? existing.start);
      const end = Math.max(start + 0.05, patch.end ?? existing.end);
      return {
        ...current,
        [selectedGraphNode.id]: { start, end },
      };
    });
  };
  const startNarrativeAgentGraphNodeHandleDrag = (
    event: React.PointerEvent<HTMLSpanElement>,
    node: NarrativeAgentGraphNode,
    handle: "start" | "end",
  ) => {
    if (node.time === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    selectNarrativeAgentGraphNode(node);
    const existing = graphDurationDrafts[node.id] || {
      start: node.time,
      end: Math.max(node.end ?? node.time + 2, node.time + 0.05),
    };
    const graphWidth = Math.max(1, graphCanvasRef.current?.getBoundingClientRect().width || 520);
    const domainStart = selectedTimelineDomain?.start ?? 0;
    const domainEnd = Math.max(selectedTimelineDomain?.end ?? existing.end, existing.end, existing.start + 10);
    setGraphNodeHandleDrag({
      nodeId: node.id,
      handle,
      originX: event.clientX,
      originStart: existing.start,
      originEnd: existing.end,
      secondsPerPixel: Math.max((domainEnd - domainStart) / graphWidth, 0.01),
    });
  };
  useEffect(() => {
    if (!graphNodeHandleDrag) return;
    const handlePointerMove = (event: PointerEvent) => {
      const deltaSeconds = (event.clientX - graphNodeHandleDrag.originX) * graphNodeHandleDrag.secondsPerPixel;
      const nextStart = graphNodeHandleDrag.handle === "start"
        ? Math.max(0, graphNodeHandleDrag.originStart + deltaSeconds)
        : graphNodeHandleDrag.originStart;
      const nextEnd = graphNodeHandleDrag.handle === "end"
        ? Math.max(nextStart + 0.05, graphNodeHandleDrag.originEnd + deltaSeconds)
        : Math.max(nextStart + 0.05, graphNodeHandleDrag.originEnd);
      const draft = { start: nextStart, end: nextEnd };
      setGraphDurationDrafts((current) => ({
        ...current,
        [graphNodeHandleDrag.nodeId]: draft,
      }));
      if (videoId) {
        seekNarrativeAgentGraphSource(videoId, graphNodeHandleDrag.handle === "start" ? nextStart : nextEnd);
      }
      eventBus.emit("narrativeAgentGraphNodeHandleDragged", {
        videoId,
        row_key: selectedRow?.key,
        node_id: graphNodeHandleDrag.nodeId,
        handle: graphNodeHandleDrag.handle,
        start_timestamp: nextStart,
        end_timestamp: nextEnd,
        source_panel: "NarrativeAgentPanel",
      });
    };
    const handlePointerUp = () => setGraphNodeHandleDrag(null);
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [graphNodeHandleDrag, selectedRow?.key, videoId]);
  const confirmSelectedGraphNodePresence = () => {
    if (!selectedRow || !selectedGraphNode || !selectedGraphNodeDraft) return;
    onCommitTimelineHandle({
      row: selectedRow,
      handle: {
        key: `${selectedGraphNode.id}:quick-presence`,
        label: "manual",
        kind: selectedGraphNode.kind === "cue" ? "cue" : selectedGraphNode.kind === "source" ? "source" : "occurrence",
        time: selectedGraphNodeDraft.start,
        end: selectedGraphNodeDraft.end,
        title: `Manual presence ${formatSeconds(selectedGraphNodeDraft.start)}-${formatSeconds(selectedGraphNodeDraft.end)}`,
      },
    });
  };
  const focusWorkspaceSection = (sectionId: string) => {
    const section = document.getElementById(sectionId) as HTMLDetailsElement | null;
    if (!section) return;
    section.open = true;
    section.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <section
      className="flex flex-col"
      data-vaa1-narrative-agent-character-paths="true"
      data-vaa1-narrative-agent-reading-layout="operational-first"
    >
      <div
        className="order-1 border-b border-white/8 bg-[#181818] px-3 py-2"
        data-vaa1-narrative-agent-profile-maturity="true"
        data-vaa1-profile-maturity-is-evidence-coverage="true"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-[11px] font-medium text-slate-200">
              {selectedRow?.label || "No Narrative Agent selected"}
            </div>
            <div className="mt-0.5 text-[9px] text-slate-500">
              Data profile maturity · evidence coverage, not identity certainty
            </div>
          </div>
          <span className="shrink-0 rounded-full border border-white/10 bg-[#101010] px-2 py-1 text-[9px] tabular-nums text-slate-300">
            {selectedRow ? `${selectedProfilePopulatedDimensions}/5 populated · ${selectedProfileMatureDimensions}/5 mature` : "No profile"}
          </span>
        </div>
        <div className="mt-2 grid grid-cols-5 gap-1" role="list" aria-label="Narrative Agent data profile maturity">
          {selectedProfileMaturity.map((dimension) => (
            <div
              key={dimension.id}
              role="listitem"
              title={`${dimension.label}: ${dimension.detail}`}
              className="min-w-0"
              data-vaa1-profile-maturity-dimension={dimension.id}
              data-vaa1-profile-maturity-state={dimension.state}
            >
              <div className={`h-1.5 rounded-full ${
                dimension.state === "mature"
                  ? "bg-emerald-400"
                  : dimension.state === "measured"
                    ? "bg-cyan-500"
                    : dimension.state === "candidate"
                      ? "bg-amber-500"
                      : "bg-slate-800"
              }`} />
              <div className="mt-1 truncate text-[8px] uppercase tracking-[0.08em] text-slate-500">
                {dimension.label}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="order-2 border-b border-white/8 bg-[#1c1c1c] p-2" data-vaa1-narrative-agent-workspace-view-selector="true">
        <div className="grid grid-cols-3 gap-1.5" role="tablist" aria-label="Narrative Agent workflows">
          {([
            ["confirm", "Confirm & complete", selectedCharacterRecommendations.length, "Confirmations and missing information"],
            ["compare", "Compare agents", rows.length, "Identity, occurrence and continuity"],
            ["function", "Narrative function", selectedRow?.scenePresence.length || 0, "Role, relevance and interpretation"],
          ] as const).map(([id, label, count, description]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeWorkspaceView === id}
              onClick={() => {
                setActiveWorkspaceView(id);
                setActiveWorkspaceTool(id === "confirm" ? "next" : id === "compare" ? "visual" : "role");
              }}
              className={`min-w-0 rounded border px-2 py-2 text-left transition-colors ${activeWorkspaceView === id
                ? "border-cyan-500/60 bg-cyan-500/10"
                : "border-white/8 bg-[#151515] hover:border-white/20 hover:bg-white/[0.025]"}`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="truncate text-[10px] font-medium text-slate-200">{label}</span>
                <span className="text-[9px] tabular-nums text-slate-400">{count}</span>
              </span>
              <span className="mt-1 block truncate text-[8px] text-slate-500">{description}</span>
            </button>
          ))}
        </div>
      </div>
      <nav className="order-3 flex min-h-9 items-stretch gap-px overflow-x-auto border-b border-white/8 bg-[#111] px-2 pt-1" aria-label="Active Narrative Agent workflow tools" data-vaa1-character-workspace-module-rail="true">
        {(activeWorkspaceView === "confirm"
          ? [["next", "Next work"], ["evidence", "Evidence map"], ["analysis", "Analyst actions"]]
          : activeWorkspaceView === "compare"
            ? [["visual", "Visual comparison"], ["memory", "Matching memory"]]
            : [["role", "Narrative role"], ["metrics", "Significance & relevance"]]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveWorkspaceTool(id as typeof activeWorkspaceTool)}
            className={`whitespace-nowrap border-b-2 px-3 py-2 text-[9px] font-medium uppercase tracking-[0.08em] ${activeWorkspaceTool === id ? "border-cyan-400 text-cyan-100" : "border-transparent text-slate-500 hover:text-slate-300"}`}
          >
            {label}
          </button>
        ))}
        <button type="button" onClick={() => openPanel("MeaningPlot", videoId ? { videoId } : {})} className="ml-auto whitespace-nowrap px-3 py-2 text-[9px] text-slate-500 hover:text-slate-300">Plot map ↗</button>
      </nav>
      <PanelDropdownSection
        title="Character Governance Navigation"
        summary="Start with one character, then inspect what Datascene knows, what is missing, and what should be confirmed next. Open the associated plot map without leaving this panel's selected character state."
        sectionId="narrative-agent-governance-navigation"
        layoutOrder="order-3"
        quiet
        bodyOnly
        hidden
      >
        <button
          type="button"
          className="rounded-full border border-white/10 bg-[#101010] px-2 py-1 text-[10px] text-slate-300 hover:bg-white/5"
          onClick={() => openPanel("MeaningPlot", videoId ? { videoId } : {})}
        >
          Open plot map
        </button>
      </PanelDropdownSection>

      <PanelDropdownSection
        title="Statistical Interpretation"
        summary="Native statistical interpretation associated with the selected Narrative Agent evidence."
        sectionId="narrative-agent-statistical-interpretation"
        layoutOrder="order-3"
        quiet
        bodyOnly
        hidden
      >
        <NativeStatisticalInterpretationStrip
          run={analysisData?.nativeStatisticalInterpretation}
          panel="narrative_agent"
        />
      </PanelDropdownSection>

      <PanelDropdownSection
        title="Selected Narrative Agent"
        summary="Choose the character who anchors every workflow below."
        count={`${rows.length} profiles`}
        sectionId="narrative-agent-character-selection"
        layoutOrder="order-0"
        quiet
        bodyOnly
        hidden={false}
      >
      <div data-vaa1-narrative-agent-single-profile-selector="true">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <label className="min-w-[220px] flex-1">
            <span className="block text-[10px] text-slate-400">
              Character
            </span>
            <select
              className="mt-1 w-full rounded border border-white/8 bg-[#151515] px-3 py-2 text-[11px] text-slate-200 outline-none focus:border-slate-500"
              value={selectedAgentKey}
              data-vaa1-narrative-agent-profile-dropdown="true"
              onChange={(event) => {
                const nextKey = event.target.value;
                setSelectedAgentKey(nextKey);
                const nextRow = rows.find((row) => row.key === nextKey);
                if (nextRow) {
                  eventBus.emit("narrativeAgentSelectionChanged", {
                    analysisId: videoId,
                    label: nextRow.label,
                    source: "character_evidence_graph",
                  });
                }
              }}
            >
              {rows.length === 0 ? (
                <option value="">No governed Narrative Agents</option>
              ) : (
                rows.map((row) => {
                  const duplicateLabelCount = rows.filter(
                    (candidate) => normalizeAgentKey(candidate.label) === normalizeAgentKey(row.label),
                  ).length;
                  return (
                  <option key={`narrative-agent-option:${row.key}`} value={row.key}>
                    {row.label}
                    {duplicateLabelCount > 1
                      ? ` · confirmed occurrence ${formatSeconds(row.start)}`
                      : ""}
                  </option>
                  );
                })
              )}
            </select>
          </label>
          <div className="text-right text-[9px] text-[var(--ui-passive-text)]">
            {rows.length} canonical profile{rows.length === 1 ? "" : "s"}
            <br />
            One-character view
          </div>
        </div>
        {selectedRow && selectedRow.sourceLabels.length > 1 ? (
          <div
            className="mt-2 flex flex-wrap gap-1"
            data-vaa1-narrative-agent-combined-profile-aliases="true"
          >
            <span className="text-[9px] text-slate-500">Known labels:</span>
            {selectedRow.sourceLabels.slice(0, 8).map((label) => (
              <span
                key={`narrative-agent-combined-label:${selectedRow.key}:${label}`}
                className="text-[9px] text-slate-400 after:ml-1 after:content-[','] last:after:content-none"
              >
                {label}
              </span>
            ))}
          </div>
        ) : null}
      </div>
      </PanelDropdownSection>

      <PanelDropdownSection
        title="Visual Narrative Agent lineups"
        summary="Compare compact source-linked facial occurrences across several expected Narrative Agent families; drag mistakes between rows and confirm in batches."
        count={`${rows.length} families`}
        sectionId="narrative-agent-visual-cluster-lineups"
        layoutOrder="order-3"
        quiet
        bodyOnly
        hidden={activeWorkspaceTool !== "visual"}
      >
        <div className="grid gap-2 border-b border-white/8 bg-[#181818] p-3 md:grid-cols-[1fr_auto_1fr]" data-vaa1-narrative-agent-comparison-selector="true">
          <div className="rounded border border-cyan-500/30 bg-cyan-500/5 p-2">
            <div className="text-[8px] uppercase tracking-[0.12em] text-cyan-300">Primary agent</div>
            <div className="mt-1 truncate text-[11px] font-medium text-slate-100">{selectedRow?.label || "No agent selected"}</div>
            <div className="mt-1 text-[9px] text-slate-500">{selectedRow?.manualCount || 0} confirmations · {selectedRow?.scenePresence.length || 0} scenes</div>
          </div>
          <div className="self-center text-center text-[9px] uppercase tracking-[0.12em] text-slate-600">versus</div>
          <label className="rounded border border-white/10 bg-[#151515] p-2">
            <span className="block text-[8px] uppercase tracking-[0.12em] text-slate-500">Comparison agent</span>
            <select
              value={comparisonRow?.key || ""}
              onChange={(event) => setComparisonAgentKey(event.target.value)}
              className="mt-1 w-full bg-transparent text-[11px] font-medium text-slate-100 outline-none"
              aria-label="Comparison Narrative Agent"
            >
              {rows.filter((row) => row.key !== selectedRow?.key).map((row) => (
                <option key={`comparison:${row.key}`} value={row.key}>{row.label}</option>
              ))}
            </select>
            <span className="mt-1 block text-[9px] text-slate-500">{comparisonRow?.manualCount || 0} confirmations · {comparisonRow?.scenePresence.length || 0} scenes</span>
          </label>
        </div>
        <NarrativeAgentVisualClusterLineup
          analysisData={analysisData}
          rows={rows}
          selectedRow={selectedRow}
          videoId={videoId}
          onCommit={onCommitVisualLineup}
          onGovernFamilies={onGovernVisualFamilies}
        />
      </PanelDropdownSection>

      <PanelDropdownSection
        title="StatsKit + Significance + Relevance"
        summary="Ranks this character's source-linked evidence for the current analyst task."
        count={selectedRelevanceSurface ? `${formatNarrativeAgentScore(selectedRelevanceSurface.overallScore)} relevance` : "pending"}
        sectionId="narrative-agent-analytical-metadata"
        layoutOrder="order-3"
        quiet
        bodyOnly
        hidden={activeWorkspaceTool !== "metrics"}
      >
        {selectedRelevanceSurface ? (
          <div
            className="mx-auto max-w-[920px]"
            data-vaa1-statskit-significance-relevance-surface="true"
            data-vaa1-relevance-radar-selected-character={selectedRow?.label || ""}
          >
            <div className="mb-1 text-[9px] font-medium text-slate-400">Operational evidence</div>
            <div className="border-y border-white/8" data-vaa1-statskit-source-signals="true">
              {selectedRelevanceSurface.statsSignals.map((signal, signalIndex) => (
                <NarrativeAgentReadingRow
                  key={`statskit-signal:${signal.label}:${signalIndex}`}
                  label={signal.label}
                  detail={signal.detail}
                  value={signal.value}
                />
              ))}
            </div>

            <div className="mt-3 text-[9px] font-medium text-slate-400">Relevance dimensions</div>
            <div className="mt-1 border-y border-white/8" data-vaa1-relevance-radar-dimensions="true">
              {selectedRelevanceSurface.dimensions.map((dimension, dimensionIndex) => (
                <NarrativeAgentReadingRow
                  key={`relevance-radar-dimension:${dimension.id}:${dimensionIndex}`}
                  label={dimension.label}
                  detail={`${dimension.reason} · ${dimension.evidenceCount} evidence signal${dimension.evidenceCount === 1 ? "" : "s"}`}
                  value={formatNarrativeAgentScore(dimension.score)}
                  onClick={dimension.sourceTime === undefined ? undefined : () => openVideoAtTime(videoId, dimension.sourceTime as number)}
                />
              ))}
            </div>

            <div className="mt-3 text-[9px] font-medium text-slate-400">Interpretive claims</div>
            <div className="mt-1 border-y border-white/8" data-vaa1-significancekit-claims="true">
              {selectedRelevanceSurface.significanceClaims.map((claim, claimIndex) => (
                <NarrativeAgentReadingRow
                  key={`significance-claim:${claim.level}:${claim.title}:${claimIndex}`}
                  label={`${claim.level} · ${claim.title}`}
                  detail={claim.text}
                  value={`${claim.evidenceCount} linked`}
                  onClick={claim.sourceTime === undefined ? undefined : () => openVideoAtTime(videoId, claim.sourceTime as number)}
                />
              ))}
            </div>

            <details className="mt-3 border-y border-white/8" data-vaa1-narrative-agent-context-metadata="true">
              <summary className="cursor-pointer list-none px-1 py-1.5 text-[9px] font-medium text-slate-400">Analytical context · metadata and settings</summary>
              <div className="border-t border-white/8">
                <NarrativeAgentReadingRow label="Analyst goal" value={selectedRelevanceSurface.context.analystGoal} />
                <NarrativeAgentReadingRow label="Active lens" value={selectedRelevanceSurface.context.activeLens} />
                <NarrativeAgentReadingRow label="Scope" value={selectedRelevanceSurface.context.scope} />
                <NarrativeAgentReadingRow
                  label="First source"
                  value={selectedRelevanceSurface.firstSourceTime !== undefined ? formatSeconds(selectedRelevanceSurface.firstSourceTime) : "pending"}
                  onClick={selectedRelevanceSurface.firstSourceTime === undefined ? undefined : () => openVideoAtTime(videoId, selectedRelevanceSurface.firstSourceTime as number)}
                />
              </div>
            </details>
          </div>
        ) : (
          <div className="rounded border border-white/8 bg-[#171717] px-3 py-3 text-[10px] text-slate-300">
            Select a governed character profile to calculate source-linked relevance and significance.
          </div>
        )}
      </PanelDropdownSection>

      <PanelDropdownSection
        title="Recommended Next Steps"
        summary="Practical checks that would make this character more useful for analysis and matching."
        count={selectedCharacterRecommendations.length || "ready"}
        sectionId="narrative-agent-next-actions"
        layoutOrder="order-3"
        quiet
        bodyOnly
        hidden={activeWorkspaceTool !== "next"}
      >
        {selectedCharacterRecommendations.length > 0 ? (
          <div className="divide-y divide-white/8" data-vaa1-narrative-agent-recommendations="true">
            {selectedCharacterRecommendations.map((recommendation) => (
              <div
                key={`${selectedRow?.key}:recommendation:${recommendation.title}`}
                className="grid gap-x-4 px-1 py-2 md:grid-cols-[minmax(150px,0.6fr)_minmax(260px,1.5fr)]"
              >
                <div className="text-[10px] text-slate-200">
                  {recommendation.title}
                </div>
                <div className="text-[10px] leading-relaxed text-[var(--ui-passive-text)]">
                  {recommendation.detail}
                </div>
                <div className="mt-1 text-[9px] text-slate-400 md:col-start-2">
                  {recommendation.action}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded border border-white/8 bg-[#171717] px-3 py-3 text-[10px] text-slate-300">
            This character already has the basic source-linked evidence needed for first-pass interpretation.
          </div>
        )}
      </PanelDropdownSection>

      <PanelDropdownSection
        title="Character analysis"
        summary="Open the working surface needed for the next character-related decision."
        count="workbench"
        sectionId="narrative-agent-analysis-actions"
        layoutOrder="order-3"
        quiet
        bodyOnly
        hidden={activeWorkspaceTool !== "analysis"}
      >
        <div
          className="flex flex-wrap gap-x-4 gap-y-2"
          data-vaa1-narrative-agent-review-compass="true"
          data-vaa1-narrative-agent-operational-actions="true"
        >
          <button type="button" className="text-[10px] text-slate-300 hover:text-white" onClick={() => focusWorkspaceSection("narrative-agent-character-evidence")}>Review evidence</button>
          <button type="button" className="text-[10px] text-slate-300 hover:text-white" onClick={() => openPanel("SceneCards", videoId ? { videoId } : {})}>Review scenes</button>
          <button type="button" className="text-[10px] text-slate-300 hover:text-white" onClick={() => focusWorkspaceSection("narrative-agent-interpretation")}>Interpret character</button>
          <button type="button" className="text-[10px] text-slate-300 hover:text-white" onClick={() => focusWorkspaceSection("narrative-agent-next-actions")}>Govern next actions</button>
          <button type="button" className="text-[10px] text-slate-300 hover:text-white" onClick={() => focusWorkspaceSection("narrative-agent-analytical-metadata")}>Inspect analytical support</button>
          {selectedRow?.start !== undefined ? (
            <button type="button" className="text-[10px] text-slate-300 hover:text-white" onClick={() => openVideoAtTime(videoId, selectedRow.start || 0)}>Open first source</button>
          ) : null}
        </div>
      </PanelDropdownSection>

      <PanelDropdownSection
        title="Matching Memory"
        summary="Shows whether this character has source-linked visual/audio samples that can support future matching."
        count={selectedIdentityMemory ? "memory linked" : "memory pending"}
        sectionId="narrative-agent-matching-memory"
        layoutOrder="order-3"
        quiet
        bodyOnly
        hidden={activeWorkspaceTool !== "memory"}
      >
      <div data-vaa1-narrative-agent-proliferation-provenance="true">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-slate-400">
              Matching memory
            </div>
            <div className="mt-0.5 text-[10px] leading-relaxed text-[var(--ui-passive-text)]">
              Manual Narrative Agent confirmations seed audiovisual identity memory, continuity candidates, and source-timed review.
            </div>
          </div>
          <div className="flex flex-wrap gap-1">
            <span className="rounded-full border border-white/10 bg-[#101010] px-2 py-1 text-[10px] text-slate-300">
              {selectedIdentityMemory ? "memory linked" : "memory pending"}
            </span>
            <span
              className="rounded-full border border-white/10 bg-[#101010] px-2 py-1 text-[10px] text-slate-300"
              data-vaa1-narrative-agent-constellational-matching-governance="true"
            >
              constellation governed
            </span>
          </div>
        </div>
        {selectedIdentityMemory ? (
          <>
            {(() => {
              const metaAnchor = narrativeAgentMetaAnchor(selectedIdentityMemory);
              const ready = metaAnchor.automatic_confirmation_ready === true;
              const aliases = arrayStringsFromUnknown(metaAnchor.aliases);
              return (
                <div
                  className="mt-2 rounded border border-white/8 bg-[#121212] px-3 py-3"
                  data-vaa1-narrative-agent-meta-anchor="true"
                  data-vaa1-narrative-agent-meta-anchor-ready={ready ? "true" : "false"}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
                        canonical meta anchor
                      </div>
                      <div className="mt-1 text-[11px] font-medium text-slate-100">
                        {String(metaAnchor.canonical_label || selectedIdentityMemory.canonical_label || "Unnamed agent")}
                      </div>
                    </div>
                    <span className={`rounded-full border px-2 py-1 text-[9px] ${
                      ready
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                        : "border-amber-500/30 bg-amber-500/10 text-amber-200"
                    }`}>
                      {ready ? "automatic confirmation ready" : "more independent evidence needed"}
                    </span>
                  </div>
                  <div className="mt-1 text-[9px] leading-relaxed text-[var(--ui-passive-text)]">
                    {aliases.length > 0 ? `Known labels: ${aliases.join(", ")}. ` : ""}
                    Proliferation is source-occurrence scoped; manual corrections always take precedence.
                  </div>
                </div>
              );
            })()}
            <div className="mt-2 grid gap-1.5 md:grid-cols-3">
              <div
                className="rounded border border-white/8 bg-[#151515] px-3 py-3"
                data-vaa1-narrative-agent-multi-visual-samples="true"
              >
                <div className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
                  visual samples
                </div>
                <div className="mt-1 text-[14px] font-semibold text-slate-100">
                  {selectedVisualSampleSlots.length}
                </div>
                <div className="mt-0.5 text-[9px] leading-relaxed text-[var(--ui-passive-text)]">
                  multiple looks retained for clothing, lighting, scale, and scene changes
                </div>
              </div>
              <div
                className="rounded border border-white/8 bg-[#151515] px-3 py-3"
                data-vaa1-narrative-agent-audiovisual-memory="true"
              >
                <div className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
                  audio windows
                </div>
                <div className="mt-1 text-[14px] font-semibold text-slate-100">
                  {selectedAudioSampleSlots.length}
                </div>
                <div className="mt-0.5 text-[9px] leading-relaxed text-[var(--ui-passive-text)]">
                  audiovisual samples pair appearance with voice or source-audio windows
                </div>
              </div>
              <div className="rounded border border-white/8 bg-[#151515] px-3 py-3">
                <div className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
                  continuity candidates
                </div>
                <div className="mt-1 text-[14px] font-semibold text-slate-100">
                  {selectedIdentityContinuityCandidates.length}
                </div>
                <div className="mt-0.5 text-[9px] leading-relaxed text-[var(--ui-passive-text)]">
                  late or unresolved BBoxes stay reviewable until an analyst decision
                </div>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {selectedAudiovisualSampleSlots.slice(0, 6).map((slot, index) => {
                const time = asRecord(slot.time);
                const start = numberFrom(time.start ?? time.time_start);
                return (
                  <button
                    key={stringFrom(slot.sample_id) || `av-memory:${index}`}
                    type="button"
                    className="rounded-full border border-white/10 bg-[#101010] px-2 py-1 text-[10px] text-slate-300 hover:bg-white/5"
                    title={stringFrom(slot.sample_state) || "audiovisual identity memory"}
                    onClick={() => {
                      if (start !== undefined) openVideoAtTime(videoId, start);
                    }}
                  >
                    AV {formatNarrativeAgentTimeRange(slot.time)}
                  </button>
                );
              })}
              {selectedIdentityContinuityCandidates.slice(0, 4).map((candidate, index) => {
                const time = asRecord(candidate.target_time);
                const start = numberFrom(time.start ?? time.time_start);
                return (
                  <button
                    key={stringFrom(candidate.candidate_id) || `continuity:${index}`}
                    type="button"
                    className="rounded-full border border-white/10 bg-[#101010] px-2 py-1 text-[10px] text-slate-300 hover:bg-white/5"
                    title="Review continuity candidate from Mature Data Proliferation bus"
                    onClick={() => {
                      if (start !== undefined) openVideoAtTime(videoId, start);
                    }}
                  >
                    candidate {formatNarrativeAgentTimeRange(candidate.target_time)}
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <div className="mt-2 rounded border border-white/8 bg-[#171717] px-3 py-3 text-[10px] text-slate-300">
            Confirm this agent in a source-time/BBox anchored annotation to create audiovisual identity memory for proliferation.
          </div>
        )}
      </div>
      </PanelDropdownSection>

      <PanelDropdownSection
        title="Interpretation Lenses"
        summary="Optional theory views for reading the character. These do not overwrite source evidence or identity labels."
        count={activeNarrativeAgentArchetype.tradition}
        sectionId="narrative-agent-interpretation"
        layoutOrder="order-3"
        quiet
        bodyOnly
        hidden={activeWorkspaceTool !== "role"}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="max-w-3xl text-[10px] leading-relaxed text-[var(--ui-passive-text)]">
            <span className="font-medium text-slate-300">
              {activeNarrativeAgentArchetype.label} / {activeNarrativeAgentArchetype.tradition}.
            </span>{" "}
            {activeNarrativeAgentArchetype.description} {activeNarrativeAgentArchetype.graphDescription}
            <span className="ml-1 text-slate-500">
              Interpretive readings stay separate from agent identity.
            </span>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-1" data-vaa1-narrative-agent-local-archetype-lenses="true">
          {NARRATIVE_AGENT_ARCHETYPE_LENSES.map((lens) => {
            const active = lens.id === activeNarrativeAgentArchetypeLens;
            return (
              <button
                key={lens.label}
                type="button"
                className={`rounded border px-1.5 py-0.5 text-[9px] ${
                  active
                    ? "border-slate-500 bg-white/5 text-slate-200"
                    : "border-white/10 bg-[#101010] text-slate-400 hover:bg-white/5 hover:text-slate-200"
                }`}
                title={lens.description}
                data-vaa1-narrative-agent-archetype-local-control="true"
                onClick={() => {
                  setActiveNarrativeAgentArchetypeLens(lens.id);
                  eventBus.emit("narrativeAgentArchetypeLensChanged", {
                    videoId,
                    lens_id: lens.id,
                    source_panel: "NarrativeAgentPanel",
                    focus_panel_changed: false,
                  });
                }}
              >
                {lens.label} / {lens.tradition}
              </button>
            );
          })}
        </div>
      </PanelDropdownSection>

      <PanelDropdownSection
        title="Character Evidence Graph"
        summary="Trace source moments, scene presence, cues, and quick confirmations for the selected character."
        count={selectedGraphModel.nodes.length ? `${selectedGraphModel.nodes.length} nodes` : "no graph"}
        sectionId="narrative-agent-character-evidence"
        layoutOrder="order-3"
        quiet
        bodyOnly
        hidden={activeWorkspaceTool !== "evidence"}
      >
      <div className="space-y-1.5">
        {rows.length === 0 ? (
          <div className="rounded border border-white/8 bg-[#171717] px-3 py-3 text-[10px] text-slate-300">
            No governed Narrative Agent paths yet. Confirm or name an agent to seed this home.
          </div>
        ) : selectedRow ? (
              <div
                key={selectedRow.key}
                className="rounded border border-white/8 bg-[#151515] px-3 py-3"
                data-vaa1-narrative-agent-path-row="true"
                data-vaa1-narrative-agent-single-profile-view="true"
              >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-[11px] font-medium text-slate-100">
                    {selectedRow.label}
                  </div>
                  <div className="mt-0.5 text-[9px] text-[var(--ui-passive-text)]">
                    {selectedRow.source}
                    {selectedRow.role ? ` / ${selectedRow.role}` : ""}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-1">
                  {selectedRow.start !== undefined && (
                    <button
                      type="button"
                      className="rounded-full border border-white/10 bg-[#101010] px-2 py-1 text-[10px] text-slate-300 hover:bg-white/5"
                      onClick={() => openVideoAtTime(videoId, selectedRow.start || 0)}
                    >
                      source {formatSeconds(selectedRow.start)}
                    </button>
                  )}
                  <button
                    type="button"
                    className="rounded-full border border-white/10 bg-[#101010] px-2 py-1 text-[10px] text-slate-300 hover:bg-white/5"
                    onClick={() => openPanel("MeaningPlot", videoId ? { videoId } : {})}
                  >
                    plot map
                  </button>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                <span className="rounded border border-slate-700 px-1.5 py-0.5 text-[9px] text-slate-400">
                  cues {selectedRow.cueCount}
                </span>
                <span className="rounded border border-slate-700 px-1.5 py-0.5 text-[9px] text-slate-400">
                  scenes {selectedRow.sceneCount}
                </span>
                <span className="rounded border border-slate-700 px-1.5 py-0.5 text-[9px] text-slate-400">
                  manual {selectedRow.manualCount}
                </span>
                {selectedRow.evidenceChips.slice(0, 6).map((chip) => (
                  <span
                    key={chip}
                    className="rounded-full border border-white/10 bg-[#101010] px-2 py-1 text-[10px] text-slate-300"
                  >
                    {chip}
                  </span>
                ))}
              </div>
              {selectedVisualSampleSlots.length > 0 ? (
                <div
                  className="mt-2 flex gap-1 overflow-x-auto pb-1"
                  data-vaa1-narrative-agent-graph-visual-thumbnail-strip="true"
                >
                  {selectedVisualSampleSlots.slice(0, 8).map((slot, index) => {
                    const time = asRecord(slot.time);
                    const start = numberFrom(time.start ?? time.time_start);
                    const end = numberFrom(time.end ?? time.time_end);
                    return start === undefined ? null : (
                      <NarrativeAgentFaceThumbnail
                        key={stringFrom(slot.sample_id) || `${selectedRow.key}:graph-visual:${index}`}
                        videoId={videoId}
                        start={start}
                        end={end}
                        bbox={slot.bbox}
                        label={`${selectedRow.label} graph evidence`}
                        state="mature"
                        onOpen={() => seekNarrativeAgentGraphSource(videoId, start)}
                      />
                    );
                  })}
                </div>
              ) : null}
              <div
                className="mt-2 rounded border border-white/8 bg-[#151515] px-3 py-3"
                data-vaa1-narrative-agent-timeline-strip="true"
              >
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
                    Agent timeline handles
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <span
                      className="rounded border border-slate-700 bg-[#101010] px-1.5 py-0.5 text-[9px] text-slate-300"
                      data-vaa1-narrative-agent-timeline-cursor-label="true"
                    >
                      cursor {formatSeconds(videoTimelineCursor)}
                    </span>
                    <button
                      type="button"
                      className="rounded border border-cyan-800/70 bg-[#101010] px-1.5 py-0.5 text-[9px] text-cyan-100 hover:bg-cyan-950/30"
                      data-vaa1-narrative-agent-timeline-open-meaning-network="true"
                      onClick={() => openPanel("MeaningPlot", videoId ? { videoId } : {})}
                    >
                      Open in Meaning Network
                    </button>
                  </div>
                </div>
                {selectedTimelineHandles.length > 0 ? (
                  <div
                    className="relative h-10 rounded border border-slate-900 bg-[#070808]"
                    data-vaa1-narrative-agent-timeline-cursor="true"
                  >
                    <div className="absolute left-2 right-2 top-1/2 h-px bg-slate-700" />
                    {selectedTimelineDomain ? (
                      <div className="absolute left-2 right-2 top-1 flex justify-between text-[8px] text-slate-500">
                        <span>{formatSeconds(selectedTimelineDomain.start)}</span>
                        <span>{formatSeconds(selectedTimelineDomain.end)}</span>
                      </div>
                    ) : null}
                    <div
                      className="absolute bottom-1 top-1 w-px bg-cyan-300 shadow-[0_0_8px_rgba(103,232,249,0.7)]"
                      style={{ left: `${selectedTimelineCursorLeft}%` }}
                      title={`Current video time ${formatSeconds(videoTimelineCursor)}`}
                      data-vaa1-narrative-agent-timeline-cursor-line="true"
                    />
                    {selectedTimelineHandles.map((handle) => {
                      const left = narrativeAgentTimelinePosition(handle, selectedTimelineHandles);
                      const tone = handle.kind === "source"
                        ? "border-cyan-500 bg-cyan-950 text-cyan-100"
                        : handle.kind === "scene"
                          ? "border-emerald-500 bg-emerald-950 text-emerald-100"
                          : handle.kind === "occurrence"
                            ? "border-amber-500 bg-amber-950 text-amber-100"
                            : "border-violet-500 bg-violet-950 text-violet-100";
                      return (
                        <button
                          key={handle.key}
                          type="button"
                          className={`absolute top-1/2 flex h-4 w-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border text-[7px] leading-none ${tone}`}
                          style={{ left: `${left}%` }}
                          title={handle.title}
                          aria-label={`${handle.kind} handle ${formatSeconds(handle.time)}`}
                          data-vaa1-narrative-agent-timeline-handle={handle.kind}
                          data-vaa1-narrative-agent-timeline-handle-commits-presence="true"
                          onClick={() => {
                            openVideoAtTime(videoId, handle.time);
                            onCommitTimelineHandle({ row: selectedRow, handle });
                          }}
                        >
                          {narrativeAgentHandleRailGlyph(handle)}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded border border-dashed border-slate-800 px-2 py-2 text-[9px] text-[var(--ui-passive-text)]">
                    Timeline handles appear when this agent has source, scene, or cue time anchors.
                  </div>
                )}
                {selectedNearbyTimelineHandles.length > 0 ? (
                  <div
                    className="mt-2 flex flex-wrap gap-1"
                    data-vaa1-narrative-agent-timeline-near-cursor="true"
                  >
                    <span className="rounded border border-slate-700 bg-[#101010] px-1.5 py-0.5 text-[9px] text-slate-400">
                      near cursor
                    </span>
                    {selectedNearbyTimelineHandles.map((handle) => (
                      <button
                        key={`near-cursor:${handle.key}`}
                        type="button"
                        className="rounded border border-slate-700 bg-[#101010] px-1.5 py-0.5 text-[9px] text-slate-300 hover:border-cyan-700 hover:text-cyan-100"
                        title={handle.title}
                        onClick={() => {
                          openVideoAtTime(videoId, handle.time);
                          onCommitTimelineHandle({ row: selectedRow, handle });
                        }}
                      >
                        {formatSeconds(handle.time)} {handle.label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              <div
                className="mt-2 rounded border border-white/8 bg-[#151515] px-3 py-3"
                data-vaa1-narrative-agent-operational-graph="true"
                data-vaa1-narrative-agent-graph-active-lens={activeNarrativeAgentArchetypeLens}
              >
                <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-[9px] uppercase tracking-[0.12em] text-slate-400">
                      Agent occurrence timeline / {activeNarrativeAgentArchetype.tradition}
                    </div>
                    <div className="mt-0.5 text-[10px] text-[var(--ui-passive-text)]">
                      {activeNarrativeAgentArchetype.graphDescription}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="rounded border border-violet-800/70 bg-[#101010] px-1.5 py-0.5 text-[9px] text-violet-100 hover:bg-violet-950/30"
                    data-vaa1-narrative-agent-graph-open-annotation-card="true"
                    onClick={openSelectedAgentAnnotationCard}
                  >
                    Annotation card
                  </button>
                </div>
                <div
                  ref={graphCanvasRef}
                  className="relative h-48 overflow-hidden rounded border border-slate-900 bg-[#070808]"
                  data-vaa1-narrative-agent-graph-canvas="true"
                  data-vaa1-narrative-agent-graph-layout="linear-source-time"
                >
                  <svg
                    className="absolute inset-0 h-full w-full"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    {[30, 50, 70, 88].map((lane) => (
                      <line key={`lane:${lane}`} x1="8" y1={lane} x2="97" y2={lane} stroke="rgba(100,116,139,0.22)" strokeWidth="0.5" />
                    ))}
                    {selectedGraphModel.edges.map((edge) => {
                      const source = selectedGraphModel.nodes.find((node) => node.id === edge.source);
                      const target = selectedGraphModel.nodes.find((node) => node.id === edge.target);
                      if (!source || !target) return null;
                      return (
                        <line
                          key={edge.id}
                          x1={source.x}
                          y1={source.y}
                          x2={target.x}
                          y2={target.y}
                          stroke="rgba(34, 211, 238, 0.16)"
                          strokeWidth="0.65"
                          strokeDasharray="2 2"
                          pointerEvents="stroke"
                          data-vaa1-narrative-agent-graph-edge={edge.kind}
                          data-vaa1-narrative-agent-graph-edge-context-menu="true"
                          onContextMenu={(event) => openNarrativeAgentGraphContextMenu(event, edge, "edge")}
                          onDoubleClick={() => openNarrativeAgentGraphSheet(edge, "edge")}
                        />
                      );
                    })}
                  </svg>
                  <div className="pointer-events-none absolute inset-y-0 left-1 flex w-14 flex-col justify-around py-8 text-[7px] uppercase tracking-[0.08em] text-slate-600" aria-hidden="true">
                    <span>source</span><span>scene</span><span>occurrence</span><span>cue</span>
                  </div>
                  {selectedGraphModel.nodes.map((node) => {
                    const selected = selectedGraphNode?.id === node.id;
                    return (
                      <button
                        key={node.id}
                        type="button"
                        className={`absolute flex h-10 min-w-12 max-w-20 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded border px-1 text-[8px] font-semibold leading-tight shadow-sm ${narrativeAgentGraphNodeTone(node.kind)} ${selected ? "ring-2 ring-cyan-200" : ""}`}
                        style={{ left: `${node.x}%`, top: `${node.y}%` }}
                        title={`${node.label}${node.time !== undefined ? ` / ${formatSeconds(node.time)}` : ""}`}
                        aria-label={narrativeAgentGraphNodeHandleLabel(node)}
                        data-vaa1-narrative-agent-graph-node={node.kind}
                        data-vaa1-narrative-agent-graph-node-handle-label="true"
                        data-vaa1-narrative-agent-graph-node-selected={selected ? "true" : "false"}
                        onClick={() => selectNarrativeAgentGraphNode(node)}
                        onDoubleClick={() => openNarrativeAgentGraphSheet(node, "node")}
                        onContextMenu={(event) => openNarrativeAgentGraphContextMenu(event, node, "node")}
                      >
                        <span>{narrativeAgentGraphNodeShortLabel(node)}</span>
                        {node.time !== undefined ? (
                          <span className="mt-0.5 text-[7px] font-normal opacity-90">
                            {formatSeconds(node.time)}
                          </span>
                        ) : null}
                        {node.time !== undefined ? (
                          <>
                            <span
                              role="slider"
                              tabIndex={0}
                              aria-label={`Drag start of ${narrativeAgentGraphNodeHandleLabel(node)}`}
                              aria-valuemin={0}
                              aria-valuenow={graphDurationDrafts[node.id]?.start ?? node.time}
                              aria-valuetext={formatSeconds(graphDurationDrafts[node.id]?.start ?? node.time)}
                              className="absolute -left-1.5 top-1/2 h-5 w-2 -translate-y-1/2 cursor-ew-resize rounded border border-cyan-200 bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.8)]"
                              title="Drag presence start"
                              data-vaa1-narrative-agent-graph-node-start-handle="true"
                              data-vaa1-narrative-agent-graph-stretchable-node-handle="start"
                              onPointerDown={(event) => startNarrativeAgentGraphNodeHandleDrag(event, node, "start")}
                              onClick={(event) => event.stopPropagation()}
                            />
                            <span
                              role="slider"
                              tabIndex={0}
                              aria-label={`Drag end of ${narrativeAgentGraphNodeHandleLabel(node)}`}
                              aria-valuemin={0}
                              aria-valuenow={graphDurationDrafts[node.id]?.end ?? Math.max(node.end ?? node.time + 2, node.time + 0.05)}
                              aria-valuetext={formatSeconds(graphDurationDrafts[node.id]?.end ?? Math.max(node.end ?? node.time + 2, node.time + 0.05))}
                              className="absolute -right-1.5 top-1/2 h-5 w-2 -translate-y-1/2 cursor-ew-resize rounded border border-cyan-200 bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.8)]"
                              title="Drag presence end"
                              data-vaa1-narrative-agent-graph-node-end-handle="true"
                              data-vaa1-narrative-agent-graph-stretchable-node-handle="end"
                              onPointerDown={(event) => startNarrativeAgentGraphNodeHandleDrag(event, node, "end")}
                              onClick={(event) => event.stopPropagation()}
                            />
                            <span
                              className="pointer-events-none absolute -bottom-1 left-1 right-1 h-0.5 rounded-full bg-cyan-300"
                              data-vaa1-narrative-agent-graph-node-duration-bar="true"
                            />
                          </>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
                {graphContextMenu ? (() => {
                  const item = graphContextMenu.node || graphContextMenu.edge;
                  if (!item) return null;
                  const sourceTime = graphItemSourceTime(item);
                  return (
                    <div
                      className="fixed z-[80] min-w-[190px] rounded border border-white/10 bg-[#151515] p-1 shadow-2xl shadow-black/70"
                      style={{
                        left: typeof window === "undefined"
                          ? graphContextMenu.x
                          : Math.min(graphContextMenu.x, Math.max(16, window.innerWidth - 220)),
                        top: typeof window === "undefined"
                          ? graphContextMenu.y
                          : Math.min(graphContextMenu.y, Math.max(16, window.innerHeight - 230)),
                      }}
                      onClick={(event) => event.stopPropagation()}
                      onContextMenu={(event) => event.preventDefault()}
                      data-vaa1-narrative-agent-graph-context-menu="true"
                      data-vaa1-narrative-agent-graph-context-kind={graphContextMenu.kind}
                    >
                      <div className="border-b border-white/8 px-2 py-1.5">
                        <div className="truncate text-[10px] font-medium text-slate-200">
                          {graphContextMenu.node?.label || graphContextMenu.edge?.label || graphContextMenu.kind}
                        </div>
                        <div className="mt-0.5 text-[9px] text-slate-500">
                          {activeNarrativeAgentArchetype.label} / {activeNarrativeAgentArchetype.tradition}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="mt-1 block w-full px-2 py-1.5 text-left text-[10px] text-slate-300 hover:bg-white/5 hover:text-white"
                        onClick={() => openNarrativeAgentGraphSheet(item, graphContextMenu.kind)}
                        data-vaa1-narrative-agent-graph-context-open-sheet="true"
                      >
                        Open annotation sheet
                      </button>
                      <button
                        type="button"
                        disabled={sourceTime === undefined}
                        className="block w-full px-2 py-1.5 text-left text-[10px] text-slate-300 hover:bg-white/5 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                        onClick={() => {
                          if (sourceTime !== undefined) seekNarrativeAgentGraphSource(videoId, sourceTime);
                          setGraphContextMenu(null);
                        }}
                        data-vaa1-narrative-agent-graph-context-jump-source="true"
                      >
                        Jump to source
                      </button>
                      <button
                        type="button"
                        className="block w-full px-2 py-1.5 text-left text-[10px] text-slate-300 hover:bg-white/5 hover:text-white"
                        onClick={() => openNarrativeAgentGraphTraceback(item, graphContextMenu.kind)}
                        data-vaa1-narrative-agent-graph-context-traceback="true"
                      >
                        Open traceback
                      </button>
                      {graphContextMenu.node ? (
                        <button
                          type="button"
                          className="block w-full px-2 py-1.5 text-left text-[10px] text-slate-300 hover:bg-white/5 hover:text-white"
                          onClick={() => {
                            openSelectedAgentAnnotationCard();
                            setGraphContextMenu(null);
                          }}
                          data-vaa1-narrative-agent-graph-context-linked-card="true"
                        >
                          Open linked annotation card
                        </button>
                      ) : null}
                    </div>
                  );
                })() : null}
                {graphAnnotationSheet ? (() => {
                  const node = graphAnnotationSheet.node;
                  const edge = graphAnnotationSheet.edge;
                  const item = node || edge;
                  if (!item) return null;
                  const edgeNodes = edge ? graphEdgeNodes(edge) : null;
                  const sourceTime = graphItemSourceTime(item);
                  return (
                    <div
                      className="mt-2 rounded border border-white/8 bg-[#171717] p-3"
                      data-vaa1-narrative-agent-graph-annotation-sheet="true"
                      data-vaa1-narrative-agent-graph-annotation-sheet-kind={graphAnnotationSheet.kind}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[9px] uppercase tracking-[0.14em] text-slate-400">
                            Narrative Agent annotation sheet / {graphAnnotationSheet.kind}
                          </div>
                          <div className="mt-1 truncate text-[11px] font-medium text-slate-200">
                            {node?.label || edge?.label}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="rounded-full border border-white/10 bg-[#101010] px-2 py-1 text-[10px] text-slate-300 hover:bg-white/5"
                          onClick={() => setGraphAnnotationSheet(null)}
                        >
                          Close
                        </button>
                      </div>
                      <div className="mt-2 border-y border-white/8">
                        <NarrativeAgentReadingRow label="Character" value={selectedRow?.label || "pending"} />
                        <NarrativeAgentReadingRow label="Active reading" value={`${activeNarrativeAgentArchetype.label} / ${activeNarrativeAgentArchetype.tradition}`} />
                        {node ? <NarrativeAgentReadingRow label="Node type" value={node.kind} detail={node.time === undefined ? "Source pending" : `Source ${formatSeconds(node.time)}`} /> : null}
                        {edge ? <NarrativeAgentReadingRow label="Relation" value={edge.kind} detail={`${edgeNodes?.source?.label || edge.source} → ${edgeNodes?.target?.label || edge.target}`} /> : null}
                        <NarrativeAgentReadingRow label="Source time" value={sourceTime === undefined ? "pending" : formatSeconds(sourceTime)} />
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={sourceTime === undefined}
                          className="rounded-full border border-white/10 bg-[#101010] px-2 py-1 text-[10px] text-slate-300 hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-40"
                          onClick={() => sourceTime !== undefined && seekNarrativeAgentGraphSource(videoId, sourceTime)}
                        >
                          Jump to source
                        </button>
                        <button
                          type="button"
                          className="rounded-full border border-white/10 bg-[#101010] px-2 py-1 text-[10px] text-slate-300 hover:bg-white/5"
                          onClick={() => openNarrativeAgentGraphTraceback(item, graphAnnotationSheet.kind)}
                        >
                          Traceback
                        </button>
                        {node ? (
                          <button
                            type="button"
                            className="rounded-full border border-white/10 bg-[#101010] px-2 py-1 text-[10px] text-slate-300 hover:bg-white/5"
                            onClick={openSelectedAgentAnnotationCard}
                          >
                            Linked annotation card
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })() : null}
                {selectedGraphNode ? (
                  <div
                    className="mt-2 flex flex-wrap items-center gap-1"
                    data-vaa1-narrative-agent-graph-selection-card="true"
                  >
                    <span className="rounded border border-slate-700 bg-[#101010] px-1.5 py-0.5 text-[9px] text-slate-300">
                      {selectedGraphNode.kind}
                    </span>
                    <span className="rounded border border-slate-700 bg-[#101010] px-1.5 py-0.5 text-[9px] text-slate-300">
                      {selectedGraphNode.label}
                    </span>
                    {selectedGraphNode.time !== undefined ? (
                      <button
                        type="button"
                        className="rounded border border-cyan-800/70 bg-[#101010] px-1.5 py-0.5 text-[9px] text-cyan-100 hover:bg-cyan-950/30"
                        data-vaa1-narrative-agent-graph-jump-source="true"
                        onClick={() => seekNarrativeAgentGraphSource(videoId, selectedGraphNode.time || 0)}
                      >
                        Jump {formatSeconds(selectedGraphNode.time)}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="rounded border border-violet-800/70 bg-[#101010] px-1.5 py-0.5 text-[9px] text-violet-100 hover:bg-violet-950/30"
                      data-vaa1-narrative-agent-graph-selection-open-card="true"
                      onClick={openSelectedAgentAnnotationCard}
                    >
                      Open card
                    </button>
                    {selectedGraphNodeDraft ? (
                      <div
                        className="mt-1 flex w-full flex-wrap items-center gap-1 rounded border border-slate-800 bg-[#080b0b] px-2 py-1"
                        data-vaa1-narrative-agent-graph-fast-presence-editor="true"
                      >
                        <span className="rounded border border-slate-700 bg-[#101010] px-1.5 py-0.5 text-[9px] text-slate-300">
                          {formatSeconds(selectedGraphNodeDraft.start)}-{formatSeconds(selectedGraphNodeDraft.end)}
                        </span>
                        <button
                          type="button"
                          className="rounded border border-slate-700 bg-[#101010] px-1.5 py-0.5 text-[9px] text-slate-300 hover:border-cyan-700 hover:text-cyan-100"
                          data-vaa1-narrative-agent-graph-presence-start-back="true"
                          onClick={() => updateSelectedGraphNodeDraft({ start: selectedGraphNodeDraft.start - 1 })}
                        >
                          start -1s
                        </button>
                        <button
                          type="button"
                          className="rounded border border-slate-700 bg-[#101010] px-1.5 py-0.5 text-[9px] text-slate-300 hover:border-cyan-700 hover:text-cyan-100"
                          data-vaa1-narrative-agent-graph-presence-end-forward="true"
                          onClick={() => updateSelectedGraphNodeDraft({ end: selectedGraphNodeDraft.end + 1 })}
                        >
                          end +1s
                        </button>
                        <input
                          type="range"
                          min={Math.max(0, selectedGraphNodeDraft.start + 0.05)}
                          max={Math.max(
                            selectedGraphNodeDraft.end + 10,
                            selectedTimelineDomain?.end ?? selectedGraphNodeDraft.end + 10,
                          )}
                          step="0.05"
                          value={selectedGraphNodeDraft.end}
                          className="h-1 min-w-[140px] flex-1 accent-cyan-400"
                          aria-label="Drag Narrative Agent presence end"
                          data-vaa1-narrative-agent-graph-draggable-duration-handle="true"
                          onChange={(event) => updateSelectedGraphNodeDraft({ end: Number(event.target.value) })}
                        />
                        <button
                          type="button"
                          className="rounded border border-emerald-800/70 bg-[#101010] px-1.5 py-0.5 text-[9px] text-emerald-100 hover:bg-emerald-950/30"
                          data-vaa1-narrative-agent-graph-fast-confirm-presence="true"
                          onClick={confirmSelectedGraphNodePresence}
                        >
                          Confirm presence
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
              <div
                className="mt-2 flex flex-wrap gap-1"
                data-vaa1-narrative-agent-scene-presence="true"
              >
                {selectedRow.scenePresence.length > 0 ? (
                  selectedRow.scenePresence.map((scene) => (
                    <button
                      key={`${selectedRow.key}:scene:${scene.sceneIndex}:${scene.start}`}
                      type="button"
                      className="rounded border border-emerald-800/60 bg-emerald-950/15 px-1.5 py-0.5 text-[9px] text-emerald-100 hover:bg-emerald-950/30"
                      title={`${scene.support} support / ${formatSeconds(scene.start)}-${formatSeconds(scene.end)}`}
                      onClick={() => openVideoAtTime(videoId, scene.start)}
                    >
                      {scene.sceneLabel} {formatSeconds(scene.start)}
                    </button>
                  ))
                ) : (
                  <span className="rounded border border-slate-800 bg-[#101010] px-1.5 py-0.5 text-[9px] text-[var(--ui-passive-text)]">
                    scene presence pending
                  </span>
                )}
              </div>
              {selectedRow.cues.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {selectedRow.cues.slice(0, 3).map((cue) => (
                    <button
                      key={cue.instruction_id}
                      type="button"
                      className="rounded border border-slate-800 bg-[#101010] px-1.5 py-0.5 text-[9px] text-slate-300 hover:border-cyan-700 hover:text-cyan-100"
                      onClick={() => openVideoAtTime(videoId, secondsFromInstruction(cue))}
                    >
                      {formatSeconds(secondsFromInstruction(cue))} {cue.candidate_label}
                    </button>
                  ))}
                </div>
              )}
            </div>
        ) : null}
      </div>
      </PanelDropdownSection>
    </section>
  );
}

export default function MasterSchemaPanel({
  videoId: initialVideoId = "",
  category,
  panelTitle = "Master Schema",
  panelDescription = "This is the master review surface for native manual annotations. Leaf panels may show category-specific views, but this panel keeps the full analyst schema together.",
}: {
  videoId?: string;
  category?: ManualVisualAnnotation["category"];
  panelTitle?: string;
  panelDescription?: string;
}) {
  const { openPanel } = useLayoutHost();
  const [videoId, setVideoId] = useState(initialVideoId);
  const [analysisData, setAnalysisData] = useState<any>(null);
  const [canonicalClaims, setCanonicalClaims] = useState<ProjectedCanonicalClaim[]>([]);
  const [identityLedger, setIdentityLedger] =
    useState<IdentityCandidateLedger | null>(null);
  const [identityActionMessage, setIdentityActionMessage] = useState("");
  const [isIdentityActionBusy, setIsIdentityActionBusy] = useState(false);
  const [identityDrafts, setIdentityDrafts] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [leafDrafts, setLeafDrafts] = useState<Record<string, LeafAnnotationDraft>>({});
  const [timeInputDrafts, setTimeInputDrafts] = useState<Record<string, string>>({});
  const [leafActionMessage, setLeafActionMessage] = useState("");
  const [activeEvidenceView, setActiveEvidenceView] = useState<
    "reliability" | "confirmations" | "profiles" | "visual" | "voice" | "matches" | "candidates" | "annotations"
  >("reliability");
  const [activeInterpretationView, setActiveInterpretationView] = useState<"labels" | "statistics">("labels");
  const suppressNextLocalCorrectionRefreshRef = useRef(false);
  const analysisLoadRequestRef = useRef(0);
  const analysisDataRef = useRef<AnalysisData | null>(null);

  useEffect(() => {
    analysisDataRef.current = analysisData;
  }, [analysisData]);

  const knownCharacters = React.useMemo(() => {
    const records = analysisData?.masterSchemaResolvedEvidence?.records || [];
    const agents = records
      .filter((r: any) => ["narrative_agent_profile", "character_role", "identity"].includes(r.category))
      .map((r: any) => r.label)
      .filter(Boolean);
    return Array.from(new Set(agents)).sort() as string[];
  }, [analysisData?.masterSchemaResolvedEvidence?.records]);

  useEffect(() => {
    if (initialVideoId) {
      setVideoId(initialVideoId);
    }
  }, [initialVideoId]);

  useEffect(() => {
    const videoHandler = (id: string) => setVideoId(id);
    const correctionHandler = (payload: string | { analysisId?: string }) => {
      const id = typeof payload === "string" ? payload : payload.analysisId;
      if (id === videoId) {
        if (suppressNextLocalCorrectionRefreshRef.current) {
          suppressNextLocalCorrectionRefreshRef.current = false;
          return;
        }
        setRefreshNonce((current) => current + 1);
      }
    };

    eventBus.on("videoIdChanged", videoHandler);
    eventBus.on("analysisCorrectionsChanged", correctionHandler);

    return () => {
      eventBus.off("videoIdChanged", videoHandler);
      eventBus.off("analysisCorrectionsChanged", correctionHandler);
    };
  }, [videoId]);

  useEffect(() => {
    async function load() {
      const requestedVideoId = videoId;
      const requestId = analysisLoadRequestRef.current + 1;
      analysisLoadRequestRef.current = requestId;
      if (!videoId) {
        setAnalysisData(null);
        setCanonicalClaims([]);
        setIsLoading(false);
        return;
      }

      const currentAnalysis = analysisDataRef.current;
      if (
        !currentAnalysis ||
        (currentAnalysis.analysisId && currentAnalysis.analysisId !== requestedVideoId)
      ) {
        setAnalysisData(null);
      }
      setIsLoading(true);
      try {
        const [nextAnalysisData, projectedClaims] = await Promise.all([
          VideoService.getAnalysis(requestedVideoId),
          VideoService.getProjectedCanonicalClaims(requestedVideoId, {
            properties: ["narrative_agent.assignment"],
          }).catch(() => null),
        ]);
        if (
          analysisLoadRequestRef.current !== requestId ||
          requestedVideoId !== videoId ||
          (nextAnalysisData.analysisId && nextAnalysisData.analysisId !== requestedVideoId)
        ) {
          return;
        }
        setAnalysisData(nextAnalysisData);
        setCanonicalClaims(projectedClaims?.claims || []);
      } catch (error) {
        console.error("Failed to load master schema annotations:", error);
        if (analysisLoadRequestRef.current === requestId) {
          setAnalysisData(null);
        }
      } finally {
        if (analysisLoadRequestRef.current === requestId) {
          setIsLoading(false);
        }
      }
    }

    void load();
  }, [videoId, refreshNonce]);

  useEffect(() => {
    async function loadIdentityLedger() {
      if (!videoId || category !== "Identification") {
        setIdentityLedger(null);
        return;
      }

      try {
        const nextLedger = await apiService.getIdentityCandidates(videoId);
        setIdentityLedger(nextLedger);
        setIdentityDrafts((current) => {
          const next = { ...current };
          for (const candidate of nextLedger.candidates || []) {
            if (next[candidate.candidate_id] === undefined) {
              next[candidate.candidate_id] = candidate.promoted_identity || "";
            }
          }
          return next;
        });
      } catch (error) {
        console.warn("Failed to load Narrative Agent candidates:", error);
        setIdentityLedger(null);
      }
    }

    void loadIdentityLedger();
  }, [videoId, category, refreshNonce]);

  async function createIdentityCandidates() {
    if (!videoId) return;
    setIsIdentityActionBusy(true);
    setIdentityActionMessage("Refreshing Narrative Agent candidates...");
    try {
      await apiService.runIdentityRefinement(videoId);
      setIdentityLedger(await apiService.getIdentityCandidates(videoId));
      setIdentityActionMessage("Narrative Agent candidates refreshed.");
      setRefreshNonce((current) => current + 1);
    } catch (error) {
      console.error("Failed to refresh Narrative Agent candidates:", error);
      setIdentityActionMessage("Narrative Agent candidate refresh failed.");
    } finally {
      setIsIdentityActionBusy(false);
    }
  }

  function updateIdentityDraft(candidateId: string, value: string) {
    setIdentityDrafts((current) => ({ ...current, [candidateId]: value }));
  }

  async function promoteIdentityCandidate(candidate: IdentityCandidate, label: string) {
    if (!videoId) return;
    const identityLabel = label.trim();
    if (!identityLabel) return;

    setIsIdentityActionBusy(true);
    setIdentityActionMessage("Promoting Narrative Agent candidate...");
    try {
      await apiService.promoteIdentityCandidate(
        videoId,
        candidate.candidate_id,
        identityLabel,
      );
      setIdentityLedger(await apiService.getIdentityCandidates(videoId));
      setIdentityActionMessage("Narrative Agent candidate promoted.");
      setRefreshNonce((current) => current + 1);
      eventBus.emit("analysisCorrectionsChanged", videoId);
    } catch (error) {
      console.error("Failed to promote Narrative Agent candidate:", error);
      setIdentityActionMessage("Narrative Agent promotion failed.");
    } finally {
      setIsIdentityActionBusy(false);
    }
  }

  async function commitNarrativeAgentVisualLineup(
    assignments: NarrativeAgentVisualLineupAssignment[],
  ) {
    if (!videoId || assignments.length === 0) return;
    const now = new Date().toISOString();
    const roundId = `narrative-agent-visual-lineup:${videoId}:${Date.now()}`;
    const projectionTargets = [
      "master_schema",
      "narrative_agent_cards",
      "narrative_agent_graph",
      "meaning_knowledge_graph",
      "video_panel",
      "audio_panel",
      "transcript_panel",
      "bbox_roi_panel",
      "content_search",
      "traceback",
    ];
    const decisions: ProliferationDecision[] = assignments.map((assignment) => {
      const candidate = assignment.candidate;
      const canonicalCandidateId = String(candidate.evidence_id || candidate.candidate_id);
      const start = numberFrom(candidate.time?.start);
      const end = numberFrom(candidate.time?.end) ?? start;
      const sourceAnchors = start === undefined ? [] : [{
        start_seconds: Number(start.toFixed(3)),
        end_seconds: Number((end ?? start).toFixed(3)),
        range_source: "visual_cluster_lineup",
        geometry: candidate.geometry || undefined,
      }];
      const reassigned = normalizeAgentKey(assignment.agentLabel) !== normalizeAgentKey(assignment.sourceAgentLabel);
      const faceProvenance = asRecord(candidate.provenance);
      const revisesMatureConfirmation = Boolean(faceProvenance.mature_revision);
      return {
        decision_id: `narrative-agent-visual-lineup:${canonicalCandidateId}${revisesMatureConfirmation ? `:revision:${Date.now()}` : ""}`,
        candidate_id: canonicalCandidateId,
        request_id: roundId,
        decision_scope: "candidate",
        cluster_key: normalizeAgentKey(assignment.agentLabel),
        decision: "confirmed",
        authority_level: "manual_confirmation",
        source_panel: "NarrativeAgentPanel",
        source_verification_status: start === undefined ? "source_anchor_missing" : "source_time_resolved",
        source_range_source: start === undefined ? undefined : "evidence_ref",
        candidate_label: String(candidate.label || canonicalCandidateId),
        applied_label: assignment.agentLabel,
        target_evidence_id: candidate.evidence_id || candidate.candidate_id,
        source_anchors: sourceAnchors,
        evidence_refs: candidate.evidence_refs || candidate.master_object_projection?.evidence_refs || [],
        source_traceback_refs: [
          candidate.master_object_projection?.traceback_ref,
          stringFrom(candidate.provenance?.traceback_ref),
        ].filter(Boolean) as string[],
        projection_targets: projectionTargets,
        proliferates_to: projectionTargets,
        governance_status: {
          maturity_result: "user_confirmed_truth",
          confirmation_kind: "visual_narrative_agent_occurrence",
          visual_cluster_lineup_round_id: roundId,
          expected_narrative_agent: assignment.sourceAgentLabel,
          confirmed_narrative_agent: assignment.agentLabel,
          reassigned_between_lineups: reassigned,
          raw_detector_evidence_preserved: true,
          duplicate_confirmation_suppressed: true,
          thumbnail_projection_required: true,
          associated_audio_text_projection_required: true,
          face_measurement_state: stringFrom(faceProvenance.face_measurement_state),
          face_embedding_dimensions: numberFrom(faceProvenance.face_embedding_dimensions),
          face_embedding_sha256: stringFrom(faceProvenance.face_embedding_sha256),
          facial_landmarks: faceProvenance.facial_landmarks,
          similarity_metric: "cosine_similarity_not_probability",
          face_model: "OpenCV YuNet + SFace",
          propagation_required: true,
          partial_propagation_allowed: false,
          revises_mature_confirmation: revisesMatureConfirmation,
          prior_confirmation_preserved: Boolean(faceProvenance.prior_confirmation_preserved),
        },
        proliferation_allowed: start !== undefined,
        decision_reason: reassigned
          ? "analyst_drag_reassignment_between_visual_narrative_agent_lineups"
          : "analyst_batch_confirmation_in_visual_narrative_agent_lineup",
        created_at: now,
        created_by: "analyst",
      };
    });
    const existing: AnnotationCorrections = analysisData?.annotationCorrections || {};
    const candidateIds = new Set(decisions.map((decision) => decision.candidate_id));
    const revisionCandidateIds = new Set(assignments.filter((assignment) => Boolean(assignment.candidate.provenance?.mature_revision)).map((assignment) => String(assignment.candidate.evidence_id || assignment.candidate.candidate_id)));
    // A lineup confirmation is Master Schema authority, not panel-local UI
    // state. Materialize the governed Identification occurrence as well as its
    // decision receipt so every consumer sees the same source-time/BBox truth.
    const governedManualVisualAnnotations = [...(existing.manual_visual_annotations || [])];
    assignments.forEach((assignment, index) => {
      const candidate = assignment.candidate;
      const candidateId = String(candidate.evidence_id || candidate.candidate_id);
      const sourceAnnotationId = stringFrom(candidate.provenance?.source_annotation_id);
      const bbox = narrativeAgentVisualBbox(candidate.geometry);
      const start = numberFrom(candidate.time?.start);
      if (!bbox || start === undefined) return;
      const end = numberFrom(candidate.time?.end) ?? start;
      const annotationId = sourceAnnotationId || `narrative-agent-lineup:${candidateId}`;
      const existingIndex = governedManualVisualAnnotations.findIndex((annotation) => (
        annotation.id === annotationId ||
        stringFrom(annotation.metadata_correlation?.target_id) === candidateId
      ));
      const prior = existingIndex >= 0 ? governedManualVisualAnnotations[existingIndex] : undefined;
      const governedAnnotationId = prior?.id || annotationId;
      const decision = decisions[index];
      const governed: ManualVisualAnnotation = {
        ...(prior || {}),
        id: governedAnnotationId,
        category: "Identification",
        subcategory: "Character",
        label: assignment.agentLabel,
        custom_label: assignment.agentLabel,
        identity_affirmation: assignment.agentLabel,
        narrative_agent_affirmation: assignment.agentLabel,
        geometry_type: "box",
        coordinates: { x: bbox.x, y: bbox.y, w: bbox.width, h: bbox.height },
        timestamp_seconds: Number(start.toFixed(3)),
        start_seconds: Number(start.toFixed(3)),
        end_seconds: Number(end.toFixed(3)),
        interpretation_is_candidate_only: false,
        metadata_correlation: {
          ...(prior?.metadata_correlation || {}),
          evidence_modality: "visual",
          target_type: "narrative_agent_occurrence",
          target_id: candidateId,
          target_label: assignment.agentLabel,
          coordinate_system: "normalized_video",
          authority_state: "explicit_user_confirmation",
          maturity_state: "mature",
          manual_confirmation_event: {
            event_type: "narrative_agent_visual_lineup_confirmation",
            event_id: decision.decision_id,
            analysis_id: videoId,
            bbox_roi_id: governedAnnotationId,
            authority_level: "manual_confirmation",
            confirmed_fields: { narrative_agent: true, identity: true, source_interval: true, bbox: true },
            active_state_after_save: { narrative_agent: assignment.agentLabel, maturity: "mature" },
            old_states_retained_as: "provenance",
            propagation_required: true,
            partial_propagation_allowed: false,
          },
        },
        updated_at: now,
        updated_by: "analyst",
        created_at: prior?.created_at || now,
      };
      if (existingIndex >= 0) governedManualVisualAnnotations[existingIndex] = governed;
      else governedManualVisualAnnotations.push(governed);
    });
    let nextCorrections: AnnotationCorrections = {
      ...existing,
      analysis_id: videoId,
      version: 1,
      updated_at: now,
      updated_by: "analyst",
      text_substitutions: existing.text_substitutions || [],
      label_overrides: existing.label_overrides || [],
      manual_transcript_entries: existing.manual_transcript_entries || [],
      manual_visual_annotations: governedManualVisualAnnotations,
      master_schema_presence_intervals: existing.master_schema_presence_intervals || [],
      meaning_network_custom_lanes: existing.meaning_network_custom_lanes || [],
      proliferation_decisions: [
        ...(existing.proliferation_decisions || []).filter((decision) => !candidateIds.has(decision.candidate_id) || revisionCandidateIds.has(decision.candidate_id)),
        ...decisions,
      ],
    };
    assignments.forEach((assignment) => {
      const candidateId = stringFrom(assignment.candidate.candidate_id);
      const annotation = governedManualVisualAnnotations.find((item) => (
        item.id === `narrative-agent-lineup:${candidateId}` ||
        stringFrom(item.metadata_correlation?.target_id) === candidateId
      ));
      if (annotation) {
        nextCorrections = upsertMasterSchemaPresenceIntervalForManualAnnotation(
          nextCorrections,
          annotation,
          { now, sourcePanel: "NarrativeAgentPanel" },
        );
      }
    });
    const savedCorrections = await VideoService.saveAnnotationCorrections(videoId, nextCorrections, {
      before: existing,
    });
    setAnalysisData((current: any) => current ? {
      ...current,
      annotationCorrections: savedCorrections,
    } : current);
    eventBus.emit("narrativeAgentVisualLineupCommitted", {
      videoId,
      review_round_id: roundId,
      decisions,
      affected_panels: projectionTargets,
    });
    eventBus.emit("analysisCorrectionsChanged", { analysisId: videoId, corrections: savedCorrections });
  }

  async function commitNarrativeAgentFamilyGovernance(action: NarrativeAgentFamilyGovernanceAction) {
    if (!videoId || !action.targetLabel.trim()) return;
    const now = new Date().toISOString();
    const sourceLabel = action.sourceLabel?.trim();
    const targetLabel = action.targetLabel.trim();
    const decision: ProliferationDecision = {
      decision_id: `narrative-agent-family-governance:${normalizeAgentKey(sourceLabel || targetLabel)}:${Date.now()}`,
      candidate_id: `narrative-agent-family:${normalizeAgentKey(sourceLabel || targetLabel)}`,
      decision_scope: "cluster",
      cluster_key: normalizeAgentKey(targetLabel),
      decision: "confirmed",
      authority_level: "manual_confirmation",
      source_panel: "NarrativeAgentPanel",
      candidate_label: sourceLabel,
      applied_label: targetLabel,
      projection_targets: ["master_schema", "narrative_agent_cards", "narrative_agent_graph", "meaning_knowledge_graph", "video_panel", "bbox_roi_panel", "audio_panel", "transcript_panel"],
      proliferation_allowed: true,
      decision_reason: `analyst_narrative_agent_family_${action.operation}`,
      governance_status: {
        maturity_result: "user_confirmed_truth",
        operation: action.operation,
        alias_lineage_preserved: true,
        saloon_doors_refresh_required: true,
      },
      created_at: now,
      created_by: "analyst",
    };
    const existing: AnnotationCorrections = analysisData?.annotationCorrections || {};
    const sourceKey = normalizeAgentKey(sourceLabel);
    const governedVisualAnnotations = (existing.manual_visual_annotations || []).map((annotation) => {
      if (!sourceKey || annotation.category !== "Identification") return annotation;
      const matches = [annotation.identity_affirmation, annotation.custom_label, annotation.label]
        .some((value) => normalizeAgentKey(value) === sourceKey);
      if (!matches) return annotation;
      return {
        ...annotation,
        label: normalizeAgentKey(annotation.label) === sourceKey ? targetLabel : annotation.label,
        custom_label: normalizeAgentKey(annotation.custom_label) === sourceKey ? targetLabel : annotation.custom_label,
        identity_affirmation: targetLabel,
        metadata_correlation: {
          ...(annotation.metadata_correlation || {}),
          narrative_agent_family_governance: {
            previous_label: sourceLabel,
            canonical_label: targetLabel,
            operation: action.operation,
            decision_id: decision.decision_id,
            prior_annotation_preserved_in_decision_ledger: true,
          },
        },
      };
    });
    const nextCorrections: AnnotationCorrections = {
      ...existing,
      analysis_id: videoId,
      version: 1,
      updated_at: now,
      updated_by: "analyst",
      text_substitutions: existing.text_substitutions || [],
      label_overrides: existing.label_overrides || [],
      manual_transcript_entries: existing.manual_transcript_entries || [],
      manual_visual_annotations: governedVisualAnnotations,
      master_schema_presence_intervals: existing.master_schema_presence_intervals || [],
      meaning_network_custom_lanes: existing.meaning_network_custom_lanes || [],
      proliferation_decisions: [...(existing.proliferation_decisions || []), decision],
    };
    const savedCorrections = await VideoService.saveAnnotationCorrections(videoId, nextCorrections, {
      before: existing,
    });
    setAnalysisData((current: any) => current ? {
      ...current,
      annotationCorrections: savedCorrections,
    } : current);
    eventBus.emit("narrativeAgentFamilyGovernanceChanged", { videoId, action, decision });
    eventBus.emit("analysisCorrectionsChanged", { analysisId: videoId, corrections: savedCorrections });
  }

  function activateVideoForAnnotation(item: ManualVisualAnnotation) {
    openManualAnnotationInVideo(videoId, item);
  }

  function selectAnnotationForEditing(item: ManualVisualAnnotation) {
    setSelectedAnnotationId(item.id);
    setLeafDrafts((current) =>
      current[item.id] ? current : { ...current, [item.id]: buildLeafDraft(item) },
    );
    activateVideoForAnnotation(item);
  }

  function updateLeafDraft(
    annotationId: string,
    patch: Partial<LeafAnnotationDraft>,
  ) {
    const item = (analysisData?.annotationCorrections?.manual_visual_annotations || []).find(
      (entry: ManualVisualAnnotation) => entry.id === annotationId,
    );
    setLeafDrafts((current) => {
      const base = current[annotationId] || (item ? buildLeafDraft(item) : null);
      if (!base) return current;
      const next = { ...base, ...patch };
      if (patch.category && patch.category !== base.category) {
        next.subcategory = firstSubcategory(patch.category);
      }
      next.start = Math.max(0, Number(next.start) || 0);
      next.end = Math.max(next.start + 0.001, Number(next.end) || next.start + 0.001);
      return { ...current, [annotationId]: next };
    });
  }

  function commitLeafTimeInput(
    inputKey: string,
    annotationId: string,
    field: "start" | "end",
    fallbackValue: number,
  ) {
    const draftValue = timeInputDrafts[inputKey];
    if (draftValue === undefined) return;
    const parsed = parseTimeInput(draftValue);
    if (parsed !== null) {
      updateLeafDraft(annotationId, { [field]: parsed });
    }
    setTimeInputDrafts((current) => {
      const next = { ...current };
      delete next[inputKey];
      return next;
    });
    if (parsed === null) {
      setLeafActionMessage(`Invalid time. Keeping ${formatSeconds(fallbackValue)}.`);
    }
  }

  async function saveLeafAnnotation(item: ManualVisualAnnotation) {
    if (!videoId) {
      setLeafActionMessage("Cannot save: no active analysis is selected.");
      return;
    }
    const draft = leafDrafts[item.id] || buildLeafDraft(item);
    const label = resolveLeafLabel(draft);
    const nextAnnotation: ManualVisualAnnotation = {
      ...item,
      category: draft.category,
      subcategory: draft.subcategory || firstSubcategory(draft.category),
      label,
      custom_label: draft.label.trim() || item.custom_label,
      timestamp_seconds: Number(draft.start.toFixed(3)),
      start_seconds: Number(draft.start.toFixed(3)),
      end_seconds: Number(draft.end.toFixed(3)),
      identity_affirmation:
        draft.category === "Identification"
          ? draft.identityAffirmation.trim() || label
          : draft.identityAffirmation.trim() || undefined,
      role_affirmation:
        draft.category === "Role"
          ? draft.roleAffirmation.trim() || label
          : draft.roleAffirmation.trim() || undefined,
      open_note: draft.note.trim() || undefined,
      updated_at: new Date().toISOString(),
      updated_by: "analyst",
    };
    const existingCorrections = analysisData?.annotationCorrections;
    const nextCorrections = upsertManualVisualAnnotation(
      existingCorrections,
      nextAnnotation,
    );
    setLeafActionMessage(`Saving ${manualCategoryDisplayLabel(draft.category)} / ${label}...`);
    try {
      const savedCorrections = await VideoService.saveAnnotationCorrections(
        videoId,
        nextCorrections,
      );
      const savedAnnotation =
        (savedCorrections.manual_visual_annotations || []).find(
          (entry: ManualVisualAnnotation) => entry.id === nextAnnotation.id,
        ) || nextAnnotation;
      setAnalysisData((current: any) =>
        current
          ? (() => {
              const nextManualGroups = (
                savedCorrections.manual_visual_annotations || []
              ).reduce(
                (
                  groups: Partial<
                    Record<ManualVisualAnnotation["category"], ManualVisualAnnotation[]>
                  >,
                  entry: ManualVisualAnnotation,
                ) => {
                  const items = groups[entry.category] || [];
                  groups[entry.category] = [...items, entry];
                  return groups;
                },
                {},
              );
              for (const items of Object.values(nextManualGroups)) {
                items?.sort(
                  (left: ManualVisualAnnotation, right: ManualVisualAnnotation) =>
                    Number(left.timestamp_seconds || 0) -
                    Number(right.timestamp_seconds || 0),
                );
              }
              return {
                ...current,
                annotationCorrections: savedCorrections,
                manualAnnotationsByCategory: nextManualGroups,
              };
            })()
          : current,
      );
      setLeafDrafts((current) => ({
        ...current,
        [savedAnnotation.id]: buildLeafDraft(savedAnnotation),
      }));
      setSelectedAnnotationId(null);
      setLeafActionMessage(`Saved ${manualCategoryDisplayLabel(draft.category)} / ${label}`);
      openManualAnnotationInVideo(videoId, savedAnnotation, {
        focusVideoPanel: false,
        seekVideo: false,
      });
      closeManualAnnotationInVideo(videoId, savedAnnotation.id);
      suppressNextLocalCorrectionRefreshRef.current = true;
      broadcastAnalysisCorrectionRefresh(videoId);
    } catch (error) {
      console.error("Failed to save master schema annotation:", error);
      setSelectedAnnotationId(nextAnnotation.id);
      setLeafActionMessage(
        error instanceof Error
          ? `Save failed: ${error.message}`
          : "Save failed. See console for details.",
      );
    }
  }

  async function deleteLeafAnnotation(item: ManualVisualAnnotation) {
    if (!videoId || !item.id) return;
    const existingCorrections = analysisData?.annotationCorrections;
    const nextCorrections = removeManualVisualAnnotation(existingCorrections, item.id);
    await VideoService.saveAnnotationCorrections(videoId, nextCorrections);
    setAnalysisData(await VideoService.getAnalysis(videoId));
    setSelectedAnnotationId(null);
    setLeafActionMessage("Deleted indication.");
    eventBus.emit("videoIdChanged", videoId);
    publishSourceTime(videoId, Number(item.start_seconds || item.timestamp_seconds || 0));
    broadcastAnalysisCorrectionRefresh(videoId);
  }

  async function commitNarrativeAgentTimelineHandle({
    row,
    handle,
  }: NarrativeAgentTimelineHandleCommit) {
    if (!videoId) return;
    const now = new Date().toISOString();
    const existingCorrections = analysisData?.annotationCorrections;
    const interval = buildNarrativeAgentTimelinePresenceInterval(row, handle, { now });
    const nextCorrectionsBase = {
      ...upsertMasterSchemaPresenceInterval(existingCorrections, interval, { now }),
      analysis_id: videoId,
    };
    const nextCorrections = retimeManualVisualAnnotationsFromPresenceInterval(
      nextCorrectionsBase,
      interval,
      { now },
    );
    setLeafActionMessage(`Saving Narrative Agent handle ${row.label} / ${formatSeconds(handle.time)}...`);
    try {
      await VideoService.saveAnnotationCorrections(videoId, nextCorrections);
      setAnalysisData((current: AnalysisData | null) =>
        current
          ? {
              ...current,
              annotationCorrections: nextCorrections,
            }
          : current,
      );
      setLeafActionMessage(`Saved Narrative Agent handle ${row.label} / ${formatSeconds(handle.time)}`);
      eventBus.emit("meaningNetworkPresenceIntervalCommitted", {
        videoId,
        interval,
        event_type: "master_schema_updated",
        update_source: "narrative_agent_timeline_handle",
        update_authority: "manual_correction",
        master_schema_surface: interval.master_schema_surface,
        narrative_agent_profile_id: interval.narrative_agent_profile_id,
        source_verification_status: interval.source_verification_status,
        source_range_source: interval.source_range_source,
        source_evidence_refs: interval.source_evidence_refs,
        source_traceback_refs: interval.source_traceback_refs,
        propagation_required: true,
        partial_propagation_allowed: false,
        affected_panels: [
          "meaning_network",
          "master_schema",
          "video_panel",
          "bbox_roi_panel",
          "scene_card_panel",
          "narrative_agent_panel",
        ],
      });
      eventBus.emit("narrativeAgentProfilePresenceUpdated", {
        videoId,
        interval,
        profile_id: interval.narrative_agent_profile_id,
        source_panel: "NarrativeAgentPanel",
        master_schema_surface: interval.master_schema_surface,
        source_verification_status: interval.source_verification_status,
        source_evidence_refs: interval.source_evidence_refs,
      });
      suppressNextLocalCorrectionRefreshRef.current = true;
      broadcastAnalysisCorrectionRefresh(videoId);
    } catch (error) {
      console.error("Failed to save Narrative Agent timeline handle:", error);
      setLeafActionMessage(
        error instanceof Error
          ? `Handle save failed: ${error.message}`
          : "Handle save failed. See console for details.",
      );
    }
  }

  const groupedAnnotations = useMemo(() => {
    const groups =
      analysisData?.manualAnnotationsByCategory ||
      ({} as Partial<
        Record<ManualVisualAnnotation["category"], ManualVisualAnnotation[]>
      >);

    const orderedCategories = category ? [category] : CATEGORY_ORDER;

    return orderedCategories.map((currentCategory) => ({
      category: currentCategory,
      items: [...(groups[currentCategory] || [])].sort(
        (left, right) =>
          Number(left.timestamp_seconds || 0) -
          Number(right.timestamp_seconds || 0),
      ),
    })).filter((group) => group.items.length > 0);
  }, [analysisData?.manualAnnotationsByCategory, category]);

  const totalAnnotations = groupedAnnotations.reduce(
    (sum, group) => sum + group.items.length,
    0,
  );

  return (
    <main className="flex h-full flex-col overflow-hidden">
      <div className="flex shrink-0 items-center justify-between border-b border-[#0a0a0a] bg-[#1a1a1a] px-3 py-2">
        <span className="text-[11px] uppercase tracking-[0.14em] text-[var(--ui-passive-text)]">
          {panelTitle}
        </span>
        <div className="flex items-center gap-2">
          {category === "Scene" && (
            <button
              type="button"
              onClick={() => openPanel("SceneCards", videoId ? { videoId } : {})}
              className="rounded border border-slate-700 px-2 py-1 text-[10px] text-slate-200 hover:border-lime-500/70 hover:bg-lime-950/20"
            >
              Scene Cards
            </button>
          )}
          <span className="text-[10px] text-[var(--ui-passive-text)]">
            {totalAnnotations} manual annotation{totalAnnotations === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      <div className={category === "Identification"
        ? "flex-1 overflow-y-auto bg-[#222222]"
        : "flex-1 overflow-y-auto px-3 pb-3"}
      >
        <div className={category === "Identification"
          ? "border-b border-white/8 px-3 py-2 text-xs text-slate-400"
          : "my-2 rounded border border-sky-400/20 bg-sky-400/10 px-3 py-2 text-[11px] text-sky-100"}
        >
          {category === "Identification" ? `video id: ${videoId}` : panelDescription}
        </div>

        {isLoading && !analysisData ? (
          <div className="rounded border border-slate-800 bg-slate-950/30 px-3 py-2 text-[11px] text-[var(--ui-passive-text)]">
            Loading master schema...
          </div>
        ) : (
          <>
            {isLoading ? (
              <div
                className="my-2 rounded border border-slate-800 bg-slate-950/20 px-2 py-1 text-[10px] text-[var(--ui-passive-text)]"
                data-vaa1-master-schema-background-refresh="true"
              >
                Refreshing in background...
              </div>
            ) : null}
            {category === "Identification" && (
              <>
                <PanelDropdownSection
                  title="Recognition & Continuity"
                  summary="Find, compare, and connect visual, voice, transcript, scene, and movement occurrences."
                  count={(analysisData?.narrativeAgentContinuity?.occurrences || []).length}
                  sectionId="narrative-agent-family-recognition"
                  defaultOpen={false}
                  quiet
                >
                {analysisData?.projectId ? (
                  <PanelDropdownSection
                    title="Narrative Agent Continuity"
                    summary="Review source-linked visual, audio, transcript, scene-presence, and movement occurrences for one governed Narrative Agent."
                    count={governedNarrativeAgentLabels(analysisData).length}
                    sectionId="narrative-agent-continuity"
                    defaultOpen={false}
                    quiet
                  >
                    <NarrativeAgentContinuityWorkbench
                      projectId={analysisData.projectId}
                      analysisId={videoId}
                      agentLabels={governedNarrativeAgentLabels(analysisData)}
                      sourceIntervals={[
                        ...(analysisData.audioDiarization?.speaker_turns || []).flatMap((turn: { start?: number; end?: number; turn_id?: string; speaker_label?: string; text?: string }) => {
                          const start = Number(turn.start);
                          const end = Number(turn.end);
                          return Number.isFinite(start) && Number.isFinite(end) && end >= start ? [{
                            modality: "audio" as const,
                            start,
                            end,
                            sourceRef: turn.turn_id || turn.speaker_label || "",
                            transcriptText: turn.text || "",
                          }] : [];
                        }),
                        ...(analysisData.transcriptTimeline || analysisData.transcript || []).flatMap((segment: { sourceStart?: number; sourceEnd?: number; start?: number; end?: number; targetId?: string; speaker?: string; text?: string }) => {
                          const start = Number(segment.sourceStart ?? segment.start);
                          const end = Number(segment.sourceEnd ?? segment.end);
                          return Number.isFinite(start) && Number.isFinite(end) && end >= start ? [{
                            modality: "transcript_audio" as const,
                            start,
                            end,
                            sourceRef: segment.targetId || segment.speaker || "",
                            transcriptText: segment.text || "",
                          }] : [];
                        }),
                      ]}
                    />
                  </PanelDropdownSection>
                ) : null}
                </PanelDropdownSection>
                <PanelDropdownSection
                  title="Character Workspace"
                  summary="Select one Narrative Agent, inspect its graph, profile, memory, and recommended work."
                  count={governedNarrativeAgentLabels(analysisData).length}
                  sectionId="narrative-agent-family-workspace"
                  defaultOpen={false}
                  quiet
                >
                <NarrativeAgentCharacterPathsHome
                  analysisData={analysisData}
                  canonicalClaims={canonicalClaims}
                  videoId={videoId}
                  openPanel={openPanel}
                  onCommitTimelineHandle={(commit) => {
                    void commitNarrativeAgentTimelineHandle(commit);
                  }}
                  onCommitVisualLineup={commitNarrativeAgentVisualLineup}
                  onGovernVisualFamilies={commitNarrativeAgentFamilyGovernance}
                />
                </PanelDropdownSection>
                <PanelDropdownSection
                  title="Interpretation & Assessment"
                  summary="Review interpretive labels, lenses, measurements, significance, and relevance without changing identity authority."
                  sectionId="narrative-agent-family-interpretation"
                  defaultOpen={false}
                  quiet
                >
                  <div className="overflow-hidden rounded border border-white/8 bg-[#171717]" data-vaa1-interpretation-workbench="true">
                    <nav className="flex border-b border-white/8 bg-[#111] px-2 pt-1" aria-label="Interpretation workbench modules">
                      {([[
                        "labels", "Interpretive labels",
                      ], [
                        "statistics", "Statistical reading",
                      ]] as const).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setActiveInterpretationView(id)}
                          className={`border-b-2 px-3 py-2 text-[9px] font-medium uppercase tracking-[0.08em] ${activeInterpretationView === id ? "border-cyan-400 text-cyan-100" : "border-transparent text-slate-500 hover:text-slate-300"}`}
                        >
                          {label}
                        </button>
                      ))}
                    </nav>
                    <div className="max-h-[62vh] overflow-y-auto p-3">
                      {activeInterpretationView === "labels" ? (
                        <SecondOrderLabelReviewTray plan={analysisData?.secondOrderLabelProliferation} />
                      ) : (
                        <NativeStatisticalInterpretationStrip
                          run={analysisData?.nativeStatisticalInterpretation}
                          panel="narrative_agent"
                        />
                      )}
                    </div>
                  </div>
                </PanelDropdownSection>
              </>
            )}
            <PanelDropdownSection
              title={category === "Identification" ? "Evidence & Decisions" : `${manualCategoryDisplayLabel(category || "Notes")} Records`}
              summary={category === "Identification"
                ? "Inspect reliability, confirmations, governed profiles, occurrences, candidates, and source annotations."
                : "Inspect computed evidence, candidate labels, and source-anchored analyst annotations."}
              count={totalAnnotations}
              sectionId={category === "Identification" ? "narrative-agent-family-evidence" : undefined}
              defaultOpen={false}
              quiet={category === "Identification"}
            >
            <div className={category === "Identification" ? "max-h-[66vh] overflow-y-auto rounded border border-white/8 bg-[#181818]" : ""} data-vaa1-evidence-workbench={category === "Identification" ? "true" : undefined}>
            {category === "Identification" ? (
              <>
                <div className="grid grid-cols-2 gap-1.5 border-b border-white/8 bg-[#1c1c1c] p-2 lg:grid-cols-4" role="tablist" aria-label="Evidence and decision categories" data-vaa1-evidence-category-map="true">
                  {([
                    ["reliability", "Reliability", undefined, "Evidence maturity"],
                    ["confirmations", "Confirmations", totalAnnotations, "Analyst authority"],
                    ["profiles", "Profiles", governedNarrativeAgentLabels(analysisData).length, "Governed identities"],
                    ["visual", "Visual occurrences", (analysisData?.masterSchemaResolvedEvidence?.records || []).filter((record: MasterSchemaResolvedEvidenceRecord) => record.category === "identity" && record.maturityRoute === "manual_visual.identity_affirmation").length, "Confirmed appearances"],
                    ["voice", "Voice & speakers", (analysisData?.masterSchemaResolvedEvidence?.records || []).filter((record: MasterSchemaResolvedEvidenceRecord) => record.category === "speaker_assignment" || record.category === "speaker_audio_profile_candidate" || record.category === "narrative_agent_prosody" || record.category === "audio_source_prosody").length, "Assignments and candidates"],
                    ["matches", "Suggested matches", Array.isArray(analysisData?.evidenceProliferationMatches) ? analysisData.evidenceProliferationMatches.length : 0, "Matcher proposals"],
                    ["candidates", "Candidates", identityLedger?.candidates?.length ?? 0, "Identity proposals"],
                    ["annotations", "Source annotations", totalAnnotations, "Timed analyst records"],
                  ] as const).map(([id, label, count, description]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={activeEvidenceView === id}
                      onClick={() => setActiveEvidenceView(id)}
                      className={`min-w-0 rounded border px-2 py-2 text-left transition-colors ${activeEvidenceView === id
                        ? "border-cyan-500/60 bg-cyan-500/10"
                        : "border-white/8 bg-[#151515] hover:border-white/20 hover:bg-white/[0.025]"}`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-[10px] font-medium text-slate-200">{label}</span>
                        {count !== undefined ? <span className="text-[9px] tabular-nums text-slate-400">{count}</span> : null}
                      </span>
                      <span className="mt-1 block truncate text-[8px] text-slate-500">{description}</span>
                    </button>
                  ))}
                </div>
                <PanelDropdownSection
                  title="Evidence Reliability"
                  summary="Shows how much evidence is analyst-confirmed, interpreted, triangulated, or still raw."
                  defaultOpen={false}
                  quiet
                  bodyOnly
                  hidden={activeEvidenceView !== "reliability"}
                >
                  <MatureEvidenceStrip analysisData={analysisData} />
                </PanelDropdownSection>
                <PanelDropdownSection
                  title="Analyst Confirmations"
                  summary="Shows which confirmed annotations Datascene can trust before wider matching."
                  defaultOpen={false}
                  quiet
                  bodyOnly
                  hidden={activeEvidenceView !== "confirmations"}
                >
                  <ConfirmationProgramStrip analysisData={analysisData} videoId={videoId} />
                </PanelDropdownSection>
                <PanelDropdownSection
                  title="Known Character Profiles"
                  summary="Confirmed or governed character records available to this analysis."
                  defaultOpen={false}
                  quiet
                  bodyOnly
                  hidden={activeEvidenceView !== "profiles"}
                >
                  <MasterSchemaSubjectStrip analysisData={analysisData} videoId={videoId} />
                </PanelDropdownSection>
                <PanelDropdownSection
                  title="Confirmed visual identity occurrences"
                  summary="Exact source-timed identity confirmations proliferated from manual BBoxes; geometry remains on the linked object record."
                  count={(analysisData?.masterSchemaResolvedEvidence?.records || []).filter(
                    (record: MasterSchemaResolvedEvidenceRecord) =>
                      record.category === "identity" &&
                      record.maturityRoute === "manual_visual.identity_affirmation",
                  ).length}
                  defaultOpen={false}
                  quiet
                  bodyOnly
                  hidden={activeEvidenceView !== "visual"}
                >
                  <ConfirmedVisualIdentityStrip analysisData={analysisData} videoId={videoId} />
                </PanelDropdownSection>
                <PanelDropdownSection
                  title="Speaker assignments and voice candidates"
                  summary="Source-timed Transcript confirmations and quality-gated voice-profile candidates; candidates never assign identity automatically."
                  count={(analysisData?.masterSchemaResolvedEvidence?.records || []).filter(
                    (record: MasterSchemaResolvedEvidenceRecord) =>
                      record.category === "speaker_assignment" ||
                      record.category === "speaker_audio_profile_candidate" ||
                      record.category === "narrative_agent_prosody" ||
                      record.category === "audio_source_prosody",
                  ).length}
                  defaultOpen={false}
                  quiet
                  bodyOnly
                  hidden={activeEvidenceView !== "voice"}
                >
                  <SpeakerAssignmentStrip analysisData={analysisData} videoId={videoId} />
                </PanelDropdownSection>
                <PanelDropdownSection
                  title="Suggested Matches"
                  summary="Matcher results that may help confirm more appearances of known characters."
                  count={Array.isArray(analysisData?.evidenceProliferationMatches) ? analysisData.evidenceProliferationMatches.length : undefined}
                  defaultOpen={false}
                  quiet
                  bodyOnly
                  hidden={activeEvidenceView !== "matches"}
                >
                  <MatureProliferationMatchStrip
                    matches={analysisData?.evidenceProliferationMatches}
                    videoId={videoId}
                  />
                </PanelDropdownSection>
              </>
            ) : (
              <>
                <MatureEvidenceStrip analysisData={analysisData} />
                <ConfirmationProgramStrip analysisData={analysisData} videoId={videoId} />
                <MasterSchemaSubjectStrip analysisData={analysisData} videoId={videoId} />
                <SpeakerAssignmentStrip analysisData={analysisData} videoId={videoId} />
                <MatureProliferationMatchStrip
                  matches={analysisData?.evidenceProliferationMatches}
                  videoId={videoId}
                />
              </>
            )}
            {category === "Identification" ? (
              <>
                <PanelDropdownSection
                  title="Character Candidates"
                  summary="Possible character identity candidates that can be refreshed and promoted."
                  count={identityLedger?.candidates?.length ?? 0}
                  defaultOpen={false}
                  quiet
                  bodyOnly
                  hidden={activeEvidenceView !== "candidates"}
                >
                  <AutomaticEvidenceSection
                    category={category}
                    analysisData={analysisData}
                    videoId={videoId}
                    identityLedger={identityLedger}
                    identityActionMessage={identityActionMessage}
                    isIdentityActionBusy={isIdentityActionBusy}
                    identityDrafts={identityDrafts}
                    onCreateIdentityCandidates={createIdentityCandidates}
                    onIdentityDraftChange={updateIdentityDraft}
                    onPromoteIdentityCandidate={promoteIdentityCandidate}
                  />
                </PanelDropdownSection>
              </>
            ) : (
              <>
                <PanelDropdownSection
                  title="Suggested labels"
                  summary="Candidate labels awaiting analyst review."
                >
                  <SecondOrderLabelReviewTray
                    plan={analysisData?.secondOrderLabelProliferation}
                  />
                </PanelDropdownSection>
                <PanelDropdownSection
                  title={`${category} evidence`}
                  summary="Computed evidence and candidate records for this leaf."
                >
                  <AutomaticEvidenceSection
                    category={category}
                    analysisData={analysisData}
                    videoId={videoId}
                    identityLedger={identityLedger}
                    identityActionMessage={identityActionMessage}
                    isIdentityActionBusy={isIdentityActionBusy}
                    identityDrafts={identityDrafts}
                    onCreateIdentityCandidates={createIdentityCandidates}
                    onIdentityDraftChange={updateIdentityDraft}
                    onPromoteIdentityCandidate={promoteIdentityCandidate}
                  />
                </PanelDropdownSection>
              </>
            )}
            <PanelDropdownSection
              title={category === "Identification" ? "Source Annotations" : "Manual Annotations"}
              summary="Source-time and BBox/ROI anchored analyst annotations."
              count={totalAnnotations}
              defaultOpen={false}
              quiet={category === "Identification"}
              bodyOnly={category === "Identification"}
              hidden={category === "Identification" && activeEvidenceView !== "annotations"}
            >
            {groupedAnnotations.length === 0 ? (
          <div className="rounded border border-slate-800 bg-slate-950/30 px-3 py-2 text-[11px] text-[var(--ui-passive-text)]">
            No manual annotations in this schema view yet.
          </div>
            ) : (
          <div className="space-y-2">
            {groupedAnnotations.map((group) => (
              <section
                key={group.category}
                className="rounded border border-slate-800 bg-slate-950/20"
              >
                <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
                  <h3 className="text-[11px] font-semibold text-slate-200">
                    {manualCategoryDisplayLabel(group.category)}
                  </h3>
                  <span className="text-[10px] text-[var(--ui-passive-text)]">
                    {group.items.length}
                  </span>
                </div>
                <div className="space-y-1 p-2">
                  {group.items.map((item) => {
                    const selected = selectedAnnotationId === item.id;
                    const draft = leafDrafts[item.id] || buildLeafDraft(item);
                    const startInputKey = `${item.id}:start`;
                    const endInputKey = `${item.id}:end`;
                    return (
                      <div
                        key={item.id}
                        className={`rounded border ${
                          selected
                            ? "border-cyan-400/40 bg-cyan-400/5"
                            : "border-slate-800 bg-[#111214]"
                        } px-2 py-1.5 text-[10px] text-slate-200`}
                      >
                        <button
                          type="button"
                          data-vaa1-manual-narrative-agent-row-navigation={
                            group.category === "Identification" ? "true" : undefined
                          }
                          className="block w-full text-left hover:text-slate-50"
                          onClick={() => selectAnnotationForEditing(item)}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-medium">
                              {getManualAnnotationTitle(item)}
                            </span>
                            <span className="shrink-0 text-[var(--ui-passive-text)]">
                              {formatSeconds(item.start_seconds ?? item.timestamp_seconds)}
                              {item.end_seconds !== undefined
                                ? `-${formatSeconds(item.end_seconds)}`
                                : ""}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[var(--ui-passive-text)]">
                            {getManualAnnotationDetail(item)}
                          </div>
                          {item.open_note ? (
                            <div className="mt-0.5 line-clamp-2 text-[var(--ui-passive-text)]">
                              {item.open_note}
                            </div>
                          ) : null}
                        </button>

                        {selected ? (
                          <div className="mt-2 rounded border border-slate-800 bg-black/25 p-2">
                            <div className="grid gap-1 md:grid-cols-[1fr_1fr]">
                              <select
                                value={draft.category}
                                onChange={(event) =>
                                  updateLeafDraft(item.id, {
                                    category: event.target.value as ManualVisualAnnotation["category"],
                                  })
                                }
                                className="min-w-0 rounded border border-slate-700 bg-[#171717] px-2 py-1 text-[10px] text-slate-100"
                              >
                                {CATEGORY_ORDER.map((option) => (
                                  <option key={option} value={option}>
                                    {manualCategoryDisplayLabel(option)}
                                  </option>
                                ))}
                              </select>
                              <select
                                value={draft.subcategory}
                                onChange={(event) =>
                                  updateLeafDraft(item.id, {
                                    subcategory: event.target.value,
                                  })
                                }
                                className="min-w-0 rounded border border-slate-700 bg-[#171717] px-2 py-1 text-[10px] text-slate-100"
                              >
                                {(MANUAL_SUBCATEGORIES[draft.category] || []).map((option) => (
                                  <option key={option} value={option}>
                                    {manualSubcategoryDisplayLabel(draft.category, option)}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="mt-1 grid gap-1 md:grid-cols-[1fr_0.6fr_0.6fr]">
                              <div className="flex flex-col gap-1 min-w-0">
                                <select
                                  value={
                                    ["bystander", "friend", "foe"].includes(draft.label.toLowerCase())
                                      ? draft.label.toLowerCase()
                                      : knownCharacters.includes(draft.label)
                                      ? draft.label
                                      : "open tag"
                                  }
                                  onChange={(event) => {
                                    const val = event.target.value;
                                    if (val !== "open tag") {
                                      const isKnownCharacter = knownCharacters.includes(val);
                                      updateLeafDraft(item.id, {
                                        label: val,
                                        ...(isKnownCharacter ? { category: "Identification" } : {}),
                                        identityAffirmation:
                                          isKnownCharacter || draft.category === "Identification"
                                            ? val
                                            : draft.identityAffirmation,
                                      });
                                    }
                                  }}
                                  className="w-full rounded border border-slate-700 bg-[#171717] px-2 py-1 text-[10px] text-slate-100"
                                  aria-label="Quick label select"
                                >
                                  <option value="open tag">Open tag</option>
                                  {knownCharacters.length > 0 && (
                                    <optgroup label="A) Narrative Agent">
                                      {knownCharacters.map((char: string) => (
                                        <option key={char} value={char}>
                                          {char}
                                        </option>
                                      ))}
                                    </optgroup>
                                  )}
                                  <optgroup label="B) By-stander">
                                    <option value="bystander">bystander</option>
                                  </optgroup>
                                  <optgroup label="C) Friend/Foe">
                                    <option value="friend">friend</option>
                                    <option value="foe">foe</option>
                                  </optgroup>
                                </select>
                                <input
                                  value={draft.label}
                                  onChange={(event) =>
                                    updateLeafDraft(item.id, {
                                      label: event.target.value,
                                      identityAffirmation:
                                        draft.category === "Identification"
                                          ? event.target.value
                                          : draft.identityAffirmation,
                                    })
                                  }
                                  className="w-full rounded border border-slate-700 bg-[#171717] px-2 py-1 text-[10px] text-slate-100"
                                  placeholder="Label, Narrative Agent, or indication"
                                />
                              </div>
                              <label className="min-w-0 text-[9px] uppercase tracking-[0.12em] text-slate-500">
                                In {formatSeconds(draft.start)}
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={
                                    timeInputDrafts[startInputKey] ??
                                    formatSeconds(draft.start)
                                  }
                                  onChange={(event) => {
                                    setTimeInputDrafts((current) => ({
                                      ...current,
                                      [startInputKey]: event.target.value,
                                    }));
                                  }}
                                  onBlur={() =>
                                    commitLeafTimeInput(
                                      startInputKey,
                                      item.id,
                                      "start",
                                      draft.start,
                                    )
                                  }
                                  onKeyDown={(event) => {
                                    if (event.key === "Enter") {
                                      event.preventDefault();
                                      commitLeafTimeInput(
                                        startInputKey,
                                        item.id,
                                        "start",
                                        draft.start,
                                      );
                                      event.currentTarget.blur();
                                    } else if (event.key === "Escape") {
                                      setTimeInputDrafts((current) => {
                                        const next = { ...current };
                                        delete next[startInputKey];
                                        return next;
                                      });
                                      event.currentTarget.blur();
                                    }
                                  }}
                                  className="mt-0.5 w-full min-w-0 rounded border border-slate-700 bg-[#171717] px-2 py-1 text-[10px] normal-case tracking-normal text-slate-100"
                                  aria-label="Start time"
                                />
                              </label>
                              <label className="min-w-0 text-[9px] uppercase tracking-[0.12em] text-slate-500">
                                Out {formatSeconds(draft.end)}
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={
                                    timeInputDrafts[endInputKey] ??
                                    formatSeconds(draft.end)
                                  }
                                  onChange={(event) => {
                                    setTimeInputDrafts((current) => ({
                                      ...current,
                                      [endInputKey]: event.target.value,
                                    }));
                                  }}
                                  onBlur={() =>
                                    commitLeafTimeInput(
                                      endInputKey,
                                      item.id,
                                      "end",
                                      draft.end,
                                    )
                                  }
                                  onKeyDown={(event) => {
                                    if (event.key === "Enter") {
                                      event.preventDefault();
                                      commitLeafTimeInput(
                                        endInputKey,
                                        item.id,
                                        "end",
                                        draft.end,
                                      );
                                      event.currentTarget.blur();
                                    } else if (event.key === "Escape") {
                                      setTimeInputDrafts((current) => {
                                        const next = { ...current };
                                        delete next[endInputKey];
                                        return next;
                                      });
                                      event.currentTarget.blur();
                                    }
                                  }}
                                  className="mt-0.5 w-full min-w-0 rounded border border-slate-700 bg-[#171717] px-2 py-1 text-[10px] normal-case tracking-normal text-slate-100"
                                  aria-label="End time"
                                />
                              </label>
                            </div>
                            <textarea
                              value={draft.note}
                              onChange={(event) =>
                                updateLeafDraft(item.id, { note: event.target.value })
                              }
                              className="mt-1 min-h-14 w-full rounded border border-slate-700 bg-[#171717] px-2 py-1 text-[10px] text-slate-100"
                              placeholder="Analyst note"
                            />
                            <div className="mt-2 flex flex-wrap items-center gap-1">
                              <button
                                type="button"
                                className="rounded bg-emerald-900/50 px-2 py-1 text-[10px] text-emerald-100 hover:bg-emerald-800/70"
                                onClick={() => void saveLeafAnnotation(item)}
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                className="rounded border border-slate-700 px-2 py-1 text-[10px] text-slate-300 hover:bg-slate-800"
                                onClick={() => activateVideoForAnnotation(item)}
                              >
                                Show video
                              </button>
                              <button
                                type="button"
                                className="rounded border border-slate-700 px-2 py-1 text-[10px] text-slate-300 hover:bg-slate-800"
                                onClick={() => {
                                  const start = Number(draft.start || 0);
                                  publishSourceTime(videoId, start);
                                }}
                              >
                                Go start
                              </button>
                              <button
                                type="button"
                                className="rounded border border-slate-700 px-2 py-1 text-[10px] text-slate-300 hover:bg-slate-800"
                                onClick={() => {
                                  const end = Number(draft.end || 0);
                                  publishSourceTime(videoId, end);
                                }}
                              >
                                Go end
                              </button>
                              <button
                                type="button"
                                className="rounded bg-rose-900/40 px-2 py-1 text-[10px] text-rose-200 hover:bg-rose-800/60"
                                onClick={() => void deleteLeafAnnotation(item)}
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
            )}
            </PanelDropdownSection>
            </div>
            </PanelDropdownSection>
            {leafActionMessage ? (
              <div className="mt-2 rounded border border-emerald-400/20 bg-emerald-400/10 px-3 py-2 text-[11px] text-emerald-100">
                {leafActionMessage}
              </div>
            ) : null}
          </>
        )}
      </div>
    </main>
  );
}
