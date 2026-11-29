"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { ContentItem, GoldenLayout, JsonValue, LayoutConfig } from "golden-layout";
import { ReactComponentWrapper } from "@/lib/golden-layout-lib/ReactComponentWrapper";
import "golden-layout/dist/css/goldenlayout-base.css";
import "golden-layout/dist/css/themes/goldenlayout-dark-theme.css";

// Import your panel components here
import ProjectPanel from "./panels/ProjectPanel";
import VideoPanel from "./panels/VideoPanel";
import CvatPluginPanel from "./panels/CvatPluginPanel";
import VideoComparePanel from "./panels/VideoComparePanel";
import ToolsPanel from "./panels/ToolsPanel";
import SpeechToTextPanel from "./panels/SpeechToTextPanel";
import OBJDetectionPanel from "./panels/OBJDetectionPanel";
import OCRPanel from "./panels/OCRPanel";
import ExpressionPanel from "./panels/ExpressionPanel";
import DownloadPanel from "./panels/DownloadPanel";
import AnalysisReportPanel from "./panels/AnalysisReportPanel";
import POSAnalyzePanel from "./panels/POSAnalyzePanel";
import POSMatrixPanel from "./panels/POSMatrixPanel";
import QuantitativeAnalysisPanel from "./panels/QuantitativeAnalysisPanel";
import QuantMatrixPanel from "./panels/QuantMatrixPanel";
import SourceMediaMetadataPanel from "./panels/SourceMediaMetadataPanel";
import WebSourcesPanel from "./panels/WebSourcesPanel";
import TimeBankPanel from "./panels/TimeBankPanel";
import MeaningPlotPanel from "./panels/MeaningPlotPanel";
import SceneCardPanel from "./panels/SceneCardPanel";
import SearchPanel from "./panels/SearchPanel";
import MasterSchemaPanel from "./panels/MasterSchemaPanel";
import DataMaturationPanel from "./panels/DataMaturationPanel";
import StatsKitPanel from "./panels/StatsKitPanel";
import AdminObservabilityPanel from "./panels/AdminObservabilityPanel";
import AdminAccessPanel from "./panels/AdminAccessPanel";
import ForensicEvidenceBoardPanel from "./panels/ForensicEvidenceBoardPanel";
import TracebackDrawerPanel from "./panels/TracebackDrawerPanel";
import AudioPanel from "./panels/AudioPanel";
import { MenuBar } from "./MenuBar";
import { eventBus } from "@/lib/golden-layout-lib/eventBus";
import { startSourceClockSession, refreshSourceClock } from "@/lib/source-clock-events";
import type { SourceClockTimeEvent } from "@/lib/source-clock-events";
import { apiService } from "@/lib/api-service";
import { installIdlePrecompute } from "@/lib/idle-precompute";
import SourceClockBrowser from "./SourceClockBrowser";
import PanelSourceClockConcordance from "./PanelSourceClockConcordance";
import type { SourceClockContext } from "@/lib/source-clock";
import { useUniversalPanelDisclosures } from "./useUniversalPanelDisclosures";
import { activeProjectScopeId, type ProjectScopeViolation } from "@/lib/active-project-scope";
import { VideoService } from "@/lib/video-service";
import { getBrowserStorageItem, setBrowserStorageItem } from "@/lib/browser-storage";
import { RefreshCw, Save } from "lucide-react";

// --- Context Setup ---
type LayoutHostContextType = {
  openPanel: (panelType: string, panelProps?: JsonValue) => void;
};

const LayoutHostContext = createContext<LayoutHostContextType | undefined>(
  undefined,
);

const SAVED_LAYOUT_STORAGE_KEY = "vaa1.workspace.layout";
const SAVED_LAYOUT_VERSION = "2026-10-05-video-center-v1";
const projectLayoutStorageKey = () =>
  `${SAVED_LAYOUT_STORAGE_KEY}.${encodeURIComponent(activeProjectScopeId() || "catalogue")}`;
const projectLayoutVersionStorageKey = () => `${projectLayoutStorageKey()}.version`;

const RIGHT_STACK_ANCHOR_TYPES = [
  "AnalysisReport",
  "TracebackDrawer",
  "AdminObservability",
  "AdminAccess",
  "ForensicEvidenceBoard",
  "StatsKit",
  "MasterSchema",
  "DataMaturation",
  "ManualScene",
  "ManualAction",
  "ManualIdentification",
  "ManualAudio",
  "ManualGenre",
  "Expressions",
  "OCR",
  "OBJDetection",
  "Audio",
  "SourceMediaMetadata",
  "WebSources",
  "TimeBank",
  "MeaningNetwork",
  "MeaningPlot",
  "Search",
  "SceneCards",
  "Transcript",
  "POS",
  "Quant",
];

