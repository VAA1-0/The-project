"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { API_CONFIG } from "@/lib/config";
import { activeProjectScopeId } from "@/lib/active-project-scope";
import { eventBus } from "@/lib/golden-layout-lib/eventBus";
import { publishSourceTime, subscribeSourceTime } from "@/lib/source-clock-events";

type Candidate = { id: string; label?: string; modality: string; eligibility: string; maturity_state?: string; authority?: string; source_maturity?: string; label_status?: string; temporal_scope?: { start?: number; start_seconds?: number; end?: number; end_seconds?: number }; visual_coordinates?: Record<string, number | string>; coordinate_provenance?: Record<string, string>; canonical_ref?: { artifact?: string; collection?: string; record_id?: string }; [key: string]: unknown };
type BoardEvidence = Candidate & { maturity_state: string };
type BoardClaim = { id: string; statement: string; evidence_refs: string[]; maturity_state: string; perspective_profile?: Record<string, { value?: string }>; created_by_analyst_id?: string; active_decision_id?: string };
type Board = { revision: number; evidence: BoardEvidence[]; claims: BoardClaim[] };
type MediaProfileObservation = { label: string; value: unknown; status: string; unit?: string; method: string; source_artifact: string; qualification?: string; maturity?: string; authority?: string; temporal_scope?: { start: number; end: number } };
type MediaProfileFamily = { family_id: string; label: string; observations: MediaProfileObservation[] };
type TimedMediaObservation = { family_id: string; start?: number; end?: number; label: string; values: Record<string, unknown>; source_artifact: string; status: string };
type SceneMediaComparison = { scene_id: string; label: string; start: number; end: number; metrics: Record<string, number>; change_from_previous: Record<string, number>; shot_size_distribution: Record<string, number>; transition_candidates: number; discontinuity_candidates: string[]; status: string; qualification: string };
type MediaProfile = { schema: string; families: MediaProfileFamily[]; timestamped_observations: TimedMediaObservation[]; scene_comparisons: SceneMediaComparison[]; summary: { families: number; fields: number; available_fields: number; timestamped_observations: number; scene_comparisons?: number; discontinuity_candidates?: number }; qualification: string };
type MediaLens = { status: string; board_revision: number; limitations: string[]; summary: { evidence: number; claims: number; confirmed_evidence: number; source_time_anchored: number; visual: number; coordinate_anchored: number }; profile: { media: MediaProfile }; evidence: BoardEvidence[]; claims: BoardClaim[] };
type CommunicationPresenter = { label: string; status: string; confidence?: number; source_artifact?: string; qualification?: string; selection_reason?: string; rejected_layers?: string[] };
type CommunicationInputTraceback = { text?: { selected_layer?: string; selection_reason?: string; rejected_layers?: string[]; source_artifact?: string }; presenter?: CommunicationPresenter };
type CommunicationRecord = { record_id: string; start: number; end: number; text?: unknown; presenter?: CommunicationPresenter; class: string; rationale?: string; producer?: string; input_traceback?: CommunicationInputTraceback; source_artifact: string; source_pointer?: { text_range?: { start_char?: number; end_char?: number } }; temporal_anchor_valid?: boolean; review_state: string; truth_status?: string; source_text?: string; target_text?: string; process_type?: string; participants?: unknown; mood?: string; modality?: unknown; theme?: string; accounts?: unknown; [key: string]: unknown };
type CommunicationUtterance = { utterance_id: string; start: number; end: number; text: string; speaker_id: string; presenter?: CommunicationPresenter; speech_act: string; argument_role: string; epistemic_status: string; truth_status: string; source_artifact: string; temporal_anchor_valid?: boolean; source_pointer?: { text_range?: { start_char?: number; end_char?: number } } };
type ArgumentGraph = { schema: string; nodes: Array<{ node_id: string; text: string; speaker_id: string; presenter?: CommunicationPresenter; temporal_scope: { start: number; end: number }; speech_act: string; argument_role: string; epistemic_status: string; truth_status: string; review_state: string; method?: string; temporal_anchor_valid?: boolean; source_pointer?: { text_range?: { start_char?: number; end_char?: number } } }>; edges: Array<{ edge_id: string; source_node_id: string; target_node_id: string; relation: string; epistemic_status: string; independence: string; review_state: string }>; qualification: string };
type TopicOccurrence = { record_id: string; text: string; speaker_id?: string; narrative_agent_ids?: string[]; scene_ids?: string[]; temporal_scope?: { start?: number; end?: number }; temporal_anchor_valid?: boolean; source_pointer?: { source_id?: string; source_version_id?: string; text_range?: { text_version_id?: string; start_char?: number; end_char?: number } }; source_artifact?: string };
type TopicCandidate = { candidate_id: string; label: string; generated_label?: string; status: string; review_state?: string; review_correction_id?: string; thread_description?: string; review_note?: string; document_frequency: number; coverage_ratio: number; speaker_ids: string[]; narrative_agent_ids: string[]; occurrences: TopicOccurrence[]; qualification: string };
type TopicThreadDecision = "revise" | "confirm" | "reject";
type TopicThreadEdit = { label: string; description: string; reviewNote: string };
type ConfirmedTopic = { topic_id: string; label: string; definition: string; inclusion_criteria: string[]; exclusion_criteria: string[]; candidate_ids: string[]; decision_receipt_id: string; source_record_ids: string[]; occurrence_count: number; review_state: string; qualification: string };
type TopicAggregate = { aggregate_id: string; metric: string; subject_id: string; topic_candidate_id: string; topic_label: string; occurrence_count: number; source_record_ids: string[]; review_state: string; qualification: string };
type TopicModel = { schema: string; companion_schema_version: string; status: string; method: string; method_state: string; producer?: { producer_id: string; source_artifact?: string | null; artifact_sha256?: string | null; fallback_used: boolean; reason?: string }; candidate_policy?: { schema: string; phrase_precedence: string; proper_name_policy: string; low_information_policy: string; excluded_count: number }; excluded_candidates?: Array<{ candidate_id: string; label: string; reason: string; document_frequency: number; source_record_ids: string[] }>; corpus: { unit_count: number; token_count: number; source_linked: boolean }; topic_candidates: TopicCandidate[]; confirmed_topics?: ConfirmedTopic[]; aggregates: Record<string, string>; aggregate_records?: TopicAggregate[]; limitations: string[] };
type CommunicationProfile = { schema: string; ontology: { pack_id: string; version: string; source_crosswalk: string }; families: MediaProfileFamily[]; records_by_family: Record<string, CommunicationRecord[]>; utterances: CommunicationUtterance[]; argument_graph: ArgumentGraph; topic_model?: TopicModel; maturity_precedence?: { text: string[]; presenter: string[]; rule: string }; summary: { families: number; fields: number; available_fields: number; utterances: number; argument_nodes: number; argument_edges: number }; qualification: string };
type CommunicationLens = { status: string; board_revision: number; limitations: string[]; summary: { evidence: number; claims: number }; profile: { communication: CommunicationProfile } };
type TextSourceEntry = { source_key: string; title?: string; original_filename?: string; adapter_id?: string; admitted_at?: string; sentence_count?: number; canonical_codepoints?: number };
type TextSourceManifest = { schema: string; sources: TextSourceEntry[]; updated_at?: string };
type CanonicalTextSource = { source: { title?: string; original_sha256?: string }; representation: { text: string; codepoint_length?: number } };
type SelectedTextSource = { payload: CanonicalTextSource; startChar: number; endChar: number };
type BehavioralPoint = { name: string; x: number; y: number; confidence?: number; occluded?: boolean; velocity_x?: number; velocity_y?: number; movement?: number };
type BehavioralRecord = { record_id: string; family: string; label: string; source_interval: { start: number; end: number }; bbox?: { x: number; y: number; w: number; h: number }; keypoints?: BehavioralPoint[]; origin?: { x: number; y: number }; direction?: { x: number; y: number }; cone_degrees?: number; target?: { kind?: string; ref?: string; label?: string; intersection_state?: string }; subject_ref?: string; confidence?: number; authority: string; maturity: string; traceback_refs: string[]; qualification?: string; spatially_renderable?: boolean };
type BehavioralProfile = { schema: string; status: string; summary: { available_fields: number; measurement_count: number; source_timed: number; spatially_anchored: number; candidate_only: number; mature_confirmed?: number }; availability: Record<string, string>; families: Record<string, BehavioralRecord[]>; timeline: BehavioralRecord[]; governance: Record<string, unknown>; limitations: string[] };
type BehavioralLens = { status: string; board_revision: number; limitations: string[]; profile: { behavioral: BehavioralProfile } };

function hasOperationalTopicModel(lens?: CommunicationLens): boolean {
  return lens?.profile?.communication?.topic_model?.schema === "datascene.topic_model_projection.v2";
}

function formatSourceClock(value: number): string {
  if (!Number.isFinite(value) || value < 0) return "0:00";
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60);
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}
function communicationSourceLabel(row: { start: number; temporal_anchor_valid?: boolean; source_pointer?: { text_range?: { start_char?: number; end_char?: number } } }): string {
  return row.temporal_anchor_valid === false
    ? `Text ${row.source_pointer?.text_range?.start_char ?? "?"}–${row.source_pointer?.text_range?.end_char ?? "?"}`
    : `${Number(row.start || 0).toFixed(3)}s`;
}
type CandidateFilter = "all" | "coordinates" | "eligible" | "admitted" | "audio" | "visual";
type EvidenceScope = "all" | "characters" | "objects" | "audio";
const VISUAL_MODALITIES = new Set(["video", "image", "object", "pose", "gesture", "face", "scene", "graphics", "narrative_agent"]);
const CANDIDATE_PAGE_SIZE = 30;
const FORENSIC_REQUEST_TIMEOUT_MS = 180_000;
const RUNTIME_SESSION_KEY = "datascene.session";
const RUNTIME_SESSION_SCOPE_KEY = "datascene.session.scope";
type CandidateHydration = { candidates: Candidate[]; summary: { total: number; eligible: number; admitted: number; missing_visual_coordinates: number } };
const candidateHydrationCache = new Map<string, CandidateHydration>();
const inflightForensicRequests = new Map<string, Promise<unknown>>();

function readScopedRuntimeSession(scope: string): string {
  try {
    return sessionStorage.getItem(RUNTIME_SESSION_SCOPE_KEY) === scope
      ? sessionStorage.getItem(RUNTIME_SESSION_KEY) || ""
      : "";
  } catch {
    return "";
  }
}

function storeScopedRuntimeSession(token: string, scope: string): void {
  try {
    sessionStorage.setItem(RUNTIME_SESSION_KEY, token);
    sessionStorage.setItem(RUNTIME_SESSION_SCOPE_KEY, scope);
  } catch {
    // Storage can be unavailable in hardened browser profiles. The in-memory
    // React state remains sufficient for the current governed session.
  }
}

function clearScopedRuntimeSession(): void {
  try {
    sessionStorage.removeItem(RUNTIME_SESSION_KEY);
    sessionStorage.removeItem(RUNTIME_SESSION_SCOPE_KEY);
  } catch {
    // Treat unavailable storage as already cleared.
  }
}

async function forensicFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort("Datascene request timed out"), FORENSIC_REQUEST_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) throw new Error("The Datascene analysis service did not respond within 180 seconds.");
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

function PanelDropdown({ title, meta, children, initiallyOpen = false, onExpandedChange }: { title: string; meta?: string | number; children: ReactNode; initiallyOpen?: boolean; onExpandedChange?: (expanded: boolean) => void }) {
  const displayTitle = ({
    "Behavioral lens": "Behavioral Forensics",
    "Communications lens": "Communications Forensics",
    "Media lens": "Media Forensics",
  } as Record<string, string>)[title] || title;
  const [expanded, setExpanded] = useState(initiallyOpen || title === "Behavioral lens");
  return <details open={expanded} onToggle={event => { const next = event.currentTarget.open; setExpanded(next); onExpandedChange?.(next); }} className="mb-3 rounded border border-white/10 bg-black/15"><summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-3 font-semibold text-slate-200 hover:bg-white/[.03]"><span>{displayTitle}</span><span className="flex items-center gap-3 text-[10px] font-normal text-slate-500">{meta !== undefined && <span aria-live="polite">{meta}</span>}<span aria-hidden="true">{expanded ? "⌃" : "⌄"}</span></span></summary><div className="border-t border-white/10">{children}</div></details>;
}

function formatMediaValue(value: unknown, unit?: string) {
  if (value === null || value === undefined || value === "") return "Not available";
  const render = (item: unknown): string => {
    if (Array.isArray(item)) return item.map(render).join(", ");
    if (item && typeof item === "object") return Object.entries(item as Record<string, unknown>)
      .filter(([, nested]) => nested !== null && nested !== undefined && nested !== "")
      .map(([key, nested]) => `${key.replaceAll("_", " ")}: ${render(nested)}`)
      .join(" · ");
    if (typeof item === "boolean") return item ? "yes" : "no";
    return String(item);
  };
  const rendered = render(value);
  return unit ? `${rendered} ${unit}` : rendered;
}

