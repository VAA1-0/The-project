"use client";
import { formatPreciseSourceTime } from "@/lib/source-clock";

import { sourceTimeBoundary } from "@/lib/source-clock";

import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Database,
  Edit3,
  FileText,
  Link2,
  Mic,
  RefreshCcw,
  Save,
  Tags,
} from "lucide-react";
import {
  apiService,
  type AiToolsProjectionProposalRecord,
  type AiToolsProjectionProposal,
  type ManualVisualAnnotation,
  type SecondOrderLabelInstruction,
} from "@/lib/api-service";
import {
  broadcastAnalysisCorrectionRefresh,
  createEmptyCorrections,
  pushCorrectionSnapshot,
  upsertManualVisualAnnotation,
} from "@/lib/annotation-corrections";
import { eventBus } from "@/lib/golden-layout-lib/eventBus";
import { VideoService, type AnalysisData, type MatureEvidenceAuthority } from "@/lib/video-service";
import { openVideoAtTime } from "@/lib/video-navigation";
import { subscribeSourceTime } from "@/lib/source-clock-events";
import {
  matureSceneSegmentsFromAnalysis,
  matureSceneSegmentSourceLabel,
} from "@/lib/scene-governance";
import { useLayoutHost } from "../LayoutHost";
import NativeStatisticalInterpretationStrip from "../NativeStatisticalInterpretationStrip";
import SceneLanguageSFLView from "../SceneLanguageSFLView";

type SceneCardBundle = {
  schema?: string;
  title?: string;
  artifact_type?: string;
  analysis_id?: string;
  source_video_id?: string;
  scene_cards?: SceneCard[];
  source_metadata_unchanged?: Record<string, unknown>;
};

type SceneCardSummary = {
  title?: string;
  summary?: string;
  facets?: Record<string, SceneCardFacet[]>;
};

type SceneCardFacet = {
  label?: string;
  symbol?: string;
  likelihood?: string;
  supporting_scene?: string;
};

type SceneCardSpeech = {
  evidence_id?: string;
  speaker?: string;
  text?: string;
  navigation_time_seconds?: number;
  time_interval?: {
    start_ms?: number;
    end_ms?: number;
  };
};

type SceneCardItem = {
  item_id?: string;
  category?: string;
  label?: string;
  symbol?: string;
  likelihood?: string;
  status?: string;
  navigation?: {
    panel?: string;
    time_seconds?: number;
    video_id?: string;
  };
};

type SceneMeaningPlotItem = {
  instruction_id?: string;
  event_id?: string;
  label?: string;
  target_label_family?: string;
  candidate_label?: string;
  status?: string;
  confidence?: number;
  lens_terms?: string[];
  navigation?: {
    panel?: string;
    time_seconds?: number;
    video_id?: string;
  };
  time_interval?: {
    start_ms?: number;
    end_ms?: number;
  };
};

type SceneMeaningPlot = {
  summary?: string;
  authority?: string;
  source?: string;
  instructions?: SceneMeaningPlotItem[];
  meaning_events?: SceneMeaningPlotItem[];
};

