"use client";

import { useEffect, useMemo, useState } from "react";
import { apiService, type SourceMediaMetadata } from "@/lib/api-service";
import { eventBus } from "@/lib/golden-layout-lib/eventBus";

type WebSource = NonNullable<NonNullable<SourceMediaMetadata["user_annotations"]>["web_metadata_sources"]>[number];

const join = (value?: string[]) => value?.filter(Boolean).join(", ") || "Not available";

export default function WebSourcesPanel() {
  const [analysisId, setAnalysisId] = useState(() => eventBus.getLast<string>("videoIdChanged") || "");
  const [metadata, setMetadata] = useState<SourceMediaMetadata | null>(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = async (id = analysisId) => {
    if (!id) return;
    setBusy(true);
    try {
      setMetadata(await apiService.getSourceMediaMetadata(id));
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load web sources.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const select = (id: string) => {
      setAnalysisId(id);
      void load(id);
    };
    eventBus.on("videoIdChanged", select);
    eventBus.on("activeAnalysisContext", select);
    if (analysisId) void load(analysisId);
    else eventBus.emit("activeAnalysisContextRequest", null);
    return () => {
      eventBus.off("videoIdChanged", select);
      eventBus.off("activeAnalysisContext", select);
    };
  }, []);

  const sources = useMemo(
    () => metadata?.user_annotations?.web_metadata_sources || [],
    [metadata],
  );

  const retrieve = async () => {
    if (!analysisId || !url.trim()) return;
    setBusy(true);
    setMessage("Retrieving and saving source evidence…");
    try {
      const next = await apiService.harvestSourceMediaWebMetadata(analysisId, url.trim());
      setMetadata(next);
      setUrl("");
      setMessage("Source retrieved and saved to the active analysis.");
      window.dispatchEvent(new CustomEvent("project-sources-changed"));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Retrieval failed.");
    } finally {
      setBusy(false);
    }
  };

  const setPreference = async (source: WebSource, preference: "main" | "supporting" | "background") => {
    if (!analysisId || !source.id) return;
    setBusy(true);
    try {
      setMetadata(await apiService.updateSourceMediaWebMetadataPreference(analysisId, source.id, preference));
      setMessage("Source governance updated.");
      window.dispatchEvent(new CustomEvent("project-sources-changed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[#17191d] p-3 text-slate-200">
      <div className="mb-3">
        <div className="text-[11px] uppercase tracking-[0.16em] text-cyan-200/70">Governed web evidence</div>
        <h2 className="mt-1 text-sm font-semibold">Web Sources</h2>
        <p className="mt-1 text-xs text-slate-500">Retrieve structured webpage evidence into the active analysis. Each source retains its URL, retrieval time, content digest, extracted fields, candidates, and governance state.</p>
      </div>

      <details open className="rounded border border-slate-800 bg-slate-950/20">
        <summary className="cursor-pointer px-3 py-2 text-[11px] uppercase tracking-[0.12em] text-slate-300">Add webpage</summary>
        <div className="flex gap-2 border-t border-slate-800 p-3">
          <input value={url} onChange={(event) => setUrl(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void retrieve(); }} placeholder="https://example.org/page" className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs outline-none focus:border-cyan-500/60" />
          <button type="button" disabled={busy || !analysisId || !url.trim()} onClick={() => void retrieve()} className="rounded border border-cyan-500/30 px-3 py-1.5 text-xs text-cyan-100 disabled:opacity-40">Retrieve</button>
        </div>
      </details>

      <details open className="mt-2 rounded border border-slate-800 bg-slate-950/20">
        <summary className="cursor-pointer px-3 py-2 text-[11px] uppercase tracking-[0.12em] text-slate-300">Source register <span className="ml-2 text-slate-500">{sources.length}</span></summary>
        <div className="space-y-2 border-t border-slate-800 p-2">
          {sources.map((source) => {
            const fields = source.fields || {};
            return (
              <details key={source.id || source.url} className="rounded border border-slate-800 bg-slate-900/30">
                <summary className="cursor-pointer px-3 py-2 text-xs"><span className="font-medium">{fields.title || source.url}</span><span className="ml-2 text-[10px] uppercase text-cyan-200/70">{source.preference || "supporting"}</span></summary>
                <div className="space-y-2 border-t border-slate-800 p-3 text-xs">
                  <div className="grid gap-2 md:grid-cols-3">
                    <div><div className="text-[10px] uppercase text-slate-500">Retrieved</div>{source.retrieved_at || "Not available"}</div>
                    <div><div className="text-[10px] uppercase text-slate-500">HTTP / bytes</div>{source.http_status || "—"} · {source.content_bytes?.toLocaleString() || "—"}</div>
                    <div className="min-w-0"><div className="text-[10px] uppercase text-slate-500">SHA-256</div><div className="truncate font-mono" title={source.content_sha256}>{source.content_sha256 || "Not available"}</div></div>
                  </div>
                  <div className="break-all text-cyan-200/80">{source.url}</div>
                  <details className="rounded border border-slate-800"><summary className="cursor-pointer px-2 py-1.5 text-[10px] uppercase text-slate-400">Media and production</summary><div className="grid gap-2 border-t border-slate-800 p-2 md:grid-cols-2"><div>Companies: {join(fields.production_companies)}</div><div>Countries: {join(fields.production_countries)}</div><div>Release: {join(fields.release_dates)}</div><div>Year: {join(fields.production_years)}</div><div>Runtime: {fields.runtime || "Not available"}</div><div>Language: {join(fields.languages)}</div><div>Distribution: {join(fields.distributors)}</div><div>Genre: {[fields.genre, fields.genre_subtype].filter(Boolean).join(" / ") || "Not available"}</div></div></details>
                  <details className="rounded border border-slate-800"><summary className="cursor-pointer px-2 py-1.5 text-[10px] uppercase text-slate-400">Narrative and contextual fields</summary><div className="space-y-2 border-t border-slate-800 p-2"><p>{fields.description || "Not available"}</p><div>People / agents: {join(fields.persons)}</div><div>Places: {join(fields.places)}</div><div>Dates: {join(fields.dates)}</div><div>Keywords: {join(fields.keywords)}</div></div></details>
                  <details className="rounded border border-slate-800"><summary className="cursor-pointer px-2 py-1.5 text-[10px] uppercase text-slate-400">Extraction candidates <span className="ml-1 text-slate-600">{source.candidates?.length || 0}</span></summary><div className="max-h-72 overflow-y-auto border-t border-slate-800 p-2">{(source.candidates || []).map((candidate, index) => <div key={`${candidate.field}-${index}`} className="grid grid-cols-[120px_1fr] gap-2 border-b border-slate-800/60 py-1"><span className="text-slate-500">{candidate.field}</span><span>{candidate.value}</span></div>)}</div></details>
                  <div className="flex flex-wrap gap-1.5">{(["main", "supporting", "background"] as const).map((preference) => <button key={preference} type="button" disabled={busy} onClick={() => void setPreference(source, preference)} className={`rounded border px-2 py-1 text-[11px] ${source.preference === preference ? "border-cyan-500/50 bg-cyan-950/30" : "border-slate-700"}`}>{preference}</button>)}</div>
                </div>
              </details>
            );
          })}
          {!sources.length && <div className="px-2 py-4 text-xs text-slate-500">No webpage sources saved for this analysis.</div>}
        </div>
      </details>
      {message && <div className="mt-2 rounded border border-slate-800 px-3 py-2 text-xs text-slate-400">{message}</div>}
    </div>
  );
}