const MANUAL_LEAF_PANEL_CONFIGS = [
  { componentType: "ManualAction", category: "Action", title: "Action" },
  { componentType: "ManualAudio", category: "Audio", title: "Audio Leaf" },
  {
    componentType: "ManualCinematicCues",
    category: "Cinematic Cues",
    title: "Cinematic Cues",
  },
  {
    componentType: "ManualExpressions",
    category: "Expressions",
    title: "Expressions Leaf",
  },
  { componentType: "ManualGenre", category: "Genre", title: "Genre" },
  {
    componentType: "ManualIdentification",
    category: "Identification",
    title: "Narrative Agent",
  },
  {
    componentType: "ManualInteraction",
    category: "Interaction",
    title: "Interaction",
  },
  { componentType: "ManualMetadata", category: "Metadata", title: "Metadata" },
  { componentType: "ManualMovement", category: "Movement", title: "Movement" },
  { componentType: "ManualNotes", category: "Notes", title: "Notes" },
  { componentType: "ManualOBJ", category: "OBJ", title: "OBJ Leaf" },
  { componentType: "ManualOCR", category: "OCR", title: "OCR Leaf" },
  { componentType: "ManualRole", category: "Role", title: "Role" },
  { componentType: "ManualScene", category: "Scene", title: "Scene" },
  {
    componentType: "ManualTranscription",
    category: "Transcription",
    title: "Transcription Leaf",
  },
];

function manualCategoryDisplayLabel(category: string): string {
  return category === "Identification" ? "Narrative Agent" : category;
}

function GlobalPanelNavigation({ componentName }: { componentName: string }) {
  const [analysisId, setAnalysisId] = useState(
    () => eventBus.getLast<string>("videoIdChanged") || "",
  );
  const [busy, setBusy] = useState<"save" | "refresh" | null>(null);
  const [indication, setIndication] = useState("");
  const indicationTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const handleAnalysis = (id: string) => setAnalysisId(id);
    eventBus.on("videoIdChanged", handleAnalysis);
    eventBus.on("activeAnalysisContext", handleAnalysis);
    if (!analysisId) eventBus.emit("activeAnalysisContextRequest", null);
    return () => {
      eventBus.off("videoIdChanged", handleAnalysis);
      eventBus.off("activeAnalysisContext", handleAnalysis);
      if (indicationTimerRef.current !== null) window.clearTimeout(indicationTimerRef.current);
    };
  }, []);

  const showIndication = (message: string) => {
    setIndication(message);
    if (indicationTimerRef.current !== null) window.clearTimeout(indicationTimerRef.current);
    indicationTimerRef.current = window.setTimeout(() => setIndication(""), 2400);
  };

  const checkpointWorkspace = () =>
    new Promise<void>((resolve, reject) => {
      eventBus.emit("workspaceCheckpointRequested", {
        requestId: `panel-save:${componentName}:${Date.now()}`,
        acknowledge: resolve,
        reject,
      });
    });

  const savePanel = async () => {
    if (busy) return;
    setBusy("save");
    try {
      eventBus.emit("panelSaveRequested", { analysisId, componentName });
      await checkpointWorkspace();
      if (analysisId) await apiService.getAnnotationCorrections(analysisId);
      showIndication("Saved");
    } catch (error) {
      console.error("Panel checkpoint failed:", error);
      showIndication("Save unavailable");
    } finally {
      setBusy(null);
    }
  };

  const refreshPanel = async () => {
    if (busy) return;
    setBusy("refresh");
    try {
      let targetAnalysisId =
        analysisId ||
        eventBus.getLast<string>("videoIdChanged") ||
        eventBus.getLast<string>("activeAnalysisContext") ||
        "";
      if (!targetAnalysisId) {
        eventBus.emit("activeAnalysisContextRequest", null);
        targetAnalysisId = eventBus.getLast<string>("activeAnalysisContext") || "";
      }
      if (targetAnalysisId && targetAnalysisId !== analysisId) {
        setAnalysisId(targetAnalysisId);
      }
      let canonicalCorrections = null;
      if (targetAnalysisId) {
        const refreshed = await VideoService.refreshAnalysis(targetAnalysisId);
        canonicalCorrections =
          refreshed.annotationCorrections ||
          (await apiService.getAnnotationCorrections(targetAnalysisId));
        eventBus.emit("analysisCorrectionsChanged", {
          analysisId: targetAnalysisId,
          corrections: canonicalCorrections,
          annotationCorrections: canonicalCorrections,
          refreshSource: "global-panel-navigation",
        });
      }
      eventBus.emit("panelRefreshRequested", {
        analysisId: targetAnalysisId,
        componentName,
        annotationCorrections: canonicalCorrections,
      });
      showIndication("Updated");
    } catch (error) {
      console.error("Panel refresh failed:", error);
      showIndication("Refresh unavailable");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      data-vaa1-global-panel-navigation="true"
      className="flex h-6 shrink-0 items-center justify-end gap-1 border-b border-white/[0.06] bg-[#111] px-1.5"
    >
      <span aria-live="polite" className="mr-1 min-w-0 truncate text-[9px] text-emerald-300/80">
        {indication || (!analysisId ? "Analysis binding unavailable" : "")}
      </span>
      <button
        type="button"
        aria-label="Save panel"
        title="Save panel checkpoint"
        disabled={busy !== null}
        onClick={() => void savePanel()}
        className="inline-flex h-4 items-center gap-1 rounded border border-white/10 px-1.5 text-[9px] text-slate-300 hover:border-white/20 hover:bg-white/5 disabled:opacity-50"
      >
        <Save className="size-2.5" />
        {busy === "save" ? "Saving…" : "Save"}
      </button>
      <button
        type="button"
        aria-label="Refresh panel"
        title="Refresh mature panel data"
        disabled={busy !== null}
        onClick={() => void refreshPanel()}
        className="inline-flex h-4 items-center gap-1 rounded border border-white/10 px-1.5 text-[9px] text-slate-300 hover:border-white/20 hover:bg-white/5 disabled:opacity-50"
      >
        <RefreshCw className={`size-2.5 ${busy === "refresh" ? "animate-spin" : ""}`} />
        {busy === "refresh" ? "Refreshing…" : "Refresh"}
      </button>
    </div>
  );
}

