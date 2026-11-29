"use client";

import { useSourceClockTicket } from "@/lib/use-source-clock-ticket";
import { publishSourceTime, subscribeSourceTime, isCurrentSourceClockNavigation, getActiveSourceClockContext } from "@/lib/source-clock-events";
// src/frontend/app/V2components/components/panels/VideoPanel.tsx

import React, { useEffect, useMemo, useState } from "react";
import {
  FastForward,
  Pause,
  Play,
  Rewind,
  SkipBack,
  SkipForward,
} from "lucide-react";
import { eventBus } from "@/lib/golden-layout-lib/eventBus";
import { getBrowserStorageItem, setBrowserStorageItem } from "@/lib/browser-storage";
import {
  CANONICAL_SOURCE_CLOCK_ID,
  formatPreciseSourceTime,
  sourceClockStatusForAuthority,
  type SourceClockTimingStatus,
} from "@/lib/source-clock";
import {
  NATIVE_ANNOTATION_CATEGORIES,
  NATIVE_ANNOTATION_LABELS,
  NATIVE_ANNOTATION_SUBCATEGORIES,
} from "@/lib/manual-annotation-taxonomy";
import { governedNarrativeAgentLabels } from "@/lib/narrative-agent-registry";
import {
  VideoService,
  type AnalysisData,
  type DetectedObject,
  type ExpressionSample,
  type MasterSchemaResolvedEvidenceRecord,
  type MatureEvidenceAuthority,
  type OCR,
  type VideoMetadata,
  groupDetectedObjectsForDisplay,
} from "@/lib/video-service";
import type { SourceMediaMetadata } from "@/lib/api-service";
import {
  buildEvidenceNavigationState,
  resolveManualVisualEvidence,
  type EvidenceNavigationState,
  type ResolvedEvidenceItem,
} from "@/lib/evidence-authority";
import { getVideoBlob, saveVideoBlob } from "@/lib/blob-store";
import {
  DROP_CORRECTION_VALUE,
  broadcastAnalysisCorrectionRefresh,
  buildCorrectionRule,
  buildDropCorrectionRule,
  mergeCorrectionRule,
  pushCorrectionSnapshot,
  removeManualVisualAnnotation,
  requireSavedManualVisualAnnotation,
  requireSavedProliferationDecision,
  upsertMasterSchemaPresenceIntervalForManualAnnotation,
  upsertManualVisualAnnotation,
} from "@/lib/annotation-corrections";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  getMediaGenreOptions,
  getSituationalGenreOptions,
  MEDIA_SUBGENRE_OPTIONS,
  SITUATIONAL_SUBGENRE_OPTIONS,
  SITUATIONAL_TAXONOMY_OPTIONS,
} from "@/lib/metadata-taxonomy";
import { buildExpressionWeighting } from "@/lib/expression-weighting";
import { useLayoutHost } from "../LayoutHost";
import {
  formatSecondOrderInstructionLabel,
  getPrimarySecondOrderInstruction,
  SecondOrderLabelAffirmationChips,
} from "./SecondOrderLabelAffirmations";
import {
  apiService,
  type AnnotationCorrections,
  type EvidenceProliferationCandidate,
  type ManualVisualAnnotation,
  type ProjectedSubjectState,
  type ProliferationDecision,
} from "@/lib/api-service";
import {
  MANUAL_GEOMETRY_INTERPOLATION_MAX_GAP_SECONDS,
  MANUAL_INTERVAL_EDGE_TOLERANCE_SECONDS,
  MANUAL_POINT_VISIBILITY_SECONDS,
  analystManualAuthoritySuppressesObjectBox,
  buildBoxFromNormalizedPoints,
  buildManualBBoxRoiAnnotation,
  buildManualTrackMatureAuthority,
  calculateDraftBoxCenterDistance,
  calculateDraftBoxIoU,
  clientPointToNormalizedVideoPoint,
  clamp,
  detectedObjectToNormalizedBox,
  geometryToNormalizedBox,
  getManualAnnotationBounds,
  getTrueVideoContentRectForElement,
  isManualAnnotationVisibleAtTime,
  isSameSpaceBoxMatch,
  manualAnnotationBBoxFingerprint,
  manualAnnotationTimeScopeKey,
  manualObjectCorrectionTargetId,
  manualObjectTargetId,
  normalizeDraftBox,
  overlayBoxToNormalizedBox,
  projectNormalizedBoxToVideoContent,
  resolveManualGeometryAtTime as resolveAuthoritativeManualGeometryAtTime,
  resolveManualVisualDisplayLabel,
  resolveObjectOverlayBBox,
  synthesizePersonBoxFromExpression,
  type BBoxMatureAuthority,
  type DraftBox,
  type ManualGeometryKeyframe,
  type VideoContentRect,
} from "@/lib/bbox-authority";

const SINGLE_SOURCE_MARKS_KEY_PREFIX = "vaa1.video.marks.";
const CROSS_SOURCE_COMPARE_KEY = "vaa1.video.compare-anchor";
const EXPRESSION_IDENTITY_ANCHOR_WINDOW_SECONDS = 1.5;
const SELECTED_OVERLAY_STACK_RANK = 50000;
const VIDEO_CONTROL_CLEARANCE_PX = 52;
const BBOX_MINIMUM_WINDOW_SECONDS = 0.04;
const BBOX_GEOMETRY_AUTO_SAVE_WINDOW_SECONDS = 0.24;

type OverlayToggleKey = "objects" | "ocr" | "expressions" | "manual";

type SingleSourceMarks = {
  a?: number;
  b?: number;
};

type CompareAnchor = {
  videoId: string;
  name: string;
  time: number;
};

type CompareVideoSource = {
  videoId: string;
  name: string;
  time: number;
  videoUrl: string | null;
  metadata: VideoMetadata | null;
  blobMissing: boolean;
};

type OverlayBox = {
  key: string;
  modality: "object" | "ocr" | "expression" | "manual";
  label: string;
  color: string;
  normalizedBox?: DraftBox;
  x: number;
  y: number;
  w: number;
  h: number;
  sourceItem?: any;
};

type GovernedBBoxFocus = {
  videoId: string;
  source: "VideoPanel" | "DataMaturation" | "BehavioralForensics" | "ForensicEvidenceBoard";
  evidenceId?: string;
  timestamp: number;
  timeRange?: { start: number | null; end: number | null };
  bbox?: Record<string, unknown> | null;
  label?: string;
  clockId: typeof CANONICAL_SOURCE_CLOCK_ID;
  timingStatus: SourceClockTimingStatus;
};

type BehavioralForensicFocus = {
  videoId: string;
  record: {
    record_id: string;
    family: string;
    label: string;
    source_interval: { start: number; end: number };
    bbox?: { x: number; y: number; w: number; h: number };
    keypoints?: Array<{ name: string; x: number; y: number; confidence?: number; occluded?: boolean; velocity_x?: number; velocity_y?: number; movement?: number }>;
    origin?: { x: number; y: number };
    direction?: { x: number; y: number };
    cone_degrees?: number;
    target?: { label?: string; intersection_state?: string };
    spatially_renderable?: boolean;
  };
};

type BehavioralForensicProfile = {
  availability: Record<string, string>;
  families: Record<string, BehavioralForensicFocus["record"][]>;
  timeline: BehavioralForensicFocus["record"][];
};

const HUMAN_POSE_BONES = [
  ["left_ear", "left_eye"], ["left_eye", "nose"], ["nose", "right_eye"], ["right_eye", "right_ear"],
  ["left_shoulder", "right_shoulder"], ["left_shoulder", "left_elbow"], ["left_elbow", "left_wrist"],
  ["right_shoulder", "right_elbow"], ["right_elbow", "right_wrist"], ["left_shoulder", "left_hip"],
  ["right_shoulder", "right_hip"], ["left_hip", "right_hip"], ["left_hip", "left_knee"],
  ["left_knee", "left_ankle"], ["right_hip", "right_knee"], ["right_knee", "right_ankle"],
] as const;

function normalizedPosePointName(name: string) {
  return name.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

type RestoreEvidenceToAnalysisRequest = {
  videoId?: string;
  sourcePanel?: string;
  sourceItem?: Record<string, unknown>;
  source_refs?: {
    video_time?: number | string;
    time_range?: { start?: number | string; end?: number | string };
    bbox_id?: string | null;
    annotation_id?: string | null;
  };
  claim_label?: string;
  claim_type?: string;
  authority_source?: string;
  traceback?: unknown;
};

type DroppedEvidenceRepositoryItem = {
  id: string;
  label: string;
  start: number;
  end: number;
  trackId?: string;
  rule: NonNullable<AnnotationCorrections["label_overrides"]>[number];
  sourceItem?: DetectedObject;
  normalizedBox?: DraftBox;
};

type MatureObjectOverlayLabel = {
  label: string;
  rawLabel?: string;
  authority: MatureEvidenceAuthority;
  sourcePanel: string;
  maturityRoute?: string;
  mappingStatus?: string;
  roleLabel?: string;
  sourceCategory?: MasterSchemaResolvedEvidenceRecord["category"];
  traceback?: unknown;
  evidence_refs?: unknown;
  source_bbox_refs?: unknown;
  source_frame_refs?: unknown;
};

type SelectedIndicationEdit = {
  category: ManualVisualAnnotation["category"];
  subcategory: string;
  label: string;
  identityAffirmation: string;
  applyScope: BBoxRoiApplyScope;
  quickAnnotations: string[];
  start: number;
  end: number;
  note: string;
};

type ManualAnnotationDraft = {
  category: ManualVisualAnnotation["category"];
  subcategory: string;
  readyLabel: string;
  label: string;
  mediaGenreParent: string;
  situationalGenreParent: string;
  identityAffirmation: string;
  roleAffirmation: string;
  audioFoleyNote: string;
  openNote: string;
};

type LockedForensicRoi = {
  box: DraftBox;
  videoId?: string;
  time?: number;
};

type OverlayGeometryDraft = {
  box: DraftBox;
  time: number;
};

type OverlayGeometryDrag = {
  overlayKey: string;
  mode: "move" | "resize-se";
  startPoint: { x: number; y: number };
  startBox: DraftBox;
};

type PendingOverlayGeometryAutoSave = {
  overlayKey: string;
  box: DraftBox;
  time: number;
  requestId: number;
};

type BBoxRoiApplyScope =
  | "this_interval_only"
  | "this_bbox_roi_only"
  | "current_scene"
  | "current_continuity_segment"
  | "linked_candidates"
  | "track_family"
  | "narrative_agent_family";

type ProliferationScope =
  | "same_video"
  | "open_analyses"
  | "selected_media_set"
  | "whole_case";

type ProliferationTarget =
  | "character_continuity"
  | "object"
  | "role"
  | "action"
  | "interaction"
  | "scene_episode"
  | "ocr_text_phrase"
  | "speaker_voice_continuity"
  | "sound_event"
  | "music_motif"
  | "ambient_sound"
  | "prosody_delivery_pattern"
  | "visual_pattern";

type ProliferationLauncherState = {
  open: boolean;
  scope: ProliferationScope;
  target: ProliferationTarget;
  requestProgress?: number;
  matchingProgress?: number;
  candidateCount?: number;
  candidates?: EvidenceProliferationCandidate[];
  message?: string;
  error?: string;
};

const PROLIFERATION_SCOPE_OPTIONS: Array<{
  value: ProliferationScope;
  label: string;
}> = [
  { value: "same_video", label: "Same video" },
  { value: "open_analyses", label: "Open analyses" },
  { value: "selected_media_set", label: "Selected media set" },
  { value: "whole_case", label: "Whole case" },
];

const PROLIFERATION_TARGET_OPTIONS: Array<{
  value: ProliferationTarget;
  label: string;
}> = [
  { value: "character_continuity", label: "Character continuity" },
  { value: "object", label: "Object" },
  { value: "role", label: "Role" },
  { value: "action", label: "Action" },
  { value: "interaction", label: "Interaction" },
  { value: "scene_episode", label: "Scene / episode" },
  { value: "ocr_text_phrase", label: "OCR / text phrase" },
  { value: "speaker_voice_continuity", label: "Speaker / voice continuity" },
  { value: "sound_event", label: "Sound event" },
  { value: "music_motif", label: "Music / motif" },
  { value: "ambient_sound", label: "Ambient sound" },
  { value: "prosody_delivery_pattern", label: "Prosody / delivery pattern" },
  { value: "visual_pattern", label: "Visual pattern" },
];

const DEFAULT_PROLIFERATION_LAUNCHER: ProliferationLauncherState = {
  open: false,
  scope: "same_video",
  target: "character_continuity",
  requestProgress: 0,
  matchingProgress: 0,
};

type PendingObjectOverlayEdit = {
  videoId?: string;
  timestamp?: number;
  trackId?: number;
  label?: string;
  start?: number;
  end?: number;
  category?: ManualVisualAnnotation["category"];
  note?: string;
};

type LocalObjectLabelOverride = {
  videoId?: string;
  trackId?: number;
  sourceLabel?: string;
  label: string;
  start?: number;
  end?: number;
};

type StoredProliferationMatch = {
  videoId?: string;
  overlayKey?: string;
  request_id?: string;
  candidate_count?: number;
  candidates?: EvidenceProliferationCandidate[];
  updated_at?: string;
};

type ForensicRegionSelectedPayload = {
  videoId: string;
  time: number;
  intent?: ForensicRoiIntent;
  label?: string;
  region: {
    x: number;
    y: number;
    w: number;
    h: number;
  };
  normalizedRegion: DraftBox;
};

type ForensicRoiIntent =
  | "identification"
  | "expression"
  | "micro_expression"
  | "movement"
  | "object"
  | "ocr"
  | "interaction"
  | "other";

const FORENSIC_ROI_INTENT_OPTIONS: Array<{
  value: ForensicRoiIntent;
  label: string;
}> = [
  { value: "expression", label: "Expressions" },
  { value: "identification", label: "Narrative Agent" },
  { value: "interaction", label: "Interaction" },
  { value: "micro_expression", label: "Micro-granular Expression" },
  { value: "movement", label: "Movement" },
  { value: "ocr", label: "OCR" },
  { value: "object", label: "Object" },
  { value: "other", label: "Other" },
];

type ForensicRegionDraftPayload = {
  videoId?: string;
  time?: number;
  region?: {
    x: number;
    y: number;
    w: number;
    h: number;
  };
  normalizedRegion?: DraftBox;
};

const CUSTOM_LABEL_VALUE = "__custom__";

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

const BBOX_ROI_APPLY_SCOPE_OPTIONS: Array<{
  value: BBoxRoiApplyScope;
  label: string;
  dangerous?: boolean;
}> = [
  { value: "this_interval_only", label: "This interval only" },
  { value: "this_bbox_roi_only", label: "This BBox/ROI only" },
  { value: "current_scene", label: "Current scene" },
  { value: "current_continuity_segment", label: "Current continuity segment" },
  { value: "linked_candidates", label: "Linked candidates" },
  { value: "track_family", label: "Track family", dangerous: true },
  { value: "narrative_agent_family", label: "Narrative Agent family", dangerous: true },
];

const BBOX_ROI_EVIDENCE_HUB_SECTIONS: Array<{
  id:
    | "evidence"
    | "narrative_agent"
    | "relations"
    | "genre_dramaturgy"
    | "time_continuity"
    | "grouping"
    | "traceback_authority"
    | "operations";
  label: string;
  items: string[];
}> = [
  {
    id: "evidence",
    label: "Evidence",
    items: ["Object", "Expression", "OCR", "Audio", "Transcript", "Metadata", "Source Sample"],
  },
  {
    id: "narrative_agent",
    label: "Narrative Agent",
    items: ["Assign Agent", "Create Agent", "Agent Continuity", "Role Candidate"],
  },
  {
    id: "relations",
    label: "Relations",
    items: ["Agent to Agent", "Agent to Object", "Attention", "Conflict", "Cooperation", "Dominance"],
  },
  {
    id: "genre_dramaturgy",
    label: "Genre & Dramaturgy",
    items: ["Genre", "Dramatic Function", "Role Archetype", "Scene Function", "Tone"],
  },
  {
    id: "time_continuity",
    label: "Time & Continuity",
    items: ["Interval", "Keyframes", "Track Continuity", "Time Bank", "Compare Anchors"],
  },
  {
    id: "grouping",
    label: "Grouping",
    items: ["Group Evidence", "Track Family", "Interaction Cluster", "Scene Group"],
  },
  {
    id: "traceback_authority",
    label: "Traceback & Authority",
    items: ["Source Chain", "Manual Correction", "Geometry History", "Maturity History"],
  },
  {
    id: "operations",
    label: "Operations",
    items: ["Accept", "Correct", "Reject", "Save", "Render", "Open in Panel"],
  },
];

const BBOX_ROI_RELATION_QUICK_ACTIONS = [
  "speaking to",
  "listening to",
  "flirting with",
  "making out with",
  "leading",
  "encouraging",
  "comforting",
  "celebrating with",
  "supporting",
  "trusting",
  "threatening",
  "looking at",
  "following",
  "dominating",
  "protecting",
  "cooperating with",
  "interrogating",
];

const BBOX_ROI_ACTION_QUICK_ACTIONS = [
  "sitting",
  "walking",
  "driving/riding",
  "running",
  "swimming",
  "jumping",
  "climbing",
  "pulling",
  "taking",
  "handing",
];

const BBOX_ROI_QUICK_ANNOTATIONS = [
  ...BBOX_ROI_RELATION_QUICK_ACTIONS,
  ...BBOX_ROI_ACTION_QUICK_ACTIONS,
];

const MANUAL_CATEGORY_PANEL_MAP: Record<
  ManualVisualAnnotation["category"],
  string
> = {
  Action: "ManualAction",
  Audio: "ManualAudio",
  "Cinematic Cues": "ManualCinematicCues",
  Expressions: "ManualExpressions",
  Genre: "ManualGenre",
  Identification: "ManualIdentification",
  Interaction: "ManualInteraction",
  Metadata: "ManualMetadata",
  Movement: "ManualMovement",
  Notes: "ManualNotes",
  OBJ: "ManualOBJ",
  OCR: "ManualOCR",
  Role: "ManualRole",
  Scene: "ManualScene",
  Transcription: "ManualTranscription",
};

const NARRATIVE_AGENT_QUICK_CHOICES = ["by-stander", "friend", "foe", "crowd"];

type AudioTimelineMarker = {
  key: string;
  time: number;
  label: string;
  detail: string;
  colorClass: string;
};

type FocusedAudioEvidence = {
  videoId?: string;
  evidenceId?: string;
  start: number;
  end: number;
  label: string;
  detail?: string;
  source?: string;
  reviewState?: string;
};

type FocusedTranscriptEvidence = FocusedAudioEvidence;

type VideoFrameMetadata = {
  mediaTime: number;
};

function getObjectOverlayConfidenceThreshold(className: string): number {
  switch (className) {
    case "person":
      return 0.78;
    case "chair":
    case "bottle":
    case "handbag":
    case "backpack":
    case "potted plant":
    case "refrigerator":
    case "suitcase":
    case "sports ball":
      return 0.86;
    default:
      return 0.82;
  }
}

function getObjectFallbackConfidenceThreshold(className: string): number {
  return className === "person" ? 0.25 : getObjectOverlayConfidenceThreshold(className);
}

function isFallbackPersonDetection(item: DetectedObject): boolean {
  return (
    item.class_name === "person" &&
    (item.confidence || 0) < getObjectOverlayConfidenceThreshold("person")
  );
}

function getDefaultCategoryForOverlay(
  overlay: OverlayBox,
): ManualVisualAnnotation["category"] {
  if (overlay.modality === "ocr") return "OCR";
  if (overlay.modality === "expression") return "Expressions";
  if (overlay.modality === "manual") {
    const annotation = overlay.sourceItem as ManualVisualAnnotation | undefined;
    return annotation?.category || "OBJ";
  }
  const className = String(
    overlay.sourceItem?.class_name || overlay.sourceItem?.raw_class_name || overlay.label || "",
  ).toLowerCase();
  return className === "person" ? "Identification" : "OBJ";
}

function getFirstSubcategoryForCategory(
  category: ManualVisualAnnotation["category"],
): string {
  return NATIVE_ANNOTATION_SUBCATEGORIES[category]?.[0] || "";
}

function resolveIndicationLabel(
  category: ManualVisualAnnotation["category"],
  label: string,
): string {
  const trimmed = label.trim();
  if (trimmed) return trimmed;
  if (category === "Identification") return "Character present";
  if (category === "OBJ") return "Object present";
  if (category === "OCR") return "Visible text";
  return `${category} indication`;
}

function objectTrackTargetId(item: DetectedObject): string | null {
  const correlatedTargetId = (item as any).metadataCorrelation?.target_id;
  if (correlatedTargetId !== undefined && correlatedTargetId !== null) {
    return String(correlatedTargetId);
  }
  const trackId = item.trackId ?? (item as any).track_id;
  return trackId === undefined || trackId === null ? null : String(trackId);
}

function objectTrackTargetIds(item: DetectedObject): string[] {
  const ids = new Set<string>();
  const primary = objectTrackTargetId(item);
  if (primary) {
    ids.add(primary);
  }
  const duplicateIds = (item as any).duplicateTrackIds;
  if (Array.isArray(duplicateIds)) {
    duplicateIds.forEach((trackId) => {
      if (trackId !== undefined && trackId !== null) {
        ids.add(String(trackId));
      }
    });
  }
  const correlatedTargetId = (item as any).metadataCorrelation?.target_id;
  if (correlatedTargetId !== undefined && correlatedTargetId !== null) {
    ids.add(String(correlatedTargetId));
  }
  return Array.from(ids);
}

function normalizeEvidenceLabel(value: unknown): string {
  return String(value || "")
    .trim()
    .toLowerCase();
}

function appendKnownNarrativeAgentLabel(
  labels: Set<string>,
  value: unknown,
): void {
  const label = String(value || "").trim();
  if (!label) return;
  const normalized = normalizeEvidenceLabel(label);
  if (
    !normalized ||
    normalized === "unknown" ||
    normalized === "unknown_speaker" ||
    normalized === "person" ||
    normalized.startsWith("person track") ||
    normalized.startsWith("track ")
  ) {
    return;
  }
  labels.add(label);
}

function isRawDetectionLikeLabel(value: unknown): boolean {
  const normalized = normalizeEvidenceLabel(value);
  return (
    !normalized ||
    normalized === "unknown" ||
    normalized === "unknown speaker" ||
    normalized === "unknown_speaker" ||
    normalized === "object" ||
    normalized === "person" ||
    normalized === "track" ||
    normalized.startsWith("person track") ||
    normalized.startsWith("track ") ||
    /^person\s*\d+$/i.test(normalized) ||
    /^person[_-]\d+$/i.test(normalized)
  );
}

function governedOverlayLabel(value: unknown): string | undefined {
  const label = String(value || "").trim();
  return label && !isRawDetectionLikeLabel(label) ? label : undefined;
}

function joinGovernedOverlayLabel(...values: unknown[]): string | undefined {
  const parts = values
    .map((value) => governedOverlayLabel(value))
    .filter(Boolean) as string[];
  return parts.length ? parts.join(" / ") : undefined;
}

function appendKnownNarrativeAgentValues(
  labels: Set<string>,
  value: unknown,
): void {
  if (!value) return;
  if (Array.isArray(value)) {
    value.forEach((item) => appendKnownNarrativeAgentValues(labels, item));
    return;
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    appendKnownNarrativeAgentLabel(
      labels,
      record.narrative_agent_name ||
        record.character_name ||
        record.character ||
        record.name ||
        record.label,
    );
    appendKnownNarrativeAgentValues(labels, record.aliases);
    return;
  }
  appendKnownNarrativeAgentLabel(labels, value);
}

function unresolvedObjectConfirmationLabel(item: DetectedObject): string {
  const objectKind = String(item.class_name || item.raw_class_name || "")
    .trim()
    .toLowerCase();
  if (objectKind === "person" || objectKind.includes("face")) {
    // A person detector's confidence only answers whether the measured region
    // resembles a person. It is not a Narrative Agent attribution probability
    // and must never be presented as one. Named mature/proliferated candidates
    // are resolved before this fallback; reaching this branch means that the
    // analytical claim is genuinely unresolved.
    return "Narrative Agent unresolved";
  }
  return "Object unresolved";
}

const MASTER_SCHEMA_OVERLAY_AUTHORITY_RANK: Record<MatureEvidenceAuthority, number> = {
  manual_correction: 50,
  manual_annotation: 40,
  mature_triangulated: 30,
  interpreted_detection: 20,
  raw_detection: 10,
};

function normalizeMasterSchemaObjectTargetId(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const trackMatch = raw.match(/^track-(.+)$/i);
  return trackMatch?.[1] || raw;
}

function masterSchemaRecordActiveAtTime(
  record: MasterSchemaResolvedEvidenceRecord,
  currentTime: number,
): boolean {
  const start = Number(record.start);
  const end = Number(record.end ?? record.start);
  if (
    Number.isFinite(start) &&
    currentTime < Math.min(start, end)
  ) {
    return false;
  }
  if (
    Number.isFinite(end) &&
    currentTime > Math.max(start, end)
  ) {
    return false;
  }
  return true;
}

function masterSchemaRecordHasFiniteTimeAnchor(
  record: MasterSchemaResolvedEvidenceRecord,
): boolean {
  return Number.isFinite(Number(record.start)) || Number.isFinite(Number(record.end));
}

function chooseMatureObjectRecord(
  records: MasterSchemaResolvedEvidenceRecord[],
): MasterSchemaResolvedEvidenceRecord | undefined {
  return [...records].sort((left, right) => {
    const authorityDelta =
      (MASTER_SCHEMA_OVERLAY_AUTHORITY_RANK[right.authority] || 0) -
      (MASTER_SCHEMA_OVERLAY_AUTHORITY_RANK[left.authority] || 0);
    if (authorityDelta) return authorityDelta;
    const rightIsMaster = right.sourcePanel === "MasterSchema" ? 1 : 0;
    const leftIsMaster = left.sourcePanel === "MasterSchema" ? 1 : 0;
    if (rightIsMaster !== leftIsMaster) return rightIsMaster - leftIsMaster;
    return Number(right.start ?? 0) - Number(left.start ?? 0);
  })[0];
}

function buildMatureObjectOverlayLookup(
  records: MasterSchemaResolvedEvidenceRecord[] | undefined,
  currentTime: number,
): {
  byTrack: Map<string, MatureObjectOverlayLabel>;
  byRawLabel: Map<string, MatureObjectOverlayLabel>;
} {
  const activeObjectRecords = (records || []).filter(
    (record) =>
      record.category === "object" &&
      record.label &&
      !isRawDetectionLikeLabel(record.label) &&
      record.authority !== "raw_detection" &&
      masterSchemaRecordHasFiniteTimeAnchor(record) &&
      masterSchemaRecordActiveAtTime(record, currentTime),
  );
  const groupedByTrack = new Map<string, MasterSchemaResolvedEvidenceRecord[]>();
  const groupedByRawLabel = new Map<string, MasterSchemaResolvedEvidenceRecord[]>();
  activeObjectRecords.forEach((record) => {
    const trackId = normalizeMasterSchemaObjectTargetId(record.targetId);
    if (trackId) {
      groupedByTrack.set(trackId, [...(groupedByTrack.get(trackId) || []), record]);
    }
    const rawLabel = normalizeEvidenceLabel(record.rawLabel);
    if (rawLabel && !trackId) {
      groupedByRawLabel.set(rawLabel, [...(groupedByRawLabel.get(rawLabel) || []), record]);
    }
  });

  const toOverlayLabel = (
    record: MasterSchemaResolvedEvidenceRecord,
  ): MatureObjectOverlayLabel => ({
    label: record.label,
    rawLabel: record.rawLabel,
    authority: record.authority,
    sourcePanel: record.sourcePanel,
    maturityRoute: record.maturityRoute,
    mappingStatus: record.mappingStatus,
    traceback: record.metadata?.traceback,
    evidence_refs: record.metadata?.evidence_refs,
    source_bbox_refs: record.metadata?.source_bbox_refs,
    source_frame_refs: record.metadata?.source_frame_refs,
  });

  return {
    byTrack: new Map(
      [...groupedByTrack.entries()].flatMap(([trackId, grouped]) => {
        const selected = chooseMatureObjectRecord(grouped);
        return selected ? [[trackId, toOverlayLabel(selected)] as const] : [];
      }),
    ),
    byRawLabel: new Map(
      [...groupedByRawLabel.entries()].flatMap(([label, grouped]) => {
        const selected = chooseMatureObjectRecord(grouped);
        return selected ? [[label, toOverlayLabel(selected)] as const] : [];
      }),
    ),
  };
}

function roleLabelForNarrativeAgent(record: MasterSchemaResolvedEvidenceRecord): string {
  const metadata = record.metadata || {};
  const role =
    metadata.role_label ||
    metadata.role_description ||
    metadata.character_role ||
    metadata.narrative_role;
  return role ? String(role) : "";
}

function identityLabelForOverlay(
  identityLabel: string,
  hasNarrativeAgentRecognition: boolean,
): string {
  return hasNarrativeAgentRecognition ? "" : identityLabel;
}

function buildMatureSubjectOverlayLookup(
  records: MasterSchemaResolvedEvidenceRecord[] | undefined,
  currentTime: number,
): {
  byTrack: Map<string, MatureObjectOverlayLabel>;
  byRawLabel: Map<string, MatureObjectOverlayLabel>;
} {
  const activeSubjectRecords = (records || []).filter(
    (record) =>
      ["narrative_agent_profile", "character_role", "identity"].includes(record.category) &&
      record.label &&
      !isRawDetectionLikeLabel(record.label) &&
      record.authority !== "raw_detection" &&
      masterSchemaRecordHasFiniteTimeAnchor(record) &&
      masterSchemaRecordActiveAtTime(record, currentTime),
  );
  const groupedByTrack = new Map<string, MasterSchemaResolvedEvidenceRecord[]>();
  const groupedByRawLabel = new Map<string, MasterSchemaResolvedEvidenceRecord[]>();
  activeSubjectRecords.forEach((record) => {
    const trackId = normalizeMasterSchemaObjectTargetId(record.targetId);
    if (trackId) {
      groupedByTrack.set(trackId, [...(groupedByTrack.get(trackId) || []), record]);
    }
    const rawLabel = normalizeEvidenceLabel(record.rawLabel || record.label);
    if (rawLabel && !trackId) {
      groupedByRawLabel.set(rawLabel, [...(groupedByRawLabel.get(rawLabel) || []), record]);
    }
  });

  const toOverlayLabel = (
    record: MasterSchemaResolvedEvidenceRecord,
  ): MatureObjectOverlayLabel => ({
    label: record.label,
    rawLabel: record.rawLabel,
    authority: record.authority,
    sourcePanel: record.sourcePanel,
    maturityRoute: record.maturityRoute,
    mappingStatus: record.mappingStatus,
    roleLabel: roleLabelForNarrativeAgent(record),
    sourceCategory: record.category,
    traceback: record.metadata?.traceback,
    evidence_refs: record.metadata?.evidence_refs,
    source_bbox_refs: record.metadata?.source_bbox_refs,
    source_frame_refs: record.metadata?.source_frame_refs,
  });

  return {
    byTrack: new Map(
      [...groupedByTrack.entries()].flatMap(([trackId, grouped]) => {
        const selected = chooseMatureObjectRecord(grouped);
        return selected ? [[trackId, toOverlayLabel(selected)] as const] : [];
      }),
    ),
    byRawLabel: new Map(
      [...groupedByRawLabel.entries()].flatMap(([label, grouped]) => {
        const selected = chooseMatureObjectRecord(grouped);
        return selected ? [[label, toOverlayLabel(selected)] as const] : [];
      }),
    ),
  };
}

function getAttachedManualAnnotation(source: any): ManualVisualAnnotation | null {
  const candidate = source?.manual_annotation;
  return candidate && typeof candidate === "object"
    ? (candidate as ManualVisualAnnotation)
    : null;
}

function isObjectManualOverride(item: ManualVisualAnnotation | undefined | null): boolean {
  return Boolean(item && item.category === "OBJ");
}

function manualAnnotationUpdatedAt(item: ManualVisualAnnotation): number {
  return Date.parse(item.updated_at || item.created_at || "") || 0;
}

function manualNarrativeAgentAuthorityRank(item: ManualVisualAnnotation): number {
  if (item.category !== "Identification") return 1;
  const label = String(
    item.identity_affirmation || item.narrative_agent_affirmation || item.custom_label || item.label || "",
  ).trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const placeholder = !label || [
    "character present",
    "unidentified person",
    "unknown character",
    "unknown person",
    "person",
    "confirm narrative agent",
  ].includes(label) || label.startsWith("confirm narrative agent ");
  // A placeholder is review labour, never a revision of explicit human
  // Narrative Agent authority. A named confirmation therefore outranks a
  // newer generic BBox on the same source track.
  return placeholder ? 0 : 3;
}

function narrativeAgentOccurrenceBelongsToObjectBox(
  objectBox: DraftBox,
  occurrenceBox: DraftBox,
): boolean {
  if (isSameSpaceBoxMatch(objectBox, occurrenceBox)) return true;
  const centreX = occurrenceBox.x + occurrenceBox.w / 2;
  const centreY = occurrenceBox.y + occurrenceBox.h / 2;
  // A confirmed face/occurrence box is commonly smaller than the tracked
  // person box. Its centre provides the stable source-space association while
  // avoiding label bleed to adjacent people in the same frame.
  return (
    centreX >= objectBox.x &&
    centreX <= objectBox.x + objectBox.w &&
    centreY >= objectBox.y &&
    centreY <= objectBox.y + objectBox.h
  );
}

function chooseLatestManualCorrection(
  candidates: ManualVisualAnnotation[],
  currentTime: number,
  isVisibleInWorkspace: (item: ManualVisualAnnotation) => boolean,
): ManualVisualAnnotation | undefined {
  return candidates
    .filter(
      (item) =>
        isManualAnnotationVisibleAtTime(item, currentTime) ||
        isVisibleInWorkspace(item),
    )
    .sort((left, right) => {
      const authorityDifference = manualNarrativeAgentAuthorityRank(right)
        - manualNarrativeAgentAuthorityRank(left);
      if (authorityDifference !== 0) return authorityDifference;
      const rightUpdated = manualAnnotationUpdatedAt(right);
      const leftUpdated = manualAnnotationUpdatedAt(left);
      if (rightUpdated !== leftUpdated) {
        return rightUpdated - leftUpdated;
      }
      const rightBounds = getManualAnnotationBounds(right);
      const leftBounds = getManualAnnotationBounds(left);
      const rightStart = rightBounds?.start ?? right.timestamp_seconds ?? 0;
      const leftStart = leftBounds?.start ?? left.timestamp_seconds ?? 0;
      return rightStart - leftStart;
    })[0];
}

function formatTime(value: number): string {
  if (!Number.isFinite(value) || value < 0) {
    return "0:00";
  }

  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60);
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function formatPreciseTime(value: number): string {
  return formatPreciseSourceTime(value);
}

function formatCandidateTime(candidate: EvidenceProliferationCandidate): string {
  const start = Number(candidate.time?.start);
  const end = Number(candidate.time?.end);
  if (!Number.isFinite(start)) {
    return "time open";
  }
  if (!Number.isFinite(end) || Math.abs(end - start) < 0.001) {
    return formatPreciseTime(start);
  }
  return `${formatPreciseTime(start)}-${formatPreciseTime(end)}`;
}

function formatCandidateSource(value?: string): string {
  return String(value || "evidence")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function candidateProbability(candidate: EvidenceProliferationCandidate): number {
  return Number(candidate.match_probability ?? candidate.match_score ?? 0);
}

function candidateConstellationMemory(
  candidate?: EvidenceProliferationCandidate | null,
): {
  netSupport: number;
  positiveAnchors: number;
  negativeAnchors: number;
  label: string;
} {
  const provenance = candidate?.provenance || {};
  const memory = (
    candidate?.constellation_memory ||
    candidate?.closest_match?.constellation_memory ||
    (provenance.constellation_memory as Record<string, unknown> | undefined)
  ) as Record<string, unknown> | undefined;
  if (!memory) {
    return { netSupport: 0, positiveAnchors: 0, negativeAnchors: 0, label: "" };
  }
  const netSupport = Number(memory.net_support || 0);
  return {
    netSupport: Number.isFinite(netSupport) ? Math.max(-1, Math.min(1, netSupport)) : 0,
    positiveAnchors: Number(memory.positive_anchor_count || 0),
    negativeAnchors: Number(memory.negative_anchor_count || 0),
    label: String(memory.constellation_label || ""),
  };
}

function loadStoredProliferationMatches(): StoredProliferationMatch[] {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    const parsed = JSON.parse(
      getBrowserStorageItem("vaa1.proliferation.matches") || "[]",
    );
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function sourceEvidenceFromCandidate(
  candidate: EvidenceProliferationCandidate,
): Record<string, unknown> {
  const sourceEvidence = candidate.provenance?.source_evidence;
  return sourceEvidence && typeof sourceEvidence === "object" && !Array.isArray(sourceEvidence)
    ? sourceEvidence as Record<string, unknown>
    : {};
}

function candidateTrackTargetId(candidate: EvidenceProliferationCandidate): string | null {
  const rawTrackId = candidate.raw?.track_id ?? candidate.raw?.trackId;
  if (rawTrackId !== undefined && rawTrackId !== null) {
    return String(rawTrackId);
  }
  const evidenceId = String(candidate.evidence_id || "");
  const objectMatch = evidenceId.match(/^object:(.+)$/);
  return objectMatch?.[1] || null;
}

function isMatureProliferationCandidate(
  candidate: EvidenceProliferationCandidate,
): boolean {
  const projectionAllowed =
    candidate.master_object_projection?.governance_status?.proliferation_allowed;
  if (candidate.proliferation_allowed === true || projectionAllowed === true) {
    return true;
  }
  const reviewState = String(candidate.review_state || "").toLowerCase();
  if (
    [
      "confirmed",
      "analyst_confirmed",
      "manual_confirmation",
      "manual_correction",
    ].includes(reviewState)
  ) {
    return true;
  }
  return candidateProbability(candidate) >= 0.95 && candidate.decision_required !== true;
}

function isReviewableProliferationCandidate(
  candidate: EvidenceProliferationCandidate,
): boolean {
  if (isMatureProliferationCandidate(candidate)) {
    return false;
  }
  const reviewState = String(candidate.review_state || "").toLowerCase();
  return (
    candidate.decision_required === true ||
    [
      "to_be_confirmed_or_canceled",
      "review_candidate",
      "probable_candidate",
      "very_high_probability_candidate",
    ].includes(reviewState) ||
    candidateProbability(candidate) >= 0.35
  );
}

function resolveReviewCandidateDisplayLabel(
  candidate: EvidenceProliferationCandidate,
): string {
  const label = governedOverlayLabel(resolveProliferatedDisplayLabel(candidate)) || "candidate";
  const memory = candidateConstellationMemory(candidate);
  if (memory.netSupport > 0) {
    return `Probable ${label} - verify ${Math.round(candidateProbability(candidate) * 100)}%`;
  }
  return `Review ${label} ${Math.round(candidateProbability(candidate) * 100)}%`;
}

function candidateCorrectionRawValue(candidate: EvidenceProliferationCandidate): string {
  return String(
    candidate.raw?.class_name ||
      candidate.raw?.raw_class_name ||
      candidate.raw?.class ||
      candidate.raw?.label ||
      candidate.label ||
      candidate.evidence_id ||
      "candidate",
  );
}

function candidateCorrectionTrackId(candidate: EvidenceProliferationCandidate): number | undefined {
  const value = candidate.raw?.track_id ?? candidate.raw?.trackId;
  if (value === undefined || value === null || value === "") {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function candidateDecisionId(
  candidate: EvidenceProliferationCandidate,
  decision: string,
): string {
  return `proliferation:${decision}:${candidate.candidate_id || candidate.evidence_id || "candidate"}`;
}

function resolveProliferatedDisplayLabel(
  candidate: EvidenceProliferationCandidate,
): string {
  const sourceEvidence = sourceEvidenceFromCandidate(candidate);
  const sourceLabel =
    String(sourceEvidence.label || sourceEvidence.source_label || "").trim();
  const targetLabel = String(candidate.label || "").trim();
  const normalizedSource = normalizeEvidenceLabel(sourceLabel);
  const normalizedTarget = normalizeEvidenceLabel(targetLabel);

  if (
    sourceLabel &&
    normalizedSource &&
    normalizedSource !== normalizedTarget &&
    !["object", "person", "track"].includes(normalizedSource)
  ) {
    return sourceLabel;
  }
  return (
    governedOverlayLabel(targetLabel) ||
    governedOverlayLabel(sourceLabel) ||
    `Review Narrative Agent ${Math.round(candidateProbability(candidate) * 100)}%`
  );
}

function isInteractiveElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return Boolean(
    target.closest("input, textarea, select, button, [contenteditable='true']"),
  );
}

function isManualProliferationCandidate(candidate: EvidenceProliferationCandidate): boolean {
  return candidate.source_panel === "manual_visual_annotations" ||
    candidate.source_kind === "manual_annotation" ||
    candidate.source_kind === "manual_correction";
}

function isKnownVerifiedProliferationCandidate(
  candidate: EvidenceProliferationCandidate,
): boolean {
  return (
    candidate.source_verification_class === "known_verified_sample" ||
    isManualProliferationCandidate(candidate) ||
    ["visual_sample_cloud", "audio_panel", "source_samples", "source_media_metadata"].includes(
      String(candidate.source_panel || ""),
    )
  );
}

function candidateSourceStart(candidate: EvidenceProliferationCandidate): number | null {
  const direct = Number(candidate.time?.start);
  if (Number.isFinite(direct)) {
    return direct;
  }
  for (const anchor of candidate.source_anchors || []) {
    const interval = anchor.time_interval as
      | { start_seconds?: number | string; start_ms?: number | string }
      | undefined;
    const seconds = Number(interval?.start_seconds);
    if (Number.isFinite(seconds)) {
      return seconds;
    }
    const ms = Number(interval?.start_ms);
    if (Number.isFinite(ms)) {
      return ms / 1000;
    }
  }
  return null;
}

function candidateHasSourceBBox(candidate: EvidenceProliferationCandidate): boolean {
  if (candidate.source_navigation?.has_bbox) {
    return true;
  }
  return (candidate.source_anchors || []).some((anchor) => anchor.anchor_type === "bbox");
}

function candidateVerificationLabel(candidate: EvidenceProliferationCandidate): string {
  if (isKnownVerifiedProliferationCandidate(candidate)) {
    return "known verified";
  }
  if (candidateSourceStart(candidate) !== null || candidateHasSourceBBox(candidate)) {
    return "unknown navigable";
  }
  return "unknown profile";
}

function orderVisibleProliferationCandidates(
  candidates: EvidenceProliferationCandidate[],
): EvidenceProliferationCandidate[] {
  return [...candidates].sort((left, right) => {
    const leftKnown = isKnownVerifiedProliferationCandidate(left);
    const rightKnown = isKnownVerifiedProliferationCandidate(right);
    if (leftKnown !== rightKnown) {
      return leftKnown ? -1 : 1;
    }
    const leftNavigable = candidateSourceStart(left) !== null || candidateHasSourceBBox(left);
    const rightNavigable = candidateSourceStart(right) !== null || candidateHasSourceBBox(right);
    if (leftNavigable !== rightNavigable) {
      return leftNavigable ? -1 : 1;
    }
    return candidateProbability(right) - candidateProbability(left);
  });
}

function parsePreciseTimeInput(value: string): number | null {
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

function getOverlayStackRank(
  modality: OverlayBox["modality"],
  normalizedBox: DraftBox,
): number {
  const area = clamp(Math.max(0.000001, normalizedBox.w * normalizedBox.h), 0, 1);
  const specificity =
    modality === "expression"
      ? 4000
      : modality === "ocr"
        ? 3000
        : modality === "manual"
          ? 2000
          : 1000;
  const smallBoxPriority = Math.round((1 - area) * 900);
  return specificity + smallBoxPriority;
}

function classifyShotSize(heightRatio: number, widthRatio: number): string {
  if (heightRatio >= 0.9 || widthRatio >= 0.75) {
    return "extreme close-up";
  }
  if (heightRatio >= 0.72 || widthRatio >= 0.58) {
    return "close-up";
  }
  if (heightRatio >= 0.58) {
    return "cowboy shot";
  }
  if (heightRatio >= 0.42) {
    return "medium close-up";
  }
  if (heightRatio >= 0.28) {
    return "medium shot";
  }
  if (heightRatio >= 0.12) {
    return "long shot";
  }
  return "extreme long shot";
}

function zoneForPoint(
  x: number,
  y: number,
  width: number,
  height: number,
): "left" | "center" | "right" | "upper" | "middle" | "lower" {
  if (x < width / 3) {
    return "left";
  }
  if (x > (width * 2) / 3) {
    return "right";
  }
  if (y < height / 3) {
    return "upper";
  }
  if (y > (height * 2) / 3) {
    return "lower";
  }
  return "center";
}

function classifyToneFamilyFromRgb(red: number, green: number, blue: number): string {
  const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
  if (spread < 18) {
    if (Math.max(red, green, blue) < 70) {
      return "dark neutral";
    }
    if (Math.max(red, green, blue) > 190) {
      return "light neutral";
    }
    return "neutral";
  }
  if (green >= blue && green >= red) {
    return "green";
  }
  if (blue >= green && blue >= red) {
    return "blue-cyan";
  }
  if (red >= green && red >= blue) {
    return "red-magenta";
  }
  return "mixed";
}

function classifyBrightnessBand(value: number): string {
  if (value < 70) {
    return "dark";
  }
  if (value < 170) {
    return "mid";
  }
  return "bright";
}

function classifySaturationBand(red: number, green: number, blue: number): string {
  const maxValue = Math.max(red, green, blue);
  const minValue = Math.min(red, green, blue);
  const saturation = maxValue === 0 ? 0 : ((maxValue - minValue) / maxValue) * 255;
  if (saturation < 40) {
    return "low";
  }
  if (saturation < 110) {
    return "moderate";
  }
  return "high";
}

function dedupeTimelinePoints(values: number[], duration: number): number[] {
  const seen = new Set<number>();
  return values
    .filter((value) => Number.isFinite(value) && value >= 0 && duration > 0)
    .map((value) => Number(value.toFixed(1)))
    .filter((value) => {
      if (seen.has(value)) {
        return false;
      }
      seen.add(value);
      return true;
    });
}

function dedupeAudioTimelineMarkers(
  markers: AudioTimelineMarker[],
  duration: number,
): AudioTimelineMarker[] {
  const seen = new Set<string>();
  return markers
    .filter(
      (marker) =>
        Number.isFinite(marker.time) && marker.time >= 0 && duration > 0,
    )
    .map((marker) => ({
      ...marker,
      time: Number(marker.time.toFixed(1)),
    }))
    .filter((marker) => {
      const bucket = `${marker.colorClass}:${marker.time.toFixed(1)}`;
      if (seen.has(bucket)) {
        return false;
      }
      seen.add(bucket);
      return true;
    });
}

function normalizeOverlayText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function isLikelyGraphicText(text: string, confidence: number): boolean {
  const cleaned = normalizeOverlayText(text);
  if (!cleaned) {
    return false;
  }

  const alphaNum = cleaned.replace(/[^0-9A-Za-zÀ-ÿ]/g, "");
  if (alphaNum.length < 2) {
    return false;
  }

  const upperCompact = /^[A-Z0-9]{2,8}$/.test(cleaned);
  if (upperCompact && confidence >= 0.22) {
    return true;
  }

  if (confidence < 0.38) {
    return false;
  }

  const alphaNumRatio = alphaNum.length / Math.max(cleaned.length, 1);
  return alphaNumRatio >= 0.55;
}

function bboxLooksLikeOverlayGraphic(
  bbox: NonNullable<OCR["bbox"]>,
  videoWidth: number,
  videoHeight: number,
  confidence: number,
): boolean {
  const x = bbox.x ?? 0;
  const y = bbox.y ?? 0;
  const w = bbox.w ?? 0;
  const h = bbox.h ?? 0;
  const areaShare = (w * h) / Math.max(videoWidth * videoHeight, 1);
  const nearTop = y <= videoHeight * 0.24;
  const nearBottom = y + h >= videoHeight * 0.72;
  const nearLeft = x <= videoWidth * 0.18;
  const nearRight = x + w >= videoWidth * 0.82;

  if (areaShare <= 0.000015 || areaShare >= 0.08) {
    return false;
  }

  if (confidence >= 0.72) {
    return true;
  }

  return nearTop || nearBottom || nearLeft || nearRight;
}

function buildLocalOCROverlays(
  items: OCR[],
  currentTime: number,
  videoWidth: number,
  videoHeight: number,
): OCR[] {
  const candidates = items
    .filter(
      (item) =>
        item.bbox?.x !== undefined &&
        item.bbox?.y !== undefined &&
        item.bbox?.w !== undefined &&
        item.bbox?.h !== undefined &&
        item.timestamp <= currentTime + 0.06 &&
        currentTime - item.timestamp <= 0.55 &&
        isLikelyGraphicText(item.text, item.confidence) &&
        bboxLooksLikeOverlayGraphic(
          item.bbox,
          videoWidth,
          videoHeight,
          item.confidence,
        ),
    )
    .sort(
      (left, right) =>
        (right.confidence || 0) - (left.confidence || 0) ||
        Math.abs(left.timestamp - currentTime) - Math.abs(right.timestamp - currentTime),
    );

  const accepted: OCR[] = [];
  for (const item of candidates) {
    const duplicate = accepted.find((existing) => {
      const left = existing.bbox;
      const right = item.bbox;
      if (!left || !right) {
        return false;
      }
      const sameText =
        normalizeOverlayText(existing.text).toLowerCase() ===
        normalizeOverlayText(item.text).toLowerCase();
      const horizontalGap = Math.abs((left.x ?? 0) - (right.x ?? 0));
      const verticalGap = Math.abs((left.y ?? 0) - (right.y ?? 0));
      return sameText && horizontalGap <= 40 && verticalGap <= 24;
    });
    if (!duplicate) {
      accepted.push(item);
    }
  }

  return accepted.slice(0, 8);
}

function calculateObjectBBoxCenterDistance(
  left?: DetectedObject["bbox"],
  right?: DetectedObject["bbox"],
): number {
  if (
    !left ||
    !right ||
    left.x1 === undefined ||
    left.y1 === undefined ||
    left.x2 === undefined ||
    left.y2 === undefined ||
    right.x1 === undefined ||
    right.y1 === undefined ||
    right.x2 === undefined ||
    right.y2 === undefined
  ) {
    return Number.POSITIVE_INFINITY;
  }

  const leftCx = (left.x1 + left.x2) / 2;
  const leftCy = (left.y1 + left.y2) / 2;
  const rightCx = (right.x1 + right.x2) / 2;
  const rightCy = (right.y1 + right.y2) / 2;
  return Math.hypot(leftCx - rightCx, leftCy - rightCy);
}

function calculateObjectBBoxIoU(
  left?: DetectedObject["bbox"],
  right?: DetectedObject["bbox"],
): number {
  if (
    !left ||
    !right ||
    left.x1 === undefined ||
    left.y1 === undefined ||
    left.x2 === undefined ||
    left.y2 === undefined ||
    right.x1 === undefined ||
    right.y1 === undefined ||
    right.x2 === undefined ||
    right.y2 === undefined
  ) {
    return 0;
  }

  const intersectX1 = Math.max(left.x1, right.x1);
  const intersectY1 = Math.max(left.y1, right.y1);
  const intersectX2 = Math.min(left.x2, right.x2);
  const intersectY2 = Math.min(left.y2, right.y2);
  const intersectWidth = Math.max(0, intersectX2 - intersectX1);
  const intersectHeight = Math.max(0, intersectY2 - intersectY1);
  const intersection = intersectWidth * intersectHeight;
  if (intersection <= 0) {
    return 0;
  }

  const leftArea = Math.max(0, (left.x2 - left.x1) * (left.y2 - left.y1));
  const rightArea = Math.max(0, (right.x2 - right.x1) * (right.y2 - right.y1));
  const union = leftArea + rightArea - intersection;
  return union > 0 ? intersection / union : 0;
}

function buildLocalObjectOverlays(
  items: DetectedObject[],
  currentTime: number,
): DetectedObject[] {
  const candidates = items.filter(
    (item) => {
      if (
        item.bbox?.x1 === undefined ||
        item.bbox?.y1 === undefined ||
        item.bbox?.x2 === undefined ||
        item.bbox?.y2 === undefined ||
        (item.confidence || 0) < getObjectFallbackConfidenceThreshold(item.class_name)
      ) {
        return false;
      }

      const start = item.startTimestamp ?? item.timestamp;
      const end = item.endTimestamp ?? item.timestamp;
      if (typeof start !== "number" || typeof end !== "number") {
        return false;
      }
      const spanStart = Math.min(start, end);
      const spanEnd = Math.max(start, end);
      if (spanEnd - spanStart > 0.001) {
        return (
          currentTime >= spanStart &&
          currentTime <= spanEnd + MANUAL_INTERVAL_EDGE_TOLERANCE_SECONDS
        );
      }
      const pointTime = item.timestamp ?? spanStart;
      return (
        currentTime >= pointTime &&
        currentTime <= pointTime + MANUAL_POINT_VISIBILITY_SECONDS
      );
    },
  );

  if (candidates.length === 0) {
    return [];
  }

  const sorted = [...candidates].sort(
    (left, right) =>
      Math.abs(left.timestamp - currentTime) - Math.abs(right.timestamp - currentTime) ||
      (right.confidence || 0) - (left.confidence || 0),
  );
  const accepted: DetectedObject[] = [];

  for (const item of sorted) {
    const duplicateIndex = accepted.findIndex((existing) => {
      if (existing.class_name !== item.class_name) {
        return false;
      }

      const iou = calculateObjectBBoxIoU(existing.bbox, item.bbox);
      const distance = calculateObjectBBoxCenterDistance(existing.bbox, item.bbox);
      return iou >= 0.45 || (item.class_name !== "person" && distance <= 70);
    });

    if (duplicateIndex >= 0) {
      const existing = accepted[duplicateIndex];
      const existingCount = existing.occurrenceCount || 1;
      const itemCount = item.occurrenceCount || 1;
      const duplicateTrackIds = new Set(
        [
          ...(((existing as any).duplicateTrackIds as Array<number | string> | undefined) || []),
          existing.trackId,
          item.trackId,
        ].filter((value) => value !== undefined && value !== null),
      );
      const stronger = (item.confidence || 0) > (existing.confidence || 0) ? item : existing;
      accepted[duplicateIndex] = {
        ...stronger,
        occurrenceCount: existingCount + itemCount,
        displayLabel:
          item.class_name === "person"
            ? undefined
            : governedOverlayLabel(stronger.displayLabel) || stronger.class_name,
        ...(duplicateTrackIds.size > 0
          ? { duplicateTrackIds: Array.from(duplicateTrackIds) }
          : {}),
      } as DetectedObject;
      continue;
    }

    accepted.push(
      isFallbackPersonDetection(item)
        ? {
            ...item,
            displayLabel: governedOverlayLabel(item.displayLabel),
          }
        : item.class_name === "person"
        ? {
            ...item,
            displayLabel: governedOverlayLabel(item.displayLabel),
          }
        : item,
    );
  }

  return accepted
    .filter((item) => {
      const bbox = item.bbox;
      if (
        !bbox ||
        bbox.x1 === undefined ||
        bbox.y1 === undefined ||
        bbox.x2 === undefined ||
        bbox.y2 === undefined
      ) {
        return false;
      }

      const width = Math.max(0, bbox.x2 - bbox.x1);
      const height = Math.max(0, bbox.y2 - bbox.y1);
      const area = width * height;
      const frameArea = 1920 * 1080;
      const areaShare = area / frameArea;

      if (item.class_name !== "person" && areaShare > 0.14) {
        return false;
      }

      if (item.class_name === "person" && areaShare > 0.42) {
        return false;
      }

      return true;
    })
    .sort(
      (left, right) =>
        (right.confidence || 0) - (left.confidence || 0) ||
        Math.abs(left.timestamp - currentTime) - Math.abs(right.timestamp - currentTime),
    )
    .slice(0, 8);
}

function findNearbyFaces(
  faceResults: any,
  currentTime: number,
): Array<{ x: number; y: number; w: number; h: number; timestamp: number }> {
  const frames = faceResults?.frames ?? [];
  if (!Array.isArray(frames)) {
    return [];
  }

  return frames
    .filter((frame: any) => {
      const t = typeof frame?.source_timestamp === "number" ? frame.source_timestamp : undefined;
      return (
        t !== undefined &&
        t <= currentTime + 0.06 &&
        currentTime - t <= 0.55
      );
    })
    .flatMap((frame: any) =>
      (frame.faces ?? [])
        .filter((face: any) => {
          const region = face?.region;
          if (
            !region ||
            region.x === undefined ||
            region.y === undefined ||
            region.w === undefined ||
            region.h === undefined
          ) {
            return false;
          }
          const warningCodes = new Set((face?.warnings ?? []).map((warning: any) => warning.code));
          return !warningCodes.has("LOW_FACE_CONFIDENCE");
        })
        .map((face: any) => ({
          x: Number(face.region.x),
          y: Number(face.region.y),
          w: Number(face.region.w),
          h: Number(face.region.h),
          timestamp: typeof frame?.source_timestamp === "number" ? frame.source_timestamp : currentTime,
        })),
    );
}

function personBoxMatchesFace(
  person: DetectedObject,
  face: { x: number; y: number; w: number; h: number },
): boolean {
  const bbox = person.bbox;
  if (
    !bbox ||
    bbox.x1 === undefined ||
    bbox.y1 === undefined ||
    bbox.x2 === undefined ||
    bbox.y2 === undefined
  ) {
    return false;
  }

  const faceCx = face.x + face.w / 2;
  const faceCy = face.y + face.h / 2;
  const padX = (bbox.x2 - bbox.x1) * 0.2;
  const padY = (bbox.y2 - bbox.y1) * 0.2;

  return (
    faceCx >= bbox.x1 - padX &&
    faceCx <= bbox.x2 + padX &&
    faceCy >= bbox.y1 - padY &&
    faceCy <= bbox.y2 + padY
  );
}

function refinePersonOverlaysWithFaces(
  objects: DetectedObject[],
  nearbyFaces: Array<{ x: number; y: number; w: number; h: number; timestamp: number }>,
): DetectedObject[] {
  if (nearbyFaces.length === 0) {
    return objects;
  }

  const refined = objects.map((item) => {
    if (item.class_name !== "person") {
      return item;
    }

    const match = nearbyFaces.find((face) => personBoxMatchesFace(item, face));
    if (!match || !item.bbox) {
      return item;
    }

    const x1 = Math.min(item.bbox.x1 ?? match.x, match.x);
    const y1 = Math.min(item.bbox.y1 ?? match.y, match.y);
    const x2 = Math.max(item.bbox.x2 ?? match.x + match.w, match.x + match.w);
    const y2 = Math.max(item.bbox.y2 ?? match.y + match.h, match.y + match.h);

    return {
      ...item,
      bbox: { x1, y1, x2, y2 },
      displayLabel: governedOverlayLabel(item.displayLabel),
    };
  });

  const unmatchedFaces = nearbyFaces.filter(
    (face) => !refined.some((item) => item.class_name === "person" && personBoxMatchesFace(item, face)),
  );

  const synthesizedPeople = unmatchedFaces.map((face, index) => ({
    timestamp: face.timestamp,
    class_id: 0,
    class_name: "person",
    confidence: 0.55,
    bbox: {
      x1: Math.max(0, face.x - face.w * 0.6),
      y1: Math.max(0, face.y - face.h * 0.25),
      x2: face.x + face.w * 1.6,
      y2: face.y + face.h * 3.4,
    },
    displayLabel: undefined,
  })) as DetectedObject[];

  return [...refined, ...synthesizedPeople];
}

function alignActiveObjectLabelsWithGroupedTracks(
  activeObjects: DetectedObject[],
  groupedObjects: DetectedObject[],
  currentTime: number,
): DetectedObject[] {
  return activeObjects.map((item) => {
    const rawLabel = item.raw_class_name || item.class_name;
    const candidates = groupedObjects
      .filter((grouped) => {
        const groupedRawLabel = grouped.raw_class_name || grouped.class_name;
        const start = grouped.startTimestamp ?? grouped.timestamp ?? 0;
        const end = grouped.endTimestamp ?? grouped.timestamp ?? start;
        return (
          groupedRawLabel === rawLabel &&
          currentTime >= start &&
          currentTime <= end + MANUAL_INTERVAL_EDGE_TOLERANCE_SECONDS
        );
      })
      .map((grouped) => ({
        grouped,
        iou: calculateObjectBBoxIoU(grouped.bbox, item.bbox),
        distance: calculateObjectBBoxCenterDistance(grouped.bbox, item.bbox),
      }))
      .sort((left, right) => {
        if (right.iou !== left.iou) {
          return right.iou - left.iou;
        }
        if (left.distance !== right.distance) {
          return left.distance - right.distance;
        }
        const leftStart = left.grouped.startTimestamp ?? left.grouped.timestamp ?? 0;
        const rightStart = right.grouped.startTimestamp ?? right.grouped.timestamp ?? 0;
        return leftStart - rightStart;
      });

    const best = candidates[0]?.grouped;
    if (!best?.displayLabel) {
      return item;
    }

    return {
      ...item,
      displayLabel: governedOverlayLabel(best.displayLabel),
      trackId: item.trackId ?? best.trackId,
      startTimestamp: item.startTimestamp ?? best.startTimestamp,
      endTimestamp: item.endTimestamp ?? best.endTimestamp,
      raw_class_name: item.raw_class_name ?? best.raw_class_name,
    };
  });
}

function formatCompareSourceLabel(
  sourceName: string | undefined,
  fallback: string,
): string {
  return sourceName || fallback;
}

export default function VideoPanel() {
  const { openPanel } = useLayoutHost();
  const [videoId, setVideoId] = useState("");
  const mediaClockTicket = useSourceClockTicket(videoId);
  const sourceTimebase = getActiveSourceClockContext()?.timebase;
  const nominalFrameStep = sourceTimebase?.fps && sourceTimebase.fps > 0 ? 1 / sourceTimebase.fps : null;
  const frameStepLabel = sourceTimebase?.frame_rate_mode === "constant" ? "frame" : "nominal frame";
  const [metadata, setMetadata] = useState<VideoMetadata | null>(null);
  const [analysisData, setAnalysisData] = useState<AnalysisData | null>(null);
  const [mediaRefreshNonce, setMediaRefreshNonce] = useState(0);
  const [correctionRefreshNonce, setCorrectionRefreshNonce] = useState(0);
  const [videoTimeLine, setVideoTimeLine] = useState<number>(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [backendProjectionBySubject, setBackendProjectionBySubject] = useState<
    Record<string, ProjectedSubjectState>
  >({});
  const [duration, setDuration] = useState(0);
  const [frameReadyTime, setFrameReadyTime] = useState<number | null>(null);
  const [renderedVideoRect, setRenderedVideoRect] =
    useState<VideoContentRect | null>(null);
  const [overlayToggles, setOverlayToggles] = useState<
    Record<OverlayToggleKey, boolean>
  >({
    objects: true,
    ocr: false,
    expressions: false,
    manual: true,
  });
  const [shotSizeOpen, setShotSizeOpen] = useState(false);
  const [frameClassOpen, setFrameClassOpen] = useState(false);
  const [spatialScanOpen, setSpatialScanOpen] = useState(false);
  const [textGraphicOpen, setTextGraphicOpen] = useState(false);
  const [humanPresenceOpen, setHumanPresenceOpen] = useState(false);
  const [marginScanOpen, setMarginScanOpen] = useState(false);
  const [cornerScanOpen, setCornerScanOpen] = useState(false);
  const [depthScanOpen, setDepthScanOpen] = useState(false);
  const [lightingOpen, setLightingOpen] = useState(false);
  const [toneScanOpen, setToneScanOpen] = useState(false);
  const [colorRegimeOpen, setColorRegimeOpen] = useState(false);
  const [visualClutterOpen, setVisualClutterOpen] = useState(false);
  const [motionScanOpen, setMotionScanOpen] = useState(false);
  const [transitionScanOpen, setTransitionScanOpen] = useState(false);
  const closeVisualCueInspectors = React.useCallback(() => {
    setShotSizeOpen(false);
    setFrameClassOpen(false);
    setSpatialScanOpen(false);
    setTextGraphicOpen(false);
    setHumanPresenceOpen(false);
    setMarginScanOpen(false);
    setCornerScanOpen(false);
    setDepthScanOpen(false);
    setLightingOpen(false);
    setColorRegimeOpen(false);
    setVisualClutterOpen(false);
    setMotionScanOpen(false);
    setTransitionScanOpen(false);
    setToneScanOpen(false);
  }, []);
  const [liveToneSample, setLiveToneSample] = useState<{
    timestamp: number;
    frame_class?: string;
    dominant_tone?: string;
    overall_brightness?: number;
    overall_saturation?: number;
    frame_diff?: number;
    tone_shift?: number;
    motion_level?: string;
    transition_hint?: string;
    zones: Record<
      string,
      {
        dominant_tone: string;
        brightness_band: string;
        saturation_band: string;
        brightness_value?: number;
        rgb?: [number, number, number];
      }
    >;
  } | null>(null);
  const [singleSourceMarks, setSingleSourceMarks] = useState<SingleSourceMarks>(
    {},
  );
  const [compareAnchor, setCompareAnchor] = useState<CompareAnchor | null>(null);
  const [showCompareInPanel, setShowCompareInPanel] = useState(false);
  const [linkedComparePlayback, setLinkedComparePlayback] = useState(true);
  const [compareSource, setCompareSource] = useState<CompareVideoSource | null>(null);
  const [mediaFrameFullscreen, setMediaFrameFullscreen] = useState(false);
  const [primaryPlaying, setPrimaryPlaying] = useState(false);
  const [primaryPlaybackRate, setPrimaryPlaybackRate] = useState(1);
  const [selectedOverlayKey, setSelectedOverlayKey] = useState<string | null>(null);
  const [focusedAudioEvidence, setFocusedAudioEvidence] =
    useState<FocusedAudioEvidence | null>(null);
  const [focusedTranscriptEvidence, setFocusedTranscriptEvidence] =
    useState<FocusedTranscriptEvidence | null>(null);
  const [pendingGovernedBBoxFocus, setPendingGovernedBBoxFocus] =
    useState<GovernedBBoxFocus | null>(null);
  const [behavioralForensicFocus, setBehavioralForensicFocus] =
    useState<BehavioralForensicFocus | null>(null);
  const [behavioralForensicProfile, setBehavioralForensicProfile] =
    useState<BehavioralForensicProfile | null>(() => {
      const retained = eventBus.getLast<{ videoId: string; profile: BehavioralForensicProfile }>("behavioralForensicProfileChanged");
      return retained?.videoId === videoId ? retained.profile : null;
    });
  const [activeOverlayEditorKey, setActiveOverlayEditorKey] = useState<string | null>(null);
  const [selectedOverlaySnapshot, setSelectedOverlaySnapshot] =
    useState<OverlayBox | null>(null);
  const [selectedWorkspaceAnnotationId, setSelectedWorkspaceAnnotationId] = useState<
    string | null
  >(null);
  const [activeEvidenceNavigation, setActiveEvidenceNavigation] =
    useState<EvidenceNavigationState | null>(null);
  const [selectedIndicationEdits, setSelectedIndicationEdits] = useState<
    Record<string, SelectedIndicationEdit>
  >({});
  const [selectedOverlayScrub, setSelectedOverlayScrub] = useState<{
    overlayKey: string;
    value: number;
    active: boolean;
  } | null>(null);
  const [selectedOverlayTimeDrag, setSelectedOverlayTimeDrag] = useState<{
    overlayKey: string;
    start: number;
  } | null>(null);
  const [selectedTimeInputDrafts, setSelectedTimeInputDrafts] = useState<
    Record<string, string>
  >({});
  const [selectedOverlayOverdrafts, setSelectedOverlayOverdrafts] = useState<
    Record<string, boolean>
  >({});
  const [selectedOverlayTimelinePadding, setSelectedOverlayTimelinePadding] = useState<
    Record<string, { before: number; after: number }>
  >({});
  const [selectedOverlayContinuationSeconds, setSelectedOverlayContinuationSeconds] = useState<
    Record<string, number>
  >({});
  const [overlayGeometryDrafts, setOverlayGeometryDrafts] = useState<
    Record<string, OverlayGeometryDraft>
  >({});
  const overlayGeometryDraftsRef = React.useRef<Record<string, OverlayGeometryDraft>>({});
  const [overlayGeometryDrag, setOverlayGeometryDrag] =
    useState<OverlayGeometryDrag | null>(null);
  const [pendingOverlayGeometryAutoSave, setPendingOverlayGeometryAutoSave] =
    useState<PendingOverlayGeometryAutoSave | null>(null);
  const [selectedOverlayProliferation, setSelectedOverlayProliferation] = useState<
    Record<string, ProliferationLauncherState>
  >({});
  const [pendingObjectOverlayEdit, setPendingObjectOverlayEdit] =
    useState<PendingObjectOverlayEdit | null>(null);
  const [localObjectLabelOverrides, setLocalObjectLabelOverrides] = useState<
    LocalObjectLabelOverride[]
  >([]);
  const [storedProliferationMatches, setStoredProliferationMatches] = useState<
    StoredProliferationMatch[]
  >(() => loadStoredProliferationMatches());
  const [annotationWorkspaceActive, setAnnotationWorkspaceActive] = useState(false);
  const [nativeAnnotationMode, setNativeAnnotationMode] = useState(false);
  const [forensicRoiMode, setForensicRoiMode] = useState(false);
  const [forensicRoiIntent, setForensicRoiIntent] =
    useState<ForensicRoiIntent>("identification");
  const [forensicRoiMenu, setForensicRoiMenu] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [draftBox, setDraftBox] = useState<DraftBox | null>(null);
  const [lockedForensicRoiBox, setLockedForensicRoiBoxState] =
    useState<LockedForensicRoi | null>(null);
  const [draftTimestamp, setDraftTimestamp] = useState<number | null>(null);
  const [draftStartPoint, setDraftStartPoint] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [forensicRoiDragOffset, setForensicRoiDragOffset] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [nativeAnnotationDraft, setNativeAnnotationDraft] =
    useState<ManualAnnotationDraft>({
      category: "OBJ",
      subcategory: "Object label",
      readyLabel: "",
      label: "",
      mediaGenreParent: "",
      situationalGenreParent: "",
      identityAffirmation: "",
      roleAffirmation: "",
      audioFoleyNote: "",
      openNote: "",
    });
  const [nativeSaveMessage, setNativeSaveMessage] = useState<string | null>(null);
  const indicationSaveInFlightRef = React.useRef<Set<string>>(new Set());
  const [droppedEvidencePickerOpen, setDroppedEvidencePickerOpen] = useState(false);
  const [selectedDroppedEvidenceId, setSelectedDroppedEvidenceId] = useState<string>("");

  const setLockedForensicRoiBox = React.useCallback(
    (value: DraftBox | LockedForensicRoi | null) => {
      if (!value) {
        setLockedForensicRoiBoxState(null);
        return;
      }
      if ("box" in value) {
        setLockedForensicRoiBoxState(value);
        return;
      }
      setLockedForensicRoiBoxState({
        box: value,
        videoId,
        time: Number((draftTimestamp ?? currentTime).toFixed(3)),
      });
    },
    [currentTime, draftTimestamp, videoId],
  );

  const visibleLockedForensicRoiBox = useMemo(() => {
    if (!lockedForensicRoiBox) {
      return null;
    }
    if (lockedForensicRoiBox.videoId && lockedForensicRoiBox.videoId !== videoId) {
      return null;
    }
    if (
      typeof lockedForensicRoiBox.time === "number" &&
      Math.abs(currentTime - lockedForensicRoiBox.time) > 1
    ) {
      return null;
    }
    return lockedForensicRoiBox.box;
  }, [currentTime, lockedForensicRoiBox, videoId]);

  const lastObjectUrl = React.useRef<string | null>(null);
  const lastCompareObjectUrl = React.useRef<string | null>(null);
  const lastBroadcastTimeRef = React.useRef<number>(-1);
  const pendingSourceTimeRef = React.useRef(0);
  const startupClockPinnedRef = React.useRef(true);
  const navigationRequestedAtRef = React.useRef(0);
  const loadedVideoIdRef = React.useRef("");
  const compareSyncLockRef = React.useRef(false);
  const [isLoading, setIsLoading] = useState(true);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [blobMissing, setBlobMissing] = useState<boolean>(false);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const compareVideoRef = React.useRef<HTMLVideoElement | null>(null);
  const mediaFrameRef = React.useRef<HTMLDivElement | null>(null);
  const overlayArmedRef = React.useRef(false);
  const activeLoadTokenRef = React.useRef(0);
  const videoFrameCallbackIdRef = React.useRef<number | null>(null);
  const nativeOverlayRef = React.useRef<HTMLDivElement | null>(null);
  const frameReadyTimeRef = React.useRef<number | null>(null);
  const usesFrameCallbackRef = React.useRef(false);
  const bboxNavigationPauseLockRef = React.useRef(false);
  const bboxNavigationPauseReleaseRef = React.useRef<number | null>(null);
  const previousToneProbeRef = React.useRef<{
    overallBrightness: number;
    overallSaturation: number;
    dominantTone: string;
    zoneTones: Record<string, string>;
    zoneRgb: Record<string, [number, number, number]>;
  } | null>(null);

  const loadVideoSource = React.useCallback(async (analysisId: string) => {
    const nextMetadata = await VideoService.get(analysisId);
    if (nextMetadata.sourceVideoExists) {
      const sourceUrl = apiService.getDownloadUrl(analysisId, "source_video");
      return {
        metadata: nextMetadata,
        // A fresh URL forces Chrome to remount a source that previously stalled at
        // HAVE_NOTHING instead of retaining an inert element with 0 duration.
        videoUrl: `${sourceUrl}${sourceUrl.includes("?") ? "&" : "?"}source_load=${Date.now().toString(36)}`,
        blobMissing: false,
      };
    }

    let blob = await VideoService.getBlob(analysisId);
    if (blob) {
      await saveVideoBlob(analysisId, blob);
    } else {
      blob = await getVideoBlob(analysisId);
    }

    return {
      metadata: nextMetadata,
      videoUrl: blob ? URL.createObjectURL(blob) : null,
      blobMissing: !blob,
    };
  }, []);

  const handleLocateMedia = async () => {
    if (!videoId) {
      return;
    }

    const input = document.createElement("input");
    input.type = "file";
    input.accept = "video/*";
    input.style.display = "none";

    input.onchange = async (event: Event) => {
      const target = event.target as HTMLInputElement | null;
      const selectedFile = target?.files?.[0];
      if (!selectedFile) {
        return;
      }

      try {
        await saveVideoBlob(videoId, selectedFile);

        if (lastObjectUrl.current) {
          URL.revokeObjectURL(lastObjectUrl.current);
          lastObjectUrl.current = null;
        }

        const url = URL.createObjectURL(selectedFile);
        lastObjectUrl.current = url;
        setVideoUrl(url);
        setBlobMissing(false);
        eventBus.emit("mediaLinked", videoId);

        alert(
          "Media located. This video is now linked to the current analysis in this browser.",
        );
      } catch (error) {
        console.error("VideoPanel: Failed to attach located media:", error);
        alert("Could not attach the selected media file.");
      }
    };

    document.body.appendChild(input);
    input.click();
    document.body.removeChild(input);
  };

  const updateRenderedVideoRect = React.useCallback(() => {
    const videoElement = videoRef.current;
    if (!videoElement) {
      setRenderedVideoRect(null);
      return;
    }

    setRenderedVideoRect(getTrueVideoContentRectForElement(videoElement));
  }, []);

  const scheduleRenderedVideoRectUpdate = React.useCallback(() => {
    updateRenderedVideoRect();
    window.requestAnimationFrame(() => updateRenderedVideoRect());
  }, [updateRenderedVideoRect]);

  const applySavedAnnotationCorrections = React.useCallback(
    (savedCorrections: AnnotationCorrections) => {
      setAnalysisData((current) =>
        current
          ? {
              ...current,
              annotationCorrections: savedCorrections,
            }
          : current,
      );
    },
    [],
  );

  const persistSingleSourceMarks = React.useCallback(
    (nextMarks: SingleSourceMarks) => {
      setSingleSourceMarks(nextMarks);
      if (!videoId) {
        return;
      }
      setBrowserStorageItem(
        `${SINGLE_SOURCE_MARKS_KEY_PREFIX}${videoId}`,
        JSON.stringify(nextMarks),
      );
      eventBus.emit("singleSourceMarksChanged", {
        videoId,
        marks: nextMarks,
      });
    },
    [videoId],
  );

  const jumpToTime = React.useCallback((nextTime: number) => {
    const safeTime = clamp(nextTime, 0, duration || Number.MAX_SAFE_INTEGER);
    startupClockPinnedRef.current = false;
    pendingSourceTimeRef.current = safeTime;
    navigationRequestedAtRef.current = Date.now();
    setCurrentTime(safeTime);
    setVideoTimeLine(safeTime);
    if (videoRef.current) {
      videoRef.current.currentTime = safeTime;
    }
    lastBroadcastTimeRef.current = safeTime;
    publishSourceTime(videoId, safeTime);
  }, [duration]);

  const holdVideoPausedForBBoxNavigation = React.useCallback(() => {
    bboxNavigationPauseLockRef.current = true;
    if (bboxNavigationPauseReleaseRef.current !== null) {
      window.clearTimeout(bboxNavigationPauseReleaseRef.current);
    }
    videoRef.current?.pause();
    compareVideoRef.current?.pause();
    window.setTimeout(() => {
      if (!bboxNavigationPauseLockRef.current) {
        return;
      }
      videoRef.current?.pause();
      compareVideoRef.current?.pause();
    }, 0);
    bboxNavigationPauseReleaseRef.current = window.setTimeout(() => {
      videoRef.current?.pause();
      compareVideoRef.current?.pause();
      bboxNavigationPauseLockRef.current = false;
      bboxNavigationPauseReleaseRef.current = null;
    }, 250);
  }, []);

  const nudgeTime = React.useCallback(
    (deltaSeconds: number) => {
      const baseTime = videoRef.current?.currentTime ?? currentTime;
      jumpToTime(baseTime + deltaSeconds);
    },
    [currentTime, jumpToTime],
  );

  const pausePrimaryPlayback = React.useCallback(() => {
    videoRef.current?.pause();
    compareVideoRef.current?.pause();
    setPrimaryPlaying(false);
  }, []);

  const seekByAnalysisStep = React.useCallback(
    (deltaSeconds: number) => {
      pausePrimaryPlayback();
      nudgeTime(deltaSeconds);
    },
    [nudgeTime, pausePrimaryPlayback],
  );

  const togglePrimaryPlayback = React.useCallback(() => {
    const videoElement = videoRef.current;
    if (!videoElement) {
      return;
    }
    if (videoElement.paused || videoElement.ended) {
      videoElement.playbackRate = primaryPlaybackRate;
      void videoElement.play().catch(() => {});
    } else {
      videoElement.pause();
    }
  }, [primaryPlaybackRate]);

  const setAnalysisPlaybackRate = React.useCallback((rate: number) => {
    setPrimaryPlaybackRate(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
    if (compareVideoRef.current) {
      compareVideoRef.current.playbackRate = rate;
    }
  }, []);

  const toggleMediaFrameFullscreen = React.useCallback(() => {
    const frameElement = mediaFrameRef.current;
    if (!frameElement) {
      return;
    }
    if (document.fullscreenElement === frameElement) {
      void document.exitFullscreen?.();
      return;
    }
    void frameElement.requestFullscreen?.();
  }, []);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (!videoId || isInteractiveElement(event.target)) {
        return;
      }
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      if (event.code === "Space") {
        event.preventDefault();
        togglePrimaryPlayback();
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        seekByAnalysisStep(event.shiftKey ? -0.1 : -1);
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        seekByAnalysisStep(event.shiftKey ? 0.1 : 1);
      }
    };
    window.addEventListener("keydown", handler, { capture: true });
    return () => window.removeEventListener("keydown", handler, { capture: true });
  }, [seekByAnalysisStep, togglePrimaryPlayback, videoId]);

  const setSingleSourceMark = React.useCallback(
    (mark: "a" | "b") => {
      persistSingleSourceMarks({
        ...singleSourceMarks,
        [mark]: currentTime,
      });
    },
    [currentTime, persistSingleSourceMarks, singleSourceMarks],
  );

  const scrubSelectedOverlayTo = React.useCallback(
    (overlayKey: string, nextTime: number, minTime = 0, maxTime = duration) => {
      const safeTime = clamp(
        nextTime,
        Math.max(0, minTime),
        Math.max(Math.max(0, minTime), maxTime || duration || Number.MAX_SAFE_INTEGER),
      );
      holdVideoPausedForBBoxNavigation();
      setSelectedOverlayScrub({ overlayKey, value: safeTime, active: true });
      jumpToTime(safeTime);
      holdVideoPausedForBBoxNavigation();
    },
    [duration, holdVideoPausedForBBoxNavigation, jumpToTime],
  );

  const finishSelectedOverlayScrub = React.useCallback(() => {
    setSelectedOverlayScrub((current) =>
      current ? { ...current, active: false } : current,
    );
    holdVideoPausedForBBoxNavigation();
  }, [holdVideoPausedForBBoxNavigation]);

  useEffect(() => {
    if (!selectedOverlayScrub || selectedOverlayScrub.active) {
      return;
    }
    if (Math.abs(currentTime - selectedOverlayScrub.value) > 0.05) {
      return;
    }
    setSelectedOverlayScrub(null);
  }, [currentTime, selectedOverlayScrub]);

  useEffect(() => {
    setSelectedOverlayScrub(null);
  }, [selectedOverlayKey]);

  useEffect(() => {
    if (!selectedOverlayKey) {
      setSelectedWorkspaceAnnotationId(null);
    }
  }, [selectedOverlayKey]);

  const closeSelectedOverlayEditor = React.useCallback((overlayKey: string) => {
    setActiveOverlayEditorKey((current) => (current === overlayKey ? null : current));
    setSelectedOverlayKey((current) => (current === overlayKey ? null : current));
    setSelectedOverlaySnapshot((current) =>
      current?.key === overlayKey ? null : current,
    );
    setSelectedWorkspaceAnnotationId((current) =>
      overlayKey === `manual-${current}` ? null : current,
    );
    setSelectedOverlayScrub((current) =>
      current?.overlayKey === overlayKey ? null : current,
    );
    setSelectedOverlayTimeDrag((current) =>
      current?.overlayKey === overlayKey ? null : current,
    );
    setOverlayGeometryDrafts((current) => {
      if (!current[overlayKey]) {
        return current;
      }
      const next = { ...current };
      delete next[overlayKey];
      return next;
    });
    setSelectedOverlayTimelinePadding((current) => {
      if (!current[overlayKey]) {
        return current;
      }
      const next = { ...current };
      delete next[overlayKey];
      return next;
    });
  }, []);

  useEffect(() => {
    const handler = (payload?: FocusedAudioEvidence) => {
      if (!payload || typeof payload.start !== "number") return;
      if (payload.videoId && payload.videoId !== videoId) {
        setVideoId(payload.videoId);
      }
      setFocusedAudioEvidence({
        ...payload,
        end:
          typeof payload.end === "number" && Number.isFinite(payload.end)
            ? Math.max(payload.start, payload.end)
            : payload.start,
      });
      pausePrimaryPlayback();
      jumpToTime(payload.start);
    };
    eventBus.on("audioEvidenceFocus", handler);
    const retainedFocus = eventBus.getLast<FocusedAudioEvidence>("audioEvidenceFocus");
    if (retainedFocus?.videoId === videoId) handler(retainedFocus);
    return () => eventBus.off("audioEvidenceFocus", handler);
  }, [jumpToTime, pausePrimaryPlayback, videoId]);

  useEffect(() => {
    const handler = (payload?: FocusedTranscriptEvidence) => {
      if (!payload || typeof payload.start !== "number") return;
      if (payload.videoId && payload.videoId !== videoId) {
        setVideoId(payload.videoId);
      }
      setFocusedTranscriptEvidence({
        ...payload,
        end:
          typeof payload.end === "number" && Number.isFinite(payload.end)
            ? Math.max(payload.start, payload.end)
            : payload.start,
      });
      pausePrimaryPlayback();
      jumpToTime(payload.start);
    };
    eventBus.on("transcriptEvidenceFocus", handler);
    const retainedFocus = eventBus.getLast<FocusedTranscriptEvidence>("transcriptEvidenceFocus");
    if (retainedFocus?.videoId === videoId) handler(retainedFocus);
    return () => eventBus.off("transcriptEvidenceFocus", handler);
  }, [jumpToTime, pausePrimaryPlayback, videoId]);

  const clearOverlayEditingWorkspace = React.useCallback((overlayKeys: string[]) => {
    const keys = new Set(overlayKeys.filter(Boolean));
    if (keys.size === 0) {
      return;
    }
    setSelectedOverlayScrub((current) =>
      current && keys.has(current.overlayKey) ? null : current,
    );
    setSelectedOverlayTimeDrag((current) =>
      current && keys.has(current.overlayKey) ? null : current,
    );
    setOverlayGeometryDrafts((current) => {
      const next = { ...current };
      let changed = false;
      keys.forEach((key) => {
        if (next[key]) {
          delete next[key];
          changed = true;
        }
      });
      return changed ? next : current;
    });
    setSelectedOverlayTimelinePadding((current) => {
      const next = { ...current };
      let changed = false;
      keys.forEach((key) => {
        if (next[key]) {
          delete next[key];
          changed = true;
        }
      });
      return changed ? next : current;
    });
    setSelectedOverlayOverdrafts((current) => {
      const next = { ...current };
      let changed = false;
      keys.forEach((key) => {
        if (next[key]) {
          delete next[key];
          changed = true;
        }
      });
      return changed ? next : current;
    });
    setActiveOverlayEditorKey((current) =>
      current && keys.has(current) ? null : current,
    );
  }, []);

  const clearSingleSourceMarks = React.useCallback(() => {
    persistSingleSourceMarks({});
  }, [persistSingleSourceMarks]);

  const setCrossSourceCompareAnchor = React.useCallback(() => {
    if (!videoId) {
      return;
    }

    const nextAnchor = {
      videoId,
      name: metadata?.name || "Selected analysis",
      time: currentTime,
    };
    setBrowserStorageItem(CROSS_SOURCE_COMPARE_KEY, JSON.stringify(nextAnchor));
    setCompareAnchor(nextAnchor);
  }, [currentTime, metadata?.name, videoId]);

  const openCompareAnchor = React.useCallback(() => {
    if (!compareAnchor) {
      return;
    }
    eventBus.emit("videoIdChanged", compareAnchor.videoId);
    publishSourceTime(compareAnchor.videoId, compareAnchor.time);
  }, [compareAnchor]);

  const openCompareView = React.useCallback(() => {
    if (!compareAnchor || !videoId || compareAnchor.videoId === videoId) {
      return;
    }
    setShowCompareInPanel(true);
  }, [compareAnchor, videoId]);

  const clearCompareAnchor = React.useCallback(() => {
    localStorage.removeItem(CROSS_SOURCE_COMPARE_KEY);
    setCompareAnchor(null);
  }, []);

  useEffect(() => {
    const handler = (id: string) => {
      setVideoId(id);
    };
    const contextRequestHandler = () => {
      if (videoId) {
        eventBus.emit("activeAnalysisContext", videoId);
      }
    };
    const correctionHandler = (payload: string | { analysisId: string; corrections?: AnnotationCorrections }) => {
      const id = typeof payload === "string" ? payload : payload.analysisId;
      if (id === videoId) {
        if (typeof payload !== "string" && payload.corrections) {
          setAnalysisData((current) => current ? { ...current, annotationCorrections: payload.corrections } : current);
        } else {
          setCorrectionRefreshNonce((value) => value + 1);
        }
      }
    };
    const sourceMetadataHandler = (
      payload: string | { analysisId?: string; videoId?: string; metadata?: SourceMediaMetadata },
    ) => {
      const id = typeof payload === "string" ? payload : payload.analysisId || payload.videoId;
      if (id !== videoId || typeof payload === "string" || !payload.metadata) return;
      setAnalysisData((current) => current ? {
        ...current,
        metadata: {
          ...current.metadata,
          yoloDetections: current.metadata?.yoloDetections || 0,
          ocrDetections: current.metadata?.ocrDetections || 0,
          sourceMediaMetadata: payload.metadata,
        },
      } : current);
    };
    eventBus.on("videoIdChanged", handler);
    eventBus.on("activeAnalysisContextRequest", contextRequestHandler);
    eventBus.on("analysisCorrectionsChanged", correctionHandler);
    eventBus.on("sourceMediaMetadataChanged", sourceMetadataHandler);
    if (videoId) {
      eventBus.emit("activeAnalysisContext", videoId);
    }
    return () => {
      eventBus.off("videoIdChanged", handler);
      eventBus.off("activeAnalysisContextRequest", contextRequestHandler);
      eventBus.off("analysisCorrectionsChanged", correctionHandler);
      eventBus.off("sourceMediaMetadataChanged", sourceMetadataHandler);
    };
  }, [videoId]);

  useEffect(() => {
    const handler = (payload: { videoId: string; profile: BehavioralForensicProfile }) => {
      if (!payload?.profile || (payload.videoId && videoId && payload.videoId !== videoId)) return;
      setBehavioralForensicProfile(payload.profile);
    };
    const retained = eventBus.getLast<{ videoId: string; profile: BehavioralForensicProfile }>("behavioralForensicProfileChanged");
    if (retained?.videoId === videoId) setBehavioralForensicProfile(retained.profile);
    eventBus.on("behavioralForensicProfileChanged", handler);
    return () => eventBus.off("behavioralForensicProfileChanged", handler);
  }, [videoId]);

  useEffect(() => {
    const handler = (nextVideoTimeLine: number) => {
      // Break the seek-loop race condition that causes playback stuttering.
      // If the incoming time is what we just broadcasted, it is a delayed 
      // React state update catching up to our natural playback.
      if (Math.abs(nextVideoTimeLine - lastBroadcastTimeRef.current) < 0.05) {
        return;
      }
      if (nextVideoTimeLine !== 0) startupClockPinnedRef.current = false;
      pendingSourceTimeRef.current = nextVideoTimeLine;
      navigationRequestedAtRef.current = Date.now();
      setVideoTimeLine(nextVideoTimeLine);
      setCurrentTime(nextVideoTimeLine);
      if (videoRef.current) {
        setFrameReadyTime(null);
        overlayArmedRef.current = false;
        if (Math.abs(videoRef.current.currentTime - nextVideoTimeLine) > 0.01) {
          videoRef.current.currentTime = nextVideoTimeLine;
        }
      }
    };
    const unsubscribeClock = subscribeSourceTime(videoId, handler);
    return () => {
      unsubscribeClock();
    };
  }, [videoId]);

  useEffect(() => {
    const handler = (payload?: {
      videoId?: string;
      annotationId?: string;
      timestamp?: number;
      annotation?: ManualVisualAnnotation;
      resolvedEvidence?: ResolvedEvidenceItem;
      navigationState?: EvidenceNavigationState;
    }) => {
      if (!payload?.annotationId) {
        return;
      }
      const targetVideoId = payload.videoId || videoId;
      if (payload.videoId && payload.videoId !== videoId) {
        setVideoId(payload.videoId);
      }
      if (payload.annotation) {
        setAnalysisData((current) => {
          if (!current) return current;
          return {
            ...current,
            annotationCorrections: upsertMasterSchemaPresenceIntervalForManualAnnotation(
              upsertManualVisualAnnotation(
                current.annotationCorrections,
                payload.annotation as ManualVisualAnnotation,
              ),
              payload.annotation as ManualVisualAnnotation,
              { sourcePanel: "BBox/ROI" },
            ),
          };
        });
      }
      const resolvedEvidence =
        payload.resolvedEvidence ||
        (payload.annotation && targetVideoId
          ? resolveManualVisualEvidence(targetVideoId, payload.annotation)
          : null);
      const navigationState =
        payload.navigationState || buildEvidenceNavigationState(resolvedEvidence);
      setActiveEvidenceNavigation(navigationState);
      const targetTime =
        navigationState.activeEvidenceId && typeof navigationState.activeTime === "number"
          ? navigationState.activeTime
          : typeof payload.timestamp === "number"
            ? payload.timestamp
            : currentTime;
      const overlayKey = `manual-${payload.annotationId}`;
      const nextEdit = payload.annotation
        ? {
            category: payload.annotation.category,
            subcategory:
              payload.annotation.subcategory ||
              getFirstSubcategoryForCategory(payload.annotation.category),
            label: resolveManualVisualDisplayLabel(payload.annotation),
            identityAffirmation: payload.annotation.identity_affirmation || "",
            applyScope:
              ((payload.annotation.metadata_correlation as any)?.apply_scope as BBoxRoiApplyScope) ||
              "this_interval_only",
            quickAnnotations:
              ((payload.annotation.metadata_correlation as any)?.quick_annotations as string[]) ||
              [],
            start: Number((resolvedEvidence?.time.start ?? targetTime).toFixed(3)),
            end: Number(
              (resolvedEvidence?.time.end ?? targetTime + 0.001).toFixed(3),
            ),
            note: payload.annotation.open_note || "",
          }
        : null;
      if (nextEdit) {
        setSelectedIndicationEdits((current) => ({
          ...current,
          [overlayKey]: nextEdit,
        }));
      }
      jumpToTime(targetTime);
      setAnnotationWorkspaceActive(true);
      setNativeAnnotationMode(false);
      setForensicRoiMode(false);
      setSelectedWorkspaceAnnotationId(payload.annotationId);
      setSelectedOverlayKey(overlayKey);
      setActiveOverlayEditorKey(overlayKey);
    };

    eventBus.on("videoIndicationEditOpen", handler);
    return () => {
      eventBus.off("videoIndicationEditOpen", handler);
    };
  }, [currentTime, jumpToTime, videoId]);

  useEffect(() => {
    const handler = (payload?: {
      videoId?: string;
      annotationId?: string;
      overlayKey?: string;
    }) => {
      if (payload?.videoId && payload.videoId !== videoId) {
        return;
      }
      const overlayKey =
        payload?.overlayKey ||
        (payload?.annotationId ? `manual-${payload.annotationId}` : null);
      if (!overlayKey) {
        return;
      }
      closeSelectedOverlayEditor(overlayKey);
    };

    eventBus.on("videoIndicationEditClose", handler);
    return () => {
      eventBus.off("videoIndicationEditClose", handler);
    };
  }, [closeSelectedOverlayEditor, videoId]);

  useEffect(() => {
    const handler = (payload?: PendingObjectOverlayEdit) => {
      if (!payload) {
        return;
      }
      if (payload.videoId && payload.videoId !== videoId) {
        setVideoId(payload.videoId);
      }
      const targetTime =
        typeof payload.timestamp === "number" ? payload.timestamp : currentTime;
      jumpToTime(targetTime);
      setAnnotationWorkspaceActive(true);
      setNativeAnnotationMode(false);
      setForensicRoiMode(false);
      setPendingObjectOverlayEdit(payload);
    };

    eventBus.on("videoObjectIndicationEditOpen", handler);
    return () => {
      eventBus.off("videoObjectIndicationEditOpen", handler);
    };
  }, [currentTime, jumpToTime, videoId]);

  useEffect(() => {
    const handler = (payload?: LocalObjectLabelOverride) => {
      if (!payload?.label) {
        return;
      }
      if (payload.videoId && payload.videoId !== videoId) {
        return;
      }
      setLocalObjectLabelOverrides((current) => {
        const next = current.filter((item) => {
          const sameTrack =
            payload.trackId !== undefined &&
            item.trackId !== undefined &&
            Number(item.trackId) === Number(payload.trackId);
          const sameSource =
            normalizeEvidenceLabel(payload.sourceLabel) &&
            normalizeEvidenceLabel(payload.sourceLabel) ===
              normalizeEvidenceLabel(item.sourceLabel);
          return !(sameTrack || sameSource);
        });
        return [...next, payload];
      });
    };

    eventBus.on("videoObjectLabelOverride", handler);
    return () => {
      eventBus.off("videoObjectLabelOverride", handler);
    };
  }, [videoId]);

  useEffect(() => {
    const handler = (preset: string) => {
      setAnnotationWorkspaceActive(preset === "annotation");
    };
    eventBus.on<string>("workspacePresetChanged", handler);
    return () => {
      eventBus.off<string>("workspacePresetChanged", handler);
    };
  }, []);

  useEffect(() => {
    setStoredProliferationMatches(loadStoredProliferationMatches());
  }, [videoId]);

  useEffect(() => {
    const handler = () => {
      setSelectedOverlayKey(null);
      setActiveOverlayEditorKey(null);
      setNativeSaveMessage(null);
      setForensicRoiMode(false);
      setLockedForensicRoiBox(null);
      setNativeAnnotationMode(true);
      setAnnotationWorkspaceActive(true);
    };

    eventBus.on("nativeAnnotationOpen", handler);
    return () => {
      eventBus.off("nativeAnnotationOpen", handler);
    };
  }, []);

  useEffect(() => {
    const handler = (payload?: ForensicRegionDraftPayload & { intent?: ForensicRoiIntent }) => {
      setNativeAnnotationMode(false);
      setForensicRoiMode(true);
      if (payload?.intent) {
        setForensicRoiIntent(payload.intent);
      }
      const videoElement = videoRef.current;
      const naturalWidth = Math.max(1, videoElement?.videoWidth || 1);
      const naturalHeight = Math.max(1, videoElement?.videoHeight || 1);
      const normalizedRegion = payload?.normalizedRegion
        ? payload.normalizedRegion
        : payload?.region
          ? {
              x: clamp(payload.region.x / naturalWidth, 0, 1),
              y: clamp(payload.region.y / naturalHeight, 0, 1),
              w: clamp(payload.region.w / naturalWidth, 0, 1),
              h: clamp(payload.region.h / naturalHeight, 0, 1),
            }
          : null;
      if (normalizedRegion) {
        const scopedTime =
          typeof payload?.time === "number"
            ? Number(payload.time.toFixed(3))
            : Number(currentTime.toFixed(3));
        setDraftBox(normalizedRegion);
        setLockedForensicRoiBox({
          box: normalizedRegion,
          videoId: payload?.videoId || videoId,
          time: scopedTime,
        });
        setDraftTimestamp(scopedTime);
      } else {
        setDraftTimestamp(null);
      }
      setForensicRoiMenu(null);
      setSelectedOverlayKey(null);
      setActiveOverlayEditorKey(null);
      setDraftStartPoint(null);
      setForensicRoiDragOffset(null);
    };

    eventBus.on("forensicRoiToolOpen", handler);
    return () => {
      eventBus.off("forensicRoiToolOpen", handler);
    };
  }, [currentTime]);

  useEffect(() => {
    const handler = (payload: ForensicRegionDraftPayload) => {
      if (payload?.videoId && payload.videoId !== videoId) {
        return;
      }
      const videoElement = videoRef.current;
      const naturalWidth = Math.max(1, videoElement?.videoWidth || 1);
      const naturalHeight = Math.max(1, videoElement?.videoHeight || 1);
      const normalizedRegion = payload?.normalizedRegion
        ? payload.normalizedRegion
        : payload?.region
          ? {
              x: clamp(payload.region.x / naturalWidth, 0, 1),
              y: clamp(payload.region.y / naturalHeight, 0, 1),
              w: clamp(payload.region.w / naturalWidth, 0, 1),
              h: clamp(payload.region.h / naturalHeight, 0, 1),
            }
          : null;
      if (!normalizedRegion) {
        return;
      }

      setSelectedOverlayKey(null);
      setActiveOverlayEditorKey(null);
      setForensicRoiMode(false);
      setLockedForensicRoiBox(null);
      setNativeAnnotationMode(true);
      setAnnotationWorkspaceActive(true);
      setDraftStartPoint(null);
      const scopedTime =
        typeof payload?.time === "number"
          ? Number(payload.time.toFixed(3))
          : Number(currentTime.toFixed(3));
      setDraftTimestamp(scopedTime);
      setDraftBox(normalizedRegion);
      setLockedForensicRoiBox({
        box: normalizedRegion,
        videoId: payload?.videoId || videoId,
        time: scopedTime,
      });
      setNativeSaveMessage("Forensic ROI loaded into native annotation.");
    };

    eventBus.on("forensicRegionDraftOpen", handler);
    return () => {
      eventBus.off("forensicRegionDraftOpen", handler);
    };
  }, [currentTime, videoId]);

  useEffect(() => {
    const handleVisualCueOpen = (cue: string) => {
      closeVisualCueInspectors();
      switch (cue) {
        case "shot":
          setShotSizeOpen(true);
          break;
        case "frame":
          setFrameClassOpen(true);
          break;
        case "spatial":
          setSpatialScanOpen(true);
          break;
        case "text":
          setTextGraphicOpen(true);
          break;
        case "human":
          setHumanPresenceOpen(true);
          break;
        case "margin":
          setMarginScanOpen(true);
          break;
        case "corner":
          setCornerScanOpen(true);
          break;
        case "depth":
          setDepthScanOpen(true);
          break;
        case "lighting":
          setLightingOpen(true);
          break;
        case "color":
          setColorRegimeOpen(true);
          break;
        case "clutter":
          setVisualClutterOpen(true);
          break;
        case "motion":
          setMotionScanOpen(true);
          break;
        case "transition":
          setTransitionScanOpen(true);
          break;
        case "tone":
          setToneScanOpen(true);
          break;
        default:
          break;
      }
    };

    const handleVisualCueClose = () => {
      closeVisualCueInspectors();
    };

    eventBus.on<string>("visualCueOpen", handleVisualCueOpen);
    eventBus.on("visualCueClose", handleVisualCueClose);
    return () => {
      eventBus.off<string>("visualCueOpen", handleVisualCueOpen);
      eventBus.off("visualCueClose", handleVisualCueClose);
    };
  }, [closeVisualCueInspectors]);

  useEffect(() => {
    const handler = (analysisId: string) => {
      if (!analysisId || analysisId === videoId) {
        setMediaRefreshNonce((value) => value + 1);
      }
    };
    eventBus.on("mediaLinked", handler);
    return () => {
      eventBus.off("mediaLinked", handler);
    };
  }, [videoId]);

  useEffect(() => {
    const handler = (payload: { analysisId: string; blob: Blob }) => {
      if (!payload?.analysisId) {
        return;
      }

      const loadToken = ++activeLoadTokenRef.current;

      if (payload.analysisId !== videoId) {
        setVideoId(payload.analysisId);
      }

      setMetadata(null);
      setAnalysisData(null);
      setCurrentTime(0);
      setVideoTimeLine(0);
      setDuration(0);
      setFrameReadyTime(null);
      lastBroadcastTimeRef.current = -1;
      startupClockPinnedRef.current = true;
      overlayArmedRef.current = false;
      setIsLoading(true);

      if (lastObjectUrl.current) {
        URL.revokeObjectURL(lastObjectUrl.current);
        lastObjectUrl.current = null;
      }

      const url = URL.createObjectURL(payload.blob);
      lastObjectUrl.current = url;
      setVideoUrl(url);
      setBlobMissing(false);
      void Promise.all([
        VideoService.get(payload.analysisId),
        VideoService.getAnalysis(payload.analysisId),
      ])
        .then(([nextMetadata, nextAnalysis]) => {
          if (activeLoadTokenRef.current !== loadToken) {
            return;
          }
          setMetadata(nextMetadata);
          setAnalysisData(nextAnalysis);
          setIsLoading(false);
        })
        .catch(() => {
          if (activeLoadTokenRef.current !== loadToken) {
            return;
          }
          setIsLoading(false);
        });
    };

    eventBus.on("mediaBlobReady", handler);
    return () => {
      eventBus.off("mediaBlobReady", handler);
    };
  }, [videoId]);

  useEffect(() => {
    const loadToken = ++activeLoadTokenRef.current;
    let cancelled = false;
    const sourceChanged = loadedVideoIdRef.current !== videoId;
    const navigationSuppliedSourceTime =
      navigationRequestedAtRef.current > 0 &&
      Date.now() - navigationRequestedAtRef.current < 5000;
    if (sourceChanged && !navigationSuppliedSourceTime) {
      // Opening a source always begins at the head of its analysis array.
      // A fresh saloon-doors navigation transaction is the sole exception: it
      // carries the canonical source beat that the receiving Video leaf must
      // raise instead of erasing it with a zero-time reset.
      pendingSourceTimeRef.current = 0;
      startupClockPinnedRef.current = true;
      setVideoTimeLine(0);
      setCurrentTime(0);
    } else if (!sourceChanged) {
      pendingSourceTimeRef.current = currentTime;
    }

    async function load() {
      if (!videoId) {
        setMetadata(null);
        setAnalysisData(null);
        setVideoUrl(null);
        setBlobMissing(false);
        setCurrentTime(0);
        setVideoTimeLine(0);
        setDuration(0);
        setFrameReadyTime(null);
        lastBroadcastTimeRef.current = -1;
        overlayArmedRef.current = false;
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setBlobMissing(false);

      try {
        // The source shell is foreground navigation. Do not hold it behind
        // analytical artifact hydration, which can be substantial for mature
        // records such as Marcella 1.
        const analysisPromise = VideoService.getAnalysis(videoId);
        const mediaSource = await loadVideoSource(videoId);
        if (cancelled || activeLoadTokenRef.current !== loadToken) {
          if (mediaSource.videoUrl) {
            URL.revokeObjectURL(mediaSource.videoUrl);
          }
          return;
        }
        setMetadata(mediaSource.metadata);
        setCurrentTime(sourceChanged ? 0 : pendingSourceTimeRef.current);
        setVideoTimeLine(sourceChanged ? 0 : pendingSourceTimeRef.current);
        loadedVideoIdRef.current = videoId;
        setDuration(0);
        setFrameReadyTime(null);
        lastBroadcastTimeRef.current = -1;
        overlayArmedRef.current = false;
        if (mediaSource.videoUrl) {
          if (lastObjectUrl.current) {
            URL.revokeObjectURL(lastObjectUrl.current);
            lastObjectUrl.current = null;
          }
          lastObjectUrl.current = mediaSource.videoUrl;
          setVideoUrl(mediaSource.videoUrl);
          setBlobMissing(false);
        } else {
          if (lastObjectUrl.current) {
            URL.revokeObjectURL(lastObjectUrl.current);
            lastObjectUrl.current = null;
          }
          setBlobMissing(true);
          setVideoUrl(null);
        }
        // The video shell is now usable; hydrate analytical data independently.
        setIsLoading(false);
        const nextAnalysis = await analysisPromise;
        if (cancelled || activeLoadTokenRef.current !== loadToken) {
          return;
        }
        setAnalysisData(nextAnalysis);
      } catch (err) {
        if (cancelled || activeLoadTokenRef.current !== loadToken) {
          return;
        }
        console.error("VideoPanel: Failed to load video:", err);
        setBlobMissing(true);
        setVideoUrl(null);
      } finally {
        if (!cancelled && activeLoadTokenRef.current === loadToken) {
          setIsLoading(false);
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
      if (lastCompareObjectUrl.current) {
        URL.revokeObjectURL(lastCompareObjectUrl.current);
        lastCompareObjectUrl.current = null;
      }
    };
  }, [videoId, mediaRefreshNonce]);

  useEffect(() => {
    let cancelled = false;

    async function refreshAnalysisOnly() {
      if (!videoId || correctionRefreshNonce === 0) {
        return;
      }

      try {
        const [nextMetadata, nextAnalysis] = await Promise.all([
          VideoService.get(videoId),
          VideoService.getAnalysis(videoId),
        ]);
        if (cancelled) {
          return;
        }
        setMetadata(nextMetadata);
        setAnalysisData(nextAnalysis);
      } catch (err) {
        if (cancelled) {
          return;
        }
        console.error("VideoPanel: Failed to refresh corrected analysis:", err);
      }
    }

    void refreshAnalysisOnly();

    return () => {
      cancelled = true;
    };
  }, [videoId, correctionRefreshNonce]);

  useEffect(() => {
    let cancelled = false;

    async function loadCompareSource() {
      if (
        !showCompareInPanel ||
        !compareAnchor ||
        !videoId ||
        compareAnchor.videoId === videoId
      ) {
        setCompareSource(null);
        return;
      }

      try {
        const loaded = await loadVideoSource(compareAnchor.videoId);
        if (cancelled) {
          if (loaded.videoUrl) {
            URL.revokeObjectURL(loaded.videoUrl);
          }
          return;
        }

        if (lastCompareObjectUrl.current) {
          URL.revokeObjectURL(lastCompareObjectUrl.current);
          lastCompareObjectUrl.current = null;
        }

        lastCompareObjectUrl.current = loaded.videoUrl;
        setCompareSource({
          videoId: compareAnchor.videoId,
          name: compareAnchor.name,
          time: compareAnchor.time,
          videoUrl: loaded.videoUrl,
          metadata: loaded.metadata,
          blobMissing: loaded.blobMissing,
        });
      } catch (error) {
        console.error("VideoPanel: Failed to load compare source:", error);
        if (!cancelled) {
          setCompareSource(null);
        }
      }
    }

    void loadCompareSource();

    return () => {
      cancelled = true;
    };
  }, [compareAnchor, loadVideoSource, showCompareInPanel, videoId]);

  useEffect(() => {
    if (
      videoRef.current &&
      typeof videoTimeLine === "number" &&
      !isLoading &&
      videoUrl
    ) {
      if (Math.abs(videoRef.current.currentTime - videoTimeLine) > 0.1) {
        setFrameReadyTime(null);
        overlayArmedRef.current = false;
        videoRef.current.currentTime = videoTimeLine;
      }
      setCurrentTime(videoTimeLine);
    }
  }, [videoTimeLine, isLoading, videoUrl]);

  const overlaysReady = useMemo(() => {
    if (!videoUrl || isLoading || frameReadyTime === null) {
      return false;
    }
    return Math.abs(frameReadyTime - currentTime) <= 0.2;
  }, [currentTime, frameReadyTime, isLoading, videoUrl]);

  useEffect(() => {
    if (!videoId) {
      setSingleSourceMarks({});
      return;
    }
    try {
      const raw = getBrowserStorageItem(`${SINGLE_SOURCE_MARKS_KEY_PREFIX}${videoId}`);
      setSingleSourceMarks(raw ? JSON.parse(raw) : {});
    } catch {
      setSingleSourceMarks({});
    }
  }, [videoId]);

  useEffect(() => {
    try {
      const raw = getBrowserStorageItem(CROSS_SOURCE_COMPARE_KEY);
      setCompareAnchor(raw ? JSON.parse(raw) : null);
    } catch {
      setCompareAnchor(null);
    }
  }, [videoId]);

  useEffect(() => {
    const handleResize = () => scheduleRenderedVideoRectUpdate();
    window.addEventListener("resize", handleResize);
    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => scheduleRenderedVideoRectUpdate())
        : null;
    if (resizeObserver) {
      if (mediaFrameRef.current) {
        resizeObserver.observe(mediaFrameRef.current);
      }
      if (videoRef.current) {
        resizeObserver.observe(videoRef.current);
      }
    }
    return () => {
      window.removeEventListener("resize", handleResize);
      resizeObserver?.disconnect();
    };
  }, [scheduleRenderedVideoRectUpdate, videoUrl, showCompareInPanel, compareSource]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setMediaFrameFullscreen(document.fullscreenElement === mediaFrameRef.current);
      scheduleRenderedVideoRectUpdate();
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, [scheduleRenderedVideoRectUpdate]);

  useEffect(() => {
    frameReadyTimeRef.current = frameReadyTime;
  }, [frameReadyTime]);

  useEffect(() => {
    const videoElement = videoRef.current as
      | (HTMLVideoElement & {
          requestVideoFrameCallback?: (
            callback: (now: number, metadata: VideoFrameMetadata) => void,
          ) => number;
          cancelVideoFrameCallback?: (handle: number) => void;
        })
      | null;

    if (!videoElement?.requestVideoFrameCallback) {
      usesFrameCallbackRef.current = false;
      return;
    }

    usesFrameCallbackRef.current = true;
    let cancelled = false;

    const pumpFrame = (_now: number, metadata: VideoFrameMetadata) => {
      if (cancelled || !isCurrentSourceClockNavigation(mediaClockTicket) || loadedVideoIdRef.current !== videoId) {
        return;
      }

      const nextTime = metadata.mediaTime;
      setCurrentTime(startupClockPinnedRef.current ? 0 : nextTime);
      if (
        !overlayArmedRef.current ||
        Math.abs((frameReadyTimeRef.current ?? -999) - nextTime) > 0.033
      ) {
        overlayArmedRef.current = true;
        setFrameReadyTime(nextTime);
      }
      if (!startupClockPinnedRef.current && Math.abs(nextTime - lastBroadcastTimeRef.current) >= 0.1) {
        lastBroadcastTimeRef.current = nextTime;
        publishSourceTime(videoId, nextTime, mediaClockTicket);
      }

      videoFrameCallbackIdRef.current = videoElement.requestVideoFrameCallback!(pumpFrame);
    };

    videoFrameCallbackIdRef.current = videoElement.requestVideoFrameCallback(pumpFrame);

    return () => {
      cancelled = true;
      usesFrameCallbackRef.current = false;
      if (
        videoFrameCallbackIdRef.current !== null &&
        videoElement.cancelVideoFrameCallback
      ) {
        videoElement.cancelVideoFrameCallback(videoFrameCallbackIdRef.current);
      }
      videoFrameCallbackIdRef.current = null;
    };
  }, [videoUrl, videoId, mediaClockTicket.selection_epoch, mediaClockTicket.clock_revision]);

  const transcript = analysisData?.transcript ?? [];
  const detectedObjects = analysisData?.detectedObjects ?? [];
  const rawDetectedObjects = analysisData?.rawDetectedObjects ?? detectedObjects;
  const bodyMovementDetections = analysisData?.bodyMovementDetections ?? [];
  const faceResults = analysisData?.faceResults ?? null;
  const videoWidth = videoRef.current?.videoWidth || 1920;
  const videoHeight = videoRef.current?.videoHeight || 1080;
  const knownCharacters = useMemo(() => governedNarrativeAgentLabels(analysisData), [analysisData]);
  const fallbackShotSizeSummary = useMemo(() => {
    const personItems = rawDetectedObjects.filter(
      (item) => (item.class_name || item.raw_class_name || "").toLowerCase() === "person",
    );
    if (personItems.length === 0) {
      return null;
    }

    const perTimestamp = new Map<number, DetectedObject[]>();
    for (const item of personItems) {
      const timestamp = Number((item.timestamp || 0).toFixed(3));
      const existing = perTimestamp.get(timestamp) || [];
      existing.push(item);
      perTimestamp.set(timestamp, existing);
    }

    const distribution = new Map<string, number>();
    for (const items of perTimestamp.values()) {
      const dominant = items.reduce((best, current) => {
        const bestBox = best.bbox || {};
        const currentBox = current.bbox || {};
        const bestArea =
          Math.max(0, (bestBox.x2 ?? 0) - (bestBox.x1 ?? 0)) *
          Math.max(0, (bestBox.y2 ?? 0) - (bestBox.y1 ?? 0));
        const currentArea =
          Math.max(0, (currentBox.x2 ?? 0) - (currentBox.x1 ?? 0)) *
          Math.max(0, (currentBox.y2 ?? 0) - (currentBox.y1 ?? 0));
        return currentArea > bestArea ? current : best;
      }, items[0]);

      const box = dominant.bbox || {};
      const width = Math.max(0, (box.x2 ?? 0) - (box.x1 ?? 0));
      const height = Math.max(0, (box.y2 ?? 0) - (box.y1 ?? 0));
      const label = classifyShotSize(
        height / Math.max(videoHeight, 1),
        width / Math.max(videoWidth, 1),
      );
      distribution.set(label, (distribution.get(label) || 0) + 1);
    }

    const entries = Array.from(distribution.entries()).sort(
      (left, right) => right[1] - left[1] || left[0].localeCompare(right[0]),
    );
    if (entries.length === 0) {
      return null;
    }

    return {
      dominant_label: entries[0][0],
      sample_count: perTimestamp.size,
      distribution: Object.fromEntries(entries),
    };
  }, [rawDetectedObjects, videoHeight, videoWidth]);
  const fallbackShotSizeSamples = useMemo(() => {
    const personItems = rawDetectedObjects.filter(
      (item) => (item.class_name || item.raw_class_name || "").toLowerCase() === "person",
    );
    if (personItems.length === 0) {
      return [];
    }

    const perTimestamp = new Map<number, DetectedObject[]>();
    for (const item of personItems) {
      const timestamp = Number((item.timestamp || 0).toFixed(3));
      const existing = perTimestamp.get(timestamp) || [];
      existing.push(item);
      perTimestamp.set(timestamp, existing);
    }

    return Array.from(perTimestamp.entries())
      .sort((left, right) => left[0] - right[0])
      .map(([timestamp, items]) => {
        const dominant = items.reduce((best, current) => {
          const bestBox = best.bbox || {};
          const currentBox = current.bbox || {};
          const bestArea =
            Math.max(0, (bestBox.x2 ?? 0) - (bestBox.x1 ?? 0)) *
            Math.max(0, (bestBox.y2 ?? 0) - (bestBox.y1 ?? 0));
          const currentArea =
            Math.max(0, (currentBox.x2 ?? 0) - (currentBox.x1 ?? 0)) *
            Math.max(0, (currentBox.y2 ?? 0) - (currentBox.y1 ?? 0));
          return currentArea > bestArea ? current : best;
        }, items[0]);
        const box = dominant.bbox || {};
        return {
          timestamp,
          label: classifyShotSize(
            Math.max(0, (box.y2 ?? 0) - (box.y1 ?? 0)) / Math.max(videoHeight, 1),
            Math.max(0, (box.x2 ?? 0) - (box.x1 ?? 0)) / Math.max(videoWidth, 1),
          ),
          person_count: items.length,
        };
      });
  }, [rawDetectedObjects, videoHeight, videoWidth]);
  const groupedDetectedObjects = useMemo(
    () => groupDetectedObjectsForDisplay(detectedObjects),
    [detectedObjects],
  );
  const objectTrackSamplesById = useMemo(() => {
    const samples = new Map<string, DetectedObject[]>();
    for (const item of [...rawDetectedObjects, ...detectedObjects]) {
      const trackId = objectTrackTargetId(item);
      if (!trackId || !detectedObjectToNormalizedBox(item, videoWidth, videoHeight)) {
        continue;
      }
      const existing = samples.get(trackId) || [];
      existing.push(item);
      samples.set(trackId, existing);
    }
    for (const [trackId, items] of samples.entries()) {
      const byTime = new Map<number, DetectedObject>();
      for (const item of items) {
        const timestamp = Number((item.timestamp || item.startTimestamp || 0).toFixed(3));
        const previous = byTime.get(timestamp);
        if (!previous || (item.confidence || 0) >= (previous.confidence || 0)) {
          byTime.set(timestamp, item);
        }
      }
      samples.set(
        trackId,
        Array.from(byTime.values()).sort(
          (left, right) => (left.timestamp || 0) - (right.timestamp || 0),
        ),
      );
    }
    return samples;
  }, [detectedObjects, rawDetectedObjects, videoHeight, videoWidth]);
  const droppedEvidenceRepository = useMemo<DroppedEvidenceRepositoryItem[]>(() => {
    const dropRules = (analysisData?.annotationCorrections?.label_overrides || []).filter(
      (rule) => rule.modality === "object" && rule.corrected_value === DROP_CORRECTION_VALUE,
    );
    if (dropRules.length === 0) {
      return [];
    }
    const candidates = [...rawDetectedObjects, ...detectedObjects].filter((item) =>
      Boolean(detectedObjectToNormalizedBox(item, videoWidth, videoHeight)),
    );
    const uniqueCandidates = new Map<string, DetectedObject>();
    candidates.forEach((item, index) => {
      const candidateTrackId = objectTrackTargetId(item) || "untracked";
      const candidateTime = Number(item.timestamp ?? item.startTimestamp ?? 0);
      const candidateLabel = normalizeEvidenceLabel(
        item.raw_class_name || item.class_name || item.displayLabel,
      );
      const key = `${candidateTrackId}:${candidateTime.toFixed(3)}:${candidateLabel}:${index}`;
      uniqueCandidates.set(key, item);
    });
    return dropRules
      .map((rule) => {
        const ruleLabel = normalizeEvidenceLabel(rule.raw_value);
        const ruleTrack =
          rule.target_track_id !== undefined && rule.target_track_id !== null
            ? String(rule.target_track_id)
            : "";
        const ruleStart = Number(rule.target_start_timestamp ?? rule.target_timestamp ?? 0);
        const ruleEnd = Number(rule.target_end_timestamp ?? rule.target_timestamp ?? ruleStart);
        const start = Number.isFinite(ruleStart) ? Math.min(ruleStart, ruleEnd) : 0;
        const end = Number.isFinite(ruleEnd) ? Math.max(ruleStart, ruleEnd, start + 0.001) : start + 0.001;
        const matched = Array.from(uniqueCandidates.values())
          .map((item) => {
            const itemLabel = normalizeEvidenceLabel(
              item.raw_class_name || item.class_name || item.displayLabel,
            );
            const labelMatches =
              itemLabel === ruleLabel ||
              Boolean(itemLabel && ruleLabel && (itemLabel.includes(ruleLabel) || ruleLabel.includes(itemLabel)));
            if (!labelMatches) {
              return null;
            }
            const itemTrack = objectTrackTargetId(item);
            if (ruleTrack && itemTrack && String(itemTrack) !== ruleTrack) {
              return null;
            }
            const itemStart = Number(item.startTimestamp ?? item.timestamp ?? start);
            const itemEnd = Number(item.endTimestamp ?? item.timestamp ?? itemStart);
            const timeOverlaps =
              Math.max(Math.min(itemStart, itemEnd), start) <=
              Math.min(Math.max(itemStart, itemEnd), end) + MANUAL_INTERVAL_EDGE_TOLERANCE_SECONDS;
            if (!timeOverlaps) {
              return null;
            }
            const normalizedBox = detectedObjectToNormalizedBox(item, videoWidth, videoHeight);
            if (!normalizedBox) {
              return null;
            }
            const timeDistance = Math.abs(Number(item.timestamp ?? itemStart) - start);
            const confidence = Number(item.confidence ?? 0);
            return {
              item,
              normalizedBox,
              score: confidence * 10 - timeDistance,
            };
          })
          .filter(Boolean)
          .sort((left, right) => (right?.score || 0) - (left?.score || 0))[0];
        return {
          id: rule.id || `dropped:${rule.raw_value}:${rule.target_timestamp ?? start}`,
          label: String(rule.raw_value || "Dropped detection"),
          start,
          end,
          trackId: ruleTrack || (matched?.item ? objectTrackTargetId(matched.item) || undefined : undefined),
          rule,
          sourceItem: matched?.item,
          normalizedBox: matched?.normalizedBox,
        };
      })
      .sort((left, right) => left.start - right.start || left.label.localeCompare(right.label));
  }, [
    analysisData?.annotationCorrections?.label_overrides,
    detectedObjects,
    rawDetectedObjects,
    videoHeight,
    videoWidth,
  ]);
  const selectedDroppedEvidence =
    droppedEvidenceRepository.find((entry) => entry.id === selectedDroppedEvidenceId) ||
    droppedEvidenceRepository[0] ||
    null;

  useEffect(() => {
    if (droppedEvidenceRepository.length === 0) {
      if (selectedDroppedEvidenceId) {
        setSelectedDroppedEvidenceId("");
      }
      if (droppedEvidencePickerOpen) {
        setDroppedEvidencePickerOpen(false);
      }
      return;
    }
    if (!selectedDroppedEvidenceId || !droppedEvidenceRepository.some((entry) => entry.id === selectedDroppedEvidenceId)) {
      setSelectedDroppedEvidenceId(droppedEvidenceRepository[0].id);
    }
  }, [droppedEvidencePickerOpen, droppedEvidenceRepository, selectedDroppedEvidenceId]);

  const ocrResults = analysisData?.ocr ?? [];
  const expressionResults = analysisData?.expressionResults ?? [];
  const audioProsody = analysisData?.audioProsody ?? [];

  const activeTranscriptSegment = useMemo(
    () =>
      transcript.find(
        (segment) => currentTime >= segment.start && currentTime <= segment.end,
      ) ?? null,
    [currentTime, transcript],
  );

  const nearbyTranscriptSegments = useMemo(
    () =>
      [...transcript]
        .sort((left, right) => {
          const leftDistance = Math.abs(left.start - currentTime);
          const rightDistance = Math.abs(right.start - currentTime);
          if (leftDistance !== rightDistance) {
            return leftDistance - rightDistance;
          }
          return left.start - right.start;
        })
        .slice(0, 4),
    [currentTime, transcript],
  );

  const findNearbyItems = React.useCallback(
    <T extends { timestamp: number }>(items: T[], tolerance: number) =>
      items.filter((item) => Math.abs(item.timestamp - currentTime) <= tolerance),
    [currentTime],
  );

  const nearbyFaces = useMemo(
    () => findNearbyFaces(faceResults, currentTime),
    [currentTime, faceResults],
  );
  const activeRawObjects = useMemo(
    () => {
      const trackedAtCurrentBeat = buildLocalObjectOverlays(
        groupedDetectedObjects,
        currentTime,
      );
      // The tracked layer remains authoritative. Older/imported analyses can have
      // gaps between consolidated tracks even though their raw detector samples
      // are present. In such a gap, render the raw samples as a visual fallback;
      // this does not promote them to tracked or mature evidence.
      const visibleAtCurrentBeat = trackedAtCurrentBeat.length
        ? trackedAtCurrentBeat
        : buildLocalObjectOverlays(rawDetectedObjects, currentTime);
      return alignActiveObjectLabelsWithGroupedTracks(
        refinePersonOverlaysWithFaces(visibleAtCurrentBeat, nearbyFaces),
        groupedDetectedObjects,
        currentTime,
      );
    },
    [currentTime, groupedDetectedObjects, nearbyFaces, rawDetectedObjects],
  );
  const projectionTimeBucket = Math.max(0, Math.round(currentTime * 4) / 4);
  const visibleProjectionSubjectRefs = useMemo(
    () =>
      Array.from(
        new Set(
          activeRawObjects.flatMap((item) => objectTrackTargetIds(item)).filter(Boolean),
        ),
      ).sort(),
    [activeRawObjects],
  );
  const visibleProjectionSubjectRefsKey = visibleProjectionSubjectRefs.join("\u001f");

  useEffect(() => {
    const subjectRefs = visibleProjectionSubjectRefsKey
      ? visibleProjectionSubjectRefsKey.split("\u001f")
      : [];
    if (!videoId || !overlayToggles.objects || subjectRefs.length === 0) {
      setBackendProjectionBySubject((current) =>
        Object.keys(current).length === 0 ? current : {},
      );
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void VideoService.getProjectedSubjectStates(
        videoId,
        subjectRefs.map((subjectRef) => ({
          subject_ref: subjectRef,
          timestamp: projectionTimeBucket,
        })),
      )
        .then((result) => {
          if (cancelled) return;
          const next = Object.fromEntries(
            result.projections.map((projection) => [projection.subject_ref.id, projection]),
          );
          setBackendProjectionBySubject((current) =>
            JSON.stringify(current) === JSON.stringify(next) ? current : next,
          );
        })
        .catch(() => {
          if (!cancelled) {
            setBackendProjectionBySubject((current) =>
              Object.keys(current).length === 0 ? current : {},
            );
          }
        });
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    overlayToggles.objects,
    projectionTimeBucket,
    videoId,
    visibleProjectionSubjectRefsKey,
  ]);
  const activeOCR = useMemo(
    () => buildLocalOCROverlays(ocrResults, currentTime, videoWidth, videoHeight),
    [currentTime, ocrResults, videoHeight, videoWidth],
  );
  const activeExpressions = useMemo(
    () => findNearbyItems(expressionResults, 0.5),
    [expressionResults, findNearbyItems],
  );
  const allManualVisualAnnotations = useMemo(
    () => analysisData?.annotationCorrections?.manual_visual_annotations || [],
    [analysisData?.annotationCorrections?.manual_visual_annotations],
  );
  const manualVisualAnnotations = useMemo(
    () =>
      allManualVisualAnnotations.filter(
        (entry: ManualVisualAnnotation) =>
          isManualAnnotationVisibleAtTime(entry, currentTime),
      ),
    [allManualVisualAnnotations, currentTime],
  );
  const isManualAnnotationVisibleInSelectedWorkspace = React.useCallback(
    (entry: ManualVisualAnnotation) => {
      if (!entry.id) {
        return false;
      }
      const overlayKey = `manual-${entry.id}`;
      if (
        selectedWorkspaceAnnotationId !== entry.id ||
        !selectedOverlayKey
      ) {
        return false;
      }
      const edit = selectedIndicationEdits[selectedOverlayKey];
      if (!edit) {
        return false;
      }
      const intervalStart = clamp(
        Math.min(edit.start, edit.end),
        0,
        duration || Number.MAX_SAFE_INTEGER,
      );
      const intervalEnd = clamp(
        Math.max(edit.start, edit.end, Math.min(edit.start, edit.end) + 0.001),
        0,
        duration || Number.MAX_SAFE_INTEGER,
      );
      const padding =
        selectedOverlayTimelinePadding[selectedOverlayKey] ||
        selectedOverlayTimelinePadding[overlayKey] ||
        { before: 0, after: 0 };
      const workspaceStart = clamp(
        intervalStart - Math.max(0, padding.before),
        0,
        duration || Number.MAX_SAFE_INTEGER,
      );
      const workspaceEnd = clamp(
        intervalEnd + Math.max(0, padding.after),
        0,
        duration || Number.MAX_SAFE_INTEGER,
      );
      return (
        currentTime >= workspaceStart &&
        currentTime <= workspaceEnd + MANUAL_INTERVAL_EDGE_TOLERANCE_SECONDS
      );
    },
    [
      currentTime,
      duration,
      selectedIndicationEdits,
      selectedOverlayKey,
      selectedOverlayTimelinePadding,
      selectedWorkspaceAnnotationId,
    ],
  );
  const buildTrackGeometryKeyframes = React.useCallback(
    (trackId: string | null): ManualGeometryKeyframe[] => {
      if (!trackId) {
        return [];
      }
      const samples = objectTrackSamplesById.get(trackId) || [];
      return samples
        .map((item) => {
          const box = detectedObjectToNormalizedBox(item, videoWidth, videoHeight);
          if (!box || typeof item.timestamp !== "number") {
            return null;
          }
          return {
            time: Number(item.timestamp.toFixed(3)),
            coordinates: box,
            source: "track" as const,
          };
        })
        .filter(Boolean) as ManualGeometryKeyframe[];
    },
    [objectTrackSamplesById, videoHeight, videoWidth],
  );
  const resolveManualGeometryAtTime = React.useCallback(
    (item: ManualVisualAnnotation, timestamp: number): DraftBox | null => {
      return resolveAuthoritativeManualGeometryAtTime({
        item,
        timestamp,
        trackKeyframes: buildTrackGeometryKeyframes(manualObjectTargetId(item)),
        videoWidth,
        videoHeight,
      });
    },
    [buildTrackGeometryKeyframes, videoHeight, videoWidth],
  );
  const nativeSubcategoryOptions = useMemo(
    () =>
      [...(NATIVE_ANNOTATION_SUBCATEGORIES[nativeAnnotationDraft.category] || [])].sort(
        (left, right) => left.localeCompare(right, undefined, { sensitivity: "base" }),
      ),
    [nativeAnnotationDraft.category],
  );
  const nativeReadyLabelOptions = useMemo(() => {
    let options: string[] = [];

    if (nativeAnnotationDraft.category === "Genre") {
      if (nativeAnnotationDraft.subcategory === "Media genre") {
        options = getMediaGenreOptions();
      } else if (nativeAnnotationDraft.subcategory === "Media subgenre") {
        options = nativeAnnotationDraft.mediaGenreParent
          ? [...(MEDIA_SUBGENRE_OPTIONS[nativeAnnotationDraft.mediaGenreParent] || [])].sort(
              (left, right) =>
                left.localeCompare(right, undefined, { sensitivity: "base" }),
            )
          : [];
      } else if (nativeAnnotationDraft.subcategory === "Situational genre") {
        options = getSituationalGenreOptions();
      } else if (nativeAnnotationDraft.subcategory === "Situational subgenre") {
        options = nativeAnnotationDraft.situationalGenreParent
          ? [
              ...(SITUATIONAL_SUBGENRE_OPTIONS[
                nativeAnnotationDraft.situationalGenreParent
              ] || []),
            ].sort((left, right) =>
              left.localeCompare(right, undefined, { sensitivity: "base" }),
            )
          : [];
      } else if (nativeAnnotationDraft.subcategory === "Situational taxonomy") {
        options = [...SITUATIONAL_TAXONOMY_OPTIONS];
      }
    } else {
      const key = `${nativeAnnotationDraft.category}::${nativeAnnotationDraft.subcategory}`;
      options = [...(NATIVE_ANNOTATION_LABELS[key] || [])].sort((left, right) =>
        left.localeCompare(right, undefined, { sensitivity: "base" }),
      );
    }

    options.push("Custom...");
    return options;
  }, [
    nativeAnnotationDraft.category,
    nativeAnnotationDraft.mediaGenreParent,
    nativeAnnotationDraft.situationalGenreParent,
	    nativeAnnotationDraft.subcategory,
	  ]);
  const showNativeNarrativeAgentPicker =
    nativeAnnotationDraft.category === "Identification";

  const overlayBoxes = useMemo(() => {
    const overlays: OverlayBox[] = [];

    if (!videoUrl || isLoading) {
      return overlays;
    }

    const manualOverridesByObjectTrack = new Map<string, ManualVisualAnnotation[]>();
    const manualOverridesBySourceLabel = new Map<string, ManualVisualAnnotation>();
    allManualVisualAnnotations.forEach((item) => {
      const targetId = manualObjectCorrectionTargetId(item);
      if (targetId) {
        const existing = manualOverridesByObjectTrack.get(targetId) || [];
        manualOverridesByObjectTrack.set(targetId, [...existing, item]);
      }
      const targetLabel = normalizeEvidenceLabel(item.metadata_correlation?.target_label);
      if (targetLabel) {
        manualOverridesBySourceLabel.set(targetLabel, item);
      }
    });
    const manualTrackMatureAuthority = buildManualTrackMatureAuthority(
      allManualVisualAnnotations,
      currentTime,
    );
    const activeLocalObjectLabelOverrides = localObjectLabelOverrides.filter((item) => {
      if (item.videoId && item.videoId !== videoId) {
        return false;
      }
      const start = typeof item.start === "number" ? item.start : Number.NEGATIVE_INFINITY;
      const end = typeof item.end === "number" ? item.end : Number.POSITIVE_INFINITY;
      return (
        currentTime >= Math.min(start, end) &&
        currentTime <= Math.max(start, end)
      );
    });
    const matureObjectOverlayLookup = buildMatureObjectOverlayLookup(
      analysisData?.masterSchemaResolvedEvidence?.records,
      currentTime,
    );
    const matureSubjectOverlayLookup = buildMatureSubjectOverlayLookup(
      analysisData?.masterSchemaResolvedEvidence?.records,
      currentTime,
    );
    const activeManualSpatialOverrides = allManualVisualAnnotations
      .map((item) => {
        if (
          item.geometry_type !== "box" ||
          !(
            isManualAnnotationVisibleAtTime(item, currentTime) ||
            isManualAnnotationVisibleInSelectedWorkspace(item)
          )
        ) {
          return null;
        }
        const box = resolveManualGeometryAtTime(item, currentTime);
        return box ? { item, box } : null;
      })
      .filter(Boolean) as Array<{ item: ManualVisualAnnotation; box: DraftBox }>;
    const meaningNetworkPresenceManualOverlays = (
      analysisData?.annotationCorrections?.master_schema_presence_intervals || []
    )
      .filter((interval) => {
        const start = Number(interval.start_seconds);
        const end = Number(interval.end_seconds ?? start);
        return (
          (
            interval.source_panel === "MeaningNetwork" ||
            interval.source_evidence_refs?.some(
              (ref) => ref.source_type === "manual_visual_annotation",
            )
          ) &&
          Number.isFinite(start) &&
          currentTime >= Math.min(start, end) &&
          currentTime <= Math.max(start, end)
        );
      })
      .map((interval) => {
        const sourceIds = new Set(
          (interval.source_evidence_refs || [])
            .map((ref) => String(ref.evidence_id || "").trim())
            .filter(Boolean),
        );
        const manual = allManualVisualAnnotations.find((item) => item.id && sourceIds.has(item.id));
        if (!manual || manual.geometry_type !== "box") {
          return null;
        }
        const box = resolveManualGeometryAtTime(manual, currentTime);
        return box ? { interval, item: manual, box } : null;
      })
      .filter(Boolean) as Array<{
        interval: NonNullable<AnnotationCorrections["master_schema_presence_intervals"]>[number];
        item: ManualVisualAnnotation;
        box: DraftBox;
      }>;
    const matureProliferationByObjectTrack = new Map<
      string,
      { candidate: EvidenceProliferationCandidate; updatedAt: number }
    >();
    const matureProliferationSpatialCandidates: Array<{
      candidate: EvidenceProliferationCandidate;
      box: DraftBox;
      updatedAt: number;
    }> = [];
    const reviewProliferationByObjectTrack = new Map<
      string,
      { candidate: EvidenceProliferationCandidate; updatedAt: number }
    >();
    const reviewProliferationSpatialCandidates: Array<{
      candidate: EvidenceProliferationCandidate;
      box: DraftBox;
      updatedAt: number;
    }> = [];
    storedProliferationMatches.forEach((match) => {
      if (match.videoId && match.videoId !== videoId) {
        return;
      }
      const updatedAt = Date.parse(match.updated_at || "");
      const matchUpdatedAt = Number.isFinite(updatedAt) ? updatedAt : 0;
      (match.candidates || []).forEach((candidate) => {
        const matureCandidate = isMatureProliferationCandidate(candidate);
        const reviewCandidate = isReviewableProliferationCandidate(candidate);
        if (!matureCandidate && !reviewCandidate) {
          return;
        }
        const trackId = candidateTrackTargetId(candidate);
        const start = Number(candidate.time?.start);
        const end = Number(candidate.time?.end ?? start);
        if (
          Number.isFinite(start) &&
          currentTime < Math.min(start, end)
        ) {
          return;
        }
        if (
          Number.isFinite(end) &&
          currentTime > Math.max(start, end)
        ) {
          return;
        }
        const candidateBox = geometryToNormalizedBox(candidate.geometry, videoWidth, videoHeight);
        if (matureCandidate && candidateBox) {
          matureProliferationSpatialCandidates.push({
            candidate,
            box: candidateBox,
            updatedAt: matchUpdatedAt,
          });
        }
        if (reviewCandidate && candidateBox) {
          reviewProliferationSpatialCandidates.push({
            candidate,
            box: candidateBox,
            updatedAt: matchUpdatedAt,
          });
        }
        if (matureCandidate && trackId) {
          const existing = matureProliferationByObjectTrack.get(trackId);
          const candidateScore =
            matchUpdatedAt + (candidateProbability(candidate) * 1000);
          const existingScore = existing
            ? existing.updatedAt + (candidateProbability(existing.candidate) * 1000)
            : Number.NEGATIVE_INFINITY;
          if (!existing || candidateScore > existingScore) {
            matureProliferationByObjectTrack.set(trackId, {
              candidate,
              updatedAt: matchUpdatedAt,
            });
          }
        }
        if (reviewCandidate && trackId) {
          const existing = reviewProliferationByObjectTrack.get(trackId);
          const candidateScore =
            matchUpdatedAt + (candidateProbability(candidate) * 1000);
          const existingScore = existing
            ? existing.updatedAt + (candidateProbability(existing.candidate) * 1000)
            : Number.NEGATIVE_INFINITY;
          if (!existing || candidateScore > existingScore) {
            reviewProliferationByObjectTrack.set(trackId, {
              candidate,
              updatedAt: matchUpdatedAt,
            });
          }
        }
      });
    });

    if (overlayToggles.objects) {
      activeRawObjects.forEach((item: DetectedObject, index: number) => {
        const targetId = objectTrackTargetId(item);
        const targetIds = objectTrackTargetIds(item);
        const objectNormalizedBox = detectedObjectToNormalizedBox(item, videoWidth, videoHeight);
        if (item.sourceType === "manual_visual" && overlayToggles.manual) {
          return;
        }
        const manualOverride = (() => {
          const trackMatches = targetIds.flatMap(
            (trackId) => manualOverridesByObjectTrack.get(trackId) || [],
          );
          const selectedTrackManual =
            selectedWorkspaceAnnotationId && trackMatches.length > 0
              ? trackMatches.find((entry) => entry.id === selectedWorkspaceAnnotationId)
              : undefined;
          if (selectedTrackManual) {
            return selectedTrackManual;
          }
          const activeTrackManual = chooseLatestManualCorrection(
            trackMatches,
            currentTime,
            isManualAnnotationVisibleInSelectedWorkspace,
          );
          if (activeTrackManual) {
            return activeTrackManual;
          }
          const labels = [
            item.displayLabel,
            item.class_name,
            item.raw_class_name,
            targetId ? `${item.class_name} track ${targetId}` : "",
            targetId ? `person track ${targetId}` : "",
            ...targetIds.flatMap((trackId) => [
              `${item.class_name} track ${trackId}`,
              `person track ${trackId}`,
            ]),
          ].map(normalizeEvidenceLabel);
          if (targetIds.length === 0) {
            for (const label of labels) {
              if (label && manualOverridesBySourceLabel.has(label)) {
                return manualOverridesBySourceLabel.get(label);
              }
            }
          }
          if (objectNormalizedBox) {
            const spatialMatches = activeManualSpatialOverrides
              .filter(({ item: manualItem, box }) => {
                const manualLabel = resolveManualVisualDisplayLabel(manualItem);
                return (
                  Boolean(manualLabel) &&
                  isSameSpaceBoxMatch(objectNormalizedBox, box)
                );
              })
              .sort(
                (left, right) =>
                  manualAnnotationUpdatedAt(right.item) -
                    manualAnnotationUpdatedAt(left.item) ||
                  calculateDraftBoxIoU(objectNormalizedBox, right.box) -
                    calculateDraftBoxIoU(objectNormalizedBox, left.box),
              );
            if (spatialMatches[0]) {
              return spatialMatches[0].item;
            }
          }
          return undefined;
        })();
        const analystManualAuthorityActive =
          Boolean(manualOverride) ||
          (objectNormalizedBox
            ? activeManualSpatialOverrides.some(({ box }) =>
                analystManualAuthoritySuppressesObjectBox(objectNormalizedBox, box),
              )
            : false);
        if (analystManualAuthorityActive && overlayToggles.manual) {
          return;
        }
        const manualOverrideActive =
          !!manualOverride &&
          (isManualAnnotationVisibleAtTime(manualOverride, currentTime) ||
            isManualAnnotationVisibleInSelectedWorkspace(manualOverride));
        const manualIntervalExcludesCurrentTime =
          targetIds.some(
            (trackId) => (manualOverridesByObjectTrack.get(trackId) || []).length > 0,
          ) && !manualOverrideActive;
        const sourceLabels = [
          item.displayLabel,
          item.class_name,
          item.raw_class_name,
          targetId ? `${item.class_name} track ${targetId}` : "",
          targetId ? `person track ${targetId}` : "",
          ...targetIds.flatMap((trackId) => [
            `${item.class_name} track ${trackId}`,
            `person track ${trackId}`,
          ]),
        ].map(normalizeEvidenceLabel);
        const objectManualOverrideActive =
          manualOverrideActive && isObjectManualOverride(manualOverride);
        const spatialNarrativeAgentManual = objectNormalizedBox
          ? activeManualSpatialOverrides
              .filter(({ item: manualItem, box }) =>
                manualNarrativeAgentAuthorityRank(manualItem) >= 3 &&
                narrativeAgentOccurrenceBelongsToObjectBox(objectNormalizedBox, box),
              )
              .sort((left, right) => {
                const rightUpdated = manualAnnotationUpdatedAt(right.item);
                const leftUpdated = manualAnnotationUpdatedAt(left.item);
                if (rightUpdated !== leftUpdated) return rightUpdated - leftUpdated;
                return (
                  calculateDraftBoxCenterDistance(objectNormalizedBox, left.box) -
                  calculateDraftBoxCenterDistance(objectNormalizedBox, right.box)
                );
              })[0]?.item
          : undefined;
        const localOverride = (() => {
          return activeLocalObjectLabelOverrides.find((override) => {
            const sameTrack =
              override.trackId !== undefined &&
              targetIds.some((trackId) => Number(override.trackId) === Number(trackId));
            if (override.trackId !== undefined) {
              return sameTrack;
            }
            const overrideSource = normalizeEvidenceLabel(override.sourceLabel);
            return targetIds.length === 0 && Boolean(overrideSource && sourceLabels.includes(overrideSource));
          });
        })();
        const narrativeAgentOverride = (() => {
          if (objectManualOverrideActive || localOverride) {
            return undefined;
          }
          if (manualIntervalExcludesCurrentTime) {
            return undefined;
          }
          for (const trackId of targetIds) {
            const trackOverride = matureSubjectOverlayLookup.byTrack.get(trackId);
            if (trackOverride) {
              return trackOverride;
            }
          }
          if (targetIds.length === 0) {
            for (const sourceLabel of sourceLabels) {
              const labelOverride = matureSubjectOverlayLookup.byRawLabel.get(sourceLabel);
              if (labelOverride) {
                return labelOverride;
              }
            }
          }
          return undefined;
        })();
        const masterSchemaMatureOverride = (() => {
          if (manualIntervalExcludesCurrentTime || manualOverrideActive || localOverride) {
            return undefined;
          }
          for (const trackId of targetIds) {
            const trackOverride = matureObjectOverlayLookup.byTrack.get(trackId);
            if (trackOverride) {
              return trackOverride;
            }
          }
          if (targetIds.length === 0) {
            for (const sourceLabel of sourceLabels) {
              const labelOverride = matureObjectOverlayLookup.byRawLabel.get(sourceLabel);
              if (labelOverride) {
                return labelOverride;
              }
            }
          }
          return undefined;
        })();
        const hasNarrativeAgentRecognition = Boolean(narrativeAgentOverride);
        const identityLabel = identityLabelForOverlay(
          narrativeAgentOverride?.label || "",
          hasNarrativeAgentRecognition,
        );
        const manualTrackAuthority = (() => {
          const authority = targetIds
            .map((trackId) => manualTrackMatureAuthority.get(trackId))
            .find(Boolean);
          if (!authority) {
            return undefined;
          }
          const sourceItem = authority.sourceItem as ManualVisualAnnotation | undefined;
          if (sourceItem?.geometry_type !== "box") {
            return authority;
          }
          if (!objectNormalizedBox) {
            return undefined;
          }
          const authorityBox = resolveManualGeometryAtTime(sourceItem, currentTime);
          return authorityBox && isSameSpaceBoxMatch(objectNormalizedBox, authorityBox)
            ? authority
            : undefined;
        })();
        const matureProliferatedOverride = (() => {
          if (
            manualIntervalExcludesCurrentTime ||
            manualOverrideActive ||
            localOverride ||
            masterSchemaMatureOverride
          ) {
            return undefined;
          }
          for (const trackId of targetIds) {
            const trackCandidate = matureProliferationByObjectTrack.get(trackId)?.candidate;
            if (trackCandidate) {
              return trackCandidate;
            }
          }
          if (!objectNormalizedBox) {
            return undefined;
          }
          return matureProliferationSpatialCandidates
            .filter(({ box }) => isSameSpaceBoxMatch(objectNormalizedBox, box))
            .sort((left, right) => {
              const rightScore =
                calculateDraftBoxIoU(objectNormalizedBox, right.box) * 2 +
                candidateProbability(right.candidate) +
                right.updatedAt / 10000000000000;
              const leftScore =
                calculateDraftBoxIoU(objectNormalizedBox, left.box) * 2 +
                candidateProbability(left.candidate) +
                left.updatedAt / 10000000000000;
              return rightScore - leftScore;
            })[0]?.candidate;
        })();
        const reviewProliferatedCandidate = (() => {
          if (
            manualIntervalExcludesCurrentTime ||
            manualOverrideActive ||
            localOverride ||
            masterSchemaMatureOverride ||
            matureProliferatedOverride
          ) {
            return undefined;
          }
          for (const trackId of targetIds) {
            const trackCandidate = reviewProliferationByObjectTrack.get(trackId)?.candidate;
            if (trackCandidate) {
              return trackCandidate;
            }
          }
          if (!objectNormalizedBox) {
            return undefined;
          }
          return reviewProliferationSpatialCandidates
            .filter(({ box }) => isSameSpaceBoxMatch(objectNormalizedBox, box))
            .sort((left, right) => {
              const rightScore =
                calculateDraftBoxIoU(objectNormalizedBox, right.box) * 2 +
                candidateProbability(right.candidate) +
                right.updatedAt / 10000000000000;
              const leftScore =
                calculateDraftBoxIoU(objectNormalizedBox, left.box) * 2 +
                candidateProbability(left.candidate) +
                left.updatedAt / 10000000000000;
              return rightScore - leftScore;
            })[0]?.candidate;
        })();
        const resolvedNormalizedBox =
          manualOverrideActive && manualOverride?.geometry_type === "box"
            ? resolveManualGeometryAtTime(manualOverride, currentTime)
            : objectNormalizedBox;
        const resolvedBox = resolvedNormalizedBox
          ? {
              x: resolvedNormalizedBox.x * videoWidth,
              y: resolvedNormalizedBox.y * videoHeight,
              w: resolvedNormalizedBox.w * videoWidth,
              h: resolvedNormalizedBox.h * videoHeight,
            }
          : resolveObjectOverlayBBox(item.bbox, videoWidth, videoHeight);
        if (!resolvedBox) {
          return;
        }
        if (
          manualOverrideActive &&
          manualOverride?.geometry_type === "box" &&
          overlayToggles.manual
        ) {
          return;
        }

        const localOverlayLabel = governedOverlayLabel(localOverride?.label);
        const manualTrackOverlayLabel = manualTrackAuthority
          ? joinGovernedOverlayLabel(
              manualTrackAuthority.label,
              manualTrackAuthority.roleLabel,
            )
          : undefined;
        const narrativeAgentOverlayLabel = narrativeAgentOverride
          ? joinGovernedOverlayLabel(
              narrativeAgentOverride.label || identityLabel,
              narrativeAgentOverride.roleLabel,
            )
          : undefined;
        const masterSchemaOverlayLabel = governedOverlayLabel(
          masterSchemaMatureOverride?.label,
        );
        const proliferatedOverlayLabel = matureProliferatedOverride
          ? governedOverlayLabel(resolveProliferatedDisplayLabel(matureProliferatedOverride))
          : undefined;
        const reviewProliferatedOverlayLabel = reviewProliferatedCandidate
          ? resolveReviewCandidateDisplayLabel(reviewProliferatedCandidate)
          : undefined;
        const reviewProliferatedMemory = candidateConstellationMemory(
          reviewProliferatedCandidate,
        );
        const manualOverrideOverlayLabel = manualOverrideActive
          ? governedOverlayLabel(resolveManualVisualDisplayLabel(manualOverride))
          : undefined;
        const spatialNarrativeAgentOverlayLabel = spatialNarrativeAgentManual
          ? governedOverlayLabel(resolveManualVisualDisplayLabel(spatialNarrativeAgentManual))
          : undefined;
        const behavioralOverlayLabel = item.sourceType === "behavioral_detection"
          ? governedOverlayLabel(item.displayLabel) || `${item.class_name} · behavioral candidate`
          : undefined;
        const backendProjection = targetIds
          .map((trackId) => backendProjectionBySubject[trackId])
          .find(
            (projection) =>
              !manualIntervalExcludesCurrentTime &&
              projection?.projection_status === "projected" &&
              projection.authority !== "raw_detection" &&
              Math.abs(projection.timestamp_seconds - projectionTimeBucket) < 0.001 &&
              Boolean(projection.projected_value),
          );
        const backendProjectionOverlayLabel = governedOverlayLabel(
          backendProjection?.projected_value,
        );
        const unresolvedOverlayLabel = unresolvedObjectConfirmationLabel(item);
        const objectOverlayLabel =
          localOverlayLabel ||
          spatialNarrativeAgentOverlayLabel ||
          manualOverrideOverlayLabel ||
          manualTrackOverlayLabel ||
          backendProjectionOverlayLabel ||
          narrativeAgentOverlayLabel ||
          masterSchemaOverlayLabel ||
          proliferatedOverlayLabel ||
          reviewProliferatedOverlayLabel ||
          behavioralOverlayLabel ||
          unresolvedOverlayLabel;

        overlays.push({
          key: `object-${index}-${item.timestamp}`,
          modality: "object",
          label: objectOverlayLabel,
          color: localOverride || backendProjection || spatialNarrativeAgentManual || manualOverrideActive || manualTrackAuthority
            ? "border-emerald-300/80 bg-emerald-300/10"
            : item.sourceType === "behavioral_detection" && bodyMovementDetections.length
            ? "border-cyan-300/85 bg-cyan-300/10"
            : masterSchemaMatureOverride
            ? "border-violet-300/85 bg-violet-300/10"
            : narrativeAgentOverride
            ? "border-violet-300/85 bg-violet-300/10"
            : matureProliferatedOverride
            ? "border-sky-300/85 bg-sky-300/10"
            : reviewProliferatedCandidate
            ? "border-cyan-300/85 bg-cyan-300/10"
            : "border-amber-300/80 bg-amber-300/10",
          normalizedBox: resolvedNormalizedBox
            ? normalizeDraftBox(resolvedNormalizedBox)
            : undefined,
          x: resolvedBox.x,
          y: resolvedBox.y,
          w: resolvedBox.w,
          h: resolvedBox.h,
          sourceItem:
            spatialNarrativeAgentManual
              ? {
                  ...item,
                  manual_annotation: spatialNarrativeAgentManual,
                  master_schema_mature_label: {
                    label: spatialNarrativeAgentOverlayLabel,
                    authority: "manual_correction",
                    sourcePanel: "NarrativeAgentPanel",
                    source: "manual_visual_annotation",
                    sourceItem: spatialNarrativeAgentManual,
                    traceback: spatialNarrativeAgentManual.id,
                    evidence_refs: [spatialNarrativeAgentManual.id],
                  },
                  narrative_agent_recognition: spatialNarrativeAgentManual,
                  displayLabel: spatialNarrativeAgentOverlayLabel || "Narrative Agent unresolved",
                  traceback: spatialNarrativeAgentManual.id,
                  evidence_refs: [spatialNarrativeAgentManual.id],
                }
              : manualOverrideActive && manualOverride
              ? {
                  ...item,
                  manual_annotation: manualOverride,
                  master_schema_mature_label: {
                    label: manualOverrideOverlayLabel || resolveManualVisualDisplayLabel(manualOverride),
                    authority: "manual_correction",
                    sourcePanel: "VideoPanel",
                    source: "manual_visual_annotation",
                    sourceItem: manualOverride,
                    traceback: manualOverride.id,
                    evidence_refs: [manualOverride.id],
                  },
                  bbox_mature_authority: {
                    label: manualOverrideOverlayLabel || resolveManualVisualDisplayLabel(manualOverride),
                    authority: "manual_correction",
                    source: "manual_visual_annotation",
                    sourceItem: manualOverride,
                    traceback: manualOverride.id,
                    evidence_refs: [manualOverride.id],
                  },
                  displayLabel: manualOverrideOverlayLabel || unresolvedOverlayLabel,
                }
              : manualTrackAuthority
              ? {
                  ...item,
                  manual_annotation: manualTrackAuthority.sourceItem,
                  master_schema_mature_label: manualTrackAuthority,
                  narrative_agent_recognition: manualTrackAuthority,
                  bbox_mature_authority: manualTrackAuthority,
                  displayLabel: manualTrackOverlayLabel || unresolvedOverlayLabel,
                  traceback: manualTrackAuthority.traceback,
                  evidence_refs: manualTrackAuthority.evidence_refs,
                  source_bbox_refs: manualTrackAuthority.source_bbox_refs,
                  source_frame_refs: manualTrackAuthority.source_frame_refs,
                }
              : matureProliferatedOverride
              ? {
                  ...item,
                  proliferated_annotation: matureProliferatedOverride,
                  displayLabel: proliferatedOverlayLabel || unresolvedOverlayLabel,
                  agent_persistence_labels: ["Constellational Match"],
                }
              : reviewProliferatedCandidate
              ? {
                  ...item,
                  proliferated_review_candidate: reviewProliferatedCandidate,
                  displayLabel: reviewProliferatedOverlayLabel || unresolvedOverlayLabel,
                  narrative_agent_confirmation_required: true,
                  agent_persistence_labels:
                    reviewProliferatedMemory.netSupport > 0
                      ? ["Mature memory", "Review candidate"]
                      : ["Review candidate"],
                  constellation_memory: reviewProliferatedCandidate.constellation_memory ||
                    reviewProliferatedCandidate.closest_match?.constellation_memory,
                  traceback:
                    reviewProliferatedCandidate.master_object_projection?.traceback_ref ||
                    reviewProliferatedCandidate.provenance,
                  evidence_refs:
                    reviewProliferatedCandidate.evidence_refs ||
                    reviewProliferatedCandidate.master_object_projection?.evidence_refs,
                  source_bbox_refs: reviewProliferatedCandidate.source_anchors,
                }
              : narrativeAgentOverride
              ? {
                  ...item,
                  master_schema_mature_label: narrativeAgentOverride,
                  narrative_agent_recognition: narrativeAgentOverride,
                  traceback: narrativeAgentOverride.traceback,
                  evidence_refs: narrativeAgentOverride.evidence_refs,
                  source_bbox_refs: narrativeAgentOverride.source_bbox_refs,
                  source_frame_refs: narrativeAgentOverride.source_frame_refs,
                  displayLabel: [
                    narrativeAgentOverlayLabel || unresolvedOverlayLabel,
                  ].filter(Boolean).join(" / "),
                }
              : masterSchemaMatureOverride
              ? {
                  ...item,
                  master_schema_mature_label: masterSchemaMatureOverride,
                  traceback: masterSchemaMatureOverride.traceback,
                  evidence_refs: masterSchemaMatureOverride.evidence_refs,
                  source_bbox_refs: masterSchemaMatureOverride.source_bbox_refs,
                  source_frame_refs: masterSchemaMatureOverride.source_frame_refs,
                  displayLabel: masterSchemaOverlayLabel || unresolvedOverlayLabel,
                }
              : {
                  ...item,
                  displayLabel: unresolvedObjectConfirmationLabel(item),
                  raw_detection_hidden: true,
                  narrative_agent_confirmation_required: true,
                },
        });
      });
    }

    if (overlayToggles.ocr) {
      activeOCR.forEach((item: OCR, index: number) => {
        if (
          item.bbox?.x === undefined ||
          item.bbox?.y === undefined ||
          item.bbox?.w === undefined ||
          item.bbox?.h === undefined
        ) {
          return;
        }

        overlays.push({
          key: `ocr-${index}-${item.timestamp}`,
          modality: "ocr",
          label: item.text,
          color: "border-emerald-400/80 bg-emerald-400/10",
          x: item.bbox.x,
          y: item.bbox.y,
          w: item.bbox.w,
          h: item.bbox.h,
          sourceItem: item,
        });
      });
    }

    if (overlayToggles.expressions) {
      activeExpressions.forEach((item: ExpressionSample, index: number) => {
        if (
          item.bbox?.x === undefined ||
          item.bbox?.y === undefined ||
          item.bbox?.w === undefined ||
          item.bbox?.h === undefined
        ) {
          return;
        }
        const sourceAnnotations = analysisData?.metadata?.sourceAnnotations || {};
        const weighting = buildExpressionWeighting(item, {
          user_annotations: {
            genre: sourceAnnotations.genre || "",
            genre_subtype: sourceAnnotations.genre_subtype || "",
            situational_genre: sourceAnnotations.situational_genre || "",
            situational_subtype: sourceAnnotations.situational_subtype || "",
            privacy_axis: "",
            expertise_axis: "",
          },
        } as any);
        const weightedLabel = weighting.ranking.weighted_primary.label;

        overlays.push({
          key: `expression-${index}-${item.timestamp}`,
          modality: "expression",
          label:
            weightedLabel && weightedLabel !== "unavailable"
              ? weightedLabel
              : item.dominant_emotion || "expression",
          color: "border-fuchsia-400/80 bg-fuchsia-400/10",
          x: item.bbox.x,
          y: item.bbox.y,
          w: item.bbox.w,
          h: item.bbox.h,
          sourceItem: item,
        });
      });
    }

    if (overlayToggles.manual) {
      const selectedManualId = selectedOverlayKey?.startsWith("manual-")
        ? selectedOverlayKey.replace(/^manual-/, "")
        : null;
      const authoritativeObjectManualIds = new Set<string>();
      const objectManualGroups = new Map<string, ManualVisualAnnotation[]>();
      allManualVisualAnnotations.forEach((item) => {
        const targetId = manualObjectCorrectionTargetId(item);
        if (!targetId) {
          return;
        }
        objectManualGroups.set(targetId, [
          ...(objectManualGroups.get(targetId) || []),
          item,
        ]);
      });
      objectManualGroups.forEach((items) => {
        const chosen = chooseLatestManualCorrection(
          items,
          currentTime,
          isManualAnnotationVisibleInSelectedWorkspace,
        );
        if (chosen?.id) {
          authoritativeObjectManualIds.add(chosen.id);
        }
      });
      const manualOverlaySource = manualVisualAnnotations.filter((item) => {
        const targetId = manualObjectCorrectionTargetId(item);
        return !targetId || authoritativeObjectManualIds.has(item.id);
      });
      if (
        selectedManualId &&
        !manualOverlaySource.some((item) => item.id === selectedManualId)
      ) {
        const selectedManual = allManualVisualAnnotations.find(
          (item) => item.id === selectedManualId,
        );
        if (
          selectedManual &&
          (isManualAnnotationVisibleAtTime(selectedManual, currentTime) ||
            isManualAnnotationVisibleInSelectedWorkspace(selectedManual))
        ) {
          const targetId = manualObjectCorrectionTargetId(selectedManual);
          if (!targetId || authoritativeObjectManualIds.has(selectedManual.id)) {
            manualOverlaySource.push(selectedManual);
          }
        }
      }
      const manualOverlayIds = new Set(manualOverlaySource.map((item) => item.id).filter(Boolean));
      manualOverlaySource.forEach((item: ManualVisualAnnotation, index: number) => {
        if (item.geometry_type !== "box") {
          return;
        }
        const resolvedBox = resolveManualGeometryAtTime(item, currentTime);
        if (!resolvedBox) return;

        const namedNarrativeAgentAuthority = manualNarrativeAgentAuthorityRank(item) === 0
          ? activeManualSpatialOverrides
              .filter(({ item: candidate, box: candidateBox }) =>
                candidate.id !== item.id &&
                manualNarrativeAgentAuthorityRank(candidate) >= 3 &&
                narrativeAgentOccurrenceBelongsToObjectBox(resolvedBox, candidateBox),
              )
              .sort((left, right) =>
                manualNarrativeAgentAuthorityRank(right.item) - manualNarrativeAgentAuthorityRank(left.item) ||
                manualAnnotationUpdatedAt(right.item) - manualAnnotationUpdatedAt(left.item),
              )[0]?.item
          : undefined;
        const renderedManualLabel = resolveManualVisualDisplayLabel(
          namedNarrativeAgentAuthority || item,
        );

        overlays.push({
          key: `manual-${item.id || index}`,
          modality: "manual",
          label: renderedManualLabel,
          color: namedNarrativeAgentAuthority
            ? "border-emerald-300/90 bg-emerald-300/10"
            : "border-amber-300/90 bg-amber-300/10",
          normalizedBox: normalizeDraftBox(resolvedBox),
          x: resolvedBox.x * videoWidth,
          y: resolvedBox.y * videoHeight,
          w: resolvedBox.w * videoWidth,
          h: resolvedBox.h * videoHeight,
          sourceItem: namedNarrativeAgentAuthority
            ? {
                ...item,
                displayLabel: renderedManualLabel,
                narrative_agent_recognition: namedNarrativeAgentAuthority,
                master_schema_mature_label: {
                  label: renderedManualLabel,
                  authority: "manual_confirmation",
                  sourcePanel: "NarrativeAgentPanel",
                  source: "manual_visual_annotation",
                  sourceItem: namedNarrativeAgentAuthority,
                  traceback: namedNarrativeAgentAuthority.id,
                  evidence_refs: [namedNarrativeAgentAuthority.id],
                },
              }
            : item,
        });
      });
      meaningNetworkPresenceManualOverlays.forEach(({ interval, item, box }, index) => {
        if (item.id && manualOverlayIds.has(item.id)) {
          return;
        }
        const label = interval.label || resolveManualVisualDisplayLabel(item);
        overlays.push({
          key: `meaning-network-presence-${interval.id || index}`,
          modality: "manual",
          label,
          color: "border-teal-300/90 bg-teal-300/10",
          normalizedBox: normalizeDraftBox(box),
          x: box.x * videoWidth,
          y: box.y * videoHeight,
          w: box.w * videoWidth,
          h: box.h * videoHeight,
          sourceItem: {
            ...item,
            meaning_network_presence_interval: interval,
            master_schema_mature_label: {
              label,
              authority: interval.authority_level || "manual_correction",
              sourcePanel: "MeaningNetwork",
              source: "meaning_network_presence_interval",
              sourceItem: interval,
              traceback: interval.source_traceback_refs,
              evidence_refs: interval.source_evidence_refs,
            },
            bbox_mature_authority: {
              label,
              authority: interval.authority_level || "manual_correction",
              source: "master_schema",
              sourceItem: interval,
              traceback: interval.source_traceback_refs,
              evidence_refs: interval.source_evidence_refs,
            },
          },
        });
      });
    }

    if (
      selectedOverlayKey &&
      selectedOverlaySnapshot &&
      !overlays.some((overlay) => overlay.key === selectedOverlayKey)
    ) {
      const edit = selectedIndicationEdits[selectedOverlayKey];
      const padding = selectedOverlayTimelinePadding[selectedOverlayKey] || {
        before: 0,
        after: 0,
      };
      if (edit) {
        const intervalStart = clamp(
          Math.min(edit.start, edit.end) - Math.max(0, padding.before),
          0,
          duration || Number.MAX_SAFE_INTEGER,
        );
        const intervalEnd = clamp(
          Math.max(edit.start, edit.end) + Math.max(0, padding.after),
          0,
          duration || Number.MAX_SAFE_INTEGER,
        );
        if (
          currentTime >= intervalStart &&
          currentTime <= intervalEnd + MANUAL_INTERVAL_EDGE_TOLERANCE_SECONDS
        ) {
          overlays.push(selectedOverlaySnapshot);
        }
      }
    }

    return overlays;
  }, [
    activeExpressions,
    activeOCR,
    activeRawObjects,
    analysisData?.annotationCorrections?.master_schema_presence_intervals,
    analysisData?.masterSchemaResolvedEvidence?.records,
    analysisData?.metadata?.sourceAnnotations,
    allManualVisualAnnotations,
    backendProjectionBySubject,
    currentTime,
    localObjectLabelOverrides,
    manualVisualAnnotations,
    overlayToggles,
    projectionTimeBucket,
    resolveManualGeometryAtTime,
    isManualAnnotationVisibleInSelectedWorkspace,
    storedProliferationMatches,
    duration,
    selectedIndicationEdits,
    selectedOverlayKey,
    selectedOverlaySnapshot,
    selectedOverlayTimelinePadding,
    selectedWorkspaceAnnotationId,
    isLoading,
    videoUrl,
    videoId,
    videoHeight,
    videoWidth,
  ]);

  const selectedOverlay = useMemo(
    () => overlayBoxes.find((overlay) => overlay.key === selectedOverlayKey) || null,
    [overlayBoxes, selectedOverlayKey],
  );

  useEffect(() => {
    overlayGeometryDraftsRef.current = overlayGeometryDrafts;
  }, [overlayGeometryDrafts]);

  const getOverlayGeometryDraftForEditing = React.useCallback(
    (overlayKey: string): OverlayGeometryDraft | null => {
      const draft = overlayGeometryDrafts[overlayKey];
      if (!draft || !Number.isFinite(draft.time)) {
        return null;
      }
      const selectedOrEditing =
        selectedOverlayKey === overlayKey ||
        activeOverlayEditorKey === overlayKey ||
        overlayGeometryDrag?.overlayKey === overlayKey;
      const atDraftTimestamp = Math.abs(draft.time - currentTime) <= 0.075;
      return selectedOrEditing || atDraftTimestamp ? draft : null;
    },
    [
      activeOverlayEditorKey,
      currentTime,
      overlayGeometryDrafts,
      overlayGeometryDrag?.overlayKey,
      selectedOverlayKey,
    ],
  );

  const getOverlayNormalizedBox = React.useCallback(
    (overlay: OverlayBox): DraftBox => {
      const videoWidth = Math.max(1, videoRef.current?.videoWidth || 1);
      const videoHeight = Math.max(1, videoRef.current?.videoHeight || 1);
      const fallback = overlayBoxToNormalizedBox(overlay, videoWidth, videoHeight);
      const draft = getOverlayGeometryDraftForEditing(overlay.key);
      if (draft) {
        return draft.box;
      }
      return fallback;
    },
    [getOverlayGeometryDraftForEditing],
  );

  const restoreEvidenceToAnalysis = React.useCallback(
    async (request: RestoreEvidenceToAnalysisRequest) => {
      const targetVideoId = request.videoId || videoId;
      if (!targetVideoId) {
        return;
      }
      if (request.videoId && request.videoId !== videoId) {
        setVideoId(request.videoId);
      }
      const sourceItem =
        request.sourceItem && typeof request.sourceItem === "object"
          ? request.sourceItem
          : {};
      const intrinsicWidth = Math.max(1, videoRef.current?.videoWidth || videoWidth || 1);
      const intrinsicHeight = Math.max(1, videoRef.current?.videoHeight || videoHeight || 1);
      const geometrySource =
        sourceItem.normalizedBox ||
        sourceItem.normalized_box ||
        sourceItem.coordinates ||
        sourceItem.bbox ||
        sourceItem;
      const restoredBox = geometryToNormalizedBox(
        geometrySource,
        intrinsicWidth,
        intrinsicHeight,
      );
      if (!restoredBox) {
        setNativeSaveMessage("Could not restore detection: source geometry is missing.");
        return;
      }
      const rawStart =
        request.source_refs?.time_range?.start ??
        sourceItem.start_seconds ??
        sourceItem.startTimestamp ??
        sourceItem.start_timestamp ??
        request.source_refs?.video_time ??
        sourceItem.timestamp_seconds ??
        sourceItem.timestamp ??
        currentTime;
      const rawEnd =
        request.source_refs?.time_range?.end ??
        sourceItem.end_seconds ??
        sourceItem.endTimestamp ??
        sourceItem.end_timestamp ??
        rawStart;
      const start = clamp(
        Number.isFinite(Number(rawStart)) ? Number(rawStart) : currentTime,
        0,
        duration || Number.MAX_SAFE_INTEGER,
      );
      const end = clamp(
        Math.max(
          start + 0.001,
          Number.isFinite(Number(rawEnd)) ? Number(rawEnd) : start + 0.1,
        ),
        0,
        duration || Number.MAX_SAFE_INTEGER,
      );
      const label = governedOverlayLabel(
        String(
          request.claim_label ||
            sourceItem.displayLabel ||
            sourceItem.label ||
            sourceItem.class_name ||
            sourceItem.raw_class_name ||
            "Restored detection",
        ),
      ) || "Restored detection";
      const targetTrackId = String(
        sourceItem.trackId ??
          sourceItem.track_id ??
          request.source_refs?.bbox_id ??
          request.source_refs?.annotation_id ??
          "untracked",
      ).trim();
      const now = new Date().toISOString();
      const safeBox = normalizeDraftBox(restoredBox);
      const intervalScope = manualAnnotationTimeScopeKey(start, end);
      const bboxScope = manualAnnotationBBoxFingerprint(safeBox);
      const targetScope = targetTrackId.replace(/[^a-zA-Z0-9_.:-]+/g, "_") || "untracked";
      const annotationId = `${targetVideoId}:restore:${targetScope}:${intervalScope}:${bboxScope}`;
      const sourceTrackKeyframes =
        sourceItem.timestamp !== undefined
          ? [
            {
              time: Number(sourceItem.timestamp),
              coordinates: safeBox,
              source: "track" as const,
            },
            ].filter((keyframe) => Number.isFinite(keyframe.time))
          : [];
      const annotation = buildManualBBoxRoiAnnotation({
        analysisId: targetVideoId,
        annotationId,
        category: "OBJ",
        subcategory: "Object label",
        label,
        customLabel: label,
        box: safeBox,
        start,
        end,
        anchorTime: start,
        targetType: "restored_detection",
        targetId: targetTrackId,
        targetLabel: label,
        applyScope: "this_interval_only",
        openNote: "Restored from raw detection/provenance after analyst review.",
        sourceTrackKeyframes,
        supersedes: targetTrackId ? [targetTrackId] : [],
        authorityState: "manual_restored",
        relation: "extends",
        metadataPatch: {
          source_range_source: "restore_to_analysis",
        },
        confirmationFields: {
          provenance_restore: true,
        },
        confirmationEventId: `${targetVideoId}:restore-to-analysis:${annotationId}:${Date.now()}`,
        sourceNote: `Restored to analysis from ${request.sourcePanel || request.authority_source || "traceback"}.`,
        updatedAt: now,
      });
      const rawLabels = new Set(
        [
          sourceItem.raw_class_name,
          sourceItem.class_name,
          sourceItem.displayLabel,
          sourceItem.label,
          request.claim_label,
        ]
          .map((value) => normalizeEvidenceLabel(value))
          .filter(Boolean),
      );
      const trackNumber = Number(targetTrackId);
      const existingCorrections = analysisData?.annotationCorrections;
      const filteredOverrides = (existingCorrections?.label_overrides || []).filter((rule) => {
        if (rule.modality !== "object" || rule.corrected_value !== DROP_CORRECTION_VALUE) {
          return true;
        }
        if (!rawLabels.has(normalizeEvidenceLabel(rule.raw_value))) {
          return true;
        }
        const ruleTrack = Number(rule.target_track_id);
        const trackMatches =
          !Number.isFinite(trackNumber) ||
          !Number.isFinite(ruleTrack) ||
          ruleTrack === trackNumber;
        const ruleStart = Number(rule.target_start_timestamp ?? rule.target_timestamp ?? start);
        const ruleEnd = Number(rule.target_end_timestamp ?? rule.target_timestamp ?? ruleStart);
        const timeOverlaps =
          Math.max(Math.min(ruleStart, ruleEnd), start) <=
          Math.min(Math.max(ruleStart, ruleEnd), end) + MANUAL_INTERVAL_EDGE_TOLERANCE_SECONDS;
        return !(trackMatches && timeOverlaps);
      });
      const nextCorrections = upsertMasterSchemaPresenceIntervalForManualAnnotation(
        upsertManualVisualAnnotation(
          {
            ...(existingCorrections || {}),
            label_overrides: filteredOverrides,
          },
          annotation,
        ),
        annotation,
        { sourcePanel: "RestoreToAnalysis" },
      );
      try {
        const savedCorrections = await VideoService.saveAnnotationCorrections(
          targetVideoId,
          nextCorrections,
        );
        requireSavedManualVisualAnnotation(
          savedCorrections,
          annotation.id,
          "Restore to analysis",
        );
        applySavedAnnotationCorrections(savedCorrections);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setNativeSaveMessage(`Could not restore detection: ${message}`);
        return;
      }
      setSelectedWorkspaceAnnotationId(annotation.id);
      setSelectedOverlayKey(`manual-${annotation.id}`);
      setActiveOverlayEditorKey(null);
      setNativeSaveMessage(`Restored to analysis: ${label}`);
      eventBus.emit("nativeVisualAnnotationSaved", {
        videoId: targetVideoId,
        annotation,
        source_panel: "RestoreToAnalysis",
        propagation_required: true,
        proliferates_to: ["master_schema", "meaning_network", "video_panel", "traceback"],
      });
      eventBus.emit("restoreEvidenceToAnalysisCommitted", {
        videoId: targetVideoId,
        annotation,
        source_panel: request.sourcePanel || "TracebackDrawer",
        event_type: "master_schema_updated",
        affected_panels: ["video_panel", "bbox_roi_panel", "meaning_network", "master_schema", "traceback"],
      });
      broadcastAnalysisCorrectionRefresh(targetVideoId);
    },
    [
      analysisData?.annotationCorrections,
      applySavedAnnotationCorrections,
      currentTime,
      duration,
      videoHeight,
      videoId,
      videoWidth,
    ],
  );

  useEffect(() => {
    const handler = (request: RestoreEvidenceToAnalysisRequest) => {
      void restoreEvidenceToAnalysis(request);
    };
    eventBus.on("restoreEvidenceToAnalysisRequested", handler);
    return () => eventBus.off("restoreEvidenceToAnalysisRequested", handler);
  }, [restoreEvidenceToAnalysis]);

  const findExpressionPersonAnchor = React.useCallback(
    (overlay: OverlayBox): { item: DetectedObject; box: DraftBox; trackId: string | null } | null => {
      if (overlay.modality !== "expression") {
        return null;
      }
      const expressionBox = getOverlayNormalizedBox(overlay);
      const expressionCenter = {
        x: expressionBox.x + expressionBox.w / 2,
        y: expressionBox.y + expressionBox.h / 2,
      };
      const candidates = activeRawObjects
        .map((item) => {
          const box = detectedObjectToNormalizedBox(item, videoWidth, videoHeight);
          if (!box) {
            return null;
          }
          const className = normalizeEvidenceLabel(
            item.raw_class_name || item.class_name || item.displayLabel,
          );
          const containsCenter =
            expressionCenter.x >= box.x &&
            expressionCenter.x <= box.x + box.w &&
            expressionCenter.y >= box.y &&
            expressionCenter.y <= box.y + box.h;
          const iou = calculateDraftBoxIoU(expressionBox, box);
          const distance = calculateDraftBoxCenterDistance(expressionBox, box);
          const isPerson =
            className === "person" ||
            className.startsWith("person ") ||
            className.startsWith("person track");
          if (!isPerson || (!containsCenter && iou <= 0)) {
            return null;
          }
          return {
            item,
            box,
            trackId: objectTrackTargetId(item),
            score:
              (isPerson ? 100 : 0) +
              (containsCenter ? 10 : 0) +
              iou * 20 -
              distance,
          };
        })
        .filter(Boolean) as Array<{
          item: DetectedObject;
          box: DraftBox;
          trackId: string | null;
          score: number;
        }>;
      return candidates.sort((left, right) => right.score - left.score)[0] || null;
    },
    [activeRawObjects, getOverlayNormalizedBox, videoHeight, videoWidth],
  );

  const getRenderedVideoPoint = React.useCallback(
    (clientX: number, clientY: number) => {
      const videoElementRect = videoRef.current?.getBoundingClientRect();
      if (
        !renderedVideoRect ||
        !videoElementRect ||
        renderedVideoRect.width <= 0 ||
        renderedVideoRect.height <= 0
      ) {
        return null;
      }
      return clientPointToNormalizedVideoPoint({
        clientX,
        clientY,
        elementRect: videoElementRect,
        contentRect: renderedVideoRect,
      });
    },
    [renderedVideoRect],
  );

  const beginOverlayGeometryDrag = React.useCallback(
    (
      event: React.PointerEvent<HTMLElement>,
      overlay: OverlayBox,
      mode: OverlayGeometryDrag["mode"],
    ) => {
      const startPoint = getRenderedVideoPoint(event.clientX, event.clientY);
      if (!startPoint) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.setPointerCapture?.(event.pointerId);
      videoRef.current?.pause();
      setSelectedOverlayKey(overlay.key);
      setOverlayGeometryDrag({
        overlayKey: overlay.key,
        mode,
        startPoint,
        startBox: getOverlayNormalizedBox(overlay),
      });
    },
    [getOverlayNormalizedBox, getRenderedVideoPoint],
  );

  useEffect(() => {
    if (!overlayGeometryDrag) {
      return;
    }

    const handlePointerMove = (event: PointerEvent) => {
      const point = getRenderedVideoPoint(event.clientX, event.clientY);
      if (!point) {
        return;
      }
      const minSize = 0.004;
      const dx = point.x - overlayGeometryDrag.startPoint.x;
      const dy = point.y - overlayGeometryDrag.startPoint.y;
      const rawEndX = overlayGeometryDrag.startBox.x + overlayGeometryDrag.startBox.w + dx;
      const rawEndY = overlayGeometryDrag.startBox.y + overlayGeometryDrag.startBox.h + dy;
      const nextX = clamp(
        Math.min(overlayGeometryDrag.startBox.x, rawEndX),
        0,
        1 - minSize,
      );
      const nextY = clamp(
        Math.min(overlayGeometryDrag.startBox.y, rawEndY),
        0,
        1 - minSize,
      );
      const nextW = clamp(
        Math.abs(rawEndX - overlayGeometryDrag.startBox.x),
        minSize,
        1 - nextX,
      );
      const nextH = clamp(
        Math.abs(rawEndY - overlayGeometryDrag.startBox.y),
        minSize,
        1 - nextY,
      );
      const nextBox =
        overlayGeometryDrag.mode === "move"
          ? {
              ...overlayGeometryDrag.startBox,
              x: clamp(
                overlayGeometryDrag.startBox.x + dx,
                0,
                Math.max(0, 1 - overlayGeometryDrag.startBox.w),
              ),
              y: clamp(
                overlayGeometryDrag.startBox.y + dy,
                0,
                Math.max(0, 1 - overlayGeometryDrag.startBox.h),
              ),
            }
          : {
              ...overlayGeometryDrag.startBox,
              x: nextX,
              y: nextY,
              w: nextW,
              h: nextH,
            };

      setOverlayGeometryDrafts((current) => {
        const nextDraft = {
          box: normalizeDraftBox(nextBox),
          time: currentTime,
        };
        const nextDrafts = {
          ...current,
          [overlayGeometryDrag.overlayKey]: nextDraft,
        };
        overlayGeometryDraftsRef.current = nextDrafts;
        return nextDrafts;
      });
    };

    const handlePointerUp = () => {
      const draft = overlayGeometryDraftsRef.current[overlayGeometryDrag.overlayKey];
      if (draft) {
        setPendingOverlayGeometryAutoSave({
          overlayKey: overlayGeometryDrag.overlayKey,
          box: draft.box,
          time: draft.time,
          requestId: Date.now(),
        });
      }
      setOverlayGeometryDrag(null);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [currentTime, getRenderedVideoPoint, overlayGeometryDrag]);

  const getOverlayTimestamp = React.useCallback(
    (overlay: OverlayBox) => {
      const source = overlay.sourceItem || {};
      const attachedManual = getAttachedManualAnnotation(source);
      const timestamp =
        typeof attachedManual?.timestamp_seconds === "number"
          ? attachedManual.timestamp_seconds
          : typeof attachedManual?.start_seconds === "number"
            ? attachedManual.start_seconds
          : typeof source.timestamp_seconds === "number"
            ? source.timestamp_seconds
          : typeof source.timestamp === "number"
            ? source.timestamp
            : typeof source.startTimestamp === "number"
              ? source.startTimestamp
              : currentTime;
      return Number.isFinite(timestamp) ? Number(timestamp) : currentTime;
    },
    [currentTime],
  );

  const getOverlayTimeBounds = React.useCallback(
    (overlay: OverlayBox) => {
      const source = overlay.sourceItem || {};
      const attachedManual = getAttachedManualAnnotation(source);
      const timestamp = getOverlayTimestamp(overlay);
      const rawStart =
        typeof attachedManual?.start_seconds === "number"
          ? attachedManual.start_seconds
          : typeof source.start_seconds === "number"
            ? source.start_seconds
          : typeof source.startTimestamp === "number"
            ? source.startTimestamp
            : typeof source.start_timestamp === "number"
              ? source.start_timestamp
              : timestamp;
      const rawEnd =
        typeof attachedManual?.end_seconds === "number"
          ? attachedManual.end_seconds
          : typeof source.end_seconds === "number"
            ? source.end_seconds
          : typeof source.endTimestamp === "number"
            ? source.endTimestamp
            : typeof source.end_timestamp === "number"
              ? source.end_timestamp
              : timestamp;
      const start = Number.isFinite(rawStart) ? Number(rawStart) : timestamp;
      const end = Number.isFinite(rawEnd) ? Number(rawEnd) : timestamp;
      return {
        start: clamp(Math.min(start, end), 0, duration || Number.MAX_SAFE_INTEGER),
        end: clamp(Math.max(start, end, timestamp + 0.1), 0, duration || Number.MAX_SAFE_INTEGER),
      };
    },
    [duration, getOverlayTimestamp],
  );

  const getOverlayInteractionTime = React.useCallback(
    (overlay: OverlayBox) => {
      const bounds = getOverlayTimeBounds(overlay);
      const scrubValue =
        selectedOverlayScrub?.overlayKey === overlay.key
          ? selectedOverlayScrub.value
          : null;
      const visibleTime =
        typeof scrubValue === "number" && Number.isFinite(scrubValue)
          ? scrubValue
          : currentTime;
      if (
        selectedOverlayKey === overlay.key &&
        Number.isFinite(visibleTime)
      ) {
        return clamp(visibleTime, 0, duration || Number.MAX_SAFE_INTEGER);
      }
      if (
        Number.isFinite(visibleTime) &&
        visibleTime >= bounds.start - MANUAL_INTERVAL_EDGE_TOLERANCE_SECONDS &&
        visibleTime <= bounds.end + MANUAL_INTERVAL_EDGE_TOLERANCE_SECONDS
      ) {
        return clamp(visibleTime, 0, duration || Number.MAX_SAFE_INTEGER);
      }
      return getOverlayTimestamp(overlay);
    },
    [
      currentTime,
      duration,
      getOverlayTimeBounds,
      getOverlayTimestamp,
      selectedOverlayKey,
      selectedOverlayScrub,
    ],
  );

  const buildIndicationEditForOverlay = React.useCallback(
    (overlay: OverlayBox): SelectedIndicationEdit => {
      const source = overlay.sourceItem || {};
      const bounds = getOverlayTimeBounds(overlay);
      const category = getDefaultCategoryForOverlay(overlay);
      const visibleTime =
        Number.isFinite(currentTime) ? clamp(currentTime, 0, duration || Number.MAX_SAFE_INTEGER) : bounds.start;
      const useVisibleObjectTime =
        overlay.modality === "object" &&
        Number.isFinite(visibleTime) &&
        (visibleTime < bounds.start - MANUAL_INTERVAL_EDGE_TOLERANCE_SECONDS ||
          visibleTime > bounds.end + MANUAL_INTERVAL_EDGE_TOLERANCE_SECONDS);
      const editStart = useVisibleObjectTime ? visibleTime : bounds.start;
      const editEnd = useVisibleObjectTime
        ? Math.min(visibleTime + 0.1, duration || Number.MAX_SAFE_INTEGER)
        : bounds.end;
      const manual =
        overlay.modality === "manual"
          ? (source as ManualVisualAnnotation)
          : getAttachedManualAnnotation(source);
      const needsNarrativeAgentConfirmation = Boolean(
        source.narrative_agent_confirmation_required,
      );
      const label = needsNarrativeAgentConfirmation
        ? ""
        : (manual ? resolveManualVisualDisplayLabel(manual) : "") ||
          overlay.label ||
          "";
      return {
        category:
          manual?.category ||
          (needsNarrativeAgentConfirmation ? "Identification" : category),
        subcategory:
          manual?.subcategory ||
          getFirstSubcategoryForCategory(
            manual?.category ||
              (needsNarrativeAgentConfirmation ? "Identification" : category),
        ),
        label,
        identityAffirmation: manual?.identity_affirmation || "",
        applyScope:
          ((manual?.metadata_correlation as any)?.apply_scope as BBoxRoiApplyScope) ||
          "this_interval_only",
        quickAnnotations:
          ((manual?.metadata_correlation as any)?.quick_annotations as string[]) ||
          [],
        start: editStart,
        end: Math.max(editEnd, editStart + 0.001),
        note: manual?.open_note || "",
      };
    },
    [currentTime, duration, getOverlayTimeBounds],
  );

  const getSelectedIndicationEdit = React.useCallback(
    (overlay: OverlayBox) =>
      selectedIndicationEdits[overlay.key] || buildIndicationEditForOverlay(overlay),
    [buildIndicationEditForOverlay, selectedIndicationEdits],
  );

  const updateSelectedIndicationEdit = React.useCallback(
    (overlayKey: string, patch: Partial<SelectedIndicationEdit>) => {
      setSelectedIndicationEdits((current) => {
        const overlay = overlayBoxes.find((item) => item.key === overlayKey);
        const base =
          current[overlayKey] || (overlay ? buildIndicationEditForOverlay(overlay) : null);
        if (!base) return current;
        const next = { ...base, ...patch };
        if (patch.category && patch.category !== base.category) {
          next.subcategory = getFirstSubcategoryForCategory(patch.category);
          next.label = resolveIndicationLabel(patch.category, next.label);
        }
        next.start = clamp(Number(next.start), 0, duration || Number.MAX_SAFE_INTEGER);
        next.end = clamp(
          Math.max(Number(next.end), next.start + 0.001),
          0,
          duration || Number.MAX_SAFE_INTEGER,
        );
        return {
          ...current,
          [overlayKey]: next,
        };
      });
    },
    [buildIndicationEditForOverlay, duration, overlayBoxes],
  );

  const updateSelectedOverlayProliferation = React.useCallback(
    (overlayKey: string, patch: Partial<ProliferationLauncherState>) => {
      setSelectedOverlayProliferation((current) => ({
        ...current,
        [overlayKey]: {
          ...DEFAULT_PROLIFERATION_LAUNCHER,
          ...(current[overlayKey] || {}),
          ...patch,
        },
      }));
    },
    [],
  );

  const prepareProliferationFromOverlay = React.useCallback(
    (
      overlay: OverlayBox,
      edit: SelectedIndicationEdit,
      launcher: ProliferationLauncherState,
      sourceLabel: string,
    ) => {
      const normalizedBox = getOverlayNormalizedBox(overlay);
      const sourceItem =
        overlay.sourceItem && typeof overlay.sourceItem === "object"
          ? (overlay.sourceItem as Record<string, unknown>)
          : {};
      const sourceCorrelation =
        sourceItem.metadata_correlation && typeof sourceItem.metadata_correlation === "object"
          ? (sourceItem.metadata_correlation as Record<string, unknown>)
          : {};
      const sourceTrackId =
        sourceItem.trackId ??
        sourceItem.track_id ??
        sourceCorrelation.target_id ??
        sourceCorrelation.track_id;
      const request = {
        request_id: `proliferate-${Date.now()}-${overlay.key}`,
        created_at: new Date().toISOString(),
        video_id: videoId,
        evidence: {
          overlay_key: overlay.key,
          modality: overlay.modality,
          label: edit.label || overlay.label,
          source_label: sourceLabel || overlay.label,
          category: edit.category,
          source_track_id:
            sourceTrackId !== undefined && sourceTrackId !== null ? String(sourceTrackId) : undefined,
          source_target_type:
            typeof sourceCorrelation.target_type === "string"
              ? sourceCorrelation.target_type
              : overlay.modality,
          geometry: {
            geometry_type: "bbox",
            coordinate_system: "normalized",
            bbox: {
              x: Number(normalizedBox.x.toFixed(6)),
              y: Number(normalizedBox.y.toFixed(6)),
              width: Number(normalizedBox.w.toFixed(6)),
              height: Number(normalizedBox.h.toFixed(6)),
            },
          },
          interval: {
            start: Number(edit.start.toFixed(3)),
            end: Number(edit.end.toFixed(3)),
          },
        },
        scope: launcher.scope,
        target: launcher.target,
        governance: {
          manual_correction_wins: true,
          evidence_linked_not_timeline_linear: true,
          analyst_confirmation_is_optional: true,
          outputs_are_candidates_until_verified_by_evidence: true,
        },
      };

      if (typeof window !== "undefined") {
        const storageKey = "vaa1.proliferation.requests";
        const existing = JSON.parse(getBrowserStorageItem(storageKey) || "[]");
        setBrowserStorageItem(
          storageKey,
          JSON.stringify([request, ...(Array.isArray(existing) ? existing : [])].slice(0, 25)),
        );
      }
      eventBus.emit("evidenceProliferationRequested", request);
      updateSelectedOverlayProliferation(overlay.key, {
        open: true,
        requestProgress: 100,
        matchingProgress: 25,
        candidateCount: 0,
        candidates: [],
        error: undefined,
        message: "Request prepared. Matching candidates...",
      });
      void apiService
        .matchEvidenceProliferation(videoId, request)
        .then((result) => {
          eventBus.emit("evidenceProliferationMatched", {
            videoId,
            overlayKey: overlay.key,
            request,
            result,
          });
          if (typeof window !== "undefined") {
            const storageKey = "vaa1.proliferation.matches";
            const existing = JSON.parse(getBrowserStorageItem(storageKey) || "[]");
            const nextMatches = [
              {
                videoId,
                overlayKey: overlay.key,
                request_id: result.request_id,
                candidate_count: result.candidate_count,
                candidates: result.candidates || [],
                updated_at: new Date().toISOString(),
              },
              ...(Array.isArray(existing) ? existing : []),
            ].slice(0, 25);
            setBrowserStorageItem(storageKey, JSON.stringify(nextMatches));
            setStoredProliferationMatches(nextMatches);
          }
          updateSelectedOverlayProliferation(overlay.key, {
            open: true,
            requestProgress: result.progress?.request_preparation ?? 100,
            matchingProgress: result.progress?.candidate_matching ?? 100,
            candidateCount: result.candidate_count ?? result.candidates?.length ?? 0,
            candidates: result.candidates || [],
            error: undefined,
            message: `Candidate matching complete: ${
              result.candidate_count ?? result.candidates?.length ?? 0
            } candidate${(result.candidate_count ?? result.candidates?.length ?? 0) === 1 ? "" : "s"}.`,
          });
        })
        .catch((error) => {
          const errorMessage = error instanceof Error ? error.message : String(error);
          const backendNeedsRefresh = errorMessage.includes("404");
          updateSelectedOverlayProliferation(overlay.key, {
            open: true,
            requestProgress: 100,
            matchingProgress: 0,
            candidateCount: 0,
            candidates: [],
            error: backendNeedsRefresh
              ? "Candidate search is not available in the running analysis service yet. Refresh the analysis service, then prepare candidates again."
              : errorMessage,
            message: backendNeedsRefresh
              ? "Request prepared. Candidate search service needs refresh."
              : "Request prepared. Candidate matching could not run.",
          });
        });
    },
    [getOverlayNormalizedBox, updateSelectedOverlayProliferation, videoId],
  );

  const runMatcherRefreshFromOverlay = React.useCallback(
    (overlay: OverlayBox, edit: SelectedIndicationEdit) => {
      if (!videoId) {
        return;
      }
      updateSelectedOverlayProliferation(overlay.key, {
        open: true,
        requestProgress: 100,
        matchingProgress: 20,
        candidateCount: 0,
        candidates: [],
        error: undefined,
        message: "Matcher refresh running from this BBox evidence...",
      });
      eventBus.emit("openTopologyMatcherRefreshRequested", {
        videoId,
        overlayKey: overlay.key,
        sourcePanel: "VideoPanel",
        sourceLabel: edit.label || overlay.label,
        sourceTimeRange: { start: edit.start, end: edit.end },
        governance: {
          diagnostic_only: true,
          manual_correction_wins: true,
          candidate_is_not_mature_truth: true,
        },
      });
      void apiService
        .refreshEvidenceProliferationMatcher(videoId, {
          request_limit: 12,
          candidate_limit: 25,
        })
        .then((result) => {
          const candidateCount = Number(result.candidate_count || 0);
          const matchCount = Number(result.match_count || 0);
          updateSelectedOverlayProliferation(overlay.key, {
            open: true,
            requestProgress: 100,
            matchingProgress: 100,
            candidateCount,
            candidates: [],
            error: undefined,
            message: `Matcher refreshed: ${matchCount} run${matchCount === 1 ? "" : "s"}, ${candidateCount} candidate${candidateCount === 1 ? "" : "s"}. Open Maturation > Scanner to review.`,
          });
          eventBus.emit("openTopologyMatcherRefreshed", {
            videoId,
            overlayKey: overlay.key,
            result,
          });
          eventBus.emit("analysisCorrectionsChanged", { analysisId: videoId });
        })
        .catch((error) => {
          updateSelectedOverlayProliferation(overlay.key, {
            open: true,
            requestProgress: 100,
            matchingProgress: 0,
            candidateCount: 0,
            candidates: [],
            error: error instanceof Error ? error.message : "Matcher refresh failed",
            message: "Matcher refresh failed.",
          });
          eventBus.emit("openTopologyMatcherRefreshFailed", {
            videoId,
            overlayKey: overlay.key,
            error: error instanceof Error ? error.message : "Matcher refresh failed",
          });
        });
    },
    [updateSelectedOverlayProliferation, videoId],
  );

  const cutSelectedIndicationOut = React.useCallback(
    (overlayKey: string, explicitCutTime?: number) => {
      const cutTime =
        typeof explicitCutTime === "number"
          ? explicitCutTime
          : selectedOverlayScrub?.overlayKey === overlayKey
          ? selectedOverlayScrub.value
          : currentTime;
      updateSelectedIndicationEdit(overlayKey, { end: cutTime });
      setSelectedOverlayScrub({ overlayKey, value: cutTime, active: false });
    },
    [currentTime, selectedOverlayScrub, updateSelectedIndicationEdit],
  );

  const finishSelectedOverlayTimeDraw = React.useCallback(
    (overlayKey: string, fallbackTime: number) => {
      const drag =
        selectedOverlayTimeDrag?.overlayKey === overlayKey
          ? selectedOverlayTimeDrag
          : null;
      const releaseTime =
        selectedOverlayScrub?.overlayKey === overlayKey
          ? selectedOverlayScrub.value
          : fallbackTime;
      if (drag) {
        const start = Math.min(drag.start, releaseTime);
        const end = Math.max(drag.start, releaseTime, start + 0.001);
        updateSelectedIndicationEdit(overlayKey, { start, end });
      }
      setSelectedOverlayTimeDrag(null);
      finishSelectedOverlayScrub();
    },
    [
      finishSelectedOverlayScrub,
      selectedOverlayScrub,
      selectedOverlayTimeDrag,
      updateSelectedIndicationEdit,
    ],
  );

  const scrubAndExtendSelectedOverlay = React.useCallback(
    (
      overlayKey: string,
      nextTime: number,
      minTime: number,
      maxTime: number,
      edit: SelectedIndicationEdit,
      _overdraftActive: boolean,
    ) => {
      const safeTime = clamp(nextTime, minTime, maxTime);
      scrubSelectedOverlayTo(overlayKey, safeTime, minTime, maxTime);
      const patch: Partial<SelectedIndicationEdit> = {};
      if (safeTime < edit.start) {
        patch.start = safeTime;
      }
      if (safeTime > edit.end) {
        patch.end = safeTime;
      }
      if (patch.start !== undefined || patch.end !== undefined) {
        updateSelectedIndicationEdit(overlayKey, patch);
      }
    },
    [scrubSelectedOverlayTo, updateSelectedIndicationEdit],
  );

  const commitSelectedTimeInput = React.useCallback(
    (
      inputKey: string,
      overlayKey: string,
      field: "start" | "end",
      fallbackValue: number,
    ) => {
      setSelectedTimeInputDrafts((current) => {
        const draftValue = current[inputKey];
        if (draftValue === undefined) {
          return current;
        }
        const parsed = parsePreciseTimeInput(draftValue);
        if (parsed !== null) {
          updateSelectedIndicationEdit(overlayKey, { [field]: parsed });
        }
        const next = { ...current };
        next[inputKey] = formatPreciseTime(parsed ?? fallbackValue);
        window.setTimeout(() => {
          setSelectedTimeInputDrafts((latest) => {
            const cleared = { ...latest };
            delete cleared[inputKey];
            return cleared;
          });
        }, 0);
        return next;
      });
    },
    [updateSelectedIndicationEdit],
  );

  const resolveEditWithTimeInputDrafts = React.useCallback(
    (
      overlayKey: string,
      edit: SelectedIndicationEdit,
    ): SelectedIndicationEdit => {
      const startDraft = selectedTimeInputDrafts[`${overlayKey}:start`];
      const endDraft = selectedTimeInputDrafts[`${overlayKey}:end`];
      const parsedStart =
        startDraft !== undefined ? parsePreciseTimeInput(startDraft) : null;
      const parsedEnd =
        endDraft !== undefined ? parsePreciseTimeInput(endDraft) : null;
      const start = clamp(
        parsedStart ?? edit.start,
        0,
        duration || Number.MAX_SAFE_INTEGER,
      );
      const end = clamp(
        Math.max(parsedEnd ?? edit.end, start + 0.001),
        0,
        duration || Number.MAX_SAFE_INTEGER,
      );
      return {
        ...edit,
        start,
        end,
      };
    },
    [duration, selectedTimeInputDrafts],
  );

  const clearSelectedTimeInputDraftsForOverlay = React.useCallback((overlayKey: string) => {
    setSelectedTimeInputDrafts((current) => {
      const startKey = `${overlayKey}:start`;
      const endKey = `${overlayKey}:end`;
      if (current[startKey] === undefined && current[endKey] === undefined) {
        return current;
      }
      const next = { ...current };
      delete next[startKey];
      delete next[endKey];
      return next;
    });
  }, []);

  const selectOverlayForEditing = React.useCallback(
    (overlay: OverlayBox) => {
      const source = overlay.sourceItem || {};
      const attachedManual =
        overlay.modality === "manual"
          ? (source as ManualVisualAnnotation)
          : getAttachedManualAnnotation(source);
      const authoritativeEdit = buildIndicationEditForOverlay(overlay);
      setSelectedIndicationEdits((current) =>
        selectedOverlayKey === overlay.key && current[overlay.key]
          ? current
          : {
              ...current,
              [overlay.key]: authoritativeEdit,
            },
      );
      setSelectedWorkspaceAnnotationId(attachedManual?.id || null);
      setSelectedOverlayKey(overlay.key);
      setSelectedOverlaySnapshot(overlay);
      if (videoId) {
        const timestamp = getOverlayInteractionTime(overlay);
        eventBus.emit<GovernedBBoxFocus>("governedBBoxFocusChanged", {
          videoId,
          source: "VideoPanel",
          evidenceId: attachedManual?.id || source.id || source.annotation_id || overlay.key,
          timestamp,
          timeRange: {
            start: Number.isFinite(Number(source.start_seconds ?? source.start_time))
              ? Number(source.start_seconds ?? source.start_time)
              : timestamp,
            end: Number.isFinite(Number(source.end_seconds ?? source.end_time))
              ? Number(source.end_seconds ?? source.end_time)
              : timestamp,
          },
          bbox: getOverlayNormalizedBox(overlay),
          label: overlay.label,
          clockId: CANONICAL_SOURCE_CLOCK_ID,
          timingStatus: sourceClockStatusForAuthority(
            attachedManual ? "explicit_user_correction" : "source_measured",
          ),
        });
      }
    },
    [
      buildIndicationEditForOverlay,
      getAttachedManualAnnotation,
      getOverlayInteractionTime,
      getOverlayNormalizedBox,
      selectedOverlayKey,
      videoId,
    ],
  );

  useEffect(() => {
    const handler = (focus: GovernedBBoxFocus) => {
      if (!focus || focus.source === "VideoPanel") return;
      if (focus.clockId !== CANONICAL_SOURCE_CLOCK_ID) return;
      if (focus.videoId && videoId && focus.videoId !== videoId) return;
      setPendingGovernedBBoxFocus(focus);
      publishSourceTime(videoId, focus.timestamp);
    };
    eventBus.on<GovernedBBoxFocus>("governedBBoxFocusChanged", handler);
    return () => eventBus.off<GovernedBBoxFocus>("governedBBoxFocusChanged", handler);
  }, [videoId]);

  useEffect(() => {
    const handler = (focus: BehavioralForensicFocus) => {
      if (!focus?.record || (focus.videoId && videoId && focus.videoId !== videoId)) return;
      setBehavioralForensicFocus(focus);
      publishSourceTime(videoId || focus.videoId, focus.record.source_interval.start);
    };
    eventBus.on<BehavioralForensicFocus>("behavioralForensicFocus", handler);
    return () => eventBus.off<BehavioralForensicFocus>("behavioralForensicFocus", handler);
  }, [videoId]);

  useEffect(() => {
    if (!pendingGovernedBBoxFocus || overlayBoxes.length === 0) return;
    const evidenceId = pendingGovernedBBoxFocus.evidenceId || "";
    const focusBox = pendingGovernedBBoxFocus.bbox as DraftBox | null | undefined;
    const focusLabel = normalizeEvidenceLabel(pendingGovernedBBoxFocus.label || "");
    const rankedMatches = overlayBoxes.map((overlay) => {
      const source = overlay.sourceItem || {};
      const attachedManual =
        overlay.modality === "manual"
          ? (source as ManualVisualAnnotation)
          : getAttachedManualAnnotation(source);
      const references = [overlay.key, source.id, source.annotation_id, attachedManual?.id]
        .filter(Boolean)
        .map(String);
      const exactReference = Boolean(
        evidenceId && references.some((value) =>
          value === evidenceId ||
          `manual-${value}` === evidenceId ||
          evidenceId.includes(value) ||
          value.includes(evidenceId),
        ),
      );
      const overlayBox = getOverlayNormalizedBox(overlay);
      const spatialOverlap = focusBox
        ? calculateDraftBoxIoU(overlayBox, focusBox)
        : 0;
      const overlayLabel = normalizeEvidenceLabel(overlay.label || source.displayLabel || source.class_name || "");
      const labelSupport = Boolean(
        focusLabel && overlayLabel &&
          (focusLabel === overlayLabel || focusLabel.includes(overlayLabel) || overlayLabel.includes(focusLabel)),
      );
      return {
        overlay,
        score: (exactReference ? 1000 : 0) + spatialOverlap * 100 + (labelSupport ? 25 : 0),
        eligible: exactReference || spatialOverlap >= 0.12 || labelSupport,
      };
    });
    const match = rankedMatches
      .filter((candidate) => candidate.eligible)
      .sort((left, right) => right.score - left.score)[0]?.overlay;
    if (!match) return;
    const source = match.sourceItem || {};
    const attachedManual =
      match.modality === "manual"
        ? (source as ManualVisualAnnotation)
        : getAttachedManualAnnotation(source);
    setSelectedWorkspaceAnnotationId(attachedManual?.id || null);
    setSelectedOverlayKey(match.key);
    setSelectedOverlaySnapshot(match);
    setPendingGovernedBBoxFocus(null);
  }, [getAttachedManualAnnotation, getOverlayNormalizedBox, overlayBoxes, pendingGovernedBBoxFocus]);

  useEffect(() => {
    if (!pendingObjectOverlayEdit || overlayBoxes.length === 0) {
      return;
    }
    const match = overlayBoxes.find((overlay) => {
      if (overlay.modality !== "object") {
        return false;
      }
      const source = overlay.sourceItem || {};
      const sameTrack =
        pendingObjectOverlayEdit.trackId !== undefined &&
        Number(source.trackId ?? source.track_id) ===
          Number(pendingObjectOverlayEdit.trackId);
      const sameLabel =
        pendingObjectOverlayEdit.label &&
        String(overlay.label || source.displayLabel || source.class_name || "")
          .toLowerCase()
          .includes(String(pendingObjectOverlayEdit.label).toLowerCase());
      return sameTrack || sameLabel;
    });
    if (!match) {
      return;
    }
    const authoritativeEdit = buildIndicationEditForOverlay(match);
    setSelectedIndicationEdits((current) => ({
      ...current,
      [match.key]: {
        ...authoritativeEdit,
        start:
          typeof pendingObjectOverlayEdit.start === "number"
            ? pendingObjectOverlayEdit.start
            : authoritativeEdit.start,
        end:
          typeof pendingObjectOverlayEdit.end === "number"
            ? pendingObjectOverlayEdit.end
            : authoritativeEdit.end,
        category:
          pendingObjectOverlayEdit.category ||
          authoritativeEdit.category,
        note:
          pendingObjectOverlayEdit.note ??
          authoritativeEdit.note,
      },
    }));
    setSelectedOverlayKey(match.key);
    setActiveOverlayEditorKey(match.key);
    setPendingObjectOverlayEdit(null);
  }, [buildIndicationEditForOverlay, overlayBoxes, pendingObjectOverlayEdit]);

  const openEvidencePanelForOverlay = React.useCallback(
    (overlay: OverlayBox) => {
      if (!videoId) {
        return;
      }

      const source = overlay.sourceItem || {};
      const timestamp = getOverlayInteractionTime(overlay);

      // Maturation owns the current BBox worktable while it is open. Overlay
      // navigation remains bidirectional, but must not replace that workflow
      // with an implicit Objects or leaf-panel route.
      if (eventBus.getLast<boolean>("maturationWorkbenchActive")) {
        eventBus.emit("videoIdChanged", videoId);
        publishSourceTime(videoId, timestamp);
        return;
      }

      let panelType = "MasterSchema";
      if (overlay.modality === "object") {
        panelType = "OBJDetection";
      } else if (overlay.modality === "ocr") {
        panelType = "OCR";
      } else if (overlay.modality === "expression") {
        panelType = "Expressions";
      } else if (overlay.modality === "manual") {
        const annotation = source as ManualVisualAnnotation;
        panelType = MANUAL_CATEGORY_PANEL_MAP[annotation.category] || "MasterSchema";
      }

      openPanel(panelType, {
        videoId,
        source: "video_overlay",
        evidenceKey: overlay.key,
        timestamp,
      });
      eventBus.emit("videoIdChanged", videoId);
      publishSourceTime(videoId, timestamp);
      eventBus.emit("videoEvidenceSelected", {
        videoId,
        panelType,
        overlayKey: overlay.key,
        modality: overlay.modality,
        timestamp,
        label: overlay.label,
        sourceItem: source,
      });
    },
    [getOverlayInteractionTime, openPanel, videoId],
  );

  const openTracebackForOverlay = React.useCallback(
    (overlay: OverlayBox, edit?: SelectedIndicationEdit) => {
      if (!videoId) {
        return;
      }
      const source = overlay.sourceItem || {};
      const timestamp = getOverlayInteractionTime(overlay);
      const sourceTrackId = source.trackId ?? source.track_id;
      const matureAuthority =
        source.bbox_mature_authority ||
        source.narrative_agent_recognition ||
        source.master_schema_mature_label ||
        source.manual_annotation;
      const manualAuthority = overlay.modality === "manual" || Boolean(source.manual_annotation);
      const payload = {
        videoId,
        sourcePanel: "VideoPanel",
        claim_id: `${videoId}:${overlay.key}`,
        claim_label: source.displayLabel || overlay.label,
        claim_type: overlay.modality,
        claim_status: manualAuthority
          ? "manual authority"
          : source.raw_detection_hidden ? "candidate" : "reviewable",
        maturity_level:
          manualAuthority ? "manual_annotation" :
          matureAuthority?.authority ||
          source.annotationCategory ||
          (source.raw_detection_hidden ? "narrative_agent_candidate" : "candidate"),
        confidence:
          manualAuthority ? 1 :
          typeof source.confidence === "number" ? Number(source.confidence) : null,
        authority_level:
          manualAuthority ? "manual_annotation" :
          matureAuthority?.authority ||
          (source.manual_annotation ? "manual_annotation" : "candidate"),
        authority_source:
          matureAuthority?.sourcePanel ||
          matureAuthority?.source ||
          source.sourceType ||
          "VideoPanel",
        review_status: source.raw_detection_hidden ? "requires analyst confirmation" : "reviewable",
        source_refs: {
          media_id: videoId,
          video_time: timestamp,
          time_range: edit ? { start: edit.start, end: edit.end } : undefined,
          bbox_id: sourceTrackId !== undefined && sourceTrackId !== null
            ? String(sourceTrackId)
            : overlay.key,
          roi_id: overlay.modality === "manual" ? overlay.key : undefined,
          annotation_id: source.manual_annotation?.id || source.id,
        },
        sourceItem: {
          ...source,
          label: overlay.label,
          normalizedBox: getOverlayNormalizedBox(overlay),
          evidence_refs: source.evidence_refs || matureAuthority?.evidence_refs,
          source_bbox_refs: source.source_bbox_refs || matureAuthority?.source_bbox_refs,
          source_frame_refs: source.source_frame_refs || matureAuthority?.source_frame_refs,
          traceback: source.traceback || matureAuthority?.traceback,
        },
      };
      openPanel("TracebackDrawer", { payload });
      eventBus.emit("tracebackOpenRequested", payload);
    },
    [getOverlayInteractionTime, getOverlayNormalizedBox, openPanel, videoId],
  );

  const openTracebackForDroppedEvidence = React.useCallback(
    (entry: DroppedEvidenceRepositoryItem) => {
      if (!videoId) {
        return;
      }
      const normalizedBox = entry.normalizedBox;
      const sourceItem = (entry.sourceItem || {}) as Partial<DetectedObject>;
      const payload = {
        videoId,
        sourcePanel: "DroppedEvidenceRepository",
        claim_id: entry.id,
        claim_label: entry.label,
        claim_type: "object",
        claim_status: "dropped",
        maturity_level: "raw_detection_retained_as_traceback",
        confidence:
          typeof sourceItem.confidence === "number" ? Number(sourceItem.confidence) : null,
        authority_level: "detector",
        authority_source: "raw_detection_repository",
        review_status: normalizedBox ? "restore_available" : "source_geometry_missing",
        source_refs: {
          media_id: videoId,
          video_time: entry.start,
          time_range: {
            start: entry.start,
            end: entry.end,
          },
          bbox_id: entry.trackId || entry.id,
        },
        sourceItem: {
          ...sourceItem,
          label: entry.label,
          displayLabel: entry.label,
          normalizedBox,
          traceback: `drop-rule:${entry.rule.id}`,
        },
      };
      openPanel("TracebackDrawer", { payload });
      eventBus.emit("tracebackOpenRequested", payload);
    },
    [openPanel, videoId],
  );

  const restoreDroppedEvidence = React.useCallback(
    (entry: DroppedEvidenceRepositoryItem) => {
      if (!videoId || !entry.sourceItem || !entry.normalizedBox) {
        setNativeSaveMessage("Could not restore dropped evidence: source geometry is missing.");
        return;
      }
      void restoreEvidenceToAnalysis({
        videoId,
        sourcePanel: "DroppedEvidenceRepository",
        sourceItem: {
          ...entry.sourceItem,
          label: entry.label,
          displayLabel: entry.label,
          normalizedBox: entry.normalizedBox,
        },
        source_refs: {
          video_time: entry.start,
          time_range: {
            start: entry.start,
            end: entry.end,
          },
          bbox_id: entry.trackId || entry.id,
        },
        claim_label: entry.label,
        claim_type: "object",
        authority_source: "raw_detection_repository",
      });
    },
    [restoreEvidenceToAnalysis, videoId],
  );

  const seedForensicRoiFromOverlay = React.useCallback(
    (overlay: OverlayBox, edit?: SelectedIndicationEdit) => {
      if (!videoId || !videoRef.current) {
        return;
      }
      const videoWidth = Math.max(1, videoRef.current.videoWidth || 1);
      const videoHeight = Math.max(1, videoRef.current.videoHeight || 1);
      const indication = edit || getSelectedIndicationEdit(overlay);
      const timestamp = clamp(indication.start, 0, duration || Number.MAX_SAFE_INTEGER);
      const endTimestamp = clamp(
        Math.max(indication.end, timestamp + 0.001),
        0,
        duration || Number.MAX_SAFE_INTEGER,
      );
      const intent: ForensicRoiIntent =
        indication.category === "OCR" || overlay.modality === "ocr"
          ? "ocr"
          : indication.category === "Expressions" || overlay.modality === "expression"
            ? "micro_expression"
            : indication.category === "Identification"
              ? "identification"
              : indication.category === "Movement"
                ? "movement"
                : indication.category === "Interaction"
                  ? "interaction"
                  : indication.category === "OBJ"
                    ? "object"
                    : "other";
      const normalizedRegion = getOverlayNormalizedBox(overlay);
      setDraftBox(normalizedRegion);
      const scopedTime = Number(timestamp.toFixed(3));
      setLockedForensicRoiBox({
        box: normalizedRegion,
        videoId,
        time: scopedTime,
      });
      setDraftTimestamp(scopedTime);
      openPanel("ToolsPanel", { videoId, workspace: "forensic" });
      eventBus.emit("toolsWorkspaceOpen", { workspace: "forensic", videoId });
      eventBus.emit("forensicRegionSelected", {
        videoId,
        time: Number(timestamp.toFixed(3)),
        time_start: Number(Math.max(0, timestamp).toFixed(3)),
        time_end: Number(Math.max(timestamp + 0.001, endTimestamp).toFixed(3)),
        intent,
        label: resolveIndicationLabel(indication.category, indication.label),
        region: {
          x: Math.round(normalizedRegion.x * videoWidth),
          y: Math.round(normalizedRegion.y * videoHeight),
          w: Math.round(normalizedRegion.w * videoWidth),
          h: Math.round(normalizedRegion.h * videoHeight),
        },
        normalizedRegion,
      });
    },
    [duration, getOverlayNormalizedBox, getSelectedIndicationEdit, openPanel, videoId],
  );

  const getAuthoritativeVideoTime = React.useCallback(() => {
    const videoTime = videoRef.current?.currentTime;
    return Number.isFinite(videoTime) ? Number(videoTime) : currentTime;
  }, [currentTime]);

  const resetNativeAnnotationDraft = React.useCallback(() => {
    setDraftBox(null);
    setLockedForensicRoiBox(null);
    setDraftStartPoint(null);
    setNativeAnnotationDraft({
      category: "OBJ",
      subcategory: "Object label",
      readyLabel: "",
      label: "",
      mediaGenreParent: analysisData?.metadata?.sourceAnnotations?.genre || "",
      situationalGenreParent:
        analysisData?.metadata?.sourceAnnotations?.situational_genre || "",
      identityAffirmation: "",
      roleAffirmation: "",
      audioFoleyNote: "",
      openNote: "",
    });
  }, [
    analysisData?.metadata?.sourceAnnotations?.genre,
    analysisData?.metadata?.sourceAnnotations?.situational_genre,
  ]);

  const saveNativeVisualAnnotation = React.useCallback(async () => {
    const resolvedLabel =
      nativeAnnotationDraft.category === "Identification" &&
      (nativeAnnotationDraft.identityAffirmation.trim() ||
        nativeAnnotationDraft.label.trim())
        ? nativeAnnotationDraft.identityAffirmation.trim() ||
          nativeAnnotationDraft.label.trim()
        : nativeAnnotationDraft.readyLabel &&
      nativeAnnotationDraft.readyLabel !== CUSTOM_LABEL_VALUE
        ? nativeAnnotationDraft.readyLabel
        : nativeAnnotationDraft.label.trim();
    if (!videoId || !draftBox || !resolvedLabel.trim()) {
      return;
    }

    const annotationTimestamp = Number(
      (draftTimestamp ?? getAuthoritativeVideoTime()).toFixed(3),
    );
    const updatedAt = new Date().toISOString();
    const annotationId = `${videoId}:${Date.now()}`;
    const governedBox = normalizeDraftBox(draftBox);
    const annotation = buildManualBBoxRoiAnnotation({
      analysisId: videoId,
      annotationId,
      category: nativeAnnotationDraft.category,
      subcategory: nativeAnnotationDraft.subcategory,
      label: resolvedLabel.trim(),
      customLabel:
        nativeAnnotationDraft.readyLabel === CUSTOM_LABEL_VALUE
          ? nativeAnnotationDraft.label.trim()
          : undefined,
      box: governedBox,
      start: annotationTimestamp,
      end: annotationTimestamp,
      anchorTime: annotationTimestamp,
      targetType: "native_annotation",
      targetId: annotationId,
      targetLabel: resolvedLabel.trim(),
      applyScope: "this_interval_only",
      identityAffirmation: nativeAnnotationDraft.identityAffirmation.trim() || undefined,
      roleAffirmation: nativeAnnotationDraft.roleAffirmation.trim() || undefined,
      audioFoleyNote: nativeAnnotationDraft.audioFoleyNote.trim() || undefined,
      openNote: nativeAnnotationDraft.openNote.trim() || undefined,
      relation: "extends",
      metadataPatch: {
        source_range_source: "native_video_annotation",
      },
      confirmationFields: {
        native_annotation: true,
      },
      sourceNote: "Drawn directly in the Video Panel native BBox/ROI annotator.",
      updatedAt,
    });

    const existingCorrections = analysisData?.annotationCorrections;
    const nextCorrections = upsertMasterSchemaPresenceIntervalForManualAnnotation(
      upsertManualVisualAnnotation(
        existingCorrections,
        annotation,
      ),
      annotation,
      { sourcePanel: "BBox/ROI" },
    );
    try {
      const savedCorrections = await VideoService.saveAnnotationCorrections(
        videoId,
        nextCorrections,
      );
      requireSavedManualVisualAnnotation(
        savedCorrections,
        annotation.id,
        "Native BBox/ROI annotation",
      );
      applySavedAnnotationCorrections(savedCorrections);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setNativeSaveMessage(`Could not save native annotation: ${message}`);
      return;
    }
    jumpToTime(annotationTimestamp);
    setNativeAnnotationMode(false);
    setSelectedWorkspaceAnnotationId(null);
    setSelectedOverlayKey(null);
    setActiveOverlayEditorKey(null);
    setSelectedOverlaySnapshot(null);
    const savedDetail = (
      annotation.identity_affirmation ||
      annotation.role_affirmation ||
      annotation.custom_label ||
      ""
    ).trim();
    setNativeSaveMessage(
      savedDetail
        ? `Saved native annotation: ${annotation.category} / ${annotation.label} / ${savedDetail}`
        : `Saved native annotation: ${annotation.category} / ${annotation.label}`,
    );
    eventBus.emit("nativeVisualAnnotationSaved", {
      videoId,
      annotation,
      source_panel: "VideoPanel",
      propagation_required: true,
      proliferates_to: ["master_schema", "meaning_network", "video_panel", "traceback"],
    });
    resetNativeAnnotationDraft();
    broadcastAnalysisCorrectionRefresh(videoId);
  }, [
    analysisData?.annotationCorrections,
    draftBox,
    draftTimestamp,
    getAuthoritativeVideoTime,
    jumpToTime,
    nativeAnnotationDraft,
    resetNativeAnnotationDraft,
    videoId,
  ]);

  const removeNativeVisualAnnotation = React.useCallback(async () => {
    if (!videoId || !selectedOverlay || selectedOverlay.modality !== "manual") {
      return;
    }
    const annotation = selectedOverlay.sourceItem as ManualVisualAnnotation | undefined;
    if (!annotation?.id) {
      return;
    }
    const existingCorrections = analysisData?.annotationCorrections;
    const nextCorrections = removeManualVisualAnnotation(
      existingCorrections,
      annotation.id,
    );
    const savedCorrections = await VideoService.saveAnnotationCorrections(
      videoId,
      nextCorrections,
    );
    applySavedAnnotationCorrections(savedCorrections);
    setSelectedOverlayKey(null);
    setActiveOverlayEditorKey(null);
    setNativeSaveMessage("Removed native annotation.");
    broadcastAnalysisCorrectionRefresh(videoId);
  }, [analysisData?.annotationCorrections, selectedOverlay, videoId]);

  const saveSelectedIndication = React.useCallback(
    async (overlay: OverlayBox, edit: SelectedIndicationEdit) => {
      if (!videoId || !videoRef.current) {
        return;
      }
      const applyScope = edit.applyScope || "this_interval_only";
      const scopeRequiresConfirmation = BBOX_ROI_APPLY_SCOPE_OPTIONS.some(
        (option) => option.value === applyScope && option.dangerous,
      );
      if (
        scopeRequiresConfirmation &&
        !window.confirm(
          "Apply this BBox/ROI correction beyond the current interval? This can affect a wider track or Narrative Agent family.",
        )
      ) {
        return;
      }
      if (indicationSaveInFlightRef.current.has(overlay.key)) {
        setNativeSaveMessage("Saving this BBox/ROI confirmation...");
        return;
      }
      indicationSaveInFlightRef.current.add(overlay.key);
      const label = resolveIndicationLabel(edit.category, edit.label);
      const source = overlay.sourceItem || {};
      const expressionPersonAnchor =
        edit.category === "Identification" ? findExpressionPersonAnchor(overlay) : null;
      const expressionTimestamp = getOverlayTimestamp(overlay);
      const geometryDraft = getOverlayGeometryDraftForEditing(overlay.key);
      const expressionBox = geometryDraft?.box || getOverlayNormalizedBox(overlay);
      const synthesizedExpressionOwnerBox =
        overlay.modality === "expression" &&
        edit.category === "Identification" &&
        !expressionPersonAnchor
          ? synthesizePersonBoxFromExpression(expressionBox)
          : null;
      const expressionOwnerTargetId = synthesizedExpressionOwnerBox
        ? `expression-owner:${overlay.key}`
        : null;
      const rawStart =
        overlay.modality === "expression" && edit.category === "Identification"
          ? Math.min(edit.start, expressionTimestamp - EXPRESSION_IDENTITY_ANCHOR_WINDOW_SECONDS)
          : edit.start;
      const rawEnd =
        overlay.modality === "expression" && edit.category === "Identification"
          ? Math.max(edit.end, expressionTimestamp + EXPRESSION_IDENTITY_ANCHOR_WINDOW_SECONDS)
          : edit.end;
      const anchorStart =
        expressionPersonAnchor && typeof expressionPersonAnchor.item.startTimestamp === "number"
          ? expressionPersonAnchor.item.startTimestamp
          : expressionPersonAnchor && typeof expressionPersonAnchor.item.timestamp === "number"
            ? expressionPersonAnchor.item.timestamp
            : null;
      const anchorEnd =
        expressionPersonAnchor && typeof expressionPersonAnchor.item.endTimestamp === "number"
          ? expressionPersonAnchor.item.endTimestamp
          : expressionPersonAnchor && typeof expressionPersonAnchor.item.timestamp === "number"
            ? expressionPersonAnchor.item.timestamp
            : null;
      const anchorHasInterval =
        Number.isFinite(anchorStart) &&
        Number.isFinite(anchorEnd) &&
        Math.abs(Number(anchorEnd) - Number(anchorStart)) > 0.1;
      const boundedStart =
        expressionPersonAnchor && anchorHasInterval
          ? Math.max(rawStart, Number(anchorStart))
          : rawStart;
      const boundedEnd =
        expressionPersonAnchor && anchorHasInterval
          ? Math.min(rawEnd, Number(anchorEnd))
          : rawEnd;
      const start = clamp(
        Math.min(boundedStart, boundedEnd),
        0,
        duration || Number.MAX_SAFE_INTEGER,
      );
      const end = clamp(
        Math.max(boundedEnd, start + 0.001),
        0,
        duration || Number.MAX_SAFE_INTEGER,
      );
      const targetTrackId = String(
        expressionPersonAnchor?.trackId ??
          expressionOwnerTargetId ??
          source.trackId ??
          source.track_id ??
          (overlay.modality === "manual"
            ? manualObjectTargetId(overlay.sourceItem as ManualVisualAnnotation)
            : null) ??
          "",
      ).trim();
      const normalizedBox = expressionPersonAnchor?.box || synthesizedExpressionOwnerBox || expressionBox;
      const intervalScope = manualAnnotationTimeScopeKey(start, end);
      const bboxScope = manualAnnotationBBoxFingerprint(normalizedBox);
      const targetScope = String(
        expressionPersonAnchor?.trackId ??
          expressionOwnerTargetId ??
          source.trackId ??
          source.track_id ??
          overlay.key,
      ).replace(/[^a-zA-Z0-9_.:-]+/g, "_");
      const targetCandidateId = String(
        expressionPersonAnchor?.trackId ??
          expressionOwnerTargetId ??
          source.trackId ??
          source.track_id ??
          (overlay.modality === "manual"
            ? manualObjectCorrectionTargetId(overlay.sourceItem as ManualVisualAnnotation)
            : null) ??
          "",
      ).trim();
      const annotationId =
        overlay.modality === "manual"
          ? (overlay.sourceItem as ManualVisualAnnotation | undefined)?.id ||
            `${videoId}:indication:${overlay.modality}:${overlay.key}`
          : expressionPersonAnchor
            ? `${videoId}:indication:expression-agent:${targetScope || "untracked"}:${intervalScope}:${bboxScope}`
            : expressionOwnerTargetId
              ? `${videoId}:indication:${expressionOwnerTargetId}:${intervalScope}:${bboxScope}`
              : `${videoId}:indication:${overlay.modality}:${targetScope || "untracked"}:${intervalScope}:${bboxScope}`;
      const trackManualCandidates =
        targetCandidateId && targetCandidateId.length > 0
          ? allManualVisualAnnotations.filter(
              (item) => manualObjectCorrectionTargetId(item) === targetCandidateId,
            )
          : [];
      const sameAssertionTrackManualCandidates = trackManualCandidates.filter((item) => {
        if (item.category !== edit.category) {
          return false;
        }
        return normalizeEvidenceLabel(resolveManualVisualDisplayLabel(item)) ===
          normalizeEvidenceLabel(label);
      });
      const overlappingSameAssertionManual = sameAssertionTrackManualCandidates
        .filter((item) => {
          const itemStart = Number(item.start_seconds ?? item.timestamp_seconds);
          const itemEnd = Number(item.end_seconds ?? item.timestamp_seconds ?? itemStart);
          if (!Number.isFinite(itemStart) || !Number.isFinite(itemEnd)) {
            return false;
          }
          return (
            Math.max(Math.min(itemStart, itemEnd), start) <=
            Math.min(Math.max(itemStart, itemEnd), end) + MANUAL_INTERVAL_EDGE_TOLERANCE_SECONDS
          );
        })
        .sort(
          (left, right) =>
            manualAnnotationUpdatedAt(right) - manualAnnotationUpdatedAt(left),
        )[0];
      const existingManual =
        allManualVisualAnnotations.find((item) => item.id === annotationId) ||
        overlappingSameAssertionManual ||
        (overlay.modality === "manual"
          ? (overlay.sourceItem as ManualVisualAnnotation | undefined)
          : undefined);
      const persistenceStart = start;
      const persistenceEnd = end;
      const keyframeTime = clamp(
        geometryDraft?.time ?? getOverlayInteractionTime(overlay),
        persistenceStart,
        persistenceEnd,
      );
      const trackKeyframes = buildTrackGeometryKeyframes(targetTrackId || null);
      const updatedAt = new Date().toISOString();
      const governedBox = normalizeDraftBox(normalizedBox);
      const targetType =
        expressionPersonAnchor || synthesizedExpressionOwnerBox || targetCandidateId
          ? "object"
          : existingManual?.metadata_correlation?.target_type || overlay.modality;
      const targetId =
        targetCandidateId ||
        existingManual?.metadata_correlation?.target_id ||
        String(overlay.key);
      const targetLabel =
        expressionPersonAnchor || synthesizedExpressionOwnerBox
          ? String(
              expressionPersonAnchor?.item.displayLabel ||
                expressionPersonAnchor?.item.class_name ||
                expressionPersonAnchor?.item.raw_class_name ||
                "person",
            )
          : existingManual?.metadata_correlation?.target_label || overlay.label;
      const annotation = buildManualBBoxRoiAnnotation({
        analysisId: videoId,
        annotationId,
        existingManual,
        category: edit.category,
        subcategory: edit.subcategory || getFirstSubcategoryForCategory(edit.category),
        label,
        customLabel: edit.label.trim() || undefined,
        box: governedBox,
        start: persistenceStart,
        end: persistenceEnd,
        anchorTime: keyframeTime,
        targetType,
        targetId,
        targetLabel,
        applyScope,
        quickAnnotations: edit.quickAnnotations || [],
        identityAffirmation:
          edit.category === "Identification"
            ? (edit.identityAffirmation.trim() || label)
            : edit.identityAffirmation.trim() || undefined,
        roleAffirmation:
          edit.category === "Role" ? edit.label.trim() || undefined : undefined,
        audioFoleyNote: existingManual?.audio_foley_note,
        openNote: edit.note.trim() || existingManual?.open_note,
        sourceTrackKeyframes: trackKeyframes,
        supersedes: trackKeyframes.length > 0 ? [targetTrackId || overlay.key] : [],
        relation: "extends",
        metadataPatch: {
          source_expression_key:
            overlay.modality === "expression" ? overlay.key : undefined,
          source_expression_label:
            overlay.modality === "expression" ? overlay.label : undefined,
          source_expression_timestamp:
            overlay.modality === "expression"
              ? Number(expressionTimestamp.toFixed(3))
              : undefined,
          source_expression_owner_request: Boolean(synthesizedExpressionOwnerBox),
          synthesized_person_detection: Boolean(synthesizedExpressionOwnerBox),
          maturity_policy:
            overlay.modality === "expression"
              ? "narrative_agent_maturity.expression_owner_person_request"
              : undefined,
        },
        confirmationFields: {
          relation: Boolean(edit.quickAnnotations?.length),
          narrative_agent: edit.category === "Identification",
        },
        sourceNote: synthesizedExpressionOwnerBox
          ? "Expression had no mature person bbox; initiated an expression-owner person detection request."
          : "Adopted from video overlay indication editor.",
        updatedAt,
      });

      const existingCorrections = analysisData?.annotationCorrections;
      const nextCorrections = upsertMasterSchemaPresenceIntervalForManualAnnotation(
        upsertManualVisualAnnotation(
          existingCorrections,
          annotation,
        ),
        annotation,
        { sourcePanel: "BBox/ROI" },
      );
      try {
        const savedCorrections = await VideoService.saveAnnotationCorrections(
          videoId,
          nextCorrections,
        );
        requireSavedManualVisualAnnotation(
          savedCorrections,
          annotation.id,
          "BBox/ROI indication",
        );
        applySavedAnnotationCorrections(savedCorrections);
      } catch (error) {
        indicationSaveInFlightRef.current.delete(overlay.key);
        const message = error instanceof Error ? error.message : String(error);
        setNativeSaveMessage(`Could not save BBox/ROI indication: ${message}`);
        return;
      }
      indicationSaveInFlightRef.current.delete(overlay.key);
      closeSelectedOverlayEditor(overlay.key);
      clearOverlayEditingWorkspace([overlay.key, `manual-${annotation.id}`]);
      setSelectedIndicationEdits((current) => ({
        ...current,
        [`manual-${annotation.id}`]: edit,
      }));
      setSelectedWorkspaceAnnotationId(null);
      setSelectedOverlayKey(null);
      setActiveOverlayEditorKey(null);
      setSelectedOverlaySnapshot(null);
      setNativeSaveMessage(`Saved indication: ${annotation.category} / ${label}`);
      if (synthesizedExpressionOwnerBox) {
        eventBus.emit("expressionOwnerPersonDetectionRequested", {
          videoId,
          overlayKey: overlay.key,
          annotationId: annotation.id,
          targetId: expressionOwnerTargetId,
          label,
          bbox: synthesizedExpressionOwnerBox,
          timestamp: Number(expressionTimestamp.toFixed(3)),
          maturityPolicy: "narrative_agent_maturity.expression_owner_person_request",
        });
      }
      eventBus.emit("videoEvidenceSelected", {
        videoId,
        panelType: MANUAL_CATEGORY_PANEL_MAP[annotation.category] || "MasterSchema",
        overlayKey: `manual-${annotation.id}`,
        modality: "manual",
        timestamp: start,
        label,
        sourceItem: annotation,
      });
      eventBus.emit("masterSchemaManualCorrectionCommitted", {
        event_type: "master_schema_updated",
        videoId,
        annotationId: annotation.id,
        category: annotation.category,
        label,
        source_panel: "BBox/ROI",
        authority_level: "manual_correction",
        propagation_required: true,
        partial_propagation_allowed: false,
        affected_panels: [
          "video_panel",
          "bbox_roi_panel",
          "object_panel",
          "narrative_agent_panel",
          "meaning_network",
          "master_schema",
          "traceback_log",
        ],
      });
      broadcastAnalysisCorrectionRefresh(videoId);
    },
    [
      analysisData?.annotationCorrections,
      allManualVisualAnnotations,
      buildTrackGeometryKeyframes,
      clearOverlayEditingWorkspace,
      closeSelectedOverlayEditor,
      duration,
      findExpressionPersonAnchor,
      getOverlayGeometryDraftForEditing,
      getOverlayInteractionTime,
      getOverlayNormalizedBox,
      getOverlayTimestamp,
      videoId,
    ],
  );

  useEffect(() => {
    if (!pendingOverlayGeometryAutoSave) {
      return;
    }
    const overlay =
      overlayBoxes.find(
        (candidate) => candidate.key === pendingOverlayGeometryAutoSave.overlayKey,
      ) ||
      (selectedOverlaySnapshot?.key === pendingOverlayGeometryAutoSave.overlayKey
        ? selectedOverlaySnapshot
        : null);
    if (!overlay) {
      return;
    }

    setPendingOverlayGeometryAutoSave(null);
    setOverlayGeometryDrafts((current) => {
      const nextDrafts = {
        ...current,
        [pendingOverlayGeometryAutoSave.overlayKey]: {
          box: pendingOverlayGeometryAutoSave.box,
          time: pendingOverlayGeometryAutoSave.time,
        },
      };
      overlayGeometryDraftsRef.current = nextDrafts;
      return nextDrafts;
    });
    const edit = getSelectedIndicationEdit(overlay);
    const autoSaveStart = clamp(
      Math.min(
        edit.start,
        pendingOverlayGeometryAutoSave.time - BBOX_GEOMETRY_AUTO_SAVE_WINDOW_SECONDS / 2,
      ),
      0,
      duration || Number.MAX_SAFE_INTEGER,
    );
    const autoSaveEnd = clamp(
      Math.max(
        edit.end,
        pendingOverlayGeometryAutoSave.time + BBOX_GEOMETRY_AUTO_SAVE_WINDOW_SECONDS / 2,
        autoSaveStart + BBOX_MINIMUM_WINDOW_SECONDS,
      ),
      0,
      duration || Number.MAX_SAFE_INTEGER,
    );
    void saveSelectedIndication(overlay, {
      ...edit,
      start: Number(autoSaveStart.toFixed(3)),
      end: Number(autoSaveEnd.toFixed(3)),
    });
  }, [
    duration,
    getSelectedIndicationEdit,
    overlayBoxes,
    pendingOverlayGeometryAutoSave,
    saveSelectedIndication,
    selectedOverlaySnapshot,
  ]);

  const saveSelectedIndicationAtFrame = React.useCallback(
    async (
      overlay: OverlayBox,
      edit: SelectedIndicationEdit,
      frameTime: number,
    ) => {
      const safeFrameTime = clamp(
        frameTime,
        0,
        duration || Number.MAX_SAFE_INTEGER,
      );
      const stretchedEdit = {
        ...edit,
        start: Math.min(edit.start, safeFrameTime),
        end: Math.max(edit.end, safeFrameTime, edit.start + 0.001),
      };
      await saveSelectedIndication(overlay, stretchedEdit);
    },
    [duration, saveSelectedIndication],
  );

  const buildNormalizedDraftPoint = React.useCallback(
    (clientX: number, clientY: number) => {
      const overlayElement = nativeOverlayRef.current;
      if (!overlayElement) {
        return null;
      }
      const rect = overlayElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return null;
      }
      return clientPointToNormalizedVideoPoint({
        clientX,
        clientY,
        elementRect: rect,
        contentRect: {
          x: 0,
          y: 0,
          width: rect.width,
          height: rect.height,
        },
      });
    },
    [],
  );

  const handleNativeAnnotationPointerDown = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!nativeAnnotationMode && !forensicRoiMode) {
        return;
      }
      event.preventDefault();
      event.currentTarget.setPointerCapture?.(event.pointerId);
      videoRef.current?.pause();
      const point = buildNormalizedDraftPoint(event.clientX, event.clientY);
      if (!point) {
        return;
      }
      setSelectedOverlayKey(null);
      setActiveOverlayEditorKey(null);
      setDraftTimestamp(Number(getAuthoritativeVideoTime().toFixed(3)));

      const activeForensicBox = draftBox || visibleLockedForensicRoiBox;
      const pointerInsideActiveBox =
        forensicRoiMode &&
        activeForensicBox &&
        point.x >= activeForensicBox.x &&
        point.x <= activeForensicBox.x + activeForensicBox.w &&
        point.y >= activeForensicBox.y &&
        point.y <= activeForensicBox.y + activeForensicBox.h;

      if (pointerInsideActiveBox && activeForensicBox) {
        setDraftBox(activeForensicBox);
        setLockedForensicRoiBox(null);
        setDraftStartPoint(null);
        setForensicRoiDragOffset({
          x: point.x - activeForensicBox.x,
          y: point.y - activeForensicBox.y,
        });
        return;
      }

      setForensicRoiDragOffset(null);
      setLockedForensicRoiBox(null);
      setDraftStartPoint(point);
      setDraftBox({ x: point.x, y: point.y, w: 0, h: 0 });
    },
    [
      buildNormalizedDraftPoint,
      draftBox,
      forensicRoiMode,
      getAuthoritativeVideoTime,
      nativeAnnotationMode,
      visibleLockedForensicRoiBox,
    ],
  );

  const handleNativeAnnotationPointerMove = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!nativeAnnotationMode && !forensicRoiMode) {
        return;
      }
      event.preventDefault();
      const point = buildNormalizedDraftPoint(event.clientX, event.clientY);
      if (!point) {
        return;
      }
      if (forensicRoiMode && forensicRoiDragOffset && draftBox) {
        setDraftBox({
          ...draftBox,
          x: clamp(point.x - forensicRoiDragOffset.x, 0, Math.max(0, 1 - draftBox.w)),
          y: clamp(point.y - forensicRoiDragOffset.y, 0, Math.max(0, 1 - draftBox.h)),
        });
        return;
      }
      if (!draftStartPoint) {
        return;
      }
      setDraftBox(
        buildBoxFromNormalizedPoints(
          draftStartPoint.x,
          draftStartPoint.y,
          point.x,
          point.y,
        ),
      );
    },
    [
      buildNormalizedDraftPoint,
      draftBox,
      draftStartPoint,
      forensicRoiDragOffset,
      forensicRoiMode,
      nativeAnnotationMode,
    ],
  );

  const handleNativeAnnotationPointerUp = React.useCallback((event?: React.PointerEvent<HTMLDivElement>) => {
    event?.preventDefault();
    if (event?.currentTarget && event.pointerId !== undefined) {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    }
    if (!draftBox || draftBox.w < 0.01 || draftBox.h < 0.01) {
      setDraftBox(null);
      setDraftTimestamp(null);
      setDraftStartPoint(null);
      setForensicRoiDragOffset(null);
      return;
    }

    if (forensicRoiMode && videoId) {
      const videoElement = videoRef.current;
      const naturalWidth = Math.max(1, videoElement?.videoWidth || 1);
      const naturalHeight = Math.max(1, videoElement?.videoHeight || 1);
      const selectedTime = Number(
        (draftTimestamp ?? getAuthoritativeVideoTime()).toFixed(3),
      );
      const intentLabel =
        FORENSIC_ROI_INTENT_OPTIONS.find((option) => option.value === forensicRoiIntent)
          ?.label || forensicRoiIntent;
      const payload: ForensicRegionSelectedPayload = {
        videoId,
        time: selectedTime,
        intent: forensicRoiIntent,
        label: `${intentLabel} ROI`,
        region: {
          x: Math.round(draftBox.x * naturalWidth),
          y: Math.round(draftBox.y * naturalHeight),
          w: Math.round(draftBox.w * naturalWidth),
          h: Math.round(draftBox.h * naturalHeight),
        },
        normalizedRegion: draftBox,
      };
      eventBus.emit("forensicRegionSelected", payload);
      setLockedForensicRoiBox({
        box: draftBox,
        videoId,
        time: selectedTime,
      });
      setForensicRoiMode(false);
    }
    setDraftStartPoint(null);
    setForensicRoiDragOffset(null);
  }, [
    draftBox,
    draftTimestamp,
    forensicRoiDragOffset,
    forensicRoiIntent,
    forensicRoiMode,
    getAuthoritativeVideoTime,
    videoId,
  ]);

  const handleForensicRoiContextMenu = React.useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (!forensicRoiMode && !visibleLockedForensicRoiBox && !draftBox) {
        return;
      }
      event.preventDefault();
      const rect = event.currentTarget.getBoundingClientRect();
      setForensicRoiMenu({
        x: clamp(event.clientX - rect.left, 0, rect.width),
        y: clamp(event.clientY - rect.top, 0, rect.height),
      });
    },
    [draftBox, forensicRoiMode, visibleLockedForensicRoiBox],
  );

  const chooseForensicRoiIntent = React.useCallback((intent: ForensicRoiIntent) => {
    setForensicRoiIntent(intent);
    setForensicRoiMenu(null);
    eventBus.emit("forensicRoiIntentSelected", { intent });
  }, []);

  const handleForensicRoiWheel = React.useCallback(
    (event: React.WheelEvent<HTMLDivElement>) => {
      if (!forensicRoiMode) {
        return;
      }
      event.preventDefault();
      const direction = event.deltaY > 0 ? 1 : -1;
      nudgeTime(direction * 0.04);
    },
    [forensicRoiMode, nudgeTime],
  );

  const saveObjectBBoxCorrection = React.useCallback(async () => {
    if (!videoId || !selectedOverlay || selectedOverlay.modality !== "object") {
      return;
    }
    const obj = selectedOverlay.sourceItem;
    const rawValue = obj?.raw_class_name || obj?.class_name || selectedOverlay.label;
    if (!rawValue) {
      return;
    }
    const suggested = Array.from(
      new Set(
        groupedDetectedObjects
          .map((item: any) => item.raw_class_name || item.class_name || item.displayLabel)
          .filter(Boolean),
      ),
    )
      .sort()
      .slice(0, 12);
    const correctedValue = window.prompt(
      `Correct bbox label:\n${rawValue}\n\nLikely labels: ${suggested.join(", ")}`,
      selectedOverlay.label || rawValue,
    );
    if (!correctedValue || correctedValue.trim() === selectedOverlay.label?.trim()) {
      return;
    }
    const existingCorrections = analysisData?.annotationCorrections;
    const filteredOverrides = (existingCorrections?.label_overrides || []).filter(
      (rule: any) =>
        !(
          rule?.modality === "object" &&
          String(rule?.raw_value || "").trim().toLowerCase() ===
            String(rawValue).trim().toLowerCase() &&
          rule?.target_timestamp === undefined &&
          rule?.target_start_timestamp === undefined &&
          rule?.target_end_timestamp === undefined &&
          rule?.target_track_id === undefined
        ),
    );
    const nextCorrections = mergeCorrectionRule(
      {
        ...(existingCorrections || {}),
        label_overrides: filteredOverrides,
      },
      buildCorrectionRule("object", rawValue, correctedValue.trim(), "", {
        targetTimestamp: obj.timestamp,
        targetStartTimestamp: obj.startTimestamp ?? obj.timestamp,
        targetEndTimestamp: obj.endTimestamp ?? obj.timestamp,
        targetTrackId: obj.trackId,
      }),
    );
    const savedCorrections = await VideoService.saveAnnotationCorrections(
      videoId,
      nextCorrections,
    );
    applySavedAnnotationCorrections(savedCorrections);
    setSelectedOverlayKey(null);
    setActiveOverlayEditorKey(null);
    broadcastAnalysisCorrectionRefresh(videoId);
  }, [analysisData?.annotationCorrections, groupedDetectedObjects, selectedOverlay, videoId]);

  const dropObjectBBoxDetection = React.useCallback(async () => {
    if (!videoId || !selectedOverlay || selectedOverlay.modality !== "object") {
      return;
    }
    const obj = selectedOverlay.sourceItem;
    const rawValue = obj?.raw_class_name || obj?.class_name || selectedOverlay.label;
    if (!rawValue) {
      return;
    }
    const nextCorrections = mergeCorrectionRule(
      analysisData?.annotationCorrections,
      buildDropCorrectionRule("object", rawValue, {
        targetTimestamp: obj.timestamp,
        targetStartTimestamp: obj.startTimestamp ?? obj.timestamp,
        targetEndTimestamp: obj.endTimestamp ?? obj.timestamp,
        targetTrackId: obj.trackId,
      }),
    );
    const savedCorrections = await VideoService.saveAnnotationCorrections(
      videoId,
      nextCorrections,
    );
    applySavedAnnotationCorrections(savedCorrections);
    setSelectedOverlayKey(null);
    setActiveOverlayEditorKey(null);
    broadcastAnalysisCorrectionRefresh(videoId);
  }, [analysisData?.annotationCorrections, selectedOverlay, videoId]);

  const recordProliferationCandidateDecision = React.useCallback(
    async (
      candidate: EvidenceProliferationCandidate,
      decision: "confirmed" | "canceled" | "deferred" | "inspected",
    ) => {
      if (!videoId) {
        return;
      }
      const existingCorrections = analysisData?.annotationCorrections;
      const sourceEvidence =
        candidate.provenance?.source_evidence &&
        typeof candidate.provenance.source_evidence === "object" &&
        !Array.isArray(candidate.provenance.source_evidence)
          ? (candidate.provenance.source_evidence as Record<string, unknown>)
          : {};
      const requestId = String(candidate.provenance?.request_id || "");
      const appliedLabel = governedOverlayLabel(resolveProliferatedDisplayLabel(candidate));
      const now = new Date().toISOString();
      const sourceTracebackRefs = [
        ...(candidate.evidence_refs || [])
          .map((ref) => String(ref.traceback_record_id || "").trim())
          .filter(Boolean),
        String(candidate.provenance?.source_traceback || "").trim(),
        String(sourceEvidence.traceback || "").trim(),
      ].filter(Boolean);
      const uniqueSourceTracebackRefs = [...new Set(sourceTracebackRefs)];
      const projectionTargets = candidate.projection_targets?.length
        ? candidate.projection_targets
        : ["master_schema", "video_panel", "bbox_roi_overlay", "meaning_network"];
      const rawTrackId = candidate.raw?.track_id ?? candidate.raw?.trackId;
      const targetTrackId =
        typeof rawTrackId === "number" || typeof rawTrackId === "string"
          ? rawTrackId
          : undefined;
      const nextDecision: ProliferationDecision = {
        decision_id: candidateDecisionId(candidate, decision),
        candidate_id: candidate.candidate_id,
        request_id: requestId || undefined,
        decision,
        authority_level:
          decision === "confirmed"
            ? "manual_confirmation"
            : "manual_annotation_review",
        candidate_label: String(candidate.label || ""),
        applied_label: decision === "confirmed" ? appliedLabel : undefined,
        target_evidence_id: candidate.evidence_id,
        target_track_id: targetTrackId,
        source_anchors: candidate.source_anchors,
        evidence_refs: candidate.evidence_refs,
        source_traceback_refs: uniqueSourceTracebackRefs,
        projection_targets: projectionTargets,
        proliferates_to:
          decision === "confirmed"
            ? projectionTargets
            : [],
        source_panel: formatCandidateSource(candidate.source_panel),
        source_verification_status:
          candidate.evidence_refs?.length || candidate.source_anchors?.length
            ? "source_time_resolved"
            : "source_anchor_missing",
        source_range_source:
          candidate.evidence_refs?.length
            ? "evidence_ref"
            : candidate.time
              ? "manual_interval"
              : "candidate_payload",
        governance_status: candidate.master_object_projection?.governance_status,
        proliferation_allowed: decision === "confirmed",
        decision_reason:
          decision === "confirmed"
            ? "Analyst confirmed surfaced near match."
            : decision === "canceled"
            ? "Analyst canceled surfaced near match."
            : "Analyst left surfaced near match for later review.",
        created_at: now,
        created_by: "analyst",
      };
      const decisions = [
        ...(existingCorrections?.proliferation_decisions || []).filter(
          (item) => item.decision_id !== nextDecision.decision_id,
        ),
        nextDecision,
      ];
      let nextCorrections: AnnotationCorrections = {
        ...(existingCorrections || {}),
        version: 1,
        updated_at: now,
        updated_by: "analyst",
        text_substitutions: [...(existingCorrections?.text_substitutions || [])],
        label_overrides: [...(existingCorrections?.label_overrides || [])],
        manual_transcript_entries: [
          ...(existingCorrections?.manual_transcript_entries || []),
        ],
        manual_visual_annotations: [
          ...(existingCorrections?.manual_visual_annotations || []),
        ],
        proliferation_decisions: decisions,
      };

      if (decision === "confirmed" && appliedLabel) {
        const rawValue = candidateCorrectionRawValue(candidate);
        const start = Number(candidate.time?.start);
        const end = Number(candidate.time?.end ?? start);
        nextCorrections = mergeCorrectionRule(
          nextCorrections,
          buildCorrectionRule("object", rawValue, appliedLabel, "Confirmed proliferation candidate", {
            targetTimestamp: Number.isFinite(start) ? start : undefined,
            targetStartTimestamp: Number.isFinite(start) ? start : undefined,
            targetEndTimestamp: Number.isFinite(end) ? end : undefined,
            targetTrackId: candidateCorrectionTrackId(candidate),
          }),
        );
      }

      const savedCorrections = await VideoService.saveAnnotationCorrections(
        videoId,
        nextCorrections,
      );
      requireSavedProliferationDecision(
        savedCorrections,
        nextDecision.decision_id,
        "proliferation candidate decision",
      );
      applySavedAnnotationCorrections(savedCorrections);
      broadcastAnalysisCorrectionRefresh(videoId);
      setSelectedOverlayProliferation((current) => {
        const next = { ...current };
        Object.entries(next).forEach(([overlayKey, state]) => {
          if (!state?.candidates?.length) {
            return;
          }
          next[overlayKey] = {
            ...state,
            candidates: state.candidates.map((item) =>
              item.candidate_id === candidate.candidate_id
                ? {
                    ...item,
                    review_state: decision,
                    decision_required: false,
                    proliferation_allowed: decision === "confirmed",
                    proliferation_reason: nextDecision.decision_reason,
                  }
                : item,
            ),
            message:
              decision === "confirmed"
                ? "Candidate confirmed and saved as mature correction."
                : decision === "canceled"
                ? "Candidate canceled and saved to the review ledger."
                : "Candidate decision saved.",
          };
        });
        return next;
      });
      eventBus.emit("evidenceProliferationCandidateDecided", {
        videoId,
        candidate_id: candidate.candidate_id,
        decision,
        sourceEvidence,
      });
    },
    [analysisData?.annotationCorrections, videoId],
  );

  const transcriptMarkers = useMemo(
    () => dedupeTimelinePoints(transcript.map((segment) => segment.start), duration),
    [duration, transcript],
  );
  const objectMarkers = useMemo(
    () =>
      dedupeTimelinePoints(
        groupedDetectedObjects.map((item) => item.timestamp),
        duration,
      ),
    [duration, groupedDetectedObjects],
  );
  const ocrMarkers = useMemo(
    () => dedupeTimelinePoints(ocrResults.map((item) => item.timestamp), duration),
    [duration, ocrResults],
  );
  const expressionMarkers = useMemo(
    () =>
      dedupeTimelinePoints(expressionResults.map((item) => item.timestamp), duration),
    [duration, expressionResults],
  );
  const audioTimelineMarkers = useMemo(() => {
    const markers: AudioTimelineMarker[] = [];
    let lastEnvironmentLabel: string | null = null;

    for (const cue of audioProsody) {
      const cueTime = typeof cue.start === "number" ? cue.start : undefined;
      if (cueTime === undefined) {
        continue;
      }

      const roleSupport = cue.interaction_cues?.role_support?.trim() || null;
      const turnTransition = cue.turn_structure?.transition?.trim() || null;
      const environmentLabel = cue.sound_environment?.label?.trim() || null;
      const emphasisScore = cue.emphasis?.score ?? 0;

      if (
        roleSupport &&
        (roleSupport.includes("floor opening") ||
          roleSupport.includes("possible interruption") ||
          roleSupport.includes("turn reset"))
      ) {
        markers.push({
          key: `audio-role-${cue.cue_id}`,
          time: cueTime,
          label: "Role cue",
          detail: roleSupport,
          colorClass: "bg-teal-300/85",
        });
      }

      if (cue.turn_structure?.overlap_cue) {
        markers.push({
          key: `audio-overlap-${cue.cue_id}`,
          time: cueTime,
          label: "Overlap",
          detail: turnTransition || "possible overlap",
          colorClass: "bg-rose-300/85",
        });
      } else if (cue.turn_structure?.likely_turn_boundary) {
        markers.push({
          key: `audio-turn-${cue.cue_id}`,
          time: cueTime,
          label: "Turn",
          detail: turnTransition || "speaker-change window",
          colorClass: "bg-sky-300/85",
        });
      }

      if (emphasisScore >= 0.75) {
        markers.push({
          key: `audio-emphasis-${cue.cue_id}`,
          time: cueTime,
          label: "Emphasis",
          detail: cue.emphasis?.label || "strong emphasis",
          colorClass: "bg-amber-300/90",
        });
      }

      if (environmentLabel && environmentLabel !== lastEnvironmentLabel) {
        markers.push({
          key: `audio-environment-${cue.cue_id}`,
          time: cueTime,
          label: "Environment",
          detail: environmentLabel,
          colorClass: "bg-emerald-300/80",
        });
        lastEnvironmentLabel = environmentLabel;
      }
    }

    for (const event of analysisData?.metadata?.audioEventIntervals?.intervals || []) {
      const eventType = String(event.event_type || "audio event").toLowerCase();
      markers.push({
        key: `audio-event-${event.event_id || `${eventType}-${event.start}`}`,
        time: Number(event.start || 0),
        label: eventType,
        detail: `${eventType} interval${typeof event.end === "number" ? ` to ${formatTime(event.end)}` : ""}`,
        colorClass:
          eventType === "music"
            ? "bg-violet-300/90"
            : eventType === "silence"
              ? "bg-slate-300/90"
              : eventType === "noise"
                ? "bg-orange-300/90"
                : "bg-cyan-300/85",
      });
    }

    for (const turn of analysisData?.audioDiarization?.speaker_turns || []) {
      if (typeof turn.start !== "number") continue;
      markers.push({
        key: `speaker-turn-${turn.turn_id || `${turn.speaker_label}-${turn.start}`}`,
        time: turn.start,
        label: "Speaker turn",
        detail: `${turn.speaker_label || "unresolved speaker"}${turn.text ? ` · ${turn.text}` : ""}`,
        colorClass: "bg-fuchsia-300/90",
      });
    }

    return dedupeAudioTimelineMarkers(markers, duration);
  }, [
    analysisData?.audioDiarization?.speaker_turns,
    analysisData?.metadata?.audioEventIntervals?.intervals,
    audioProsody,
    duration,
  ]);

  const compareDelta =
    singleSourceMarks.a !== undefined && singleSourceMarks.b !== undefined
      ? Math.abs(singleSourceMarks.b - singleSourceMarks.a)
      : null;

  const displayName = metadata?.name || "Selected analysis";
  const subtleState = metadata?.status
    ? metadata.processingTime !== undefined
      ? `${metadata.status} • ${metadata.processingTime}s`
      : metadata.status
    : null;

  const sourceCueBits = [
    duration ? `Duration ${formatTime(duration)}` : null,
    videoRef.current?.videoWidth && videoRef.current?.videoHeight
      ? `${videoRef.current.videoWidth}×${videoRef.current.videoHeight}`
      : null,
    metadata?.sourceVideoExists === false ? "Source missing" : null,
    metadata?.sourceVideoPath ? "Source linked" : null,
  ].filter(Boolean) as string[];

  const shotSizeSummary =
    analysisData?.metadata?.cinematicClues?.shotSize?.summary || fallbackShotSizeSummary;
  const shotSizeSamples =
    analysisData?.metadata?.cinematicClues?.shotSize?.samples || fallbackShotSizeSamples;
  const correctedCurrentShotSample = useMemo(() => {
    if (!shotSizeSamples.length) {
      return null;
    }
    const nearby = [...shotSizeSamples]
      .filter((sample) => Math.abs((sample.timestamp ?? 0) - currentTime) <= 0.35)
      .sort((left, right) => {
        const leftDistance = Math.abs((left.timestamp ?? 0) - currentTime);
        const rightDistance = Math.abs((right.timestamp ?? 0) - currentTime);
        if (leftDistance !== rightDistance) {
          return leftDistance - rightDistance;
        }
        return (left.timestamp ?? 0) - (right.timestamp ?? 0);
      });
    return nearby[0] || null;
  }, [currentTime, shotSizeSamples]);
  const currentShotSizeEstimate = useMemo(() => {
    if (correctedCurrentShotSample?.label) {
      return {
        label: correctedCurrentShotSample.label,
        person_count: correctedCurrentShotSample.person_count ?? 0,
        timestamp: correctedCurrentShotSample.timestamp ?? currentTime,
      };
    }
    const people = rawDetectedObjects.filter((item) => {
      if ((item.class_name || item.raw_class_name || "").toLowerCase() !== "person") {
        return false;
      }
      if ((item.confidence || 0) < getObjectOverlayConfidenceThreshold("person")) {
        return false;
      }
      return Math.abs((item.timestamp || 0) - currentTime) <= 0.12;
    });
    if (people.length === 0) {
      return {
        label: "no human framing",
        person_count: 0,
        timestamp: currentTime,
      };
    }
    const dominant = people.reduce((best, current) => {
      const bestBox = best.bbox || {};
      const currentBox = current.bbox || {};
      const bestArea =
        Math.max(0, (bestBox.x2 ?? 0) - (bestBox.x1 ?? 0)) *
        Math.max(0, (bestBox.y2 ?? 0) - (bestBox.y1 ?? 0));
      const currentArea =
        Math.max(0, (currentBox.x2 ?? 0) - (currentBox.x1 ?? 0)) *
        Math.max(0, (currentBox.y2 ?? 0) - (currentBox.y1 ?? 0));
      return currentArea > bestArea ? current : best;
    }, people[0]);
    const box = dominant.bbox || {};
    const width = Math.max(0, (box.x2 ?? 0) - (box.x1 ?? 0));
    const height = Math.max(0, (box.y2 ?? 0) - (box.y1 ?? 0));
    return {
      label: classifyShotSize(
        height / Math.max(videoHeight, 1),
        width / Math.max(videoWidth, 1),
      ),
      person_count: people.length,
      timestamp: currentTime,
    };
  }, [correctedCurrentShotSample, currentTime, rawDetectedObjects, videoHeight, videoWidth]);
  const nearbyShotSizeSamples = useMemo(
    () =>
      [...shotSizeSamples]
        .filter((sample) => Math.abs((sample.timestamp ?? 0) - currentTime) <= 2.0)
        .sort((left, right) => (left.timestamp ?? 0) - (right.timestamp ?? 0))
        .slice(0, 8),
    [currentTime, shotSizeSamples],
  );
  const currentToneSample = useMemo(() => {
    const samples = analysisData?.metadata?.spatialToneScan?.samples || [];
    if (samples.length === 0) {
      return liveToneSample;
    }
    return [...samples].sort((left, right) => {
      const leftDistance = Math.abs((left.timestamp ?? 0) - currentTime);
      const rightDistance = Math.abs((right.timestamp ?? 0) - currentTime);
      if (leftDistance !== rightDistance) {
        return leftDistance - rightDistance;
      }
      return (left.timestamp ?? 0) - (right.timestamp ?? 0);
    })[0];
  }, [analysisData?.metadata?.spatialToneScan?.samples, currentTime, liveToneSample]);
  const currentSpatialScan = useMemo(() => {
    const zoneCounts = new Map<string, { people: number; text: number; objects: number; occupancy?: number }>();
    const ensureZone = (zone: string) => {
      if (!zoneCounts.has(zone)) {
        zoneCounts.set(zone, { people: 0, text: 0, objects: 0, occupancy: undefined });
      }
      return zoneCounts.get(zone)!;
    };

    for (const item of activeRawObjects) {
      const box = item.bbox || {};
      if (
        box.x1 === undefined ||
        box.y1 === undefined ||
        box.x2 === undefined ||
        box.y2 === undefined
      ) {
        continue;
      }
      const zone = zoneForPoint(
        (box.x1 + box.x2) / 2,
        (box.y1 + box.y2) / 2,
        videoWidth,
        videoHeight,
      );
      const bucket = ensureZone(zone);
      if (item.class_name === "person") {
        bucket.people += 1;
      } else {
        bucket.objects += 1;
      }
    }

    for (const item of activeOCR) {
      const box = item.bbox || {};
      if (
        box.x === undefined ||
        box.y === undefined ||
        box.w === undefined ||
        box.h === undefined
      ) {
        continue;
      }
      const zone = zoneForPoint(
        box.x + box.w / 2,
        box.y + box.h / 2,
        videoWidth,
        videoHeight,
      );
      ensureZone(zone).text += 1;
    }

    const entries = Array.from(zoneCounts.entries())
      .map(([zone, counts]) => ({ zone, ...counts }))
      .filter((entry) => entry.people || entry.text || entry.objects)
      .sort(
        (left, right) =>
          right.people + right.text + right.objects - (left.people + left.text + left.objects),
      );

    if (currentToneSample?.zones) {
      for (const [zone, zoneData] of Object.entries(currentToneSample.zones)) {
        ensureZone(zone).occupancy = zoneData?.occupancy_mass;
      }
    }

    return {
      entries: entries.slice(0, 6),
    };
  }, [activeOCR, activeRawObjects, currentToneSample, videoHeight, videoWidth]);
  const currentFrameClass = useMemo(() => {
    if (currentToneSample?.frame_class) {
      return currentToneSample.frame_class;
    }

    const people = currentSpatialScan.entries.reduce((sum, entry) => sum + entry.people, 0);
    const text = currentSpatialScan.entries.reduce((sum, entry) => sum + entry.text, 0);
    const objects = currentSpatialScan.entries.reduce((sum, entry) => sum + entry.objects, 0);

    if (people > 0) {
      return "human-centered";
    }
    if (text > 0 && objects === 0) {
      return "graphic";
    }
    if (objects > 0 || text > 0) {
      return "mixed";
    }
    return "scene-centered";
  }, [currentSpatialScan.entries, currentToneSample]);
  const currentTextGraphicScan = useMemo(() => {
    const entries = activeOCR
      .map((item) => {
        const box = item.bbox || {};
        if (
          box.x === undefined ||
          box.y === undefined ||
          box.w === undefined ||
          box.h === undefined
        ) {
          return null;
        }
        const centerX = box.x + box.w / 2;
        const centerY = box.y + box.h / 2;
        const zone = zoneForPoint(centerX, centerY, videoWidth, videoHeight);
        const lowerBand = centerY > videoHeight * 0.7;
        const upperBand = centerY < videoHeight * 0.22;
        const cornerLike =
          (centerX < videoWidth * 0.18 || centerX > videoWidth * 0.82) &&
          (centerY < videoHeight * 0.22 || centerY > videoHeight * 0.78);
        return {
          text: item.text,
          zone,
          subtitleLike: lowerBand && box.w >= videoWidth * 0.18,
          titleLike: upperBand && box.w >= videoWidth * 0.16,
          cornerLike,
        };
      })
      .filter(Boolean) as Array<{
      text: string;
      zone: string;
      subtitleLike: boolean;
      titleLike: boolean;
      cornerLike: boolean;
    }>;

    const zoneCounts = new Map<string, number>();
    for (const entry of entries) {
      zoneCounts.set(entry.zone, (zoneCounts.get(entry.zone) || 0) + 1);
    }

    return {
      textPresent: entries.length > 0,
      subtitleLikeCount: entries.filter((entry) => entry.subtitleLike).length,
      titleLikeCount: entries.filter((entry) => entry.titleLike).length,
      cornerLikeCount: entries.filter((entry) => entry.cornerLike).length,
      zoneDistribution: Array.from(zoneCounts.entries()).sort((left, right) => right[1] - left[1]),
      samples: entries.slice(0, 8),
    };
  }, [activeOCR, videoHeight, videoWidth]);
  const currentDepthScan = useMemo(() => {
    const entries = activeRawObjects
      .map((item) => {
        const box = item.bbox || {};
        if (
          box.x1 === undefined ||
          box.y1 === undefined ||
          box.x2 === undefined ||
          box.y2 === undefined
        ) {
          return null;
        }
        const width = Math.max(0, box.x2 - box.x1);
        const height = Math.max(0, box.y2 - box.y1);
        const areaShare = (width * height) / Math.max(videoWidth * videoHeight, 1);
        const baseLayer =
          areaShare >= 0.12
            ? "foreground"
            : areaShare >= 0.04
              ? "midground"
              : "background";
        const adjustedLayer =
          box.y2 >= videoHeight * 0.72 && baseLayer !== "background"
            ? baseLayer
            : box.y2 <= videoHeight * 0.38 && baseLayer === "foreground"
              ? "midground"
              : baseLayer;
        return {
          label: item.class_name,
          layer: adjustedLayer,
          areaShare,
        };
      })
      .filter(Boolean) as Array<{ label: string; layer: string; areaShare: number }>;

    const counts = { foreground: 0, midground: 0, background: 0 };
    for (const entry of entries) {
      if (entry.layer === "foreground") counts.foreground += 1;
      if (entry.layer === "midground") counts.midground += 1;
      if (entry.layer === "background") counts.background += 1;
    }

    return {
      counts,
      entries: entries.slice(0, 8),
    };
  }, [activeRawObjects, videoHeight, videoWidth]);
  const toneScanSummary = analysisData?.metadata?.spatialToneScan?.summary;
  const toneScanZones =
    currentToneSample?.zones ||
    Object.fromEntries(
      Object.entries(toneScanSummary?.dominant_tone_by_zone || {}).map(([zone, tone]) => [
        zone,
        {
          dominant_tone: tone,
          brightness_band: "mid",
          saturation_band: "moderate",
          brightness_value: undefined,
        },
      ]),
    );
  const currentLightingScan = useMemo(() => {
    const zones = Object.values(toneScanZones || {});
    if (zones.length === 0) {
      return {
        available: false,
        brightness: "unknown",
        contrast: "unknown",
        spread: { dark: 0, mid: 0, bright: 0 },
        avgBrightness: null,
        brightnessRange: null,
      };
    }

    const spread = { dark: 0, mid: 0, bright: 0 };
    const brightnessValues: number[] = [];
    for (const zone of zones) {
      if (zone.brightness_band === "dark") spread.dark += 1;
      else if (zone.brightness_band === "bright") spread.bright += 1;
      else spread.mid += 1;
      const measuredBrightness =
        typeof zone.brightness === "number"
          ? zone.brightness
          : zone.brightness_value;
      if (typeof measuredBrightness === "number") {
        brightnessValues.push(measuredBrightness);
      }
    }

    const avgBrightness =
      brightnessValues.length > 0
        ? brightnessValues.reduce((sum, value) => sum + value, 0) / brightnessValues.length
        : null;
    const brightnessRange =
      brightnessValues.length > 0
        ? Math.max(...brightnessValues) - Math.min(...brightnessValues)
        : null;

    const brightness =
      avgBrightness === null
        ? spread.bright >= 4
          ? "bright"
          : spread.dark >= 4
            ? "low-key"
            : "balanced"
        : avgBrightness >= 175
          ? "bright"
          : avgBrightness <= 95
            ? "low-key"
            : "balanced";
    const contrast =
      brightnessRange === null
        ? spread.dark > 0 && spread.bright > 0
          ? "high contrast"
          : "even contrast"
        : brightnessRange >= 85
          ? "high contrast"
          : brightnessRange <= 35
            ? "soft contrast"
            : "even contrast";

    return {
      available: brightnessValues.length > 0 || zones.length > 0,
      brightness,
      contrast,
      spread,
      avgBrightness,
      brightnessRange,
    };
  }, [toneScanZones]);
  const currentHumanPresenceScan = useMemo(() => {
    const personCount = activeRawObjects.filter((item) => item.class_name === "person").length;
    const fallbackCount = activeRawObjects.filter(isFallbackPersonDetection).length;
    return {
      label:
        personCount === 0
          ? "no person"
          : personCount === 1
            ? "one person"
            : "multiple people",
      personCount,
      fallbackCount,
      faceVisibility: nearbyFaces.length > 0 ? "face visible" : "no clear face",
    };
  }, [activeRawObjects, nearbyFaces.length]);
  const currentMarginScan = useMemo(() => {
    const counts = { left_margin: 0, center: 0, right_margin: 0, upper_band: 0, lower_band: 0 };
    const items = [
      ...activeRawObjects.map((item) => ({
        x: (((item.bbox?.x1 ?? 0) + (item.bbox?.x2 ?? 0)) / 2),
        y: (((item.bbox?.y1 ?? 0) + (item.bbox?.y2 ?? 0)) / 2),
      })),
      ...activeOCR.map((item) => ({
        x: (item.bbox?.x ?? 0) + ((item.bbox?.w ?? 0) / 2),
        y: (item.bbox?.y ?? 0) + ((item.bbox?.h ?? 0) / 2),
      })),
    ];
    for (const item of items) {
      if (item.x < videoWidth * 0.18) counts.left_margin += 1;
      else if (item.x > videoWidth * 0.82) counts.right_margin += 1;
      else counts.center += 1;
      if (item.y < videoHeight * 0.28) counts.upper_band += 1;
      if (item.y > videoHeight * 0.72) counts.lower_band += 1;
    }
    return counts;
  }, [activeOCR, activeRawObjects, videoHeight, videoWidth]);
  const currentCornerScan = useMemo(() => {
    const counts = { upper_left: 0, upper_right: 0, lower_left: 0, lower_right: 0 };
    const items = [
      ...activeRawObjects.map((item) => ({
        x: (((item.bbox?.x1 ?? 0) + (item.bbox?.x2 ?? 0)) / 2),
        y: (((item.bbox?.y1 ?? 0) + (item.bbox?.y2 ?? 0)) / 2),
      })),
      ...activeOCR.map((item) => ({
        x: (item.bbox?.x ?? 0) + ((item.bbox?.w ?? 0) / 2),
        y: (item.bbox?.y ?? 0) + ((item.bbox?.h ?? 0) / 2),
      })),
    ];
    for (const item of items) {
      if (item.x < videoWidth * 0.2 && item.y < videoHeight * 0.2) counts.upper_left += 1;
      if (item.x > videoWidth * 0.8 && item.y < videoHeight * 0.2) counts.upper_right += 1;
      if (item.x < videoWidth * 0.2 && item.y > videoHeight * 0.8) counts.lower_left += 1;
      if (item.x > videoWidth * 0.8 && item.y > videoHeight * 0.8) counts.lower_right += 1;
    }
    return counts;
  }, [activeOCR, activeRawObjects, videoHeight, videoWidth]);
  const currentColorRegimeScan = useMemo(() => {
    const zones = Object.values(toneScanZones || {});
    const toneCounts = new Map<string, number>();
    let warm = 0;
    let cool = 0;
    let saturated = 0;
    let muted = 0;
    for (const zone of zones) {
      toneCounts.set(zone.dominant_tone, (toneCounts.get(zone.dominant_tone) || 0) + 1);
      if (zone.dominant_tone === "red-magenta") warm += 1;
      if (zone.dominant_tone === "blue-cyan" || zone.dominant_tone === "green") cool += 1;
      if (zone.saturation_band === "high") saturated += 1;
      if (zone.saturation_band === "low") muted += 1;
    }
    return {
      temperature: warm > cool ? "warm" : cool > warm ? "cool" : "balanced",
      saturation: saturated >= 3 ? "saturated" : muted >= 3 ? "muted" : "mixed",
      dominantPaletteBlock:
        Array.from(toneCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || "unknown",
      paletteShift:
        typeof liveToneSample?.tone_shift === "number"
          ? liveToneSample.tone_shift >= 3
            ? "shift detected"
            : "stable"
          : "unknown",
    };
  }, [liveToneSample?.tone_shift, toneScanZones]);
  const currentVisualClutterScan = useMemo(() => {
    const itemCount = activeRawObjects.length + activeOCR.length;
    const occupancyMass = currentSpatialScan.entries.reduce(
      (sum, entry) => sum + (typeof entry.occupancy === "number" ? entry.occupancy : 0),
      0,
    );
    return {
      label:
        itemCount >= 12 || occupancyMass >= 1.6
          ? "dense"
          : itemCount >= 5 || occupancyMass >= 0.7
            ? "moderate"
            : "sparse",
      itemCount,
      occupancyMass,
    };
  }, [activeOCR.length, activeRawObjects.length, currentSpatialScan.entries]);
  const currentMotionScan = useMemo(() => {
    const motionSamples = analysisData?.metadata?.motionSceneBasis?.motionEvidence?.samples || [];
    const nearestMotionSample = motionSamples.length
      ? [...motionSamples].sort((left, right) => {
          const leftDistance = Math.abs((left.timestamp ?? 0) - currentTime);
          const rightDistance = Math.abs((right.timestamp ?? 0) - currentTime);
          if (leftDistance !== rightDistance) {
            return leftDistance - rightDistance;
          }
          return (left.timestamp ?? 0) - (right.timestamp ?? 0);
        })[0]
      : null;
    const diff = liveToneSample?.frame_diff;
    const summary = analysisData?.metadata?.motionSceneBasis?.motionEvidence?.summary;
    const sceneSegments = analysisData?.metadata?.motionSceneBasis?.sceneSegments?.segments || [];
    const activeScene = sceneSegments.find(
      (segment) =>
        typeof segment?.start === "number" &&
        typeof segment?.end === "number" &&
        currentTime >= segment.start &&
        currentTime <= segment.end,
    );
    return {
      label: nearestMotionSample?.motion_label
        || (typeof diff !== "number"
          ? "unknown"
          : diff < 12
            ? "static"
            : diff < 28
              ? "mild motion"
              : "strong motion"),
      diff,
      sample: nearestMotionSample,
      summary,
      activeScene,
    };
  }, [
    analysisData?.metadata?.motionSceneBasis?.motionEvidence?.samples,
    analysisData?.metadata?.motionSceneBasis?.motionEvidence?.summary,
    analysisData?.metadata?.motionSceneBasis?.sceneSegments?.segments,
    currentTime,
    liveToneSample?.frame_diff,
  ]);
  const currentTransitionScan = useMemo(() => {
    return {
      label: liveToneSample?.transition_hint || "continuity stable",
      toneShift: liveToneSample?.tone_shift,
      frameDiff: liveToneSample?.frame_diff,
    };
  }, [liveToneSample?.frame_diff, liveToneSample?.tone_shift, liveToneSample?.transition_hint]);
  const activeInspectorKey = shotSizeOpen
    ? "shot"
    : frameClassOpen
      ? "frame"
    : spatialScanOpen
      ? "spatial"
      : textGraphicOpen
        ? "text"
      : humanPresenceOpen
        ? "human"
      : marginScanOpen
        ? "margin"
      : cornerScanOpen
        ? "corner"
      : depthScanOpen
        ? "depth"
      : lightingOpen
        ? "lighting"
      : colorRegimeOpen
        ? "color"
      : visualClutterOpen
        ? "clutter"
      : motionScanOpen
        ? "motion"
      : transitionScanOpen
        ? "transition"
      : toneScanOpen
        ? "tone"
        : null;

  const compareReady =
    Boolean(compareAnchor) &&
    Boolean(videoId) &&
    compareAnchor?.videoId !== videoId;

  const compareInstruction = compareAnchor
    ? compareReady
      ? showCompareInPanel
        ? "Synced compare is open below. Use Play sync and Pause sync for the clearest linked comparison."
        : "Anchor saved from another source. Open synced compare to view both videos here."
      : "Anchor is set on this same source. Open a different source to start a synced compare."
    : "Set a compare anchor on one source, then open a second source and start synced compare.";

  useEffect(() => {
    if (
      (!toneScanOpen &&
        !lightingOpen &&
        !motionScanOpen &&
        !transitionScanOpen &&
        !colorRegimeOpen &&
        !frameClassOpen) ||
      !videoRef.current
    ) {
      return;
    }

    const video = videoRef.current;
    const width = video.videoWidth || 0;
    const height = video.videoHeight || 0;
    if (!width || !height) {
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = Math.min(width, 180);
    canvas.height = Math.min(height, 120);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) {
      return;
    }

    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const zones = {
      left: [0, 0, Math.floor(canvas.width / 3), canvas.height],
      center: [
        Math.floor(canvas.width / 3),
        0,
        Math.floor((canvas.width * 2) / 3),
        canvas.height,
      ],
      right: [Math.floor((canvas.width * 2) / 3), 0, canvas.width, canvas.height],
      upper: [0, 0, canvas.width, Math.floor(canvas.height / 3)],
      middle: [
        0,
        Math.floor(canvas.height / 3),
        canvas.width,
        Math.floor((canvas.height * 2) / 3),
      ],
      lower: [0, Math.floor((canvas.height * 2) / 3), canvas.width, canvas.height],
    } as const;

    const nextZones: Record<
      string,
      {
        dominant_tone: string;
        brightness_band: string;
        saturation_band: string;
        brightness_value: number;
        rgb: [number, number, number];
      }
    > = {};
    let brightnessTotal = 0;
    let saturationTotal = 0;
    let zoneCount = 0;

    for (const [zone, [x1, y1, x2, y2]] of Object.entries(zones)) {
      const regionWidth = Math.max(1, x2 - x1);
      const regionHeight = Math.max(1, y2 - y1);
      const data = context.getImageData(x1, y1, regionWidth, regionHeight).data;
      let red = 0;
      let green = 0;
      let blue = 0;
      let count = 0;
      for (let index = 0; index < data.length; index += 4) {
        red += data[index] || 0;
        green += data[index + 1] || 0;
        blue += data[index + 2] || 0;
        count += 1;
      }
      const avgRed = red / Math.max(count, 1);
      const avgGreen = green / Math.max(count, 1);
      const avgBlue = blue / Math.max(count, 1);
      const brightnessValue = (avgRed + avgGreen + avgBlue) / 3;
      const saturationValue =
        Math.max(avgRed, avgGreen, avgBlue) - Math.min(avgRed, avgGreen, avgBlue);
      nextZones[zone] = {
        dominant_tone: classifyToneFamilyFromRgb(avgRed, avgGreen, avgBlue),
        brightness_band: classifyBrightnessBand(brightnessValue),
        saturation_band: classifySaturationBand(avgRed, avgGreen, avgBlue),
        brightness_value: brightnessValue,
        rgb: [avgRed, avgGreen, avgBlue],
      };
      brightnessTotal += brightnessValue;
      saturationTotal += saturationValue;
      zoneCount += 1;
    }

    const overallBrightness = zoneCount > 0 ? brightnessTotal / zoneCount : 0;
    const overallSaturation = zoneCount > 0 ? saturationTotal / zoneCount : 0;
    const dominantTone =
      Object.entries(
        Object.values(nextZones).reduce<Record<string, number>>((acc, zone) => {
          acc[zone.dominant_tone] = (acc[zone.dominant_tone] || 0) + 1;
          return acc;
        }, {}),
      ).sort((a, b) => b[1] - a[1])[0]?.[0] || "unknown";

    const previousProbe = previousToneProbeRef.current;
    const frameDiff = previousProbe
      ? Math.abs(overallBrightness - previousProbe.overallBrightness) +
        Math.abs(overallSaturation - previousProbe.overallSaturation)
      : 0;
    const toneShift = previousProbe
      ? Object.entries(nextZones).reduce((sum, [zone, currentZone]) => {
          const previousRgb = previousProbe.zoneRgb[zone];
          if (!previousRgb) {
            return sum;
          }
          return (
            sum +
            Math.abs(currentZone.rgb[0] - previousRgb[0]) +
            Math.abs(currentZone.rgb[1] - previousRgb[1]) +
            Math.abs(currentZone.rgb[2] - previousRgb[2])
          );
        }, 0) /
          Math.max(Object.keys(nextZones).length, 1)
      : 0;
    const transitionHint =
      frameDiff >= 35 || toneShift >= 90
        ? "possible cut"
        : frameDiff >= 18 || toneShift >= 45
          ? "possible dissolve/fade"
          : "continuity stable";
    const motionLevel =
      frameDiff >= 28 ? "strong motion" : frameDiff >= 12 ? "mild motion" : "static";

    previousToneProbeRef.current = {
      overallBrightness,
      overallSaturation,
      dominantTone,
      zoneTones: Object.fromEntries(
        Object.entries(nextZones).map(([zone, zoneData]) => [zone, zoneData.dominant_tone]),
      ),
      zoneRgb: Object.fromEntries(
        Object.entries(nextZones).map(([zone, zoneData]) => [zone, zoneData.rgb]),
      ),
    };

    setLiveToneSample({
      timestamp: currentTime,
      frame_class:
        currentHumanPresenceScan.personCount > 0
          ? "human-centered"
          : currentTextGraphicScan.textPresent && activeRawObjects.length === 0
            ? "graphic"
            : activeRawObjects.length > 0 || activeOCR.length > 0
              ? "mixed"
              : "scene-centered",
      dominant_tone: dominantTone,
      overall_brightness: overallBrightness,
      overall_saturation: overallSaturation,
      frame_diff: frameDiff,
      tone_shift: toneShift,
      motion_level: motionLevel,
      transition_hint: transitionHint,
      zones: nextZones,
    });
  }, [
    activeOCR.length,
    activeRawObjects.length,
    colorRegimeOpen,
    currentHumanPresenceScan.personCount,
    currentTextGraphicScan.textPresent,
    currentTime,
    frameClassOpen,
    lightingOpen,
    motionScanOpen,
    toneScanOpen,
    transitionScanOpen,
    videoUrl,
  ]);

  const syncCompareToReferences = React.useCallback(() => {
    if (!compareAnchor) {
      return;
    }
    if (videoRef.current) {
      videoRef.current.currentTime = currentTime;
    }
    if (compareVideoRef.current) {
      compareVideoRef.current.currentTime = compareAnchor.time;
    }
  }, [compareAnchor, currentTime]);

  const playSyncCompare = React.useCallback(() => {
    if (
      !showCompareInPanel ||
      !compareReady ||
      !compareAnchor ||
      !videoRef.current ||
      !compareVideoRef.current
    ) {
      return;
    }

    compareSyncLockRef.current = true;
    videoRef.current.currentTime = currentTime;
    compareVideoRef.current.currentTime = compareAnchor.time;

    Promise.allSettled([
      videoRef.current.play(),
      compareVideoRef.current.play(),
    ]).finally(() => {
      window.setTimeout(() => {
        compareSyncLockRef.current = false;
      }, 0);
    });
  }, [compareAnchor, compareReady, currentTime, showCompareInPanel]);

  const pauseSyncCompare = React.useCallback(() => {
    if (!videoRef.current || !compareVideoRef.current) {
      return;
    }

    compareSyncLockRef.current = true;
    videoRef.current.pause();
    compareVideoRef.current.pause();
    window.setTimeout(() => {
      compareSyncLockRef.current = false;
    }, 0);
  }, []);

  const syncCompareSide = React.useCallback(
    (source: "main" | "compare") => {
      if (
        !linkedComparePlayback ||
        compareSyncLockRef.current ||
        !compareAnchor ||
        !videoRef.current ||
        !compareVideoRef.current
      ) {
        return;
      }

      compareSyncLockRef.current = true;
      const offset = currentTime - compareAnchor.time;

      if (source === "main") {
        compareVideoRef.current.currentTime = Math.max(
          0,
          videoRef.current.currentTime - offset,
        );
      } else {
        videoRef.current.currentTime = Math.max(
          0,
          compareVideoRef.current.currentTime + offset,
        );
      }

      window.setTimeout(() => {
        compareSyncLockRef.current = false;
      }, 0);
    },
    [compareAnchor, currentTime, linkedComparePlayback],
  );

  return (
    <div className="flex h-full flex-col">
      <div
        className={`border-b border-slate-800 ${annotationWorkspaceActive ? "px-3 py-1.5" : "px-4 py-2"}`}
      >
        <div className="flex items-center justify-between gap-3 text-sm">
          <div
            className="min-w-0 truncate text-[var(--ui-passive-text)]"
            title={displayName}
          >
            {displayName}
          </div>
          {subtleState && (
            <div className="shrink-0 text-[11px] text-[var(--ui-passive-text)]">
              {subtleState}
            </div>
          )}
        </div>
        {(blobMissing ||
          (metadata?.sourceVideoExists === false &&
            metadata?.sourceVideoMessage)) && (
          <div className="mt-1 text-[11px] text-[var(--ui-passive-text)]">
            {blobMissing && metadata?.sourceVideoExists !== false &&
              "Saved source preview could not be loaded. Reopen the source or retry this saved project."}
            {blobMissing &&
              metadata?.sourceVideoExists === false &&
              metadata?.sourceVideoMessage &&
              " "}
            {metadata?.sourceVideoExists === false &&
              metadata?.sourceVideoMessage && (
                <span className="text-amber-300">
                  {metadata.sourceVideoMessage}
                </span>
              )}
          </div>
        )}
      </div>

      <div
        className={`flex-1 min-h-0 overflow-y-auto ${annotationWorkspaceActive ? "px-3 pt-2 pb-3" : "px-4 pt-3 pb-4"}`}
      >
        <div className={`flex min-h-full flex-col ${annotationWorkspaceActive ? "gap-2" : "gap-3"}`}>
          <div
            ref={mediaFrameRef}
            className={`relative shrink-0 overflow-hidden rounded-lg bg-black ${
              annotationWorkspaceActive
                ? "min-h-[160px] md:min-h-[220px]"
                : "min-h-[240px] md:min-h-[300px]"
            } ${
              showCompareInPanel && compareSource ? "grid grid-cols-2 gap-2 bg-transparent" : "flex items-center justify-center"
            }`}
          >
            {videoUrl && (!showCompareInPanel || !compareSource) ? (
              <>
                <video
                  key={videoUrl}
                  ref={videoRef}
                  src={videoUrl}
                  preload="auto"
                  controls={false}
                  controlsList="nofullscreen"
                  className="h-full w-full object-contain"
                  onLoadedMetadata={() => {
                    if (!isCurrentSourceClockNavigation(mediaClockTicket) || loadedVideoIdRef.current !== videoId) return;
                    if (!videoRef.current) {
                      return;
                    }
                    setDuration(videoRef.current.duration || 0);
                    const requestedTime = pendingSourceTimeRef.current;
                    const pendingTime = Number.isFinite(requestedTime)
                      ? Math.max(0, Math.min(requestedTime, videoRef.current.duration || requestedTime))
                      : 0;
                    if (Math.abs(videoRef.current.currentTime - pendingTime) > 0.01) {
                      videoRef.current.currentTime = pendingTime;
                    }
                    setCurrentTime(pendingTime);
                    setFrameReadyTime(null);
                    overlayArmedRef.current = false;
                    updateRenderedVideoRect();
                  }}
                  onTimeUpdate={() => {
                    if (!isCurrentSourceClockNavigation(mediaClockTicket) || loadedVideoIdRef.current !== videoId) return;
                    if (!videoRef.current) {
                      return;
                    }
                    if (usesFrameCallbackRef.current) {
                      return;
                    }
                    const nextTime = videoRef.current.currentTime;
                    setCurrentTime(startupClockPinnedRef.current ? 0 : nextTime);
                    if (!overlayArmedRef.current || Math.abs((frameReadyTime ?? -999) - nextTime) > 0.2) {
                      overlayArmedRef.current = true;
                      setFrameReadyTime(nextTime);
                    }
                    if (!startupClockPinnedRef.current && Math.abs(nextTime - lastBroadcastTimeRef.current) >= 0.25) {
                      lastBroadcastTimeRef.current = nextTime;
                      publishSourceTime(videoId, nextTime, mediaClockTicket);
                    }
                  }}
                  onSeeked={() => {
                    if (!isCurrentSourceClockNavigation(mediaClockTicket) || loadedVideoIdRef.current !== videoId) return;
                    if (!videoRef.current) {
                      return;
                    }
                    const nextTime = videoRef.current.currentTime;
                    if (startupClockPinnedRef.current) {
                      setCurrentTime(0);
                      setFrameReadyTime(nextTime);
                      return;
                    }
                    if (bboxNavigationPauseLockRef.current) {
                      videoRef.current.pause();
                      compareVideoRef.current?.pause();
                    }
                    lastBroadcastTimeRef.current = nextTime;
                    setCurrentTime(nextTime);
                    overlayArmedRef.current = true;
                    setFrameReadyTime(nextTime);
                    publishSourceTime(videoId, nextTime, mediaClockTicket);
                  }}
                  onPlay={() => {
                    if (bboxNavigationPauseLockRef.current) {
                      videoRef.current?.pause();
                      compareVideoRef.current?.pause();
                      setPrimaryPlaying(false);
                      return;
                    }
                    startupClockPinnedRef.current = false;
                    setPrimaryPlaying(true);
                  }}
                  onPause={() => {
                    setPrimaryPlaying(false);
                  }}
                  onEnded={() => {
                    setPrimaryPlaying(false);
                  }}
                  onCanPlay={updateRenderedVideoRect}
                  onError={() => {
                    console.error("VideoPanel: Video failed to load");
                    setBlobMissing(true);
                  }}
                />

                <button
                  type="button"
                  data-vaa1-video-frame-fullscreen="true"
                  onClick={(event) => {
                    event.stopPropagation();
                    toggleMediaFrameFullscreen();
                  }}
                  className="absolute right-2 top-2 z-40 rounded border border-slate-600/80 bg-black/75 px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-slate-100 shadow hover:border-cyan-400 hover:text-cyan-100"
                  title={
                    mediaFrameFullscreen
                      ? "Exit video workspace fullscreen"
                      : "Enter video workspace fullscreen"
                  }
                  aria-label={
                    mediaFrameFullscreen
                      ? "Exit video workspace fullscreen"
                      : "Enter video workspace fullscreen"
                  }
                >
                  {mediaFrameFullscreen ? "Exit" : "Full"}
                </button>

                {renderedVideoRect && behavioralForensicFocus && currentTime >= behavioralForensicFocus.record.source_interval.start - 0.15 && currentTime <= behavioralForensicFocus.record.source_interval.end + 0.15 && (
                  <div
                    data-behavioral-forensic-overlay="true"
                    className="pointer-events-none absolute z-30"
                    style={{ left: renderedVideoRect.x, top: renderedVideoRect.y, width: renderedVideoRect.width, height: renderedVideoRect.height }}
                  >
                    <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="h-full w-full overflow-visible">
                      <defs>
                        <marker id="behavioral-motion-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto" markerUnits="strokeWidth">
                          <path d="M0,0 L8,4 L0,8 Z" fill="#fbbf24" />
                        </marker>
                      </defs>
                      {behavioralForensicFocus.record.bbox && (
                        <rect
                          x={behavioralForensicFocus.record.bbox.x * 1000}
                          y={behavioralForensicFocus.record.bbox.y * 1000}
                          width={behavioralForensicFocus.record.bbox.w * 1000}
                          height={behavioralForensicFocus.record.bbox.h * 1000}
                          fill="rgba(34,211,238,.06)" stroke="#22d3ee" strokeWidth="3"
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                      {(() => {
                        const visiblePoints = (behavioralForensicFocus.record.keypoints || []).filter(point => point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1 && !point.occluded && (point.confidence ?? 1) >= 0.2);
                        const byName = new Map(visiblePoints.map(point => [normalizedPosePointName(point.name), point]));
                        return HUMAN_POSE_BONES.map(([fromName, toName]) => {
                          const from = byName.get(fromName);
                          const to = byName.get(toName);
                          if (!from || !to) return null;
                          return <line key={`${fromName}:${toName}`} x1={from.x * 1000} y1={from.y * 1000} x2={to.x * 1000} y2={to.y * 1000} stroke="#22d3ee" strokeWidth="5" strokeLinecap="round" opacity={Math.max(0.3, Math.min(from.confidence ?? 1, to.confidence ?? 1))} vectorEffect="non-scaling-stroke" />;
                        });
                      })()}
                      {(behavioralForensicFocus.record.keypoints || []).filter(point => point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1).map(point => (
                        <g key={`${behavioralForensicFocus.record.record_id}:${point.name}`} opacity={point.occluded ? 0.35 : Math.max(0.35, point.confidence ?? 1)}>
                          <circle cx={point.x * 1000} cy={point.y * 1000} r="8" fill="#22d3ee" stroke="#ecfeff" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                          <text x={point.x * 1000 + 12} y={point.y * 1000 - 10} fill="#cffafe" fontSize="18">{point.name}</text>
                          {Number.isFinite(point.velocity_x) && Number.isFinite(point.velocity_y) && Math.hypot(point.velocity_x || 0, point.velocity_y || 0) > 0.002 && (
                            <line x1={point.x * 1000} y1={point.y * 1000} x2={(point.x + Math.max(-0.18, Math.min(0.18, (point.velocity_x || 0) * 0.35))) * 1000} y2={(point.y + Math.max(-0.18, Math.min(0.18, (point.velocity_y || 0) * 0.35))) * 1000} stroke="#fbbf24" strokeWidth="3" markerEnd="url(#behavioral-motion-arrow)" vectorEffect="non-scaling-stroke" />
                          )}
                        </g>
                      ))}
                      {behavioralForensicFocus.record.origin && behavioralForensicFocus.record.direction && behavioralForensicFocus.record.origin.x >= 0 && behavioralForensicFocus.record.origin.x <= 1 && behavioralForensicFocus.record.origin.y >= 0 && behavioralForensicFocus.record.origin.y <= 1 && (
                        <g>
                          <line
                            x1={behavioralForensicFocus.record.origin.x * 1000}
                            y1={behavioralForensicFocus.record.origin.y * 1000}
                            x2={Math.max(0, Math.min(1000, (behavioralForensicFocus.record.origin.x + behavioralForensicFocus.record.direction.x * 0.35) * 1000))}
                            y2={Math.max(0, Math.min(1000, (behavioralForensicFocus.record.origin.y + behavioralForensicFocus.record.direction.y * 0.35) * 1000))}
                            stroke="#fbbf24" strokeWidth="3" strokeDasharray="10 7" vectorEffect="non-scaling-stroke"
                          />
                          <circle cx={behavioralForensicFocus.record.origin.x * 1000} cy={behavioralForensicFocus.record.origin.y * 1000} r="9" fill="#fbbf24" stroke="#fffbeb" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                        </g>
                      )}
                    </svg>
                    <div className="absolute left-2 top-2 rounded border border-cyan-300/60 bg-black/80 px-2 py-1 text-[10px] text-cyan-100">
                      <span className="font-semibold">{behavioralForensicFocus.record.label}</span>
                      <span className="ml-2 text-slate-400">{behavioralForensicFocus.record.family.replaceAll("_", " ")} · measured candidate</span>
                    </div>
                    <button type="button" onClick={() => setBehavioralForensicFocus(null)} className="pointer-events-auto absolute right-2 top-2 rounded border border-white/20 bg-black/80 px-2 py-1 text-[10px] text-slate-200">Close overlay</button>
                  </div>
                )}

                {renderedVideoRect && overlayBoxes.length > 0 && (
                  <div
                    className="pointer-events-none absolute z-20"
                    style={{
                      left: renderedVideoRect.x,
                      top: renderedVideoRect.y,
                      width: renderedVideoRect.width,
                      height: renderedVideoRect.height,
                    }}
                  >
                    {overlayBoxes.map((overlay) => {
                      const selected = selectedOverlayKey === overlay.key;
                      const edit = getSelectedIndicationEdit(overlay);
                      const trackId = overlay.sourceItem?.trackId ?? (overlay.sourceItem as any)?.track_id;

                      const startInputKey = `${overlay.key}:start`;
                      const endInputKey = `${overlay.key}:end`;
                      const normalizedBox = getOverlayNormalizedBox(overlay);
                      const overlayStackRank = selected
                        ? SELECTED_OVERLAY_STACK_RANK
                        : getOverlayStackRank(overlay.modality, normalizedBox);
                      const overdraftActive = Boolean(selectedOverlayOverdrafts[overlay.key]);
                      const timelinePadding = selectedOverlayTimelinePadding[overlay.key] || {
                        before: 0,
                        after: 0,
                      };
                      const continuationSeconds = Math.max(
                        1,
                        Number(selectedOverlayContinuationSeconds[overlay.key] ?? 30),
                      );
                      const intervalStart = clamp(
                        Math.min(edit.start, edit.end),
                        0,
                        duration || Number.MAX_SAFE_INTEGER,
                      );
                      const intervalEnd = clamp(
                        Math.max(edit.start, edit.end, intervalStart + 0.001),
                        0,
                        duration || Number.MAX_SAFE_INTEGER,
                      );
                      const sceneEnd =
                        typeof currentMotionScan.activeScene?.end === "number"
                          ? currentMotionScan.activeScene.end
                          : duration || intervalEnd;
                      const sceneStart =
                        typeof currentMotionScan.activeScene?.start === "number"
                          ? currentMotionScan.activeScene.start
                          : 0;
                      const hasSceneBounds =
                        typeof currentMotionScan.activeScene?.start === "number" ||
                        typeof currentMotionScan.activeScene?.end === "number";
                      const workingFrameTime = clamp(
                        currentTime,
                        0,
                        duration || Number.MAX_SAFE_INTEGER,
                      );
                      const workspaceStart = clamp(
                        intervalStart - Math.max(0, timelinePadding.before),
                        0,
                        duration || Number.MAX_SAFE_INTEGER,
                      );
                      const workspaceEnd = clamp(
                        intervalEnd + Math.max(0, timelinePadding.after),
                        0,
                        duration || Number.MAX_SAFE_INTEGER,
                      );
                      const scrubMin = overdraftActive
                        ? hasSceneBounds
                          ? Math.min(workspaceStart, clamp(sceneStart, 0, workspaceStart))
                          : workspaceStart
                        : workspaceStart;
                      const scrubMax = Math.max(
                        workspaceEnd,
                        overdraftActive && hasSceneBounds
                          ? clamp(sceneEnd, workspaceEnd, duration || sceneEnd)
                          : workspaceEnd,
                      );
                      const scrubValue =
                        selectedOverlayScrub?.overlayKey === overlay.key
                          ? clamp(selectedOverlayScrub.value, scrubMin, scrubMax)
                          : workingFrameTime;
                      const stretchActionLabel = "Extend in";
                      const overlayProjection = projectNormalizedBoxToVideoContent(
                        normalizedBox,
                        renderedVideoRect,
                      );
                      const overlayLeftPx = overlayProjection.left;
                      const overlayTopPx = overlayProjection.top;
                      const overlayWidthPx = overlayProjection.width;
                      const overlayHeightPx = overlayProjection.height;
                      const overlapsVideoControls =
                        overlayTopPx + overlayHeightPx >
                        renderedVideoRect.height - VIDEO_CONTROL_CLEARANCE_PX;
                      const selectedEditorWidthPx = Math.min(
                        360,
                        Math.max(280, renderedVideoRect.width - 16),
                      );
                      const editorPreferredHeight = 320;
                      const editorSpaceAbove = normalizedBox.y * renderedVideoRect.height;
                      const editorSpaceBelow =
                        (1 - normalizedBox.y - normalizedBox.h) * renderedVideoRect.height;
                      const selectedEditorBelow =
                        editorSpaceBelow >= editorPreferredHeight ||
                        editorSpaceAbove < editorPreferredHeight;
                      const selectedEditorMaxHeight = Math.max(
                        180,
                        Math.min(420, renderedVideoRect.height - 12),
                      );
                      const preferredEditorLeftPx =
                        overlayLeftPx + overlayWidthPx / 2 - selectedEditorWidthPx / 2;
                      const selectedEditorLeftPx = clamp(
                        preferredEditorLeftPx,
                        4,
                        Math.max(4, renderedVideoRect.width - selectedEditorWidthPx - 4),
                      );
                      const preferredEditorTopPx = selectedEditorBelow
                        ? overlayTopPx + overlayHeightPx + 6
                        : overlayTopPx - selectedEditorMaxHeight - 6;
                      const selectedEditorTopPx = clamp(
                        preferredEditorTopPx,
                        4,
                        Math.max(4, renderedVideoRect.height - selectedEditorMaxHeight - 4),
                      );
                      const selectedEditorStyle = {
                        left: selectedEditorLeftPx - overlayLeftPx,
                        top: selectedEditorTopPx - overlayTopPx,
                        width: selectedEditorWidthPx,
                        maxHeight: selectedEditorMaxHeight,
                      };
                      const editableOverlay =
                        overlay.modality === "manual" || overlay.modality === "object";
                      const overlaySourceLabel =
                        overlay.modality === "manual"
                          ? String(
                              (overlay.sourceItem as ManualVisualAnnotation | undefined)
                                ?.metadata_correlation?.target_label || "",
                            ).trim()
                          : (() => {
                              const source = overlay.sourceItem || {};
                              if (source.raw_detection_hidden) {
                                return "";
                              }
                              const trackId = source.trackId ?? source.track_id;
                              const rawLabel = String(
                                source.raw_class_name ||
                                  source.class_name ||
                                  source.displayLabel ||
                                  "",
                              ).trim();
                              if (trackId !== undefined && trackId !== null) {
                                return governedOverlayLabel(rawLabel.toLowerCase().startsWith("person")
                                  ? `person track ${trackId}`
                                  : rawLabel
                                    ? `${rawLabel} track ${trackId}`
                                    : `track ${trackId}`) || "";
                              }
                              return governedOverlayLabel(rawLabel) || "";
                            })();
                      const matureNarrativeAgentSuppliesTitle = Boolean(
                        overlay.sourceItem?.master_schema_mature_label ||
                          overlay.sourceItem?.narrative_agent_recognition,
                      );
                      const compactOverlayLabel =
                        !matureNarrativeAgentSuppliesTitle &&
                        overlaySourceLabel &&
                        normalizeEvidenceLabel(overlaySourceLabel) !==
                          normalizeEvidenceLabel(overlay.label)
                          ? `${overlay.label} / ${overlaySourceLabel}`
                          : overlay.label;
                      const primarySecondOrderLabel = formatSecondOrderInstructionLabel(
                        getPrimarySecondOrderInstruction({
                          plan: analysisData?.secondOrderLabelProliferation,
                          surface: "bbox_roi_overlay",
                          targetLabelFamilies: [edit.category],
                          timeSpan: { start: edit.start, end: edit.end },
                        }),
                      );
                      const visibleOverlayLabel = compactOverlayLabel;
                      const overlayConstellationMemory =
                        overlay.sourceItem?.constellation_memory &&
                        typeof overlay.sourceItem.constellation_memory === "object"
                          ? (overlay.sourceItem.constellation_memory as Record<string, unknown>)
                          : null;
                      const overlayConstellationSupport = Number(
                        overlayConstellationMemory?.net_support || 0,
                      );
                      const selectedEditUsesNarrativeAgentPicker =
                        edit.category === "Identification";
                      const proliferationLauncher = {
                        ...DEFAULT_PROLIFERATION_LAUNCHER,
                        ...(selectedOverlayProliferation[overlay.key] || {}),
                      };
                      return (
                        <div
                          key={overlay.key}
                          role="button"
                          tabIndex={0}
                          onPointerDown={(event) => {
                            if (!editableOverlay || isInteractiveElement(event.target)) {
                              return;
                            }
                            setActiveOverlayEditorKey(null);
                            selectOverlayForEditing(overlay);
                            beginOverlayGeometryDrag(event, overlay, "move");
                          }}
                          onClick={(event) => {
                            event.stopPropagation();
                            setActiveOverlayEditorKey(null);
                            selectOverlayForEditing(overlay);
                          }}
                          onDoubleClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            setActiveOverlayEditorKey(overlay.key);
                            openEvidencePanelForOverlay(overlay);
                            selectOverlayForEditing(overlay);
                          }}
                          onKeyDown={(event) => {
                            if (isInteractiveElement(event.target)) {
                              return;
                            }
                            if (event.key !== "Enter" && event.key !== " ") {
                              return;
                            }
                            event.preventDefault();
                            event.stopPropagation();
                            setActiveOverlayEditorKey(overlay.key);
                            openEvidencePanelForOverlay(overlay);
                            selectOverlayForEditing(overlay);
                          }}
                          onContextMenu={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            selectOverlayForEditing(overlay);
                            openTracebackForOverlay(overlay, edit);
                            runMatcherRefreshFromOverlay(overlay, edit);
                          }}
                          className={`${
                            editableOverlay || !overlapsVideoControls
                              ? "pointer-events-auto"
                              : "pointer-events-none"
                          } absolute rounded border ${overlay.color} ${
                            selected ? "overflow-visible" : "overflow-hidden"
                          } ${
                            editableOverlay ? "cursor-move" : "cursor-pointer"
                          } ${selected ? "ring-2 ring-cyan-300/70" : ""}`}
                          data-vaa1-bbox-roi-rendered-overlay="true"
                          data-vaa1-evidence-source={String(
                            overlay.sourceItem?.sourceType ||
                              (overlay.sourceItem as any)?.source_type ||
                              "unknown",
                          )}
                          style={{
                            left: `${normalizedBox.x * 100}%`,
                            top: `${normalizedBox.y * 100}%`,
                            width: `${normalizedBox.w * 100}%`,
                            height: `${normalizedBox.h * 100}%`,
                            zIndex: overlayStackRank,
                          }}
                          title={
                            overlay.modality === "object" || overlay.modality === "manual"
                              ? "Drag to move; double-click for evidence panel and bbox actions"
                              : "Double-click for evidence panel"
                          }
                        >
                          <div
                            className={`truncate bg-black/60 px-1 py-0.5 text-[10px] text-slate-100 ${
                              editableOverlay ? "cursor-move" : ""
                            }`}
                            title={
                              editableOverlay
                                ? `Drag to move indication box: ${visibleOverlayLabel}${
                                    primarySecondOrderLabel
                                      ? ` • source label ${compactOverlayLabel}`
                                      : ""
                                  }`
                                : visibleOverlayLabel
                            }
                            onPointerDown={
                              editableOverlay
                                ? (event) => {
                                    setActiveOverlayEditorKey(null);
                                    selectOverlayForEditing(overlay);
                                    beginOverlayGeometryDrag(event, overlay, "move");
                                  }
                                : undefined
                            }
                          >
                            {visibleOverlayLabel}
                          </div>
                          {Number.isFinite(overlayConstellationSupport) &&
                          overlayConstellationSupport > 0 ? (
                            <div
                              className="pointer-events-none mt-0.5 inline-block rounded border border-teal-700/70 bg-black/75 px-1 py-0.5 text-[9px] font-medium text-teal-100"
                              data-vaa1-bbox-roi-constellation-memory="true"
                            >
                              Mature memory +{Math.round(overlayConstellationSupport * 100)}%
                            </div>
                          ) : null}
                          {(overlay.sourceItem?.traceback ||
                            overlay.sourceItem?.evidence_refs ||
                            overlay.sourceItem?.source_bbox_refs ||
                            overlay.sourceItem?.source_frame_refs ||
                            selected) && (
                            <button
                              type="button"
                              data-vaa1-traceback-button="true"
                              title="Open traceback source chain"
                              aria-label="Open traceback source chain"
                              onClick={(event) => {
                                event.stopPropagation();
                                openTracebackForOverlay(overlay, edit);
                              }}
                              className="pointer-events-auto absolute right-1 top-5 z-40 rounded border border-cyan-700/70 bg-black/80 px-1.5 py-0.5 text-[9px] uppercase tracking-[0.12em] text-cyan-100 shadow hover:bg-cyan-950"
                            >
                              Trace
                            </button>
                          )}
                          <div className="pointer-events-auto">
                            <SecondOrderLabelAffirmationChips
                              plan={analysisData?.secondOrderLabelProliferation}
                              surface="bbox_roi_overlay"
                              targetLabelFamilies={[
                                edit.category,
                                "Identification",
                                "Expression",
                                "Interaction",
                                "Action",
                                "Role",
                              ]}
                              timeSpan={{ start: edit.start, end: edit.end }}
                              trackId={trackId}
                              compact
                              limit={2}
                            />
                          </div>
                          {editableOverlay && (
                            <button
                              type="button"
                              title="Resize indication box"
                              aria-label="Resize indication box"
                              onPointerDown={(event) =>
                                beginOverlayGeometryDrag(event, overlay, "resize-se")
                              }
                              onClick={(event) => event.stopPropagation()}
                              className="absolute bottom-0 right-0 z-30 h-4 w-4 cursor-nwse-resize rounded-tl border border-cyan-300/60 bg-black/80 text-[10px] leading-3 text-cyan-100 hover:bg-cyan-950"
                            >
                              /
                            </button>
                          )}
                          {selected && activeOverlayEditorKey === overlay.key && (
                            <>
                      <div
                                className="absolute z-50 overflow-y-auto rounded border border-slate-700 bg-[#111111]/95 px-2 py-1.5 shadow-lg"
                                style={selectedEditorStyle}
                                onClick={(event) => event.stopPropagation()}
                                onMouseDown={(event) => event.stopPropagation()}
                                onPointerDown={(event) => event.stopPropagation()}
                              >
                                <div
                                  className="mb-1 flex cursor-move items-center justify-between gap-2 text-[10px] text-slate-300"
                                  title="Drag to move indication box"
                                  data-vaa1-bbox-roi-move-handle="true"
                                  onPointerDown={(event) => {
                                    if (isInteractiveElement(event.target)) {
                                      return;
                                    }
                                    setActiveOverlayEditorKey(null);
                                    selectOverlayForEditing(overlay);
                                    beginOverlayGeometryDrag(event, overlay, "move");
                                  }}
                                >
                                  <span
                                    className="truncate font-medium text-cyan-100"
                                    title={compactOverlayLabel}
                                  >
                                    {compactOverlayLabel}
                                  </span>
                                  <span className="shrink-0 text-slate-500">
                                    {formatPreciseTime(scrubValue)}
                                  </span>
                                </div>
                                {primarySecondOrderLabel &&
                                  normalizeEvidenceLabel(primarySecondOrderLabel) !==
                                    normalizeEvidenceLabel(compactOverlayLabel) && (
                                    <div
                                      className="mb-1 truncate text-[9px] text-cyan-200/80"
                                      title={primarySecondOrderLabel}
                                    >
                                      Suggested meaning: {primarySecondOrderLabel}
                                    </div>
                                  )}
                                <div className="mb-1 flex items-center justify-between gap-2 text-[9px] text-slate-500">
                                  <span>Drag slider to mark interest</span>
                                  <span>
                                    {formatPreciseTime(edit.start)}-{formatPreciseTime(edit.end)}
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={scrubMin}
                                  max={scrubMax}
                                  step={0.001}
                                  value={scrubValue}
                                  onClick={(event) => event.stopPropagation()}
                                  onMouseDown={(event) => {
                                    event.stopPropagation();
                                    holdVideoPausedForBBoxNavigation();
                                  }}
                                  onPointerDown={(event) => {
                                    event.stopPropagation();
                                    holdVideoPausedForBBoxNavigation();
                                    setSelectedOverlayScrub({
                                      overlayKey: overlay.key,
                                      value: scrubValue,
                                      active: true,
                                    });
                                    setSelectedOverlayTimeDrag({
                                      overlayKey: overlay.key,
                                      start: scrubValue,
                                    });
                                  }}
                                  onPointerUp={(event) => {
                                    event.stopPropagation();
                                    finishSelectedOverlayTimeDraw(overlay.key, scrubValue);
                                  }}
                                  onPointerCancel={(event) => {
                                    event.stopPropagation();
                                    setSelectedOverlayTimeDrag(null);
                                    finishSelectedOverlayScrub();
                                  }}
                                  onBlur={() => {
                                    setSelectedOverlayTimeDrag(null);
                                    finishSelectedOverlayScrub();
                                  }}
                                  onChange={(event) =>
                                    scrubSelectedOverlayTo(
                                      overlay.key,
                                      Number(event.target.value),
                                      scrubMin,
                                      scrubMax,
                                    )
                                  }
                                  className="mb-1 h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-800 accent-cyan-300"
                                  aria-label="Selected indication timeline"
                                />
                                <div className="mb-1 flex items-center gap-1 text-[10px] text-slate-400">
                                  <label className="flex items-center gap-1 whitespace-nowrap">
                                    <span className="text-slate-500">+s</span>
                                    <input
                                      type="number"
                                      min={1}
                                      step={1}
                                      value={continuationSeconds}
                                      onChange={(event) => {
                                        const nextValue = Math.max(
                                          1,
                                          Number(event.target.value || 30),
                                        );
                                        setSelectedOverlayContinuationSeconds((current) => ({
                                          ...current,
                                          [overlay.key]: nextValue,
                                        }));
                                      }}
                                      onClick={(event) => event.stopPropagation()}
                                      className="w-12 rounded border border-slate-700 bg-black/70 px-1 py-0.5 text-[10px] text-slate-200"
                                      aria-label="Continuation seconds"
                                    />
                                  </label>
                                  <button
                                    type="button"
                                    title="Add workspace seconds before and after this indication"
                                    aria-label="Extend indication timeline workspace"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      setSelectedOverlayTimelinePadding((current) => {
                                        const existing = current[overlay.key] || {
                                          before: 0,
                                          after: 0,
                                        };
                                        return {
                                          ...current,
                                          [overlay.key]: {
                                            before: existing.before + continuationSeconds,
                                            after: existing.after + continuationSeconds,
                                          },
                                        };
                                      });
                                      setSelectedOverlayScrub({
                                        overlayKey: overlay.key,
                                        value: clamp(edit.start, scrubMin, scrubMax),
                                        active: false,
                                      });
                                    }}
                                    className="rounded bg-cyan-900/45 px-1 py-0.5 text-cyan-100 hover:bg-cyan-800/65"
                                  >
                                    {stretchActionLabel}
                                  </button>
                                  <button
                                    type="button"
                                    title="Cut indication out at current frame"
                                    aria-label="Cut indication out at current frame"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      cutSelectedIndicationOut(overlay.key, scrubValue);
                                    }}
                                    className="rounded bg-amber-900/45 px-1 py-0.5 text-amber-100 hover:bg-amber-800/65"
                                  >
                                    Cut out
                                  </button>
                                  <button
                                    type="button"
                                    title="Step back 100 ms"
                                    aria-label="Step selected indication back 100 milliseconds"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      scrubAndExtendSelectedOverlay(
                                        overlay.key,
                                        scrubValue - 0.1,
                                        scrubMin,
                                        scrubMax,
                                        edit,
                                        overdraftActive,
                                      );
                                      finishSelectedOverlayScrub();
                                    }}
                                    className="rounded border border-slate-700 px-1 py-0.5 hover:bg-slate-800"
                                  >
                                    -100ms
                                  </button>
                                  <button
                                    type="button"
                                    title="Step forward 100 ms"
                                    aria-label="Step selected indication forward 100 milliseconds"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      scrubAndExtendSelectedOverlay(
                                        overlay.key,
                                        scrubValue + 0.1,
                                        scrubMin,
                                        scrubMax,
                                        edit,
                                        overdraftActive,
                                      );
                                      finishSelectedOverlayScrub();
                                    }}
                                    className="rounded border border-slate-700 px-1 py-0.5 hover:bg-slate-800"
                                  >
                                    +100ms
                                  </button>
                                  <label className="ml-auto flex items-center gap-1 whitespace-nowrap">
                                    <input
                                      type="checkbox"
                                      checked={overdraftActive}
                                      onChange={(event) => {
                                        event.stopPropagation();
                                        setSelectedOverlayOverdrafts((current) => ({
                                          ...current,
                                          [overlay.key]: event.target.checked,
                                        }));
                                      }}
                                      onClick={(event) => event.stopPropagation()}
                                      className="h-3 w-3 accent-cyan-300"
                                    />
                                    Overdraft
                                  </label>
                                </div>
                                <div
                                  data-vaa1-bbox-roi-evidence-hub="true"
                                  className="mb-1 rounded border border-cyan-950/70 bg-black/25 p-1.5"
                                >
                                  <div className="mb-1 flex items-center justify-between gap-2">
                                    <div className="text-[9px] uppercase tracking-[0.16em] text-cyan-200">
                                      BBox/ROI Evidence Hub
                                    </div>
                                    <div className="text-[9px] text-slate-500">
                                      anchor, not detector truth
                                    </div>
                                  </div>
                                  <div className="grid grid-cols-2 gap-1">
                                    {BBOX_ROI_EVIDENCE_HUB_SECTIONS.map((section) => (
                                      <button
                                        key={section.id}
                                        type="button"
                                        data-vaa1-bbox-roi-hub-section={section.id}
                                        title={section.items.join(", ")}
                                        onClick={(event) => {
                                          event.stopPropagation();
                                          if (section.id === "traceback_authority") {
                                            openTracebackForOverlay(overlay, edit);
                                            return;
                                          }
                                          if (section.id === "narrative_agent") {
                                            updateSelectedIndicationEdit(overlay.key, {
                                              category: "Identification",
                                              identityAffirmation: edit.identityAffirmation || edit.label,
                                            });
                                          } else if (section.id === "relations") {
                                            updateSelectedIndicationEdit(overlay.key, {
                                              category: "Interaction",
                                              label:
                                                edit.category === "Interaction"
                                                  ? edit.label
                                                  : "Interaction",
                                            });
                                          } else if (section.id === "genre_dramaturgy") {
                                            updateSelectedIndicationEdit(overlay.key, {
                                              category: "Genre",
                                            });
                                          } else if (section.id === "time_continuity") {
                                            updateSelectedIndicationEdit(overlay.key, {
                                              category: "Movement",
                                            });
                                          } else if (section.id === "evidence") {
                                            updateSelectedIndicationEdit(overlay.key, {
                                              category: getDefaultCategoryForOverlay(overlay),
                                            });
                                          }
                                        }}
                                        className={`rounded border px-1.5 py-1 text-left hover:bg-cyan-950/30 ${
                                          (section.id === "narrative_agent" &&
                                            edit.category === "Identification") ||
                                          (section.id === "relations" &&
                                            edit.category === "Interaction") ||
                                          (section.id === "genre_dramaturgy" &&
                                            edit.category === "Genre") ||
                                          (section.id === "time_continuity" &&
                                            edit.category === "Movement")
                                            ? "border-cyan-600 bg-cyan-950/35 text-cyan-50"
                                            : "border-slate-800 bg-black/20 text-slate-300"
                                        }`}
                                      >
                                        <div className="truncate text-[10px] font-medium">
                                          {section.label}
                                        </div>
                                        <div className="mt-0.5 truncate text-[8px] text-slate-500">
                                          {section.items.slice(0, 3).join(" / ")}
                                        </div>
                                      </button>
                                    ))}
                                  </div>
                                  <div className="mt-1 grid grid-cols-[auto_1fr] items-center gap-1">
                                    <label
                                      htmlFor={`bbox-roi-scope-${overlay.key}`}
                                      className="text-[9px] uppercase tracking-[0.12em] text-slate-500"
                                    >
                                      Apply to
                                    </label>
                                    <select
                                      id={`bbox-roi-scope-${overlay.key}`}
                                      value={edit.applyScope}
                                      onChange={(event) =>
                                        updateSelectedIndicationEdit(overlay.key, {
                                          applyScope: event.target.value as BBoxRoiApplyScope,
                                        })
                                      }
                                      className="min-w-0 rounded border border-slate-700 bg-black/70 px-1 py-0.5 text-[10px] text-slate-200"
                                      aria-label="BBox/ROI annotation scope"
                                    >
                                      {BBOX_ROI_APPLY_SCOPE_OPTIONS.map((option) => (
                                        <option key={option.value} value={option.value}>
                                          {option.label}
                                          {option.dangerous ? " - confirm before propagation" : ""}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="mt-1 flex flex-wrap gap-1">
                                    {BBOX_ROI_QUICK_ANNOTATIONS.map((annotation) => {
                                      const active = edit.quickAnnotations.includes(annotation);
                                      const actionAnnotation =
                                        BBOX_ROI_ACTION_QUICK_ACTIONS.includes(annotation);
                                      return (
                                      <button
                                        key={annotation}
                                        type="button"
                                        data-vaa1-relation-quick-action="true"
                                        data-vaa1-quick-annotation-active={active ? "true" : "false"}
                                        onClick={(event) => {
                                          event.stopPropagation();
                                          const nextQuickAnnotations = active
                                            ? edit.quickAnnotations.filter((item) => item !== annotation)
                                            : [...edit.quickAnnotations, annotation];
                                          updateSelectedIndicationEdit(overlay.key, {
                                            quickAnnotations: nextQuickAnnotations,
                                            note: nextQuickAnnotations.length
                                              ? `Quick annotations: ${nextQuickAnnotations.join(", ")}`
                                              : edit.note,
                                          });
                                        }}
                                        className={`rounded border px-1 py-0.5 text-[9px] hover:border-cyan-700 hover:text-cyan-100 ${
                                          active
                                            ? actionAnnotation
                                              ? "border-amber-500/70 bg-amber-950/45 text-amber-100"
                                              : "border-emerald-500/70 bg-emerald-950/45 text-emerald-100"
                                            : "border-slate-800 bg-slate-950/50 text-slate-300"
                                        }`}
                                      >
                                        {active ? "- " : "+ "}
                                        {annotation}
                                      </button>
                                      );
                                    })}
                                  </div>
                                </div>
                                <div className="mb-1 grid grid-cols-[1fr_1fr_1.35fr] gap-1">
                                  <label className="min-w-0 text-[9px] uppercase tracking-[0.12em] text-slate-500">
                                    In
                                    <input
                                      type="text"
                                      inputMode="decimal"
                                      value={
                                        selectedTimeInputDrafts[startInputKey] ??
                                        formatPreciseTime(edit.start)
                                      }
                                      onChange={(event) => {
                                        setSelectedTimeInputDrafts((current) => ({
                                          ...current,
                                          [startInputKey]: event.target.value,
                                        }));
                                      }}
                                      onBlur={() =>
                                        commitSelectedTimeInput(
                                          startInputKey,
                                          overlay.key,
                                          "start",
                                          edit.start,
                                        )
                                      }
                                      onKeyDown={(event) => {
                                        if (event.key === "Enter") {
                                          event.preventDefault();
                                          commitSelectedTimeInput(
                                            startInputKey,
                                            overlay.key,
                                            "start",
                                            edit.start,
                                          );
                                          event.currentTarget.blur();
                                        } else if (event.key === "Escape") {
                                          setSelectedTimeInputDrafts((current) => {
                                            const next = { ...current };
                                            delete next[startInputKey];
                                            return next;
                                          });
                                          event.currentTarget.blur();
                                        }
                                      }}
                                      className="mt-0.5 w-full min-w-0 rounded border border-slate-700 bg-black/70 px-1 py-0.5 text-[10px] normal-case tracking-normal text-slate-200"
                                      aria-label="Indication start time"
                                    />
                                  </label>
                                  <label className="min-w-0 text-[9px] uppercase tracking-[0.12em] text-slate-500">
                                    Out
                                    <input
                                      type="text"
                                      inputMode="decimal"
                                      value={
                                        selectedTimeInputDrafts[endInputKey] ??
                                        formatPreciseTime(edit.end)
                                      }
                                      onChange={(event) => {
                                        setSelectedTimeInputDrafts((current) => ({
                                          ...current,
                                          [endInputKey]: event.target.value,
                                        }));
                                      }}
                                      onBlur={() =>
                                        commitSelectedTimeInput(
                                          endInputKey,
                                          overlay.key,
                                          "end",
                                          edit.end,
                                        )
                                      }
                                      onKeyDown={(event) => {
                                        if (event.key === "Enter") {
                                          event.preventDefault();
                                          commitSelectedTimeInput(
                                            endInputKey,
                                            overlay.key,
                                            "end",
                                            edit.end,
                                          );
                                          event.currentTarget.blur();
                                        } else if (event.key === "Escape") {
                                          setSelectedTimeInputDrafts((current) => {
                                            const next = { ...current };
                                            delete next[endInputKey];
                                            return next;
                                          });
                                          event.currentTarget.blur();
                                        }
                                      }}
                                      className="mt-0.5 w-full min-w-0 rounded border border-slate-700 bg-black/70 px-1 py-0.5 text-[10px] normal-case tracking-normal text-slate-200"
                                      aria-label="Indication end time"
                                    />
                                  </label>
                                  <select
                                    value={edit.category}
                                    onChange={(event) =>
                                      updateSelectedIndicationEdit(overlay.key, {
                                        category: event.target.value as ManualVisualAnnotation["category"],
                                      })
                                    }
                                    className="min-w-0 rounded border border-slate-700 bg-black/70 px-1 py-0.5 text-[10px] text-slate-200"
                                    aria-label="Indication category"
                                  >
                                    {NATIVE_ANNOTATION_CATEGORIES.map((category) => (
                                      <option key={category} value={category}>
                                        {manualCategoryDisplayLabel(category)}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="mb-1 flex flex-col gap-1">
                                <div className="flex flex-col gap-1">
                                  {selectedEditUsesNarrativeAgentPicker && (
                                    <select
                                      value={
                                        edit.label.toLowerCase() === "bystander"
                                          ? "by-stander"
                                          : NARRATIVE_AGENT_QUICK_CHOICES.includes(edit.label.toLowerCase())
                                          ? edit.label.toLowerCase()
                                          : knownCharacters.includes(edit.label)
                                          ? edit.label
                                          : "open tag"
                                      }
                                      onChange={(event) => {
                                        const val = event.target.value;
                                        if (val !== "open tag") {
                                          const isKnownCharacter = knownCharacters.includes(val);
                                          const isQuickAgentChoice =
                                            NARRATIVE_AGENT_QUICK_CHOICES.includes(val);
                                          updateSelectedIndicationEdit(overlay.key, {
                                            label: val,
                                            category: "Identification",
                                            identityAffirmation:
                                              isKnownCharacter || isQuickAgentChoice
                                                ? val
                                                : edit.identityAffirmation,
                                          });
                                        }
                                      }}
                                      className="h-7 w-full rounded border border-cyan-700/70 bg-black/85 px-2 py-1 text-[11px] text-cyan-50"
                                      aria-label="Narrative Agent choice"
                                      data-vaa1-bbox-roi-narrative-agent-picker="true"
                                    >
                                      <option value="open tag">open tag</option>
                                      {knownCharacters.length > 0 && (
                                        <optgroup label="Known Narrative Agents">
                                          {knownCharacters.map((char: string) => (
                                            <option key={char} value={char}>
                                              {char}
                                            </option>
                                          ))}
                                        </optgroup>
                                      )}
                                      <optgroup label="Additional choices">
                                        {NARRATIVE_AGENT_QUICK_CHOICES.map((choice) => (
                                          <option key={choice} value={choice}>
                                            {choice}
                                          </option>
                                        ))}
                                      </optgroup>
                                    </select>
                                  )}
                                  <div className="grid grid-cols-[1fr_auto_auto] gap-1">
                                  <input
                                    type="text"
                                    value={edit.label}
                                    onChange={(event) =>
                                      updateSelectedIndicationEdit(overlay.key, {
                                        label: event.target.value,
                                        identityAffirmation:
                                          edit.category === "Identification"
                                            ? event.target.value
                                            : edit.identityAffirmation,
                                      })
                                    }
                                    onPointerDown={(event) => event.stopPropagation()}
                                    onClick={(event) => event.stopPropagation()}
                                    onKeyDown={(event) => {
                                      event.stopPropagation();
                                      if (event.key === "Enter") {
                                        event.preventDefault();
                                        const nextEdit = resolveEditWithTimeInputDrafts(
                                          overlay.key,
                                          edit,
                                        );
                                        clearSelectedTimeInputDraftsForOverlay(overlay.key);
                                        void saveSelectedIndication(overlay, {
                                          ...nextEdit,
                                          label: event.currentTarget.value,
                                          identityAffirmation:
                                            edit.category === "Identification"
                                              ? event.currentTarget.value
                                              : edit.identityAffirmation,
                                        });
                                      }
                                    }}
                                    className="h-7 min-w-0 rounded border border-slate-700 bg-black/85 px-2 py-1 text-[11px] text-slate-100"
                                    placeholder={
                                      selectedEditUsesNarrativeAgentPicker
                                        ? "Write new Narrative Agent / open tag"
                                        : "Write object, text, action, or evidence label"
                                    }
                                    aria-label={
                                      selectedEditUsesNarrativeAgentPicker
                                        ? "New Narrative Agent or open tag"
                                        : "New object or evidence label"
                                    }
                                    data-vaa1-bbox-roi-open-evidence-label="true"
                                  />
                                  <button
                                    type="button"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      updateSelectedIndicationEdit(overlay.key, {
                                        start: scrubValue,
                                      });
                                    }}
                                    className="rounded border border-slate-700 px-1 py-0.5 text-[10px] text-slate-300 hover:bg-slate-800"
                                  >
                                    In
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      cutSelectedIndicationOut(overlay.key, scrubValue);
                                    }}
                                    className="rounded bg-amber-900/45 px-1 py-0.5 text-[10px] text-amber-100 hover:bg-amber-800/65"
                                  >
                                    Out
                                  </button>
                                  </div>
                                </div>
                                <SecondOrderLabelAffirmationChips
                                  plan={analysisData?.secondOrderLabelProliferation}
                                  surface="bbox_roi_overlay"
                                  targetLabelFamilies={[
                                    edit.category,
                                    "Identification",
                                    "Expression",
                                    "Interaction",
                                    "Action",
                                    "Role",
                                    "Scene",
                                    "Episode",
                                  ]}
                                  timeSpan={{ start: edit.start, end: edit.end }}
                                  compact
                                  limit={3}
                                />
                                <div className="flex flex-wrap items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      const nextEdit = resolveEditWithTimeInputDrafts(
                                        overlay.key,
                                        edit,
                                      );
                                      clearSelectedTimeInputDraftsForOverlay(overlay.key);
                                      void saveSelectedIndication(overlay, nextEdit);
                                    }}
                                    className="rounded bg-emerald-900/50 px-1.5 py-0.5 text-[10px] text-emerald-100 hover:bg-emerald-800/70"
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    title="Stretch indication to this frame, save this bbox keyframe, and close"
                                    aria-label="Stretch indication to current frame and save"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      const nextEdit = resolveEditWithTimeInputDrafts(
                                        overlay.key,
                                        edit,
                                      );
                                      clearSelectedTimeInputDraftsForOverlay(overlay.key);
                                      void saveSelectedIndicationAtFrame(
                                        overlay,
                                        nextEdit,
                                        workingFrameTime,
                                      );
                                    }}
                                    className="rounded bg-cyan-900/50 px-1.5 py-0.5 text-[10px] text-cyan-100 hover:bg-cyan-800/70"
                                  >
                                    Save here
                                  </button>
                                  {overlay.modality === "object" ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={(event) => {
                                          event.stopPropagation();
                                          void saveObjectBBoxCorrection();
                                        }}
                                        className="rounded bg-slate-800/70 px-1.5 py-0.5 text-[10px] text-slate-200 hover:bg-slate-700/80 hover:text-slate-50"
                                      >
                                        Correct
                                      </button>
                                      <button
                                        type="button"
                                        onClick={(event) => {
                                          event.stopPropagation();
                                          void dropObjectBBoxDetection();
                                        }}
                                        className="rounded bg-rose-900/40 px-1.5 py-0.5 text-[10px] text-rose-200 hover:bg-rose-800/55 hover:text-rose-50"
                                      >
                                        Drop
                                      </button>
                                      <button
                                        type="button"
                                        data-vaa1-bbox-restore-to-analysis="true"
                                        onClick={(event) => {
                                          event.stopPropagation();
                                          void restoreEvidenceToAnalysis({
                                            videoId,
                                            sourcePanel: "BBox/ROI",
                                            sourceItem: {
                                              ...(overlay.sourceItem || {}),
                                              label: overlay.label,
                                              normalizedBox: getOverlayNormalizedBox(overlay),
                                            },
                                            source_refs: {
                                              video_time: workingFrameTime,
                                              time_range: {
                                                start: edit.start,
                                                end: edit.end,
                                              },
                                              bbox_id: String(
                                                overlay.sourceItem?.trackId ??
                                                  overlay.sourceItem?.track_id ??
                                                  overlay.key,
                                              ),
                                            },
                                            claim_label: overlay.label,
                                            claim_type: overlay.modality,
                                          });
                                        }}
                                        className="rounded bg-emerald-900/40 px-1.5 py-0.5 text-[10px] text-emerald-100 hover:bg-emerald-800/60 hover:text-emerald-50"
                                      >
                                        Restore
                                      </button>
                                    </>
                                  ) : overlay.modality === "manual" ? (
                                    <button
                                      type="button"
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        void removeNativeVisualAnnotation();
                                      }}
                                      className="rounded bg-rose-900/40 px-1.5 py-0.5 text-[10px] text-rose-200 hover:bg-rose-800/55 hover:text-rose-50"
                                    >
                                      Delete
                                    </button>
                                  ) : null}
                                  <button
                                    type="button"
                                    data-vaa1-traceback-button="true"
                                    title="Open calm traceback source-chain drawer"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      openTracebackForOverlay(overlay, edit);
                                    }}
                                    className="rounded border border-cyan-800/70 bg-black/40 px-1.5 py-0.5 text-[10px] text-cyan-100 hover:bg-cyan-950"
                                  >
                                    Traceback
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      seedForensicRoiFromOverlay(overlay, edit);
                                    }}
                                    className="rounded bg-cyan-900/50 px-1.5 py-0.5 text-[10px] text-cyan-100 hover:bg-cyan-800/70"
                                  >
                                    Use ROI
                                  </button>
                                  <button
                                    type="button"
                                    title="Prepare a governed candidate search from this evidence item"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      updateSelectedOverlayProliferation(overlay.key, {
                                        open: !proliferationLauncher.open,
                                      });
                                    }}
                                    className="rounded border border-cyan-800/70 bg-cyan-950/30 px-1.5 py-0.5 text-[10px] text-cyan-100 hover:bg-cyan-900/45"
                                  >
                                    Proliferate
                                  </button>
                                  <button
                                    type="button"
                                    title="Run open-topology scanner/matcher refresh from this BBox evidence"
                                    data-vaa1-bbox-run-matcher-refresh="true"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      runMatcherRefreshFromOverlay(overlay, edit);
                                    }}
                                    className="rounded border border-violet-700/70 bg-violet-950/35 px-1.5 py-0.5 text-[10px] text-violet-100 hover:bg-violet-900/55"
                                  >
                                    Matcher
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      closeSelectedOverlayEditor(overlay.key);
                                    }}
                                    className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-400 hover:bg-slate-800/40 hover:text-slate-200"
                                  >
                                    Cancel
                                  </button>
                                </div>
                                </div>
                                {proliferationLauncher.open ? (
                                  <div className="mt-1 rounded border border-cyan-900/60 bg-cyan-950/20 p-1.5">
                                    <div className="mb-1 text-[9px] text-cyan-100/80">
                                      Proliferate from this evidence. Results stay as quiet
                                      candidates until supported or corrected.
                                    </div>
                                    <div className="grid grid-cols-2 gap-1">
                                      <select
                                        value={proliferationLauncher.scope}
                                        onChange={(event) =>
                                          updateSelectedOverlayProliferation(overlay.key, {
                                            scope: event.target.value as ProliferationScope,
                                            message: undefined,
                                            requestProgress: 0,
                                            matchingProgress: 0,
                                            candidateCount: 0,
                                            candidates: [],
                                            error: undefined,
                                          })
                                        }
                                        className="min-w-0 rounded border border-slate-700 bg-black/70 px-1 py-0.5 text-[10px] text-slate-200"
                                        aria-label="Proliferation scope"
                                      >
                                        {PROLIFERATION_SCOPE_OPTIONS.map((option) => (
                                          <option key={option.value} value={option.value}>
                                            {option.label}
                                          </option>
                                        ))}
                                      </select>
                                      <select
                                        value={proliferationLauncher.target}
                                        onChange={(event) =>
                                          updateSelectedOverlayProliferation(overlay.key, {
                                            target: event.target.value as ProliferationTarget,
                                            message: undefined,
                                            requestProgress: 0,
                                            matchingProgress: 0,
                                            candidateCount: 0,
                                            candidates: [],
                                            error: undefined,
                                          })
                                        }
                                        className="min-w-0 rounded border border-slate-700 bg-black/70 px-1 py-0.5 text-[10px] text-slate-200"
                                        aria-label="Proliferation target"
                                      >
                                        {PROLIFERATION_TARGET_OPTIONS.map((option) => (
                                          <option key={option.value} value={option.value}>
                                            {option.label}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                    <div className="mt-1 flex flex-wrap items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={(event) => {
                                          event.stopPropagation();
                                          prepareProliferationFromOverlay(
                                            overlay,
                                            edit,
                                            proliferationLauncher,
                                            overlaySourceLabel || compactOverlayLabel,
                                          );
                                        }}
                                        className="rounded bg-cyan-900/50 px-1.5 py-0.5 text-[10px] text-cyan-100 hover:bg-cyan-800/70"
                                      >
                                        Prepare candidates
                                      </button>
                                      {proliferationLauncher.message ? (
                                        <span
                                          className={`text-[9px] ${
                                            proliferationLauncher.error
                                              ? "text-amber-200/90"
                                              : "text-cyan-200/80"
                                          }`}
                                        >
                                          {proliferationLauncher.message}
                                        </span>
                                      ) : null}
                                    </div>
                                    {proliferationLauncher.message ? (
                                      <div className="mt-1 space-y-1 text-[9px] text-cyan-100/80">
                                        <div>
                                          <div className="mb-0.5 flex items-center justify-between gap-2">
                                            <span>Request preparation</span>
                                            <span>{proliferationLauncher.requestProgress ?? 0}%</span>
                                          </div>
                                          <div className="h-1.5 overflow-hidden rounded bg-slate-800">
                                            <div
                                              className="h-full rounded bg-cyan-400"
                                              style={{
                                                width: `${clamp(
                                                  proliferationLauncher.requestProgress ?? 0,
                                                  0,
                                                  100,
                                                )}%`,
                                              }}
                                            />
                                          </div>
                                        </div>
                                        <div>
                                          <div className="mb-0.5 flex items-center justify-between gap-2">
                                            <span>Candidate matching</span>
                                            <span>{proliferationLauncher.matchingProgress ?? 0}%</span>
                                          </div>
                                          <div className="h-1.5 overflow-hidden rounded bg-slate-800">
                                            <div
                                              className="h-full rounded bg-amber-400/80"
                                              style={{
                                                width: `${clamp(
                                                  proliferationLauncher.matchingProgress ?? 0,
                                                  0,
                                                  100,
                                                )}%`,
                                              }}
                                            />
                                          </div>
                                          {proliferationLauncher.matchingProgress === 0 ? (
                                            <div className="mt-0.5 text-slate-500">
                                              Matching has not returned candidates yet.
                                            </div>
                                          ) : null}
                                        </div>
                                        {proliferationLauncher.candidates?.length ? (
                                          <div className="max-h-40 space-y-1 overflow-y-auto rounded border border-cyan-900/50 bg-black/35 p-1.5">
                                            <div className="flex items-center justify-between gap-2 text-[9px] uppercase text-cyan-100/70">
                                              <span>Closest similar profiles</span>
                                              <span>{proliferationLauncher.candidateCount || 0}</span>
                                            </div>
                                            {orderVisibleProliferationCandidates(proliferationLauncher.candidates).slice(0, 8).map((candidate) => (
                                              <div
                                                key={candidate.candidate_id}
                                                className="rounded border border-slate-800 bg-slate-950/70 p-1 text-slate-300"
                                              >
                                                <div className="flex items-start justify-between gap-2">
                                                  <span className="min-w-0 truncate font-medium text-slate-100">
                                                    {candidate.label || candidate.evidence_id || "Candidate"}
                                                  </span>
                                                  <span className="shrink-0 rounded bg-cyan-950 px-1 text-cyan-100">
                                                    {Math.round(candidateProbability(candidate) * 100)}%
                                                  </span>
                                                </div>
                                                <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[8px] text-slate-400">
                                                  <span className="rounded bg-cyan-950/80 px-1 text-cyan-100/85">
                                                    closest match
                                                  </span>
                                                  {isKnownVerifiedProliferationCandidate(candidate) ? (
                                                    <span className="rounded bg-emerald-950/70 px-1 text-emerald-100/85">
                                                      {candidateVerificationLabel(candidate)}
                                                    </span>
                                                  ) : (
                                                    <span className="rounded bg-amber-950/70 px-1 text-amber-100/85">
                                                      {candidateVerificationLabel(candidate)}
                                                    </span>
                                                  )}
                                                  <span className="rounded bg-slate-900 px-1">
                                                    {formatCandidateSource(candidate.source_panel)}
                                                  </span>
                                                  {candidate.category ? (
                                                    <span className="rounded bg-slate-900 px-1">
                                                      {candidate.category}
                                                    </span>
                                                  ) : null}
                                                  <span className="rounded bg-slate-900 px-1">
                                                    {formatCandidateTime(candidate)}
                                                  </span>
                                                  <span className="rounded bg-amber-950/70 px-1 text-amber-100/80">
                                                    {candidate.review_state || "candidate"}
                                                  </span>
                                                  {candidate.decision_required ? (
                                                    <span className="rounded bg-cyan-950/80 px-1 text-cyan-100/85">
                                                      confirm / cancel
                                                    </span>
                                                  ) : null}
                                                  {candidate.proliferation_allowed ? (
                                                    <span className="rounded bg-emerald-950/70 px-1 text-emerald-100/85">
                                                      can proliferate
                                                    </span>
                                                  ) : null}
                                                  {candidateHasSourceBBox(candidate) ? (
                                                    <span className="rounded bg-violet-950/70 px-1 text-violet-100/85">
                                                      BBox linked
                                                    </span>
                                                  ) : null}
                                                </div>
                                                {candidate.closest_match?.components ? (
                                                  <div className="mt-0.5 grid grid-cols-3 gap-0.5 text-[8px] text-slate-500">
                                                    {[
                                                      ["time", candidate.closest_match.components.time_proximity],
                                                      ["space", candidate.closest_match.components.spatial_consistency],
                                                      ["scene", candidate.closest_match.components.cross_scene_continuity],
                                                    ].map(([label, value]) => (
                                                      <span key={String(label)} className="truncate">
                                                        {label}:{" "}
                                                        {typeof value === "number"
                                                          ? `${Math.round(value * 100)}%`
                                                          : "open"}
                                                      </span>
                                                    ))}
                                                  </div>
                                                ) : null}
                                                {candidateSourceStart(candidate) !== null ? (
                                                  <div className="mt-1 flex flex-wrap items-center gap-1">
                                                    <button
                                                      type="button"
                                                      title="Jump the video to this candidate's source evidence"
                                                      onClick={(event) => {
                                                        event.stopPropagation();
                                                        const sourceTime = candidateSourceStart(candidate);
                                                        if (sourceTime !== null) {
                                                          jumpToTime(sourceTime);
                                                        }
                                                      }}
                                                      className="rounded border border-cyan-800/70 bg-black/40 px-1.5 py-0.5 text-[9px] text-cyan-100 hover:bg-cyan-950"
                                                    >
                                                      Open source
                                                    </button>
                                                    <span className="text-[8px] text-slate-500">
                                                      {formatCandidateTime(candidate)}
                                                    </span>
                                                  </div>
                                                ) : null}
                                                {candidate.decision_required ? (
                                                  <div className="mt-1 flex flex-wrap items-center gap-1">
                                                    <button
                                                      type="button"
                                                      onClick={(event) => {
                                                        event.stopPropagation();
                                                        void recordProliferationCandidateDecision(
                                                          candidate,
                                                          "confirmed",
                                                        );
                                                      }}
                                                      className="rounded bg-emerald-900/60 px-1.5 py-0.5 text-[9px] text-emerald-100 hover:bg-emerald-800/80"
                                                    >
                                                      Confirm
                                                    </button>
                                                    <button
                                                      type="button"
                                                      onClick={(event) => {
                                                        event.stopPropagation();
                                                        void recordProliferationCandidateDecision(
                                                          candidate,
                                                          "canceled",
                                                        );
                                                      }}
                                                      className="rounded bg-rose-950/70 px-1.5 py-0.5 text-[9px] text-rose-100 hover:bg-rose-900/80"
                                                    >
                                                      Cancel
                                                    </button>
                                                    <button
                                                      type="button"
                                                      onClick={(event) => {
                                                        event.stopPropagation();
                                                        void recordProliferationCandidateDecision(
                                                          candidate,
                                                          "deferred",
                                                        );
                                                      }}
                                                      className="rounded bg-slate-900 px-1.5 py-0.5 text-[9px] text-slate-300 hover:bg-slate-800"
                                                    >
                                                      Defer
                                                    </button>
                                                  </div>
                                                ) : null}
                                              </div>
                                            ))}
                                            {(proliferationLauncher.candidateCount || 0) > 8 ? (
                                              <div className="text-slate-500">
                                                +{(proliferationLauncher.candidateCount || 0) - 8} more
                                                candidate
                                                {(proliferationLauncher.candidateCount || 0) - 8 === 1
                                                  ? ""
                                                  : "s"}
                                              </div>
                                            ) : null}
                                          </div>
                                        ) : null}
                                        {proliferationLauncher.error ? (
                                          <div className="line-clamp-2 text-amber-200/80">
                                            {proliferationLauncher.error}
                                          </div>
                                        ) : null}
                                      </div>
                                    ) : null}
                                  </div>
                                ) : null}
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {renderedVideoRect &&
                  (nativeAnnotationMode || forensicRoiMode || visibleLockedForensicRoiBox) && (
                  <div
                    ref={nativeOverlayRef}
                    className={`absolute ${nativeAnnotationMode || forensicRoiMode ? "z-30" : "z-10"} cursor-crosshair`}
                    style={{
                      left: renderedVideoRect.x,
                      top: renderedVideoRect.y,
                      width: renderedVideoRect.width,
                      height: renderedVideoRect.height,
                      pointerEvents:
                        nativeAnnotationMode || forensicRoiMode
                          ? "auto"
                          : "none",
                    }}
                    onClick={(event) => {
                      if (nativeAnnotationMode || forensicRoiMode || !visibleLockedForensicRoiBox) {
                        return;
                      }
                      event.preventDefault();
                      event.stopPropagation();
                      openPanel("ToolsPanel", { videoId, workspace: "forensic" });
                      eventBus.emit("toolsWorkspaceOpen", { workspace: "forensic", videoId });
                    }}
                    onPointerDown={handleNativeAnnotationPointerDown}
                    onPointerMove={handleNativeAnnotationPointerMove}
                    onPointerUp={handleNativeAnnotationPointerUp}
                    onPointerLeave={handleNativeAnnotationPointerUp}
                    onWheel={handleForensicRoiWheel}
                    onContextMenu={handleForensicRoiContextMenu}
                  >
                    {forensicRoiMode && (
                      <div className="pointer-events-none absolute left-2 top-2 rounded border border-cyan-300/40 bg-black/70 px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-cyan-100">
                        Forensic ROI armed / {forensicRoiIntent} / drag box or draw new
                      </div>
                    )}
                    {(draftBox || visibleLockedForensicRoiBox) && (
                      <div
                        className={`absolute border-2 ${
                          forensicRoiMode
                            ? "border-cyan-300/90 bg-cyan-300/10"
                            : "border-amber-300/90 bg-amber-300/10"
                        }`}
                        style={{
                          left: `${((draftBox || visibleLockedForensicRoiBox)?.x ?? 0) * 100}%`,
                          top: `${((draftBox || visibleLockedForensicRoiBox)?.y ?? 0) * 100}%`,
                          width: `${((draftBox || visibleLockedForensicRoiBox)?.w ?? 0) * 100}%`,
                          height: `${((draftBox || visibleLockedForensicRoiBox)?.h ?? 0) * 100}%`,
                        }}
                      />
                    )}
                    {forensicRoiMenu && (
                      <div
                        className="absolute z-20 min-w-36 rounded border border-cyan-300/20 bg-[#101214] p-1 text-[11px] text-slate-200 shadow-xl"
                        style={{
                          left: forensicRoiMenu.x,
                          top: forensicRoiMenu.y,
                        }}
                        onPointerDown={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                        }}
                        onPointerMove={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                        }}
                        onPointerUp={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                        }}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                        }}
                        onContextMenu={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                        }}
                      >
                        {FORENSIC_ROI_INTENT_OPTIONS.map((option) => (
                          <button
                            key={option.value}
                            type="button"
                            className={`block w-full rounded px-2 py-1 text-left hover:bg-cyan-300/10 ${
                              option.value === forensicRoiIntent
                                ? "text-cyan-100"
                                : "text-slate-300"
                            }`}
                            onPointerDown={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              chooseForensicRoiIntent(option.value);
                            }}
                          >
                            {option.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : videoUrl && showCompareInPanel && compareSource ? (
              <>
                <div className="flex min-h-0 flex-col rounded-lg border border-slate-800 bg-black">
                  <div className="border-b border-slate-800 px-3 py-2">
                    <div className="text-[10px] uppercase tracking-[0.14em] text-[var(--ui-passive-text)]">
                      Current source
                    </div>
                    <div
                      className="mt-1 truncate text-[11px] text-[var(--ui-passive-text)]"
                      title={formatCompareSourceLabel(metadata?.name, displayName)}
                    >
                      {formatCompareSourceLabel(metadata?.name, displayName)}
                    </div>
                  </div>
                  <div className="flex min-h-0 flex-1 items-center justify-center">
                    <video
                      key={videoUrl}
                      ref={videoRef}
                      src={videoUrl}
                      preload="auto"
                      controls={false}
                      className="h-full w-full object-contain"
                      onLoadedMetadata={() => {
                    if (!isCurrentSourceClockNavigation(mediaClockTicket) || loadedVideoIdRef.current !== videoId) return;
                        if (!videoRef.current) {
                          return;
                        }
                        setDuration(videoRef.current.duration || 0);
                        const requestedTime = pendingSourceTimeRef.current;
                        const pendingTime = Number.isFinite(requestedTime)
                          ? Math.max(0, Math.min(requestedTime, videoRef.current.duration || requestedTime))
                          : 0;
                        if (Math.abs(videoRef.current.currentTime - pendingTime) > 0.01) {
                          videoRef.current.currentTime = pendingTime;
                        }
                        setCurrentTime(pendingTime);
                      }}
                      onTimeUpdate={() => {
                    if (!isCurrentSourceClockNavigation(mediaClockTicket) || loadedVideoIdRef.current !== videoId) return;
                        if (!videoRef.current) {
                          return;
                        }
                        const nextTime = videoRef.current.currentTime;
                        setCurrentTime(startupClockPinnedRef.current ? 0 : nextTime);
                        if (!startupClockPinnedRef.current && Math.abs(nextTime - lastBroadcastTimeRef.current) >= 0.25) {
                          lastBroadcastTimeRef.current = nextTime;
                          publishSourceTime(videoId, nextTime, mediaClockTicket);
                        }
                      }}
                      onSeeked={() => {
                    if (!isCurrentSourceClockNavigation(mediaClockTicket) || loadedVideoIdRef.current !== videoId) return;
                        if (!videoRef.current) {
                          return;
                        }
                        const nextTime = videoRef.current.currentTime;
                        if (startupClockPinnedRef.current) {
                          setCurrentTime(0);
                          return;
                        }
                        if (bboxNavigationPauseLockRef.current) {
                          videoRef.current.pause();
                          compareVideoRef.current?.pause();
                        }
                        setCurrentTime(nextTime);
                        lastBroadcastTimeRef.current = nextTime;
                        publishSourceTime(videoId, nextTime, mediaClockTicket);
                        syncCompareSide("main");
                      }}
                      onPlay={() => {
                        if (bboxNavigationPauseLockRef.current) {
                          videoRef.current?.pause();
                          compareVideoRef.current?.pause();
                          setPrimaryPlaying(false);
                          return;
                        }
                        startupClockPinnedRef.current = false;
                        setPrimaryPlaying(true);
                        if (
                          linkedComparePlayback &&
                          compareVideoRef.current &&
                          !compareSyncLockRef.current
                        ) {
                          void compareVideoRef.current.play().catch(() => {});
                        }
                      }}
                      onPause={() => {
                        setPrimaryPlaying(false);
                        if (
                          linkedComparePlayback &&
                          compareVideoRef.current &&
                          !compareSyncLockRef.current &&
                          !videoRef.current?.ended
                        ) {
                          compareVideoRef.current.pause();
                        }
                      }}
                      onEnded={() => {
                        setPrimaryPlaying(false);
                      }}
                    />
                  </div>
                </div>
                <div className="flex min-h-0 flex-col rounded-lg border border-slate-800 bg-black">
                  <div className="border-b border-slate-800 px-3 py-2">
                    <div className="text-[10px] uppercase tracking-[0.14em] text-[var(--ui-passive-text)]">
                      Compare source
                    </div>
                    <div
                      className="mt-1 truncate text-[11px] text-[var(--ui-passive-text)]"
                      title={formatCompareSourceLabel(compareSource.name, "Compare source")}
                    >
                      {formatCompareSourceLabel(compareSource.name, "Compare source")}
                    </div>
                  </div>
                  <div className="flex min-h-0 flex-1 items-center justify-center">
                    {compareSource.videoUrl ? (
                      <video
                        key={compareSource.videoUrl}
                        ref={compareVideoRef}
                        src={compareSource.videoUrl}
                        preload="auto"
                        controls={false}
                        className="h-full w-full object-contain"
                        onLoadedMetadata={() => {
                    if (!isCurrentSourceClockNavigation(mediaClockTicket) || loadedVideoIdRef.current !== videoId) return;
                          if (!compareVideoRef.current) {
                            return;
                          }
                          compareVideoRef.current.currentTime = compareSource.time;
                        }}
                        onSeeked={() => syncCompareSide("compare")}
                        onPlay={() => {
                          if (bboxNavigationPauseLockRef.current) {
                            videoRef.current?.pause();
                            compareVideoRef.current?.pause();
                            return;
                          }
                          if (
                            linkedComparePlayback &&
                            videoRef.current &&
                            !compareSyncLockRef.current
                          ) {
                            void videoRef.current.play().catch(() => {});
                          }
                        }}
                        onPause={() => {
                          if (
                            linkedComparePlayback &&
                            videoRef.current &&
                            !compareSyncLockRef.current &&
                            !compareVideoRef.current?.ended
                          ) {
                            videoRef.current.pause();
                          }
                        }}
                      />
                    ) : (
                      <div className="p-4 text-center text-sm text-[var(--ui-passive-text)]">
                        Compare preview unavailable.
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : isLoading ? (
              <div className="p-4 text-center text-slate-400">
                <div className="text-sm">Preparing video panel...</div>
              </div>
            ) : blobMissing ? (
              <div className="p-4 text-center text-slate-400">
                <div className="mb-2 text-lg">Video Not Available</div>
                <div className="text-sm">The video could not be loaded.</div>
                {metadata?.sourceVideoExists === false &&
                  metadata?.sourceVideoPath && (
                    <div className="mt-2 text-xs text-amber-300">
                      Restore the video to the saved path if you want playback with
                      this analysis.
                    </div>
                  )}
                <div className="mt-4">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={handleLocateMedia}
                    disabled={!videoId}
                  >
                    Locate Media...
                  </Button>
                </div>
                <div className="mt-2 text-xs text-[var(--ui-passive-text)]">
                  Choose the original video file from your computer to use it with
                  this analysis in the current browser.
                </div>
              </div>
            ) : (
              <div className="p-4 text-center text-slate-400">
                <div className="mb-2 text-lg">No Video Selected</div>
                <div className="text-sm">Select a video from the Project Panel</div>
              </div>
            )}
          </div>

          <div className="shrink-0 rounded-lg border border-slate-800 bg-[#141414] px-3 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 text-[11px] text-[var(--ui-passive-text)]">
                <span>
                  {formatPreciseTime(currentTime)} / {formatPreciseTime(duration)}
                </span>
                {sourceCueBits.length > 0 && (
                  <span>{sourceCueBits.join(" • ")}</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {[
                  {
                    key: "objects" as const,
                    label: `Objects ${groupedDetectedObjects.length}`,
                  },
                  {
                    key: "ocr" as const,
                    label: `OCR ${ocrResults.length}`,
                  },
                  {
                    key: "expressions" as const,
                    label: `Expressions ${expressionResults.length}`,
                  },
                  {
                    key: "manual" as const,
                    label: `Native ${analysisData?.annotationCorrections?.manual_visual_annotations?.length || 0}`,
                  },
                ].map((toggle) => (
                  <button
                    key={toggle.key}
                    type="button"
                    className={`rounded border px-2 py-1 text-[10px] transition ${
                      overlayToggles[toggle.key]
                        ? "border-slate-600 bg-slate-800/80 text-slate-200"
                        : "border-slate-800 text-[var(--ui-passive-text)] hover:bg-slate-800/40 hover:text-slate-300"
                    }`}
                    onClick={() =>
                      setOverlayToggles((previous) => ({
                        ...previous,
                        [toggle.key]: !previous[toggle.key],
                      }))
                    }
                  >
                    {toggle.label}
                  </button>
                ))}
                {[
                  { family: "human_pose", label: "Pose" },
                  { family: "body_movement", label: "Movement" },
                  { family: "line_of_sight", label: "Sight" },
                  { family: "lip_activity", label: "Lips" },
                ].map(({ family, label }) => {
                  const records = (behavioralForensicProfile?.families?.[family] || []).filter(record => record.spatially_renderable !== false);
                  const active = behavioralForensicFocus?.record.family === family;
                  return (
                    <button
                      key={family}
                      type="button"
                      disabled={records.length === 0}
                      aria-pressed={active}
                      title={records.length ? `Show the nearest source-linked ${label.toLowerCase()} measurement` : `${label} has not been measured for this analysis`}
                      className={`rounded border px-2 py-1 text-[10px] transition ${
                        active
                          ? "border-cyan-400/70 bg-cyan-400/15 text-cyan-100"
                          : records.length
                            ? "border-slate-700 text-slate-300 hover:border-cyan-500/60 hover:text-cyan-100"
                            : "cursor-not-allowed border-slate-900 text-slate-600"
                      }`}
                      onClick={() => {
                        if (active) { setBehavioralForensicFocus(null); return; }
                        const nearest = records.reduce((best, row) => {
                          const distance = Math.abs(row.source_interval.start - currentTime);
                          const bestDistance = Math.abs(best.source_interval.start - currentTime);
                          return distance < bestDistance ? row : best;
                        });
                        setBehavioralForensicFocus({ videoId, record: nearest });
                        publishSourceTime(videoId, nearest.source_interval.start);
                      }}
                    >
                      {label} {records.length}
                    </button>
                  );
                })}
                <button
                  type="button"
                  className={`rounded border px-2 py-1 text-[10px] transition ${
                    nativeAnnotationMode
                      ? "border-amber-400/70 bg-amber-400/15 text-amber-100"
                      : "border-slate-800 text-[var(--ui-passive-text)] hover:bg-slate-800/40 hover:text-slate-300"
                  }`}
                  onClick={() => {
                    if (nativeAnnotationMode) {
                      setNativeAnnotationMode(false);
                      resetNativeAnnotationDraft();
                      return;
                    }
                    setSelectedOverlayKey(null);
                    setActiveOverlayEditorKey(null);
                    setNativeSaveMessage(null);
                    setForensicRoiMode(false);
                    setNativeAnnotationMode(true);
                  }}
                >
                  {nativeAnnotationMode ? "Cancel native" : "Native annotate"}
                </button>
                {droppedEvidenceRepository.length > 0 && selectedDroppedEvidence && (
                  <div
                    data-vaa1-dropped-evidence-repository="true"
                    className="relative"
                  >
                    <button
                      type="button"
                      onClick={() => setDroppedEvidencePickerOpen((open) => !open)}
                      className={`rounded border px-2 py-1 text-[10px] transition ${
                        droppedEvidencePickerOpen
                          ? "border-amber-700/70 bg-amber-950/30 text-amber-100"
                          : "border-slate-800 text-[var(--ui-passive-text)] hover:bg-slate-800/40 hover:text-slate-300"
                      }`}
                      aria-expanded={droppedEvidencePickerOpen}
                      aria-controls="vaa1-dropped-evidence-picker"
                    >
                      Dropped {droppedEvidenceRepository.length}
                    </button>
                    {droppedEvidencePickerOpen && (
                      <div
                        id="vaa1-dropped-evidence-picker"
                        className="absolute right-0 top-full z-30 mt-1 w-[360px] max-w-[calc(100vw-32px)] rounded border border-slate-800 bg-[#111214]/95 p-2 shadow-2xl backdrop-blur"
                      >
                        <div
                          className="max-h-32 overflow-y-auto rounded border border-slate-800 bg-slate-950/70 p-1"
                          role="listbox"
                          aria-label="Select dropped evidence"
                        >
                          {droppedEvidenceRepository.map((entry) => (
                            <button
                              key={entry.id}
                              type="button"
                              role="option"
                              aria-selected={entry.id === selectedDroppedEvidence.id}
                              onClick={() => setSelectedDroppedEvidenceId(entry.id)}
                              className={`block w-full rounded px-2 py-1 text-left text-[10px] ${
                                entry.id === selectedDroppedEvidence.id
                                  ? "bg-cyan-950/50 text-cyan-100"
                                  : "text-slate-400 hover:bg-slate-900 hover:text-slate-100"
                              }`}
                            >
                              <span className="font-mono">{formatTime(entry.start)}</span>
                              <span className="mx-1 text-slate-600">·</span>
                              <span>{entry.label}</span>
                              {entry.trackId && (
                                <span className="ml-1 text-slate-500">track {entry.trackId}</span>
                              )}
                            </button>
                          ))}
                        </div>
                        <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => jumpToTime(selectedDroppedEvidence.start)}
                            className="rounded border border-slate-700 bg-black/20 px-2 py-1 text-[10px] text-cyan-100 hover:bg-cyan-950/40"
                          >
                            Go
                          </button>
                          <button
                            type="button"
                            data-vaa1-dropped-evidence-traceback="true"
                            onClick={() => openTracebackForDroppedEvidence(selectedDroppedEvidence)}
                            className="rounded border border-cyan-900/70 bg-cyan-950/10 px-2 py-1 text-[10px] text-cyan-100 hover:bg-cyan-900/30"
                          >
                            Traceback
                          </button>
                          <button
                            type="button"
                            data-vaa1-dropped-evidence-restore="true"
                            disabled={
                              !selectedDroppedEvidence.sourceItem ||
                              !selectedDroppedEvidence.normalizedBox
                            }
                            onClick={() => restoreDroppedEvidence(selectedDroppedEvidence)}
                            className="rounded border border-emerald-900 bg-emerald-950/10 px-2 py-1 text-[10px] text-emerald-100 hover:bg-emerald-900/30 disabled:cursor-not-allowed disabled:border-slate-800 disabled:bg-transparent disabled:text-slate-600"
                          >
                            Restore
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {nativeAnnotationMode && (
              <div className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] text-amber-100">
                    Draw a box on the video, then save the correction into VAA1.
                  </div>
                  <div className="text-[10px] text-amber-200/80">
                    Frame {formatPreciseTime(currentTime)}
                  </div>
                </div>
                <div className="grid gap-2 md:grid-cols-2">
                  {nativeAnnotationDraft.category === "Genre" &&
                    nativeAnnotationDraft.subcategory.startsWith("Situational") && (
                      <div className="rounded border border-sky-400/20 bg-sky-400/10 px-3 py-2 text-[11px] text-sky-100 md:col-span-2">
                        Situational genre is under active schema review. Save the
                        observation as evidence, but treat the label as analyst-provisional.
                      </div>
                    )}
                  <Select
                    value={nativeAnnotationDraft.category}
                    onValueChange={(value: ManualVisualAnnotation["category"]) => {
                      const nextSubcategory =
                        NATIVE_ANNOTATION_SUBCATEGORIES[value]?.slice().sort((left, right) =>
                          left.localeCompare(right, undefined, { sensitivity: "base" }),
                        )[0] || "";
                      setNativeAnnotationDraft((current) => ({
                        ...current,
                        category: value,
                        subcategory: nextSubcategory,
                        readyLabel: "",
                        label: "",
                        mediaGenreParent:
                          value === "Genre"
                            ? current.mediaGenreParent ||
                              analysisData?.metadata?.sourceAnnotations?.genre ||
                              ""
                            : current.mediaGenreParent,
                        situationalGenreParent:
                          value === "Genre"
                            ? current.situationalGenreParent ||
                              analysisData?.metadata?.sourceAnnotations?.situational_genre ||
                              ""
                            : current.situationalGenreParent,
                      }));
                    }}
                  >
                    <SelectTrigger className="border-amber-400/20 bg-[#111214] text-slate-100">
                      <SelectValue placeholder="Choose category" />
                    </SelectTrigger>
                    <SelectContent className="border-amber-400/20 bg-[#111214] text-slate-100">
                      {NATIVE_ANNOTATION_CATEGORIES.map((option) => (
                        <SelectItem key={option} value={option}>
                          {manualCategoryDisplayLabel(option)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={nativeAnnotationDraft.subcategory}
                    onValueChange={(value) =>
                      setNativeAnnotationDraft((current) => ({
                        ...current,
                        subcategory: value,
                        readyLabel: "",
                        label: "",
                        mediaGenreParent:
                          value === "Media subgenre" || value === "Media genre"
                            ? current.mediaGenreParent
                            : current.mediaGenreParent,
                        situationalGenreParent:
                          value === "Situational subgenre" ||
                          value === "Situational genre" ||
                          value === "Situational taxonomy"
                            ? current.situationalGenreParent
                            : current.situationalGenreParent,
                      }))
                    }
                  >
                    <SelectTrigger className="border-amber-400/20 bg-[#111214] text-slate-100">
                      <SelectValue placeholder="Choose subcategory" />
                    </SelectTrigger>
                    <SelectContent className="border-amber-400/20 bg-[#111214] text-slate-100">
                      {nativeSubcategoryOptions.map((option) => (
                        <SelectItem key={option} value={option}>
                          {manualSubcategoryDisplayLabel(nativeAnnotationDraft.category, option)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={nativeAnnotationDraft.readyLabel}
                    onValueChange={(value) =>
                      setNativeAnnotationDraft((current) => ({
                        ...current,
                        readyLabel: value,
                        label: value === CUSTOM_LABEL_VALUE ? current.label : "",
                      }))
                    }
                  >
                    <SelectTrigger className="border-amber-400/20 bg-[#111214] text-slate-100">
                      <SelectValue placeholder="Choose label" />
                    </SelectTrigger>
                    <SelectContent className="border-amber-400/20 bg-[#111214] text-slate-100">
                      {nativeReadyLabelOptions.map((option) => (
                        <SelectItem
                          key={option}
                          value={option === "Custom..." ? CUSTOM_LABEL_VALUE : option}
                        >
                          {option}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {nativeAnnotationDraft.category === "Genre" &&
                    nativeAnnotationDraft.subcategory === "Media subgenre" && (
                      <Select
                        value={nativeAnnotationDraft.mediaGenreParent}
                        onValueChange={(value) =>
                          setNativeAnnotationDraft((current) => ({
                            ...current,
                            mediaGenreParent: value,
                            readyLabel: "",
                            label: "",
                          }))
                        }
                      >
                        <SelectTrigger className="border-amber-400/20 bg-[#111214] text-slate-100">
                          <SelectValue placeholder="Choose media genre first" />
                        </SelectTrigger>
                        <SelectContent className="border-amber-400/20 bg-[#111214] text-slate-100">
                          {getMediaGenreOptions().map((option) => (
                            <SelectItem key={option} value={option}>
                              {option}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  {nativeAnnotationDraft.category === "Genre" &&
                    nativeAnnotationDraft.subcategory === "Situational subgenre" && (
                      <Select
                        value={nativeAnnotationDraft.situationalGenreParent}
                        onValueChange={(value) =>
                          setNativeAnnotationDraft((current) => ({
                            ...current,
                            situationalGenreParent: value,
                            readyLabel: "",
                            label: "",
                          }))
                        }
                      >
                        <SelectTrigger className="border-amber-400/20 bg-[#111214] text-slate-100">
                          <SelectValue placeholder="Choose situational genre first" />
                        </SelectTrigger>
                        <SelectContent className="border-amber-400/20 bg-[#111214] text-slate-100">
                          {getSituationalGenreOptions().map((option) => (
                            <SelectItem key={option} value={option}>
                              {option}
                            </SelectItem>
                          ))}
                        </SelectContent>
	                      </Select>
	                    )}
	                  {showNativeNarrativeAgentPicker && (
	                    <div className="flex flex-col gap-1 md:col-span-2">
	                      <select
	                        value={
	                          nativeAnnotationDraft.label.toLowerCase() === "bystander"
	                            ? "by-stander"
	                            : NARRATIVE_AGENT_QUICK_CHOICES.includes(
	                                nativeAnnotationDraft.label.toLowerCase(),
	                              )
	                            ? nativeAnnotationDraft.label.toLowerCase()
	                            : knownCharacters.includes(nativeAnnotationDraft.label)
	                            ? nativeAnnotationDraft.label
	                            : "open tag"
	                        }
	                        onChange={(event) => {
	                          const val = event.target.value;
	                          if (val !== "open tag") {
	                            const isKnownCharacter = knownCharacters.includes(val);
	                            const isQuickAgentChoice =
	                              NARRATIVE_AGENT_QUICK_CHOICES.includes(val);
	                            setNativeAnnotationDraft((current) => ({
	                              ...current,
	                              label: val,
	                              readyLabel: CUSTOM_LABEL_VALUE,
	                              ...(isKnownCharacter || isQuickAgentChoice
	                                ? { category: "Identification", subcategory: "Character" }
	                                : {}),
	                              identityAffirmation:
	                                isKnownCharacter ||
	                                isQuickAgentChoice ||
	                                current.category === "Identification"
	                                  ? val
	                                  : current.identityAffirmation,
	                            }));
	                          }
	                        }}
	                        className="w-full rounded border border-amber-400/50 bg-[#111214] px-3 py-2 text-sm text-amber-50"
	                        aria-label="Narrative Agent choice"
	                      >
	                        <option value="open tag">open tag</option>
	                        {knownCharacters.length > 0 && (
	                          <optgroup label="Known Narrative Agents">
	                            {knownCharacters.map((char: string) => (
	                              <option key={char} value={char}>
	                                {char}
	                              </option>
	                            ))}
	                          </optgroup>
	                        )}
	                        <optgroup label="Additional choices">
	                          {NARRATIVE_AGENT_QUICK_CHOICES.map((choice) => (
	                            <option key={choice} value={choice}>
	                              {choice}
	                            </option>
	                          ))}
	                        </optgroup>
	                      </select>
	                      <Input
	                        value={nativeAnnotationDraft.label}
	                        onChange={(event) =>
	                          setNativeAnnotationDraft((current) => ({
	                            ...current,
	                            label: event.target.value,
	                            readyLabel: CUSTOM_LABEL_VALUE,
	                            identityAffirmation: event.target.value,
	                          }))
	                        }
	                        placeholder="Write new Narrative Agent / open tag"
	                        className="border-amber-400/35 bg-[#111214] text-slate-100"
	                        aria-label="New Narrative Agent or open tag"
	                      />
	                    </div>
	                  )}
	                  {showNativeNarrativeAgentPicker && (
	                    <Input
	                      value={nativeAnnotationDraft.identityAffirmation}
                      onChange={(event) =>
                        setNativeAnnotationDraft((current) => ({
                          ...current,
                          identityAffirmation: event.target.value,
                        }))
                      }
                      placeholder="Narrative Agent label"
                      className="border-amber-400/20 bg-[#111214] text-slate-100"
                      data-vaa1-native-narrative-agent-label="true"
                    />
                  )}
	                  {nativeAnnotationDraft.readyLabel === CUSTOM_LABEL_VALUE &&
	                    !showNativeNarrativeAgentPicker && (
                    <div className="flex flex-col gap-1 md:col-span-2">
                      <Input
                        value={nativeAnnotationDraft.label}
                        onChange={(event) =>
                          setNativeAnnotationDraft((current) => ({
                            ...current,
                            label: event.target.value,
                          }))
                        }
	                        placeholder="Write object, text, action, or evidence label"
                        className="border-amber-400/20 bg-[#111214] text-slate-100"
                        aria-label="New object or evidence label"
                        data-vaa1-native-open-evidence-label="true"
                      />
                    </div>
                  )}
                  <Input
                    value={nativeAnnotationDraft.roleAffirmation}
                    onChange={(event) =>
                      setNativeAnnotationDraft((current) => ({
                        ...current,
                        roleAffirmation: event.target.value,
                      }))
                    }
                    placeholder="Role affirmation"
                    className="border-amber-400/20 bg-[#111214] text-slate-100"
                  />
                  <Input
                    value={nativeAnnotationDraft.audioFoleyNote}
                    onChange={(event) =>
                      setNativeAnnotationDraft((current) => ({
                        ...current,
                        audioFoleyNote: event.target.value,
                      }))
                    }
                    placeholder="Audio foley note"
                    className="border-amber-400/20 bg-[#111214] text-slate-100"
                  />
                </div>
                <Textarea
                  value={nativeAnnotationDraft.openNote}
                  onChange={(event) =>
                    setNativeAnnotationDraft((current) => ({
                      ...current,
                      openNote: event.target.value,
                    }))
                  }
                  placeholder="Open note"
                  className="mt-2 min-h-[72px] border-amber-400/20 bg-[#111214] text-slate-100"
                />
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-amber-100/80">
                  <span>
                    {draftBox
                      ? `box ${draftBox.w.toFixed(3)} × ${draftBox.h.toFixed(3)}`
                      : "no box drawn yet"}
                  </span>
                  <span>
                    {manualCategoryDisplayLabel(nativeAnnotationDraft.category)} /{" "}
                    {manualSubcategoryDisplayLabel(
                      nativeAnnotationDraft.category,
                      nativeAnnotationDraft.subcategory,
                    )}
                  </span>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => void saveNativeVisualAnnotation()}
                    disabled={
                      !draftBox ||
                      !(
                        (nativeAnnotationDraft.readyLabel &&
                          nativeAnnotationDraft.readyLabel !== CUSTOM_LABEL_VALUE) ||
                        nativeAnnotationDraft.label.trim()
                      )
                    }
                  >
                    Save native annotation
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setNativeAnnotationMode(false);
                      resetNativeAnnotationDraft();
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            {nativeSaveMessage && (
              <div className="mt-2 rounded border border-emerald-400/20 bg-emerald-400/10 px-3 py-2 text-[11px] text-emerald-100">
                {nativeSaveMessage}
              </div>
            )}

            <div className="relative mt-2 flex flex-wrap items-center gap-3 text-[10px] text-[var(--ui-passive-text)]">
              <button
                type="button"
                className="hover:text-slate-300"
                onClick={() => {
                  openPanel("ToolsPanel");
                  window.setTimeout(() => {
                    eventBus.emit("toolsSectionFocus", "visual");
                  }, 40);
                }}
              >
                Visual cues
              </button>
              {activeInspectorKey && (
                <button
                  type="button"
                  className="hover:text-slate-300"
                  onClick={() => {
                    closeVisualCueInspectors();
                  }}
                >
                  hide cue
                </button>
              )}

              {activeInspectorKey && (
                <div className="absolute left-0 top-full z-20 mt-2 w-full rounded-md border border-slate-800 bg-[#111214]/95 px-3 py-2 shadow-2xl backdrop-blur">
                  {activeInspectorKey === "shot" && (
                    <>
                      {currentShotSizeEstimate && (
                        <div className="mb-2 text-[10px] text-[var(--ui-passive-text)]">
                          Current frame estimate: {currentShotSizeEstimate.label}
                        </div>
                      )}
                      {nearbyShotSizeSamples.length > 0 && (
                        <>
                          <div className="mb-2 text-[10px] text-[var(--ui-passive-text)]">
                            Nearby confirmations
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {nearbyShotSizeSamples.map((sample, index) => (
                              <button
                                key={`${sample.timestamp}-${sample.label}-${index}`}
                                type="button"
                                className="rounded border border-slate-800 bg-slate-950/20 px-2 py-1 text-left text-[10px] text-[var(--ui-passive-text)] hover:bg-slate-800/40 hover:text-slate-300"
                                onClick={() => jumpToTime(sample.timestamp)}
                              >
                                <div>{formatTime(sample.timestamp)}</div>
                                <div>{sample.label}</div>
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </>
                  )}

                  {activeInspectorKey === "frame" && (
                    <>
                      <div className="mb-2 text-[10px] text-[var(--ui-passive-text)]">
                        Provisional frame class
                      </div>
                      <div className="rounded border border-slate-800 bg-slate-950/20 px-2 py-1 text-[10px] text-[var(--ui-passive-text)]">
                        {currentFrameClass}
                      </div>
                    </>
                  )}

                  {activeInspectorKey === "spatial" && (
                    <>
                      <div className="flex flex-wrap gap-2">
                        {currentSpatialScan.entries.length > 0 ? (
                          currentSpatialScan.entries.map((entry) => (
                            <div
                              key={entry.zone}
                              className="rounded border border-slate-800 bg-slate-950/20 px-2 py-1"
                            >
                              <div>{entry.zone}</div>
                              <div>
                                p {entry.people} • t {entry.text} • o {entry.objects}
                              </div>
                              {typeof entry.occupancy === "number" && (
                                <div>mass {entry.occupancy.toFixed(2)}</div>
                              )}
                            </div>
                          ))
                        ) : (
                          <div>No active spatial indicators in this frame.</div>
                        )}
                      </div>
                    </>
                  )}

                  {activeInspectorKey === "text" && (
                    <>
                      <div className="mb-2 text-[10px] text-[var(--ui-passive-text)]">
                        Text present: {currentTextGraphicScan.textPresent ? "yes" : "no"}
                      </div>
                      <div className="mb-2 flex flex-wrap gap-2 text-[10px] text-[var(--ui-passive-text)]">
                        <span>subtitle-like {currentTextGraphicScan.subtitleLikeCount}</span>
                        <span>title-like {currentTextGraphicScan.titleLikeCount}</span>
                        <span>corner-like {currentTextGraphicScan.cornerLikeCount}</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {currentTextGraphicScan.zoneDistribution.map(([zone, count]) => (
                          <div
                            key={zone}
                            className="rounded border border-slate-800 bg-slate-950/20 px-2 py-1"
                          >
                            <div>{zone}</div>
                            <div>{count} hits</div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}

                  {activeInspectorKey === "human" && (
                    <>
                      <div className="mb-2 text-[10px] text-[var(--ui-passive-text)]">
                        {currentHumanPresenceScan.label} • {currentHumanPresenceScan.faceVisibility}
                      </div>
                      <div className="rounded border border-slate-800 bg-slate-950/20 px-2 py-1 text-[10px] text-[var(--ui-passive-text)]">
                        persons {currentHumanPresenceScan.personCount}
                        {currentHumanPresenceScan.fallbackCount > 0
                          ? ` / fallback ${currentHumanPresenceScan.fallbackCount}`
                          : ""}
                      </div>
                    </>
                  )}

                  {activeInspectorKey === "margin" && (
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(currentMarginScan).map(([zone, count]) => (
                        <div
                          key={zone}
                          className="rounded border border-slate-800 bg-slate-950/20 px-2 py-1"
                        >
                          <div>{zone}</div>
                          <div>{count}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {activeInspectorKey === "corner" && (
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(currentCornerScan).map(([zone, count]) => (
                        <div
                          key={zone}
                          className="rounded border border-slate-800 bg-slate-950/20 px-2 py-1"
                        >
                          <div>{zone}</div>
                          <div>{count}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {activeInspectorKey === "depth" && (
                    <>
                      <div className="mb-2 text-[10px] text-[var(--ui-passive-text)]">
                        foreground {currentDepthScan.counts.foreground} • midground {currentDepthScan.counts.midground} • background {currentDepthScan.counts.background}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {currentDepthScan.entries.length > 0 ? (
                          currentDepthScan.entries.map((entry, index) => (
                            <div
                              key={`${entry.label}-${entry.layer}-${index}`}
                              className="rounded border border-slate-800 bg-slate-950/20 px-2 py-1"
                            >
                              <div>{entry.label}</div>
                              <div>{entry.layer}</div>
                              <div>mass {entry.areaShare.toFixed(2)}</div>
                            </div>
                          ))
                        ) : (
                          <div>No active depth indicators in this frame.</div>
                        )}
                      </div>
                    </>
                  )}

                  {activeInspectorKey === "lighting" && (
                    <>
                      {currentLightingScan.available ? (
                        <>
                          <div className="mb-2 text-[10px] text-[var(--ui-passive-text)]">
                            {currentLightingScan.brightness} • {currentLightingScan.contrast}
                          </div>
                          {typeof currentLightingScan.avgBrightness === "number" && (
                            <div className="mb-2 text-[10px] text-[var(--ui-passive-text)]">
                              mean {currentLightingScan.avgBrightness.toFixed(0)}
                              {typeof currentLightingScan.brightnessRange === "number" &&
                                ` • range ${currentLightingScan.brightnessRange.toFixed(0)}`}
                            </div>
                          )}
                          <div className="flex flex-wrap gap-2">
                            <div className="rounded border border-slate-800 bg-slate-950/20 px-2 py-1">
                              dark {currentLightingScan.spread.dark}
                            </div>
                            <div className="rounded border border-slate-800 bg-slate-950/20 px-2 py-1">
                              mid {currentLightingScan.spread.mid}
                            </div>
                            <div className="rounded border border-slate-800 bg-slate-950/20 px-2 py-1">
                              bright {currentLightingScan.spread.bright}
                            </div>
                          </div>
                        </>
                      ) : (
                        <div className="text-[10px] text-[var(--ui-passive-text)]">
                          No lighting sample yet.
                        </div>
                      )}
                    </>
                  )}

                  {activeInspectorKey === "color" && (
                    <>
                      <div className="mb-2 text-[10px] text-[var(--ui-passive-text)]">
                        {currentColorRegimeScan.temperature} • {currentColorRegimeScan.saturation}
                      </div>
                      <div className="flex flex-wrap gap-2 text-[10px] text-[var(--ui-passive-text)]">
                        <div className="rounded border border-slate-800 bg-slate-950/20 px-2 py-1">
                          palette {currentColorRegimeScan.dominantPaletteBlock}
                        </div>
                        <div className="rounded border border-slate-800 bg-slate-950/20 px-2 py-1">
                          {currentColorRegimeScan.paletteShift}
                        </div>
                      </div>
                    </>
                  )}

                  {activeInspectorKey === "clutter" && (
                    <>
                      <div className="mb-2 text-[10px] text-[var(--ui-passive-text)]">
                        {currentVisualClutterScan.label}
                      </div>
                      <div className="flex flex-wrap gap-2 text-[10px] text-[var(--ui-passive-text)]">
                        <div className="rounded border border-slate-800 bg-slate-950/20 px-2 py-1">
                          items {currentVisualClutterScan.itemCount}
                        </div>
                        <div className="rounded border border-slate-800 bg-slate-950/20 px-2 py-1">
                          mass {currentVisualClutterScan.occupancyMass.toFixed(2)}
                        </div>
                      </div>
                    </>
                  )}

                  {activeInspectorKey === "motion" && (
                    <>
                      <div className="mb-2 text-[10px] text-[var(--ui-passive-text)]">
                        {currentMotionScan.label}
                      </div>
                      {currentMotionScan.sample?.activity_label && (
                        <div className="mb-2 rounded border border-slate-800 bg-slate-950/20 px-2 py-1 text-[10px] text-[var(--ui-passive-text)]">
                          activity {currentMotionScan.sample.activity_label}
                        </div>
                      )}
                      {typeof currentMotionScan.diff === "number" && (
                        <div className="rounded border border-slate-800 bg-slate-950/20 px-2 py-1 text-[10px] text-[var(--ui-passive-text)]">
                          diff {currentMotionScan.diff.toFixed(1)}
                        </div>
                      )}
                      {currentMotionScan.sample && (
                        <div className="mt-2 flex flex-wrap gap-2 text-[10px] text-[var(--ui-passive-text)]">
                          {typeof currentMotionScan.sample.occupancy_shift === "number" && (
                            <div className="rounded border border-slate-800 bg-slate-950/20 px-2 py-1">
                              occupancy shift {currentMotionScan.sample.occupancy_shift.toFixed(2)}
                            </div>
                          )}
                          {typeof currentMotionScan.sample.foreground_delta === "number" && (
                            <div className="rounded border border-slate-800 bg-slate-950/20 px-2 py-1">
                              foreground {currentMotionScan.sample.foreground_delta.toFixed(2)}
                            </div>
                          )}
                          {typeof currentMotionScan.sample.background_delta === "number" && (
                            <div className="rounded border border-slate-800 bg-slate-950/20 px-2 py-1">
                              background {currentMotionScan.sample.background_delta.toFixed(2)}
                            </div>
                          )}
                        </div>
                      )}
                      {currentMotionScan.summary && (
                        <div className="mt-2 text-[10px] text-[var(--ui-passive-text)]">
                          dominant {currentMotionScan.summary.dominant_motion || "unknown"} •
                          samples {currentMotionScan.summary.sample_count ?? 0} •
                          high motion {currentMotionScan.summary.high_motion_samples ?? 0}
                        </div>
                      )}
                      {currentMotionScan.activeScene && (
                        <div className="mt-2 text-[10px] text-[var(--ui-passive-text)]">
                          scene {currentMotionScan.activeScene.scene_index} •{" "}
                          {formatTime(currentMotionScan.activeScene.start)} to{" "}
                          {formatTime(currentMotionScan.activeScene.end)}
                        </div>
                      )}
                    </>
                  )}

                  {activeInspectorKey === "transition" && (
                    <>
                      <div className="mb-2 text-[10px] text-[var(--ui-passive-text)]">
                        {currentTransitionScan.label}
                      </div>
                      <div className="flex flex-wrap gap-2 text-[10px] text-[var(--ui-passive-text)]">
                        {typeof currentTransitionScan.frameDiff === "number" && (
                          <div className="rounded border border-slate-800 bg-slate-950/20 px-2 py-1">
                            diff {currentTransitionScan.frameDiff.toFixed(1)}
                          </div>
                        )}
                        {typeof currentTransitionScan.toneShift === "number" && (
                          <div className="rounded border border-slate-800 bg-slate-950/20 px-2 py-1">
                            tone shift {currentTransitionScan.toneShift.toFixed(1)}
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {activeInspectorKey === "tone" && (
                    <>
                      {currentToneSample?.timestamp !== undefined && (
                        <div className="mb-2 text-[10px] text-[var(--ui-passive-text)]">
                          Nearest tone sample {formatTime(currentToneSample.timestamp)}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-2">
                        {Object.entries(toneScanZones || {}).map(
                          ([zone, tone]) => (
                            <div
                              key={zone}
                              className="rounded border border-slate-800 bg-slate-950/20 px-2 py-1"
                            >
                              <div>{zone}</div>
                              <div>{tone.dominant_tone}</div>
                              <div>
                                {tone.brightness_band || "mid"} •{" "}
                                {tone.saturation_band || "moderate"}
                              </div>
                              {(typeof tone.brightness === "number" ||
                                typeof tone.contrast === "number" ||
                                typeof tone.luminance_entropy === "number") && (
                                <div className="text-[9px] text-slate-500">
                                  {typeof tone.brightness === "number"
                                    ? `brightness ${tone.brightness.toFixed(1)}`
                                    : null}
                                  {typeof tone.contrast === "number"
                                    ? ` • contrast ${tone.contrast.toFixed(1)}`
                                    : null}
                                  {typeof tone.luminance_entropy === "number"
                                    ? ` • entropy ${tone.luminance_entropy.toFixed(2)}`
                                    : null}
                                </div>
                              )}
                            </div>
                          ),
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            {activeInspectorKey && <div className="mt-[7.5rem]" />}

            {videoUrl && duration > 0 && (
              <div className="mt-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-slate-950/70 px-2 py-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-400 hover:text-cyan-100"
                      onClick={() => seekByAnalysisStep(-1)}
                      title="Back 1 second"
                      aria-label="Back 1 second"
                    >
                      <Rewind className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-400 hover:text-cyan-100"
                      onClick={() => seekByAnalysisStep(-0.1)}
                      title="Back 100 ms"
                      aria-label="Back 100 ms"
                    >
                      <SkipBack className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      className="inline-flex h-9 w-9 items-center justify-center rounded border border-cyan-500/70 bg-cyan-950/60 text-cyan-100 shadow hover:bg-cyan-900/80"
                      onClick={() => togglePrimaryPlayback()}
                      title={primaryPlaying ? "Pause" : "Play"}
                      aria-label={primaryPlaying ? "Pause" : "Play"}
                    >
                      {primaryPlaying ? (
                        <Pause className="h-5 w-5" />
                      ) : (
                        <Play className="h-5 w-5" />
                      )}
                    </button>
                    <button
                      type="button"
                      className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-400 hover:text-cyan-100"
                      onClick={() => seekByAnalysisStep(0.1)}
                      title="Forward 100 ms"
                      aria-label="Forward 100 ms"
                    >
                      <SkipForward className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      className="inline-flex h-8 w-8 items-center justify-center rounded border border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-400 hover:text-cyan-100"
                      onClick={() => seekByAnalysisStep(1)}
                      title="Forward 1 second"
                      aria-label="Forward 1 second"
                    >
                      <FastForward className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1 text-[10px] text-[var(--ui-passive-text)]">
                    {[
                      { label: `−${frameStepLabel}`, delta: -(nominalFrameStep ?? 0) },
                      { label: `+${frameStepLabel}`, delta: nominalFrameStep ?? 0 },
                    ].map((step) => (
                      <button
                        key={step.label}
                        disabled={nominalFrameStep === null}
                        title={nominalFrameStep === null ? "Frame rate unavailable" : `${nominalFrameStep.toFixed(6)} seconds; variable-rate sources require measured frame timestamps for exact stepping`}
                        type="button"
                        className="h-7 rounded border border-slate-800 px-2 hover:border-cyan-500/60 hover:text-cyan-100"
                        onClick={() => seekByAnalysisStep(step.delta)}
                      >
                        {step.label}
                      </button>
                    ))}
                    {[0.25, 0.5, 1, 2, 4].map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        className={`h-7 rounded border px-2 ${
                          primaryPlaybackRate === rate
                            ? "border-cyan-500/70 bg-cyan-950/50 text-cyan-100"
                            : "border-slate-800 hover:border-cyan-500/60 hover:text-cyan-100"
                        }`}
                        onClick={() => setAnalysisPlaybackRate(rate)}
                        aria-pressed={primaryPlaybackRate === rate}
                      >
                        {rate}x
                      </button>
                    ))}
                  </div>
                </div>

                <div className="relative">
                  <input
                    type="range"
                    min={0}
                    max={duration}
                    step={0.001}
                    value={currentTime}
                    onChange={(event) => jumpToTime(Number(event.target.value))}
                    className="h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-800 accent-slate-500"
                    aria-label="Video timeline"
                  />
                  <div className="pointer-events-none absolute inset-x-1 top-1/2 -translate-y-1/2">
                    {transcriptMarkers.map((time) => (
                      <span
                        key={`transcript-${time}`}
                        className="absolute h-2 w-[2px] rounded bg-slate-300/80"
                        style={{ left: `${(time / duration) * 100}%` }}
                      />
                    ))}
                    {objectMarkers.map((time) => (
                      <span
                        key={`object-${time}`}
                        className="absolute h-2 w-[2px] rounded bg-cyan-400/80"
                        style={{ left: `${(time / duration) * 100}%` }}
                      />
                    ))}
                    {ocrMarkers.map((time) => (
                      <span
                        key={`ocr-${time}`}
                        className="absolute h-2 w-[2px] rounded bg-emerald-400/80"
                        style={{ left: `${(time / duration) * 100}%` }}
                      />
                    ))}
                    {expressionMarkers.map((time) => (
                      <span
                        key={`expression-${time}`}
                        className="absolute h-2 w-[2px] rounded bg-fuchsia-400/80"
                        style={{ left: `${(time / duration) * 100}%` }}
                      />
                    ))}
                    {singleSourceMarks.a !== undefined && (
                      <span
                        className="absolute h-3 w-[3px] rounded bg-amber-300"
                        style={{ left: `${(singleSourceMarks.a / duration) * 100}%` }}
                      />
                    )}
                    {singleSourceMarks.b !== undefined && (
                      <span
                        className="absolute h-3 w-[3px] rounded bg-violet-300"
                        style={{ left: `${(singleSourceMarks.b / duration) * 100}%` }}
                      />
                    )}
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-[var(--ui-passive-text)]">
                  <span className="uppercase tracking-[0.12em] text-[#8f8f8f]">
                    Fine seek
                  </span>
                  {[
                    { label: "-1s", delta: -1 },
                    { label: "-100ms", delta: -0.1 },
                    { label: "-40ms", delta: -0.04 },
                    { label: "+40ms", delta: 0.04 },
                    { label: "+100ms", delta: 0.1 },
                    { label: "+1s", delta: 1 },
                  ].map((step) => (
                    <button
                      key={step.label}
                      type="button"
                      className="rounded border border-slate-800 px-2 py-1 hover:bg-slate-800/40 hover:text-slate-300"
                      onClick={() => seekByAnalysisStep(step.delta)}
                    >
                      {step.label}
                    </button>
                  ))}
                </div>

                {audioTimelineMarkers.length > 0 && (
                  <div className="mt-2">
                    <div className="mb-1 flex items-center justify-between gap-3 text-[10px] text-[var(--ui-passive-text)]">
                      <span>Audio lane</span>
                      <span>Events, speakers, role, overlap, emphasis, environment</span>
                    </div>
                    <div className="relative h-3 rounded-full border border-slate-800 bg-slate-950/80">
                      {focusedAudioEvidence && duration > 0 ? (
                        <span
                          className="absolute inset-y-0 rounded bg-fuchsia-400/25 ring-1 ring-inset ring-fuchsia-300/60"
                          style={{
                            left: `${(focusedAudioEvidence.start / duration) * 100}%`,
                            width: `${Math.max(
                              0.25,
                              ((focusedAudioEvidence.end -
                                focusedAudioEvidence.start) /
                                duration) *
                                100,
                            )}%`,
                          }}
                          title={`Selected: ${focusedAudioEvidence.label}`}
                        />
                      ) : null}
                      {audioTimelineMarkers.map((marker) => (
                        <button
                          key={marker.key}
                          type="button"
                          className={`absolute top-1/2 h-2 w-[3px] -translate-y-1/2 rounded-full ${marker.colorClass} transition hover:h-3 hover:w-1`}
                          style={{ left: `${(marker.time / duration) * 100}%` }}
                          title={`${marker.label}: ${marker.detail} @ ${formatTime(marker.time)}`}
                          onClick={() => jumpToTime(marker.time)}
                          aria-label={`${marker.label} at ${formatTime(marker.time)}`}
                        />
                      ))}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-[10px] text-[var(--ui-passive-text)]">
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-teal-300/85" />
                        Role cue
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-sky-300/85" />
                        Turn
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-rose-300/85" />
                        Overlap
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-amber-300/90" />
                        Emphasis
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-emerald-300/80" />
                        Environment
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-violet-300/90" />
                        Music
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-orange-300/90" />
                        Noise
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-slate-300/90" />
                        Silence
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-fuchsia-300/90" />
                        Speaker turn
                      </span>
                    </div>
                  </div>
                )}

                {focusedAudioEvidence ? (
                  <div
                    className="mt-2 rounded border border-fuchsia-400/30 bg-fuchsia-950/20 px-3 py-2 text-[11px] text-slate-300"
                    data-vaa1-focused-audio-evidence="true"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="font-semibold text-fuchsia-100">
                          Audio evidence · {focusedAudioEvidence.label}
                        </div>
                        <div className="mt-1 font-mono text-fuchsia-200/80">
                          {formatTime(focusedAudioEvidence.start)}–
                          {formatTime(focusedAudioEvidence.end)}
                        </div>
                        {focusedAudioEvidence.detail ? (
                          <div className="mt-1 text-slate-300">
                            {focusedAudioEvidence.detail}
                          </div>
                        ) : null}
                        <div className="mt-1 text-slate-500">
                          {focusedAudioEvidence.source || "governed audio evidence"} ·{" "}
                          {focusedAudioEvidence.reviewState ||
                            "candidate_review_required"}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="rounded border border-fuchsia-400/20 px-2 py-1 text-fuchsia-100 hover:bg-fuchsia-900/30"
                        onClick={() => setFocusedAudioEvidence(null)}
                      >
                        Close
                      </button>
                    </div>
                  </div>
                ) : null}

                {focusedTranscriptEvidence ? (
                  <div
                    className="mt-2 rounded border border-cyan-400/30 bg-cyan-950/20 px-3 py-2 text-[11px] text-slate-300"
                    data-vaa1-focused-transcript-evidence="true"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="font-semibold text-cyan-100">
                          Transcript evidence · {focusedTranscriptEvidence.label}
                        </div>
                        <div className="mt-1 font-mono text-cyan-200/80">
                          {formatTime(focusedTranscriptEvidence.start)}–
                          {formatTime(focusedTranscriptEvidence.end)}
                        </div>
                        <div className="mt-1 text-slate-500">
                          {focusedTranscriptEvidence.source || "Transcript"} ·{" "}
                          {focusedTranscriptEvidence.reviewState || "source_timed"}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="rounded border border-cyan-400/20 px-2 py-1 text-cyan-100 hover:bg-cyan-900/30"
                        onClick={() => setFocusedTranscriptEvidence(null)}
                      >
                        Close
                      </button>
                    </div>
                  </div>
                ) : null}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-[10px] text-[var(--ui-passive-text)]">
                    <button
                      type="button"
                      className="rounded border border-slate-800 px-2 py-1 hover:bg-slate-800/40 hover:text-slate-300"
                      onClick={() => setSingleSourceMark("a")}
                    >
                      Mark A
                    </button>
                    <button
                      type="button"
                      className="rounded border border-slate-800 px-2 py-1 hover:bg-slate-800/40 hover:text-slate-300"
                      onClick={() => setSingleSourceMark("b")}
                    >
                      Mark B
                    </button>
                    <button
                      type="button"
                      className="rounded border border-slate-800 px-2 py-1 hover:bg-slate-800/40 hover:text-slate-300"
                      onClick={clearSingleSourceMarks}
                    >
                      Clear A/B
                    </button>
                    {singleSourceMarks.a !== undefined && (
                      <span>A {formatTime(singleSourceMarks.a)}</span>
                    )}
                    {singleSourceMarks.b !== undefined && (
                      <span>B {formatTime(singleSourceMarks.b)}</span>
                    )}
                    {compareDelta !== null && <span>Delta {formatTime(compareDelta)}</span>}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[10px] text-[var(--ui-passive-text)]">
                    <button
                      type="button"
                      className="rounded border border-slate-800 px-2 py-1 hover:bg-slate-800/40 hover:text-slate-300"
                      onClick={setCrossSourceCompareAnchor}
                    >
                      Set Compare Anchor
                    </button>
                    {compareAnchor && (
                      <>
                        <span
                          className="truncate"
                          title={`${compareAnchor.name} @ ${formatTime(compareAnchor.time)}`}
                        >
                          {compareAnchor.videoId === videoId
                            ? `Anchor here @ ${formatTime(compareAnchor.time)}`
                            : `${compareAnchor.name} @ ${formatTime(compareAnchor.time)}`}
                        </span>
                        {!showCompareInPanel && (
                          <button
                            type="button"
                            className="rounded border border-slate-800 px-2 py-1 hover:bg-slate-800/40 hover:text-slate-300"
                            onClick={openCompareAnchor}
                          >
                            Jump to anchor
                          </button>
                        )}
                        <button
                          type="button"
                          className="rounded border border-slate-800 px-2 py-1 hover:bg-slate-800/40 hover:text-slate-300"
                          onClick={openCompareView}
                          disabled={!compareReady}
                        >
                          {showCompareInPanel ? "Synced compare open" : "Start synced compare"}
                        </button>
                        {showCompareInPanel && compareReady && (
                          <>
                            <button
                              type="button"
                              className="rounded border border-slate-800 px-2 py-1 hover:bg-slate-800/40 hover:text-slate-300"
                              onClick={playSyncCompare}
                            >
                              Play sync
                            </button>
                            <button
                              type="button"
                              className="rounded border border-slate-800 px-2 py-1 hover:bg-slate-800/40 hover:text-slate-300"
                              onClick={pauseSyncCompare}
                            >
                              Pause sync
                            </button>
                            <button
                              type="button"
                              className="rounded border border-slate-800 px-2 py-1 hover:bg-slate-800/40 hover:text-slate-300"
                              onClick={() => setLinkedComparePlayback((value) => !value)}
                            >
                              {linkedComparePlayback ? "Sync playback on" : "Sync playback off"}
                            </button>
                            <button
                              type="button"
                              className="rounded border border-slate-800 px-2 py-1 hover:bg-slate-800/40 hover:text-slate-300"
                              onClick={syncCompareToReferences}
                            >
                              Reset sync
                            </button>
                            <button
                              type="button"
                              className="rounded border border-slate-800 px-2 py-1 hover:bg-slate-800/40 hover:text-slate-300"
                              onClick={() => setShowCompareInPanel(false)}
                            >
                              Close Compare
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          className="rounded border border-slate-800 px-2 py-1 hover:bg-slate-800/40 hover:text-slate-300"
                          onClick={clearCompareAnchor}
                        >
                          Clear Anchor
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="mt-2 text-[10px] text-[var(--ui-passive-text)]">
                  {compareInstruction}
                </div>

                {(activeTranscriptSegment || nearbyTranscriptSegments.length > 0) && (
                  <div className="mt-3 rounded-md border border-slate-800 bg-slate-950/30 px-3 py-2 text-[11px] text-[var(--ui-passive-text)]">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      {activeTranscriptSegment && (
                        <div className="min-w-0 flex-1">
                          <div className="mb-1 uppercase tracking-[0.14em] text-[10px] text-[var(--ui-passive-text)]">
                            Current cue
                          </div>
                          <div
                            className="truncate text-slate-300"
                            title={activeTranscriptSegment.text}
                          >
                            {activeTranscriptSegment.text}
                          </div>
                          <div className="mt-1 text-[10px]">
                            {formatTime(activeTranscriptSegment.start)} -{" "}
                            {formatTime(activeTranscriptSegment.end)}
                          </div>
                        </div>
                      )}

                      {nearbyTranscriptSegments.length > 0 && (
                        <div className="min-w-0 flex-1">
                          <div className="mb-1 uppercase tracking-[0.14em] text-[10px] text-[var(--ui-passive-text)]">
                            Cue jumps
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {nearbyTranscriptSegments.map((segment) => (
                              <button
                                key={`${segment.start}-${segment.end}`}
                                type="button"
                                className="max-w-[220px] rounded border border-slate-800 bg-slate-950/20 px-2 py-1 text-left text-[10px] text-[var(--ui-passive-text)] hover:bg-slate-800/40 hover:text-slate-300"
                                onClick={() => jumpToTime(segment.start)}
                                title={segment.text}
                              >
                                <div>{formatTime(segment.start)}</div>
                                <div className="truncate">{segment.text}</div>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {metadata?.sourceVideoPath && (
                  <div className="mt-2 text-[10px] text-[var(--ui-passive-text)]">
                    <span className="mr-2 uppercase tracking-[0.14em]">Source</span>
                    <span className="truncate align-middle" title={metadata.sourceVideoPath}>
                      {metadata.sourceVideoPath}
                    </span>
                    {metadata.sourceVideoExists === false &&
                      metadata.sourceVideoMessage && (
                        <span className="ml-2 text-amber-300">
                          {metadata.sourceVideoMessage}
                        </span>
                      )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
