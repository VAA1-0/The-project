"use client";

import { publishSourceTime, subscribeSourceTime, captureSourceClockNavigation, isCurrentSourceClockNavigation } from "@/lib/source-clock-events";

import {
  MessageSquareText,
  Brain,
  View,
  ScanEye,
  ChartScatter,
  ScanSearch,
  SmilePlus,
  Languages,
  Crosshair,
  Bot,
  FileCheck2,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Slider } from "@/components/ui/slider";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { VideoService } from "@/lib/video-service";
import {
  MORPHOLOGY_LANGUAGE_OPTIONS,
  MORPHOLOGY_PACK_POLICY_OPTIONS,
  morphologySlotCount,
  type MorphologyPackPolicy,
} from "@/lib/morphology-language-packs";
import { readMorphologyConfiguration, writeMorphologyConfiguration } from "@/lib/morphology-configuration";
import type {
  AnalysisData,
  ExpressionSample,
  VideoMetadata,
} from "@/lib/video-service";
import {
  matureSceneSegmentsFromAnalysis,
  matureSceneSegmentSourceLabel,
} from "@/lib/scene-governance";
import { apiService } from "@/lib/api-service";
import { getBrowserStorageItem, setBrowserStorageItem } from "@/lib/browser-storage";
import type {
  AnalysisEvent,
  AiAgentFeatureStarterManifest,
  AiToolsAssistantSuggestion,
  AiToolsAssistancePlan,
  AiToolsAssistanceGrant,
  AiToolsAssistanceRun,
  AiToolsProviderProfile,
  EvidenceProliferationMatch,
  ForensicRenderRegionKeyframe,
  ForensicRenderJob,
  ManualVisualAnnotation,
  MorphologyCatalogItem,
  SourceSample,
} from "@/lib/api-service";
import { getVideoBlob } from "@/lib/blob-store";
import { activeProjectScopeId } from "@/lib/active-project-scope";
import { listJobs } from "@/cvat-api/client";
import {
  broadcastAnalysisCorrectionRefresh,
  buildCorrectionRule,
  mergeCorrectionRule,
  pushCorrectionSnapshot,
} from "@/lib/annotation-corrections";

import React, { useState, useEffect } from "react";
import { eventBus } from "@/lib/golden-layout-lib/eventBus";
import { openManualAnnotationInVideo, openVideoAtTime as openSharedVideoAtTime } from "@/lib/video-navigation";

import { useLayoutHost } from "../LayoutHost";
import CvatPluginPanel from "./CvatPluginPanel";

type ToolsWorkspace =
  | "analysis"
  | "annotation"
  | "visual"
  | "morphology"
  | "face"
  | "language"
  | "mission"
  | "expression"
  | "forensic"
  | "ai_agent";

type VisualWorkspaceView = "cinematic" | "inspectors";

const VISUAL_CUE_INSPECTOR_OPTIONS = [
  ["color", "Color regime"],
  ["corner", "Corner scan"],
  ["depth", "Depth scan"],
  ["frame", "Frame class"],
  ["human", "Human presence"],
  ["lighting", "Lighting"],
  ["margin", "Margin scan"],
  ["motion", "Motion scan"],
  ["shot", "Shot size"],
  ["spatial", "Spatial scan"],
  ["text", "Text/graphic"],
  ["tone", "Tone scan"],
  ["transition", "Transition scan"],
  ["clutter", "Visual clutter"],
] as const;
const VISUAL_CUE_PAGE_SIZE = 25;
type AnnotationPluginView = "menu" | "cvat";
type SingleSourceMarks = { a?: number; b?: number };
type ForensicRegionSelectedPayload = {
  videoId?: string;
  time?: number;
  time_start?: number;
  time_end?: number;
  intent?: string;
  label?: string;
  region?: {
    x: number;
    y: number;
    w: number;
    h: number;
  };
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

type ForensicOpenAsset =
  | { kind: "render"; job: ForensicRenderJob }
  | { kind: "sample"; sample: SourceSample; assetType: "visual" | "audio" };

type CinematicTimelineEntry = {
  key: string;
  start: number;
  end: number;
  label: string;
  origin?: "derived" | "analyst-added";
};

const CINEMATIC_SHOT_SIZE_OPTIONS = [
  "extreme wide shot",
  "wide shot",
  "medium wide shot",
  "medium shot",
  "medium close-up",
  "close-up",
  "extreme close-up",
  "two-shot",
  "over-the-shoulder",
  "point of view",
  "establishing shot",
];

const SINGLE_SOURCE_MARKS_KEY_PREFIX = "vaa1.video.marks.";
const ANALYSIS_MODEL_SELECTIONS_KEY_PREFIX = "vaa1.analysis.model-selections.v1";
const MAX_MODEL_SELECTION_ENTRIES = 64;
const MAX_MODEL_SELECTION_VALUE_LENGTH = 512;

function compactModelSelections(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const compact: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (Object.keys(compact).length >= MAX_MODEL_SELECTION_ENTRIES) break;
    if (
      typeof entry === "string" &&
      key.length <= 128 &&
      entry.length <= MAX_MODEL_SELECTION_VALUE_LENGTH
    ) {
      compact[key] = entry;
    }
  }
  return compact;
}

function persistModelSelections(
  key: string,
  selections: Record<string, string>,
): "local" | "session" | "memory" {
  const payload = JSON.stringify(compactModelSelections(selections));
  return setBrowserStorageItem(key, payload);
}

const MANUAL_LEAF_NAV_OPTIONS: Array<{
  category: ManualVisualAnnotation["category"];
  panelType: string;
  label: string;
  panelProps?: Record<string, unknown>;
}> = [
  { category: "Action", panelType: "ManualAction", label: "Action" },
  {
    category: "Audio",
    panelType: "Audio",
    label: "Audio",
    panelProps: { panelMode: "audio" },
  },
  {
    category: "Cinematic Cues",
    panelType: "ManualCinematicCues",
    label: "Cinematic Cues",
  },
  {
    category: "Expressions",
    panelType: "Expressions",
    label: "Expressions",
  },
  { category: "Genre", panelType: "ManualGenre", label: "Genre" },
  {
    category: "Identification",
    panelType: "ManualIdentification",
    label: "Narrative Agent",
  },
  {
    category: "Interaction",
    panelType: "ManualInteraction",
    label: "Interaction",
  },
  { category: "Metadata", panelType: "ManualMetadata", label: "Metadata" },
  { category: "Movement", panelType: "ManualMovement", label: "Movement" },
  { category: "Notes", panelType: "ManualNotes", label: "Notes" },
  { category: "OBJ", panelType: "OBJDetection", label: "OBJ" },
  { category: "OCR", panelType: "OCR", label: "OCR" },
  { category: "Role", panelType: "ManualRole", label: "Role" },
  { category: "Scene", panelType: "ManualScene", label: "Scene" },
  {
    category: "Transcription",
    panelType: "Transcript",
    label: "Transcription",
  },
];

function cinematicEntryId(entry: CinematicTimelineEntry): string {
  return `${entry.key}:${entry.start}:${entry.end}`;
}

function compressCinematicSamples(
  clueType: string,
  samples?: Array<{ timestamp: number; label: string }>,
): CinematicTimelineEntry[] {
  if (!samples?.length) return [];
  const sorted = [...samples].sort((a, b) => a.timestamp - b.timestamp);
  const entries: CinematicTimelineEntry[] = [];

  for (const sample of sorted) {
    const label = String(sample.label || "unknown");
    const timestamp = Number(sample.timestamp || 0);
    const last = entries[entries.length - 1];
    if (last && last.label === label) {
      last.end = timestamp;
      continue;
    }
    entries.push({
      key: clueType,
      start: timestamp,
      end: timestamp,
      label,
    });
  }

  return entries;
}

function normalizeCinematicLabel(value: string, clueKey: string): string {
  const prefix = `${clueKey}:`;
  return value.startsWith(prefix) ? value.slice(prefix.length) : value;
}

function classifyCinematicShotSize(heightRatio: number, widthRatio: number): string {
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

function formatSeconds(value?: number | null): string {
  const safe = Number(value ?? 0);
  if (!Number.isFinite(safe)) return "0:00.000";
  const clamped = Math.max(0, safe);
  const minutes = Math.floor(clamped / 60);
  const seconds = clamped - minutes * 60;
  return `${minutes}:${seconds.toFixed(3).padStart(6, "0")}`;
}

function parseSecondsInput(value: string): number | null {
  const trimmed = value.trim();
  const match = trimmed.match(/^(\d+):([0-5]?\d(?:\.\d+)?)$/);
  const parsed = match
    ? Number(match[1]) * 60 + Number(match[2])
    : Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

function compactCount(value: unknown): number {
  return Array.isArray(value) ? value.length : 0;
}

function formatForensicIntentLabel(intent?: string | null): string {
  if (!intent) return "ROI";
  const option = FORENSIC_ROI_INTENT_OPTIONS.find((item) => item.value === intent);
  if (option) return option.label;
  return intent
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function buildForensicJobLedgerTitle(job: ForensicRenderJob): string {
  const reason = job.reason?.trim();
  if (reason) return reason;
  const intent = formatForensicIntentLabel(job.region_intent);
  const region = job.region_type && job.region_type !== "full_frame" ? " ROI" : "";
  return `${intent}${region} / ${formatSeconds(job.time_start)}-${formatSeconds(job.time_end)}`;
}

function buildForensicDefaultReason(
  intent: ForensicRoiIntent,
  timeStart: number,
  timeEnd: number,
): string {
  return `${formatForensicIntentLabel(intent)} ROI / ${formatSeconds(timeStart)}-${formatSeconds(timeEnd)}`;
}

function buildMicroExpressionWindow(timestamp: number) {
  const center = Number.isFinite(timestamp) ? timestamp : 0;
  const start = Math.max(0, center - 0.25);
  const end = Math.max(start + 0.125, center + 0.25);
  return {
    start: Number(start.toFixed(3)),
    end: Number(end.toFixed(3)),
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function compactLabels(value: unknown, limit = 5): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => String(item || "").trim())
    .filter(Boolean)
    .slice(0, limit);
}

function contextRefLabels(value: unknown, limit = 5): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      const record = asRecord(item);
      return String(
        record.identity_affirmation ||
          record.custom_label ||
          record.enriched_label ||
          record.raw_label ||
          record.label ||
          record.class_name ||
          "",
      ).trim();
    })
    .filter(Boolean)
    .slice(0, limit);
}