type SceneInterpretiveReading = {
  reading_id?: string;
  lens_id?: string;
  lens_label?: string;
  reading_type?: string;
  claim_label?: string;
  claim_prose?: string;
  support_score?: number;
  maturity_state?: string;
  maturity_gate?: {
    state?: string;
    reason?: string;
    can_surface?: boolean;
    support_band?: string;
    source_ref_count?: number;
  };
  target?: {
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
  narrative_agent?: {
    current_label?: string;
    profile_key?: string;
  };
  evidence_refs?: Array<Record<string, unknown>>;
};

const INTERPRETIVE_READING_UI_CONFIG = {
  minVisibleSupport: 0.35,
  maxSceneReadings: 10,
  showLowSupportCandidates: true,
};

type SceneNlpSummary = {
  sentence?: string;
  authority?: string;
  prose_sections?: SceneProseSections;
  interrogative_schema?: SceneInterrogativeSchema;
  description?: SceneMiseEnSceneDescription;
  summary_inputs?: Record<string, unknown>;
  source_evidence_ids?: string[];
};

type SceneProseSections = {
  summary?: string;
  setting_and_set_design?: string;
  props?: string;
  costume_hair_makeup?: string;
  performance_and_blocking?: string;
  lighting_and_color?: string;
  cinematography_and_framing?: string;
  editing?: string;
  sound_design?: string;
  meaning_and_plot?: string;
  evidence_basis?: string;
};

type SceneMiseEnSceneDescription = {
  what_is_happening?: string;
  who_is_speaking?: string;
  situation?: string;
  meanings_constructed?: string;
  phenomena?: string;
};

type SceneInterrogativeSchema = {
  who?: string;
  what?: string;
  where?: string;
  when?: string;
  how?: string;
  why_or_meaning?: string;
  by_what_means?: string;
  towards_what_end?: string;
  by_what_consequences?: string;
  phenomena?: string;
  pos_support?: Record<string, unknown>;
  description_evidence?: Record<string, string[]>;
};

type SceneCard = {
  schema?: string;
  title?: string;
  display_title?: string;
  scene_id?: string;
  overview?: string;
  nlp_scene_summary_sentence?: string;
  nlp_scene_summary?: SceneNlpSummary;
  prose_sections?: SceneProseSections;
  interrogative_schema?: SceneInterrogativeSchema;
  mise_en_scene_description?: SceneMiseEnSceneDescription;
  scene_boundary_source?: string;
  time_interval?: {
    start_ms?: number;
    end_ms?: number;
  };
  tags?: Record<string, string[]>;
  said_in_scene?: SceneCardSpeech[];
  meaning_plot?: SceneMeaningPlot;
  items?: SceneCardItem[];
  resolved_items?: SceneCardItem[];
};

type EvidenceContextPayload = {
  kind: "scene_account" | "utterance" | "meaning_plot" | "facet" | "evidence_item" | "set_location_cluster";
  label: string;
  value?: string;
  evidenceId?: string;
  category?: string;
  sourcePanel?: string;
  timeSeconds?: number;
  sceneId?: string;
};

type EvidenceContextMenuState = {
  x: number;
  y: number;
  payload: EvidenceContextPayload;
};

const FACET_ORDER = [
  "persons",
  "places",
  "speech",
  "situations",
  "events",
  "themes",
  "props",
  "costume",
  "actions",
  "cinematic_cues",
  "genre_form",
  "subject_domain",
];

const PROSE_SECTION_LABELS: Array<[keyof SceneProseSections, string]> = [
  ["setting_and_set_design", "Setting / Set Design"],
  ["props", "Props"],
  ["costume_hair_makeup", "Costume / Hair / Makeup"],
  ["performance_and_blocking", "Performance / Blocking"],
  ["lighting_and_color", "Lighting / Color"],
  ["cinematography_and_framing", "Cinematography / Framing"],
  ["editing", "Editing"],
  ["sound_design", "Sound Design"],
  ["meaning_and_plot", "Meaning / Plot"],
];

function secondsFromMs(value?: number): number {
  return Math.max(0, Number(value || 0) / 1000);
}

function formatTime(seconds: number): string {
  return formatPreciseSourceTime(seconds);
}

function compactReportTitle(title?: string): string {
  const clean = String(title || "").trim();
  return clean.replace(/^Mise-en-Scene\s+/i, "") || "Scene Card Report";
}

function sceneBoundaryLabel(source?: string): string {
  const clean = String(source || "").trim();
  if (!clean) return "working boundary";
  if (clean.includes("transcript")) return "transcript-window boundary";
  if (clean.includes("single")) return "single-extent boundary";
  return clean.replaceAll("_", " ");
}

function titleCaseFacet(value: string): string {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function sourcePanelName(panel?: string): string {
  const normalized = String(panel || "").toLowerCase();
  if (normalized.includes("transcript")) return "Transcript";
  if (normalized.includes("obj") || normalized.includes("object")) return "OBJDetection";
  if (normalized.includes("ocr")) return "OCR";
  if (normalized.includes("expression")) return "Expressions";
  if (normalized.includes("audio")) return "Tools";
  if (normalized.includes("master") || normalized.includes("manual")) return "ManualScene";
  return "VideoPanel";
}

function authoritySymbol(authority?: MatureEvidenceAuthority): string {
  if (authority === "manual_correction" || authority === "manual_annotation") return "✓";
  if (authority === "mature_triangulated") return "◆";
  if (authority === "interpreted_detection") return "◐";
  return "●";
}

function intervalsOverlap(start: number, end: number, itemStart?: number, itemEnd?: number): boolean {
  const left = Number(itemStart ?? 0);
  const right = Number(itemEnd ?? itemStart ?? 0);
  return right >= start && left <= end;
}

function instructionStartSeconds(instruction: SecondOrderLabelInstruction): number {
  const span = instruction.time_span;
  return sourceTimeBoundary(span, "start") ?? 0;
}

function instructionEndSeconds(instruction: SecondOrderLabelInstruction): number {
  const span = instruction.time_span;
  return sourceTimeBoundary(span, "end") ?? sourceTimeBoundary(span, "start") ?? 0;
}

function readingStartSeconds(reading: SceneInterpretiveReading): number {
  const span = reading.target?.time_span || reading.time_span;
  return sourceTimeBoundary(span, "start") ?? 0;
}

function readingEndSeconds(reading: SceneInterpretiveReading): number {
  const span = reading.target?.time_span || reading.time_span;
  return sourceTimeBoundary(span, "end") ?? sourceTimeBoundary(span, "start") ?? 0;
}

function readingEvidenceSummary(reading: SceneInterpretiveReading): string {
  const refs = reading.evidence_refs || [];
  if (!refs.length) return "traceback pending";
  const first = refs[0];
  const label = first.evidence_id || first.evidence_kind || first.source_surface || "source";
  return refs.length === 1 ? String(label) : `${label} +${refs.length - 1}`;
}

function readingCanSurface(reading: SceneInterpretiveReading): boolean {
  if (reading.maturity_gate?.can_surface === false) return false;
  const support = typeof reading.support_score === "number" ? reading.support_score : 1;
  if (support >= INTERPRETIVE_READING_UI_CONFIG.minVisibleSupport) return true;
  return Boolean(
    INTERPRETIVE_READING_UI_CONFIG.showLowSupportCandidates &&
      reading.maturity_state === "candidate_low_support",
  );
}

function readingMaturityLabel(reading: SceneInterpretiveReading): string {
  return String(reading.maturity_gate?.state || reading.maturity_state || "candidate")
    .replaceAll("_", " ");
}

function interpretiveReadingsFromStatus(payload: unknown): SceneInterpretiveReading[] {
  if (!payload || typeof payload !== "object") return [];
  const readings = (payload as { readings?: unknown }).readings;
  return Array.isArray(readings)
    ? readings.filter((reading): reading is SceneInterpretiveReading =>
        Boolean(reading && typeof reading === "object"),
      )
    : [];
}

function meaningLensTerms(instruction: SecondOrderLabelInstruction): string[] {
  const payload = instruction.source_feature_payload || {};
  const lenses = payload.alternative_plot_lenses;
  if (!lenses || typeof lenses !== "object" || Array.isArray(lenses)) {
    return [];
  }
  const terms: string[] = [];
  for (const value of Object.values(lenses as Record<string, unknown>)) {
    if (!Array.isArray(value)) continue;
    for (const term of value.slice(0, 3)) {
      const clean = String(term || "").replaceAll("_", " ").trim();
      if (clean && !terms.includes(clean)) {
        terms.push(clean);
      }
    }
  }
  return terms.slice(0, 8);
}

function appendUniqueListValue(values: string[] | undefined, nextValue: string): string[] {
  const clean = nextValue.trim();
  if (!clean) return values || [];
  const existing = values || [];
  if (existing.some((value) => value.toLowerCase() === clean.toLowerCase())) {
    return existing;
  }
  return [...existing, clean];
}

function appendTextValue(existing: string | undefined, nextValue: string): string {
  const clean = nextValue.trim();
  if (!clean) return existing || "";
  if (!existing?.trim()) return clean;
  if (existing.toLowerCase().includes(clean.toLowerCase())) return existing;
  return `${existing.trim()}\n${clean}`;
}

async function loadJsonDownload<T>(analysisId: string, fileType: string): Promise<T | null> {
  try {
    const blob = await apiService.downloadFile(analysisId, fileType);
    return JSON.parse(await blob.text()) as T;
  } catch (error) {
    console.warn(`SceneCardPanel could not load ${fileType}:`, error);
    return null;
  }
}

export default function SceneCardPanel({ videoId: initialVideoId = "" }: { videoId?: string }) {
  const { openPanel } = useLayoutHost();
  const [selectedVideoId, setSelectedVideoId] = useState(initialVideoId);
  const [bundle, setBundle] = useState<SceneCardBundle | null>(null);
  const [metadataSummary, setMetadataSummary] = useState<SceneCardSummary | null>(null);
  const [analysisData, setAnalysisData] = useState<AnalysisData | null>(null);
  const [selectedSceneId, setSelectedSceneId] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>("");
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [noteDraft, setNoteDraft] = useState("");
  const [showNoteEditor, setShowNoteEditor] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [reportDraftWriting, setReportDraftWriting] = useState(false);
  const [reportDraftMessage, setReportDraftMessage] = useState("");
  const [projectionRecord, setProjectionRecord] = useState<AiToolsProjectionProposalRecord | null>(null);
  const [measuringSets, setMeasuringSets] = useState(false);
  const [evidenceMenu, setEvidenceMenu] = useState<EvidenceContextMenuState | null>(null);
  const sceneButtonRefs = React.useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    const handler = (id: string) => setSelectedVideoId(id);
    const correctionHandler = (payload: string | { analysisId?: string }) => {
      const id = typeof payload === "string" ? payload : payload.analysisId;
      if (id === selectedVideoId) {
        setRefreshNonce((value) => value + 1);
      }
    };
    eventBus.on("videoIdChanged", handler);
    eventBus.on("analysisCorrectionsChanged", correctionHandler);
    return () => {
      eventBus.off("videoIdChanged", handler);
      eventBus.off("analysisCorrectionsChanged", correctionHandler);
    };
  }, [selectedVideoId]);

  useEffect(() => {
    if (!evidenceMenu) return undefined;
    const closeMenu = () => setEvidenceMenu(null);
    window.addEventListener("click", closeMenu);
    window.addEventListener("keydown", closeMenu);
    return () => {
      window.removeEventListener("click", closeMenu);
      window.removeEventListener("keydown", closeMenu);
    };
  }, [evidenceMenu]);

  useEffect(() => {
    if (!selectedVideoId) {
      return;
    }

    let cancelled = false;

    const loadSceneCards = async () => {
      setLoading(true);
      setError("");
      try {
        const nextAnalysis = await VideoService.refreshAnalysis(selectedVideoId);
        if (!cancelled) {
          setAnalysisData(nextAnalysis);
        }
        const [nextBundle, nextSummary] = await Promise.all([
          loadJsonDownload<SceneCardBundle>(selectedVideoId, "mise_en_scene_scene_cards"),
          loadJsonDownload<SceneCardSummary>(
            selectedVideoId,
            "source_extraction_metadata_summary",
          ),
        ]);
        const nextProjections = await apiService.getAiToolsProjectionProposals(selectedVideoId).catch(() => null);
        if (cancelled) return;
        setBundle(nextBundle);
        setMetadataSummary(nextSummary);
        setProjectionRecord(nextProjections);
        const nextCards = nextBundle?.scene_cards || [];
        const firstSceneId = nextCards[0]?.scene_id || "";
        setSelectedSceneId((previous) =>
          nextCards.some((card) => card.scene_id === previous) ? previous : firstSceneId,
        );
        if (!nextBundle?.scene_cards?.length) {
          setError("Scene Card Report is not available for this analysis.");
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "Scene Card load failed.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadSceneCards();

    return () => {
      cancelled = true;
    };
  }, [selectedVideoId, refreshNonce]);

  const matureSceneSegments = useMemo(
    () => matureSceneSegmentsFromAnalysis(analysisData),
    [analysisData],
  );
  const cards = useMemo(() => {
    const artifactCards = bundle?.scene_cards || [];
    if (!matureSceneSegments.length) return artifactCards;
    return matureSceneSegments.map((segment, index): SceneCard => {
      const nearest = artifactCards
        .map((card) => {
          const start = secondsFromMs(card.time_interval?.start_ms);
          const end = secondsFromMs(card.time_interval?.end_ms);
          return { card, overlap: Math.max(0, Math.min(segment.end, end) - Math.max(segment.start, start)) };
        })
        .sort((left, right) => right.overlap - left.overlap)[0];
      const inherited = nearest?.overlap ? nearest.card : undefined;
      return {
        ...(inherited || {}),
        scene_id: segment.scene_id || `detected-scene-${segment.scene_index || index + 1}`,
        title: inherited?.title || `Detected Scene ${segment.scene_index || index + 1}`,
        display_title: inherited?.display_title || `Detected Scene ${segment.scene_index || index + 1}`,
        scene_boundary_source: segment.source || "measured scene detection",
        time_interval: {
          start_ms: Math.round(segment.start * 1000),
          end_ms: Math.round(segment.end * 1000),
        },
      };
    });
  }, [bundle?.scene_cards, matureSceneSegments]);
  useEffect(() => {
    if (!cards.length) return;
    setSelectedSceneId((previous) => cards.some((card) => card.scene_id === previous)
      ? previous
      : (cards[0]?.scene_id || ""));
  }, [cards]);
  useEffect(() => {
    if (!selectedVideoId || !cards.length) return;
    return subscribeSourceTime(selectedVideoId, (time) => {
      const containingIndex = cards.findIndex((card, index) => {
        const start = secondsFromMs(card.time_interval?.start_ms);
        const end = secondsFromMs(card.time_interval?.end_ms);
        return time >= start && (time < end || (index === cards.length - 1 && time <= end));
      });
      if (containingIndex < 0) return;
      const containing = cards[containingIndex];
      const sceneId = containing.scene_id || "";
      setSelectedSceneId(sceneId);
      window.requestAnimationFrame(() => {
        sceneButtonRefs.current.get(sceneId)?.scrollIntoView({ block: "nearest" });
      });
    });
  }, [cards, selectedVideoId]);
  const sceneSegmentSourceLabel = matureSceneSegmentSourceLabel(analysisData);
  const governedSceneCount = matureSceneSegments.length || cards.length;
  const sceneCardCoverageMismatch =
    matureSceneSegments.length > 0 && matureSceneSegments.length !== cards.length;
  const selectedCard = useMemo(() => {
    return cards.find((card) => card.scene_id === selectedSceneId) || cards[0] || null;
  }, [cards, selectedSceneId]);

  const approvedSceneOverlays = useMemo(() => {
    if (!selectedCard || !projectionRecord) return [];
    const targets = new Set([
      selectedCard.scene_id,
      selectedCard.title,
      selectedCard.display_title,
    ].filter(Boolean).map((value) => `scene_card:${value}`));
    return projectionRecord.projections.filter((projection) =>
      projection.approved_overlay
      && projection.maturity === "analyst_approved_overlay"
      && projection.target_kind === "scene_card"
      && targets.has(projection.target_ref));
  }, [projectionRecord, selectedCard]);

  const sceneStart = secondsFromMs(selectedCard?.time_interval?.start_ms);
  const sceneEnd = secondsFromMs(selectedCard?.time_interval?.end_ms);
  const setLocationEvidence = useMemo(() => {
    const raw = (analysisData as any)?.rawJson || {};
    const artifact =
      raw?.results?.visual_analysis?.set_location_recognition ||
      raw?.summary?.set_location_recognition ||
      raw?.set_location_recognition ||
      {};
    const clusters = Array.isArray(artifact?.clusters) ? artifact.clusters : [];
    const corrections = (analysisData as any)?.annotationCorrections?.manual_visual_annotations || [];
    const overlapping = clusters.filter((cluster: any) =>
      (Array.isArray(cluster?.temporal_distribution) ? cluster.temporal_distribution : [])
        .some((timestamp: unknown) => Number(timestamp) >= sceneStart && Number(timestamp) <= sceneEnd),
    ).map((cluster: any) => {
      const confirmation = corrections.find((item: any) =>
        item?.subcategory === "set / location confirmation" &&
        item?.metadata_correlation?.target_id === cluster.cluster_id,
      );
      return { ...cluster, confirmedLabel: confirmation?.custom_label || confirmation?.label || null };
    });
    const annotations = (analysisData as any)?.metadata?.sourceMediaMetadata?.user_annotations || {};
    const proposals = [
      ["Country", annotations.location_country],
      ["City", annotations.location_city],
      ["Place", annotations.location_place],
      ["Room / set", annotations.location_room],
    ].filter(([, value]) => String(value || "").trim());
    const sceneAnnotationProposals = corrections
      .filter((item: any) => {
        const category = String(item?.category || "").trim().toLowerCase();
        const subcategory = String(item?.subcategory || "").trim().toLowerCase();
        if (category !== "scene" && !subcategory.includes("location")) return false;
        const start = Number(item?.start_seconds ?? item?.timestamp_seconds ?? 0);
        const end = Number(item?.end_seconds ?? start);
        return intervalsOverlap(sceneStart, sceneEnd, start, end);
      })
      .map((item: any) => [
        "Scene annotation",
        item?.custom_label || item?.label || item?.note,
      ])
      .filter(([, value]: any) => String(value || "").trim());
    const sceneCardPlaceProposals = (selectedCard?.tags?.places || [])
      .map((value) => ["Scene Card", String(value).replace(/^[✓●○◐]\s*/, "")])
      .filter(([, value]) => String(value || "").trim());
    const sceneProposals = Array.from(new Map(
      [...sceneAnnotationProposals, ...sceneCardPlaceProposals]
        .map(([level, value]) => [String(value).trim().toLowerCase(), [level, String(value).trim()]]),
    ).values());
    return { artifact, clusters: overlapping, proposals, sceneProposals };
  }, [analysisData, sceneEnd, sceneStart, selectedCard]);
  const matureSpeech = useMemo<SceneCardSpeech[]>(() => {
    if (!selectedCard || !analysisData?.transcript?.length) {
      return selectedCard?.said_in_scene || [];
    }
    const corrected = analysisData.transcript
      .filter((segment) => intervalsOverlap(sceneStart, sceneEnd, segment.start, segment.end))
      .map((segment, index) => ({
        evidence_id: segment.targetId || `mature-transcript:${index}`,
        speaker:
          segment.correctionSource === "manual"
            ? "Analyst note"
            : segment.speaker || "SPEAKER_UNKNOWN",
        text: segment.text,
        navigation_time_seconds: segment.start,
        time_interval: {
          start_ms: Math.round(Number(segment.start || 0) * 1000),
          end_ms: Math.round(Number(segment.end || segment.start || 0) * 1000),
        },
      }));
    return corrected.length ? corrected : selectedCard.said_in_scene || [];
  }, [analysisData?.transcript, sceneEnd, sceneStart, selectedCard]);

  const matureItems = useMemo<SceneCardItem[]>(() => {
    const records = analysisData?.masterSchemaResolvedEvidence?.records || [];
    const resolvedItems = records
      .filter((record) =>
        ["object", "ocr", "expression", "manual_annotation", "identity", "second_order"].includes(
          record.category,
        ),
      )
      .filter((record) => intervalsOverlap(sceneStart, sceneEnd, record.start, record.end))
      .map((record) => ({
        item_id: `mature:${record.id}`,
        category:
          record.category === "object"
            ? "props"
            : record.category === "expression"
              ? "situations"
              : record.category === "manual_annotation"
                ? "situations"
                : record.category === "identity"
                  ? "persons"
                  : record.category === "second_order"
                    ? "themes"
                    : "props",
        label: record.label,
        symbol: authoritySymbol(record.authority),
        likelihood: record.authority,
        status: record.authority.startsWith("manual") ? "manual" : "mature",
        navigation: {
          panel: record.sourcePanel,
          time_seconds: record.start ?? sceneStart,
          video_id: selectedVideoId,
        },
      }));
    const entityItems = (analysisData?.entityRegistry?.entities || [])
      .flatMap((entity) =>
        entity.source_mentions
          .filter((mention) =>
            intervalsOverlap(sceneStart, sceneEnd, mention.start_time, mention.end_time),
          )
          .map((mention) => ({
            item_id: `entity:${entity.entity_id}:${mention.mention_id}`,
            category:
              entity.entity_type === "NARRATIVE_AGENT" ||
              entity.entity_type === "AUDIOVISUAL_NARRATIVE_AGENT" ||
              entity.entity_type === "PERSON_NAME"
                ? "persons"
                : entity.entity_type === "PLACE"
                  ? "places"
                  : entity.entity_type === "OBJECT" || entity.entity_type === "VISUAL_SYMBOL"
                    ? "props"
                    : entity.entity_type === "AUDIO_ENTITY"
                      ? "events"
                      : "themes",
            label: entity.canonical_name,
            symbol:
              entity.maturity === "mature"
                ? "✓"
                : entity.maturity === "corroborated"
                  ? "◈"
                  : "◇",
            likelihood: entity.authority_status,
            status:
              entity.maturity === "mature"
                ? "manual"
                : entity.maturity === "corroborated"
                  ? "mature"
                  : "candidate",
            navigation: {
              panel: mention.source_type === "metadata" ? "SourceMediaMetadata" : "MeaningPlot",
              time_seconds: mention.start_time,
              video_id: selectedVideoId,
            },
          })),
      )
      .slice(0, 24);
    const audioItems = (analysisData?.audioProsody || [])
      .filter((cue) => intervalsOverlap(sceneStart, sceneEnd, cue.start, cue.end))
      .map((cue) => ({
        item_id: `mature-audio:${cue.cue_id}`,
        category: "events",
        label:
          cue.sound_environment?.label ||
          cue.emphasis?.label ||
          cue.rhythm_profile?.label ||
          cue.tonality_profile?.label ||
          "audio prosody cue",
        symbol: "◐",
        likelihood: "interpreted_detection",
        status: "mature",
        navigation: {
          panel: "Tools",
          time_seconds: cue.start,
          video_id: selectedVideoId,
        },
      }));
    return [...resolvedItems, ...entityItems, ...audioItems];
  }, [
    analysisData?.audioProsody,
    analysisData?.entityRegistry?.entities,
    analysisData?.masterSchemaResolvedEvidence?.records,
    sceneEnd,
    sceneStart,
    selectedVideoId,
  ]);

  const matureMeaningPlot = useMemo<SceneMeaningPlot | null>(() => {
    const existing = selectedCard?.meaning_plot;
    if (existing?.instructions?.length || existing?.meaning_events?.length) {
      return existing;
    }
    const families = new Set(["Scene", "Episode", "Situation", "Action", "ReportClaim"]);
    const instructions = (analysisData?.secondOrderLabelProliferation?.instructions || [])
      .filter((instruction) => families.has(instruction.target_label_family))
      .filter((instruction) =>
        intervalsOverlap(
          sceneStart,
          sceneEnd,
          instructionStartSeconds(instruction),
          instructionEndSeconds(instruction),
        ),
      )
      .sort((left, right) => {
        const rightScore = right.open_scores?.weighted_support_score ?? 0;
        const leftScore = left.open_scores?.weighted_support_score ?? 0;
        return rightScore - leftScore;
      })
      .slice(0, 12)
      .map((instruction) => ({
        instruction_id: instruction.instruction_id,
        label: `${instruction.target_label_family}: ${instruction.candidate_label.replaceAll("_", " ")}`,
        target_label_family: instruction.target_label_family,
        candidate_label: instruction.candidate_label,
        status: instruction.status,
        confidence: instruction.open_scores?.weighted_support_score,
        lens_terms: meaningLensTerms(instruction),
        navigation: {
          panel: "MeaningPlot",
          time_seconds: instructionStartSeconds(instruction),
          video_id: selectedVideoId,
        },
        time_interval: {
          start_ms: Math.round(instructionStartSeconds(instruction) * 1000),
          end_ms: Math.round(instructionEndSeconds(instruction) * 1000),
        },
      }));
    if (!instructions.length) {
      return existing || null;
    }
    return {
      summary: `Meaning / plot candidates: ${instructions
        .slice(0, 3)
        .map((item) => item.label)
        .join("; ")}.`,
      authority: "mature_interpretive_candidate",
      source: "master_schema_resolved_second_order",
      instructions,
      meaning_events: existing?.meaning_events || [],
    };
  }, [
    analysisData?.secondOrderLabelProliferation?.instructions,
    sceneEnd,
    sceneStart,
    selectedCard?.meaning_plot,
    selectedVideoId,
  ]);

  const sceneInterpretiveReadings = useMemo(() => {
    const narrativeReadings = interpretiveReadingsFromStatus(
      (analysisData as any)?.narrativeLensReading ||
        (analysisData as any)?.rawJson?.narrative_lens_reading,
    );
    const characterReadings = interpretiveReadingsFromStatus(
      (analysisData as any)?.characterPathReading ||
        (analysisData as any)?.rawJson?.character_path_reading,
    );
    return [...narrativeReadings, ...characterReadings]
      .filter((reading) =>
        intervalsOverlap(
          sceneStart,
          sceneEnd,
          readingStartSeconds(reading),
          readingEndSeconds(reading),
        ),
      )
      .filter(readingCanSurface)
      .sort((left, right) => {
        const scoreDelta = Number(right.support_score || 0) - Number(left.support_score || 0);
        if (scoreDelta !== 0) return scoreDelta;
        return readingStartSeconds(left) - readingStartSeconds(right);
      })
      .slice(0, INTERPRETIVE_READING_UI_CONFIG.maxSceneReadings);
  }, [
    analysisData,
    sceneEnd,
    sceneStart,
  ]);

  const visibleItems = useMemo(() => {
    const rawItems = selectedCard?.resolved_items || selectedCard?.items || [];
    const byIdentity = new Map<string, SceneCardItem>();
    for (const item of [...matureItems, ...rawItems]) {
      const key = `${item.category}:${String(item.label || "").toLowerCase()}`;
      if (!byIdentity.has(key)) {
        byIdentity.set(key, item);
      }
    }
    return Array.from(byIdentity.values());
  }, [matureItems, selectedCard?.items, selectedCard?.resolved_items]);

  const miseEnSceneDescription = useMemo(() => {
    return (
      selectedCard?.mise_en_scene_description ||
      selectedCard?.nlp_scene_summary?.description ||
      null
    );
  }, [selectedCard?.mise_en_scene_description, selectedCard?.nlp_scene_summary?.description]);

  const proseSections = useMemo(() => {
    return selectedCard?.prose_sections || selectedCard?.nlp_scene_summary?.prose_sections || null;
  }, [selectedCard?.prose_sections, selectedCard?.nlp_scene_summary?.prose_sections]);

  const proseSectionEntries = useMemo(() => {
    if (!proseSections) return [];
    return PROSE_SECTION_LABELS.map(([key, label]) => [key, label, proseSections[key]] as const).filter(
      ([, , value]) => Boolean(value),
    );
  }, [proseSections]);

  const sceneAccountText = useMemo(() => {
    return (
      proseSections?.summary ||
      selectedCard?.nlp_scene_summary_sentence ||
      selectedCard?.nlp_scene_summary?.sentence ||
      selectedCard?.overview ||
      ""
    );
  }, [
    proseSections?.summary,
    selectedCard?.nlp_scene_summary_sentence,
    selectedCard?.nlp_scene_summary?.sentence,
    selectedCard?.overview,
  ]);

  useEffect(() => {
    if (!selectedCard) {
      setNoteDraft("");
      setShowNoteEditor(false);
      setSaveMessage("");
      return;
    }
    setNoteDraft(sceneAccountText);
    setShowNoteEditor(false);
    setSaveMessage("");
  }, [selectedCard?.scene_id, selectedCard, sceneAccountText]);

  const navigateToTime = (seconds: number) => {
    if (!selectedVideoId) return;
    openVideoAtTime(selectedVideoId, seconds);
  };

  const navigateToScene = (card: SceneCard) => {
    setSelectedSceneId(card.scene_id || "");
    navigateToTime(secondsFromMs(card.time_interval?.start_ms));
  };

  const navigateToEvidence = (item: SceneCardItem) => {
    const seconds =
      typeof item.navigation?.time_seconds === "number"
        ? item.navigation.time_seconds
        : sceneStart;
    const targetVideoId = item.navigation?.video_id || selectedVideoId;
    if (targetVideoId) {
      openVideoAtTime(targetVideoId, seconds);
    }
    openPanel(sourcePanelName(item.navigation?.panel), targetVideoId ? { videoId: targetVideoId } : {});
  };

  const navigateToMeaningPlot = (item: SceneMeaningPlotItem) => {
    const seconds =
      typeof item.navigation?.time_seconds === "number"
        ? item.navigation.time_seconds
        : secondsFromMs(item.time_interval?.start_ms);
    if (selectedVideoId) {
      openVideoAtTime(selectedVideoId, seconds);
      openPanel("MeaningPlot", { videoId: selectedVideoId });
    }
  };

  const navigateToInterpretiveReading = (reading: SceneInterpretiveReading) => {
    if (selectedVideoId) {
      openVideoAtTime(selectedVideoId, readingStartSeconds(reading));
      openPanel("MeaningPlot", { videoId: selectedVideoId });
    }
  };

  const openEvidenceContextMenu = (
    event: React.MouseEvent,
    payload: EvidenceContextPayload,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setEvidenceMenu({
      x: Math.min(event.clientX, window.innerWidth - 260),
      y: Math.min(event.clientY, window.innerHeight - 240),
      payload: {
        ...payload,
        sceneId: payload.sceneId || selectedCard?.scene_id,
        timeSeconds: payload.timeSeconds ?? sceneStart,
      },
    });
  };

  const saveGovernedEvidenceAnnotation = async (
    payload: EvidenceContextPayload,
    options: {
      category?: ManualVisualAnnotation["category"];
      subcategory: string;
      label: string;
      relation?: "extends" | "matches" | "supports" | "unknown";
      note: string;
    },
  ) => {
    if (!selectedVideoId) return;
    const timestamp = payload.timeSeconds ?? sceneStart;
    const existing = await apiService.getAnnotationCorrections(selectedVideoId);
    const baseCorrections = createEmptyCorrections(existing);
    const annotation: ManualVisualAnnotation = {
      id: `${options.subcategory}:${payload.evidenceId || payload.kind}:${Date.now()}`,
      category: options.category || "Metadata",
      subcategory: options.subcategory,
      label: options.label,
      custom_label: options.label,
      geometry_type: "box",
      coordinates: { x: 0, y: 0, w: 1, h: 1 },
      timestamp_seconds: timestamp,
      start_seconds: timestamp,
      end_seconds: sceneEnd || timestamp,
      open_note: options.note,
      metadata_correlation: {
        target_type: payload.kind,
        target_id: payload.evidenceId || payload.sceneId || payload.label,
        target_label: payload.label,
        relation: options.relation || "supports",
        note: options.note,
      },
      teaches_regime: true,
      updated_at: new Date().toISOString(),
      updated_by: "analyst",
    };
    const nextCorrections = upsertManualVisualAnnotation(existing || baseCorrections, annotation);
    await VideoService.saveAnnotationCorrections(selectedVideoId, nextCorrections);
    broadcastAnalysisCorrectionRefresh(selectedVideoId);
  };

  const promoteEvidenceToMetadata = async (payload: EvidenceContextPayload) => {
    if (!selectedVideoId) return;
    const field = window.prompt(
      "Promote evidence to metadata field:\nkeywords, persons, description, situation_event, notes, provenance_notes",
      payload.category?.toLowerCase().includes("person") || payload.kind === "utterance"
        ? "keywords"
        : "keywords",
    );
    const normalizedField = String(field || "").trim() as
      | "keywords"
      | "persons"
      | "description"
      | "situation_event"
      | "notes"
      | "provenance_notes";
    if (!normalizedField) return;
    const allowedFields = new Set([
      "keywords",
      "persons",
      "description",
      "situation_event",
      "notes",
      "provenance_notes",
    ]);
    if (!allowedFields.has(normalizedField)) {
      window.alert("Please use one of: keywords, persons, description, situation_event, notes, provenance_notes.");
      return;
    }
    const value = payload.value || payload.label;
    const metadata = await apiService.getSourceMediaMetadata(selectedVideoId);
    const annotations = metadata.user_annotations || {};
    const updatePayload: Record<string, string | string[]> = {};
    if (normalizedField === "keywords" || normalizedField === "persons") {
      updatePayload[normalizedField] = appendUniqueListValue(
        annotations[normalizedField],
        value,
      );
    } else {
      updatePayload[normalizedField] = appendTextValue(annotations[normalizedField], value);
    }
    await apiService.updateSourceMediaMetadata(selectedVideoId, updatePayload);
    eventBus.emit("sourceMediaMetadataChanged", selectedVideoId);
    await saveGovernedEvidenceAnnotation(payload, {
      subcategory: "metadata evidence promotion",
      label: `Promoted evidence: ${payload.label}`,
      relation: "supports",
      note: `Promoted "${value}" to Source Media metadata field "${normalizedField}".`,
    });
    setSaveMessage(`Promoted "${payload.label}" to Source Media metadata.`);
    openPanel("SourceMediaMetadata", { videoId: selectedVideoId });
  };

  const linkEvidenceToEntity = async (payload: EvidenceContextPayload) => {
    const entity = window.prompt("Link to existing entity:", payload.value || payload.label);
    if (!entity?.trim()) return;
    const relation = window.prompt(
      "Relation to entity:",
      payload.kind === "utterance" ? "mentions" : "supports",
    );
    await saveGovernedEvidenceAnnotation(payload, {
      subcategory: "linked data entity relation",
      label: entity.trim(),
      relation: "supports",
      note: `Evidence "${payload.label}" linked to entity "${entity.trim()}" as "${relation?.trim() || "supports"}".`,
    });
    setSaveMessage(`Linked evidence to entity "${entity.trim()}".`);
    if (selectedVideoId) {
      openPanel("MasterSchema", { videoId: selectedVideoId });
    }
  };

  const confirmEvidenceAsManual = async (payload: EvidenceContextPayload) => {
    await saveGovernedEvidenceAnnotation(payload, {
      subcategory: "manual evidence confirmation",
      label: payload.value || payload.label,
      relation: "matches",
      note: `Analyst confirmed evidence "${payload.label}" as a governed manual indication.`,
    });
    setSaveMessage(`Confirmed "${payload.label}" as manual governed evidence.`);
  };

  const captureVoiceNotePlaceholder = async (payload: EvidenceContextPayload) => {
    const note = window.prompt(
      "Voice note / spoken command transcript:",
      `Note about ${payload.label}: `,
    );
    if (!note?.trim()) return;
    await saveGovernedEvidenceAnnotation(payload, {
      category: "Notes",
      subcategory: "voice note command transcript",
      label: `Voice note: ${payload.label}`,
      relation: "extends",
      note: note.trim(),
    });
    setSaveMessage("Voice note saved as a governed note transcript.");
  };

  const viewEvidenceTraceback = (payload: EvidenceContextPayload) => {
    const tracebackPayload = {
      videoId: selectedVideoId,
      sourcePanel: "SceneCards",
      claim_id: payload.evidenceId || `${selectedVideoId}:scene:${payload.sceneId || "evidence"}`,
      claim_label: payload.label,
      claim_type: payload.kind || payload.category || "scene_evidence",
      claim_status: "candidate",
      maturity_level: payload.category || "scene_evidence",
      authority_level: "candidate",
      authority_source: payload.sourcePanel || "SceneCards",
      review_status: "reviewable",
      source_refs: {
        media_id: selectedVideoId,
        video_time: payload.timeSeconds ?? sceneStart,
        time_range: { start: sceneStart, end: sceneEnd },
        annotation_id: payload.evidenceId,
        metadata_id: payload.sourcePanel,
      },
      sourceItem: payload as unknown as Record<string, unknown>,
    };
    openPanel("TracebackDrawer", { payload: tracebackPayload });
    eventBus.emit("tracebackOpenRequested", tracebackPayload);
  };

  const viewProjectionTraceback = (projection: AiToolsProjectionProposal) => {
    const payload = {
      videoId: selectedVideoId,
      sourcePanel: "SceneCards",
      claim_id: projection.projection_id,
      claim_label: projection.proposed_text,
      claim_type: "assistant_scene_card_overlay",
      claim_status: projection.maturity,
      maturity_level: "analyst_approved_overlay",
      authority_level: "below_canonical_scene_evidence",
      authority_source: "assistant_projection_proposals",
      review_status: projection.decision || "approved_overlay",
      source_refs: {
        media_id: selectedVideoId,
        video_time: sceneStart,
        time_range: { start: sceneStart, end: sceneEnd },
        evidence_refs: projection.evidence_refs,
        lens_refs: projection.lens_refs,
        cohort_id: projection.cohort_id,
      },
      sourceItem: projection,
    };
    openPanel("TracebackDrawer", { payload });
    eventBus.emit("tracebackOpenRequested", payload);
  };

  const saveSceneNote = async () => {
    if (!selectedVideoId || !selectedCard || !noteDraft.trim()) return;
    setSavingNote(true);
    setSaveMessage("");
    try {
      const existing = await apiService.getAnnotationCorrections(selectedVideoId);
      const baseCorrections = createEmptyCorrections(existing);
      const annotation: ManualVisualAnnotation = {
        id: `scene-card-note:${selectedCard.scene_id || "scene"}:${Math.round(sceneStart * 1000)}`,
        category: "Scene",
        subcategory: "mise-en-scene scene account correction",
        label: "Mise-en-scene scene account correction",
        custom_label: "Mise-en-scene scene account correction",
        geometry_type: "box",
        coordinates: { x: 0, y: 0, w: 1, h: 1 },
        timestamp_seconds: sceneStart,
        start_seconds: sceneStart,
        end_seconds: sceneEnd || sceneStart,
        open_note: noteDraft.trim(),
        metadata_correlation: {
          target_type: "scene_card_account",
          target_id: selectedCard.scene_id || selectedCard.title || "scene_card",
          target_label: "Scene Account",
          relation: "extends",
          note: "Manual correction for the first-read Scene Account prose.",
        },
        teaches_regime: true,
        updated_at: new Date().toISOString(),
        updated_by: "analyst",
      };
      const nextCorrections = upsertManualVisualAnnotation(existing || baseCorrections, annotation);
      await VideoService.saveAnnotationCorrections(selectedVideoId, nextCorrections);
      broadcastAnalysisCorrectionRefresh(selectedVideoId);
      setSaveMessage("Saved as the manual Scene Account correction.");
      openPanel("ManualScene", { videoId: selectedVideoId });
    } catch (saveError) {
      setSaveMessage(saveError instanceof Error ? saveError.message : "Scene note save failed.");
    } finally {
      setSavingNote(false);
    }
  };

  const writeSceneCardReportDraft = async () => {
    if (!selectedVideoId) return;
    setReportDraftWriting(true);
    setReportDraftMessage("");
    try {
      const result = await apiService.writeAiAgentSceneCardReportDraft(selectedVideoId);
      setReportDraftMessage(
        `Report draft written with ${result.scene_count} scene${result.scene_count === 1 ? "" : "s"}${result.approved_overlay_count ? ` and ${result.approved_overlay_count} approved interpretation overlay${result.approved_overlay_count === 1 ? "" : "s"}` : ""}. It is now available in Downloads as Scene Card Draft.`,
      );
    } catch (draftError) {
      setReportDraftMessage(
        draftError instanceof Error ? draftError.message : "Scene Card report draft failed.",
      );
    } finally {
      setReportDraftWriting(false);
    }
  };

  const runSetLocationMeasurement = async () => {
    if (!selectedVideoId || measuringSets) return;
    setMeasuringSets(true);
    setSaveMessage("");
    try {
      const response = await apiService.measureSetLocationRecurrence(selectedVideoId);
      const artifact = (response as any)?.set_location_recognition || {};
      setSaveMessage(`Measured ${artifact?.summary?.recurring_cluster_count || 0} recurring environment clusters from ${artifact?.summary?.measured_sample_count || 0} source frames.`);
      setRefreshNonce((value) => value + 1);
    } catch (measurementError) {
      setSaveMessage(measurementError instanceof Error ? measurementError.message : "Set/location measurement failed.");
    } finally {
      setMeasuringSets(false);
    }
  };

  const confirmSetLocationCluster = async (cluster: any) => {
    const proposal = setLocationEvidence.proposals.map(([, value]: any) => String(value)).join(" / ");
    const label = window.prompt(
      "Confirm the semantic set, location, or environment represented by this recurring visual cluster:",
      cluster.confirmedLabel || proposal || "",
    );
    if (!label?.trim()) return;
    const representative = cluster.representative || {};
    await saveGovernedEvidenceAnnotation({
      kind: "set_location_cluster",
      label: label.trim(),
      value: label.trim(),
      evidenceId: cluster.cluster_id,
      category: "set / location recurrence",
      sourcePanel: "Scene Cards",
      timeSeconds: Number(representative.timestamp || sceneStart),
    }, {
      category: "Metadata",
      subcategory: "set / location confirmation",
      label: label.trim(),
      relation: "matches",
      note: `Analyst confirmed recurring environment cluster ${cluster.cluster_id} as "${label.trim()}". Visual recurrence and metadata proposals remain separately traceable.`,
    });
    setSaveMessage(`Confirmed set/location "${label.trim()}" as mature governed evidence.`);
    setRefreshNonce((value) => value + 1);
  };

  return (
    <div className="flex h-full flex-col bg-[#0f0f0f] text-slate-200">
      <header className="border-b border-slate-800 px-4 py-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-[0.14em] text-lime-300">
              Mise-en-Scene
            </div>
            <h2 className="truncate text-sm font-semibold text-slate-100">
              {compactReportTitle(bundle?.title)}
            </h2>
            <div className="mt-1 text-[11px] text-[var(--ui-passive-text)]">
              {selectedVideoId
                ? `${cards.length} scene card${cards.length === 1 ? "" : "s"} / ${governedSceneCount} governed scene${governedSceneCount === 1 ? "" : "s"}`
                : "No analysis selected"}
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setRefreshNonce((value) => value + 1)}
              className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:border-lime-500/70 hover:bg-lime-950/20"
              title="Reload Scene Card Report"
            >
              <RefreshCcw className="size-3" />
              Refresh
            </button>
            <button
              type="button"
              onClick={writeSceneCardReportDraft}
              disabled={!selectedVideoId || reportDraftWriting || loading || !cards.length}
              className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:border-cyan-500/70 hover:bg-cyan-950/20 disabled:cursor-not-allowed disabled:opacity-50"
              title="Write a Markdown report draft from these Scene Cards"
            >
              <FileText className="size-3" />
              {reportDraftWriting ? "Drafting..." : "Draft report"}
            </button>
          </div>
        </div>
      </header>
      <div className="px-4 pt-3">
        <NativeStatisticalInterpretationStrip run={analysisData?.nativeStatisticalInterpretation} panel="scene_cards" />
      </div>
      {!selectedVideoId ? (
        <div className="p-4 text-sm text-slate-400">Select an analysed video to view Scene Cards.</div>
      ) : loading ? (
        <div className="p-4 text-sm text-slate-400">Loading Scene Card Report...</div>
      ) : error ? (
        <div className="p-4 text-sm text-slate-400">{error}</div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(160px,0.7fr)_minmax(0,2fr)] overflow-hidden">
          <aside className="overflow-y-auto border-r border-slate-800 bg-[#111] p-3">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
              <Tags className="size-3" />
              Scenes
            </div>
            <div className="space-y-1.5">
              {sceneCardCoverageMismatch && (
                <div className="rounded border border-amber-700/50 bg-amber-950/15 px-2 py-2 text-[10px] text-amber-100">
                  Master Schema scene understanding has {matureSceneSegments.length} scenes from {sceneSegmentSourceLabel}; this Scene Card artifact has {cards.length}. Missing scene cards are pending refresh.
                </div>
              )}
              {cards.map((card, index) => {
                const start = secondsFromMs(card.time_interval?.start_ms);
                const active = card.scene_id === selectedCard?.scene_id;
                return (
                  <button
                    key={card.scene_id || index}
                    ref={(element) => {
                      const sceneId = card.scene_id || "";
                      if (element) sceneButtonRefs.current.set(sceneId, element);
                      else sceneButtonRefs.current.delete(sceneId);
                    }}
                    data-scene-card-id={card.scene_id || `scene-${index + 1}`}
                    type="button"
                    onClick={() => navigateToScene(card)}
                    className={`w-full rounded border px-2 py-2 text-left text-[11px] ${
                      active
                        ? "border-lime-500/60 bg-lime-950/20 text-lime-100"
                        : "border-slate-800 bg-[#151515] text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    <div className="truncate font-medium">
                      {card.display_title || card.title || `Scene ${index + 1}`}
                    </div>
                    <div className="mt-1 text-[10px] text-slate-500">
                      {formatTime(start)} • {sceneBoundaryLabel(card.scene_boundary_source)}
                    </div>
                  </button>
                );
              })}
              {sceneCardCoverageMismatch && matureSceneSegments.slice(cards.length).map((segment) => (
                <button
                  key={`mature-scene-pending-card:${segment.scene_index}:${segment.start}`}
                  type="button"
                  onClick={() => openVideoAtTime(selectedVideoId, segment.start)}
                  className="w-full rounded border border-cyan-900/60 bg-[#101010] px-2 py-2 text-left text-[11px] text-cyan-100 hover:border-cyan-700/80"
                  title="Governed scene slot awaiting Scene Card materialization"
                >
                  <div className="truncate font-medium">
                    Scene {segment.scene_index} / card pending
                  </div>
                  <div className="mt-1 text-[10px] text-slate-500">
                    {formatTime(segment.start)} • {sceneSegmentSourceLabel}
                  </div>
                </button>
              ))}
            </div>
          </aside>

          <main className="min-w-0 overflow-y-auto p-4">
            {selectedCard && (
              <div className="space-y-4">
                {reportDraftMessage && (
                  <div className="rounded border border-cyan-500/20 bg-cyan-950/20 px-3 py-2 text-[11px] text-cyan-100">
                    {reportDraftMessage}
                  </div>
                )}

                <section className="border-b border-slate-800 pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-slate-100">
                        {selectedCard.display_title || selectedCard.title || "Scene Card"}
                      </h3>
                      <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="size-3" />
                          {formatTime(sceneStart)}-{formatTime(sceneEnd)}
                        </span>
                        <span>{sceneBoundaryLabel(selectedCard.scene_boundary_source)}</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setNoteDraft(sceneAccountText);
                          setShowNoteEditor((value) => !value);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:border-amber-500/70 hover:bg-amber-950/20"
                        title="Save a manual correction or note for this scene"
                      >
                        <Edit3 className="size-3" />
                        Correct
                      </button>
                      <button
                        type="button"
                        onClick={() => openPanel("ManualScene", selectedVideoId ? { videoId: selectedVideoId } : {})}
                        className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:border-lime-500/70 hover:bg-lime-950/20"
                        title="Open the manual Scene annotation leaf"
                      >
                        <FileText className="size-3" />
                        Scene leaf
                      </button>
                    </div>
                  </div>
                  {(selectedCard.nlp_scene_summary_sentence ||
                    selectedCard.nlp_scene_summary?.sentence ||
                    proseSections?.summary) && (
                    <>
                    <div
                      className="mt-3 rounded border border-cyan-500/20 bg-cyan-950/10 px-3 py-2"
                      onContextMenu={(event) =>
                        openEvidenceContextMenu(event, {
                          kind: "scene_account",
                          label: "Scene Account",
                          value:
                            proseSections?.summary ||
                            selectedCard.nlp_scene_summary_sentence ||
                            selectedCard.nlp_scene_summary?.sentence ||
                            "",
                          evidenceId: selectedCard.scene_id || selectedCard.title,
                          sourcePanel: "Scene Cards",
                        })
                      }
                    >
                      <div className="text-[11px] font-semibold text-cyan-300">
                        Scene account
                      </div>
                      <p className="text-sm leading-6 text-slate-100">
                        {proseSections?.summary ||
                          selectedCard.nlp_scene_summary_sentence ||
                          selectedCard.nlp_scene_summary?.sentence}
                      </p>
                    </div>
                      <details className="mt-2 rounded border border-slate-800 bg-slate-950/20">
                        <summary className="cursor-pointer list-none px-3 py-2 text-[11px] font-semibold text-slate-300 marker:hidden">
                          Scene attributes
                        </summary>
                        <div className="border-t border-slate-800 p-2">
                      {selectedCard.nlp_scene_summary?.authority && (
                        <div className="mt-1 text-[10px] text-slate-500">
                          {selectedCard.nlp_scene_summary.authority.replaceAll("_", " ")}
                        </div>
                      )}
                      {proseSectionEntries.length > 0 && (
                        <div className="mt-3 grid gap-2 md:grid-cols-2">
                          {proseSectionEntries.map(([key, label, value]) => (
                            <div
                              key={key}
                              className="rounded border border-cyan-900/60 bg-[#0d1417] px-2 py-2"
                              onContextMenu={(event) =>
                                openEvidenceContextMenu(event, {
                                  kind: "scene_account",
                                  label,
                                  value: value || "",
                                  evidenceId: `${selectedCard.scene_id || "scene"}:${key}`,
                                  category: "mise-en-scene prose",
                                  sourcePanel: "Scene Cards",
                                })
                              }
                            >
                              <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-cyan-400/80">
                                {label}
                              </div>
                              <div className="mt-1 text-[12px] leading-5 text-slate-200">
                                {value}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      {proseSections?.evidence_basis && (
                        <div className="mt-2 text-[10px] leading-4 text-slate-500">
                          {proseSections.evidence_basis}
                        </div>
                      )}
                      {miseEnSceneDescription && (
                        <div className="mt-3 grid gap-2 md:grid-cols-2">
                          {[
                            ["Who is speaking?", miseEnSceneDescription.who_is_speaking],
                            ["In what situation?", miseEnSceneDescription.situation],
                            [
                              "What meanings are being constructed?",
                              miseEnSceneDescription.meanings_constructed,
                            ],
                            [
                              "What phenomena occur in the material?",
                              miseEnSceneDescription.phenomena,
                            ],
                          ]
                            .filter(([, value]) => Boolean(value))
                            .map(([label, value]) => (
                              <div
                                key={label}
                                className="rounded border border-cyan-900/60 bg-[#0d1417] px-2 py-2"
                                onContextMenu={(event) =>
                                  openEvidenceContextMenu(event, {
                                    kind: "scene_account",
                                    label: String(label || "Scene evidence"),
                                    value: value || "",
                                    evidenceId: `${selectedCard.scene_id || "scene"}:${String(label || "scene-evidence")}`,
                                    category: "interrogative scene account",
                                    sourcePanel: "Scene Cards",
                                  })
                                }
                              >
                                <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-cyan-400/80">
                                  {label}
                                </div>
                                <div className="mt-1 text-[12px] leading-5 text-slate-200">
                                  {value}
                                </div>
                              </div>
                            ))}
                        </div>
                      )}
                        </div>
                      </details>
                    </>
                  )}
                  {approvedSceneOverlays.length > 0 && (
                    <section className="mt-3 rounded border border-violet-700/50 bg-violet-950/15 px-3 py-2" data-scene-card-approved-overlays="true">
                      <div className="flex items-center justify-between gap-2"><div className="text-[11px] font-semibold text-violet-200">Analyst-approved interpretation overlay</div><span className="text-[9px] uppercase tracking-wide text-violet-400">noncanonical</span></div>
                      <div className="mt-2 space-y-2">{approvedSceneOverlays.map((overlay) => <article key={overlay.projection_id} className="border-t border-violet-900/50 pt-2 first:border-t-0 first:pt-0"><p className="text-sm leading-6 text-slate-100">{overlay.proposed_text}</p><div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500"><span>{overlay.evidence_refs.length} evidence refs · {overlay.lens_refs.join(", ") || "lens provenance unavailable"} · source cohort {overlay.cohort_id}</span><button type="button" onClick={() => viewProjectionTraceback(overlay)} className="text-amber-300 hover:text-white">Open traceback</button></div></article>)}</div>
                    </section>
                  )}
                  <div className="mt-2">
                    <SceneLanguageSFLView
                      analysisId={selectedVideoId}
                      perspective="scene"
                      initialSceneCards={[selectedCard]}
                    />
                  </div>
                  <details
                    className="mt-2 rounded border border-slate-800 bg-slate-950/20"
                    data-vaa1-set-location-recurrence="true"
                  >
                    <summary className="cursor-pointer list-none px-3 py-2 text-[11px] font-semibold text-cyan-300 marker:hidden">
                      Set / location recurrence · {setLocationEvidence.clusters.length} in this scene · {Array.isArray(setLocationEvidence.artifact?.clusters) ? setLocationEvidence.artifact.clusters.length : 0} measured total · {setLocationEvidence.proposals.length} Source Media proposals · {setLocationEvidence.sceneProposals.length} scene proposals
                    </summary>
                    <div className="space-y-3 border-t border-slate-800 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="max-w-2xl text-[10px] leading-4 text-slate-400">
                          Wide-frame colour, layout and edge recurrence is measured evidence—not a geographic identity. Metadata proposals remain separately attributed until governed.
                        </p>
                        <button
                          type="button"
                          onClick={runSetLocationMeasurement}
                          disabled={measuringSets}
                          className="rounded border border-cyan-800 px-2 py-1 text-[10px] text-cyan-100 hover:bg-cyan-950/30 disabled:opacity-50"
                        >
                          {measuringSets ? "Measuring…" : "Measure recurrence"}
                        </button>
                      </div>
                      {setLocationEvidence.proposals.length > 0 && (
                        <div>
                          <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">Source Media proposals</div>
                          <div className="flex flex-wrap gap-1.5">
                            {setLocationEvidence.proposals.map(([level, value]: any) => (
                              <button
                                key={`${level}:${value}`}
                                type="button"
                                onClick={() => openPanel("SourceMediaMetadata", { videoId: selectedVideoId })}
                                className="rounded border border-amber-900/60 bg-amber-950/10 px-2 py-1 text-[10px] text-amber-100"
                                title="Proposed location; inspect authority in Source Media"
                              >
                                {level}: {String(value)}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      {setLocationEvidence.sceneProposals.length > 0 && (
                        <div data-vaa1-scene-location-proposals="true">
                          <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">Scene evidence proposals</div>
                          <div className="flex flex-wrap gap-1.5">
                            {setLocationEvidence.sceneProposals.map(([level, value]: any) => (
                              <button
                                key={`${level}:${value}`}
                                type="button"
                                onClick={() => navigateToTime(sceneStart)}
                                className="rounded border border-violet-900/60 bg-violet-950/10 px-2 py-1 text-[10px] text-violet-100"
                                title="Scene-scoped location evidence; not Source Media metadata"
                              >
                                {level}: {String(value)}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      {setLocationEvidence.clusters.length > 0 ? (
                        <div className="grid gap-2 md:grid-cols-2">
                          {setLocationEvidence.clusters.map((cluster: any) => {
                            const representative = cluster.representative || {};
                            const boundary = cluster.boundary_sample || {};
                            return (
                              <div key={cluster.cluster_id} className="rounded border border-cyan-900/60 bg-[#0d1417] p-2 text-[10px]">
                                <div className="mb-2 grid grid-cols-2 gap-1.5">
                                  {[representative, boundary].map((sample: any, sampleIndex: number) => (
                                    <button
                                      key={`${cluster.cluster_id}:${sampleIndex}`}
                                      type="button"
                                      onClick={() => navigateToTime(Number(sample.timestamp || sceneStart))}
                                      className="overflow-hidden rounded border border-slate-700 bg-black text-left"
                                      title={sampleIndex === 0 ? "Representative source frame" : "Problematic boundary source frame"}
                                    >
                                      {sample.sample_id ? (
                                        <img
                                          src={apiService.setLocationThumbnailUrl(selectedVideoId, sample.sample_id)}
                                          alt={`${sampleIndex === 0 ? "Representative" : "Boundary"} frame for ${cluster.cluster_id}`}
                                          className="aspect-video w-full object-cover"
                                          loading="lazy"
                                        />
                                      ) : null}
                                      <span className="block px-1.5 py-1 text-[9px] text-slate-300">{sampleIndex === 0 ? "Representative" : "Boundary"}</span>
                                    </button>
                                  ))}
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-cyan-200">{cluster.confirmedLabel || cluster.semantic_label || cluster.cluster_id}</span>
                                  <span className="text-slate-500">{cluster.sample_count} samples</span>
                                </div>
                                <div className="mt-1 text-slate-400">Cohesion {Number(cluster.cohesion || 0).toFixed(3)} · {cluster.confirmedLabel ? "Confirmed · mature" : "candidate"}</div>
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  <button type="button" onClick={() => navigateToTime(Number(representative.timestamp || sceneStart))} className="rounded border border-slate-700 px-2 py-1 text-slate-200">Representative {formatPreciseSourceTime(Number(representative.timestamp || 0))}</button>
                                  <button type="button" onClick={() => navigateToTime(Number(boundary.timestamp || sceneStart))} className="rounded border border-slate-700 px-2 py-1 text-slate-200">Boundary {formatPreciseSourceTime(Number(boundary.timestamp || 0))}</button>
                                  {!cluster.confirmedLabel && <button type="button" onClick={() => confirmSetLocationCluster(cluster)} className="rounded border border-emerald-800 bg-emerald-950/20 px-2 py-1 text-emerald-100">Confirm set / location</button>}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="rounded border border-slate-800 p-2 text-[10px] text-slate-500">No measured recurring environment overlaps this Scene Card yet.</div>
                      )}
                    </div>
                  </details>
                  {showNoteEditor && (
                    <div className="mt-3 border border-slate-800 bg-[#111] p-3">
                      <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                        Scene Account Correction
                      </label>
                      <textarea
                        value={noteDraft}
                        onChange={(event) => setNoteDraft(event.target.value)}
                        className="min-h-20 w-full resize-y rounded border border-slate-800 bg-[#0b0b0b] px-2 py-2 text-[12px] leading-5 text-slate-100 outline-none focus:border-amber-500/70"
                      />
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={saveSceneNote}
                          disabled={savingNote || !noteDraft.trim()}
                          className="inline-flex items-center gap-1 rounded border border-amber-700/70 px-2 py-1 text-[11px] text-amber-100 hover:bg-amber-950/30 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Save className="size-3" />
                          {savingNote ? "Saving..." : "Save Scene Account"}
                        </button>
                        {saveMessage && (
                          <span className="text-[11px] text-slate-400">{saveMessage}</span>
                        )}
                      </div>
                    </div>
                  )}
                </section>

                <details className="rounded border border-slate-800 bg-slate-950/20">
                  <summary className="cursor-pointer list-none px-3 py-2 text-[11px] font-semibold text-cyan-300 marker:hidden">
                    Said in scene · {matureSpeech.length}
                  </summary>
                  <div className="space-y-2 border-t border-slate-800 p-2">
                    {matureSpeech.slice(0, 80).map((utterance, index) => {
                      const start =
                        typeof utterance.navigation_time_seconds === "number"
                          ? utterance.navigation_time_seconds
                          : secondsFromMs(utterance.time_interval?.start_ms);
                      return (
                        <button
                          key={utterance.evidence_id || index}
                          type="button"
                          onContextMenu={(event) =>
                            openEvidenceContextMenu(event, {
                              kind: "utterance",
                              label: utterance.text || "Scene utterance",
                              value: utterance.text || "",
                              evidenceId: utterance.evidence_id || `utterance:${index}`,
                              category: "transcript",
                              sourcePanel: "Transcript",
                              timeSeconds: start,
                            })
                          }
                          onClick={() => {
                            navigateToTime(start);
                            openPanel("Transcript", selectedVideoId ? { videoId: selectedVideoId } : {});
                          }}
                          className="w-full border-l border-cyan-700/80 bg-[#111] px-3 py-2 text-left hover:border-cyan-500 hover:bg-cyan-950/10"
                          title="Jump to this utterance"
                        >
                          <div className="mb-1 flex items-center justify-between gap-3 text-[10px] text-slate-500">
                            <span>{utterance.speaker || "Speaker"}</span>
                            <span>{formatTime(start)}</span>
                          </div>
                          <div className="text-[12px] leading-5 text-slate-100">
                            {utterance.text || ""}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </details>

                {matureMeaningPlot && (
                  <details className="rounded border border-slate-800 bg-slate-950/20">
                    <summary className="cursor-pointer list-none px-3 py-2 text-[11px] font-semibold text-violet-300 marker:hidden">
                      Meaning / plot
                    </summary>
                    <div className="border-t border-slate-800 p-3">
                    <p className="text-[12px] leading-5 text-slate-300">
                      {matureMeaningPlot.summary || "No plot / meaning candidates surfaced for this scene yet."}
                    </p>
                    <div className="mt-2 grid gap-2 md:grid-cols-2">
                      {(matureMeaningPlot.instructions || [])
                        .slice(0, 6)
                        .map((item, index) => {
                          const start =
                            typeof item.navigation?.time_seconds === "number"
                              ? item.navigation.time_seconds
                              : secondsFromMs(item.time_interval?.start_ms);
                          return (
                            <button
                              key={item.instruction_id || item.event_id || index}
                              type="button"
                              onContextMenu={(event) =>
                                openEvidenceContextMenu(event, {
                                  kind: "meaning_plot",
                                  label: item.label || "meaning candidate",
                                  value: item.label || "",
                                  evidenceId: item.instruction_id || item.event_id || `meaning:${index}`,
                                  category: item.target_label_family || "meaning / plot",
                                  sourcePanel: "MeaningPlot",
                                  timeSeconds: start,
                                })
                              }
                              onClick={() => navigateToMeaningPlot(item)}
                              className="border border-violet-900/60 bg-violet-950/10 px-2 py-2 text-left hover:border-violet-500/70 hover:bg-violet-950/20"
                              title="Open this meaning / plot candidate"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="min-w-0 truncate text-[12px] text-violet-100">
                                  {item.label || "meaning candidate"}
                                </span>
                                <span className="shrink-0 text-[10px] text-slate-500">
                                  {formatTime(start)}
                                </span>
                              </div>
                              <div className="mt-1 flex flex-wrap gap-1">
                                {(item.lens_terms || []).slice(0, 4).map((term) => (
                                  <span
                                    key={`${item.instruction_id || index}:${term}`}
                                    className="rounded border border-violet-800/60 px-1.5 py-0.5 text-[10px] text-violet-100/80"
                                  >
                                    {term}
                                  </span>
                                ))}
                                {item.status && (
                                  <span className="rounded border border-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                                    {item.status}
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                    </div>
                    </div>
                  </details>
                )}

                {sceneInterpretiveReadings.length > 0 && (
                  <details
                    className="rounded border border-slate-800 bg-slate-950/20"
                    data-vaa1-scene-card-interpretive-readings="true"
                  >
                    <summary className="cursor-pointer list-none px-3 py-2 text-[11px] font-semibold text-slate-300 marker:hidden">
                      Interpretive readings · {sceneInterpretiveReadings.length}
                    </summary>
                    <div className="border-t border-slate-800 p-2">
                    <p className="text-[12px] leading-5 text-slate-400">
                      Lens and character-path readings available for this scene. Open them in Meaning / Plot to review source anchors.
                    </p>
                    <div className="mt-2 grid gap-2 md:grid-cols-2">
                      {sceneInterpretiveReadings.map((reading, index) => {
                        const start = readingStartSeconds(reading);
                        const label =
                          reading.lens_label ||
                          reading.reading_type?.replaceAll("_", " ") ||
                          reading.narrative_agent?.current_label ||
                          "Interpretive reading";
                        return (
                          <button
                            key={reading.reading_id || `scene-reading:${index}:${start}`}
                            type="button"
                            onClick={() => navigateToInterpretiveReading(reading)}
                            className="border border-cyan-900/60 bg-cyan-950/10 px-2 py-2 text-left hover:border-cyan-500/70 hover:bg-cyan-950/20"
                            title={`Open source-linked reading. ${readingEvidenceSummary(reading)}`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="min-w-0 truncate text-[12px] text-cyan-100">
                                {label}
                              </span>
                              <span className="shrink-0 text-[10px] text-slate-500">
                                {formatTime(start)}
                              </span>
                            </div>
                            <div className="mt-1 line-clamp-2 text-[10px] leading-4 text-slate-300">
                              {reading.claim_prose || reading.claim_label || "Reading prose pending."}
                            </div>
                            <div className="mt-1 flex flex-wrap gap-1">
                              {reading.narrative_agent?.current_label && (
                                <span className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300">
                                  {reading.narrative_agent.current_label}
                                </span>
                              )}
                              {reading.maturity_state && (
                                <span className="rounded border border-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                                  {readingMaturityLabel(reading)}
                                </span>
                              )}
                              <span className="rounded border border-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                                {readingEvidenceSummary(reading)}
                              </span>
                            </div>
                            {reading.maturity_gate?.reason && (
                              <div className="mt-1 line-clamp-1 text-[9px] text-slate-500">
                                {reading.maturity_gate.reason}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    </div>
                  </details>
                )}

                {metadataSummary?.summary && (
                  <details className="rounded border border-slate-800 bg-slate-950/20">
                    <summary className="cursor-pointer list-none px-3 py-2 text-[11px] font-semibold text-slate-300 marker:hidden">
                      Source extraction metadata
                    </summary>
                    <div className="border-t border-slate-800 p-3">
                    <p className="text-[12px] leading-5 text-slate-300">{metadataSummary.summary}</p>
                    </div>
                  </details>
                )}

                <details className="rounded border border-slate-800 bg-slate-950/20">
                  <summary className="cursor-pointer list-none px-3 py-2 text-[11px] font-semibold text-slate-300 marker:hidden">
                    Ontology facets
                  </summary>
                  <div className="grid gap-3 border-t border-slate-800 p-2 md:grid-cols-2 xl:grid-cols-3">
                    {FACET_ORDER.map((facet) => {
                      const values = selectedCard.tags?.[facet] || [];
                      if (!values.length) return null;
                      return (
                        <div key={facet} className="border-t border-slate-800 pt-2">
                          <div className="mb-1 text-[11px] text-slate-500">{titleCaseFacet(facet)}</div>
                          <div className="flex flex-wrap gap-1.5">
                            {values.slice(0, 18).map((value) => (
                              <span
                                key={value}
                                onContextMenu={(event) =>
                                  openEvidenceContextMenu(event, {
                                    kind: "facet",
                                    label: value,
                                    value,
                                    evidenceId: `${selectedCard.scene_id || "scene"}:${facet}:${value}`,
                                    category: titleCaseFacet(facet),
                                    sourcePanel: "Scene Cards",
                                  })
                                }
                                className="rounded border border-slate-800 bg-[#151515] px-2 py-1 text-[11px] text-slate-200"
                              >
                                {value}
                              </span>
                            ))}
                            {values.length > 18 && (
                              <span className="px-1 py-1 text-[11px] text-slate-500">
                                +{values.length - 18}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </details>

                <details className="rounded border border-slate-800 bg-slate-950/20">
                  <summary className="cursor-pointer list-none px-3 py-2 text-[11px] font-semibold text-slate-300 marker:hidden">
                    Evidence items · {visibleItems.length}
                  </summary>
                  <div className="grid gap-2 border-t border-slate-800 p-2 md:grid-cols-2">
                    {visibleItems.slice(0, 80).map((item, index) => (
                      <button
                        key={item.item_id ? `${item.item_id}-${index}` : `${item.category}-${item.label}-${index}`}
                        type="button"
                        onContextMenu={(event) =>
                          openEvidenceContextMenu(event, {
                            kind: "evidence_item",
                            label: item.label || "Unnamed evidence",
                            value: item.label || "",
                            evidenceId: item.item_id || `${item.category}-${item.label}-${index}`,
                            category: item.category,
                            sourcePanel: item.navigation?.panel || "Scene Cards",
                            timeSeconds:
                              typeof item.navigation?.time_seconds === "number"
                                ? item.navigation.time_seconds
                                : sceneStart,
                          })
                        }
                        onClick={() => navigateToEvidence(item)}
                        className="flex items-start justify-between gap-2 border border-slate-800 bg-[#111] px-2 py-2 text-left hover:border-cyan-500/70 hover:bg-cyan-950/10"
                        title="Open the source evidence"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-[12px] text-slate-200">
                            {item.symbol ? `${item.symbol} ` : ""}
                            {item.label || "Unnamed evidence"}
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-500">
                            {item.category || "uncategorized"} • {item.likelihood || item.status || "system"}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </details>
              </div>
            )}
          </main>
        </div>
      )}
      {evidenceMenu && (
        <div
          className="fixed z-[1000] w-64 rounded border border-slate-700 bg-[#101418] p-1.5 shadow-2xl shadow-black/60"
          style={{ left: evidenceMenu.x, top: evidenceMenu.y }}
          onClick={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.preventDefault()}
        >
          <div className="border-b border-slate-800 px-2 py-1.5">
            <div className="truncate text-[11px] font-semibold text-slate-100">
              {evidenceMenu.payload.label}
            </div>
            <div className="mt-0.5 truncate text-[10px] text-slate-500">
              {evidenceMenu.payload.category || evidenceMenu.payload.kind} •{" "}
              {formatTime(evidenceMenu.payload.timeSeconds ?? sceneStart)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              const payload = evidenceMenu.payload;
              setEvidenceMenu(null);
              void promoteEvidenceToMetadata(payload);
            }}
            className="mt-1 flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[12px] text-slate-200 hover:bg-cyan-950/30 hover:text-cyan-100"
          >
            <Database className="size-3.5" />
            Promote to metadata
          </button>
          <button
            type="button"
            onClick={() => {
              const payload = evidenceMenu.payload;
              setEvidenceMenu(null);
              void linkEvidenceToEntity(payload);
            }}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[12px] text-slate-200 hover:bg-lime-950/30 hover:text-lime-100"
          >
            <Link2 className="size-3.5" />
            Link to existing entity
          </button>
          <button
            type="button"
            onClick={() => {
              const payload = evidenceMenu.payload;
              setEvidenceMenu(null);
              void confirmEvidenceAsManual(payload);
            }}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[12px] text-slate-200 hover:bg-amber-950/30 hover:text-amber-100"
          >
            <CheckCircle2 className="size-3.5" />
            Confirm as manual evidence
          </button>
          <button
            type="button"
            onClick={() => {
              const payload = evidenceMenu.payload;
              setEvidenceMenu(null);
              void captureVoiceNotePlaceholder(payload);
            }}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[12px] text-slate-200 hover:bg-violet-950/30 hover:text-violet-100"
          >
            <Mic className="size-3.5" />
            Voice note / spoken command
          </button>
          <button
            type="button"
            onClick={() => {
              const payload = evidenceMenu.payload;
              setEvidenceMenu(null);
              viewEvidenceTraceback(payload);
            }}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[12px] text-slate-200 hover:bg-slate-800"
          >
            <FileText className="size-3.5" />
            View traceback
          </button>
        </div>
      )}
    </div>
  );
}
