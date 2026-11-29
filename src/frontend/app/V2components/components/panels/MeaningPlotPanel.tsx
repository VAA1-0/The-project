
import { publishSourceTime, subscribeSourceTime } from "@/lib/source-clock-events";

import { formatPreciseSourceTime } from "@/lib/source-clock";

import { sourceTimeBoundary } from "@/lib/source-clock";
import { getBrowserStorageItem, setBrowserStorageItem } from "@/lib/browser-storage";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { eventBus } from "@/lib/golden-layout-lib/eventBus";
import { VideoService, type AnalysisData, type BodyMovementDetection, type DatasceneEntityRegistryRecord, type MasterSchemaResolvedEvidenceRecord } from "@/lib/video-service";
import type { AudioProsodyCue, ExpressionSample, TranscriptSegment } from "@/lib/video-service";
import { openVideoAtTime } from "@/lib/video-navigation";
import {
  apiService,
  type AnnotationCorrections,
  type EvidenceProliferationCandidate,
  type ManualVisualAnnotation,
  type ProliferationDecision,
  type ProjectedCanonicalClaim,
  type SecondOrderLabelInstruction,
  type SourceMediaMetadata,
} from "@/lib/api-service";
import NativeStatisticalInterpretationStrip from "../NativeStatisticalInterpretationStrip";
import NarrativeAgentThumbnailProjectionStrip from "../NarrativeAgentThumbnailProjectionStrip";
import {
  buildCorrectionRule,
  mergeCorrectionRule,
  retimeManualVisualAnnotationsFromPresenceInterval,
  upsertMasterSchemaPresenceInterval,
} from "@/lib/annotation-corrections";
import {
  matureSceneSegmentsFromAnalysis,
  matureSceneSegmentSourceLabel,
} from "@/lib/scene-governance";

type PlotLens = "aristotle" | "freytag" | "campbell" | "frye" | "booker" | "boje" | "burke";
type DramaticArchetypeLens =
  | "shakespearean_performativity"
  | "proppian_function"
  | "jungian_symbolic"
  | "campbellian_threshold"
  | "greimasian_actant"
  | "burkean_motive"
  | "bojean_antenarrative";

type NarrativeAgentAgencyScale = "macro" | "meso" | "micro";
type NarrativeAgentEvidenceDimension = "intrinsic" | "external" | "implicit" | "explicit";
type NarrativeAgentPovLayer = "agent_pov" | "other_agents_pov" | "viewer_pov";

type NarrativeAgentProfile = NonNullable<
  NonNullable<SourceMediaMetadata["user_annotations"]>["narrative_agent_profiles"]
>[number];

type MeaningSceneSegment = {
  scene_index?: number;
  governed_scene_index?: number;
  start: number;
  end: number;
  duration?: number;
  governed_start?: number;
  governed_end?: number;
};

type CharacterSceneGovernanceRow = {
  label: string;
  profile?: NarrativeAgentProfile;
  profileKey: string;
  scenes: Array<{
    scene: MeaningSceneSegment;
    sceneIndex: number;
    sceneKey: string;
    staged: boolean;
    surfaced: boolean;
    sceneInstructions: SecondOrderLabelInstruction[];
    lines: TranscriptSegment[];
    manualAnnotations: Array<Record<string, any>>;
    audioProsody: Array<Record<string, any>>;
    sourceSamples: Array<Record<string, any>>;
    persistenceSignals: SecondOrderLabelInstruction[];
  }>;
};

type SceneConstellationLayer = {
  layer_id?: string;
  label?: string;
  count?: number;
  authority?: string;
  source?: string;
  status?: string;
};

type MeaningSceneCard = {
  scene_id?: string;
  title?: string;
  display_title?: string;
  overview?: string;
  nlp_scene_summary_sentence?: string;
  nlp_scene_summary?: {
    sentence?: string;
    description?: Record<string, string | undefined>;
    interrogative_schema?: Record<string, string | undefined>;
    prose_sections?: Record<string, string | undefined>;
  };
  prose_sections?: Record<string, string | undefined>;
  interrogative_schema?: Record<string, string | undefined>;
  mise_en_scene_description?: Record<string, string | undefined>;
  said_in_scene?: Array<{ speaker?: string; text?: string }>;
  items?: Array<{ category?: string; label?: string; symbol?: string }>;
  resolved_items?: Array<{ category?: string; label?: string; symbol?: string }>;
};

type InterpretiveReading = {
  reading_id?: string;
  lens_id?: string;
  lens_label?: string;
  lens_question?: string;
  reading_type?: string;
  claim_label?: string;
  claim_prose?: string;
  support_score?: number;
  maturity_state?: string;
  maturity_gate?: {
    state?: string;
    reason?: string;
    can_surface?: boolean;
    requires_review?: boolean;
    source_anchor_present?: boolean;
    narrative_agent_profile_present?: boolean;
    support_band?: string;
    source_ref_count?: number;
    evidence_kinds?: string[];
  };
  authority_level?: string;
  target?: {
    target_type?: string;
    target_label_family?: string;
    source_instruction_id?: string;
    time_span?: {
      start_ms?: number;
      end_ms?: number;
      start?: number;
      end?: number;
    };
  };
  time_span?: {
    start_ms?: number;
    end_ms?: number;
    start?: number;
    end?: number;
  };
  scene_refs?: Array<Record<string, any>>;
  evidence_refs?: Array<Record<string, any>>;
  narrative_agent?: {
    profile_key?: string;
    current_label?: string;
    boundary?: string;
  };
  archetype_scores?: Record<string, number>;
  analyst_actions?: string[];
};

type MeaningNetworkEvidenceRef = {
  evidence_id?: string;
  source_type?: string;
  time_range?: { start?: number; end?: number };
  traceback_record_id?: string;
  confidence?: number;
  bbox?: { x?: number; y?: number; width?: number; height?: number; w?: number; h?: number; x1?: number; y1?: number; x2?: number; y2?: number };
};

type MeaningNetworkNode = {
  node_id: string;
  node_type: string;
  label: string;
  description?: string;
  attributes?: Record<string, any>;
  domain?: string;
  epistemic_role?: string;
  structural_scope?: Record<string, string>;
  maturity?: { level?: string; authority?: string; confidence?: number };
  evidence_refs?: MeaningNetworkEvidenceRef[];
  ui?: {
    display_group?: string;
    quick_confirm_enabled?: boolean;
    copy_paste_enabled?: boolean;
    update_enabled?: boolean;
    source_navigation_enabled?: boolean;
    node_marker?: Record<string, any>;
  };
};

type MeaningNetworkEdge = {
  edge_id: string;
  source_node_id: string;
  target_node_id: string;
  edge_type: string;
  weight?: number;
  maturity?: { level?: string; authority?: string; confidence?: number };
  evidence_refs?: MeaningNetworkEvidenceRef[];
  ui?: {
    quick_confirm_enabled?: boolean;
    copy_paste_enabled?: boolean;
    update_enabled?: boolean;
    source_navigation_enabled?: boolean;
    edge_marker?: Record<string, any>;
  };
  relation_ticket?: Record<string, any>;
};

type ContinuityGraphProjection = {
  revision?: string;
  nodes?: MeaningNetworkNode[];
  edges?: MeaningNetworkEdge[];
  relation_tickets?: Array<Record<string, any>>;
};

type MeaningNetworkContinuityLaneRow = {
  edge: MeaningNetworkEdge;
  sourceLabel: string;
  targetLabel: string;
  state: "candidate_continuity" | "confirmed_continuity" | "rejected_continuity" | "conflict";
  timeLabel: string;
};

type NarrativeAgentAppearanceReviewRow = {
  key: string;
  label: string;
  state: "confirmed" | "candidate" | "conflict";
  sourceEventId: string;
  timeLabel: string;
  authority: string;
  node: MeaningNetworkNode;
};

type NarrativeAgentSemanticReadinessRow = {
  key: string;
  label: string;
  state: NarrativeAgentAppearanceReviewRow["state"];
  semanticFamilies: string[];
  visualPatternSamples: string[];
  audioPatternSamples: string[];
  transcriptInterpretationSamples: string[];
  scenePresenceProse: string;
  proliferationUse: string;
  sourceEventId: string;
  masterTimeLabel: string;
  timeLabel: string;
  authority: string;
  node: MeaningNetworkNode;
};

type NarrativeAgentAnnotationCardRow = {
  key: string;
  label: string;
  sourceKind: string;
  sourceEventId: string;
  timeLabel: string;
  state: NarrativeAgentAppearanceReviewRow["state"];
  authority: string;
  evidenceCount: number;
  node: MeaningNetworkNode;
};

function meaningNetworkEvidenceRefKey(ref: MeaningNetworkEvidenceRef): string {
  return [
    ref.evidence_id || "",
    ref.source_type || "",
    ref.traceback_record_id || "",
    ref.time_range?.start ?? "",
    ref.time_range?.end ?? "",
  ].join(":");
}

function dedupeMeaningNetworkEvidenceRefs(
  refs: MeaningNetworkEvidenceRef[],
): MeaningNetworkEvidenceRef[] {
  const byKey = new Map<string, MeaningNetworkEvidenceRef>();
  refs.forEach((ref) => {
    byKey.set(meaningNetworkEvidenceRefKey(ref), ref);
  });
  return [...byKey.values()];
}

function dedupeMeaningNetworkEdges(edges: MeaningNetworkEdge[]): MeaningNetworkEdge[] {
  const byId = new Map<string, MeaningNetworkEdge>();
  edges.forEach((edge) => {
    const edgeId =
      String(edge.edge_id || "").trim() ||
      `edge:${edge.source_node_id}:${edge.edge_type}:${edge.target_node_id}`;
    const normalizedEdge = { ...edge, edge_id: edgeId };
    const existing = byId.get(edgeId);
    if (!existing) {
      byId.set(edgeId, normalizedEdge);
      return;
    }
    byId.set(edgeId, {
      ...existing,
      weight: Math.max(Number(existing.weight || 0), Number(normalizedEdge.weight || 0)),
      maturity: existing.maturity || normalizedEdge.maturity,
      evidence_refs: dedupeMeaningNetworkEvidenceRefs([
        ...(existing.evidence_refs || []),
        ...(normalizedEdge.evidence_refs || []),
      ]),
      ui: {
        ...(existing.ui || {}),
        ...(normalizedEdge.ui || {}),
      },
    });
  });
  return [...byId.values()];
}

function meaningNetworkContinuityState(edge: MeaningNetworkEdge): MeaningNetworkContinuityLaneRow["state"] {
  const level = String(edge.maturity?.level || "").toLowerCase();
  const edgeType = String(edge.edge_type || "").toLowerCase();
  if (/reject|negative/.test(level) || /reject|negative/.test(edgeType)) return "rejected_continuity";
  if (/conflict/.test(level) || /conflict/.test(edgeType)) return "conflict";
  if (/confirm|mature|analyst/.test(level)) return "confirmed_continuity";
  return "candidate_continuity";
}

function meaningNetworkContinuityRows(
  edges: MeaningNetworkEdge[],
  nodes: MeaningNetworkNode[],
  renamed: Record<string, string>,
): MeaningNetworkContinuityLaneRow[] {
  const nodesById = new Map(nodes.map((node) => [node.node_id, node]));
  return edges
    .filter((edge) =>
      /continuity|tracks_same_entity|co_occurs|conflict|appearance|traceable_similarity|constellational_match/i.test(edge.edge_type),
    )
    .map((edge) => {
      const sourceNode = nodesById.get(edge.source_node_id);
      const targetNode = nodesById.get(edge.target_node_id);
      const refs = edge.evidence_refs || [
        ...(sourceNode?.evidence_refs || []),
        ...(targetNode?.evidence_refs || []),
      ];
      return {
        edge,
        sourceLabel: renamed[edge.source_node_id] || sourceNode?.label || edge.source_node_id,
        targetLabel: renamed[edge.target_node_id] || targetNode?.label || edge.target_node_id,
        state: meaningNetworkContinuityState(edge),
        timeLabel: meaningNetworkSourceTimeLabel(refs),
      };
    })
    .sort(
      (left, right) =>
        meaningNetworkEvidenceStart(left.edge.evidence_refs) -
        meaningNetworkEvidenceStart(right.edge.evidence_refs),
    )
    .slice(0, 18);
}

function narrativeAgentAppearanceReviewRows(
  groups: Array<{ key: string; label: string; nodes: MeaningNetworkNode[] }>,
): NarrativeAgentAppearanceReviewRow[] {
  return groups
    .flatMap((group) =>
      group.nodes.map((node, index) => {
        const level = String(node.maturity?.level || "").toLowerCase();
        const authority = String(node.maturity?.authority || "authority pending");
        const hasConflict = /conflict/.test(level);
        const confirmed = /confirm|mature|analyst/.test(level) || /manual|analyst/.test(authority);
        const state: NarrativeAgentAppearanceReviewRow["state"] = hasConflict
          ? "conflict"
          : confirmed
            ? "confirmed"
            : "candidate";
        return {
          key: `${group.key}:${node.node_id}:${index}`,
          label: group.label,
          state,
          sourceEventId:
            node.evidence_refs?.[0]?.evidence_id ||
            String(node.attributes?.master_schema_record_id || node.node_id),
          timeLabel: meaningNetworkSourceTimeLabel(node.evidence_refs),
          authority,
          node,
        };
      }),
    )
    .sort(
      (left, right) =>
        meaningNetworkEvidenceStart(left.node.evidence_refs) -
        meaningNetworkEvidenceStart(right.node.evidence_refs),
    )
    .slice(0, 24);
}

function narrativeAgentSemanticFamiliesForRow(row: NarrativeAgentAppearanceReviewRow): string[] {
  const refs = row.node.evidence_refs || [];
  const sourceTypes = refs.map((ref) => String(ref.source_type || "").toLowerCase());
  const attributes = row.node.attributes || {};
  const families = new Set<string>(["persona/alias", "continuity"]);

  if (
    sourceTypes.some((type) => /bbox|object|manual|visual|frame|crop|image/.test(type)) ||
    attributes.bbox_event_id ||
    attributes.source_track_id
  ) {
    families.add("appearance");
  }
  if (sourceTypes.some((type) => /audio|prosody|speaker|transcript/.test(type))) {
    families.add("voice/speech");
  }
  if (sourceTypes.some((type) => /expression|affect|emotion/.test(type))) {
    families.add("expression/affect");
  }
  if (Array.isArray(attributes.role_labels) || attributes.role || attributes.role_description) {
    families.add("role/function");
  }
  if (Array.isArray(attributes.relations) || attributes.relation) {
    families.add("relation");
  }
  if (row.timeLabel !== "source pending") {
    families.add("scene trajectory");
  }
  if (row.state === "conflict") {
    families.add("negative evidence");
  }

  return [...families];
}

function narrativeAgentEvidenceSampleLabels(
  refs: MeaningNetworkEvidenceRef[],
  kind: "visual" | "audio" | "transcript",
): string[] {
  const pattern = kind === "visual"
    ? /bbox|object|manual|visual|frame|crop|image|expression/
    : kind === "audio"
      ? /audio|prosody|speaker|speech/
      : /transcript|speaker|speech|sfl|dependency|pos/;
  const labels = refs
    .filter((ref) => pattern.test(String(ref.source_type || "").toLowerCase()))
    .map((ref) => {
      const source = String(ref.source_type || kind).replaceAll("_", " ");
      const time = meaningNetworkSourceTimeLabel([ref]);
      return `${source} ${time}`;
    });
  return [...new Set(labels)].slice(0, 3);
}

function narrativeAgentScenePresenceProse(row: NarrativeAgentAppearanceReviewRow): string {
  const timeText = row.timeLabel === "source pending" ? "a source-pending moment" : row.timeLabel;
  if (row.state === "conflict") {
    return `${row.label} has conflicted scene presence around ${timeText}; graph review must resolve the evidence before proliferation.`;
  }
  if (row.state === "confirmed") {
    return `${row.label} is source-present around ${timeText} with governed evidence ready for panel projection.`;
  }
  return `${row.label} has candidate scene presence around ${timeText}; samples and source anchors should be inspected before promotion.`;
}

function narrativeAgentProliferationUse(row: NarrativeAgentAppearanceReviewRow, families: string[]): string {
  if (row.state === "conflict") {
    return "Blocks unsafe propagation and preserves contradiction evidence for analyst review.";
  }
  if (families.includes("voice/speech") && families.includes("appearance")) {
    return "Can strengthen cross-modal proliferation because visual and audio evidence co-support the agent reading.";
  }
  if (families.includes("appearance")) {
    return "Can seed visual continuity candidates while staying bounded to source evidence.";
  }
  if (families.includes("voice/speech")) {
    return "Can seed speaker/prosody candidates while waiting for visual corroboration.";
  }
  return "Keeps the agent reading inspectable, but needs richer samples before dynamic proliferation.";
}

function narrativeAgentSemanticReadinessRowsFromAppearances(
  rows: NarrativeAgentAppearanceReviewRow[],
): NarrativeAgentSemanticReadinessRow[] {
  return rows.slice(0, 18).map((row) => {
    const semanticFamilies = narrativeAgentSemanticFamiliesForRow(row);
    const visualPatternSamples = narrativeAgentEvidenceSampleLabels(row.node.evidence_refs || [], "visual");
    const audioPatternSamples = narrativeAgentEvidenceSampleLabels(row.node.evidence_refs || [], "audio");
    const transcriptInterpretationSamples = narrativeAgentEvidenceSampleLabels(row.node.evidence_refs || [], "transcript");
    return {
      key: `semantic:${row.key}`,
      label: row.label,
      state: row.state,
      semanticFamilies,
      visualPatternSamples,
      audioPatternSamples,
      transcriptInterpretationSamples,
      scenePresenceProse: narrativeAgentScenePresenceProse(row),
      proliferationUse: narrativeAgentProliferationUse(row, semanticFamilies),
      sourceEventId: row.sourceEventId,
      masterTimeLabel: row.timeLabel,
      timeLabel: row.timeLabel,
      authority: row.authority,
      node: row.node,
    };
  });
}

function narrativeAgentAnnotationCardMatchKeys(
  node: MeaningNetworkNode,
  renamed: Record<string, string>,
): string[] {
  const attrs = node.attributes || {};
  return [
    node.node_id,
    renamed[node.node_id],
    node.label,
    attrs.profile_id,
    attrs.narrative_agent_profile_id,
    attrs.master_schema_record_id,
    attrs.target_id,
    attrs.raw_label,
    attrs.actor_name,
  ]
    .map(normalizeAgentKey)
    .filter(Boolean);
}

function narrativeAgentAnnotationCardRowsForNode(
  selectedNode: MeaningNetworkNode,
  groups: Array<{ key: string; label: string; nodes: MeaningNetworkNode[] }>,
  renamed: Record<string, string>,
): NarrativeAgentAnnotationCardRow[] {
  const selectedKeys = narrativeAgentAnnotationCardMatchKeys(selectedNode, renamed);
  const relatedNodes = groups
    .flatMap((group) => group.nodes)
    .filter((node) => {
      if (node.node_id === selectedNode.node_id) return true;
      const candidateKeys = narrativeAgentAnnotationCardMatchKeys(node, renamed);
      return candidateKeys.some((candidate) =>
        selectedKeys.some((selected) =>
          candidate === selected ||
          (candidate.length > 3 && selected.includes(candidate)) ||
          (selected.length > 3 && candidate.includes(selected)),
        ),
      );
    });
  const byId = new Map<string, MeaningNetworkNode>();
  relatedNodes.forEach((node) => byId.set(node.node_id, node));
  return [...byId.values()]
    .map((node, index) => {
      const level = String(node.maturity?.level || "").toLowerCase();
      const authority = String(node.maturity?.authority || "authority pending");
      const conflict = /conflict/.test(level);
      const confirmed = /confirm|mature|analyst/.test(level) || /manual|analyst/.test(authority);
      const state: NarrativeAgentAnnotationCardRow["state"] = conflict
        ? "conflict"
        : confirmed
          ? "confirmed"
          : "candidate";
      const sourceKind = String(
        node.attributes?.source_panel ||
          node.ui?.display_group ||
          node.attributes?.category ||
          node.node_type ||
          "meaning network",
      ).replaceAll("_", " ");
      return {
        key: `narrative-agent-annotation-card:${node.node_id}:${index}`,
        label: renamed[node.node_id] || node.label,
        sourceKind,
        sourceEventId:
          node.evidence_refs?.[0]?.evidence_id ||
          String(node.attributes?.master_schema_record_id || node.attributes?.target_id || node.node_id),
        timeLabel: meaningNetworkSourceTimeLabel(node.evidence_refs),
        state,
        authority,
        evidenceCount: node.evidence_refs?.length || 0,
        node,
      };
    })
    .sort(
      (left, right) =>
        meaningNetworkEvidenceStart(left.node.evidence_refs) -
        meaningNetworkEvidenceStart(right.node.evidence_refs),
    )
    .slice(0, 18);
}

type MeaningNetworkArtifact = {
  schema?: string;
  meaning_network?: {
    nodes?: MeaningNetworkNode[];
    edges?: MeaningNetworkEdge[];
    continuity_anchors?: Array<Record<string, any>>;
    ui_contract?: Record<string, any>;
  };
  summary?: Record<string, any>;
};

type MeaningNetworkViewMode = "graph" | "whole_timeline" | "scene_timeline" | "character_timeline";

type MeaningNetworkPresenceMode = "on_camera" | "off_camera" | "ambient" | "location" | "music" | string;

type MeaningNetworkLane = {
  lane_id: string;
  label: string;
  group_id?: string;
  semantic_role?: "semantic" | "structural" | "review";
  nodeTypes?: string[];
  presenceMode?: MeaningNetworkPresenceMode;
};

const MEANING_NETWORK_LANE_GROUPS = [
  { group_id: "structural_scope", label: "Structural scope" },
  { group_id: "participants_actions_relations", label: "Participants, actions and relations" },
  { group_id: "language_voice", label: "Language and voice" },
  { group_id: "material_spatial_visual", label: "Material, spatial and visual world" },
  { group_id: "sound_world", label: "Sound world" },
  { group_id: "interpretive_perspectives", label: "Interpretive perspectives" },
  { group_id: "evidence_review", label: "Evidence and review" },
] as const;

type MeaningNetworkPresenceBar = {
  node: MeaningNetworkNode;
  x: number;
  y: number;
  width: number;
  height: number;
  start: number;
  end: number;
  sourceTimed: boolean;
};

type MeaningNetworkTimeRange = {
  start: number;
  end: number;
};

type MeaningNetworkVerificationRange = MeaningNetworkTimeRange & {
  range_source: "evidence_ref" | "presence_override";
  source_verification_status: "source_time_resolved";
  source_evidence_refs: MeaningNetworkEvidenceRef[];
  source_traceback_refs: string[];
  source_types: string[];
};

type MeaningNetworkPresenceDrag = {
  nodeId: string;
  handle: "start" | "end" | "move";
  pointerId: number;
  originSeconds: number;
  originalStart: number;
  originalEnd: number;
  scrollLeft: number;
  scrollTop: number;
};

type MeaningNetworkCopiedContent = {
  kind: "node" | "edge";
  label?: string;
  description?: string;
  node_type?: string;
  edge_type?: string;
  attributes?: Record<string, any>;
  maturity?: { level?: string; authority?: string; confidence?: number };
  evidence_refs?: MeaningNetworkEvidenceRef[];
};

type MeaningNetworkContextMenuState = {
  x: number;
  y: number;
  kind: "node" | "edge";
  node?: MeaningNetworkNode;
  edge?: MeaningNetworkEdge;
};

type MeaningNetworkSheetState = {
  kind: "node" | "edge";
  node?: MeaningNetworkNode;
  edge?: MeaningNetworkEdge;
};

type MeaningNetworkMatcherQueueState = {
  anchorKind: "node" | "edge";
  anchorId: string;
  anchorLabel: string;
  requestId: string;
  loading: boolean;
  error?: string;
  candidates: EvidenceProliferationCandidate[];
};

type MeaningNetworkSflLayer = "ideational" | "interpersonal" | "textual" | "virtues_and_vices";
type MeaningNetworkMoralPolarity = "virtue" | "vice" | "ambivalent" | "not_moralized";
type MeaningNetworkReadingLens = "sfl_ideational" | "sfl_interpersonal" | "sfl_textual" | "moral_virtue";
type MeaningNetworkReadingStatus = "candidate" | "confirmed" | "rejected" | "deferred";
type MeaningNetworkReadingDecision = "confirmed" | "canceled" | "deferred" | "inspected";

type MeaningNetworkSflDraft = {
  sfl_layer: MeaningNetworkSflLayer;
  sfl_category: string;
  judgement_group: string;
  judgement_axis: string;
  moral_polarity: MeaningNetworkMoralPolarity;
  virtue_family: string;
  virtue_axis: string;
  virtue_vice_value: string;
  confirmation_relation: string;
  applied_label: string;
};

type MeaningNetworkInterpretiveReadingRecord = {
  schema: "vaa1.meaning_network_interpretive_reading.v1";
  reading_id: string;
  target_kind: "node" | "edge";
  target_id: string;
  reading_lens: MeaningNetworkReadingLens;
  status: MeaningNetworkReadingStatus;
  sfl_layer: MeaningNetworkSflLayer;
  sfl_category: string;
  judgement_group: string;
  judgement_axis: string;
  moral_polarity: MeaningNetworkMoralPolarity;
  virtue_family: string;
  virtue_axis: string;
  virtue_vice_value: string;
  confirmation_relation: string;
  taxonomy_path: string;
  applied_label: string;
  plain_language_meaning: string;
  source_verification_status: "source_time_resolved" | "source_anchor_missing";
  source_range_source?: "evidence_ref" | "presence_override" | "manual_interval";
  source_anchors: Array<Record<string, unknown>>;
  evidence_refs: MeaningNetworkEvidenceRef[];
  source_traceback_refs: string[];
  authority_level: "manual_confirmation" | "manual_rejection" | "analyst_candidate";
  maturity_state: string;
  user_correction_stands: true;
  propagation_required: boolean;
  partial_propagation_allowed: false;
  created_at: string;
  created_by: "analyst";
};

type MeaningNetworkPresenceInterval = NonNullable<AnnotationCorrections["master_schema_presence_intervals"]>[number];

const MEANING_NETWORK_LANE_REGISTRY_VERSION = "1.0.0";
const MEANING_NETWORK_DEFAULT_LANES: MeaningNetworkLane[] = [
  { lane_id: "act", label: "Acts", group_id: "structural_scope", semantic_role: "structural", nodeTypes: ["act"] },
  { lane_id: "sequence", label: "Sequences", group_id: "structural_scope", semantic_role: "structural", nodeTypes: ["sequence"] },
  { lane_id: "scene", label: "Scenes", group_id: "structural_scope", semantic_role: "structural", nodeTypes: ["scene"] },
  { lane_id: "shot", label: "Shots", group_id: "structural_scope", semantic_role: "structural", nodeTypes: ["shot"] },
  { lane_id: "on_camera_agents", label: "On-camera agents", group_id: "participants_actions_relations", semantic_role: "semantic", nodeTypes: ["character", "narrative_agent", "speaker", "identity"] },
  { lane_id: "off_camera_presence", label: "Off-camera / presumed presence", group_id: "participants_actions_relations", semantic_role: "semantic", nodeTypes: ["off_camera_presence"], presenceMode: "off_camera" },
  { lane_id: "action_event", label: "Actions / interactions / events", group_id: "participants_actions_relations", semantic_role: "semantic", nodeTypes: ["action", "interaction", "event", "body_movement"] },
  { lane_id: "spoken_word", label: "Spoken word", group_id: "language_voice", semantic_role: "semantic", nodeTypes: ["transcript", "spoken_word"] },
  { lane_id: "written_language", label: "Written / OCR language", group_id: "language_voice", semantic_role: "semantic", nodeTypes: ["ocr", "written_language"] },
  { lane_id: "prosody", label: "Prosody / delivery", group_id: "language_voice", semantic_role: "semantic", nodeTypes: ["prosody"] },
  { lane_id: "objects", label: "Objects / props", group_id: "material_spatial_visual", semantic_role: "semantic", nodeTypes: ["object"] },
  { lane_id: "location", label: "Location / setting", group_id: "material_spatial_visual", semantic_role: "semantic", nodeTypes: ["location"], presenceMode: "location" },
  { lane_id: "visual_form", label: "Visual form / mise-en-scène", group_id: "material_spatial_visual", semantic_role: "semantic", nodeTypes: ["visual_form", "framing_mode", "mise_en_scene", "expression"] },
  { lane_id: "music", label: "Music / score", group_id: "sound_world", semantic_role: "semantic", nodeTypes: ["music"], presenceMode: "music" },
  { lane_id: "foley_sound_event", label: "Foley / sound events", group_id: "sound_world", semantic_role: "semantic", nodeTypes: ["foley", "sound_event"] },
  { lane_id: "ambience", label: "Ambience / sonic field", group_id: "sound_world", semantic_role: "semantic", nodeTypes: ["ambience", "sonic_field"] },
  { lane_id: "matcher", label: "Matcher review candidates", group_id: "evidence_review", semantic_role: "review", nodeTypes: ["matcher_anchor", "matcher_candidate"] },
  { lane_id: "evidence", label: "Source evidence", group_id: "evidence_review", semantic_role: "review", nodeTypes: ["evidence_fragment", "manual_annotation"] },
  { lane_id: "other", label: "Unresolved / needs classification", group_id: "evidence_review", semantic_role: "review" },
];

const NARRATIVE_AGENT_AGENCY_SCALE_LABELS: Record<NarrativeAgentAgencyScale, string> = {
  macro: "Macro narrative agency",
  meso: "Meso scene agency",
  micro: "Micro situational agency",
};

const NARRATIVE_AGENT_EVIDENCE_DIMENSION_LABELS: Record<NarrativeAgentEvidenceDimension, string> = {
  intrinsic: "Intrinsic",
  external: "External",
  implicit: "Implicit",
  explicit: "Explicit",
};

const NARRATIVE_AGENT_POV_LAYER_LABELS: Record<NarrativeAgentPovLayer, string> = {
  agent_pov: "Agent POV",
  other_agents_pov: "Other agents' POV",
  viewer_pov: "Viewer POV",
};

const NARRATIVE_AGENT_EVIDENCE_STATE_LABELS = [
  "visibly present",
  "scene-present / off-screen",
  "named or referenced",
  "speaking",
  "listening",
  "silent visual reaction",
  "misdetected / not this agent",
  "absent but structurally relevant",
];

const CHARACTER_ANNOTATION_TOOLKIT_OPTIONS = [
  "node-level annotation - identity, role, motive, affect",
  "edge-level annotation - relation, power, conflict, help",
  "source-bound annotation - time, BBox/ROI, transcript, audio",
  "negative evidence - absent, misdetected, named off-screen",
];

const INTERPRETIVE_READING_UI_CONFIG = {
  minVisibleSupport: 0.35,
  maxPlotReadingsPerLens: 12,
  maxScenePresenceChips: 14,
  maxAgentReadingGroups: 8,
  showLowSupportCandidates: true,
};

const PLOT_LENSES: Array<{ id: PlotLens; label: string }> = [
  { id: "aristotle", label: "Aristotle" },
  { id: "freytag", label: "Freytag" },
  { id: "frye", label: "Frye" },
  { id: "booker", label: "Booker" },
  { id: "boje", label: "Boje" },
  { id: "burke", label: "Burke" },
];

const MEANING_NETWORK_SFL_LAYERS: Array<{ value: MeaningNetworkSflLayer; label: string }> = [
  { value: "ideational", label: "Ideational" },
  { value: "interpersonal", label: "Interpersonal" },
  { value: "textual", label: "Textual" },
  { value: "virtues_and_vices", label: "Virtues / vices" },
];

const MEANING_NETWORK_SFL_IDEATIONAL_CATEGORIES = [
  "actor",
  "object",
  "action",
  "event",
  "process",
  "situation",
  "location",
  "time",
  "causal_relation",
  "material_relation",
  "symbolic_object",
];

const MEANING_NETWORK_SFL_TEXTUAL_CATEGORIES = [
  "sequence",
  "continuity",
  "contrast",
  "emphasis",
  "framing",
  "rhythm",
  "transition",
  "repetition",
  "silence",
  "editing_structure",
];

const MEANING_NETWORK_SFL_JUDGEMENT: Record<string, string[]> = {
  alignment_positive: [
    "acceptance",
    "affirmation",
    "confirmation",
    "agreement",
    "support",
    "solidarity",
    "trust",
    "endorsement",
    "legitimization",
  ],
  alignment_negative: [
    "rejection",
    "denial",
    "contradiction",
    "dismissal",
    "hostility",
    "delegitimization",
    "distrust",
    "opposition",
    "alienation",
  ],
  authority_positive: [
    "command",
    "guidance",
    "permission",
    "advice",
    "validation",
    "authorization",
  ],
  authority_negative: [
    "prohibition",
    "suppression",
    "silencing",
    "humiliation",
    "coercion",
    "domination",
  ],
  relational_positive: [
    "care",
    "love",
    "compassion",
    "respect",
    "admiration",
    "reconciliation",
  ],
  relational_negative: [
    "cruelty",
    "contempt",
    "ridicule",
    "hatred",
    "abandonment",
    "exclusion",
  ],
};

const MEANING_NETWORK_SFL_CONFIRMATION_RELATIONS = [
  "confirms",
  "rejects",
  "aligns_with",
  "opposes",
  "morally_legitimizes",
  "morally_delegitimizes",
];

const NARRATIVE_AGENT_VOCAL_AFFECT_REGISTRY: Record<
  "positive" | "negative" | "regulating" | "ambivalent",
  string[]
> = {
  positive: ["warmth", "reassurance", "delight", "tenderness", "confidence", "relief"],
  negative: ["distress", "anger", "fear", "contempt", "grief", "hostility"],
  regulating: ["calm", "composure", "restraint", "formal_neutrality", "reflection", "measured_delivery"],
  ambivalent: ["irony", "hesitation", "uncertainty", "mixed_affect", "masking", "performative_control"],
};

const MEANING_NETWORK_SFL_VIRTUES: Record<string, Record<string, { positive: string[]; antithesis: string[] }>> = {
  wisdom_and_knowledge: {
    creativity: {
      positive: ["creativity", "inventiveness", "adaptive_imagination", "innovation", "resourcefulness"],
      antithesis: ["rigidity", "dogmatism", "mental_stagnation", "imitative_thinking", "destructive_chaos"],
    },
    curiosity: {
      positive: ["exploration", "wonder", "interest", "discovery", "questioning"],
      antithesis: ["apathy", "closedness", "avoidance", "fear_of_discovery", "intellectual_passivity"],
    },
    open_mindedness_judgment: {
      positive: ["critical_thinking", "reflection", "balanced_reasoning", "fair_evaluation", "perspective_taking"],
      antithesis: ["bias", "prejudice", "fanaticism", "impulsiveness", "delusion"],
    },
    love_of_learning: {
      positive: ["study", "mastery", "growth", "deep_engagement", "discipline_of_learning"],
      antithesis: ["anti_intellectualism", "shallowness", "willful_ignorance", "cynical_disengagement"],
    },
    perspective: {
      positive: ["wisdom", "guidance", "counsel", "holistic_understanding", "maturity"],
      antithesis: ["confusion", "naivety", "misguidance", "short_sightedness"],
    },
  },
  courage: {
    bravery: {
      positive: ["bravery", "risk_taking", "moral_courage", "steadfastness", "resistance"],
      antithesis: ["cowardice", "avoidance", "submission", "paralysis"],
    },
    persistence_perseverance: {
      positive: ["perseverance", "discipline", "endurance", "commitment", "finishing_what_one_starts"],
      antithesis: ["quitting", "collapse", "fickleness", "disintegration"],
    },
    integrity_honesty: {
      positive: ["truthfulness", "authenticity", "transparency", "sincerity"],
      antithesis: ["deception", "manipulation", "corruption", "duplicity"],
    },
    vitality_zest: {
      positive: ["energy", "enthusiasm", "aliveness", "engagement"],
      antithesis: ["apathy", "exhaustion", "nihilism", "emotional_deadness"],
    },
  },
  humanity: {
    love: {
      positive: ["love", "attachment", "care", "devotion", "intimacy"],
      antithesis: ["alienation", "detachment", "abandonment", "emotional_coldness"],
    },
    kindness: {
      positive: ["kindness", "compassion", "generosity", "mercy", "helpfulness"],
      antithesis: ["cruelty", "sadism", "selfishness", "indifference"],
    },
    social_intelligence: {
      positive: ["empathy", "attunement", "diplomacy", "relational_awareness"],
      antithesis: ["social_blindness", "manipulation", "emotional_stupidity", "callousness"],
    },
  },
  justice: {
    teamwork_citizenship: {
      positive: ["cooperation", "solidarity", "loyalty", "shared_responsibility"],
      antithesis: ["betrayal", "fragmentation", "self_interest", "tribal_sabotage"],
    },
    fairness: {
      positive: ["equity", "impartiality", "justice", "reciprocity"],
      antithesis: ["corruption", "bias", "favoritism", "oppression"],
    },
    leadership: {
      positive: ["guidance", "organization", "protection", "collective_motivation"],
      antithesis: ["tyranny", "chaos", "abdication", "manipulative_domination"],
    },
  },
  temperance: {
    forgiveness: {
      positive: ["forgiveness", "reconciliation", "release", "mercy", "restoration"],
      antithesis: ["vengefulness", "resentment", "obsession", "punitive_fixation"],
    },
    humility_modesty: {
      positive: ["humility", "modesty", "balance", "self_awareness", "groundedness"],
      antithesis: ["arrogance", "grandiosity", "narcissism", "hubris"],
    },
    prudence: {
      positive: ["foresight", "restraint", "carefulness", "deliberation"],
      antithesis: ["recklessness", "impulsiveness", "self_destruction"],
    },
    self_regulation: {
      positive: ["discipline", "control", "stability", "consistency"],
      antithesis: ["addiction", "compulsion", "loss_of_control", "chaotic_behavior"],
    },
  },
  transcendence: {
    appreciation_of_beauty_and_excellence: {
      positive: ["awe", "elevation", "admiration", "reverence"],
      antithesis: ["cynicism", "degradation", "vulgarization", "emptiness"],
    },
    gratitude: {
      positive: ["thankfulness", "recognition", "reciprocity", "humble_appreciation"],
      antithesis: ["entitlement", "bitterness", "ingratitude", "resentful_consumption"],
    },
    hope: {
      positive: ["optimism", "future_orientation", "faith_in_possibility", "renewal"],
      antithesis: ["despair", "fatalism", "hopelessness", "collapse"],
    },
    humor: {
      positive: ["playfulness", "joy", "comic_relief", "bonding", "lightness"],
      antithesis: ["cynical_ridicule", "humiliation", "mockery", "nihilistic_irony"],
    },
    spirituality: {
      positive: ["meaning", "sacredness", "connectedness", "transcendent_orientation"],
      antithesis: ["nihilism", "existential_emptiness", "alienation", "spiritual_collapse"],
    },
  },
};

const MEANING_NETWORK_SFL_VICE_FAMILY_LABELS: Record<string, string> = {
  wisdom_and_knowledge: "Intellectual closure",
  courage: "Cowardice / deception",
  humanity: "Cruelty / alienation",
  justice: "Corruption / oppression",
  temperance: "Arrogance / compulsion",
  transcendence: "Nihilism / despair",
};

function meaningNetworkViceFamilyLabel(family: string): string {
  return MEANING_NETWORK_SFL_VICE_FAMILY_LABELS[family] || family.replaceAll("_", " ");
}

function meaningNetworkViceAxisLabel(family: string, axis: string): string {
  const values = MEANING_NETWORK_SFL_VIRTUES[family]?.[axis]?.antithesis || [];
  if (values.length > 0) {
    return values.slice(0, 2).map((value) => value.replaceAll("_", " ")).join(" / ");
  }
  return axis.replaceAll("_", " ");
}

const DRAMATIC_ARCHETYPE_LENSES: Array<{
  id: DramaticArchetypeLens;
  label: string;
  tradition: string;
  insight: string;
  cues: string[];
  signalKeywords: string[];
  agencyScale: NarrativeAgentAgencyScale[];
  evidenceDimensions: NarrativeAgentEvidenceDimension[];
  povLayers: NarrativeAgentPovLayer[];
}> = [
  {
    id: "shakespearean_performativity",
    label: "Performed agency",
    tradition: "Shakespearean",
    insight: "Agency shifts through public role, private motive, status pressure, and rhetoric.",
    cues: ["role shift", "status pressure", "double speech"],
    agencyScale: ["macro", "meso", "micro"],
    evidenceDimensions: ["intrinsic", "external", "implicit", "explicit"],
    povLayers: ["agent_pov", "other_agents_pov", "viewer_pov"],
    signalKeywords: [
      "role",
      "status",
      "power",
      "identity",
      "contradiction",
      "hesitation",
      "irony",
      "dominance",
      "authority",
    ],
  },
  {
    id: "proppian_function",
    label: "Narrative function",
    tradition: "Proppian",
    insight: "Agents are read through plot work: helper, opponent, donor, dispatcher, false hero.",
    cues: ["helper/opponent", "task", "false hero"],
    agencyScale: ["macro", "meso"],
    evidenceDimensions: ["external", "explicit", "implicit"],
    povLayers: ["viewer_pov", "other_agents_pov"],
    signalKeywords: [
      "helper",
      "opponent",
      "villain",
      "donor",
      "dispatcher",
      "quest",
      "task",
      "action",
      "obstacle",
      "support",
    ],
  },
  {
    id: "jungian_symbolic",
    label: "Symbolic shadow",
    tradition: "Jungian / Mythic",
    insight: "Agents are read as symbolic functions: shadow, mentor, trickster, anima/animus, self.",
    cues: ["shadow", "mentor", "trickster"],
    agencyScale: ["macro", "micro"],
    evidenceDimensions: ["intrinsic", "implicit"],
    povLayers: ["agent_pov", "viewer_pov"],
    signalKeywords: [
      "shadow",
      "mentor",
      "trickster",
      "self",
      "mask",
      "fear",
      "desire",
      "symbol",
      "mirror",
      "projection",
    ],
  },
  {
    id: "campbellian_threshold",
    label: "Threshold journey",
    tradition: "Campbellian",
    insight: "Agents are read through transformation phases, thresholds, tests, ordeal, return.",
    cues: ["threshold", "test", "transformation"],
    agencyScale: ["macro", "meso"],
    evidenceDimensions: ["external", "implicit", "explicit"],
    povLayers: ["viewer_pov", "agent_pov"],
    signalKeywords: [
      "threshold",
      "journey",
      "transformation",
      "ordeal",
      "return",
      "test",
      "mentor",
      "crossing",
      "revelation",
      "sacrifice",
    ],
  },
  {
    id: "greimasian_actant",
    label: "Actant relation",
    tradition: "Greimasian",
    insight: "Agents are read by structural relation: subject, object, sender, receiver, helper, opponent.",
    cues: ["subject/object", "helper/opponent", "sender/receiver"],
    agencyScale: ["macro", "meso", "micro"],
    evidenceDimensions: ["external", "explicit", "implicit"],
    povLayers: ["other_agents_pov", "viewer_pov"],
    signalKeywords: [
      "subject",
      "object",
      "sender",
      "receiver",
      "helper",
      "opponent",
      "relation",
      "goal",
      "exchange",
      "pursuit",
    ],
  },
  {
    id: "burkean_motive",
    label: "Motive scene",
    tradition: "Burkean / Dramatistic",
    insight: "Agents are read through act, scene, agent, agency, purpose, guilt, and motive.",
    cues: ["act/scene", "agency", "purpose"],
    agencyScale: ["meso", "micro"],
    evidenceDimensions: ["intrinsic", "external", "implicit", "explicit"],
    povLayers: ["agent_pov", "other_agents_pov", "viewer_pov"],
    signalKeywords: [
      "act",
      "scene",
      "agent",
      "agency",
      "purpose",
      "motive",
      "guilt",
      "conflict",
      "meaning",
      "situation",
    ],
  },
  {
    id: "bojean_antenarrative",
    label: "Antenarrative emergence (5 B's)",
    tradition: "Bojean",
    insight: "Agents and scenes are read through fragmentation, suppressed voices, and speculative bets on the future.",
    cues: ["speculative bet", "suppressed voice", "rhizomatic link"],
    agencyScale: ["macro", "meso", "micro"],
    evidenceDimensions: ["external", "implicit"],
    povLayers: ["other_agents_pov", "viewer_pov"],
    signalKeywords: [
      "bet",
      "speculation",
      "future",
      "suppressed",
      "marginalized",
      "interrupted",
      "network",
      "emergence",
    ],
  },
];

const CHARACTER_FAMILIES = new Set([
  "Identification",
  "Interaction",
  "Role",
  "Relationship",
  "Affect",
  "Intensity",
]);

const PLOT_FAMILIES = new Set(["Scene", "Episode", "Situation", "Action", "ReportClaim"]);

function secondsFromInstruction(instruction: SecondOrderLabelInstruction): number {
  const span = instruction.time_span;
  return sourceTimeBoundary(span, "start") ?? 0;
}

function endSecondsFromInstruction(instruction: SecondOrderLabelInstruction): number {
  const span = instruction.time_span;
  return sourceTimeBoundary(span, "end") ?? sourceTimeBoundary(span, "start") ?? 0;
}

function formatTime(seconds: number): string {
  return formatPreciseSourceTime(seconds);
}

function readingStartSeconds(reading: InterpretiveReading): number {
  const span = reading.target?.time_span || reading.time_span;
  return sourceTimeBoundary(span, "start") ?? 0;
}

function readingEndSeconds(reading: InterpretiveReading): number {
  const span = reading.target?.time_span || reading.time_span;
  return sourceTimeBoundary(span, "end") ?? sourceTimeBoundary(span, "start") ?? 0;
}

function readingEvidenceSummary(reading: InterpretiveReading): string {
  const refs = reading.evidence_refs || [];
  if (!refs.length) return "traceback pending";
  const first = refs[0];
  const label = first.evidence_id || first.evidence_kind || first.source_surface || "source";
  return refs.length === 1 ? String(label) : `${label} +${refs.length - 1}`;
}

function readingCanSurface(reading: InterpretiveReading): boolean {
  if (reading.maturity_gate?.can_surface === false) return false;
  const support = typeof reading.support_score === "number" ? reading.support_score : 1;
  if (support >= INTERPRETIVE_READING_UI_CONFIG.minVisibleSupport) return true;
  return Boolean(
    INTERPRETIVE_READING_UI_CONFIG.showLowSupportCandidates &&
      reading.maturity_state === "candidate_low_support",
  );
}

function readingMaturityLabel(reading: InterpretiveReading): string {
  return String(reading.maturity_gate?.state || reading.maturity_state || "candidate")
    .replaceAll("_", " ");
}

function narrativeLensReadingsFromAnalysis(analysisData: AnalysisData | null): InterpretiveReading[] {
  const candidates = [
    (analysisData as any)?.narrativeLensReading,
    (analysisData as any)?.rawJson?.narrative_lens_reading,
    (analysisData as any)?.status?.narrative_lens_reading,
  ];
  for (const candidate of candidates) {
    if (candidate && typeof candidate === "object" && Array.isArray((candidate as any).readings)) {
      return (candidate as any).readings as InterpretiveReading[];
    }
  }
  return [];
}

function characterPathReadingsFromAnalysis(analysisData: AnalysisData | null): InterpretiveReading[] {
  const candidates = [
    (analysisData as any)?.characterPathReading,
    (analysisData as any)?.rawJson?.character_path_reading,
    (analysisData as any)?.status?.character_path_reading,
  ];
  for (const candidate of candidates) {
    if (candidate && typeof candidate === "object" && Array.isArray((candidate as any).readings)) {
      return (candidate as any).readings as InterpretiveReading[];
    }
  }
  return [];
}

function datasceneMeaningNetworkFromAnalysis(
  analysisData: AnalysisData | null,
): MeaningNetworkArtifact | null {
  const candidates = [
    (analysisData as any)?.datasceneMeaningNetwork,
    (analysisData as any)?.rawJson?.datascene_meaning_network,
    (analysisData as any)?.status?.datascene_meaning_network,
  ];
  for (const candidate of candidates) {
    if (candidate && typeof candidate === "object" && (candidate as any).meaning_network) {
      return candidate as MeaningNetworkArtifact;
    }
  }
  return null;
}

function masterRecordToMeaningNode(
  record: MasterSchemaResolvedEvidenceRecord,
): MeaningNetworkNode {
  const hasStart = typeof record.start === "number" && Number.isFinite(record.start);
  const hasEnd = typeof record.end === "number" && Number.isFinite(record.end);
  const start = hasStart ? Number(record.start) : hasEnd ? Number(record.end) : null;
  const end = hasEnd ? Number(record.end) : start;
  const isAgent = ["narrative_agent_profile", "character_role", "identity"].includes(record.category);
  const projectedNodeType = ["narrative_agent_prosody", "audio_source_prosody"].includes(record.category)
    ? "prosody"
    : record.category === "speaker_assignment"
      ? "spoken_word"
    : record.category === "place"
      ? "location"
      : record.category === "music_analysis"
        ? "music"
        : record.category === "audio_event"
          ? "sound_event"
          : record.category === "shot_boundary"
            ? "shot"
            : isAgent
              ? "narrative_agent"
              : record.category;
  const evidenceRef: MeaningNetworkEvidenceRef = {
    evidence_id: record.id,
    source_type:
      record.category === "transcript"
        ? "transcript"
        : record.category === "object"
          ? "object_detection"
          : record.category === "expression"
            ? "expression_detection"
            : "manual_annotation",
    traceback_record_id: `traceback:${record.id}`,
  };
  if (start !== null && end !== null) {
    evidenceRef.time_range = { start, end };
  }
  const metadata = (record.metadata || {}) as Record<string, any>;
  const manualAnnotation = metadata.manual_annotation as Record<string, any> | undefined;
  const annotationCategory = String(metadata.annotation_category || manualAnnotation?.category || "").toLowerCase();
  const annotationNodeType = annotationCategory === "interaction"
    ? "interaction"
    : annotationCategory === "action"
      ? "action"
      : annotationCategory === "movement"
        ? "body_movement"
        : annotationCategory === "scene"
          ? "mise_en_scene"
          : annotationCategory === "obj"
            ? "object"
            : "";
  const sourceGeometry = manualAnnotation?.coordinates || metadata.bbox || metadata.geometry;
  if (sourceGeometry && typeof sourceGeometry === "object") {
    evidenceRef.bbox = sourceGeometry;
  }
  return {
    node_id: `master:${record.category}:${record.id}`,
    node_type: annotationNodeType || projectedNodeType,
    label: record.label,
    description: `${record.sourcePanel} / ${record.maturityRoute || record.authority}`,
    attributes: {
      master_schema_record_id: record.id,
      source_panel: record.sourcePanel,
      category: record.category,
      target_id: record.targetId,
      raw_label: record.rawLabel,
      mapping_status: record.mappingStatus,
      bbox: sourceGeometry,
      source_metadata: metadata,
      master_schema_authority_rank: ["manual_correction", "manual_annotation", "mature_triangulated", "interpreted_detection", "raw_detection"].indexOf(record.authority),
    },
    maturity: {
      level: record.authority === "manual_correction" || record.authority === "manual_annotation"
        ? "analyst_confirmed"
        : record.authority === "raw_detection"
          ? "raw_detected"
          : "machine_inferred",
      authority: record.authority === "raw_detection" ? "detector" : "analyst",
      confidence: record.authority === "raw_detection" ? 0.45 : 0.85,
    },
    evidence_refs: [evidenceRef],
    ui: {
      display_group: isAgent
        ? "master_schema_narrative_agents"
        : record.category === "object"
          ? "master_schema_objects"
          : "master_schema_evidence",
      quick_confirm_enabled: record.authority !== "raw_detection",
      copy_paste_enabled: true,
      update_enabled: true,
      source_navigation_enabled: Boolean(evidenceRef.time_range),
    },
  };
}

function bodyMovementToMeaningNode(
  movement: BodyMovementDetection,
): MeaningNetworkNode {
  const confidence = movement.confidence ?? movement.movementIntensity ?? undefined;
  return {
    node_id: `body-movement:${movement.evidenceId}`,
    node_type: "body_movement",
    label: movement.movementType,
    description: movement.narrativeAgentLabel
      ? `${movement.narrativeAgentLabel} · body-movement continuity support`
      : "Source-timed body-movement continuity candidate",
    attributes: {
      analysis_id: movement.analysisId,
      narrative_agent_label: movement.narrativeAgentLabel,
      track_ref: movement.trackRef,
      pose_ref: movement.poseRef,
      movement_intensity: movement.movementIntensity,
      bbox: movement.bbox,
      interpretation_state: "candidate_only",
    },
    maturity: {
      level: movement.maturity === "analyst_confirmed_source_evidence"
        ? "analyst_confirmed_source_evidence"
        : "candidate_only",
      authority: movement.authority,
      confidence: confidence ?? undefined,
    },
    evidence_refs: [{
      evidence_id: movement.evidenceId,
      source_type: "body_movement_detection",
      time_range: { start: movement.start, end: movement.end },
      traceback_record_id: movement.tracebackRefs[0] || `traceback:${movement.evidenceId}`,
      confidence: confidence ?? undefined,
    }],
    ui: {
      display_group: "body_movement",
      quick_confirm_enabled: movement.maturity === "candidate_only",
      copy_paste_enabled: true,
      update_enabled: true,
      source_navigation_enabled: true,
    },
  };
}

function datasceneEntityToMeaningNode(
  entity: DatasceneEntityRegistryRecord,
): MeaningNetworkNode {
  const firstMention = entity.source_mentions[0];
  const start = firstMention?.start_time ?? 0;
  const end = firstMention?.end_time ?? start;
  const sourceTypes = [...new Set(entity.source_mentions.map((mention) => mention.source_type))];
  const evidenceRefs = entity.source_mentions.slice(0, 8).map((mention) => ({
    evidence_id: mention.evidence_ref,
    source_type: mention.source_type,
    time_range: { start: mention.start_time, end: mention.end_time },
    traceback_record_id: mention.traceback_ref || `traceback:${mention.evidence_ref}`,
    confidence: mention.confidence,
  }));
  const isNarrativeAgent =
    entity.entity_type === "NARRATIVE_AGENT" ||
    entity.entity_type === "AUDIOVISUAL_NARRATIVE_AGENT";

  return {
    node_id: `entity-registry:${entity.entity_id}`,
    node_type: isNarrativeAgent ? "narrative_agent" : "entity",
    label: entity.canonical_name,
    description: `${entity.entity_type} / ${entity.maturity} / ${sourceTypes.join(", ")}`,
    attributes: {
      lane_id: isNarrativeAgent ? "on_camera_agents" : "entity_registry",
      entity_id: entity.entity_id,
      entity_type: entity.entity_type,
      authority_status: entity.authority_status,
      maturity: entity.maturity,
      source_types: sourceTypes,
      aliases: entity.aliases,
      source_mention_count: entity.source_mentions.length,
      content_search_ready: true,
      scanner_matcher_boundary: "diagnostic_candidate_support",
    },
    maturity: {
      level:
        entity.maturity === "mature"
          ? "analyst_confirmed"
          : entity.maturity === "corroborated"
            ? "machine_supported"
            : entity.maturity === "candidate"
              ? "candidate"
              : "raw_detected",
      authority: entity.authority_status,
      confidence: entity.confidence,
    },
    evidence_refs:
      evidenceRefs.length > 0
        ? evidenceRefs
        : [
            {
              evidence_id: entity.entity_id,
              source_type: "entity_registry",
              time_range: { start, end },
              traceback_record_id: `traceback:${entity.entity_id}`,
              confidence: entity.confidence,
            },
          ],
    ui: {
      display_group: isNarrativeAgent ? "entity_registry_narrative_agents" : "entity_registry",
      quick_confirm_enabled: entity.maturity !== "mature",
      copy_paste_enabled: true,
      update_enabled: true,
      source_navigation_enabled: Boolean(firstMention),
    },
  };
}

function sceneSegmentToMeaningNode(scene: MeaningSceneSegment, index: number): MeaningNetworkNode {
  const sceneKey = meaningNetworkSceneKey(scene, index);
  return {
    node_id: `scene:${sceneKey}`,
    node_type: "scene",
    label: `Scene ${sceneKey}`,
    attributes: {
      scene_key: sceneKey,
      scene_index: scene.scene_index ?? index + 1,
    },
    maturity: { level: "machine_inferred", authority: "schema_rule", confidence: 0.65 },
    evidence_refs: [
      {
        evidence_id: `scene:${sceneKey}`,
        source_type: "scene",
        time_range: { start: scene.start, end: scene.end },
        traceback_record_id: `traceback:scene:${sceneKey}`,
      },
    ],
    ui: {
      display_group: "scene_timeline",
      quick_confirm_enabled: true,
      copy_paste_enabled: false,
      update_enabled: true,
      source_navigation_enabled: true,
    },
  };
}

function presenceIntervalToMeaningNode(interval: MeaningNetworkPresenceInterval): MeaningNetworkNode {
  const sourceEvidenceRefs = interval.source_evidence_refs?.length
    ? interval.source_evidence_refs
    : [
        {
          evidence_id: interval.id,
          source_type: "manual_presence_interval",
          time_range: { start: interval.start_seconds, end: interval.end_seconds },
          traceback_record_id: `traceback:${interval.id}`,
        },
      ];
  return {
    node_id: interval.node_id,
    node_type: interval.node_type || "off_camera_presence",
    label: interval.label || interval.node_id,
    description: `${interval.lane_id || "presence"} / ${interval.presence_mode || "presence"}`,
    attributes: {
      lane_id: interval.lane_id,
      presence_mode: interval.presence_mode,
      persisted_presence_interval_id: interval.id,
    },
    maturity: {
      level: interval.authority_level === "manual_correction" ? "analyst_confirmed" : "candidate",
      authority: interval.authority_level,
      confidence: interval.authority_level === "manual_correction" ? 0.95 : 0.55,
    },
    evidence_refs: sourceEvidenceRefs,
    ui: {
      display_group: interval.lane_id || "meaning_network_presence",
      quick_confirm_enabled: true,
      copy_paste_enabled: true,
      update_enabled: true,
      source_navigation_enabled: true,
    },
  };
}

function transcriptSegmentToMeaningNode(segment: TranscriptSegment, index: number): MeaningNetworkNode {
  const start = Number(segment.start || 0);
  const end = Math.max(Number(segment.end || start), start + 0.05);
  const governedSpeaker = segment.speakerConfirmation || segment.inferredSpeaker || segment.speaker;
  const hasGovernedSpeaker = Boolean(governedSpeaker && !isUnknownAgentLabel(governedSpeaker));
  const label = hasGovernedSpeaker ? `${governedSpeaker}: ${segment.text}` : segment.text;
  return {
    node_id: `transcript:${segment.targetId || index}:${start.toFixed(3)}`,
    node_type: "transcript",
    label: meaningNetworkShortLabel(label || "spoken word", 80),
    description: hasGovernedSpeaker
      ? `${governedSpeaker} says “${meaningNetworkShortLabel(segment.text || "", 90)}”; addressee not confirmed.`
      : `Unconfirmed speaker says “${meaningNetworkShortLabel(segment.text || "", 90)}”; addressee not confirmed.`,
    attributes: {
      lane_id: "spoken_word",
      speaker: segment.speaker,
      speaker_confirmation: segment.speakerConfirmation,
      inferred_speaker: segment.inferredSpeaker,
      speaker_resolution_status: segment.speakerResolution?.status,
      speaker_resolution_rule: segment.speakerResolution?.rule,
      speaker_resolution_authority: segment.speakerResolution?.authority,
      speaker_resolution_candidates: segment.speakerResolution?.candidateLabels,
      speaker_resolution_evidence: segment.speakerResolution?.evidenceRefs,
      transcript_text: segment.text,
      transcript_raw_text: segment.rawText || segment.text,
      target_id: segment.targetId,
      addressee_status: "not_confirmed",
      segment_type: segment.segmentType,
      correction_source: segment.correctionSource,
    },
    maturity: {
      level: segment.status === "confirmed" || segment.correctionSource === "manual" ? "analyst_confirmed" : "machine_inferred",
      authority: segment.correctionSource === "manual" ? "manual_correction" : "transcript",
      confidence: segment.status === "confirmed" || segment.correctionSource === "manual" ? 0.9 : 0.68,
    },
    evidence_refs: [
      {
        evidence_id: `transcript:${index}`,
        source_type: "transcript",
        time_range: { start, end },
        traceback_record_id: `traceback:transcript:${index}`,
      },
    ],
    ui: {
      display_group: "spoken_word",
      quick_confirm_enabled: true,
      copy_paste_enabled: true,
      update_enabled: true,
      source_navigation_enabled: true,
    },
  };
}

function prosodyCueToMeaningNode(cue: AudioProsodyCue, index: number): MeaningNetworkNode {
  const start = Number(cue.start || 0);
  const end = Math.max(Number(cue.end || start), start + 0.05);
  const label =
    cue.interaction_cues?.role_support ||
    cue.emphasis?.label ||
    cue.pace?.label ||
    cue.sound_environment?.label ||
    "prosody cue";
  return {
    node_id: `prosody:${cue.cue_id || index}:${start.toFixed(3)}`,
    node_type: "prosody",
    label,
    description: cue.text || "Audio prosody cue",
    attributes: {
      lane_id: "prosody",
      presence_mode: "prosody",
      pace: cue.pace?.label,
      emphasis: cue.emphasis?.label,
      rhythm: cue.rhythm_profile?.label,
      tonality: cue.tonality_profile?.label,
      sound_environment: cue.sound_environment?.label,
      confirmed_speaker: cue.confirmedSpeaker,
      confirmed_audio_source_class: cue.confirmedAudioSourceClass,
      speaker_assignment_refs: cue.speakerAssignmentRefs,
      multimodal_motor_targets: cue.multimodalMotorTargets,
    },
    maturity: cue.confirmedSpeaker || cue.confirmedAudioSourceClass
      ? {
          level: "governed_evidence_link",
          authority: "explicit_user_confirmation+audio_prosody",
          confidence: 0.82,
        }
      : { level: "machine_inferred", authority: "audio_prosody", confidence: 0.68 },
    evidence_refs: [
      {
        evidence_id: cue.cue_id || `prosody:${index}`,
        source_type: "audio_prosody",
        time_range: { start, end },
        traceback_record_id: `traceback:prosody:${cue.cue_id || index}`,
      },
    ],
    ui: {
      display_group: "prosody",
      quick_confirm_enabled: true,
      copy_paste_enabled: true,
      update_enabled: true,
      source_navigation_enabled: true,
    },
  };
}

function narrativeAgentProfileToMeaningNode(profile: NarrativeAgentProfile, index: number): MeaningNetworkNode {
  const label =
    profile.narrative_agent_name ||
    profile.attached_performer_metadata?.actor_name ||
    profile.profile_id ||
    `Narrative Agent ${index + 1}`;
  const profileId = String(profile.profile_id || normalizeAgentKey(label) || index);
  return {
    node_id: `profile:narrative-agent:${profileId}`,
    node_type: "narrative_agent",
    label,
    description: profile.source_metadata?.role_description || "Governed Narrative Agent profile",
    attributes: {
      lane_id: "on_camera_agents",
      presence_mode: "on_camera",
      profile_id: profileId,
      narrative_agent_profile_id: profileId,
      master_schema_surface: "narrative_agent_profile_annotations",
      source_preference: profile.source_metadata?.source_preference,
      role_labels: profile.source_metadata?.role_labels || [],
      actor_name: profile.attached_performer_metadata?.actor_name,
    },
    maturity: {
      level: "analyst_confirmed",
      authority: "narrative_agent_registry",
      confidence: 0.88,
    },
    evidence_refs: [
      {
        evidence_id: `narrative-agent-profile:${profileId}`,
        source_type: "narrative_agent_profile",
        traceback_record_id: `traceback:narrative-agent-profile:${profileId}`,
      },
    ],
    ui: {
      display_group: "master_schema_narrative_agents",
      quick_confirm_enabled: true,
      copy_paste_enabled: true,
      update_enabled: true,
      source_navigation_enabled: false,
    },
  };
}

function meaningNetworkSceneKey(scene: MeaningSceneSegment, index = 0): string {
  return String(scene.scene_index ?? index + 1);
}

function meaningNetworkEvidenceStart(refs?: MeaningNetworkEvidenceRef[]): number {
  return meaningNetworkEvidenceTimeRange(refs)?.start ?? 0;
}

function meaningNetworkTimedEvidenceRef(
  refs?: MeaningNetworkEvidenceRef[],
): { ref: MeaningNetworkEvidenceRef; range: MeaningNetworkTimeRange } | null {
  const ref = refs?.find((item) => item?.time_range?.start !== undefined || item?.time_range?.end !== undefined);
  if (!ref?.time_range) return null;
  const startRaw = Number(ref.time_range.start ?? ref.time_range.end);
  if (!Number.isFinite(startRaw)) return null;
  const endRaw = Number(ref.time_range.end ?? startRaw);
  const end = Number.isFinite(endRaw) ? endRaw : startRaw;
  return {
    ref,
    range: {
      start: Math.min(startRaw, end),
      end: Math.max(startRaw, end),
    },
  };
}

function meaningNetworkEvidenceTimeRange(refs?: MeaningNetworkEvidenceRef[]): MeaningNetworkTimeRange | null {
  return meaningNetworkTimedEvidenceRef(refs)?.range || null;
}

function meaningNetworkSourceTypes(refs?: MeaningNetworkEvidenceRef[]): string[] {
  return Array.from(new Set((refs || []).map((ref) => ref.source_type).filter(Boolean) as string[]));
}

function meaningNetworkTracebackRefs(refs?: MeaningNetworkEvidenceRef[]): string[] {
  return Array.from(new Set((refs || []).map((ref) => ref.traceback_record_id).filter(Boolean) as string[]));
}

function meaningNetworkSourceTimeLabel(refs?: MeaningNetworkEvidenceRef[]): string {
  const range = meaningNetworkEvidenceTimeRange(refs);
  return range ? `@ ${formatTime(range.start)}` : "@ source pending";
}

function meaningNetworkMaturityLabel(item: { maturity?: { level?: string; authority?: string } }): string {
  return String(item.maturity?.level || "candidate").replaceAll("_", " ");
}

function meaningNetworkNodeKindLabel(nodeType: string): string {
  return String(nodeType || "node").replaceAll("_", " ");
}

function meaningNetworkEdgeKindLabel(edgeType: string): string {
  return String(edgeType || "meaning_network_edge").replaceAll("_", " ");
}

function meaningNetworkEdgePlainLanguage(edge: MeaningNetworkEdge, sourceLabel?: string, targetLabel?: string): string {
  const source = sourceLabel || edge.source_node_id || "source node";
  const target = targetLabel || edge.target_node_id || "target node";
  const relation = meaningNetworkEdgeKindLabel(edge.edge_type);
  const evidenceTypes = meaningNetworkSourceTypes(edge.evidence_refs);
  const evidenceSummary = evidenceTypes.length
    ? `Supported by ${evidenceTypes.join(", ")} evidence.`
    : "No source evidence is attached yet.";
  return `${source} ${relation} ${target}. ${evidenceSummary}`;
}

function meaningNetworkEdgeReason(edge: MeaningNetworkEdge): string {
  const kind = meaningNetworkCanonicalNodeType(edge.edge_type);
  if (kind.includes("co_occurs") || kind.includes("appears_with")) {
    return "The linked items share a scene, time span, or source evidence constellation.";
  }
  if (kind.includes("spoken_by")) {
    return "The edge links spoken language to a speaker or Narrative Agent candidate.";
  }
  if (kind.includes("supports")) {
    return "The source node is being used as evidence support for the target claim.";
  }
  if (kind.includes("contradicts")) {
    return "The source and target claims are in tension and require analyst review.";
  }
  if (kind.includes("precedes") || kind.includes("follows")) {
    return "The edge carries a temporal reading of narrative sequence.";
  }
  if (kind.includes("copy_of_anchor")) {
    return "The edge preserves a copied continuity anchor and should remain traceable.";
  }
  return "The edge is a reviewable relation between governed Meaning Network objects.";
}

function meaningNetworkSflDraftKey(kind: "node" | "edge", id: string): string {
  return `${kind}:${id}`;
}

function meaningNetworkSflDefaultDraft(
  kind: "node" | "edge",
  item: MeaningNetworkNode | MeaningNetworkEdge,
): MeaningNetworkSflDraft {
  const canonical =
    kind === "node"
      ? meaningNetworkCanonicalNodeType((item as MeaningNetworkNode).node_type)
      : meaningNetworkCanonicalNodeType((item as MeaningNetworkEdge).edge_type);
  const attributes = kind === "node" ? ((item as MeaningNetworkNode).attributes || {}) : {};
  const hintedLayer = String(attributes.sfl_layer || attributes.sflLayer || "").toLowerCase();
  const sfl_layer: MeaningNetworkSflLayer =
    hintedLayer === "ideational" ||
    hintedLayer === "interpersonal" ||
    hintedLayer === "textual" ||
    hintedLayer === "virtues_and_vices"
      ? hintedLayer
      : canonical.includes("judgement") ||
          canonical.includes("judgment") ||
          canonical.includes("moral") ||
          canonical.includes("virtue") ||
          canonical.includes("vice")
        ? "virtues_and_vices"
        : canonical.includes("spoken") || canonical.includes("speaker") || canonical.includes("agent")
          ? "interpersonal"
          : canonical.includes("precedes") || canonical.includes("follows") || canonical.includes("scene")
            ? "textual"
          : "ideational";
  const defaultJudgementGroup = canonical.includes("reject") ||
    canonical.includes("dismiss") ||
    canonical.includes("contradict") ||
    canonical.includes("oppos") ||
    canonical.includes("delegitimiz")
    ? "alignment_negative"
    : canonical.includes("authority")
      ? "authority_positive"
      : canonical.includes("care") || canonical.includes("relation")
        ? "relational_positive"
        : "alignment_positive";
  const judgement_axis = String(
    attributes.judgement_axis ||
      attributes.judgment_axis ||
      attributes.moral_axis ||
      MEANING_NETWORK_SFL_JUDGEMENT[defaultJudgementGroup][0],
  );
  const virtue_family = String(attributes.virtue_family || "humanity");
  const virtue_axis = String(attributes.virtue_axis || "kindness");
  const moral_polarity: MeaningNetworkMoralPolarity = canonical.includes("vice")
    ? "vice"
    : canonical.includes("virtue")
      ? "virtue"
      : canonical.includes("contradict") || canonical.includes("harm")
        ? "ambivalent"
        : "not_moralized";
  const virtue_vice_value = String(
    attributes.virtue_vice_value ||
      attributes.virtue ||
      attributes.vice ||
      (moral_polarity === "vice"
        ? MEANING_NETWORK_SFL_VIRTUES[virtue_family]?.[virtue_axis]?.antithesis?.[0]
        : MEANING_NETWORK_SFL_VIRTUES[virtue_family]?.[virtue_axis]?.positive?.[0]) ||
      "kindness",
  );
  const sfl_category = String(
    attributes.sfl_category ||
      (sfl_layer === "textual" ? "sequence" : sfl_layer === "ideational" ? "situation" : judgement_axis),
  );
  const confirmation_relation = String(
    attributes.confirmation_relation ||
      (canonical.includes("reject") || canonical.includes("dismiss") || canonical.includes("oppos") ? "rejects" : "confirms"),
  );
  const applied_label = String(
    attributes.sfl_reading_label ||
      attributes.meaning_reading ||
      `${sfl_layer.replaceAll("_", " ")} / ${sfl_layer === "virtues_and_vices" ? virtue_vice_value : sfl_category}`,
  );
  return {
    sfl_layer,
    sfl_category,
    judgement_group: defaultJudgementGroup,
    judgement_axis,
    moral_polarity,
    virtue_family,
    virtue_axis,
    virtue_vice_value,
    confirmation_relation,
    applied_label,
  };
}

function meaningNetworkSflPlainLanguage(draft: MeaningNetworkSflDraft): string {
  const layer = draft.sfl_layer.replaceAll("_", " ");
  if (draft.sfl_layer === "virtues_and_vices") {
    const polarity = draft.moral_polarity === "vice" ? "antithesis" : "positive";
    return `${layer} reading: ${draft.virtue_family.replaceAll("_", " ")} / ${draft.virtue_axis.replaceAll("_", " ")} / ${polarity} / ${draft.virtue_vice_value.replaceAll("_", " ")}.`;
  }
  if (draft.sfl_layer === "interpersonal") {
    return `${layer} judgement: ${draft.confirmation_relation.replaceAll("_", " ")} through ${draft.judgement_group.replaceAll("_", " ")} / ${draft.judgement_axis.replaceAll("_", " ")}.`;
  }
  return `${layer} reading: ${draft.sfl_category.replaceAll("_", " ")}.`;
}

function meaningNetworkReadingLensForDraft(
  draft: MeaningNetworkSflDraft,
): MeaningNetworkReadingLens {
  if (draft.sfl_layer === "virtues_and_vices") {
    return "moral_virtue";
  }
  return `sfl_${draft.sfl_layer}` as MeaningNetworkReadingLens;
}

function meaningNetworkReadingLensLabel(lens: MeaningNetworkReadingLens): string {
  if (lens === "moral_virtue") {
    return "Moral / virtue";
  }
  return lens.replace("sfl_", "SFL: ").replaceAll("_", " ");
}

function meaningNetworkSflTaxonomyPath(draft: MeaningNetworkSflDraft): string {
  if (draft.sfl_layer === "virtues_and_vices") {
    return `virtues_and_vices.${draft.virtue_family}.${draft.virtue_axis}.${draft.moral_polarity === "vice" ? "antithesis" : "positive"}.${draft.virtue_vice_value}`;
  }
  if (draft.sfl_layer === "interpersonal") {
    return `sfl.interpersonal.judgement_categories.${draft.judgement_group}.${draft.judgement_axis}`;
  }
  return `sfl.${draft.sfl_layer}.${draft.sfl_category}`;
}

function meaningNetworkReadingId({
  kind,
  id,
  taxonomyPath,
}: {
  kind: "node" | "edge";
  id: string;
  taxonomyPath: string;
}): string {
  const target = String(id || "target").replace(/[^a-zA-Z0-9_.:-]+/g, "_");
  const taxonomy = String(taxonomyPath || "reading").replace(/[^a-zA-Z0-9_.:-]+/g, "_");
  return `${kind}:${target}:reading:${taxonomy}`;
}

function meaningNetworkReadingStatusForDecision(
  decision: MeaningNetworkReadingDecision | string,
): MeaningNetworkReadingStatus {
  if (decision === "confirmed") {
    return "confirmed";
  }
  if (decision === "canceled") {
    return "rejected";
  }
  if (decision === "deferred") {
    return "deferred";
  }
  return "candidate";
}

function buildMeaningNetworkInterpretiveReadingRecord({
  kind,
  id,
  draft,
  decision,
  refs,
  range,
  tracebackRefs,
  now,
}: {
  kind: "node" | "edge";
  id: string;
  draft: MeaningNetworkSflDraft;
  decision: MeaningNetworkReadingDecision | string;
  refs: MeaningNetworkEvidenceRef[];
  range: MeaningNetworkTimeRange | null;
  tracebackRefs: string[];
  now: string;
}): MeaningNetworkInterpretiveReadingRecord {
  const taxonomyPath = meaningNetworkSflTaxonomyPath(draft);
  const plainLanguageMeaning = meaningNetworkSflPlainLanguage(draft);
  const status = meaningNetworkReadingStatusForDecision(decision);
  const authorityLevel =
    status === "confirmed"
      ? "manual_confirmation"
      : status === "rejected"
        ? "manual_rejection"
        : "analyst_candidate";

  return {
    schema: "vaa1.meaning_network_interpretive_reading.v1",
    reading_id: meaningNetworkReadingId({ kind, id, taxonomyPath }),
    target_kind: kind,
    target_id: id,
    reading_lens: meaningNetworkReadingLensForDraft(draft),
    status,
    sfl_layer: draft.sfl_layer,
    sfl_category: draft.sfl_category,
    judgement_group: draft.judgement_group,
    judgement_axis: draft.judgement_axis,
    moral_polarity: draft.moral_polarity,
    virtue_family: draft.virtue_family,
    virtue_axis: draft.virtue_axis,
    virtue_vice_value: draft.virtue_vice_value,
    confirmation_relation: draft.confirmation_relation,
    taxonomy_path: taxonomyPath,
    applied_label: draft.applied_label || plainLanguageMeaning,
    plain_language_meaning: plainLanguageMeaning,
    source_verification_status: range ? "source_time_resolved" : "source_anchor_missing",
    source_range_source: range ? "evidence_ref" : undefined,
    source_anchors: range
      ? [
          {
            start_seconds: Number(range.start.toFixed(3)),
            end_seconds: Number(range.end.toFixed(3)),
            range_source: "evidence_ref",
            source_types: meaningNetworkSourceTypes(refs),
          },
        ]
      : [],
    evidence_refs: refs,
    source_traceback_refs: tracebackRefs,
    authority_level: authorityLevel,
    maturity_state:
      status === "confirmed"
        ? "analyst_confirmed_interpretive_reading"
        : status === "rejected"
          ? "analyst_rejected_interpretive_reading"
          : "analyst_candidate_interpretive_reading",
    user_correction_stands: true,
    propagation_required: status === "confirmed",
    partial_propagation_allowed: false,
    created_at: now,
    created_by: "analyst",
  };
}

function meaningNetworkReadingMaturityResult(decision: MeaningNetworkReadingDecision | string): string {
  if (decision === "confirmed") {
    return "analyst_confirmed_interpretive_reading";
  }
  if (decision === "canceled") {
    return "analyst_rejected_interpretive_reading";
  }
  if (decision === "deferred") {
    return "analyst_deferred_interpretive_reading";
  }
  return "analyst_candidate_interpretive_reading";
}

function meaningNetworkReadingSaveTitle(decision: MeaningNetworkReadingDecision | string): string {
  if (decision === "confirmed") {
    return "Interpretive reading confirmed";
  }
  if (decision === "canceled") {
    return "Interpretive reading rejected";
  }
  if (decision === "deferred") {
    return "Interpretive reading deferred";
  }
  return "Candidate reading added";
}

function isMeaningNetworkInterpretiveReadingRecord(
  value: unknown,
): value is MeaningNetworkInterpretiveReadingRecord {
  return Boolean(
    value &&
      typeof value === "object" &&
      (value as MeaningNetworkInterpretiveReadingRecord).schema ===
        "vaa1.meaning_network_interpretive_reading.v1" &&
      typeof (value as MeaningNetworkInterpretiveReadingRecord).reading_id === "string",
  );
}

function meaningNetworkCanonicalNodeType(nodeType: string): string {
  return String(nodeType || "node").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_");
}

function meaningNetworkAgentColor(node: MeaningNetworkNode): string {
  const palette = ["#22d3ee", "#a78bfa", "#fb7185", "#34d399", "#fbbf24", "#60a5fa", "#f472b6", "#2dd4bf"];
  const key = String(node.attributes?.profile_key || node.attributes?.narrative_agent_id || node.node_id || node.label);
  let hash = 0;
  for (let index = 0; index < key.length; index += 1) hash = ((hash << 5) - hash + key.charCodeAt(index)) | 0;
  return palette[Math.abs(hash) % palette.length];
}

function meaningNetworkNodeThumbnailUrl(node: MeaningNetworkNode, analysisId: string): string | null {
  if (!analysisId) return null;
  const canonicalType = meaningNetworkCanonicalNodeType(node.node_type);
  if (!["narrative_agent", "character", "identity", "speaker", "object"].includes(canonicalType)) return null;
  const ref = (node.evidence_refs || []).find((candidate) => Number.isFinite(Number(candidate.time_range?.start)));
  const start = Number(ref?.time_range?.start);
  if (!Number.isFinite(start)) return null;
  const raw = (ref as any)?.bbox || node.attributes?.bbox || node.attributes?.geometry;
  const x = Number(raw?.x ?? raw?.left ?? raw?.x1);
  const y = Number(raw?.y ?? raw?.top ?? raw?.y1);
  const width = Number(raw?.width ?? raw?.w);
  const height = Number(raw?.height ?? raw?.h);
  const x2 = Number(raw?.x2);
  const y2 = Number(raw?.y2);
  const normalized = Number.isFinite(x) && Number.isFinite(y)
    ? {
        x1: x,
        y1: y,
        x2: Number.isFinite(x2) ? x2 : x + (Number.isFinite(width) ? width : 0),
        y2: Number.isFinite(y2) ? y2 : y + (Number.isFinite(height) ? height : 0),
      }
    : undefined;
  return apiService.objectSourceCropUrl(analysisId, start, normalized);
}

function meaningNetworkLaneForNode(
  node: MeaningNetworkNode,
  lanes: MeaningNetworkLane[] = MEANING_NETWORK_DEFAULT_LANES,
): MeaningNetworkLane {
  const canonicalType = meaningNetworkCanonicalNodeType(node.node_type);
  const forcedAgentLane = ["narrative_agent", "character", "identity", "speaker"].includes(canonicalType) ||
    String(node.ui?.display_group || "") === "master_schema_narrative_agents";
  if (forcedAgentLane) {
    return lanes.find((lane) => lane.lane_id === "on_camera_agents") || MEANING_NETWORK_DEFAULT_LANES[1];
  }
  const sourceMetadata = node.attributes?.source_metadata as Record<string, any> | undefined;
  const forcedObjectLane = canonicalType === "object" ||
    String(node.ui?.display_group || "") === "master_schema_objects" ||
    String(node.attributes?.category || "").toLowerCase() === "object" ||
    String(sourceMetadata?.annotation_category || sourceMetadata?.manual_annotation?.category || "").toLowerCase() === "obj" ||
    (node.evidence_refs || []).some((ref) => /object(?:_detection)?/i.test(String(ref.source_type || "")));
  if (forcedObjectLane) {
    return lanes.find((lane) => lane.lane_id === "objects") || MEANING_NETWORK_DEFAULT_LANES[10];
  }
  return lanes.find((lane) =>
    lane.nodeTypes?.includes(canonicalType) ||
    (lane.presenceMode && node.attributes?.presence_mode === lane.presenceMode) ||
    node.attributes?.lane_id === lane.lane_id,
  ) || lanes[lanes.length - 1] || MEANING_NETWORK_DEFAULT_LANES[MEANING_NETWORK_DEFAULT_LANES.length - 1];
}

function meaningNetworkLaneIdForNodeType(nodeType: string): string {
  return meaningNetworkLaneForNode({ node_id: "", node_type: nodeType, label: "" }).lane_id;
}

function meaningNetworkPresenceModeForNodeType(nodeType: string): MeaningNetworkPresenceMode {
  const canonicalType = meaningNetworkCanonicalNodeType(nodeType);
  if (canonicalType === "off_camera_presence") return "off_camera";
  if (canonicalType === "music") return "music";
  if (canonicalType === "location") return "location";
  if (canonicalType === "prosody") return "prosody";
  return "on_camera";
}

function meaningNetworkNodeEnd(node: MeaningNetworkNode): number {
  return meaningNetworkEvidenceTimeRange(node.evidence_refs)?.end ?? meaningNetworkEvidenceStart(node.evidence_refs);
}

function meaningNetworkPresenceRange(
  node: MeaningNetworkNode,
  overrides?: Record<string, { start: number; end: number }>,
  fallbackRange?: { start: number; end: number } | null,
): { start: number; end: number; sourceTimed: boolean } {
  const override = overrides?.[node.node_id];
  if (override) {
    return {
      start: Math.min(override.start, override.end),
      end: Math.max(override.start, override.end),
      sourceTimed: true,
    };
  }
  const range = meaningNetworkEvidenceTimeRange(node.evidence_refs);
  const fallback = fallbackRange && meaningNetworkCanonicalNodeType(node.node_type) !== "scene" ? fallbackRange : null;
  const start = range?.start ?? fallback?.start ?? meaningNetworkEvidenceStart(node.evidence_refs);
  const end = Math.max(range?.end ?? fallback?.end ?? start, start + 0.35);
  return { start, end, sourceTimed: Boolean(range) };
}

function isNarrativeAgentMeaningNode(node: MeaningNetworkNode): boolean {
  return ["narrative_agent", "character", "identity", "speaker", "off_camera_presence"].includes(meaningNetworkCanonicalNodeType(node.node_type));
}

function meaningNetworkNodeOverlapsScene(node: MeaningNetworkNode, scene: MeaningSceneSegment): boolean {
  const range = meaningNetworkEvidenceTimeRange(node.evidence_refs);
  if (!range) return false;
  const start = range?.start ?? meaningNetworkEvidenceStart(node.evidence_refs);
  const end = range?.end ?? meaningNetworkNodeEnd(node);
  return Math.max(start, scene.start) <= Math.min(end, scene.end);
}

function contiguousMeaningSceneCoverage(
  scenes: MeaningSceneSegment[],
  sourceDuration: number,
): MeaningSceneSegment[] {
  const sourceTimed = scenes.filter(
    (scene) => Number.isFinite(Number(scene.start)) && Number.isFinite(Number(scene.end)),
  );
  const substantive = sourceTimed.filter((scene) => Number(scene.end) - Number(scene.start) > 0.001);
  const ordered = [...(substantive.length ? substantive : sourceTimed)]
    .sort((left, right) => left.start - right.start || left.end - right.end);
  if (!ordered.length) return [];
  const duration = Number.isFinite(sourceDuration) && sourceDuration > 0
    ? sourceDuration
    : Math.max(...ordered.map((scene) => scene.end));
  return ordered.map((scene, index) => {
    const start = index === 0 ? 0 : Math.max(0, scene.start);
    const nextStart = ordered[index + 1]?.start;
    const end = index < ordered.length - 1
      ? Math.max(start, Number(nextStart))
      : Math.max(start, duration);
    return {
      ...scene,
      governed_scene_index: scene.scene_index,
      scene_index: index + 1,
      start,
      end,
      duration: end - start,
      governed_start: scene.start,
      governed_end: scene.end,
    };
  });
}

function meaningNetworkShortLabel(label: string, maxLength = 26): string {
  const value = String(label || "node");
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}...` : value;
}

function meaningNetworkDisplayLabel(
  node: MeaningNetworkNode,
  projectedLabels: Record<string, string>,
): string {
  const governedSpeaker = String(node.attributes?.speaker_confirmation || node.attributes?.inferred_speaker || "").trim();
  const explicitlyResolved =
    node.attributes?.speaker_resolution_status === "resolved" &&
    node.attributes?.speaker_resolution_authority === "explicit_user_confirmation" &&
    !isUnknownAgentLabel(governedSpeaker);
  if (explicitlyResolved) return node.label;
  const projected = projectedLabels[node.node_id];
  return projected && !isUnknownAgentLabel(projected) ? projected : node.label;
}

function meaningNetworkNodeHoverText(node: MeaningNetworkNode, displayLabel?: string): string {
  const label = displayLabel || node.label;
  const kind = meaningNetworkNodeKindLabel(node.node_type);
  const time = meaningNetworkSourceTimeLabel(node.evidence_refs);
  const speaker = String(node.attributes?.speaker_confirmation || node.attributes?.speaker || node.attributes?.narrative_agent_label || "").trim();
  const authority = String(node.maturity?.authority || node.maturity?.level || "").trim();
  return [label, kind, speaker && `Narrative agent: ${speaker}`, time, node.description, authority && `Authority: ${authority}`]
    .filter(Boolean)
    .join("\n");
}

function meaningNetworkWaveformSamples(node: MeaningNetworkNode): number[] {
  const candidates = [node.attributes?.waveform_samples, node.attributes?.waveform, node.attributes?.amplitudes];
  const raw = candidates.find(Array.isArray) as unknown[] | undefined;
  if (!raw) return [];
  return raw.map(Number).filter(Number.isFinite).slice(0, 96).map((value) => Math.max(-1, Math.min(1, value)));
}

function meaningNetworkNodePriority(node: MeaningNetworkNode): number {
  const canonicalType = meaningNetworkCanonicalNodeType(node.node_type);
  if (canonicalType === "scene") return 0;
  if (isMatcherSomMeaningNode(node)) return 1;
  if (["narrative_agent", "character", "identity", "speaker"].includes(canonicalType)) return 1;
  if (canonicalType === "off_camera_presence") return 2;
  if (canonicalType === "object") return 3;
  if (canonicalType === "transcript") return 4;
  if (canonicalType === "prosody") return 5;
  return 6;
}

function isMatcherSomMeaningNode(node: MeaningNetworkNode): boolean {
  const canonicalType = meaningNetworkCanonicalNodeType(node.node_type);
  return (
    canonicalType === "matcher_anchor" ||
    canonicalType === "matcher_candidate" ||
    String(node.ui?.display_group || "") === "matcher_review" ||
    String(node.ui?.display_group || "") === "open_topology_som_matcher" ||
    Boolean(node.attributes?.matcher_review_projection) ||
    Boolean(node.attributes?.open_topology_som)
  );
}

function isMatcherSomMeaningEdge(edge: MeaningNetworkEdge): boolean {
  return (
    /matcher|som|traceable_similarity|constellational_match/i.test(edge.edge_type) ||
    Boolean((edge as any).attributes?.matcher_review_projection) ||
    Boolean((edge as any).attributes?.open_topology_som)
  );
}

function meaningNetworkMatcherTargetForNode(node: MeaningNetworkNode): string {
  const type = meaningNetworkCanonicalNodeType(node.node_type);
  if (["narrative_agent", "character", "identity", "speaker"].includes(type)) {
    return "character_continuity";
  }
  if (["transcript", "spoken_word", "prosody"].includes(type)) {
    return "speaker_voice_continuity";
  }
  if (["location", "scene", "setting"].includes(type)) {
    return "scene_setting";
  }
  if (type === "object") return "visual_pattern";
  return "named_entity";
}

function meaningNetworkMatcherCandidateLabel(candidate: EvidenceProliferationCandidate): string {
  return String(
    candidate.label ||
      candidate.master_object_projection?.current_label ||
      candidate.evidence_id ||
      candidate.candidate_id ||
      "Matcher candidate",
  );
}

function meaningNetworkMatcherCandidateConfidence(candidate: EvidenceProliferationCandidate): number {
  return Number(
    candidate.match_probability ??
      candidate.match_score ??
      candidate.master_object_projection?.confidence ??
      0,
  );
}

type MeaningNetworkMatcherCandidateRole =
  | "anchor_sample"
  | "identity_candidate"
  | "context_support"
  | "conflict";

function meaningNetworkMatcherCandidateRole(
  candidate: EvidenceProliferationCandidate,
): MeaningNetworkMatcherCandidateRole {
  if (
    candidate.candidate_role === "anchor_sample" ||
    candidate.candidate_role === "identity_candidate" ||
    candidate.candidate_role === "context_support" ||
    candidate.candidate_role === "conflict"
  ) {
    return candidate.candidate_role;
  }
  const compatibility = candidate.closest_match?.identity_compatibility;
  if (compatibility === "contextual_support") return "context_support";
  if (compatibility === "incompatible") return "conflict";
  if (
    compatibility === "direct_identity" &&
    candidate.source_verification_class === "known_verified_sample"
  ) {
    return "anchor_sample";
  }
  return "identity_candidate";
}

function meaningNetworkMatcherCandidateBasis(candidate: EvidenceProliferationCandidate): string[] {
  const components = candidate.closest_match?.components || {};
  const memory = meaningNetworkMatcherConstellationMemory(candidate);
  const activeComponents = Object.entries(components)
    .filter(([, value]) => Number(value || 0) > 0)
    .sort((left, right) => Number(right[1] || 0) - Number(left[1] || 0))
    .slice(0, 4)
    .map(([key]) => key.replaceAll("_", " "));
  if (memory.netSupport > 0) {
    activeComponents.unshift("mature constellation memory");
  }
  return activeComponents.length
    ? activeComponents
    : [candidate.source_panel, candidate.source_kind, candidate.probability_band]
        .filter(Boolean)
        .map((value) => String(value).replaceAll("_", " "));
}

function meaningNetworkMatcherConstellationMemory(candidate: EvidenceProliferationCandidate): {
  memory: Record<string, unknown> | null;
  netSupport: number;
  positiveAnchors: number;
  negativeAnchors: number;
  label: string;
} {
  const provenance = candidate.provenance || {};
  const memory = (
    candidate.constellation_memory ||
    candidate.closest_match?.constellation_memory ||
    (provenance.constellation_memory as Record<string, unknown> | undefined)
  ) as Record<string, unknown> | undefined;
  if (!memory) {
    return {
      memory: null,
      netSupport: 0,
      positiveAnchors: 0,
      negativeAnchors: 0,
      label: "",
    };
  }
  const netSupport = Number(memory.net_support || 0);
  return {
    memory,
    netSupport: Number.isFinite(netSupport) ? Math.max(-1, Math.min(1, netSupport)) : 0,
    positiveAnchors: Number(memory.positive_anchor_count || 0),
    negativeAnchors: Number(memory.negative_anchor_count || 0),
    label: String(memory.constellation_label || ""),
  };
}

function meaningNetworkMatcherCandidateBbox(
  candidate: EvidenceProliferationCandidate,
): { x: number; y: number; width: number; height: number } | null {
  const geometry = candidate.geometry || {};
  const source = (
    (geometry.bbox && typeof geometry.bbox === "object" ? geometry.bbox : null) ||
    (geometry.roi && typeof geometry.roi === "object" ? geometry.roi : null) ||
    geometry
  ) as Record<string, unknown>;
  const x = Number(source.x ?? source.left ?? source.x1);
  const y = Number(source.y ?? source.top ?? source.y1);
  const width = Number(
    source.width ??
      source.w ??
      (Number.isFinite(Number(source.x2)) && Number.isFinite(x)
        ? Number(source.x2) - x
        : NaN),
  );
  const height = Number(
    source.height ??
      source.h ??
      (Number.isFinite(Number(source.y2)) && Number.isFinite(y)
        ? Number(source.y2) - y
        : NaN),
  );
  if (![x, y, width, height].every(Number.isFinite)) return null;
  const normalized = Math.max(x, y, width, height) <= 1.5;
  if (!normalized) return null;
  return {
    x: Math.max(0, Math.min(1, x)),
    y: Math.max(0, Math.min(1, y)),
    width: Math.max(0.01, Math.min(1, width)),
    height: Math.max(0.01, Math.min(1, height)),
  };
}

type MeaningNetworkLensLayoutProfile = {
  label: string;
  description: string;
  laneOrder: string[];
  focusTypes: string[];
  cueTerms: string[];
  edgeTerms: string[];
  structuralColor: string;
  agencyColor: string;
};

function meaningNetworkLensLayoutProfile(lens: PlotLens): MeaningNetworkLensLayoutProfile {
  const profiles: Record<PlotLens, MeaningNetworkLensLayoutProfile> = {
    aristotle: {
      label: "Aristotle",
      description: "orders scenes through agent, action, situation, and causal evidence.",
      laneOrder: ["scene", "on_camera_agents", "spoken_word", "objects", "location", "evidence", "prosody", "matcher", "off_camera_presence", "music", "other"],
      focusTypes: ["scene", "narrative_agent", "character", "identity", "speaker", "object", "transcript", "spoken_word"],
      cueTerms: ["action", "actor", "agent", "cause", "causal", "choice", "situation", "foregrounded", "scene"],
      edgeTerms: ["causal", "supports", "acts", "agent", "object", "foregrounded", "co_occurs"],
      structuralColor: "#0f766e",
      agencyColor: "#5eead4",
    },
    freytag: {
      label: "Freytag",
      description: "foregrounds sequence, escalation, reversal, climax, and resolution pressure.",
      laneOrder: ["scene", "spoken_word", "on_camera_agents", "evidence", "prosody", "objects", "matcher", "location", "off_camera_presence", "music", "other"],
      focusTypes: ["scene", "transcript", "spoken_word", "prosody", "narrative_agent", "character", "matcher_candidate", "matcher_anchor"],
      cueTerms: ["exposition", "rising", "climax", "falling", "reversal", "turn", "abrupt", "tension", "conflict", "setup", "resolution"],
      edgeTerms: ["sequence", "precedes", "follows", "turn", "reversal", "abrupt", "escalation", "conflict", "transition"],
      structuralColor: "#7c3aed",
      agencyColor: "#c4b5fd",
    },
    campbell: {
      label: "Campbell",
      description: "pulls journey, threshold, guide, ordeal, transformation, and return evidence upward.",
      laneOrder: ["scene", "on_camera_agents", "location", "objects", "matcher", "spoken_word", "evidence", "off_camera_presence", "prosody", "music", "other"],
      focusTypes: ["scene", "narrative_agent", "character", "identity", "location", "object", "matcher_candidate", "matcher_anchor"],
      cueTerms: ["call", "threshold", "journey", "guide", "mentor", "ordeal", "return", "transformation", "crossing", "trial"],
      edgeTerms: ["threshold", "journey", "guide", "mentor", "transform", "return", "trial", "continuity"],
      structuralColor: "#0369a1",
      agencyColor: "#7dd3fc",
    },
    frye: {
      label: "Frye",
      description: "emphasizes mode, archetype, setting, symbolic object, and tonal field.",
      laneOrder: ["scene", "location", "music", "on_camera_agents", "objects", "evidence", "spoken_word", "prosody", "matcher", "off_camera_presence", "other"],
      focusTypes: ["scene", "location", "music", "object", "narrative_agent", "character", "evidence_fragment"],
      cueTerms: ["archetype", "mode", "symbolic", "romance", "tragedy", "comedy", "irony", "season", "mythic", "setting"],
      edgeTerms: ["archetype", "symbolic", "mode", "season", "setting", "motif", "co_occurs"],
      structuralColor: "#15803d",
      agencyColor: "#86efac",
    },
    booker: {
      label: "Booker",
      description: "prioritizes plot type, conflict shape, quest, threat, overcoming, and return.",
      laneOrder: ["scene", "on_camera_agents", "objects", "spoken_word", "prosody", "evidence", "matcher", "location", "off_camera_presence", "music", "other"],
      focusTypes: ["scene", "narrative_agent", "character", "identity", "object", "transcript", "spoken_word", "matcher_candidate"],
      cueTerms: ["quest", "voyage", "return", "overcoming", "monster", "rebirth", "comedy", "tragedy", "conflict", "threat"],
      edgeTerms: ["conflict", "quest", "overcoming", "threat", "return", "opposes", "protects", "supports"],
      structuralColor: "#b45309",
      agencyColor: "#fbbf24",
    },
    boje: {
      label: "Boje",
      description: "surfaces fragmented, polyphonic, counter-story, future-bet, and matcher evidence.",
      laneOrder: ["spoken_word", "evidence", "matcher", "on_camera_agents", "scene", "prosody", "objects", "location", "off_camera_presence", "music", "other"],
      focusTypes: ["transcript", "spoken_word", "evidence_fragment", "manual_annotation", "matcher_candidate", "matcher_anchor", "narrative_agent", "character"],
      cueTerms: ["antenarrative", "fragment", "future", "bet", "counter", "polyphonic", "voice", "storyline", "trace", "candidate"],
      edgeTerms: ["counter", "polyphonic", "fragment", "constellational_match", "traceable_similarity", "matcher", "som"],
      structuralColor: "#be123c",
      agencyColor: "#fda4af",
    },
    burke: {
      label: "Burke",
      description: "reads motive through the Pentad: act, scene, agent, agency, and purpose.",
      laneOrder: ["scene", "on_camera_agents", "action_event", "location", "objects", "spoken_word", "prosody", "evidence", "off_camera_presence", "music", "other"],
      focusTypes: ["scene", "narrative_agent", "character", "action", "location", "object", "transcript", "spoken_word"],
      cueTerms: ["act", "scene", "agent", "agency", "purpose", "motive", "ratio", "dramatism", "guilt"],
      edgeTerms: ["acts", "agency", "purpose", "motive", "scene", "agent", "supports", "opposes"],
      structuralColor: "#a21caf",
      agencyColor: "#f0abfc",
    },
  };
  return profiles[lens] || profiles.freytag;
}

function theorySceneProjection(
  lens: PlotLens,
  sceneIndex: number,
  sceneCount: number,
): { phase: string; description: string; authority: "framework_projection" } {
  const position = (sceneIndex + 0.5) / Math.max(sceneCount, 1);
  const phaseAt = (phases: string[]) => phases[Math.min(phases.length - 1, Math.floor(position * phases.length))];
  if (lens === "freytag") {
    const phase = phaseAt(["Exposition", "Rising action", "Climax / reversal pressure", "Falling action", "Denouement / resolution"]);
    const descriptions: Record<string, string> = {
      Exposition: "Foregrounds sequence.",
      "Rising action": "Escalates action.",
      "Climax / reversal pressure": "Climax or reversal.",
      "Falling action": "Shows consequences.",
      "Denouement / resolution": "Moves toward resolution.",
    };
    return { phase, description: descriptions[phase], authority: "framework_projection" };
  }
  if (lens === "aristotle") {
    const phase = phaseAt(["Beginning", "Middle", "End"]);
    const descriptions: Record<string, string> = { Beginning: "Begins action.", Middle: "Develops action.", End: "Completes action." };
    return { phase, description: descriptions[phase], authority: "framework_projection" };
  }
  if (lens === "booker") {
    const phase = phaseAt(["Anticipation", "Dream", "Frustration", "Nightmare", "Resolution"]);
    const descriptions: Record<string, string> = {
      Anticipation: "Anticipates the quest.",
      Dream: "Enters the dream stage.",
      Frustration: "Meets frustration.",
      Nightmare: "Enters the nightmare stage.",
      Resolution: "Reaches resolution.",
    };
    return { phase, description: descriptions[phase], authority: "framework_projection" };
  }
  if (lens === "frye") {
    const phase = phaseAt(["Comic mythos", "Romantic mythos", "Tragic mythos", "Ironic mythos"]);
    return { phase, description: `${phase}.`, authority: "framework_projection" };
  }
  if (lens === "boje") {
    const phase = phaseAt(["Before", "Bets", "Becoming", "Beneath", "Between"]);
    return { phase, description: `${phase}.`, authority: "framework_projection" };
  }
  if (lens === "burke") {
    const phase = phaseAt(["Act", "Scene", "Agent", "Agency", "Purpose", "Pentadic ratios"]);
    return { phase, description: `${phase}.`, authority: "framework_projection" };
  }
  return { phase: "Hero trajectory", description: "Hero trajectory.", authority: "framework_projection" };
}

function sceneIndicatorSentence(value: unknown): string {
  const text = String(value || "").replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "");
  return text ? `${text}.` : "";
}

function analystFacingSceneConstellationFacts(
  scene: MeaningSceneSegment,
  nodes: MeaningNetworkNode[],
  profiles: NarrativeAgentProfile[],
): string[] {
  const governed = nodes.filter((node) =>
    meaningNetworkNodeOverlapsScene(node, scene) &&
    ["analyst_confirmed", "analyst_confirmed_source_evidence", "governed_evidence_link"].includes(String(node.maturity?.level || "")),
  );
  const generic = /^(scene|shot|speech|person|people|male|female|unknown|concept|annotation|object|vehicle|car)$/i;
  const exactFacts = governed
    .filter((node) => ["action", "interaction", "event", "body_movement", "visual_form", "mise_en_scene"].includes(meaningNetworkCanonicalNodeType(node.node_type)))
    .map((node) => String(node.label || "").trim())
    .filter((label) => label && !generic.test(label) && !/people (?:on screen|visible)|linked transcript|object cues/i.test(label));
  const preferredFact = exactFacts.find((label) => /\bchase\b/i.test(label)) || exactFacts[0];
  const timedAgentLabels = governed.filter(isNarrativeAgentMeaningNode).map((node) => String(node.label || "")).filter(Boolean);
  const objectLabels = [...new Set(
    governed
      .filter((node) => meaningNetworkCanonicalNodeType(node.node_type) === "object")
      .map((node) => String(node.label || "").trim())
      .filter((label) => label && !generic.test(label)),
  )].slice(0, 3);
  const distinctAgents = [...new Set(timedAgentLabels)].slice(0, 3);
  const protagonist = profiles.find((profile) => {
    const roles = [...(profile.source_metadata?.role_labels || []), profile.source_metadata?.role_description].join(" ");
    return /\b(protagonist|hero|lead)\b/i.test(roles) && timedAgentLabels.some((label) => profileMatchesParticipant(profile, label));
  });
  const miniStory = preferredFact && distinctAgents.length + objectLabels.length >= 2
    ? `${sceneIndicatorSentence(preferredFact).replace(/\.$/, "")} with ${[...distinctAgents, ...objectLabels].join(", ")}.`
    : "";
  return [
    miniStory || (preferredFact ? sceneIndicatorSentence(preferredFact) : ""),
    protagonist?.narrative_agent_name ? `Establishing protagonist ${String(protagonist.narrative_agent_name).trim()}.` : "",
  ].filter(Boolean);
}

function meaningNetworkSearchableText(value: unknown): string {
  if (!value) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value).toLowerCase();
  }
  if (Array.isArray(value)) {
    return value.map(meaningNetworkSearchableText).join(" ");
  }
  if (typeof value === "object") {
    return Object.values(value as Record<string, unknown>).map(meaningNetworkSearchableText).join(" ");
  }
  return "";
}

function meaningNetworkTermHits(text: string, terms: string[]): number {
  if (!text) return 0;
  return terms.reduce((count, term) => count + (text.includes(term) ? 1 : 0), 0);
}

function meaningNetworkLensNodeScore(
  node: MeaningNetworkNode,
  lens: PlotLens,
  profile = meaningNetworkLensLayoutProfile(lens),
): number {
  const canonicalType = meaningNetworkCanonicalNodeType(node.node_type);
  const text = meaningNetworkSearchableText([
    node.node_type,
    node.label,
    node.description,
    node.attributes,
    node.maturity,
    node.ui?.display_group,
  ]);
  let score = meaningNetworkNodePriority(node) * 100;
  if (profile.focusTypes.includes(canonicalType)) score -= 42;
  if (isMatcherSomMeaningNode(node) && profile.focusTypes.some((type) => type.startsWith("matcher"))) score -= 28;
  score -= Math.min(36, meaningNetworkTermHits(text, profile.cueTerms) * 9);
  const confidence = Number(node.maturity?.confidence ?? node.attributes?.confidence ?? 0);
  if (Number.isFinite(confidence) && confidence > 0) score -= Math.min(18, confidence * 18);
  const maturityText = String(node.maturity?.level || node.maturity?.authority || "").toLowerCase();
  if (/manual_correct/.test(maturityText)) score -= 110;
  else if (/analyst_confirm|manual|narrative_agent_registry/.test(maturityText)) score -= 96;
  else if (/mature|resolved/.test(maturityText)) score -= 72;
  if (meaningNetworkCanonicalNodeType(node.node_type) === "scene") score -= 6;
  return score;
}

function meaningNetworkLensEdgeScore(
  edge: MeaningNetworkEdge,
  lens: PlotLens,
  profile = meaningNetworkLensLayoutProfile(lens),
): number {
  const text = meaningNetworkSearchableText([
    edge.edge_type,
    edge.maturity,
    edge.evidence_refs,
    edge.ui,
    (edge as any).attributes,
  ]);
  let score = 100;
  score -= Math.min(50, meaningNetworkTermHits(text, profile.edgeTerms) * 10);
  if (isMatcherSomMeaningEdge(edge) && profile.edgeTerms.some((term) => /matcher|som|constellation|similarity/.test(term))) {
    score -= 22;
  }
  const weight = Number(edge.weight ?? edge.maturity?.confidence ?? 0);
  if (Number.isFinite(weight) && weight > 0) score -= Math.min(20, weight * 20);
  const maturityText = String(edge.maturity?.level || edge.maturity?.authority || "").toLowerCase();
  if (/confirm|manual|mature|resolved/.test(maturityText)) score -= 14;
  return score;
}

function meaningNetworkGraphLayout(
  nodes: MeaningNetworkNode[],
  edges: MeaningNetworkEdge[],
  lanes: MeaningNetworkLane[] = MEANING_NETWORK_DEFAULT_LANES,
  presenceOverrides: Record<string, { start: number; end: number }> = {},
  fallbackUntimedRange: MeaningNetworkTimeRange | null = null,
  timelineDomain: MeaningNetworkTimeRange | null = null,
  sceneSegments: MeaningSceneSegment[] = [],
  lens: PlotLens = "freytag",
) {
  const lensProfile = meaningNetworkLensLayoutProfile(lens);
  const laneById = new Map(lanes.map((lane) => [lane.lane_id, lane]));
  const orderedLanes = [
    ...lensProfile.laneOrder.map((laneId) => laneById.get(laneId)).filter((lane): lane is MeaningNetworkLane => Boolean(lane)),
    ...lanes.filter((lane) => !lensProfile.laneOrder.includes(lane.lane_id)),
  ];
  const laneNodes = orderedLanes.map((lane) => ({
    lane,
    nodes: nodes.filter((node) => meaningNetworkLaneForNode(node, orderedLanes).lane_id === lane.lane_id),
  }));
  const packedLaneNodes = laneNodes.filter((entry) => entry.nodes.length > 0 || entry.lane.lane_id === "scene");
  const visibleNodes = packedLaneNodes.flatMap((entry) => {
    const baseLaneLimit =
      entry.lane.lane_id === "scene"
        ? 24
        : entry.lane.lane_id === "matcher"
          ? 72
        : entry.lane.lane_id === "on_camera_agents"
          ? 48
          : entry.lane.lane_id === "spoken_word"
            ? 42
            : 28;
    const laneLimit = lensProfile.laneOrder.slice(0, 4).includes(entry.lane.lane_id)
      ? Math.min(96, baseLaneLimit + 18)
      : baseLaneLimit;
    const orderedLaneNodes = [...entry.nodes]
      .sort((left, right) => {
        const priority = meaningNetworkLensNodeScore(left, lens, lensProfile) - meaningNetworkLensNodeScore(right, lens, lensProfile);
        if (priority !== 0) return priority;
        const leftStart = meaningNetworkPresenceRange(left, presenceOverrides, fallbackUntimedRange).start;
        const rightStart = meaningNetworkPresenceRange(right, presenceOverrides, fallbackUntimedRange).start;
        if (leftStart !== rightStart) return leftStart - rightStart;
        return left.label.localeCompare(right.label);
      });
    // Governed analyst evidence must never disappear behind a visual-density cap.
    // Keep every confirmed/mature row and use the cap only for machine candidates.
    const governed = orderedLaneNodes.filter((node) =>
      ["analyst_confirmed", "manual_correction", "mature", "resolved"].some((marker) =>
        `${node.maturity?.level || ""} ${node.maturity?.authority || ""}`.toLowerCase().includes(marker),
      ),
    );
    const governedIds = new Set(governed.map((node) => node.node_id));
    const candidates = orderedLaneNodes.filter((node) => !governedIds.has(node.node_id));
    return [...governed, ...candidates.slice(0, Math.max(0, laneLimit - governed.length))];
  });
  const width = Math.max(1200, visibleNodes.length * 72);
  const ordered = packedLaneNodes.flatMap((entry) => entry.nodes)
    .filter((node) => visibleNodes.includes(node));
  const positions = new Map<string, { x: number; y: number }>();
  const domainStart = Number.isFinite(Number(timelineDomain?.start)) ? Number(timelineDomain?.start) : 0;
  const domainEnd = Number.isFinite(Number(timelineDomain?.end)) ? Number(timelineDomain?.end) : 1;
  const temporalStart = Math.min(domainStart, ...ordered.map((node) => meaningNetworkPresenceRange(node, presenceOverrides, fallbackUntimedRange).start));
  const temporalEnd = Math.max(domainEnd, ...ordered.map((node) => meaningNetworkPresenceRange(node, presenceOverrides, fallbackUntimedRange).end));
  const temporalSpan = Math.max(1, temporalEnd - temporalStart);
  const xForNode = (node: MeaningNetworkNode, fallbackIndex: number, fallbackCount: number) => {
    const start = meaningNetworkEvidenceStart(node.evidence_refs);
    if (Number.isFinite(start) && start > 0) {
      return 80 + ((start - temporalStart) / temporalSpan) * (width - 160);
    }
    const gap = width / Math.max(fallbackCount + 1, 2);
    return gap * (fallbackIndex + 1);
  };
  const sceneNodes = nodes.filter((node) => meaningNetworkCanonicalNodeType(node.node_type) === "scene");
  const sceneNodeByKey = new Map(
    sceneNodes.map((node, index) => [
      String(node.attributes?.scene_key || node.attributes?.scene_index || index + 1),
      node,
    ]),
  );
  const sourceSceneBands = sceneSegments.length > 0
    ? sceneSegments
        .filter((scene) => Number.isFinite(Number(scene.start)) || Number.isFinite(Number(scene.end)))
        .map((scene, index) => {
          const sceneKey = meaningNetworkSceneKey(scene, index);
          return sceneNodeByKey.get(sceneKey) || sceneSegmentToMeaningNode(scene, index);
        })
    : sceneNodes.filter((node) => ordered.includes(node));
  const sceneBands = sourceSceneBands
    .map((node, index) => {
      const directScene = sceneSegments[index];
      const directStart = Number(directScene?.start);
      const directEnd = Number(directScene?.end ?? directScene?.start);
      const start = Number.isFinite(directStart) ? directStart : meaningNetworkEvidenceStart(node.evidence_refs);
      const end = Math.max(
        Number.isFinite(directEnd) ? directEnd : meaningNetworkNodeEnd(node),
        start + 0.2,
      );
      const x1 = 80 + ((start - temporalStart) / temporalSpan) * (width - 160);
      const x2 = 80 + ((end - temporalStart) / temporalSpan) * (width - 160);
      const sceneText = meaningNetworkSearchableText([node.label, node.description, node.attributes]);
      const cueHits = meaningNetworkTermHits(sceneText, lensProfile.cueTerms);
      const overlappingAgency = ordered.filter((candidate) => {
        if (meaningNetworkCanonicalNodeType(candidate.node_type) === "scene") return false;
        const range = meaningNetworkPresenceRange(candidate, presenceOverrides, fallbackUntimedRange);
        if (range.end < start || range.start > end) return false;
        return meaningNetworkLensNodeScore(candidate, lens, lensProfile) < 88;
      }).length;
      const agency = cueHits + overlappingAgency;
      return {
        node,
        x: Math.round(Math.min(x1, x2)),
        y: 18 + (index % 2) * 8,
        width: Math.max(44, Math.round(Math.abs(x2 - x1))),
        height: 76,
        color: agency > 0 ? lensProfile.agencyColor : lensProfile.structuralColor,
        agency: Math.min(1, agency / 5),
      };
    });
  const laneBands = packedLaneNodes.map((entry, index) => ({
    lane: entry.lane,
    y: 38 + index * 84,
    height: index === 0 ? 74 : 66,
  }));
  // Header bands and node positions must use the same packed lane sequence.
  // Using the unfiltered lane list here shifts every later bar upward whenever
  // an earlier lane is empty, making populated Prosody/Object rows look blank.
  packedLaneNodes.forEach((row, rowIndex) => {
    const visible = row.nodes.filter((node) => ordered.includes(node));
    const yBase = laneBands[rowIndex]?.y ?? 55 + rowIndex * 84;
    const laneGap = row.lane.lane_id === "scene" ? 0 : 28;
    visible.forEach((node, index) => {
      const lane = laneGap ? index % 2 : 0;
      positions.set(node.node_id, {
        x: Math.round(xForNode(node, index, visible.length)),
        y: yBase + 22 + lane * laneGap,
      });
    });
  });
  const nodeBars: MeaningNetworkPresenceBar[] = ordered
    .filter((node) => meaningNetworkCanonicalNodeType(node.node_type) !== "scene")
    .flatMap((node) => {
      const point = positions.get(node.node_id);
      if (!point) return [];
      const range = meaningNetworkPresenceRange(node, presenceOverrides, fallbackUntimedRange);
      const { start, end } = range;
      const x1 = 80 + ((start - temporalStart) / temporalSpan) * (width - 160);
      const x2 = 80 + ((end - temporalStart) / temporalSpan) * (width - 160);
      const barWidth = Math.max(30, Math.round(Math.abs(x2 - x1)));
      return [{
        node,
        x: Math.round(Math.min(x1, x2)),
        y: point.y - 9,
        width: barWidth,
        height: 18,
        start,
        end,
        sourceTimed: range.sourceTimed,
      }];
    });
  const maxY = Math.max(580, ...[...positions.values()].map((point) => point.y + 82));
  const height = maxY;
  const visibleEdges = edges.filter(
    (edge) => positions.has(edge.source_node_id) && positions.has(edge.target_node_id),
  )
    .sort((left, right) => meaningNetworkLensEdgeScore(left, lens, lensProfile) - meaningNetworkLensEdgeScore(right, lens, lensProfile))
    .slice(0, 260);
  return { width, height, nodes: ordered, edges: visibleEdges, positions, sceneBands, nodeBars, laneBands, temporalStart, temporalEnd, lensProfile };
}

function backendLensIdForPlotLens(lens: PlotLens): string {
  const mapping: Record<PlotLens, string> = {
    aristotle: "aristotelian",
    freytag: "freytagian",
    campbell: "campbellian",
    frye: "fryean",
    booker: "bookerian",
    boje: "bojean_antenarrative",
    burke: "burkean_dramatistic",
  };
  return mapping[lens];
}

function supportScore(instruction: SecondOrderLabelInstruction): number {
  return instruction.open_scores?.weighted_support_score ?? 0;
}

function supportBand(score: number): "weak" | "tentative" | "moderate" | "strong" {
  if (score >= 0.75) return "strong";
  if (score >= 0.62) return "moderate";
  if (score >= 0.45) return "tentative";
  return "weak";
}

function supportLabel(instruction: SecondOrderLabelInstruction): string {
  const score = supportScore(instruction);
  const band = supportBand(score);
  return `${band} support`;
}

function instructionLabel(instruction: SecondOrderLabelInstruction): string {
  return `${instruction.target_label_family} / ${instruction.candidate_label}`;
}

function sourceRefSummary(instruction: SecondOrderLabelInstruction): string {
  const refs = instruction.source_evidence_refs || [];
  if (refs.length === 0) {
    return "source traceback";
  }
  const first = refs[0];
  const firstLabel = first.evidence_id || first.evidence_kind || "source";
  return refs.length === 1 ? String(firstLabel) : `${firstLabel} +${refs.length - 1}`;
}

function plotLensTerms(instruction: SecondOrderLabelInstruction, lens: PlotLens): string[] {
  const payload = (instruction.source_feature_payload || {}) as Record<string, any>;
  const lenses = (payload.alternative_plot_lenses || {}) as Record<string, unknown>;
  const terms = lenses[lens];
  if (Array.isArray(terms) && terms.length > 0) {
    return terms.map(String);
  }
  if (lens === "burke") {
    return [payload.burke_act, payload.burke_scene, payload.burke_agent, payload.burke_agency, payload.burke_purpose]
      .filter(Boolean)
      .map(String);
  }
  if (lens === "boje") {
    const bojeTerms = [
      payload.antenarrative,
      payload.story_fragment,
      payload.future_bet,
      payload.polyphonic_voice,
      payload.institutional_storyline,
      payload.counter_storyline,
    ].filter(Boolean);
    if (bojeTerms.length > 0) {
      return bojeTerms.map(String);
    }
    const fallbackText = [
      instruction.target_label_family,
      instruction.candidate_label,
      instruction.status,
      (instruction as any).interpretive_note,
      (instruction as any).evidence_summary,
      ...(instruction.participants_involved || []),
      ...Object.values(payload).flatMap((value) =>
        Array.isArray(value) ? value.map(String) : [String(value ?? "")],
      ),
    ]
      .join(" ")
      .toLowerCase();
    const bojeFallbackTerms = [
      "candidate",
      "fragment",
      "counter",
      "conflict",
      "polyphonic",
      "future",
      "bet",
      "hesitation",
      "abrupt",
      "word repetition",
      "power balance",
      "foregrounded",
      "scene",
      "situation",
      "interaction",
    ].filter((term) => fallbackText.includes(term));
    if (bojeFallbackTerms.length > 0) {
      return bojeFallbackTerms.slice(0, 4);
    }
    if (PLOT_FAMILIES.has(instruction.target_label_family) || CHARACTER_FAMILIES.has(instruction.target_label_family)) {
      return [instruction.candidate_label];
    }
  }
  if (lens === "freytag" && (PLOT_FAMILIES.has(instruction.target_label_family) || CHARACTER_FAMILIES.has(instruction.target_label_family))) {
    return [instruction.candidate_label];
  }
  return [];
}

function archetypeSignalText(instruction: SecondOrderLabelInstruction): string {
  const payload = (instruction.source_feature_payload || {}) as Record<string, unknown>;
  return [
    instruction.target_label_family,
    instruction.candidate_label,
    instruction.status,
    ...(instruction.participants_involved || []),
    ...Object.values(payload).flatMap((value) =>
      Array.isArray(value) ? value.map(String) : [String(value ?? "")],
    ),
  ]
    .join(" ")
    .toLowerCase();
}

function archetypeScore(
  instructions: SecondOrderLabelInstruction[],
  lens: DramaticArchetypeLens,
): number {
  const cues = DRAMATIC_ARCHETYPE_LENSES.find((entry) => entry.id === lens)?.signalKeywords || [];
  return instructions.reduce((score, instruction) => {
    const signalText = archetypeSignalText(instruction);
    const cueScore = cues.filter((cue) => signalText.includes(cue)).length;
    return score + cueScore * supportScore(instruction);
  }, 0);
}

function archetypeMatches(
  instructions: SecondOrderLabelInstruction[],
  lens: DramaticArchetypeLens,
): SecondOrderLabelInstruction[] {
  const cues = DRAMATIC_ARCHETYPE_LENSES.find((entry) => entry.id === lens)?.signalKeywords || [];
  return instructions.filter((instruction) => {
    const signalText = archetypeSignalText(instruction);
    return cues.some((cue) => signalText.includes(cue));
  });
}

function matchedArchetypeCues(
  instructions: SecondOrderLabelInstruction[],
  lens: DramaticArchetypeLens,
): string[] {
  const cues = DRAMATIC_ARCHETYPE_LENSES.find((entry) => entry.id === lens)?.signalKeywords || [];
  const signalText = instructions.map(archetypeSignalText).join(" ");
  return cues.filter((cue) => signalText.includes(cue)).slice(0, 4);
}

function narrativeAgentLensMatrixSummary(lens: (typeof DRAMATIC_ARCHETYPE_LENSES)[number]): string {
  const scales = lens.agencyScale.map((scale) => NARRATIVE_AGENT_AGENCY_SCALE_LABELS[scale]).join(", ");
  const dimensions = lens.evidenceDimensions.map((dimension) => NARRATIVE_AGENT_EVIDENCE_DIMENSION_LABELS[dimension]).join(", ");
  const povs = lens.povLayers.map((pov) => NARRATIVE_AGENT_POV_LAYER_LABELS[pov]).join(", ");
  return `${lens.tradition} reads ${scales}; emphasizes ${dimensions}; compares ${povs}.`;
}

function narrativeAgentDossierRows(rows: CharacterSceneGovernanceRow[]) {
  return rows
    .map((row) => {
      const surfacedScenes = row.scenes.filter((scene) => scene.surfaced || scene.staged);
      const manual = row.scenes.reduce((count, scene) => count + scene.manualAnnotations.length, 0);
      const transcript = row.scenes.reduce((count, scene) => count + scene.lines.length, 0);
      const audio = row.scenes.reduce((count, scene) => count + scene.audioProsody.length, 0);
      const samples = row.scenes.reduce((count, scene) => count + scene.sourceSamples.length, 0);
      const persistence = row.scenes.reduce((count, scene) => count + scene.persistenceSignals.length, 0);
      const sceneClaims = row.scenes.reduce((count, scene) => count + scene.sceneInstructions.length, 0);
      return {
        ...row,
        surfacedScenes: surfacedScenes.length,
        manual,
        transcript,
        audio,
        samples,
        persistence,
        sceneClaims,
        evidenceTotal: manual + transcript + audio + samples + persistence + sceneClaims,
      };
    })
    .filter((row) => row.evidenceTotal > 0 || row.surfacedScenes > 0)
    .sort((left, right) => right.evidenceTotal - left.evidenceTotal || left.label.localeCompare(right.label))
    .slice(0, 4);
}

function groupByParticipant(instructions: SecondOrderLabelInstruction[]) {
  const groups = new Map<string, SecondOrderLabelInstruction[]>();
  for (const instruction of instructions) {
    const participants = instruction.participants_involved?.length
      ? instruction.participants_involved
      : ["unknown participant"];
    for (const participant of participants) {
      const key = String(participant || "unknown participant");
      groups.set(key, [...(groups.get(key) || []), instruction]);
    }
  }
  return [...groups.entries()].sort((left, right) => left[0].localeCompare(right[0]));
}

function normalizeAgentKey(value: unknown): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[()[\]{}:;,.]/g, " ")
    .replace(/\s+/g, " ");
}

function isUnknownAgentLabel(value: unknown): boolean {
  const key = normalizeAgentKey(value);
  return (
    !key ||
    key === "unknown" ||
    key === "unknown speaker" ||
    key === "unknown participant" ||
    /^unknown\b/.test(key) ||
    /^speaker\s*\d+$/.test(key)
  );
}

function narrativeAgentProfileAliases(profile: NarrativeAgentProfile): string[] {
  return [
    profile.narrative_agent_name,
    ...(profile.aliases || []),
    profile.attached_performer_metadata?.actor_name,
    ...(profile.source_metadata?.role_labels || []),
  ]
    .map(normalizeAgentKey)
    .filter(Boolean);
}

function profileMatchesParticipant(profile: NarrativeAgentProfile, participant: string): boolean {
  const participantKey = normalizeAgentKey(participant);
  if (!participantKey) return false;
  return narrativeAgentProfileAliases(profile).some(
    (alias) =>
      alias === participantKey ||
      participantKey.includes(alias) ||
      alias.includes(participantKey),
  );
}

function formatNarrativeAgentProfileBrief(profile: NarrativeAgentProfile): string {
  const name = String(profile.narrative_agent_name || "").trim();
  const performer = String(profile.attached_performer_metadata?.actor_name || "").trim();
  const labels = (profile.source_metadata?.role_labels || []).filter(Boolean).slice(0, 3).join(", ");
  const head = performer ? `${name || "Narrative agent"} (${performer})` : name || "Narrative agent";
  return [head, labels].filter(Boolean).join(" / ");
}

function formatAgentGovernanceLabel(row: CharacterSceneGovernanceRow): string {
  return row.profile ? formatNarrativeAgentProfileBrief(row.profile) : row.label;
}

function narrativeAgentProfileKey(profile: NarrativeAgentProfile, index = 0): string {
  return String(
    profile.profile_id ||
      profile.narrative_agent_name ||
      profile.attached_performer_metadata?.actor_name ||
      `profile-${index}`,
  );
}

function parseRoleLineToProfile(roleLine: string, index: number): NarrativeAgentProfile | null {
  const raw = String(roleLine || "").trim();
  if (!raw) return null;
  const [head, ...descriptionParts] = raw.split(":");
  const description = descriptionParts.join(":").trim();
  const performerMatch = head.match(/^(.*?)\s*\((.*?)\)\s*$/);
  const name = (performerMatch?.[1] || head).trim();
  const performer = (performerMatch?.[2] || "").trim();
  if (isUnknownAgentLabel(name)) return null;
  return {
    profile_id: `metadata-role:${normalizeAgentKey(name) || index}`,
    profile_type: "narrative_agent_profile",
    narrative_agent_name: name,
    aliases: [],
    attached_performer_metadata: performer
      ? { actor_name: performer, boundary: "attached metadata, not a natural-person profile" }
      : undefined,
    source_metadata: {
      role_labels: [],
      role_description: description,
      source_preference: "source_media_metadata.user_annotations.character_roles",
    },
    evidence_slots: {
      scene_links: [],
      meaning_plot_refs: [],
    },
  } as NarrativeAgentProfile;
}

function sourceMetadataNarrativeAgentProfiles(
  metadata: SourceMediaMetadata | undefined,
): NarrativeAgentProfile[] {
  const annotations = metadata?.user_annotations;
  if (!annotations) return [];
  const profiles = (annotations.narrative_agent_profiles || []).filter(
    (profile) =>
      !(
        isUnknownAgentLabel(profile.narrative_agent_name) &&
        isUnknownAgentLabel(profile.attached_performer_metadata?.actor_name)
      ),
  );

  const knownPersons = (annotations.persons || [])
    .map((value) => String(value || "").trim())
    .filter((value) => !isUnknownAgentLabel(value));
  for (const [index, name] of knownPersons.entries()) {
    profiles.push({
      profile_id: `metadata-person:${normalizeAgentKey(name) || index}`,
      profile_type: "narrative_agent_profile",
      narrative_agent_name: name,
      aliases: [],
      source_metadata: {
        role_labels: [name],
        source_preference: "source_media_metadata.user_annotations.persons",
      },
      evidence_slots: { scene_links: [], meaning_plot_refs: [] },
    } as NarrativeAgentProfile);
  }

  for (const [index, definition] of (annotations.character_definitions || []).entries()) {
    const name = String(definition.character_name || "").trim();
    if (isUnknownAgentLabel(name)) continue;
    profiles.push({
      profile_id: `metadata-definition:${normalizeAgentKey(name) || index}`,
      profile_type: "narrative_agent_profile",
      narrative_agent_name: name,
      aliases: definition.aliases || [],
      attached_performer_metadata: definition.actor_name
        ? {
            actor_name: definition.actor_name,
            boundary: "attached metadata, not a natural-person profile",
          }
        : undefined,
      source_metadata: {
        role_labels: definition.role_labels || [],
        role_description: definition.role_description,
        relations: definition.relations || [],
        source_url: definition.source_url,
        source_preference:
          definition.source_preference || "source_media_metadata.user_annotations.character_definitions",
      },
      evidence_slots: {
        scene_links: [],
        meaning_plot_refs: [],
      },
    } as NarrativeAgentProfile);
  }

  if (knownPersons.length === 0) {
    for (const [index, roleLine] of (annotations.character_roles || []).entries()) {
      for (const [roleIndex, role] of String(roleLine || "").split(/[,;\n]+/).entries()) {
        const profile = parseRoleLineToProfile(role, index * 100 + roleIndex);
        if (profile) profiles.push(profile);
      }
    }
  }

  const seen = new Set<string>();
  return profiles.filter((profile, index) => {
    const key = normalizeAgentKey(
      profile.narrative_agent_name ||
        profile.attached_performer_metadata?.actor_name ||
        profile.profile_id ||
        index,
    );
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function masterSchemaRecordNarrativeAgentProfile(
  record: MasterSchemaResolvedEvidenceRecord,
  index: number,
): NarrativeAgentProfile | null {
  const metadata = (record.metadata || {}) as Record<string, any>;
  if (record.category === "narrative_agent_profile") {
    const name = String(metadata.narrative_agent_name || metadata.character_name || record.label || "").trim();
    if (isUnknownAgentLabel(name)) return null;
    return {
      profile_id: String(metadata.profile_id || record.targetId || record.id || `master-schema-agent-${index}`),
      profile_type: "narrative_agent_profile",
      narrative_agent_name: name,
      aliases: Array.isArray(metadata.aliases) ? metadata.aliases : [],
      attached_performer_metadata: metadata.attached_performer_metadata || metadata.actor_name
        ? {
            ...(typeof metadata.attached_performer_metadata === "object"
              ? metadata.attached_performer_metadata
              : {}),
            actor_name:
              metadata.attached_performer_metadata?.actor_name ||
              metadata.actor_name ||
              undefined,
            boundary:
              metadata.attached_performer_metadata?.boundary ||
              "attached metadata, not a natural-person profile",
          }
        : undefined,
      source_metadata: metadata.source_metadata || {
        role_labels: Array.isArray(metadata.role_labels) ? metadata.role_labels : [],
        role_description: metadata.role_description,
        relations: Array.isArray(metadata.relations) ? metadata.relations : [],
        source_preference: "master_schema",
      },
      evidence_slots: metadata.evidence_slots || {
        scene_links: [],
        meaning_plot_refs: [],
      },
      dramaturgical_tendencies: Array.isArray(metadata.dramaturgical_tendencies)
        ? metadata.dramaturgical_tendencies
        : [],
      interpretive_readings: Array.isArray(metadata.interpretive_readings)
        ? metadata.interpretive_readings
        : [],
      profile_extensions: Array.isArray(metadata.profile_extensions)
        ? metadata.profile_extensions
        : [],
    } as NarrativeAgentProfile;
  }
  if (record.category === "character_role") {
    return parseRoleLineToProfile(record.label, index);
  }
  return null;
}

function masterSchemaNarrativeAgentProfiles(
  records: MasterSchemaResolvedEvidenceRecord[] | undefined,
  sourcePersonsAreAuthoritative = false,
): NarrativeAgentProfile[] {
  const profiles = (records || [])
    .filter((record) => !(sourcePersonsAreAuthoritative && record.category === "character_role"))
    .map(masterSchemaRecordNarrativeAgentProfile)
    .filter((profile): profile is NarrativeAgentProfile => Boolean(profile));
  const seen = new Set<string>();
  return profiles.filter((profile, index) => {
    const key = normalizeAgentKey(
      profile.narrative_agent_name ||
        profile.attached_performer_metadata?.actor_name ||
        profile.profile_id ||
        index,
    );
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function mergeNarrativeAgentProfilesByMaturity(
  masterProfiles: NarrativeAgentProfile[],
  sourceProfiles: NarrativeAgentProfile[],
  sceneCardProfiles: NarrativeAgentProfile[],
): NarrativeAgentProfile[] {
  const merged: NarrativeAgentProfile[] = [];
  const seen = new Set<string>();
  for (const profile of [...masterProfiles, ...sourceProfiles, ...sceneCardProfiles]) {
    const key = normalizeAgentKey(
      profile.narrative_agent_name ||
        profile.attached_performer_metadata?.actor_name ||
        profile.profile_id,
    );
    if (!key || isUnknownAgentLabel(key) || seen.has(key)) continue;
    seen.add(key);
    merged.push(profile);
  }
  return merged;
}

function sceneCardsFromAnalysisData(analysisData: AnalysisData | null): MeaningSceneCard[] {
  const candidates = [
    (analysisData as any)?.rawJson?.mise_en_scene_scene_cards,
    (analysisData as any)?.status?.mise_en_scene_scene_cards,
    (analysisData as any)?.mise_en_scene_scene_cards,
  ];
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== "object") continue;
    const cards =
      (candidate as any).scene_cards ||
      (candidate as any).cards ||
      (candidate as any).scenes ||
      (candidate as any).items;
    if (Array.isArray(cards)) {
      return cards as MeaningSceneCard[];
    }
  }
  return [];
}

function meaningSceneCardDescription(card: MeaningSceneCard | undefined): string {
  if (!card) return "No governed Scene Card description is available.";
  const candidates = [
    card.overview,
    card.nlp_scene_summary_sentence,
    card.nlp_scene_summary?.sentence,
    ...Object.values(card.prose_sections || {}),
    ...Object.values(card.nlp_scene_summary?.prose_sections || {}),
  ].map((value) => String(value || "").trim()).filter(Boolean);
  return candidates[0] || "No governed Scene Card description is available.";
}

function meaningSceneCardMiseEnScene(card: MeaningSceneCard | undefined): string[] {
  if (!card) return [];
  return [
    ...Object.values(card.mise_en_scene_description || {}),
    ...Object.values(card.nlp_scene_summary?.description || {}),
  ].map((value) => String(value || "").trim()).filter(Boolean);
}

function sceneCardNarrativeAgentProfiles(cards: MeaningSceneCard[]): NarrativeAgentProfile[] {
  const stop = new Set([
    "Scene",
    "Card",
    "This",
    "The",
    "Mise",
    "Evidence",
    "Speaker",
    "Master",
    "Schema",
    "Meaning",
    "Plot",
    "Action",
    "Situation",
    "Role",
    "Interaction",
    "Universal",
  ]);
  const found = new Map<string, NarrativeAgentProfile>();
  const addName = (value: unknown, source: string) => {
    const raw = String(value || "").trim();
    if (!raw || /^unknown/i.test(raw) || /^speaker\s*\d+$/i.test(raw)) return;
    const names = raw.match(/\b(?:007|[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\b/g) || [];
    for (const name of names) {
      if (stop.has(name) || name.length < 3) continue;
      const key = normalizeAgentKey(name);
      if (!key || found.has(key)) continue;
      found.set(key, {
        profile_id: `scene-card-agent:${key}`,
        profile_type: "narrative_agent_profile",
        narrative_agent_name: name,
        aliases: [],
        source_metadata: {
          role_labels: [],
          role_description: `Surfaced from ${source}. Needs analyst confirmation if metadata/Master Schema later disagrees.`,
          source_preference: "scene_cards_fallback",
        },
        evidence_slots: {
          scene_links: [],
          meaning_plot_refs: [],
        },
      } as NarrativeAgentProfile);
    }
  };
  for (const card of cards) {
    addName(card.overview, "Scene Cards overview");
    addName(card.nlp_scene_summary_sentence, "Scene Cards summary");
    for (const text of [
      ...Object.values(card.prose_sections || {}),
      ...Object.values(card.interrogative_schema || {}),
      ...Object.values(card.mise_en_scene_description || {}),
      ...Object.values(card.nlp_scene_summary?.description || {}),
      ...Object.values(card.nlp_scene_summary?.interrogative_schema || {}),
      ...Object.values(card.nlp_scene_summary?.prose_sections || {}),
    ]) {
      addName(text, "Scene Cards prose");
    }
    for (const speech of card.said_in_scene || []) {
      addName(speech.speaker, "Scene Cards speech");
      addName(speech.text, "Scene Cards speech");
    }
    for (const item of [...(card.items || []), ...(card.resolved_items || [])]) {
      if (["identification", "person", "character", "role"].includes(String(item.category || "").toLowerCase())) {
        addName(item.label || item.symbol, "Scene Cards evidence item");
      }
    }
  }
  return [...found.values()];
}

function sceneConstellationGovernanceFromMaster(
  records: MasterSchemaResolvedEvidenceRecord[] | undefined,
  analysisData: AnalysisData | null,
): { layers: SceneConstellationLayer[]; attendeeRule?: string } {
  const raw = (analysisData as any)?.rawJson?.vaa1_annotation_master_schema ||
    (analysisData as any)?.status?.vaa1_annotation_master_schema;
  const governance = raw?.scene_constellation_governance;
  if (governance && typeof governance === "object") {
    return {
      layers: Array.isArray(governance.layers) ? governance.layers : [],
      attendeeRule: governance.attendee_boundary_rule?.principle,
    };
  }
  return {
    layers: [
      {
        layer_id: "master_schema_narrative_agents",
        label: "Master Schema Narrative Agent Profiles",
        count: (records || []).filter((record) => record.category === "narrative_agent_profile").length,
        authority: "Master Schema",
        source: "masterSchemaResolvedEvidence.records",
        status: records?.length ? "available" : "pending",
      },
    ],
  };
}

function narrativeAgentProfileEvidenceChips(profile: NarrativeAgentProfile): string[] {
  const slots = profile.evidence_slots || {};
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

function instructionOverlapsScene(
  instruction: SecondOrderLabelInstruction,
  scene: MeaningSceneSegment,
): boolean {
  const start = secondsFromInstruction(instruction);
  const end = endSecondsFromInstruction(instruction);
  return start <= scene.end && end >= scene.start;
}

function fallbackSceneSegmentsFromInstructions(
  instructions: SecondOrderLabelInstruction[],
): MeaningSceneSegment[] {
  const ranges = instructions
    .map((instruction) => {
      const start = secondsFromInstruction(instruction);
      const end = Math.max(endSecondsFromInstruction(instruction), start + 0.5);
      return { start, end };
    })
    .filter((range) => Number.isFinite(range.start) && Number.isFinite(range.end))
    .sort((left, right) => left.start - right.start);

  if (ranges.length === 0) {
    return [];
  }

  const windowSeconds = 24;
  const firstStart = Math.max(0, Math.floor(ranges[0].start / windowSeconds) * windowSeconds);
  const lastEnd = Math.max(...ranges.map((range) => range.end), firstStart + windowSeconds);
  const segments: MeaningSceneSegment[] = [];

  for (let start = firstStart; start <= lastEnd; start += windowSeconds) {
    const end = Math.min(start + windowSeconds, Math.max(lastEnd, start + 1));
    segments.push({
      scene_index: segments.length + 1,
      start,
      end,
      duration: end - start,
    });
  }

  return segments;
}

function lineMatchesProfile(
  line: TranscriptSegment,
  profile: NarrativeAgentProfile,
  sourceMetadata: SourceMediaMetadata | undefined,
): boolean {
  const aliases = narrativeAgentProfileAliases(profile);
  const speakerKey = normalizeAgentKey(line.speaker);
  const referenceSpeakers =
    sourceMetadata?.user_annotations?.reference_speakers?.filter((speaker: any) =>
      aliases.some((alias) =>
        normalizeAgentKey(speaker?.identity_label || speaker?.name).includes(alias),
      ),
    ) || [];
  const speakerAliases = [
    ...aliases,
    ...referenceSpeakers.map((speaker: any) => normalizeAgentKey(speaker?.speaker_label)),
  ].filter(Boolean);
  if (speakerAliases.some((alias) => alias === speakerKey || speakerKey.includes(alias))) {
    return true;
  }
  const textKey = normalizeAgentKey(line.text);
  return aliases.some((alias) => textKey.includes(alias));
}

function manualAnnotationStart(annotation: Record<string, any>): number {
  return Number(annotation.start_seconds ?? annotation.timestamp_seconds ?? 0);
}

function manualAnnotationEnd(annotation: Record<string, any>): number {
  const start = manualAnnotationStart(annotation);
  const end = Number(annotation.end_seconds ?? annotation.timestamp_seconds ?? start);
  return Number.isFinite(end) ? Math.max(start, end) : start;
}

function manualAnnotationMatchesProfile(
  annotation: Record<string, any>,
  profile: NarrativeAgentProfile,
): boolean {
  const aliases = narrativeAgentProfileAliases(profile);
  if (aliases.length === 0) return false;
  const annotationKeys = [
    annotation.identity_affirmation,
    annotation.role_affirmation,
    annotation.custom_label,
    annotation.label,
  ]
    .map(normalizeAgentKey)
    .filter((key) => key && !isUnknownAgentLabel(key));
  return annotationKeys.some((annotationKey) =>
    aliases.some(
      (alias) =>
        annotationKey === alias ||
        annotationKey.includes(alias) ||
        alias.includes(annotationKey),
    ),
  );
}

function manualAnnotationsForProfileInScene(
  annotations: unknown[] | undefined,
  profile: NarrativeAgentProfile,
  scene: MeaningSceneSegment,
): Array<Record<string, any>> {
  return (annotations || [])
    .filter((annotation): annotation is Record<string, any> =>
      Boolean(annotation && typeof annotation === "object"),
    )
    .filter((annotation) =>
      Boolean(annotation.identity_affirmation || annotation.role_affirmation),
    )
    .filter((annotation) =>
      manualAnnotationStart(annotation) <= scene.end &&
      manualAnnotationEnd(annotation) >= scene.start,
    )
    .filter((annotation) => manualAnnotationMatchesProfile(annotation, profile));
}

function intervalOverlaps(start: unknown, end: unknown, scene: MeaningSceneSegment): boolean {
  const startNumber = Number(start ?? 0);
  const endNumber = Number(end ?? startNumber);
  if (!Number.isFinite(startNumber)) return false;
  const safeEnd = Number.isFinite(endNumber) ? Math.max(startNumber, endNumber) : startNumber;
  return startNumber <= scene.end && safeEnd >= scene.start;
}

function audioProsodyForProfileInScene(
  cues: unknown[] | undefined,
  profile: NarrativeAgentProfile,
  scene: MeaningSceneSegment,
  transcript: TranscriptSegment[],
  sourceMetadata: SourceMediaMetadata | undefined,
): Array<Record<string, any>> {
  const aliases = narrativeAgentProfileAliases(profile);
  if (aliases.length === 0) return [];
  const matchedLines = transcript
    .filter((line) => line.start <= scene.end && line.end >= scene.start)
    .filter((line) => lineMatchesProfile(line, profile, sourceMetadata));
  return (cues || [])
    .filter((cue): cue is Record<string, any> => Boolean(cue && typeof cue === "object"))
    .filter((cue) => intervalOverlaps(cue.start, cue.end, scene))
    .filter((cue) => {
      const cueText = normalizeAgentKey(cue.text);
      const textMatch = aliases.some((alias) => cueText.includes(alias));
      const lineMatch = matchedLines.some((line) =>
        intervalOverlaps(cue.start, cue.end, {
          scene_index: scene.scene_index,
          start: line.start,
          end: line.end,
        }),
      );
      return textMatch || lineMatch;
    });
}

function sourceSamplesForProfileInScene(
  samples: unknown[] | undefined,
  profile: NarrativeAgentProfile,
  scene: MeaningSceneSegment,
  manualAnnotations: Array<Record<string, any>>,
): Array<Record<string, any>> {
  const aliases = narrativeAgentProfileAliases(profile);
  if (aliases.length === 0) return [];
  return (samples || [])
    .filter((sample): sample is Record<string, any> => Boolean(sample && typeof sample === "object"))
    .filter((sample) => intervalOverlaps(sample.time_start, sample.time_end, scene))
    .filter((sample) => {
      const text = normalizeAgentKey([sample.label, sample.purpose, sample.sample_type].filter(Boolean).join(" "));
      const labelMatch = aliases.some((alias) => text.includes(alias));
      const manualOverlap = manualAnnotations.some((annotation) =>
        intervalOverlaps(sample.time_start, sample.time_end, {
          scene_index: scene.scene_index,
          start: manualAnnotationStart(annotation),
          end: manualAnnotationEnd(annotation),
        }),
      );
      return labelMatch || manualOverlap;
    });
}

function expressionLabel(sample: ExpressionSample): string {
  return String(
    sample.interpreted_expression?.label ||
      sample.dominant_emotion ||
      sample.rawDominantEmotion ||
      "expression",
  );
}

function expressionSamplesForSceneAgent(
  expressions: ExpressionSample[],
  scene: MeaningSceneSegment,
  agentInstructions: SecondOrderLabelInstruction[],
): ExpressionSample[] {
  const sceneExpressions = expressions.filter(
    (sample) => sample.timestamp >= scene.start && sample.timestamp <= scene.end,
  );
  if (agentInstructions.length === 0) {
    return sceneExpressions.slice(0, 2);
  }
  return sceneExpressions
    .filter((sample) =>
      agentInstructions.some((instruction) => {
        const start = secondsFromInstruction(instruction);
        const end = endSecondsFromInstruction(instruction);
        return sample.timestamp >= start - 1.5 && sample.timestamp <= end + 1.5;
      }),
    )
    .slice(0, 3);
}

function agentPersistenceInstructionsForParticipant(
  instructions: SecondOrderLabelInstruction[],
  participant: string,
): SecondOrderLabelInstruction[] {
  const participantKey = normalizeAgentKey(participant);
  return instructions.filter((instruction) => {
    if (instruction.source_feature_type !== "agent_persistence_scene_cut") {
      return false;
    }
    const payload = (instruction.source_feature_payload || {}) as Record<string, unknown>;
    const values = [
      payload.agent_label,
      payload.old_track_id,
      payload.new_track_id,
      ...(instruction.participants_involved || []),
    ].map(normalizeAgentKey);
    return values.some(
      (value) =>
        value &&
        (value === participantKey || value.includes(participantKey) || participantKey.includes(value)),
    );
  });
}

function participantTopArchetypes(
  instructions: SecondOrderLabelInstruction[],
): Array<{ lens: (typeof DRAMATIC_ARCHETYPE_LENSES)[number]; score: number }> {
  return DRAMATIC_ARCHETYPE_LENSES.map((lens) => ({
    lens,
    score: archetypeScore(instructions, lens.id),
  }))
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, 3);
}

function sortParticipantGroupsByArchetype(
  groups: Array<[string, SecondOrderLabelInstruction[]]>,
  lens: DramaticArchetypeLens,
): Array<[string, SecondOrderLabelInstruction[]]> {
  return [...groups].sort((left, right) => {
    const scoreDelta = archetypeScore(right[1], lens) - archetypeScore(left[1], lens);
    if (scoreDelta !== 0) return scoreDelta;
    return left[0].localeCompare(right[0]);
  });
}

function buildParticipantGroupsWithMetadataProfiles(
  instructions: SecondOrderLabelInstruction[],
  profiles: NarrativeAgentProfile[],
): Array<[string, SecondOrderLabelInstruction[]]> {
  const groups = new Map<string, SecondOrderLabelInstruction[]>();
  groupByParticipant(instructions).forEach(([participant, items]) => {
    if (isUnknownAgentLabel(participant)) return;
    groups.set(participant, items);
  });
  profiles.forEach((profile, index) => {
    const label = String(
      profile.narrative_agent_name ||
        profile.attached_performer_metadata?.actor_name ||
        `Narrative agent ${index + 1}`,
    ).trim();
    if (isUnknownAgentLabel(label)) return;
    if (!groups.has(label)) {
      groups.set(label, []);
    }
  });
  return [...groups.entries()].sort((left, right) => left[0].localeCompare(right[0]));
}

function formatAuditLabel(value: string): string {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (match) => match.toUpperCase());
}

function MeaningPlotConfirmationStrip({ analysisData }: { analysisData: AnalysisData | null }) {
  const audit = analysisData?.metadata?.masterSchemaMaturityAudit;
  const program = audit?.confirmation_program;
  const anchor = audit?.user_confirmed_anchor;
  const families = (program?.confirmation_families || []).filter((family) =>
    [
      "narrative_structure_meaning_plot_confirmation",
      "mise_en_scene_level_understanding",
      "character_audio_trail_recognition",
      "character_visual_pattern_recognition",
    ].includes(family),
  );
  if (!program && !anchor) return null;
  return (
    <section className="mb-2 flex flex-wrap items-center gap-2 rounded border border-cyan-500/20 bg-cyan-950/10 px-3 py-1.5">
      <span
        className="text-[10px] font-semibold uppercase tracking-[0.14em] text-cyan-200"
        title="Anchor-Aware Meaning Confirmation"
      >
        Anchor-Aware Meaning Confirmation
      </span>
      <span className="rounded border border-cyan-700/60 bg-[#101010] px-1.5 py-0.5 text-[9px] text-cyan-100">
        {program?.consults_user_confirmed_anchor ? "anchor consulted" : "anchor pending"}
      </span>
      {families.length > 0 && (
        <div className="flex min-w-0 flex-wrap gap-1">
          {families.map((family) => (
            <span
              key={family}
              className="rounded border border-slate-700 bg-[#101010] px-1.5 py-0.5 text-[9px] text-slate-300"
            >
              {formatAuditLabel(family)}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

interface InstructionItemProps {
  instruction: SecondOrderLabelInstruction;
  activeLens: PlotLens;
  showLens?: boolean;
  onNavigate: (instruction: SecondOrderLabelInstruction) => void;
}

const InstructionItem = React.memo(function InstructionItem({
  instruction,
  activeLens,
  showLens,
  onNavigate,
}: InstructionItemProps) {
  const start = secondsFromInstruction(instruction);
  const end = endSecondsFromInstruction(instruction);
  const lensTerms = showLens ? plotLensTerms(instruction, activeLens) : [];

  const displayLabel = showLens && lensTerms.length > 0
    ? `${instruction.target_label_family} / ${lensTerms[0].replaceAll("_", " ")}`
    : instructionLabel(instruction);

  return (
    <button
      type="button"
      onClick={() => onNavigate(instruction)}
      className="w-full rounded border border-slate-800 bg-[#101010] px-2.5 py-2 text-left hover:border-cyan-700/60 hover:bg-cyan-950/10"
      title={`Jump to source ${formatTime(start)}. Traceback: ${sourceRefSummary(instruction)}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[12px] text-slate-100">{displayLabel}</div>
          <div className="mt-0.5 text-[10px] text-slate-500">
            {formatTime(start)}-{formatTime(end)} • {instruction.status} • {sourceRefSummary(instruction)}
          </div>
        </div>
        <div className="shrink-0 text-[10px] text-cyan-200">
          {supportLabel(instruction)}
        </div>
      </div>
      {lensTerms.length ? (
        <div className="mt-1 flex flex-wrap gap-1">
          {lensTerms.slice(0, 4).map((term) => (
            <span
              key={`${instruction.instruction_id}:${activeLens}:${term}`}
              className="rounded border border-cyan-800/50 bg-cyan-950/25 px-1.5 py-0.5 text-[10px] text-cyan-100"
            >
              {term.replaceAll("_", " ")}
            </span>
          ))}
        </div>
      ) : null}
    </button>
  );
});

interface InterpretiveReadingItemProps {
  reading: InterpretiveReading;
  onNavigate: (reading: InterpretiveReading) => void;
}

const InterpretiveReadingItem = React.memo(function InterpretiveReadingItem({
  reading,
  onNavigate,
}: InterpretiveReadingItemProps) {
  const start = readingStartSeconds(reading);
  const end = readingEndSeconds(reading);
  const label =
    reading.lens_label ||
    reading.reading_type?.replaceAll("_", " ") ||
    reading.target?.target_label_family ||
    "Interpretive reading";
  return (
    <button
      type="button"
      onClick={() => onNavigate(reading)}
      className="w-full rounded border border-cyan-900/50 bg-cyan-950/10 px-2.5 py-2 text-left hover:border-cyan-600/70 hover:bg-cyan-950/25"
      title={`Jump to source ${formatTime(start)}. Traceback: ${readingEvidenceSummary(reading)}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-[11px] font-medium text-cyan-100">{label}</div>
          <div className="mt-0.5 line-clamp-2 text-[10px] leading-relaxed text-slate-300">
            {reading.claim_prose || reading.claim_label || "Reading prose pending."}
          </div>
          <div className="mt-1 text-[9px] text-slate-500">
            {formatTime(start)}-{formatTime(end)} • {readingMaturityLabel(reading)} • {readingEvidenceSummary(reading)}
          </div>
          {reading.maturity_gate?.reason && (
            <div className="mt-1 line-clamp-1 text-[9px] text-slate-500">
              {reading.maturity_gate.reason}
            </div>
          )}
        </div>
        <div className="shrink-0 rounded border border-slate-700 bg-[#101010] px-1.5 py-0.5 text-[9px] text-slate-300">
          {typeof reading.support_score === "number"
            ? reading.support_score.toFixed(2)
            : reading.authority_level || "reading"}
        </div>
      </div>
    </button>
  );
});

export default function MeaningPlotPanel({
  videoId: initialVideoId = "",
  initialMeaningNetworkExpanded = false,
  initialMeaningNetworkViewMode = "graph",
  dedicatedMeaningNetworkPanel = false,
  focusNarrativeAgentNodeId = "",
  focusNarrativeAgentLabel = "",
}: {
  videoId?: string;
  initialMeaningNetworkExpanded?: boolean;
  initialMeaningNetworkViewMode?: MeaningNetworkViewMode;
  dedicatedMeaningNetworkPanel?: boolean;
  focusNarrativeAgentNodeId?: string;
  focusNarrativeAgentLabel?: string;
}) {
  const [selectedVideoId, setSelectedVideoId] = useState(initialVideoId);
  const [analysisData, setAnalysisData] = useState<AnalysisData | null>(null);
  const [canonicalClaims, setCanonicalClaims] = useState<ProjectedCanonicalClaim[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeLens, setActiveLens] = useState<PlotLens>("freytag");
  const [activeArchetypeLens, setActiveArchetypeLens] =
    useState<DramaticArchetypeLens>("shakespearean_performativity");
  const [activeSceneIndex, setActiveSceneIndex] = useState(0);
  const [stagedSceneAgents, setStagedSceneAgents] = useState<Record<string, string[]>>({});
  const [openCharacterSceneProfiles, setOpenCharacterSceneProfiles] = useState<Record<string, boolean>>({});
  const [governedSourceMetadata, setGovernedSourceMetadata] = useState<SourceMediaMetadata | null>(null);
  const [copiedMeaningNetworkNode, setCopiedMeaningNetworkNode] = useState<MeaningNetworkNode | null>(null);
  const [copiedMeaningNetworkEdge, setCopiedMeaningNetworkEdge] = useState<MeaningNetworkEdge | null>(null);
  const [copiedMeaningNetworkContent, setCopiedMeaningNetworkContent] = useState<MeaningNetworkCopiedContent | null>(null);
  const [meaningNetworkContextMenu, setMeaningNetworkContextMenu] = useState<MeaningNetworkContextMenuState | null>(null);
  const [meaningNetworkSheet, setMeaningNetworkSheet] = useState<MeaningNetworkSheetState | null>(null);
  const [meaningNetworkMatcherQueue, setMeaningNetworkMatcherQueue] =
    useState<MeaningNetworkMatcherQueueState | null>(null);
  const [meaningNetworkMatcherSelections, setMeaningNetworkMatcherSelections] =
    useState<Record<string, "confirmed" | "canceled" | "deferred">>({});
  const [meaningNetworkMatcherPresenceFacets, setMeaningNetworkMatcherPresenceFacets] =
    useState<Record<string, string[]>>({});
  const [meaningNetworkMatcherView, setMeaningNetworkMatcherView] =
    useState<"visual" | "all">("visual");
  const [meaningNetworkSaveFeedback, setMeaningNetworkSaveFeedback] = useState<{
    status: "saved" | "staged" | "error";
    message: string;
    detail: string;
    updatedAt: string;
  } | null>(null);
  const [confirmedMeaningNetworkMarkers, setConfirmedMeaningNetworkMarkers] = useState<Record<string, boolean>>({});
  const [confirmedMeaningNetworkEdges, setConfirmedMeaningNetworkEdges] = useState<Record<string, "confirmed" | "rejected">>({});
  const [meaningNetworkSflDrafts, setMeaningNetworkSflDrafts] = useState<Record<string, MeaningNetworkSflDraft>>({});
  const [meaningNetworkTheorySceneDrafts, setMeaningNetworkTheorySceneDrafts] = useState<Record<string, string>>({});
  const [renamedMeaningNetworkMarkers, setRenamedMeaningNetworkMarkers] = useState<Record<string, string>>({});
  const [draftMeaningNetworkNodes, setDraftMeaningNetworkNodes] = useState<MeaningNetworkNode[]>([]);
  const [draftMeaningNetworkEdges, setDraftMeaningNetworkEdges] = useState<MeaningNetworkEdge[]>([]);
  const [continuityGraphProjection, setContinuityGraphProjection] = useState<ContinuityGraphProjection | null>(null);
  const [draftMeaningNetworkScenes, setDraftMeaningNetworkScenes] = useState<MeaningSceneSegment[]>([]);
  const [hiddenMeaningNetworkScenes, setHiddenMeaningNetworkScenes] = useState<Record<string, boolean>>({});
  const [draftMeaningNetworkLanes, setDraftMeaningNetworkLanes] = useState<MeaningNetworkLane[]>([]);
  const [meaningNetworkPresenceOverrides, setMeaningNetworkPresenceOverrides] = useState<Record<string, { start: number; end: number }>>({});
  const [meaningNetworkPresenceDrag, setMeaningNetworkPresenceDrag] = useState<MeaningNetworkPresenceDrag | null>(null);
  const [selectedMeaningNetworkNodeId, setSelectedMeaningNetworkNodeId] = useState<string | null>(null);
  const [selectedMeaningNetworkEdgeId, setSelectedMeaningNetworkEdgeId] = useState<string | null>(null);
  const [collapsedMeaningNetworkGroups, setCollapsedMeaningNetworkGroups] = useState<Record<string, boolean>>({});
  const [meaningNetworkReviewOverlayVisible, setMeaningNetworkReviewOverlayVisible] = useState(true);
  const [meaningNetworkViewMode, setMeaningNetworkViewMode] = useState<MeaningNetworkViewMode>(initialMeaningNetworkViewMode);
  const [meaningNetworkExpanded, setMeaningNetworkExpanded] = useState(initialMeaningNetworkExpanded);
  const [meaningNetworkAdvancedToolsOpen, setMeaningNetworkAdvancedToolsOpen] = useState(false);
  const [meaningPlotWorkQueue, setMeaningPlotWorkQueue] =
    useState<"overview" | "plot" | "characters">("overview");
  const [meaningPlotCharacterTool, setMeaningPlotCharacterTool] =
    useState<"scene_agents" | "characters_by_scene" | "dramatic_archetypes" | "participant_ranking">("scene_agents");
  const [meaningNetworkSupportSurface, setMeaningNetworkSupportSurface] =
    useState<"none" | "continuity" | "appearances" | "semantic" | "nodes" | "edges" | "review">("none");
  const [meaningNetworkZoom, setMeaningNetworkZoom] = useState(1);
  const [meaningNetworkCursorSeconds, setMeaningNetworkCursorSeconds] = useState(0);
  const [focusedMeaningNetworkSceneKey, setFocusedMeaningNetworkSceneKey] = useState<string | null>(null);
  const meaningNetworkGraphSvgRef = useRef<SVGSVGElement | null>(null);
  const meaningNetworkGraphScrollRef = useRef<HTMLDivElement | null>(null);
  const meaningNetworkLiveScrubRef = useRef(0);
  const meaningNetworkNavigationStateLoadedFor = useRef("");
  const plotPathRef = useRef<HTMLDivElement | null>(null);
  const sceneAgentBrowserRef = useRef<HTMLDivElement | null>(null);
  const characterSceneListRef = useRef<HTMLDivElement | null>(null);
  const dramaticArchetypeReadingsRef = useRef<HTMLDivElement | null>(null);
  const participantRankingRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!selectedVideoId || typeof window === "undefined") return;
    const storageKey = `vaa1:meaning-network-navigation:${selectedVideoId}`;
    try {
      const saved = JSON.parse(getBrowserStorageItem(storageKey) || "{}") as Record<string, any>;
      setCollapsedMeaningNetworkGroups(saved.collapsedGroups || {});
      setMeaningNetworkReviewOverlayVisible(saved.reviewOverlayVisible !== false);
      setSelectedMeaningNetworkNodeId(saved.selectedNodeId || null);
      setSelectedMeaningNetworkEdgeId(saved.selectedEdgeId || null);
      setFocusedMeaningNetworkSceneKey(saved.focusedSceneKey || null);
      if (Number.isFinite(Number(saved.zoom))) setMeaningNetworkZoom(Number(saved.zoom));
    } catch {
      setCollapsedMeaningNetworkGroups({});
    }
    meaningNetworkNavigationStateLoadedFor.current = selectedVideoId;
  }, [selectedVideoId]);

  useEffect(() => {
    if (!selectedVideoId || typeof window === "undefined" || meaningNetworkNavigationStateLoadedFor.current !== selectedVideoId) return;
    setBrowserStorageItem(`vaa1:meaning-network-navigation:${selectedVideoId}`, JSON.stringify({
      registryVersion: MEANING_NETWORK_LANE_REGISTRY_VERSION,
      collapsedGroups: collapsedMeaningNetworkGroups,
      reviewOverlayVisible: meaningNetworkReviewOverlayVisible,
      selectedNodeId: selectedMeaningNetworkNodeId,
      selectedEdgeId: selectedMeaningNetworkEdgeId,
      focusedSceneKey: focusedMeaningNetworkSceneKey,
      zoom: meaningNetworkZoom,
    }));
  }, [collapsedMeaningNetworkGroups, focusedMeaningNetworkSceneKey, meaningNetworkReviewOverlayVisible, meaningNetworkZoom, selectedMeaningNetworkEdgeId, selectedMeaningNetworkNodeId, selectedVideoId]);

  const scrollCharacterPathSection = useCallback(
    (target: React.RefObject<HTMLDivElement | null>) => {
      target.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    },
    [],
  );

  const openMeaningPlotWorkQueue = useCallback(
    (
      queue: "plot" | "characters",
      target?: React.RefObject<HTMLDivElement | null>,
      characterTool?: "scene_agents" | "characters_by_scene" | "dramatic_archetypes" | "participant_ranking",
    ) => {
      setMeaningPlotWorkQueue(queue);
      if (characterTool) {
        setMeaningPlotCharacterTool(characterTool);
      }
      if (target && typeof window !== "undefined") {
        window.setTimeout(() => scrollCharacterPathSection(target), 0);
      }
    },
    [scrollCharacterPathSection],
  );

  useEffect(() => {
    const handler = (id: string) => setSelectedVideoId(id);
    eventBus.on("videoIdChanged", handler);
    return () => eventBus.off("videoIdChanged", handler);
  }, []);

  useEffect(() => {
    if (!meaningNetworkContextMenu) {
      return undefined;
    }
    const close = () => setMeaningNetworkContextMenu(null);
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
      }
    };
    window.addEventListener("click", close);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", handleKey);
    };
  }, [meaningNetworkContextMenu]);

  useEffect(() => {
    const handler = (time: number) => {
      const seconds = Number(time || 0);
      if (Number.isFinite(seconds)) {
        setMeaningNetworkCursorSeconds(Math.max(0, seconds));
      }
    };
    const unsubscribeClock = subscribeSourceTime(selectedVideoId, handler);
    return () => unsubscribeClock();
  }, [selectedVideoId]);

  useEffect(() => {
    const handler = (lens: DramaticArchetypeLens) => {
      if (DRAMATIC_ARCHETYPE_LENSES.some((item) => item.id === lens)) {
        setActiveArchetypeLens(lens);
        openMeaningPlotWorkQueue("characters", dramaticArchetypeReadingsRef, "dramatic_archetypes");
      }
    };
    eventBus.on("meaningPlotArchetypeLensRequested", handler);
    return () => eventBus.off("meaningPlotArchetypeLensRequested", handler);
  }, [openMeaningPlotWorkQueue]);

  useEffect(() => {
    if (!selectedVideoId) {
      setAnalysisData(null);
      setGovernedSourceMetadata(null);
      setCanonicalClaims([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    Promise.all([
      VideoService.refreshAnalysis(selectedVideoId),
      apiService.getSourceMediaMetadata(selectedVideoId).catch(() => null),
      VideoService.getProjectedCanonicalClaims(selectedVideoId, {
        properties: [
          "semantic.assignment.label",
          "narrative_agent.assignment",
          "meaning_network.relationship",
        ],
      }).catch(() => null),
    ])
      .then(([data, sourceMetadata, projectedClaims]) => {
        if (!cancelled) {
          setAnalysisData(data);
          setGovernedSourceMetadata(sourceMetadata);
          setCanonicalClaims(projectedClaims?.claims || []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAnalysisData(null);
          setGovernedSourceMetadata(null);
          setCanonicalClaims([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedVideoId]);

  useEffect(() => {
    const metadataHandler = (id: string) => {
      if (!selectedVideoId || id !== selectedVideoId) {
        return;
      }
      apiService
        .getSourceMediaMetadata(selectedVideoId)
        .then((metadata) => {
          setGovernedSourceMetadata(metadata);
          return VideoService.refreshAnalysis(selectedVideoId);
        })
        .then((data) => setAnalysisData(data))
        .catch(() => {});
    };
    eventBus.on("sourceMediaMetadataChanged", metadataHandler);
    return () => eventBus.off("sourceMediaMetadataChanged", metadataHandler);
  }, [selectedVideoId]);

  useEffect(() => {
    const correctionsHandler = (payload: string | { analysisId?: string }) => {
      const id = typeof payload === "string" ? payload : payload.analysisId;
      if (!selectedVideoId || id !== selectedVideoId) {
        return;
      }
      VideoService.refreshAnalysis(selectedVideoId)
        .then((data) => {
          setAnalysisData(data);
          return VideoService.getProjectedCanonicalClaims(selectedVideoId, {
            properties: [
              "semantic.assignment.label",
              "narrative_agent.assignment",
              "meaning_network.relationship",
            ],
          });
        })
        .then((projected) => setCanonicalClaims(projected.claims))
        .catch(() => {});
    };
    eventBus.on("analysisCorrectionsChanged", correctionsHandler);
    return () => eventBus.off("analysisCorrectionsChanged", correctionsHandler);
  }, [selectedVideoId]);

  useEffect(() => {
    const handler = (payload: {
      analysisId?: string;
      analysisIds?: string[];
      graphProjection?: ContinuityGraphProjection;
    }) => {
      const applies = Boolean(
        selectedVideoId &&
        (payload.analysisId === selectedVideoId || (payload.analysisIds || []).includes(selectedVideoId)),
      );
      if (!applies || !payload.graphProjection) return;
      const tickets = new Map(
        (payload.graphProjection.relation_tickets || []).map((ticket) => [String(ticket.edge_id || ""), ticket]),
      );
      setContinuityGraphProjection({
        ...payload.graphProjection,
        nodes: (payload.graphProjection.nodes || []).map((node) => ({
          ...node,
          ui: {
            ...node.ui,
            display_group: "narrative_agent_continuity",
            quick_confirm_enabled: false,
            copy_paste_enabled: true,
            update_enabled: true,
            source_navigation_enabled: true,
          },
        })),
        edges: (payload.graphProjection.edges || []).map((edge) => ({
          ...edge,
          relation_ticket: tickets.get(edge.edge_id),
        })),
      });
    };
    eventBus.on("narrativeAgentContinuityUpdated", handler);
    return () => eventBus.off("narrativeAgentContinuityUpdated", handler);
  }, [selectedVideoId]);

  useEffect(() => {
    const hydrated = analysisData?.narrativeAgentContinuityProjection as
      | (ContinuityGraphProjection & {
          graph_projection?: ContinuityGraphProjection;
        })
      | null
      | undefined;
    const graphProjection = hydrated?.graph_projection;
    if (!graphProjection) {
      setContinuityGraphProjection(null);
      return;
    }
    const tickets = new Map(
      (graphProjection.relation_tickets || []).map((ticket) => [String(ticket.edge_id || ""), ticket]),
    );
    setContinuityGraphProjection({
      ...graphProjection,
      nodes: (graphProjection.nodes || []).map((node) => ({
        ...node,
        ui: {
          ...node.ui,
          display_group: "narrative_agent_continuity",
          quick_confirm_enabled: false,
          copy_paste_enabled: true,
          update_enabled: true,
          source_navigation_enabled: true,
        },
      })),
      edges: (graphProjection.edges || []).map((edge) => ({
        ...edge,
        relation_ticket: tickets.get(edge.edge_id),
      })),
    });
  }, [analysisData?.narrativeAgentContinuityProjection]);

  useEffect(() => {
    const projectedLabels: Record<string, string> = {};
    const projectedEdges: Record<string, "confirmed" | "rejected"> = {};
    canonicalClaims.forEach((claim) => {
      if (
        claim.projection_status === "projected" &&
        (claim.property === "semantic.assignment.label" ||
          claim.property === "narrative_agent.assignment") &&
        typeof claim.projected_value === "string" &&
        !isUnknownAgentLabel(claim.projected_value)
      ) {
        projectedLabels[claim.subject_ref.id] = claim.projected_value;
      }
      if (claim.property === "meaning_network.relationship") {
        projectedEdges[claim.subject_ref.id] =
          claim.projection_status === "suppressed" ? "rejected" : "confirmed";
      }
    });
    setRenamedMeaningNetworkMarkers((current) => ({ ...current, ...projectedLabels }));
    setConfirmedMeaningNetworkEdges((current) => ({ ...current, ...projectedEdges }));
  }, [canonicalClaims]);

  useEffect(() => {
    const handler = (payload: { videoId?: string; annotation?: ManualVisualAnnotation }) => {
      if (!selectedVideoId || payload.videoId !== selectedVideoId || !payload.annotation) {
        return;
      }
      const annotation = payload.annotation;
      const start = Number(annotation.start_seconds ?? annotation.timestamp_seconds ?? 0);
      const end = Math.max(start + 0.05, Number(annotation.end_seconds ?? annotation.timestamp_seconds ?? start));
      const node: MeaningNetworkNode = {
        node_id: `master:manual_annotation:${annotation.id}`,
        node_type:
          annotation.category === "OBJ"
            ? "object"
            : annotation.category === "OCR" || annotation.category === "Transcription"
              ? "spoken_word"
              : annotation.category === "Audio"
                ? "prosody"
                : annotation.category === "Scene"
                  ? "situation"
                  : annotation.category === "Identification"
                    ? "narrative_agent"
                    : "manual_annotation",
        label: annotation.custom_label || annotation.label || annotation.open_note || annotation.category,
        description: `${annotation.category} / ${annotation.subcategory}`,
        attributes: {
          analyst_created: true,
          manual_annotation_id: annotation.id,
          master_schema_surface: "manual_visual_annotations",
          lane_id:
            annotation.category === "OBJ"
              ? "objects"
              : annotation.category === "OCR" || annotation.category === "Transcription"
                ? "spoken_word"
                : annotation.category === "Audio"
                  ? "prosody"
                  : undefined,
        },
        maturity: { level: "analyst_confirmed", authority: "manual_annotation", confidence: 1 },
        evidence_refs: [
          {
            evidence_id: annotation.id,
            source_type: "manual_visual_annotation",
            time_range: { start, end },
            traceback_record_id: `traceback:${annotation.id}`,
            confidence: 1,
          },
        ],
        ui: {
          display_group: "analyst_added_nodes",
          quick_confirm_enabled: true,
          copy_paste_enabled: true,
          update_enabled: true,
          source_navigation_enabled: true,
        },
      };
      setDraftMeaningNetworkNodes((current) => [
        node,
        ...current.filter((item) => item.node_id !== node.node_id),
      ]);
      setMeaningNetworkCursorSeconds(start);
    };
    eventBus.on("nativeVisualAnnotationSaved", handler);
    return () => eventBus.off("nativeVisualAnnotationSaved", handler);
  }, [selectedVideoId]);

  const instructions = analysisData?.secondOrderLabelProliferation?.instructions || [];
  const narrativeLensReadings = useMemo(
    () => narrativeLensReadingsFromAnalysis(analysisData),
    [analysisData],
  );
  const characterPathReadings = useMemo(
    () => characterPathReadingsFromAnalysis(analysisData),
    [analysisData],
  );
  const datasceneMeaningNetwork = useMemo(
    () => datasceneMeaningNetworkFromAnalysis(analysisData),
    [analysisData],
  );
  const meaningNetworkUiContract = datasceneMeaningNetwork?.meaning_network?.ui_contract || {};
  const persistedMeaningNetworkPresenceIntervals = useMemo(
    () => analysisData?.annotationCorrections?.master_schema_presence_intervals || [],
    [analysisData?.annotationCorrections?.master_schema_presence_intervals],
  );
  const persistedMeaningNetworkLanes = useMemo<MeaningNetworkLane[]>(
    () =>
      (analysisData?.annotationCorrections?.meaning_network_custom_lanes || []).map((lane) => ({
        lane_id: lane.lane_id,
        label: lane.label,
      })),
    [analysisData?.annotationCorrections?.meaning_network_custom_lanes],
  );
  const meaningNetworkInterpretiveReadings = useMemo(
    () =>
      (analysisData?.annotationCorrections?.proliferation_decisions || [])
        .map((decision) => decision.governance_status)
        .filter(isMeaningNetworkInterpretiveReadingRecord),
    [analysisData?.annotationCorrections?.proliferation_decisions],
  );
  const meaningNetworkLanes = useMemo(
    () => [...MEANING_NETWORK_DEFAULT_LANES, ...persistedMeaningNetworkLanes, ...draftMeaningNetworkLanes],
    [draftMeaningNetworkLanes, persistedMeaningNetworkLanes],
  );
  useEffect(() => {
    const overrides: Record<string, { start: number; end: number }> = {};
    persistedMeaningNetworkPresenceIntervals.forEach((interval) => {
      if (!interval.node_id) return;
      const start = Number(interval.start_seconds);
      const end = Number(interval.end_seconds);
      if (Number.isFinite(start) && Number.isFinite(end)) {
        overrides[interval.node_id] = { start, end };
      }
    });
    setMeaningNetworkPresenceOverrides((current) => ({ ...overrides, ...current }));
  }, [persistedMeaningNetworkPresenceIntervals]);
  const activeNarrativeLensReadings = useMemo(
    () =>
      narrativeLensReadings
        .filter((reading) => reading.lens_id === backendLensIdForPlotLens(activeLens))
        .filter(readingCanSurface)
        .sort((left, right) => readingStartSeconds(left) - readingStartSeconds(right)),
    [activeLens, narrativeLensReadings],
  );
  const sceneConstellationGovernance = useMemo(
    () =>
      sceneConstellationGovernanceFromMaster(
        analysisData?.masterSchemaResolvedEvidence?.records,
        analysisData,
      ),
    [analysisData],
  );
  const sourceMediaMetadata = governedSourceMetadata || analysisData?.metadata?.sourceMediaMetadata;
  const masterNarrativeAgentProfiles = useMemo(
    () => masterSchemaNarrativeAgentProfiles(analysisData?.masterSchemaResolvedEvidence?.records),
    [analysisData?.masterSchemaResolvedEvidence?.records, sourceMediaMetadata],
  );
  const sourceNarrativeAgentProfiles = useMemo(
    () => sourceMetadataNarrativeAgentProfiles(sourceMediaMetadata),
    [sourceMediaMetadata],
  );
  const meaningSceneCards = useMemo(
    () => sceneCardsFromAnalysisData(analysisData),
    [analysisData],
  );
  const sceneCardProfiles = useMemo(
    () => sceneCardNarrativeAgentProfiles(meaningSceneCards),
    [meaningSceneCards],
  );
  const narrativeAgentProfiles = useMemo(
    () =>
      mergeNarrativeAgentProfilesByMaturity(
        masterNarrativeAgentProfiles,
        sourceNarrativeAgentProfiles,
        sceneCardProfiles,
      ),
    [masterNarrativeAgentProfiles, sceneCardProfiles, sourceNarrativeAgentProfiles],
  );
  const sourceSceneSegments = useMemo(
    () => matureSceneSegmentsFromAnalysis(analysisData),
    [analysisData],
  );
  const sceneSegmentSourceLabel = matureSceneSegmentSourceLabel(analysisData);
  const sceneSegments = useMemo(
    () => {
      if (sourceSceneSegments.length) {
        return sourceSceneSegments;
      }
      const derived = fallbackSceneSegmentsFromInstructions(instructions);
      if (derived.length) {
        return derived;
      }
      if (narrativeAgentProfiles.length) {
        const duration = Number(sourceMediaMetadata?.duration_seconds || 0);
        return [{
          scene_index: 1,
          start: 0,
          end: Number.isFinite(duration) && duration > 0 ? duration : 1,
          duration: Number.isFinite(duration) && duration > 0 ? duration : 1,
        }];
      }
      return [];
    },
    [instructions, narrativeAgentProfiles.length, sourceMediaMetadata?.duration_seconds, sourceSceneSegments],
  );
  const meaningNetworkSceneSegments = useMemo(
    () => contiguousMeaningSceneCoverage(
      [...sceneSegments, ...draftMeaningNetworkScenes].filter(
        (scene, index) => !hiddenMeaningNetworkScenes[meaningNetworkSceneKey(scene, index)],
      ),
      Number(sourceMediaMetadata?.duration_seconds || 0),
    ),
    [draftMeaningNetworkScenes, hiddenMeaningNetworkScenes, sceneSegments, sourceMediaMetadata?.duration_seconds],
  );
  const masterSchemaMeaningNodes = useMemo(
    () => {
      const detectionCorrections = (analysisData?.annotationCorrections?.proliferation_decisions || []).filter(
        (decision) => decision.decision === "confirmed" && decision.governance_status?.schema === "vaa1.meaning_network_detection_correction.v1",
      );
      const supersededDetectionIds = new Set(
        detectionCorrections.flatMap((decision) => [
          decision.candidate_id,
          decision.target_evidence_id,
          ...(decision.evidence_refs || []).map((ref) => ref.evidence_id),
        ].filter(Boolean).map(String)),
      );
      const eligible = (analysisData?.masterSchemaResolvedEvidence?.records || [])
        .filter((record) => Boolean(record.label))
        .filter((record) => {
          if (record.id.startsWith("governed-cluster:")) return true;
          return !supersededDetectionIds.has(record.id) &&
            !supersededDetectionIds.has(String(record.targetId || "")) &&
            !supersededDetectionIds.has(`master:${record.category}:${record.id}`);
        });
      const authorityRank: Record<string, number> = {
        manual_correction: 0,
        manual_annotation: 1,
        mature_triangulated: 2,
        interpreted_detection: 3,
        raw_detection: 4,
      };
      const ordered = [...eligible].sort((left, right) => {
        const authorityDelta = (authorityRank[left.authority] ?? 9) - (authorityRank[right.authority] ?? 9);
        if (authorityDelta !== 0) return authorityDelta;
        const leftTimed = Number.isFinite(Number(left.start)) ? 0 : 1;
        const rightTimed = Number.isFinite(Number(right.start)) ? 0 : 1;
        if (leftTimed !== rightTimed) return leftTimed - rightTimed;
        return Number(left.start || 0) - Number(right.start || 0);
      });
      const mature = ordered.filter((record) => ["manual_correction", "manual_annotation", "mature_triangulated"].includes(record.authority));
      const candidates = ordered.filter((record) => !["manual_correction", "manual_annotation", "mature_triangulated"].includes(record.authority));
      return [...mature, ...candidates.slice(0, Math.max(0, 220 - mature.length))].map(masterRecordToMeaningNode);
    },
    [analysisData?.annotationCorrections?.proliferation_decisions, analysisData?.masterSchemaResolvedEvidence?.records],
  );
  const governedTheorySceneReadings = useMemo(() => {
    const readings = new Map<string, string>();
    (analysisData?.annotationCorrections?.proliferation_decisions || []).forEach((decision) => {
      const governance = decision.governance_status || {};
      if (governance.schema !== "vaa1.meaning_network_theory_scene_reading.v1") return;
      if (decision.decision !== "confirmed") return;
      const lensId = String(governance.lens_id || "");
      const sceneKey = String(governance.scene_key || "");
      const prose = String(governance.claim_prose || decision.applied_label || "").trim();
      if (lensId && sceneKey && prose) readings.set(`${lensId}:${sceneKey}`, prose);
    });
    return readings;
  }, [analysisData?.annotationCorrections?.proliferation_decisions]);
  const sceneMeaningNodes = useMemo(
    () => meaningNetworkSceneSegments.map((scene, index) => {
      const node = sceneSegmentToMeaningNode(scene, index);
      const readings = activeNarrativeLensReadings.filter((reading) => {
        const start = readingStartSeconds(reading);
        const end = Math.max(readingEndSeconds(reading), start);
        return end >= scene.start && start <= scene.end;
      });
      const lens = meaningNetworkLensLayoutProfile(activeLens);
      const frameworkProjection = theorySceneProjection(activeLens, index, meaningNetworkSceneSegments.length);
      const governedReading = governedTheorySceneReadings.get(`${activeLens}:${meaningNetworkSceneKey(scene, index)}`);
      const persistedConstellationNodes = persistedMeaningNetworkPresenceIntervals.map(presenceIntervalToMeaningNode);
      const constellationFacts = analystFacingSceneConstellationFacts(
        scene,
        [...masterSchemaMeaningNodes, ...persistedConstellationNodes],
        narrativeAgentProfiles,
      );
      node.description = governedReading || [frameworkProjection.description, ...constellationFacts].join(" ");
      node.attributes = {
        ...node.attributes,
        theoretical_register: lens.label,
        theory_phase: frameworkProjection.phase,
        theory_projection_authority: governedReading ? "analyst_confirmed" : frameworkProjection.authority,
        theory_native_scene_readings: readings.map((reading) => reading.reading_id).filter(Boolean),
      };
      return node;
    }),
    [activeLens, activeNarrativeLensReadings, governedTheorySceneReadings, masterSchemaMeaningNodes, meaningNetworkSceneSegments, narrativeAgentProfiles, persistedMeaningNetworkPresenceIntervals],
  );
  const persistedPresenceMeaningNodes = useMemo(
    () => persistedMeaningNetworkPresenceIntervals.map(presenceIntervalToMeaningNode),
    [persistedMeaningNetworkPresenceIntervals],
  );
  const transcriptMeaningNodes = useMemo(
    () => {
      const baseNodes = (analysisData?.transcriptTimeline || analysisData?.transcript || [])
        .slice(0, 220)
        .map(transcriptSegmentToMeaningNode);
      const continuityNodes = continuityGraphProjection?.nodes || [];
      const continuityEdges = continuityGraphProjection?.edges || [];
      return baseNodes.map((node): MeaningNetworkNode => {
        if (!isUnknownAgentLabel(node.attributes?.speaker_confirmation || node.attributes?.inferred_speaker || node.attributes?.speaker)) {
          return {
            ...node,
            attributes: {
              ...node.attributes,
              speaker_resolution_status: "resolved",
              speaker_resolution_authority: node.attributes?.speaker_confirmation
                ? "explicit_user_confirmation"
                : "constellational_inference",
            },
          };
        }
        const utteranceRange = meaningNetworkEvidenceTimeRange(node.evidence_refs);
        if (!utteranceRange) return { ...node, attributes: { ...node.attributes, speaker_resolution_status: "unsupported", speaker_resolution_reason: "missing_source_time" } };
        const explicitAssignments = masterSchemaMeaningNodes.flatMap((candidate) => {
          if (candidate.attributes?.category !== "speaker_assignment") return [];
          if (isUnknownAgentLabel(candidate.label)) return [];
          const assignmentRange = meaningNetworkEvidenceTimeRange(candidate.evidence_refs);
          if (!assignmentRange) return [];
          const sameTarget = Boolean(
            candidate.attributes?.target_id &&
            node.attributes?.target_id &&
            candidate.attributes.target_id === node.attributes.target_id
          );
          const overlapSeconds = Math.max(
            0,
            Math.min(utteranceRange.end, assignmentRange.end) -
              Math.max(utteranceRange.start, assignmentRange.start),
          );
          return sameTarget || overlapSeconds >= 0.12
            ? [{ candidate, overlapSeconds, sameTarget }]
            : [];
        }).sort((left, right) =>
          Number(right.sameTarget) - Number(left.sameTarget) || right.overlapSeconds - left.overlapSeconds,
        );
        const bestExplicitAssignment = explicitAssignments[0];
        const runnerUpExplicitAssignment = explicitAssignments.find(
          ({ candidate }) => normalizeAgentKey(candidate.label) !== normalizeAgentKey(bestExplicitAssignment?.candidate.label),
        );
        const hasUnambiguousExplicitWinner = Boolean(
          bestExplicitAssignment &&
          (
            bestExplicitAssignment.sameTarget ||
            !runnerUpExplicitAssignment ||
            bestExplicitAssignment.overlapSeconds - runnerUpExplicitAssignment.overlapSeconds >= 0.08
          ),
        );
        if (bestExplicitAssignment && hasUnambiguousExplicitWinner) {
          const winner = bestExplicitAssignment.candidate.label;
          const transcriptText = String(node.attributes?.transcript_text || node.label || "").replace(/^UNKNOWN:\s*/i, "");
          return {
            ...node,
            label: meaningNetworkShortLabel(`${winner}: ${transcriptText}`, 80),
            description: `${winner} delivers “${meaningNetworkShortLabel(transcriptText, 90)}”; speaker identity is explicitly governed in the Master Schema.`,
            attributes: {
              ...node.attributes,
              speaker_confirmation: winner,
              inferred_speaker: winner,
              speaker_resolution_authority: "explicit_user_confirmation",
              speaker_resolution_status: "resolved",
              speaker_resolution_rule: "master_schema_speaker_assignment",
              speaker_resolution_evidence: (bestExplicitAssignment.candidate.evidence_refs || [])
                .map((reference) => reference.evidence_id),
            },
            maturity: {
              level: "analyst_confirmed",
              authority: "explicit_user_confirmation",
              confidence: 1,
            },
          };
        }
        const candidates = new Map<string, { label: string; evidence: Set<string> }>();
        const addCandidate = (label: string, evidence: string) => {
          if (isUnknownAgentLabel(label)) return;
          const profile = narrativeAgentProfiles.find((item) => profileMatchesParticipant(item, label));
          const resolvedLabel = String(profile?.narrative_agent_name || label).trim();
          const key = normalizeAgentKey(resolvedLabel);
          if (!key) return;
          const current = candidates.get(key) || { label: resolvedLabel, evidence: new Set<string>() };
          current.evidence.add(evidence);
          candidates.set(key, current);
        };
        continuityEdges.forEach((edge) => {
          if (!/active[_ -]?speaker|speaker[_ -]?synchrony|lip[_ -]?sync|spoken_by_candidate/i.test(edge.edge_type)) {
            return;
          }
          if (edge.maturity?.level === "rejected" || edge.relation_ticket?.status === "rejected") return;
          const edgeRange = meaningNetworkEvidenceTimeRange(edge.evidence_refs);
          if (!edgeRange || edgeRange.end < utteranceRange.start || edgeRange.start > utteranceRange.end) return;
          [edge.source_node_id, edge.target_node_id].forEach((candidateId) => {
            const candidate = continuityNodes.find((item) => item.node_id === candidateId);
            if (
              candidate &&
              ["narrative_agent", "identity", "character"].includes(
                meaningNetworkCanonicalNodeType(candidate.node_type),
              ) &&
              !isUnknownAgentLabel(candidate.label)
            ) {
              addCandidate(candidate.label, "active_speaker_synchrony");
            }
          });
        });
        [...masterSchemaMeaningNodes, ...persistedPresenceMeaningNodes].forEach((candidate) => {
          if (!isNarrativeAgentMeaningNode(candidate) || !meaningNetworkNodeOverlapsScene(candidate, { start: utteranceRange.start, end: utteranceRange.end })) return;
          const searchable = meaningNetworkSearchableText([candidate.label, candidate.description, candidate.attributes, candidate.evidence_refs]);
          const governed = ["analyst_confirmed", "analyst_confirmed_source_evidence", "governed_evidence_link"].includes(String(candidate.maturity?.level || ""));
          addCandidate(candidate.label, governed ? "governed_visual_identity" : "timed_visual_identity");
          if (/lip[_ -]?sync|active[_ -]?speaker|speaking[_ -]?face|mouth[_ -]?(?:open|movement)|speech[_ -]?synchrony/.test(searchable)) {
            addCandidate(candidate.label, "visual_speech_synchrony");
          }
        });
        (analysisData?.audioProsody || []).forEach((cue) => {
          const start = Number(cue.start || 0);
          const end = Number(cue.end ?? start);
          if (end < utteranceRange.start || start > utteranceRange.end) return;
          if (cue.confirmedSpeaker) addCandidate(cue.confirmedSpeaker, "confirmed_prosody_speaker");
        });
        const atAuthority = (authority: string) => [...candidates.values()].filter((candidate) => candidate.evidence.has(authority));
        const prosody = atAuthority("confirmed_prosody_speaker");
        const synchrony = [...new Map(
          [...atAuthority("active_speaker_synchrony"), ...atAuthority("visual_speech_synchrony")]
            .map((candidate) => [normalizeAgentKey(candidate.label), candidate]),
        ).values()];
        const governedPresence = atAuthority("governed_visual_identity");
        const rule = prosody.length ? "confirmed_prosody_speaker" : synchrony.length ? "source_timed_speech_synchrony" : "unique_governed_on_screen_identity";
        const authorityCandidates = prosody.length ? prosody : synchrony.length ? synchrony : governedPresence;
        if (authorityCandidates.length !== 1) {
          const status = authorityCandidates.length > 1
            ? (prosody.length > 1 || synchrony.length > 1 ? "conflicting" : "ambiguous")
            : "unsupported";
          return { ...node, attributes: { ...node.attributes, speaker_resolution_status: status, speaker_resolution_rule: rule, speaker_resolution_candidates: authorityCandidates.map((candidate) => candidate.label), speaker_resolution_evidence: [...new Set(authorityCandidates.flatMap((candidate) => [...candidate.evidence]))] } };
        }
        const winner = authorityCandidates[0];
        const transcriptText = String(node.attributes?.transcript_text || node.label || "").replace(/^UNKNOWN:\s*/i, "");
        return {
          ...node,
          label: meaningNetworkShortLabel(`${winner.label}: ${transcriptText}`, 80),
          description: `${winner.label} delivers “${meaningNetworkShortLabel(transcriptText, 90)}” by convergent source-timed identity and speech-synchrony evidence.`,
          attributes: {
            ...node.attributes,
            inferred_speaker: winner.label,
            speaker_resolution_authority: "constellational_inference",
            speaker_resolution_status: "resolved",
            speaker_resolution_rule: rule,
            speaker_resolution_evidence: [...winner.evidence],
          },
          maturity: {
            level: "mature_triangulated",
            authority: "constellational_inference",
          },
        };
      });
    },
    [analysisData?.audioProsody, analysisData?.transcript, analysisData?.transcriptTimeline, continuityGraphProjection, masterSchemaMeaningNodes, narrativeAgentProfiles, persistedPresenceMeaningNodes],
  );
  const speakerResolutionAudit = useMemo(() => {
    const counts = { resolved: 0, ambiguous: 0, conflicting: 0, unsupported: 0 };
    transcriptMeaningNodes.forEach((node) => {
      const status = String(node.attributes?.speaker_resolution_status || "unsupported") as keyof typeof counts;
      if (status in counts) counts[status] += 1;
    });
    return counts;
  }, [transcriptMeaningNodes]);
  const prosodyMeaningNodes = useMemo(
    () => (analysisData?.audioProsody || [])
      .slice(0, 220)
      .map(prosodyCueToMeaningNode),
    [analysisData?.audioProsody],
  );
  const bodyMovementMeaningNodes = useMemo(
    () => (analysisData?.bodyMovementDetections || [])
      .slice(0, 260)
      .map(bodyMovementToMeaningNode),
    [analysisData?.bodyMovementDetections],
  );
  const entityRegistryMeaningNodes = useMemo(
    () => (analysisData?.entityRegistry?.entities || [])
      .slice(0, 260)
      .map(datasceneEntityToMeaningNode),
    [analysisData?.entityRegistry?.entities],
  );
  const narrativeAgentProfileMeaningNodes = useMemo(
    () => narrativeAgentProfiles.map(narrativeAgentProfileToMeaningNode),
    [narrativeAgentProfiles],
  );
  const meaningNetworkNodes = useMemo(
    () => {
      const byId = new Map<string, MeaningNetworkNode>();
      const importedNodes = [
        ...narrativeAgentProfileMeaningNodes,
        ...masterSchemaMeaningNodes,
        ...entityRegistryMeaningNodes,
        ...persistedPresenceMeaningNodes,
        ...transcriptMeaningNodes,
        ...prosodyMeaningNodes,
        ...bodyMovementMeaningNodes,
        ...(continuityGraphProjection?.nodes || []),
        ...((datasceneMeaningNetwork?.meaning_network?.nodes || []) as MeaningNetworkNode[]),
        ...draftMeaningNetworkNodes,
      ]
        .filter((node) => meaningNetworkCanonicalNodeType(node.node_type) !== "scene")
        .map((node) => {
          const canonicalType = meaningNetworkCanonicalNodeType(node.node_type);
          if (!["transcript", "spoken_word"].includes(canonicalType)) return node;
          const range = meaningNetworkEvidenceTimeRange(node.evidence_refs);
          if (!range) return node;
          const governedAssignment = masterSchemaMeaningNodes
            .filter((candidate) => candidate.attributes?.category === "speaker_assignment" && !isUnknownAgentLabel(candidate.label))
            .map((candidate) => {
              const candidateRange = meaningNetworkEvidenceTimeRange(candidate.evidence_refs);
              const overlapSeconds = candidateRange
                ? Math.max(0, Math.min(range.end, candidateRange.end) - Math.max(range.start, candidateRange.start))
                : 0;
              const sameTarget = Boolean(
                candidate.attributes?.target_id &&
                node.attributes?.target_id &&
                candidate.attributes.target_id === node.attributes.target_id,
              );
              return { candidate, overlapSeconds, sameTarget };
            })
            .filter((match) => match.sameTarget || match.overlapSeconds >= 0.12)
            .sort((left, right) => Number(right.sameTarget) - Number(left.sameTarget) || right.overlapSeconds - left.overlapSeconds)[0];
          if (governedAssignment) {
            const transcriptText = String(
              node.attributes?.transcript_text ||
              node.attributes?.text_excerpt ||
              node.description ||
              node.label ||
              "",
            )
              .replace(/^UNKNOWN:\s*/i, "")
              .replace(/^Unknown speaker:\s*/i, "");
            return {
              ...node,
              label: meaningNetworkShortLabel(`${governedAssignment.candidate.label}: ${transcriptText}`, 80),
              description: `${governedAssignment.candidate.label} delivers “${meaningNetworkShortLabel(transcriptText, 90)}”; speaker identity is explicitly governed in the Master Schema.`,
              attributes: {
                ...node.attributes,
                speaker_confirmation: governedAssignment.candidate.label,
                inferred_speaker: governedAssignment.candidate.label,
                speaker_resolution_status: "resolved",
                speaker_resolution_authority: "explicit_user_confirmation",
                speaker_resolution_rule: "master_schema_speaker_assignment",
              },
              maturity: {
                level: "analyst_confirmed",
                authority: "explicit_user_confirmation",
                confidence: 1,
              },
            };
          }
          const resolved = transcriptMeaningNodes.find((candidate) => {
            if (candidate.attributes?.speaker_resolution_status !== "resolved") return false;
            const candidateRange = meaningNetworkEvidenceTimeRange(candidate.evidence_refs);
            return Boolean(
              candidateRange &&
              Math.min(range.end, candidateRange.end) >= Math.max(range.start, candidateRange.start) - 0.03,
            );
          });
          if (!resolved) return node;
          return {
            ...node,
            label: resolved.label,
            description: resolved.description,
            attributes: { ...node.attributes, ...resolved.attributes },
            maturity: resolved.maturity,
          };
        });
      [
        ...importedNodes,
        // The governed, contiguous scene projection owns displayed numbering. Imported
        // graph payloads may retain their original detector index for traceback only.
        ...sceneMeaningNodes,
      ].forEach((node) => byId.set(node.node_id, node));
      return [...byId.values()];
    },
    [bodyMovementMeaningNodes, continuityGraphProjection, datasceneMeaningNetwork, draftMeaningNetworkNodes, entityRegistryMeaningNodes, masterSchemaMeaningNodes, narrativeAgentProfileMeaningNodes, persistedPresenceMeaningNodes, prosodyMeaningNodes, sceneMeaningNodes, transcriptMeaningNodes],
  );
  const bodyMovementMeaningEdges = useMemo<MeaningNetworkEdge[]>(() => {
    const agentNodes = [...narrativeAgentProfileMeaningNodes, ...masterSchemaMeaningNodes]
      .filter((node) => ["narrative_agent", "identity", "character"].includes(meaningNetworkCanonicalNodeType(node.node_type)));
    return (analysisData?.bodyMovementDetections || []).flatMap((movement) => {
      const agentKey = normalizeAgentKey(movement.narrativeAgentLabel || "");
      if (!agentKey) return [];
      const target = agentNodes.find((node) => normalizeAgentKey(node.label) === agentKey);
      if (!target) return [];
      const source = bodyMovementMeaningNodes.find((node) => node.node_id === `body-movement:${movement.evidenceId}`);
      if (!source) return [];
      return [{
        edge_id: `edge:${source.node_id}:behavioral-supports:${target.node_id}`,
        source_node_id: source.node_id,
        target_node_id: target.node_id,
        edge_type: "behavioral_supports",
        weight: movement.confidence ?? movement.movementIntensity ?? 0,
        maturity: {
          level: "candidate_only",
          authority: movement.authority,
          confidence: movement.confidence ?? movement.movementIntensity ?? undefined,
        },
        evidence_refs: source.evidence_refs,
        ui: {
          quick_confirm_enabled: movement.maturity === "candidate_only",
          copy_paste_enabled: true,
          update_enabled: true,
          source_navigation_enabled: true,
        },
      }];
    });
  }, [analysisData?.bodyMovementDetections, bodyMovementMeaningNodes, masterSchemaMeaningNodes, narrativeAgentProfileMeaningNodes]);
  const masterSchemaMeaningEdges = useMemo<MeaningNetworkEdge[]>(
    () => {
      const edges: MeaningNetworkEdge[] = [];
      sceneMeaningNodes.forEach((sceneNode, index) => {
        const scene = meaningNetworkSceneSegments[index];
        if (!scene) return;
        masterSchemaMeaningNodes
          .filter((node) => meaningNetworkCanonicalNodeType(node.node_type) !== "scene" && meaningNetworkNodeOverlapsScene(node, scene))
          .slice(0, 70)
          .forEach((node) => {
            edges.push({
              edge_id: `edge:${node.node_id}:belongs:${sceneNode.node_id}`,
              source_node_id: node.node_id,
              target_node_id: sceneNode.node_id,
              edge_type: "belongs_to_scene",
              weight: node.maturity?.level === "raw_detected" ? 0.35 : 0.75,
              maturity: node.maturity,
              evidence_refs: node.evidence_refs,
              ui: {
                quick_confirm_enabled: true,
                copy_paste_enabled: true,
                update_enabled: true,
                source_navigation_enabled: true,
              },
            });
          });
      });
      const agentNodes = masterSchemaMeaningNodes.filter((node) => meaningNetworkCanonicalNodeType(node.node_type) === "narrative_agent");
      const objectNodes = masterSchemaMeaningNodes.filter((node) => node.node_type === "object");
      agentNodes.slice(0, 80).forEach((agent) => {
        objectNodes
          .filter((object) => {
            const agentTarget = String(agent.attributes?.target_id || "");
            const objectTarget = String(object.attributes?.target_id || "");
            return (
              (agentTarget && objectTarget && agentTarget === objectTarget) ||
              Math.abs(meaningNetworkEvidenceStart(agent.evidence_refs) - meaningNetworkEvidenceStart(object.evidence_refs)) <= 0.5
            );
          })
          .slice(0, 4)
          .forEach((object) => {
            edges.push({
              edge_id: `edge:${agent.node_id}:tracks:${object.node_id}`,
              source_node_id: agent.node_id,
              target_node_id: object.node_id,
              edge_type: "tracks_same_entity_as",
              weight: 0.78,
              maturity: agent.maturity,
              evidence_refs: [...(agent.evidence_refs || []), ...(object.evidence_refs || [])],
              ui: {
                quick_confirm_enabled: true,
                copy_paste_enabled: true,
                update_enabled: true,
                source_navigation_enabled: true,
              },
            });
          });
      });
      const speakerAssignmentNodes = masterSchemaMeaningNodes.filter(
        (node) => node.attributes?.category === "speaker_assignment",
      );
      speakerAssignmentNodes.forEach((assignment) => {
        const assignmentStart = meaningNetworkEvidenceStart(assignment.evidence_refs);
        const transcriptNode = transcriptMeaningNodes.find((node) => {
          const transcriptStart = meaningNetworkEvidenceStart(node.evidence_refs);
          return (
            (assignment.attributes?.target_id && node.attributes?.target_id === assignment.attributes.target_id) ||
            (normalizeAgentKey(node.attributes?.speaker_confirmation || node.attributes?.speaker) === normalizeAgentKey(assignment.label) &&
              Math.abs(transcriptStart - assignmentStart) <= 0.05)
          );
        });
        if (transcriptNode) {
          edges.push({
            edge_id: `edge:${transcriptNode.node_id}:speaker-assignment:${assignment.node_id}`,
            source_node_id: transcriptNode.node_id,
            target_node_id: assignment.node_id,
            edge_type: "has_speaker_assignment",
            weight: 1,
            maturity: assignment.maturity,
            evidence_refs: assignment.evidence_refs,
            ui: {
              quick_confirm_enabled: false,
              copy_paste_enabled: true,
              update_enabled: true,
              source_navigation_enabled: true,
            },
          });
        }
        const agentNode = narrativeAgentProfileMeaningNodes.find(
          (node) => normalizeAgentKey(node.label) === normalizeAgentKey(assignment.label),
        );
        if (transcriptNode && agentNode) {
          edges.push({
            edge_id: `edge:${transcriptNode.node_id}:spoken-by:${agentNode.node_id}`,
            source_node_id: transcriptNode.node_id,
            target_node_id: agentNode.node_id,
            edge_type: "spoken_by",
            weight: 1,
            maturity: assignment.maturity,
            evidence_refs: assignment.evidence_refs,
            ui: {
              quick_confirm_enabled: false,
              copy_paste_enabled: true,
              update_enabled: true,
              source_navigation_enabled: true,
            },
          });
        }
      });
      prosodyMeaningNodes.forEach((prosodyNode) => {
        const confirmedSpeaker = normalizeAgentKey(prosodyNode.attributes?.confirmed_speaker);
        if (!confirmedSpeaker) return;
        const agentNode = narrativeAgentProfileMeaningNodes.find(
          (node) => normalizeAgentKey(node.label) === confirmedSpeaker,
        );
        if (!agentNode) return;
        edges.push({
          edge_id: `edge:${prosodyNode.node_id}:prosody-of:${agentNode.node_id}`,
          source_node_id: prosodyNode.node_id,
          target_node_id: agentNode.node_id,
          edge_type: "prosody_of",
          weight: 1,
          maturity: prosodyNode.maturity,
          evidence_refs: prosodyNode.evidence_refs,
          ui: {
            quick_confirm_enabled: false,
            copy_paste_enabled: true,
            update_enabled: true,
            source_navigation_enabled: true,
          },
        });
        const prosodyRange = meaningNetworkEvidenceTimeRange(prosodyNode.evidence_refs);
        const utterance = transcriptMeaningNodes.find((node) => {
          const utteranceRange = meaningNetworkEvidenceTimeRange(node.evidence_refs);
          if (!prosodyRange || !utteranceRange) return false;
          const sameSpeaker = normalizeAgentKey(node.attributes?.speaker_confirmation || node.attributes?.speaker) === confirmedSpeaker;
          return sameSpeaker && utteranceRange.end >= prosodyRange.start && utteranceRange.start <= prosodyRange.end;
        });
        if (utterance) {
          edges.push({
            edge_id: `edge:${prosodyNode.node_id}:delivery-of:${utterance.node_id}`,
            source_node_id: prosodyNode.node_id,
            target_node_id: utterance.node_id,
            edge_type: "delivery_of",
            weight: 1,
            maturity: prosodyNode.maturity,
            evidence_refs: [...(prosodyNode.evidence_refs || []), ...(utterance.evidence_refs || [])],
            ui: { quick_confirm_enabled: false, copy_paste_enabled: true, update_enabled: true, source_navigation_enabled: true },
          });
        }
      });
      return edges;
    },
    [
      masterSchemaMeaningNodes,
      meaningNetworkSceneSegments,
      narrativeAgentProfileMeaningNodes,
      prosodyMeaningNodes,
      sceneMeaningNodes,
      transcriptMeaningNodes,
    ],
  );
  const meaningNetworkEdges = useMemo(
    () =>
      dedupeMeaningNetworkEdges([
        ...masterSchemaMeaningEdges,
        ...bodyMovementMeaningEdges,
        ...(continuityGraphProjection?.edges || []),
        ...((datasceneMeaningNetwork?.meaning_network?.edges || []) as MeaningNetworkEdge[]),
        ...draftMeaningNetworkEdges,
      ]),
    [bodyMovementMeaningEdges, continuityGraphProjection, datasceneMeaningNetwork, draftMeaningNetworkEdges, masterSchemaMeaningEdges],
  );
  const reviewableMeaningNetworkNodes = useMemo(
    () =>
      meaningNetworkNodes
        .filter((node) =>
          [
            "characters_in_scene",
            "scene_speakers",
            "diagnostics",
            "scene_timeline",
            "master_schema_narrative_agents",
            "master_schema_objects",
            "master_schema_evidence",
            "spoken_word",
            "prosody",
            "body_movement",
            "matcher_review",
            "open_topology_som_matcher",
            "meaning_network_presence",
            "narrative_agent_continuity",
            "analyst_added_nodes",
            "analyst_pasted_nodes",
          ].includes(String(node.ui?.display_group || "")),
        )
        .sort((left, right) => meaningNetworkEvidenceStart(left.evidence_refs) - meaningNetworkEvidenceStart(right.evidence_refs)),
    [meaningNetworkNodes],
  );
  const reviewableMeaningNetworkEdges = useMemo(
    () =>
      meaningNetworkEdges
        .filter((edge) => ["co_occurs_with", "belongs_to_scene", "copy_of_anchor", "tracks_same_entity_as", "has_speaker_assignment", "spoken_by", "prosody_of", "behavioral_supports", "traceable_similarity", "constellational_match_candidate"].includes(edge.edge_type) || isMatcherSomMeaningEdge(edge))
        .sort((left, right) => meaningNetworkEvidenceStart(left.evidence_refs) - meaningNetworkEvidenceStart(right.evidence_refs)),
    [meaningNetworkEdges],
  );
  const matcherSomMeaningNodes = useMemo(
    () =>
      meaningNetworkNodes
        .filter(isMatcherSomMeaningNode)
        .sort((left, right) => {
          const confidenceDelta = Number(right.maturity?.confidence || 0) - Number(left.maturity?.confidence || 0);
          if (confidenceDelta !== 0) return confidenceDelta;
          return meaningNetworkEvidenceStart(left.evidence_refs) - meaningNetworkEvidenceStart(right.evidence_refs);
        })
        .slice(0, 24),
    [meaningNetworkNodes],
  );
  const matcherSomMeaningEdges = useMemo(
    () =>
      meaningNetworkEdges
        .filter(isMatcherSomMeaningEdge)
        .sort((left, right) => Number(right.weight || 0) - Number(left.weight || 0))
        .slice(0, 24),
    [meaningNetworkEdges],
  );
  const focusedMeaningNetworkScene = useMemo(
    () =>
      focusedMeaningNetworkSceneKey
        ? meaningNetworkSceneSegments.find((scene, index) => meaningNetworkSceneKey(scene, index) === focusedMeaningNetworkSceneKey)
        : null,
    [focusedMeaningNetworkSceneKey, meaningNetworkSceneSegments],
  );
  const visibleMeaningNetworkNodes = useMemo(
    () => {
      const categoryVisible = meaningNetworkNodes.filter((node) => {
        const lane = meaningNetworkLaneForNode(node, meaningNetworkLanes);
        if (lane.group_id && collapsedMeaningNetworkGroups[lane.group_id]) return false;
        if (!meaningNetworkReviewOverlayVisible && lane.semantic_role === "review") return false;
        if (meaningNetworkViewMode === "graph" && meaningNetworkCanonicalNodeType(node.node_type) !== "scene" && !meaningNetworkEvidenceTimeRange(node.evidence_refs)) return false;
        return true;
      });
      if (!focusedMeaningNetworkScene) return categoryVisible;
      const focusedSceneNodeId = `scene:${meaningNetworkSceneKey(focusedMeaningNetworkScene)}`;
      return categoryVisible.filter(
        (node) =>
          node.node_id === focusedSceneNodeId ||
          (meaningNetworkCanonicalNodeType(node.node_type) !== "scene" && meaningNetworkNodeOverlapsScene(node, focusedMeaningNetworkScene)),
      );
    },
    [collapsedMeaningNetworkGroups, focusedMeaningNetworkScene, meaningNetworkLanes, meaningNetworkNodes, meaningNetworkReviewOverlayVisible, meaningNetworkViewMode],
  );
  const visibleMeaningNetworkEdges = useMemo(
    () => {
      const visibleIds = new Set(visibleMeaningNetworkNodes.map((node) => node.node_id));
      if (!focusedMeaningNetworkScene) {
        return meaningNetworkEdges.filter((edge) => visibleIds.has(edge.source_node_id) && visibleIds.has(edge.target_node_id));
      }
      return meaningNetworkEdges.filter(
        (edge) =>
          (visibleIds.has(edge.source_node_id) && visibleIds.has(edge.target_node_id)) ||
          meaningNetworkEvidenceStart(edge.evidence_refs) >= focusedMeaningNetworkScene.start &&
            meaningNetworkEvidenceStart(edge.evidence_refs) <= focusedMeaningNetworkScene.end,
      );
    },
    [focusedMeaningNetworkScene, meaningNetworkEdges, visibleMeaningNetworkNodes],
  );
  const hasMeaningPlotSurface =
    instructions.length > 0 ||
    narrativeAgentProfiles.length > 0 ||
    narrativeLensReadings.length > 0 ||
    characterPathReadings.length > 0 ||
    meaningNetworkNodes.length > 0;
  const sceneSegmentsAreDerived = sourceSceneSegments.length === 0 && sceneSegments.length > 0;
  const activeScene = sceneSegments[activeSceneIndex] || sceneSegments[0];
  const activeSceneKey = activeScene
    ? String(activeScene.scene_index ?? activeSceneIndex + 1)
    : "scene-1";
  const activeMeaningNetworkScene =
    (focusedMeaningNetworkSceneKey
      ? meaningNetworkSceneSegments.find((scene, index) => meaningNetworkSceneKey(scene, index) === focusedMeaningNetworkSceneKey)
      : null) ||
    meaningNetworkSceneSegments[activeSceneIndex] ||
    meaningNetworkSceneSegments[0];
  const activeMeaningNetworkSceneIndex = activeMeaningNetworkScene
    ? Math.max(0, meaningNetworkSceneSegments.indexOf(activeMeaningNetworkScene))
    : 0;
  const activeMeaningSceneCard = meaningSceneCards[activeMeaningNetworkSceneIndex];
  const activeSceneFrameworkProjection = theorySceneProjection(
    activeLens,
    activeMeaningNetworkSceneIndex,
    meaningNetworkSceneSegments.length,
  );
  const activeSceneTheoryDraftKey = `${activeLens}:${activeMeaningNetworkScene ? meaningNetworkSceneKey(activeMeaningNetworkScene, activeMeaningNetworkSceneIndex) : "none"}`;
  const activeSceneGovernedTheoryReading = governedTheorySceneReadings.get(activeSceneTheoryDraftKey);
  const activeSceneTheoryDraft = meaningNetworkTheorySceneDrafts[activeSceneTheoryDraftKey]
    ?? activeSceneGovernedTheoryReading
    ?? activeSceneFrameworkProjection.description;
  const activeSceneTheoryReadings = activeMeaningNetworkScene
    ? activeNarrativeLensReadings.filter((reading) => {
        const start = readingStartSeconds(reading);
        const end = Math.max(readingEndSeconds(reading), start);
        return end >= activeMeaningNetworkScene.start && start <= activeMeaningNetworkScene.end;
      })
    : [];
  const activeSceneShotNodes = activeMeaningNetworkScene
    ? masterSchemaMeaningNodes.filter((node) => node.node_type === "shot" && meaningNetworkNodeOverlapsScene(node, activeMeaningNetworkScene))
    : [];
  const activeSceneActReading = activeSceneTheoryReadings.find((reading) => /\bact\b/i.test(`${reading.reading_type || ""} ${reading.claim_label || ""}`));
  const activeSceneSequenceReading = activeSceneTheoryReadings.find((reading) => /sequence|phase|stage|movement/i.test(`${reading.reading_type || ""} ${reading.claim_label || ""}`));
  const activeSceneNarrativeAgentNodes = activeMeaningNetworkScene
    ? [...new Map(meaningNetworkNodes
        .filter((node) =>
          meaningNetworkCanonicalNodeType(node.node_type) === "narrative_agent" &&
          meaningNetworkNodeOverlapsScene(node, activeMeaningNetworkScene),
        )
        .map((node) => [normalizeAgentKey(node.label) || node.node_id, node] as const)).values()]
    : [];
  const activeSceneInteractionNodes = activeMeaningNetworkScene
    ? meaningNetworkNodes.filter((node) =>
        ["interaction", "action", "body_movement"].includes(meaningNetworkCanonicalNodeType(node.node_type)) &&
        meaningNetworkNodeOverlapsScene(node, activeMeaningNetworkScene),
      )
    : [];
  const activeSceneAgentIds = new Set(activeMeaningNetworkScene
    ? meaningNetworkNodes.filter((node) =>
        meaningNetworkCanonicalNodeType(node.node_type) === "narrative_agent" &&
        meaningNetworkNodeOverlapsScene(node, activeMeaningNetworkScene),
      ).map((node) => node.node_id)
    : []);
  const activeSceneInteractionEdges = activeMeaningNetworkScene
    ? meaningNetworkEdges.filter((edge) => {
        if (!activeSceneAgentIds.has(edge.source_node_id) && !activeSceneAgentIds.has(edge.target_node_id)) return false;
        const range = meaningNetworkEvidenceTimeRange(edge.evidence_refs);
        return !range || (range.end >= activeMeaningNetworkScene.start && range.start <= activeMeaningNetworkScene.end);
      })
    : [];
  useEffect(() => {
    const cursorSceneIndex = meaningNetworkSceneSegments.findIndex((scene) =>
      meaningNetworkCursorSeconds >= scene.start && meaningNetworkCursorSeconds <= scene.end,
    );
    if (meaningNetworkViewMode === "graph" && focusedMeaningNetworkSceneKey) setFocusedMeaningNetworkSceneKey(null);
    if (cursorSceneIndex < 0 || cursorSceneIndex === activeMeaningNetworkSceneIndex) return;
    setActiveSceneIndex(cursorSceneIndex);
  }, [activeMeaningNetworkSceneIndex, focusedMeaningNetworkSceneKey, meaningNetworkCursorSeconds, meaningNetworkSceneSegments, meaningNetworkViewMode]);
  const meaningNetworkTimelineDuration = useMemo(
    () => {
      const mediaDuration = Number(sourceMediaMetadata?.duration_seconds || 0);
      const sceneEnd = Math.max(0, ...sceneSegments.map((scene) => Number(scene.end || 0)));
      const nodeEnd = Math.max(
        0,
        ...meaningNetworkNodes.map((node) => meaningNetworkNodeEnd(node)),
      );
      const duration = Math.max(mediaDuration, sceneEnd, nodeEnd, 1);
      return Number.isFinite(duration) && duration > 0 ? duration : 1;
    },
    [meaningNetworkNodes, sceneSegments, sourceMediaMetadata?.duration_seconds],
  );
  const meaningNetworkLayoutSceneFallback = useMemo(() => {
    const sceneForFocusedLayout =
      focusedMeaningNetworkSceneKey || meaningNetworkViewMode === "scene_timeline"
        ? activeMeaningNetworkScene
        : null;
    return sceneForFocusedLayout
      ? {
          start: Number(sceneForFocusedLayout.start || 0),
          end: Number(sceneForFocusedLayout.end || sceneForFocusedLayout.start || 0),
        }
      : null;
  }, [activeMeaningNetworkScene, focusedMeaningNetworkSceneKey, meaningNetworkViewMode]);
  const meaningNetworkGraph = useMemo(
    () => meaningNetworkGraphLayout(
      visibleMeaningNetworkNodes,
      visibleMeaningNetworkEdges,
      meaningNetworkLanes,
      meaningNetworkPresenceOverrides,
      meaningNetworkLayoutSceneFallback,
      { start: 0, end: meaningNetworkTimelineDuration },
      meaningNetworkSceneSegments,
      activeLens,
    ),
    [activeLens, meaningNetworkLanes, meaningNetworkLayoutSceneFallback, meaningNetworkPresenceOverrides, meaningNetworkSceneSegments, meaningNetworkTimelineDuration, visibleMeaningNetworkEdges, visibleMeaningNetworkNodes],
  );
  const meaningNetworkCursorX = useMemo(() => {
    const span = Math.max(0.001, meaningNetworkGraph.temporalEnd - meaningNetworkGraph.temporalStart);
    const ratio = Math.min(1, Math.max(0, (meaningNetworkCursorSeconds - meaningNetworkGraph.temporalStart) / span));
    return 80 + ratio * Math.max(meaningNetworkGraph.width - 160, 1);
  }, [meaningNetworkCursorSeconds, meaningNetworkGraph.temporalEnd, meaningNetworkGraph.temporalStart, meaningNetworkGraph.width]);
  const activeMeaningNetworkNodesAtCursor = useMemo(
    () => visibleMeaningNetworkNodes.filter((node) => {
      const range = meaningNetworkEvidenceTimeRange(node.evidence_refs);
      if (!range) return false;
      if (range.end > range.start) {
        return meaningNetworkCursorSeconds >= range.start && meaningNetworkCursorSeconds <= range.end;
      }
      return Math.abs(meaningNetworkCursorSeconds - range.start) <= 0.001;
    }),
    [meaningNetworkCursorSeconds, visibleMeaningNetworkNodes],
  );
  const activeMeaningNetworkNodeIdsAtCursor = useMemo(
    () => new Set(activeMeaningNetworkNodesAtCursor.map((node) => node.node_id)),
    [activeMeaningNetworkNodesAtCursor],
  );

  useEffect(() => {
    if (meaningNetworkViewMode !== "graph") return;
    const viewport = meaningNetworkGraphScrollRef.current;
    if (!viewport) return;
    const frame = window.requestAnimationFrame(() => {
      const cursorLeft = meaningNetworkCursorX * meaningNetworkZoom;
      viewport.scrollTo({
        left: Math.max(0, cursorLeft - viewport.clientWidth / 2),
        // Clock-follow is horizontal only. Vertical movement changes the
        // analyst's semantic lane and made lower-row navigation jump upward.
        top: viewport.scrollTop,
        behavior: "auto",
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeMeaningNetworkNodesAtCursor, meaningNetworkCursorX, meaningNetworkGraph.positions, meaningNetworkViewMode, meaningNetworkZoom]);
  const activeSceneMeaningNodes = useMemo(
    () =>
      activeMeaningNetworkScene
        ? meaningNetworkNodes.filter((node) => meaningNetworkCanonicalNodeType(node.node_type) !== "scene" && meaningNetworkNodeOverlapsScene(node, activeMeaningNetworkScene))
        : [],
    [activeMeaningNetworkScene, meaningNetworkNodes],
  );
  const characterTimelineNodes = useMemo(
    () =>
      meaningNetworkNodes
        .filter((node) => ["narrative_agent", "character", "identity"].includes(meaningNetworkCanonicalNodeType(node.node_type)))
        .sort((left, right) => meaningNetworkEvidenceStart(left.evidence_refs) - meaningNetworkEvidenceStart(right.evidence_refs)),
    [meaningNetworkNodes],
  );
  const characterTimelineGroups = useMemo(
    () => {
      const groups = new Map<string, MeaningNetworkNode[]>();
      const canonicalLabel = (rawLabel: string) => {
        const normalized = normalizeAgentKey(rawLabel);
        const matchedProfile = narrativeAgentProfiles.find((profile) =>
          narrativeAgentProfileAliases(profile).some(
            (alias) =>
              alias === normalized ||
              normalized.includes(alias) ||
              alias.includes(normalized),
          ),
        );
        return matchedProfile?.narrative_agent_name || rawLabel;
      };
      narrativeAgentProfiles.forEach((profile) => {
        const label = profile.narrative_agent_name;
        if (label) groups.set(normalizeAgentKey(label), []);
      });
      characterTimelineNodes.forEach((node) => {
        const rawLabel =
          renamedMeaningNetworkMarkers[node.node_id] ||
          node.label ||
          "Unknown narrative agent";
        const label = canonicalLabel(rawLabel);
        const key = normalizeAgentKey(label);
        const existing = groups.get(key) || [];
        const hasSourceTime = (node.evidence_refs || []).some(
          (reference) =>
            reference.time_range &&
            Number.isFinite(Number(reference.time_range.start)),
        );
        if (hasSourceTime) existing.push(node);
        groups.set(key, existing);
      });
      return [...groups.entries()].map(([key, nodes]) => ({
        key,
        label:
          narrativeAgentProfiles.find(
            (profile) => normalizeAgentKey(profile.narrative_agent_name) === key,
          )?.narrative_agent_name ||
          canonicalLabel(
            renamedMeaningNetworkMarkers[nodes[0]?.node_id || ""] ||
              nodes[0]?.label ||
              "Unknown narrative agent",
          ),
        nodes: nodes.sort(
          (left, right) =>
            meaningNetworkEvidenceStart(left.evidence_refs) -
            meaningNetworkEvidenceStart(right.evidence_refs),
        ),
      }));
    },
    [characterTimelineNodes, narrativeAgentProfiles, renamedMeaningNetworkMarkers],
  );
  const continuityLaneRows = useMemo(
    () =>
      meaningNetworkContinuityRows(
        meaningNetworkEdges,
        meaningNetworkNodes,
        renamedMeaningNetworkMarkers,
      ),
    [meaningNetworkEdges, meaningNetworkNodes, renamedMeaningNetworkMarkers],
  );
  const narrativeAgentAppearanceRows = useMemo(
    () => narrativeAgentAppearanceReviewRows(characterTimelineGroups),
    [characterTimelineGroups],
  );
  const narrativeAgentSemanticReadinessRows = useMemo(
    () => narrativeAgentSemanticReadinessRowsFromAppearances(narrativeAgentAppearanceRows),
    [narrativeAgentAppearanceRows],
  );
  const plotInstructions = useMemo(
    () =>
      instructions
        .filter((instruction) => PLOT_FAMILIES.has(instruction.target_label_family))
        .filter((instruction) => plotLensTerms(instruction, activeLens).length > 0)
        .sort((left, right) => secondsFromInstruction(left) - secondsFromInstruction(right)),
    [instructions, activeLens],
  );

  useEffect(() => {
    if (sceneSegments.length === 0) {
      setActiveSceneIndex(0);
      return;
    }
    if (activeSceneIndex >= sceneSegments.length) {
      setActiveSceneIndex(sceneSegments.length - 1);
    }
  }, [activeSceneIndex, sceneSegments.length]);
  const characterInstructions = useMemo(
    () =>
      instructions
        .filter((instruction) => CHARACTER_FAMILIES.has(instruction.target_label_family))
        .filter((instruction) => plotLensTerms(instruction, activeLens).length > 0)
        .sort((left, right) => supportScore(right) - supportScore(left)),
    [instructions, activeLens],
  );

  const navigateToInstruction = useCallback((instruction: SecondOrderLabelInstruction) => {
    if (!selectedVideoId) {
      return;
    }
    openVideoAtTime(selectedVideoId, secondsFromInstruction(instruction));
  }, [selectedVideoId]);

  const navigateToReading = useCallback((reading: InterpretiveReading) => {
    if (!selectedVideoId) {
      return;
    }
    openVideoAtTime(selectedVideoId, readingStartSeconds(reading));
  }, [selectedVideoId]);

  const meaningNetworkVerificationRange = useCallback((
    item: Partial<MeaningNetworkNode> & { evidence_refs?: MeaningNetworkEvidenceRef[] },
  ): MeaningNetworkVerificationRange | null => {
    if (item.node_id && item.node_type && item.label && meaningNetworkPresenceOverrides[item.node_id]) {
      const range = meaningNetworkPresenceRange(
        item as MeaningNetworkNode,
        meaningNetworkPresenceOverrides,
        null,
      );
      return {
        start: range.start,
        end: range.end,
        range_source: "presence_override",
        source_verification_status: "source_time_resolved",
        source_evidence_refs: item.evidence_refs || [],
        source_traceback_refs: meaningNetworkTracebackRefs(item.evidence_refs),
        source_types: meaningNetworkSourceTypes(item.evidence_refs),
      };
    }
    const evidenceMatch = meaningNetworkTimedEvidenceRef(item.evidence_refs);
    if (evidenceMatch) {
      return {
        ...evidenceMatch.range,
        range_source: "evidence_ref",
        source_verification_status: "source_time_resolved",
        source_evidence_refs: item.evidence_refs || [evidenceMatch.ref],
        source_traceback_refs: meaningNetworkTracebackRefs(item.evidence_refs),
        source_types: meaningNetworkSourceTypes(item.evidence_refs),
      };
    }
    return null;
  }, [meaningNetworkPresenceOverrides]);

  const navigateToMeaningNetworkEvidence = useCallback(
    (item: Partial<MeaningNetworkNode & MeaningNetworkEdge> & { evidence_refs?: MeaningNetworkEvidenceRef[] }) => {
      if (!selectedVideoId) {
        return;
      }
      const range = meaningNetworkVerificationRange(item);
      if (range) {
        setMeaningNetworkCursorSeconds(range.start);
        openVideoAtTime(selectedVideoId, range.start);
        eventBus.emit("meaningNetworkSourceVerified", {
          videoId: selectedVideoId,
          node_id: item.node_id,
          timestamp: range.start,
          end_timestamp: range.end,
          range_source: range.range_source,
          source_verification_status: range.source_verification_status,
          source_evidence_refs: range.source_evidence_refs,
          source_traceback_refs: range.source_traceback_refs,
          source_types: range.source_types,
          source: "meaning_network_node_verification",
        });
        return;
      }
      eventBus.emit("meaningNetworkSourceAnchorMissing", {
        videoId: selectedVideoId,
        node_id: item.node_id,
        edge_id: item.edge_id,
        evidenceRefs: item.evidence_refs || [],
        fallbackPanel: "MeaningNetworkSheet",
        generic_master_schema_view_opened: false,
      });
      if (item.node_id) {
        const node = meaningNetworkNodes.find((candidate) => candidate.node_id === item.node_id);
        if (node) {
          setSelectedMeaningNetworkNodeId(node.node_id);
          setMeaningNetworkSheet({ kind: "node", node });
        }
      } else if (item.edge_id) {
        const edge = meaningNetworkEdges.find((candidate) => candidate.edge_id === item.edge_id);
        if (edge) {
          setMeaningNetworkSheet({ kind: "edge", edge });
        }
      }
    },
    [meaningNetworkEdges, meaningNetworkNodes, meaningNetworkVerificationRange, selectedVideoId],
  );

  const openMeaningNetworkNodeInspector = useCallback((node: MeaningNetworkNode) => {
    setSelectedMeaningNetworkNodeId(node.node_id);
    setMeaningNetworkSheet({ kind: "node", node });
    eventBus.emit("meaningNetworkSheetOpened", {
      videoId: selectedVideoId,
      kind: "node",
      node_id: node.node_id,
      node_type: node.node_type,
      source_navigation_first: true,
      generic_narrative_agent_view_opened: false,
    });
  }, [selectedVideoId]);

  const openMeaningNetworkEdgeInspector = useCallback((edge: MeaningNetworkEdge) => {
    setMeaningNetworkSheet({ kind: "edge", edge });
    eventBus.emit("meaningNetworkSheetOpened", {
      videoId: selectedVideoId,
      kind: "edge",
      edge_id: edge.edge_id,
      edge_type: edge.edge_type,
      source_navigation_first: true,
      generic_narrative_agent_view_opened: false,
    });
  }, [selectedVideoId]);

  const openNarrativeAgentAnnotationCardForRequest = useCallback((request: {
    nodeId?: string;
    label?: string;
    sourcePanel?: string;
  }) => {
    const requestedNodeId = String(request.nodeId || "").trim();
    const requestedLabel = normalizeAgentKey(request.label);
    const node = meaningNetworkNodes.find((candidate) => requestedNodeId && candidate.node_id === requestedNodeId)
      || meaningNetworkNodes.find((candidate) => {
        if (!requestedLabel || !isNarrativeAgentMeaningNode(candidate)) return false;
        const candidateKeys = narrativeAgentAnnotationCardMatchKeys(candidate, renamedMeaningNetworkMarkers);
        return candidateKeys.some((key) => key === requestedLabel);
      })
      || (requestedNodeId
        ? meaningNetworkNodes.find((candidate) => {
          const candidateKeys = narrativeAgentAnnotationCardMatchKeys(candidate, renamedMeaningNetworkMarkers);
          return candidateKeys.some((key) => requestedNodeId.includes(key) || key.includes(requestedNodeId));
        })
        : undefined);
    if (!node) {
      setSelectedMeaningNetworkNodeId("");
      setMeaningNetworkSheet(null);
      eventBus.emit("meaningNetworkNarrativeAgentFocusUnresolved", {
        videoId: selectedVideoId,
        requested_node_id: requestedNodeId,
        requested_label: String(request.label || "").trim(),
        opened_from: request.sourcePanel || "NarrativeAgentPanel",
      });
      return;
    }
    setMeaningNetworkViewMode("graph");
    setSelectedMeaningNetworkNodeId(node.node_id);
    setMeaningNetworkSheet({ kind: "node", node });
    eventBus.emit("meaningNetworkNarrativeAgentAnnotationCardOpened", {
      videoId: selectedVideoId,
      node_id: node.node_id,
      label: renamedMeaningNetworkMarkers[node.node_id] || node.label,
      opened_from: request.sourcePanel || "NarrativeAgentPanel",
      generic_narrative_agent_view_opened: false,
    });
  }, [meaningNetworkNodes, renamedMeaningNetworkMarkers, selectedVideoId]);

  useEffect(() => {
    if (!focusNarrativeAgentNodeId && !focusNarrativeAgentLabel) return;
    openNarrativeAgentAnnotationCardForRequest({
      nodeId: focusNarrativeAgentNodeId,
      label: focusNarrativeAgentLabel,
      sourcePanel: "NarrativeAgentPanel",
    });
  }, [focusNarrativeAgentLabel, focusNarrativeAgentNodeId, openNarrativeAgentAnnotationCardForRequest]);

  useEffect(() => {
    const handler = (payload: {
      videoId?: string;
      nodeId?: string;
      label?: string;
      sourcePanel?: string;
    }) => {
      if (payload?.videoId && selectedVideoId && payload.videoId !== selectedVideoId) return;
      openNarrativeAgentAnnotationCardForRequest(payload || {});
    };
    eventBus.on("narrativeAgentGraphAnnotationCardRequested", handler);
    return () => eventBus.off("narrativeAgentGraphAnnotationCardRequested", handler);
  }, [openNarrativeAgentAnnotationCardForRequest, selectedVideoId]);

  const openSpecificNarrativeAgentStoryline = useCallback((node: MeaningNetworkNode) => {
    eventBus.emit("openPanelRequest", {
      panelType: "ManualIdentification",
      panelProps: selectedVideoId
        ? {
            videoId: selectedVideoId,
            narrativeAgentNodeId: node.node_id,
            narrativeAgentLabel: renamedMeaningNetworkMarkers[node.node_id] || node.label,
            narrativeAgentStorylineLeaf: true,
            openAsFocusedLeaf: true,
          }
        : {},
    });
    eventBus.emit("meaningNetworkSpecificStorylineOpened", {
      videoId: selectedVideoId,
      node_id: node.node_id,
      label: renamedMeaningNetworkMarkers[node.node_id] || node.label,
      opened_from: "meaning_network_node_sheet",
      generic_narrative_agent_view_opened: false,
    });
  }, [renamedMeaningNetworkMarkers, selectedVideoId]);

  const openMeaningNetworkTraceback = useCallback((
    item: MeaningNetworkNode | MeaningNetworkEdge,
    kind: "node" | "edge",
  ) => {
    const evidenceRefs = item.evidence_refs || [];
    const payload = {
      videoId: selectedVideoId,
      sourcePanel: "MeaningNetwork",
      claim_id: kind === "node" ? (item as MeaningNetworkNode).node_id : (item as MeaningNetworkEdge).edge_id,
      claim_label: kind === "node"
        ? renamedMeaningNetworkMarkers[(item as MeaningNetworkNode).node_id] || (item as MeaningNetworkNode).label
        : (item as MeaningNetworkEdge).edge_type,
      claim_type: kind === "node" ? (item as MeaningNetworkNode).node_type : "meaning_network_edge",
      claim_status: String(item.maturity?.level || "reviewable"),
      maturity_level: String(item.maturity?.level || "candidate"),
      authority_level: String(item.maturity?.authority || "meaning_network"),
      authority_source: "MeaningNetwork",
      review_status: "reviewable",
      source_refs: {
        evidence_refs: evidenceRefs,
        traceback_record_ids: meaningNetworkTracebackRefs(evidenceRefs),
      },
      sourceItem: item as Record<string, unknown>,
    };
    eventBus.emit("openPanelRequest", {
      panelType: "TracebackDrawer",
      panelProps: { payload },
    });
    eventBus.emit("tracebackOpenRequested", payload);
  }, [renamedMeaningNetworkMarkers, selectedVideoId]);

  const openMeaningNetworkNodeContextMenu = useCallback((
    event: React.MouseEvent<SVGGElement | SVGRectElement | SVGCircleElement>,
    node: MeaningNetworkNode,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setSelectedMeaningNetworkNodeId(node.node_id);
    setMeaningNetworkContextMenu({
      x: event.clientX,
      y: event.clientY,
      kind: "node",
      node,
    });
  }, []);

  const openMeaningNetworkEdgeContextMenu = useCallback((
    event: React.MouseEvent<SVGGElement | SVGLineElement>,
    edge: MeaningNetworkEdge,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setMeaningNetworkContextMenu({
      x: event.clientX,
      y: event.clientY,
      kind: "edge",
      edge,
    });
  }, []);

  const runMeaningNetworkMatcher = useCallback(async (
    item: MeaningNetworkNode | MeaningNetworkEdge,
    kind: "node" | "edge",
  ) => {
    if (!selectedVideoId) {
      setMeaningNetworkMatcherQueue({
        anchorKind: kind,
        anchorId: kind === "node" ? (item as MeaningNetworkNode).node_id : (item as MeaningNetworkEdge).edge_id,
        anchorLabel: kind === "node" ? (item as MeaningNetworkNode).label : (item as MeaningNetworkEdge).edge_type,
        requestId: "",
        loading: false,
        error: "Select an analysed video before using Matcher.",
        candidates: [],
      });
      return;
    }
    const node = kind === "node" ? item as MeaningNetworkNode : null;
    const edge = kind === "edge" ? item as MeaningNetworkEdge : null;
    const sourceNode = edge
      ? meaningNetworkNodes.find((candidate) => candidate.node_id === edge.source_node_id)
      : node;
    const targetNode = edge
      ? meaningNetworkNodes.find((candidate) => candidate.node_id === edge.target_node_id)
      : null;
    const anchorId = node?.node_id || edge?.edge_id || `meaning-network:${Date.now()}`;
    const anchorLabel = node
      ? renamedMeaningNetworkMarkers[node.node_id] || node.label
      : `${sourceNode ? renamedMeaningNetworkMarkers[sourceNode.node_id] || sourceNode.label : edge?.source_node_id} -> ${
          targetNode ? renamedMeaningNetworkMarkers[targetNode.node_id] || targetNode.label : edge?.target_node_id
        }`;
    const refs = item.evidence_refs || [];
    const range = meaningNetworkEvidenceTimeRange(refs);
    const attributes = node?.attributes || {};
    const geometry = attributes.geometry || attributes.bbox || attributes.roi || null;
    const requestId = `meaning-network-match:${Date.now()}:${anchorId}`;
    setMeaningNetworkMatcherSelections({});
    setMeaningNetworkMatcherPresenceFacets({});
    setMeaningNetworkMatcherView("visual");
    setMeaningNetworkMatcherQueue({
      anchorKind: kind,
      anchorId,
      anchorLabel,
      requestId,
      loading: true,
      candidates: [],
    });
    setMeaningNetworkContextMenu(null);
    try {
      const result = await apiService.matchEvidenceProliferation(selectedVideoId, {
        request_id: requestId,
        created_at: new Date().toISOString(),
        video_id: selectedVideoId,
        evidence: {
          overlay_key: anchorId,
          label: anchorLabel,
          source_label: anchorLabel,
          category: node?.node_type || edge?.edge_type || "meaning_network",
          source_panel: "MeaningNetwork",
          source_node_id: node?.node_id,
          source_edge_id: edge?.edge_id,
          source_track_id: attributes.source_track_id || attributes.target_id,
          geometry,
          interval: range ? { start: range.start, end: range.end } : undefined,
          evidence_refs: refs,
        },
        scope: "same_video_open_topology",
        target: node ? meaningNetworkMatcherTargetForNode(node) : "interaction",
        governance: {
          manual_correction_wins: true,
          source_anchor_required_for_promotion: true,
          candidate_only_until_decision: true,
          matcher_review_projection: true,
          open_topology_som: true,
        },
      });
      setMeaningNetworkMatcherQueue({
        anchorKind: kind,
        anchorId,
        anchorLabel,
        requestId: result.request_id || requestId,
        loading: false,
        candidates: result.candidates || [],
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Matcher request failed";
      setMeaningNetworkMatcherQueue({
        anchorKind: kind,
        anchorId,
        anchorLabel,
        requestId,
        loading: false,
        error: message,
        candidates: [],
      });
    }
  }, [
    meaningNetworkNodes,
    renamedMeaningNetworkMarkers,
    selectedVideoId,
  ]);

  const changeMeaningNetworkZoom = useCallback((delta: number) => {
    setMeaningNetworkZoom((current) => {
      const next = Math.round((current + delta) * 100) / 100;
      return Math.min(2.75, Math.max(0.45, next));
    });
  }, []);

  const meaningNetworkSecondsFromPointer = useCallback((event: React.PointerEvent<SVGElement>) => {
    const svg = meaningNetworkGraphSvgRef.current;
    if (!svg) return meaningNetworkGraph.temporalStart;
    const rect = svg.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * meaningNetworkGraph.width;
    const span = Math.max(0.001, meaningNetworkGraph.temporalEnd - meaningNetworkGraph.temporalStart);
    const ratio = Math.min(1, Math.max(0, (x - 80) / Math.max(meaningNetworkGraph.width - 160, 1)));
    return meaningNetworkGraph.temporalStart + ratio * span;
  }, [meaningNetworkGraph.temporalEnd, meaningNetworkGraph.temporalStart, meaningNetworkGraph.width]);

  const seekMeaningNetworkCursor = useCallback((seconds: number) => {
    const safe = Math.max(0, Number(seconds || 0));
    setMeaningNetworkCursorSeconds(safe);
    if (selectedVideoId) {
      openVideoAtTime(selectedVideoId, safe);
    }
    eventBus.emit("meaningNetworkCursorChanged", {
      videoId: selectedVideoId,
      timestamp: safe,
      source: "meaning_network_timeline_cursor",
      synchronized_video: true,
    });
  }, [selectedVideoId]);

  const seekMeaningNetworkCursorFromPointer = useCallback((event: React.PointerEvent<SVGElement>) => {
    seekMeaningNetworkCursor(meaningNetworkSecondsFromPointer(event));
  }, [meaningNetworkSecondsFromPointer, seekMeaningNetworkCursor]);

  const persistMeaningNetworkPresenceInterval = useCallback(async (
    node: MeaningNetworkNode,
    range: { start: number; end: number },
  ) => {
    if (!selectedVideoId) return;
    const start = Math.max(0, Math.min(range.start, range.end));
    const end = Math.max(start + 0.05, Math.max(range.start, range.end));
    const now = new Date().toISOString();
    const existing = analysisData?.annotationCorrections || {};
    const lane = meaningNetworkLaneForNode(node, meaningNetworkLanes);
    const narrativeAgentProfileId =
      String(node.attributes?.narrative_agent_profile_id || node.attributes?.profile_id || "").trim() || undefined;
    const sourceVerification = meaningNetworkVerificationRange(node);
    const sourceEvidenceRefs = sourceVerification?.source_evidence_refs || node.evidence_refs || [];
    const sourceTracebackRefs =
      sourceVerification?.source_traceback_refs?.length
        ? sourceVerification.source_traceback_refs
        : meaningNetworkTracebackRefs(sourceEvidenceRefs);
    const interval: MeaningNetworkPresenceInterval = {
      id: `meaning-network-presence:${node.node_id}`,
      node_id: node.node_id,
      node_type: node.node_type,
      label: renamedMeaningNetworkMarkers[node.node_id] || node.label,
      narrative_agent_profile_id: narrativeAgentProfileId,
      master_schema_surface:
        narrativeAgentProfileId || isNarrativeAgentMeaningNode(node)
          ? "narrative_agent_profile_annotations"
          : String(node.attributes?.master_schema_surface || "master_schema_presence_intervals"),
      lane_id: String(node.attributes?.lane_id || lane.lane_id),
      presence_mode: String(node.attributes?.presence_mode || lane.presenceMode || meaningNetworkPresenceModeForNodeType(node.node_type)),
      start_seconds: Number(start.toFixed(3)),
      end_seconds: Number(end.toFixed(3)),
      authority_level: "manual_correction",
      source_panel: "MeaningNetwork",
      source_profile_surface: "NarrativeAgentProfiles",
      source_verification_status: sourceVerification?.source_verification_status || "source_time_resolved",
      source_range_source: sourceVerification?.range_source || "manual_interval",
      source_evidence_refs: sourceEvidenceRefs,
      source_traceback_refs: sourceTracebackRefs,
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
      updated_at: now,
      updated_by: "analyst",
    };
    const nextCorrectionsBase: AnnotationCorrections = {
      ...upsertMasterSchemaPresenceInterval(existing, interval, { now }),
      analysis_id: selectedVideoId,
    };
    const nextCorrections = retimeManualVisualAnnotationsFromPresenceInterval(
      nextCorrectionsBase,
      interval,
      { now },
    );
    await VideoService.saveAnnotationCorrections(selectedVideoId, nextCorrections);
    const refreshed = await VideoService.refreshAnalysis(selectedVideoId);
    setAnalysisData(refreshed);
    eventBus.emit("meaningNetworkPresenceIntervalCommitted", {
      videoId: selectedVideoId,
      interval,
      event_type: "master_schema_updated",
      update_source: "meaning_network_presence_drag",
      update_authority: "manual_correction",
      master_schema_surface: interval.master_schema_surface,
      narrative_agent_profile_id: interval.narrative_agent_profile_id,
      source_verification_status: interval.source_verification_status,
      source_range_source: interval.source_range_source,
      source_evidence_refs: interval.source_evidence_refs,
      source_traceback_refs: interval.source_traceback_refs,
      propagation_required: true,
      partial_propagation_allowed: false,
      affected_panels: ["meaning_network", "master_schema", "video_panel", "bbox_roi_panel", "scene_card_panel", "narrative_agent_panel"],
    });
    eventBus.emit("narrativeAgentProfilePresenceUpdated", {
      videoId: selectedVideoId,
      interval,
      profile_id: interval.narrative_agent_profile_id,
      source_panel: "MeaningNetwork",
      master_schema_surface: interval.master_schema_surface,
      source_verification_status: interval.source_verification_status,
      source_evidence_refs: interval.source_evidence_refs,
    });
    eventBus.emit("analysisCorrectionsChanged", selectedVideoId);
  }, [analysisData?.annotationCorrections, meaningNetworkLanes, meaningNetworkVerificationRange, renamedMeaningNetworkMarkers, selectedVideoId]);

  const beginMeaningNetworkPresenceDrag = useCallback((
    bar: MeaningNetworkPresenceBar,
    handle: MeaningNetworkPresenceDrag["handle"],
    event: React.PointerEvent<SVGGElement | SVGRectElement>,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setSelectedMeaningNetworkNodeId(bar.node.node_id);
    setMeaningNetworkPresenceDrag({
      nodeId: bar.node.node_id,
      handle,
      pointerId: event.pointerId,
      originSeconds: meaningNetworkSecondsFromPointer(event),
      originalStart: bar.start,
      originalEnd: bar.end,
      scrollLeft: meaningNetworkGraphScrollRef.current?.scrollLeft || 0,
      scrollTop: meaningNetworkGraphScrollRef.current?.scrollTop || 0,
    });
    setMeaningNetworkCursorSeconds(handle === "end" ? bar.end : bar.start);
  }, [meaningNetworkSecondsFromPointer]);

  const updateMeaningNetworkPresenceDrag = useCallback((event: React.PointerEvent<SVGSVGElement>) => {
    if (!meaningNetworkPresenceDrag) return;
    event.preventDefault();
    const seconds = meaningNetworkSecondsFromPointer(event);
    const delta = seconds - meaningNetworkPresenceDrag.originSeconds;
    const minDuration = 0.05;
    const maxEnd = Math.max(meaningNetworkTimelineDuration, meaningNetworkGraph.temporalEnd, meaningNetworkPresenceDrag.originalEnd + Math.abs(delta));
    let nextStart = meaningNetworkPresenceDrag.originalStart;
    let nextEnd = meaningNetworkPresenceDrag.originalEnd;
    if (meaningNetworkPresenceDrag.handle === "start") {
      nextStart = Math.min(meaningNetworkPresenceDrag.originalStart + delta, meaningNetworkPresenceDrag.originalEnd - minDuration);
    } else if (meaningNetworkPresenceDrag.handle === "end") {
      nextEnd = Math.max(meaningNetworkPresenceDrag.originalEnd + delta, meaningNetworkPresenceDrag.originalStart + minDuration);
    } else {
      nextStart = meaningNetworkPresenceDrag.originalStart + delta;
      nextEnd = meaningNetworkPresenceDrag.originalEnd + delta;
    }
    const shift = nextStart < 0 ? -nextStart : nextEnd > maxEnd ? maxEnd - nextEnd : 0;
    nextStart = Math.max(0, nextStart + shift);
    nextEnd = Math.max(nextStart + minDuration, nextEnd + shift);
    const scrubSeconds = meaningNetworkPresenceDrag.handle === "end" ? nextEnd : nextStart;
    setMeaningNetworkCursorSeconds(scrubSeconds);
    if (selectedVideoId) {
      publishSourceTime(selectedVideoId, scrubSeconds);
      eventBus.emit("meaningNetworkPresenceHandleScrubbed", {
        videoId: selectedVideoId,
        node_id: meaningNetworkPresenceDrag.nodeId,
        handle: meaningNetworkPresenceDrag.handle,
        start: nextStart,
        end: nextEnd,
        time: scrubSeconds,
        transient: true,
      });
    }
    setMeaningNetworkPresenceOverrides((current) => ({
      ...current,
      [meaningNetworkPresenceDrag.nodeId]: { start: nextStart, end: nextEnd },
    }));
    window.requestAnimationFrame(() => {
      const viewport = meaningNetworkGraphScrollRef.current;
      if (!viewport) return;
      viewport.scrollLeft = meaningNetworkPresenceDrag.scrollLeft;
      viewport.scrollTop = meaningNetworkPresenceDrag.scrollTop;
    });
  }, [meaningNetworkGraph.temporalEnd, meaningNetworkPresenceDrag, meaningNetworkSecondsFromPointer, meaningNetworkTimelineDuration, selectedVideoId]);

  const endMeaningNetworkPresenceDrag = useCallback(() => {
    if (!meaningNetworkPresenceDrag) return;
    const node = meaningNetworkNodes.find((item) => item.node_id === meaningNetworkPresenceDrag.nodeId);
    const range = meaningNetworkPresenceOverrides[meaningNetworkPresenceDrag.nodeId];
    setMeaningNetworkPresenceDrag(null);
    const changed = range && (
      Math.abs(range.start - meaningNetworkPresenceDrag.originalStart) > 0.01 ||
      Math.abs(range.end - meaningNetworkPresenceDrag.originalEnd) > 0.01
    );
    if (node && range && changed) {
      const committedTime = meaningNetworkPresenceDrag.handle === "end" ? range.end : range.start;
      setMeaningNetworkCursorSeconds(committedTime);
      if (selectedVideoId) {
        openVideoAtTime(selectedVideoId, committedTime);
        eventBus.emit("meaningNetworkPresenceClockCommitted", {
          videoId: selectedVideoId,
          node_id: node.node_id,
          handle: meaningNetworkPresenceDrag.handle,
          start: range.start,
          end: range.end,
          time: committedTime,
          source_sync_required: true,
          master_schema_proliferation_required: true,
        });
      }
      void persistMeaningNetworkPresenceInterval(node, range);
    }
  }, [meaningNetworkNodes, meaningNetworkPresenceDrag, meaningNetworkPresenceOverrides, persistMeaningNetworkPresenceInterval, selectedVideoId]);

  const handleMeaningNetworkWheelZoom = useCallback((event: React.WheelEvent<HTMLDivElement>) => {
    if (meaningNetworkViewMode !== "graph") {
      return;
    }
    event.preventDefault();
    changeMeaningNetworkZoom(event.deltaY < 0 ? 0.12 : -0.12);
  }, [changeMeaningNetworkZoom, meaningNetworkViewMode]);

  const resetMeaningNetworkReviewFrame = useCallback(() => {
    setMeaningNetworkSheet(null);
    setMeaningNetworkContextMenu(null);
    setSelectedMeaningNetworkNodeId(null);
    setMeaningNetworkViewMode("graph");
  }, []);

  const closeMeaningNetworkOverlay = useCallback(() => {
    setMeaningNetworkExpanded(false);
    setMeaningNetworkContextMenu(null);
    eventBus.emit("meaningNetworkOverlayClosed", {
      videoId: selectedVideoId,
      source: "in_panel_close",
    });
  }, [selectedVideoId]);

  useEffect(() => {
    if (dedicatedMeaningNetworkPanel || !meaningNetworkExpanded) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      closeMeaningNetworkOverlay();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [closeMeaningNetworkOverlay, dedicatedMeaningNetworkPanel, meaningNetworkExpanded]);

  const reportMeaningNetworkMaturitySave = useCallback((message: string, detail: string, status: "saved" | "staged" | "error" = "saved") => {
    setMeaningNetworkSaveFeedback({
      status,
      message,
      detail,
      updatedAt: new Date().toISOString(),
    });
  }, []);

  const quickConfirmMeaningNetworkNode = useCallback(async (node: MeaningNetworkNode) => {
    setConfirmedMeaningNetworkMarkers((current) => ({ ...current, [node.node_id]: true }));
    const sourceVerification = meaningNetworkVerificationRange(node);
    const sourceEvidenceRefs = sourceVerification?.source_evidence_refs || node.evidence_refs || [];
    const sourceTracebackRefs =
      sourceVerification?.source_traceback_refs?.length
        ? sourceVerification.source_traceback_refs
        : meaningNetworkTracebackRefs(sourceEvidenceRefs);
    const label = renamedMeaningNetworkMarkers[node.node_id] || node.label;
    const projectionTargets = [
      "master_schema",
      "meaning_network",
      "narrative_agent_cards",
      "video_panel",
      "bbox_roi_panel",
      "scene_card_panel",
      "traceback",
    ];
    const now = new Date().toISOString();
    let decision: ProliferationDecision | null = null;
    if (selectedVideoId) {
      const existing = analysisData?.annotationCorrections || {};
      decision = {
        decision_id: `meaning-network-quick-confirm:${node.node_id}`,
        candidate_id: node.node_id,
        request_id: `meaning-network:${selectedVideoId}`,
        decision: "confirmed",
        authority_level: "manual_confirmation",
        source_panel: "MeaningNetwork",
        source_verification_status: sourceVerification?.source_verification_status || "source_anchor_missing",
        source_range_source: sourceVerification?.range_source,
        candidate_label: node.label,
        applied_label: label,
        target_evidence_id: sourceEvidenceRefs[0]?.evidence_id || node.node_id,
        source_anchors: sourceVerification
          ? [
              {
                start_seconds: Number(sourceVerification.start.toFixed(3)),
                end_seconds: Number(sourceVerification.end.toFixed(3)),
                range_source: sourceVerification.range_source,
                source_types: sourceVerification.source_types,
              },
            ]
          : [],
        evidence_refs: sourceEvidenceRefs,
        source_traceback_refs: sourceTracebackRefs,
        projection_targets: projectionTargets,
        proliferates_to: projectionTargets,
        governance_status: {
          maturity_result: "analyst_confirmed",
          propagation_required: true,
          partial_propagation_allowed: false,
          source_verification_status: sourceVerification?.source_verification_status || "source_anchor_missing",
          corrected_data_proliferates: true,
          raw_detection_retained_as: "traceback_only",
        },
        proliferation_allowed: true,
        decision_reason: "meaning_network_quick_confirm",
        created_at: now,
        created_by: "analyst",
      };
      const currentDecisions = existing.proliferation_decisions || [];
      const nextCorrections: AnnotationCorrections = {
        ...existing,
        analysis_id: selectedVideoId,
        version: 1,
        updated_at: now,
        updated_by: "analyst",
        text_substitutions: existing.text_substitutions || [],
        label_overrides: existing.label_overrides || [],
        manual_transcript_entries: existing.manual_transcript_entries || [],
        manual_visual_annotations: existing.manual_visual_annotations || [],
        master_schema_presence_intervals: existing.master_schema_presence_intervals || [],
        meaning_network_custom_lanes: existing.meaning_network_custom_lanes || [],
        proliferation_decisions: [
          ...currentDecisions.filter((item) => item.decision_id !== decision?.decision_id && item.candidate_id !== node.node_id),
          decision,
        ],
      };
      await VideoService.saveAnnotationCorrections(selectedVideoId, nextCorrections);
      const refreshed = await VideoService.refreshAnalysis(selectedVideoId);
      setAnalysisData(refreshed);
      resetMeaningNetworkReviewFrame();
      reportMeaningNetworkMaturitySave(
        "Confirming node saved",
        "Saved correction bundle was sent to the Data Maturity Proliferation regime with Master Schema as the anchor.",
      );
    } else {
      reportMeaningNetworkMaturitySave(
        "Confirming node staged locally",
        "Open an analysis before saving if this correction should enter Data Maturity Proliferation.",
        "staged",
      );
    }
    eventBus.emit("meaningNetworkNodeQuickConfirmed", {
      videoId: selectedVideoId,
      node_id: node.node_id,
      node_type: node.node_type,
      label,
      maturity_result: "analyst_confirmed",
      authority_level: "manual_confirmation",
      event_type: "master_schema_updated",
      update_source: "meaning_network_quick_confirm",
      source_verification_status: sourceVerification?.source_verification_status || "source_anchor_missing",
      source_range_source: sourceVerification?.range_source,
      source_evidence_refs: sourceEvidenceRefs,
      source_traceback_refs: sourceTracebackRefs,
      proliferation_decision: decision,
      evidence_refs: sourceEvidenceRefs,
      affected_panels: projectionTargets,
    });
    if (selectedVideoId) {
      eventBus.emit("analysisCorrectionsChanged", selectedVideoId);
    }
  }, [
    analysisData?.annotationCorrections,
    meaningNetworkVerificationRange,
    renamedMeaningNetworkMarkers,
    reportMeaningNetworkMaturitySave,
    resetMeaningNetworkReviewFrame,
    selectedVideoId,
  ]);

  const confirmTranscriptNarrativeAgent = useCallback(async (
    node: MeaningNetworkNode,
    narrativeAgentName?: string,
  ) => {
    if (!selectedVideoId) return;
    const nodeType = meaningNetworkCanonicalNodeType(node.node_type);
    const supportsSpeakerConfirmation =
      ["transcript", "prosody", "spoken_word", "speaker_assignment"].includes(nodeType) ||
      node.attributes?.category === "speaker_assignment";
    if (!supportsSpeakerConfirmation) return;
    const nodeRange = meaningNetworkVerificationRange(node);
    const transcriptNode = nodeType === "transcript"
      ? node
      : transcriptMeaningNodes.find((candidate) => {
          const candidateRange = meaningNetworkVerificationRange(candidate);
          if (!nodeRange || !candidateRange) return false;
          return Math.min(nodeRange.end, candidateRange.end) >= Math.max(nodeRange.start, candidateRange.start) - 0.03;
        });
    const correctionTarget = transcriptNode || node;
    const range = meaningNetworkVerificationRange(correctionTarget) || nodeRange;
    if (!range) {
      reportMeaningNetworkMaturitySave(
        "Speaker confirmation needs source time",
        "This transcript node has no governed source interval, so a spoken-by relation cannot be saved safely.",
        "error",
      );
      return;
    }
    const agentNames = narrativeAgentProfiles
      .map((profile) => String(profile.narrative_agent_name || "").trim())
      .filter((name) => !isUnknownAgentLabel(name));
    const chosen = String(
      narrativeAgentName ||
        (typeof window !== "undefined"
          ? window.prompt(
              `Confirm Narrative Agent delivering this line:\n${agentNames.join("\n")}`,
              agentNames[0] || "",
            )
          : "") || "",
    ).trim();
    if (!chosen || isUnknownAgentLabel(chosen)) return;
    const transcriptText = String(correctionTarget.attributes?.transcript_text || correctionTarget.label || "").replace(/^UNKNOWN:\s*/i, "").trim();
    const rawText = String(correctionTarget.attributes?.transcript_raw_text || transcriptText).trim();
    const now = new Date().toISOString();
    const existing = analysisData?.annotationCorrections || {};
    const replacesSameBeat = (entry: NonNullable<AnnotationCorrections["text_substitutions"]>[number]) => {
      if (!entry.speaker_confirmation) return false;
      const start = Number(entry.target_start_timestamp ?? entry.target_timestamp);
      const end = Number(entry.target_end_timestamp ?? entry.target_timestamp ?? start);
      if (!Number.isFinite(start) || !Number.isFinite(end)) return false;
      return Math.min(range.end, end) >= Math.max(range.start, start) - 0.03;
    };
    const supersededSpeakerRules = (existing.text_substitutions || []).filter(replacesSameBeat);
    const existingWithoutSupersededSpeaker = {
      ...existing,
      text_substitutions: (existing.text_substitutions || []).filter((entry) => !replacesSameBeat(entry)),
    };
    let nextCorrections = mergeCorrectionRule(
      existingWithoutSupersededSpeaker,
      buildCorrectionRule(
        "text",
        rawText,
        transcriptText,
        "Narrative Agent manually confirmed from the Datascene Meaning Network.",
        {
          targetStartTimestamp: range.start,
          targetEndTimestamp: range.end,
          correctedStartTimestamp: range.start,
          correctedEndTimestamp: range.end,
          speakerConfirmation: chosen,
        },
      ),
    );
    const decisionId = `meaning-network-spoken-by:${correctionTarget.node_id}`;
    const projectionTargets = [
      "master_schema",
      "meaning_network",
      "transcript",
      "audio_diarization",
      "audio_prosody",
      "narrative_agent_cards",
      "scene_card_panel",
      "traceback",
    ];
    const decision: ProliferationDecision = {
      decision_id: decisionId,
      candidate_id: correctionTarget.node_id,
      request_id: `meaning-network-speaker:${selectedVideoId}`,
      decision: "confirmed",
      authority_level: "manual_confirmation",
      source_panel: "MeaningNetwork",
      source_verification_status: "source_time_resolved",
      candidate_label: String(correctionTarget.attributes?.speaker_confirmation || correctionTarget.attributes?.speaker || node.attributes?.confirmed_speaker || "Unknown"),
      applied_label: chosen,
      target_evidence_id: correctionTarget.evidence_refs?.[0]?.evidence_id || correctionTarget.node_id,
      source_anchors: [{
        start_seconds: Number(range.start.toFixed(3)),
        end_seconds: Number(range.end.toFixed(3)),
        range_source: range.range_source,
        source_types: range.source_types,
      }],
      evidence_refs: correctionTarget.evidence_refs || node.evidence_refs || [],
      source_traceback_refs: meaningNetworkTracebackRefs(correctionTarget.evidence_refs || node.evidence_refs || []),
      projection_targets: projectionTargets,
      proliferates_to: projectionTargets,
      governance_status: {
        maturity_result: "analyst_confirmed",
        propagation_required: true,
        partial_propagation_allowed: false,
        source_verification_status: "source_time_resolved",
        corrected_data_proliferates: true,
        raw_detection_retained_as: "traceback_only",
      },
      proliferation_allowed: true,
      decision_reason: "manual_narrative_agent_spoken_by_confirmation",
      created_at: now,
      created_by: "analyst",
    };
    nextCorrections = {
      ...nextCorrections,
      analysis_id: selectedVideoId,
      proliferation_decisions: [
        ...(nextCorrections.proliferation_decisions || []).filter(
          (entry) => {
            if (entry.decision_id === decisionId) return false;
            if (entry.decision_reason !== "manual_narrative_agent_spoken_by_confirmation") return true;
            return !(entry.source_anchors || []).some((anchor) => {
              const start = Number((anchor as any).start_seconds);
              const end = Number((anchor as any).end_seconds ?? start);
              return Number.isFinite(start) && Number.isFinite(end) && Math.min(range.end, end) >= Math.max(range.start, start) - 0.03;
            });
          },
        ),
        decision,
      ],
    };
    await VideoService.saveAnnotationCorrections(selectedVideoId, nextCorrections);
    const refreshed = await VideoService.refreshAnalysis(selectedVideoId);
    setAnalysisData(refreshed);
    resetMeaningNetworkReviewFrame();
    reportMeaningNetworkMaturitySave(
      `${chosen} confirmed as speaker`,
      `${supersededSpeakerRules.length ? `${supersededSpeakerRules.length} earlier beat assignment${supersededSpeakerRules.length === 1 ? " was" : "s were"} replaced. ` : ""}The spoken-by correction was saved, proliferated through Master Schema, and projected back to transcript, audio, scene, and Narrative Agent surfaces.`,
    );
    eventBus.emit("analysisCorrectionsChanged", selectedVideoId);
  }, [
    analysisData?.annotationCorrections,
    meaningNetworkVerificationRange,
    narrativeAgentProfiles,
    reportMeaningNetworkMaturitySave,
    resetMeaningNetworkReviewFrame,
    selectedVideoId,
    transcriptMeaningNodes,
  ]);

  const correctMeaningNetworkDetection = useCallback(async (
    node: MeaningNetworkNode,
    domain: "visual" | "foley",
  ) => {
    if (!selectedVideoId || typeof window === "undefined") return;
    const range = meaningNetworkVerificationRange(node);
    if (!range) {
      reportMeaningNetworkMaturitySave("Detection correction needs source time", "This node has no governed source interval.", "error");
      return;
    }
    const correctedLabel = String(window.prompt(
      domain === "foley" ? "Correct Foley / sound-event detection" : "Correct visual detection",
      renamedMeaningNetworkMarkers[node.node_id] || node.label,
    ) || "").trim();
    if (!correctedLabel) return;
    const existing = analysisData?.annotationCorrections || {};
    const now = new Date().toISOString();
    const schema = "vaa1.meaning_network_detection_correction.v1";
    const sameBeatCorrection = (entry: ProliferationDecision) => {
      const governance = entry.governance_status || {};
      if (governance.schema !== schema || governance.detection_domain !== domain) return false;
      return (entry.source_anchors || []).some((anchor) => {
        const start = Number((anchor as any).start_seconds);
        const end = Number((anchor as any).end_seconds ?? start);
        return Number.isFinite(start) && Number.isFinite(end) && Math.min(range.end, end) >= Math.max(range.start, start) - 0.03;
      });
    };
    const projectionTargets = [
      "master_schema",
      "meaning_network",
      "video_panel",
      domain === "foley" ? "audio" : "bbox_roi_panel",
      "traceback",
    ];
    const decision: ProliferationDecision = {
      decision_id: `meaning-network-${domain}-correction:${node.node_id}`,
      candidate_id: node.node_id,
      request_id: `meaning-network-${domain}:${selectedVideoId}`,
      decision: "confirmed",
      authority_level: "manual_confirmation",
      source_panel: domain === "foley" ? "Audio" : "MeaningNetwork",
      source_verification_status: "source_time_resolved",
      candidate_label: node.label,
      applied_label: correctedLabel,
      target_evidence_id: node.evidence_refs?.[0]?.evidence_id || node.node_id,
      source_anchors: [{
        start_seconds: Number(range.start.toFixed(3)),
        end_seconds: Number(range.end.toFixed(3)),
        range_source: range.range_source,
        source_types: range.source_types,
      }],
      evidence_refs: node.evidence_refs || [],
      source_traceback_refs: meaningNetworkTracebackRefs(node.evidence_refs || []),
      projection_targets: projectionTargets,
      proliferates_to: projectionTargets,
      governance_status: {
        schema,
        detection_domain: domain,
        semantic_scope: domain === "foley" ? "foley_sound_detection" : "visual_detection",
        maturity_result: "analyst_confirmed",
        propagation_required: true,
        partial_propagation_allowed: false,
        corrected_data_proliferates: true,
        raw_detection_retained_as: "traceback_only",
        user_correction_stands: true,
      },
      proliferation_allowed: true,
      decision_reason: `manual_${domain}_detection_correction`,
      created_at: now,
      created_by: "analyst",
    };
    let nextCorrections: AnnotationCorrections = {
      ...existing,
      analysis_id: selectedVideoId,
      proliferation_decisions: [
        ...(existing.proliferation_decisions || []).filter((entry) =>
          entry.candidate_id !== node.node_id && !sameBeatCorrection(entry),
        ),
        decision,
      ],
    };
    if (domain === "visual") {
      const nodeType = meaningNetworkCanonicalNodeType(node.node_type);
      const modality: "object" | "expression" | "ocr" | "cinematic" = nodeType === "object"
        ? "object"
        : nodeType === "expression"
          ? "expression"
          : nodeType === "ocr" || nodeType === "written_language"
            ? "ocr"
            : "cinematic";
      const withoutSameBeatRules = {
        ...nextCorrections,
        label_overrides: (nextCorrections.label_overrides || []).filter((rule) => {
          if (rule.modality !== modality || !String(rule.note || "").includes("Meaning Network visual detection correction")) return true;
          const start = Number(rule.target_start_timestamp ?? rule.target_timestamp);
          const end = Number(rule.target_end_timestamp ?? rule.target_timestamp ?? start);
          return !(Number.isFinite(start) && Number.isFinite(end) && Math.min(range.end, end) >= Math.max(range.start, start) - 0.03);
        }),
      };
      nextCorrections = mergeCorrectionRule(withoutSameBeatRules, buildCorrectionRule(
        modality,
        node.label,
        correctedLabel,
        "Meaning Network visual detection correction; prior same-beat authority superseded.",
        { targetStartTimestamp: range.start, targetEndTimestamp: range.end },
      ));
    }
    setRenamedMeaningNetworkMarkers((current) => ({ ...current, [node.node_id]: correctedLabel }));
    await VideoService.saveAnnotationCorrections(selectedVideoId, nextCorrections);
    const refreshed = await VideoService.refreshAnalysis(selectedVideoId);
    setAnalysisData(refreshed);
    resetMeaningNetworkReviewFrame();
    reportMeaningNetworkMaturitySave(
      `${domain === "foley" ? "Foley" : "Visual"} detection corrected`,
      "The prior same-beat assignment is retained for traceback only; the corrected label now owns Master Schema and consumer projections.",
    );
    eventBus.emit("analysisCorrectionsChanged", selectedVideoId);
  }, [analysisData?.annotationCorrections, meaningNetworkVerificationRange, renamedMeaningNetworkMarkers, reportMeaningNetworkMaturitySave, resetMeaningNetworkReviewFrame, selectedVideoId]);

  const persistMeaningNetworkEdgeDecision = useCallback(async (
    edge: MeaningNetworkEdge,
    decision: "confirmed" | "canceled" | "inspected",
    options?: { editedMeaning?: string },
  ) => {
    const sourceNode = meaningNetworkNodes.find((node) => node.node_id === edge.source_node_id);
    const targetNode = meaningNetworkNodes.find((node) => node.node_id === edge.target_node_id);
    const sourceLabel = sourceNode ? renamedMeaningNetworkMarkers[sourceNode.node_id] || sourceNode.label : edge.source_node_id;
    const targetLabel = targetNode ? renamedMeaningNetworkMarkers[targetNode.node_id] || targetNode.label : edge.target_node_id;
    const plainMeaning = options?.editedMeaning?.trim() || meaningNetworkEdgePlainLanguage(edge, sourceLabel, targetLabel);
    const evidenceRefs = edge.evidence_refs || [];
    const tracebackRefs = meaningNetworkTracebackRefs(evidenceRefs);
    const sourceRange = meaningNetworkEvidenceTimeRange(evidenceRefs);
    const now = new Date().toISOString();
    if (decision === "confirmed" || decision === "canceled") {
      setConfirmedMeaningNetworkEdges((current) => ({
        ...current,
        [edge.edge_id]: decision === "confirmed" ? "confirmed" : "rejected",
      }));
    }
    if (!selectedVideoId) {
      reportMeaningNetworkMaturitySave(
        "Edge decision staged locally",
        "Open an analysis before saving if this edge decision should enter Data Maturity Proliferation.",
        "staged",
      );
      return;
    }
    const existing = analysisData?.annotationCorrections || {};
    const projectionTargets = [
      "master_schema",
      "meaning_network",
      "narrative_agent_cards",
      "video_panel",
      "bbox_roi_panel",
      "scene_card_panel",
      "traceback",
    ];
    const proliferationDecision: ProliferationDecision = {
      decision_id: `meaning-network-edge:${edge.edge_id}`,
      candidate_id: edge.edge_id,
      request_id: `meaning-network:${selectedVideoId}`,
      decision,
      authority_level: decision === "confirmed" ? "manual_confirmation" : decision === "canceled" ? "manual_rejection" : "manual_review",
      source_panel: "MeaningNetwork",
      source_verification_status: sourceRange ? "source_time_resolved" : "source_anchor_missing",
      source_range_source: sourceRange ? "evidence_ref" : undefined,
      candidate_label: meaningNetworkEdgeKindLabel(edge.edge_type),
      applied_label: plainMeaning,
      target_evidence_id: evidenceRefs[0]?.evidence_id || edge.edge_id,
      source_anchors: sourceRange
        ? [
            {
              start_seconds: Number(sourceRange.start.toFixed(3)),
              end_seconds: Number(sourceRange.end.toFixed(3)),
              range_source: "evidence_ref",
              source_types: meaningNetworkSourceTypes(evidenceRefs),
            },
          ]
        : [],
      evidence_refs: evidenceRefs,
      source_traceback_refs: tracebackRefs,
      projection_targets: projectionTargets,
      proliferates_to: projectionTargets,
      governance_status: {
        maturity_result:
          decision === "confirmed"
            ? "analyst_confirmed_edge_meaning"
            : decision === "canceled"
              ? "analyst_rejected_edge_meaning"
              : "analyst_reviewed_edge_meaning",
        edge_id: edge.edge_id,
        edge_type: edge.edge_type,
        source_node_id: edge.source_node_id,
        target_node_id: edge.target_node_id,
        plain_language_meaning: plainMeaning,
        why_this_edge_exists: meaningNetworkEdgeReason(edge),
        propagation_required: decision === "confirmed",
        partial_propagation_allowed: false,
        source_verification_status: sourceRange ? "source_time_resolved" : "source_anchor_missing",
        corrected_data_proliferates: decision === "confirmed",
        raw_detection_retained_as: "traceback_only",
      },
      proliferation_allowed: decision === "confirmed",
      decision_reason: options?.editedMeaning ? "meaning_network_edge_meaning_edit" : "meaning_network_edge_sheet_decision",
      created_at: now,
      created_by: "analyst",
    };
    const currentDecisions = existing.proliferation_decisions || [];
    const nextCorrections: AnnotationCorrections = {
      ...existing,
      analysis_id: selectedVideoId,
      version: 1,
      updated_at: now,
      updated_by: "analyst",
      text_substitutions: existing.text_substitutions || [],
      label_overrides: existing.label_overrides || [],
      manual_transcript_entries: existing.manual_transcript_entries || [],
      manual_visual_annotations: existing.manual_visual_annotations || [],
      master_schema_presence_intervals: existing.master_schema_presence_intervals || [],
      meaning_network_custom_lanes: existing.meaning_network_custom_lanes || [],
      proliferation_decisions: [
        ...currentDecisions.filter((item) => item.decision_id !== proliferationDecision.decision_id && item.candidate_id !== edge.edge_id),
        proliferationDecision,
      ],
    };
    await VideoService.saveAnnotationCorrections(selectedVideoId, nextCorrections);
    const refreshed = await VideoService.refreshAnalysis(selectedVideoId);
    setAnalysisData(refreshed);
    resetMeaningNetworkReviewFrame();
    reportMeaningNetworkMaturitySave(
      decision === "confirmed" ? "Confirming edge saved" : decision === "canceled" ? "Rejecting edge saved" : "Edge reading saved",
      "Saved edge correction bundle was sent to the Data Maturity Proliferation regime with Master Schema as the anchor.",
    );
    eventBus.emit("meaningNetworkEdgeDecisionCommitted", {
      videoId: selectedVideoId,
      edge_id: edge.edge_id,
      decision,
      plain_language_meaning: plainMeaning,
      event_type: "master_schema_updated",
      update_source: "meaning_network_edge_sheet",
      update_authority: proliferationDecision.authority_level,
      source_verification_status: proliferationDecision.source_verification_status,
      source_evidence_refs: evidenceRefs,
      source_traceback_refs: tracebackRefs,
      affected_panels: projectionTargets,
    });
    eventBus.emit("analysisCorrectionsChanged", selectedVideoId);
  }, [
    analysisData?.annotationCorrections,
    meaningNetworkNodes,
    renamedMeaningNetworkMarkers,
    reportMeaningNetworkMaturitySave,
    resetMeaningNetworkReviewFrame,
    selectedVideoId,
  ]);

  const saveMeaningNetworkMatcherReviewRound = useCallback(async () => {
    if (!selectedVideoId || !meaningNetworkMatcherQueue) return;
    const selectedCandidates = meaningNetworkMatcherQueue.candidates
      .map((candidate) => ({
        candidate,
        decision: meaningNetworkMatcherSelections[candidate.candidate_id],
        presenceFacets:
          meaningNetworkMatcherPresenceFacets[candidate.candidate_id] || ["visual_presence"],
      }))
      .filter(
        (item): item is {
          candidate: EvidenceProliferationCandidate;
          decision: "confirmed" | "canceled" | "deferred";
          presenceFacets: string[];
        } =>
          Boolean(item.decision) &&
          meaningNetworkMatcherCandidateRole(item.candidate) === "identity_candidate",
      );
    if (selectedCandidates.length === 0) return;
    const now = new Date().toISOString();
    const projectionTargets = [
      "master_schema",
      "meaning_network",
      "narrative_agent_cards",
      "video_panel",
      "bbox_roi_panel",
      "scene_card_panel",
      "content_search",
      "traceback",
    ];
    const roundId = `matcher-review-round:${meaningNetworkMatcherQueue.requestId}:${Date.now()}`;
    const proliferationDecisions: ProliferationDecision[] = selectedCandidates.map(
      ({ candidate, decision, presenceFacets }) => {
        const start = Number(candidate.time?.start);
        const end = Number(candidate.time?.end ?? candidate.time?.start);
        const hasTime = Number.isFinite(start);
        const candidateLabel = meaningNetworkMatcherCandidateLabel(candidate);
        const rawEvidenceRefs =
          candidate.evidence_refs ||
          candidate.master_object_projection?.evidence_refs ||
          [];
        return {
          decision_id: `meaning-network-matcher:${candidate.candidate_id}`,
          candidate_id: candidate.candidate_id,
          request_id: meaningNetworkMatcherQueue.requestId,
          decision,
          authority_level:
            decision === "confirmed"
              ? "manual_confirmation"
              : decision === "canceled"
                ? "manual_rejection"
                : "manual_review",
          source_panel: "MeaningNetwork",
          source_verification_status: hasTime ? "source_time_resolved" : "source_anchor_missing",
          source_range_source: hasTime ? "evidence_ref" : undefined,
          candidate_label: candidateLabel,
          applied_label:
            decision === "confirmed" ? meaningNetworkMatcherQueue.anchorLabel : candidateLabel,
          target_evidence_id:
            candidate.evidence_id ||
            String(candidate.master_object_projection?.master_object_id || candidate.candidate_id),
          source_anchors: hasTime
            ? [{
                start_seconds: Number(start.toFixed(3)),
                end_seconds: Number((Number.isFinite(end) ? end : start).toFixed(3)),
                range_source: "evidence_ref",
                geometry: candidate.geometry || undefined,
              }]
            : [],
          evidence_refs: rawEvidenceRefs,
          source_traceback_refs: [
            candidate.master_object_projection?.traceback_ref,
            String(candidate.provenance?.traceback_ref || ""),
          ].filter(Boolean) as string[],
          projection_targets: projectionTargets,
          proliferates_to: projectionTargets,
          governance_status: {
            maturity_result:
              decision === "confirmed"
                ? "user_confirmed_truth"
                : decision === "canceled"
                  ? "analyst_rejected_match"
                  : "analyst_deferred_match",
            matcher_review_round_id: roundId,
            matcher_anchor_id: meaningNetworkMatcherQueue.anchorId,
            matcher_anchor_kind: meaningNetworkMatcherQueue.anchorKind,
            matcher_anchor_label: meaningNetworkMatcherQueue.anchorLabel,
            match_probability: meaningNetworkMatcherCandidateConfidence(candidate),
            match_basis: meaningNetworkMatcherCandidateBasis(candidate),
            confirmed_presence_facets:
              decision === "confirmed" ? presenceFacets : [],
            presence_claims: candidate.presence_claims || {},
            propagation_required: decision === "confirmed",
            partial_propagation_allowed: false,
            source_verification_status: hasTime ? "source_time_resolved" : "source_anchor_missing",
            corrected_data_proliferates: decision === "confirmed",
            raw_detection_retained_as: "traceback_only",
          },
          proliferation_allowed: decision === "confirmed" && hasTime,
          decision_reason: "meaning_network_context_matcher_batch_review",
          created_at: now,
          created_by: "analyst",
        };
      },
    );
    const existing = analysisData?.annotationCorrections || {};
    const currentDecisions = existing.proliferation_decisions || [];
    const reviewedCandidateIds = new Set(
      proliferationDecisions.map((decision) => decision.candidate_id),
    );
    const nextCorrections: AnnotationCorrections = {
      ...existing,
      analysis_id: selectedVideoId,
      version: 1,
      updated_at: now,
      updated_by: "analyst",
      text_substitutions: existing.text_substitutions || [],
      label_overrides: existing.label_overrides || [],
      manual_transcript_entries: existing.manual_transcript_entries || [],
      manual_visual_annotations: existing.manual_visual_annotations || [],
      master_schema_presence_intervals: existing.master_schema_presence_intervals || [],
      meaning_network_custom_lanes: existing.meaning_network_custom_lanes || [],
      proliferation_decisions: [
        ...currentDecisions.filter((item) => !reviewedCandidateIds.has(item.candidate_id)),
        ...proliferationDecisions,
      ],
    };
    await VideoService.saveAnnotationCorrections(selectedVideoId, nextCorrections);
    const refreshed = await VideoService.refreshAnalysis(selectedVideoId);
    setAnalysisData(refreshed);
    setMeaningNetworkMatcherSelections({});
    setMeaningNetworkMatcherPresenceFacets({});
    reportMeaningNetworkMaturitySave(
      "Matcher review round saved",
      `${proliferationDecisions.filter((item) => item.decision === "confirmed").length} confirmed, ${
        proliferationDecisions.filter((item) => item.decision === "canceled").length
      } rejected, ${proliferationDecisions.filter((item) => item.decision === "deferred").length} deferred. Confirmed candidates are now user-confirmed truths and are queued for governed projection.`,
    );
    eventBus.emit("meaningNetworkMatcherReviewRoundCommitted", {
      videoId: selectedVideoId,
      request_id: meaningNetworkMatcherQueue.requestId,
      review_round_id: roundId,
      decisions: proliferationDecisions,
      affected_panels: projectionTargets,
    });
    eventBus.emit("analysisCorrectionsChanged", selectedVideoId);
  }, [
    analysisData?.annotationCorrections,
    meaningNetworkMatcherQueue,
    meaningNetworkMatcherPresenceFacets,
    meaningNetworkMatcherSelections,
    reportMeaningNetworkMaturitySave,
    selectedVideoId,
  ]);

  const getMeaningNetworkSflDraft = useCallback((
    kind: "node" | "edge",
    item: MeaningNetworkNode | MeaningNetworkEdge,
  ): MeaningNetworkSflDraft => {
    const id = kind === "node" ? (item as MeaningNetworkNode).node_id : (item as MeaningNetworkEdge).edge_id;
    return meaningNetworkSflDrafts[meaningNetworkSflDraftKey(kind, id)] || meaningNetworkSflDefaultDraft(kind, item);
  }, [meaningNetworkSflDrafts]);

  const updateMeaningNetworkSflDraft = useCallback((
    kind: "node" | "edge",
    item: MeaningNetworkNode | MeaningNetworkEdge,
    patch: Partial<MeaningNetworkSflDraft>,
  ) => {
    const id = kind === "node" ? (item as MeaningNetworkNode).node_id : (item as MeaningNetworkEdge).edge_id;
    const key = meaningNetworkSflDraftKey(kind, id);
    setMeaningNetworkSflDrafts((current) => ({
      ...current,
      [key]: {
        ...(current[key] || meaningNetworkSflDefaultDraft(kind, item)),
        ...patch,
      },
    }));
  }, []);

  const persistMeaningNetworkSflDecision = useCallback(async (
    kind: "node" | "edge",
    item: MeaningNetworkNode | MeaningNetworkEdge,
    decision: MeaningNetworkReadingDecision,
    draftOverride?: MeaningNetworkSflDraft,
  ) => {
    const id = kind === "node" ? (item as MeaningNetworkNode).node_id : (item as MeaningNetworkEdge).edge_id;
    const refs = item.evidence_refs || [];
    const range = meaningNetworkEvidenceTimeRange(refs);
    const tracebackRefs = meaningNetworkTracebackRefs(refs);
    const draft = draftOverride || getMeaningNetworkSflDraft(kind, item);
    const now = new Date().toISOString();
    if (!selectedVideoId) {
      reportMeaningNetworkMaturitySave(
        "SFL reading staged locally",
        "Open an analysis before saving if this SFL reading should enter Data Maturity Proliferation.",
        "staged",
      );
      return;
    }
    const existing = analysisData?.annotationCorrections || {};
    const projectionTargets = [
      "master_schema",
      "meaning_network",
      "plot_structure",
      "narrative_lens_reading",
      "narrative_agent_cards",
      "scene_card_panel",
      "bbox_roi_panel",
      "video_panel",
      "traceback",
    ];
    const readingRecord = buildMeaningNetworkInterpretiveReadingRecord({
      kind,
      id,
      draft,
      decision,
      refs,
      range,
      tracebackRefs,
      now,
    });
    const isConfirmedReading = decision === "confirmed";
    const proliferationDecision: ProliferationDecision = {
      decision_id: `meaning-network-reading:${readingRecord.reading_id}`,
      candidate_id: readingRecord.reading_id,
      request_id: `meaning-network-sfl:${selectedVideoId}`,
      decision,
      authority_level: readingRecord.authority_level,
      source_panel: "MeaningNetwork",
      source_verification_status: readingRecord.source_verification_status,
      source_range_source: readingRecord.source_range_source,
      candidate_label: meaningNetworkReadingLensLabel(readingRecord.reading_lens),
      applied_label: readingRecord.plain_language_meaning,
      target_evidence_id: refs[0]?.evidence_id || id,
      source_anchors: readingRecord.source_anchors,
      evidence_refs: refs,
      source_traceback_refs: tracebackRefs,
      projection_targets: projectionTargets,
      proliferates_to: projectionTargets,
      governance_status: {
        ...readingRecord,
        schema: "vaa1.meaning_network_interpretive_reading.v1",
        legacy_confirmation_schema: "vaa1.meaning_network_sfl_confirmation.v1",
        maturity_result: meaningNetworkReadingMaturityResult(decision),
        anchor: "master_schema",
        user_correction_stands: true,
        target_kind: kind,
        target_id: id,
        sfl_layer: readingRecord.sfl_layer,
        sfl_category: readingRecord.sfl_category,
        judgement_group: readingRecord.judgement_group,
        judgement_axis: readingRecord.judgement_axis,
        moral_polarity: readingRecord.moral_polarity,
        virtue_family: readingRecord.virtue_family,
        virtue_axis: readingRecord.virtue_axis,
        virtue_vice_value: readingRecord.virtue_vice_value,
        confirmation_relation: readingRecord.confirmation_relation,
        taxonomy_path: readingRecord.taxonomy_path,
        applied_label: readingRecord.applied_label,
        plain_language_meaning: readingRecord.plain_language_meaning,
        candidate_reading_contributes_to_plot_structure: isConfirmedReading,
        character_meaning_surface_ready: kind === "node",
        source_verification_status: readingRecord.source_verification_status,
        propagation_required: isConfirmedReading,
        partial_propagation_allowed: false,
        corrected_data_proliferates: isConfirmedReading,
        raw_parser_output_retained_as: "candidate_traceback_only",
      },
      proliferation_allowed: isConfirmedReading,
      decision_reason: "meaning_network_sfl_sheet_decision",
      created_at: now,
      created_by: "analyst",
    };
    const currentDecisions = existing.proliferation_decisions || [];
    const nextCorrections: AnnotationCorrections = {
      ...existing,
      analysis_id: selectedVideoId,
      version: 1,
      updated_at: now,
      updated_by: "analyst",
      text_substitutions: existing.text_substitutions || [],
      label_overrides: existing.label_overrides || [],
      manual_transcript_entries: existing.manual_transcript_entries || [],
      manual_visual_annotations: existing.manual_visual_annotations || [],
      master_schema_presence_intervals: existing.master_schema_presence_intervals || [],
      meaning_network_custom_lanes: existing.meaning_network_custom_lanes || [],
      proliferation_decisions: [
        ...currentDecisions.filter((entry) => entry.decision_id !== proliferationDecision.decision_id),
        proliferationDecision,
      ],
    };
    await VideoService.saveAnnotationCorrections(selectedVideoId, nextCorrections);
    const refreshed = await VideoService.refreshAnalysis(selectedVideoId);
    setAnalysisData(refreshed);
    reportMeaningNetworkMaturitySave(
      meaningNetworkReadingSaveTitle(decision),
      isConfirmedReading
        ? "Saved reading was sent to the Data Maturity Proliferation regime through the Master Schema authority path."
        : "Saved reading remains a complete governed schema on this node and does not proliferate until confirmed.",
    );
    eventBus.emit("meaningNetworkSflDecisionCommitted", {
      videoId: selectedVideoId,
      target_kind: kind,
      target_id: id,
      decision,
      event_type: "master_schema_updated",
      update_source: "meaning_network_sfl_sheet",
      update_authority: proliferationDecision.authority_level,
      sfl_layer: draft.sfl_layer,
      judgement_axis: draft.judgement_axis,
      moral_polarity: draft.moral_polarity,
      virtue_vice_value: draft.virtue_vice_value,
      affected_panels: projectionTargets,
      source_evidence_refs: refs,
      source_traceback_refs: tracebackRefs,
    });
    eventBus.emit("analysisCorrectionsChanged", selectedVideoId);
  }, [
    analysisData?.annotationCorrections,
    getMeaningNetworkSflDraft,
    reportMeaningNetworkMaturitySave,
    selectedVideoId,
  ]);

  const persistTheorySceneReading = useCallback(async (prose: string) => {
    if (!selectedVideoId || !activeMeaningNetworkScene) return;
    const claimProse = prose.trim();
    if (!claimProse) return;
    const sceneKey = meaningNetworkSceneKey(activeMeaningNetworkScene, activeMeaningNetworkSceneIndex);
    const decisionId = `meaning-network-theory-scene:${activeLens}:${sceneKey}`;
    const now = new Date().toISOString();
    const projectionTargets = ["master_schema", "meaning_network", "plot_structure", "scene_card_panel", "reports", "traceback"];
    const sourceAnchor = {
      id: `scene:${sceneKey}`,
      scene_key: sceneKey,
      start_seconds: activeMeaningNetworkScene.start,
      end_seconds: activeMeaningNetworkScene.end,
      source_type: "governed_scene_interval",
    };
    const decision: ProliferationDecision = {
      decision_id: decisionId,
      candidate_id: decisionId,
      request_id: `meaning-network-theory-scene:${selectedVideoId}`,
      decision_scope: "theory_scene_reading",
      decision: "confirmed",
      authority_level: "manual_confirmation",
      source_panel: "MeaningNetwork",
      source_verification_status: "source_time_resolved",
      source_range_source: "manual_interval",
      candidate_label: `${meaningNetworkLensLayoutProfile(activeLens).label} · ${activeSceneFrameworkProjection.phase}`,
      applied_label: claimProse,
      target_evidence_id: `scene:${sceneKey}`,
      source_anchors: [sourceAnchor],
      projection_targets: projectionTargets,
      proliferates_to: projectionTargets,
      governance_status: {
        schema: "vaa1.meaning_network_theory_scene_reading.v1",
        semantic_scope: "theory_scene_reading",
        lens_id: activeLens,
        lens_label: meaningNetworkLensLayoutProfile(activeLens).label,
        theory_phase: activeSceneFrameworkProjection.phase,
        scene_key: sceneKey,
        claim_prose: claimProse,
        authority: "analyst_confirmed",
        user_correction_stands: true,
        framework_projection_retained_as_traceback: activeSceneFrameworkProjection.description,
        propagation_required: true,
        partial_propagation_allowed: false,
      },
      proliferation_allowed: true,
      decision_reason: "analyst_confirmed_theory_native_scene_reading",
      created_at: now,
      created_by: "analyst",
    };
    const existing = analysisData?.annotationCorrections || {};
    const nextCorrections: AnnotationCorrections = {
      ...existing,
      analysis_id: selectedVideoId,
      version: 1,
      updated_at: now,
      updated_by: "analyst",
      text_substitutions: existing.text_substitutions || [],
      label_overrides: existing.label_overrides || [],
      manual_transcript_entries: existing.manual_transcript_entries || [],
      manual_visual_annotations: existing.manual_visual_annotations || [],
      master_schema_presence_intervals: existing.master_schema_presence_intervals || [],
      meaning_network_custom_lanes: existing.meaning_network_custom_lanes || [],
      proliferation_decisions: [
        ...(existing.proliferation_decisions || []).filter((entry) => entry.decision_id !== decisionId),
        decision,
      ],
    };
    await VideoService.saveAnnotationCorrections(selectedVideoId, nextCorrections);
    setAnalysisData(await VideoService.refreshAnalysis(selectedVideoId));
    reportMeaningNetworkMaturitySave(
      "Theory-specific Scene reading saved",
      "The analyst-confirmed reading now governs its framework draft and has entered the Master Schema proliferation path.",
    );
    eventBus.emit("analysisCorrectionsChanged", selectedVideoId);
    eventBus.emit("meaningNetworkTheorySceneReadingCommitted", {
      videoId: selectedVideoId,
      event_type: "master_schema_updated",
      lens_id: activeLens,
      scene_key: sceneKey,
      affected_panels: projectionTargets,
    });
  }, [activeLens, activeMeaningNetworkScene, activeMeaningNetworkSceneIndex, activeSceneFrameworkProjection, analysisData?.annotationCorrections, reportMeaningNetworkMaturitySave, selectedVideoId]);

  const renderMeaningNetworkSflControls = useCallback((
    kind: "node" | "edge",
    item: MeaningNetworkNode | MeaningNetworkEdge,
  ) => {
    const id = kind === "node" ? (item as MeaningNetworkNode).node_id : (item as MeaningNetworkEdge).edge_id;
    const draft = getMeaningNetworkSflDraft(kind, item);
    const existingReadings = meaningNetworkInterpretiveReadings
      .filter((record) => record.target_kind === kind && record.target_id === id)
      .sort((left, right) => {
        const leftTime = Date.parse(left.created_at || "") || 0;
        const rightTime = Date.parse(right.created_at || "") || 0;
        return rightTime - leftTime;
      });
    const judgementGroups = Object.keys(MEANING_NETWORK_SFL_JUDGEMENT);
    const judgementValues =
      MEANING_NETWORK_SFL_JUDGEMENT[draft.judgement_group] ||
      MEANING_NETWORK_SFL_JUDGEMENT[judgementGroups[0]] ||
      [];
    const virtueFamilies = Object.keys(MEANING_NETWORK_SFL_VIRTUES);
    const virtueFamily = MEANING_NETWORK_SFL_VIRTUES[draft.virtue_family]
      ? draft.virtue_family
      : virtueFamilies[0];
    const virtueAxes = Object.keys(MEANING_NETWORK_SFL_VIRTUES[virtueFamily] || {});
    const virtueAxis = MEANING_NETWORK_SFL_VIRTUES[virtueFamily]?.[draft.virtue_axis]
      ? draft.virtue_axis
      : virtueAxes[0];
    const virtueValues = MEANING_NETWORK_SFL_VIRTUES[virtueFamily]?.[virtueAxis]?.positive || [];
    const ideationalDraft: MeaningNetworkSflDraft = {
      ...draft,
      sfl_layer: "ideational",
      sfl_category: draft.sfl_layer === "ideational" ? draft.sfl_category : MEANING_NETWORK_SFL_IDEATIONAL_CATEGORIES[0],
      confirmation_relation: "confirms",
    };
    const textualDraft: MeaningNetworkSflDraft = {
      ...draft,
      sfl_layer: "textual",
      sfl_category: draft.sfl_layer === "textual" ? draft.sfl_category : MEANING_NETWORK_SFL_TEXTUAL_CATEGORIES[0],
      confirmation_relation: "confirms",
    };
    const interpersonalGroup = draft.sfl_layer === "interpersonal" ? draft.judgement_group : "alignment_positive";
    const interpersonalAxis =
      draft.sfl_layer === "interpersonal"
        ? draft.judgement_axis
        : MEANING_NETWORK_SFL_JUDGEMENT[interpersonalGroup]?.[0] || "acceptance";
    const interpersonalDraft: MeaningNetworkSflDraft = {
      ...draft,
      sfl_layer: "interpersonal",
      sfl_category: interpersonalAxis,
      judgement_group: interpersonalGroup,
      judgement_axis: interpersonalAxis,
      confirmation_relation: draft.sfl_layer === "interpersonal" ? draft.confirmation_relation : "confirms",
    };
    const virtueDraft: MeaningNetworkSflDraft = {
      ...draft,
      sfl_layer: "virtues_and_vices",
      sfl_category: virtueAxis,
      moral_polarity: "virtue",
      virtue_family: virtueFamily,
      virtue_axis: virtueAxis,
      virtue_vice_value: draft.sfl_layer === "virtues_and_vices" && draft.moral_polarity !== "vice"
        ? draft.virtue_vice_value
        : MEANING_NETWORK_SFL_VIRTUES[virtueFamily]?.[virtueAxis]?.positive?.[0] || "kindness",
      confirmation_relation: "morally_legitimizes",
    };
    const viceDraft: MeaningNetworkSflDraft = {
      ...draft,
      sfl_layer: "virtues_and_vices",
      sfl_category: virtueAxis,
      moral_polarity: "vice",
      virtue_family: virtueFamily,
      virtue_axis: virtueAxis,
      virtue_vice_value: draft.sfl_layer === "virtues_and_vices" && draft.moral_polarity === "vice"
        ? draft.virtue_vice_value
        : MEANING_NETWORK_SFL_VIRTUES[virtueFamily]?.[virtueAxis]?.antithesis?.[0] || "cruelty",
      confirmation_relation: "morally_delegitimizes",
    };
    const renderRowActions = (rowDraft: MeaningNetworkSflDraft) => (
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          onClick={() => void persistMeaningNetworkSflDecision(kind, item, "inspected", rowDraft)}
          className="rounded border border-cyan-800/70 bg-[#101010] px-2 py-1 text-[10px] text-cyan-100 hover:bg-cyan-950/25"
          data-vaa1-meaning-network-reading-add-candidate="true"
        >
          Add
        </button>
        <button
          type="button"
          onClick={() => void persistMeaningNetworkSflDecision(kind, item, "confirmed", rowDraft)}
          className="rounded border border-emerald-800/70 bg-[#101010] px-2 py-1 text-[10px] text-emerald-100 hover:bg-emerald-950/25"
          data-vaa1-meaning-network-sfl-confirm="true"
        >
          Confirm
        </button>
        <button
          type="button"
          onClick={() => void persistMeaningNetworkSflDecision(kind, item, "canceled", rowDraft)}
          className="rounded border border-rose-900/70 bg-[#101010] px-2 py-1 text-[10px] text-rose-100 hover:bg-rose-950/25"
          data-vaa1-meaning-network-sfl-reject="true"
        >
          Reject
        </button>
      </div>
    );

    return (
      <div className="mt-2 space-y-1" data-vaa1-meaning-network-sfl-sheet="true">
        {existingReadings.length > 0 ? (
          <div className="truncate text-[9px] text-slate-500" data-vaa1-meaning-network-reading-ledger="true">
            Saved readings: {existingReadings.length}
          </div>
        ) : (
          <div className="truncate text-[9px] text-slate-500" data-vaa1-meaning-network-reading-ledger="true">
            Saved readings: 0
          </div>
        )}

        <div className="grid grid-cols-[96px_minmax(0,1fr)_auto] items-end gap-2" data-vaa1-meaning-network-reading-row="ideational">
          <div className="pb-1 text-[9px] uppercase tracking-[0.12em] text-slate-400">Ideational</div>
          <label className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
            Subcategory
            <select
              value={ideationalDraft.sfl_category}
              onChange={(event) => updateMeaningNetworkSflDraft(kind, item, {
                ...ideationalDraft,
                sfl_category: event.target.value,
              })}
              className="mt-1 w-full rounded border border-slate-800 bg-[#101010] px-1.5 py-1 text-[10px] normal-case tracking-normal text-slate-100"
              data-vaa1-meaning-network-sfl-subcategory-select="true"
            >
              {MEANING_NETWORK_SFL_IDEATIONAL_CATEGORIES.map((category) => (
                <option key={category} value={category}>{category.replaceAll("_", " ")}</option>
              ))}
            </select>
          </label>
          {renderRowActions(ideationalDraft)}
        </div>

        <div className="grid grid-cols-[96px_minmax(0,1fr)_auto] items-end gap-2" data-vaa1-meaning-network-reading-row="interpersonal">
          <div className="pb-1 text-[9px] uppercase tracking-[0.12em] text-slate-400">Interpersonal</div>
          <div className="grid gap-2 md:grid-cols-3">
            <label className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
              Relation
              <select
                value={interpersonalDraft.confirmation_relation}
                onChange={(event) => updateMeaningNetworkSflDraft(kind, item, {
                  ...interpersonalDraft,
                  confirmation_relation: event.target.value,
                })}
                className="mt-1 w-full rounded border border-slate-800 bg-[#101010] px-1.5 py-1 text-[10px] normal-case tracking-normal text-slate-100"
                data-vaa1-meaning-network-sfl-confirmation-relation-select="true"
              >
                {MEANING_NETWORK_SFL_CONFIRMATION_RELATIONS.map((relation) => (
                  <option key={relation} value={relation}>{relation.replaceAll("_", " ")}</option>
                ))}
              </select>
            </label>
            <label className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
              Judgement group
              <select
                value={interpersonalDraft.judgement_group}
                onChange={(event) => {
                  const nextAxis = MEANING_NETWORK_SFL_JUDGEMENT[event.target.value]?.[0] || "";
                  updateMeaningNetworkSflDraft(kind, item, {
                    ...interpersonalDraft,
                    judgement_group: event.target.value,
                    judgement_axis: nextAxis,
                    sfl_category: nextAxis,
                  });
                }}
                className="mt-1 w-full rounded border border-slate-800 bg-[#101010] px-1.5 py-1 text-[10px] normal-case tracking-normal text-slate-100"
                data-vaa1-meaning-network-sfl-judgement-group-select="true"
              >
                {judgementGroups.map((group) => (
                  <option key={group} value={group}>{group.replaceAll("_", " ")}</option>
                ))}
              </select>
            </label>
            <label className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
              Judgement value
              <select
                value={interpersonalDraft.judgement_axis}
                onChange={(event) => updateMeaningNetworkSflDraft(kind, item, {
                  ...interpersonalDraft,
                  judgement_axis: event.target.value,
                  sfl_category: event.target.value,
                })}
                className="mt-1 w-full rounded border border-slate-800 bg-[#101010] px-1.5 py-1 text-[10px] normal-case tracking-normal text-slate-100"
                data-vaa1-meaning-network-sfl-judgement-select="true"
              >
                {judgementValues.map((axis) => (
                  <option key={axis} value={axis}>{axis.replaceAll("_", " ")}</option>
                ))}
              </select>
            </label>
          </div>
          {renderRowActions(interpersonalDraft)}
        </div>

        <div className="grid grid-cols-[96px_minmax(0,1fr)_auto] items-end gap-2" data-vaa1-meaning-network-reading-row="textual">
          <div className="pb-1 text-[9px] uppercase tracking-[0.12em] text-slate-400">Textual</div>
          <label className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
            Subcategory
            <select
              value={textualDraft.sfl_category}
              onChange={(event) => updateMeaningNetworkSflDraft(kind, item, {
                ...textualDraft,
                sfl_category: event.target.value,
              })}
              className="mt-1 w-full rounded border border-slate-800 bg-[#101010] px-1.5 py-1 text-[10px] normal-case tracking-normal text-slate-100"
              data-vaa1-meaning-network-sfl-subcategory-select="true"
            >
              {MEANING_NETWORK_SFL_TEXTUAL_CATEGORIES.map((category) => (
                <option key={category} value={category}>{category.replaceAll("_", " ")}</option>
              ))}
            </select>
          </label>
          {renderRowActions(textualDraft)}
        </div>

        <div className="grid grid-cols-[96px_minmax(0,1fr)_auto] items-end gap-2" data-vaa1-meaning-network-reading-row="virtues">
          <div className="pb-1 text-[9px] uppercase tracking-[0.12em] text-slate-400">Virtues</div>
          <div className="grid gap-2 md:grid-cols-3">
              <label className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
                Virtue family
                <select
                  value={virtueDraft.virtue_family}
                  onChange={(event) => {
                    const nextFamily = event.target.value;
                    const nextAxis = Object.keys(MEANING_NETWORK_SFL_VIRTUES[nextFamily] || {})[0] || "";
                    updateMeaningNetworkSflDraft(kind, item, {
                      ...virtueDraft,
                      sfl_category: nextAxis,
                      virtue_family: nextFamily,
                      virtue_axis: nextAxis,
                      virtue_vice_value: MEANING_NETWORK_SFL_VIRTUES[nextFamily]?.[nextAxis]?.positive?.[0] || "",
                    });
                  }}
                  className="mt-1 w-full rounded border border-slate-800 bg-[#101010] px-1.5 py-1 text-[10px] normal-case tracking-normal text-slate-100"
                  data-vaa1-meaning-network-sfl-virtue-family-select="true"
                >
                  {virtueFamilies.map((family) => (
                    <option key={family} value={family}>{family.replaceAll("_", " ")}</option>
                  ))}
                </select>
              </label>
              <label className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
                Virtue axis
                <select
                  value={virtueDraft.virtue_axis}
                  onChange={(event) => {
                    const nextAxis = event.target.value;
                    updateMeaningNetworkSflDraft(kind, item, {
                      ...virtueDraft,
                      sfl_category: nextAxis,
                      virtue_axis: nextAxis,
                      virtue_vice_value: MEANING_NETWORK_SFL_VIRTUES[virtueFamily]?.[nextAxis]?.positive?.[0] || "",
                    });
                  }}
                  className="mt-1 w-full rounded border border-slate-800 bg-[#101010] px-1.5 py-1 text-[10px] normal-case tracking-normal text-slate-100"
                  data-vaa1-meaning-network-sfl-virtue-axis-select="true"
                >
                  {virtueAxes.map((axis) => (
                    <option key={axis} value={axis}>{axis.replaceAll("_", " ")}</option>
                  ))}
                </select>
              </label>
              <label className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
                Virtue value
                <select
                  value={virtueDraft.virtue_vice_value}
                  onChange={(event) => updateMeaningNetworkSflDraft(kind, item, {
                    ...virtueDraft,
                    virtue_vice_value: event.target.value,
                  })}
                  className="mt-1 w-full rounded border border-slate-800 bg-[#101010] px-1.5 py-1 text-[10px] normal-case tracking-normal text-slate-100"
                  data-vaa1-meaning-network-sfl-virtue-vice-select="true"
                >
                  {virtueValues.map((value) => (
                    <option key={value} value={value}>{value.replaceAll("_", " ")}</option>
                  ))}
                </select>
              </label>
          </div>
          {renderRowActions(virtueDraft)}
        </div>

        <div className="grid grid-cols-[96px_minmax(0,1fr)_auto] items-end gap-2" data-vaa1-meaning-network-reading-row="vices">
          <div className="pb-1 text-[9px] uppercase tracking-[0.12em] text-slate-400">Vices</div>
          <div className="grid gap-2 md:grid-cols-3">
            <label className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
              Vice family
              <select
                value={viceDraft.virtue_family}
                onChange={(event) => {
                  const nextFamily = event.target.value;
                  const nextAxis = Object.keys(MEANING_NETWORK_SFL_VIRTUES[nextFamily] || {})[0] || "";
                  updateMeaningNetworkSflDraft(kind, item, {
                    ...viceDraft,
                    sfl_category: nextAxis,
                    virtue_family: nextFamily,
                    virtue_axis: nextAxis,
                    virtue_vice_value: MEANING_NETWORK_SFL_VIRTUES[nextFamily]?.[nextAxis]?.antithesis?.[0] || "",
                  });
                }}
                className="mt-1 w-full rounded border border-slate-800 bg-[#101010] px-1.5 py-1 text-[10px] normal-case tracking-normal text-slate-100"
                data-vaa1-meaning-network-sfl-vice-family-select="true"
              >
                {virtueFamilies.map((family) => (
                  <option key={family} value={family}>{meaningNetworkViceFamilyLabel(family)}</option>
                ))}
              </select>
            </label>
            <label className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
              Vice axis
              <select
                value={viceDraft.virtue_axis}
                onChange={(event) => {
                  const nextAxis = event.target.value;
                  updateMeaningNetworkSflDraft(kind, item, {
                    ...viceDraft,
                    sfl_category: nextAxis,
                    virtue_axis: nextAxis,
                    virtue_vice_value: MEANING_NETWORK_SFL_VIRTUES[viceDraft.virtue_family]?.[nextAxis]?.antithesis?.[0] || "",
                  });
                }}
                className="mt-1 w-full rounded border border-slate-800 bg-[#101010] px-1.5 py-1 text-[10px] normal-case tracking-normal text-slate-100"
                data-vaa1-meaning-network-sfl-vice-axis-select="true"
              >
                {Object.keys(MEANING_NETWORK_SFL_VIRTUES[viceDraft.virtue_family] || {}).map((axis) => (
                  <option key={axis} value={axis}>{meaningNetworkViceAxisLabel(viceDraft.virtue_family, axis)}</option>
                ))}
              </select>
            </label>
            <label className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
              Vice value
              <select
                value={viceDraft.virtue_vice_value}
                onChange={(event) => updateMeaningNetworkSflDraft(kind, item, {
                  ...viceDraft,
                  virtue_vice_value: event.target.value,
                })}
                className="mt-1 w-full rounded border border-slate-800 bg-[#101010] px-1.5 py-1 text-[10px] normal-case tracking-normal text-slate-100"
                data-vaa1-meaning-network-sfl-vice-value-select="true"
              >
                {(MEANING_NETWORK_SFL_VIRTUES[viceDraft.virtue_family]?.[viceDraft.virtue_axis]?.antithesis || []).map((value) => (
                  <option key={value} value={value}>{value.replaceAll("_", " ")}</option>
                ))}
              </select>
            </label>
          </div>
          {renderRowActions(viceDraft)}
        </div>
      </div>
    );
  }, [
    getMeaningNetworkSflDraft,
    meaningNetworkInterpretiveReadings,
    persistMeaningNetworkSflDecision,
    updateMeaningNetworkSflDraft,
  ]);

  const editMeaningNetworkEdgeMeaning = useCallback((edge: MeaningNetworkEdge) => {
    if (typeof window === "undefined") {
      return;
    }
    const sourceNode = meaningNetworkNodes.find((node) => node.node_id === edge.source_node_id);
    const targetNode = meaningNetworkNodes.find((node) => node.node_id === edge.target_node_id);
    const sourceLabel = sourceNode ? renamedMeaningNetworkMarkers[sourceNode.node_id] || sourceNode.label : edge.source_node_id;
    const targetLabel = targetNode ? renamedMeaningNetworkMarkers[targetNode.node_id] || targetNode.label : edge.target_node_id;
    const current = meaningNetworkEdgePlainLanguage(edge, sourceLabel, targetLabel);
    const next = window.prompt("Edit Meaning Network edge reading", current);
    if (!next || !next.trim()) {
      return;
    }
    void persistMeaningNetworkEdgeDecision(edge, "inspected", { editedMeaning: next.trim() });
  }, [meaningNetworkNodes, persistMeaningNetworkEdgeDecision, renamedMeaningNetworkMarkers]);

  const copyMeaningNetworkNode = useCallback((node: MeaningNetworkNode) => {
    setCopiedMeaningNetworkNode(node);
    eventBus.emit("meaningNetworkAnchorCopied", {
      videoId: selectedVideoId,
      node_id: node.node_id,
      label: renamedMeaningNetworkMarkers[node.node_id] || node.label,
    });
  }, [renamedMeaningNetworkMarkers, selectedVideoId]);

  const copyMeaningNetworkEdge = useCallback((edge: MeaningNetworkEdge) => {
    setCopiedMeaningNetworkEdge(edge);
    eventBus.emit("meaningNetworkEdgeCopied", {
      videoId: selectedVideoId,
      edge_id: edge.edge_id,
      edge_type: edge.edge_type,
      source_node_id: edge.source_node_id,
      target_node_id: edge.target_node_id,
      evidence_refs: edge.evidence_refs || [],
    });
  }, [selectedVideoId]);

  const copyMeaningNetworkItemContent = useCallback((item: MeaningNetworkNode | MeaningNetworkEdge, kind: "node" | "edge") => {
    const content: MeaningNetworkCopiedContent = kind === "node"
      ? {
          kind,
          label: renamedMeaningNetworkMarkers[(item as MeaningNetworkNode).node_id] || (item as MeaningNetworkNode).label,
          description: (item as MeaningNetworkNode).description,
          node_type: (item as MeaningNetworkNode).node_type,
          attributes: (item as MeaningNetworkNode).attributes,
          maturity: (item as MeaningNetworkNode).maturity,
          evidence_refs: (item as MeaningNetworkNode).evidence_refs || [],
        }
      : {
          kind,
          edge_type: (item as MeaningNetworkEdge).edge_type,
          maturity: (item as MeaningNetworkEdge).maturity,
          evidence_refs: (item as MeaningNetworkEdge).evidence_refs || [],
        };
    setCopiedMeaningNetworkContent(content);
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(JSON.stringify(content, null, 2)).catch(() => undefined);
    }
    eventBus.emit("meaningNetworkContentCopied", {
      videoId: selectedVideoId,
      kind,
      content,
    });
  }, [renamedMeaningNetworkMarkers, selectedVideoId]);

  const pasteMeaningNetworkContentOntoNode = useCallback((targetNode: MeaningNetworkNode) => {
    if (!copiedMeaningNetworkContent) return;
    const label = copiedMeaningNetworkContent.label?.trim();
    if (label) {
      setRenamedMeaningNetworkMarkers((current) => ({ ...current, [targetNode.node_id]: label }));
    }
    const sourceRefs = copiedMeaningNetworkContent.evidence_refs || [];
    if (sourceRefs.length) {
      setDraftMeaningNetworkNodes((current) =>
        current.map((node) =>
          node.node_id === targetNode.node_id
            ? {
                ...node,
                description: copiedMeaningNetworkContent.description || node.description,
                attributes: {
                  ...(node.attributes || {}),
                  pasted_content_from: copiedMeaningNetworkContent.kind,
                  ...(copiedMeaningNetworkContent.attributes || {}),
                },
                evidence_refs: [...sourceRefs, ...(node.evidence_refs || [])],
              }
            : node,
        ),
      );
    }
    eventBus.emit("meaningNetworkContentPasted", {
      videoId: selectedVideoId,
      target_node_id: targetNode.node_id,
      copied_kind: copiedMeaningNetworkContent.kind,
      applied_label: label,
      evidence_refs: sourceRefs,
    });
  }, [copiedMeaningNetworkContent, selectedVideoId]);

  const pasteMeaningNetworkEdgeDuplicate = useCallback(() => {
    if (!copiedMeaningNetworkEdge) return;
    const pasted: MeaningNetworkEdge = {
      ...copiedMeaningNetworkEdge,
      edge_id: `copy:${copiedMeaningNetworkEdge.edge_id}:${Date.now()}`,
      edge_type: copiedMeaningNetworkEdge.edge_type || "copy_of_anchor",
      maturity: { ...(copiedMeaningNetworkEdge.maturity || {}), level: "analyst_reviewed", authority: "analyst" },
      evidence_refs: [
        {
          evidence_id: `copy:${copiedMeaningNetworkEdge.edge_id}`,
          source_type: "manual_annotation",
          time_range: meaningNetworkEvidenceTimeRange(copiedMeaningNetworkEdge.evidence_refs) || undefined,
          traceback_record_id: `traceback:copy:${copiedMeaningNetworkEdge.edge_id}`,
        },
        ...(copiedMeaningNetworkEdge.evidence_refs || []),
      ],
      ui: {
        ...(copiedMeaningNetworkEdge.ui || {}),
        quick_confirm_enabled: true,
        copy_paste_enabled: true,
        update_enabled: true,
        source_navigation_enabled: true,
      },
    };
    setDraftMeaningNetworkEdges((current) => [pasted, ...current]);
    eventBus.emit("meaningNetworkEdgePasted", {
      videoId: selectedVideoId,
      source_edge_id: copiedMeaningNetworkEdge.edge_id,
      target_edge_id: pasted.edge_id,
      edge_type: pasted.edge_type,
    });
  }, [copiedMeaningNetworkEdge, selectedVideoId]);

  const addMeaningNetworkNodeAtScene = useCallback((nodeType: string) => {
    const start = activeMeaningNetworkScene?.start ?? activeScene?.start ?? 0;
    const end = activeMeaningNetworkScene?.end ?? activeScene?.end ?? start;
    const laneId = meaningNetworkLaneIdForNodeType(nodeType);
    const presenceMode = meaningNetworkPresenceModeForNodeType(nodeType);
    const node: MeaningNetworkNode = {
      node_id: `draft:${nodeType}:${Date.now()}`,
      node_type: nodeType,
      label: `${meaningNetworkNodeKindLabel(nodeType)} candidate`,
      description: "Analyst-created Meaning Network node. Confirm or rename before mature proliferation.",
      attributes: {
        scene_key: activeSceneKey,
        analyst_created: true,
        lane_id: laneId,
        presence_mode: presenceMode,
      },
      maturity: { level: "analyst_reviewed", authority: "analyst", confidence: 1 },
      evidence_refs: [
        {
          evidence_id: `manual:${nodeType}:${Date.now()}`,
          source_type: "manual_annotation",
          time_range: { start, end },
          traceback_record_id: `traceback:manual:${nodeType}`,
        },
      ],
      ui: {
        display_group: "analyst_added_nodes",
        quick_confirm_enabled: true,
        copy_paste_enabled: true,
        update_enabled: true,
        source_navigation_enabled: true,
      },
    };
    setDraftMeaningNetworkNodes((current) => [node, ...current]);
    eventBus.emit("meaningNetworkNodeAdded", { videoId: selectedVideoId, node });
  }, [activeMeaningNetworkScene?.end, activeMeaningNetworkScene?.start, activeScene?.end, activeScene?.start, activeSceneKey, selectedVideoId]);

  const addMeaningNetworkLane = useCallback(async () => {
    const label = window.prompt("Add Meaning Network timeline lane", "Off-camera threat");
    const trimmed = label?.trim();
    if (!trimmed || !selectedVideoId) return;
    const lane: MeaningNetworkLane = {
      lane_id: `custom:${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "_")}:${Date.now()}`,
      label: trimmed,
    };
    setDraftMeaningNetworkLanes((current) => [...current, lane]);
    const existing = analysisData?.annotationCorrections || {};
    const now = new Date().toISOString();
    const nextCorrections: AnnotationCorrections = {
      ...existing,
      analysis_id: selectedVideoId,
      version: 1,
      updated_at: now,
      updated_by: "analyst",
      text_substitutions: existing.text_substitutions || [],
      label_overrides: existing.label_overrides || [],
      manual_transcript_entries: existing.manual_transcript_entries || [],
      manual_visual_annotations: existing.manual_visual_annotations || [],
      proliferation_decisions: existing.proliferation_decisions || [],
      master_schema_presence_intervals: existing.master_schema_presence_intervals || [],
      meaning_network_custom_lanes: [
        ...(existing.meaning_network_custom_lanes || []),
        { lane_id: lane.lane_id, label: lane.label, created_by: "analyst", updated_at: now },
      ],
    };
    await VideoService.saveAnnotationCorrections(selectedVideoId, nextCorrections);
    const refreshed = await VideoService.refreshAnalysis(selectedVideoId);
    setAnalysisData(refreshed);
    eventBus.emit("meaningNetworkLaneAdded", {
      videoId: selectedVideoId,
      lane,
      event_type: "master_schema_updated",
      update_source: "meaning_network_lane_tooling",
      update_authority: "manual_correction",
    });
  }, [analysisData?.annotationCorrections, selectedVideoId]);

  const addMeaningNetworkSceneAtTimeline = useCallback(() => {
    const lastSceneEnd = Math.max(0, ...meaningNetworkSceneSegments.map((scene) => Number(scene.end || 0)));
    const seedScene = activeMeaningNetworkScene || activeScene;
    const duration = Math.max(1, Number(seedScene?.duration || 5));
    const start = seedScene ? Math.max(Number(seedScene.start || 0), Number(seedScene.end || 0)) : lastSceneEnd;
    const scene: MeaningSceneSegment = {
      scene_index: Math.max(0, ...meaningNetworkSceneSegments.map((item) => Number(item.scene_index || 0))) + 1,
      start,
      end: start + duration,
      duration,
    };
    setDraftMeaningNetworkScenes((current) => [...current, scene]);
    setFocusedMeaningNetworkSceneKey(meaningNetworkSceneKey(scene));
    setMeaningNetworkViewMode("graph");
    eventBus.emit("meaningNetworkSceneAdded", {
      videoId: selectedVideoId,
      scene_key: meaningNetworkSceneKey(scene),
      time_range: { start: scene.start, end: scene.end },
      maturity_result: "analyst_reviewed_scene_boundary",
    });
  }, [activeMeaningNetworkScene, activeScene, meaningNetworkSceneSegments, selectedVideoId]);

  const deleteFocusedMeaningNetworkScene = useCallback(() => {
    const sceneKey = focusedMeaningNetworkSceneKey || activeSceneKey;
    setHiddenMeaningNetworkScenes((current) => ({ ...current, [sceneKey]: true }));
    setDraftMeaningNetworkScenes((current) =>
      current.filter((scene, index) => meaningNetworkSceneKey(scene, index) !== sceneKey),
    );
    setFocusedMeaningNetworkSceneKey(null);
    eventBus.emit("meaningNetworkSceneDeleted", {
      videoId: selectedVideoId,
      scene_key: sceneKey,
      maturity_result: "analyst_removed_scene_from_network_view",
    });
  }, [activeSceneKey, focusedMeaningNetworkSceneKey, selectedVideoId]);

  const pasteMeaningNetworkNodeAtScene = useCallback(() => {
    if (!copiedMeaningNetworkNode) {
      return;
    }
    const start = activeMeaningNetworkScene?.start ?? activeScene?.start ?? meaningNetworkEvidenceStart(copiedMeaningNetworkNode.evidence_refs);
    const end = activeMeaningNetworkScene?.end ?? activeScene?.end ?? start;
    const pasted: MeaningNetworkNode = {
      ...copiedMeaningNetworkNode,
      node_id: `copy:${copiedMeaningNetworkNode.node_id}:${Date.now()}`,
      label: renamedMeaningNetworkMarkers[copiedMeaningNetworkNode.node_id] || copiedMeaningNetworkNode.label,
      attributes: {
        ...(copiedMeaningNetworkNode.attributes || {}),
        copied_from_node_id: copiedMeaningNetworkNode.node_id,
        scene_key: activeSceneKey,
        analyst_pasted_to_coordinate: true,
      },
      maturity: { level: "analyst_reviewed", authority: "analyst", confidence: 1 },
      evidence_refs: [
        {
          evidence_id: `copy:${copiedMeaningNetworkNode.node_id}`,
          source_type: "manual_annotation",
          time_range: { start, end },
          traceback_record_id: `traceback:copy:${copiedMeaningNetworkNode.node_id}`,
        },
        ...(copiedMeaningNetworkNode.evidence_refs || []),
      ],
      ui: {
        ...(copiedMeaningNetworkNode.ui || {}),
        display_group: "analyst_pasted_nodes",
        quick_confirm_enabled: true,
        copy_paste_enabled: true,
        update_enabled: true,
        source_navigation_enabled: true,
      },
    };
    setDraftMeaningNetworkNodes((current) => [pasted, ...current]);
    eventBus.emit("meaningNetworkAnchorPasted", {
      videoId: selectedVideoId,
      source_node_id: copiedMeaningNetworkNode.node_id,
      target_node_id: pasted.node_id,
      target_time: start,
      creates_edge_type: "copy_of_anchor",
    });
  }, [activeMeaningNetworkScene?.end, activeMeaningNetworkScene?.start, activeScene?.end, activeScene?.start, activeSceneKey, copiedMeaningNetworkNode, renamedMeaningNetworkMarkers, selectedVideoId]);

  const renameMeaningNetworkNode = useCallback((node: MeaningNetworkNode) => {
    if (typeof window === "undefined") {
      return;
    }
    const nextLabel = window.prompt("Rename Meaning Network node", renamedMeaningNetworkMarkers[node.node_id] || node.label);
    if (!nextLabel || !nextLabel.trim()) {
      return;
    }
    setRenamedMeaningNetworkMarkers((current) => ({ ...current, [node.node_id]: nextLabel.trim() }));
    eventBus.emit("meaningNetworkNodeRenamed", {
      videoId: selectedVideoId,
      node_id: node.node_id,
      label: nextLabel.trim(),
      evidence_refs: node.evidence_refs || [],
    });
  }, [renamedMeaningNetworkMarkers, selectedVideoId]);

  const runMeaningNetworkSupportAction = useCallback((actionRaw: string) => {
    const action = String(actionRaw);
    const selectedNode = selectedMeaningNetworkNodeId
      ? meaningNetworkNodes.find((node) => node.node_id === selectedMeaningNetworkNodeId)
      : null;
    const selectedEdge = meaningNetworkSheet?.kind === "edge" ? meaningNetworkSheet.edge : null;
    const fallbackNode =
      meaningNetworkGraph.nodes.find((node) => meaningNetworkCanonicalNodeType(node.node_type) !== "scene") ||
      meaningNetworkGraph.nodes[0] ||
      meaningNetworkNodes[0] ||
      null;
    const fallbackEdge = meaningNetworkGraph.edges[0] || meaningNetworkEdges[0] || null;
    const activeNode = selectedNode || fallbackNode;
    const activeEdge = selectedEdge || fallbackEdge;

    if (action === "add_node") {
      addMeaningNetworkNodeAtScene("meaning_candidate");
      return;
    }

    if (action === "add_edge") {
      if (!activeNode) return;
      const scene = activeMeaningNetworkScene || activeScene;
      const sceneNode = scene ? sceneSegmentToMeaningNode(scene, Number(scene.scene_index || 1) - 1) : null;
      const targetNode = sceneNode && sceneNode.node_id !== activeNode.node_id
        ? sceneNode
        : meaningNetworkGraph.nodes.find((node) => node.node_id !== activeNode.node_id) || null;
      if (!targetNode) return;
      const timeRange =
        meaningNetworkEvidenceTimeRange(activeNode.evidence_refs) ||
        meaningNetworkEvidenceTimeRange(targetNode.evidence_refs) ||
        (scene ? { start: Number(scene.start || 0), end: Number(scene.end || scene.start || 0) } : undefined);
      const edge: MeaningNetworkEdge = {
        edge_id: `draft:edge:${activeNode.node_id}:${targetNode.node_id}:${Date.now()}`,
        source_node_id: activeNode.node_id,
        target_node_id: targetNode.node_id,
        edge_type: "analyst_structural_link",
        weight: 1,
        maturity: { level: "analyst_reviewed", authority: "analyst", confidence: 1 },
        evidence_refs: [
          {
            evidence_id: `manual:edge:${Date.now()}`,
            source_type: "manual_annotation",
            time_range: timeRange,
            traceback_record_id: `traceback:manual-edge:${activeNode.node_id}`,
          },
        ],
        ui: {
          quick_confirm_enabled: true,
          copy_paste_enabled: true,
          update_enabled: true,
          source_navigation_enabled: true,
        },
      };
      setDraftMeaningNetworkEdges((current) => [edge, ...current]);
      setMeaningNetworkSheet({ kind: "edge", edge });
      eventBus.emit("meaningNetworkEdgeAdded", {
        videoId: selectedVideoId,
        edge,
        source_panel: "MeaningNetwork",
      });
      return;
    }

    if (action === "quick_confirm") {
      if (activeNode) {
        void quickConfirmMeaningNetworkNode(activeNode);
        return;
      }
      if (activeEdge) {
        void persistMeaningNetworkEdgeDecision(activeEdge, "confirmed");
      }
      return;
    }

    if (action === "copy_anchor") {
      if (activeNode) {
        copyMeaningNetworkNode(activeNode);
      } else if (activeEdge) {
        copyMeaningNetworkEdge(activeEdge);
      }
      return;
    }

    if (action === "paste_anchor") {
      if (copiedMeaningNetworkNode) {
        pasteMeaningNetworkNodeAtScene();
      } else if (copiedMeaningNetworkEdge) {
        pasteMeaningNetworkEdgeDuplicate();
      }
      return;
    }

    if (action === "rename_node") {
      if (activeNode) renameMeaningNetworkNode(activeNode);
      return;
    }

    if (action === "jump_to_video_time") {
      if (activeNode) {
        navigateToMeaningNetworkEvidence(activeNode);
      } else if (activeEdge) {
        navigateToMeaningNetworkEvidence(activeEdge);
      }
      return;
    }

    if (action === "open_traceback_drawer") {
      if (activeNode) {
        openMeaningNetworkTraceback(activeNode, "node");
      } else if (activeEdge) {
        openMeaningNetworkTraceback(activeEdge, "edge");
      }
    }
  }, [
    activeMeaningNetworkScene,
    activeScene,
    addMeaningNetworkNodeAtScene,
    copiedMeaningNetworkEdge,
    copiedMeaningNetworkNode,
    copyMeaningNetworkEdge,
    copyMeaningNetworkNode,
    meaningNetworkEdges,
    meaningNetworkGraph.edges,
    meaningNetworkGraph.nodes,
    meaningNetworkNodes,
    meaningNetworkSheet,
    navigateToMeaningNetworkEvidence,
    openMeaningNetworkTraceback,
    pasteMeaningNetworkEdgeDuplicate,
    pasteMeaningNetworkNodeAtScene,
    persistMeaningNetworkEdgeDecision,
    quickConfirmMeaningNetworkNode,
    renameMeaningNetworkNode,
    selectedMeaningNetworkNodeId,
    selectedVideoId,
  ]);

  const participantGroups = useMemo(
    () =>
      sortParticipantGroupsByArchetype(
        buildParticipantGroupsWithMetadataProfiles(characterInstructions, narrativeAgentProfiles),
        activeArchetypeLens,
      ),
    [characterInstructions, narrativeAgentProfiles, activeArchetypeLens],
  );
  const activeArchetype = DRAMATIC_ARCHETYPE_LENSES.find(
    (lens) => lens.id === activeArchetypeLens,
  ) || DRAMATIC_ARCHETYPE_LENSES[0];
  const characterPathReadingsByAgent = useMemo(() => {
    const groups = new Map<string, InterpretiveReading[]>();
    for (const reading of characterPathReadings) {
      if (!readingCanSurface(reading)) continue;
      const label =
        reading.narrative_agent?.current_label ||
        reading.narrative_agent?.profile_key ||
        "Narrative Agent";
      groups.set(label, [...(groups.get(label) || []), reading]);
    }
    return [...groups.entries()].sort((left, right) => left[0].localeCompare(right[0]));
  }, [characterPathReadings]);
  const scenePresenceReadings = useMemo(
    () =>
      characterPathReadings
        .filter((reading) => reading.reading_type === "scene_presence")
        .filter(readingCanSurface)
        .sort((left, right) => readingStartSeconds(left) - readingStartSeconds(right)),
    [characterPathReadings],
  );
  const activeArchetypeMatches = archetypeMatches(characterInstructions, activeArchetypeLens);
  const strongestArchetypeParticipant = participantGroups.find(
    ([, items]) => archetypeScore(items, activeArchetypeLens) > 0,
  );
  const sceneAgentRows = useMemo(() => {
    if (!activeScene) return [];
    return narrativeAgentProfiles.map((profile, index) => {
      const profileKey = narrativeAgentProfileKey(profile, index);
      const aliases = narrativeAgentProfileAliases(profile);
      const sceneInstructions = instructions.filter(
        (instruction) =>
          instructionOverlapsScene(instruction, activeScene) &&
          (instruction.participants_involved || []).some((participant) =>
            aliases.some((alias) => {
              const participantKey = normalizeAgentKey(participant);
              return participantKey === alias || participantKey.includes(alias) || alias.includes(participantKey);
            }),
          ),
      );
      const persistenceSignals = agentPersistenceInstructionsForParticipant(
        instructions.filter((instruction) => instructionOverlapsScene(instruction, activeScene)),
        profile.narrative_agent_name || profile.attached_performer_metadata?.actor_name || profileKey,
      );
      const lines = (analysisData?.transcriptTimeline || analysisData?.transcript || [])
        .filter((line) => line.start <= activeScene.end && line.end >= activeScene.start)
        .filter((line) => lineMatchesProfile(line, profile, sourceMediaMetadata))
        .slice(0, 4);
      const manualAnnotations = manualAnnotationsForProfileInScene(
        analysisData?.annotations,
        profile,
        activeScene,
      ).slice(0, 6);
      const audioProsody = audioProsodyForProfileInScene(
        analysisData?.audioProsody,
        profile,
        activeScene,
        analysisData?.transcriptTimeline || analysisData?.transcript || [],
        sourceMediaMetadata,
      ).slice(0, 4);
      const sourceSamples = sourceSamplesForProfileInScene(
        analysisData?.sourceSamples,
        profile,
        activeScene,
        manualAnnotations,
      ).slice(0, 4);
      const expressions = expressionSamplesForSceneAgent(
        analysisData?.expressionResults || [],
        activeScene,
        sceneInstructions,
      );
      const staged = (stagedSceneAgents[activeSceneKey] || []).includes(profileKey);
      const present =
        sceneInstructions.length > 0 ||
        persistenceSignals.length > 0 ||
        lines.length > 0 ||
        manualAnnotations.length > 0 ||
        audioProsody.length > 0 ||
        sourceSamples.length > 0;
      return {
        profile,
        profileKey,
        status: staged ? "staged" : present ? "surfaced" : "not surfaced",
        sceneInstructions,
        persistenceSignals,
        lines,
        manualAnnotations,
        audioProsody,
        sourceSamples,
        expressions,
      };
    });
  }, [
    analysisData?.annotations,
    analysisData?.audioProsody,
    activeScene,
    activeSceneKey,
    analysisData?.expressionResults,
    analysisData?.sourceSamples,
    analysisData?.transcript,
    analysisData?.transcriptTimeline,
    instructions,
    narrativeAgentProfiles,
    sourceMediaMetadata,
    stagedSceneAgents,
  ]);

  const addProfileToScene = useCallback((profileKey: string) => {
    setStagedSceneAgents((current) => {
      const existing = current[activeSceneKey] || [];
      if (existing.includes(profileKey)) return current;
      return { ...current, [activeSceneKey]: [...existing, profileKey] };
    });
  }, [activeSceneKey]);

  const removeProfileFromScene = useCallback((profileKey: string) => {
    setStagedSceneAgents((current) => ({
      ...current,
      [activeSceneKey]: (current[activeSceneKey] || []).filter((item) => item !== profileKey),
    }));
  }, [activeSceneKey]);

  const toggleProfileSceneActivation = useCallback((sceneKey: string, profileKey: string) => {
    setStagedSceneAgents((current) => {
      const existing = current[sceneKey] || [];
      if (existing.includes(profileKey)) {
        return {
          ...current,
          [sceneKey]: existing.filter((item) => item !== profileKey),
        };
      }
      return {
        ...current,
        [sceneKey]: [...existing, profileKey],
      };
    });
  }, []);

  const characterSceneGovernanceRows = useMemo<CharacterSceneGovernanceRow[]>(() => {
    const rows: CharacterSceneGovernanceRow[] = narrativeAgentProfiles.map((profile, index) => {
      const profileKey = narrativeAgentProfileKey(profile, index);
      const aliases = narrativeAgentProfileAliases(profile);
      const scenes = sceneSegments.map((scene, sceneIndex) => {
        const sceneKey = String(scene.scene_index ?? sceneIndex + 1);
        const sceneInstructions = instructions.filter(
          (instruction) =>
            instructionOverlapsScene(instruction, scene) &&
            (instruction.participants_involved || []).some((participant) =>
              aliases.some((alias) => {
                const participantKey = normalizeAgentKey(participant);
                return participantKey === alias || participantKey.includes(alias) || alias.includes(participantKey);
              }),
            ),
        );
        const lines = (analysisData?.transcriptTimeline || analysisData?.transcript || [])
          .filter((line) => line.start <= scene.end && line.end >= scene.start)
          .filter((line) => lineMatchesProfile(line, profile, sourceMediaMetadata));
        const manualAnnotations = manualAnnotationsForProfileInScene(
          analysisData?.annotations,
          profile,
          scene,
        );
        const audioProsody = audioProsodyForProfileInScene(
          analysisData?.audioProsody,
          profile,
          scene,
          analysisData?.transcriptTimeline || analysisData?.transcript || [],
          sourceMediaMetadata,
        );
        const sourceSamples = sourceSamplesForProfileInScene(
          analysisData?.sourceSamples,
          profile,
          scene,
          manualAnnotations,
        );
        const persistenceSignals = agentPersistenceInstructionsForParticipant(
          instructions.filter((instruction) => instructionOverlapsScene(instruction, scene)),
          profile.narrative_agent_name || profile.attached_performer_metadata?.actor_name || profileKey,
        );
        const staged = (stagedSceneAgents[sceneKey] || []).includes(profileKey);
        const surfaced =
          sceneInstructions.length > 0 ||
          lines.length > 0 ||
          manualAnnotations.length > 0 ||
          audioProsody.length > 0 ||
          sourceSamples.length > 0 ||
          persistenceSignals.length > 0;
        return {
          scene,
          sceneIndex,
          sceneKey,
          staged,
          surfaced,
          sceneInstructions,
          lines,
          manualAnnotations,
          audioProsody,
          sourceSamples,
          persistenceSignals,
        };
      });
      return {
        label: formatNarrativeAgentProfileBrief(profile),
        profile,
        profileKey,
        scenes,
      };
    });
    const knownProfileAliases = new Set(
      narrativeAgentProfiles.flatMap((profile) => narrativeAgentProfileAliases(profile)),
    );
    const participantRows: CharacterSceneGovernanceRow[] = narrativeAgentProfiles.length
      ? []
      : participantGroups
      .filter(([participant]) => {
        const participantKey = normalizeAgentKey(participant);
        return (
          participantKey &&
          !isUnknownAgentLabel(participantKey) &&
          !knownProfileAliases.has(participantKey) &&
          !narrativeAgentProfiles.some((profile) => profileMatchesParticipant(profile, participant))
        );
      })
      .map(([participant]) => {
        const participantKey = normalizeAgentKey(participant);
        const profileKey = `participant:${participantKey || participant}`;
        const scenes = sceneSegments.map((scene, sceneIndex) => {
          const sceneKey = String(scene.scene_index ?? sceneIndex + 1);
          const sceneInstructions = instructions.filter(
            (instruction) =>
              instructionOverlapsScene(instruction, scene) &&
              (instruction.participants_involved || []).some((candidate) => {
                const candidateKey = normalizeAgentKey(candidate);
                return (
                  candidateKey === participantKey ||
                  candidateKey.includes(participantKey) ||
                  participantKey.includes(candidateKey)
                );
              }),
          );
          const lines = (analysisData?.transcriptTimeline || analysisData?.transcript || [])
            .filter((line) => line.start <= scene.end && line.end >= scene.start)
            .filter((line) => normalizeAgentKey(line.speaker).includes(participantKey));
          const manualAnnotations: Array<Record<string, any>> = [];
          const audioProsody: Array<Record<string, any>> = [];
          const sourceSamples: Array<Record<string, any>> = [];
          const persistenceSignals = agentPersistenceInstructionsForParticipant(
            instructions.filter((instruction) => instructionOverlapsScene(instruction, scene)),
            participant,
          );
          const staged = (stagedSceneAgents[sceneKey] || []).includes(profileKey);
          const surfaced = sceneInstructions.length > 0 || lines.length > 0 || persistenceSignals.length > 0;
          return {
            scene,
            sceneIndex,
            sceneKey,
            staged,
            surfaced,
            sceneInstructions,
            lines,
            manualAnnotations,
            audioProsody,
            sourceSamples,
            persistenceSignals,
          };
        });
        return {
          label: participant,
          profileKey,
          scenes,
        };
      });

    return [...rows, ...participantRows].sort((left, right) =>
      left.label.localeCompare(right.label),
    );
  }, [
    analysisData?.transcript,
    analysisData?.transcriptTimeline,
    analysisData?.annotations,
    analysisData?.audioProsody,
    analysisData?.sourceSamples,
    instructions,
    narrativeAgentProfiles,
    participantGroups,
    sceneSegments,
    sourceMediaMetadata,
    stagedSceneAgents,
  ]);

  const narrativeAgentDossiers = useMemo(
    () => narrativeAgentDossierRows(characterSceneGovernanceRows),
    [characterSceneGovernanceRows],
  );

  const toggleCharacterSceneProfile = useCallback((profileKey: string) => {
    setOpenCharacterSceneProfiles((current) => ({
      ...current,
      [profileKey]: !current[profileKey],
    }));
  }, []);

  const openNarrativeAgentPaths = useCallback(() => {
    eventBus.emit("openPanelRequest", {
      panelType: "ManualIdentification",
      panelProps: selectedVideoId ? { videoId: selectedVideoId } : {},
    });
  }, [selectedVideoId]);

  return (
    <div className="flex h-full flex-col bg-[#161616] text-slate-100">
      <div className="border-b border-white/8 bg-[#141414] px-3 py-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-[0.18em] text-slate-400">
              Meaning / Plot
            </div>
            <div className="mt-1 truncate text-[11px] text-slate-500">
              Review plot claims, compare lenses, and jump every candidate back to source evidence.
            </div>
          </div>
          <div className="text-right text-[10px] text-slate-500">
            {instructions.length} candidates / {activeNarrativeLensReadings.length || plotInstructions.length} in current lens
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-1">
          {PLOT_LENSES.map((lens) => (
            <button
              key={lens.id}
              type="button"
              onClick={() => setActiveLens(lens.id)}
              title={meaningNetworkLensLayoutProfile(lens.id).description}
              className={`rounded border px-2 py-1 text-[11px] ${
                activeLens === lens.id
                  ? "border-cyan-600/60 bg-cyan-950/35 text-cyan-100"
                  : "border-white/10 bg-[#101010] text-slate-400 hover:bg-white/5"
              }`}
            >
              {lens.label}
            </button>
          ))}
        </div>
        <div className="mt-1 text-[10px] leading-relaxed text-slate-500" data-vaa1-meaning-plot-lens-description="true">
          {meaningNetworkGraph.lensProfile.label}: {meaningNetworkGraph.lensProfile.description}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-3" data-vaa1-meaning-plot-panel-scroll="true">
        <MeaningPlotConfirmationStrip analysisData={analysisData} />
        <div className="mb-3 mt-2">
          <NativeStatisticalInterpretationStrip run={analysisData?.nativeStatisticalInterpretation} panel="meaning_plot" />
        </div>
        <div className="mb-3 flex flex-wrap gap-1 text-[9px]" data-vaa1-speaker-resolution-audit="true">
          {Object.entries(speakerResolutionAudit).map(([status, count]) => (
            <span key={status} className="rounded border border-slate-800 bg-black/25 px-2 py-1 text-slate-400">
              {status}: {count}
            </span>
          ))}
        </div>
        {loading ? (
          <div className="grid h-full min-h-0 min-w-[980px] grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] gap-3">
            <section className="flex min-h-0 flex-col rounded border border-white/8 bg-[#121212]">
              <div className="border-b border-white/8 px-3 py-2">
                <div className="h-3 w-24 animate-pulse rounded bg-slate-800"></div>
                <div className="mt-2 h-2 w-48 animate-pulse rounded bg-slate-800"></div>
              </div>
              <div className="flex-1 space-y-2 p-2">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div key={`plot-skel-${i}`} className="h-[52px] w-full animate-pulse rounded border border-slate-800 bg-[#101010] px-2.5 py-2">
                    <div className="h-3 w-1/2 rounded bg-slate-700/50"></div>
                    <div className="mt-2 h-2 w-1/3 rounded bg-slate-800"></div>
                  </div>
                ))}
              </div>
            </section>
            <section className="flex min-h-0 flex-col rounded border border-white/8 bg-[#121212]">
              <div className="border-b border-white/8 px-3 py-2">
                <div className="h-3 w-32 animate-pulse rounded bg-slate-800"></div>
                <div className="mt-2 h-2 w-56 animate-pulse rounded bg-slate-800"></div>
              </div>
              <div className="flex-1 space-y-3 p-2">
                {[1, 2].map((i) => (
                  <div key={`char-skel-${i}`} className="rounded border border-slate-800 bg-[#101010]/60">
                    <div className="border-b border-slate-800 px-2.5 py-2">
                      <div className="h-2 w-20 animate-pulse rounded bg-slate-800"></div>
                    </div>
                    <div className="space-y-1.5 p-1.5">
                      {[1, 2, 3].map((j) => (
                        <div key={`char-skel-item-${j}`} className="h-[52px] w-full animate-pulse rounded border border-slate-800 bg-[#101010] px-2.5 py-2">
                          <div className="h-3 w-1/2 rounded bg-slate-700/50"></div>
                          <div className="mt-2 h-2 w-1/3 rounded bg-slate-800"></div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : !selectedVideoId ? (
          <div className="rounded border border-white/8 bg-[#121212] px-4 py-4 text-sm text-slate-400">
            Open an analysis to view meaning and plot paths.
          </div>
        ) : !hasMeaningPlotSurface ? (
          <div className="rounded border border-white/8 bg-[#121212] px-4 py-4 text-sm text-slate-400">
            No second-order meaning candidates surfaced for this analysis yet.
          </div>
        ) : (
          <div className="flex min-h-full min-w-[980px] flex-col gap-3">
            <section
              className="rounded border border-cyan-900/40 bg-cyan-950/10 px-3 py-1.5"
              data-vaa1-meaning-plot-operational-workbench="true"
              data-vaa1-meaning-plot-guided-workspace="true"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2 text-[10px] text-slate-300">
                  <span className="font-semibold uppercase tracking-[0.14em] text-cyan-200">
                    {PLOT_LENSES.find((lens) => lens.id === activeLens)?.label}
                  </span>
                  <span className="rounded border border-slate-800 bg-[#101010] px-1.5 py-0.5">
                    {meaningNetworkGraph.nodes.length} nodes / {meaningNetworkGraph.edges.length} edges
                  </span>
                  <span className="rounded border border-slate-800 bg-[#101010] px-1.5 py-0.5">
                    {activeNarrativeLensReadings.length || plotInstructions.length} readings
                  </span>
                  <span className="rounded border border-slate-800 bg-[#101010] px-1.5 py-0.5">
                    {sceneSegments.length} scenes
                  </span>
                  <span className="rounded border border-slate-800 bg-[#101010] px-1.5 py-0.5">
                    {characterPathReadings.length || characterSceneGovernanceRows.length} agent paths
                  </span>
                </div>
                <div className="flex shrink-0 flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => openMeaningPlotWorkQueue("plot", plotPathRef)}
                    className="rounded border border-cyan-700/60 bg-[#101010] px-2 py-1 text-[10px] text-cyan-100 hover:bg-cyan-950/25"
                  >
                    Review plot claims
                  </button>
                  <button
                    type="button"
                    onClick={() => openMeaningPlotWorkQueue("characters", sceneAgentBrowserRef, "scene_agents")}
                    className="rounded border border-slate-700 bg-[#101010] px-2 py-1 text-[10px] text-slate-300 hover:border-cyan-700 hover:text-cyan-100"
                  >
                    Check scene agents
                  </button>
                  <button
                    type="button"
                    onClick={() => openMeaningPlotWorkQueue("characters", dramaticArchetypeReadingsRef, "dramatic_archetypes")}
                    className="rounded border border-slate-700 bg-[#101010] px-2 py-1 text-[10px] text-slate-300 hover:border-cyan-700 hover:text-cyan-100"
                  >
                    Test archetypes
                  </button>
                  <button
                    type="button"
                    onClick={openNarrativeAgentPaths}
                    className="rounded border border-slate-700 bg-[#101010] px-2 py-1 text-[10px] text-slate-300 hover:border-cyan-700 hover:text-cyan-100"
                  >
                    Open agent paths
                  </button>
                </div>
              </div>
              {meaningNetworkSaveFeedback ? (
                <div
                  className={`mt-2 rounded border px-2.5 py-2 ${
                    meaningNetworkSaveFeedback.status === "saved"
                      ? "border-emerald-800/70 bg-emerald-950/20"
                      : meaningNetworkSaveFeedback.status === "staged"
                        ? "border-amber-800/70 bg-amber-950/20"
                        : "border-rose-900/70 bg-rose-950/20"
                  }`}
                  data-vaa1-meaning-network-proliferation-feedback="true"
                  data-vaa1-meaning-network-save-state={meaningNetworkSaveFeedback.status}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-emerald-100">
                        {meaningNetworkSaveFeedback.message}
                      </div>
                      <div className="mt-0.5 text-[10px] leading-relaxed text-slate-300">
                        {meaningNetworkSaveFeedback.detail}
                      </div>
                    </div>
                    <div className="shrink-0 rounded border border-emerald-800/70 bg-[#101010] px-2 py-1 text-[9px] uppercase tracking-[0.12em] text-emerald-200">
                      Data Maturity Proliferation
                    </div>
                  </div>
                  <div className="mt-1 text-[9px] text-slate-500">
                    Saved correction bundle / {new Date(meaningNetworkSaveFeedback.updatedAt).toLocaleTimeString()}
                  </div>
                </div>
              ) : null}
            </section>

            <section
              className={
                meaningNetworkExpanded
                  ? "fixed left-4 top-4 z-50 h-[calc(100vh-2rem)] w-[calc(100vw-2rem)] resize overflow-auto rounded border border-teal-700/60 bg-[#080b0b] px-4 py-3 shadow-2xl shadow-black/70"
                  : dedicatedMeaningNetworkPanel
                  ? "flex min-h-[620px] resize flex-col overflow-visible rounded border border-teal-700/60 bg-[#080b0b] px-4 py-3"
                  : "max-h-[calc(100vh-170px)] overflow-auto rounded border border-teal-900/40 bg-teal-950/10 px-3 py-2"
              }
              data-vaa1-meaning-network-panel-tools="true"
              data-vaa1-meaning-network-bounded-workbench="true"
              data-vaa1-meaning-network-expanded={meaningNetworkExpanded ? "true" : "false"}
              data-vaa1-meaning-network-dedicated-panel={dedicatedMeaningNetworkPanel ? "true" : "false"}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-teal-200">
                    Datascene Meaning Network
                  </div>
                  <div className="mt-0.5 max-w-3xl text-[10px] leading-relaxed text-slate-400">
                    Fast manual graph work: confirm source-linked nodes, add new nodes at the current scene coordinate,
                    copy known nodes, paste linked duplicates, and jump every marker back to video evidence.
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => setMeaningNetworkExpanded((value) => !value)}
                    className="rounded border border-cyan-700/70 bg-[#101010] px-2 py-1 text-[10px] text-cyan-100 hover:bg-cyan-950/25"
                    data-vaa1-meaning-network-expand-toggle="true"
                  >
                    {meaningNetworkExpanded ? "Collapse" : "Expand"}
                  </button>
                  {meaningNetworkExpanded ? (
                    <button
                      type="button"
                      onClick={closeMeaningNetworkOverlay}
                      className="rounded border border-rose-800/70 bg-[#101010] px-2 py-1 text-[10px] text-rose-100 hover:bg-rose-950/25"
                      data-vaa1-meaning-network-close-overlay="true"
                    >
                      Close graph
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setMeaningNetworkExpanded(true)}
                    disabled={meaningNetworkExpanded}
                    className="rounded border border-cyan-700/70 bg-[#101010] px-2 py-1 text-[10px] text-cyan-100 hover:bg-cyan-950/25"
                    data-vaa1-meaning-network-open-own-panel="true"
                    data-vaa1-meaning-network-fullscreen-preserves-instance="true"
                    title="Expand this Meaning Network instance without reloading its data or review state"
                  >
                    {meaningNetworkExpanded ? "Fullscreen active" : "Fullscreen workspace"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMeaningNetworkAdvancedToolsOpen((value) => !value)}
                    className={`rounded border px-2 py-1 text-[10px] ${
                      meaningNetworkAdvancedToolsOpen
                        ? "border-amber-700/70 bg-amber-950/20 text-amber-100"
                        : "border-slate-700 bg-[#101010] text-slate-300 hover:border-amber-700 hover:text-amber-100"
                    }`}
                    data-vaa1-meaning-network-advanced-tools-toggle="true"
                    aria-expanded={meaningNetworkAdvancedToolsOpen}
                  >
                    {meaningNetworkAdvancedToolsOpen ? "Hide advanced tools" : "Advanced tools"}
                  </button>
                  {meaningNetworkAdvancedToolsOpen ? (
                    <>
                  <button
                    type="button"
                    onClick={() => setFocusedMeaningNetworkSceneKey(null)}
                    disabled={!focusedMeaningNetworkSceneKey}
                    className="rounded border border-slate-700 bg-[#101010] px-2 py-1 text-[10px] text-slate-300 hover:border-cyan-700 hover:text-cyan-100 disabled:cursor-not-allowed disabled:opacity-40"
                    data-vaa1-meaning-network-show-all-scenes="true"
                  >
                    Show all scenes
                  </button>
                  <button
                    type="button"
                    onClick={addMeaningNetworkSceneAtTimeline}
                    className="rounded border border-teal-700/60 bg-[#101010] px-2 py-1 text-[10px] text-teal-100 hover:bg-teal-950/25"
                    data-vaa1-meaning-network-add-scene="true"
                  >
                    + Scene
                  </button>
                  <button
                    type="button"
                    onClick={deleteFocusedMeaningNetworkScene}
                    disabled={!focusedMeaningNetworkSceneKey && !activeScene}
                    className="rounded border border-rose-900/70 bg-[#101010] px-2 py-1 text-[10px] text-rose-100 hover:bg-rose-950/25 disabled:cursor-not-allowed disabled:opacity-40"
                    data-vaa1-meaning-network-delete-scene="true"
                  >
                    Delete scene
                  </button>
                  {[
                    "+ Character",
                    "+ Narrative Agent",
                    "+ Off-camera Presence",
                    "+ Object",
                    "+ Spoken Word",
                    "+ Prosody",
                    "+ Music",
                    "+ Location",
                    "+ Situation",
                    "+ Continuity Anchor",
                  ].map((label) => (
                    <button
                      key={`meaning-network-add:${label}`}
                      type="button"
                      onClick={() => addMeaningNetworkNodeAtScene(label.replace("+ ", "").toLowerCase().replace(/[^a-z0-9]+/g, "_"))}
                      className="rounded border border-teal-700/60 bg-[#101010] px-2 py-1 text-[10px] text-teal-100 hover:bg-teal-950/25"
                      data-vaa1-meaning-network-add-node="true"
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={addMeaningNetworkLane}
                    className="rounded border border-cyan-800/70 bg-[#101010] px-2 py-1 text-[10px] text-cyan-100 hover:bg-cyan-950/25"
                    data-vaa1-meaning-network-add-lane="true"
                  >
                    + Lane
                  </button>
                  <button
                    type="button"
                    onClick={pasteMeaningNetworkNodeAtScene}
                    disabled={!copiedMeaningNetworkNode}
                    className="rounded border border-slate-700 bg-[#101010] px-2 py-1 text-[10px] text-slate-300 hover:border-teal-700 hover:text-teal-100 disabled:cursor-not-allowed disabled:opacity-40"
                    data-vaa1-meaning-network-paste-anchor="true"
                  >
                    Paste copied node
                  </button>
                    </>
                  ) : null}
                </div>
              </div>
              <div
                className="mt-2 rounded border border-slate-800 bg-[#080b0b] p-2"
                data-vaa1-meaning-network-graph-panel="true"
              >
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1 text-[9px] uppercase tracking-[0.12em] text-slate-500">
                    <span>
                      {meaningNetworkViewMode === "graph" && "Network graph"}
                      {meaningNetworkViewMode === "whole_timeline" && "Whole timeline"}
                      {meaningNetworkViewMode === "scene_timeline" && "Scene timeline"}
                      {meaningNetworkViewMode === "character_timeline" && "Character timeline"}
                    </span>
                    {[["graph", "Graph"], ["whole_timeline", "Whole timeline"]].map(([mode, label]) => (
                      <button
                        key={`meaning-network-title-view:${mode}`}
                        type="button"
                        onClick={() => setMeaningNetworkViewMode(mode as MeaningNetworkViewMode)}
                        className={`rounded border px-1.5 py-0.5 normal-case tracking-normal ${meaningNetworkViewMode === mode ? "border-teal-500 bg-teal-950/40 text-teal-100" : "border-slate-700 text-slate-400"}`}
                        data-vaa1-meaning-network-view-mode={mode}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="text-[9px] text-teal-200">
                    {meaningNetworkGraph.nodes.length} nodes / {meaningNetworkGraph.edges.length} edges
                  </div>
                </div>
                <div className="relative z-30 h-0" data-vaa1-meaning-network-navigation-shell="true">
                  <details className="pointer-events-auto absolute left-2 top-2 w-[min(360px,42vw)] rounded border border-slate-700 bg-[#070909]/95 p-2 shadow-xl" data-vaa1-meaning-network-grouped-lane-navigation="true">
                    <summary className="cursor-pointer select-none text-[9px] uppercase tracking-[0.12em] text-slate-300">Knowledge categories</summary>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-[9px] text-slate-500">Graph lanes</span>
                      <button
                        type="button"
                        onClick={() => setMeaningNetworkReviewOverlayVisible((value) => !value)}
                        className={`rounded border px-1.5 py-0.5 text-[9px] ${meaningNetworkReviewOverlayVisible ? "border-amber-700/70 text-amber-100" : "border-slate-700 text-slate-500"}`}
                        aria-pressed={meaningNetworkReviewOverlayVisible}
                        data-vaa1-meaning-network-review-overlay-toggle="true"
                      >
                        Review overlay {meaningNetworkReviewOverlayVisible ? "on" : "off"}
                      </button>
                    </div>
                    <div className="grid gap-1 md:grid-cols-2 xl:grid-cols-1">
                      {MEANING_NETWORK_LANE_GROUPS.map((group) => {
                        const lanes = meaningNetworkLanes.filter((lane) => lane.group_id === group.group_id);
                        const nodeCount = meaningNetworkNodes.filter((node) => lanes.some((lane) => lane.lane_id === meaningNetworkLaneForNode(node, meaningNetworkLanes).lane_id)).length;
                        const collapsed = Boolean(collapsedMeaningNetworkGroups[group.group_id]);
                        return (
                          <div key={group.group_id} className={`flex items-center rounded border ${collapsed ? "border-slate-800 bg-black/20" : "border-slate-700 bg-[#101010]"}`}>
                            <button
                              type="button"
                              onClick={() => setCollapsedMeaningNetworkGroups((current) => ({ ...current, [group.group_id]: !collapsed }))}
                              className={`flex min-w-0 flex-1 items-center justify-between gap-2 px-2 py-1 text-left text-[10px] ${collapsed ? "text-slate-500" : "text-slate-200 hover:text-cyan-100"}`}
                              aria-expanded={!collapsed}
                              data-vaa1-meaning-network-lane-group={group.group_id}
                            >
                              <span className="truncate">{collapsed ? "▸" : "▾"} {group.label}</span>
                              <span className="shrink-0 text-[9px] text-cyan-200">{nodeCount}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </details>
                  <details className="pointer-events-auto absolute right-2 top-2 w-[min(520px,48vw)] rounded border border-slate-700 bg-[#070909]/95 p-2 shadow-xl" data-vaa1-meaning-network-structural-breadcrumbs="true">
                    <summary className="cursor-pointer select-none text-[9px] uppercase tracking-[0.12em] text-slate-300">Structural scope</summary>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10px]">
                      {["Act", "Sequence", "Scene", "Shot"].map((level, index) => {
                        const selectedNode = meaningNetworkNodes.find((node) => node.node_id === selectedMeaningNetworkNodeId);
                        const key = `${level.toLowerCase()}_id`;
                        const value = selectedNode?.structural_scope?.[key] || selectedNode?.attributes?.[key];
                        return (
                          <React.Fragment key={level}>
                            {index > 0 ? <span className="text-slate-700">›</span> : null}
                            <button
                              type="button"
                              disabled={!value && level !== "Scene"}
                              onClick={() => {
                                if (level === "Scene" && focusedMeaningNetworkSceneKey) setFocusedMeaningNetworkSceneKey(focusedMeaningNetworkSceneKey);
                              }}
                              className="rounded border border-slate-700 bg-[#101010] px-2 py-1 text-slate-300 disabled:opacity-45"
                            >
                              {level}: {value || (level === "Scene" ? focusedMeaningNetworkSceneKey || "all" : "not assigned")}
                            </button>
                          </React.Fragment>
                        );
                      })}
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-900 pt-1.5 text-[9px] text-slate-500">
                      <span>Edges are navigable analytical relations, not decoration.</span>
                      <span className="shrink-0 text-cyan-200">Registry {MEANING_NETWORK_LANE_REGISTRY_VERSION}</span>
                    </div>
                  </details>
                </div>
                {meaningNetworkViewMode === "graph" && activeMeaningNetworkScene ? (
                  <details className="mb-2 rounded border border-violet-900/60 bg-violet-950/10 p-2" data-vaa1-meaning-network-scene-dossier="true">
                    <summary className="cursor-pointer text-[9px] uppercase tracking-[0.13em] text-violet-200">Scene evidence details · {activeSceneFrameworkProjection.phase}</summary>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[9px] uppercase tracking-[0.13em] text-violet-200">Scene structural dossier · {meaningNetworkLensLayoutProfile(activeLens).label}</div>
                      <div className="flex gap-1">
                        <button type="button" disabled={activeMeaningNetworkSceneIndex <= 0} onClick={() => { const next = Math.max(0, activeMeaningNetworkSceneIndex - 1); setActiveSceneIndex(next); setFocusedMeaningNetworkSceneKey(meaningNetworkSceneKey(meaningNetworkSceneSegments[next], next)); }} className="rounded border border-slate-700 px-2 py-0.5 text-[9px] text-slate-300 disabled:opacity-30">‹ previous scene</button>
                        <button type="button" disabled={activeMeaningNetworkSceneIndex >= meaningNetworkSceneSegments.length - 1} onClick={() => { const next = Math.min(meaningNetworkSceneSegments.length - 1, activeMeaningNetworkSceneIndex + 1); setActiveSceneIndex(next); setFocusedMeaningNetworkSceneKey(meaningNetworkSceneKey(meaningNetworkSceneSegments[next], next)); }} className="rounded border border-slate-700 px-2 py-0.5 text-[9px] text-slate-300 disabled:opacity-30">next scene ›</button>
                      </div>
                    </div>
                    <div className="mt-2 grid gap-1 text-[10px] lg:grid-cols-[0.7fr_0.8fr_1fr_1.2fr_2fr]">
                      <div className="rounded border border-slate-800 bg-black/20 p-2"><span className="block text-[8px] uppercase text-slate-500">Theory phase</span><span className="text-slate-100">{activeSceneActReading?.claim_label || `${meaningNetworkLensLayoutProfile(activeLens).label} · ${activeSceneFrameworkProjection.phase}`}</span></div>
                      <div className="rounded border border-slate-800 bg-black/20 p-2"><span className="block text-[8px] uppercase text-slate-500">Sequence</span><span className="text-slate-100">{activeSceneSequenceReading?.claim_label || "Not assigned"}</span></div>
                      <button type="button" onClick={() => openVideoAtTime(selectedVideoId || "", activeMeaningNetworkScene.start)} className="rounded border border-violet-800 bg-violet-950/20 p-2 text-left"><span className="block text-[8px] uppercase text-violet-300">Scene {meaningNetworkSceneKey(activeMeaningNetworkScene, activeMeaningNetworkSceneIndex)}</span><span className="text-violet-50">{formatTime(activeMeaningNetworkScene.start)}–{formatTime(activeMeaningNetworkScene.end)}</span></button>
                      <div className="rounded border border-slate-800 bg-black/20 p-2"><span className="block text-[8px] uppercase text-slate-500">Shots · {activeSceneShotNodes.length}</span><div className="mt-1 flex max-h-12 flex-wrap gap-1 overflow-y-auto">{activeSceneShotNodes.length ? activeSceneShotNodes.map((shot) => <button type="button" key={shot.node_id} onClick={() => navigateToMeaningNetworkEvidence(shot)} className="rounded border border-slate-700 px-1.5 py-0.5 text-[9px] text-cyan-100">{shot.label}</button>) : <span className="text-slate-500">No governed shot assignment</span>}</div></div>
                      <div className="rounded border border-slate-800 bg-black/20 p-2"><span className="block text-[8px] uppercase text-slate-500">What this scene establishes</span><span className="text-slate-200">{meaningSceneCardDescription(activeMeaningSceneCard)}</span></div>
                    </div>
                    <div className="mt-1 grid gap-1 lg:grid-cols-2">
                      <div className="rounded border border-fuchsia-900/50 bg-black/20 p-2 text-[10px]">
                        <span className="block text-[8px] uppercase text-fuchsia-300">{meaningNetworkLensLayoutProfile(activeLens).label} · Scene {activeMeaningNetworkSceneIndex + 1}</span>
                        <textarea
                          value={activeSceneTheoryDraft}
                          onChange={(event) => setMeaningNetworkTheorySceneDrafts((current) => ({ ...current, [activeSceneTheoryDraftKey]: event.target.value }))}
                          className="mt-1 min-h-14 w-full resize-y rounded border border-fuchsia-900/60 bg-black/30 p-1.5 text-[10px] text-fuchsia-50 outline-none focus:border-fuchsia-500"
                          aria-label={`${meaningNetworkLensLayoutProfile(activeLens).label} Scene ${activeMeaningNetworkSceneIndex + 1} reading`}
                        />
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <span className="text-[8px] text-slate-500">{activeSceneGovernedTheoryReading ? "Analyst-confirmed · Master Schema" : "Framework draft · edit before confirmation"}</span>
                          <button type="button" onClick={() => void persistTheorySceneReading(activeSceneTheoryDraft)} className="rounded border border-fuchsia-700 px-2 py-0.5 text-[9px] text-fuchsia-100 hover:bg-fuchsia-950/50">Confirm reading</button>
                        </div>
                      </div>
                      <div className="rounded border border-teal-900/50 bg-black/20 p-2 text-[10px]"><span className="block text-[8px] uppercase text-teal-300">Shot / mise-en-scène artefacts</span><div className="mt-1 flex max-h-14 flex-wrap gap-1 overflow-y-auto">{meaningSceneCardMiseEnScene(activeMeaningSceneCard).length ? meaningSceneCardMiseEnScene(activeMeaningSceneCard).map((item, index) => <span key={`${index}:${item}`} className="rounded border border-teal-900/60 px-1.5 py-0.5 text-teal-50">{item}</span>) : <span className="text-slate-500">No governed mise-en-scène description is attached.</span>}</div></div>
                    </div>
                  </details>
                ) : null}
                {meaningNetworkViewMode === "graph" && activeMeaningNetworkScene ? (
                  <details className="mb-2 rounded border border-cyan-900/60 bg-cyan-950/10 p-2" data-vaa1-meaning-network-interaction-highway="true">
                    <summary className="cursor-pointer text-[9px] uppercase tracking-[0.13em] text-cyan-200">Interaction evidence · {activeSceneNarrativeAgentNodes.length} agents</summary>
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[9px] uppercase tracking-[0.13em] text-cyan-200">Interaction highway · Scene {meaningNetworkSceneKey(activeMeaningNetworkScene, activeMeaningNetworkSceneIndex)}</div>
                      <div className="text-[9px] text-slate-500">{activeSceneNarrativeAgentNodes.length} agents · {activeSceneInteractionEdges.length + activeSceneInteractionNodes.length} governed interactions/actions</div>
                    </div>
                    <div className="mt-2 flex items-stretch gap-2 overflow-x-auto pb-1">
                      {activeSceneNarrativeAgentNodes.length ? activeSceneNarrativeAgentNodes.map((agent) => (
                        <button key={agent.node_id} type="button" onClick={() => { setSelectedMeaningNetworkNodeId(agent.node_id); navigateToMeaningNetworkEvidence(agent); }} className="min-w-36 rounded border border-cyan-800/70 bg-black/25 p-2 text-left">
                          <span className="block text-[8px] uppercase text-cyan-400">Narrative Agent</span>
                          <span className="text-[10px] text-cyan-50">{agent.label}</span>
                          <span className="block text-[8px] text-slate-500">{meaningNetworkSourceTimeLabel(agent.evidence_refs)}</span>
                        </button>
                      )) : <div className="min-w-48 rounded border border-slate-800 p-2 text-[10px] text-slate-500">No governed Narrative Agent presence in this scene.</div>}
                      {activeSceneInteractionNodes.map((interaction) => (
                        <button key={interaction.node_id} type="button" onClick={() => { setSelectedMeaningNetworkNodeId(interaction.node_id); navigateToMeaningNetworkEvidence(interaction); }} className="min-w-44 rounded border border-amber-900/70 bg-amber-950/10 p-2 text-left">
                          <span className="block text-[8px] uppercase text-amber-400">{meaningNetworkNodeKindLabel(interaction.node_type)}</span>
                          <span className="text-[10px] text-amber-50">{interaction.label}</span>
                          <span className="block text-[8px] text-slate-500">{meaningNetworkSourceTimeLabel(interaction.evidence_refs)}</span>
                        </button>
                      ))}
                      {activeSceneInteractionEdges.map((edge) => {
                        const source = meaningNetworkNodes.find((node) => node.node_id === edge.source_node_id);
                        const target = meaningNetworkNodes.find((node) => node.node_id === edge.target_node_id);
                        return (
                          <button key={edge.edge_id} type="button" onClick={() => { setSelectedMeaningNetworkEdgeId(edge.edge_id); openMeaningNetworkEdgeInspector(edge); }} className="min-w-56 rounded border border-fuchsia-900/70 bg-fuchsia-950/10 p-2 text-left">
                            <span className="block text-[8px] uppercase text-fuchsia-400">{meaningNetworkEdgeKindLabel(edge.edge_type)}</span>
                            <span className="text-[10px] text-fuchsia-50">{source?.label || "source"} → {target?.label || "target"}</span>
                            <span className="block text-[8px] text-slate-500">{meaningNetworkSourceTimeLabel(edge.evidence_refs)}</span>
                          </button>
                        );
                      })}
                    </div>
                    {!activeSceneInteractionEdges.length && !activeSceneInteractionNodes.length ? <div className="mt-1 text-[9px] text-slate-500">Co-presence is visible above but is not being promoted into an interaction claim.</div> : null}
                  </details>
                ) : null}
                {meaningNetworkViewMode === "graph" && (
                  <div className="mb-1.5 flex flex-wrap items-center gap-1" data-vaa1-meaning-network-zoom-controls="true">
                    <button
                      type="button"
                      onClick={() => changeMeaningNetworkZoom(-0.18)}
                      className="rounded border border-slate-700 bg-[#101010] px-2 py-1 text-[10px] text-slate-300 hover:border-teal-700 hover:text-teal-100"
                      data-vaa1-meaning-network-zoom-out="true"
                    >
                      Zoom out
                    </button>
                    <button
                      type="button"
                      onClick={() => changeMeaningNetworkZoom(0.18)}
                      className="rounded border border-slate-700 bg-[#101010] px-2 py-1 text-[10px] text-slate-300 hover:border-teal-700 hover:text-teal-100"
                      data-vaa1-meaning-network-zoom-in="true"
                    >
                      Zoom in
                    </button>
                    <button
                      type="button"
                      onClick={() => setMeaningNetworkZoom(1)}
                      className="rounded border border-slate-700 bg-[#101010] px-2 py-1 text-[10px] text-slate-300 hover:border-teal-700 hover:text-teal-100"
                      data-vaa1-meaning-network-zoom-reset="true"
                    >
                      Reset
                    </button>
                    <div className="rounded border border-slate-800 bg-[#101010] px-2 py-1 text-[10px] text-slate-400">
                      {Math.round(meaningNetworkZoom * 100)}%
                    </div>
                    <div
                      className="rounded border border-teal-900/60 bg-[#101010] px-2 py-1 text-[10px] text-teal-100"
                      data-vaa1-meaning-network-synced-cursor-readout="true"
                    >
                      Cursor {formatTime(meaningNetworkCursorSeconds)}
                    </div>
                    <div
                      className="rounded border border-cyan-900/60 bg-[#101010] px-2 py-1 text-[10px] text-cyan-100"
                      data-vaa1-meaning-network-lens-layout="true"
                    >
                      {meaningNetworkGraph.lensProfile.label}: {meaningNetworkGraph.lensProfile.description}
                    </div>
                  </div>
                )}
                {meaningNetworkViewMode === "graph" && meaningNetworkGraph.nodes.length > 0 ? (
                  <>
                  <div
                    ref={meaningNetworkGraphScrollRef}
                    className={`${meaningNetworkExpanded ? "h-[calc(100vh-260px)] min-h-[520px]" : "h-[360px]"} relative overflow-auto rounded bg-[#050707]`}
                    onWheel={handleMeaningNetworkWheelZoom}
                    data-vaa1-meaning-network-scrollable-graph="true"
                    data-vaa1-meaning-network-wheel-zoom="true"
                    data-vaa1-meaning-network-resizable-workspace={meaningNetworkExpanded ? "true" : "false"}
                  >
                  <svg
                    ref={meaningNetworkGraphSvgRef}
                    viewBox={`0 0 ${meaningNetworkGraph.width} ${meaningNetworkGraph.height}`}
                    className="max-w-none rounded bg-[#050707]"
                    role="img"
                    aria-label="Datascene Meaning Network graph"
                    data-vaa1-meaning-network-cursor-concordance="true"
                    onPointerDown={seekMeaningNetworkCursorFromPointer}
                    onPointerMove={updateMeaningNetworkPresenceDrag}
                    onPointerUp={endMeaningNetworkPresenceDrag}
                    onPointerCancel={endMeaningNetworkPresenceDrag}
                    style={{
                      width: `${meaningNetworkGraph.width * meaningNetworkZoom}px`,
                      height: `${meaningNetworkGraph.height * meaningNetworkZoom}px`,
                      minWidth: "100%",
                      touchAction: meaningNetworkPresenceDrag ? "none" : "auto",
                    }}
                  >
                    <defs>
                      <marker id="meaning-network-edge-arrow" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto" markerUnits="strokeWidth">
                        <path d="M0,0 L0,6 L7,3 z" fill="context-stroke" />
                      </marker>
                    </defs>
                    <rect
                      x={0}
                      y={0}
                      width={meaningNetworkGraph.width}
                      height={meaningNetworkGraph.height}
                      fill="transparent"
                      data-vaa1-meaning-network-clickable-timefield="true"
                      data-vaa1-meaning-network-video-sync-cursor="true"
                    />
                    {meaningNetworkGraph.laneBands.map((band) => {
                      const laneGroup = MEANING_NETWORK_LANE_GROUPS.find((group) => group.group_id === band.lane.group_id);
                      const laneGroupCollapsed = Boolean(band.lane.group_id && collapsedMeaningNetworkGroups[band.lane.group_id]);
                      const laneTimelineMode: MeaningNetworkViewMode | null =
                        band.lane.lane_id === "scene"
                          ? "scene_timeline"
                          : ["on_camera_agents", "off_camera_presence", "action_event"].includes(band.lane.lane_id)
                            ? "character_timeline"
                            : null;
                      return (
                      <g
                        key={`graph-lane:${band.lane.lane_id}`}
                        data-vaa1-meaning-network-lane="true"
                        data-vaa1-meaning-network-analyst-track="true"
                      >
                        <rect
                          x={0}
                          y={band.y - 18}
                          width={meaningNetworkGraph.width}
                          height={band.height}
                          fill={band.lane.lane_id === "off_camera_presence" ? "#1e1b4b" : "#020617"}
                          opacity={band.lane.lane_id === "scene" ? 0.22 : 0.13}
                        />
                        <g
                          role="button"
                          tabIndex={0}
                          aria-label={`${laneGroupCollapsed ? "Expand" : "Collapse"} ${laneGroup?.label || band.lane.label}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            if (!band.lane.group_id) return;
                            setCollapsedMeaningNetworkGroups((current) => ({
                              ...current,
                              [band.lane.group_id as string]: !laneGroupCollapsed,
                            }));
                          }}
                          onKeyDown={(event) => {
                            if (event.key !== "Enter" && event.key !== " ") return;
                            event.preventDefault();
                            event.stopPropagation();
                            if (!band.lane.group_id) return;
                            setCollapsedMeaningNetworkGroups((current) => ({
                              ...current,
                              [band.lane.group_id as string]: !laneGroupCollapsed,
                            }));
                          }}
                          data-vaa1-meaning-network-embedded-lane-collapse={band.lane.lane_id}
                          className="cursor-pointer"
                        >
                          <rect x={8} y={band.y - 15} width={Math.max(92, band.lane.label.length * 6 + 24)} height={16} rx={3} fill="#090f12" stroke="#26333a" />
                          <text x={14} y={band.y - 4} className="fill-slate-400 text-[9px]">
                            {laneGroupCollapsed ? "▸" : "▾"} {band.lane.label}
                          </text>
                        </g>
                        {laneTimelineMode ? (
                          <g
                            role="button"
                            tabIndex={0}
                            aria-label={`Open ${laneTimelineMode === "scene_timeline" ? "scene" : "agent"} timeline`}
                            onClick={(event) => {
                              event.stopPropagation();
                              setMeaningNetworkViewMode(laneTimelineMode);
                            }}
                            onKeyDown={(event) => {
                              if (event.key !== "Enter" && event.key !== " ") return;
                              event.preventDefault();
                              event.stopPropagation();
                              setMeaningNetworkViewMode(laneTimelineMode);
                            }}
                            data-vaa1-meaning-network-embedded-lane-timeline={band.lane.lane_id}
                            className="cursor-pointer"
                          >
                            <rect x={152} y={band.y - 15} width={82} height={16} rx={3} fill="#071316" stroke="#155e75" />
                            <text x={160} y={band.y - 4} className="fill-cyan-200 text-[9px]">open timeline ↗</text>
                          </g>
                        ) : null}
                      </g>
                      );
                    })}
                    {meaningNetworkGraph.sceneBands.map((band) => (
                      <g
                        key={`graph-scene-band:${band.node.node_id}`}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          const sceneKey = String(band.node.attributes?.scene_key || band.node.attributes?.scene_index || "");
                          setFocusedMeaningNetworkSceneKey(sceneKey || null);
                          const nextIndex = meaningNetworkSceneSegments.findIndex(
                            (scene, index) => meaningNetworkSceneKey(scene, index) === sceneKey,
                          );
                          if (nextIndex >= 0) setActiveSceneIndex(nextIndex);
                          navigateToMeaningNetworkEvidence(band.node);
                        }}
                        className="cursor-pointer"
                        data-vaa1-meaning-network-scene-band="true"
                        data-vaa1-meaning-network-paintable-scene="true"
                      >
                        <rect
                          x={band.x}
                          y={band.y}
                          width={band.width}
                          height={band.height}
                          rx={4}
                          fill={focusedMeaningNetworkSceneKey === String(band.node.attributes?.scene_key)
                            ? "#134e4a"
                            : band.color}
                          stroke={focusedMeaningNetworkSceneKey === String(band.node.attributes?.scene_key)
                            ? "#5eead4"
                            : band.color}
                          strokeWidth={band.agency > 0 ? 2.4 : 1.5}
                          opacity={band.agency > 0 ? 0.68 : 0.34}
                          data-vaa1-meaning-network-structural-change-node="true"
                          data-vaa1-meaning-network-lens-agency={band.agency > 0 ? "true" : "false"}
                        />
                        <rect x={band.x} y={band.y} width={5} height={band.height} fill={meaningNetworkGraph.lensProfile.agencyColor} opacity={0.8} />
                        <rect x={band.x + band.width - 5} y={band.y} width={5} height={band.height} fill={meaningNetworkGraph.lensProfile.agencyColor} opacity={0.8} />
                        <text x={band.x + 8} y={band.y + 14} className="fill-cyan-100 text-[9px]">
                          {meaningNetworkShortLabel(
                            `${band.node.label} · ${String(band.node.attributes?.theory_phase || activeSceneFrameworkProjection.phase)}`,
                            Math.max(22, Math.floor(band.width / 5)),
                          )}
                        </text>
                        <text
                          x={band.x + 8}
                          y={band.y + 28}
                          className="fill-slate-200 text-[8px]"
                          data-vaa1-meaning-network-theory-scene-description="true"
                        >
                          {meaningNetworkShortLabel(band.node.description || activeSceneFrameworkProjection.description, Math.max(18, Math.floor(band.width / 6)))}
                        </text>
                      </g>
                    ))}
                    {meaningNetworkGraph.nodeBars.map((bar) => {
                      const label = meaningNetworkDisplayLabel(bar.node, renamedMeaningNetworkMarkers);
                      const confirmed = confirmedMeaningNetworkMarkers[bar.node.node_id];
                      const selected = selectedMeaningNetworkNodeId === bar.node.node_id;
                      const activeAtCursor = activeMeaningNetworkNodeIdsAtCursor.has(bar.node.node_id);
                      const isObject = bar.node.node_type === "object";
                      const agencyScore = meaningNetworkLensNodeScore(bar.node, activeLens, meaningNetworkGraph.lensProfile);
                      const highAgency = agencyScore < 40;
                      const stroke = highAgency
                        ? meaningNetworkGraph.lensProfile.agencyColor
                        : confirmed
                          ? "#34d399"
                          : isObject
                            ? "#f59e0b"
                            : "#2dd4bf";
                      const fill = confirmed ? "#064e3b" : isObject ? "#451a03" : "#0f172a";
                      return (
                        <g
                          key={`graph-node-presence:${bar.node.node_id}`}
                          role="button"
                          tabIndex={0}
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelectedMeaningNetworkNodeId(bar.node.node_id);
                            if (meaningNetworkCanonicalNodeType(bar.node.node_type) === "transcript") {
                              setMeaningNetworkSheet({ kind: "node", node: bar.node });
                            }
                            setMeaningNetworkCursorSeconds(bar.start);
                            if (selectedVideoId) {
                              openVideoAtTime(selectedVideoId, bar.start);
                            }
                          }}
                          onDoubleClick={(event) => {
                            event.stopPropagation();
                            openMeaningNetworkNodeInspector(bar.node);
                          }}
                          onContextMenu={(event) => openMeaningNetworkNodeContextMenu(event, bar.node)}
                          onPointerDown={(event) => beginMeaningNetworkPresenceDrag(bar, "move", event)}
                          className="cursor-ew-resize"
                          data-vaa1-meaning-network-node-presence-bar="true"
                          data-vaa1-meaning-network-presence-lane={meaningNetworkLaneForNode(bar.node, meaningNetworkLanes).lane_id}
                          data-vaa1-meaning-network-presence-node-type={meaningNetworkCanonicalNodeType(bar.node.node_type)}
                          data-vaa1-meaning-network-presence-node-id={bar.node.node_id}
                          data-vaa1-meaning-network-presence-label={label}
                          data-vaa1-meaning-network-presence-start={bar.start.toFixed(3)}
                          data-vaa1-meaning-network-presence-end={bar.end.toFixed(3)}
                          data-vaa1-meaning-network-source-verifying-click="true"
                          data-vaa1-meaning-network-stretchable-node-presence="true"
                          data-vaa1-meaning-network-draggable-node-presence="true"
                          data-vaa1-meaning-network-handle-live-video-scrub="true"
                          data-vaa1-meaning-network-master-schema-presence-anchor="true"
                        >
                          <title>{`${meaningNetworkNodeHoverText(bar.node, label)}\n${formatTime(bar.start)}–${formatTime(bar.end)}${bar.sourceTimed ? "" : "\nSource time pending"}`}</title>
                          <rect
                            x={bar.x}
                            y={bar.y}
                            width={bar.width}
                            height={bar.height}
                            rx={5}
                            fill={fill}
                            stroke={selected ? "#e0f2fe" : activeAtCursor ? "#facc15" : stroke}
                            strokeWidth={selected ? 2.4 : activeAtCursor ? 3 : highAgency ? 2 : 1.4}
                            opacity={bar.sourceTimed ? (highAgency ? 0.92 : 0.78) : 0.56}
                            data-vaa1-meaning-network-lens-agency={highAgency ? "true" : "false"}
                            data-vaa1-meaning-network-active-at-cursor={activeAtCursor ? "true" : "false"}
                          />
                          <rect
                            x={bar.x - 3}
                            y={bar.y - 1}
                            width={5}
                            height={bar.height + 2}
                            rx={2}
                            fill={stroke}
                            opacity={selected ? 1 : 0.28}
                            onPointerDown={(event) => beginMeaningNetworkPresenceDrag(bar, "start", event)}
                            data-vaa1-meaning-network-active-handle={selected ? "true" : "false"}
                            data-vaa1-meaning-network-handle-live-video-scrub="true"
                            data-vaa1-meaning-network-presence-start-handle="true"
                          />
                          <rect
                            x={bar.x + bar.width - 2}
                            y={bar.y - 1}
                            width={5}
                            height={bar.height + 2}
                            rx={2}
                            fill={stroke}
                            opacity={selected ? 1 : 0.28}
                            onPointerDown={(event) => beginMeaningNetworkPresenceDrag(bar, "end", event)}
                            data-vaa1-meaning-network-active-handle={selected ? "true" : "false"}
                            data-vaa1-meaning-network-handle-live-video-scrub="true"
                            data-vaa1-meaning-network-presence-end-handle="true"
                          />
                          {meaningNetworkWaveformSamples(bar.node).length > 1 ? (
                            <polyline
                              points={meaningNetworkWaveformSamples(bar.node).map((sample, index, samples) => `${bar.x + (index / Math.max(1, samples.length - 1)) * bar.width},${bar.y + bar.height / 2 - sample * Math.max(2, bar.height * 0.32)}`).join(" ")}
                              fill="none"
                              stroke="#67e8f9"
                              strokeWidth={0.9}
                              opacity={0.72}
                              pointerEvents="none"
                              data-vaa1-meaning-network-audio-waveform="true"
                            />
                          ) : null}
                          {(selected || meaningNetworkZoom >= 1.15) ? (
                            <>
                              <rect
                                x={bar.x}
                                y={bar.y - 18}
                                width={Math.min(Math.max(bar.width, 120), 260)}
                                height={14}
                                rx={3}
                                fill="#020617"
                                stroke="#334155"
                                opacity={0.94}
                              />
                              <text
                                x={bar.x + 6}
                                y={bar.y - 8}
                                className="fill-slate-100 text-[8px]"
                              >
                                {meaningNetworkShortLabel(label, bar.node.node_type === "transcript" ? 76 : 44)}
                              </text>
                            </>
                          ) : null}
                        </g>
                      );
                    })}
                    <g
                      data-vaa1-meaning-network-playhead="true"
                      data-vaa1-meaning-network-video-sync-cursor="true"
                    >
                      <line
                        x1={meaningNetworkCursorX}
                        y1={0}
                        x2={meaningNetworkCursorX}
                        y2={meaningNetworkGraph.height}
                        stroke="#facc15"
                        strokeWidth={1.5}
                        strokeDasharray="4 4"
                        opacity={0.86}
                        pointerEvents="none"
                      />
                      <rect
                        x={meaningNetworkCursorX - 31}
                        y={4}
                        width={62}
                        height={16}
                        rx={3}
                        fill="#422006"
                        stroke="#facc15"
                        opacity={0.94}
                        pointerEvents="none"
                      />
                      <text
                        x={meaningNetworkCursorX}
                        y={15}
                        textAnchor="middle"
                        className="fill-yellow-100 text-[8px]"
                        pointerEvents="none"
                      >
                        {formatTime(meaningNetworkCursorSeconds)}
                      </text>
                    </g>
                    {meaningNetworkGraph.edges.map((edge) => {
                      const from = meaningNetworkGraph.positions.get(edge.source_node_id);
                      const to = meaningNetworkGraph.positions.get(edge.target_node_id);
                      if (!from || !to) return null;
                      const edgeAgency = meaningNetworkLensEdgeScore(edge, activeLens, meaningNetworkGraph.lensProfile) < 60;
                      const edgeSelected = selectedMeaningNetworkEdgeId === edge.edge_id;
                      const relationColor = edgeSelected ? "#e0f2fe" : edgeAgency
                        ? meaningNetworkGraph.lensProfile.agencyColor
                        : edge.edge_type === "co_occurs_with" ? "#2dd4bf" : "#64748b";
                      return (
                        <g
                          key={`graph-edge:${edge.edge_id}`}
                          role="button"
                          tabIndex={0}
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelectedMeaningNetworkEdgeId(edge.edge_id);
                            setSelectedMeaningNetworkNodeId(null);
                            navigateToMeaningNetworkEvidence(edge);
                          }}
                          onKeyDown={(event) => {
                            if (event.key !== "Enter" && event.key !== " ") return;
                            event.preventDefault();
                            setSelectedMeaningNetworkEdgeId(edge.edge_id);
                            setSelectedMeaningNetworkNodeId(null);
                            openMeaningNetworkEdgeInspector(edge);
                          }}
                          onDoubleClick={(event) => {
                            event.stopPropagation();
                            openMeaningNetworkEdgeInspector(edge);
                          }}
                          onContextMenu={(event) => openMeaningNetworkEdgeContextMenu(event, edge)}
                          data-vaa1-meaning-network-graph-edge="true"
                          data-vaa1-meaning-network-single-click-source-verifies="true"
                          data-vaa1-meaning-network-double-click-opens-sheet="true"
                          data-vaa1-meaning-network-context-menu-target="edge"
                        >
                          <title>{`${meaningNetworkEdgeKindLabel(edge.edge_type)}\n${meaningNetworkGraph.nodes.find((node) => node.node_id === edge.source_node_id)?.label || edge.source_node_id} → ${meaningNetworkGraph.nodes.find((node) => node.node_id === edge.target_node_id)?.label || edge.target_node_id}\n${meaningNetworkSourceTimeLabel(edge.evidence_refs)}`}</title>
                          <line
                            x1={from.x}
                            y1={from.y}
                            x2={to.x}
                            y2={to.y}
                            stroke="transparent"
                            strokeWidth={14}
                            strokeLinecap="round"
                          />
                          <line
                            x1={from.x}
                            y1={from.y}
                            x2={to.x}
                            y2={to.y}
                            stroke={relationColor}
                            strokeWidth={edgeSelected ? 4 : edgeAgency ? 2.8 : edge.edge_type === "co_occurs_with" ? 2.4 : 1.8}
                            strokeOpacity={edgeSelected ? 1 : edgeAgency ? 0.92 : 0.82}
                            markerEnd="url(#meaning-network-edge-arrow)"
                            data-vaa1-meaning-network-lens-agency={edgeAgency ? "true" : "false"}
                          />
                          {(edgeSelected || meaningNetworkZoom >= 1.45 || meaningNetworkGraph.edges.length <= 36) ? (
                            <text
                              x={(from.x + to.x) / 2}
                              y={(from.y + to.y) / 2 - 5}
                              textAnchor="middle"
                              className={edgeSelected ? "fill-cyan-50 text-[9px]" : "fill-slate-400 text-[8px]"}
                              pointerEvents="none"
                            >
                              {meaningNetworkShortLabel(meaningNetworkEdgeKindLabel(edge.edge_type), 26)}
                            </text>
                          ) : null}
                        </g>
                      );
                    })}
                    {meaningNetworkGraph.nodes.map((node) => {
                      const point = meaningNetworkGraph.positions.get(node.node_id);
                      if (!point) return null;
                      const confirmed = confirmedMeaningNetworkMarkers[node.node_id];
                      const selected = selectedMeaningNetworkNodeId === node.node_id;
                      const activeAtCursor = activeMeaningNetworkNodeIdsAtCursor.has(node.node_id);
                      const label = meaningNetworkDisplayLabel(node, renamedMeaningNetworkMarkers);
                      const rawLike = node.node_type === "evidence_fragment";
                      const nodeAgency = meaningNetworkLensNodeScore(node, activeLens, meaningNetworkGraph.lensProfile) < 40;
                      const canonicalNodeType = meaningNetworkCanonicalNodeType(node.node_type);
                      const isAgentNode = ["narrative_agent", "character", "identity", "speaker"].includes(canonicalNodeType);
                      const agentColor = isAgentNode ? meaningNetworkAgentColor(node) : null;
                      const thumbnailUrl = meaningNetworkNodeThumbnailUrl(node, selectedVideoId);
                      return (
                        <g
                          key={`graph-node:${node.node_id}`}
                          role="button"
                          tabIndex={0}
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelectedMeaningNetworkNodeId(node.node_id);
                            setSelectedMeaningNetworkEdgeId(null);
                            if (meaningNetworkCanonicalNodeType(node.node_type) === "transcript") {
                              setMeaningNetworkSheet({ kind: "node", node });
                            }
                            if (meaningNetworkCanonicalNodeType(node.node_type) === "scene") {
                              const sceneKey = String(node.attributes?.scene_key || node.attributes?.scene_index || "");
                              setFocusedMeaningNetworkSceneKey(sceneKey || null);
                              const nextIndex = meaningNetworkSceneSegments.findIndex(
                                (scene, index) => meaningNetworkSceneKey(scene, index) === sceneKey,
                              );
                              if (nextIndex >= 0) setActiveSceneIndex(nextIndex);
                            }
                            navigateToMeaningNetworkEvidence(node);
                          }}
                          onDoubleClick={(event) => {
                            event.stopPropagation();
                            openMeaningNetworkNodeInspector(node);
                          }}
                          onContextMenu={(event) => openMeaningNetworkNodeContextMenu(event, node)}
                          onPointerDown={(event) => {
                            if (meaningNetworkCanonicalNodeType(node.node_type) !== "scene") {
                              event.stopPropagation();
                            }
                          }}
                          className="cursor-pointer"
                          data-vaa1-meaning-network-graph-node="true"
                          data-vaa1-meaning-network-single-click-selects="true"
                          data-vaa1-meaning-network-transcript-single-click-opens-sheet={canonicalNodeType === "transcript" ? "true" : "false"}
                          data-vaa1-meaning-network-single-click-source-verifies="true"
                          data-vaa1-meaning-network-context-menu-target="node"
                          data-vaa1-meaning-network-double-click-opens-sheet="true"
                          data-vaa1-meaning-network-opens-general-agent-view="false"
                        >
                          <title>{meaningNetworkNodeHoverText(node, label)}</title>
                          <circle
                            cx={point.x}
                            cy={point.y}
                            r={confirmed ? 14 : nodeAgency ? 13 : 11}
                            fill={confirmed ? "#064e3b" : agentColor || (rawLike ? "#422006" : "#0f172a")}
                            stroke={selected
                              ? "#e0f2fe"
                              : activeAtCursor
                                ? "#facc15"
                              : nodeAgency
                                ? meaningNetworkGraph.lensProfile.agencyColor
                                : agentColor
                                  ? agentColor
                                  : confirmed
                                    ? "#34d399"
                                  : rawLike
                                    ? "#f59e0b"
                                    : "#2dd4bf"}
                            strokeWidth={selected ? 3 : activeAtCursor ? 4 : nodeAgency ? 2.8 : 2}
                            data-vaa1-meaning-network-lens-agency={nodeAgency ? "true" : "false"}
                            data-vaa1-meaning-network-active-at-cursor={activeAtCursor ? "true" : "false"}
                          />
                          {thumbnailUrl ? (
                            <image
                              href={thumbnailUrl}
                              x={point.x - 9}
                              y={point.y - 9}
                              width={18}
                              height={18}
                              preserveAspectRatio="xMidYMid slice"
                              pointerEvents="none"
                              data-vaa1-meaning-network-source-jpeg="true"
                            />
                          ) : null}
                          {(selected || meaningNetworkZoom >= 1.35) && !meaningNetworkGraph.nodeBars.some((bar) => bar.node.node_id === node.node_id) ? (
                            <>
                              <rect
                                x={point.x - 62}
                                y={point.y + 20}
                                width={124}
                                height={28}
                                rx={3}
                                fill="#020617"
                                stroke="#334155"
                                opacity={0.94}
                              />
                              <text
                                x={point.x}
                                y={point.y + 32}
                                textAnchor="middle"
                                className="fill-slate-200 text-[9px]"
                              >
                                {meaningNetworkShortLabel(label, 24)}
                              </text>
                              <text
                                x={point.x}
                                y={point.y + 43}
                                textAnchor="middle"
                                className="fill-slate-500 text-[8px]"
                              >
                                {meaningNetworkNodeKindLabel(node.node_type)}
                              </text>
                            </>
                          ) : null}
                        </g>
                      );
                    })}
                  </svg>
                  </div>
                  </>
                ) : null}
                {meaningNetworkContextMenu ? (
                  <div
                    className="fixed z-[80] min-w-[190px] rounded border border-teal-800/70 bg-[#101010] p-1 shadow-2xl shadow-black/70"
                    style={{
                      left: typeof window === "undefined"
                        ? meaningNetworkContextMenu.x
                        : Math.min(meaningNetworkContextMenu.x, Math.max(16, window.innerWidth - 220)),
                      top: typeof window === "undefined"
                        ? meaningNetworkContextMenu.y
                        : Math.min(meaningNetworkContextMenu.y, Math.max(16, window.innerHeight - 260)),
                    }}
                    onClick={(event) => event.stopPropagation()}
                    onContextMenu={(event) => event.preventDefault()}
                    data-vaa1-meaning-network-context-menu="true"
                    data-vaa1-meaning-network-context-kind={meaningNetworkContextMenu.kind}
                  >
                    <div className="border-b border-slate-800 px-2 py-1.5">
                      <div className="truncate text-[10px] font-medium text-slate-100">
                        {meaningNetworkContextMenu.kind === "node"
                          ? renamedMeaningNetworkMarkers[meaningNetworkContextMenu.node?.node_id || ""] || meaningNetworkContextMenu.node?.label || "Node"
                          : meaningNetworkContextMenu.edge?.edge_type || "Edge"}
                      </div>
                      <div className="mt-0.5 text-[9px] uppercase tracking-[0.1em] text-slate-500">
                        Meaning Network {meaningNetworkContextMenu.kind}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (meaningNetworkContextMenu.node) copyMeaningNetworkNode(meaningNetworkContextMenu.node);
                        if (meaningNetworkContextMenu.edge) copyMeaningNetworkEdge(meaningNetworkContextMenu.edge);
                        setMeaningNetworkContextMenu(null);
                      }}
                      className="mt-1 block w-full rounded px-2 py-1.5 text-left text-[10px] text-slate-200 hover:bg-teal-950/40"
                      data-vaa1-meaning-network-context-copy-item="true"
                    >
                      Copy {meaningNetworkContextMenu.kind}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const item = meaningNetworkContextMenu.node || meaningNetworkContextMenu.edge;
                        if (item) {
                          const isNode = meaningNetworkContextMenu.kind === "node";
                          const ref = isNode
                            ? `node:${(item as MeaningNetworkNode).node_id}`
                            : `edge:${(item as MeaningNetworkEdge).edge_id}`;
                          const label = isNode
                            ? renamedMeaningNetworkMarkers[(item as MeaningNetworkNode).node_id] || (item as MeaningNetworkNode).label || "Node"
                            : (item as MeaningNetworkEdge).edge_type || "Edge";
                          const evidenceRefs = item.evidence_refs || [];
                          const sourceRange = meaningNetworkEvidenceTimeRange(evidenceRefs);
                          eventBus.emit("assistantContextAttachment", {
                            ref,
                            label,
                            kind: meaningNetworkContextMenu.kind,
                            content: JSON.stringify(item).slice(0, 2000),
                            analysisId: selectedVideoId || undefined,
                            startSeconds: sourceRange?.start,
                            endSeconds: sourceRange?.end,
                            sourcePanel: "MeaningNetwork",
                            claimId: isNode ? (item as MeaningNetworkNode).node_id : (item as MeaningNetworkEdge).edge_id,
                            claimType: isNode ? (item as MeaningNetworkNode).node_type : "meaning_network_edge",
                            tracebackRecordIds: meaningNetworkTracebackRefs(evidenceRefs),
                          });
                        }
                        setMeaningNetworkContextMenu(null);
                      }}
                      className="block w-full rounded px-2 py-1.5 text-left text-[10px] text-cyan-200 hover:bg-cyan-950/40"
                      data-vaa1-meaning-network-context-ask-assistant="true"
                    >
                      Ask Datascene about this
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (meaningNetworkContextMenu.node) openMeaningNetworkNodeInspector(meaningNetworkContextMenu.node);
                        if (meaningNetworkContextMenu.edge) openMeaningNetworkEdgeInspector(meaningNetworkContextMenu.edge);
                        setMeaningNetworkContextMenu(null);
                      }}
                      className="block w-full rounded px-2 py-1.5 text-left text-[10px] text-cyan-200 hover:bg-cyan-950/40"
                      data-vaa1-meaning-network-context-open-sheet="true"
                    >
                      Open sheet
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const item = meaningNetworkContextMenu.node || meaningNetworkContextMenu.edge;
                        if (item) {
                          void runMeaningNetworkMatcher(item, meaningNetworkContextMenu.kind);
                        }
                      }}
                      className="block w-full rounded px-2 py-1.5 text-left text-[10px] text-teal-100 hover:bg-teal-950/40"
                      data-vaa1-meaning-network-context-matcher="true"
                    >
                      Matcher: find constellations
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const item = meaningNetworkContextMenu.node || meaningNetworkContextMenu.edge;
                        if (item) copyMeaningNetworkItemContent(item, meaningNetworkContextMenu.kind);
                        setMeaningNetworkContextMenu(null);
                      }}
                      className="block w-full rounded px-2 py-1.5 text-left text-[10px] text-slate-200 hover:bg-teal-950/40"
                      data-vaa1-meaning-network-context-copy-content="true"
                    >
                      Copy content
                    </button>
                    {meaningNetworkContextMenu.node ? (
                      <button
                        type="button"
                        disabled={!copiedMeaningNetworkContent}
                        onClick={() => {
                          if (meaningNetworkContextMenu.node) pasteMeaningNetworkContentOntoNode(meaningNetworkContextMenu.node);
                          setMeaningNetworkContextMenu(null);
                        }}
                        className="block w-full rounded px-2 py-1.5 text-left text-[10px] text-slate-200 hover:bg-teal-950/40 disabled:cursor-not-allowed disabled:opacity-40"
                        data-vaa1-meaning-network-context-paste-content="true"
                      >
                        Paste content onto node
                      </button>
                    ) : null}
                    {meaningNetworkContextMenu.node ? (
                      <button
                        type="button"
                        disabled={!copiedMeaningNetworkNode}
                        onClick={() => {
                          pasteMeaningNetworkNodeAtScene();
                          setMeaningNetworkContextMenu(null);
                        }}
                        className="block w-full rounded px-2 py-1.5 text-left text-[10px] text-slate-200 hover:bg-teal-950/40 disabled:cursor-not-allowed disabled:opacity-40"
                        data-vaa1-meaning-network-context-paste-node="true"
                      >
                        Paste copied node here
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!copiedMeaningNetworkEdge}
                        onClick={() => {
                          pasteMeaningNetworkEdgeDuplicate();
                          setMeaningNetworkContextMenu(null);
                        }}
                        className="block w-full rounded px-2 py-1.5 text-left text-[10px] text-slate-200 hover:bg-teal-950/40 disabled:cursor-not-allowed disabled:opacity-40"
                        data-vaa1-meaning-network-context-paste-edge="true"
                      >
                        Paste copied edge
                      </button>
                    )}
                    <div className="my-1 border-t border-slate-800" />
                    {meaningNetworkContextMenu.node ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (meaningNetworkContextMenu.node) void quickConfirmMeaningNetworkNode(meaningNetworkContextMenu.node);
                          setMeaningNetworkContextMenu(null);
                        }}
                        className="block w-full rounded px-2 py-1.5 text-left text-[10px] text-emerald-200 hover:bg-emerald-950/40"
                        data-vaa1-meaning-network-context-quick-confirm="true"
                      >
                        Quick confirm
                      </button>
                    ) : null}
                    {meaningNetworkContextMenu.node &&
                    (["transcript", "prosody", "spoken_word", "speaker_assignment"].includes(
                      meaningNetworkCanonicalNodeType(meaningNetworkContextMenu.node.node_type),
                    ) || meaningNetworkContextMenu.node.attributes?.category === "speaker_assignment") ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (meaningNetworkContextMenu.node) {
                            void confirmTranscriptNarrativeAgent(meaningNetworkContextMenu.node);
                          }
                          setMeaningNetworkContextMenu(null);
                        }}
                        className="block w-full rounded px-2 py-1.5 text-left text-[10px] text-violet-200 hover:bg-violet-950/40"
                        data-vaa1-meaning-network-context-confirm-speaker="true"
                      >
                        Confirm Narrative Agent speaker…
                      </button>
                    ) : null}
                    {meaningNetworkContextMenu.node && ["object", "expression", "ocr", "written_language", "visual_form", "mise_en_scene", "action", "body_movement"].includes(
                      meaningNetworkCanonicalNodeType(meaningNetworkContextMenu.node.node_type),
                    ) ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (meaningNetworkContextMenu.node) void correctMeaningNetworkDetection(meaningNetworkContextMenu.node, "visual");
                          setMeaningNetworkContextMenu(null);
                        }}
                        className="block w-full rounded px-2 py-1.5 text-left text-[10px] text-sky-200 hover:bg-sky-950/40"
                        data-vaa1-meaning-network-context-correct-visual="true"
                      >
                        Correct visual detection…
                      </button>
                    ) : null}
                    {meaningNetworkContextMenu.node && (["foley", "sound_event"].includes(
                      meaningNetworkCanonicalNodeType(meaningNetworkContextMenu.node.node_type),
                    ) || meaningNetworkContextMenu.node.attributes?.category === "audio_event") ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (meaningNetworkContextMenu.node) void correctMeaningNetworkDetection(meaningNetworkContextMenu.node, "foley");
                          setMeaningNetworkContextMenu(null);
                        }}
                        className="block w-full rounded px-2 py-1.5 text-left text-[10px] text-orange-200 hover:bg-orange-950/40"
                        data-vaa1-meaning-network-context-correct-foley="true"
                      >
                        Correct Foley detection…
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => {
                        const item = meaningNetworkContextMenu.node || meaningNetworkContextMenu.edge;
                        if (item) navigateToMeaningNetworkEvidence(item);
                        setMeaningNetworkContextMenu(null);
                      }}
                      className="block w-full rounded px-2 py-1.5 text-left text-[10px] text-cyan-200 hover:bg-cyan-950/40"
                      data-vaa1-meaning-network-context-jump-source="true"
                    >
                      Jump to source
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const item = meaningNetworkContextMenu.node || meaningNetworkContextMenu.edge;
                        if (item) openMeaningNetworkTraceback(item, meaningNetworkContextMenu.kind);
                        setMeaningNetworkContextMenu(null);
                      }}
                      className="block w-full rounded px-2 py-1.5 text-left text-[10px] text-amber-200 hover:bg-amber-950/40"
                      data-vaa1-meaning-network-context-traceback="true"
                    >
                      Open traceback
                    </button>
                  </div>
                ) : null}
                {meaningNetworkSheet ? (
                  <div
                    className="mt-2 max-h-[320px] overflow-auto rounded border border-cyan-900/70 bg-[#071011] p-3"
                    data-vaa1-meaning-network-sheet="true"
                    data-vaa1-meaning-network-sheet-kind={meaningNetworkSheet.kind}
                    data-vaa1-meaning-network-opens-general-agent-view="false"
                  >
                    {meaningNetworkSheet.kind === "node" && meaningNetworkSheet.node ? (() => {
                      const node = meaningNetworkSheet.node;
                      const label = meaningNetworkDisplayLabel(node, renamedMeaningNetworkMarkers);
                      const refs = node.evidence_refs || [];
                      const range = meaningNetworkVerificationRange(node);
                      const narrativeAgentAnnotationRows = isNarrativeAgentMeaningNode(node)
                        ? narrativeAgentAnnotationCardRowsForNode(
                            node,
                            characterTimelineGroups,
                            renamedMeaningNetworkMarkers,
                          )
                        : [];
                      return (
                        <>
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[9px] uppercase tracking-[0.12em] text-cyan-300">
                                Meaning Sheet / node
                              </div>
                              <div className="mt-0.5 truncate text-[12px] font-medium text-slate-100">
                                {label}
                              </div>
                              <div className="mt-1 text-[10px] text-slate-400">
                                {meaningNetworkNodeKindLabel(node.node_type)} / {meaningNetworkMaturityLabel(node)} / {node.maturity?.authority || "authority pending"}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={resetMeaningNetworkReviewFrame}
                              className="rounded border border-slate-700 bg-[#101010] px-2 py-1 text-[10px] text-slate-300 hover:border-cyan-700 hover:text-cyan-100"
                              aria-label="Close Meaning Sheet"
                            >
                              Close
                            </button>
                          </div>
                          <div className="mt-2 grid gap-1 md:grid-cols-2">
                            <div className="truncate border-b border-slate-900 pb-1 text-[9px] text-slate-500" data-vaa1-meaning-network-compact-source="true">
                              Source: {range ? `${formatTime(range.start)}-${formatTime(range.end)}` : "time pending"} / {meaningNetworkSourceTypes(refs).join(", ") || "no source types"}
                            </div>
                            <div className="truncate border-b border-slate-900 pb-1 text-[9px] text-slate-500" data-vaa1-meaning-network-compact-traceback="true">
                              Traceback: {meaningNetworkTracebackRefs(refs).slice(0, 1).join(", ") || "pending"} / refs {refs.length}
                            </div>
                          </div>
                          {renderMeaningNetworkSflControls("node", node)}
                          {meaningNetworkCanonicalNodeType(node.node_type) === "transcript" ? (
                            <div
                              className="mt-2 rounded border border-violet-900/60 bg-violet-950/10 p-2"
                              data-vaa1-meaning-network-speaker-confirmation="true"
                            >
                              <div className="text-[9px] uppercase tracking-[0.12em] text-violet-200">
                                Who delivers this line?
                              </div>
                              <div className="mt-1 text-[10px] leading-relaxed text-slate-300">
                                {String(node.attributes?.transcript_text || node.label || "")}
                              </div>
                              <div className="mt-2 flex flex-wrap gap-1">
                                {narrativeAgentProfiles
                                  .filter((profile) => !isUnknownAgentLabel(profile.narrative_agent_name))
                                  .map((profile) => {
                                    const name = String(profile.narrative_agent_name || "").trim();
                                    return (
                                      <button
                                        key={profile.profile_id || name}
                                        type="button"
                                        onClick={() => void confirmTranscriptNarrativeAgent(node, name)}
                                        className="rounded border border-violet-800/70 bg-[#080b0b] px-2 py-1 text-[10px] text-violet-100 hover:bg-violet-950/40"
                                        data-vaa1-meaning-network-speaker-candidate={name}
                                      >
                                        Confirm {name}
                                      </button>
                                    );
                                  })}
                                <button
                                  type="button"
                                  onClick={() => void confirmTranscriptNarrativeAgent(node)}
                                  className="rounded border border-slate-700 bg-[#080b0b] px-2 py-1 text-[10px] text-slate-300 hover:border-violet-700 hover:text-violet-100"
                                >
                                  Enter another agent…
                                </button>
                              </div>
                              <div className="mt-1 text-[9px] text-slate-500">
                                Manual confirmation governs inference and proliferates a source-timed spoken-by relation through Master Schema.
                              </div>
                            </div>
                          ) : null}
                          {isNarrativeAgentMeaningNode(node) ? (
                            <div
                              className="mt-2 rounded border border-violet-900/50 bg-violet-950/10 p-2"
                              data-vaa1-meaning-network-agent-annotation-card="true"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div>
                                  <div className="text-[9px] uppercase tracking-[0.12em] text-violet-200">
                                    Narrative Agent annotation card
                                  </div>
                                  <div className="mt-0.5 text-[10px] leading-relaxed text-slate-400">
                                    Related detections and annotations for this node. Source edits stay governed by their originating panel.
                                  </div>
                                </div>
                                <div
                                  className="rounded border border-violet-900/60 bg-[#080b0b] px-1.5 py-0.5 text-[9px] text-violet-100"
                                  data-vaa1-meaning-network-agent-annotation-card-count="true"
                                >
                                  {narrativeAgentAnnotationRows.length} linked
                                </div>
                              </div>
                              <div className="mt-2 max-h-40 space-y-1 overflow-auto">
                                {narrativeAgentAnnotationRows.length === 0 ? (
                                  <div className="rounded border border-dashed border-slate-800 px-2 py-2 text-[10px] text-slate-500">
                                    No related source rows are linked to this Narrative Agent node yet.
                                  </div>
                                ) : (
                                  narrativeAgentAnnotationRows.map((row) => (
                                    <div
                                      key={row.key}
                                      className="rounded border border-slate-800 bg-[#101010] px-2 py-1.5"
                                      data-vaa1-meaning-network-agent-annotation-card-row={row.state}
                                    >
                                      <div className="flex flex-wrap items-start justify-between gap-2">
                                        <button
                                          type="button"
                                          className="min-w-0 text-left"
                                          onClick={() => navigateToMeaningNetworkEvidence(row.node)}
                                        >
                                          <div className="truncate text-[10px] text-slate-100">
                                            {row.label}
                                          </div>
                                          <div className="truncate text-[9px] text-slate-500">
                                            {row.sourceKind} / {row.timeLabel} / refs {row.evidenceCount}
                                          </div>
                                        </button>
                                        <div className="flex shrink-0 flex-wrap gap-1">
                                          <span className="rounded border border-white/10 bg-[#080b0b] px-1.5 py-0.5 text-[9px] text-violet-100">
                                            {row.state}
                                          </span>
                                          <button
                                            type="button"
                                            className="rounded border border-cyan-800/70 bg-[#080b0b] px-1.5 py-0.5 text-[9px] text-cyan-100 hover:bg-cyan-950/30"
                                            data-vaa1-meaning-network-agent-annotation-card-jump="true"
                                            onClick={() => navigateToMeaningNetworkEvidence(row.node)}
                                          >
                                            Jump
                                          </button>
                                          <button
                                            type="button"
                                            className="rounded border border-emerald-800/70 bg-[#080b0b] px-1.5 py-0.5 text-[9px] text-emerald-100 hover:bg-emerald-950/30"
                                            data-vaa1-meaning-network-agent-annotation-card-confirm="true"
                                            onClick={() => void quickConfirmMeaningNetworkNode(row.node)}
                                          >
                                            Confirm
                                          </button>
                                          <button
                                            type="button"
                                            className="rounded border border-slate-700 bg-[#080b0b] px-1.5 py-0.5 text-[9px] text-slate-300 hover:border-teal-700 hover:text-teal-100"
                                            data-vaa1-meaning-network-agent-annotation-card-edit="true"
                                            onClick={() => renameMeaningNetworkNode(row.node)}
                                          >
                                            Edit label
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  ))
                                )}
                              </div>
                            </div>
                          ) : null}
                          <div className="mt-2 flex flex-wrap gap-1">
                            <button
                              type="button"
                              onClick={() => navigateToMeaningNetworkEvidence(node)}
                              className="rounded border border-cyan-800/70 bg-[#101010] px-2 py-1 text-[10px] text-cyan-100 hover:bg-cyan-950/25"
                              data-vaa1-meaning-network-sheet-source-verify="true"
                            >
                              Jump to source
                            </button>
                            <button
                              type="button"
                              onClick={() => openMeaningNetworkTraceback(node, "node")}
                              className="rounded border border-amber-800/70 bg-[#101010] px-2 py-1 text-[10px] text-amber-100 hover:bg-amber-950/25"
                              data-vaa1-meaning-network-sheet-traceback="true"
                            >
                              Traceback
                            </button>
                            <button
                              type="button"
                              onClick={() => void quickConfirmMeaningNetworkNode(node)}
                              className="rounded border border-emerald-800/70 bg-[#101010] px-2 py-1 text-[10px] text-emerald-100 hover:bg-emerald-950/25"
                              data-vaa1-meaning-network-sheet-confirm="true"
                            >
                              Confirm node
                            </button>
                            <button
                              type="button"
                              onClick={() => renameMeaningNetworkNode(node)}
                              className="rounded border border-slate-700 bg-[#101010] px-2 py-1 text-[10px] text-slate-300 hover:border-teal-700 hover:text-teal-100"
                              data-vaa1-meaning-network-sheet-edit="true"
                            >
                              Rename
                            </button>
                            {isNarrativeAgentMeaningNode(node) ? (
                              <button
                                type="button"
                                onClick={() => openSpecificNarrativeAgentStoryline(node)}
                                className="rounded border border-violet-800/70 bg-[#101010] px-2 py-1 text-[10px] text-violet-100 hover:bg-violet-950/25"
                                data-vaa1-meaning-network-sheet-specific-storyline="true"
                              >
                                Open specific storyline
                              </button>
                            ) : null}
                          </div>
                        </>
                      );
                    })() : null}
                    {meaningNetworkSheet.kind === "edge" && meaningNetworkSheet.edge ? (() => {
                      const edge = meaningNetworkSheet.edge;
                      const sourceNode = meaningNetworkNodes.find((node) => node.node_id === edge.source_node_id);
                      const targetNode = meaningNetworkNodes.find((node) => node.node_id === edge.target_node_id);
                      const sourceLabel = sourceNode ? renamedMeaningNetworkMarkers[sourceNode.node_id] || sourceNode.label : edge.source_node_id;
                      const targetLabel = targetNode ? renamedMeaningNetworkMarkers[targetNode.node_id] || targetNode.label : edge.target_node_id;
                      const refs = edge.evidence_refs || [];
                      const range = meaningNetworkEvidenceTimeRange(refs);
                      const edgeStatus = confirmedMeaningNetworkEdges[edge.edge_id];
                      return (
                        <>
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[9px] uppercase tracking-[0.12em] text-cyan-300">
                                Meaning Sheet / edge
                              </div>
                              <div className="mt-0.5 truncate text-[12px] font-medium text-slate-100">
                                {meaningNetworkEdgeKindLabel(edge.edge_type)}
                              </div>
                              <div className="mt-1 text-[10px] text-slate-400">
                                {meaningNetworkMaturityLabel(edge)} / {edge.maturity?.authority || "authority pending"}{edgeStatus ? ` / ${edgeStatus}` : ""}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={resetMeaningNetworkReviewFrame}
                              className="rounded border border-slate-700 bg-[#101010] px-2 py-1 text-[10px] text-slate-300 hover:border-cyan-700 hover:text-cyan-100"
                              aria-label="Close Meaning Sheet"
                            >
                              Close
                            </button>
                          </div>
                          <div className="mt-2 rounded border border-slate-800 bg-[#050707] p-2" data-vaa1-meaning-network-edge-explanation="true">
                            <div className="text-[9px] uppercase tracking-[0.12em] text-slate-500">Plain-language edge reading</div>
                            <div className="mt-1 text-[10px] leading-relaxed text-slate-200">
                              {meaningNetworkEdgePlainLanguage(edge, sourceLabel, targetLabel)}
                            </div>
                            <div className="mt-2 text-[9px] uppercase tracking-[0.12em] text-slate-500">Why this edge exists</div>
                            <div className="mt-1 text-[10px] leading-relaxed text-slate-300">
                              {meaningNetworkEdgeReason(edge)}
                            </div>
                          </div>
                          <div className="mt-2 grid gap-1 md:grid-cols-2">
                            <div className="rounded border border-slate-800 bg-[#050707] p-2">
                              <div className="text-[9px] uppercase tracking-[0.12em] text-slate-500">Linked nodes</div>
                              <div className="mt-1 text-[10px] text-slate-300">
                                {sourceLabel} {"->"} {targetLabel}
                              </div>
                            </div>
                            <div className="truncate border-b border-slate-900 pb-1 text-[9px] text-slate-500" data-vaa1-meaning-network-compact-traceback="true">
                              Source: {range ? `${formatTime(range.start)}-${formatTime(range.end)}` : "time pending"} / Traceback: {meaningNetworkTracebackRefs(refs).slice(0, 1).join(", ") || "pending"}
                            </div>
                          </div>
                          {renderMeaningNetworkSflControls("edge", edge)}
                          <div className="mt-2 flex flex-wrap gap-1">
                            <button
                              type="button"
                              onClick={() => navigateToMeaningNetworkEvidence(edge)}
                              className="rounded border border-cyan-800/70 bg-[#101010] px-2 py-1 text-[10px] text-cyan-100 hover:bg-cyan-950/25"
                              data-vaa1-meaning-network-sheet-source-verify="true"
                            >
                              Jump to source
                            </button>
                            <button
                              type="button"
                              onClick={() => openMeaningNetworkTraceback(edge, "edge")}
                              className="rounded border border-amber-800/70 bg-[#101010] px-2 py-1 text-[10px] text-amber-100 hover:bg-amber-950/25"
                              data-vaa1-meaning-network-sheet-traceback="true"
                            >
                              Traceback
                            </button>
                            <button
                              type="button"
                              onClick={() => void persistMeaningNetworkEdgeDecision(edge, "confirmed")}
                              className="rounded border border-emerald-800/70 bg-[#101010] px-2 py-1 text-[10px] text-emerald-100 hover:bg-emerald-950/25"
                              data-vaa1-meaning-network-sheet-confirm-edge="true"
                            >
                              Confirm edge
                            </button>
                            <button
                              type="button"
                              onClick={() => editMeaningNetworkEdgeMeaning(edge)}
                              className="rounded border border-slate-700 bg-[#101010] px-2 py-1 text-[10px] text-slate-300 hover:border-teal-700 hover:text-teal-100"
                              data-vaa1-meaning-network-sheet-edit-edge="true"
                            >
                              Edit reading
                            </button>
                            <button
                              type="button"
                              onClick={() => void persistMeaningNetworkEdgeDecision(edge, "canceled")}
                              className="rounded border border-rose-900/70 bg-[#101010] px-2 py-1 text-[10px] text-rose-100 hover:bg-rose-950/25"
                              data-vaa1-meaning-network-sheet-reject-edge="true"
                            >
                              Reject edge
                            </button>
                          </div>
                        </>
                      );
                    })() : null}
                  </div>
                ) : null}
                {meaningNetworkViewMode === "whole_timeline" ? (
                  <div
                    className={`${meaningNetworkExpanded ? "min-h-[460px]" : "min-h-[260px]"} rounded border border-slate-900 bg-[#050707] p-3`}
                    data-vaa1-meaning-network-whole-timeline="true"
                  >
                    <div className="relative h-24 border-b border-slate-800">
                      {meaningNetworkSceneSegments.map((scene, sceneIndex) => {
                        const start = Math.max(0, Math.min(100, (Number(scene.start || 0) / meaningNetworkTimelineDuration) * 100));
                        const end = Math.max(start + 1, Math.min(100, (Number(scene.end || 0) / meaningNetworkTimelineDuration) * 100));
                        const sceneKey = meaningNetworkSceneKey(scene, sceneIndex);
                        return (
                          <button
                            key={`meaning-network-whole-scene:${sceneKey}`}
                            type="button"
                            onClick={() => {
                              setFocusedMeaningNetworkSceneKey(sceneKey);
                              setActiveSceneIndex(sceneIndex);
                            }}
                            className={`absolute top-2 h-14 rounded border text-left hover:border-cyan-600/80 ${
                              focusedMeaningNetworkSceneKey === sceneKey
                                ? "border-teal-500 bg-teal-950/40"
                                : "border-cyan-900/70 bg-cyan-950/20"
                            }`}
                            style={{ left: `${start}%`, width: `${Math.max(2, end - start)}%` }}
                            title={`Scene ${sceneKey}: ${formatTime(Number(scene.start || 0))}-${formatTime(Number(scene.end || 0))}`}
                            data-vaa1-meaning-network-paintable-scene="true"
                          >
                            <span className="block truncate px-1 py-1 text-[9px] text-cyan-100">S{sceneKey}</span>
                          </button>
                        );
                      })}
                      {meaningNetworkNodes.filter((node) => meaningNetworkCanonicalNodeType(node.node_type) !== "scene").slice(0, 140).map((node) => {
                        const position = Math.max(0, Math.min(100, (meaningNetworkEvidenceStart(node.evidence_refs) / meaningNetworkTimelineDuration) * 100));
                        const confirmed = confirmedMeaningNetworkMarkers[node.node_id];
                        return (
                          <button
                            key={`meaning-network-whole-node:${node.node_id}`}
                            type="button"
                            onClick={() => navigateToMeaningNetworkEvidence(node)}
                            className={`absolute bottom-0 h-5 w-1.5 -translate-x-1/2 rounded-sm ${confirmed ? "bg-emerald-400" : node.node_type === "object" ? "bg-amber-400" : "bg-teal-300"}`}
                            style={{ left: `${position}%` }}
                            title={`${renamedMeaningNetworkMarkers[node.node_id] || node.label} ${meaningNetworkSourceTimeLabel(node.evidence_refs)}`}
                            data-vaa1-meaning-network-timeline-marker="true"
                          />
                        );
                      })}
                    </div>
                    <div className="mt-3 grid gap-1.5 md:grid-cols-3">
                      {meaningNetworkSceneSegments.slice(0, meaningNetworkExpanded ? 18 : 9).map((scene, index) => {
                        const sceneKey = meaningNetworkSceneKey(scene, index);
                        const count = meaningNetworkNodes.filter((node) => meaningNetworkCanonicalNodeType(node.node_type) !== "scene" && meaningNetworkNodeOverlapsScene(node, scene)).length;
                        return (
                          <button
                            key={`meaning-network-scene-summary:${sceneKey}`}
                            type="button"
                            onClick={() => {
                              setActiveSceneIndex(index);
                              setFocusedMeaningNetworkSceneKey(sceneKey);
                              setMeaningNetworkViewMode("scene_timeline");
                            }}
                            className="rounded border border-slate-800 bg-[#101010] px-2 py-1.5 text-left hover:border-teal-800/70"
                          >
                            <div className="text-[10px] text-slate-100">Scene {sceneKey}</div>
                            <div className="mt-0.5 text-[9px] text-slate-500">
                              {formatTime(Number(scene.start || 0))}-{formatTime(Number(scene.end || 0))} / {count} nodes
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
                {meaningNetworkViewMode === "scene_timeline" ? (
                  <div
                    className={`${meaningNetworkExpanded ? "min-h-[460px]" : "min-h-[260px]"} rounded border border-slate-900 bg-[#050707] p-3`}
                    data-vaa1-meaning-network-scene-timeline="true"
                  >
                    <div className="mb-2 flex flex-wrap gap-1">
                      {meaningNetworkSceneSegments.slice(0, 24).map((scene, index) => {
                        const sceneKey = meaningNetworkSceneKey(scene, index);
                        return (
                        <button
                          key={`meaning-network-scene-tab:${sceneKey}`}
                          type="button"
                          onClick={() => {
                            setActiveSceneIndex(index);
                            setFocusedMeaningNetworkSceneKey(sceneKey);
                          }}
                          className={`rounded border px-2 py-1 text-[9px] ${
                            focusedMeaningNetworkSceneKey === sceneKey || (!focusedMeaningNetworkSceneKey && index === activeSceneIndex)
                              ? "border-teal-500 bg-teal-950/40 text-teal-100"
                              : "border-slate-800 bg-[#101010] text-slate-400 hover:border-teal-800"
                          }`}
                        >
                          S{sceneKey}
                        </button>
                        );
                      })}
                    </div>
                    <div className="rounded border border-slate-800 bg-[#080b0b] p-2">
                      <div className="text-[10px] text-slate-200">
                        Scene {activeMeaningNetworkScene ? meaningNetworkSceneKey(activeMeaningNetworkScene, activeSceneIndex) : activeSceneIndex + 1}
                        {activeMeaningNetworkScene ? ` / ${formatTime(Number(activeMeaningNetworkScene.start || 0))}-${formatTime(Number(activeMeaningNetworkScene.end || 0))}` : ""}
                      </div>
                      <div className="mt-2 space-y-1.5">
                        {activeSceneMeaningNodes.slice(0, meaningNetworkExpanded ? 60 : 20).map((node) => (
                          <button
                            key={`meaning-network-scene-node:${node.node_id}`}
                            type="button"
                            onClick={() => navigateToMeaningNetworkEvidence(node)}
                            className="block w-full rounded border border-slate-800 bg-[#101010] px-2 py-1.5 text-left hover:border-teal-800/70"
                            data-vaa1-meaning-network-scene-marker="true"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-[10px] text-slate-100">
                                {renamedMeaningNetworkMarkers[node.node_id] || node.label}
                              </span>
                              <span className="shrink-0 text-[9px] text-teal-200">
                                {meaningNetworkSourceTimeLabel(node.evidence_refs)}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[9px] text-slate-500">
                              {meaningNetworkNodeKindLabel(node.node_type)} / {meaningNetworkMaturityLabel(node)}
                            </div>
                          </button>
                        ))}
                        {!activeSceneMeaningNodes.length && (
                          <div className="rounded border border-dashed border-slate-800 px-2 py-3 text-[10px] text-slate-500">
                            No source-linked nodes are currently grounded in this scene.
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ) : null}
                {meaningNetworkViewMode === "character_timeline" ? (
                  <div
                    className={`${meaningNetworkExpanded ? "min-h-[460px]" : "min-h-[260px]"} rounded border border-slate-900 bg-[#050707] p-3`}
                    data-vaa1-meaning-network-character-timeline="true"
                  >
                    <div className="space-y-2">
                      {characterTimelineGroups.slice(0, meaningNetworkExpanded ? 28 : 12).map((group) => (
                        <div key={`meaning-network-character-row:${group.key}`} className="rounded border border-slate-800 bg-[#080b0b] p-2">
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <div className="truncate text-[10px] text-slate-100">{group.label}</div>
                            <div className="shrink-0 text-[9px] text-teal-200">{group.nodes.length} marks</div>
                          </div>
                          <NarrativeAgentThumbnailProjectionStrip
                            analysisId={selectedVideoId}
                            decisions={analysisData?.annotationCorrections?.proliferation_decisions}
                            annotations={analysisData?.annotationCorrections?.manual_visual_annotations}
                            agentLabel={group.label}
                            title="Mature visual occurrences"
                            max={6}
                          />
                          <div className="relative h-8 rounded bg-[#101010]">
                            {group.nodes.map((node) => {
                              const position = Math.max(0, Math.min(100, (meaningNetworkEvidenceStart(node.evidence_refs) / meaningNetworkTimelineDuration) * 100));
                              return (
                                <button
                                  key={`meaning-network-character-mark:${node.node_id}`}
                                  type="button"
                                  onClick={() => navigateToMeaningNetworkEvidence(node)}
                                  className="absolute top-1 h-6 w-2 -translate-x-1/2 rounded bg-teal-300 hover:bg-emerald-300"
                                  style={{ left: `${position}%` }}
                                  title={`${node.label} ${meaningNetworkSourceTimeLabel(node.evidence_refs)}`}
                                  data-vaa1-meaning-network-character-marker="true"
                                />
                              );
                            })}
                          </div>
                        </div>
                      ))}
                      {!characterTimelineGroups.length && (
                        <div className="rounded border border-dashed border-slate-800 px-2 py-3 text-[10px] text-slate-500">
                          Narrative Agent timeline marks will appear when Master Schema agent/profile evidence is available.
                        </div>
                      )}
                    </div>
                  </div>
                ) : null}
                {meaningNetworkViewMode === "graph" && meaningNetworkGraph.nodes.length === 0 ? (
                  <div className="flex h-[160px] items-center justify-center rounded border border-dashed border-slate-800 bg-[#050707] text-[10px] text-slate-500">
                    Add a node or run the datascene meaning network artifact to populate the graph.
                  </div>
                ) : null}
                <div className="mt-1.5 text-[9px] text-slate-500">
                  Click a node/edge/timeline marker to jump to source; double-click a graph node or edge to open its Meaning Sheet.
                </div>
                {(matcherSomMeaningNodes.length > 0 || matcherSomMeaningEdges.length > 0) ? (
                  <div
                    className="mt-2 rounded border border-teal-900/60 bg-teal-950/10 p-2"
                    data-vaa1-meaning-network-matcher-som-strip="true"
                  >
                    <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-[9px] uppercase tracking-[0.12em] text-teal-200">
                          Matcher review candidates
                        </div>
                        <div className="mt-0.5 text-[10px] leading-relaxed text-slate-400">
                          Open-topology scanner output is candidate support: jump to source, inspect traceback, then confirm or reject in this graph.
                        </div>
                      </div>
                      <div className="rounded border border-teal-900/70 bg-[#080b0b] px-2 py-1 text-[9px] text-teal-100">
                        {matcherSomMeaningNodes.length} nodes / {matcherSomMeaningEdges.length} edges
                      </div>
                    </div>
                    <div className="grid gap-2 xl:grid-cols-2">
                      <div className="max-h-44 space-y-1 overflow-auto pr-1">
                        {matcherSomMeaningNodes.map((node) => {
                          const label = renamedMeaningNetworkMarkers[node.node_id] || node.label;
                          const confidence = Number(node.maturity?.confidence || 0);
                          return (
                            <div
                              key={`matcher-som-node:${node.node_id}`}
                              className="rounded border border-slate-800 bg-[#101010] px-2 py-1.5"
                              data-vaa1-meaning-network-matcher-som-node="true"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <button
                                  type="button"
                                  className="min-w-0 text-left"
                                  onClick={() => {
                                    setSelectedMeaningNetworkNodeId(node.node_id);
                                    navigateToMeaningNetworkEvidence(node);
                                  }}
                                >
                                  <div className="truncate text-[10px] text-slate-100">{label}</div>
                                  <div className="mt-0.5 truncate text-[9px] text-slate-500">
                                    {meaningNetworkNodeKindLabel(node.node_type)} / {meaningNetworkSourceTimeLabel(node.evidence_refs)}
                                  </div>
                                </button>
                                <div className="flex shrink-0 flex-wrap gap-1">
                                  <span className="rounded border border-teal-900/70 bg-[#080b0b] px-1.5 py-0.5 text-[9px] text-teal-100">
                                    {Math.round(confidence * 100)}%
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => openMeaningNetworkNodeInspector(node)}
                                    className="rounded border border-cyan-800/70 bg-[#080b0b] px-1.5 py-0.5 text-[9px] text-cyan-100 hover:bg-cyan-950/30"
                                  >
                                    Review
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void quickConfirmMeaningNetworkNode(node)}
                                    className="rounded border border-emerald-800/70 bg-[#080b0b] px-1.5 py-0.5 text-[9px] text-emerald-100 hover:bg-emerald-950/30"
                                  >
                                    Confirm
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <div className="max-h-44 space-y-1 overflow-auto pr-1">
                        {matcherSomMeaningEdges.map((edge) => {
                          const sourceNode = meaningNetworkNodes.find((node) => node.node_id === edge.source_node_id);
                          const targetNode = meaningNetworkNodes.find((node) => node.node_id === edge.target_node_id);
                          const sourceLabel = sourceNode ? renamedMeaningNetworkMarkers[sourceNode.node_id] || sourceNode.label : edge.source_node_id;
                          const targetLabel = targetNode ? renamedMeaningNetworkMarkers[targetNode.node_id] || targetNode.label : edge.target_node_id;
                          return (
                            <div
                              key={`matcher-som-edge:${edge.edge_id}`}
                              className="rounded border border-slate-800 bg-[#101010] px-2 py-1.5"
                              data-vaa1-meaning-network-matcher-som-edge="true"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <button
                                  type="button"
                                  className="min-w-0 text-left"
                                  onClick={() => {
                                    setMeaningNetworkSheet({ kind: "edge", edge });
                                    navigateToMeaningNetworkEvidence(edge);
                                  }}
                                >
                                  <div className="truncate text-[10px] text-slate-100">
                                    {sourceLabel} {"->"} {targetLabel}
                                  </div>
                                  <div className="mt-0.5 truncate text-[9px] text-slate-500">
                                    {edge.edge_type.replaceAll("_", " ")} / {meaningNetworkSourceTimeLabel(edge.evidence_refs)}
                                  </div>
                                </button>
                                <div className="flex shrink-0 flex-wrap gap-1">
                                  <span className="rounded border border-teal-900/70 bg-[#080b0b] px-1.5 py-0.5 text-[9px] text-teal-100">
                                    {Math.round(Number(edge.weight || 0) * 100)}%
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => openMeaningNetworkEdgeInspector(edge)}
                                    className="rounded border border-cyan-800/70 bg-[#080b0b] px-1.5 py-0.5 text-[9px] text-cyan-100 hover:bg-cyan-950/30"
                                  >
                                    Review
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void persistMeaningNetworkEdgeDecision(edge, "confirmed")}
                                    className="rounded border border-emerald-800/70 bg-[#080b0b] px-1.5 py-0.5 text-[9px] text-emerald-100 hover:bg-emerald-950/30"
                                  >
                                    Confirm
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
              {meaningNetworkMatcherQueue ? (
                <section
                  className="mt-2 rounded border border-teal-700/60 bg-[#071011] p-2"
                  data-vaa1-meaning-network-matcher-review-queue="true"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[9px] uppercase tracking-[0.12em] text-teal-200">
                        Matcher review queue
                      </div>
                      <div className="mt-0.5 truncate text-[12px] font-medium text-slate-100">
                        Anchor: {meaningNetworkMatcherQueue.anchorLabel}
                      </div>
                      <div className="mt-0.5 text-[9px] text-slate-500">
                        {meaningNetworkMatcherQueue.anchorKind} / {meaningNetworkMatcherQueue.requestId || "request pending"}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <div className="flex rounded border border-slate-800 bg-[#080b0b] p-0.5">
                        <button
                          type="button"
                          onClick={() => setMeaningNetworkMatcherView("visual")}
                          className={`rounded px-2 py-0.5 text-[9px] ${
                            meaningNetworkMatcherView === "visual"
                              ? "bg-teal-950/70 text-teal-100"
                              : "text-slate-500 hover:text-slate-200"
                          }`}
                          data-vaa1-meaning-network-matcher-visual-gallery="true"
                        >
                          Visual gallery
                        </button>
                        <button
                          type="button"
                          onClick={() => setMeaningNetworkMatcherView("all")}
                          className={`rounded px-2 py-0.5 text-[9px] ${
                            meaningNetworkMatcherView === "all"
                              ? "bg-teal-950/70 text-teal-100"
                              : "text-slate-500 hover:text-slate-200"
                          }`}
                        >
                          All evidence
                        </button>
                      </div>
                      <span className="rounded border border-teal-900/70 bg-[#080b0b] px-2 py-1 text-[9px] text-teal-100">
                        {meaningNetworkMatcherQueue.loading
                          ? "matching..."
                          : `${meaningNetworkMatcherQueue.candidates.length} candidates`}
                      </span>
                      <button
                        type="button"
                        disabled={
                          meaningNetworkMatcherQueue.loading ||
                          Object.keys(meaningNetworkMatcherSelections).length === 0
                        }
                        onClick={() => void saveMeaningNetworkMatcherReviewRound()}
                        className="rounded border border-emerald-700/70 bg-emerald-950/20 px-2 py-1 text-[9px] text-emerald-100 hover:bg-emerald-950/40 disabled:cursor-not-allowed disabled:opacity-40"
                        data-vaa1-meaning-network-matcher-save-round="true"
                      >
                        Save review round ({Object.keys(meaningNetworkMatcherSelections).length})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMeaningNetworkMatcherQueue(null);
                          setMeaningNetworkMatcherSelections({});
                          setMeaningNetworkMatcherPresenceFacets({});
                        }}
                        className="rounded border border-slate-700 bg-[#101010] px-2 py-1 text-[9px] text-slate-300 hover:border-teal-700 hover:text-teal-100"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                  {meaningNetworkMatcherQueue.error ? (
                    <div className="mt-2 rounded border border-rose-900/70 bg-rose-950/15 px-2 py-2 text-[10px] text-rose-100">
                      {meaningNetworkMatcherQueue.error}
                    </div>
                  ) : null}
                  {meaningNetworkMatcherQueue.loading ? (
                    <div className="mt-2 rounded border border-dashed border-teal-900/70 px-2 py-3 text-[10px] text-slate-400">
                      Scanning source-linked multimodal constellations from this anchor...
                    </div>
                  ) : null}
                  {!meaningNetworkMatcherQueue.loading &&
                  !meaningNetworkMatcherQueue.error &&
                  meaningNetworkMatcherQueue.candidates.length === 0 ? (
                    <div className="mt-2 rounded border border-dashed border-slate-800 px-2 py-3 text-[10px] text-slate-500">
                      No candidates cleared the matcher threshold for this anchor.
                    </div>
                  ) : null}
                  {meaningNetworkMatcherQueue.candidates.length > 0 ? (
                    <div
                      className="mt-2 grid max-h-[640px] grid-cols-1 gap-2 overflow-auto pr-1 xl:grid-cols-2"
                      data-vaa1-meaning-network-matcher-thumbnail-grid="true"
                    >
                      {[
                        {
                          key: "anchor_sample",
                          label: "Known samples",
                          description: "Already-confirmed identity evidence used to guide matching.",
                          roles: ["anchor_sample"] as MeaningNetworkMatcherCandidateRole[],
                          dataAttribute: "known-samples",
                        },
                        {
                          key: "identity_candidate",
                          label: "Confirm these detections",
                          description: "Unknown-person detections that can receive this mature identity.",
                          roles: ["identity_candidate"] as MeaningNetworkMatcherCandidateRole[],
                          dataAttribute: "identity-candidates",
                        },
                        {
                          key: "context_support",
                          label: "Context supporting this match",
                          description: "Transcript, audio, metadata, scene context, and conflicts; inspection only.",
                          roles: ["context_support", "conflict"] as MeaningNetworkMatcherCandidateRole[],
                          dataAttribute: "context-support",
                        },
                      ].map((section) => {
                        const allSectionCandidates = meaningNetworkMatcherQueue.candidates.filter(
                          (candidate) =>
                            section.roles.includes(meaningNetworkMatcherCandidateRole(candidate)),
                        );
                        const visibleSectionCandidates = allSectionCandidates.filter((candidate) => {
                          if (meaningNetworkMatcherView === "all") return true;
                          const start = Number(candidate.time?.start);
                          return (
                            section.key !== "context_support" &&
                            Number.isFinite(start) &&
                            Boolean(meaningNetworkMatcherCandidateBbox(candidate))
                          );
                        });
                        return (
                          <React.Fragment key={section.key}>
                            <div
                              className="col-span-full rounded border border-slate-800 bg-[#080b0b] px-2 py-1.5"
                              data-vaa1-meaning-network-matcher-section={section.dataAttribute}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div>
                                  <div className="text-[10px] font-medium text-slate-100">
                                    {section.label}
                                  </div>
                                  <div className="text-[9px] text-slate-500">
                                    {section.description}
                                  </div>
                                </div>
                                <span className="rounded border border-slate-800 px-1.5 py-0.5 text-[9px] text-slate-400">
                                  {allSectionCandidates.length}
                                </span>
                              </div>
                              {allSectionCandidates.length > 0 &&
                              visibleSectionCandidates.length === 0 ? (
                                <div className="mt-1 text-[9px] text-slate-600">
                                  Available in All evidence.
                                </div>
                              ) : null}
                            </div>
                            {visibleSectionCandidates.map((candidate) => {
                        const label = meaningNetworkMatcherCandidateLabel(candidate);
                        const confidence = meaningNetworkMatcherCandidateConfidence(candidate);
                        const basis = meaningNetworkMatcherCandidateBasis(candidate);
                        const constellationMemory =
                          meaningNetworkMatcherConstellationMemory(candidate);
                        const candidateRole = meaningNetworkMatcherCandidateRole(candidate);
                        const isDecisionCandidate = candidateRole === "identity_candidate";
                        const start = Number(candidate.time?.start);
                        const end = Number(candidate.time?.end ?? candidate.time?.start);
                        const hasTime = Number.isFinite(start);
                        const bbox = meaningNetworkMatcherCandidateBbox(candidate);
                        const hasGeometry = Boolean(bbox);
                        const stagedDecision =
                          meaningNetworkMatcherSelections[candidate.candidate_id];
                        return (
                          <div
                            key={candidate.candidate_id}
                            className={`rounded border bg-[#101010] px-2 py-2 ${
                              stagedDecision === "confirmed"
                                ? "border-emerald-700/70"
                                : stagedDecision === "canceled"
                                  ? "border-rose-900/70"
                                  : stagedDecision === "deferred"
                                    ? "border-amber-800/70"
                                    : "border-slate-800"
                            }`}
                            data-vaa1-meaning-network-matcher-candidate="true"
                          >
                            {hasTime && selectedVideoId ? (
                              <button
                                type="button"
                                onClick={() => {
                                  if (!isDecisionCandidate) {
                                    openVideoAtTime(selectedVideoId, start);
                                    return;
                                  }
                                  setMeaningNetworkMatcherSelections((current) => {
                                    const next = { ...current };
                                    if (next[candidate.candidate_id] === "confirmed") {
                                      delete next[candidate.candidate_id];
                                    } else {
                                      next[candidate.candidate_id] = "confirmed";
                                      setMeaningNetworkMatcherPresenceFacets((facets) => ({
                                        ...facets,
                                        [candidate.candidate_id]:
                                          facets[candidate.candidate_id] || ["visual_presence"],
                                      }));
                                    }
                                    return next;
                                  });
                                }}
                                className={`group relative mb-2 block aspect-video w-full overflow-hidden rounded border bg-black text-left ${
                                  stagedDecision === "confirmed"
                                    ? "border-emerald-400 ring-2 ring-emerald-500/40"
                                    : "border-slate-800 hover:border-teal-500"
                                }`}
                                data-vaa1-meaning-network-matcher-source-preview="true"
                                title={
                                  isDecisionCandidate
                                    ? "Click to check this match. Hover to preview."
                                    : "Known and contextual evidence is inspection-only. Hover to preview."
                                }
                              >
                                <video
                                  src={`${apiService.getDownloadUrl(selectedVideoId, "source_video")}#t=${Math.max(0, start).toFixed(3)}`}
                                  muted
                                  playsInline
                                  preload="metadata"
                                  className="h-full w-full object-cover"
                                  onLoadedMetadata={(event) => {
                                    event.currentTarget.currentTime = start;
                                  }}
                                  onLoadedData={(event) => {
                                    event.currentTarget.currentTime = start;
                                  }}
                                  onMouseEnter={(event) => {
                                    event.currentTarget.currentTime = start;
                                    void event.currentTarget.play().catch(() => undefined);
                                  }}
                                  onMouseLeave={(event) => {
                                    event.currentTarget.pause();
                                    event.currentTarget.currentTime = start;
                                  }}
                                  onTimeUpdate={(event) => {
                                    const previewEnd = Number.isFinite(end)
                                      ? Math.min(end, start + 0.75)
                                      : start + 0.75;
                                    if (event.currentTarget.currentTime >= previewEnd) {
                                      event.currentTarget.pause();
                                      event.currentTarget.currentTime = start;
                                    }
                                  }}
                                />
                                {bbox ? (
                                  <span
                                    className="pointer-events-none absolute border-2 border-cyan-300 bg-cyan-300/10 shadow-[0_0_0_1px_rgba(0,0,0,0.7)]"
                                    style={{
                                      left: `${bbox.x * 100}%`,
                                      top: `${bbox.y * 100}%`,
                                      width: `${bbox.width * 100}%`,
                                      height: `${bbox.height * 100}%`,
                                    }}
                                    data-vaa1-meaning-network-matcher-preview-bbox="true"
                                  />
                                ) : null}
                                <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-black/80 px-1.5 py-0.5 text-[9px] text-cyan-100">
                                  {formatTime(start)} / {isDecisionCandidate ? "click to check" : "known evidence"}
                                </span>
                                {isDecisionCandidate ? (
                                  <span
                                    className={`pointer-events-none absolute right-2 top-2 grid h-6 w-6 place-items-center rounded border text-[13px] font-bold shadow ${
                                      stagedDecision === "confirmed"
                                        ? "border-emerald-300 bg-emerald-600 text-white"
                                        : "border-slate-400 bg-black/70 text-transparent"
                                    }`}
                                    aria-hidden="true"
                                    data-vaa1-meaning-network-matcher-decision-checkbox="true"
                                  >
                                    ✓
                                  </span>
                                ) : (
                                  <span className="pointer-events-none absolute right-2 top-2 rounded border border-slate-600 bg-black/80 px-1.5 py-0.5 text-[9px] text-slate-300">
                                    {candidateRole === "anchor_sample"
                                      ? "Known sample"
                                      : "Context only"}
                                  </span>
                                )}
                              </button>
                            ) : null}
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <button
                                type="button"
                                disabled={!hasTime}
                                onClick={() => {
                                  if (hasTime && selectedVideoId) openVideoAtTime(selectedVideoId, start);
                                }}
                                className="min-w-0 text-left disabled:cursor-not-allowed"
                              >
                                <div className="truncate text-[11px] font-medium text-slate-100">
                                  {label}
                                </div>
                                <div className="mt-0.5 text-[9px] text-slate-500">
                                  {hasTime
                                    ? `${formatTime(start)}-${formatTime(Number.isFinite(end) ? end : start)}`
                                    : "source time pending"}
                                  {" / "}
                                  {hasGeometry ? "BBox/ROI linked" : "geometry pending"}
                                </div>
                              </button>
                              <span className="rounded border border-teal-900/70 bg-[#080b0b] px-2 py-1 text-[9px] text-teal-100">
                                {Math.round(confidence * 100)}%
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap gap-1">
                              {basis.map((item) => (
                                <span
                                  key={`${candidate.candidate_id}:basis:${item}`}
                                  className="rounded border border-slate-800 bg-[#080b0b] px-1.5 py-0.5 text-[9px] text-slate-400"
                                >
                                  {item}
                                </span>
                              ))}
                            </div>
                            {constellationMemory.netSupport > 0 ? (
                              <div
                                className="mt-1 rounded border border-teal-800/70 bg-teal-950/20 px-2 py-1 text-[9px] text-teal-100"
                                data-vaa1-meaning-network-matcher-constellation-memory="true"
                              >
                                <div className="font-medium">
                                  Mature constellation memory +{Math.round(
                                    constellationMemory.netSupport * 100,
                                  )}
                                  % support
                                </div>
                                <div className="mt-0.5 text-teal-200/80">
                                  {constellationMemory.positiveAnchors} confirmed anchors
                                  {constellationMemory.negativeAnchors
                                    ? ` / ${constellationMemory.negativeAnchors} rejected neighbors`
                                    : ""}
                                  {constellationMemory.label
                                    ? ` / ${constellationMemory.label}`
                                    : ""}
                                </div>
                              </div>
                            ) : null}
                            {isDecisionCandidate ? (
                              <div
                                className="mt-2 rounded border border-slate-800 bg-[#080b0b] p-1.5"
                                data-vaa1-meaning-network-matcher-presence-facets="true"
                              >
                                <div className="mb-1 text-[9px] uppercase tracking-[0.1em] text-slate-500">
                                  Confirmed claim
                                </div>
                                <div className="flex flex-wrap gap-1">
                                  {[
                                    {
                                      key: "visual_presence",
                                      label: "On screen",
                                      enabled: true,
                                      title: "Identity is visible in this short BBox-linked sample.",
                                    },
                                    {
                                      key: "scene_presence",
                                      label: "In scene",
                                      enabled: true,
                                      title: "Identity participates in the broader detector-track scene context.",
                                    },
                                    {
                                      key: "speaking",
                                      label: "Speaking",
                                      enabled:
                                        candidate.presence_claims?.speaking?.status === "review_required",
                                      title: "Measured speech overlaps this visual sample; analyst assigns the voice.",
                                    },
                                    {
                                      key: "listening",
                                      label: "Listening",
                                      enabled:
                                        candidate.presence_claims?.listening?.status === "review_required",
                                      title: "Identity is visible during measured speech by a speaker; analyst confirms listening.",
                                    },
                                  ].map((facet) => {
                                    const selectedFacets =
                                      meaningNetworkMatcherPresenceFacets[candidate.candidate_id] ||
                                      ["visual_presence"];
                                    const active = selectedFacets.includes(facet.key);
                                    return (
                                      <button
                                        key={`${candidate.candidate_id}:facet:${facet.key}`}
                                        type="button"
                                        disabled={!facet.enabled}
                                        title={facet.title}
                                        onClick={() =>
                                          setMeaningNetworkMatcherPresenceFacets((current) => {
                                            const existing = current[candidate.candidate_id] || ["visual_presence"];
                                            const next = active
                                              ? existing.filter((item) => item !== facet.key)
                                              : [...existing, facet.key];
                                            return {
                                              ...current,
                                              [candidate.candidate_id]:
                                                next.length > 0 ? next : ["visual_presence"],
                                            };
                                          })
                                        }
                                        className={`rounded border px-2 py-1 text-[9px] ${
                                          active
                                            ? "border-teal-500 bg-teal-950/50 text-teal-50"
                                            : "border-slate-700 text-slate-400 hover:border-teal-800"
                                        } disabled:cursor-not-allowed disabled:border-slate-900 disabled:text-slate-700`}
                                      >
                                        {active ? "✓ " : ""}
                                        {facet.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            ) : null}
                            <div className="mt-2 flex flex-wrap gap-1">
                              <button
                                type="button"
                                disabled={!hasTime}
                                onClick={() => {
                                  if (hasTime && selectedVideoId) openVideoAtTime(selectedVideoId, start);
                                }}
                                className="rounded border border-cyan-800/70 bg-[#080b0b] px-2 py-1 text-[9px] text-cyan-100 hover:bg-cyan-950/30 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                Jump
                              </button>
                              <button
                                type="button"
                                disabled={!hasTime || !selectedVideoId}
                                onClick={() => {
                                  if (!hasTime || !selectedVideoId) return;
                                  eventBus.emit("openPanelRequest", {
                                    panelType: "VideoPanel",
                                    panelProps: {
                                      videoId: selectedVideoId,
                                      initialTime: start,
                                      forceNewPanel: true,
                                    },
                                  });
                                  publishSourceTime(selectedVideoId, start);
                                }}
                                className="rounded border border-cyan-800/70 bg-[#080b0b] px-2 py-1 text-[9px] text-cyan-100 hover:bg-cyan-950/30 disabled:cursor-not-allowed disabled:opacity-40"
                                data-vaa1-meaning-network-matcher-second-screen="true"
                              >
                                Open second screen
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  openMeaningNetworkTraceback(
                                    {
                                      node_id: candidate.candidate_id,
                                      node_type: "matcher_candidate",
                                      label,
                                      maturity: {
                                        level: "candidate",
                                        authority: "matcher_agent",
                                        confidence,
                                      },
                                      evidence_refs: (candidate.evidence_refs || []) as MeaningNetworkEvidenceRef[],
                                      attributes: {
                                        matcher_anchor_id: meaningNetworkMatcherQueue.anchorId,
                                        geometry: candidate.geometry,
                                        provenance: candidate.provenance,
                                      },
                                    },
                                    "node",
                                  );
                                }}
                                className="rounded border border-amber-800/70 bg-[#080b0b] px-2 py-1 text-[9px] text-amber-100 hover:bg-amber-950/30"
                              >
                                Traceback
                              </button>
                              {isDecisionCandidate ? (
                                <>
                              <button
                                type="button"
                                disabled={!hasTime}
                                onClick={() =>
                                  {
                                    setMeaningNetworkMatcherSelections((current) => ({
                                      ...current,
                                      [candidate.candidate_id]: "confirmed",
                                    }));
                                    setMeaningNetworkMatcherPresenceFacets((current) => ({
                                      ...current,
                                      [candidate.candidate_id]:
                                        current[candidate.candidate_id] || ["visual_presence"],
                                    }));
                                  }
                                }
                                className={`rounded border px-2 py-1 text-[9px] disabled:cursor-not-allowed disabled:opacity-40 ${
                                  stagedDecision === "confirmed"
                                    ? "border-emerald-500 bg-emerald-900/40 text-emerald-50"
                                    : "border-emerald-800/70 bg-[#080b0b] text-emerald-100 hover:bg-emerald-950/30"
                                }`}
                              >
                                Check match
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setMeaningNetworkMatcherSelections((current) => ({
                                    ...current,
                                    [candidate.candidate_id]: "canceled",
                                  }))
                                }
                                className={`rounded border px-2 py-1 text-[9px] ${
                                  stagedDecision === "canceled"
                                    ? "border-rose-600 bg-rose-950/50 text-rose-50"
                                    : "border-rose-900/70 bg-[#080b0b] text-rose-100 hover:bg-rose-950/30"
                                }`}
                              >
                                Reject
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setMeaningNetworkMatcherSelections((current) => ({
                                    ...current,
                                    [candidate.candidate_id]: "deferred",
                                  }))
                                }
                                className={`rounded border px-2 py-1 text-[9px] ${
                                  stagedDecision === "deferred"
                                    ? "border-amber-600 bg-amber-950/40 text-amber-50"
                                    : "border-slate-700 bg-[#080b0b] text-slate-300 hover:border-teal-700 hover:text-teal-100"
                                }`}
                              >
                                Defer
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setMeaningNetworkMatcherSelections((current) => {
                                    const next = { ...current };
                                    delete next[candidate.candidate_id];
                                    return next;
                                  });
                                }}
                                className="rounded border border-slate-800 bg-[#080b0b] px-2 py-1 text-[9px] text-slate-500 hover:text-slate-200"
                              >
                                Clear
                              </button>
                                </>
                              ) : null}
                            </div>
                          </div>
                        );
                            })}
                          </React.Fragment>
                        );
                      })}
                    </div>
                  ) : null}
                </section>
              ) : null}
              <div
                className="mt-2 flex flex-wrap items-end justify-between gap-2 rounded border border-slate-800 bg-[#080b0b] px-2 py-1.5"
                data-vaa1-meaning-network-support-surface-selector="true"
              >
                <div className="min-w-0">
                  <div className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
                    Graph support
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Keep the graph primary; open one verification list only when needed.
                  </div>
                </div>
                <label className="min-w-[260px]">
                  <div className="text-[9px] uppercase tracking-[0.12em] text-slate-500">Support surface</div>
                  <select
                    value={meaningNetworkSupportSurface}
                    onChange={(event) =>
                      setMeaningNetworkSupportSurface(
                        event.target.value as
                          | "none"
                          | "continuity"
                          | "appearances"
                          | "semantic"
                          | "nodes"
                          | "edges"
                          | "review",
                      )
                    }
                    className="mt-1 w-full rounded border border-slate-700 bg-[#101010] px-2 py-1.5 text-[11px] text-slate-100 outline-none focus:border-teal-600"
                    data-vaa1-meaning-network-support-surface-select="true"
                  >
                    <option value="none">Graph only</option>
                    <option value="continuity">Continuity lane ({continuityLaneRows.length})</option>
                    <option value="appearances">Narrative Agent appearances ({narrativeAgentAppearanceRows.length})</option>
                    <option value="semantic">Narrative Agent semantic readiness ({narrativeAgentSemanticReadinessRows.length})</option>
                    <option value="nodes">Node markers ({reviewableMeaningNetworkNodes.length})</option>
                    <option value="edges">Edge markers ({reviewableMeaningNetworkEdges.length})</option>
                    <option value="review">Review work queue</option>
                  </select>
                </label>
              </div>
              <div
                className={
                  ["continuity", "appearances", "semantic"].includes(meaningNetworkSupportSurface)
                    ? "mt-2 grid gap-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
                    : "hidden"
                }
                data-vaa1-meaning-network-continuity-review-skeleton="true"
              >
                <section
                  className={
                    meaningNetworkSupportSurface === "continuity"
                      ? "rounded border border-slate-800 bg-[#101010] p-2 xl:col-span-2"
                      : "hidden"
                  }
                  data-vaa1-meaning-network-continuity-lane="true"
                >
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
                        Continuity lane
                      </div>
                      <div className="text-xs font-semibold text-slate-100">
                        Candidate / conflict / confirmed edges
                      </div>
                    </div>
                    <div className="rounded border border-teal-900/60 bg-[#080b0b] px-2 py-1 text-[9px] text-teal-100">
                      {continuityLaneRows.length} edges
                    </div>
                  </div>
                  <div className="max-h-56 space-y-1 overflow-auto">
                    {continuityLaneRows.length === 0 ? (
                      <div className="rounded border border-dashed border-slate-800 px-2 py-3 text-[10px] text-slate-500">
                        Continuity candidates will appear here as graph edges, not as BBox relabels.
                      </div>
                    ) : (
                      continuityLaneRows.map((row) => (
                        <div
                          key={row.edge.edge_id}
                          className="rounded border border-slate-800 bg-[#141414] px-2 py-1.5"
                          data-vaa1-meaning-network-continuity-edge-row={row.state}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              className="min-w-0 text-left"
                              onClick={() => {
                                setMeaningNetworkSheet({ kind: "edge", edge: row.edge });
                                navigateToMeaningNetworkEvidence(row.edge);
                              }}
                            >
                              <div className="truncate text-[11px] text-slate-100">
                                {row.sourceLabel} {"->"} {row.targetLabel}
                              </div>
                              <div className="truncate text-[9px] text-slate-500">
                                {row.edge.edge_type} / {row.timeLabel}
                              </div>
                            </button>
                            <div className="shrink-0 rounded border border-white/10 bg-[#080b0b] px-1.5 py-0.5 text-[9px] text-cyan-100">
                              {row.state.replaceAll("_", " ")}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>

                <section
                  className={
                    meaningNetworkSupportSurface === "appearances"
                      ? "rounded border border-slate-800 bg-[#101010] p-2 xl:col-span-2"
                      : "hidden"
                  }
                  data-vaa1-narrative-agent-appearance-table="true"
                >
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
                        Narrative Agent appearances
                      </div>
                      <div className="text-xs font-semibold text-slate-100">
                        Confirmed, candidate, and conflict rows
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={openNarrativeAgentPaths}
                      className="rounded border border-slate-700 bg-[#080b0b] px-2 py-1 text-[9px] text-slate-200 hover:border-teal-700 hover:text-teal-100"
                      data-vaa1-narrative-agent-appearance-open-home="true"
                    >
                      Open agent home
                    </button>
                  </div>
                  <div className="max-h-56 space-y-1 overflow-auto">
                    {narrativeAgentAppearanceRows.length === 0 ? (
                      <div className="rounded border border-dashed border-slate-800 px-2 py-3 text-[10px] text-slate-500">
                        Agent appearances will appear when source-linked Narrative Agent nodes exist.
                      </div>
                    ) : (
                      narrativeAgentAppearanceRows.map((row) => (
                        <div
                          key={row.key}
                          className="rounded border border-slate-800 bg-[#141414] px-2 py-1.5"
                          data-vaa1-narrative-agent-appearance-row={row.state}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              className="min-w-0 text-left"
                              onClick={() => navigateToMeaningNetworkEvidence(row.node)}
                            >
                              <div className="truncate text-[11px] text-slate-100">{row.label}</div>
                              <div className="truncate text-[9px] text-slate-500">
                                {row.sourceEventId} / {row.timeLabel} / {row.authority}
                              </div>
                            </button>
                            <div className="shrink-0 rounded border border-white/10 bg-[#080b0b] px-1.5 py-0.5 text-[9px] text-amber-100">
                              {row.state}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>

                <section
                  className={
                    meaningNetworkSupportSurface === "semantic"
                      ? "rounded border border-slate-800 bg-[#101010] p-2 xl:col-span-2"
                      : "hidden"
                  }
                  data-vaa1-narrative-agent-semantic-readiness="true"
                >
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
                        Narrative Agent semantic readiness
                      </div>
                      <div className="text-xs font-semibold text-slate-100">
                        Scene presence, visual pattern samples, and audio pattern samples
                      </div>
                      <div
                        className="mt-0.5 text-[9px] text-slate-500"
                        data-vaa1-narrative-agent-balanced-vocal-affect-registry="true"
                      >
                        Balanced vocal-affect registry: positive, negative, regulating, and ambivalent cues are equal candidates.
                      </div>
                      <div
                        className="mt-0.5 text-[9px] text-slate-500"
                        data-vaa1-narrative-agent-master-time-contract="true"
                      >
                        Master time: visual expression, vocal expression, transcript interpretation, and scene presence use the same source-video clock.
                      </div>
                    </div>
                    <div className="rounded border border-cyan-900/60 bg-[#080b0b] px-2 py-1 text-[9px] text-cyan-100">
                      {narrativeAgentSemanticReadinessRows.length} rows
                    </div>
                  </div>
                  <div className="max-h-64 space-y-1 overflow-auto">
                    {narrativeAgentSemanticReadinessRows.length === 0 ? (
                      <div className="rounded border border-dashed border-slate-800 px-2 py-3 text-[10px] text-slate-500">
                        Semantic readiness appears when Narrative Agent appearances have source evidence. Visual and audio pattern samples remain pending until source anchors exist.
                      </div>
                    ) : (
                      narrativeAgentSemanticReadinessRows.map((row) => (
                        <div
                          key={row.key}
                          className="rounded border border-slate-800 bg-[#141414] px-2 py-1.5"
                          data-vaa1-narrative-agent-semantic-readiness-row={row.state}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <button
                              type="button"
                              className="min-w-0 text-left"
                              onClick={() => navigateToMeaningNetworkEvidence(row.node)}
                            >
                              <div className="truncate text-[11px] text-slate-100">{row.label}</div>
                              <div
                                className="mt-0.5 text-[10px] leading-snug text-slate-400"
                                data-vaa1-narrative-agent-scene-presence-prose="true"
                              >
                                {row.scenePresenceProse}
                              </div>
                            </button>
                            <div className="shrink-0 rounded border border-white/10 bg-[#080b0b] px-1.5 py-0.5 text-[9px] text-emerald-100">
                              {row.state}
                            </div>
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1">
                            <span
                              className="rounded border border-cyan-900/70 bg-[#061011] px-1.5 py-0.5 text-[9px] text-cyan-100"
                              data-vaa1-narrative-agent-master-time-label="true"
                            >
                              master time {row.masterTimeLabel}
                            </span>
                            {row.semanticFamilies.map((family) => (
                              <span
                                key={`${row.key}:family:${family}`}
                                className="rounded border border-slate-700 bg-[#080b0b] px-1.5 py-0.5 text-[9px] text-slate-300"
                              >
                                {family}
                              </span>
                            ))}
                          </div>
                          <div className="mt-1 grid gap-1 md:grid-cols-3">
                            <div
                              className="rounded border border-slate-800 bg-[#0b0b0b] px-2 py-1 text-[9px] text-slate-400"
                              data-vaa1-narrative-agent-visual-pattern-samples="true"
                            >
                              <span className="text-slate-500">visual pattern samples: </span>
                              {row.visualPatternSamples.length > 0
                                ? row.visualPatternSamples.join(" / ")
                                : "pending source crop or visual anchor"}
                            </div>
                            <div
                              className="rounded border border-slate-800 bg-[#0b0b0b] px-2 py-1 text-[9px] text-slate-400"
                              data-vaa1-narrative-agent-audio-pattern-samples="true"
                            >
                              <span className="text-slate-500">audio pattern samples: </span>
                              {row.audioPatternSamples.length > 0
                                ? row.audioPatternSamples.join(" / ")
                                : "pending voice, transcript, or prosody anchor"}
                            </div>
                            <div
                              className="rounded border border-slate-800 bg-[#0b0b0b] px-2 py-1 text-[9px] text-slate-400"
                              data-vaa1-narrative-agent-transcript-interpretation-samples="true"
                            >
                              <span className="text-slate-500">transcript interpretation: </span>
                              {row.transcriptInterpretationSamples.length > 0
                                ? row.transcriptInterpretationSamples.join(" / ")
                                : "pending transcript, SFL, or dependency anchor"}
                            </div>
                          </div>
                          <div className="mt-1 text-[9px] leading-snug text-cyan-100/80">
                            {row.proliferationUse}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </div>
              <div
                className={
                  ["nodes", "edges"].includes(meaningNetworkSupportSurface)
                    ? "mt-2 grid gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
                    : "hidden"
                }
              >
                <div
                  className={
                    meaningNetworkSupportSurface === "nodes"
                      ? "min-h-0 rounded border border-slate-800 bg-[#101010] md:col-span-2"
                      : "hidden"
                  }
                >
                  <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-2 py-1.5">
                    <div className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
                      Node markers
                    </div>
                    <div className="text-[9px] text-teal-200">
                      {reviewableMeaningNetworkNodes.length} navigable
                    </div>
                  </div>
                  <div className="max-h-56 space-y-1 overflow-auto p-1.5" data-vaa1-meaning-network-node-list-scroll="true">
                    {reviewableMeaningNetworkNodes.map((node) => {
                      const confirmed = confirmedMeaningNetworkMarkers[node.node_id];
                      const label = renamedMeaningNetworkMarkers[node.node_id] || node.label;
                      return (
                        <div
                          key={node.node_id}
                          className="rounded border border-slate-800 bg-[#141414] px-2 py-1.5"
                          data-vaa1-meaning-network-node-marker="true"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => navigateToMeaningNetworkEvidence(node)}
                              className="min-w-0 text-left"
                              title="Jump to source video evidence"
                            >
                              <div className="truncate text-[10px] text-slate-100">{label}</div>
                              <div className="mt-0.5 text-[9px] text-slate-500">
                                {meaningNetworkNodeKindLabel(node.node_type)} / {meaningNetworkMaturityLabel(node)}
                                {" "}{meaningNetworkSourceTimeLabel(node.evidence_refs)}
                              </div>
                            </button>
                            <div className="flex shrink-0 gap-1">
                              <button
                                type="button"
                                onClick={() => quickConfirmMeaningNetworkNode(node)}
                                className={`rounded border px-1.5 py-0.5 text-[9px] ${
                                  confirmed
                                    ? "border-emerald-700/60 bg-emerald-950/30 text-emerald-100"
                                    : "border-slate-700 bg-[#101010] text-slate-300 hover:border-emerald-700 hover:text-emerald-100"
                                }`}
                                data-vaa1-meaning-network-quick-confirm="true"
                              >
                                {confirmed ? "confirmed" : "confirm"}
                              </button>
                              <button
                                type="button"
                                onClick={() => copyMeaningNetworkNode(node)}
                                className="rounded border border-slate-700 bg-[#101010] px-1.5 py-0.5 text-[9px] text-slate-300 hover:border-teal-700 hover:text-teal-100"
                                data-vaa1-meaning-network-copy-anchor="true"
                              >
                                copy
                              </button>
                              <button
                                type="button"
                                onClick={() => renameMeaningNetworkNode(node)}
                                className="rounded border border-slate-700 bg-[#101010] px-1.5 py-0.5 text-[9px] text-slate-300 hover:border-teal-700 hover:text-teal-100"
                                data-vaa1-meaning-network-update-marker="true"
                              >
                                rename
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    {!reviewableMeaningNetworkNodes.length && (
                      <div className="px-2 py-2 text-[10px] text-slate-500">
                        Meaning Network nodes will appear after scene/person/transcript evidence is available.
                      </div>
                    )}
                  </div>
                </div>
                <div
                  className={
                    meaningNetworkSupportSurface === "edges"
                      ? "min-h-0 rounded border border-slate-800 bg-[#101010] md:col-span-2"
                      : "hidden"
                  }
                >
                  <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-2 py-1.5">
                    <div className="text-[9px] uppercase tracking-[0.12em] text-slate-500">
                      Edge markers
                    </div>
                    <div className="text-[9px] text-teal-200">
                      {reviewableMeaningNetworkEdges.length} source linked
                    </div>
                  </div>
                  <div className="max-h-56 space-y-1 overflow-auto p-1.5" data-vaa1-meaning-network-edge-list-scroll="true">
                    {reviewableMeaningNetworkEdges.map((edge) => (
                      <button
                        key={edge.edge_id}
                        type="button"
                        onClick={() => navigateToMeaningNetworkEvidence(edge)}
                        className="block w-full rounded border border-slate-800 bg-[#141414] px-2 py-1.5 text-left hover:border-teal-800/60"
                        data-vaa1-meaning-network-edge-marker="true"
                        title="Jump to source evidence for this edge"
                      >
                        <div className="truncate text-[10px] text-slate-100">
                          {edge.edge_type.replaceAll("_", " ")}
                        </div>
                        <div className="mt-0.5 text-[9px] text-slate-500">
                          {meaningNetworkMaturityLabel(edge)} / weight {Number(edge.weight || 0).toFixed(2)}
                          {" "}{meaningNetworkSourceTimeLabel(edge.evidence_refs)}
                        </div>
                      </button>
                    ))}
                    {!reviewableMeaningNetworkEdges.length && (
                      <div className="px-2 py-2 text-[10px] text-slate-500">
                        Edge markers will appear when source-linked co-presence or continuity relations exist.
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <div
                className="sticky bottom-0 z-10 mt-2 flex flex-wrap gap-1 border-t border-slate-900 bg-[#080b0b]/95 pt-2 text-[9px] text-slate-500"
                data-vaa1-meaning-network-sticky-action-rail="true"
              >
                {(meaningNetworkUiContract.required_affordances || [])
                  .filter((item: unknown) =>
                    ["add_node", "add_edge", "quick_confirm", "copy_anchor", "paste_anchor", "rename_node", "jump_to_video_time", "open_traceback_drawer"].includes(String(item)),
                  )
                  .slice(0, 8)
                  .map((item: unknown) => {
                    const action = String(item);
                    const pasteDisabled = action === "paste_anchor" && !copiedMeaningNetworkNode && !copiedMeaningNetworkEdge;
                    return (
                    <button
                      key={`meaning-network-affordance:${action}`}
                      type="button"
                      onClick={() => runMeaningNetworkSupportAction(action)}
                      disabled={pasteDisabled}
                      className="rounded border border-slate-800 bg-[#101010] px-1.5 py-0.5 text-slate-400 hover:border-cyan-700 hover:text-cyan-100 disabled:cursor-not-allowed disabled:opacity-40"
                      data-vaa1-meaning-network-support-action={action}
                    >
                      {action.replaceAll("_", " ")}
                    </button>
                    );
                  })}
              </div>
            </section>

            <section
              className={
                meaningNetworkSupportSurface === "review"
                  ? "rounded border border-cyan-900/40 bg-cyan-950/10 px-3 py-2"
                  : "hidden"
              }
              data-vaa1-meaning-plot-work-queue-selector="true"
            >
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-cyan-200">
                    Review work queue
                  </div>
                  <div className="mt-0.5 max-w-3xl text-[10px] leading-relaxed text-slate-400">
                    Choose one review surface at a time. Dense lists stay collapsed until the analyst asks for them.
                  </div>
                </div>
                <label className="min-w-[220px]">
                  <div className="text-[9px] uppercase tracking-[0.12em] text-slate-500">Open queue</div>
                  <select
                    value={meaningPlotWorkQueue}
                    onChange={(event) =>
                      setMeaningPlotWorkQueue(event.target.value as "overview" | "plot" | "characters")
                    }
                    className="mt-1 w-full rounded border border-slate-700 bg-[#101010] px-2 py-1.5 text-[11px] text-slate-100 outline-none focus:border-cyan-600"
                  >
                    <option value="overview">Overview only</option>
                    <option value="plot">Plot review queue ({activeNarrativeLensReadings.length || plotInstructions.length})</option>
                    <option value="characters">Character paths ({characterPathReadings.length || characterSceneGovernanceRows.length})</option>
                  </select>
                </label>
              </div>
              {meaningPlotWorkQueue === "overview" ? (
                <div className="mt-2 grid gap-2 md:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => openMeaningPlotWorkQueue("plot", plotPathRef)}
                    className="rounded border border-slate-800 bg-[#101010] px-2 py-2 text-left hover:border-cyan-700/60"
                  >
                    <div className="text-[10px] font-medium text-slate-100">Plot review queue</div>
                    <div className="mt-0.5 text-[10px] text-slate-500">
                      {activeNarrativeLensReadings.length || plotInstructions.length} source-linked readings and plot candidates.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => openMeaningPlotWorkQueue("characters", sceneAgentBrowserRef, "scene_agents")}
                    className="rounded border border-slate-800 bg-[#101010] px-2 py-2 text-left hover:border-cyan-700/60"
                  >
                    <div className="text-[10px] font-medium text-slate-100">Character paths</div>
                    <div className="mt-0.5 text-[10px] text-slate-500">
                      {characterPathReadings.length || characterSceneGovernanceRows.length} agent path, scene, archetype, and ranking surfaces.
                    </div>
                  </button>
                </div>
              ) : null}
            </section>

            <div
              className={
                meaningPlotWorkQueue === "overview"
                  ? "hidden"
                  : "grid min-h-0 flex-1 grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] gap-3 overflow-hidden"
              }
            >
            <section
              ref={plotPathRef}
              className={
                meaningPlotWorkQueue === "plot"
                  ? "scroll-mt-2 flex min-h-0 flex-col rounded border border-white/8 bg-[#121212]"
                  : "hidden"
              }
              data-vaa1-meaning-plot-review-queue="true"
            >
              <div className="border-b border-white/8 px-3 py-2">
                <div className="text-[11px] uppercase tracking-[0.16em] text-slate-400">
                  Plot Review Queue
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  Click a claim to inspect source evidence; use the lens as a question, not a conclusion.
                </div>
              </div>
              <div className="min-h-0 flex-1 space-y-2 overflow-auto p-2">
                {activeNarrativeLensReadings.length > 0 && (
                  <div className="space-y-1.5 rounded border border-cyan-900/40 bg-cyan-950/10 p-1.5">
                    <div className="px-1 text-[10px] uppercase tracking-[0.14em] text-cyan-200">
                      Interpretive Lens Readings
                    </div>
                    {activeNarrativeLensReadings.slice(0, INTERPRETIVE_READING_UI_CONFIG.maxPlotReadingsPerLens).map((reading) => (
                      <InterpretiveReadingItem
                        key={reading.reading_id || `${reading.lens_id}:${readingStartSeconds(reading)}`}
                        reading={reading}
                        onNavigate={navigateToReading}
                      />
                    ))}
                  </div>
                )}
                {plotInstructions.length ? (
                  plotInstructions.map((instruction) => (
                    <InstructionItem
                      key={instruction.instruction_id}
                      instruction={instruction}
                      activeLens={activeLens}
                      showLens
                      onNavigate={navigateToInstruction}
                    />
                  ))
                ) : (
                  <div className="px-2 py-3 text-[12px] text-slate-500">
                    No plot-path candidates yet.
                  </div>
                )}
              </div>
            </section>

            <section
              className={
                meaningPlotWorkQueue === "characters"
                  ? "flex min-h-0 flex-col rounded border border-white/8 bg-[#121212]"
                  : "hidden"
              }
            >
              <div className="border-b border-white/8 px-3 py-2">
                <div className="text-[11px] uppercase tracking-[0.16em] text-slate-400">
                  Character Paths
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  Operational triage for scene presence, relation cues, and archetype readings.
                </div>
                <label className="mt-2 block max-w-xs">
                  <div className="text-[9px] uppercase tracking-[0.12em] text-slate-500">Character tool</div>
                  <select
                    value={meaningPlotCharacterTool}
                    onChange={(event) =>
                      setMeaningPlotCharacterTool(
                        event.target.value as "scene_agents" | "characters_by_scene" | "dramatic_archetypes" | "participant_ranking",
                      )
                    }
                    className="mt-1 w-full rounded border border-slate-700 bg-[#101010] px-2 py-1.5 text-[11px] text-slate-100 outline-none focus:border-cyan-600"
                  >
                    <option value="scene_agents">Scene agent browser</option>
                    <option value="characters_by_scene">Characters by scene</option>
                    <option value="dramatic_archetypes">Dramatic archetypes</option>
                    <option value="participant_ranking">Participant ranking</option>
                  </select>
                </label>
                <div
                  className="mt-2 flex flex-wrap gap-1"
                  data-vaa1-meaning-plot-section-jumps="true"
                >
                  <button
                    type="button"
                    onClick={() => openMeaningPlotWorkQueue("characters", sceneAgentBrowserRef, "scene_agents")}
                    className="rounded border border-slate-700 bg-[#101010] px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-cyan-800/60 hover:text-cyan-100"
                  >
                    Scene agents
                  </button>
                  <button
                    type="button"
                    onClick={() => openMeaningPlotWorkQueue("characters", characterSceneListRef, "characters_by_scene")}
                    className="rounded border border-slate-700 bg-[#101010] px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-cyan-800/60 hover:text-cyan-100"
                  >
                    Characters by scene
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      openMeaningPlotWorkQueue("characters", dramaticArchetypeReadingsRef, "dramatic_archetypes");
                      scrollCharacterPathSection(dramaticArchetypeReadingsRef);
                    }}
                    className="rounded border border-cyan-700/60 bg-cyan-950/20 px-1.5 py-0.5 text-[10px] text-cyan-100 hover:bg-cyan-950/35"
                  >
                    Dramatic archetypes
                  </button>
                  <button
                    type="button"
                    onClick={() => openMeaningPlotWorkQueue("characters", participantRankingRef, "participant_ranking")}
                    className="rounded border border-slate-700 bg-[#101010] px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-cyan-800/60 hover:text-cyan-100"
                  >
                    Participant ranking
                  </button>
                  <button
                    type="button"
                    onClick={openNarrativeAgentPaths}
                    className="rounded border border-cyan-700/60 bg-[#101010] px-1.5 py-0.5 text-[10px] text-cyan-100 hover:bg-cyan-950/25"
                  >
                    Narrative Agent paths
                  </button>
                </div>
                <div className="mt-2 rounded border border-cyan-900/40 bg-cyan-950/10 px-2 py-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-cyan-200">
                        Master Schema Scene Governance
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500">
                        Scene counts are layer-specific; Meaning / Plot uses governed layers, not an independent scene truth.
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {sceneConstellationGovernance.layers.slice(0, 4).map((layer) => (
                        <span
                          key={layer.layer_id || layer.label}
                          className="rounded border border-slate-700 bg-[#101010] px-1.5 py-0.5 text-[9px] text-slate-300"
                          title={`${layer.authority || "authority pending"} / ${layer.source || "source pending"}`}
                        >
                          {layer.label || layer.layer_id}: {layer.count ?? 0}
                        </span>
                      ))}
                    </div>
                  </div>
                  {sceneConstellationGovernance.attendeeRule ? (
                    <div className="mt-1 text-[10px] leading-relaxed text-slate-400">
                      {sceneConstellationGovernance.attendeeRule}
                    </div>
                  ) : (
                    <div className="mt-1 text-[10px] leading-relaxed text-slate-400">
                      Narrative-agent attendance, entry, exit, speech, expression, and sample-profile persistence are treated as scene-boundary evidence under Master Schema governance.
                    </div>
                  )}
                </div>
                {characterPathReadings.length > 0 && (
                  <div
                    className="mt-2 rounded border border-cyan-900/40 bg-cyan-950/10 px-2 py-2"
                    data-vaa1-character-path-reading-artifact="true"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-cyan-200">
                          Narrative Agent Character Paths
                        </div>
                        <div className="mt-0.5 text-[10px] leading-relaxed text-slate-500">
                          Agent-centered continuity, scenes, evidence, and dramatic readings. Each chip jumps to its source anchor.
                        </div>
                      </div>
                      <div className="text-[10px] text-cyan-200">
                        {characterPathReadings.length} readings / {scenePresenceReadings.length} scene-presence
                      </div>
                    </div>
                    {scenePresenceReadings.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {scenePresenceReadings.slice(0, INTERPRETIVE_READING_UI_CONFIG.maxScenePresenceChips).map((reading) => (
                          <button
                            key={reading.reading_id || `scene-presence:${readingStartSeconds(reading)}`}
                            type="button"
                            onClick={() => navigateToReading(reading)}
                            className="rounded border border-emerald-700/50 bg-[#101010] px-1.5 py-0.5 text-[9px] text-emerald-100 hover:bg-emerald-950/30"
                            title={reading.claim_prose || "Jump to scene-presence reading"}
                          >
                            {reading.narrative_agent?.current_label || "Agent"} {formatTime(readingStartSeconds(reading))}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="mt-2 max-h-40 space-y-1.5 overflow-auto pr-1">
                      {characterPathReadingsByAgent.slice(0, INTERPRETIVE_READING_UI_CONFIG.maxAgentReadingGroups).map(([agentLabel, readings]) => (
                        <div
                          key={`character-path-artifact:${agentLabel}`}
                          className="rounded border border-slate-800 bg-[#101010] px-2 py-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0 truncate text-[10px] text-slate-100">
                              {agentLabel}
                            </div>
                            <div className="text-[9px] text-slate-500">
                                  {readings.length} surfaced readings
                            </div>
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {readings.slice(0, 5).map((reading) => (
                              <button
                                key={reading.reading_id || `${agentLabel}:${reading.reading_type}`}
                                type="button"
                                onClick={() => navigateToReading(reading)}
                                className="rounded border border-slate-700 bg-[#121212] px-1.5 py-0.5 text-[9px] text-slate-300 hover:border-cyan-700/60 hover:text-cyan-100"
                                title={reading.maturity_gate?.reason || "Open source-linked character-path reading"}
                              >
                                {(reading.reading_type || "path").replaceAll("_", " ")} / {readingMaturityLabel(reading)}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {sceneSegments.length > 0 && (
                  <div
                    ref={sceneAgentBrowserRef}
                    className={
                      meaningPlotCharacterTool === "scene_agents"
                        ? "scroll-mt-2 mt-2 rounded border border-slate-800 bg-[#101010] px-2 py-2"
                        : "hidden"
                    }
                    data-vaa1-meaning-plot-scene-agent-browser="true"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-cyan-200">
                          Scene Agent Browser
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-500">
                          Browse Narrative Agent Profiles by scene, lines, expressions, and source links.
                          {sceneSegmentsAreDerived
                            ? " Derived from evidence windows until formal scene segments arrive."
                            : ` Source: ${sceneSegmentSourceLabel}.`}
                        </div>
                      </div>
                      {activeScene && (
                        <button
                          type="button"
                          onClick={() => openVideoAtTime(selectedVideoId, activeScene.start)}
                          className="rounded border border-cyan-700/50 px-2 py-1 text-[10px] text-cyan-100 hover:bg-cyan-950/30"
                        >
                          Jump {formatTime(activeScene.start)}
                        </button>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {sceneSegments.map((scene, index) => (
                        <button
                          key={`meaning-scene-${scene.scene_index ?? index}`}
                          type="button"
                          onClick={() => setActiveSceneIndex(index)}
                          className={`rounded border px-1.5 py-0.5 text-[10px] ${
                            activeSceneIndex === index
                              ? "border-cyan-600/60 bg-cyan-950/35 text-cyan-100"
                              : "border-slate-700 bg-[#121212] text-slate-400 hover:bg-white/5"
                          }`}
                        >
                          S{scene.scene_index ?? index + 1}
                        </button>
                      ))}
                    </div>
                    {activeScene && (
                      <div className="mt-2 max-h-52 space-y-1.5 overflow-auto pr-1">
                        {sceneAgentRows.length > 0 ? sceneAgentRows.map((row) => (
                          <div
                            key={`${activeSceneKey}:${row.profileKey}`}
                            className="rounded border border-slate-800 bg-[#121212] px-2 py-1.5"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-[10px] text-slate-100">
                                  {formatNarrativeAgentProfileBrief(row.profile)}
                                </div>
                                <div className="mt-0.5 text-[9px] text-slate-500">
                                  {row.status} / manual {row.manualAnnotations.length} / audio {row.audioProsody.length} / samples {row.sourceSamples.length} / cues {row.sceneInstructions.length} / lines {row.lines.length} / expressions {row.expressions.length}
                                </div>
                              </div>
                              {row.status === "not surfaced" ? (
                                <button
                                  type="button"
                                  onClick={() => addProfileToScene(row.profileKey)}
                                  className="rounded border border-cyan-700/60 px-1.5 py-0.5 text-[9px] text-cyan-100 hover:bg-cyan-950/30"
                                >
                                  Add to scene
                                </button>
                              ) : row.status === "staged" ? (
                                <button
                                  type="button"
                                  onClick={() => removeProfileFromScene(row.profileKey)}
                                  className="rounded border border-rose-700/60 px-1.5 py-0.5 text-[9px] text-rose-100 hover:bg-rose-950/30"
                                >
                                  Remove staged
                                </button>
                              ) : null}
                            </div>
                            {row.lines.length > 0 && (
                              <div className="mt-1 space-y-1">
                                {row.lines.slice(0, 2).map((line, lineIndex) => (
                                  <button
                                    key={`${activeSceneKey}:${row.profileKey}:line:${line.start}:${lineIndex}`}
                                    type="button"
                                    onClick={() => openVideoAtTime(selectedVideoId, line.start)}
                                    className="block w-full truncate rounded border border-slate-800 px-1.5 py-0.5 text-left text-[9px] text-slate-300 hover:border-cyan-800/60"
                                  >
                                    {formatTime(line.start)} {line.speaker}: {line.text}
                                  </button>
                                ))}
                              </div>
                            )}
                            {row.manualAnnotations.length > 0 && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {row.manualAnnotations.slice(0, 4).map((annotation, annotationIndex) => (
                                  <button
                                    key={`${activeSceneKey}:${row.profileKey}:manual:${annotation.id || manualAnnotationStart(annotation)}:${annotationIndex}`}
                                    type="button"
                                    onClick={() => openVideoAtTime(selectedVideoId, manualAnnotationStart(annotation))}
                                    className="rounded border border-emerald-700/50 px-1.5 py-0.5 text-[9px] text-emerald-100 hover:bg-emerald-950/25"
                                    title="Jump to manual subject indication"
                                  >
                                    manual {formatTime(manualAnnotationStart(annotation))}
                                  </button>
                                ))}
                              </div>
                            )}
                            {(row.audioProsody.length > 0 || row.sourceSamples.length > 0) && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {row.audioProsody.slice(0, 3).map((cue) => (
                                  <button
                                    key={`${row.profileKey}:prosody:${cue.cue_id || cue.start}`}
                                    type="button"
                                    onClick={() => openVideoAtTime(selectedVideoId, Number(cue.start || 0))}
                                    className="rounded border border-sky-700/50 px-1.5 py-0.5 text-[9px] text-sky-100 hover:bg-sky-950/25"
                                    title="Jump to linked audio prosody cue"
                                  >
                                    prosody {formatTime(Number(cue.start || 0))}
                                  </button>
                                ))}
                                {row.sourceSamples.slice(0, 3).map((sample) => (
                                  <button
                                    key={`${row.profileKey}:sample:${sample.sample_id || sample.time_start}`}
                                    type="button"
                                    onClick={() => openVideoAtTime(selectedVideoId, Number(sample.time_start || 0))}
                                    className="rounded border border-amber-700/50 px-1.5 py-0.5 text-[9px] text-amber-100 hover:bg-amber-950/25"
                                    title="Jump to linked source sample"
                                  >
                                    {String(sample.sample_type || "sample").replaceAll("_", "+")} {formatTime(Number(sample.time_start || 0))}
                                  </button>
                                ))}
                              </div>
                            )}
                            {(row.expressions.length > 0 || row.persistenceSignals.length > 0) && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {row.expressions.map((expression) => (
                                  <button
                                    key={`${row.profileKey}:expression:${expression.timestamp}:${expressionLabel(expression)}`}
                                    type="button"
                                    onClick={() => openVideoAtTime(selectedVideoId, expression.timestamp)}
                                    className="rounded border border-fuchsia-700/50 px-1.5 py-0.5 text-[9px] text-fuchsia-100 hover:bg-fuchsia-950/25"
                                  >
                                    {expressionLabel(expression)} {formatTime(expression.timestamp)}
                                  </button>
                                ))}
                                {row.persistenceSignals.map((signal) => (
                                  <button
                                    key={`${row.profileKey}:persistence:${signal.instruction_id}`}
                                    type="button"
                                    onClick={() => navigateToInstruction(signal)}
                                    className="rounded border border-violet-700/50 px-1.5 py-0.5 text-[9px] text-violet-100 hover:bg-violet-950/25"
                                  >
                                    agent persistence {supportLabel(signal)}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )) : (
                          <div className="text-[10px] text-slate-500">
                            No Narrative Agent Profiles available for scene browsing yet.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
                {characterSceneGovernanceRows.length > 0 && (
                  <div
                    ref={characterSceneListRef}
                    className={
                      meaningPlotCharacterTool === "characters_by_scene"
                        ? "scroll-mt-2 mt-2 rounded border border-slate-800 bg-[#101010] px-2 py-2"
                        : "hidden"
                    }
                    data-vaa1-meaning-plot-character-scene-list="true"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-cyan-200">
                          Characters By Scene
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-500">
                          Governance list: open one character to inspect only their surfaced or staged scenes.
                        </div>
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {characterSceneGovernanceRows.length} characters
                        {sceneSegmentsAreDerived ? " / derived scenes" : ""}
                      </div>
                    </div>
                    <div className="mt-2 max-h-64 space-y-1.5 overflow-auto pr-1">
                      {characterSceneGovernanceRows.map(({ label, profile, profileKey, scenes }) => {
                        const open = Boolean(openCharacterSceneProfiles[profileKey]);
                        const visibleScenes = scenes.filter(
                          (scene) => scene.surfaced || scene.staged,
                        );
                        return (
                          <div
                            key={`character-scenes:${profileKey}`}
                            className="rounded border border-slate-800 bg-[#121212]"
                          >
                            <button
                              type="button"
                              onClick={() => toggleCharacterSceneProfile(profileKey)}
                              className="flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left hover:bg-white/5"
                            >
                              <span className="min-w-0 truncate text-[10px] text-slate-100">
                                {open ? "▾" : "▸"} {formatAgentGovernanceLabel({ label, profile, profileKey, scenes })}
                              </span>
                              <span className="shrink-0 text-[9px] text-slate-500">
                                {visibleScenes.length} scenes
                              </span>
                            </button>
                            <div className="flex flex-wrap gap-1 border-t border-slate-900/80 px-2 py-1.5">
                              {scenes.map((sceneRow) => {
                                const activated = sceneRow.surfaced || sceneRow.staged;
                                return (
                                  <button
                                    key={`${profileKey}:scene-switch:${sceneRow.sceneKey}`}
                                    type="button"
                                    onClick={() =>
                                      toggleProfileSceneActivation(sceneRow.sceneKey, profileKey)
                                    }
                                    className={`rounded border px-1.5 py-0.5 text-[9px] ${
                                      activated
                                        ? sceneRow.staged
                                          ? "border-cyan-500/70 bg-cyan-950/45 text-cyan-100"
                                          : "border-emerald-600/60 bg-emerald-950/30 text-emerald-100"
                                        : "border-slate-700 bg-[#101010] text-slate-500 hover:border-cyan-800/60 hover:text-cyan-100"
                                    }`}
                                    title={
                                      sceneRow.surfaced
                                        ? "Evidence already surfaces this character in the scene; click to add an analyst activation marker."
                                        : sceneRow.staged
                                          ? "Analyst activation marker is on; click to turn it off."
                                          : "Click to mark this character present in the scene."
                                    }
                                  >
                                    S{sceneRow.scene.scene_index ?? sceneRow.sceneIndex + 1}
                                  </button>
                                );
                              })}
                            </div>
                            {open && (
                              <div className="border-t border-slate-800 px-2 py-1.5">
                                {visibleScenes.length > 0 ? (
                                  <div className="space-y-1">
                                    {visibleScenes.map((sceneRow) => (
                                      <div
                                        key={`${profileKey}:scene-list:${sceneRow.sceneKey}`}
                                        className="rounded border border-slate-800 bg-[#101010] px-1.5 py-1"
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setActiveSceneIndex(sceneRow.sceneIndex);
                                              openVideoAtTime(selectedVideoId, sceneRow.scene.start);
                                            }}
                                            className="text-[9px] text-cyan-100 hover:underline"
                                          >
                                            Scene {sceneRow.scene.scene_index ?? sceneRow.sceneIndex + 1} / {formatTime(sceneRow.scene.start)}
                                          </button>
                                          <span className="text-[9px] text-slate-500">
                                            {sceneRow.staged ? "staged" : "surfaced"} / manual {sceneRow.manualAnnotations.length} / audio {sceneRow.audioProsody.length} / samples {sceneRow.sourceSamples.length} / cues {sceneRow.sceneInstructions.length} / lines {sceneRow.lines.length}
                                          </span>
                                        </div>
                                        {sceneRow.manualAnnotations[0] && (
                                          <button
                                            type="button"
                                            onClick={() => openVideoAtTime(selectedVideoId, manualAnnotationStart(sceneRow.manualAnnotations[0]))}
                                            className="mt-1 block w-full truncate text-left text-[9px] text-emerald-200 hover:text-emerald-100"
                                          >
                                            manual indication: {sceneRow.manualAnnotations[0].identity_affirmation || sceneRow.manualAnnotations[0].role_affirmation || sceneRow.manualAnnotations[0].label} / {formatTime(manualAnnotationStart(sceneRow.manualAnnotations[0]))}
                                          </button>
                                        )}
                                        {sceneRow.lines[0] && (
                                          <button
                                            type="button"
                                            onClick={() => openVideoAtTime(selectedVideoId, sceneRow.lines[0].start)}
                                            className="mt-1 block w-full truncate text-left text-[9px] text-slate-400 hover:text-cyan-100"
                                          >
                                            {sceneRow.lines[0].speaker}: {sceneRow.lines[0].text}
                                          </button>
                                        )}
                                        {sceneRow.audioProsody[0] && (
                                          <button
                                            type="button"
                                            onClick={() => openVideoAtTime(selectedVideoId, Number(sceneRow.audioProsody[0].start || 0))}
                                            className="mt-1 block w-full truncate text-left text-[9px] text-sky-200 hover:text-sky-100"
                                          >
                                            audio prosody: {sceneRow.audioProsody[0].emphasis?.label || sceneRow.audioProsody[0].pace?.label || "cue"} / {formatTime(Number(sceneRow.audioProsody[0].start || 0))}
                                          </button>
                                        )}
                                        {sceneRow.sourceSamples[0] && (
                                          <button
                                            type="button"
                                            onClick={() => openVideoAtTime(selectedVideoId, Number(sceneRow.sourceSamples[0].time_start || 0))}
                                            className="mt-1 block w-full truncate text-left text-[9px] text-amber-200 hover:text-amber-100"
                                          >
                                            source sample: {sceneRow.sourceSamples[0].label || sceneRow.sourceSamples[0].sample_type || "sample"} / {formatTime(Number(sceneRow.sourceSamples[0].time_start || 0))}
                                          </button>
                                        )}
                                        {sceneRow.persistenceSignals.length > 0 && (
                                          <div className="mt-1 text-[9px] text-violet-100">
                                            agent persistence signal available
                                          </div>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="text-[9px] text-slate-500">
                                    No surfaced or staged scenes yet. Use Add to scene in the Scene Agent Browser to stage this profile.
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
                <div
                  ref={dramaticArchetypeReadingsRef}
                  className={
                    meaningPlotCharacterTool === "dramatic_archetypes"
                      ? "scroll-mt-2 mt-2 rounded border border-slate-800 bg-[#101010] px-2 py-2"
                      : "hidden"
                  }
                  data-vaa1-meaning-plot-dramatic-archetypes="true"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-cyan-200">
                        Dramatic Archetype Readings
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500">
                        Cross-tradition interpretive lenses; not fixed Narrative Agent labels.
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {DRAMATIC_ARCHETYPE_LENSES.map((lens) => (
                        <button
                          key={lens.id}
                          type="button"
                          onClick={() => setActiveArchetypeLens(lens.id)}
                          className={`rounded border px-1.5 py-0.5 text-[10px] ${
                            activeArchetypeLens === lens.id
                              ? "border-cyan-600/60 bg-cyan-950/35 text-cyan-100"
                              : "border-slate-700 bg-[#121212] text-slate-400 hover:bg-white/5"
                          }`}
                        >
                          {lens.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="mt-2 rounded border border-cyan-900/40 bg-cyan-950/10 px-2 py-1.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-medium text-cyan-100">
                          {activeArchetype.tradition}: {activeArchetype.label}
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-500">
                          {activeArchetype.insight}
                        </div>
                      </div>
                      <div className="shrink-0 text-right text-[10px] text-cyan-200">
                        {activeArchetypeMatches.length} matching cue
                        {activeArchetypeMatches.length === 1 ? "" : "s"}
                        {strongestArchetypeParticipant
                          ? ` • strongest: ${strongestArchetypeParticipant[0]}`
                          : ""}
                      </div>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {activeArchetype.cues.map((cue) => (
                      <span
                        key={`${activeArchetypeLens}:${cue}`}
                        className="rounded border border-slate-700 bg-[#121212] px-1.5 py-0.5 text-[10px] text-slate-300"
                      >
                        {cue}
                      </span>
                    ))}
                  </div>
                  <div
                    className="mt-2 rounded border border-slate-800 bg-[#0b0f10] px-2 py-2"
                    data-vaa1-narrative-agent-lens-matrix="true"
                    data-vaa1-narrative-agent-agency-scale="macro-meso-micro"
                    data-vaa1-narrative-agent-pov-layers="agent-other-viewer"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-cyan-200">
                        Lens-specific agent interpretation
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {narrativeAgentLensMatrixSummary(activeArchetype)}
                      </div>
                    </div>
                    <div className="mt-2 grid gap-2 md:grid-cols-3">
                      <div>
                        <div className="text-[9px] uppercase tracking-[0.14em] text-slate-500">Agency scale</div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {activeArchetype.agencyScale.map((scale) => (
                            <span key={scale} className="rounded border border-cyan-900/60 bg-cyan-950/20 px-1.5 py-0.5 text-[9px] text-cyan-100">
                              {NARRATIVE_AGENT_AGENCY_SCALE_LABELS[scale]}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div>
                        <div className="text-[9px] uppercase tracking-[0.14em] text-slate-500">Evidence dimension</div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {activeArchetype.evidenceDimensions.map((dimension) => (
                            <span key={dimension} className="rounded border border-slate-700 bg-[#121212] px-1.5 py-0.5 text-[9px] text-slate-300">
                              {NARRATIVE_AGENT_EVIDENCE_DIMENSION_LABELS[dimension]}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div>
                        <div className="text-[9px] uppercase tracking-[0.14em] text-slate-500">Point of view</div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {activeArchetype.povLayers.map((pov) => (
                            <span key={pov} className="rounded border border-slate-700 bg-[#121212] px-1.5 py-0.5 text-[9px] text-slate-300">
                              {NARRATIVE_AGENT_POV_LAYER_LABELS[pov]}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div
                    className="mt-2 rounded border border-slate-800 bg-[#101010]/80 px-2 py-2"
                    data-vaa1-narrative-agent-character-annotation-toolkit="true"
                    data-vaa1-narrative-agent-negative-evidence="true"
                    data-vaa1-narrative-agent-confidence-provenance="true"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-cyan-200">
                        Character annotation toolkit
                      </div>
                      <select
                        className="min-w-[260px] rounded border border-slate-700 bg-[#070707] px-2 py-1 text-[10px] text-slate-200"
                        aria-label="Character annotation toolkit"
                        defaultValue={CHARACTER_ANNOTATION_TOOLKIT_OPTIONS[0]}
                      >
                        {CHARACTER_ANNOTATION_TOOLKIT_OPTIONS.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => openMeaningPlotWorkQueue("characters", characterSceneListRef, "characters_by_scene")}
                        className="rounded border border-cyan-700/60 bg-cyan-950/30 px-2 py-1 text-[10px] text-cyan-100 hover:bg-cyan-900/40"
                      >
                        Open scene evidence
                      </button>
                      <button
                        type="button"
                        onClick={() => openMeaningPlotWorkQueue("characters", participantRankingRef, "participant_ranking")}
                        className="rounded border border-slate-700 bg-[#121212] px-2 py-1 text-[10px] text-slate-300 hover:bg-white/5"
                      >
                        Open relation evidence
                      </button>
                    </div>
                    <div className="mt-1.5 text-[10px] text-slate-500">
                      Source-bound annotations keep source time, BBox/ROI, transcript, audio, matcher, and manual provenance attached.
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {NARRATIVE_AGENT_EVIDENCE_STATE_LABELS.map((state) => (
                        <span key={state} className="rounded border border-slate-800 bg-[#070707] px-1.5 py-0.5 text-[9px] text-slate-400">
                          {state}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div
                    className="mt-2 rounded border border-slate-800 bg-[#0b0f10] px-2 py-2"
                    data-vaa1-narrative-agent-dossier="true"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-cyan-200">
                        Agent dossiers
                      </div>
                      <div className="text-[10px] text-slate-500">
                        Identity, appearances, relations, lens roles, unanswered questions, samples, and provenance.
                      </div>
                    </div>
                    <div className="mt-2 grid gap-2 md:grid-cols-2">
                      {narrativeAgentDossiers.length ? (
                        narrativeAgentDossiers.map((row) => (
                          <div key={row.profileKey} className="rounded border border-slate-800 bg-[#121212] px-2 py-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="truncate text-[10px] font-medium text-slate-200">{row.label}</div>
                              <span className="rounded border border-cyan-900/60 bg-cyan-950/20 px-1.5 py-0.5 text-[9px] text-cyan-100">
                                {row.surfacedScenes} scenes
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap gap-1 text-[9px] text-slate-400">
                              <span>manual {row.manual}</span>
                              <span>transcript {row.transcript}</span>
                              <span>audio {row.audio}</span>
                              <span>samples {row.samples}</span>
                              <span>matcher/proximity {row.persistence}</span>
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="rounded border border-slate-800 bg-[#121212] px-2 py-1.5 text-[10px] text-slate-500">
                          No source-linked agent dossier rows are available yet.
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
              <div
                ref={participantRankingRef}
                className={
                  meaningPlotCharacterTool === "participant_ranking"
                    ? "scroll-mt-2 min-h-0 flex-1 space-y-3 overflow-auto p-2"
                    : "hidden"
                }
                data-vaa1-meaning-plot-participant-ranking="true"
              >
                {participantGroups.length ? (
                  participantGroups.map(([participant, items]) => {
                    const matchedProfiles = narrativeAgentProfiles.filter((profile) =>
                      profileMatchesParticipant(profile, participant),
                    );
                    const persistenceSignals = agentPersistenceInstructionsForParticipant(
                      instructions,
                      participant,
                    );
                    return (
                    <div key={participant} className="rounded border border-slate-800 bg-[#101010]/60">
                      <div className="border-b border-slate-800 px-2.5 py-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-[11px] text-slate-300">{participant}</div>
                          <div className="flex flex-wrap gap-1">
                            {participantTopArchetypes(items).map(({ lens, score }) => (
                              <span
                                key={`${participant}:${lens.id}`}
                                className={`rounded border px-1.5 py-0.5 text-[9px] ${
                                  lens.id === activeArchetypeLens
                                    ? "border-cyan-700/70 bg-cyan-950/30 text-cyan-100"
                                    : "border-slate-700 bg-[#121212] text-slate-400"
                                }`}
                                title={`Interpretive cue support ${score.toFixed(2)}`}
                              >
                                {lens.label}
                              </span>
                            ))}
                          </div>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                          <span>
                            {activeArchetype.label}:{" "}
                            {archetypeScore(items, activeArchetypeLens).toFixed(1)}
                          </span>
                          {matchedArchetypeCues(items, activeArchetypeLens).map((cue) => (
                            <span
                              key={`${participant}:${activeArchetypeLens}:${cue}`}
                              className="rounded border border-cyan-900/50 bg-cyan-950/15 px-1.5 py-0.5 text-cyan-100/80"
                            >
                              {cue}
                            </span>
                          ))}
                          {matchedArchetypeCues(items, activeArchetypeLens).length === 0 && (
                            <span>No direct cue for selected lens</span>
                          )}
                        </div>
                        {(matchedProfiles.length > 0 || persistenceSignals.length > 0) && (
                          <div className="mt-2 rounded border border-cyan-900/40 bg-cyan-950/10 px-2 py-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-cyan-200">
                                Narrative Agent Profile
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {matchedProfiles.length} profile{matchedProfiles.length === 1 ? "" : "s"}
                                {persistenceSignals.length
                                  ? ` / ${persistenceSignals.length} persistence signal${persistenceSignals.length === 1 ? "" : "s"}`
                                  : ""}
                              </div>
                            </div>
                            {matchedProfiles.slice(0, 2).map((profile, profileIndex) => (
                              <div
                                key={profile.profile_id || `${participant}:profile:${profileIndex}`}
                                className="mt-1 text-[10px] leading-relaxed text-slate-300"
                              >
                                <span className="text-cyan-100">
                                  {formatNarrativeAgentProfileBrief(profile)}
                                </span>
                                {profile.source_metadata?.role_description ? (
                                  <span className="text-slate-500">
                                    {" "}
                                    - {profile.source_metadata.role_description}
                                  </span>
                                ) : null}
                                {narrativeAgentProfileEvidenceChips(profile).length > 0 ? (
                                  <div className="mt-1 flex flex-wrap gap-1">
                                    {narrativeAgentProfileEvidenceChips(profile).map((chip) => (
                                      <span
                                        key={`${profile.profile_id || participant}:${chip}`}
                                        className="rounded border border-slate-700 bg-[#101010] px-1.5 py-0.5 text-[9px] text-slate-400"
                                      >
                                        {chip}
                                      </span>
                                    ))}
                                  </div>
                                ) : null}
                              </div>
                            ))}
                            {persistenceSignals.length > 0 ? (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {persistenceSignals.slice(0, 3).map((signal) => (
                                  <button
                                    key={signal.instruction_id}
                                    type="button"
                                    onClick={() => navigateToInstruction(signal)}
                                    className="rounded border border-violet-500/30 bg-violet-950/20 px-1.5 py-0.5 text-[9px] text-violet-100 hover:bg-violet-900/30"
                                    title="Jump to agent sample-profile persistence evidence"
                                  >
                                    agent persistence {supportLabel(signal)}
                                  </button>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        )}
                      </div>
                      <div className="space-y-1.5 p-1.5">
                        {items.length > 0 ? [...items]
                          .sort((left, right) => {
                            const rightMatch = archetypeMatches([right], activeArchetypeLens).length;
                            const leftMatch = archetypeMatches([left], activeArchetypeLens).length;
                            if (rightMatch !== leftMatch) return rightMatch - leftMatch;
                            return supportScore(right) - supportScore(left);
                          })
                          .map((instruction) => (
                            <InstructionItem
                              key={instruction.instruction_id}
                              instruction={instruction}
                              activeLens={activeLens}
                              showLens
                              onNavigate={navigateToInstruction}
                            />
                          )) : (
                          <div className="rounded border border-slate-800 bg-[#101010] px-2.5 py-2 text-[11px] text-slate-500">
                            Metadata-seeded Narrative Agent Profile. No detected character-path cues have surfaced yet.
                          </div>
                        )}
                      </div>
                    </div>
                    );
                  })
                ) : (
                  <div className="px-2 py-3 text-[12px] text-slate-500">
                    No character-path candidates yet.
                  </div>
                )}
              </div>
            </section>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