function MediaProfileView({ profile, boardRevision, boardEvidence, claims, limitations, onSeek, onAdmit }: { profile: MediaProfile; boardRevision: number; boardEvidence: number; claims: number; limitations: string[]; onSeek: (seconds: number) => void; onAdmit: (family: MediaProfileFamily, observation: MediaProfileObservation, index: number) => void }) {
  return <div data-forensic-media-profile="true">
    <div className="border-b border-white/10 p-3"><div className="font-semibold text-violet-100">Media Profile</div><p className="mt-1 text-slate-400">Technical and aesthetic description of the source. Measurements remain distinct from qualified interpretations.</p><p className="mt-2 text-slate-500">{profile.summary.available_fields}/{profile.summary.fields} fields available · {profile.summary.timestamped_observations} timestamped observations</p></div>
    <div className="p-3">{profile.families.map(family => { const timed = profile.timestamped_observations.filter(row => row.family_id === family.family_id); return <details key={family.family_id} className="mb-2 rounded border border-white/10 bg-black/15"><summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-3 font-semibold text-slate-200"><span>{family.label}</span><span className="text-[10px] font-normal text-slate-500">{family.observations.filter(row => row.value !== null && row.value !== undefined).length}/{family.observations.length} available · {timed.length} timed</span></summary><div className="border-t border-white/10"><div className="grid grid-cols-[minmax(160px,0.8fr)_minmax(180px,1fr)_100px_minmax(180px,1fr)_90px] gap-2 border-b border-white/10 bg-[#17191c] px-3 py-2 text-[10px] uppercase tracking-wide text-slate-500"><span>Attribute</span><span>Value</span><span>Status</span><span>Method / qualification</span><span className="text-right">Action</span></div>{family.observations.map((observation, index) => <div key={`${family.family_id}:${observation.label}`} className="grid grid-cols-[minmax(160px,0.8fr)_minmax(180px,1fr)_100px_minmax(180px,1fr)_90px] gap-2 border-b border-white/5 px-3 py-2"><span className="text-slate-200">{observation.label}</span><span className="break-words font-mono text-slate-300">{formatMediaValue(observation.value, observation.unit)}</span><span className={observation.status === "measured" || observation.status === "confirmed" ? "text-emerald-300" : observation.status === "candidate" || observation.status === "partial" ? "text-amber-300" : "text-slate-500"}>{observation.status.replaceAll("_", " ")}{observation.maturity ? ` · ${observation.maturity}` : ""}</span><span className="text-slate-400"><span>{observation.method} · {observation.source_artifact}{observation.authority ? ` · ${observation.authority}` : ""}</span>{observation.qualification && <span className="mt-1 block text-slate-500">{observation.qualification}</span>}</span><span className="text-right">{observation.value !== null && observation.value !== undefined && <button className="rounded border border-cyan-400/30 px-2 py-1 text-cyan-100" onClick={() => onAdmit(family, observation, index)}>Add to board</button>}</span></div>)}{timed.length > 0 && <details className="m-3 rounded border border-white/10"><summary className="cursor-pointer p-2 text-slate-300">Timestamped observations · {timed.length}</summary><div className="max-h-72 overflow-auto border-t border-white/10">{timed.map((row, index) => <button key={`${row.family_id}:${row.start}:${index}`} className="grid w-full grid-cols-[90px_160px_1fr_140px] gap-2 border-b border-white/5 p-2 text-left hover:bg-white/[.03]" onClick={() => Number.isFinite(Number(row.start)) && onSeek(Number(row.start))}><span className="font-mono text-cyan-200">{Number(row.start || 0).toFixed(3)}s</span><span>{row.label}</span><span className="font-mono text-slate-300">{formatMediaValue(row.values)}</span><span className="text-slate-500">{row.source_artifact}</span></button>)}</div></details>}</div></details>; })}{profile.scene_comparisons?.length > 0 && <details className="rounded border border-white/10 bg-black/15"><summary className="flex cursor-pointer justify-between p-3 font-semibold text-slate-200"><span>Scene media comparisons</span><span className="text-[10px] font-normal text-slate-500">{profile.scene_comparisons.length} scenes · {profile.summary.discontinuity_candidates || 0} discontinuity candidates</span></summary><div className="max-h-[520px] overflow-auto border-t border-white/10"><div className="sticky top-0 grid grid-cols-[100px_150px_1fr_1fr_110px] gap-2 bg-[#17191c] p-2 text-[10px] uppercase text-slate-500"><span>Source time</span><span>Scene</span><span>Measured profile</span><span>Change / review</span><span>Transitions</span></div>{profile.scene_comparisons.map(scene => <button key={scene.scene_id} className="grid w-full grid-cols-[100px_150px_1fr_1fr_110px] gap-2 border-t border-white/5 p-2 text-left hover:bg-white/[.03]" onClick={() => onSeek(scene.start)}><span className="font-mono text-cyan-200">{scene.start.toFixed(3)}s</span><span>{scene.label}</span><span className="font-mono text-slate-300">{formatMediaValue({ ...scene.metrics, shot_sizes: formatMediaValue(scene.shot_size_distribution) })}</span><span className={scene.discontinuity_candidates.length ? "text-amber-300" : "text-slate-400"}>{scene.discontinuity_candidates.length ? scene.discontinuity_candidates.join(" · ") : formatMediaValue(scene.change_from_previous)}</span><span>{scene.transition_candidates}</span></button>)}</div></details>}</div>
    <details className="mx-3 mb-3 rounded border border-white/10"><summary className="cursor-pointer p-3 text-slate-300">Evidence Board projection</summary><div className="grid grid-cols-[180px_1fr] gap-2 border-t border-white/10 p-3"><span className="text-slate-500">Board revision</span><span>{boardRevision}</span><span className="text-slate-500">Admitted Media evidence</span><span>{boardEvidence}</span><span className="text-slate-500">Linked claims</span><span>{claims}</span></div></details>
    <div className="border-t border-white/10 p-3 text-slate-400">{profile.qualification}</div>
    {limitations.length > 0 && <details className="border-t border-white/10 p-3 text-slate-400"><summary className="cursor-pointer">Current limitations</summary><ul className="mt-2 list-disc pl-5">{limitations.map(item => <li key={item}>{item}</li>)}</ul></details>}
  </div>;
}

function CommunicationRecordRow({ familyId, row, knownCharacters, onSeek, onSavePresenter, onSaveAttributes }: { familyId: string; row: CommunicationRecord; knownCharacters: string[]; onSeek: (seconds: number) => void; onSavePresenter: (row: CommunicationRecord, presenter: string) => Promise<void>; onSaveAttributes: (familyId: string, row: CommunicationRecord, values: Partial<{ class: string; evidence: string; basis: string }>) => Promise<void> }) {
  const currentPresenter = row.presenter?.label || "Unattributed speaker";
  const currentEvidence = formatMediaValue(row.text || row.target_text || row.accounts || { process: row.process_type, participants: row.participants, mood: row.mood, modality: row.modality, theme: row.theme });
  const currentBasis = row.rationale || row.source_artifact;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(currentPresenter);
  const [classDraft, setClassDraft] = useState(row.class || "");
  const [evidenceDraft, setEvidenceDraft] = useState(currentEvidence);
  const [basisDraft, setBasisDraft] = useState(currentBasis);
  const [characterChoice, setCharacterChoice] = useState(knownCharacters.includes(currentPresenter) ? currentPresenter : "__open__");
  const [saving, setSaving] = useState(false);
  const openAttribute = () => { setDraft(currentPresenter); setClassDraft(row.class || ""); setEvidenceDraft(currentEvidence); setBasisDraft(currentBasis); setCharacterChoice(knownCharacters.includes(currentPresenter) ? currentPresenter : "__open__"); setEditing(true); };
  const dropEdit = () => { setDraft(currentPresenter); setClassDraft(row.class || ""); setEvidenceDraft(currentEvidence); setBasisDraft(currentBasis); setCharacterChoice(knownCharacters.includes(currentPresenter) ? currentPresenter : "__open__"); setEditing(false); };
  const saveEdit = async () => {
    const presenter = draft.trim();
    if (!presenter || saving) return;
    setSaving(true);
    try {
      if (presenter !== currentPresenter) await onSavePresenter(row, presenter);
      const changedAttributes = {
        ...(classDraft.trim() !== String(row.class || "").trim() ? { class: classDraft } : {}),
        ...(evidenceDraft.trim() !== currentEvidence.trim() ? { evidence: evidenceDraft } : {}),
        ...(basisDraft.trim() !== currentBasis.trim() ? { basis: basisDraft } : {}),
      };
      if (Object.keys(changedAttributes).length) await onSaveAttributes(familyId, row, changedAttributes);
      setEditing(false);
    }
    finally { setSaving(false); }
  };
  return <div data-communication-record={row.record_id} className="grid w-full grid-cols-[86px_150px_140px_minmax(240px,1fr)_minmax(180px,.8fr)_110px] gap-2 border-b border-white/5 p-2 text-left hover:bg-white/[.03]">
    <button disabled={row.temporal_anchor_valid === false} className="text-left font-mono text-cyan-200 enabled:hover:underline disabled:cursor-default" onClick={() => row.temporal_anchor_valid !== false && onSeek(Number(row.start || 0))}>{communicationSourceLabel(row)}</button>
    <span data-communication-presenter-editor="true">
      {editing ? <span className="block rounded border border-cyan-400/30 bg-black/30 p-1">
        <select autoFocus aria-label="Known characters" className="w-full rounded border border-white/15 bg-[#101113] px-2 py-1 text-slate-100 outline-none focus:border-cyan-300" value={characterChoice} onChange={event => { const value = event.target.value; setCharacterChoice(value); if (value !== "__open__") setDraft(value); }}>
          <option value="" disabled>Select known character</option>
          {knownCharacters.map(character => <option key={character} value={character}>{character}</option>)}
          <option value="__open__">Open field…</option>
        </select>
        {characterChoice === "__open__" && <input aria-label="Open presenter field" className="mt-1 w-full rounded border border-white/15 bg-[#101113] px-2 py-1 text-slate-100 outline-none focus:border-cyan-300" value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key === "Enter") void saveEdit(); if (event.key === "Escape") dropEdit(); }} placeholder="Enter a new character name" />}
      </span> : <span><span className="block text-slate-200">{currentPresenter}</span><span className="text-[10px] text-slate-500">{row.presenter?.status?.replaceAll("_", " ")}</span></span>}
    </span>
    <span className="text-amber-200">{editing ? <input aria-label="Class attribute" className="w-full rounded border border-white/15 bg-[#101113] px-2 py-1 text-slate-100" value={classDraft} onChange={event => setClassDraft(event.target.value)} /> : row.class?.replaceAll("_", " ")}</span>
    <span className="text-slate-200">{editing ? <textarea aria-label="Evidence attribute" className="min-h-14 w-full rounded border border-white/15 bg-[#101113] px-2 py-1 text-slate-100" value={evidenceDraft} onChange={event => setEvidenceDraft(event.target.value)} /> : currentEvidence}</span>
    <span className="text-slate-400">{editing ? <textarea aria-label="Basis attribute" className="min-h-14 w-full rounded border border-white/15 bg-[#101113] px-2 py-1 text-slate-100" value={basisDraft} onChange={event => setBasisDraft(event.target.value)} /> : currentBasis}</span>
    <span className="flex items-start justify-end gap-1">{editing ? <><button disabled={!draft.trim() || saving} className="rounded bg-cyan-700 px-2 py-1 text-white disabled:opacity-40" onClick={() => void saveEdit()}>{saving ? "Saving…" : "Save"}</button><button disabled={saving} className="rounded border border-white/15 px-2 py-1 text-slate-300 disabled:opacity-40" onClick={dropEdit}>Drop</button></> : <button className="rounded border border-cyan-400/30 px-2 py-1 text-cyan-100 hover:bg-cyan-400/10" title="Open data attribute" onClick={openAttribute}>Open</button>}</span>
  </div>;
}

function TopicCandidateView({ candidate, onSeek, onOpenText, onReview }: { candidate: TopicCandidate; onSeek: (seconds: number) => void; onOpenText: (occurrence: TopicOccurrence) => Promise<void>; onReview: (candidate: TopicCandidate, decision: TopicThreadDecision, edit: TopicThreadEdit) => Promise<void> }) {
  const [label, setLabel] = useState(candidate.label);
  const [description, setDescription] = useState(candidate.thread_description || "");
  const [reviewNote, setReviewNote] = useState(candidate.review_note || "");
  const [saving, setSaving] = useState(false);
  useEffect(() => setLabel(candidate.label), [candidate.label]);
  useEffect(() => setDescription(candidate.thread_description || ""), [candidate.thread_description]);
  useEffect(() => setReviewNote(candidate.review_note || ""), [candidate.review_note]);
  const review = async (decision: TopicThreadDecision) => {
    setSaving(true);
    try { await onReview(candidate, decision, { label: label.trim(), description: description.trim(), reviewNote: reviewNote.trim() }); }
    finally { setSaving(false); }
  };
  return <details className="border-b border-white/5">
    <summary className="grid cursor-pointer grid-cols-[minmax(160px,1fr)_100px_100px_minmax(180px,1fr)] gap-2 p-3"><span className="font-semibold text-cyan-100">{candidate.label}</span><span>{candidate.document_frequency} units</span><span>{(candidate.coverage_ratio * 100).toFixed(1)}%</span><span className="text-slate-500">{candidate.status.replaceAll("_", " ")} · {candidate.speaker_ids.length ? `speakers: ${candidate.speaker_ids.join(", ")}` : candidate.narrative_agent_ids.length ? `Narrative Agents: ${candidate.narrative_agent_ids.join(", ")}` : "role aggregate unavailable"}</span></summary>
    <div data-topic-thread-editor="true" className="grid gap-2 border-t border-white/5 p-2 md:grid-cols-2">
      <label className="text-[10px] uppercase text-slate-500">Thread label<input aria-label={`Topic label for ${candidate.generated_label || candidate.label}`} value={label} onChange={event => setLabel(event.target.value)} className="mt-1 w-full rounded border border-white/15 bg-[#101113] px-2 py-1 text-xs normal-case text-slate-100" /></label>
      <label className="text-[10px] uppercase text-slate-500">Correction note<input aria-label={`Topic correction note for ${candidate.generated_label || candidate.label}`} value={reviewNote} onChange={event => setReviewNote(event.target.value)} className="mt-1 w-full rounded border border-white/15 bg-[#101113] px-2 py-1 text-xs normal-case text-slate-100" placeholder="Optional analytical note" /></label>
      <label className="text-[10px] uppercase text-slate-500 md:col-span-2">Thread description<textarea aria-label={`Topic description for ${candidate.generated_label || candidate.label}`} value={description} onChange={event => setDescription(event.target.value)} className="mt-1 min-h-14 w-full rounded border border-white/15 bg-[#101113] px-2 py-1 text-xs normal-case text-slate-100" placeholder="Describe or qualify this exploratory topic thread" /></label>
      <div className="flex flex-wrap gap-2 md:col-span-2"><button disabled={saving || !label.trim()} onClick={() => void review("revise")} className="rounded border border-cyan-500/40 px-2 py-1 text-cyan-200 disabled:opacity-40">Save thread</button><button disabled={saving || !label.trim()} title="Promote this thread into the governed topic codebook" onClick={() => void review("confirm")} className="rounded border border-emerald-500/40 px-2 py-1 text-emerald-200 disabled:opacity-40">Confirm for codebook</button><button disabled={saving} onClick={() => void review("reject")} className="rounded border border-rose-500/40 px-2 py-1 text-rose-200 disabled:opacity-40">Reject</button><span className="self-center text-[10px] text-slate-500">Saving a thread does not confirm it.</span></div>
    </div>
    <div className="border-t border-white/5">{candidate.occurrences.map((occurrence, index) => {
      const start = Number(occurrence.temporal_scope?.start || 0);
      const sourceLabel = occurrence.temporal_anchor_valid === false ? `Text ${occurrence.source_pointer?.text_range?.start_char ?? "?"}–${occurrence.source_pointer?.text_range?.end_char ?? "?"}` : `${start.toFixed(3)}s`;
      return <button key={`${candidate.candidate_id}:${occurrence.record_id}:${index}`} className="grid w-full grid-cols-[110px_1fr_150px] gap-2 border-t border-white/5 p-2 text-left hover:bg-white/[.03]" onClick={() => occurrence.temporal_anchor_valid === false ? void onOpenText(occurrence) : onSeek(start)}><span className="font-mono text-cyan-200">{sourceLabel}</span><span>{occurrence.text}</span><span className="text-slate-500">{occurrence.temporal_anchor_valid === false ? "Open textual source" : occurrence.source_artifact}</span></button>;
    })}</div>
  </details>;
}

function TopicModelView({ model, onSeek, onOpenText, onReview }: { model: TopicModel; onSeek: (seconds: number) => void; onOpenText: (occurrence: TopicOccurrence) => Promise<void>; onReview: (candidate: TopicCandidate, decision: TopicThreadDecision, edit: TopicThreadEdit) => Promise<void> }) {
  return <details data-communication-topic-model="true" className="mb-2 rounded border border-white/10 bg-black/15">
    <summary className="flex cursor-pointer list-none items-center justify-between p-3 font-semibold text-slate-200">
      <span>Topic model</span>
      <span className="text-[10px] font-normal text-slate-500">{model.status.replaceAll("_", " ")} · {model.topic_candidates.length} candidates</span>
    </summary>
    <div className="space-y-2 border-t border-white/10 p-2">
      <details data-topic-model-child="corpus-method" className="rounded border border-white/10 bg-black/15">
        <summary className="flex cursor-pointer justify-between p-3 font-semibold text-slate-200"><span>Corpus and method</span><span className="text-[10px] font-normal text-slate-500">{model.method_state.replaceAll("_", " ")}</span></summary>
        <div className="grid gap-2 border-t border-white/10 p-3 md:grid-cols-2">
          <div><span className="block text-[10px] uppercase text-slate-500">Method</span><span>{model.method}</span></div>
          <div><span className="block text-[10px] uppercase text-slate-500">Corpus</span><span>{model.corpus.unit_count} units · {model.corpus.token_count} tokens</span></div>
          <div><span className="block text-[10px] uppercase text-slate-500">Source linkage</span><span>{model.corpus.source_linked ? "Source-linked" : "Not source-linked"}</span></div>
          <div><span className="block text-[10px] uppercase text-slate-500">Schema</span><span>Topic Analysis {model.companion_schema_version}</span></div>
          <div><span className="block text-[10px] uppercase text-slate-500">Existing producer</span><span>{model.producer?.producer_id || "Unavailable"}</span></div>
          <div><span className="block text-[10px] uppercase text-slate-500">Producer artifact</span><span>{model.producer?.source_artifact || model.producer?.reason || "Not reported"}</span></div>
        </div>
        {model.candidate_policy && <details data-topic-candidate-filtering="true" className="mx-3 mb-3 rounded border border-white/10"><summary className="flex cursor-pointer justify-between p-2 text-slate-300"><span>Candidate filtering</span><span className="text-[10px] text-slate-500">{model.candidate_policy.excluded_count} excluded</span></summary><div className="border-t border-white/10 p-2 text-slate-400"><div>Phrase precedence: {model.candidate_policy.phrase_precedence.replaceAll("_", " ")}</div><div>Proper names: {model.candidate_policy.proper_name_policy.replaceAll("_", " ")}</div><div>Low-information terms: {model.candidate_policy.low_information_policy.replaceAll("_", " ")}</div>{(model.excluded_candidates || []).length > 0 && <div className="mt-2 grid grid-cols-[minmax(120px,1fr)_minmax(180px,1fr)_80px] gap-2 border-t border-white/5 pt-2 text-[10px] uppercase text-slate-500"><span>Excluded evidence</span><span>Reason</span><span>Units</span>{(model.excluded_candidates || []).map(row => <span key={row.candidate_id} className="contents normal-case"><span className="text-slate-300">{row.label}</span><span>{row.reason.replaceAll("_", " ")}</span><span>{row.document_frequency}</span></span>)}</div>}</div></details>}
      </details>
      <details data-topic-model-child="candidates" className="rounded border border-white/10 bg-black/15">
        <summary className="flex cursor-pointer justify-between p-3 font-semibold text-slate-200"><span>Topic candidates</span><span className="text-[10px] font-normal text-slate-500">{model.confirmed_topics?.length || 0} confirmed · {model.topic_candidates.length} candidates</span></summary>
        <div className="max-h-[430px] overflow-auto border-t border-white/10">
          {(model.confirmed_topics || []).length > 0 && <div data-topic-codebook="true" className="border-b border-emerald-500/20 bg-emerald-950/10 p-3"><div className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-emerald-300">Confirmed topic codebook</div>{(model.confirmed_topics || []).map(topic => <details key={topic.topic_id} className="rounded border border-white/10 bg-black/15"><summary className="flex cursor-pointer justify-between p-2 text-emerald-100"><span>{topic.label}</span><span className="text-[10px] text-slate-500">{topic.occurrence_count} source records</span></summary><div className="grid gap-2 border-t border-white/10 p-2 text-slate-300 md:grid-cols-[120px_1fr]"><span className="text-slate-500">Definition</span><span>{topic.definition}</span><span className="text-slate-500">Include</span><span>{topic.inclusion_criteria.join(" · ")}</span><span className="text-slate-500">Exclude</span><span>{topic.exclusion_criteria.join(" · ")}</span><span className="text-slate-500">Decision receipt</span><code className="break-all text-[10px] text-slate-400">{topic.decision_receipt_id}</code></div></details>)}</div>}
          {model.topic_candidates.length ? model.topic_candidates.map(candidate => <TopicCandidateView key={candidate.candidate_id} candidate={candidate} onSeek={onSeek} onOpenText={onOpenText} onReview={onReview} />) : <div className="p-4 text-slate-400">No topic candidates are available from the active producer. The Topic model remains visible and reports unavailable rather than disappearing.</div>}
        </div>
      </details>
      <details data-topic-model-child="aggregates" className="rounded border border-white/10 bg-black/15">
        <summary className="flex cursor-pointer justify-between p-3 font-semibold text-slate-200"><span>Speaker, Narrative Agent and scene topics</span><span className="text-[10px] font-normal text-slate-500">{model.aggregate_records?.length || 0} source-linked candidates</span></summary>
        <div className="border-t border-white/10">
          {Object.entries(model.aggregates).map(([metric, state]) => {
            const rows = (model.aggregate_records || []).filter(row => row.metric === metric);
            return <details key={metric} data-topic-aggregate={metric} className="border-b border-white/5">
              <summary className="flex cursor-pointer justify-between p-3 text-slate-300"><span>{metric.replaceAll("_", " ")}</span><span className="text-[10px] text-slate-500">{state.replaceAll("_", " ")} · {rows.length}</span></summary>
              {rows.length ? <div className="border-t border-white/5"><div className="grid grid-cols-[minmax(140px,1fr)_minmax(140px,1fr)_100px] gap-2 bg-[#17191c] p-2 text-[10px] uppercase text-slate-500"><span>Source role</span><span>Topic candidate</span><span>Occurrences</span></div>{rows.map(row => <div key={row.aggregate_id} title={row.qualification} className="grid grid-cols-[minmax(140px,1fr)_minmax(140px,1fr)_100px] gap-2 border-t border-white/5 p-2 text-slate-300"><span>{row.subject_id}</span><span className="text-cyan-100">{row.topic_label}</span><span>{row.occurrence_count}</span></div>)}</div> : <div className="border-t border-white/5 p-3 text-slate-500">No governed {metric.replaceAll("_", " ")} records are available.</div>}
            </details>;
          })}
        </div>
      </details>
      <details data-topic-model-child="limitations" className="rounded border border-white/10 bg-black/15">
        <summary className="cursor-pointer p-3 font-semibold text-slate-200">Scientific limitations</summary>
        <ul className="list-disc space-y-1 border-t border-white/10 p-3 pl-8 text-slate-400">{model.limitations.map(item => <li key={item}>{item}</li>)}</ul>
      </details>
    </div>
  </details>;
}

function CommunicationProfileView({ profile, knownCharacters, onSeek, onOpenText, onSavePresenter, onSaveAttributes, onReviewTopic }: { profile: CommunicationProfile; knownCharacters: string[]; onSeek: (seconds: number) => void; onOpenText: (occurrence: TopicOccurrence) => Promise<void>; onSavePresenter: (row: CommunicationRecord, presenter: string) => Promise<void>; onSaveAttributes: (familyId: string, row: CommunicationRecord, values: Partial<{ class: string; evidence: string; basis: string }>) => Promise<void>; onReviewTopic: (candidate: TopicCandidate, decision: TopicThreadDecision, edit: TopicThreadEdit) => Promise<void> }) {
  const nodeById = new Map(profile.argument_graph.nodes.map(node => [node.node_id, node]));
  const presenterLabel = (presenter?: CommunicationPresenter) => presenter?.label || "Unattributed speaker";
  return <div data-forensic-communication-profile="true" className="p-3">
    <div className="mb-3 rounded border border-white/10 bg-black/15 p-3"><div className="font-semibold text-violet-100">Communicational Profile</div><p className="mt-1 text-slate-400">Source-bound arguments, speech acts, discourse relations, SFL and narrative structures. Expression remains distinct from truth and intention.</p><div className="mt-2 text-slate-500">{profile.summary.available_fields}/{profile.summary.fields} fields available · {profile.summary.utterances} utterances · {profile.summary.argument_nodes} argument nodes</div>{profile.maturity_precedence && <details className="mt-3 rounded border border-white/10"><summary className="cursor-pointer p-2 text-slate-300">Input maturity precedence</summary><div className="grid grid-cols-[110px_1fr] gap-2 border-t border-white/10 p-2 text-slate-400"><span>Text</span><span>{profile.maturity_precedence.text.join(" → ").replaceAll("_", " ")}</span><span>Presenter</span><span>{profile.maturity_precedence.presenter.join(" → ").replaceAll("_", " ")}</span><span>Rule</span><span>{profile.maturity_precedence.rule}</span></div></details>}</div>
    <details className="mb-3 rounded border border-white/10 bg-black/15"><summary className="flex cursor-pointer justify-between p-3 font-semibold text-slate-200"><span>Selected source-layer traceback</span><span className="text-[10px] font-normal text-slate-500">{profile.records_by_family.argument_detection?.length || 0} utterances</span></summary><div className="max-h-80 overflow-auto border-t border-white/10">{(profile.records_by_family.argument_detection || []).map(row => <button key={`trace:${row.record_id}`} disabled={row.temporal_anchor_valid === false} className="grid w-full grid-cols-[110px_1fr_1fr] gap-3 border-b border-white/5 p-2 text-left enabled:hover:bg-white/[.03] disabled:cursor-default" onClick={() => row.temporal_anchor_valid !== false && onSeek(Number(row.start || 0))}><span className="font-mono text-cyan-200">{communicationSourceLabel(row)}</span><span><span className="block text-slate-200">Text · {row.input_traceback?.text?.selected_layer?.replaceAll("_", " ") || row.source_artifact}</span><span className="text-[10px] text-slate-500">{row.input_traceback?.text?.selection_reason}</span></span><span><span className="block text-slate-200">Presenter · {presenterLabel(row.presenter)}</span><span className="text-[10px] text-slate-500">{row.input_traceback?.presenter?.selection_reason}</span></span></button>)}</div></details>
    {profile.topic_model ? <TopicModelView model={profile.topic_model} onSeek={onSeek} onOpenText={onOpenText} onReview={onReviewTopic} /> : <details data-communication-topic-model="true" className="mb-2 rounded border border-white/10 bg-black/15"><summary className="flex cursor-pointer justify-between p-3 font-semibold text-slate-200"><span>Topic model</span><span className="text-[10px] font-normal text-slate-500">loading</span></summary><div className="border-t border-white/10 p-4 text-slate-400">The persisted Communications profile predates Topic Analysis. Refreshing the lens will generate the local candidate projection.</div></details>}
    {profile.families.map(family => { const records = profile.records_by_family?.[family.family_id] || []; return <details key={family.family_id} className="mb-2 rounded border border-white/10 bg-black/15"><summary className="flex cursor-pointer list-none items-center justify-between p-3 font-semibold text-slate-200"><span>{family.label}</span><span className="text-[10px] font-normal text-slate-500">{records.length} source-linked records</span></summary><div className="border-t border-white/10">{records.length > 0 ? <><div className="grid grid-cols-[86px_150px_140px_minmax(240px,1fr)_minmax(180px,.8fr)_110px] gap-2 border-b border-white/10 bg-[#17191c] p-2 text-[10px] uppercase tracking-wide text-slate-500"><span>Source</span><span>Presenter</span><span>Class</span><span>Evidence</span><span>Basis</span><span className="text-right">Action</span></div><div className="max-h-[430px] overflow-auto">{records.map(row => <CommunicationRecordRow key={row.record_id} familyId={family.family_id} row={row} knownCharacters={knownCharacters} onSeek={onSeek} onSavePresenter={onSavePresenter} onSaveAttributes={onSaveAttributes} />)}</div></> : <div className="p-3 text-slate-400"><div>No source-linked analytical records are available.</div>{family.observations.map(row => <div key={row.label} className="mt-2 text-slate-500"><span className="text-slate-300">{row.label}:</span> {row.qualification || `${row.status.replaceAll("_", " ")} — producer: ${row.source_artifact}`}</div>)}</div>}</div></details>; })}
    <details className="mb-2 rounded border border-white/10 bg-black/15"><summary className="flex cursor-pointer justify-between p-3 font-semibold text-slate-200"><span>Argument Graph</span><span className="text-[10px] font-normal text-slate-500">{profile.argument_graph.nodes.length} nodes · {profile.argument_graph.edges.length} relations</span></summary><div className="border-t border-white/10"><p className="p-3 text-slate-500">{profile.argument_graph.qualification}</p><div className="max-h-96 overflow-auto"><div className="grid grid-cols-[110px_150px_110px_120px_1fr] gap-2 bg-[#17191c] p-2 text-[10px] uppercase text-slate-500"><span>Source</span><span>Presenter</span><span>Argument</span><span>Speech act</span><span>Represented wording</span></div>{profile.argument_graph.nodes.map(node => <button key={node.node_id} disabled={node.temporal_anchor_valid === false} className="grid w-full grid-cols-[110px_150px_110px_120px_1fr] gap-2 border-t border-white/5 p-2 text-left enabled:hover:bg-white/[.03] disabled:cursor-default" onClick={() => node.temporal_anchor_valid !== false && onSeek(node.temporal_scope.start)}><span className="font-mono text-cyan-200">{communicationSourceLabel({ start: node.temporal_scope.start, temporal_anchor_valid: node.temporal_anchor_valid, source_pointer: node.source_pointer })}</span><span><span className="block text-slate-200">{presenterLabel(node.presenter)}</span><span className="text-[10px] text-slate-500">{node.presenter?.status?.replaceAll("_", " ")}</span></span><span className="text-amber-200">{node.argument_role}</span><span>{node.speech_act}</span><span className="text-slate-200">{node.text}</span></button>)}</div>{profile.argument_graph.edges.length > 0 && <details className="m-3 rounded border border-white/10"><summary className="cursor-pointer p-2 text-slate-300">Argument relations · {profile.argument_graph.edges.length}</summary>{profile.argument_graph.edges.map(edge => { const source = nodeById.get(edge.source_node_id); const target = nodeById.get(edge.target_node_id); return <button key={edge.edge_id} disabled={!source || source.temporal_anchor_valid === false} className="grid w-full grid-cols-[1fr_110px_1fr_110px] gap-2 border-t border-white/5 p-2 text-left text-slate-400 enabled:hover:bg-white/[.03] disabled:cursor-default" onClick={() => source && source.temporal_anchor_valid !== false && onSeek(source.temporal_scope.start)}><span><span className="block text-slate-200">{source?.text || edge.source_node_id}</span><span className="text-[10px]">{presenterLabel(source?.presenter)}</span></span><span className="text-amber-200">{edge.relation}</span><span className="text-slate-200">{target?.text || edge.target_node_id}</span><span>{edge.independence.replaceAll("_", " ")}</span></button>; })}</details>}</div></details>
    <details className="rounded border border-white/10 bg-black/15"><summary className="cursor-pointer p-3 font-semibold text-slate-200">Source-linked contributions · {profile.utterances.length}</summary><div className="max-h-80 overflow-auto border-t border-white/10">{profile.utterances.map(row => <button key={row.utterance_id} disabled={row.temporal_anchor_valid === false} className="grid w-full grid-cols-[110px_120px_120px_1fr] gap-2 border-b border-white/5 p-2 text-left enabled:hover:bg-white/[.03] disabled:cursor-default" onClick={() => row.temporal_anchor_valid !== false && onSeek(row.start)}><span className="font-mono text-cyan-200">{communicationSourceLabel(row)}</span><span>{row.speech_act}</span><span>{row.argument_role}</span><span>{row.text}</span></button>)}</div></details>
  </div>;
}

export default function ForensicEvidenceBoardPanel({ analysisId, videoId, projectId: suppliedProjectId, workspaceId: suppliedWorkspaceId }: { analysisId?: string; videoId?: string; projectId?: string; workspaceId?: string }) {
  const query = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const projectId = suppliedProjectId || query?.get("activeProject") || activeProjectScopeId() || "";
  const workspaceId = suppliedWorkspaceId || query?.get("workspace") || "default";
  const [activeAnalysisId, setActiveAnalysisId] = useState(
    analysisId || videoId || eventBus.getLast<string>("videoIdChanged") || eventBus.getLast<string>("activeAnalysisContext") || "",
  );
  const [board, setBoard] = useState<Board | null>(null);
  const [mediaLens, setMediaLens] = useState<MediaLens | null>(null);
  const [mediaLensState, setMediaLensState] = useState<"loading" | "ready" | "unavailable">("loading");
  const [communicationLens, setCommunicationLens] = useState<CommunicationLens | null>(null);
  const [communicationLensState, setCommunicationLensState] = useState<"loading" | "ready" | "unavailable">("loading");
  const [textSourceManifest, setTextSourceManifest] = useState<TextSourceManifest | null>(null);
  const [textSourcesOpen, setTextSourcesOpen] = useState(false);
  const [selectedTextSource, setSelectedTextSource] = useState<SelectedTextSource | null>(null);
  const [directTextDraft, setDirectTextDraft] = useState("");
  const [directTextTitle, setDirectTextTitle] = useState("");
  const [textAdmissionState, setTextAdmissionState] = useState<"idle" | "saving" | "error">("idle");
  const [behavioralLens, setBehavioralLens] = useState<BehavioralLens | null>(null);
  const [behavioralLensState, setBehavioralLensState] = useState<"loading" | "ready" | "unavailable">("loading");
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [summary, setSummary] = useState({ total: 0, eligible: 0, admitted: 0, missing_visual_coordinates: 0 });
  const [selectedEvidence, setSelectedEvidence] = useState<string[]>([]);
  const [statement, setStatement] = useState("");
  const [perspectives, setPerspectives] = useState({ person: "", scale: "", orientation: "", expression: "" });
  const [perspectiveRationale, setPerspectiveRationale] = useState("");
  const [coordinateRecoveryId, setCoordinateRecoveryId] = useState("");
  const [message, setMessage] = useState("");
  const sessionScope = `${projectId}:${workspaceId}`;
  const [sessionToken, setSessionToken] = useState(() => {
    if (typeof window === "undefined") return "";
    // Runtime sessions are project/workspace capabilities, not application-wide
    // login tokens. Never reuse one after the governed project scope changes.
    return readScopedRuntimeSession(sessionScope);
  });
  const [hydrationState, setHydrationState] = useState<"starting" | "loading" | "ready" | "error">("starting");
  const [candidateHydrationState, setCandidateHydrationState] = useState<"deferred" | "loading" | "ready" | "error">("deferred");
  const [sharedEvidenceExpanded, setSharedEvidenceExpanded] = useState(false);
  const recoveryAttempts = useRef(0);
  const loadGeneration = useRef(0);
  const [candidateFilter, setCandidateFilter] = useState<CandidateFilter>("visual");
  const [candidateSearch, setCandidateSearch] = useState("");
  const [candidatePage, setCandidatePage] = useState(0);
  const [activeSourceTime, setActiveSourceTime] = useState(0);
  const [selectedCandidateId, setSelectedCandidateId] = useState("");
  const [evidenceScope, setEvidenceScope] = useState<EvidenceScope>("characters");

  useEffect(() => {
    const handler = (id: string) => { if (id) setActiveAnalysisId(id); };
    eventBus.on("videoIdChanged", handler);
    eventBus.on("activeAnalysisContext", handler);
    return () => { eventBus.off("videoIdChanged", handler); eventBus.off("activeAnalysisContext", handler); };
  }, []);
  useEffect(() => {
    if (!activeAnalysisId) return;
    return subscribeSourceTime(activeAnalysisId, time => setActiveSourceTime(time));
  }, [activeAnalysisId]);
  useEffect(() => {
    const attachCurrent = (payload?: { analysisId?: string; sourceTime?: number; sourceRevision?: string }) => {
      const sourceTime = Number(payload?.sourceTime);
      if (payload?.analysisId !== activeAnalysisId || !Number.isFinite(sourceTime)) return;
      const overlaps = (start: number, end: number) => sourceTime >= start - 0.25 && sourceTime <= end + 0.25;
      const candidateRows = candidates.filter((row) => {
        const start = Number(row.temporal_scope?.start_seconds ?? row.temporal_scope?.start);
        const end = Number(row.temporal_scope?.end_seconds ?? row.temporal_scope?.end ?? start);
        const mature = row.maturity_state === "confirmed" || row.eligibility === "admitted" || row.authority === "explicit_user_confirmation";
        return mature && Number.isFinite(start) && Number.isFinite(end) && overlaps(start, end);
      }).slice(0, 8);
      const behavioralRows = (behavioralLens?.profile.behavioral.timeline || []).filter((row) =>
        row.maturity === "mature_confirmed" && overlaps(row.source_interval.start, row.source_interval.end),
      ).slice(0, Math.max(0, 8 - candidateRows.length));
      candidateRows.forEach((row) => {
        const start = Number(row.temporal_scope?.start_seconds ?? row.temporal_scope?.start ?? sourceTime);
        const end = Number(row.temporal_scope?.end_seconds ?? row.temporal_scope?.end ?? start);
        eventBus.emit("assistantContextAttachment", {
          ref: `evidence:${row.id}`,
          label: row.label || row.id,
          kind: "evidence",
          content: JSON.stringify(row),
          analysisId: activeAnalysisId,
          startSeconds: start,
          endSeconds: end,
          sourceRevision: payload?.sourceRevision,
          sourcePanel: "ForensicEvidenceBoard",
          claimId: row.id,
          claimType: row.modality,
          tracebackRecordIds: [row.canonical_ref?.record_id || row.id],
          evidenceAuthority: row.authority || row.maturity_state || "governed_evidence",
        });
      });
      behavioralRows.forEach((row) => eventBus.emit("assistantContextAttachment", {
        ref: `evidence:${row.record_id}`,
        label: row.label,
        kind: "evidence",
        content: JSON.stringify(row),
        analysisId: activeAnalysisId,
        startSeconds: row.source_interval.start,
        endSeconds: row.source_interval.end,
        sourceRevision: payload?.sourceRevision,
        sourcePanel: "BehavioralForensics",
        claimId: row.record_id,
        claimType: row.family,
        tracebackRecordIds: row.traceback_refs,
        evidenceAuthority: row.authority,
      }));
      if (!candidateRows.length && !behavioralRows.length) setMessage(`No mature governed evidence overlaps ${formatSourceClock(sourceTime)}. Open a source record and use Ask Datascene about this.`);
    };
    eventBus.on("assistantCurrentTimeEvidenceRequested", attachCurrent);
    return () => eventBus.off("assistantCurrentTimeEvidenceRequested", attachCurrent);
  }, [activeAnalysisId, behavioralLens, candidates]);
  useEffect(() => {
    if (sessionToken && readScopedRuntimeSession(sessionScope) !== sessionToken) {
      clearScopedRuntimeSession();
      setSessionToken("");
      return;
    }
    if (sessionToken || !projectId) return;
    let active = true;
    const establish = async () => {
      setHydrationState("loading");
      try {
        const response = await forensicFetch(`${API_CONFIG.BASE_URL}/api/auth/local/runtime-session`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project_id: projectId, workspace_id: workspaceId }) });
        const body = await response.json();
        if (!response.ok || !body.session_token) throw new Error(body.detail || "The local program session could not be established.");
        if (active) {
          storeScopedRuntimeSession(body.session_token, sessionScope);
          setSessionToken(body.session_token);
        }
      } catch (error) { if (active) { setHydrationState("error"); setMessage(`${String(error)} Restart the Datascene analysis service if it is still running an earlier build.`); } }
    };
    void establish();
    return () => { active = false; };
  }, [projectId, sessionScope, sessionToken, workspaceId]);
  const request = useCallback(async (path: string, init: RequestInit = {}) => {
    const execute = async () => {
      const headers = new Headers(init.headers);
      if (!(init.body instanceof FormData) && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
      headers.set("Authorization", `Bearer ${sessionToken}`);
      const response = await forensicFetch(`${API_CONFIG.BASE_URL}${path}`, { ...init, headers });
      const body = await response.json().catch(() => ({})); if (!response.ok) { const error = new Error(body.detail || `Request failed (${response.status})`) as Error & { status?: number }; error.status = response.status; throw error; } return body;
    };
    if ((init.method || "GET").toUpperCase() !== "GET") return execute();
    const key = `${sessionScope}:${path}`;
    const existing = inflightForensicRequests.get(key);
    if (existing) return existing;
    const pending = execute().finally(() => { if (inflightForensicRequests.get(key) === pending) inflightForensicRequests.delete(key); });
    inflightForensicRequests.set(key, pending);
    return pending;
  }, [sessionScope, sessionToken]);
  const load = useCallback(async () => {
    if (!activeAnalysisId || !projectId || !sessionToken) return;
    const generation = ++loadGeneration.current;
    const isCurrent = () => generation === loadGeneration.current;
    setHydrationState("loading");
    const scope = `project_id=${encodeURIComponent(projectId)}&workspace_id=${encodeURIComponent(workspaceId)}`;
    setMediaLensState("loading");
    setCommunicationLensState("loading");
    setBehavioralLensState("loading");
    let persistedLenses: { behavioral?: BehavioralLens; communication?: CommunicationLens; media?: MediaLens } = {};
    try {
      // Hydrate the compact board and persisted lens receipts first. Candidate
      // expansion is intentionally second so a large Master Schema cannot hold
      // all three primary lenses behind its processing time.
      const boardValue = await request(`/api/forensic-board/${activeAnalysisId}?${scope}`);
      if (!isCurrent()) return;
      persistedLenses = boardValue.persisted_lenses || {};
      setBoard(boardValue);
      if (persistedLenses.behavioral?.profile?.behavioral) {
        setBehavioralLens(persistedLenses.behavioral);
        setBehavioralLensState("ready");
        // A subscriber must not be able to turn a successfully hydrated lens
        // into an unavailable one.
        try { eventBus.emit("behavioralForensicProfileChanged", { videoId: activeAnalysisId, profile: persistedLenses.behavioral.profile.behavioral }); } catch { /* projection remains available */ }
      }
      const persistedCommunicationReady = hasOperationalTopicModel(persistedLenses.communication);
      if (persistedLenses.communication?.profile?.communication) {
        setCommunicationLens(persistedLenses.communication);
        setCommunicationLensState(persistedCommunicationReady ? "ready" : "loading");
      }
      if (persistedLenses.media?.profile?.media) {
        setMediaLens(persistedLenses.media);
        setMediaLensState("ready");
      }
      setMessage("");
      setHydrationState("ready");
      recoveryAttempts.current = 0;
      request(`/api/analysis/${activeAnalysisId}/communication/text-sources?${scope}`)
        .then(value => { if (isCurrent()) setTextSourceManifest(value); })
        .catch(error => { if (isCurrent()) setMessage(`Text sources: ${String(error)}`); });
    }
    catch (error) {
      if (!isCurrent()) return;
      setMediaLensState("unavailable"); setCommunicationLensState("unavailable"); setBehavioralLensState("unavailable");
      if ((error as Error & { status?: number }).status === 401) {
        clearScopedRuntimeSession();
        setSessionToken("");
        setMessage("Refreshing the local program session…");
        setHydrationState("loading");
        return;
      }
      setMessage(String(error)); setHydrationState("error"); return;
    }
    // These lens hydrations persist governed projection receipts into the same
    // analysis record. Run them in authority order to avoid competing writes:
    // mature behavioral data first, communication second, optional media last.
    if (!persistedLenses.behavioral) {
      await request(`/api/forensic-board/${activeAnalysisId}/lenses/behavioral?${scope}`)
        .then(value => { if (!isCurrent()) return; setBehavioralLens(value); try { eventBus.emit("behavioralForensicProfileChanged", { videoId: activeAnalysisId, profile: value.profile.behavioral }); } catch { /* projection remains available */ } setBehavioralLensState("ready"); })
        .catch(error => { if (isCurrent()) { setBehavioralLensState("unavailable"); setMessage(`Behavioral Forensics: ${String(error)}`); } });
    }
    if (!hasOperationalTopicModel(persistedLenses.communication)) {
      await request(`/api/forensic-board/${activeAnalysisId}/lenses/communication?${scope}`)
        .then(value => {
          if (!isCurrent()) return;
          setCommunicationLens(value);
          setCommunicationLensState(hasOperationalTopicModel(value) ? "ready" : "unavailable");
          if (!hasOperationalTopicModel(value)) setMessage("Communications Forensics returned without its operational Topic model projection.");
        })
        .catch(error => { if (isCurrent()) { setCommunicationLensState("unavailable"); setMessage(`Communications Forensics: ${String(error)}`); } });
    }
    if (!persistedLenses.media) {
      await request(`/api/forensic-board/${activeAnalysisId}/lenses/media?${scope}`)
        .then(value => { if (!isCurrent()) return; setMediaLens(value); setMediaLensState("ready"); })
        .catch(error => { if (isCurrent()) { setMediaLensState("unavailable"); setMessage(`Media Forensics: ${String(error)}`); } });
    }
  }, [activeAnalysisId, projectId, workspaceId, sessionToken, request]);
  const loadCandidates = useCallback(async () => {
    if (!activeAnalysisId || !projectId || !sessionToken || !board) return;
    const cacheKey = `${projectId}:${workspaceId}:${activeAnalysisId}:${board.revision}`;
    const cached = candidateHydrationCache.get(cacheKey);
    if (cached) {
      setCandidates(cached.candidates);
      setSummary(cached.summary);
      setCandidateHydrationState("ready");
      return;
    }
    setCandidateHydrationState("loading");
    const scope = `project_id=${encodeURIComponent(projectId)}&workspace_id=${encodeURIComponent(workspaceId)}`;
    try {
      const value = await request(`/api/forensic-board/${activeAnalysisId}/master-schema-candidates?${scope}`);
      const hydrated = { candidates: value.candidates || [], summary: value.summary } as CandidateHydration;
      candidateHydrationCache.set(cacheKey, hydrated);
      setCandidates(hydrated.candidates);
      setSummary(hydrated.summary);
      setCandidateHydrationState("ready");
    } catch (error) {
      setCandidateHydrationState("error");
      setMessage(`Shared evidence candidates: ${String(error)}`);
    }
  }, [activeAnalysisId, board, projectId, request, sessionToken, workspaceId]);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  useEffect(() => { if (sharedEvidenceExpanded) void loadCandidates(); }, [loadCandidates, sharedEvidenceExpanded]);
  useEffect(() => {
    loadGeneration.current += 1;
    recoveryAttempts.current = 0;
    setBoard(null);
    setCandidates([]);
    setMediaLens(null);
    setCommunicationLens(null);
    setTextSourceManifest(null);
    setBehavioralLens(null);
    setCandidateHydrationState("deferred");
    setSharedEvidenceExpanded(false);
    setHydrationState(activeAnalysisId ? "starting" : "error");
  }, [activeAnalysisId]);
  useEffect(() => {
    if (hydrationState !== "error" || recoveryAttempts.current >= 3) return;
    const delay = [2000, 5000, 10000][recoveryAttempts.current] || 10000;
    recoveryAttempts.current += 1;
    const timer = window.setTimeout(() => void load(), delay);
    return () => window.clearTimeout(timer);
  }, [hydrationState, load]);

  useEffect(() => {
    const handler = async (payload?: { videoId?: string; time?: number; normalizedRegion?: { x: number; y: number; w: number; h: number } }) => {
      if (!coordinateRecoveryId || payload?.videoId !== activeAnalysisId || !payload.normalizedRegion) return;
      const source = candidates.find(row => row.id === coordinateRecoveryId);
      if (!source) return;
      const box = payload.normalizedRegion;
      const recovered: Candidate = { ...source, eligibility: "eligible_for_review", temporal_scope: { ...(source.temporal_scope || {}), start: payload.time }, visual_coordinates: { coordinate_system: "normalized_0_1", x: box.x, y: box.y, width: box.w, height: box.h }, coordinate_provenance: { method: "analyst_board_roi", source_artifact: "video_panel", authority: "analyst_confirmation" } };
      setCoordinateRecoveryId("");
      setMessage("Saving source coordinates and admitting the evidence…");
      try {
        await request(`/api/forensic-board/${activeAnalysisId}/evidence`, { method: "POST", body: JSON.stringify({ project_id: projectId, workspace_id: workspaceId, evidence: recovered }) });
        await load();
        setMessage("Coordinates saved. The evidence is operational on the board now.");
      } catch (error) { setMessage(String(error)); }
    };
    eventBus.on("forensicRegionSelected", handler);
    return () => eventBus.off("forensicRegionSelected", handler);
  }, [activeAnalysisId, candidates, coordinateRecoveryId, load, projectId, request, workspaceId]);

  const admit = async (candidate: Candidate) => { try { const result = await request(`/api/forensic-board/${activeAnalysisId}/evidence`, { method: "POST", body: JSON.stringify({ project_id: projectId, workspace_id: workspaceId, evidence: candidate }) }); setSelectedEvidence(current => current.includes(candidate.id) ? current : [...current, candidate.id]); await load(); setMessage(`${result.evidence?.label || candidate.label || "Evidence"} was added to Board revision ${result.board_revision} and selected for the claim workspace.`); window.setTimeout(navigateClaims, 0); } catch (error) { setMessage(String(error)); } };
  const createClaim = async () => { try { const perspective_profile = Object.fromEntries(Object.entries(perspectives).filter(([, value]) => value).map(([dimension, value]) => [dimension, { value, evidence_refs: selectedEvidence, rationale: ["intrinsic", "implicit"].includes(value) ? perspectiveRationale : undefined }])); const result = await request(`/api/forensic-board/${activeAnalysisId}/claims`, { method: "POST", body: JSON.stringify({ project_id: projectId, workspace_id: workspaceId, claim: { id: `claim:${crypto.randomUUID()}`, statement, evidence_refs: selectedEvidence, maturity_state: "candidate", ...(Object.keys(perspective_profile).length ? { perspective_profile } : {}) } }) }); setStatement(""); setSelectedEvidence([]); await load(); setMessage(`Claim saved to Board revision ${result.board_revision} with ${result.claim?.evidence_refs?.length || 0} governed evidence reference(s).`); window.setTimeout(() => document.querySelector('[data-forensic-claims="true"]')?.scrollIntoView({ behavior: "smooth", block: "start" }), 0); } catch (error) { setMessage(String(error)); } };
  const decide = async (claimId: string, decision: string) => { const reason = window.prompt(`Reason for ${decision}`); if (!reason) return; try { await request(`/api/forensic-board/${activeAnalysisId}/claims/${encodeURIComponent(claimId)}/decisions`, { method: "POST", body: JSON.stringify({ project_id: projectId, workspace_id: workspaceId, decision, reason }) }); await load(); } catch (error) { setMessage(String(error)); } };
  const seek = (row: Candidate) => { const scope = row.temporal_scope || {}; const seconds = Number(scope.start_seconds ?? scope.start); if (Number.isFinite(seconds)) publishSourceTime(activeAnalysisId, seconds); };
  const showSource = (row: Candidate) => {
    seek(row);
    const coordinates = row.visual_coordinates;
    const scope = row.temporal_scope || {};
    const timestamp = Number(scope.start_seconds ?? scope.start);
    if (!coordinates || !Number.isFinite(timestamp)) return;
    const end = Number(scope.end_seconds ?? scope.end ?? timestamp);
    eventBus.emit("governedBBoxFocusChanged", {
      videoId: activeAnalysisId,
      source: "ForensicEvidenceBoard",
      evidenceId: row.canonical_ref?.record_id || row.id,
      timestamp,
      timeRange: { start: timestamp, end: Number.isFinite(end) ? end : timestamp },
      bbox: { x: Number(coordinates.x), y: Number(coordinates.y), w: Number(coordinates.width), h: Number(coordinates.height) },
      label: row.label || "Visual evidence",
      clockId: "source_media.clock",
      timingStatus: "source_measured",
    });
  };
  const focusSource = (row: Candidate) => {
    if (selectedCandidateId === row.id) {
      setSelectedCandidateId("");
      return;
    }
    setSelectedCandidateId(row.id);
    showSource(row);
  };
  const focusBehavioralSource = (row: BehavioralRecord) => {
    publishSourceTime(activeAnalysisId, row.source_interval.start);
    eventBus.emit("openPanelRequest", { panelType: "VideoPanel", panelProps: { videoId: activeAnalysisId } });
    if (row.spatially_renderable !== false) eventBus.emit("behavioralForensicFocus", { videoId: activeAnalysisId, record: row });
    if (row.bbox) eventBus.emit("governedBBoxFocusChanged", {
      videoId: activeAnalysisId,
      source: "BehavioralForensics",
      evidenceId: row.record_id,
      timestamp: row.source_interval.start,
      timeRange: row.source_interval,
      bbox: row.bbox,
      label: row.label,
      clockId: "source_media.clock",
      timingStatus: "source_measured",
    });
  };
  const recoverCoordinates = (row: Candidate) => { const sourceTime = Number(row.temporal_scope?.start_seconds ?? row.temporal_scope?.start); if (Number.isFinite(sourceTime)) publishSourceTime(activeAnalysisId, sourceTime); setCoordinateRecoveryId(row.id); eventBus.emit("openPanelRequest", { panelType: "VideoPanel", panelProps: { videoId: activeAnalysisId } }); window.setTimeout(() => eventBus.emit("forensicRoiToolOpen", { videoId: activeAnalysisId, intent: row.modality === "face" ? "expression" : "object", ...(Number.isFinite(sourceTime) ? { time: sourceTime } : {}) }), 0); setMessage("Draw the source region in Video. Releasing the pointer saves it immediately to the board."); };
  const filteredCandidates = useMemo(() => {
    const search = candidateSearch.trim().toLocaleLowerCase();
    return candidates.filter(row => {
      const visual = VISUAL_MODALITIES.has(row.modality);
      const matchesFilter = candidateFilter === "all" || (candidateFilter === "coordinates" && row.eligibility === "missing_visual_coordinates") || (candidateFilter === "eligible" && row.eligibility === "eligible_for_review") || (candidateFilter === "admitted" && row.eligibility === "admitted") || (candidateFilter === "audio" && row.modality === "audio") || (candidateFilter === "visual" && visual);
      const matchesScope = evidenceScope === "all" || (evidenceScope === "characters" && row.forensic_artifact_kind === "character_occurrence") || (evidenceScope === "objects" && row.modality === "object") || (evidenceScope === "audio" && row.modality === "audio");
      return matchesFilter && matchesScope && (!search || `${row.label || ""} ${row.id} ${row.modality}`.toLocaleLowerCase().includes(search));
    }).sort((left, right) => Number(right.eligibility === "missing_visual_coordinates") - Number(left.eligibility === "missing_visual_coordinates"));
  }, [candidateFilter, candidateSearch, candidates, evidenceScope]);
  const candidatePageCount = Math.max(1, Math.ceil(filteredCandidates.length / CANDIDATE_PAGE_SIZE));
  const visibleCandidates = filteredCandidates.slice(candidatePage * CANDIDATE_PAGE_SIZE, (candidatePage + 1) * CANDIDATE_PAGE_SIZE);
  const selectedCandidate = candidates.find(row => row.id === selectedCandidateId);
  const boardEvidenceById = new Map((board?.evidence || []).map(row => [row.id, row]));
  const visualCandidateCount = candidates.filter(row => VISUAL_MODALITIES.has(row.modality)).length;
  const sourceTimeText = (row: Candidate) => { const seconds = Number(row.temporal_scope?.start_seconds ?? row.temporal_scope?.start); if (!Number.isFinite(seconds)) return "time unavailable"; const minutes = Math.floor(seconds / 60); return `${minutes}:${(seconds - minutes * 60).toFixed(3).padStart(6, "0")}`; };
  const isOnSourceBeat = (row: Candidate) => { const scope = row.temporal_scope || {}; const start = Number(scope.start_seconds ?? scope.start); const end = Number((scope as { end_seconds?: number; end?: number }).end_seconds ?? (scope as { end?: number }).end ?? start); return Number.isFinite(start) && Number.isFinite(end) && activeSourceTime >= start - 0.05 && activeSourceTime <= end + 0.5; };
  const navigateCandidateView = (filter: CandidateFilter) => { setCandidateFilter(filter); setCandidatePage(0); window.setTimeout(() => document.querySelector('[data-forensic-candidate-table="true"]')?.scrollIntoView({ behavior: "smooth", block: "start" }), 0); };
  const navigateClaims = () => window.setTimeout(() => document.querySelector('textarea[placeholder="Bounded analytical claim"]')?.scrollIntoView({ behavior: "smooth", block: "center" }), 0);
  const timelineRows = useMemo(() => candidates.filter(row => evidenceScope === "all" || (evidenceScope === "characters" && row.forensic_artifact_kind === "character_occurrence") || (evidenceScope === "objects" && row.modality === "object") || (evidenceScope === "audio" && row.modality === "audio")).filter(row => Number.isFinite(Number(row.temporal_scope?.start_seconds ?? row.temporal_scope?.start))).sort((left, right) => Number(left.temporal_scope?.start_seconds ?? left.temporal_scope?.start) - Number(right.temporal_scope?.start_seconds ?? right.temporal_scope?.start)), [candidates, evidenceScope]);
  const timelineDuration = Math.max(1, ...timelineRows.map(row => Number(row.temporal_scope?.end_seconds ?? row.temporal_scope?.end ?? row.temporal_scope?.start_seconds ?? row.temporal_scope?.start ?? 0)));
  const knownCharacters = useMemo(() => {
    const labels = new Map<string, string>();
    const add = (value: unknown) => {
      const label = String(value || "").trim();
      if (!label || /^(unattributed speaker|character present|person track\s*\d+|unknown)$/i.test(label)) return;
      const key = label.toLocaleLowerCase();
      if (!labels.has(key)) labels.set(key, label);
    };
    candidates.forEach(row => {
      const mature = row.maturity_state === "confirmed" || row.label_status === "analyst_confirmed" || row.authority === "explicit_user_confirmation";
      if (row.forensic_artifact_kind === "character_occurrence" && mature) add(row.label);
    });
    Object.values(communicationLens?.profile.communication.records_by_family || {}).flat().forEach(row => {
      if (["analyst_confirmed", "explicit_user_confirmation", "mature_user_confirmation"].includes(row.presenter?.status || "")) add(row.presenter?.label);
    });
    return [...labels.values()].sort((left, right) => left.localeCompare(right));
  }, [candidates, communicationLens]);
  const admitMediaObservation = (family: MediaProfileFamily, observation: MediaProfileObservation, index: number) => {
    const durationObservation = mediaLens?.profile.media.families.flatMap(row => row.observations).find(row => row.label === "Duration");
    const duration = Number(durationObservation?.value || 0);
    const start = Number(observation.temporal_scope?.start || 0);
    const end = Number(observation.temporal_scope?.end ?? duration ?? start);
    const evidence: Candidate = {
      id: `media-profile:${activeAnalysisId}:${family.family_id}:${index}`,
      label: `${family.label} · ${observation.label}: ${formatMediaValue(observation.value, observation.unit)}`,
      modality: "metadata",
      eligibility: "eligible_for_review",
      maturity_state: observation.maturity || (observation.status === "confirmed" ? "confirmed" : "candidate"),
      authority: observation.authority || (observation.status === "measured" ? "measured_automatic_detection" : "derived_candidate"),
      temporal_scope: { start, end: Number.isFinite(end) ? end : start },
      canonical_ref: { artifact: observation.source_artifact, collection: family.family_id, record_id: `${family.family_id}:${observation.label}` },
      media_profile_observation: observation,
    };
    void admit(evidence);
  };
  const saveCommunicationPresenter = async (row: CommunicationRecord, presenter: string) => {
    const start = Number(row.start || 0);
    const endCandidate = Number(row.end ?? start);
    const end = Number.isFinite(endCandidate) && endCandidate >= start ? endCandidate : start;
    const wording = typeof row.text === "string" ? row.text : typeof row.source_text === "string" ? row.source_text : typeof row.target_text === "string" ? row.target_text : "";
    const evidenceId = `forensic-speaker:${activeAnalysisId.slice(0, 24)}:${start.toFixed(3)}:${end.toFixed(3)}`.replace(/[^A-Za-z0-9._:-]/g, "-").slice(0, 240);
    setMessage(`Saving ${presenter} as the governed presenter…`);
    try {
      const result = await request(`/api/projects/${encodeURIComponent(projectId)}/narrative-agent-continuity/evidence`, {
        method: "POST",
        body: JSON.stringify({
          analysis_id: activeAnalysisId,
          agent: presenter,
          modality: "transcript_audio",
          start_seconds: start,
          end_seconds: end,
          evidence_id: evidenceId,
          original_text: wording,
          transcript_text: wording,
          source_ref: row.record_id,
          note: "Presenter corrected from Communications Forensics.",
          created_by: "analyst",
        }),
      });
      await load();
      setMessage(`${presenter} saved as mature data. Master Schema and dependent Communications views were refreshed (${result.status || "saved"}).`);
    } catch (error) {
      setMessage(String(error));
      throw error;
    }
  };
  const saveCommunicationAttributes = async (familyId: string, row: CommunicationRecord, values: Partial<{ class: string; evidence: string; basis: string }>) => {
    setMessage("Saving governed Communications attributes…");
    try {
      const result = await request(`/api/projects/${encodeURIComponent(projectId)}/communication-attribute-corrections`, {
        method: "POST",
        body: JSON.stringify({
          analysis_id: activeAnalysisId,
          family_id: familyId,
          record_id: row.record_id,
          start_seconds: Number(row.start || 0),
          end_seconds: Number(row.end ?? row.start ?? 0),
          values,
          created_by: "analyst",
        }),
      });
      await load();
      setMessage(`Corrected ${Object.keys(values).join(", ")} saved as mature data (${result.status || "saved"}).`);
    } catch (error) {
      setMessage(String(error));
      throw error;
    }
  };
  const saveTopicCandidateReview = async (candidate: TopicCandidate, decision: TopicThreadDecision, edit: TopicThreadEdit) => {
    setMessage(`${decision === "confirm" ? "Confirming" : decision === "reject" ? "Rejecting" : "Saving"} Topic thread…`);
    try {
      const result = await request(`/api/projects/${encodeURIComponent(projectId)}/topic-candidate-corrections`, {
        method: "POST",
        body: JSON.stringify({
          analysis_id: activeAnalysisId,
          candidate_id: candidate.candidate_id,
          decision,
          label: edit.label || candidate.label,
          description: edit.description,
          review_note: edit.reviewNote,
          producer_id: communicationLens?.profile.communication.topic_model?.producer?.producer_id,
          producer_artifact_sha256: communicationLens?.profile.communication.topic_model?.producer?.artifact_sha256,
          created_by: "analyst",
        }),
      });
      await load();
      setMessage(decision === "revise" ? `Topic thread saved as exploratory analyst work (${result.status || "saved"}).` : `Topic candidate ${decision === "confirm" ? "confirmed for the governed codebook" : "rejected"} as mature review data (${result.status || "saved"}).`);
    } catch (error) {
      setMessage(String(error));
      throw error;
    }
  };
  const refreshCommunicationAfterTextAdmission = async () => {
    const scope = `project_id=${encodeURIComponent(projectId)}&workspace_id=${encodeURIComponent(workspaceId)}`;
    const [manifest, lens] = await Promise.all([
      request(`/api/analysis/${activeAnalysisId}/communication/text-sources?${scope}`),
      request(`/api/forensic-board/${activeAnalysisId}/lenses/communication?${scope}&refresh=true`),
    ]);
    setTextSourceManifest(manifest);
    setCommunicationLens(lens);
    setCommunicationLensState("ready");
  };
  const admitDirectText = async () => {
    if (!directTextDraft.trim()) return;
    setTextAdmissionState("saving");
    try {
      const result = await request(`/api/analysis/${activeAnalysisId}/communication/text-input/admit`, {
        method: "POST",
        body: JSON.stringify({ project_id: projectId, workspace_id: workspaceId, text: directTextDraft, title: directTextTitle.trim() || "Direct textual input" }),
      });
      await refreshCommunicationAfterTextAdmission();
      window.dispatchEvent(new CustomEvent("project-sources-changed"));
      setDirectTextDraft("");
      setDirectTextTitle("");
      setTextAdmissionState("idle");
      setMessage(result.status === "already_admitted" ? "This textual source was already admitted." : "Text admitted and Communications Forensics refreshed.");
    } catch (error) { setTextAdmissionState("error"); setMessage(String(error)); }
  };
  const admitTextFile = async (file: File) => {
    setTextAdmissionState("saving");
    const form = new FormData();
    form.append("project_id", projectId);
    form.append("workspace_id", workspaceId);
    form.append("file", file);
    try {
      const result = await request(`/api/analysis/${activeAnalysisId}/communication/text-sources/admit`, { method: "POST", body: form });
      await refreshCommunicationAfterTextAdmission();
      window.dispatchEvent(new CustomEvent("project-sources-changed"));
      setTextAdmissionState("idle");
      setMessage(result.status === "already_admitted" ? `${file.name} was already admitted.` : `${file.name} admitted and Communications Forensics refreshed.`);
    } catch (error) { setTextAdmissionState("error"); setMessage(String(error)); }
  };
  const openTextOccurrence = async (occurrence: TopicOccurrence) => {
    const versionId = occurrence.source_pointer?.source_version_id || occurrence.source_pointer?.text_range?.text_version_id || "";
    const sourceKey = versionId.startsWith("sha256:") ? versionId.slice(7) : "";
    const startChar = Number(occurrence.source_pointer?.text_range?.start_char);
    const endChar = Number(occurrence.source_pointer?.text_range?.end_char);
    if (!/^[0-9a-f]{64}$/.test(sourceKey) || !Number.isInteger(startChar) || !Number.isInteger(endChar)) {
      setMessage("This textual occurrence has no reopenable canonical source pointer.");
      return;
    }
    try {
      const payload = await request(`/api/analysis/${activeAnalysisId}/communication/text-sources/${sourceKey}?project_id=${encodeURIComponent(projectId)}&workspace_id=${encodeURIComponent(workspaceId)}`) as CanonicalTextSource;
      setSelectedTextSource({ payload, startChar, endChar });
      setTextSourcesOpen(true);
      setMessage("Opened the governed textual source at its canonical Unicode range.");
    } catch (error) { setMessage(String(error)); }
  };
  const selectedCanonicalText = selectedTextSource?.payload.representation.text || "";
  const selectedPreviewStart = selectedTextSource ? Math.max(0, selectedTextSource.startChar - 240) : 0;
  const selectedPreviewEnd = selectedTextSource ? Math.min(selectedCanonicalText.length, selectedTextSource.endChar + 240) : 0;
  const textSourceControls = <details open={textSourcesOpen} onToggle={event => setTextSourcesOpen(event.currentTarget.open)} data-communication-text-admission="true" data-communication-subdropdown="textual-sources" className="mb-2 rounded border border-white/10 bg-black/15"><summary className="flex cursor-pointer list-none items-center justify-between p-3 font-semibold text-slate-200"><span>Textual sources</span><span className="text-[10px] font-normal text-slate-500">{textSourceManifest?.sources.length || 0} admitted</span></summary><div className="border-t border-white/10 p-3"><p className="mb-3 text-slate-400">Admit direct Unicode, UTF-8/UTF-16 plain text, or PDF. Born-digital PDFs use embedded text; image-only pages use local English OCR. Original bytes and canonical page/text pointers remain inside the active project boundary.</p><div className="grid gap-2 md:grid-cols-[minmax(160px,.5fr)_minmax(280px,1fr)_auto]"><input aria-label="Text source title" className="rounded border border-white/10 bg-[#17191c] p-2" value={directTextTitle} onChange={event => setDirectTextTitle(event.target.value)} placeholder="Source title" /><textarea aria-label="Direct textual source" className="min-h-20 rounded border border-white/10 bg-[#17191c] p-2" value={directTextDraft} onChange={event => setDirectTextDraft(event.target.value)} placeholder="Paste governed textual source…" /><button disabled={!directTextDraft.trim() || textAdmissionState === "saving"} className="rounded border border-cyan-400/30 px-3 py-2 text-cyan-100 disabled:opacity-40" onClick={() => void admitDirectText()}>{textAdmissionState === "saving" ? "Admitting…" : "Admit text"}</button></div><div className="mt-3 flex items-center gap-3"><label className="cursor-pointer rounded border border-white/15 px-3 py-2 text-slate-200 hover:border-cyan-400/40"><span>Choose .txt or .pdf source</span><input type="file" accept=".txt,.pdf,text/plain,application/pdf" className="sr-only" disabled={textAdmissionState === "saving"} onChange={event => { const file = event.target.files?.[0]; if (file) void admitTextFile(file); event.currentTarget.value = ""; }} /></label><span className="text-slate-500">Scanned PDFs are OCR-derived and retain that qualification; other document adapters remain unavailable.</span></div>{textSourceManifest?.sources.length ? <div className="mt-3 max-h-44 overflow-auto rounded border border-white/10"><div className="grid grid-cols-[1fr_110px_100px] gap-2 bg-[#17191c] p-2 text-[10px] uppercase text-slate-500"><span>Source</span><span>Sentences</span><span>Adapter</span></div>{textSourceManifest.sources.map(source => <div key={source.source_key} className="grid grid-cols-[1fr_110px_100px] gap-2 border-t border-white/5 p-2"><span><span className="block text-slate-200">{source.title || source.original_filename || source.source_key.slice(0, 12)}</span><span className="font-mono text-[10px] text-slate-500">{source.source_key.slice(0, 16)}…</span></span><span>{source.sentence_count ?? "—"}</span><span>{source.adapter_id?.replaceAll("_", " ") || "—"}</span></div>)}</div> : null}{selectedTextSource && <section data-canonical-text-source-viewer="true" className="mt-3 rounded border border-cyan-400/20 bg-black/20"><header className="flex items-center justify-between border-b border-white/10 p-2"><span className="font-semibold text-cyan-100">{selectedTextSource.payload.source.title || "Governed textual source"}</span><span className="font-mono text-[10px] text-slate-500">Unicode {selectedTextSource.startChar}–{selectedTextSource.endChar}</span></header><pre className="max-h-64 overflow-auto whitespace-pre-wrap p-3 font-sans leading-relaxed text-slate-300">{selectedCanonicalText.slice(selectedPreviewStart, selectedTextSource.startChar)}<mark className="bg-amber-300/30 text-amber-100">{selectedCanonicalText.slice(selectedTextSource.startChar, selectedTextSource.endChar)}</mark>{selectedCanonicalText.slice(selectedTextSource.endChar, selectedPreviewEnd)}</pre></section>}</div></details>;
  const timelineView = <PanelDropdown title="Source timeline" meta={`${timelineRows.length} occurrences`}><div data-forensic-source-timeline="true"><div className="grid gap-2 p-3 md:grid-cols-2"><label className="text-slate-400">Evidence scope<select value={evidenceScope} onChange={event => setEvidenceScope(event.target.value as EvidenceScope)} className="mt-1 w-full rounded border border-white/10 bg-[#17191c] p-2 text-slate-100"><option value="characters">Character occurrences</option><option value="objects">Objects and props</option><option value="audio">Audio evidence</option><option value="all">All forensic evidence</option></select></label><div className="self-end text-slate-400">Every governed occurrence remains a distinct source-linked Forensic artefact.</div></div><div className="relative min-h-28 overflow-x-auto p-4"><div className="relative h-20 min-w-[900px] rounded bg-white/[.03]"><div className="absolute inset-y-0 w-px bg-amber-300" style={{ left: `${Math.min(100, Math.max(0, activeSourceTime / timelineDuration * 100))}%` }} />{timelineRows.map((row, index) => { const start = Number(row.temporal_scope?.start_seconds ?? row.temporal_scope?.start ?? 0); return <button key={row.id} title={`${row.label || "Forensic occurrence"} · ${sourceTimeText(row)}`} onClick={() => focusSource(row)} className={`absolute h-3 min-w-2 rounded border ${selectedCandidateId === row.id ? "border-white bg-cyan-300" : "border-cyan-300/60 bg-cyan-500/40"}`} style={{ left: `${start / timelineDuration * 100}%`, top: `${8 + (index % 5) * 13}px`, width: "8px" }} aria-label={`Open ${row.label || "Forensic occurrence"} at ${sourceTimeText(row)}`} />; })}</div><div className="mt-2 flex justify-between font-mono text-[10px] text-slate-500"><span>0:00</span><span>{Math.floor(timelineDuration / 60)}:{String(Math.round(timelineDuration % 60)).padStart(2, "0")}</span></div></div>{timelineRows.length === 0 && <div className="border-t border-white/10 p-4 text-slate-500">No source-timed evidence is available for this scope.</div>}</div></PanelDropdown>;
  const behavioralProfile = behavioralLens?.profile.behavioral;
  const behavioralLensSection = <PanelDropdown title="Behavioral lens" meta={behavioralLensState === "ready" ? behavioralLens?.status : behavioralLensState}><section data-forensic-behavioral-lens="true" className="bg-violet-950/5"><div className="flex items-center justify-between gap-3 border-b border-white/10 p-3"><div><div className="text-[10px] uppercase tracking-[.16em] text-violet-300">Behavioral Forensics</div><h3 className="mt-1 font-semibold">Behavioral Profile</h3><p className="mt-1 text-slate-400">Source-timed movement, pose, line-of-sight, gesture and interaction measurements. Geometry never establishes intention or meaning.</p></div><span className="text-slate-400">{behavioralLensState === "ready" ? behavioralLens?.status : behavioralLensState}</span></div>{behavioralProfile && <div data-forensic-behavioral-profile="true" className="p-3"><div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-5">{Object.entries(behavioralProfile.availability).map(([family, state]) => <div key={family} className="rounded border border-white/10 bg-black/20 p-2"><div className="text-slate-300">{family.replaceAll("_", " ")}</div><div className={state === "measured" ? "mt-1 text-emerald-300" : "mt-1 text-amber-300"}>{state.replaceAll("_", " ")}</div></div>)}</div><div className="mb-2 text-slate-500">{behavioralProfile.summary.measurement_count} source-linked records · {behavioralProfile.summary.mature_confirmed || 0} mature confirmations first · {behavioralProfile.summary.spatially_anchored} spatial anchors</div><div className="max-h-[460px] overflow-auto rounded border border-white/10"><div className="sticky top-0 grid grid-cols-[90px_140px_160px_1fr_110px] gap-2 bg-[#17191c] p-2 text-[10px] uppercase tracking-wide text-slate-500"><span>Source</span><span>Family</span><span>Subject</span><span>Measurement</span><span>Action</span></div>{behavioralProfile.timeline.map(row => <div key={row.record_id} className={`grid grid-cols-[90px_140px_160px_1fr_110px] items-start gap-2 border-t p-2 ${row.maturity === "mature_confirmed" ? "border-emerald-400/20 bg-emerald-950/10" : "border-white/5"}`}><button className="text-left font-mono text-cyan-200 hover:underline" onClick={() => focusBehavioralSource(row)}>{formatSourceClock(row.source_interval.start)}</button><span className="text-violet-200">{row.family.replaceAll("_", " ")}</span><span>{row.subject_ref || "unresolved subject"}</span><span><span className="block text-slate-200">{row.label}</span><span className="text-[10px] text-slate-500">{row.authority.replaceAll("_", " ")} · {row.maturity.replaceAll("_", " ")}{row.target?.label ? ` · target candidate: ${row.target.label}` : ""}</span>{row.qualification && <span className="mt-1 block text-[10px] text-amber-200">{row.qualification}</span>}</span><button className="rounded border border-cyan-400/30 px-2 py-1 text-cyan-100" onClick={() => focusBehavioralSource(row)}>{row.spatially_renderable === false ? "Go to source" : "Show in Video"}</button></div>)}{behavioralProfile.timeline.length === 0 && <div className="p-4 text-slate-500">No Behavioral measurements are available. Unsupported families abstain; they are not reported as absent behavior.</div>}</div><details className="mt-3 rounded border border-white/10"><summary className="cursor-pointer p-2 text-slate-300">Scientific limitations and governance</summary><ul className="list-disc border-t border-white/10 p-3 pl-7 text-slate-400">{behavioralProfile.limitations.map(item => <li key={item}>{item}</li>)}</ul></details></div>}{behavioralLensState === "unavailable" && <div className="p-4 text-slate-400">The Behavioral Profile is unavailable in the running service. Existing forensic evidence remains unchanged.</div>}</section></PanelDropdown>;
  const mediaLensSection = <PanelDropdown title="Media lens" meta={mediaLensState === "ready" ? mediaLens?.status : mediaLensState}><section data-forensic-media-lens="true" className="bg-violet-950/5"><div className="flex items-center justify-between gap-3 border-b border-white/10 p-3"><div><div className="text-[10px] uppercase tracking-[.16em] text-violet-300">Media Forensics</div><h3 className="mt-1 font-semibold">Media Profile</h3><p className="mt-1 text-slate-400">The source as a technically constructed and aesthetically organized media object.</p></div><span className="text-slate-400">{mediaLensState === "ready" ? mediaLens?.status : mediaLensState}</span></div>{mediaLens && <MediaProfileView profile={mediaLens.profile.media} boardRevision={mediaLens.board_revision} boardEvidence={mediaLens.summary.evidence} claims={mediaLens.summary.claims} limitations={mediaLens.limitations} onSeek={seconds => publishSourceTime(activeAnalysisId, seconds)} onAdmit={admitMediaObservation} />}{mediaLensState === "unavailable" && <div className="p-4 text-slate-400">The Media Profile is unavailable in the running analysis service. Existing Board evidence remains unchanged.</div>}</section></PanelDropdown>;
  const communicationLensSection = <PanelDropdown title="Communications lens" meta={communicationLensState === "ready" ? communicationLens?.status : communicationLensState}><section data-forensic-communication-lens="true" className="bg-violet-950/5"><div className="flex items-center justify-between gap-3 border-b border-white/10 p-3"><div><div className="text-[10px] uppercase tracking-[.16em] text-violet-300">Communicational Forensics</div><h3 className="mt-1 font-semibold">Communicational Profile</h3><p className="mt-1 text-slate-400">Arguments, pragmatic functions, discourse, SFL, narrative and multimodal communication.</p></div><span className="text-slate-400">{communicationLensState === "ready" ? communicationLens?.status : communicationLensState}</span></div><div className="px-3 pt-3">{textSourceControls}</div>{communicationLens && <CommunicationProfileView profile={communicationLens.profile.communication} knownCharacters={knownCharacters} onSeek={seconds => publishSourceTime(activeAnalysisId, seconds)} onOpenText={openTextOccurrence} onSavePresenter={saveCommunicationPresenter} onSaveAttributes={saveCommunicationAttributes} onReviewTopic={saveTopicCandidateReview} />}{communicationLensState === "unavailable" && <div className="p-4 text-slate-400">The Communicational Profile is unavailable. Existing Board evidence remains unchanged.</div>}</section></PanelDropdown>;

  return <div data-vaa1-forensic-evidence-board="true" className="h-full overflow-auto bg-[#101113] p-4 text-xs text-slate-200">
    <header className="mb-4 rounded border border-violet-400/20 bg-violet-950/10 p-4">
      <div className="text-[10px] uppercase tracking-[.2em] text-violet-300">Forensics analysis</div>
      <h2 className="mt-1 text-lg font-semibold text-slate-100">Operational forensic lenses</h2>
      <p className="mt-1 text-slate-400">Inspect measured evidence through three independent local lenses. External assistant availability does not control forensic hydration. Shared evidence expands only when opened.</p>
    </header>
    {behavioralLensSection}
    {communicationLensSection}
    {mediaLensSection}
    <PanelDropdown title="Shared evidence and review tools" onExpandedChange={setSharedEvidenceExpanded} meta={candidateHydrationState === "ready" ? `${summary.total} candidates` : candidateHydrationState === "deferred" ? "open to load" : candidateHydrationState}>
    <div className="p-3">
    {timelineView}
    <PanelDropdown title="Evidence Board overview" meta={hydrationState === "ready" ? "hydrated" : hydrationState === "error" ? "load failed" : "loading"}>
    <div className="p-3">
    <header className="mb-4 border-b border-cyan-400/20 pb-3"><div className="flex items-center justify-between gap-3"><div><div className="text-[10px] uppercase tracking-[.18em] text-cyan-300">Forensic package / shared evidence</div><h2 className="mt-2 text-lg font-semibold">Evidence Board</h2></div><div className="flex items-center gap-2"><span className={`rounded px-2 py-1 text-[10px] uppercase ${hydrationState === "ready" ? "bg-emerald-400/10 text-emerald-200" : hydrationState === "error" ? "bg-rose-400/10 text-rose-200" : "bg-cyan-400/10 text-cyan-200"}`}>{hydrationState === "ready" ? "hydrated" : hydrationState === "error" ? "load failed" : "loading evidence"}</span>{hydrationState === "error" && <button className="rounded border border-cyan-400/40 px-2 py-1 text-cyan-100" onClick={() => { recoveryAttempts.current = 0; void load(); }}>Retry</button>}</div></div><p className="mt-1 text-slate-400">Canonical evidence remains in its source artifact. This board stores governed references, claims and review decisions.</p></header>
    <div className="mb-4 grid grid-cols-4 gap-2"><button className={`rounded border bg-black/20 p-3 text-left hover:border-cyan-400/50 ${candidateFilter === "admitted" ? "border-cyan-300" : "border-white/10"}`} onClick={() => navigateCandidateView("admitted")}><div className="text-slate-500">Board evidence · open</div><div className="mt-1 text-lg text-cyan-100">{board?.evidence.length ?? "—"}</div></button><button className="rounded border border-white/10 bg-black/20 p-3 text-left hover:border-cyan-400/50" onClick={navigateClaims}><div className="text-slate-500">Claims · open</div><div className="mt-1 text-lg text-cyan-100">{board?.claims.length ?? "—"}</div></button><button className={`rounded border bg-black/20 p-3 text-left hover:border-cyan-400/50 ${candidateFilter === "visual" ? "border-cyan-300" : "border-white/10"}`} onClick={() => navigateCandidateView("visual")}><div className="text-slate-500">Visual candidates · open</div><div className="mt-1 text-lg text-cyan-100">{candidateHydrationState === "ready" ? visualCandidateCount : "—"}</div></button><button className={`rounded border bg-black/20 p-3 text-left hover:border-amber-300/60 ${candidateFilter === "coordinates" ? "border-amber-300" : "border-white/10"}`} onClick={() => navigateCandidateView("coordinates")}><div className="text-slate-500">Coordinates needed · open</div><div className="mt-1 text-lg text-amber-200">{candidateHydrationState === "ready" ? summary.missing_visual_coordinates : "—"}</div></button></div>
    {candidateHydrationState === "loading" && <div className="mb-3 rounded border border-cyan-400/20 bg-cyan-950/10 p-3 text-cyan-100">Loading shared candidates in the background. The forensic lenses remain usable.</div>}
    {candidateHydrationState === "error" && <button className="mb-3 rounded border border-cyan-400/40 px-3 py-2 text-cyan-100" onClick={() => void loadCandidates()}>Retry shared evidence</button>}
    {summary.missing_visual_coordinates > 0 && <div className="flex items-center justify-between gap-3 rounded border border-amber-400/30 bg-amber-400/5 p-3 text-amber-100"><span>{summary.missing_visual_coordinates} visual candidates need source coordinates.</span><button className="rounded bg-amber-300 px-3 py-2 font-semibold text-black" onClick={() => { const first = candidates.find(row => row.eligibility === "missing_visual_coordinates"); if (first) recoverCoordinates(first); }}>Add coordinates now</button></div>}
    </div>
    </PanelDropdown>
    <PanelDropdown title="Evidence candidates" meta={`${filteredCandidates.length} shown`}>
    <span data-forensic-candidate-table="true" className="block scroll-mt-4" />
    <section><div className="border-b border-white/10 p-3"><div className="grid gap-2 md:grid-cols-3"><label className="text-slate-400">Maturity view<select className="mt-1 w-full rounded border border-white/10 bg-[#17191c] p-2 text-slate-100" value={candidateFilter} onChange={event => { setCandidateFilter(event.target.value as CandidateFilter); setCandidatePage(0); }}><option value="all">All ({summary.total})</option><option value="coordinates">Coordinates needed ({summary.missing_visual_coordinates})</option><option value="eligible">Ready ({summary.eligible})</option><option value="admitted">Admitted ({summary.admitted})</option><option value="audio">Audio</option><option value="visual">Visual</option></select></label><label className="text-slate-400">Evidence scope<select value={evidenceScope} onChange={event => { setEvidenceScope(event.target.value as EvidenceScope); setCandidatePage(0); }} className="mt-1 w-full rounded border border-white/10 bg-[#17191c] p-2 text-slate-100"><option value="characters">Character occurrences</option><option value="objects">Objects and props</option><option value="audio">Audio evidence</option><option value="all">All forensic evidence</option></select></label><label className="text-slate-400">Search<input className="mt-1 w-full rounded border border-white/10 bg-black/30 p-2" value={candidateSearch} onChange={event => { setCandidateSearch(event.target.value); setCandidatePage(0); }} placeholder="Label, source row or modality" /></label></div></div><div className="sticky top-0 z-10 grid grid-cols-[minmax(220px,1fr)_90px_110px_160px_220px] gap-2 border-b border-white/10 bg-[#17191c] px-2 py-2 text-[10px] uppercase tracking-wide text-slate-500"><span>Candidate</span><span>Modality</span><span>Source time</span><span>Status</span><span className="text-right">Anchor / action</span></div><div className="max-h-[480px] overflow-auto">{visibleCandidates.map(row => { const visual = VISUAL_MODALITIES.has(row.modality); return <div key={row.id} data-source-clock-current={isOnSourceBeat(row) ? "true" : undefined} data-selected={selectedCandidateId === row.id ? "true" : undefined} className={`grid grid-cols-[minmax(220px,1fr)_90px_110px_160px_220px] items-center gap-2 border-b border-white/5 p-2 ${selectedCandidateId === row.id ? "bg-cyan-900/30 ring-1 ring-inset ring-cyan-200/70" : ""}`}><button className="truncate text-left text-cyan-200 hover:underline" title={`${row.label || row.id} · ${row.id}`} onClick={() => focusSource(row)}>{row.label || row.id}</button><span>{row.modality}</span><button className="text-left font-mono text-slate-300 hover:text-cyan-200" onClick={() => focusSource(row)}>{sourceTimeText(row)}</button><span className={row.eligibility === "missing_visual_coordinates" ? "text-amber-300" : row.eligibility === "admitted" ? "text-cyan-300" : "text-emerald-300"}>{row.eligibility === "missing_visual_coordinates" ? `${row.maturity_state === "confirmed" ? "confirmed · " : ""}coordinates needed` : row.eligibility === "admitted" ? `${row.maturity_state} · on board` : row.maturity_state === "confirmed" ? "confirmed · ready to reference" : row.eligibility.replaceAll("_", " ")}</span><div className="flex items-center justify-end gap-2"><code className="truncate text-slate-500">{visual ? (row.visual_coordinates ? `${row.visual_coordinates.x},${row.visual_coordinates.y} ${row.visual_coordinates.width}×${row.visual_coordinates.height}` : "source region needed") : `temporal · ${sourceTimeText(row)}`}</code>{row.eligibility === "missing_visual_coordinates" && <button className="shrink-0 rounded bg-amber-300 px-2 py-1 font-semibold text-black" onClick={() => recoverCoordinates(row)}>Add now</button>}{row.eligibility === "eligible_for_review" && <button disabled={board?.evidence.some(item => item.id === row.id)} className="shrink-0 rounded border border-cyan-400/30 px-2 py-1 disabled:opacity-30" title={row.maturity_state === "confirmed" ? "Add the confirmed Master Schema evidence as a Board reference" : "Add this review candidate as a Board reference"} onClick={() => admit(row)}>Add to board</button>}</div></div>; })}{visibleCandidates.length === 0 && <div className="p-6 text-center text-slate-500">No candidates match this view.</div>}</div><div className="flex items-center justify-between border-t border-white/10 p-2 text-slate-400"><span>Page {Math.min(candidatePage + 1, candidatePageCount)} of {candidatePageCount}</span><div className="flex gap-1"><button disabled={candidatePage === 0} className="rounded border border-white/10 px-2 py-1 disabled:opacity-30" onClick={() => setCandidatePage(page => Math.max(0, page - 1))}>Previous</button><button disabled={candidatePage + 1 >= candidatePageCount} className="rounded border border-white/10 px-2 py-1 disabled:opacity-30" onClick={() => setCandidatePage(page => Math.min(candidatePageCount - 1, page + 1))}>Next</button></div></div></section>
    </PanelDropdown>
    {selectedCandidate && <PanelDropdown key={selectedCandidate.id} title="Selected source evidence" initiallyOpen><section data-forensic-evidence-sheet="true" className="bg-cyan-950/5 p-3"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="text-[10px] uppercase tracking-wide text-cyan-300">Selected source evidence</div><h3 className="mt-1 text-base font-semibold text-slate-100">{selectedCandidate.label || "Unnamed evidence"}</h3><div className="mt-1 text-slate-400">{selectedCandidate.modality} · {sourceTimeText(selectedCandidate)} · {selectedCandidate.maturity_state || "candidate"}</div></div><div className="flex gap-2"><button className="rounded border border-white/15 px-3 py-2 text-slate-300" onClick={() => setSelectedCandidateId("")}>Clear selection</button><button className="rounded border border-cyan-400/40 px-3 py-2 text-cyan-100" onClick={() => showSource(selectedCandidate)}>Show source and BBox</button>{selectedCandidate.eligibility === "eligible_for_review" && !board?.evidence.some(item => item.id === selectedCandidate.id) && <button className="rounded bg-cyan-700 px-3 py-2 text-white" onClick={() => admit(selectedCandidate)}>Add to board</button>}</div></div><div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4"><div className="rounded bg-black/20 p-2"><div className="text-slate-500">Authority</div><div className="mt-1 text-slate-200">{selectedCandidate.authority || "not supplied"}</div></div><div className="rounded bg-black/20 p-2"><div className="text-slate-500">Label state</div><div className="mt-1 text-slate-200">{selectedCandidate.label_status || selectedCandidate.source_maturity || "candidate"}</div></div><div className="rounded bg-black/20 p-2"><div className="text-slate-500">Source region</div><div className="mt-1 font-mono text-slate-200">{selectedCandidate.visual_coordinates ? `${Number(selectedCandidate.visual_coordinates.x).toFixed(4)}, ${Number(selectedCandidate.visual_coordinates.y).toFixed(4)} · ${Number(selectedCandidate.visual_coordinates.width).toFixed(4)}×${Number(selectedCandidate.visual_coordinates.height).toFixed(4)}` : "not available"}</div></div><div className="rounded bg-black/20 p-2"><div className="text-slate-500">Coordinate source</div><div className="mt-1 text-slate-200">{selectedCandidate.coordinate_provenance?.source_artifact || "not supplied"}</div></div></div><details className="mt-3 rounded border border-white/10 p-2"><summary className="cursor-pointer text-slate-400">Canonical traceback</summary><dl className="mt-2 grid grid-cols-[120px_1fr] gap-1 text-slate-300"><dt>Artifact</dt><dd>{selectedCandidate.canonical_ref?.artifact || "not supplied"}</dd><dt>Collection</dt><dd>{selectedCandidate.canonical_ref?.collection || "not supplied"}</dd><dt>Record</dt><dd className="break-all font-mono">{selectedCandidate.canonical_ref?.record_id || selectedCandidate.id}</dd><dt>Coordinate method</dt><dd>{selectedCandidate.coordinate_provenance?.method || "not supplied"}</dd></dl></details></section></PanelDropdown>}
    <PanelDropdown title="Create evidence-linked claim"><section className="p-3"><textarea className="min-h-20 w-full bg-black/30 p-2" value={statement} onChange={event => setStatement(event.target.value)} placeholder="Bounded analytical claim" /><div className="mt-2 grid grid-cols-4 gap-2">{([['person', ['', 'first_person', 'second_person', 'third_person']], ['scale', ['', 'micro', 'meso', 'macro']], ['orientation', ['', 'intrinsic', 'social']], ['expression', ['', 'implicit', 'explicit']]] as const).map(([dimension, values]) => <label key={dimension} className="text-slate-400">{dimension}<select className="mt-1 w-full bg-black/30 p-2 text-slate-200" value={perspectives[dimension]} onChange={event => setPerspectives(current => ({ ...current, [dimension]: event.target.value }))}>{values.map(value => <option key={value} value={value}>{value ? value.replaceAll('_', ' ') : 'unassigned'}</option>)}</select></label>)}</div>{(perspectives.orientation === 'intrinsic' || perspectives.expression === 'implicit') && <textarea className="mt-2 w-full bg-black/30 p-2" value={perspectiveRationale} onChange={event => setPerspectiveRationale(event.target.value)} placeholder="Required rationale for intrinsic or implicit assignment" />}<div className="mt-2 flex flex-wrap gap-2">{(board?.evidence || []).map(row => <label key={row.id} className="rounded border border-white/10 p-2"><input type="checkbox" checked={selectedEvidence.includes(row.id)} onChange={() => setSelectedEvidence(current => current.includes(row.id) ? current.filter(item => item !== row.id) : [...current, row.id])} /> <span className="ml-1">{row.label || row.id}</span></label>)}</div><button disabled={!statement.trim() || !selectedEvidence.length || ((perspectives.orientation === 'intrinsic' || perspectives.expression === 'implicit') && !perspectiveRationale.trim())} className="mt-3 rounded bg-cyan-700 px-3 py-2 disabled:opacity-30" onClick={createClaim}>Create candidate claim</button></section></PanelDropdown>
    <PanelDropdown title="Claims and decisions"><section data-forensic-claims="true" className="scroll-mt-4">{(board?.claims || []).map(claim => <div key={claim.id} className="border-b border-white/10 p-3"><div className="flex justify-between gap-3"><div><div className="text-sm text-slate-100">{claim.statement}</div><div className="mt-1 text-slate-500">{claim.evidence_refs.length} evidence refs · {claim.maturity_state}{claim.created_by_analyst_id ? ` · ${claim.created_by_analyst_id}` : ""}</div></div><div className="flex gap-1">{(["confirm", "contest", "reject"] as const).filter(action => claim.maturity_state !== ({ confirm: "confirmed", contest: "contested", reject: "rejected" }[action])).map(action => <button key={action} className="rounded border border-white/15 px-2" onClick={() => decide(claim.id, action)}>{action}</button>)}</div></div><div className="mt-2 flex flex-wrap gap-2">{claim.evidence_refs.map(ref => { const evidence = boardEvidenceById.get(ref); return <button key={ref} className="rounded border border-cyan-400/20 bg-cyan-950/10 px-2 py-1 text-cyan-100" onClick={() => evidence && focusSource(evidence)}>{evidence?.label || ref}</button>; })}</div>{claim.perspective_profile && <div className="mt-2 flex flex-wrap gap-1">{Object.entries(claim.perspective_profile).map(([dimension, assignment]) => <span key={dimension} className="rounded bg-white/5 px-2 py-1 text-slate-300">{dimension}: {assignment.value || "unassigned"}</span>)}</div>}{claim.active_decision_id && <details className="mt-2 text-slate-400"><summary className="cursor-pointer">Decision traceback</summary><code className="mt-1 block break-all">{claim.active_decision_id}</code></details>}</div>)}{!(board?.claims || []).length && <div className="p-4 text-slate-500">No claims yet. Add evidence to the Board, write a bounded claim, assign only justified perspectives, and save it for review.</div>}</section></PanelDropdown>
    {message && <PanelDropdown title="Panel notices"><pre className="whitespace-pre-wrap p-3 text-rose-200">{message}</pre></PanelDropdown>}
    </div>
    </PanelDropdown>
  </div>;
}