function ManualAnnotationLeafSection({
  title,
  categoryTone,
  items,
  videoId,
}: {
  title: string;
  categoryTone: string;
  items: ManualVisualAnnotation[];
  videoId: string;
}) {
  if (items.length === 0) {
    return null;
  }

  return (
    <Collapsible className="rounded border border-white/8 bg-[#161616]">
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left"
        >
          <span>
            <span className="block text-[11px] uppercase tracking-[0.14em] text-slate-300">
              {title}
            </span>
            <span className="mt-1 block text-[10px] text-slate-500">
              {categoryTone}
            </span>
          </span>
          <span className="rounded border border-white/8 px-2 py-0.5 text-[10px] text-slate-400">
            {items.length}
          </span>
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-2 border-t border-white/8 px-3 py-3">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            className="w-full rounded border border-white/8 bg-[#141414] px-2 py-2 text-left text-[11px] text-slate-300 transition hover:bg-slate-800/30"
            onClick={() => {
              openManualAnnotationInVideo(videoId, item);
            }}
          >
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate font-medium text-slate-100">
                {item.label || item.subcategory || title}
              </span>
              <span className="shrink-0 text-slate-500">
                {formatSeconds(item.timestamp_seconds)}
              </span>
            </div>
            <div className="mt-1 text-slate-400">
              {item.subcategory || item.category}
            </div>
            {item.open_note ? (
              <div className="mt-1 text-slate-400">{item.open_note}</div>
            ) : null}
          </button>
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

function classifySceneDensity(sceneCount: number, meanDuration: number): string {
  if (sceneCount >= 350 || meanDuration <= 0.45) {
    return "very high cut density";
  }
  if (sceneCount >= 160 || meanDuration <= 1.2) {
    return "high-cut density";
  }
  if (sceneCount >= 60 || meanDuration <= 2.8) {
    return "moderate-cut density";
  }
  return "longer scene holds";
}

function describeSceneBasis(sceneCount: number, meanDuration: number): string {
  if (sceneCount >= 350 || meanDuration <= 0.45) {
    return "This material shows very dense cutting, which can legitimately produce many short bands. Treat this as navigational evidence, not final scene truth.";
  }
  if (sceneCount >= 160 || meanDuration <= 1.2) {
    return "This readout suggests fast-cut material. Use merged bands first, then inspect raw intervals only when needed.";
  }
  if (sceneCount >= 60 || meanDuration <= 2.8) {
    return "This looks like moderate cutting. The derived bands should be usable as a first pass, but they still need analyst review.";
  }
  return "This material appears to hold shots longer, so derived scene bands should read more cleanly at top level.";
}

function describeMotionBasis(
  summary?: {
    dominant_motion?: string | null;
    sample_count?: number;
    high_motion_samples?: number;
    mean_occupancy_shift?: number;
  } | null,
): string {
  if (!summary) {
    return "Motion evidence is not available yet.";
  }
  const dominant = String(summary.dominant_motion || "unknown");
  const highMotionSamples = Number(summary.high_motion_samples ?? 0);
  const sampleCount = Math.max(1, Number(summary.sample_count ?? 0));
  const ratio = highMotionSamples / sampleCount;

  if (dominant === "low motion" && ratio < 0.15) {
    return "Overall motion reads as restrained, with activity spikes likely concentrated around cuts or brief bursts.";
  }
  if (ratio >= 0.35) {
    return "This segment shows sustained visual churn. Use the notable moments as jump points into the densest activity.";
  }
  return "Motion evidence is mixed rather than constant. The notable moments are the best entry points for quick review.";
}

function mergeMicroScenes(
  segments: Array<{ scene_index: number; start: number; end: number; duration?: number }>,
  minDurationSeconds = 0.75,
) {
  if (!segments.length) return [];
  const merged: Array<{ scene_index: number; start: number; end: number; duration: number; mergedCount: number }> = [];

  for (const segment of segments) {
    const start = Number(segment.start ?? 0);
    const end = Number(segment.end ?? start);
    const duration = Math.max(0, Number(segment.duration ?? end - start));
    const last = merged[merged.length - 1];

    if (
      last &&
      (duration < minDurationSeconds || last.duration < minDurationSeconds)
    ) {
      last.end = end;
      last.duration = Math.max(0, last.end - last.start);
      last.mergedCount += 1;
      continue;
    }

    merged.push({
      scene_index: segment.scene_index,
      start,
      end,
      duration,
      mergedCount: 1,
    });
  }

  return merged;
}

export default function ToolsPanel() {
  const { openPanel } = useLayoutHost();
  const selectSurfaceClassName =
    "h-8 w-full max-w-[260px] rounded-sm border-slate-700 bg-[#14171c] px-2 text-[12px] text-slate-200 shadow-none data-[placeholder]:text-slate-500";
  const selectContentClassName =
    "rounded-sm border-slate-700 bg-[#14171c] text-[12px] text-slate-200 shadow-lg shadow-black/20";
  const morphologySectionRef = React.useRef<HTMLDivElement | null>(null);
  const faceSectionRef = React.useRef<HTMLDivElement | null>(null);
  const languageSectionRef = React.useRef<HTMLDivElement | null>(null);
  const missionSectionRef = React.useRef<HTMLDivElement | null>(null);
  const [analysisTier, setAnalysisTier] = useState<
    "quick_sweep" | "science_scan" | "forensic_sensor"
  >("science_scan");
  const [modalityFocus, setModalityFocus] = useState<
    "multimodal" | "graphics" | "audio" | "images" | "text"
  >("multimodal");
  const [morphologyPackPolicy, setMorphologyPackPolicy] =
    useState<MorphologyPackPolicy>("plus_3");
  const [morphologyLanguages, setMorphologyLanguages] = useState<string[]>([
    "",
    "",
    "",
  ]);
  const [specialUseMorphologyLanguage, setSpecialUseMorphologyLanguage] =
    useState("");
  const [allowRoughInterpretation, setAllowRoughInterpretation] =
    useState(true);
  const [analysisModelSelections, setAnalysisModelSelections] = useState<
    Record<string, string>
  >({});
  const [modelSelectionPersistenceNote, setModelSelectionPersistenceNote] =
    useState("");
  const [applyFaceAnonymization, setApplyFaceAnonymization] = useState(false);
  const [faceMessageStyle, setFaceMessageStyle] = useState<
    "plain" | "starfleet"
  >("plain");
  const [faceRequiresPersonDetection, setFaceRequiresPersonDetection] =
    useState(false);
  const [expressionPreviewCount, setExpressionPreviewCount] = useState([4]);

  const [videoId, setVideoId] = useState("");

  const [analysisProgress, setAnalysisProgress] = useState(0);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisData, setAnalysisData] = useState<AnalysisData | null>(null);
  const [parsimoniousRuntime, setParsimoniousRuntime] = useState<any | null>(null);
  const [parsimoniousRuntimeLoading, setParsimoniousRuntimeLoading] = useState(false);
  const [parsimoniousRuntimeError, setParsimoniousRuntimeError] = useState("");
  const [activeVisualView, setActiveVisualView] =
    useState<VisualWorkspaceView>("cinematic");
  const [activeVisualCueInspector, setActiveVisualCueInspector] =
    useState<string>("");
  const [visualCuePage, setVisualCuePage] = useState(0);
  const [openCinematicSections, setOpenCinematicSections] = useState<
    Record<string, boolean>
  >({
    "shot-size": true,
  });
  const [activeCinematicCorrectionId, setActiveCinematicCorrectionId] =
    useState<string | null>(null);
  const [activeCinematicCorrectionValue, setActiveCinematicCorrectionValue] =
    useState("");
  const [cinematicContextMenu, setCinematicContextMenu] = useState<{
    x: number;
    y: number;
    entry: CinematicTimelineEntry;
  } | null>(null);
  const [cinematicActionMessage, setCinematicActionMessage] = useState("");
  const [cinematicMatcherEntry, setCinematicMatcherEntry] =
    useState<CinematicTimelineEntry | null>(null);
  const [cinematicMatcherResult, setCinematicMatcherResult] =
    useState<EvidenceProliferationMatch | null>(null);
  const [cinematicMatcherBusy, setCinematicMatcherBusy] = useState(false);
  const [cinematicMeaningRefreshBusy, setCinematicMeaningRefreshBusy] = useState(false);
  const [cinematicMeaningReceipt, setCinematicMeaningReceipt] = useState<{
    shot_boundary_interval: number;
    measured_visual_tone: number;
    complete: boolean;
  } | null>(null);
  const [pendingShotSizeTimestamp, setPendingShotSizeTimestamp] = useState("");
  const [shotAdditionSelectKey, setShotAdditionSelectKey] = useState(0);
  const [currentVideoTime, setCurrentVideoTime] = useState(0);
  const [forensicMode, setForensicMode] = useState<
    "science_grade" | "forensic_accuracy"
  >("science_grade");
  const [forensicStart, setForensicStart] = useState("");
  const [forensicEnd, setForensicEnd] = useState("");
  const [forensicRequestedFps, setForensicRequestedFps] = useState("");
  const [forensicReason, setForensicReason] = useState("");
  const [forensicRegionEnabled, setForensicRegionEnabled] = useState(false);
  const [forensicRegion, setForensicRegion] = useState({
    x: "",
    y: "",
    w: "",
    h: "",
  });
  const [forensicRegionIntent, setForensicRegionIntent] =
    useState<ForensicRoiIntent>("identification");
  const [forensicRegionTrack, setForensicRegionTrack] = useState<
    ForensicRenderRegionKeyframe[]
  >([]);
  const [forensicJobs, setForensicJobs] = useState<ForensicRenderJob[]>([]);
  const [forensicJobsLoading, setForensicJobsLoading] = useState(false);
  const [forensicJobsError, setForensicJobsError] = useState<string | null>(null);
  const [forensicCreating, setForensicCreating] = useState(false);
  const [sourceSamples, setSourceSamples] = useState<SourceSample[]>([]);
  const [sourceSamplesLoading, setSourceSamplesLoading] = useState(false);
  const [sourceSampleCreating, setSourceSampleCreating] = useState(false);
  const [sourceSampleType, setSourceSampleType] = useState<
    "visual" | "audio" | "visual_audio"
  >("visual_audio");
  const [sourceSampleLabel, setSourceSampleLabel] = useState("");
  const [sourceSamplePurpose, setSourceSamplePurpose] = useState("");
  const [forensicOpenAsset, setForensicOpenAsset] =
    useState<ForensicOpenAsset | null>(null);
  const [forensicSourceMarks, setForensicSourceMarks] =
    useState<SingleSourceMarks>({});
  const [forensicRegionSource, setForensicRegionSource] = useState("");

  const lastObjectUrl = React.useRef<string | null>(null);
  const pollingIntervalRef = React.useRef<NodeJS.Timeout | null>(null);
  const [metadata, setMetadata] = useState<VideoMetadata | null>(null);
  const [blobMissing, setBlobMissing] = useState<boolean>(false);

  // CVAT task/job state
  const [taskID, setTaskId] = useState<number | undefined>();
  const [jobReady, setJobReady] = useState(false);
  const [isPolling, setIsPolling] = useState(false);
  const [morphologySearch, setMorphologySearch] = useState("");
  const [morphologyCatalog, setMorphologyCatalog] = useState<
    MorphologyCatalogItem[]
  >([]);
  const [morphologyCatalogLoading, setMorphologyCatalogLoading] =
    useState(false);
  const [morphologyCatalogError, setMorphologyCatalogError] = useState<
    string | null
  >(null);
  const [aiAgentManifest, setAiAgentManifest] =
    useState<AiAgentFeatureStarterManifest | null>(null);
  const [aiAgentManifestLoading, setAiAgentManifestLoading] = useState(false);
  const [aiAgentManifestError, setAiAgentManifestError] = useState<
    string | null
  >(null);
  const [aiAgentManifestWriteNote, setAiAgentManifestWriteNote] = useState("");
  const [aiAgentManifestWriting, setAiAgentManifestWriting] = useState(false);
  const [aiAgentReportDraftNote, setAiAgentReportDraftNote] = useState("");
  const [aiAgentReportDraftWriting, setAiAgentReportDraftWriting] =
    useState(false);
  const [aiToolsRole, setAiToolsRole] = useState(
    "workflow_cost_quality_optimization",
  );
  const [aiToolsRequest, setAiToolsRequest] = useState("");
  const [aiToolsEvidenceRefs, setAiToolsEvidenceRefs] = useState("");
  const [aiToolsExpectedCost, setAiToolsExpectedCost] = useState("low");
  const [aiToolsSuggestion, setAiToolsSuggestion] =
    useState<AiToolsAssistantSuggestion | null>(null);
  const [aiToolsPlan, setAiToolsPlan] = useState<AiToolsAssistancePlan | null>(null);
  const [aiToolsGrant, setAiToolsGrant] = useState<AiToolsAssistanceGrant | null>(null);
  const [aiToolsRun, setAiToolsRun] = useState<AiToolsAssistanceRun | null>(null);
  const [aiToolsSuggestionLoading, setAiToolsSuggestionLoading] = useState(false);
  const [aiToolsPlanLoading, setAiToolsPlanLoading] = useState(false);
  const [aiToolsGrantLoading, setAiToolsGrantLoading] = useState(false);
  const [aiToolsRunLoading, setAiToolsRunLoading] = useState(false);
  const [aiToolsPlanReviewed, setAiToolsPlanReviewed] = useState(false);
  const [aiToolsProviders, setAiToolsProviders] = useState<AiToolsProviderProfile[]>([]);
  const [aiToolsProviderId, setAiToolsProviderId] = useState("local_datascene");
  const [aiToolsSuggestionError, setAiToolsSuggestionError] = useState("");
  const [showMorphologyRecords, setShowMorphologyRecords] = useState(false);
  const [showFaceRecords, setShowFaceRecords] = useState(false);
  const [showLanguageRecords, setShowLanguageRecords] = useState(false);
  const [showMissionRecords, setShowMissionRecords] = useState(false);
  const [showExpressionRecords, setShowExpressionRecords] = useState(false);
  const [activeWorkspace, setActiveWorkspace] =
    useState<ToolsWorkspace>("analysis");
  const [activeAnnotationPlugin, setActiveAnnotationPlugin] =
    useState<AnnotationPluginView>("menu");

  useEffect(() => {
    const saved = readMorphologyConfiguration();
    if (!saved) return;
    setMorphologyPackPolicy(saved.policy);
    setMorphologyLanguages([...saved.languages, "", ""].slice(0, 3));
    setSpecialUseMorphologyLanguage(saved.specialUseLanguage);
    setAllowRoughInterpretation(saved.allowRoughInterpretation);
  }, []);

  useEffect(() => {
    try {
      const projectId = activeProjectScopeId() || "catalogue";
      const key = `${ANALYSIS_MODEL_SELECTIONS_KEY_PREFIX}.${encodeURIComponent(projectId)}`;
      const raw = getBrowserStorageItem(key);
      setAnalysisModelSelections(
        compactModelSelections(raw ? JSON.parse(raw) : {}),
      );
    } catch {
      setAnalysisModelSelections({});
    }
  }, []);

  const updateAnalysisModelSelection = React.useCallback(
    (featureId: string, candidateName: string) => {
      setAnalysisModelSelections((current) => {
        const next = { ...current, [featureId]: candidateName };
        if (featureId === "object_detection") {
          const analystLicensedChoice = ["Ultralytics YOLOv8n", "YOLO-NAS"].includes(candidateName);
          if (analystLicensedChoice) {
            next.object_detection_license_choice = candidateName;
            next.object_detection_license_authority = "analyst_explicit_selection";
            next.object_detection_selection_source = "analyst_research_choice";
          } else {
            delete next.object_detection_license_choice;
            delete next.object_detection_license_authority;
            next.object_detection_selection_source = "analyst_explicit_selection";
          }
        }
        const projectId = activeProjectScopeId() || "catalogue";
        const key = `${ANALYSIS_MODEL_SELECTIONS_KEY_PREFIX}.${encodeURIComponent(projectId)}`;
        const persistence = persistModelSelections(key, next);
        setModelSelectionPersistenceNote(
          persistence === "local"
            ? ""
            : persistence === "session"
              ? "Browser storage is full. Model choices remain active for this tab and the Tools panel remains operational."
              : "Browser storage is full. Model choices remain active in this panel until it is closed.",
        );
        return next;
      });
    },
    [],
  );

  const workspaceOptions: Array<{ key: ToolsWorkspace; label: string }> = [
    { key: "ai_agent", label: "AI Agent processes" },
    { key: "analysis", label: "Analysis setup" },
    { key: "annotation", label: "Annotation workspace" },
    { key: "expression", label: "Expression records" },
    { key: "face", label: "Face records" },
    { key: "forensic", label: "Forensic render" },
    { key: "language", label: "Language records" },
    { key: "mission", label: "Mission records" },
    { key: "morphology", label: "Morphology catalog" },
    { key: "visual", label: "Visual cues" },
  ];

  const activateWorkspaceSection = (section: ToolsWorkspace) => {
    if (section !== "annotation") {
      setActiveAnnotationPlugin("menu");
    }

    if (section === "analysis") {
      setActiveWorkspace("analysis");
      return;
    }
    if (section === "annotation") {
      setActiveWorkspace("annotation");
      return;
    }
    if (section === "visual") {
      setActiveWorkspace("visual");
      setActiveVisualView("cinematic");
      return;
    }
    if (section === "morphology") {
      setActiveWorkspace("morphology");
      setShowMorphologyRecords(true);
      window.setTimeout(() => {
        morphologySectionRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 80);
      return;
    }
    if (section === "face") {
      setActiveWorkspace("face");
      setShowFaceRecords(true);
      window.setTimeout(() => {
        faceSectionRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 80);
      return;
    }
    if (section === "language") {
      setActiveWorkspace("language");
      setShowLanguageRecords(true);
      window.setTimeout(() => {
        languageSectionRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 80);
      return;
    }
    if (section === "mission") {
      setActiveWorkspace("mission");
      setShowMissionRecords(true);
      window.setTimeout(() => {
        missionSectionRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 80);
      return;
    }
    if (section === "expression") {
      setActiveWorkspace("expression");
      setShowExpressionRecords(true);
      return;
    }
    if (section === "forensic") {
      setActiveWorkspace("forensic");
      return;
    }
    if (section === "ai_agent") {
      setActiveWorkspace("ai_agent");
    }
  };

  const expressionAggregate = React.useMemo(() => {
    const samples = analysisData?.expressionResults ?? [];
    const counts = new Map<string, number>();

    for (const sample of samples) {
      if (!sample?.dominant_emotion) continue;
      counts.set(
        sample.dominant_emotion,
        (counts.get(sample.dominant_emotion) ?? 0) + 1,
      );
    }

    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [analysisData]);

  const expressionTimeline = React.useMemo(() => {
    const samples = analysisData?.expressionResults ?? [];
    return samples
      .filter((sample: ExpressionSample) => sample?.dominant_emotion)
      .slice(0, expressionPreviewCount[0] ?? 4);
  }, [analysisData, expressionPreviewCount]);

  const aiAgentProcessSummary = React.useMemo(() => {
    const features = aiAgentManifest?.features ?? [];
    let coreCompatible = 0;
    let isolated = 0;
    for (const feature of features) {
      for (const candidate of feature.candidates ?? []) {
        if (candidate.core_compatible) {
          coreCompatible += 1;
        } else if (candidate.license_policy === "isolate_or_avoid") {
          isolated += 1;
        }
      }
    }
    return { featureCount: features.length, coreCompatible, isolated };
  }, [aiAgentManifest]);

  const openMicroExpressionForensicSample = React.useCallback(
    (sample: ExpressionSample) => {
      const bbox = sample?.bbox;
      if (
        !videoId ||
        !bbox ||
        bbox.x === undefined ||
        bbox.y === undefined ||
        bbox.w === undefined ||
        bbox.h === undefined
      ) {
        setForensicJobsError(
          "This expression sample does not include a face region for forensic rendering.",
        );
        return;
      }

      const window = buildMicroExpressionWindow(sample.timestamp);
      setActiveWorkspace("forensic");
      setForensicRegionEnabled(true);
      setForensicRegionIntent("micro_expression");
      setForensicRegion({
        x: String(bbox.x),
        y: String(bbox.y),
        w: String(bbox.w),
        h: String(bbox.h),
      });
      setForensicStart(window.start.toFixed(3));
      setForensicEnd(window.end.toFixed(3));
      setForensicRegionTrack([
        {
          time: Number(sample.timestamp.toFixed(3)),
          region: {
            x: Number(bbox.x),
            y: Number(bbox.y),
            w: Number(bbox.w),
            h: Number(bbox.h),
          },
          intent: "micro_expression",
          note: sample.dominant_emotion
            ? `Expression sample: ${sample.dominant_emotion}`
            : "Expression sample",
        },
      ]);
      setForensicReason(
        [
          "Micro-granular Expression ROI",
          sample.dominant_emotion ? sample.dominant_emotion : null,
          `${formatSeconds(window.start)}-${formatSeconds(window.end)}`,
        ]
          .filter(Boolean)
          .join(" / "),
      );
      setForensicJobsError(null);
      openSharedVideoAtTime(videoId, sample.timestamp);
    },
    [videoId],
  );

  const manualCinematicAnnotations =
    analysisData?.manualAnnotationsByCategory?.["Cinematic Cues"] ?? [];
  const manualSceneAnnotations =
    analysisData?.manualAnnotationsByCategory?.Scene ?? [];
  const manualActionAnnotations =
    analysisData?.manualAnnotationsByCategory?.Action ?? [];
  const manualIdentificationAnnotations =
    analysisData?.manualAnnotationsByCategory?.Identification ?? [];

  const motionSceneBasis = analysisData?.metadata?.motionSceneBasis;
  const measuredShotBoundaries = React.useMemo(
    () => motionSceneBasis?.shotBoundaries?.intervals ?? [],
    [motionSceneBasis?.shotBoundaries?.intervals],
  );
  const spatialToneSamples = React.useMemo(
    () => analysisData?.metadata?.spatialToneScan?.samples ?? [],
    [analysisData?.metadata?.spatialToneScan?.samples],
  );
  const multimodalMeaningEvents = React.useMemo(() => {
    const artifact = analysisData?.multimodalMeaningStage1;
    return Array.isArray(artifact?.feature_events)
      ? (artifact.feature_events as Array<Record<string, unknown>>)
      : [];
  }, [analysisData?.multimodalMeaningStage1]);
  const measuredToneMeaningEvents = React.useMemo(
    () => multimodalMeaningEvents.filter((event) => event.feature_type === "measured_visual_tone"),
    [multimodalMeaningEvents],
  );
  const shotBoundaryMeaningEvents = React.useMemo(
    () => multimodalMeaningEvents.filter((event) => event.feature_type === "shot_boundary_interval"),
    [multimodalMeaningEvents],
  );
  const cinematicSourceCorrelations = React.useMemo(() => {
    if (!cinematicMatcherEntry) return null;
    const overlaps = (start: number, end: number) =>
      end >= cinematicMatcherEntry.start && start <= cinematicMatcherEntry.end;
    const transcript = (analysisData?.transcriptTimeline || analysisData?.transcript || [])
      .filter((segment) => overlaps(Number(segment.start || 0), Number(segment.end || segment.start || 0)))
      .slice(0, 6);
    const audio = (analysisData?.metadata?.audioEventIntervals?.intervals || [])
      .filter((event) => overlaps(Number(event.start || 0), Number(event.end || event.start || 0)))
      .slice(0, 6);
    const tone = [...spatialToneSamples]
      .sort((left, right) =>
        Math.abs(Number(left.timestamp || 0) - cinematicMatcherEntry.start) -
        Math.abs(Number(right.timestamp || 0) - cinematicMatcherEntry.start),
      )[0];
    return { transcript, audio, tone };
  }, [analysisData?.metadata?.audioEventIntervals?.intervals, analysisData?.transcript, analysisData?.transcriptTimeline, cinematicMatcherEntry, spatialToneSamples]);
  const boundedCinematicCandidates = React.useMemo(() => {
    if (!cinematicMatcherEntry) return [];
    return (cinematicMatcherResult?.candidates || []).filter((candidate) => {
      const start = Number(candidate.time?.start);
      const end = Number(candidate.time?.end ?? candidate.time?.start);
      return Number.isFinite(start) && Number.isFinite(end) &&
        end >= cinematicMatcherEntry.start && start <= cinematicMatcherEntry.end;
    });
  }, [cinematicMatcherEntry, cinematicMatcherResult?.candidates]);
  const adaptiveVisualSamples = React.useMemo(
    () => analysisData?.metadata?.adaptiveVisualScan?.samples ?? [],
    [analysisData?.metadata?.adaptiveVisualScan?.samples],
  );
  const activeVisualCueLabel =
    VISUAL_CUE_INSPECTOR_OPTIONS.find(
      ([key]) => key === activeVisualCueInspector,
    )?.[1] ?? "";
  const colorRegimeSamples = React.useMemo(
    () =>
      spatialToneSamples
        .map((sample) => ({
          timestamp: Number(sample.timestamp ?? 0),
          zone: sample.zones?.whole_frame,
        }))
        .filter((sample) => sample.zone),
    [spatialToneSamples],
  );
  const colorRegimeSummary = React.useMemo(() => {
    const zones = spatialToneSamples
      .map((sample) => sample.zones?.whole_frame)
      .filter((zone): zone is NonNullable<typeof zone> => Boolean(zone));
    if (!zones.length) return null;
    const dominantTones = zones.reduce<Record<string, number>>((counts, zone) => {
      const label = zone.dominant_tone || "unclassified";
      counts[label] = (counts[label] ?? 0) + 1;
      return counts;
    }, {});
    const mean = (field: "brightness" | "contrast" | "saturation") => {
      const values = zones
        .map((zone) =>
          field === "brightness"
            ? Number(zone.brightness ?? zone.brightness_value)
            : Number(zone[field]),
        )
        .filter(Number.isFinite);
      return values.length
        ? values.reduce((sum, value) => sum + value, 0) / values.length
        : null;
    };
    return {
      dominantTone:
        Object.entries(dominantTones).sort((left, right) => right[1] - left[1])[0]?.[0] ??
        "unclassified",
      brightness: mean("brightness"),
      contrast: mean("contrast"),
      saturation: mean("saturation"),
      sampleCount: zones.length,
    };
  }, [spatialToneSamples]);
  const adaptiveMotionEvidenceSamples = React.useMemo(
    () =>
      adaptiveVisualSamples.slice(1).map((sample) => ({
        timestamp: Number(sample.timestamp ?? 0),
        motion_label: sample.motion?.label || "measured visual change",
        activity_label: sample.motion?.label || "measured visual change",
        occupancy_shift: sample.motion?.changed_fraction,
        foreground_delta: sample.motion?.frame_delta,
        background_delta: undefined,
        frame_class: sample.frame_class,
        cadence: sample.cadence,
      })),
    [adaptiveVisualSamples],
  );
  const motionEvidenceSamples = React.useMemo(
    () =>
      motionSceneBasis?.motionEvidence?.samples?.length
        ? motionSceneBasis.motionEvidence.samples
        : adaptiveMotionEvidenceSamples,
    [adaptiveMotionEvidenceSamples, motionSceneBasis?.motionEvidence?.samples],
  );
  const motionEvidenceSummary = React.useMemo(() => {
    if (motionSceneBasis?.motionEvidence?.summary) {
      return motionSceneBasis.motionEvidence.summary;
    }
    if (!adaptiveMotionEvidenceSamples.length) return undefined;
    const distribution = adaptiveMotionEvidenceSamples.reduce<Record<string, number>>(
      (counts, sample) => {
        const label = sample.motion_label;
        counts[label] = (counts[label] ?? 0) + 1;
        return counts;
      },
      {},
    );
    const dominant_motion =
      Object.entries(distribution).sort((left, right) => right[1] - left[1])[0]?.[0] ??
      null;
    const occupancyValues = adaptiveMotionEvidenceSamples
      .map((sample) => Number(sample.occupancy_shift))
      .filter(Number.isFinite);
    return {
      sample_count: adaptiveMotionEvidenceSamples.length,
      dominant_motion,
      distribution,
      high_motion_samples: adaptiveMotionEvidenceSamples.filter(
        (sample) => Number(sample.foreground_delta ?? 0) >= 32,
      ).length,
      mean_occupancy_shift: occupancyValues.length
        ? occupancyValues.reduce((sum, value) => sum + value, 0) /
          occupancyValues.length
        : undefined,
    };
  }, [adaptiveMotionEvidenceSamples, motionSceneBasis?.motionEvidence?.summary]);
  const sceneSegmentSummary = motionSceneBasis?.sceneSegments?.summary;
  const matureSceneSegments = React.useMemo(
    () => matureSceneSegmentsFromAnalysis(analysisData),
    [analysisData],
  );
  const sceneSegmentSourceLabel = matureSceneSegmentSourceLabel(analysisData);
  const sceneSegments = React.useMemo(
    () => matureSceneSegments,
    [matureSceneSegments],
  );
  const effectiveSceneCount =
    Number(sceneSegmentSummary?.scene_count) || sceneSegments.length;
  const effectiveMeanSceneDuration = React.useMemo(() => {
    const recorded = Number(sceneSegmentSummary?.mean_scene_duration);
    if (Number.isFinite(recorded) && recorded > 0) return recorded;
    const durations = sceneSegments
      .map((segment) => Math.max(0, Number(segment.end) - Number(segment.start)))
      .filter((duration) => duration > 0);
    return durations.length
      ? durations.reduce((sum, duration) => sum + duration, 0) / durations.length
      : null;
  }, [sceneSegmentSummary?.mean_scene_duration, sceneSegments]);
  const notableMotionMoments = React.useMemo(() => {
    if (!motionEvidenceSamples.length) return [];
    const sorted = [...motionEvidenceSamples].sort(
      (left, right) =>
        (right.occupancy_shift ?? 0) - (left.occupancy_shift ?? 0) ||
        (right.foreground_delta ?? 0) - (left.foreground_delta ?? 0),
    );
    const unique: Array<(typeof motionEvidenceSamples)[number]> = [];
    for (const sample of sorted) {
      if (
        unique.some(
          (existing) => Math.abs((existing.timestamp ?? 0) - (sample.timestamp ?? 0)) < 0.5,
        )
      ) {
        continue;
      }
      unique.push(sample);
      if (unique.length >= 4) break;
    }
    return unique.sort((left, right) => (left.timestamp ?? 0) - (right.timestamp ?? 0));
  }, [motionEvidenceSamples]);
  const mergedSceneSegments = React.useMemo(
    () => mergeMicroScenes(sceneSegments),
    [sceneSegments],
  );
  const mergedScenePreview = React.useMemo(
    () => mergedSceneSegments.slice(0, 6),
    [mergedSceneSegments],
  );
  const sceneDensityLabel = React.useMemo(
    () =>
      classifySceneDensity(
        effectiveSceneCount,
        effectiveMeanSceneDuration ?? 0,
      ),
    [effectiveMeanSceneDuration, effectiveSceneCount],
  );
  const sceneBasisDescription = React.useMemo(
    () =>
      describeSceneBasis(
        effectiveSceneCount,
        effectiveMeanSceneDuration ?? 0,
      ),
    [effectiveMeanSceneDuration, effectiveSceneCount],
  );
  const motionBasisDescription = React.useMemo(
    () => describeMotionBasis(motionEvidenceSummary),
    [motionEvidenceSummary],
  );

  const analysisTierLabel = React.useMemo(() => {
    const labels = {
      quick_sweep: "Quick sweep",
      science_scan: "Science scan",
      forensic_sensor: "Forensic sensor",
    } as const;
    return labels[analysisTier];
  }, [analysisTier]);

  const modalityFocusLabel = React.useMemo(() => {
    const labels = {
      multimodal: "Multimodal",
      graphics: "Graphics",
      audio: "Audio",
      images: "Images",
      text: "Text",
    } as const;
    return labels[modalityFocus];
  }, [modalityFocus]);

  const morphologyPackLabel = React.useMemo(() => {
    const match = MORPHOLOGY_PACK_POLICY_OPTIONS.find(
      (option) => option.value === morphologyPackPolicy,
    );
    return match?.label || "English core";
  }, [morphologyPackPolicy]);

  const morphologySlotLimit = React.useMemo(
    () => morphologySlotCount(morphologyPackPolicy),
    [morphologyPackPolicy],
  );

  const selectedMorphologyLanguageLabels = React.useMemo(() => {
    return morphologyLanguages
      .filter(Boolean)
      .map(
        (code) =>
          MORPHOLOGY_LANGUAGE_OPTIONS.find((option) => option.code === code)?.label ||
          code,
      );
  }, [morphologyLanguages]);

  const filteredMorphologyCatalog = React.useMemo(() => {
    const needle = morphologySearch.trim().toLowerCase();
    if (!needle) {
      return morphologyCatalog;
    }

    return morphologyCatalog.filter((item) => {
      const haystacks = [
        item.code,
        item.name,
        item.spacy_model || "",
        ...(item.notes || []),
      ];
      return haystacks.some((value) => value.toLowerCase().includes(needle));
    });
  }, [morphologyCatalog, morphologySearch]);

  const morphologyLanguageOptions = React.useMemo(() => {
    const options = new Map(
      MORPHOLOGY_LANGUAGE_OPTIONS.map((item) => [item.code, item.label]),
    );
    morphologyCatalog.forEach((item) => options.set(item.code, item.name));
    return [...options.entries()]
      .map(([code, label]) => ({ code, label }))
      .sort((left, right) => left.label.localeCompare(right.label));
  }, [morphologyCatalog]);

  const stageLabel = React.useMemo(() => {
    const stage = metadata?.missionStage;
    const stageMap: Record<string, string> = {
      queued: "Queued",
      preflight: "Preflight",
      visual_scan: "Visual Sweep",
      visual_complete: "Visual Sweep Complete",
      audio_extract: "Audio Extraction",
      transcription: "Transcription",
      language_model: "Language Calibration",
      pos_analysis: "POS Analysis",
      quant_analysis: "Quant Analysis",
      audio_complete: "Audio Complete",
      complete: "Mission Complete",
      red_alert: "Red Alert",
    };
    return stage ? stageMap[stage] ?? stage : null;
  }, [metadata?.missionStage]);

  const missionLog = React.useMemo(() => {
    return [...(metadata?.eventLog || [])]
      .sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1))
      .slice(0, 6);
  }, [metadata?.eventLog]);

  const formatLogTimestamp = React.useCallback((value?: string) => {
    if (!value) return "";
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return value;
    return parsed.toLocaleString();
  }, []);

  const openVideoAtTime = React.useCallback(
    (nextTime: number, cueKey?: string) => {
      if (!videoId) return;
      const cueMap: Record<string, string> = {
        "shot-size": "shot",
        transition: "transition",
        movement: "motion",
        composition: "spatial",
        "subject-arrangement": "human",
      };
      const mappedCue = cueKey ? cueMap[cueKey] : undefined;
      eventBus.emit("videoIdChanged", videoId);
      openPanel("VideoPanel");
      const clockTicket = captureSourceClockNavigation(videoId);
      window.setTimeout(() => {
        if (!isCurrentSourceClockNavigation(clockTicket)) return;
        if (mappedCue) {
          eventBus.emit("visualCueOpen", mappedCue);
        }
        publishSourceTime(videoId, nextTime, clockTicket);
      }, 60);
      window.setTimeout(() => {
        if (!isCurrentSourceClockNavigation(clockTicket)) return;
        if (mappedCue) {
          eventBus.emit("visualCueOpen", mappedCue);
        }
        publishSourceTime(videoId, nextTime, clockTicket);
      }, 180);
    },
    [openPanel, videoId],
  );

  const loadForensicRenderJobs = React.useCallback(
    async (targetAnalysisId = videoId) => {
      if (!targetAnalysisId) {
        setForensicJobs([]);
        return;
      }

      try {
        setForensicJobsLoading(true);
        setForensicJobsError(null);
        const jobs = await apiService.listForensicRenderJobs(targetAnalysisId);
        setForensicJobs(
          [...jobs].sort((left, right) =>
            String(right.created_at || right.requested_at || "").localeCompare(
              String(left.created_at || left.requested_at || ""),
            ),
          ),
        );
      } catch (error) {
        setForensicJobsError(
          error instanceof Error
            ? error.message
            : "Forensic render jobs could not be loaded.",
        );
      } finally {
        setForensicJobsLoading(false);
      }
    },
    [videoId],
  );

  const loadSourceSamples = React.useCallback(
    async (targetAnalysisId = videoId) => {
      if (!targetAnalysisId) {
        setSourceSamples([]);
        return;
      }

      try {
        setSourceSamplesLoading(true);
        setForensicJobsError(null);
        const samples = await apiService.listSourceSamples(targetAnalysisId);
        setSourceSamples(
          [...samples].sort((left, right) =>
            String(right.created_at || "").localeCompare(String(left.created_at || "")),
          ),
        );
      } catch (error) {
        setForensicJobsError(
          error instanceof Error
            ? error.message
            : "Source samples could not be loaded.",
        );
      } finally {
        setSourceSamplesLoading(false);
      }
    },
    [videoId],
  );

  const setForensicWindowFromCurrentTime = React.useCallback(() => {
    const start = Math.max(0, currentVideoTime);
    setForensicStart(start.toFixed(3));
    setForensicEnd((start + 5).toFixed(3));
  }, [currentVideoTime]);

  const setForensicWindowFromMarks = React.useCallback(() => {
    if (
      typeof forensicSourceMarks.a !== "number" ||
      typeof forensicSourceMarks.b !== "number"
    ) {
      setForensicJobsError("Set Mark A and Mark B in the Video panel first.");
      return;
    }

    const start = Math.max(0, Math.min(forensicSourceMarks.a, forensicSourceMarks.b));
    const end = Math.max(forensicSourceMarks.a, forensicSourceMarks.b);
    if (end <= start) {
      setForensicJobsError("Mark A and Mark B need to define a non-empty window.");
      return;
    }

    setForensicJobsError(null);
    setForensicStart(start.toFixed(3));
    setForensicEnd(end.toFixed(3));
    openVideoAtTime(start);
  }, [forensicSourceMarks.a, forensicSourceMarks.b, openVideoAtTime]);

  const openForensicRoiTool = React.useCallback(() => {
    if (!videoId) return;
    const region = forensicRegionEnabled
      ? {
          x: Number(forensicRegion.x),
          y: Number(forensicRegion.y),
          w: Number(forensicRegion.w),
          h: Number(forensicRegion.h),
        }
      : null;
    eventBus.emit("videoIdChanged", videoId);
    openPanel("VideoPanel");
    window.setTimeout(() => {
      eventBus.emit("videoIdChanged", videoId);
      eventBus.emit("forensicRoiToolOpen", {
        intent: forensicRegionIntent,
        region:
          region &&
          Number.isFinite(region.x) &&
          Number.isFinite(region.y) &&
          Number.isFinite(region.w) &&
          Number.isFinite(region.h) &&
          region.w > 0 &&
          region.h > 0
            ? region
            : undefined,
        time: currentVideoTime,
      });
    }, 60);
  }, [
    currentVideoTime,
    forensicRegion,
    forensicRegionEnabled,
    forensicRegionIntent,
    openPanel,
    videoId,
  ]);

  const addForensicRegionKeyframe = React.useCallback(
    (timeOverride?: number) => {
      const region = {
        x: Number(forensicRegion.x),
        y: Number(forensicRegion.y),
        w: Number(forensicRegion.w),
        h: Number(forensicRegion.h),
      };
      const keyframeTime =
        typeof timeOverride === "number"
          ? timeOverride
          : currentVideoTime;
      if (
        !Number.isFinite(region.x) ||
        !Number.isFinite(region.y) ||
        !Number.isFinite(region.w) ||
        !Number.isFinite(region.h) ||
        region.w <= 0 ||
        region.h <= 0
      ) {
        setForensicJobsError("Draw or enter a valid ROI before adding a keyframe.");
        return;
      }
      const nextKeyframe: ForensicRenderRegionKeyframe = {
        time: Number(Math.max(0, keyframeTime).toFixed(3)),
        region,
        intent: forensicRegionIntent,
      };
      setForensicRegionTrack((current) => {
        const withoutSameTime = current.filter(
          (item) => Math.abs(item.time - nextKeyframe.time) > 0.0005,
        );
        return [...withoutSameTime, nextKeyframe].sort((left, right) => left.time - right.time);
      });
      setForensicJobsError(null);
    },
    [currentVideoTime, forensicRegion, forensicRegionIntent, forensicStart],
  );

  const trimForensicEndToCurrentTime = React.useCallback(() => {
    const start = parseSecondsInput(forensicStart);
    const end = Number(Math.max(0, currentVideoTime).toFixed(3));
    if (start !== null && end <= start) {
      setForensicJobsError("Current time must be after the render start.");
      return;
    }
    setForensicEnd(end.toFixed(3));
    setForensicJobsError(null);
  }, [currentVideoTime, forensicStart]);

  const fitForensicWindowToRoiKeyframes = React.useCallback(() => {
    if (forensicRegionTrack.length === 0) {
      setForensicJobsError("Save at least one ROI keyframe first.");
      return;
    }
    const times = forensicRegionTrack
      .map((item) => Number(item.time))
      .filter(Number.isFinite);
    if (times.length === 0) {
      setForensicJobsError("ROI keyframes do not contain valid timestamps.");
      return;
    }
    const start = Math.min(...times);
    const end = Math.max(...times);
    setForensicStart(start.toFixed(3));
    setForensicEnd((end > start ? end : start + 0.125).toFixed(3));
    setForensicJobsError(null);
  }, [forensicRegionTrack]);

  const openRenderForNativeAnnotation = React.useCallback(
    (job: ForensicRenderJob) => {
      if (!job?.analysis_id) return;
      setForensicStart(String(job.time_start ?? ""));
      setForensicEnd(String(job.time_end ?? ""));
      if (job.region) {
        setForensicRegionEnabled(true);
        setForensicRegion({
          x: String(job.region.x),
          y: String(job.region.y),
          w: String(job.region.w),
          h: String(job.region.h),
        });
      }
      setForensicRegionIntent(
        (job.region_intent as ForensicRoiIntent) || forensicRegionIntent,
      );
      setForensicRegionTrack(job.region_track || []);
      openVideoAtTime(job.time_start ?? 0);
      window.setTimeout(() => {
        eventBus.emit("nativeAnnotationOpen", null);
        if (job.region) {
          eventBus.emit("forensicRegionDraftOpen", {
            videoId: job.analysis_id,
            time: job.time_start,
            region: job.region,
          });
        }
      }, 80);
    },
    [forensicRegionIntent, openVideoAtTime],
  );

  const createForensicRenderJob = React.useCallback(async () => {
    if (!videoId || forensicCreating) return;

    const timeStart = parseSecondsInput(forensicStart);
    const timeEnd = parseSecondsInput(forensicEnd);
    if (timeStart === null || timeEnd === null || timeEnd <= timeStart) {
      setForensicJobsError("Use a valid time window with end after start.");
      return;
    }

    const requestedFps = forensicRequestedFps.trim()
      ? Number(forensicRequestedFps)
      : undefined;
    if (
      requestedFps !== undefined &&
      (!Number.isFinite(requestedFps) || requestedFps <= 0)
    ) {
      setForensicJobsError("Requested FPS must be a positive number.");
      return;
    }

    const region = forensicRegionEnabled
      ? {
          x: Number(forensicRegion.x),
          y: Number(forensicRegion.y),
          w: Number(forensicRegion.w),
          h: Number(forensicRegion.h),
        }
      : null;

    if (
      region &&
      (!Number.isFinite(region.x) ||
        !Number.isFinite(region.y) ||
        !Number.isFinite(region.w) ||
        !Number.isFinite(region.h) ||
        region.w <= 0 ||
        region.h <= 0)
    ) {
      setForensicJobsError("Static region needs numeric x, y, width, and height.");
      return;
    }

    try {
      setForensicCreating(true);
      setForensicJobsError(null);
      const job = await apiService.createForensicRenderJob(videoId, {
        mode: forensicMode,
        time_start: timeStart,
        time_end: timeEnd,
        requested_fps: requestedFps,
        region,
        region_intent: forensicRegionEnabled ? forensicRegionIntent : undefined,
        region_track:
          forensicRegionEnabled && forensicRegionTrack.length > 0
            ? forensicRegionTrack
            : undefined,
        reason:
          forensicReason.trim() ||
          (forensicRegionEnabled
            ? buildForensicDefaultReason(forensicRegionIntent, timeStart, timeEnd)
            : undefined),
        requested_by: "vaa1_frontend",
      });
      setForensicJobs((current) => [job, ...current]);
      setForensicOpenAsset({ kind: "render", job });
    } catch (error) {
      setForensicJobsError(
        error instanceof Error
          ? error.message
          : "Forensic render job could not be created.",
      );
    } finally {
      setForensicCreating(false);
    }
  }, [
    forensicCreating,
    forensicEnd,
    forensicMode,
    forensicReason,
    forensicRegion,
    forensicRegionEnabled,
    forensicRegionIntent,
    forensicRegionTrack,
    forensicRequestedFps,
    forensicStart,
    videoId,
  ]);

  const createSourceSample = React.useCallback(async () => {
    if (!videoId || sourceSampleCreating) return;

    const timeStart = parseSecondsInput(forensicStart);
    const timeEnd = parseSecondsInput(forensicEnd);
    if (timeStart === null || timeEnd === null || timeEnd <= timeStart) {
      setForensicJobsError("Use a valid time window with end after start.");
      return;
    }

    const region = forensicRegionEnabled
      ? {
          x: Number(forensicRegion.x),
          y: Number(forensicRegion.y),
          w: Number(forensicRegion.w),
          h: Number(forensicRegion.h),
        }
      : null;

    if (
      region &&
      (!Number.isFinite(region.x) ||
        !Number.isFinite(region.y) ||
        !Number.isFinite(region.w) ||
        !Number.isFinite(region.h) ||
        region.w <= 0 ||
        region.h <= 0)
    ) {
      setForensicJobsError("Static region needs numeric x, y, width, and height.");
      return;
    }

    try {
      setSourceSampleCreating(true);
      setForensicJobsError(null);
      const sample = await apiService.createSourceSample(videoId, {
        sample_type: sourceSampleType,
        time_start: timeStart,
        time_end: timeEnd,
        region,
        label: sourceSampleLabel.trim() || undefined,
        purpose: sourceSamplePurpose.trim() || undefined,
        requested_by: "vaa1_frontend",
      });
      setSourceSamples((current) => [sample, ...current]);
      if (sample.visual) {
        setForensicOpenAsset({ kind: "sample", sample, assetType: "visual" });
      } else if (sample.audio) {
        setForensicOpenAsset({ kind: "sample", sample, assetType: "audio" });
      }
    } catch (error) {
      setForensicJobsError(
        error instanceof Error ? error.message : "Source sample could not be created.",
      );
    } finally {
      setSourceSampleCreating(false);
    }
  }, [
    forensicEnd,
    forensicRegion,
    forensicRegionEnabled,
    forensicStart,
    sourceSampleCreating,
    sourceSampleLabel,
    sourceSamplePurpose,
    sourceSampleType,
    videoId,
  ]);

  const getForensicOpenAssetTitle = React.useCallback(() => {
    if (!forensicOpenAsset) {
      return "No artifact open";
    }
    if (forensicOpenAsset.kind === "render") {
      const { job } = forensicOpenAsset;
      return buildForensicJobLedgerTitle(job);
    }
    const { sample, assetType } = forensicOpenAsset;
    return `${assetType === "visual" ? "Visual" : "Audio"} sample ${sample.sample_id}`;
  }, [forensicOpenAsset]);

  const getForensicOpenAssetUrl = React.useCallback(() => {
    if (!forensicOpenAsset) {
      return "";
    }
    if (forensicOpenAsset.kind === "render") {
      return apiService.getForensicRenderDownloadUrl(
        forensicOpenAsset.job.analysis_id,
        forensicOpenAsset.job.render_job_id,
      );
    }
    return apiService.getSourceSampleAssetUrl(
      forensicOpenAsset.sample.analysis_id,
      forensicOpenAsset.sample.sample_id,
      forensicOpenAsset.assetType,
    );
  }, [forensicOpenAsset]);

  const getCorrectedCinematicEntry = React.useCallback(
    (entry: CinematicTimelineEntry) => {
      const overrides = analysisData?.annotationCorrections?.label_overrides || [];
      const matchingRule = overrides.find((rule) => {
        if (rule?.modality !== "cinematic") return false;
        if (!String(rule?.raw_value || "").trim().toLowerCase().startsWith(`${entry.key}:`)) return false;
        return (
          Number(rule?.target_start_timestamp) === Number(entry.start) &&
          Number(rule?.target_end_timestamp) === Number(entry.end)
        );
      });
      const value = matchingRule?.corrected_value?.trim() || entry.label;
      return normalizeCinematicLabel(value, entry.key);
    },
    [analysisData?.annotationCorrections?.label_overrides],
  );

  const saveCinematicCorrection = React.useCallback(
    async (entry: CinematicTimelineEntry, explicitValue?: string) => {
      if (!videoId) return;
      const currentLabel = getCorrectedCinematicEntry(entry);
      const correctedValue = explicitValue?.trim();
      if (!correctedValue) {
        setActiveCinematicCorrectionId(cinematicEntryId(entry));
        setActiveCinematicCorrectionValue(currentLabel);
        setCinematicContextMenu(null);
        return;
      }
      if (!correctedValue || correctedValue.trim() === currentLabel.trim()) {
        setActiveCinematicCorrectionId(null);
        setActiveCinematicCorrectionValue("");
        return;
      }

      const filteredOverrides = (analysisData?.annotationCorrections?.label_overrides || []).filter(
        (rule) =>
          !(
            rule?.modality === "cinematic" &&
            String(rule?.raw_value || "").trim().toLowerCase().startsWith(`${entry.key}:`) &&
            Number(rule?.target_start_timestamp) === Number(entry.start) &&
            Number(rule?.target_end_timestamp) === Number(entry.end)
          ),
      );
      const rawValue = `${entry.key}:${entry.label}`;
      const nextCorrections = mergeCorrectionRule(
        {
          ...(analysisData?.annotationCorrections || {}),
          label_overrides: filteredOverrides,
        },
        buildCorrectionRule("cinematic", rawValue, correctedValue.trim(), "", {
          targetStartTimestamp: entry.start,
          targetEndTimestamp: entry.end,
          targetTimestamp: entry.start,
        }),
      );
      await VideoService.saveAnnotationCorrections(videoId, nextCorrections);
      const refreshed = await VideoService.refreshAnalysis(videoId);
      setAnalysisData(refreshed);
      setActiveCinematicCorrectionId(null);
      setActiveCinematicCorrectionValue("");
      broadcastAnalysisCorrectionRefresh(videoId);
    },
    [analysisData?.annotationCorrections, getCorrectedCinematicEntry, videoId],
  );

  useEffect(() => {
    if (!cinematicContextMenu) return;
    const closeMenu = () => setCinematicContextMenu(null);
    window.addEventListener("pointerdown", closeMenu);
    window.addEventListener("blur", closeMenu);
    return () => {
      window.removeEventListener("pointerdown", closeMenu);
      window.removeEventListener("blur", closeMenu);
    };
  }, [cinematicContextMenu]);

  const copyCinematicEvidence = React.useCallback((entry: CinematicTimelineEntry) => {
    const content = {
      schema: "vaa1.cinematic_evidence_clipboard.v1",
      analysis_id: videoId,
      evidence_type: entry.key,
      label: getCorrectedCinematicEntry(entry),
      source_interval: { start: entry.start, end: entry.end },
      authority: entry.origin || "derived",
      evidence_ref: `artifact:${entry.key}#${cinematicEntryId(entry)}`,
    };
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(JSON.stringify(content, null, 2)).catch(() => undefined);
    }
    setCinematicActionMessage("Evidence content copied with source interval and authority.");
  }, [getCorrectedCinematicEntry, videoId]);

  const runCinematicMatcher = React.useCallback(async (entry: CinematicTimelineEntry) => {
    if (!videoId) return;
    setCinematicMatcherEntry(entry);
    setCinematicMatcherBusy(true);
    setCinematicMatcherResult(null);
    setCinematicActionMessage("Matcher is finding source-linked constellations…");
    setCinematicContextMenu(null);
    try {
      const requestId = `cinematic-match:${Date.now()}:${cinematicEntryId(entry)}`;
      const result = await apiService.matchEvidenceProliferation(videoId, {
        request_id: requestId,
        created_at: new Date().toISOString(),
        video_id: videoId,
        evidence: {
          overlay_key: cinematicEntryId(entry),
          label: getCorrectedCinematicEntry(entry),
          source_label: entry.label,
          category: entry.key,
          source_panel: "ToolsPanel",
          interval: { start: entry.start, end: entry.end },
          evidence_refs: [`artifact:${entry.key}#${cinematicEntryId(entry)}`],
        },
        scope: "same_video_open_topology",
        target: entry.key === "shot-boundaries" ? "situation" : "visual_pattern",
        governance: {
          manual_correction_wins: true,
          source_anchor_required_for_promotion: true,
          candidate_only_until_decision: true,
          open_topology_som: true,
        },
      });
      setCinematicMatcherResult(result);
      const intervalCandidateCount = (result.candidates || []).filter((candidate) => {
        const start = Number(candidate.time?.start);
        const end = Number(candidate.time?.end ?? candidate.time?.start);
        return Number.isFinite(start) && Number.isFinite(end) &&
          end >= entry.start && start <= entry.end;
      }).length;
      setCinematicActionMessage(
        `Matcher found ${intervalCandidateCount} source-timed candidate(s) within this shot; ${result.candidates?.length || 0} global catalogue result(s) were inspected and excluded from the bounded view.`,
      );
    } catch (error) {
      setCinematicActionMessage(error instanceof Error ? error.message : "Matcher request failed.");
    } finally {
      setCinematicMatcherBusy(false);
    }
  }, [getCorrectedCinematicEntry, videoId]);

  const rebuildCinematicMeaning = React.useCallback(async () => {
    if (!videoId) return;
    setCinematicMeaningRefreshBusy(true);
    setCinematicActionMessage("Rebuilding governed matcher and second-order meaning artifacts…");
    try {
      const result = await apiService.refreshEvidenceProliferationMatcher(videoId, {
        request_limit: 12,
        candidate_limit: 25,
      });
      const projection = result.meaning_projection as {
        counts?: Record<string, unknown>;
        complete?: boolean;
      } | undefined;
      const receipt = {
        shot_boundary_interval: Number(projection?.counts?.shot_boundary_interval || 0),
        measured_visual_tone: Number(projection?.counts?.measured_visual_tone || 0),
        complete: projection?.complete === true,
      };
      setCinematicMeaningReceipt(receipt);
      const refreshed = await VideoService.refreshAnalysis(videoId);
      setAnalysisData(refreshed);
      const matchCount = Number(result.match_count || 0);
      const candidateCount = Number(result.candidate_count || 0);
      if (!receipt.complete) {
        throw new Error(
          `Rebuild incomplete: shot boundaries ${receipt.shot_boundary_interval}, measured visual tone ${receipt.measured_visual_tone}. No completion was recorded.`,
        );
      }
      setCinematicActionMessage(`Meaning rebuild verified: ${receipt.shot_boundary_interval} shot and ${receipt.measured_visual_tone} tone events projected as non-semantic measured evidence. Matcher reviewed ${matchCount} run(s) / ${candidateCount} candidate(s).`);
    } catch (error) {
      setCinematicActionMessage(error instanceof Error ? error.message : "Meaning rebuild failed.");
    } finally {
      setCinematicMeaningRefreshBusy(false);
    }
  }, [videoId]);

  const openCinematicTraceback = React.useCallback((entry: CinematicTimelineEntry) => {
    if (!videoId) return;
    const payload = {
      videoId,
      sourcePanel: "ToolsPanel",
      claim_id: `${videoId}:${cinematicEntryId(entry)}`,
      claim: getCorrectedCinematicEntry(entry),
      source_time: { start: entry.start, end: entry.end },
      evidence_refs: [`artifact:${entry.key}#${cinematicEntryId(entry)}`],
      authority: entry.origin || "derived measurement",
    };
    openPanel("TracebackDrawer", { payload });
    eventBus.emit("tracebackOpenRequested", payload);
    setCinematicContextMenu(null);
  }, [getCorrectedCinematicEntry, openPanel, videoId]);

  const saveCinematicShotAddition = React.useCallback(
    async (label: string) => {
      if (!videoId) return;
      const parsedTimestamp = Number.parseFloat(pendingShotSizeTimestamp);
      const targetTimestamp = Number.isFinite(parsedTimestamp)
        ? Math.max(0, parsedTimestamp)
        : Math.max(0, currentVideoTime);
      const filteredOverrides = (
        analysisData?.annotationCorrections?.label_overrides || []
      ).filter(
        (rule) =>
          !(
            rule?.modality === "cinematic" &&
            String(rule?.raw_value || "").trim().toLowerCase() ===
              "cinematic-add:shot-size" &&
            Number(rule?.target_timestamp) === Number(targetTimestamp)
          ),
      );
      const nextCorrections = mergeCorrectionRule(
        {
          ...(analysisData?.annotationCorrections || {}),
          label_overrides: filteredOverrides,
        },
        buildCorrectionRule(
          "cinematic",
          "cinematic-add:shot-size",
          label.trim(),
          "",
          {
            targetTimestamp,
            targetStartTimestamp: targetTimestamp,
            targetEndTimestamp: targetTimestamp,
          },
        ),
      );
      await VideoService.saveAnnotationCorrections(videoId, nextCorrections);
      const refreshed = await VideoService.refreshAnalysis(videoId);
      setAnalysisData(refreshed);
      setPendingShotSizeTimestamp(currentVideoTime.toFixed(1));
      setShotAdditionSelectKey((previous) => previous + 1);
      broadcastAnalysisCorrectionRefresh(videoId);
    },
    [
      analysisData?.annotationCorrections,
      currentVideoTime,
      pendingShotSizeTimestamp,
      videoId,
    ],
  );

  const deleteCinematicShotAddition = React.useCallback(
    async (entry: CinematicTimelineEntry) => {
      if (!videoId || entry.origin !== "analyst-added") return;
      const filteredOverrides = (
        analysisData?.annotationCorrections?.label_overrides || []
      ).filter(
        (rule) =>
          !(
            rule?.modality === "cinematic" &&
            String(rule?.raw_value || "").trim().toLowerCase() ===
              "cinematic-add:shot-size" &&
            Number(rule?.target_timestamp) === Number(entry.start) &&
            Number(rule?.target_end_timestamp ?? rule?.target_timestamp ?? entry.start) ===
              Number(entry.end)
          ),
      );
      const nextCorrections = {
        ...(analysisData?.annotationCorrections || {}),
        label_overrides: filteredOverrides,
      };
      await VideoService.saveAnnotationCorrections(videoId, nextCorrections);
      const refreshed = await VideoService.refreshAnalysis(videoId);
      setAnalysisData(refreshed);
      broadcastAnalysisCorrectionRefresh(videoId);
    },
    [analysisData?.annotationCorrections, videoId],
  );

  const cinematicTimelineSections = React.useMemo(() => {
    const clues = analysisData?.metadata?.cinematicClues;
    const sections: Array<{ key: string; label: string; entries: CinematicTimelineEntry[] }> = [];
    const mergeShotEntries = (entries: CinematicTimelineEntry[]) =>
      entries.sort((left, right) => {
        if (left.start !== right.start) return left.start - right.start;
        if (left.end !== right.end) return left.end - right.end;
        return left.label.localeCompare(right.label);
      });
    const addedShotSizeEntries: CinematicTimelineEntry[] = (
      analysisData?.annotationCorrections?.label_overrides || []
    )
      .filter(
        (rule) =>
          rule?.modality === "cinematic" &&
          String(rule?.raw_value || "").trim().toLowerCase() ===
            "cinematic-add:shot-size" &&
          String(rule?.corrected_value || "").trim(),
      )
      .map((rule) => {
        const timestamp =
          Number(rule?.target_timestamp) ||
          Number(rule?.target_start_timestamp) ||
          0;
        return {
          key: "shot-size",
          start: timestamp,
          end: Number(rule?.target_end_timestamp ?? timestamp),
          label: String(rule?.corrected_value || "").trim(),
          origin: "analyst-added",
        };
      });

    if (measuredShotBoundaries.length) {
      sections.push({
        key: "shot-boundaries",
        label: "Measured shot boundaries",
        entries: measuredShotBoundaries.map((interval, index) => ({
          key: "shot-boundaries",
          start: Number(interval.start ?? 0),
          end: Number(interval.end ?? interval.start ?? 0),
          label: `Shot ${index + 1} · ${Math.max(
            0,
            Number(interval.end ?? 0) - Number(interval.start ?? 0),
          ).toFixed(3)} s`,
          origin: "derived" as const,
        })),
      });
    }

    if (spatialToneSamples.length) {
      sections.push({
        key: "spatial-tone",
        label: "Measured visual tone",
        entries: spatialToneSamples.map((sample) => {
          const wholeFrame = sample.zones?.whole_frame;
          return {
            key: "spatial-tone",
            start: Number(sample.timestamp ?? 0),
            end: Number(sample.timestamp ?? 0) + 1,
            label: [
              wholeFrame?.dominant_tone,
              wholeFrame?.brightness_band,
              typeof wholeFrame?.contrast === "number"
                ? `contrast ${wholeFrame.contrast.toFixed(1)}`
                : wholeFrame?.contrast_band,
              typeof wholeFrame?.luminance_entropy === "number"
                ? `entropy ${wholeFrame.luminance_entropy.toFixed(2)}`
                : null,
            ]
              .filter(Boolean)
              .join(" · ") || "Measured visual tone",
            origin: "derived" as const,
          };
        }),
      });
    }

    if (adaptiveVisualSamples.length > 1) {
      const adaptiveMotionEntries = compressCinematicSamples(
        "adaptive-motion",
        adaptiveVisualSamples.slice(1).map((sample) => ({
          timestamp: Number(sample.timestamp ?? 0),
          label: [
            sample.motion?.label || "measured visual change",
            typeof sample.motion?.changed_fraction === "number"
              ? `changed ${(sample.motion.changed_fraction * 100).toFixed(1)}%`
              : null,
            sample.cadence,
          ]
            .filter(Boolean)
            .join(" · "),
        })),
      );
      sections.push({
        key: "adaptive-motion",
        label: "Measured motion",
        entries: adaptiveMotionEntries,
      });
    }

    const shotIntervals =
      clues?.shotSize?.summary?.interval_summaries?.map((interval) => ({
        key: "shot-size",
        start: Number(interval.start ?? 0),
        end: Number(interval.end ?? interval.start ?? 0),
        label: normalizeCinematicLabel(
          String(interval.dominant_label || "unknown"),
          "shot-size",
        ),
        origin: "derived" as const,
      })) || [];
    if (shotIntervals.length) {
      sections.push({
        key: "shot-size",
        label: "Shot size",
        entries: mergeShotEntries([...shotIntervals, ...addedShotSizeEntries]),
      });
    } else {
      const shotEntries = clues
        ? compressCinematicSamples("shot-size", clues.shotSize?.samples)
        : [];
      if (shotEntries.length) {
        sections.push({
          key: "shot-size",
          label: "Shot size",
          entries: mergeShotEntries([...shotEntries, ...addedShotSizeEntries]),
        });
      } else {
        const personObjects = (analysisData?.rawDetectedObjects || []).filter(
          (item) => (item.class_name || item.raw_class_name || "").toLowerCase() === "person",
        );
        const estimatedWidth = Math.max(
          1920,
          ...personObjects.map((item) => Math.max(0, item.bbox?.x2 ?? 0)),
        );
        const estimatedHeight = Math.max(
          1080,
          ...personObjects.map((item) => Math.max(0, item.bbox?.y2 ?? 0)),
        );
        const byBucket = new Map<number, typeof personObjects>();
        for (const item of personObjects) {
          const bucket = Math.floor((item.timestamp || 0) / 5);
          const current = byBucket.get(bucket) || [];
          current.push(item);
          byBucket.set(bucket, current);
        }
        const fallbackEntries: CinematicTimelineEntry[] = [...byBucket.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(([bucket, items]) => {
            const dominant = items.reduce((best, current) => {
              const bestArea =
                Math.max(0, (best.bbox?.x2 ?? 0) - (best.bbox?.x1 ?? 0)) *
                Math.max(0, (best.bbox?.y2 ?? 0) - (best.bbox?.y1 ?? 0));
              const currentArea =
                Math.max(0, (current.bbox?.x2 ?? 0) - (current.bbox?.x1 ?? 0)) *
                Math.max(0, (current.bbox?.y2 ?? 0) - (current.bbox?.y1 ?? 0));
              return currentArea > bestArea ? current : best;
            }, items[0]);
            const width = Math.max(
              0,
              (dominant.bbox?.x2 ?? 0) - (dominant.bbox?.x1 ?? 0),
            );
            const height = Math.max(
              0,
              (dominant.bbox?.y2 ?? 0) - (dominant.bbox?.y1 ?? 0),
            );
            return {
              key: "shot-size",
              start: bucket * 5,
              end: bucket * 5 + 5,
              label: classifyCinematicShotSize(
                height / Math.max(estimatedHeight, 1),
                width / Math.max(estimatedWidth, 1),
              ),
              origin: "derived" as const,
            };
          });
        if (fallbackEntries.length) {
          sections.push({
            key: "shot-size",
            label: "Shot size",
            entries: mergeShotEntries([...fallbackEntries, ...addedShotSizeEntries]),
          });
        } else if (addedShotSizeEntries.length) {
          sections.push({
            key: "shot-size",
            label: "Shot size",
            entries: addedShotSizeEntries,
          });
        }
      }
    }

    if (clues) {
      const transitionEntries = compressCinematicSamples(
        "transition",
        clues.transitionClues?.samples,
      );
      if (transitionEntries.length) {
        sections.push({ key: "transition", label: "Transition", entries: transitionEntries });
      }

      const movementEntries = compressCinematicSamples("movement", clues.movementHint?.samples);
      if (movementEntries.length) {
        sections.push({ key: "movement", label: "Movement", entries: movementEntries });
      }

      const compositionEntries = compressCinematicSamples(
        "composition",
        clues.compositionHint?.samples,
      );
      if (compositionEntries.length) {
        sections.push({ key: "composition", label: "Composition", entries: compositionEntries });
      }

      const subjectArrangementEntries = compressCinematicSamples(
        "subject-arrangement",
        clues.subjectArrangementHint?.samples,
      );
      if (subjectArrangementEntries.length) {
        sections.push({
          key: "subject-arrangement",
          label: "Subject arrangement",
          entries: subjectArrangementEntries,
        });
      }
    }

    return sections;
  }, [
    analysisData?.annotationCorrections?.label_overrides,
    analysisData?.metadata?.cinematicClues,
    analysisData?.rawDetectedObjects,
    measuredShotBoundaries,
    adaptiveVisualSamples,
    spatialToneSamples,
  ]);
  const activeVisualCueEntries = React.useMemo<CinematicTimelineEntry[]>(() => {
    if (adaptiveVisualSamples.length) {
      if (activeVisualCueInspector === "frame") {
        return adaptiveVisualSamples.map((sample) => ({
          key: "frame",
          start: Number(sample.timestamp ?? 0),
          end: Number(sample.timestamp ?? 0),
          label: `${sample.frame_class || "unclassified frame"} · ${sample.cadence || "cadence unavailable"}`,
          origin: "derived",
        }));
      }
      if (activeVisualCueInspector === "lighting") {
        return adaptiveVisualSamples.map((sample) => ({
          key: "lighting",
          start: Number(sample.timestamp ?? 0),
          end: Number(sample.timestamp ?? 0),
          label: [
            sample.lighting?.event,
            typeof sample.lighting?.brightness === "number"
              ? `brightness ${sample.lighting.brightness.toFixed(1)}`
              : null,
            typeof sample.lighting?.brightness_delta === "number"
              ? `delta ${sample.lighting.brightness_delta.toFixed(1)}`
              : null,
            sample.cadence,
          ].filter(Boolean).join(" · "),
          origin: "derived",
        }));
      }
      if (activeVisualCueInspector === "motion") {
        return adaptiveVisualSamples.slice(1).map((sample) => ({
          key: "motion",
          start: Number(sample.timestamp ?? 0),
          end: Number(sample.timestamp ?? 0),
          label: [
            sample.motion?.label,
            typeof sample.motion?.frame_delta === "number"
              ? `delta ${sample.motion.frame_delta.toFixed(1)}`
              : null,
            typeof sample.motion?.changed_fraction === "number"
              ? `changed ${(sample.motion.changed_fraction * 100).toFixed(1)}%`
              : null,
            sample.cadence,
          ].filter(Boolean).join(" · "),
          origin: "derived",
        }));
      }
      if (activeVisualCueInspector === "transition") {
        return adaptiveVisualSamples.map((sample) => ({
          key: "transition",
          start: Number(sample.timestamp ?? 0),
          end: Number(sample.timestamp ?? 0),
          label: [
            sample.transition?.label,
            sample.transition?.candidate ? "candidate" : "non-candidate",
            sample.cadence,
          ].filter(Boolean).join(" · "),
          origin: "derived",
        }));
      }
      if (activeVisualCueInspector === "spatial") {
        return adaptiveVisualSamples.map((sample) => {
          const zones = Object.entries(sample.spatial_occupancy ?? {});
          const strongest = zones.sort(
            (left, right) =>
              Number(right[1].activity_occupancy ?? 0) -
              Number(left[1].activity_occupancy ?? 0),
          )[0];
          return {
            key: "spatial",
            start: Number(sample.timestamp ?? 0),
            end: Number(sample.timestamp ?? 0),
            label: strongest
              ? `${strongest[0].replaceAll("_", " ")} · activity ${(
                  Number(strongest[1].activity_occupancy ?? 0) * 100
                ).toFixed(1)}% · edges ${(
                  Number(strongest[1].edge_occupancy ?? 0) * 100
                ).toFixed(1)}% · ${sample.cadence || "cadence unavailable"}`
              : "No measured spatial occupancy",
            origin: "derived",
          };
        });
      }
    }
    const sectionKeys: Record<string, string[]> = {
      shot: ["shot-size"],
      spatial: ["composition"],
      human: ["subject-arrangement"],
      motion: ["movement"],
      transition: ["transition"],
    };
    const existing = (sectionKeys[activeVisualCueInspector] ?? [])
      .flatMap(
        (key) =>
          cinematicTimelineSections.find((section) => section.key === key)?.entries ?? [],
      );
    if (existing.length) return existing;

    if (activeVisualCueInspector === "frame") {
      return spatialToneSamples.map((sample) => ({
        key: "frame",
        start: Number(sample.timestamp ?? 0),
        end: Number(sample.timestamp ?? 0) + 1,
        label: sample.frame_class || "unclassified frame",
        origin: "derived",
      }));
    }
    if (activeVisualCueInspector === "tone") {
      return spatialToneSamples.map((sample) => {
        const zone = sample.zones?.whole_frame;
        return {
          key: "tone",
          start: Number(sample.timestamp ?? 0),
          end: Number(sample.timestamp ?? 0) + 1,
          label:
            [
              zone?.dominant_tone,
              zone?.brightness_band,
              zone?.saturation_band,
              typeof zone?.luminance_entropy === "number"
                ? `entropy ${zone.luminance_entropy.toFixed(2)}`
                : null,
            ]
              .filter(Boolean)
              .join(" · ") || "Measured tone sample",
          origin: "derived",
        };
      });
    }
    if (activeVisualCueInspector === "lighting") {
      return spatialToneSamples.map((sample) => {
        const zone = sample.zones?.whole_frame;
        return {
          key: "lighting",
          start: Number(sample.timestamp ?? 0),
          end: Number(sample.timestamp ?? 0) + 1,
          label:
            [
              zone?.brightness_band,
              typeof zone?.brightness === "number"
                ? `brightness ${zone.brightness.toFixed(1)}`
                : typeof zone?.brightness_value === "number"
                  ? `brightness ${zone.brightness_value.toFixed(1)}`
                  : null,
              typeof zone?.contrast === "number"
                ? `contrast ${zone.contrast.toFixed(1)}`
                : zone?.contrast_band,
            ]
              .filter(Boolean)
              .join(" · ") || "Measured lighting sample",
          origin: "derived",
        };
      });
    }
    if (activeVisualCueInspector === "text") {
      return (analysisData?.ocr ?? []).map((sample) => ({
        key: "text",
        start: Number(sample.timestamp ?? 0),
        end: Number(sample.timestamp ?? 0) + 1,
        label: sample.text || sample.rawText || "Detected text",
        origin: "derived",
      }));
    }

    const objectBasisKeys = new Set([
      "human",
      "margin",
      "corner",
      "depth",
      "clutter",
    ]);
    if (objectBasisKeys.has(activeVisualCueInspector)) {
      const objects = (analysisData?.rawDetectedObjects ?? []).filter((sample) =>
        activeVisualCueInspector === "human"
          ? (sample.class_name || sample.raw_class_name || "").toLowerCase() === "person"
          : true,
      );
      return objects.map((sample) => {
        const label = sample.class_name || sample.raw_class_name || "detected object";
        const bbox = sample.bbox;
        const geometry = bbox
          ? ` · box ${Number(bbox.x1 ?? 0).toFixed(0)},${Number(bbox.y1 ?? 0).toFixed(0)}–${Number(bbox.x2 ?? 0).toFixed(0)},${Number(bbox.y2 ?? 0).toFixed(0)}`
          : "";
        return {
          key: activeVisualCueInspector,
          start: Number(sample.timestamp ?? 0),
          end: Number(sample.timestamp ?? 0) + 1,
          label: `${label}${geometry}`,
          origin: "derived",
        };
      });
    }
    return [];
  }, [
    activeVisualCueInspector,
    adaptiveVisualSamples,
    analysisData?.ocr,
    analysisData?.rawDetectedObjects,
    cinematicTimelineSections,
    spatialToneSamples,
  ]);
  const activeVisualCueRowCount =
    activeVisualCueInspector === "color"
      ? colorRegimeSamples.length
      : activeVisualCueEntries.length;
  const activeVisualCuePageCount = Math.max(
    1,
    Math.ceil(activeVisualCueRowCount / VISUAL_CUE_PAGE_SIZE),
  );
  const pagedColorRegimeSamples = React.useMemo(
    () =>
      colorRegimeSamples.slice(
        visualCuePage * VISUAL_CUE_PAGE_SIZE,
        (visualCuePage + 1) * VISUAL_CUE_PAGE_SIZE,
      ),
    [colorRegimeSamples, visualCuePage],
  );
  const pagedVisualCueEntries = React.useMemo(
    () =>
      activeVisualCueEntries.slice(
        visualCuePage * VISUAL_CUE_PAGE_SIZE,
        (visualCuePage + 1) * VISUAL_CUE_PAGE_SIZE,
      ),
    [activeVisualCueEntries, visualCuePage],
  );

  useEffect(() => {
    if (visualCuePage >= activeVisualCuePageCount) {
      setVisualCuePage(Math.max(0, activeVisualCuePageCount - 1));
    }
  }, [activeVisualCuePageCount, visualCuePage]);

  // Keep Tools attached to the same analysis as the stable Video source viewer.
  // The request/response path also repairs context after a panel or event-bus
  // hot reload, when no fresh videoIdChanged event would otherwise arrive.
  useEffect(() => {
    const handler = (id: string) => {
      setVideoId(id);
    };
    eventBus.on("videoIdChanged", handler);
    eventBus.on("activeAnalysisContext", handler);

    const remembered = eventBus.getLast<string>("videoIdChanged");
    if (remembered) {
      setVideoId(remembered);
    } else {
      eventBus.emit("activeAnalysisContextRequest", null);
    }

    return () => {
      eventBus.off("videoIdChanged", handler);
      eventBus.off("activeAnalysisContext", handler);
    };
  }, []);

  useEffect(() => {
    const handler = (nextTime: number) => {
      setCurrentVideoTime(Number(nextTime) || 0);
    };
    const unsubscribeClock = subscribeSourceTime(videoId, handler);

    return () => {
      unsubscribeClock();
    };
  }, [videoId]);

  useEffect(() => {
    if (!pendingShotSizeTimestamp) {
      setPendingShotSizeTimestamp(currentVideoTime.toFixed(1));
    }
    if (!forensicStart && !forensicEnd) {
      setForensicStart(currentVideoTime.toFixed(3));
      setForensicEnd((currentVideoTime + 5).toFixed(3));
    }
  }, [currentVideoTime, forensicEnd, forensicStart, pendingShotSizeTimestamp]);

  useEffect(() => {
    if (!videoId) {
      setForensicJobs([]);
      return;
    }
    void loadForensicRenderJobs(videoId);
    void loadSourceSamples(videoId);
  }, [loadForensicRenderJobs, loadSourceSamples, videoId]);

  useEffect(() => {
    if (!videoId) {
      setForensicSourceMarks({});
      return;
    }
    try {
      const raw = getBrowserStorageItem(
        `${SINGLE_SOURCE_MARKS_KEY_PREFIX}${videoId}`,
      );
      setForensicSourceMarks(raw ? JSON.parse(raw) : {});
    } catch {
      setForensicSourceMarks({});
    }
  }, [videoId]);

  useEffect(() => {
    const handleMarksChanged = (payload: {
      videoId?: string;
      marks?: SingleSourceMarks;
    }) => {
      if (!payload?.videoId || payload.videoId !== videoId) {
        return;
      }
      setForensicSourceMarks(payload.marks || {});
    };

    eventBus.on("singleSourceMarksChanged", handleMarksChanged);
    return () => {
      eventBus.off("singleSourceMarksChanged", handleMarksChanged);
    };
  }, [videoId]);

  useEffect(() => {
    const handleToolsWorkspaceOpen = (payload?: { workspace?: ToolsWorkspace }) => {
      if (!payload?.workspace) {
        return;
      }
      setActiveWorkspace(payload.workspace);
    };

    eventBus.on("toolsWorkspaceOpen", handleToolsWorkspaceOpen);
    return () => {
      eventBus.off("toolsWorkspaceOpen", handleToolsWorkspaceOpen);
    };
  }, []);

  useEffect(() => {
    const handleForensicRegionSelected = (
      payload: ForensicRegionSelectedPayload,
    ) => {
      if (!payload?.videoId || payload.videoId !== videoId || !payload.region) {
        return;
      }

      setForensicRegionEnabled(true);
      setForensicRegion({
        x: String(payload.region.x),
        y: String(payload.region.y),
        w: String(payload.region.w),
        h: String(payload.region.h),
      });
      const intent = (payload.intent || forensicRegionIntent) as ForensicRoiIntent;
      setForensicRegionIntent(intent);
      let selectedStart = parseSecondsInput(forensicStart);
      let selectedEnd = parseSecondsInput(forensicEnd);
      if (
        typeof payload.time_start === "number" &&
        typeof payload.time_end === "number" &&
        payload.time_end > payload.time_start
      ) {
        selectedStart = payload.time_start;
        selectedEnd = payload.time_end;
        setForensicStart(payload.time_start.toFixed(3));
        setForensicEnd(payload.time_end.toFixed(3));
      } else if (!forensicStart && !forensicEnd && typeof payload.time === "number") {
        selectedStart = payload.time;
        selectedEnd = payload.time + 5;
        setForensicStart(payload.time.toFixed(3));
        setForensicEnd((payload.time + 5).toFixed(3));
      }
      if (typeof payload.time === "number") {
        const keyframe = {
          time: Number(payload.time.toFixed(3)),
          region: payload.region,
          intent,
        };
        setForensicRegionTrack((current) => {
          const withoutSameTime = current.filter(
            (item) => Math.abs(item.time - keyframe.time) > 0.0005,
          );
          return [...withoutSameTime, keyframe].sort((left, right) => left.time - right.time);
        });
      }
      setForensicRegionSource(
        typeof payload.time === "number"
          ? `ROI keyframe saved at ${formatSeconds(payload.time)} for ${payload.label || formatForensicIntentLabel(intent)}`
          : "ROI selected from Video panel",
      );
      if (!forensicReason.trim()) {
        const label = payload.label?.trim() || formatForensicIntentLabel(intent);
        setForensicReason(
          selectedStart !== null && selectedEnd !== null && selectedEnd > selectedStart
            ? `${label} / ${formatSeconds(selectedStart)}-${formatSeconds(selectedEnd)}`
            : label,
        );
      }
      setForensicJobsError(null);
    };

    eventBus.on("forensicRegionSelected", handleForensicRegionSelected);
    return () => {
      eventBus.off("forensicRegionSelected", handleForensicRegionSelected);
    };
  }, [forensicEnd, forensicReason, forensicRegionIntent, forensicStart, videoId]);

  useEffect(() => {
    const handleIntentSelected = (payload?: { intent?: ForensicRoiIntent }) => {
      if (!payload?.intent) return;
      setForensicRegionIntent(payload.intent);
    };
    eventBus.on("forensicRoiIntentSelected", handleIntentSelected);
    return () => {
      eventBus.off("forensicRoiIntentSelected", handleIntentSelected);
    };
  }, []);

  useEffect(() => {
    let mounted = true;

    async function loadMorphologyCatalog() {
      try {
        setMorphologyCatalogLoading(true);
        setMorphologyCatalogError(null);
        const result = await apiService.getMorphologyCatalog();
        if (!mounted) return;
        setMorphologyCatalog(result.items || []);
      } catch (error) {
        if (!mounted) return;
        setMorphologyCatalogError(
          error instanceof Error ? error.message : "Could not load morphology catalog.",
        );
      } finally {
        if (mounted) {
          setMorphologyCatalogLoading(false);
        }
      }
    }

    loadMorphologyCatalog();
    return () => {
      mounted = false;
    };
  }, []);

  const loadAiAgentFeatureStarters = React.useCallback(async () => {
    try {
      setAiAgentManifestLoading(true);
      setAiAgentManifestError(null);
      const manifest = await apiService.getAiAgentFeatureStarters();
      setAiAgentManifest(manifest);
    } catch (error) {
      setAiAgentManifestError(
        error instanceof Error
          ? error.message
          : "Could not load AI Agent process manifest.",
      );
    } finally {
      setAiAgentManifestLoading(false);
    }
  }, []);

  useEffect(() => {
    if (
      (activeWorkspace === "ai_agent" || activeWorkspace === "analysis") &&
      !aiAgentManifest &&
      !aiAgentManifestLoading
    ) {
      void loadAiAgentFeatureStarters();
    }
  }, [activeWorkspace, aiAgentManifest, aiAgentManifestLoading, loadAiAgentFeatureStarters]);

  useEffect(() => {
    if (activeWorkspace !== "ai_agent" || aiToolsProviders.length) return;
    let mounted = true;
    void apiService.getAiToolsProviderProfiles().then((result) => {
      if (mounted) setAiToolsProviders(result.providers ?? []);
    }).catch((error) => {
      if (mounted) setAiToolsSuggestionError(
        error instanceof Error ? error.message : "Provider readiness unavailable.",
      );
    });
    return () => { mounted = false; };
  }, [activeWorkspace, aiToolsProviders.length]);

  useEffect(() => {
    if (!aiAgentManifest) return;
    setAnalysisModelSelections((current) => {
      const next = { ...current };
      let changed = false;
      if (!next.object_detection_selection_source) {
        next.object_detection = "Ultralytics YOLOv8n";
        next.object_detection_license_choice = "Ultralytics YOLOv8n";
        next.object_detection_license_authority = "analyst_explicit_selection";
        next.object_detection_selection_source = "analyst_authorized_development_profile_2026_10_25";
        changed = true;
      }
      if (!next.object_detection_confidence_threshold) {
        next.object_detection_confidence_threshold = "0.15";
        changed = true;
      }
      if (!next.object_appearance_embedding) {
        next.object_appearance_embedding = "Datascene Native Object Appearance v1";
        changed = true;
      }
      if (!changed) return current;
      const projectId = activeProjectScopeId() || "catalogue";
      const key = `${ANALYSIS_MODEL_SELECTIONS_KEY_PREFIX}.${encodeURIComponent(projectId)}`;
      const persistence = persistModelSelections(key, next);
      setModelSelectionPersistenceNote(
        persistence === "local"
          ? ""
          : persistence === "session"
            ? "Browser storage is full. Model choices remain active for this tab and the Tools panel remains operational."
            : "Browser storage is full. Model choices remain active in this panel until it is closed.",
      );
      return next;
    });
  }, [aiAgentManifest]);

  const persistAiAgentFeatureStarters = React.useCallback(async () => {
    try {
      setAiAgentManifestWriting(true);
      setAiAgentManifestError(null);
      setAiAgentManifestWriteNote("");
      const result = await apiService.writeAiAgentFeatureStarters();
      setAiAgentManifest(result.manifest);
      setAiAgentManifestWriteNote(
        `Manifest written with ${result.feature_count} process families.`,
      );
    } catch (error) {
      setAiAgentManifestError(
        error instanceof Error
          ? error.message
          : "Could not write AI Agent process manifest.",
      );
    } finally {
      setAiAgentManifestWriting(false);
    }
  }, []);

  const prepareAiToolsSuggestion = React.useCallback(async () => {
    const summary = aiToolsRequest.trim();
    if (!summary) {
      setAiToolsSuggestionError("Describe the assistance you need before preparing a proposal.");
      return;
    }
    const projectId = activeProjectScopeId() || "catalogue";
    const scope = videoId
      ? {
          level: "analysis",
          project_id: projectId,
          analysis_id: videoId,
          hermeneutic_context_id: `analysis:${videoId}`,
          maximum_output_maturity: "proposal",
        }
      : {
          level: "project",
          project_id: projectId,
          maximum_output_maturity: "proposal",
        };
    try {
      setAiToolsSuggestionLoading(true);
      setAiToolsSuggestionError("");
      setAiToolsSuggestion(null);
      setAiToolsPlan(null);
      setAiToolsGrant(null);
      setAiToolsRun(null);
      setAiToolsPlanReviewed(false);
      const suggestion = await apiService.createAiToolsAssistantSuggestion({
        role: aiToolsRole,
        scope,
        summary,
        evidence_refs: aiToolsEvidenceRefs
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean),
        expected_cost: { relative: aiToolsExpectedCost },
        quality_implications: [
          "Analyst reviews the proposal before any action.",
          "Master Schema remains unchanged until a canonical user decision.",
        ],
      });
      setAiToolsSuggestion(suggestion);
    } catch (error) {
      setAiToolsSuggestionError(
        error instanceof Error ? error.message : "Could not prepare the AI Tools proposal.",
      );
    } finally {
      setAiToolsSuggestionLoading(false);
    }
  }, [aiToolsEvidenceRefs, aiToolsExpectedCost, aiToolsRequest, aiToolsRole, videoId]);

  const prepareAiToolsPlan = React.useCallback(async () => {
    if (!aiToolsSuggestion) return;
    try {
      setAiToolsPlanLoading(true);
      setAiToolsSuggestionError("");
      const plan = await apiService.createAiToolsAssistancePlan({
        suggestion: aiToolsSuggestion,
        evidence_refs: aiToolsSuggestion.evidence_refs,
        cost_limit: aiToolsSuggestion.expected_cost,
        disclosure_destination: "local",
      });
      setAiToolsPlan(plan);
      setAiToolsGrant(null);
      setAiToolsRun(null);
      setAiToolsPlanReviewed(false);
    } catch (error) {
      setAiToolsSuggestionError(
        error instanceof Error ? error.message : "Could not prepare the review plan.",
      );
    } finally {
      setAiToolsPlanLoading(false);
    }
  }, [aiToolsSuggestion]);

  const authorizeAiToolsPlan = React.useCallback(async () => {
    if (!aiToolsPlan || !aiToolsPlanReviewed) return;
    try {
      setAiToolsGrantLoading(true);
      setAiToolsSuggestionError("");
      const grant = await apiService.createAiToolsAssistanceGrant({
        plan: aiToolsPlan,
        approved_by: "local_analyst",
        analyst_confirmed: true,
      });
      setAiToolsGrant(grant);
      setAiToolsRun(null);
    } catch (error) {
      setAiToolsSuggestionError(
        error instanceof Error ? error.message : "Could not authorize the reviewed plan.",
      );
    } finally {
      setAiToolsGrantLoading(false);
    }
  }, [aiToolsPlan, aiToolsPlanReviewed]);

  const prepareAiToolsRun = React.useCallback(async () => {
    if (!aiToolsPlan || !aiToolsGrant) return;
    try {
      setAiToolsRunLoading(true);
      setAiToolsSuggestionError("");
      const run = await apiService.prepareAiToolsAssistanceRun({
        plan: aiToolsPlan,
        grant: aiToolsGrant,
        entry_point: "internal",
        idempotency_key: `${aiToolsGrant.grant_id}:attempt-1`,
        correlation_id: `${aiToolsGrant.grant_id}:internal`,
        provider_id: aiToolsProviderId,
      });
      setAiToolsRun(run);
    } catch (error) {
      setAiToolsSuggestionError(
        error instanceof Error ? error.message : "Could not prepare the governed run.",
      );
    } finally {
      setAiToolsRunLoading(false);
    }
  }, [aiToolsGrant, aiToolsPlan, aiToolsProviderId]);

  const writeSceneCardReportDraft = React.useCallback(async () => {
    if (!videoId) {
      setAiAgentReportDraftNote("Open an analysed media item before writing a Scene Card report draft.");
      return;
    }
    try {
      setAiAgentReportDraftWriting(true);
      setAiAgentManifestError(null);
      setAiAgentReportDraftNote("");
      const result = await apiService.writeAiAgentSceneCardReportDraft(videoId);
      setAiAgentReportDraftNote(
        `Scene Card report draft written with ${result.scene_count} scenes.`,
      );
    } catch (error) {
      setAiAgentManifestError(
        error instanceof Error
          ? error.message
          : "Could not write Scene Card report draft.",
      );
    } finally {
      setAiAgentReportDraftWriting(false);
    }
  }, [videoId]);

  useEffect(() => {
    const focusSection = (section: string) => {
      const nextSection = workspaceOptions.find((item) => item.key === section);
      if (nextSection) {
        activateWorkspaceSection(nextSection.key);
      }
    };

    eventBus.on<string>("toolsSectionFocus", focusSection);
    return () => {
      eventBus.off<string>("toolsSectionFocus", focusSection);
    };
  }, []);

  useEffect(() => {
    if (activeWorkspace !== "visual") {
      eventBus.emit("visualCueClose", null);
    }
  }, [activeWorkspace]);

  useEffect(() => {
    async function load() {
      if (!videoId) {
        return;
      }

      // Clear any existing polling interval when switching videos
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }

      try {
        // Load metadata
        const m = await VideoService.get(videoId);

        console.log("Loaded metadata:", m);

        setMetadata(m);
        setAnalysisTier(
          (m.analysisTier as
            | "quick_sweep"
            | "science_scan"
            | "forensic_sensor") || "science_scan",
        );
        setModalityFocus(
          (m.modalityFocus as
            | "multimodal"
            | "graphics"
            | "audio"
            | "images"
            | "text") || "multimodal",
        );
        const savedMorphology = readMorphologyConfiguration();
        setMorphologyPackPolicy(
          savedMorphology?.policy ||
          (m.languagePackPolicy?.policy as MorphologyPackPolicy) ||
          "core_only",
        );
        setMorphologyLanguages(
          savedMorphology
            ? [...savedMorphology.languages, "", ""].slice(0, 3)
            : [
                m.languagePackPolicy?.selected_languages?.[0]?.code || "",
                m.languagePackPolicy?.selected_languages?.[1]?.code || "",
                m.languagePackPolicy?.selected_languages?.[2]?.code || "",
              ],
        );
        setSpecialUseMorphologyLanguage(
          savedMorphology?.specialUseLanguage ||
          m.languagePackPolicy?.special_use_language?.code ||
          m.languagePackPolicy?.special_use_language?.name ||
          "",
        );
        setAllowRoughInterpretation(
          savedMorphology?.allowRoughInterpretation ??
          m.languagePackPolicy?.allow_rough_interpretation ?? true,
        );
        setApplyFaceAnonymization(Boolean(m.applyFaceAnonymization));
        setFaceMessageStyle(m.faceMessageStyle || "plain");
        setFaceRequiresPersonDetection(Boolean(m.faceRequiresPersonDetection));

        // Check and update isAnalyzing status based on video status
        if (m.status === "processing") {
          setIsAnalyzing(true);
          setAnalysisProgress(m.progress || 0);
          // Start polling for this video's analysis progress
          pollAnalysisProgress(videoId);
        } else {
          setIsAnalyzing(false);
          setAnalysisProgress(m.progress || 0);
        }

        // Load video blob - hybrid approach
        // 1. First try to get the original video from IndexedDB (instant preview)
        let blob = await getVideoBlob(videoId);

        if (!blob) {
          // 2. Fallback: try to get the annotated video from the backend (after analysis completes)
          blob = await VideoService.getBlob(videoId);
        }
        if (blob) {
          if (lastObjectUrl.current) {
            URL.revokeObjectURL(lastObjectUrl.current);
          }
          const url = URL.createObjectURL(blob);
          lastObjectUrl.current = url;
          setBlobMissing(false);
        } else {
          setBlobMissing(true);
        }

        // Load analysis data
        const analysis = await VideoService.getAnalysis(videoId);

        setAnalysisData(analysis);
      } catch (err) {
        console.error("Failed to load data:", err);
        setBlobMissing(true);
      }
    }
    load();

    // Cleanup function: clear polling interval when component unmounts or videoId changes
    return () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
    };
  }, [videoId]);

  async function handleAnalyzeVideo() {
    if (!videoId) return;

    try {
      setAnalysisProgress(0);
      await VideoService.startAnalysis(videoId, "full", {
        analysisTier,
        modalityFocus,
        morphologyPackPolicy,
        morphologyLanguages: morphologyLanguages.filter(Boolean),
        specialUseMorphologyLanguage,
        allowRoughInterpretation,
        applyFaceAnonymization,
        faceMessageStyle,
        faceRequiresPersonDetection,
        modelChoices: analysisModelSelections,
      });
      alert(
        `Launch sequence confirmed. ${analysisTierLabel} / ${modalityFocusLabel} / ${morphologyPackLabel} is underway.`,
      );

      // Start polling
      pollAnalysisProgress(videoId);
    } catch (error) {
      console.error("Failed to start analysis:", error);
      alert("Launch did not engage. Please review the captain's log and try again.");
    }
  }

  async function pollAnalysisProgress(analysisId: string) {
    // Clear any existing polling interval before starting a new one
    if (pollingIntervalRef.current) {
      clearInterval(pollingIntervalRef.current);
      pollingIntervalRef.current = null;
    }

    setIsAnalyzing(true);

    const interval = setInterval(async () => {
      try {
        const status = await VideoService.get(analysisId);
        setMetadata(status);
        setAnalysisProgress(status.progress || 0);

        if (status.status === "completed") {
          clearInterval(interval);
          pollingIntervalRef.current = null;
          setIsAnalyzing(false);

          // Refresh analysis data
          const updatedAnalysis = await VideoService.getAnalysis(analysisId);
          setAnalysisData(updatedAnalysis);

          // Force refresh the page
          window.location.reload();
          alert("Mission complete. Fresh reports are ready for review.");
        } else if (status.status === "error") {
          clearInterval(interval);
          pollingIntervalRef.current = null;
          setIsAnalyzing(false);
          alert(
            `Red alert: ${
              status.error || "a critical subsystem went offline"
            }. Review the captain's log.`,
          );
        }
      } catch (error) {
        console.error("Polling error:", error);
      }
    }, 2000);

    // Store the interval in the ref
    pollingIntervalRef.current = interval;
  }

  function updateMorphologyLanguage(index: number, value: string) {
    setMorphologyLanguages((current) => {
      const next = [...current];
      next[index] = value;
      writeMorphologyConfiguration({
        policy: morphologyPackPolicy,
        languages: next.filter(Boolean),
        specialUseLanguage: specialUseMorphologyLanguage,
        allowRoughInterpretation,
      });
      return next;
    });
  }

  function updateMorphologyPolicy(value: MorphologyPackPolicy) {
    setMorphologyPackPolicy(value);
    writeMorphologyConfiguration({
      policy: value,
      languages: morphologyLanguages.filter(Boolean),
      specialUseLanguage: specialUseMorphologyLanguage,
      allowRoughInterpretation,
    });
  }

  function updateSpecialUseMorphologyLanguage(value: string) {
    setSpecialUseMorphologyLanguage(value);
    writeMorphologyConfiguration({
      policy: morphologyPackPolicy,
      languages: morphologyLanguages.filter(Boolean),
      specialUseLanguage: value,
      allowRoughInterpretation,
    });
  }

  function updateRoughInterpretation(value: boolean) {
    setAllowRoughInterpretation(value);
    writeMorphologyConfiguration({
      policy: morphologyPackPolicy,
      languages: morphologyLanguages.filter(Boolean),
      specialUseLanguage: specialUseMorphologyLanguage,
      allowRoughInterpretation: value,
    });
  }

  function placeMorphologyLanguage(
    value: string,
    target: "slot_1" | "slot_2" | "slot_3" | "special" = "slot_1",
  ) {
    if (target === "special") {
      setSpecialUseMorphologyLanguage(value);
      return;
    }

    const slotIndex = target === "slot_1" ? 0 : target === "slot_2" ? 1 : 2;
    updateMorphologyLanguage(slotIndex, value);
  }

  function describeMorphologyStatus(item: MorphologyCatalogItem) {
    if (item.installed) {
      return "Local record: installed";
    }
    if (item.has_named_pipeline) {
      return "Local record: declared model";
    }
    return "Local record: lexical fallback";
  }

  type ToolButton = {
    icon: LucideIcon;
    label: string;
    onClick?: () => void;
    disabled?: boolean;
  };

  const tools: ToolButton[] = [
    {
      icon: MessageSquareText,
      label: "Speech to text Tool",
      onClick: () => {
        console.log("Speech to text clicked");
        openPanel("Transcript");
      },
      disabled: !videoId,
    },
    {
      icon: Brain,
      label: "POS Analysis Tool",
      onClick: () => {
        console.log("POS Analysis clicked");
        openPanel("POS");
      },
      disabled: !videoId || !analysisData,
    },
    {
      icon: View,
      label: "Object detection",
      onClick: () => {
        console.log("Object detection clicked");
        openPanel("OBJDetection");
      },
      disabled:
        !videoId ||
        ((metadata?.analysisTier === "quick_sweep" || metadata?.status === "completed") &&
          !(Number(analysisData?.detectedObjects?.length ?? 0) > 0)),
    },
    {
      icon: ScanSearch,
      label: "OCR Detection",
      onClick: () => {
        console.log("OCR clicked");
        openPanel("OCR");
      },
      disabled:
        !videoId ||
        ((metadata?.analysisTier === "quick_sweep" || metadata?.status === "completed") &&
          !(Number(analysisData?.ocr?.length ?? 0) > 0)),
    },
    {
      icon: ChartScatter,
      label: "Quantity Detection",
      onClick: () => {
        console.log("Quantity Detection clicked");
        openPanel("Quant");
      },
      disabled: !videoId,
    },
    {
      icon: SmilePlus,
      label: "Expression Detection",
      onClick: () => {
        console.log("Expression Detection clicked");
        openPanel("Expressions");
      },
      disabled:
        !videoId ||
        ((metadata?.analysisTier === "quick_sweep" || metadata?.status === "completed") &&
          !(Number(analysisData?.expressionResults?.length ?? 0) > 0)),
    },
    {
      icon: ScanEye,
      label: "Annotation workspace",
      onClick: () => {
        setActiveWorkspace("annotation");
      },
      disabled: !videoId || isPolling || isAnalyzing,
    },
    {
      icon: Crosshair,
      label: "Forensic render",
      onClick: () => {
        setActiveWorkspace("forensic");
      },
      disabled: !videoId || isAnalyzing,
    },
    {
      icon: Bot,
      label: "AI Agent processes",
      onClick: () => {
        setActiveWorkspace("ai_agent");
      },
      disabled: isAnalyzing,
    },
    {
      icon: Languages,
      label: "Languages",
      onClick: () => {
        languageSectionRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      },
      disabled: !videoId,
    },
  ];

  //<================ OPEN TASK AND LOAD JOB========================>

  async function openTask() {
    setIsPolling(true);

    // 1️⃣ Extract CVAT ID from metadata or fallback to existing taskID
    const cvatID = metadata?.cvatID ?? taskID;

    if (!cvatID) {
      console.log("❌ No CVAT id found in metadata!");
      return;
    }

    console.log("Metadata found:", metadata);
    console.log("Using CVAT ID:", cvatID);
    const resolvedCvatId = cvatID;

    // Update internal state (won’t be immediately available, but that's fine)
    setTaskId(resolvedCvatId);

    console.log(`📂 Opening CVAT task ${resolvedCvatId}...`);

    // 2️⃣ Poll for jobs
    let attempts = 0;
    const maxAttempts = 60;

    async function pollJobs() {
      try {
        const result = await listJobs(resolvedCvatId);
        const jobList = Array.isArray(result) ? result : result.results || [];

        if (jobList.length === 0 && attempts < maxAttempts) {
          attempts++;
          console.log(
            `⏳ Jobs not ready yet (attempt ${attempts}/${maxAttempts})`,
          );
          setTimeout(pollJobs, 3000);
        } else if (jobList.length > 0) {
          console.log(`✅ Found ${jobList.length} job(s)`);
          setJobReady(true);
          setIsPolling(false);
        } else {
          console.warn("⚠️ No jobs found after maximum attempts");
          alert(
            "Jobs are taking longer than expected. Try refreshing the task.",
          );
        }
      } catch (err) {
        console.error("Failed to load jobs:", err);
        attempts++;
        if (attempts < maxAttempts) {
          setTimeout(pollJobs, 3000);
        }
      }
    }

    pollJobs();
  }
  //<============================================================>
  //<================OPEN JOBS==================================>
  const handleJobClick = async () => {
    // Navigate to the annotation page
    // router.push(`/annotate/${videoId}`);
    window.open(`/annotate/${videoId}`);
    console.log("Selected Job:", metadata?.cvatID ?? taskID ?? null);
    //window.open(`http://localhost:8080/tasks/${metadata.cvatID}`, "_blank");
  };

  const inspectParsimoniousRuntime = async () => {
    if (!videoId || parsimoniousRuntimeLoading) return;
    setParsimoniousRuntimeLoading(true);
    setParsimoniousRuntimeError("");
    try {
      setParsimoniousRuntime(await apiService.getParsimoniousRuntime(videoId));
    } catch (error) {
      setParsimoniousRuntimeError(
        error instanceof Error ? error.message : "Decision runtime could not be opened.",
      );
    } finally {
      setParsimoniousRuntimeLoading(false);
    }
  };

  return (
    <TooltipProvider delayDuration={200}>
      <div className="flex h-full min-h-0">
        <div
          role="toolbar"
          aria-label="Analysis controls"
          className="bg-[#232323] w-[52px] h-full border-r border-[#0a0a0a] flex flex-col items-center py-2 gap-0"
        >
          {tools.map((tool, index) => {
            const Icon = tool.icon;
            const isDisabled = Boolean(tool.disabled);
            return (
              <Tooltip key={index}>
                <TooltipTrigger asChild>
                  <button
                    className={`w-full h-11 flex items-center justify-center text-[var(--ui-passive-text)] transition-colors ${
                      isDisabled
                        ? "opacity-40 cursor-not-allowed"
                        : "hover:bg-white/10 hover:text-slate-300"
                    } ${index === 0 ? "mt-2" : ""} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500`}
                    type="button"
                    aria-label={tool.label}
                    aria-disabled={isDisabled}
                    disabled={isDisabled}
                    tabIndex={index === 0 ? 0 : -1}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown") {
                        const next = (index + 1) % tools.length;
                        (
                          e.currentTarget.parentElement?.parentElement?.querySelectorAll(
                            "button",
                          )[next] as HTMLButtonElement
                        )?.focus();
                        e.preventDefault();
                      } else if (e.key === "ArrowUp") {
                        const prev = (index - 1 + tools.length) % tools.length;
                        (
                          e.currentTarget.parentElement?.parentElement?.querySelectorAll(
                            "button",
                          )[prev] as HTMLButtonElement
                        )?.focus();
                        e.preventDefault();
                      }
                    }}
                    onClick={() => {
                      if (!isDisabled) {
                        tool.onClick?.();
                      }
                    }}
                  >
                    <Icon className="size-5" strokeWidth={1.5} />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">
                  <p>{tool.label}</p>
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>

        <div className="flex min-h-0 flex-1 flex-col bg-[#111111]">
          <div
            className={`flex-1 px-4 py-3 ${
              activeWorkspace === "annotation"
                ? "flex min-h-0 flex-col overflow-hidden"
                : "overflow-y-auto"
            }`}
          >
            <div className="mb-2 flex flex-wrap items-end justify-between gap-2 border-b border-white/8 pb-2">
              <label className="min-w-[220px] max-w-[320px] flex-1">
                <span className="mb-1 block text-[10px] text-slate-500">Tools</span>
                <Select
                  value={activeWorkspace}
                  onValueChange={(value) => activateWorkspaceSection(value as ToolsWorkspace)}
                >
                  <SelectTrigger className={selectSurfaceClassName}>
                    <SelectValue placeholder="Choose tool" />
                  </SelectTrigger>
                  <SelectContent className={selectContentClassName}>
                    {workspaceOptions.map((item) => (
                      <SelectItem
                        key={item.key}
                        value={item.key}
                        className="text-[12px] focus:bg-slate-800/60 focus:text-slate-100"
                      >
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
              <span className="text-[10px] text-slate-500">
                Supporting records stay closed until opened
              </span>
            </div>
            <div
              className={
                activeWorkspace === "annotation"
                  ? "flex min-h-0 flex-1 flex-col gap-3"
                  : "space-y-3 pb-4"
              }
            >
              {activeWorkspace === "annotation" && (
                <div className="flex min-h-0 flex-1 flex-col space-y-3 rounded border border-white/8 bg-[#151515] p-3 text-xs text-slate-300">
                  <div className="text-[11px] uppercase tracking-[0.16em] text-slate-400">
                    Annotation tools
                  </div>
                  {activeAnnotationPlugin === "cvat" ? (
                    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded border border-white/10 bg-[#111111]">
                      <div className="flex items-center justify-between border-b border-white/8 px-3 py-2">
                        <div className="text-[11px] uppercase tracking-[0.14em] text-slate-400">
                          CVAT annotator
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          className="h-7 border-white/10 bg-transparent px-2 text-[10px] text-slate-300 hover:bg-white/5"
                          onClick={() => setActiveAnnotationPlugin("menu")}
                        >
                          Back
                        </Button>
                      </div>
                      <div className="min-h-[320px] flex-1 overflow-hidden">
                        <CvatPluginPanel
                          forcedVideoId={videoId}
                          compact
                          hideHeader
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2 rounded border border-white/10 bg-[#111111] p-3">
                      <div className="rounded border border-white/10 bg-[#151515] px-3 py-3">
                        <div className="mb-2 flex items-start justify-between gap-3">
                          <div>
                            <div className="text-[11px] uppercase tracking-[0.14em] text-slate-200">
                              Native annotation console
                            </div>
                            <div className="mt-1 text-[10px] leading-relaxed text-slate-500">
                              One entry point for manual annotations: choose the category in
                              the Video panel, draw the box, then review the saved cue in its
                              leaf and in Master Schema.
                            </div>
                          </div>
                          <div className="rounded border border-emerald-500/20 bg-emerald-950/10 px-2 py-0.5 text-[10px] text-emerald-100/80">
                            Active
                          </div>
                        </div>
                        <Button
                          type="button"
                          disabled={!videoId}
                          onClick={() => {
                            if (videoId) {
                              eventBus.emit("videoIdChanged", videoId);
                            }
                            openPanel("VideoPanel");
                            window.setTimeout(() => {
                              if (videoId) {
                                eventBus.emit("videoIdChanged", videoId);
                              }
                              eventBus.emit("nativeAnnotationOpen", null);
                            }, 40);
                          }}
                          className="w-full justify-start border border-white/10 bg-[#202020] text-slate-100 hover:bg-[#2a2a2a]"
                        >
                          Open native annotator
                        </Button>
                        <div className="mt-3 rounded border border-white/10 bg-[#111111] px-3 py-3">
                          <div className="mb-2 text-[10px] uppercase tracking-[0.14em] text-slate-400">
                            Manual data governance leaf
                          </div>
                          <Select
                            onValueChange={(panelType) => {
                              const selectedLeaf = MANUAL_LEAF_NAV_OPTIONS.find(
                                (option) => option.panelType === panelType,
                              );
                              const panelProps = {
                                ...(selectedLeaf?.panelProps || {}),
                                ...(videoId ? { videoId } : {}),
                              };
                              if (videoId) {
                                eventBus.emit("videoIdChanged", videoId);
                              }
                              openPanel(panelType, panelProps);
                              if (videoId) {
                                window.setTimeout(() => {
                                  eventBus.emit("videoIdChanged", videoId);
                                }, 0);
                              }
                            }}
                          >
                            <SelectTrigger className="h-8 border-white/10 bg-[#171717] text-[11px] text-slate-200">
                              <SelectValue placeholder="Open manual leaf or Master Schema" />
                            </SelectTrigger>
                            <SelectContent className="border-white/12 bg-[#202020] text-slate-200">
                              <SelectItem value="MasterSchema">
                                Master Schema (all manual annotations)
                              </SelectItem>
                              {MANUAL_LEAF_NAV_OPTIONS.map((option) => (
                                <SelectItem
                                  key={`${option.category}-${option.panelType}`}
                                  value={option.panelType}
                                >
                                  {option.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Button
                            type="button"
                            data-vaa1-open-data-maturation="true"
                            onClick={() => {
                              if (videoId) {
                                eventBus.emit("videoIdChanged", videoId);
                              }
                              openPanel("DataMaturation", videoId ? { videoId } : {});
                              if (videoId) {
                                window.setTimeout(() => {
                                  eventBus.emit("videoIdChanged", videoId);
                                }, 0);
                              }
                            }}
                            className="mt-2 h-8 w-full justify-start border border-cyan-400/25 bg-cyan-500/10 text-[11px] text-cyan-100 hover:bg-cyan-500/20"
                          >
                            Open maturation governance
                          </Button>
                          <Button
                            type="button"
                            data-vaa1-open-statskit-panel="true"
                            onClick={() => {
                              if (videoId) {
                                eventBus.emit("videoIdChanged", videoId);
                              }
                              openPanel("StatsKit", videoId ? { videoId, analysisId: videoId } : {});
                              if (videoId) {
                                window.setTimeout(() => {
                                  eventBus.emit("videoIdChanged", videoId);
                                }, 0);
                              }
                            }}
                            className="mt-2 h-8 w-full justify-start border border-emerald-400/25 bg-emerald-500/10 text-[11px] text-emerald-100 hover:bg-emerald-500/20"
                          >
                            Open StatsKit
                          </Button>
                          <Button
                            type="button"
                            data-vaa1-open-admin-observability="true"
                            onClick={() => {
                              if (videoId) {
                                eventBus.emit("videoIdChanged", videoId);
                              }
                              openPanel("AdminObservability", videoId ? { videoId, analysisId: videoId } : {});
                              if (videoId) {
                                window.setTimeout(() => {
                                  eventBus.emit("videoIdChanged", videoId);
                                }, 0);
                              }
                            }}
                            className="mt-2 h-8 w-full justify-start border border-amber-300/25 bg-amber-400/10 text-[11px] text-amber-100 hover:bg-amber-400/20"
                          >
                            Open Admin / Observability
                          </Button>
                        </div>
                      </div>
                      <div className="rounded border border-white/10 bg-[#141414] px-3 py-3">
                        <div className="mb-2 text-[10px] uppercase tracking-[0.14em] text-slate-500">
                          External annotation bridge
                        </div>
                      <Button
                        type="button"
                        disabled={!videoId || isPolling || isAnalyzing}
                        onClick={() => {
                          if (!videoId) return;
                          setActiveAnnotationPlugin("cvat");
                          if (!jobReady) {
                            void openTask();
                          }
                        }}
                        className="w-full justify-start border border-white/10 bg-[#202020] text-slate-200 hover:bg-[#2a2a2a]"
                      >
                        CVAT plugin
                      </Button>
                      </div>
                      <div className="rounded border border-dashed border-white/10 px-3 py-2 text-slate-600">
                        LLM annotation
                      </div>
                      <div className="rounded border border-dashed border-white/10 px-3 py-2 text-slate-600">
                        Atlas.ti
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeWorkspace === "visual" && (
                <div className="space-y-3 rounded border border-white/8 bg-[#151515] p-3 text-xs text-slate-300">
                  <div>
                    <div className="text-[11px] uppercase tracking-[0.16em] text-slate-400">
                      Visual cues
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">
                      Evidence-oriented review of cinematic patterns, motion, and scene structure.
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 text-[11px] text-slate-400">
                    {[
                      ["cinematic", "Cinematic clues"],
                      ["inspectors", "Cue inspectors"],
                    ].map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        className={`rounded border px-2 py-1 transition-colors ${
                          activeVisualView === key
                            ? "border-slate-500/60 bg-[#161616] text-slate-100"
                            : "border-white/10 bg-[#101010] text-slate-500 hover:bg-white/5 hover:text-slate-300"
                        }`}
                        onClick={() => setActiveVisualView(key as VisualWorkspaceView)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {cinematicActionMessage ? (
                    <div className="border-l-2 border-teal-800 pl-3 text-[10px] text-slate-400" data-vaa1-cinematic-action-message="true">
                      {cinematicActionMessage}
                    </div>
                  ) : null}
                  {cinematicMatcherEntry ? (
                    <section className="space-y-3 rounded border border-teal-900/70 bg-[#111616] p-3" data-vaa1-cinematic-matcher-review="true">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-[10px] uppercase tracking-[0.12em] text-teal-300">Matcher review sheet</div>
                          <div className="mt-1 text-[11px] text-slate-200">{getCorrectedCinematicEntry(cinematicMatcherEntry)}</div>
                          <div className="font-mono text-[9px] text-slate-500">{formatSeconds(cinematicMatcherEntry.start)}–{formatSeconds(cinematicMatcherEntry.end)}</div>
                        </div>
                        <button type="button" className="text-[10px] text-slate-400 hover:text-white" onClick={() => setCinematicMatcherEntry(null)}>Close</button>
                      </div>
                      <div className="grid gap-2 md:grid-cols-2">
                        <div className="rounded border border-white/8 bg-[#151515] p-2">
                          <div className="text-[9px] uppercase text-slate-500">Governed evidence inventory</div>
                          <div className="mt-2 flex items-center justify-between text-[10px]"><span>shot_boundary_interval</span><span className="text-teal-200">{measuredShotBoundaries.length} rows · {measuredShotBoundaries.length ? "available" : "missing"}</span></div>
                          <div className="mt-1 flex items-center justify-between text-[10px]"><span>spatial_tone_measurements</span><span className="text-teal-200">{spatialToneSamples.length} rows · {spatialToneSamples.length ? "available" : "missing"}</span></div>
                        </div>
                        <div className="rounded border border-white/8 bg-[#151515] p-2">
                          <div className="text-[9px] uppercase text-slate-500">Meaning projection after rebuild</div>
                          <div className="mt-2 flex items-center justify-between text-[10px]"><span>shot_boundary_interval</span><span className={(cinematicMeaningReceipt?.shot_boundary_interval ?? shotBoundaryMeaningEvents.length) ? "text-teal-200" : "text-amber-300"}>{cinematicMeaningReceipt?.shot_boundary_interval ?? shotBoundaryMeaningEvents.length} events</span></div>
                          <div className="mt-1 flex items-center justify-between text-[10px]"><span>measured_visual_tone</span><span className={(cinematicMeaningReceipt?.measured_visual_tone ?? measuredToneMeaningEvents.length) ? "text-teal-200" : "text-amber-300"}>{cinematicMeaningReceipt?.measured_visual_tone ?? measuredToneMeaningEvents.length} events</span></div>
                        </div>
                      </div>
                      <div className="rounded border border-white/8 bg-[#151515] p-2">
                        <div className="text-[9px] uppercase text-slate-500">Source-time correlations for this shot</div>
                        <div className="mt-2 grid gap-2 md:grid-cols-3 text-[10px]">
                          <div><span className="text-slate-500">Transcript</span><div className="mt-1 text-slate-200">{cinematicSourceCorrelations?.transcript.length || 0} overlapping segment(s)</div>{cinematicSourceCorrelations?.transcript.map((segment, index) => <button type="button" key={`${segment.start}-${index}`} className="mt-1 block w-full truncate text-left text-cyan-200 hover:underline" onClick={() => openSharedVideoAtTime(videoId, segment.start)}>{segment.speaker ? `${segment.speaker}: ` : ""}{segment.text}</button>)}</div>
                          <div><span className="text-slate-500">Audio</span><div className="mt-1 text-slate-200">{cinematicSourceCorrelations?.audio.length || 0} overlapping event(s)</div>{cinematicSourceCorrelations?.audio.map((event, index) => <button type="button" key={`${event.start}-${index}`} className="mt-1 block w-full truncate text-left text-cyan-200 hover:underline" onClick={() => openSharedVideoAtTime(videoId, Number(event.start || 0))}>{event.event_type || "audio event"}</button>)}</div>
                          <div><span className="text-slate-500">Nearest visual tone</span><div className="mt-1 text-slate-200">{cinematicSourceCorrelations?.tone ? `${cinematicSourceCorrelations.tone.zones?.whole_frame?.dominant_tone || "measured tone"} at ${formatSeconds(cinematicSourceCorrelations.tone.timestamp)}` : "Not available"}</div></div>
                        </div>
                      </div>
                      <div className="rounded border border-white/8 bg-[#151515] p-2 text-[10px] text-slate-400">
                        <div className="text-teal-200">Automatic governed projection</div>
                        <div className="mt-1">Shot, tone, transcript, and audio relationships are computed when their source evidence changes. This sheet audits the result; it does not require an analyst to run plumbing operations.</div>
                        <div className="mt-2 border-t border-white/8 pt-2 text-[9px] text-amber-200">Interpretive confirmation and promotion remain manual. Measured relationships do not become semantic claims automatically.</div>
                      </div>
                    </section>
                  ) : null}
                  {activeVisualView === "cinematic" && (
                    <div className="rounded border border-white/8 bg-[#171717] px-3 py-3 text-[11px] text-slate-400">
                      <div className="mb-3 grid gap-2 md:grid-cols-2">
                        <ManualAnnotationLeafSection
                          title="Manual cinematic cues"
                          categoryTone="Analyst-added shot, framing, and cinematic evidence."
                          items={manualCinematicAnnotations}
                          videoId={videoId}
                        />
                        <ManualAnnotationLeafSection
                          title="Manual scene annotations"
                          categoryTone="Analyst scene calls alongside derived scene bands."
                          items={manualSceneAnnotations}
                          videoId={videoId}
                        />
                      </div>
                      {(motionSceneBasis || sceneSegments.length > 0) && (
                        <Collapsible className="mb-3 rounded-md border border-white/8 bg-[#151515]">
                          <CollapsibleTrigger asChild>
                            <button
                              type="button"
                              className="flex w-full items-center justify-between px-3 py-3 text-left text-[11px] text-slate-300"
                            >
                              <span>Motion and scene basis</span>
                              <span className="text-slate-500">Open</span>
                            </button>
                          </CollapsibleTrigger>
                          <CollapsibleContent className="border-t border-white/8 px-3 py-3">
                          <div className="mb-3 overflow-hidden rounded border border-white/8 bg-[#121212]">
                            <div className="grid gap-px bg-white/8 md:grid-cols-2">
                              <div className="bg-[#151515] px-3 py-2 text-[10px] text-slate-400">
                                <div className="uppercase tracking-wide text-slate-500">Reading</div>
                                <div className="mt-1 text-slate-200">Provisional derived basis</div>
                              </div>
                              <div className="bg-[#151515] px-3 py-2 text-[10px] text-slate-400">
                                <div className="uppercase tracking-wide text-slate-500">Density</div>
                                <div className="mt-1 text-slate-200">{sceneDensityLabel}</div>
                              </div>
                            </div>
                          </div>
                          <div className="mb-3 border-l-2 border-slate-700 pl-3 text-[10px] leading-relaxed text-slate-400">
                            {sceneBasisDescription}
                          </div>
                          <div className="grid gap-2 md:grid-cols-2">
                            <div className="overflow-hidden rounded border border-white/8 bg-[#141414]">
                              <div className="border-b border-white/8 px-3 py-2 text-[10px] uppercase tracking-wide text-slate-500">
                                Motion evidence
                              </div>
                              <div className="space-y-3 px-3 py-3">
                                {motionEvidenceSamples.length ? (
                                  <>
                                  <div className="text-sm text-slate-200">
                                    {motionEvidenceSummary?.dominant_motion || "Measured motion samples"}
                                  </div>
                                  <div className="overflow-hidden rounded border border-white/8 bg-[#121212]">
                                  <div className="divide-y divide-white/8 text-[10px] text-slate-400">
                                    <div className="flex items-center justify-between gap-3 px-3 py-2">
                                      <span>Samples</span>
                                      <span className="text-slate-200">{motionEvidenceSummary?.sample_count ?? 0}</span>
                                    </div>
                                    <div className="flex items-center justify-between gap-3 px-3 py-2">
                                      <span>High-motion samples</span>
                                      <span className="text-slate-200">{motionEvidenceSummary?.high_motion_samples ?? 0}</span>
                                    </div>
                                    <div className="flex items-center justify-between gap-3 px-3 py-2">
                                      <span>Mean occupancy shift</span>
                                      <span className="text-slate-200">{motionEvidenceSummary?.mean_occupancy_shift ?? 0}</span>
                                    </div>
                                    {motionSceneBasis?.motionEvidence?.method ? (
                                      <div className="px-3 py-2">
                                        <span className="text-slate-500">Method</span>
                                        <div className="mt-1 text-slate-300">{motionSceneBasis.motionEvidence.method}</div>
                                      </div>
                                    ) : null}
                                  </div>
                                  </div>
                                  </>
                                ) : (
                                  <div className="border-l-2 border-slate-700 pl-3 text-[10px] leading-relaxed text-slate-400">
                                    No source-linked motion measurement is available for this analysis.
                                    Run motion extraction before interpreting motion intensity or occupancy change.
                                  </div>
                                )}
                                {motionEvidenceSamples.length ? (
                                  <div className="border-l-2 border-slate-700 pl-3 text-[10px] leading-relaxed text-slate-400">
                                    {motionBasisDescription}
                                  </div>
                                ) : null}
                                {notableMotionMoments.length > 0 && (
                                  <div className="overflow-hidden rounded border border-white/8 bg-[#121212]">
                                    <div className="border-b border-white/8 px-3 py-2 text-[10px] uppercase tracking-wide text-slate-500">
                                      Notable motion moments
                                    </div>
                                    <div className="divide-y divide-white/8 text-[10px] text-slate-300">
                                      {notableMotionMoments.map((sample, index) => (
                                        <button
                                          type="button"
                                          key={`motion-${sample.timestamp}-${index}`}
                                          className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition hover:bg-slate-800/30"
                                          onClick={() => {
                                            openSharedVideoAtTime(videoId, Number(sample.timestamp || 0));
                                          }}
                                        >
                                          <span className="truncate">
                                            {sample.motion_label || "unknown"} / {sample.activity_label || "unknown"}
                                          </span>
                                          <span className="shrink-0 text-slate-500">
                                            {formatSeconds(sample.timestamp)}
                                          </span>
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="overflow-hidden rounded border border-white/8 bg-[#141414]">
                              <div className="border-b border-white/8 px-3 py-2 text-[10px] uppercase tracking-wide text-slate-500">
                                Scene basis
                              </div>
                              <div className="space-y-3 px-3 py-3">
                                <div className="text-sm text-slate-200">
                                  {effectiveSceneCount} scene intervals
                                </div>
                                <div className="overflow-hidden rounded border border-white/8 bg-[#121212]">
                                  <div className="divide-y divide-white/8 text-[10px] text-slate-400">
                                    <div className="flex items-center justify-between gap-3 px-3 py-2">
                                      <span>Merged review bands</span>
                                      <span className="text-slate-200">{mergedSceneSegments.length}</span>
                                    </div>
                                    <div className="flex items-center justify-between gap-3 px-3 py-2">
                                      <span>Mean scene duration</span>
                                      <span className="text-slate-200">
                                        {effectiveMeanSceneDuration === null
                                          ? "Not available"
                                          : formatSeconds(effectiveMeanSceneDuration)}
                                      </span>
                                    </div>
                                    {(motionSceneBasis?.sceneSegments?.source || sceneSegments.length > 0) ? (
                                      <div className="flex items-center justify-between gap-3 px-3 py-2">
                                        <span>Source</span>
                                        <span className="text-slate-200">{sceneSegmentSourceLabel}</span>
                                      </div>
                                    ) : null}
                                    {motionSceneBasis?.sceneSegments?.method ? (
                                      <div className="px-3 py-2">
                                        <span className="text-slate-500">Method</span>
                                        <div className="mt-1 text-slate-300">{motionSceneBasis.sceneSegments.method}</div>
                                      </div>
                                    ) : null}
                                  </div>
                                </div>
                                {mergedScenePreview.length > 0 && (
                                  <div className="overflow-hidden rounded border border-white/8 bg-[#121212]">
                                    <div className="border-b border-white/8 px-3 py-2 text-[10px] uppercase tracking-wide text-slate-500">
                                      Opening scene bands
                                    </div>
                                    <div className="divide-y divide-white/8 text-[10px] text-slate-300">
                                      {mergedScenePreview.map((segment) => (
                                        <button
                                          type="button"
                                          key={`scene-${segment.scene_index}-${segment.start}-${segment.end}`}
                                          className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition hover:bg-slate-800/30"
                                          onClick={() => {
                                            openSharedVideoAtTime(videoId, Number(segment.start || 0));
                                          }}
                                        >
                                          <span className="truncate">
                                            Scene {segment.scene_index}
                                            {segment.mergedCount > 1 ? ` • merged x${segment.mergedCount}` : ""}
                                          </span>
                                          <span className="shrink-0 text-slate-500">
                                            {formatSeconds(segment.start)}-{formatSeconds(segment.end)}
                                          </span>
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                          </CollapsibleContent>
                        </Collapsible>
                      )}
                      {cinematicTimelineSections.length > 0 ? (
                        <div className="rounded-md border border-white/8 bg-[#141414] px-2 py-2">
                          <div className="max-h-none space-y-2 overflow-visible pr-1">
                            {cinematicTimelineSections.map((section) => (
                              <Collapsible
                                key={section.key}
                                open={Boolean(openCinematicSections[section.key])}
                                onOpenChange={(nextOpen) =>
                                  setOpenCinematicSections((previous) => ({
                                    ...previous,
                                    [section.key]: nextOpen,
                                  }))
                                }
                              >
                                <CollapsibleTrigger asChild>
                                  <button
                                    type="button"
                                    className="flex w-full items-center justify-between rounded border border-white/8 bg-[#191919] px-2 py-2 text-left text-[11px] text-slate-300 transition-colors hover:text-slate-100"
                                  >
                                    <span>{section.label}</span>
                                    <span className="text-slate-500">
                                      {openCinematicSections[section.key] ? "-" : "+"}
                                    </span>
                                  </button>
                                </CollapsibleTrigger>
                                <CollapsibleContent className="mt-1 space-y-1">
                                  {section.key === "shot-size" ? (
                                    <div className="mb-2 rounded border border-white/8 bg-[#161616] px-2 py-2">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <Select
                                          key={shotAdditionSelectKey}
                                          onValueChange={(value) => {
                                            void saveCinematicShotAddition(value);
                                          }}
                                        >
                                          <SelectTrigger className="h-7 w-[170px] border-white/8 bg-[#1a1a1a] text-[10px] text-slate-400">
                                            <SelectValue placeholder="Add shot size" />
                                          </SelectTrigger>
                                          <SelectContent className="border-white/12 bg-[#202020] text-slate-200">
                                            {CINEMATIC_SHOT_SIZE_OPTIONS.map((option) => (
                                              <SelectItem key={option} value={option}>
                                                {option}
                                              </SelectItem>
                                            ))}
                                          </SelectContent>
                                        </Select>
                                        <Input
                                          type="number"
                                          min="0"
                                          step="0.1"
                                          value={pendingShotSizeTimestamp}
                                          onChange={(event) =>
                                            setPendingShotSizeTimestamp(event.target.value)
                                          }
                                          className="h-7 w-[92px] border-white/8 bg-[#1a1a1a] px-2 text-[10px] text-slate-400"
                                          placeholder="0.0"
                                        />
                                      </div>
                                    </div>
                                  ) : null}
                                  {section.entries.map((entry, index) => (
                                    <div
                                      key={`${section.key}-${entry.start}-${entry.end}-${index}`}
                                      className="flex items-start gap-2"
                                    >
                                      {(() => {
                                        const entryId = cinematicEntryId(entry);
                                        const hasDropdownOptions = entry.key === "shot-size";
                                        const correctionOpen =
                                          activeCinematicCorrectionId === entryId;
                                        return (
                                          <>
                                      <button
                                        type="button"
                                        className="flex min-w-0 flex-1 items-start justify-between rounded border border-white/8 bg-[#191919] px-2 py-1 text-left text-[11px] text-slate-300 transition-colors hover:text-slate-100"
                                        onClick={() => openVideoAtTime(entry.start)}
                                        onContextMenu={(event) => {
                                          event.preventDefault();
                                          event.stopPropagation();
                                          setCinematicContextMenu({
                                            x: event.clientX,
                                            y: event.clientY,
                                            entry,
                                          });
                                        }}
                                      >
                                        <span className="min-w-0 truncate pr-2">
                                          {index + 1}. {getCorrectedCinematicEntry(entry)}
                                        </span>
                                        <span className="ml-3 shrink-0 text-slate-500">
                                          {entry.start}s-{entry.end}s
                                        </span>
                                      </button>
                                      {hasDropdownOptions ? (
                                        correctionOpen ? (
                                          <div className="flex shrink-0 items-center gap-2">
                                            <Select
                                              open={correctionOpen}
                                              onOpenChange={(nextOpen) => {
                                                if (!nextOpen) {
                                                  setActiveCinematicCorrectionId(null);
                                                  setActiveCinematicCorrectionValue("");
                                                }
                                              }}
                                              value={activeCinematicCorrectionValue}
                                              onValueChange={(value) => {
                                                setActiveCinematicCorrectionValue(value);
                                                void saveCinematicCorrection(entry, value);
                                              }}
                                            >
                                              <SelectTrigger className="h-8 w-[190px] border-white/12 bg-[#202020] text-[11px] text-slate-200">
                                                <SelectValue placeholder="Select correction" />
                                              </SelectTrigger>
                                              <SelectContent className="border-white/12 bg-[#202020] text-slate-200">
                                                {CINEMATIC_SHOT_SIZE_OPTIONS.map((option) => (
                                                  <SelectItem key={option} value={option}>
                                                    {option}
                                                  </SelectItem>
                                                ))}
                                              </SelectContent>
                                            </Select>
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            className="shrink-0 rounded border border-white/8 bg-[#191919] px-2 py-1 text-[10px] text-slate-400 transition-colors hover:text-slate-100"
                                            onClick={() => {
                                              setActiveCinematicCorrectionId(entryId);
                                              setActiveCinematicCorrectionValue(
                                                getCorrectedCinematicEntry(entry),
                                              );
                                            }}
                                          >
                                            Correct
                                          </button>
                                        )
                                      ) : correctionOpen ? (
                                        <div className="flex min-w-[300px] shrink-0 items-center gap-1 rounded border border-cyan-900/60 bg-[#111a1d] p-1" data-vaa1-cinematic-inline-correction="true">
                                          <Input
                                            autoFocus
                                            value={activeCinematicCorrectionValue}
                                            onChange={(event) => setActiveCinematicCorrectionValue(event.target.value)}
                                            onKeyDown={(event) => {
                                              if (event.key === "Enter") {
                                                void saveCinematicCorrection(entry, activeCinematicCorrectionValue);
                                              }
                                              if (event.key === "Escape") {
                                                setActiveCinematicCorrectionId(null);
                                                setActiveCinematicCorrectionValue("");
                                              }
                                            }}
                                            className="h-7 min-w-0 flex-1 border-white/12 bg-[#191919] px-2 text-[10px] text-slate-200"
                                            aria-label={`Correct ${entry.label}`}
                                          />
                                          <span className="shrink-0 font-mono text-[9px] text-slate-500">
                                            {formatSeconds(entry.start)}–{formatSeconds(entry.end)}
                                          </span>
                                          <button
                                            type="button"
                                            className="rounded border border-cyan-800/60 px-2 py-1 text-[9px] text-cyan-100"
                                            onClick={() => void saveCinematicCorrection(entry, activeCinematicCorrectionValue)}
                                          >
                                            Save
                                          </button>
                                          <button
                                            type="button"
                                            className="rounded border border-white/10 px-2 py-1 text-[9px] text-slate-400"
                                            onClick={() => {
                                              setActiveCinematicCorrectionId(null);
                                              setActiveCinematicCorrectionValue("");
                                            }}
                                          >
                                            Cancel
                                          </button>
                                        </div>
                                      ) : (
                                        <button
                                          type="button"
                                          className="shrink-0 rounded border border-white/8 bg-[#191919] px-2 py-1 text-[10px] text-slate-400 transition-colors hover:text-slate-100"
                                          onClick={() => void saveCinematicCorrection(entry)}
                                        >
                                          Correct
                                        </button>
                                      )}
                                      {entry.origin === "analyst-added" ? (
                                        <button
                                          type="button"
                                          className="shrink-0 rounded border border-red-500/20 bg-[#191919] px-2 py-1 text-[10px] text-red-300/80 transition-colors hover:text-red-200"
                                          onClick={() => {
                                            void deleteCinematicShotAddition(entry);
                                          }}
                                        >
                                          Delete
                                        </button>
                                      ) : null}
                                          </>
                                        );
                                      })()}
                                    </div>
                                  ))}
                                </CollapsibleContent>
                              </Collapsible>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="mt-3 rounded-md border border-white/8 bg-[#141414] px-3 py-2 text-[11px] text-slate-500">
                          No cinematic clue record available for this analysis yet.
                        </div>
                      )}
                    </div>
                  )}
                  {activeVisualView === "inspectors" && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center gap-2 rounded border border-white/8 bg-[#171717] px-3 py-2">
                        <span className="text-[10px] uppercase tracking-wide text-slate-500">
                          Open cue inspector
                        </span>
                        <Select
                          value={activeVisualCueInspector}
                          onValueChange={(key) => {
                            setActiveVisualCueInspector(key);
                            setVisualCuePage(0);
                          }}
                          disabled={!videoId}
                        >
                          <SelectTrigger className="h-8 w-[220px] border-white/10 bg-[#111111] text-[11px] text-slate-300">
                            <SelectValue placeholder="Select visual cue" />
                          </SelectTrigger>
                          <SelectContent className="border-white/12 bg-[#202020] text-slate-200">
                            {VISUAL_CUE_INSPECTOR_OPTIONS.map(([key, label]) => (
                              <SelectItem key={key} value={key}>
                                {label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <span className="text-[10px] text-slate-500">
                          Results open below. The Video panel remains the stable source viewer.
                        </span>
                      </div>
                      {activeVisualCueInspector ? (
                        <div
                          className="rounded border border-white/8 bg-[#151515]"
                          data-vaa1-visual-cue-inspector={activeVisualCueInspector}
                        >
                          <div className="flex items-center justify-between gap-3 border-b border-white/8 px-3 py-2">
                            <div>
                              <div className="text-[11px] uppercase tracking-[0.14em] text-slate-300">
                                {activeVisualCueLabel}
                              </div>
                              <div className="mt-1 text-[10px] text-slate-500">
                                Source-linked cue evidence for the current analysis.
                              </div>
                            </div>
                            <button
                              type="button"
                              className="text-[10px] text-slate-500 hover:text-slate-300"
                              onClick={() => setActiveVisualCueInspector("")}
                            >
                              Close
                            </button>
                          </div>
                          {activeVisualCueInspector === "color" ? (
                            colorRegimeSummary ? (
                              <div className="space-y-3 px-3 py-3">
                                <div className="grid gap-px overflow-hidden rounded border border-white/8 bg-white/8 sm:grid-cols-4">
                                  {[
                                    ["Dominant tone", colorRegimeSummary.dominantTone],
                                    [
                                      "Mean brightness",
                                      colorRegimeSummary.brightness?.toFixed(2) ?? "unavailable",
                                    ],
                                    [
                                      "Mean contrast",
                                      colorRegimeSummary.contrast?.toFixed(2) ?? "unavailable",
                                    ],
                                    [
                                      "Mean saturation",
                                      colorRegimeSummary.saturation?.toFixed(2) ?? "unavailable",
                                    ],
                                  ].map(([label, value]) => (
                                    <div key={label} className="bg-[#121212] px-3 py-2">
                                      <div className="text-[9px] uppercase tracking-wide text-slate-500">
                                        {label}
                                      </div>
                                      <div className="mt-1 text-[11px] text-slate-200">
                                        {value}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  {colorRegimeSummary.sampleCount} measured whole-frame samples
                                </div>
                                <div className="overflow-x-auto rounded border border-white/8">
                                  <table className="w-full border-collapse text-left text-[10px]">
                                    <thead className="bg-[#181818] uppercase tracking-wide text-slate-500">
                                      <tr>
                                        <th className="px-3 py-2 font-normal">Source time</th>
                                        <th className="px-3 py-2 font-normal">Tone</th>
                                        <th className="px-3 py-2 font-normal">Brightness</th>
                                        <th className="px-3 py-2 font-normal">Contrast</th>
                                        <th className="px-3 py-2 font-normal">Saturation</th>
                                        <th className="px-3 py-2 font-normal">Evidence</th>
                                        <th className="px-3 py-2 font-normal">Action</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/8 bg-[#121212] text-slate-400">
                                      {pagedColorRegimeSamples.map(({ timestamp, zone }, index) => (
                                        <tr key={`${timestamp}-${index}`} className="hover:bg-white/[0.025]">
                                          <td className="whitespace-nowrap px-3 py-2 text-slate-300">
                                            {formatSeconds(timestamp)}
                                          </td>
                                          <td className="px-3 py-2">{zone?.dominant_tone || "unclassified"}</td>
                                          <td className="px-3 py-2">
                                            {Number(zone?.brightness ?? zone?.brightness_value ?? 0).toFixed(2)}
                                          </td>
                                          <td className="px-3 py-2">{Number(zone?.contrast ?? 0).toFixed(2)}</td>
                                          <td className="px-3 py-2">{Number(zone?.saturation ?? 0).toFixed(2)}</td>
                                          <td className="whitespace-nowrap px-3 py-2 text-slate-500">
                                            measured · whole frame
                                          </td>
                                          <td className="px-3 py-2">
                                            <button
                                              type="button"
                                              className="text-cyan-300/80 hover:text-cyan-200"
                                              onClick={() => {
                                                if (!videoId) return;
                                                publishSourceTime(videoId, timestamp);
                                              }}
                                            >
                                              Open source
                                            </button>
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            ) : (
                              <div className="px-3 py-4 text-[11px] text-slate-500">
                                No source-linked color-regime measurements are available for this analysis.
                              </div>
                            )
                          ) : (
                            <div className="space-y-3 px-3 py-3">
                              <div className="flex items-center justify-between gap-3 text-[10px] text-slate-500">
                                <span>
                                  {activeVisualCueEntries.length
                                    ? `${activeVisualCueEntries.length} source-linked records`
                                    : "No source-linked records available"}
                                </span>
                                <span>Measured or detector-derived evidence</span>
                              </div>
                              {activeVisualCueEntries.length ? (
                                <div className="overflow-x-auto rounded border border-white/8">
                                  <table className="w-full border-collapse text-left text-[10px]">
                                    <thead className="bg-[#181818] uppercase tracking-wide text-slate-500">
                                      <tr>
                                        <th className="px-3 py-2 font-normal">Source interval</th>
                                        <th className="px-3 py-2 font-normal">Reading</th>
                                        <th className="px-3 py-2 font-normal">Authority</th>
                                        <th className="px-3 py-2 font-normal">Actions</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/8 bg-[#121212] text-slate-400">
                                      {pagedVisualCueEntries.map((entry, index) => (
                                        <tr
                                          key={`${entry.key}-${entry.start}-${entry.end}-${index}`}
                                          className="hover:bg-white/[0.025]"
                                          onContextMenu={(event) => {
                                            event.preventDefault();
                                            event.stopPropagation();
                                            setCinematicContextMenu({
                                              x: event.clientX,
                                              y: event.clientY,
                                              entry,
                                            });
                                          }}
                                        >
                                          <td className="whitespace-nowrap px-3 py-2 text-slate-300">
                                            {formatSeconds(entry.start)}
                                            {entry.end > entry.start
                                              ? `–${formatSeconds(entry.end)}`
                                              : ""}
                                          </td>
                                          <td className="px-3 py-2 text-slate-300">
                                            {getCorrectedCinematicEntry(entry)}
                                          </td>
                                          <td className="whitespace-nowrap px-3 py-2 text-slate-500">
                                            {entry.origin}
                                          </td>
                                          <td className="whitespace-nowrap px-3 py-2">
                                            {activeCinematicCorrectionId === cinematicEntryId(entry) ? (
                                              <div className="flex min-w-[320px] items-center gap-1" data-vaa1-cinematic-inline-correction="true">
                                                <Input
                                                  autoFocus
                                                  value={activeCinematicCorrectionValue}
                                                  onChange={(event) => setActiveCinematicCorrectionValue(event.target.value)}
                                                  onKeyDown={(event) => {
                                                    if (event.key === "Enter") void saveCinematicCorrection(entry, activeCinematicCorrectionValue);
                                                    if (event.key === "Escape") {
                                                      setActiveCinematicCorrectionId(null);
                                                      setActiveCinematicCorrectionValue("");
                                                    }
                                                  }}
                                                  className="h-7 min-w-0 flex-1 border-white/12 bg-[#191919] px-2 text-[10px] text-slate-200"
                                                  aria-label={`Correct ${entry.label}`}
                                                />
                                                <button type="button" className="text-cyan-300/80 hover:text-cyan-200" onClick={() => void saveCinematicCorrection(entry, activeCinematicCorrectionValue)}>Save</button>
                                                <button type="button" className="text-slate-500 hover:text-slate-300" onClick={() => { setActiveCinematicCorrectionId(null); setActiveCinematicCorrectionValue(""); }}>Cancel</button>
                                              </div>
                                            ) : (
                                              <>
                                                <button
                                                  type="button"
                                                  className="mr-3 text-cyan-300/80 hover:text-cyan-200"
                                                  onClick={() => {
                                                    if (!videoId) return;
                                                    publishSourceTime(videoId, entry.start);
                                                  }}
                                                >
                                                  Open source
                                                </button>
                                                <button
                                                  type="button"
                                                  className="text-slate-500 hover:text-slate-300"
                                                  onClick={() => void saveCinematicCorrection(entry)}
                                                >
                                                  Correct
                                                </button>
                                              </>
                                            )}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              ) : (
                                <div className="border-l-2 border-slate-700 pl-3 text-[11px] text-slate-500">
                                  This analysis contains no governed measurement or detector
                                  basis for {activeVisualCueLabel.toLowerCase()}.
                                </div>
                              )}
                            </div>
                          )}
                          {activeVisualCueRowCount > 0 ? (
                            <div className="flex items-center justify-between gap-3 border-t border-white/8 px-3 py-2 text-[10px] text-slate-500">
                              <span>
                                Rows {visualCuePage * VISUAL_CUE_PAGE_SIZE + 1}–
                                {Math.min(
                                  (visualCuePage + 1) * VISUAL_CUE_PAGE_SIZE,
                                  activeVisualCueRowCount,
                                )}{" "}
                                of {activeVisualCueRowCount}
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  className="rounded border border-white/8 px-2 py-1 disabled:opacity-30"
                                  disabled={visualCuePage === 0}
                                  onClick={() => setVisualCuePage((page) => Math.max(0, page - 1))}
                                >
                                  Previous
                                </button>
                                <span>
                                  Page {visualCuePage + 1} of {activeVisualCuePageCount}
                                </span>
                                <button
                                  type="button"
                                  className="rounded border border-white/8 px-2 py-1 disabled:opacity-30"
                                  disabled={visualCuePage + 1 >= activeVisualCuePageCount}
                                  onClick={() =>
                                    setVisualCuePage((page) =>
                                      Math.min(activeVisualCuePageCount - 1, page + 1),
                                    )
                                  }
                                >
                                  Next
                                </button>
                              </div>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                      <div className="grid gap-2 md:grid-cols-2">
                        <ManualAnnotationLeafSection
                          title="Manual action annotations"
                          categoryTone="Analyst-observed actions and event beats."
                          items={manualActionAnnotations}
                          videoId={videoId}
                        />
                        <ManualAnnotationLeafSection
                          title="Manual Narrative Agent annotations"
                          categoryTone="Narrative Agent and role evidence kept separate from object detections."
                          items={manualIdentificationAnnotations}
                          videoId={videoId}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeWorkspace === "forensic" && (
                <div className="space-y-3 rounded border border-white/8 bg-[#151515] p-3 text-xs text-slate-300">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="text-[11px] uppercase tracking-[0.16em] text-slate-400">
                        Forensic render
                      </div>
                      <div className="mt-1 text-[11px] leading-relaxed text-slate-500">
                        Governed snippet rendering for selected source windows.
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-8 border-white/10 bg-transparent px-2 text-[10px] text-slate-300 hover:bg-white/5"
                      disabled={!videoId || forensicJobsLoading}
                      onClick={() => void loadForensicRenderJobs()}
                    >
                      Refresh jobs
                    </Button>
                  </div>

                  <div className="rounded border border-white/10 bg-[#111111] p-3">
                    <div className="mb-3 grid gap-3 md:grid-cols-2">
                      <div className="space-y-1">
                        <Label htmlFor="forensic-mode">Mode</Label>
                        <Select
                          value={forensicMode}
                          onValueChange={(value: "science_grade" | "forensic_accuracy") =>
                            setForensicMode(value)
                          }
                          disabled={!videoId || forensicCreating}
                        >
                          <SelectTrigger
                            id="forensic-mode"
                            className={selectSurfaceClassName}
                          >
                            <SelectValue placeholder="Render mode" />
                          </SelectTrigger>
                          <SelectContent className={selectContentClassName}>
                            <SelectItem value="science_grade">Science grade</SelectItem>
                            <SelectItem value="forensic_accuracy">
                              Forensic accuracy
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="forensic-fps">Requested FPS</Label>
                        <Input
                          id="forensic-fps"
                          type="number"
                          min="0"
                          step="0.1"
                          value={forensicRequestedFps}
                          onChange={(event) => setForensicRequestedFps(event.target.value)}
                          disabled={!videoId || forensicCreating}
                          className="h-9 border-white/10 bg-[#171717] text-slate-200"
                          placeholder="Preset"
                        />
                      </div>
                    </div>

                    <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
                      <div className="space-y-1">
                        <Label htmlFor="forensic-start">Start seconds</Label>
                        <Input
                          id="forensic-start"
                          type="number"
                          min="0"
                          step="0.001"
                          value={forensicStart}
                          onChange={(event) => setForensicStart(event.target.value)}
                          disabled={!videoId || forensicCreating}
                          className="h-9 border-white/10 bg-[#171717] text-slate-200"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="forensic-end">End seconds</Label>
                        <Input
                          id="forensic-end"
                          type="number"
                          min="0"
                          step="0.001"
                          value={forensicEnd}
                          onChange={(event) => setForensicEnd(event.target.value)}
                          disabled={!videoId || forensicCreating}
                          className="h-9 border-white/10 bg-[#171717] text-slate-200"
                        />
                      </div>
                      <div className="flex items-end">
                        <Button
                          type="button"
                          variant="outline"
                          className="h-9 border-white/10 bg-transparent px-2 text-[10px] text-slate-300 hover:bg-white/5"
                          disabled={!videoId || forensicCreating}
                          onClick={setForensicWindowFromCurrentTime}
                        >
                          Use time
                        </Button>
                      </div>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                      <Button
                        type="button"
                        variant="outline"
                        className="h-8 border-white/10 bg-transparent px-2 text-[10px] text-slate-300 hover:bg-white/5"
                        disabled={
                          !videoId ||
                          forensicCreating ||
                          typeof forensicSourceMarks.a !== "number" ||
                          typeof forensicSourceMarks.b !== "number"
                        }
                        onClick={setForensicWindowFromMarks}
                      >
                        Use A/B
                      </Button>
                      {typeof forensicSourceMarks.a === "number" ? (
                        <span>A {formatSeconds(forensicSourceMarks.a)}</span>
                      ) : (
                        <span>A not set</span>
                      )}
                      {typeof forensicSourceMarks.b === "number" ? (
                        <span>B {formatSeconds(forensicSourceMarks.b)}</span>
                      ) : (
                        <span>B not set</span>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        className="h-8 border-amber-300/20 bg-amber-300/5 px-2 text-[10px] text-amber-100 hover:bg-amber-300/10"
                        disabled={!videoId || forensicCreating}
                        onClick={trimForensicEndToCurrentTime}
                      >
                        End at current time
                      </Button>
                    </div>

                    <div className="mt-3 rounded border border-white/8 bg-[#151515] p-3">
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <Label htmlFor="forensic-region" className="text-slate-300">
                          Static region
                        </Label>
                        <Switch
                          id="forensic-region"
                          checked={forensicRegionEnabled}
                          onCheckedChange={setForensicRegionEnabled}
                          disabled={!videoId || forensicCreating}
                        />
                      </div>
                      {forensicRegionEnabled && (
                        <div className="space-y-2">
                          <div className="grid grid-cols-2 gap-2 md:grid-cols-[1fr_1fr_1fr_1fr_1.4fr]">
                            {(["x", "y", "w", "h"] as const).map((key) => (
                              <Input
                                key={key}
                                aria-label={`Region ${key}`}
                                type="number"
                                min={key === "w" || key === "h" ? "1" : "0"}
                                step="1"
                                value={forensicRegion[key]}
                                onChange={(event) =>
                                  setForensicRegion((current) => ({
                                    ...current,
                                    [key]: event.target.value,
                                  }))
                                }
                                disabled={!videoId || forensicCreating}
                                className="h-8 border-white/10 bg-[#171717] text-slate-200"
                                placeholder={key}
                              />
                            ))}
                            <Select
                              value={forensicRegionIntent}
                              onValueChange={(value: ForensicRoiIntent) =>
                                setForensicRegionIntent(value)
                              }
                              disabled={!videoId || forensicCreating}
                            >
                              <SelectTrigger className={selectSurfaceClassName}>
                                <SelectValue placeholder="Intent" />
                              </SelectTrigger>
                              <SelectContent className={selectContentClassName}>
                                {FORENSIC_ROI_INTENT_OPTIONS.map((option) => (
                                  <SelectItem key={option.value} value={option.value}>
                                    {option.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                            <Button
                              type="button"
                              variant="outline"
                              className="h-8 border-cyan-300/30 bg-cyan-300/10 px-2 text-[10px] text-cyan-100 hover:bg-cyan-300/15"
                              disabled={!videoId || forensicCreating}
                              onClick={() => addForensicRegionKeyframe()}
                            >
                              Save current ROI keyframe
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              className="h-8 border-white/10 bg-transparent px-2 text-[10px] text-slate-300 hover:bg-white/5"
                              disabled={forensicRegionTrack.length === 0 || forensicCreating}
                              onClick={() => setForensicRegionTrack([])}
                            >
                              Clear path
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              className="h-8 border-white/10 bg-transparent px-2 text-[10px] text-slate-300 hover:bg-white/5"
                              disabled={forensicRegionTrack.length === 0 || forensicCreating}
                              onClick={fitForensicWindowToRoiKeyframes}
                            >
                              Fit window to path
                            </Button>
                            <span>
                              {forensicRegionTrack.length > 0
                                ? `${forensicRegionTrack.length} ROI keyframe${
                                    forensicRegionTrack.length === 1 ? "" : "s"
                                  } saved`
                                : "No ROI keyframes saved yet"}
                            </span>
                          </div>
                          {forensicRegionTrack.length > 0 ? (
                            <div className="flex flex-wrap gap-1 text-[10px] text-cyan-100/80">
                              {forensicRegionTrack.map((keyframe) => (
                                <button
                                  key={`${keyframe.time}-${keyframe.region.x}-${keyframe.region.y}`}
                                  type="button"
                                  className="rounded border border-cyan-400/20 px-2 py-1 hover:bg-cyan-400/10"
                                  onClick={() => {
                                    setForensicRegion({
                                      x: String(keyframe.region.x),
                                      y: String(keyframe.region.y),
                                      w: String(keyframe.region.w),
                                      h: String(keyframe.region.h),
                                    });
                                    openVideoAtTime(keyframe.time);
                                  }}
                                >
                                  {formatSeconds(keyframe.time)} / {keyframe.intent || forensicRegionIntent}
                                </button>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                        <Button
                          type="button"
                          variant="outline"
                          className="h-8 border-white/10 bg-transparent px-2 text-[10px] text-slate-300 hover:bg-white/5"
                          disabled={!videoId || forensicCreating}
                          onClick={openForensicRoiTool}
                        >
                          Draw ROI
                        </Button>
                        {forensicRegionSource ? (
                          <span>{forensicRegionSource}</span>
                        ) : (
                          <span>Draw on the Video panel to fill this region.</span>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 space-y-1">
                      <Label htmlFor="forensic-reason">Reason</Label>
                      <Input
                        id="forensic-reason"
                        value={forensicReason}
                        onChange={(event) => setForensicReason(event.target.value)}
                        disabled={!videoId || forensicCreating}
                        className="h-9 border-white/10 bg-[#171717] text-slate-200"
                        placeholder="Analyst note for the render ledger"
                      />
                    </div>

                    {forensicJobsError && (
                      <div className="mt-3 rounded border border-red-500/20 bg-red-950/10 px-3 py-2 text-[11px] text-red-200/80">
                        {forensicJobsError}
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        disabled={!videoId || forensicCreating}
                        onClick={() => void createForensicRenderJob()}
                        className="bg-slate-200 text-slate-950 hover:bg-white"
                      >
                        {forensicCreating ? "Rendering..." : "Create render job"}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={!videoId}
                        className="border-white/10 bg-transparent text-slate-300 hover:bg-white/5"
                        onClick={() => openVideoAtTime(parseSecondsInput(forensicStart) ?? 0)}
                      >
                        Open source time
                      </Button>
                    </div>
                  </div>

                  <div className="rounded border border-emerald-500/20 bg-emerald-950/10 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="text-[10px] uppercase tracking-[0.14em] text-emerald-100/75">
                          Source sampler
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500">
                          Capture governed visual/audio samples from the same source window.
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-8 border-emerald-500/20 bg-transparent px-2 text-[10px] text-emerald-100 hover:bg-emerald-900/20"
                        disabled={!videoId || sourceSamplesLoading}
                        onClick={() => void loadSourceSamples()}
                      >
                        Refresh samples
                      </Button>
                    </div>
                    <div className="mt-3 grid gap-3 md:grid-cols-3">
                      <div className="space-y-1">
                        <Label htmlFor="source-sample-type">Sample type</Label>
                        <Select
                          value={sourceSampleType}
                          onValueChange={(value: "visual" | "audio" | "visual_audio") =>
                            setSourceSampleType(value)
                          }
                          disabled={!videoId || sourceSampleCreating}
                        >
                          <SelectTrigger
                            id="source-sample-type"
                            className={selectSurfaceClassName}
                          >
                            <SelectValue placeholder="Sample type" />
                          </SelectTrigger>
                          <SelectContent className={selectContentClassName}>
                            <SelectItem value="visual_audio">Visual + audio</SelectItem>
                            <SelectItem value="visual">Visual still</SelectItem>
                            <SelectItem value="audio">Audio snippet</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="source-sample-label">Label</Label>
                        <Input
                          id="source-sample-label"
                          value={sourceSampleLabel}
                          onChange={(event) => setSourceSampleLabel(event.target.value)}
                          disabled={!videoId || sourceSampleCreating}
                          className="h-9 border-white/10 bg-[#171717] text-slate-200"
                          placeholder="Person, voice, or scene"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="source-sample-purpose">Purpose</Label>
                        <Input
                          id="source-sample-purpose"
                          value={sourceSamplePurpose}
                          onChange={(event) => setSourceSamplePurpose(event.target.value)}
                          disabled={!videoId || sourceSampleCreating}
                          className="h-9 border-white/10 bg-[#171717] text-slate-200"
                          placeholder="Reference, comparison, Narrative Agent"
                        />
                      </div>
                    </div>
                    <div className="mt-3">
                      <Button
                        type="button"
                        disabled={!videoId || sourceSampleCreating}
                        onClick={() => void createSourceSample()}
                        className="bg-emerald-200 text-emerald-950 hover:bg-emerald-100"
                      >
                        {sourceSampleCreating ? "Sampling..." : "Create source sample"}
                      </Button>
                    </div>
                  </div>

                  <div className="overflow-hidden rounded border border-sky-500/20 bg-[#101214]">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-500/10 px-3 py-2">
                      <div>
                        <div className="text-[10px] uppercase tracking-[0.14em] text-sky-100/75">
                          Artifact inspector
                        </div>
                        <div className="mt-0.5 max-w-full truncate text-[11px] text-slate-400">
                          {getForensicOpenAssetTitle()}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {!forensicOpenAsset && forensicJobs[0] ? (
                          <Button
                            type="button"
                            variant="outline"
                            className="h-8 border-white/10 bg-transparent px-2 text-[10px] text-slate-300 hover:bg-white/5"
                            onClick={() =>
                              setForensicOpenAsset({ kind: "render", job: forensicJobs[0] })
                            }
                          >
                            Latest
                          </Button>
                        ) : null}
                        {forensicOpenAsset ? (
                          <a
                            className="inline-flex h-8 items-center rounded border border-white/10 px-2 text-[10px] text-slate-300 transition hover:bg-white/5"
                            href={getForensicOpenAssetUrl()}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Open in tab
                          </a>
                        ) : null}
                        {forensicOpenAsset?.kind === "render" ? (
                          <a
                            className="inline-flex h-8 items-center rounded border border-sky-300/20 bg-sky-300/5 px-2 text-[10px] text-sky-100 transition hover:bg-sky-300/10"
                            href={apiService.getForensicRenderTracebackUrl(
                              forensicOpenAsset.job.analysis_id,
                              forensicOpenAsset.job.render_job_id,
                            )}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Traceback
                          </a>
                        ) : null}
                        {forensicOpenAsset ? (
                          <Button
                            type="button"
                            variant="outline"
                            className="h-8 border-white/10 bg-transparent px-2 text-[10px] text-slate-300 hover:bg-white/5"
                            onClick={() => setForensicOpenAsset(null)}
                          >
                            Close
                          </Button>
                        ) : null}
                      </div>
                    </div>
                    <div className="p-3">
                      {!forensicOpenAsset ? (
                        <div className="rounded border border-white/8 bg-[#151515] px-3 py-4 text-[11px] text-slate-500">
                          Open a render job or source sample from the ledgers below.
                        </div>
                      ) : forensicOpenAsset.kind === "render" ? (
                        <div className="space-y-3">
                          <video
                            key={getForensicOpenAssetUrl()}
                            controls
                            className="max-h-[420px] w-full rounded border border-white/10 bg-black"
                            src={getForensicOpenAssetUrl()}
                          />
                          <div className="grid gap-2 text-[11px] text-slate-400 md:grid-cols-3">
                            <div>Window {formatSeconds(forensicOpenAsset.job.time_start)}-{formatSeconds(forensicOpenAsset.job.time_end)}</div>
                            <div>Frames {forensicOpenAsset.job.rendered_frames ?? "n/a"}</div>
                            <div>
                              Region {forensicOpenAsset.job.region_type || "n/a"}
                              {forensicOpenAsset.job.region_intent
                                ? ` / ${forensicOpenAsset.job.region_intent}`
                                : ""}
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              className="h-8 border-white/10 bg-transparent px-2 text-[10px] text-slate-300 hover:bg-white/5"
                              onClick={() =>
                                openVideoAtTime(forensicOpenAsset.job.time_start ?? 0)
                              }
                            >
                              Source time
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              className="h-8 border-amber-300/20 bg-amber-300/5 px-2 text-[10px] text-amber-100 hover:bg-amber-300/10"
                              onClick={() =>
                                openRenderForNativeAnnotation(forensicOpenAsset.job)
                              }
                            >
                              Annotate source ROI
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              className="h-8 border-white/10 bg-transparent px-2 text-[10px] text-slate-300 hover:bg-white/5"
                              onClick={() => {
                                setForensicStart(
                                  String(forensicOpenAsset.job.time_start ?? ""),
                                );
                                setForensicEnd(String(forensicOpenAsset.job.time_end ?? ""));
                                if (forensicOpenAsset.job.region) {
                                  setForensicRegionEnabled(true);
                                  setForensicRegion({
                                    x: String(forensicOpenAsset.job.region.x),
                                    y: String(forensicOpenAsset.job.region.y),
                                    w: String(forensicOpenAsset.job.region.w),
                                    h: String(forensicOpenAsset.job.region.h),
                                  });
                                }
                                setForensicRegionIntent(
                                  (forensicOpenAsset.job.region_intent as ForensicRoiIntent) ||
                                    forensicRegionIntent,
                                );
                                setForensicRegionTrack(
                                  forensicOpenAsset.job.region_track || [],
                                );
                              }}
                            >
                              Use settings
                            </Button>
                          </div>
                          {(() => {
                            const adoptedContext = asRecord(
                              forensicOpenAsset.job.adopted_context,
                            );
                            const summary = asRecord(adoptedContext.summary);
                            const metadata = asRecord(adoptedContext.metadata_refs);
                            const activeIdentities = compactLabels(
                              summary.active_identity_labels,
                            );
                            const metadataPersons = Array.isArray(metadata.persons)
                              ? metadata.persons
                                  .map((item) => {
                                    const record = asRecord(item);
                                    return String(
                                      record.name || record.label || item || "",
                                    ).trim();
                                  })
                                  .filter(Boolean)
                                  .slice(0, 5)
                              : [];
                            const objectLabels = contextRefLabels(
                              adoptedContext.object_track_refs,
                            );
                            const manualLabels = contextRefLabels(
                              adoptedContext.manual_annotation_refs,
                            );
                            return (
                              <div className="rounded border border-white/8 bg-[#151515] px-3 py-2 text-[11px] text-slate-400">
                                <div className="mb-1 text-[10px] uppercase tracking-[0.14em] text-slate-500">
                                  Adopted context
                                </div>
                                <div className="grid gap-2 md:grid-cols-2">
                                  <div>
                                    Narrative Agent{" "}
                                    {activeIdentities.length
                                      ? activeIdentities.join(", ")
                                      : "none linked"}
                                  </div>
                                  <div>
                                    Persons{" "}
                                    {metadataPersons.length
                                      ? metadataPersons.join(", ")
                                      : "none listed"}
                                  </div>
                                  <div>
                                    Objects{" "}
                                    {objectLabels.length
                                      ? objectLabels.join(", ")
                                      : "none in ROI/time"}
                                  </div>
                                  <div>
                                    Manual{" "}
                                    {manualLabels.length
                                      ? manualLabels.join(", ")
                                      : "none in window"}
                                  </div>
                                </div>
                              </div>
                            );
                          })()}
                          {forensicOpenAsset.job.reason ? (
                            <div className="rounded border border-white/8 bg-[#151515] px-3 py-2 text-[11px] text-slate-400">
                              {forensicOpenAsset.job.reason}
                            </div>
                          ) : null}
                          {forensicOpenAsset.job.traceback_record_path ? (
                            <div className="rounded border border-sky-300/10 bg-sky-300/5 px-3 py-2 text-[11px] text-sky-100/80">
                              Traceback record linked. Artifact checksum{" "}
                              {forensicOpenAsset.job.artifact_sha256
                                ? forensicOpenAsset.job.artifact_sha256.slice(0, 16)
                                : "pending"}
                              .
                            </div>
                          ) : null}
                        </div>
                      ) : forensicOpenAsset.assetType === "visual" ? (
                        <div className="space-y-3">
                          <img
                            key={getForensicOpenAssetUrl()}
                            src={getForensicOpenAssetUrl()}
                            alt={forensicOpenAsset.sample.label || "Source visual sample"}
                            className="max-h-[520px] w-full rounded border border-white/10 bg-black object-contain"
                          />
                          <div className="grid gap-2 text-[11px] text-slate-400 md:grid-cols-3">
                            <div>Window {formatSeconds(forensicOpenAsset.sample.time_start)}-{formatSeconds(forensicOpenAsset.sample.time_end)}</div>
                            <div>Frame {forensicOpenAsset.sample.visual?.frame_index ?? "n/a"}</div>
                            <div>FPS {forensicOpenAsset.sample.visual?.source_fps ?? "n/a"}</div>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <audio
                            key={getForensicOpenAssetUrl()}
                            controls
                            className="w-full"
                            src={getForensicOpenAssetUrl()}
                          />
                          <div className="grid gap-2 text-[11px] text-slate-400 md:grid-cols-3">
                            <div>Window {formatSeconds(forensicOpenAsset.sample.time_start)}-{formatSeconds(forensicOpenAsset.sample.time_end)}</div>
                            <div>Sample rate {forensicOpenAsset.sample.audio?.sample_rate ?? "n/a"}</div>
                            <div>Frames {forensicOpenAsset.sample.audio?.audio_start_frame ?? "n/a"}-{forensicOpenAsset.sample.audio?.audio_end_frame ?? "n/a"}</div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="overflow-hidden rounded border border-white/10 bg-[#111111]">
                    <div className="flex items-center justify-between border-b border-white/8 px-3 py-2">
                      <div className="text-[10px] uppercase tracking-[0.14em] text-slate-500">
                        Render job ledger
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {forensicJobsLoading
                          ? "Loading"
                          : `${forensicJobs.length} job${forensicJobs.length === 1 ? "" : "s"}`}
                      </div>
                    </div>
                    {forensicJobs.length > 0 ? (
                      <div className="divide-y divide-white/8">
                        {forensicJobs.map((job) => {
                          const adoptedContext = job.adopted_context || {};
                          const ledgerTitle = buildForensicJobLedgerTitle(job);
                          return (
                            <div
                              key={job.render_job_id}
                              className="grid gap-3 px-3 py-3 text-[11px] text-slate-400 md:grid-cols-[1fr_auto]"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="truncate text-slate-100">
                                    {ledgerTitle}
                                  </span>
                                  <span className="rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-slate-300">
                                    {job.mode === "science_grade"
                                      ? "Science grade"
                                      : "Forensic accuracy"}
                                  </span>
                                  <span className="text-slate-500">
                                    {job.status || "recorded"}
                                  </span>
                                </div>
                                <div className="mt-1 truncate font-mono text-[10px] text-slate-600">
                                  job {job.render_job_id}
                                </div>
                                <div className="mt-1">
                                  {formatSeconds(job.time_start)}-{formatSeconds(job.time_end)}
                                  {job.target_fps ? ` / ${job.target_fps} FPS` : ""}
                                  {job.rendered_frames
                                    ? ` / ${job.rendered_frames} frames`
                                    : ""}
                                  {job.region_track?.length
                                    ? ` / ${job.region_track.length} ROI keyframes`
                                    : ""}
                                </div>
                                {job.region_intent ? (
                                  <div className="mt-1 truncate text-slate-500">
                                    Intent {formatForensicIntentLabel(job.region_intent)}
                                  </div>
                                ) : null}
                                <div className="mt-2 flex flex-wrap gap-2 text-[10px] text-slate-500">
                                  <span>
                                    Metadata {compactCount(adoptedContext.metadata_refs)}
                                  </span>
                                  <span>
                                    Manual {compactCount(adoptedContext.manual_annotation_refs)}
                                  </span>
                                  <span>
                                    Narrative Agent {compactCount(adoptedContext.identity_refs)}
                                  </span>
                                  <span>
                                    Transcript {compactCount(adoptedContext.transcript_refs)}
                                  </span>
                                  <span>OCR {compactCount(adoptedContext.ocr_refs)}</span>
                                </div>
                              </div>
                              <div className="flex shrink-0 flex-wrap items-center gap-2 md:justify-end">
                                <Button
                                  type="button"
                                  variant="outline"
                                  className="h-8 border-white/10 bg-transparent px-2 text-[10px] text-slate-300 hover:bg-white/5"
                                  onClick={() => setForensicOpenAsset({ kind: "render", job })}
                                >
                                  Open
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  className="h-8 border-white/10 bg-transparent px-2 text-[10px] text-slate-300 hover:bg-white/5"
                                  onClick={() => openVideoAtTime(job.time_start)}
                                >
                                  Source
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  className="h-8 border-amber-300/20 bg-amber-300/5 px-2 text-[10px] text-amber-100 hover:bg-amber-300/10"
                                  onClick={() => openRenderForNativeAnnotation(job)}
                                >
                                  Annotate
                                </Button>
                                <a
                                  className="inline-flex h-8 items-center rounded border border-white/10 px-2 text-[10px] text-slate-300 transition hover:bg-white/5"
                                  href={apiService.getForensicRenderDownloadUrl(
                                    job.analysis_id,
                                    job.render_job_id,
                                  )}
                                >
                                  Download
                                </a>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="px-3 py-4 text-[11px] text-slate-500">
                        No forensic render jobs are recorded for this analysis yet.
                      </div>
                    )}
                  </div>

                  <div className="overflow-hidden rounded border border-emerald-500/20 bg-[#111111]">
                    <div className="flex items-center justify-between border-b border-emerald-500/10 px-3 py-2">
                      <div className="text-[10px] uppercase tracking-[0.14em] text-emerald-100/70">
                        Source sample ledger
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {sourceSamplesLoading
                          ? "Loading"
                          : `${sourceSamples.length} sample${sourceSamples.length === 1 ? "" : "s"}`}
                      </div>
                    </div>
                    {sourceSamples.length > 0 ? (
                      <div className="divide-y divide-white/8">
                        {sourceSamples.map((sample) => (
                          <div
                            key={sample.sample_id}
                            className="grid gap-3 px-3 py-3 text-[11px] text-slate-400 md:grid-cols-[1fr_auto]"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-slate-200">
                                  {sample.sample_id}
                                </span>
                                <span className="rounded border border-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-100/80">
                                  {sample.sample_type}
                                </span>
                                <span>{sample.status || "recorded"}</span>
                              </div>
                              <div className="mt-1">
                                {formatSeconds(sample.time_start)}-
                                {formatSeconds(sample.time_end)}
                                {sample.label ? ` / ${sample.label}` : ""}
                              </div>
                              {sample.purpose ? (
                                <div className="mt-1 text-slate-500">{sample.purpose}</div>
                              ) : null}
                            </div>
                            <div className="flex shrink-0 flex-wrap items-center gap-2 md:justify-end">
                              <Button
                                type="button"
                                variant="outline"
                                className="h-8 border-white/10 bg-transparent px-2 text-[10px] text-slate-300 hover:bg-white/5"
                                onClick={() => openVideoAtTime(sample.time_start)}
                              >
                                Source
                              </Button>
                              {sample.visual ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  className="h-8 border-white/10 bg-transparent px-2 text-[10px] text-slate-300 hover:bg-white/5"
                                  onClick={() =>
                                    setForensicOpenAsset({
                                      kind: "sample",
                                      sample,
                                      assetType: "visual",
                                    })
                                  }
                                >
                                  Visual
                                </Button>
                              ) : null}
                              {sample.audio ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  className="h-8 border-white/10 bg-transparent px-2 text-[10px] text-slate-300 hover:bg-white/5"
                                  onClick={() =>
                                    setForensicOpenAsset({
                                      kind: "sample",
                                      sample,
                                      assetType: "audio",
                                    })
                                  }
                                >
                                  Audio
                                </Button>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="px-3 py-4 text-[11px] text-slate-500">
                        No source samples are recorded for this analysis yet.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeWorkspace === "ai_agent" && (
                <div className="space-y-3 rounded-md border border-white/10 bg-[#1b1b1b] p-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 text-sm text-slate-200">
                        <Bot className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                        AI Agent processes
                      </div>
                      <div className="max-w-2xl text-xs text-slate-500">
                        Governed starter contracts for optional metadata, web comparison,
                        LLM, report, audio command, and learning processes.
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void loadAiAgentFeatureStarters()}
                        disabled={aiAgentManifestLoading || aiAgentManifestWriting}
                        className="border-white/12 bg-[#202020] text-slate-200 hover:bg-[#252525]"
                      >
                        Refresh
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void persistAiAgentFeatureStarters()}
                        disabled={aiAgentManifestLoading || aiAgentManifestWriting}
                        className="bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/25"
                      >
                        <FileCheck2 className="mr-2 h-4 w-4" aria-hidden="true" />
                        Write manifest
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void writeSceneCardReportDraft()}
                        disabled={!videoId || aiAgentReportDraftWriting}
                        className="border-white/12 bg-[#202020] text-slate-200 hover:bg-[#252525]"
                      >
                        Scene Card report draft
                      </Button>
                    </div>
                  </div>

                  <details className="rounded-md border border-cyan-400/15 bg-[#141414]">
                    <summary className="cursor-pointer list-none px-3 py-2 marker:hidden">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-sm text-cyan-100">Governed AI assistance</div>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            Prepare an analyst-controlled proposal. Nothing executes and Master Schema is not changed.
                          </div>
                        </div>
                        <span className="rounded border border-cyan-400/20 bg-cyan-400/10 px-2 py-1 text-[10px] uppercase tracking-wide text-cyan-100">
                          proposal only
                        </span>
                      </div>
                    </summary>
                    <div className="space-y-3 border-t border-white/8 p-3">
                      <div className="grid gap-3 lg:grid-cols-[minmax(220px,0.8fr)_minmax(320px,1.6fr)]">
                        <div className="space-y-1">
                          <Label htmlFor="ai-tools-assistance-role">Assistance role</Label>
                          <Select value={aiToolsRole} onValueChange={setAiToolsRole}>
                            <SelectTrigger id="ai-tools-assistance-role" className={selectSurfaceClassName}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className={selectContentClassName}>
                              <SelectItem value="workflow_cost_quality_optimization">Cost and quality workflow</SelectItem>
                              <SelectItem value="minimum_sufficient_material">Minimum sufficient material</SelectItem>
                              <SelectItem value="artifact_knowledge_search_collection">Artefact and knowledge collection</SelectItem>
                              <SelectItem value="governed_report_draft">Governed report draft</SelectItem>
                              <SelectItem value="significance_relevance_explanation">Significance and relevance explanation</SelectItem>
                              <SelectItem value="rephrase_confirmed_finding">Rephrase a confirmed finding</SelectItem>
                              <SelectItem value="summarize_confirmed_graph">Summarize a confirmed graph</SelectItem>
                              <SelectItem value="candidate_for_analyst_review">Candidate for analyst review</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="ai-tools-assistance-request">What assistance is needed?</Label>
                          <Textarea
                            id="ai-tools-assistance-request"
                            value={aiToolsRequest}
                            onChange={(event) => setAiToolsRequest(event.target.value)}
                            rows={3}
                            className="border-white/12 bg-[#202020] text-slate-200 placeholder:text-slate-500"
                            placeholder="For example: identify the smallest source selection needed to assess confirmed speaker continuity."
                          />
                        </div>
                      </div>

                      <div className="grid gap-3 md:grid-cols-[1fr_180px]">
                        <div className="space-y-1">
                          <Label htmlFor="ai-tools-evidence-refs">Evidence references</Label>
                          <Input
                            id="ai-tools-evidence-refs"
                            value={aiToolsEvidenceRefs}
                            onChange={(event) => setAiToolsEvidenceRefs(event.target.value)}
                            className="border-white/12 bg-[#202020] text-slate-200 placeholder:text-slate-500"
                            placeholder="Comma-separated source or governed evidence references"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="ai-tools-cost-envelope">Expected cost envelope</Label>
                          <Select value={aiToolsExpectedCost} onValueChange={setAiToolsExpectedCost}>
                            <SelectTrigger id="ai-tools-cost-envelope" className={selectSurfaceClassName}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className={selectContentClassName}>
                              <SelectItem value="low">Low</SelectItem>
                              <SelectItem value="moderate">Moderate</SelectItem>
                              <SelectItem value="high">High</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-3">
                        <div className="text-[11px] text-slate-500">
                          Scope: {videoId ? `active analysis · ${videoId}` : `project · ${activeProjectScopeId() || "catalogue"}`}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void prepareAiToolsSuggestion()}
                          disabled={aiToolsSuggestionLoading || !aiToolsRequest.trim()}
                          className="bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/25"
                        >
                          {aiToolsSuggestionLoading ? "Preparing…" : "Prepare proposal"}
                        </Button>
                      </div>

                      {aiToolsSuggestionError ? (
                        <div className="rounded border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
                          {aiToolsSuggestionError}
                        </div>
                      ) : null}

                      {aiToolsSuggestion ? (
                        <div className="rounded border border-emerald-400/20 bg-emerald-500/5 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-medium text-emerald-100">Prepared proposal</div>
                            <div className="text-[10px] uppercase tracking-wide text-slate-500">
                              {aiToolsSuggestion.maturity} · not executed
                            </div>
                          </div>
                          <div className="mt-2 text-xs text-slate-200">{aiToolsSuggestion.summary}</div>
                          <div className="mt-2 grid gap-2 text-[11px] text-slate-400 md:grid-cols-3">
                            <div>Role: {aiToolsSuggestion.role.replaceAll("_", " ")}</div>
                            <div>Cost: {String(aiToolsSuggestion.expected_cost.relative || "not estimated")}</div>
                            <div>Evidence: {aiToolsSuggestion.evidence_refs.length}</div>
                          </div>
                          <div className="mt-2 text-[11px] text-slate-500">
                            This record is not canonical, not learning-eligible, and cannot execute automatically.
                          </div>
                          <div className="mt-3 border-t border-white/8 pt-3 text-right">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => void prepareAiToolsPlan()}
                              disabled={aiToolsPlanLoading}
                              className="border-white/12 bg-[#202020] text-slate-200 hover:bg-[#252525]"
                            >
                              {aiToolsPlanLoading ? "Building review plan…" : "Build review plan"}
                            </Button>
                          </div>
                        </div>
                      ) : null}

                      {aiToolsPlan ? (
                        <div className="rounded border border-violet-400/20 bg-violet-500/5 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-medium text-violet-100">Assistance plan preview</div>
                            <div className="text-[10px] uppercase tracking-wide text-amber-200">
                              unauthorized · cannot run
                            </div>
                          </div>
                          <ol className="mt-3 grid gap-2 md:grid-cols-2">
                            {aiToolsPlan.steps.map((step, index) => (
                              <li key={step} className="rounded border border-white/8 bg-[#141414] px-3 py-2 text-[11px] text-slate-300">
                                <span className="mr-2 text-violet-300">{index + 1}.</span>
                                {step.replaceAll("_", " ")}
                              </li>
                            ))}
                          </ol>
                          <div className="mt-3 grid gap-2 text-[11px] text-slate-400 md:grid-cols-3">
                            <div>Destination: {aiToolsPlan.disclosure_preview.destination}</div>
                            <div>Evidence disclosed: {aiToolsPlan.disclosure_preview.evidence_refs.length}</div>
                            <div>Cost limit: {String(aiToolsPlan.cost_limit.relative || "not set")}</div>
                          </div>
                          <div className="mt-2 text-[11px] text-slate-500">
                            Safeguards: {aiToolsPlan.quality_safeguards.map((value) => value.replaceAll("_", " ")).join(" · ")}
                          </div>
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-3">
                            <label className="flex items-center gap-2 text-[11px] text-slate-300" htmlFor="ai-tools-plan-reviewed">
                              <Switch
                                id="ai-tools-plan-reviewed"
                                checked={aiToolsPlanReviewed}
                                onCheckedChange={setAiToolsPlanReviewed}
                                disabled={Boolean(aiToolsGrant)}
                              />
                              I reviewed the scope, evidence, cost, destination, and safeguards.
                            </label>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => void authorizeAiToolsPlan()}
                              disabled={!aiToolsPlanReviewed || aiToolsGrantLoading || Boolean(aiToolsGrant)}
                              className="bg-violet-500/15 text-violet-100 hover:bg-violet-500/25"
                            >
                              {aiToolsGrantLoading ? "Authorizing…" : aiToolsGrant ? "Plan authorized" : "Authorize exact plan"}
                            </Button>
                          </div>
                        </div>
                      ) : null}

                      {aiToolsGrant ? (
                        <div className="rounded border border-cyan-400/20 bg-cyan-500/5 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-medium text-cyan-100">Analyst authorization recorded</div>
                            <div className="text-[10px] uppercase tracking-wide text-cyan-200">granted · not started</div>
                          </div>
                          <div className="mt-2 break-all font-mono text-[10px] text-slate-400">
                            {aiToolsGrant.plan_digest}
                          </div>
                          <div className="mt-2 text-[11px] text-slate-500">
                            This grant applies only to the exact plan above. It starts no execution and grants no Master Schema write authority.
                          </div>
                          <div className="mt-3 grid items-end gap-3 border-t border-white/8 pt-3 md:grid-cols-[1fr_auto]">
                            <div className="space-y-1 text-left">
                              <Label htmlFor="ai-tools-provider">Execution provider</Label>
                              <Select value={aiToolsProviderId} onValueChange={setAiToolsProviderId}>
                                <SelectTrigger id="ai-tools-provider" className={selectSurfaceClassName}>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent className={selectContentClassName}>
                                  {aiToolsProviders.map((provider) => (
                                    <SelectItem key={provider.provider_id} value={provider.provider_id} disabled={!provider.ready}>
                                      {provider.label} · {provider.ready ? (provider.network_access ? "ready / network" : "ready / local") : provider.configuration_status.replaceAll("_", " ")}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <div className="text-[10px] text-slate-500">
                                External API and MCP providers remain unavailable until explicitly configured.
                              </div>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => void prepareAiToolsRun()}
                              disabled={aiToolsRunLoading || Boolean(aiToolsRun)}
                              className="border-white/12 bg-[#202020] text-slate-200 hover:bg-[#252525]"
                            >
                              {aiToolsRunLoading ? "Preparing run…" : aiToolsRun ? "Run prepared" : "Prepare governed run"}
                            </Button>
                          </div>
                        </div>
                      ) : null}

                      {aiToolsRun ? (
                        <div className="rounded border border-sky-400/20 bg-sky-500/5 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-medium text-sky-100">Governed run receipt</div>
                            <div className="text-[10px] uppercase tracking-wide text-sky-200">prepared · not dispatched</div>
                          </div>
                          <div className="mt-2 grid gap-2 text-[11px] text-slate-400 md:grid-cols-3">
                            <div>Entry point: {aiToolsRun.entry_point}</div>
                            <div>Provider invoked: no</div>
                            <div>Maturity ceiling: proposal</div>
                          </div>
                          <div className="mt-2 break-all font-mono text-[10px] text-slate-500">
                            {aiToolsRun.idempotency_key}
                          </div>
                          <div className="mt-1 text-[11px] text-slate-400">
                            Provider: {aiToolsRun.provider.label} · {aiToolsRun.provider.network_access ? "network" : "local only"}
                          </div>
                          <div className="mt-2 text-[11px] text-slate-500">
                            Plan digest verified. No network, API, MCP, or model call has been made.
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </details>

                  <details className="rounded-md border border-white/10 bg-[#141414]">
                    <summary className="cursor-pointer list-none px-3 py-2 marker:hidden">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="text-sm text-slate-200">Technical capabilities</div>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            Provider registry, runtime boundaries, manifests, and diagnostics.
                          </div>
                        </div>
                        <span className="text-[10px] uppercase tracking-wide text-slate-500">settings</span>
                      </div>
                    </summary>
                    <div className="space-y-3 border-t border-white/8 p-3">
                  <div className="grid gap-2 md:grid-cols-4">
                    <div className="rounded border border-white/8 bg-[#141414] px-3 py-2">
                      <div className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                        Processes
                      </div>
                      <div className="mt-1 text-lg text-slate-100">
                        {aiAgentProcessSummary.featureCount}
                      </div>
                    </div>
                    <div className="rounded border border-white/8 bg-[#141414] px-3 py-2">
                      <div className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                        Core-compatible
                      </div>
                      <div className="mt-1 text-lg text-emerald-200">
                        {aiAgentProcessSummary.coreCompatible}
                      </div>
                    </div>
                    <div className="rounded border border-white/8 bg-[#141414] px-3 py-2">
                      <div className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                        Isolated
                      </div>
                      <div className="mt-1 text-lg text-amber-200">
                        {aiAgentProcessSummary.isolated}
                      </div>
                    </div>
                    <div className="rounded border border-white/8 bg-[#141414] px-3 py-2">
                      <div className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                        Network
                      </div>
                      <div className="mt-1 text-sm text-slate-200">
                        {aiAgentManifest?.governance?.no_hidden_network_calls
                          ? "explicit only"
                          : "review"}
                      </div>
                    </div>
                  </div>

                  {aiAgentManifestError && (
                    <div className="rounded border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                      {aiAgentManifestError}
                    </div>
                  )}

                  {aiAgentManifestWriteNote && (
                    <div className="rounded border border-cyan-400/20 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-100">
                      {aiAgentManifestWriteNote}
                    </div>
                  )}

                  {aiAgentReportDraftNote && (
                    <div className="rounded border border-emerald-400/20 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-100">
                      {aiAgentReportDraftNote}
                    </div>
                  )}

                  <div className="space-y-2">
                    {aiAgentManifestLoading && (
                      <div className="text-xs text-slate-500">
                        Loading AI Agent process manifest...
                      </div>
                    )}

                    {(aiAgentManifest?.features ?? []).map((feature) => {
                      const coreCandidates = feature.candidates.filter(
                        (candidate) => candidate.core_compatible,
                      );
                      const isolatedCandidates = feature.candidates.filter(
                        (candidate) => !candidate.core_compatible,
                      );
                      return (
                        <div
                          key={feature.feature_id}
                          className="rounded-md border border-white/8 bg-[#141414] p-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 space-y-1">
                              <div className="text-sm text-slate-100">
                                {feature.title}
                              </div>
                              <div className="max-w-3xl text-xs text-slate-400">
                                {feature.purpose}
                              </div>
                            </div>
                            <span className="rounded border border-cyan-400/20 bg-cyan-400/10 px-2 py-1 text-[11px] text-cyan-100">
                              {feature.status.replaceAll("_", " ")}
                            </span>
                          </div>

                          <div className="mt-3 grid gap-3 lg:grid-cols-[1.2fr_1fr]">
                            <div className="space-y-1">
                              <div className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                                Boundary
                              </div>
                              <div className="text-xs text-slate-300">
                                {feature.starter_boundary}
                              </div>
                              <div className="pt-1 text-[11px] text-slate-500">
                                {feature.immediate_action}
                              </div>
                            </div>

                            <div className="space-y-2">
                              <div className="flex flex-wrap gap-1.5">
                                {coreCandidates.map((candidate) => (
                                  <span
                                    key={`${feature.feature_id}-${candidate.name}`}
                                    className="rounded border border-emerald-400/20 bg-emerald-400/10 px-2 py-1 text-[11px] text-emerald-100"
                                    title={`${candidate.role} / ${candidate.license}`}
                                  >
                                    {candidate.name}
                                  </span>
                                ))}
                              </div>
                              {isolatedCandidates.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {isolatedCandidates.map((candidate) => (
                                    <span
                                      key={`${feature.feature_id}-${candidate.name}`}
                                      className="rounded border border-amber-400/20 bg-amber-400/10 px-2 py-1 text-[11px] text-amber-100"
                                      title={`${candidate.role} / ${candidate.license}`}
                                    >
                                      isolate: {candidate.name}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {!aiAgentManifestLoading &&
                      !aiAgentManifest &&
                      !aiAgentManifestError && (
                        <div className="text-xs text-slate-500">
                          No AI Agent process manifest loaded yet.
                        </div>
                      )}
                  </div>
                    </div>
                  </details>
                </div>
              )}

              {(activeWorkspace === "analysis" || activeWorkspace === "morphology") && (
              <details className="rounded-md border border-white/10 bg-[#1b1b1b]">
                <summary className="cursor-pointer list-none px-3 py-2 text-sm text-slate-200 marker:hidden">
                  Analysis and morphology setup
                </summary>
                <div className="space-y-3 border-t border-white/10 p-3">
                <div className="space-y-1">
                  <Label htmlFor="analysis-tier">1. Scan choice</Label>
                  <Select
                    value={analysisTier}
                    onValueChange={(
                      value: "quick_sweep" | "science_scan" | "forensic_sensor",
                    ) => setAnalysisTier(value)}
                    disabled={isAnalyzing || !videoId}
                  >
                    <SelectTrigger
                      id="analysis-tier"
                      className={selectSurfaceClassName}
                    >
                      <SelectValue placeholder="Choose analysis tier" />
                    </SelectTrigger>
                    <SelectContent className={selectContentClassName}>
                      <SelectItem value="quick_sweep">
                        Quick sweep
                      </SelectItem>
                      <SelectItem value="science_scan">
                        Science scan
                      </SelectItem>
                      <SelectItem value="forensic_sensor">
                        Forensic sensor
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-slate-400">
                    Quick sweep is a transcript-led scout mode and currently skips
                    the heavy visual sweep. Science scan is the main research mode,
                    and Forensic sensor keeps the densest temporal sweep.
                  </p>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="modality-focus">Material and modality focus</Label>
                  <Select
                    value={modalityFocus}
                    onValueChange={(
                      value: "multimodal" | "graphics" | "audio" | "images" | "text",
                    ) => setModalityFocus(value)}
                    disabled={isAnalyzing || !videoId}
                  >
                    <SelectTrigger
                      id="modality-focus"
                      className={selectSurfaceClassName}
                    >
                      <SelectValue placeholder="Choose modality focus" />
                    </SelectTrigger>
                    <SelectContent className={selectContentClassName}>
                      <SelectItem value="multimodal">Multimodal</SelectItem>
                      <SelectItem value="graphics">Graphics</SelectItem>
                      <SelectItem value="audio">Audio</SelectItem>
                      <SelectItem value="images">Images</SelectItem>
                      <SelectItem value="text">Text</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-slate-400">
                    Use this to emphasize the material type the researcher wants to
                    work with, instead of forcing a full sweep every time.
                  </p>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="morphology-pack-policy">
                    2. Morphology choice
                  </Label>
                  <Select
                    value={morphologyPackPolicy}
                    onValueChange={updateMorphologyPolicy}
                    disabled={isAnalyzing}
                  >
                    <SelectTrigger
                      id="morphology-pack-policy"
                      className={selectSurfaceClassName}
                    >
                      <SelectValue placeholder="Choose morphology pack policy" />
                    </SelectTrigger>
                    <SelectContent className={selectContentClassName}>
                      {MORPHOLOGY_PACK_POLICY_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-slate-400">
                    English remains fixed. Additional morphology slots can be
                    assigned per run as needed.
                  </p>
                </div>

                <div className="grid gap-3 md:grid-cols-3">
                  {[0, 1, 2].map((index) => (
                    <div key={index} className="space-y-1">
                      <Label htmlFor={`morphology-language-${index}`}>
                        Morphology slot {index + 1}
                      </Label>
                      <Select
                        value={morphologyLanguages[index] || ""}
                        onValueChange={(value: string) =>
                          updateMorphologyLanguage(index, value)
                        }
                        disabled={
                          isAnalyzing ||
                          index >= morphologySlotLimit
                        }
                      >
                        <SelectTrigger
                          id={`morphology-language-${index}`}
                          className={selectSurfaceClassName}
                        >
                          <SelectValue
                            placeholder={
                              index < morphologySlotLimit
                                ? "Choose a language"
                                : "Slot not active"
                            }
                          />
                        </SelectTrigger>
                        <SelectContent className={selectContentClassName}>
                          {morphologyLanguageOptions.map((option) => (
                            <SelectItem key={option.code} value={option.code}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="special-use-morphology-language">
                    Special-use morphology record
                  </Label>
                  <Input
                    id="special-use-morphology-language"
                    value={specialUseMorphologyLanguage}
                    onChange={(event) =>
                      updateSpecialUseMorphologyLanguage(event.target.value)
                    }
                    disabled={isAnalyzing}
                    className="w-full max-w-[260px] border-white/12 bg-[#202020] text-slate-200 placeholder:text-slate-500"
                    placeholder="e.g. Ukrainian, Arabic, Hindi"
                  />
                  <p className="text-xs text-slate-400">
                    Record a special-use morphology request that may sit outside
                    the active slot count.
                  </p>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="rough-interpretation-switch">
                      Rough interpretation
                    </Label>
                    <p className="text-xs text-slate-400">
                      Lexical fallback remains available for unsupported
                      languages when this record is enabled.
                    </p>
                  </div>
                  <Switch
                    id="rough-interpretation-switch"
                    checked={allowRoughInterpretation}
                    onCheckedChange={updateRoughInterpretation}
                    disabled={isAnalyzing}
                    aria-label="Allow rough interpretation fallback"
                  />
                </div>

                <Collapsible
                  open={showMorphologyRecords}
                  onOpenChange={setShowMorphologyRecords}
                >
                  <div
                    ref={morphologySectionRef}
                    className="rounded-md border border-white/8 bg-[#171717] p-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="text-sm text-slate-200">
                          Morphology catalog
                        </div>
                        <div className="text-xs text-slate-500">
                          Search, local availability, and slot assignment.
                        </div>
                      </div>
                      <CollapsibleTrigger className="text-xs text-slate-500 transition-colors hover:text-slate-200">
                        {showMorphologyRecords ? "hide" : "catalog"}
                      </CollapsibleTrigger>
                    </div>

                    <CollapsibleContent className="space-y-2 pt-3">
                      <Input
                        id="morphology-search"
                        value={morphologySearch}
                        onChange={(event) => setMorphologySearch(event.target.value)}
                        disabled={isAnalyzing || morphologyCatalogLoading}
                        className="w-full max-w-[320px] border-white/12 bg-[#202020] text-slate-200 placeholder:text-slate-500"
                        placeholder="Search Finnish, Arabic, Japanese, zh..."
                      />

                      {morphologyCatalogError && (
                        <div className="text-xs text-amber-300">
                          Catalog record: {morphologyCatalogError}
                        </div>
                      )}

                      <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                        {filteredMorphologyCatalog.map((item) => (
                          <div
                            key={item.code}
                            className="rounded border border-white/8 bg-[#141414] px-3 py-2"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 space-y-1">
                                <div className="text-sm text-slate-200">
                                  {item.name}
                                  <span className="ml-2 text-xs text-slate-500">
                                    {item.code}
                                  </span>
                                </div>
                                <div className="text-xs text-slate-500">
                                  {describeMorphologyStatus(item)}
                                  {item.spacy_model ? ` • ${item.spacy_model}` : ""}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  POS target {item.target_support?.pos || "limited"}
                                  {item.is_eu_official ? " • EU" : ""}
                                  {item.is_un_official ? " • UN" : ""}
                                  {item.is_recommended_extra ? " • extra" : ""}
                                </div>
                              </div>

                              <div className="flex shrink-0 gap-2 text-[11px] text-slate-400">
                                <button
                                  type="button"
                                  className="transition-colors hover:text-slate-200"
                                  onClick={() => placeMorphologyLanguage(item.code, "slot_1")}
                                  disabled={isAnalyzing || morphologySlotLimit < 1}
                                >
                                  slot 1
                                </button>
                                <button
                                  type="button"
                                  className="transition-colors hover:text-slate-200"
                                  onClick={() => placeMorphologyLanguage(item.code, "slot_2")}
                                  disabled={isAnalyzing || morphologySlotLimit < 2}
                                >
                                  slot 2
                                </button>
                                <button
                                  type="button"
                                  className="transition-colors hover:text-slate-200"
                                  onClick={() => placeMorphologyLanguage(item.code, "slot_3")}
                                  disabled={isAnalyzing || morphologySlotLimit < 3}
                                >
                                  slot 3
                                </button>
                                <button
                                  type="button"
                                  className="transition-colors hover:text-slate-200"
                                  onClick={() => placeMorphologyLanguage(item.code, "special")}
                                  disabled={isAnalyzing}
                                >
                                  special
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}

                        {!morphologyCatalogLoading &&
                          filteredMorphologyCatalog.length === 0 && (
                            <div className="text-xs text-slate-500">
                              No morphology records matched that search.
                            </div>
                          )}
                      </div>

                      <div className="text-[11px] text-slate-500">
                        Search and slot exchange are available here. Pack installation
                        and feed-repair APIs remain the next layer.
                      </div>
                    </CollapsibleContent>
                  </div>
                </Collapsible>

                <div className="space-y-2 rounded-md border border-white/8 bg-[#171717] p-3">
                  <div className="space-y-1">
                    <div className="text-sm text-slate-200">
                      3. Model choice matrix and licence record
                    </div>
                  <div className="text-xs text-slate-500">
                      Select one recorded preference per analysis function. A selection
                      does not install, license, or activate a missing runtime.
                    </div>
                    <div className="text-[11px] text-slate-500" data-vaa1-licensed-model-analyst-authority="true">
                      The release-safe fallback remains a permissive local provider. This development workspace uses YOLOv8 because the analyst explicitly authorized it for research; that authority is written to the analysis traceback and may be changed here.
                    </div>
                  </div>

                  {aiAgentManifestLoading && (
                    <div className="text-xs text-slate-500">Loading model catalogue...</div>
                  )}
                  {aiAgentManifestError && (
                    <div className="text-xs text-amber-300">{aiAgentManifestError}</div>
                  )}
                  {modelSelectionPersistenceNote && (
                    <div
                      className="rounded border border-amber-700/40 bg-amber-950/20 px-2 py-1 text-xs text-amber-200"
                      role="status"
                      data-vaa1-model-selection-storage-fallback="true"
                    >
                      {modelSelectionPersistenceNote}
                    </div>
                  )}
                  <div className="grid gap-2">
                    {(aiAgentManifest?.features ?? []).map((feature) => (
                      <div
                        key={`analysis-model-${feature.feature_id}`}
                        className="grid gap-2 rounded border border-white/8 bg-[#141414] p-2 md:grid-cols-[minmax(150px,0.8fr)_minmax(220px,1.2fr)]"
                      >
                        <div className="min-w-0">
                          <div className="text-xs text-slate-200">{feature.title}</div>
                          <div className="text-[11px] text-slate-500">
                            {feature.status.replaceAll("_", " ")}
                          </div>
                        </div>
                        <div className="grid gap-2">
                          <Select
                            value={analysisModelSelections[feature.feature_id] || ""}
                            onValueChange={(value: string) =>
                              updateAnalysisModelSelection(feature.feature_id, value)
                            }
                            disabled={isAnalyzing}
                          >
                            <SelectTrigger className="h-8 border-white/12 bg-[#202020] text-xs text-slate-200">
                              <SelectValue placeholder="Choose a model preference" />
                            </SelectTrigger>
                            <SelectContent className={selectContentClassName}>
                              {feature.candidates.map((candidate) => (
                                <SelectItem
                                  key={`${feature.feature_id}-${candidate.name}`}
                                  value={candidate.name}
                                >
                                  {candidate.name} · {candidate.license} · {candidate.core_compatible ? "core compatible" : "isolated/deferred"}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {feature.feature_id === "object_detection" ? (
                            <div className="grid gap-1 rounded border border-white/8 bg-black/20 p-2" data-vaa1-object-detection-threshold="analyst-configurable">
                              <div className="flex items-center justify-between text-[10px] text-slate-400">
                                <span>Detection confidence threshold</span>
                                <span>{Math.round(Number(analysisModelSelections.object_detection_confidence_threshold || "0.15") * 100)}%</span>
                              </div>
                              <input
                                aria-label="Object detection confidence threshold"
                                type="range"
                                min="0.05"
                                max="0.75"
                                step="0.05"
                                value={analysisModelSelections.object_detection_confidence_threshold || "0.15"}
                                onChange={(event) => updateAnalysisModelSelection("object_detection_confidence_threshold", event.target.value)}
                                disabled={isAnalyzing}
                                className="w-full accent-cyan-600"
                              />
                              <div className="text-[9px] text-slate-500">
                                The development profile uses analyst-authorized YOLOv8 at 15%. Lower thresholds increase recall and review labour; raw detections remain candidates.
                              </div>
                            </div>
                          ) : null}
                          <div className="grid gap-1" data-vaa1-model-license-literature="true">
                            {feature.candidates.map((candidate) => {
                              const references = candidate.literature || [];
                              return (
                                <div key={`${feature.feature_id}-${candidate.name}-disclosure`} className="text-[10px] text-slate-500">
                                  <span className="text-slate-300">{candidate.name}</span>
                                  {" · "}{candidate.role}{" · licence "}{candidate.license}{" · "}
                                  {references.length ? references.map((reference, index) => (
                                    <React.Fragment key={reference.url}>
                                      {index > 0 ? ", " : ""}
                                      <a className="text-cyan-300 underline decoration-cyan-900 underline-offset-2" href={reference.url} target="_blank" rel="noreferrer" title={reference.peer_reviewed ? "Peer-reviewed literature" : "Technical reference"}>
                                        {reference.title}
                                      </a>
                                    </React.Fragment>
                                  )) : <span>no peer-reviewed literature declared</span>}
                                  {candidate.runtime ? (
                                    <span className={candidate.runtime.available ? "text-emerald-300" : "text-amber-300"}>
                                      {" · runtime "}{candidate.runtime.available ? "installed and ready" : "model files missing"}
                                    </span>
                                  ) : null}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Strong-copyleft, licensed, remote, or otherwise isolated choices
                    remain unavailable to the core runtime until their activation gate
                    and environment configuration have passed.
                  </div>
                </div>

                <div className="rounded-md border border-white/8 bg-[#171717] p-3">
                  <div className="text-sm text-slate-200">4. Other analysis setup navigation</div>
                  <div className="mt-1 text-xs text-slate-500">
                    Material focus, rough interpretation, face/privacy controls,
                    language records, forensic rendering, and mission records remain
                    available through this Tools workspace.
                  </div>
                </div>
                </div>
              </details>
              )}

              {activeWorkspace === "face" && (
              <Collapsible open={showFaceRecords} onOpenChange={setShowFaceRecords}>
                <div
                  ref={faceSectionRef}
                  className="rounded-md border border-white/10 bg-[#1b1b1b] p-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-sm text-slate-200">Face records</div>
                      <div className="text-xs text-slate-500">
                        Sampling, anonymization, and person-gate settings.
                      </div>
                    </div>
                    <CollapsibleTrigger className="text-xs text-slate-500 transition-colors hover:text-slate-200">
                      {showFaceRecords ? "hide" : "records"}
                    </CollapsibleTrigger>
                  </div>

                  <CollapsibleContent className="space-y-3 pt-3">
                    {(aiAgentManifest?.features ?? [])
                      .filter((feature) => feature.feature_id === "facial_landmark_embedding")
                      .flatMap((feature) => feature.candidates)
                      .map((candidate) => (
                        <div key={`face-runtime-${candidate.name}`} className="rounded border border-white/8 bg-[#141414] p-2 text-xs text-slate-400" data-vaa1-face-measurement-runtime="true">
                          <div className="text-slate-200">{candidate.name}</div>
                          <div>{candidate.role} · licence {candidate.license}</div>
                          <div className={candidate.runtime?.available ? "text-emerald-300" : "text-amber-300"}>
                            {candidate.runtime?.available ? "Installed and ready for local measurement" : `Unavailable · ${candidate.runtime?.installation_command || "install model files"}`}
                          </div>
                        </div>
                      ))}
                    <div className="flex items-center justify-between gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="face-anonymization-switch">
                          Face anonymization
                        </Label>
                        <p className="text-xs text-slate-400">
                          Sampled face frames can be anonymized when this record is
                          enabled.
                        </p>
                      </div>
                      <Switch
                        id="face-anonymization-switch"
                        checked={applyFaceAnonymization}
                        onCheckedChange={setApplyFaceAnonymization}
                        disabled={isAnalyzing || !videoId}
                        aria-label="Enable face anonymization"
                      />
                    </div>

                    <div className="space-y-1">
                  <Label htmlFor="face-message-style">Face message style</Label>
                  <Select
                    value={faceMessageStyle}
                    onValueChange={(value: "plain" | "starfleet") =>
                      setFaceMessageStyle(value)
                    }
                    disabled={isAnalyzing || !videoId}
                  >
                    <SelectTrigger
                      id="face-message-style"
                      className="w-full max-w-[220px] border-white/12 bg-[#202020] text-slate-200 data-[placeholder]:text-slate-400"
                    >
                      <SelectValue placeholder="Choose a style" />
                    </SelectTrigger>
                    <SelectContent className={selectContentClassName}>
                      <SelectItem value="plain">Plain</SelectItem>
                      <SelectItem value="starfleet">Engage</SelectItem>
                    </SelectContent>
                  </Select>
                      <p className="text-xs text-slate-400">
                        This record changes the human-facing tone only, not the
                        technical face analysis.
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="face-person-gate-switch">
                          Require YOLO person detection
                        </Label>
                        <p className="text-xs text-slate-400">
                          Face analysis is limited to frames where object detection
                          already records a person.
                        </p>
                      </div>
                      <Switch
                        id="face-person-gate-switch"
                        checked={faceRequiresPersonDetection}
                        onCheckedChange={setFaceRequiresPersonDetection}
                        disabled={isAnalyzing || !videoId}
                        aria-label="Require person detection before face analysis"
                      />
                    </div>
                  </CollapsibleContent>
                </div>
              </Collapsible>
              )}

              {(activeWorkspace === "analysis" ||
                activeWorkspace === "language" ||
                activeWorkspace === "mission") && (
              <div className="space-y-1 rounded-md border border-white/10 bg-[#151515] p-3 text-xs text-slate-300">
                <div>
                  Analysis setup: {analysisTierLabel}, {modalityFocusLabel}, {morphologyPackLabel}.
                </div>
                <div>
                  Morphology languages: English
                  {selectedMorphologyLanguageLabels.length
                    ? ` + ${selectedMorphologyLanguageLabels.join(", ")}`
                    : ""}
                  {specialUseMorphologyLanguage
                    ? `; special-use ${specialUseMorphologyLanguage}`
                    : ""}
                  . Rough interpretation {allowRoughInterpretation ? "on" : "off"}.
                </div>
                <div>
                  Current face settings: anonymization{" "}
                  {applyFaceAnonymization ? "on" : "off"}, style{" "}
                  {faceMessageStyle === "starfleet" ? "Engage" : "Plain"}, person
                  gate {faceRequiresPersonDetection ? "on" : "off"}.
                </div>
                {metadata?.uploadedAt && <div>Uploaded: {metadata.uploadedAt}</div>}
                {metadata?.analysisStartedAt && (
                  <div>Analysis started: {metadata.analysisStartedAt}</div>
                )}
                {metadata?.analysisCompletedAt && (
                  <div>Analysis completed: {metadata.analysisCompletedAt}</div>
                )}
                {metadata?.powerAssertion && (
                  <div>
                    System sleep prevention: {metadata.powerAssertion.active
                      ? `active (${metadata.powerAssertion.provider ?? "operating system"})`
                      : metadata.powerAssertion.error
                        ? `unavailable (${metadata.powerAssertion.error})`
                        : "released"}.
                  </div>
                )}
                {stageLabel && <div>Mission stage: {stageLabel}.</div>}
                {metadata?.sourceVideoExists === false && metadata?.sourceVideoMessage && (
                  <div className="text-amber-300">
                    Media note: {metadata.sourceVideoMessage}
                  </div>
                )}
                {blobMissing && metadata?.status === "completed" && (
                  <div>
                    Reopened from saved analysis. Preview video is not stored in this
                    browser, but results and downloads are available.
                  </div>
                )}
                {analysisData?.metadata?.faceFramesConsidered !== undefined && (
                  <div>
                    Face frame sampling: {analysisData.metadata.faceFramesSelected ?? 0}
                    {" / "}
                    {analysisData.metadata.faceFramesConsidered ?? 0} selected
                    {analysisData.metadata.faceFramesSkippedNoPerson !== undefined &&
                      `, ${analysisData.metadata.faceFramesSkippedNoPerson} skipped without person`}
                    .
                  </div>
                )}
                {analysisData?.metadata?.expressionSamples !== undefined && (
                  <div>
                    Expression samples: {analysisData.metadata.expressionSamples ?? 0}
                    {analysisData.metadata.expressionStatus &&
                      ` (${analysisData.metadata.expressionStatus})`}
                    {analysisData.metadata.expressionError &&
                      `, last error: ${analysisData.metadata.expressionError}`}
                    .
                  </div>
                )}
                {analysisData?.metadata?.audioError && (
                  <div>Audio channel note: {analysisData.metadata.audioError}</div>
                )}
                {analysisData?.metadata?.posError && (
                  <div>Linguistic station note: {analysisData.metadata.posError}</div>
                )}
                {analysisData?.metadata?.quantError && (
                  <div>Quant lens note: {analysisData.metadata.quantError}</div>
                )}
              </div>
              )}

              {activeWorkspace === "analysis" && (
                <div className="space-y-2 rounded-md border border-white/10 bg-[#151515] p-3 text-xs text-slate-300">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="font-medium text-slate-200">Decision runtime trace</div>
                      <div className="text-[10px] text-slate-500">
                        Reuse, computation, escalation, abstention and review receipts. Kept outside the knowledge graph.
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!videoId || parsimoniousRuntimeLoading}
                      onClick={() => void inspectParsimoniousRuntime()}
                    >
                      {parsimoniousRuntimeLoading ? "Opening…" : "Inspect"}
                    </Button>
                  </div>
                  {parsimoniousRuntimeError && (
                    <div className="text-amber-300">{parsimoniousRuntimeError}</div>
                  )}
                  {parsimoniousRuntime?.summary?.counts && (
                    <div className="flex flex-wrap gap-2 text-[10px] text-slate-400">
                      <span>{parsimoniousRuntime.summary.counts.artifacts ?? 0} artifacts</span>
                      <span>{parsimoniousRuntime.summary.counts.feature_index ?? 0} reusable features</span>
                      <span>{parsimoniousRuntime.summary.counts.compatibility_results ?? 0} reusable results</span>
                      <span>{parsimoniousRuntime.summary.counts.runtime_traces ?? 0} traces</span>
                      <span>{parsimoniousRuntime.summary.counts.learning_items ?? 0} quarantined learning items</span>
                    </div>
                  )}
                  {Array.isArray(parsimoniousRuntime?.recent_traces) &&
                    parsimoniousRuntime.recent_traces.slice(0, 10).map((trace: any) => (
                      <div
                        key={trace.trace_id}
                        className="rounded border border-white/8 bg-black/20 px-2 py-1.5 text-[10px]"
                      >
                        <span className="text-cyan-200">{trace.route_state}</span>
                        <span className="ml-2 text-slate-400">{trace.capsule_id}</span>
                        {trace.selected_provider?.provider_id && (
                          <span className="ml-2 text-slate-500">
                            {trace.selected_provider.provider_id}
                          </span>
                        )}
                      </div>
                    ))}
                </div>
              )}

              {activeWorkspace === "language" &&
              (analysisData?.metadata?.audioLanguage ||
                analysisData?.metadata?.languageProfile ||
                analysisData?.metadata?.languageSupport) && (
                <Collapsible
                  open={showLanguageRecords}
                  onOpenChange={setShowLanguageRecords}
                >
                  <div
                    ref={languageSectionRef}
                    className="rounded-md border border-white/10 bg-[#151515] p-3 text-xs text-slate-300"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="font-medium text-slate-200">Language records</div>
                        <div className="text-[11px] text-slate-500">
                          Detection, profile, and support notes.
                        </div>
                      </div>
                      <CollapsibleTrigger className="text-xs text-slate-500 transition-colors hover:text-slate-200">
                        {showLanguageRecords ? "hide" : "records"}
                      </CollapsibleTrigger>
                    </div>
                    <CollapsibleContent className="space-y-2 pt-3">
                      {analysisData?.metadata?.audioLanguage && (
                        <div>
                          Audio record:{" "}
                          {analysisData.metadata.audioLanguageName ??
                            analysisData.metadata.audioLanguage}
                          {analysisData.metadata.audioLanguage &&
                            analysisData.metadata.audioLanguageName &&
                            ` (${analysisData.metadata.audioLanguage})`}
                          {analysisData.metadata.audioLanguageSource &&
                            ` via ${analysisData.metadata.audioLanguageSource}`}
                          {analysisData.metadata.audioLanguageConfidence !== undefined &&
                            `, confidence ${analysisData.metadata.audioLanguageConfidence}`}
                          .
                        </div>
                      )}
                      {analysisData?.metadata?.languageProfile && (
                        <div>
                          Profile record:{" "}
                          {analysisData.metadata.languageProfile.name ??
                            analysisData.metadata.languageProfile.code ??
                            "unknown"}
                          {analysisData.metadata.languageProfile.code &&
                            analysisData.metadata.languageProfile.name &&
                            ` (${analysisData.metadata.languageProfile.code})`}
                          {analysisData.metadata.languageProfile.source &&
                            ` via ${analysisData.metadata.languageProfile.source}`}
                          {analysisData.metadata.languageProfile.confidence !==
                            undefined &&
                            `, confidence ${analysisData.metadata.languageProfile.confidence}`}
                          .
                        </div>
                      )}
                      {analysisData?.metadata?.languageSupport && (
                        <div>
                          Support record: Quant{" "}
                          {analysisData.metadata.languageSupport.quant ?? "unknown"},
                          POS {analysisData.metadata.languageSupport.pos ?? "unknown"},
                          future discourse{" "}
                          {analysisData.metadata.languageSupport.future_discourse ??
                            "unknown"}
                          .
                        </div>
                      )}
                      {analysisData?.metadata?.languageSupport?.registry_target_support && (
                        <div>
                          Target record: Quant{" "}
                          {analysisData.metadata.languageSupport
                            .registry_target_support.quant ?? "unknown"}
                          , POS{" "}
                          {analysisData.metadata.languageSupport
                            .registry_target_support.pos ?? "unknown"}
                          , future discourse{" "}
                          {analysisData.metadata.languageSupport
                            .registry_target_support.future_discourse ?? "unknown"}
                          .
                        </div>
                      )}
                      {analysisData?.metadata?.languageSupport?.regional_varieties
                        ?.length ? (
                        <div>
                          Varieties:{" "}
                          {analysisData.metadata.languageSupport.regional_varieties.join(
                            ", ",
                          )}
                          .
                        </div>
                      ) : null}
                      {analysisData?.metadata?.languageSupport?.notes?.length ? (
                        <div>
                          Notes: {analysisData.metadata.languageSupport.notes.join(" ")}
                        </div>
                      ) : null}
                    </CollapsibleContent>
                  </div>
                </Collapsible>
              )}

              {activeWorkspace === "mission" && missionLog.length > 0 && (
                <Collapsible
                  open={showMissionRecords}
                  onOpenChange={setShowMissionRecords}
                >
                  <div
                    ref={missionSectionRef}
                    className="rounded-md border border-white/10 bg-[#151515] p-3 text-xs text-slate-300"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="font-medium text-slate-200">Mission records</div>
                        <div className="text-[11px] text-slate-500">
                          Recent analysis events and progress notes.
                        </div>
                      </div>
                      <CollapsibleTrigger className="text-xs text-slate-500 transition-colors hover:text-slate-200">
                        {showMissionRecords ? "hide" : "records"}
                      </CollapsibleTrigger>
                    </div>
                    <CollapsibleContent className="space-y-2 pt-3">
                      {missionLog.map((entry: AnalysisEvent, index: number) => (
                        <div
                          key={`${entry.timestamp}-${entry.event_type}-${index}`}
                          className="rounded border border-white/5 bg-black/10 px-2 py-2"
                        >
                          <div className="flex items-center justify-between gap-3 text-[11px] text-slate-400">
                            <span>{entry.event_type.replace(/_/g, " ")}</span>
                            <span>{formatLogTimestamp(entry.timestamp)}</span>
                          </div>
                          {entry.mission_message && (
                            <div className="mt-1 text-slate-200">
                              {entry.mission_message}
                            </div>
                          )}
                          {(entry.progress !== undefined || entry.mission_stage) && (
                            <div className="mt-1 text-[11px] text-slate-500">
                              {entry.progress !== undefined
                                ? `Progress ${entry.progress}%`
                                : "Progress unknown"}
                              {entry.mission_stage && ` • ${entry.mission_stage}`}
                            </div>
                          )}
                        </div>
                      ))}
                    </CollapsibleContent>
                  </div>
                </Collapsible>
              )}

              {activeWorkspace === "expression" &&
              Number(analysisData?.expressionResults?.length ?? 0) > 0 && (
                <Collapsible
                  open={showExpressionRecords}
                  onOpenChange={setShowExpressionRecords}
                >
                <div className="rounded-md border border-white/10 bg-[#151515] p-3 text-xs text-slate-300">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="font-medium text-slate-200">Expression records</div>
                      <div className="text-[11px] text-slate-500">
                        Aggregate and preview samples.
                      </div>
                    </div>
                    <CollapsibleTrigger className="text-xs text-slate-500 transition-colors hover:text-slate-200">
                      {showExpressionRecords ? "hide" : "records"}
                    </CollapsibleTrigger>
                  </div>
                  <CollapsibleContent className="space-y-2 pt-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>Preview depth</span>
                      <span>{expressionPreviewCount[0]} frames</span>
                    </div>
                    <Slider
                      value={expressionPreviewCount}
                      min={1}
                      max={Math.min(
                        12,
                        Math.max(1, Number(analysisData?.expressionResults?.length ?? 1)),
                      )}
                      step={1}
                      onValueChange={setExpressionPreviewCount}
                      aria-label="Expression preview depth"
                    />
                  </div>
                  {expressionAggregate.length > 0 && (
                    <div>
                      Aggregate:{" "}
                      {expressionAggregate
                        .map(([emotion, count]) => `${emotion}: ${count}`)
                        .join(", ")}
                      .
                    </div>
                  )}
                  <div className="space-y-1">
                    {expressionTimeline.map((sample: ExpressionSample, index: number) => (
                      <div
                        key={`${sample.timestamp}-${sample.face_id ?? index}`}
                        className="flex items-center justify-between gap-3 rounded border border-white/10 px-2 py-1"
                      >
                        <div className="min-w-0">
                          <div>
                            {formatSeconds(sample.timestamp)} - {sample.dominant_emotion}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {sample.face_id !== undefined ? `Face ${sample.face_id}` : "Face sample"}
                            {sample.top_emotion_score !== null &&
                            sample.top_emotion_score !== undefined
                              ? ` • score ${Math.round(sample.top_emotion_score * 100)}%`
                              : ""}
                          </div>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 border-fuchsia-500/40 px-2 text-[10px] text-fuchsia-100"
                          onClick={() => openMicroExpressionForensicSample(sample)}
                        >
                          Micro render
                        </Button>
                      </div>
                    ))}
                  </div>
                  </CollapsibleContent>
                </div>
                </Collapsible>
              )}

              {activeWorkspace === "language" &&
                !analysisData?.metadata?.audioLanguage &&
                !analysisData?.metadata?.languageProfile &&
                !analysisData?.metadata?.languageSupport && (
                  <div className="rounded-md border border-white/10 bg-[#151515] p-3 text-xs text-slate-500">
                    No language records are available for this analysis yet.
                  </div>
                )}

              {activeWorkspace === "mission" && missionLog.length === 0 && (
                <div className="rounded-md border border-white/10 bg-[#151515] p-3 text-xs text-slate-500">
                  No mission records are available for this analysis yet.
                </div>
              )}

              {activeWorkspace === "expression" &&
                !(Number(analysisData?.expressionResults?.length ?? 0) > 0) && (
                  <div className="rounded-md border border-white/10 bg-[#151515] p-3 text-xs text-slate-500">
                    No expression records are available for this analysis yet.
                  </div>
                )}
            </div>
          </div>

          <div className="border-t border-white/10 bg-[#151515] px-4 py-3">
            {isAnalyzing && (
              <div className="mb-3">
                <div className="text-sm text-slate-400">
                  Pipeline {analysisProgress}%{stageLabel ? ` · ${stageLabel}` : ""}
                </div>
                {metadata?.missionMessage && (
                  <div className="mt-1 text-xs text-slate-500">
                    {metadata.missionMessage}
                  </div>
                )}
                <div className="mt-1 h-2 w-full rounded-full bg-slate-700">
                  <div
                    className="h-2 rounded-full bg-green-500 transition-all duration-300"
                    style={{ width: `${analysisProgress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="text-xs text-slate-500">
              Analysis launch now lives in the Project panel at the source row.
              Tools remains available for records, catalog work, and auxiliary
              configuration.
            </div>

            {jobReady && !isPolling && (
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  variant="default"
                  className="bg-green-600/40 hover:bg-green-600/60 transition"
                  onClick={handleJobClick}
                  disabled={isAnalyzing || !videoId}
                >
                  Annotate
                </Button>
              </div>
            )}
          </div>

          <div className="border-t border-white/8 bg-[#141414] px-4 py-3">
            <div className="text-[11px] uppercase tracking-[0.18em] text-[var(--ui-passive-text)]">
              Analysis Desk
            </div>
            <div className="mt-1 text-sm text-[var(--ui-passive-text)]">
              {metadata?.name
                ? `Current analysis: ${metadata.name}`
                : videoId
                  ? "Current analysis selected"
                  : "No analysis selected"}
            </div>
            {videoId && (
              <div className="mt-1 text-xs text-slate-500">
                Reference: <span className="font-mono">{videoId}</span>
              </div>
            )}
            <div className="mt-2 text-xs text-slate-500">
              {activeWorkspace === "annotation"
                ? "Choose an annotation method from Annotation tools. CVAT is currently the optional manual visual annotation plugin."
                : "Use Annotation workspace when you want to add optional manual annotation plugins alongside the core VAA1 workflow."}
            </div>
          </div>
        </div>
      </div>
      {cinematicContextMenu ? (
        <div
          className="fixed z-[10000] min-w-[190px] rounded border border-teal-800/70 bg-[#101010] p-1 shadow-2xl shadow-black/70"
          style={{
            left: Math.min(cinematicContextMenu.x, Math.max(16, window.innerWidth - 220)),
            top: Math.min(cinematicContextMenu.y, Math.max(16, window.innerHeight - 320)),
          }}
          role="menu"
          aria-label="Datascene evidence context menu"
          data-vaa1-cinematic-context-menu="true"
          data-vaa1-context-regime-base="meaning-network"
          onClick={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.preventDefault()}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <div className="border-b border-slate-800 px-2 py-1.5">
            <div className="truncate text-[10px] font-medium text-slate-100">
              {getCorrectedCinematicEntry(cinematicContextMenu.entry)}
            </div>
            <div className="mt-0.5 text-[9px] uppercase tracking-[0.1em] text-slate-500">
              Cinematic evidence · {formatSeconds(cinematicContextMenu.entry.start)}–{formatSeconds(cinematicContextMenu.entry.end)}
            </div>
          </div>
          <button
            type="button"
            role="menuitem"
            className="mt-1 block w-full rounded px-2 py-1.5 text-left text-[10px] text-slate-200 hover:bg-teal-950/40"
            onClick={() => {
              copyCinematicEvidence(cinematicContextMenu.entry);
              setCinematicContextMenu(null);
            }}
          >
            Copy evidence
          </button>
          <button
            type="button"
            role="menuitem"
            className="block w-full rounded px-2 py-1.5 text-left text-[10px] text-cyan-200 hover:bg-cyan-950/40"
            onClick={() => {
              const entry = cinematicContextMenu.entry;
              setCinematicMatcherEntry(entry);
              setCinematicContextMenu(null);
            }}
          >
            Open sheet
          </button>
          <button
            type="button"
            role="menuitem"
            className="block w-full rounded px-2 py-1.5 text-left text-[10px] text-teal-100 hover:bg-teal-950/40"
            onClick={() => {
              setCinematicMatcherEntry(cinematicContextMenu.entry);
              setCinematicContextMenu(null);
            }}
          >
            Matcher: find constellations
          </button>
          <button
            type="button"
            role="menuitem"
            className="block w-full rounded px-2 py-1.5 text-left text-[10px] text-slate-200 hover:bg-teal-950/40"
            onClick={() => {
              copyCinematicEvidence(cinematicContextMenu.entry);
              setCinematicContextMenu(null);
            }}
          >
            Copy content
          </button>
          <div className="my-1 border-t border-slate-800" />
          <button
            type="button"
            role="menuitem"
            disabled
            title="Shot confirmation is delivered in the governed shot-boundary correction step."
            className="block w-full cursor-not-allowed rounded px-2 py-1.5 text-left text-[10px] text-emerald-200 opacity-40"
          >
            Quick confirm
          </button>
          <button
            type="button"
            role="menuitem"
            className="block w-full rounded px-2 py-1.5 text-left text-[10px] text-cyan-200 hover:bg-cyan-950/40"
            onClick={() => {
              openVideoAtTime(cinematicContextMenu.entry.start);
              setCinematicContextMenu(null);
            }}
          >
            Jump to source
          </button>
          <button
            type="button"
            role="menuitem"
            className="block w-full rounded px-2 py-1.5 text-left text-[10px] text-amber-200 hover:bg-amber-950/40"
            onClick={() => openCinematicTraceback(cinematicContextMenu.entry)}
          >
            Open traceback
          </button>
        </div>
      ) : null}
    </TooltipProvider>
  );
}
