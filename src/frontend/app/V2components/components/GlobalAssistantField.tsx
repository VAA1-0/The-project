"use client";

import { KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  apiService,
  type AiToolsAssistanceWorkflowResult,
  type AiToolsAssistantConversationRecord,
  type AiToolsCommunicationConsent,
  type AiToolsAssistantSettings,
  type AiToolsAssistantTurnRecord,
  type AiToolsProviderProfile,
  type AiToolsProjectionProposal,
  type AiToolsProjectionProposalRecord,
  type AiToolsReviewCohort,
  type AiToolsReviewCohortRecord,
  type AiToolsTrafficRecordBundle,
} from "@/lib/api-service";
import { activeProjectScopeId } from "@/lib/active-project-scope";
import { eventBus } from "@/lib/golden-layout-lib/eventBus";
import { formatPreciseSourceTime } from "@/lib/source-clock";
import { getBrowserStorageItem, setBrowserStorageItem } from "@/lib/browser-storage";
import { openVideoAtTime } from "@/lib/video-navigation";

type GlobalAssistantFieldProps = {
  analysisId: string;
  cursor: number;
  sourceRevision?: string | null;
};

const DATED_MODEL_SNAPSHOT = /-\d{4}-\d{2}-\d{2}$/;
const NON_CHAT_MODEL_MARKERS = [
  "audio",
  "embedding",
  "healthcare",
  "image",
  "live",
  "moderation",
  "realtime",
  "search-api",
  "transcribe",
  "tts",
  "whisper",
];

function selectableProviderTargets(providerId: string, result: Record<string, unknown>): string[] {
  const raw = Array.isArray(result.models)
    ? result.models
    : Array.isArray(result.tools)
      ? result.tools
      : [];
  const targets = raw.filter((value): value is string => typeof value === "string" && Boolean(value));
  if (providerId !== "external_api") return Array.from(new Set(targets)).sort();
  const configured = typeof result.selected_model === "string" ? result.selected_model : "";
  const chatAliases = targets.filter((model) => {
    const normalized = model.toLowerCase();
    if (model !== configured && DATED_MODEL_SNAPSHOT.test(normalized)) return false;
    if (NON_CHAT_MODEL_MARKERS.some((marker) => normalized.includes(marker))) return false;
    return normalized === "chat-latest" || normalized.startsWith("gpt-") || /^o\d(?:-|$)/.test(normalized);
  });
  return Array.from(new Set([configured, ...chatAliases].filter(Boolean))).sort((left, right) => {
    if (left === configured) return -1;
    if (right === configured) return 1;
    return left.localeCompare(right, undefined, { numeric: true });
  });
}

type AssistantThreadMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: string;
  modelId: string;
  analysisId?: string;
  sourceTime?: number;
  sourceRevision?: string;
  evidenceRefs: string[];
  attachments?: AssistantContextAttachment[];
  state: "submitted" | "prepared" | "failed";
  recorded?: boolean;
  analysisRecordRef?: string;
  resolvedEvidenceCount?: number;
};

type AssistantContextAttachment = {
  ref: string;
  label: string;
  kind: "evidence" | "selection" | "node" | "edge" | "time_range";
  content?: string;
  analysisId?: string;
  startSeconds?: number;
  endSeconds?: number;
  sourceRevision?: string;
  sourcePanel?: string;
  claimId?: string;
  claimType?: string;
  tracebackRecordIds?: string[];
  evidenceAuthority?: string;
};

const THREAD_EVENT = "vaa1-assistant-thread-changed";
const ATTACHMENT_EVENT = "vaa1-assistant-attachments-changed";
const threadStorageKey = (projectId: string) =>
  `vaa1.assistant.thread.${encodeURIComponent(projectId || "installation")}`;
const attachmentStorageKey = (projectId: string) =>
  `vaa1.assistant.attachments.${encodeURIComponent(projectId || "installation")}`;

const defaultAssistantSettings = (scopeId: string): AiToolsAssistantSettings => ({
  schema: "datascene.assistance_settings.v0.1",
  scope_id: scopeId || "installation",
  preferred_provider_id: "local_datascene",
  disclosure_mode: "authorize_each_network_turn",
  retention: "project",
  learning_consent: "confirmed_decisions_only",
  cost_limits: { per_turn: 0, monthly: 0, currency: "EUR" },
  audit: { retain_receipts: true, retain_prompts_with_analysis: true, export_enabled: true },
  governance: {
    master_schema_write_from_chat: false,
    raw_traffic_learning_eligible: false,
    confirmed_learning_only: true,
  },
});

function readThread(key: string): AssistantThreadMessage[] {
  const stored = getBrowserStorageItem(key);
  if (!stored) return [];
  try {
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed.slice(-100) : [];
  } catch {
    return [];
  }
}

function readAttachments(key: string): AssistantContextAttachment[] {
  const stored = getBrowserStorageItem(key);
  if (!stored) return [];
  try {
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed.slice(-20) : [];
  } catch {
    return [];
  }
}

function messagesFromAnalysisRecord(record: Awaited<ReturnType<typeof apiService.getAiToolsChatRecord>>): AssistantThreadMessage[] {
  return record.turns.flatMap((turn) => {
    const context = turn.context || {};
    const response = turn.response;
    const storedAttachments = Array.isArray(context.attachment_records)
      ? context.attachment_records as AssistantContextAttachment[]
      : [];
    const timeRef = (context.attachment_refs || []).find((ref: unknown) => String(ref).startsWith(`source-time:${turn.analysis_id}:`));
    const sourceTime = timeRef ? Number(String(timeRef).split(":").at(-1)) : undefined;
    const common = {
      analysisId: turn.analysis_id,
      sourceTime: Number.isFinite(sourceTime) ? sourceTime : undefined,
      sourceRevision: context.source_revision || undefined,
      attachments: storedAttachments,
      recorded: true,
        analysisRecordRef: response.analysis_record_ref || `analysis:${turn.analysis_id}:assistant_conversation:${turn.turn_id}`,
        resolvedEvidenceCount: response.evidence_resolution_receipt?.resolved_record_count,
    };
    return [
      {
        id: turn.turn_id,
        role: "user" as const,
        text: turn.prompt,
        createdAt: turn.recorded_at,
        modelId: response.model_id,
        evidenceRefs: context.attachment_refs || [],
        state: "submitted" as const,
        ...common,
      },
      {
        id: response.response_id,
        role: "assistant" as const,
        text: response.answer,
        createdAt: response.generated_at,
        modelId: response.model_id,
        evidenceRefs: response.evidence_refs || [],
        state: "prepared" as const,
        ...common,
      },
    ];
  }).slice(-100);
}