function normalizeLegacyPanelTitle(title: unknown): unknown {
  if (title === "Identification" || title === "Identification Leaf") {
    return "Narrative Agent";
  }
  if (title === "Manual Identification") {
    return "Manual Narrative Agent";
  }
  return title;
}

function normalizeLegacyLayoutLabels(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeLegacyLayoutLabels(item));
  }
  if (!value || typeof value !== "object") {
    return value;
  }

  const record = value as Record<string, unknown>;
  const next: Record<string, unknown> = {};
  for (const [key, childValue] of Object.entries(record)) {
    next[key] = normalizeLegacyLayoutLabels(childValue);
  }

  if (next.componentType === "ManualIdentification") {
    next.title = "Narrative Agent";
    const componentState = next.componentState;
    if (componentState && typeof componentState === "object") {
      next.componentState = {
        ...(componentState as Record<string, unknown>),
        panelTitle: "Narrative Agent",
        panelDescription:
          "Manual Narrative Agent annotations live here as a dedicated leaf, while also remaining visible in the Master Schema.",
      };
    }
  } else if ("title" in next) {
    next.title = normalizeLegacyPanelTitle(next.title);
  }

  if ("panelTitle" in next) {
    next.panelTitle = normalizeLegacyPanelTitle(next.panelTitle);
  }
  if (
    typeof next.panelDescription === "string" &&
    next.panelDescription.includes("Manual Identification annotations")
  ) {
    next.panelDescription =
      "Manual Narrative Agent annotations live here as a dedicated leaf, while also remaining visible in the Master Schema.";
  }

  return next;
}

function layoutContainsComponent(value: unknown, componentType: string): boolean {
  if (Array.isArray(value)) {
    return value.some((item) => layoutContainsComponent(item, componentType));
  }
  if (!value || typeof value !== "object") {
    return false;
  }

  const record = value as Record<string, unknown>;
  if (record.componentType === componentType) {
    return true;
  }

  return Object.values(record).some((childValue) =>
    layoutContainsComponent(childValue, componentType),
  );
}

const buildDefaultLayoutConfig = (): import("golden-layout").LayoutConfig => ({
  settings: {
    showMaximiseIcon: false,
    showPopoutIcon: false,
  },
  root: {
    type: "row",
    content: [
      {
        type: "stack",
        width: 16,
        content: [
          {
            type: "component",
            componentType: "ProjectPanel",
            title: "Project",
          },
          {
            type: "component",
            componentType: "DownloadPanel",
            title: "Downloads",
          },
        ],
      },
      {
        type: "component",
        width: 56,
        componentType: "VideoPanel",
        title: "Video",
      },
      {
        type: "stack",
        id: "rightStack",
        width: 28,
        content: [
          {
            type: "component",
            componentType: "ToolsPanel",
            title: "Tools",
          },
          {
            type: "component",
            componentType: "Transcript",
            title: "Transcript",
          },
          {
            type: "component",
            componentType: "OBJDetection",
            title: "Objects",
          },
          {
            type: "component",
            componentType: "OCR",
            title: "OCR",
          },
          {
            type: "component",
            componentType: "Expressions",
            title: "Expressions",
          },
          {
            type: "component",
            componentType: "MasterSchema",
            title: "Master Schema",
          },
          {
            type: "component",
            componentType: "SceneCards",
            title: "Scene Cards",
          },
          {
            type: "component",
            componentType: "POS",
            title: "POS",
          },
          {
            type: "component",
            componentType: "Quant",
            title: "Quant",
          },
        ],
      },
    ],
  },
});

const buildAnnotationWorkspaceLayout = (): import("golden-layout").LayoutConfig => ({
  settings: {
    showMaximiseIcon: false,
    showPopoutIcon: false,
  },
  root: {
    type: "row",
    content: [
      {
        type: "stack",
        width: 10,
        content: [
          {
            type: "component",
            componentType: "ProjectPanel",
            title: "Project",
          },
          {
            type: "component",
            componentType: "DownloadPanel",
            title: "Downloads",
          },
        ],
      },
      {
        type: "column",
        width: 62,
        content: [
          {
            type: "row",
            content: [
              {
                type: "component",
                componentType: "VideoPanel",
                title: "Video",
                width: 50,
              },
              {
                type: "component",
                componentType: "ToolsPanel",
                title: "Tools",
                width: 50,
              },
            ],
          },
        ],
      },
      {
        type: "stack",
        id: "annotationRightStack",
        width: 28,
        content: [
          {
            type: "component",
            componentType: "OBJDetection",
            title: "Objects",
          },
          {
            type: "component",
            componentType: "OCR",
            title: "OCR",
          },
          {
            type: "component",
            componentType: "Expressions",
            title: "Expressions",
          },
          {
            type: "component",
            componentType: "MasterSchema",
            title: "Master Schema",
          },
          {
            type: "component",
            componentType: "SourceMediaMetadata",
            title: "Source Media",
          },
          {
            type: "component",
            componentType: "TimeBank",
            title: "Time Bank",
          },
          {
            type: "component",
            componentType: "SceneCards",
            title: "Scene Cards",
          },
          {
            type: "component",
            componentType: "Transcript",
            title: "Transcript",
          },
          {
            type: "component",
            componentType: "Audio",
            title: "Audio",
          },
        ],
      },
    ],
  },
});