export default function GlobalAssistantField({
  analysisId,
  cursor,
  sourceRevision,
}: GlobalAssistantFieldProps) {
  const [providers, setProviders] = useState<AiToolsProviderProfile[]>([]);
  const [modelId, setModelId] = useState("local_datascene");
  const [targetId, setTargetId] = useState("local_datascene");
  const [availableTargets, setAvailableTargets] = useState<string[]>(["local_datascene"]);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<AssistantThreadMessage[]>([]);
  const [attachments, setAttachments] = useState<AssistantContextAttachment[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [recordOpen, setRecordOpen] = useState(false);
  const [durableRecord, setDurableRecord] = useState<AiToolsAssistantConversationRecord | null>(null);
  const [trafficRecord, setTrafficRecord] = useState<AiToolsTrafficRecordBundle | null>(null);
  const [trafficOpen, setTrafficOpen] = useState(false);
  const [disclosureAuthorized, setDisclosureAuthorized] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewRecord, setReviewRecord] = useState<AiToolsReviewCohortRecord | null>(null);
  const [reviewExceptions, setReviewExceptions] = useState<Record<string, string[]>>({});
  const [reviewLoadingId, setReviewLoadingId] = useState("");
  const [projectionRecord, setProjectionRecord] = useState<AiToolsProjectionProposalRecord | null>(null);
  const [workflowResults, setWorkflowResults] = useState<AiToolsAssistanceWorkflowResult[]>([]);
  const [workflowReviewOpen, setWorkflowReviewOpen] = useState(false);
  const [workflowReviewLoading, setWorkflowReviewLoading] = useState("");
  const [workflowExceptions, setWorkflowExceptions] = useState<Record<string, string[]>>({});
  const [workflowEditId, setWorkflowEditId] = useState("");
  const [workflowEditText, setWorkflowEditText] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [assistantSettings, setAssistantSettings] = useState<AiToolsAssistantSettings | null>(null);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState("");
  const [settingsLoadError, setSettingsLoadError] = useState("");
  const [capabilityStatus, setCapabilityStatus] = useState("");
  const [communicationConsent, setCommunicationConsent] = useState<AiToolsCommunicationConsent | null>(null);
  const [consentSaving, setConsentSaving] = useState(false);
  const [deletionArmed, setDeletionArmed] = useState(false);
  const [evidenceLoading, setEvidenceLoading] = useState(false);
  const [evidenceStatus, setEvidenceStatus] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const projectId = activeProjectScopeId();
  const threadKey = threadStorageKey(projectId);
  const attachmentsKey = attachmentStorageKey(projectId);
  const selectedProvider = providers.find((provider) => provider.provider_id === modelId);
  const requiresDisclosureAuthorization = Boolean(selectedProvider?.network_access);

  const reloadProviderProfiles = useCallback(async () => {
    const result = await apiService.getAiToolsProviderProfiles();
    setProviders(result.providers);
    setModelId((current) => {
      const currentProfile = result.providers.find((provider) => provider.provider_id === current);
      return currentProfile?.ready ? current : "local_datascene";
    });
  }, []);

  useEffect(() => {
    setMessages(readThread(threadKey));
    const synchronize = (event: Event) => {
      const detail = (event as CustomEvent<{ key: string }>).detail;
      if (detail?.key === threadKey) setMessages(readThread(threadKey));
    };
    window.addEventListener(THREAD_EVENT, synchronize);
    return () => window.removeEventListener(THREAD_EVENT, synchronize);
  }, [threadKey]);

  useEffect(() => {
    if (!analysisId) return;
    let active = true;
    setAssistantSettings(defaultAssistantSettings(analysisId));
    setSettingsLoadError("");
    void apiService.getAiToolsChatRecord(analysisId)
      .then((record) => {
        if (!active) return;
        setDurableRecord(record);
        const durable = messagesFromAnalysisRecord(record);
        const local = readThread(threadKey);
        const merged = new Map<string, AssistantThreadMessage>();
        [...local, ...durable].forEach((message) => merged.set(message.id, message));
        const next = Array.from(merged.values())
          .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
          .slice(-100);
        persistMessages(next);
      })
      .catch(() => undefined);
    void apiService.getAiToolsTrafficRecord(analysisId).then((record) => {
      if (active) setTrafficRecord(record);
    }).catch(() => undefined);
    void apiService.getAiToolsReviewCohorts(analysisId).then((record) => {
      if (active) setReviewRecord(record);
    }).catch(() => undefined);
    void apiService.getAiToolsProjectionProposals(analysisId).then((record) => {
      if (active) setProjectionRecord(record);
    }).catch(() => undefined);
    void apiService.getAiToolsAssistanceResults(analysisId).then((record) => {
      if (active) setWorkflowResults(record.results);
    }).catch(() => undefined);
    void apiService.getAiToolsCommunicationConsent(analysisId).then((record) => {
      if (active) setCommunicationConsent(record);
    }).catch(() => undefined);
    void apiService.getAiToolsAssistantSettings(analysisId).then((settings) => {
      if (!active) return;
      setAssistantSettings(settings);
      if (providers.some((provider) => provider.provider_id === settings.preferred_provider_id && provider.ready)) setModelId(settings.preferred_provider_id);
    }).catch((reason) => {
      if (!active) return;
      setSettingsLoadError(reason instanceof Error ? reason.message : "Persisted settings are temporarily unavailable.");
    });
    return () => { active = false; };
  // persistMessages is intentionally excluded: storage identity is the dependency.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysisId, threadKey, providers]);

  useEffect(() => {
    setAttachments(readAttachments(attachmentsKey));
    const synchronize = (event: Event) => {
      const detail = (event as CustomEvent<{ key: string }>).detail;
      if (detail?.key === attachmentsKey) setAttachments(readAttachments(attachmentsKey));
    };
    const attach = (incoming: AssistantContextAttachment) => {
      if (!incoming?.ref || !incoming?.label) return;
      let recordSnapshot: unknown = incoming.content || "";
      if (incoming.content) {
        try { recordSnapshot = JSON.parse(incoming.content); } catch { recordSnapshot = incoming.content; }
      }
      const normalized: AssistantContextAttachment = {
        ...incoming,
        analysisId: incoming.analysisId || analysisId || undefined,
        sourceRevision: incoming.sourceRevision || sourceRevision || undefined,
        sourcePanel: incoming.sourcePanel || "UnknownPanel",
        evidenceAuthority: incoming.evidenceAuthority || "panel_snapshot_unconfirmed",
        tracebackRecordIds: incoming.tracebackRecordIds?.length
          ? incoming.tracebackRecordIds
          : incoming.claimId ? [incoming.claimId] : [],
        content: JSON.stringify({
          schema: "datascene.assistant_explicit_attachment.v0.1",
          analysis_id: incoming.analysisId || analysisId || null,
          source_revision: incoming.sourceRevision || sourceRevision || null,
          source_range: { start_seconds: incoming.startSeconds ?? null, end_seconds: incoming.endSeconds ?? null },
          source_panel: incoming.sourcePanel || "UnknownPanel",
          claim: { id: incoming.claimId || incoming.ref, type: incoming.claimType || incoming.kind },
          evidence_authority: incoming.evidenceAuthority || "panel_snapshot_unconfirmed",
          traceback_record_ids: incoming.tracebackRecordIds || [],
          record_snapshot: recordSnapshot,
        }),
      };
      setAttachments((current) => {
        const next = [...current.filter((item) => item.ref !== normalized.ref), normalized].slice(-20);
        setBrowserStorageItem(attachmentsKey, JSON.stringify(next));
        return next;
      });
      const visibleAssistants = Array.from(document.querySelectorAll<HTMLElement>("[data-vaa1-global-assistant='true']"))
        .filter((element) => element.offsetParent !== null);
      if (visibleAssistants[0] === rootRef.current) setOpen(true);
    };
    eventBus.on<AssistantContextAttachment>("assistantContextAttachment", attach);
    window.addEventListener(ATTACHMENT_EVENT, synchronize);
    return () => {
      eventBus.off<AssistantContextAttachment>("assistantContextAttachment", attach);
      window.removeEventListener(ATTACHMENT_EVENT, synchronize);
    };
  }, [analysisId, attachmentsKey, sourceRevision]);

  useEffect(() => {
    setDisclosureAuthorized(false);
  }, [analysisId, cursor, modelId, attachments]);

  const persistMessages = (next: AssistantThreadMessage[]) => {
    const bounded = next.slice(-100);
    setMessages(bounded);
    setBrowserStorageItem(threadKey, JSON.stringify(bounded));
    window.dispatchEvent(new CustomEvent(THREAD_EVENT, { detail: { key: threadKey } }));
  };

  const clearThread = () => persistMessages([]);
  useEffect(() => {
    if (!open || !analysisId) return;
    let active = true;
    void apiService.getAiToolsChatRecord(analysisId).then((record) => {
      if (!active) return;
      setDurableRecord(record);
      const merged = new Map<string, AssistantThreadMessage>();
      [...readThread(threadKey), ...messagesFromAnalysisRecord(record)]
        .forEach((message) => merged.set(message.id, message));
      persistMessages(Array.from(merged.values())
        .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
        .slice(-100));
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : "The analysis conversation record could not be refreshed.");
    });
    void apiService.getAiToolsTrafficRecord(analysisId)
      .then((record) => { if (active) setTrafficRecord(record); })
      .catch(() => undefined);
    void apiService.getAiToolsAssistanceResults(analysisId)
      .then((record) => { if (active) setWorkflowResults(record.results); })
      .catch(() => undefined);
    return () => { active = false; };
  // Opening the assistant is the explicit refresh boundary. persistMessages is
  // intentionally excluded because it is recreated on render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, analysisId, threadKey]);
  const persistAttachments = (next: AssistantContextAttachment[]) => {
    setAttachments(next);
    setBrowserStorageItem(attachmentsKey, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(ATTACHMENT_EVENT, { detail: { key: attachmentsKey } }));
  };
  const removeAttachment = (ref: string) => {
    persistAttachments(attachments.filter((item) => item.ref !== ref));
  };

  const attachCurrentTimeEvidence = async () => {
    setOpen(true);
    if (!analysisId) {
      setError("Select an analysis before attaching source evidence.");
      return;
    }
    setError("");
    setEvidenceLoading(true);
    setEvidenceStatus(`Resolving mature evidence at ${formatPreciseSourceTime(cursor)}…`);
    try {
      const result = await apiService.getAiToolsEvidenceAtTime(
        analysisId, cursor, projectId, sourceRevision || undefined,
      );
      const records = result.records as AssistantContextAttachment[];
      if (!records.length) {
        setEvidenceStatus(`No mature governed evidence overlaps ${formatPreciseSourceTime(cursor)}.`);
        return;
      }
      const complete = records.filter((record) => record.ref && record.label && record.content);
      const next = [...attachments];
      complete.forEach((record) => {
        const index = next.findIndex((item) => item.ref === record.ref);
        if (index >= 0) next[index] = record;
        else next.push(record);
      });
      persistAttachments(next.slice(-20));
      setEvidenceStatus(`${complete.length} mature evidence record${complete.length === 1 ? "" : "s"} attached with analysis, revision, time and traceback syntax.`);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Mature evidence could not be resolved.";
      setError(message);
      setEvidenceStatus("");
    } finally {
      setEvidenceLoading(false);
    }
  };

  const openAttachmentSource = (attachment: AssistantContextAttachment) => {
    const targetAnalysis = attachment.analysisId || analysisId;
    const targetTime = Number(attachment.startSeconds);
    if (!targetAnalysis || !Number.isFinite(targetTime)) return;
    openVideoAtTime(targetAnalysis, targetTime);
    setOpen(true);
  };

  const openAttachmentTraceback = (attachment: AssistantContextAttachment) => {
    const payload = {
      videoId: attachment.analysisId || analysisId || undefined,
      sourcePanel: attachment.sourcePanel || "DatasceneAssistant",
      claim_id: attachment.claimId || attachment.ref,
      claim_label: attachment.label,
      claim_type: attachment.claimType || attachment.kind,
      claim_status: "reviewable",
      review_status: "reviewable",
      authority_source: attachment.sourcePanel || "DatasceneAssistant",
      evidence_authority: attachment.evidenceAuthority || "panel_snapshot_unconfirmed",
      source_refs: {
        evidence_refs: [attachment.ref],
        traceback_record_ids: attachment.tracebackRecordIds || [],
      },
      sourceItem: {
        ref: attachment.ref,
        content: attachment.content,
        start_seconds: attachment.startSeconds,
        end_seconds: attachment.endSeconds,
      },
    };
    eventBus.emit("openPanelRequest", { panelType: "TracebackDrawer", panelProps: { payload } });
    eventBus.emit("tracebackOpenRequested", payload);
    setOpen(true);
  };

  const attachmentActions = (attachment: AssistantContextAttachment) => (
    <span className="inline-flex items-center gap-1">
      {(attachment.analysisId || analysisId) && Number.isFinite(Number(attachment.startSeconds)) ? (
        <button type="button" onClick={() => openAttachmentSource(attachment)} className="text-cyan-300 hover:text-white">Open source</button>
      ) : null}
      <button type="button" onClick={() => openAttachmentTraceback(attachment)} className="text-amber-300 hover:text-white">Open traceback</button>
    </span>
  );

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void reloadProviderProfiles().catch(() => {
        if (active) setProviders([]);
      });
    };
    refresh();
    window.addEventListener("vaa1-provider-configuration-changed", refresh);
    return () => {
      active = false;
      window.removeEventListener("vaa1-provider-configuration-changed", refresh);
    };
  }, [reloadProviderProfiles]);

  useEffect(() => {
    let active = true;
    if (modelId === "local_datascene") {
      setAvailableTargets(["local_datascene"]);
      setTargetId("local_datascene");
      return () => { active = false; };
    }
    setAvailableTargets([]);
    void apiService.getAiToolsProviderCapabilities(modelId).then((result) => {
      if (!active) return;
      const targets = selectableProviderTargets(modelId, result);
      const selected = typeof result.selected_model === "string" ? result.selected_model : typeof result.selected_tool === "string" ? result.selected_tool : targets[0];
      setAvailableTargets(targets);
      if (selected && targets.includes(selected)) setTargetId(selected);
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : "Provider capabilities could not be loaded.");
    });
    return () => { active = false; };
  }, [modelId]);

  const openSettings = () => {
    setOpen(false);
    setSettingsOpen(true);
    setSettingsMessage("");
    void reloadProviderProfiles().catch((reason) => {
      setSettingsMessage(reason instanceof Error ? reason.message : "Provider readiness could not be refreshed.");
    });
  };

  const reloadSettings = async () => {
    if (!analysisId) return;
    setSettingsLoadError("");
    setSettingsMessage("Loading saved settings…");
    try {
      const settings = await apiService.getAiToolsAssistantSettings(analysisId);
      setAssistantSettings(settings);
      setSettingsMessage("Saved settings loaded.");
    } catch (reason) {
      setSettingsLoadError(reason instanceof Error ? reason.message : "Persisted settings are temporarily unavailable.");
      setSettingsMessage("");
    }
  };

  const updateSetting = <K extends keyof AiToolsAssistantSettings>(key: K, value: AiToolsAssistantSettings[K]) => {
    setAssistantSettings((current) => current ? { ...current, [key]: value } : current);
  };

  const saveSettings = async () => {
    if (!analysisId || !assistantSettings || settingsSaving) return;
    setSettingsSaving(true);
    setSettingsMessage("");
    try {
      const saved = await apiService.updateAiToolsAssistantSettings(analysisId, assistantSettings);
      setAssistantSettings(saved);
      const selected = providers.find((provider) => provider.provider_id === saved.preferred_provider_id && provider.ready);
      if (selected) setModelId(selected.provider_id);
      setSettingsMessage("Settings saved with this analysis.");
    } catch (reason) {
      setSettingsMessage(reason instanceof Error ? reason.message : "Settings could not be saved.");
    } finally {
      setSettingsSaving(false);
    }
  };

  const checkProviderCapabilities = async () => {
    if (!assistantSettings || capabilityStatus === "Checking…") return;
    setCapabilityStatus("Checking…");
    try {
      const result = await apiService.getAiToolsProviderCapabilities(assistantSettings.preferred_provider_id);
      const targets = selectableProviderTargets(assistantSettings.preferred_provider_id, result);
      const configured = typeof result.selected_model === "string" ? result.selected_model : typeof result.selected_tool === "string" ? result.selected_tool : targets[0];
      setAvailableTargets(targets);
      if (configured && targets.includes(configured)) setTargetId(configured);
      setCapabilityStatus(`Ready${targets.length ? ` · ${targets.length} compatible targets` : ""}`);
    } catch (reason) {
      setCapabilityStatus(reason instanceof Error ? reason.message : "Provider is unavailable.");
    }
  };

  const updateCommunicationConsent = async (consentStatus: "granted" | "declined" | "withdrawn") => {
    if (!analysisId || !assistantSettings || consentSaving) return;
    setConsentSaving(true); setSettingsMessage("");
    try {
      const record = await apiService.updateAiToolsCommunicationConsent(analysisId, consentStatus, assistantSettings.retention);
      setCommunicationConsent(record);
      setSettingsMessage(consentStatus === "granted" ? "User-needs consent recorded." : consentStatus === "withdrawn" ? "Consent withdrawn. Future user-needs collection stopped." : "User-needs research declined.");
    } catch (reason) { setSettingsMessage(reason instanceof Error ? reason.message : "Consent could not be updated."); }
    finally { setConsentSaving(false); }
  };

  const deleteUserCommunications = async () => {
    if (!analysisId || !deletionArmed || consentSaving) { setDeletionArmed(true); return; }
    setConsentSaving(true); setSettingsMessage("");
    try {
      const result = await apiService.deleteAiToolsUserCommunications(analysisId);
      setDeletionArmed(false);
      setSettingsMessage(`${result.deleted_count} retained communication record${result.deleted_count === 1 ? "" : "s"} governedly deleted.`);
      setDurableRecord(await apiService.getAiToolsChatRecord(analysisId));
      persistMessages(messages.map((message) => message.analysisId === analysisId && message.role === "user" ? { ...message, text: "[governed deletion]" } : message));
    } catch (reason) { setSettingsMessage(reason instanceof Error ? reason.message : "Communications could not be deleted."); }
    finally { setConsentSaving(false); }
  };

  const turnSourceTime = (turn: AiToolsAssistantTurnRecord): number | null => {
    const ref = (turn.context.attachment_refs || []).find((candidate: unknown) =>
      String(candidate).startsWith(`source-time:${turn.analysis_id}:`));
    const seconds = ref ? Number(String(ref).split(":").at(-1)) : NaN;
    return Number.isFinite(seconds) ? seconds : null;
  };

  const openTurnTraceback = (turn: AiToolsAssistantTurnRecord) => {
    const payload = {
      videoId: turn.analysis_id,
      sourcePanel: "DatasceneAssistant",
      claim_id: turn.response.response_id,
      claim_label: turn.prompt,
      claim_type: "assistant_turn_record",
      claim_status: turn.response.claim_status,
      maturity_level: turn.response.maturity,
      authority_level: "proposal",
      authority_source: turn.response.model_id,
      review_status: "reviewable",
      created_by: turn.response.model_id,
      last_modified: turn.recorded_at,
      source_refs: {
        evidence_refs: turn.evidence_refs,
        traceback_record_ids: [],
      },
      sourceItem: turn,
    };
    eventBus.emit("openPanelRequest", { panelType: "TracebackDrawer", panelProps: { payload } });
    eventBus.emit("tracebackOpenRequested", payload);
    setOpen(true);
  };

  const exportAnalysisRecord = () => {
    if (!durableRecord || typeof document === "undefined") return;
    const blob = new Blob([JSON.stringify(durableRecord, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${durableRecord.analysis_id}-assistant-conversation-record.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const openCohortTraceback = (cohort: AiToolsReviewCohort) => {
    const payload = {
      videoId: analysisId,
      sourcePanel: "DatasceneAssistantReview",
      claim_id: cohort.cohort_id,
      claim_label: cohort.label,
      claim_type: "assistant_review_cohort",
      claim_status: cohort.maturity,
      maturity_level: cohort.maturity,
      authority_level: cohort.authority_rank,
      authority_source: cohort.clustering_method,
      review_status: cohort.decision || "reviewable",
      source_refs: { evidence_refs: cohort.evidence_refs, traceback_record_ids: [] },
      sourceItem: cohort,
    };
    eventBus.emit("openPanelRequest", { panelType: "TracebackDrawer", panelProps: { payload } });
    eventBus.emit("tracebackOpenRequested", payload);
  };

  const decideCohort = async (
    cohort: AiToolsReviewCohort,
    decision: "promote_confirmed" | "keep_corroborated" | "demote_candidate" | "reject",
  ) => {
    if (!analysisId || reviewLoadingId) return;
    setReviewLoadingId(cohort.cohort_id);
    setError("");
    try {
      const next = await apiService.decideAiToolsReviewCohort(analysisId, cohort.cohort_id, {
        decision,
        analyst_confirmed: decision === "promote_confirmed",
        decided_by: "analyst",
        member_exceptions: reviewExceptions[cohort.cohort_id] || [],
      });
      setReviewRecord(next);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The cohort decision could not be saved.");
    } finally {
      setReviewLoadingId("");
    }
  };

  const prepareProjections = async () => {
    if (!analysisId || reviewLoadingId) return;
    setReviewLoadingId("prepare-projections");
    setError("");
    try {
      setProjectionRecord(await apiService.prepareAiToolsProjectionProposals(analysisId));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Projection proposals could not be prepared.");
    } finally {
      setReviewLoadingId("");
    }
  };

  const decideProjection = async (projection: AiToolsProjectionProposal, decision: "approve_overlay" | "keep_proposed" | "reject") => {
    if (!analysisId || reviewLoadingId) return;
    setReviewLoadingId(projection.projection_id);
    setError("");
    try {
      setProjectionRecord(await apiService.decideAiToolsProjectionProposal(analysisId, projection.projection_id, {
        decision, analyst_confirmed: decision === "approve_overlay", decided_by: "analyst",
      }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Projection decision could not be saved.");
    } finally {
      setReviewLoadingId("");
    }
  };

  const openWorkflowTraceback = (result: AiToolsAssistanceWorkflowResult) => {
    const payload = { videoId: analysisId, sourcePanel: "DatasceneAssistantWorkflow", claim_id: result.result_id, claim_label: result.role.replaceAll("_", " "), claim_type: "assistant_workflow_result", claim_status: result.review_state || result.maturity, maturity_level: result.maturity, authority_level: result.review_state === "confirmed" ? "analyst_confirmed" : "proposal", source_refs: { evidence_refs: result.evidence_refs, traceback_record_ids: [] }, sourceItem: result };
    eventBus.emit("openPanelRequest", { panelType: "TracebackDrawer", panelProps: { payload } });
    eventBus.emit("tracebackOpenRequested", payload);
  };

  const decideWorkflowResult = async (result: AiToolsAssistanceWorkflowResult, decision: "confirm" | "keep_corroborated" | "demote_candidate" | "reject" | "edit") => {
    if (!analysisId || workflowReviewLoading) return;
    let editedOutput: Record<string, unknown> | undefined;
    if (decision === "edit") {
      try { editedOutput = JSON.parse(workflowEditText); } catch { setError("The edited workflow output must be valid JSON."); return; }
    }
    setWorkflowReviewLoading(result.result_id); setError("");
    try {
      const response = await apiService.decideAiToolsWorkflowResult(analysisId, result.result_id, { decision, analyst_confirmed: decision === "confirm", decided_by: "analyst", edited_output: editedOutput, member_exceptions: workflowExceptions[result.result_id] || [] });
      setWorkflowResults((current) => current.map((item) => item.result_id === result.result_id ? response.result : item));
      setWorkflowEditId(""); setWorkflowEditText("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Workflow review decision failed."); }
    finally { setWorkflowReviewLoading(""); }
  };

  const openWorkflowSource = (result: AiToolsAssistanceWorkflowResult) => {
    const attachment = attachments.find((item) => result.evidence_refs.includes(item.ref));
    if (attachment) { openAttachmentSource(attachment); return; }
    const scopedStart = Number(result.scope.start_seconds ?? result.scope.start ?? result.scope.source_time);
    if (analysisId && Number.isFinite(scopedStart)) { openVideoAtTime(analysisId, scopedStart); return; }
    openWorkflowTraceback(result);
  };

  const submit = async () => {
    const prompt = draft.trim();
    if (!prompt || loading || (modelId !== "local_datascene" && !availableTargets.includes(targetId))) return;
    if (requiresDisclosureAuthorization && !disclosureAuthorized) {
      // Keep network disclosure fail-closed, but never leave an apparently mute
      // Send control. Reveal the exact-turn authorization and retain the draft.
      setOpen(true);
      setError("Authorize this network turn in the Disclosure preview, then press Send again.");
      return;
    }
    setOpen(true);
    setDraft("");
    setError("");
    setLoading(true);
    const evidenceRefs = [
      analysisId ? `analysis:${analysisId}` : "",
      analysisId ? `source-time:${analysisId}:${cursor.toFixed(3)}` : "",
      sourceRevision ? `source-revision:${sourceRevision}` : "",
      ...attachments.map((attachment) => attachment.ref),
    ].filter(Boolean);
    const requestId = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `request-${Date.now()}`;
    const userMessage: AssistantThreadMessage = {
      id: requestId,
      role: "user",
      text: prompt,
      createdAt: new Date().toISOString(),
      modelId,
      analysisId: analysisId || undefined,
      sourceTime: analysisId ? cursor : undefined,
      sourceRevision: sourceRevision || undefined,
      evidenceRefs,
      attachments: attachments.map((attachment) => ({ ...attachment })),
      state: "submitted",
    };
    const threadAtSubmission = [...messages, userMessage];
    persistMessages(threadAtSubmission);
    try {
      const result = await apiService.respondToAiToolsChat({
        turn_id: requestId,
        provider_id: modelId,
        target_id: targetId,
        prompt,
        disclosure_authorized: requiresDisclosureAuthorization ? disclosureAuthorized : false,
        context: {
          scope: projectId
            ? { level: "project", project_id: projectId }
            : { level: "installation" },
          attachment_refs: evidenceRefs,
          panel_id: "global-source-clock",
          source_revision: sourceRevision || undefined,
          attachment_records: attachments,
        },
      });
      persistMessages([...threadAtSubmission, {
        id: result.response_id,
        role: "assistant",
        text: result.answer,
        createdAt: result.generated_at,
        modelId,
        analysisId: analysisId || undefined,
        sourceTime: analysisId ? cursor : undefined,
        sourceRevision: sourceRevision || undefined,
        evidenceRefs: result.evidence_refs,
        attachments: attachments.map((attachment) => ({ ...attachment })),
        state: "prepared",
        recorded: Boolean(result.analysis_record_ref),
        analysisRecordRef: result.analysis_record_ref,
        resolvedEvidenceCount: result.evidence_resolution_receipt?.resolved_record_count,
      }]);
      if (analysisId && result.analysis_record_ref) {
        void apiService.getAiToolsChatRecord(analysisId).then(setDurableRecord).catch(() => undefined);
        void apiService.getAiToolsTrafficRecord(analysisId).then(setTrafficRecord).catch(() => undefined);
      }
      setDisclosureAuthorized(false);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "The assistant request could not be prepared.";
      setError(message);
      persistMessages([...threadAtSubmission, {
        id: `failed-${requestId}`,
        role: "assistant",
        text: message,
        createdAt: new Date().toISOString(),
        modelId,
        analysisId: analysisId || undefined,
        sourceTime: analysisId ? cursor : undefined,
        sourceRevision: sourceRevision || undefined,
        evidenceRefs,
        attachments: attachments.map((attachment) => ({ ...attachment })),
        state: "failed",
      }]);
    } finally {
      setLoading(false);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void submit();
    }
  };

  return (
    <div ref={rootRef} className="relative ml-auto flex min-w-0 items-center gap-1.5" data-vaa1-global-assistant="true">
      <select
        aria-label="Assistant model"
        value={modelId}
        onChange={(event) => {
          const providerId = event.target.value;
          setModelId(providerId);
          setTargetId(providerId);
          setAvailableTargets(providerId === "local_datascene" ? ["local_datascene"] : []);
        }}
        className="h-7 max-w-[9.5rem] rounded border border-slate-700 bg-black/30 px-1.5 text-[10px] text-slate-300 outline-none focus:border-cyan-600"
      >
        {providers.length ? providers.map((provider) => (
          <option key={provider.provider_id} value={provider.provider_id} disabled={!provider.ready || (assistantSettings?.disclosure_mode === "local_only" && provider.network_access)}>
            {provider.label}{provider.ready ? "" : " · setup"}
          </option>
        )) : <option value="local_datascene">Datascene local</option>}
      </select>
      {availableTargets.length > 1 ? (
        <select
          aria-label="Assistant model or tool"
          value={targetId}
          onChange={(event) => setTargetId(event.target.value)}
          className="h-7 max-w-[9.5rem] rounded border border-slate-700 bg-black/30 px-1.5 text-[10px] text-slate-300 outline-none focus:border-cyan-600"
        >
          {availableTargets.map((target) => <option key={target} value={target}>{target}</option>)}
        </select>
      ) : null}
      <input
        aria-label="Ask Datascene"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={onKeyDown}
        onFocus={() => setOpen(true)}
        className="h-7 w-[clamp(12rem,22vw,25rem)] rounded border border-cyan-900/70 bg-black/30 px-2 text-[11px] text-slate-100 outline-none placeholder:text-slate-600 focus:border-cyan-500"
        placeholder="Ask Datascene…"
      />
      <button
        type="button"
        onClick={() => void attachCurrentTimeEvidence()}
        disabled={!analysisId || evidenceLoading}
        className="h-7 rounded border border-cyan-900/70 px-2 text-[10px] text-cyan-200 hover:bg-cyan-950/50 disabled:opacity-35"
        aria-label="Attach mature evidence at the current source time"
        title="Open the assistant and attach mature governed evidence at the current source time"
      >
        {evidenceLoading ? "…" : "Evidence"}
      </button>
      <button
        type="button"
        onClick={() => void submit()}
        disabled={!draft.trim() || loading || (modelId !== "local_datascene" && !availableTargets.includes(targetId))}
        className="h-7 rounded border border-cyan-800/70 px-2 text-[10px] uppercase tracking-wide text-cyan-100 hover:bg-cyan-950/60 disabled:opacity-35"
        aria-label="Send to Datascene assistant"
        title={requiresDisclosureAuthorization && !disclosureAuthorized ? "Review and authorize this network turn" : "Send to Datascene assistant"}
      >
        {loading ? "…" : "Send"}
      </button>
      <button
        type="button"
        onClick={openSettings}
        className="h-7 rounded border border-slate-800 px-2 text-[10px] text-slate-400 hover:border-slate-600 hover:text-slate-200"
      >
        Settings
      </button>

      {settingsOpen ? (
        <aside className="fixed right-4 top-16 z-[12010] flex max-h-[min(42rem,calc(100vh-5rem))] w-[min(30rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-md border border-slate-700 bg-[#101416] shadow-2xl shadow-black/80" aria-label="Datascene assistant settings" data-vaa1-assistant-settings="true">
          <header className="flex items-start justify-between gap-3 border-b border-slate-800 px-4 py-3"><div><div className="text-xs font-medium text-slate-100">Assistant settings</div><div className="mt-1 text-[9px] text-slate-500">Restrained controls for this analysis. Provider secrets are never shown here.</div></div><button type="button" onClick={() => setSettingsOpen(false)} className="text-slate-500 hover:text-white" aria-label="Close assistant settings">×</button></header>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-[10px]">
            {!analysisId ? <div className="rounded border border-amber-900/60 bg-amber-950/20 p-3 text-amber-200">Select an analysis to save assistant settings.</div> : !assistantSettings ? <div className="text-slate-500">Preparing safe defaults…</div> : <>
              {settingsLoadError ? <div className="flex items-start justify-between gap-3 rounded border border-amber-900/60 bg-amber-950/20 p-3 text-amber-200"><div><div className="font-medium">Saved settings could not be loaded</div><div className="mt-1 text-[9px] text-amber-300/80">Safe defaults are shown below. {settingsLoadError}</div></div><button type="button" onClick={() => void reloadSettings()} className="shrink-0 rounded border border-amber-800 px-2 py-1 text-[9px] hover:bg-amber-900/30">Retry</button></div> : null}
              <section><label className="text-[9px] uppercase tracking-wide text-slate-500">Model and provider</label><select value={assistantSettings.preferred_provider_id} onChange={(event) => { updateSetting("preferred_provider_id", event.target.value); setCapabilityStatus(""); }} className="mt-1 h-8 w-full rounded border border-slate-700 bg-black/30 px-2 text-slate-200">{providers.length ? providers.map((provider) => <option key={provider.provider_id} value={provider.provider_id} disabled={!provider.ready || (assistantSettings.disclosure_mode === "local_only" && provider.network_access)}>{provider.label} · {provider.ready ? (provider.network_access ? "network" : "local") : "setup required"}</option>) : <option value="local_datascene">Datascene local · local</option>}</select><div className="mt-1 flex items-center justify-between gap-2"><span className="text-[9px] text-slate-500">Unavailable providers remain fail-closed until their adapters and credentials are configured.</span><button type="button" onClick={() => void checkProviderCapabilities()} className="shrink-0 rounded border border-slate-700 px-2 py-1 text-[9px] text-slate-300">Check readiness</button></div>{capabilityStatus ? <div className="mt-1 break-words text-[9px] text-cyan-300">{capabilityStatus}</div> : null}</section>
              <section className="grid gap-3 sm:grid-cols-2"><label><span className="text-[9px] uppercase tracking-wide text-slate-500">Disclosure</span><select value={assistantSettings.disclosure_mode} onChange={(event) => { const value = event.target.value as AiToolsAssistantSettings["disclosure_mode"]; updateSetting("disclosure_mode", value); if (value === "local_only") updateSetting("preferred_provider_id", "local_datascene"); }} className="mt-1 h-8 w-full rounded border border-slate-700 bg-black/30 px-2 text-slate-200"><option value="local_only">Local only</option><option value="authorize_each_network_turn">Authorize each network turn</option></select></label><label><span className="text-[9px] uppercase tracking-wide text-slate-500">Retention</span><select value={assistantSettings.retention} onChange={(event) => updateSetting("retention", event.target.value as AiToolsAssistantSettings["retention"])} className="mt-1 h-8 w-full rounded border border-slate-700 bg-black/30 px-2 text-slate-200"><option value="session">Session only</option><option value="project">With analysis</option><option value="until_withdrawn">Until withdrawn</option></select></label></section>
              <section><label className="text-[9px] uppercase tracking-wide text-slate-500">Learning consent</label><select value={assistantSettings.learning_consent} onChange={(event) => updateSetting("learning_consent", event.target.value as AiToolsAssistantSettings["learning_consent"])} className="mt-1 h-8 w-full rounded border border-slate-700 bg-black/30 px-2 text-slate-200"><option value="none">No learning projection</option><option value="confirmed_decisions_only">Confirmed decisions only</option><option value="user_needs_with_consent">Confirmed decisions + user-needs consent</option></select><div className="mt-1 text-[9px] text-slate-500">Raw traffic, model responses, rejected candidates, and unsupported deductions remain excluded.</div></section>
              <section className="rounded border border-slate-800 bg-black/15 p-3" data-vaa1-communication-consent="true"><div className="flex items-start justify-between gap-3"><div><div className="text-[9px] uppercase tracking-wide text-slate-500">Questions and communication</div><div className="mt-1 text-[10px] text-slate-200">User-needs research · {communicationConsent?.consent_status.replaceAll("_", " ") || "not requested"}</div></div><span className="rounded border border-slate-800 px-2 py-1 text-[8px] text-slate-500">Raw text is never learning material</span></div><p className="mt-2 text-[9px] leading-relaxed text-slate-500">Questions may be retained to deliver the analysis under the retention choice above. Learning about user needs is a separate purpose and requires explicit consent; only a later confirmed abstraction may be projected.</p><div className="mt-2 flex flex-wrap gap-1.5"><button type="button" onClick={() => void updateCommunicationConsent("granted")} disabled={consentSaving || communicationConsent?.consent_status === "granted"} className="rounded border border-emerald-800 px-2 py-1 text-[9px] text-emerald-200 disabled:opacity-35">Allow user-needs research</button><button type="button" onClick={() => void updateCommunicationConsent("withdrawn")} disabled={consentSaving || communicationConsent?.consent_status !== "granted"} className="rounded border border-amber-900 px-2 py-1 text-[9px] text-amber-300 disabled:opacity-35">Withdraw consent</button><button type="button" onClick={() => void deleteUserCommunications()} disabled={consentSaving} className="rounded border border-rose-900 px-2 py-1 text-[9px] text-rose-300 disabled:opacity-35">{deletionArmed ? "Confirm governed deletion" : "Delete retained questions"}</button>{deletionArmed ? <button type="button" onClick={() => setDeletionArmed(false)} className="px-2 py-1 text-[9px] text-slate-500">Cancel</button> : null}</div>{communicationConsent?.updated_at ? <div className="mt-2 text-[8px] text-slate-600">Consent record: {communicationConsent.consent_id} · {new Date(communicationConsent.updated_at).toLocaleString()}</div> : null}</section>
              <section><div className="text-[9px] uppercase tracking-wide text-slate-500">Cost limits · EUR</div><div className="mt-1 grid grid-cols-2 gap-3"><label className="text-slate-400">Per turn<input type="number" min="0" step="0.01" value={assistantSettings.cost_limits.per_turn} onChange={(event) => updateSetting("cost_limits", { ...assistantSettings.cost_limits, per_turn: Math.max(0, Number(event.target.value) || 0) })} className="mt-1 h-8 w-full rounded border border-slate-700 bg-black/30 px-2 text-slate-200" /></label><label className="text-slate-400">Monthly<input type="number" min="0" step="1" value={assistantSettings.cost_limits.monthly} onChange={(event) => updateSetting("cost_limits", { ...assistantSettings.cost_limits, monthly: Math.max(0, Number(event.target.value) || 0) })} className="mt-1 h-8 w-full rounded border border-slate-700 bg-black/30 px-2 text-slate-200" /></label></div><div className="mt-1 text-[9px] text-slate-500">Limits become executable when network provider adapters are enabled.</div></section>
              <section><div className="text-[9px] uppercase tracking-wide text-slate-500">Audit</div><div className="mt-2 space-y-2">{[["retain_receipts", "Include disclosure and traffic receipts in audit export"], ["retain_prompts_with_analysis", "Retain prompts with the analysis"], ["export_enabled", "Allow governed audit export"]].map(([key, label]) => <label key={key} className="flex items-center gap-2 text-slate-300"><input type="checkbox" checked={assistantSettings.audit[key as keyof typeof assistantSettings.audit]} onChange={(event) => updateSetting("audit", { ...assistantSettings.audit, [key]: event.target.checked })} />{label}</label>)}</div><div className="mt-1 text-[9px] text-slate-500">Content-free transport receipts remain mandatory governance records; this option controls audit export inclusion.</div></section>
              <div className="rounded border border-emerald-950 bg-emerald-950/10 p-2 text-[9px] text-emerald-300">Direct model writes remain disabled. Only explicit analyst confirmation may promote a proposal through the canonical decision ledger.</div>
            </>}
          </div>
          <footer className="flex items-center justify-between gap-3 border-t border-slate-800 px-4 py-3"><span className="text-[9px] text-slate-500">{settingsMessage}</span><button type="button" onClick={() => void saveSettings()} disabled={!assistantSettings || !analysisId || settingsSaving} className="rounded border border-cyan-800 px-3 py-1.5 text-[10px] text-cyan-100 disabled:opacity-35">{settingsSaving ? "Saving…" : "Save settings"}</button></footer>
        </aside>
      ) : null}

      {open ? (
        <aside className="fixed right-4 top-16 z-[12000] flex max-h-[min(38rem,calc(100vh-5rem))] w-[min(28rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-md border border-cyan-900/70 bg-[#101416] shadow-2xl shadow-black/80" aria-label="Datascene assistant conversation">
          <div className="border-b border-cyan-950/70 px-3 py-2.5">
            <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-100">Datascene assistant</div>
              <div className="mt-0.5 truncate text-[9px] text-slate-500">
                {analysisId ? `${analysisId} · ${formatPreciseSourceTime(cursor)}` : "No analysis selected"}
              </div>
            </div>
              <button type="button" onClick={() => setOpen(false)} className="shrink-0 rounded px-2 py-1 text-[10px] text-slate-400 hover:bg-white/5 hover:text-white" aria-label="Close conversation">×</button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1 border-t border-slate-900 pt-2">
              {analysisId ? <button type="button" onClick={() => setRecordOpen((value) => !value)} className="rounded px-2 py-1 text-[10px] text-emerald-400 hover:bg-white/5 hover:text-emerald-200" aria-expanded={recordOpen}>Analysis record</button> : null}
              {analysisId ? <button type="button" onClick={() => setTrafficOpen((value) => !value)} className="rounded px-2 py-1 text-[10px] text-cyan-400 hover:bg-white/5 hover:text-cyan-200" aria-expanded={trafficOpen}>Traffic{trafficRecord?.records.length ? ` · ${trafficRecord.records.length}` : ""}</button> : null}
              {analysisId ? <button type="button" onClick={() => setWorkflowReviewOpen((value) => !value)} className="rounded px-2 py-1 text-[10px] text-sky-400 hover:bg-white/5 hover:text-sky-200" aria-expanded={workflowReviewOpen}>Workflow review{workflowResults.length ? ` · ${workflowResults.length}` : ""}</button> : null}
              {analysisId ? <button type="button" onClick={() => setReviewOpen((value) => !value)} className="rounded px-2 py-1 text-[10px] text-violet-400 hover:bg-white/5 hover:text-violet-200" aria-expanded={reviewOpen}>Review cohorts{reviewRecord?.cohorts.length ? ` · ${reviewRecord.cohorts.length}` : ""}</button> : null}
              {messages.length ? <button type="button" onClick={clearThread} className="rounded px-2 py-1 text-[10px] text-slate-400 hover:bg-white/5 hover:text-white" title="Clear this local view. The analysis audit record is retained.">Clear view</button> : null}
              <button type="button" onClick={openSettings} className="rounded px-2 py-1 text-[10px] text-slate-400 hover:bg-white/5 hover:text-white">Settings</button>
            </div>
          </div>
          <div className="min-h-32 flex-1 space-y-3 overflow-y-auto p-3 text-[11px]">
            <section className={`rounded border p-2 ${requiresDisclosureAuthorization ? "border-amber-900/70 bg-amber-950/10" : "border-slate-800 bg-black/15"}`} data-vaa1-assistant-disclosure-preview="true">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[9px] uppercase tracking-[0.12em] text-slate-400">Disclosure preview</div>
                  <div className="mt-0.5 text-[10px] text-slate-200">
                    {requiresDisclosureAuthorization
                      ? `Networked · ${selectedProvider?.destinations.join(", ") || "external destination"}`
                      : "Local processing · no network disclosure"}
                  </div>
                </div>
                <span className="rounded border border-slate-800 px-2 py-1 text-[9px] text-slate-500">{attachments.length} evidence record{attachments.length === 1 ? "" : "s"}</span>
              </div>
              {analysisId ? <button type="button" onClick={() => void attachCurrentTimeEvidence()} disabled={evidenceLoading} className="mt-2 rounded border border-cyan-800 px-2 py-1 text-[9px] text-cyan-200 hover:bg-cyan-950/40 disabled:opacity-40" data-vaa1-assistant-attach-current-evidence="true">{evidenceLoading ? "Resolving mature evidence…" : `Attach mature evidence at ${formatPreciseSourceTime(cursor)}`}</button> : null}
              {evidenceStatus ? <div className="mt-1.5 text-[9px] leading-relaxed text-cyan-300" role="status">{evidenceStatus}</div> : null}
              {requiresDisclosureAuthorization ? (
                <label className="mt-2 flex cursor-pointer items-start gap-2 border-t border-amber-900/30 pt-2 text-[9px] text-amber-200">
                  <input type="checkbox" checked={disclosureAuthorized} onChange={(event) => setDisclosureAuthorized(event.target.checked)} className="mt-0.5" />
                  <span>Authorize this exact context for this turn only. Changing the model, source position, or attachments requires a new authorization.</span>
                </label>
              ) : null}
            </section>
            {recordOpen ? (
              <section className="rounded border border-emerald-900/60 bg-emerald-950/10 p-2" data-vaa1-assistant-analysis-record="true">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[9px] uppercase tracking-[0.12em] text-emerald-300/80">Analysis conversation record</div>
                    <div className="mt-0.5 text-[9px] text-slate-500">{durableRecord?.turns.length || 0} durable turns · noncanonical</div>
                  </div>
                  <button type="button" onClick={exportAnalysisRecord} disabled={!durableRecord?.turns.length} className="rounded border border-emerald-900/70 px-2 py-1 text-[9px] text-emerald-300 disabled:opacity-35">Export JSON</button>
                </div>
                <div className="mt-2 max-h-64 space-y-1.5 overflow-y-auto">
                  {durableRecord?.turns.length ? durableRecord.turns.map((turn) => {
                    const sourceTime = turnSourceTime(turn);
                    return (
                      <details key={turn.turn_id} className="rounded border border-slate-800 bg-black/20 p-2">
                        <summary className="cursor-pointer list-none text-[10px] text-slate-200">
                          <span className="mr-2 text-emerald-400">{turn.response.claim_status.replaceAll("_", " ")}</span>
                          {turn.prompt}
                        </summary>
                        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-[9px] text-slate-500">
                          <dt>Recorded</dt><dd>{new Date(turn.recorded_at).toLocaleString()}</dd>
                          <dt>Model</dt><dd>{turn.response.model_id}</dd>
                          <dt>Scope</dt><dd>{String(turn.context.scope?.level || "unknown")}</dd>
                          <dt>Evidence</dt><dd>{turn.evidence_refs.length} refs</dd>
                          <dt>Authority</dt><dd>proposal · analyst confirmation required</dd>
                        </dl>
                        <div className="mt-2 flex gap-2">
                          {sourceTime !== null ? <button type="button" onClick={() => openVideoAtTime(turn.analysis_id, sourceTime)} className="text-[9px] text-cyan-300 hover:text-white">Open source</button> : null}
                          <button type="button" onClick={() => openTurnTraceback(turn)} className="text-[9px] text-amber-300 hover:text-white">Open traceback</button>
                        </div>
                      </details>
                    );
                  }) : <div className="rounded border border-dashed border-slate-800 p-3 text-[9px] text-slate-500">No durable turns recorded for this analysis.</div>}
                </div>
              </section>
            ) : null}
            {trafficOpen ? (
              <section className="rounded border border-cyan-900/60 bg-cyan-950/10 p-2" data-vaa1-assistant-traffic-record="true">
                <div className="text-[9px] uppercase tracking-[0.12em] text-cyan-300/80">Transport provenance</div>
                <div className="mt-0.5 text-[9px] text-slate-500">Content-free receipts · raw request and response bodies are not retained here or used for learning.</div>
                <div className="mt-2 max-h-52 space-y-1.5 overflow-y-auto">
                  {trafficRecord?.records.length ? [...trafficRecord.records].reverse().map((record) => (
                    <details key={record.traffic_id} className="rounded border border-slate-800 bg-black/20 p-2">
                      <summary className="cursor-pointer list-none text-[10px] text-slate-200">{record.provider_id} · {record.response_state} · {record.duration_ms.toFixed(1)} ms</summary>
                      <div className="mt-2 space-y-1 break-all text-[9px] text-slate-500"><div>Correlation: {record.correlation_id}</div><div>Destination: {record.destination} · {record.channel}</div><div>Request: {record.request_digest}</div>{record.response_digest ? <div>Response: {record.response_digest}</div> : null}<div>Disclosed records: {record.disclosed_record_refs.length}</div></div>
                    </details>
                  )) : <div className="text-[9px] text-slate-600">No assistant transport attempts are recorded yet.</div>}
                </div>
              </section>
            ) : null}
            {workflowReviewOpen ? (
              <section className="rounded border border-sky-900/60 bg-sky-950/10 p-2" data-vaa1-assistant-workflow-review="true">
                <div className="text-[9px] uppercase tracking-[0.12em] text-sky-300/80">Assistant workflow proposals</div>
                <div className="mt-1 text-[9px] text-slate-500">Review bounded results here. Clustered results use the same bulk-decision and member-exception model as exploratory clustering.</div>
                <div className="mt-2 space-y-2">
                  {workflowResults.length ? [...workflowResults].reverse().map((result) => {
                    const exceptions = workflowExceptions[result.result_id] || [];
                    const terminal = result.review_state === "confirmed" || result.review_state === "rejected";
                    const markdown = typeof result.output.markdown === "string" ? result.output.markdown : "";
                    return (
                      <article key={result.result_id} className="rounded border border-slate-800 bg-black/20 p-2">
                        <div className="flex items-start justify-between gap-2">
                          <div><div className="text-[10px] font-medium text-slate-100">{result.role.replaceAll("_", " ")}</div><div className="mt-0.5 text-[9px] text-sky-300">{(result.review_state || result.maturity).replaceAll("_", " ")}{result.review_mode === "cohort" ? ` · ${result.review_members?.length || 0} members` : " · single result"}</div></div>
                          <span className="rounded border border-slate-800 px-1.5 py-0.5 text-[8px] text-slate-500">{result.clustering_alignment?.review_layer?.replaceAll("_", " ") || "proposal"}</span>
                        </div>
                        {markdown ? <pre className="mt-2 max-h-28 overflow-auto whitespace-pre-wrap rounded border border-slate-800 bg-black/20 p-2 font-sans text-[9px] leading-relaxed text-slate-300">{markdown}</pre> : <pre className="mt-2 max-h-28 overflow-auto whitespace-pre-wrap rounded border border-slate-800 bg-black/20 p-2 text-[9px] text-slate-400">{JSON.stringify(result.output, null, 2)}</pre>}
                        {result.review_mode === "cohort" && result.review_members?.length ? (
                          <details className="mt-2"><summary className="cursor-pointer text-[9px] text-slate-400">Cohort members and exceptions · {(result.review_members.length - exceptions.length)} selected</summary><div className="mt-1 grid gap-1">{result.review_members.map((member) => { const excluded = exceptions.includes(member.member_id); return <label key={member.member_id} className="flex items-center gap-2 text-[9px] text-slate-400"><input type="checkbox" checked={!excluded} disabled={terminal} onChange={() => setWorkflowExceptions((current) => ({ ...current, [result.result_id]: excluded ? (current[result.result_id] || []).filter((id) => id !== member.member_id) : [...(current[result.result_id] || []), member.member_id] }))} /><span>{member.label}</span></label>; })}</div></details>
                        ) : null}
                        {workflowEditId === result.result_id ? <div className="mt-2"><textarea value={workflowEditText} onChange={(event) => setWorkflowEditText(event.target.value)} rows={8} className="w-full rounded border border-slate-700 bg-black/30 p-2 font-mono text-[9px] text-slate-200 outline-none focus:border-cyan-700" aria-label={`Edit ${result.role} output`} /><div className="mt-1 flex gap-1.5"><button type="button" onClick={() => void decideWorkflowResult(result, "edit")} disabled={Boolean(workflowReviewLoading)} className="rounded border border-cyan-800 px-2 py-1 text-[9px] text-cyan-200 disabled:opacity-35">Save edit</button><button type="button" onClick={() => { setWorkflowEditId(""); setWorkflowEditText(""); }} className="rounded border border-slate-700 px-2 py-1 text-[9px] text-slate-400">Cancel</button></div></div> : null}
                        <div className="mt-2 flex flex-wrap gap-1.5 border-t border-white/5 pt-2">
                          <button type="button" onClick={() => void decideWorkflowResult(result, "confirm")} disabled={Boolean(workflowReviewLoading) || terminal} className="rounded border border-emerald-800 px-2 py-1 text-[9px] text-emerald-200 disabled:opacity-35">Confirm{result.review_mode === "cohort" ? " selected" : ""}</button>
                          {result.review_mode === "cohort" ? <><button type="button" onClick={() => void decideWorkflowResult(result, "keep_corroborated")} disabled={Boolean(workflowReviewLoading) || terminal} className="rounded border border-violet-800 px-2 py-1 text-[9px] text-violet-200 disabled:opacity-35">Keep second-best</button><button type="button" onClick={() => void decideWorkflowResult(result, "demote_candidate")} disabled={Boolean(workflowReviewLoading) || terminal} className="rounded border border-slate-700 px-2 py-1 text-[9px] text-slate-300 disabled:opacity-35">Demote</button></> : null}
                          <button type="button" onClick={() => void decideWorkflowResult(result, "reject")} disabled={Boolean(workflowReviewLoading) || terminal} className="rounded border border-rose-900 px-2 py-1 text-[9px] text-rose-300 disabled:opacity-35">Reject</button>
                          <button type="button" onClick={() => { setWorkflowEditId(result.result_id); setWorkflowEditText(JSON.stringify(result.output, null, 2)); }} disabled={Boolean(workflowReviewLoading) || terminal} className="rounded border border-slate-700 px-2 py-1 text-[9px] text-slate-300 disabled:opacity-35">Edit</button>
                          <button type="button" onClick={() => openWorkflowSource(result)} className="px-1 text-[9px] text-cyan-300 hover:text-white">Open source</button><button type="button" onClick={() => openWorkflowTraceback(result)} className="px-1 text-[9px] text-amber-300 hover:text-white">Open traceback</button>
                        </div>
                        {result.canonical_projection_ref ? <div className="mt-2 break-all text-[8px] text-emerald-400">Canonical decision: {result.canonical_projection_ref}</div> : null}
                        {result.learning_projection_status ? <div className={`mt-1 break-all text-[8px] ${result.learning_projection_status === "projected" ? "text-cyan-400" : "text-slate-500"}`}>Learning projection: {result.learning_projection_status.replaceAll("_", " ")}{result.learning_projection_refs?.length ? ` · ${result.learning_projection_refs.length} governed target${result.learning_projection_refs.length === 1 ? "" : "s"}` : ""}</div> : null}
                      </article>
                    );
                  }) : <div className="rounded border border-dashed border-slate-800 p-3 text-[9px] text-slate-500">No completed assistant workflow proposals are awaiting review.</div>}
                </div>
              </section>
            ) : null}
            {reviewOpen ? (
              <section className="rounded border border-violet-900/60 bg-violet-950/10 p-2" data-vaa1-assistant-review-cohorts="true">
                <div className="flex items-center justify-between gap-2"><div className="text-[9px] uppercase tracking-[0.12em] text-violet-300/80">Interpretation cohorts · second-best layer</div><button type="button" onClick={() => void prepareProjections()} disabled={Boolean(reviewLoadingId)} className="rounded border border-cyan-900 px-2 py-1 text-[9px] text-cyan-300 disabled:opacity-35">Prepare Scene Card/report proposals</button></div>
                <div className="mt-1 text-[9px] text-slate-500">Confirm, retain, demote, or reject a source-linked cohort. Untick outliers before applying a decision.</div>
                <div className="mt-2 space-y-2">
                  {reviewRecord?.cohorts.length ? reviewRecord.cohorts.map((cohort) => (
                    <article key={cohort.cohort_id} className="rounded border border-slate-800 bg-black/20 p-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[10px] font-medium text-slate-100">{cohort.label}</div>
                          <div className="mt-0.5 text-[9px] text-violet-300">{cohort.member_count} nodes · {cohort.maturity.replaceAll("_", " ")}</div>
                        </div>
                        <button type="button" onClick={() => openCohortTraceback(cohort)} className="text-[9px] text-amber-300 hover:text-white">Traceback</button>
                      </div>
                      {cohort.prosaic_interpretation ? <p className="mt-2 text-[10px] leading-relaxed text-slate-300">{cohort.prosaic_interpretation}</p> : null}
                      <div className="mt-1 text-[9px] text-slate-500">Lenses: {cohort.lens_refs.join(", ") || "not supplied"} · Targets: {cohort.target_surfaces.join(", ") || "analysis record"}</div>
                      {cohort.members.length > 1 ? (
                        <details className="mt-2">
                          <summary className="cursor-pointer text-[9px] text-slate-400">Members and exceptions</summary>
                          <div className="mt-1 grid gap-1">
                            {cohort.members.map((member) => {
                              const excluded = (reviewExceptions[cohort.cohort_id] || []).includes(member.candidate_id);
                              return <label key={member.candidate_id} className="flex items-center gap-2 text-[9px] text-slate-400"><input type="checkbox" checked={!excluded} onChange={() => setReviewExceptions((current) => ({ ...current, [cohort.cohort_id]: excluded ? (current[cohort.cohort_id] || []).filter((id) => id !== member.candidate_id) : [...(current[cohort.cohort_id] || []), member.candidate_id] }))} /><span>{member.label || member.candidate_id}</span></label>;
                            })}
                          </div>
                        </details>
                      ) : null}
                      <div className="mt-2 flex flex-wrap gap-1.5 border-t border-white/5 pt-2">
                        <button type="button" onClick={() => void decideCohort(cohort, "promote_confirmed")} disabled={Boolean(reviewLoadingId)} className="rounded border border-emerald-800 px-2 py-1 text-[9px] text-emerald-200 disabled:opacity-35">Confirm cohort</button>
                        <button type="button" onClick={() => void decideCohort(cohort, "keep_corroborated")} disabled={Boolean(reviewLoadingId)} className="rounded border border-violet-800 px-2 py-1 text-[9px] text-violet-200 disabled:opacity-35">Keep second-best</button>
                        <button type="button" onClick={() => void decideCohort(cohort, "demote_candidate")} disabled={Boolean(reviewLoadingId)} className="rounded border border-slate-700 px-2 py-1 text-[9px] text-slate-300 disabled:opacity-35">Demote</button>
                        <button type="button" onClick={() => void decideCohort(cohort, "reject")} disabled={Boolean(reviewLoadingId)} className="rounded border border-rose-900 px-2 py-1 text-[9px] text-rose-300 disabled:opacity-35">Reject</button>
                      </div>
                    </article>
                  )) : <div className="rounded border border-dashed border-slate-800 p-3 text-[9px] text-slate-500">No AI-supported interpretation cohorts have been staged for this analysis.</div>}
                </div>
                {projectionRecord?.projections.length ? <div className="mt-3 border-t border-violet-900/40 pt-2"><div className="text-[9px] uppercase tracking-[0.12em] text-cyan-300/80">Governed projection proposals</div><div className="mt-2 space-y-1.5">{projectionRecord.projections.map((projection) => <article key={projection.projection_id} className="rounded border border-slate-800 bg-black/20 p-2"><div className="flex justify-between gap-2"><span className="text-[9px] text-cyan-300">{projection.target_ref}</span><span className="text-[9px] text-slate-500">{projection.maturity.replaceAll("_", " ")}</span></div><p className="mt-1 text-[10px] leading-relaxed text-slate-300">{projection.proposed_text}</p><div className="mt-1 text-[9px] text-slate-500">{projection.evidence_refs.length} evidence refs · {projection.lens_refs.length} lenses · overlay only</div><div className="mt-2 flex gap-1.5"><button type="button" onClick={() => void decideProjection(projection, "approve_overlay")} disabled={Boolean(reviewLoadingId) || projection.source_cohort_maturity !== "analyst_confirmed"} className="rounded border border-emerald-800 px-2 py-1 text-[9px] text-emerald-200 disabled:opacity-35">Approve overlay</button><button type="button" onClick={() => void decideProjection(projection, "keep_proposed")} disabled={Boolean(reviewLoadingId)} className="rounded border border-slate-700 px-2 py-1 text-[9px] text-slate-300 disabled:opacity-35">Keep proposal</button><button type="button" onClick={() => void decideProjection(projection, "reject")} disabled={Boolean(reviewLoadingId)} className="rounded border border-rose-900 px-2 py-1 text-[9px] text-rose-300 disabled:opacity-35">Reject</button></div></article>)}</div></div> : null}
              </section>
            ) : null}
            {attachments.length ? (
              <div className="rounded border border-cyan-950/70 bg-cyan-950/10 p-2" data-vaa1-assistant-context-tray="true">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[9px] uppercase tracking-[0.12em] text-cyan-300/70">Attached context · {attachments.length}</div>
                  <button type="button" onClick={() => persistAttachments([])} className="text-[9px] text-slate-500 hover:text-white">Clear context</button>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {attachments.map((attachment) => (
                    <span key={attachment.ref} className="inline-flex max-w-full items-center gap-1.5 rounded border border-cyan-900/60 bg-black/20 px-2 py-1 text-[9px] text-slate-300" title={attachment.content || attachment.ref}>
                      <span className="text-cyan-500">{attachment.kind.replaceAll("_", " ")}</span>
                      <span className="max-w-48 truncate">{attachment.label}</span>
                      {attachmentActions(attachment)}
                      <button type="button" onClick={() => removeAttachment(attachment.ref)} className="ml-1 text-slate-600 hover:text-white" aria-label={`Remove ${attachment.label}`}>×</button>
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
            {!messages.length ? (
              <div className="rounded border border-slate-800 bg-black/15 p-3 text-slate-500">
                Ask about the active analysis or source position. Context is attached explicitly when you send.
              </div>
            ) : messages.map((message) => (
              <div
                key={message.id}
                className={message.role === "user"
                  ? "ml-8 rounded border border-cyan-900/60 bg-cyan-950/20 p-3 text-slate-200"
                  : `mr-8 rounded border p-3 ${message.state === "failed" ? "border-amber-800/60 bg-amber-950/20 text-amber-200" : "border-slate-800 bg-black/20 text-slate-200"}`}
              >
                <div>{message.text}</div>
                <div className="mt-2 flex flex-wrap gap-x-2 text-[9px] text-slate-500">
                  <span>{new Date(message.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                  {message.analysisId ? <span>{formatPreciseSourceTime(message.sourceTime || 0)}</span> : null}
                  {message.evidenceRefs.length ? <span>{message.evidenceRefs.length} context refs</span> : null}
                  {message.role === "assistant" && message.resolvedEvidenceCount ? <span className="text-cyan-400">{message.resolvedEvidenceCount} resolved records</span> : null}
                  {message.role === "assistant" ? <span>proposal only · no Master Schema change</span> : null}
                  {message.recorded ? <span className="text-emerald-400" title={message.analysisRecordRef}>recorded with analysis</span> : null}
                </div>
                {message.attachments?.length ? (
                  <div className="mt-2 flex flex-wrap gap-1.5 border-t border-white/5 pt-2" data-vaa1-assistant-traceability="true">
                    {message.attachments.map((attachment) => (
                      <span key={`${message.id}-${attachment.ref}`} className="inline-flex items-center gap-1.5 rounded border border-slate-800 px-2 py-1 text-[9px] text-slate-400">
                        <span className="max-w-36 truncate">{attachment.label}</span>
                        {attachmentActions(attachment)}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
            {loading ? <div className="text-slate-500">Preparing the governed request…</div> : null}
            {error ? <div className="rounded border border-amber-800/60 bg-amber-950/20 p-3 text-amber-200">{error}</div> : null}
          </div>
          <div className="border-t border-cyan-950/70 p-2">
            <div className="flex gap-1.5">
              <input
                aria-label="Continue Datascene conversation"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={onKeyDown}
                className="h-8 min-w-0 flex-1 rounded border border-slate-700 bg-black/30 px-2 text-[11px] text-slate-100 outline-none placeholder:text-slate-600 focus:border-cyan-600"
                placeholder="Ask Datascene…"
              />
              <button type="button" onClick={() => void submit()} disabled={!draft.trim() || loading || (modelId !== "local_datascene" && !availableTargets.includes(targetId))} title={requiresDisclosureAuthorization && !disclosureAuthorized ? "Authorize this network turn above before sending" : "Send to Datascene assistant"} className="rounded border border-cyan-800 px-3 text-[10px] text-cyan-100 disabled:opacity-35">Send</button>
            </div>
          </div>
        </aside>
      ) : null}
    </div>
  );
}