export function useLayoutHost() {
  const ctx = useContext(LayoutHostContext);
  if (!ctx)
    throw new Error("useLayoutHost must be used within LayoutHostProvider");
  return ctx;
}
// --- End Context Setup ---

export default function LayoutHost({
  children,
}: {
  children?: React.ReactNode;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [clockUnavailable, setClockUnavailable] = useState(false);
  const [projectScopeIncident, setProjectScopeIncident] = useState<ProjectScopeViolation | null>(null);
  useEffect(() => {
    const violated = (payload: ProjectScopeViolation) => setProjectScopeIncident(payload);
    const violatedFromDom = (event: Event) => {
      const detail = (event as CustomEvent<ProjectScopeViolation>).detail;
      if (detail) setProjectScopeIncident(detail);
    };
    const validSelection = (analysisId: string) => {
      if (analysisId) setProjectScopeIncident(null);
    };
    eventBus.on<ProjectScopeViolation>("projectScopeViolation", violated);
    eventBus.on<string>("videoIdChanged", validSelection);
    window.addEventListener("vaa1-project-scope-violation", violatedFromDom);
    return () => {
      eventBus.off<ProjectScopeViolation>("projectScopeViolation", violated);
      eventBus.off<string>("videoIdChanged", validSelection);
      window.removeEventListener("vaa1-project-scope-violation", violatedFromDom);
    };
  }, []);
  useEffect(() => {
    const unavailable = () => setClockUnavailable(true);
    const available = (context: unknown) => { if (context) setClockUnavailable(false); };
    eventBus.on("sourceClockNavigationUnavailable", unavailable);
    eventBus.on("sourceClockContextChanged", available);
    return () => {
      eventBus.off("sourceClockNavigationUnavailable", unavailable);
      eventBus.off("sourceClockContextChanged", available);
    };
  }, []);
  const layoutRef = useRef<GoldenLayout | null>(null);
  const [fallbackContextMenu, setFallbackContextMenu] = useState<{
    x: number;
    y: number;
    label: string;
    content: string;
    attachmentRef: string;
    attachmentKind: "evidence" | "selection" | "time_range";
    analysisId?: string;
    startSeconds?: number;
    endSeconds?: number;
    sourceRevision?: string;
    sourcePanel?: string;
    evidenceAuthority?: string;
    claimId?: string;
    claimType?: string;
    tracebackRecordIds?: string[];
  } | null>(null);
  useEffect(() => installIdlePrecompute(), []);
  useEffect(() => startSourceClockSession(id => apiService.getSourceClockContext(id)), []);
  useEffect(() => {
    if (!fallbackContextMenu) return;
    const close = () => setFallbackContextMenu(null);
    window.addEventListener("pointerdown", close);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("blur", close);
    };
  }, [fallbackContextMenu]);
  const PANEL_TITLES: Record<string, string> = {
    AnalysisReport: "Analysis Report",
    Audio: "Audio",
    CvatPluginPanel: "CVAT plugin",
    Transcript: "Transcript",
    ToolsPanel: "Tools",
    OBJDetection: "Objects",
    OCR: "OCR",
    Expressions: "Expressions",
    POS: "POS",
    Quant: "Quant",
    VideoCompare: "Video compare",
    POSMatrix: "POS matrix",
    QuantMatrix: "Quant matrix",
    SourceMediaMetadata: "Source Media",
    WebSources: "Web Sources",
    TimeBank: "Time Bank",
    MeaningNetwork: "Meaning Network",
    MeaningPlot: "Meaning / Plot",
    Search: "Search",
    SceneCards: "Scene Cards",
    MasterSchema: "Master Schema",
    DataMaturation: "Maturation",
    StatsKit: "StatsKit",
    AdminObservability: "Admin / Observability",
    AdminAccess: "Admin / Access",
    ForensicEvidenceBoard: "Forensic Evidence Board",
    TracebackDrawer: "Traceback",
    ...Object.fromEntries(
      MANUAL_LEAF_PANEL_CONFIGS.map((item) => [item.componentType, item.title]),
    ),
  };

  const getLayoutItems = (item: ContentItem | undefined): ContentItem[] => {
    if (!item) {
      return [];
    }

    return [item, ...item.contentItems.flatMap((child) => getLayoutItems(child))];
  };

  const activateExistingPanel = (panelType: string): boolean => {
    const layout = layoutRef.current;
    if (!layout) {
      return false;
    }

    const items = getLayoutItems(layout.rootItem);
    for (const item of items) {
      const candidate = item as {
        isComponent?: boolean;
        componentType?: unknown;
        parent?: {
          type?: string;
          setActiveComponentItem?: (
            item: unknown,
            focus: boolean,
            suppressFocusEvent?: boolean,
          ) => void;
        };
        focus?: (suppressEvent?: boolean) => void;
        setTitle?: (title: string) => void;
      };

      if (!candidate.isComponent || candidate.componentType !== panelType) {
        continue;
      }

      const title = PANEL_TITLES[panelType];
      if (title && candidate.setTitle) {
        candidate.setTitle(title);
      }

      if (
        candidate.parent?.type === "stack" &&
        candidate.parent.setActiveComponentItem
      ) {
        candidate.parent.setActiveComponentItem(candidate, true, false);
      }

      candidate.focus?.(false);
      return true;
    }

    return false;
  };

  const findPreferredRightStack = () => {
    const layout = layoutRef.current;
    if (!layout) {
      return null;
    }

    const items = getLayoutItems(layout.rootItem);
    for (const anchorType of RIGHT_STACK_ANCHOR_TYPES) {
      const anchor = items.find((item) => {
        const candidate = item as {
          isComponent?: boolean;
          componentType?: unknown;
        };
        return candidate.isComponent && candidate.componentType === anchorType;
      }) as
        | {
            parent?: {
              addComponent: (
                componentType: JsonValue,
                componentState?: JsonValue,
                title?: string,
              ) => number;
            };
          }
        | undefined;

      if (anchor?.parent?.addComponent) {
        return anchor.parent;
      }
    }

    return null;
  };

  const layoutConfig = buildDefaultLayoutConfig();

  // --- openPanel function ---
  const openPanel = (panelType: string, panelProps?: JsonValue) => {
    if (!layoutRef.current) return;
    const forceNewPanel =
      Boolean(panelProps && typeof panelProps === "object" && "forceNewPanel" in panelProps && (panelProps as Record<string, unknown>).forceNewPanel);
    if (!forceNewPanel && activateExistingPanel(panelType)) {
      return;
    }
    const rightStack = findPreferredRightStack();
    if (rightStack) {
      rightStack.addComponent(panelType, panelProps || {}, PANEL_TITLES[panelType]);
      return;
    }
    layoutRef.current.addComponent(panelType, panelProps || {}, PANEL_TITLES[panelType]);
  };
  // --- End openPanel function ---

  useEffect(() => {
    if (!hostRef.current) return;

    const layout = new GoldenLayout(hostRef.current);
    let saveTimeout: ReturnType<typeof setTimeout> | undefined;

    // Create a wrapper component that provides the context
    const ContextWrapper: React.FC<{ children: React.ReactNode; componentName?: string; category?: string }> = ({
      children, componentName = "", category,
    }) => {
      const disclosureScopeRef = useRef<HTMLDivElement>(null);
      useUniversalPanelDisclosures(disclosureScopeRef, componentName);
      return (
      <LayoutHostContext.Provider value={{ openPanel }}>
        {projectScopeIncident && <div role="alert" className="fixed left-4 top-4 z-[10001] max-w-xl rounded border-2 border-red-500 bg-red-950 p-3 text-sm text-red-50 shadow-xl">
          <strong>PROJECT BOUNDARY VIOLATION — foreign analysis blocked.</strong>
          <div className="mt-1">Analysis {projectScopeIncident.rejected_analysis_id} is not part of {projectScopeIncident.active_project_id}. It was evicted and was not authorized to populate this workspace.</div>
        </div>}
        {clockUnavailable && <div role="status" className="fixed bottom-4 left-4 z-[10000] rounded border border-amber-600 bg-slate-950 p-3 text-sm text-amber-100">
        Source timing could not be verified. Navigation is paused.
        <button className="ml-3 underline" onClick={() => void refreshSourceClock()}>Retry timing check</button>
      </div>}
      <div className="flex h-full min-h-0 flex-col">
        <SourceClockBrowser />
        <PanelSourceClockConcordance componentName={componentName} category={category} />
        <GlobalPanelNavigation componentName={componentName} />
        <div ref={disclosureScopeRef} className="min-h-0 flex-1" data-vaa1-panel-surface={componentName || "UnknownPanel"}>{children}</div>
      </div>
      </LayoutHostContext.Provider>
      );
    };

    // Register the component factories
    layout.registerComponentFactoryFunction(
      "ProjectPanel",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(container, ProjectPanel, {}, ContextWrapper);
      },
    );

    layout.registerComponentFactoryFunction(
      "VideoPanel",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(container, VideoPanel, {}, ContextWrapper);
      },
    );

    layout.registerComponentFactoryFunction(
      "CvatPluginPanel",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          CvatPluginPanel,
          {},
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "VideoCompare",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          VideoComparePanel,
          (state as Record<string, unknown>) || {},
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "DownloadPanel",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(container, DownloadPanel, {}, ContextWrapper);
      },
    );

    layout.registerComponentFactoryFunction(
      "AnalysisReport",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          AnalysisReportPanel,
          (state as Record<string, unknown>) || {},
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "ToolsPanel",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(container, ToolsPanel, {}, ContextWrapper);
      },
    );

    layout.registerComponentFactoryFunction(
      "Transcript",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          SpeechToTextPanel,
          (state as Record<string, unknown>) || {},
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "Audio",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          AudioPanel,
          (state as Record<string, unknown>) || {},
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "OBJDetection",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          OBJDetectionPanel,
          {},
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "OCR",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          OCRPanel,
          (state as Record<string, unknown>) || {},
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "POS",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          POSAnalyzePanel,
          (state as Record<string, unknown>) || {},
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "POSMatrix",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          POSMatrixPanel,
          (state as Record<string, unknown>) || {},
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "Quant",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          QuantitativeAnalysisPanel,
          (state as Record<string, unknown>) || {},
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "QuantMatrix",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          QuantMatrixPanel,
          (state as Record<string, unknown>) || {},
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "Expressions",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          ExpressionPanel,
          (state as Record<string, unknown>) || {},
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "SourceMediaMetadata",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          SourceMediaMetadataPanel,
          (state as Record<string, unknown>) || {},
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "WebSources",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          WebSourcesPanel,
          (state as Record<string, unknown>) || {},
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "TimeBank",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          TimeBankPanel,
          (state as Record<string, unknown>) || {},
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "MeaningPlot",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          MeaningPlotPanel,
          (state as Record<string, unknown>) || {},
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "MeaningNetwork",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          MeaningPlotPanel,
          {
            ...((state as Record<string, unknown>) || {}),
            dedicatedMeaningNetworkPanel: true,
            initialMeaningNetworkExpanded: true,
            initialMeaningNetworkViewMode: "graph",
          },
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "Search",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          SearchPanel,
          (state as Record<string, unknown>) || {},
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "SceneCards",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          SceneCardPanel,
          (state as Record<string, unknown>) || {},
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "MasterSchema",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          MasterSchemaPanel,
          {},
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "DataMaturation",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          DataMaturationPanel,
          (state as Record<string, unknown>) || {},
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "StatsKit",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          StatsKitPanel,
          (state as Record<string, unknown>) || {},
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "AdminObservability",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          AdminObservabilityPanel,
          (state as Record<string, unknown>) || {},
          ContextWrapper,
        );
      },
    );

    layout.registerComponentFactoryFunction(
      "AdminAccess",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(container, AdminAccessPanel, (state as Record<string, unknown>) || {}, ContextWrapper);
      },
    );

    layout.registerComponentFactoryFunction(
      "ForensicEvidenceBoard",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(container, ForensicEvidenceBoardPanel, (state as Record<string, unknown>) || {}, ContextWrapper);
      },
    );

    layout.registerComponentFactoryFunction(
      "TracebackDrawer",
      (container, state: JsonValue | undefined) => {
        new ReactComponentWrapper(
          container,
          TracebackDrawerPanel,
          (state as Record<string, unknown>) || {},
          ContextWrapper,
        );
      },
    );

    for (const leaf of MANUAL_LEAF_PANEL_CONFIGS) {
      layout.registerComponentFactoryFunction(
        leaf.componentType,
        (container, state: JsonValue | undefined) => {
          new ReactComponentWrapper(
            container,
            MasterSchemaPanel,
            {
              ...(state as Record<string, unknown> || {}),
              category: leaf.category,
              panelTitle: leaf.title,
              panelDescription:
                `Manual ${manualCategoryDisplayLabel(leaf.category)} annotations live here as a dedicated leaf, while also remaining visible in the Master Schema.`,
            },
            ContextWrapper,
          );
        },
      );
    }

    const persistLayout = () => {
      if (saveTimeout) {
        clearTimeout(saveTimeout);
      }
      saveTimeout = setTimeout(() => {
        try {
          const resolvedConfig = layout.saveLayout();
          const restorableConfig = LayoutConfig.fromResolved(resolvedConfig);
          setBrowserStorageItem(
            projectLayoutStorageKey(),
            JSON.stringify(restorableConfig),
          );
          setBrowserStorageItem(
            projectLayoutVersionStorageKey(),
            SAVED_LAYOUT_VERSION,
          );
        } catch (error) {
          console.warn("Failed to persist workspace layout:", error);
        }
      }, 150);
    };

    const checkpointLayout = (request: {
      acknowledge?: () => void;
      reject?: (error: unknown) => void;
    }) => {
      try {
        const resolvedConfig = layout.saveLayout();
        const restorableConfig = LayoutConfig.fromResolved(resolvedConfig);
        setBrowserStorageItem(
          projectLayoutStorageKey(),
          JSON.stringify(restorableConfig),
        );
        setBrowserStorageItem(
          projectLayoutVersionStorageKey(),
          SAVED_LAYOUT_VERSION,
        );
        request?.acknowledge?.();
      } catch (error) {
        request?.reject?.(error);
      }
    };
    eventBus.on("workspaceCheckpointRequested", checkpointLayout);

    let initialLayout = layoutConfig;
    let requestedAnalysisId = "";
    let requestedWorkspace = "";
    try {
      const stored = getBrowserStorageItem(projectLayoutStorageKey());
      const storedVersion = getBrowserStorageItem(projectLayoutVersionStorageKey());
      if (stored && storedVersion === SAVED_LAYOUT_VERSION) {
        const restoredLayout = normalizeLegacyLayoutLabels(
          JSON.parse(stored),
        ) as import("golden-layout").LayoutConfig;
        initialLayout = layoutContainsComponent(restoredLayout, "VideoPanel")
          ? restoredLayout
          : buildDefaultLayoutConfig();
      } else if (stored) {
        // Migrate the prior multi-panel centre once. Subsequent analyst
        // rearrangements remain project-scoped and restorable.
        initialLayout = buildDefaultLayoutConfig();
      }
      const params = new URLSearchParams(window.location.search);
      requestedAnalysisId = params.get("analysis_id") || "";
      requestedWorkspace = params.get("workspace") || "";
      if (requestedWorkspace === "annotation") {
        initialLayout = buildAnnotationWorkspaceLayout();
      } else if (requestedWorkspace === "default") {
        initialLayout = buildDefaultLayoutConfig();
      }
    } catch (error) {
      console.warn("Failed to restore saved workspace layout:", error);
    }

    layout.on("stateChanged", persistLayout);
    layout.on("itemDestroyed", persistLayout);
    layout.on("itemCreated", persistLayout);

    const openPanelRequestHandler = (payload: {
      panelType: string;
      panelProps?: JsonValue;
    }) => {
      if (!payload?.panelType) {
        return;
      }
      openPanel(payload.panelType, payload.panelProps);
    };
    eventBus.on("openPanelRequest", openPanelRequestHandler);

    const workspacePresetHandler = (preset: string) => {
      if (!layoutRef.current) {
        return;
      }

      if (preset === "annotation") {
        layoutRef.current.loadLayout(buildAnnotationWorkspaceLayout());
      } else if (preset === "default") {
        layoutRef.current.loadLayout(buildDefaultLayoutConfig());
      }
      eventBus.emit("workspacePresetChanged", preset);
      persistLayout();
    };
    eventBus.on<string>("workspacePresetRequest", workspacePresetHandler);

    // Define the initial layout configuration
    layout.loadLayout(initialLayout);

    layoutRef.current = layout;

    if (requestedWorkspace) {
      window.setTimeout(() => {
        eventBus.emit("workspacePresetChanged", requestedWorkspace);
        if (requestedWorkspace === "annotation") {
          eventBus.emit("toolsSectionFocus", "annotation");
        }
      }, 60);
    }

    if (requestedAnalysisId) {
      // A deep-linked analysis must be checked only after the authoritative
      // active-project membership has hydrated. Emitting on a timer races the
      // catalogue request and can falsely evict a valid project member.
      void VideoService.list(200).then(() => {
        eventBus.emit("videoIdChanged", requestedAnalysisId);
      });
    }

    return () => {
      if (saveTimeout) {
        clearTimeout(saveTimeout);
      }
      layout.off("stateChanged", persistLayout);
      eventBus.off("workspaceCheckpointRequested", checkpointLayout);
      layout.off("itemDestroyed", persistLayout);
      layout.off("itemCreated", persistLayout);
      eventBus.off("openPanelRequest", openPanelRequestHandler);
      eventBus.off<string>("workspacePresetRequest", workspacePresetHandler);
      layout.destroy();
    };
  }, []);

  return (
    <LayoutHostContext.Provider value={{ openPanel }}>
      <MenuBar />
      <div
        ref={hostRef}
        style={{ width: "100%", height: "100%" }}
        onContextMenu={(event) => {
          if (event.defaultPrevented) return;
          event.preventDefault();
          const target = event.target instanceof HTMLElement ? event.target : null;
          const actionable = target?.closest(
            "button, [role='button'], [role='row'], tr, [data-vaa1-evidence-id]",
          ) as HTMLElement | null;
          const selectedText = window.getSelection()?.toString().trim() || "";
          const content = selectedText || String(actionable?.innerText || target?.innerText || "").trim();
          const label = content
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 120);
          const evidenceElement = target?.closest("[data-vaa1-evidence-id]") as HTMLElement | null;
          const evidenceId = evidenceElement?.dataset.vaa1EvidenceId?.trim();
          const structuredElement = target?.closest("[data-vaa1-evidence-id], [data-claim-id], [data-traceback-record-ids]") as HTMLElement | null;
          const timedElement = target?.closest("[data-sample-start], [data-source-start]") as HTMLElement | null;
          const rangeStart = timedElement?.dataset.sampleStart ?? timedElement?.dataset.sourceStart;
          const rangeEnd = timedElement?.dataset.sampleEnd ?? timedElement?.dataset.sourceEnd ?? rangeStart;
          const panelElement = target?.closest("[data-vaa1-panel-surface]") as HTMLElement | null;
          const sourceClock = eventBus.getLast<SourceClockContext>("sourceClockContextChanged");
          const sourceTime = eventBus.getLast<SourceClockTimeEvent>("sourceClockTimeChanged");
          const activeAnalysisId = eventBus.getLast<string>("videoIdChanged") || "unbound";
          const effectiveStart = rangeStart ?? (sourceTime?.analysis_id === activeAnalysisId ? String(sourceTime.timestamp_seconds) : undefined);
          const effectiveEnd = rangeEnd ?? effectiveStart;
          const tracebackText = structuredElement?.dataset.tracebackRecordIds || evidenceElement?.dataset.tracebackRecordIds || "";
          const tracebackRecordIds = tracebackText.split(/[\s,]+/).map((item) => item.trim()).filter(Boolean);
          setFallbackContextMenu({
            x: event.clientX,
            y: event.clientY,
            label: label || "No governed record selected",
            content,
            attachmentRef: evidenceId
              ? `evidence:${evidenceId}`
              : effectiveStart !== undefined && effectiveEnd !== undefined
                ? `time-range:${activeAnalysisId}:${effectiveStart}:${effectiveEnd}`
                : `selection:${activeAnalysisId}:${Date.now()}`,
            attachmentKind: evidenceId ? "evidence" : effectiveStart !== undefined ? "time_range" : "selection",
            analysisId: activeAnalysisId !== "unbound" ? activeAnalysisId : undefined,
            startSeconds: effectiveStart !== undefined && Number.isFinite(Number(effectiveStart)) ? Number(effectiveStart) : undefined,
            endSeconds: effectiveEnd !== undefined && Number.isFinite(Number(effectiveEnd)) ? Number(effectiveEnd) : undefined,
            sourceRevision: structuredElement?.dataset.sourceRevision || sourceClock?.clock_revision || undefined,
            sourcePanel: structuredElement?.dataset.sourcePanel || panelElement?.dataset.vaa1PanelSurface || "UnknownPanel",
            evidenceAuthority: structuredElement?.dataset.evidenceAuthority || evidenceElement?.dataset.evidenceAuthority || "panel_snapshot_unconfirmed",
            claimId: structuredElement?.dataset.claimId || evidenceId || undefined,
            claimType: structuredElement?.dataset.claimType || (evidenceId ? "panel_evidence" : effectiveStart !== undefined ? "source_time_range" : "panel_selection"),
            tracebackRecordIds,
          });
        }}
        data-vaa1-default-context-regime="true"
      />
      {fallbackContextMenu ? (
        <div
          className="fixed z-[11000] min-w-[190px] max-w-[260px] rounded border border-teal-800/70 bg-[#101010] p-1 shadow-2xl shadow-black/70"
          style={{
            left: Math.min(fallbackContextMenu.x, Math.max(16, window.innerWidth - 280)),
            top: Math.min(fallbackContextMenu.y, Math.max(16, window.innerHeight - 300)),
          }}
          role="menu"
          aria-label="Datascene panel actions"
          data-vaa1-context-regime-base="meaning-network"
          onPointerDown={(event) => event.stopPropagation()}
        >
          <div className="border-b border-slate-800 px-2 py-1.5">
            <div className="truncate text-[10px] font-medium text-slate-100">{fallbackContextMenu.label}</div>
            <div className="mt-0.5 text-[9px] uppercase tracking-[0.1em] text-slate-500">Panel surface</div>
          </div>
          <button
            type="button"
            role="menuitem"
            className="mt-1 block w-full rounded px-2 py-1.5 text-left text-[10px] text-slate-200 hover:bg-teal-950/40"
            onClick={() => {
              if (navigator.clipboard?.writeText) {
                void navigator.clipboard.writeText(fallbackContextMenu.content).catch(() => undefined);
              }
              setFallbackContextMenu(null);
            }}
          >
            Copy content
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!fallbackContextMenu.content.trim()}
            className="block w-full rounded px-2 py-1.5 text-left text-[10px] text-cyan-200 hover:bg-cyan-950/40 disabled:cursor-not-allowed disabled:opacity-35"
            onClick={() => {
              eventBus.emit("assistantContextAttachment", {
                ref: fallbackContextMenu.attachmentRef,
                label: fallbackContextMenu.label,
                kind: fallbackContextMenu.attachmentKind,
                content: fallbackContextMenu.content.slice(0, 2000),
                analysisId: fallbackContextMenu.analysisId,
                startSeconds: fallbackContextMenu.startSeconds,
                endSeconds: fallbackContextMenu.endSeconds,
                sourceRevision: fallbackContextMenu.sourceRevision,
                sourcePanel: fallbackContextMenu.sourcePanel,
                evidenceAuthority: fallbackContextMenu.evidenceAuthority,
                claimId: fallbackContextMenu.claimId || fallbackContextMenu.attachmentRef,
                claimType: fallbackContextMenu.claimType || fallbackContextMenu.attachmentKind,
                tracebackRecordIds: fallbackContextMenu.tracebackRecordIds,
              });
              setFallbackContextMenu(null);
            }}
          >
            Ask Datascene about this
          </button>
          {[
            "Open sheet",
            "Matcher: find constellations",
            "Quick confirm",
            "Jump to source",
            "Open traceback",
          ].map((label, index) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              disabled
              title="Select a governed evidence record to enable this action."
              className={`block w-full cursor-not-allowed rounded px-2 py-1.5 text-left text-[10px] opacity-35 ${index === 2 ? "mt-1 border-t border-slate-800 text-emerald-200" : index === 4 ? "text-amber-200" : "text-slate-300"}`}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}
      {clockUnavailable && <div role="status" className="fixed bottom-4 left-4 z-[10000] rounded border border-amber-600 bg-slate-950 p-3 text-sm text-amber-100">
        Source timing could not be verified. Navigation is paused.
        <button className="ml-3 underline" onClick={() => void refreshSourceClock()}>Retry timing check</button>
      </div>}
      {projectScopeIncident && <div role="alert" className="fixed left-4 top-4 z-[10001] max-w-xl rounded border-2 border-red-500 bg-red-950 p-3 text-sm text-red-50 shadow-xl">
        <strong>PROJECT BOUNDARY VIOLATION — foreign analysis blocked.</strong>
        <div className="mt-1">Analysis {projectScopeIncident.rejected_analysis_id} is not part of {projectScopeIncident.active_project_id}. It was evicted and was not authorized to populate this workspace.</div>
      </div>}
      {children}
    </LayoutHostContext.Provider>
  );
}
