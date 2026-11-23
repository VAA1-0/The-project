"use client";

import { useEffect, useMemo, useState } from "react";
import { eventBus } from "@/lib/golden-layout-lib/eventBus";
import { apiService } from "@/lib/api-service";
import { useLayoutHost } from "../LayoutHost";
import { VideoService } from "@/lib/video-service";
import { getBrowserStorageItem, setBrowserStorageItem } from "@/lib/browser-storage";
import { openVideoAtTime } from "@/lib/video-navigation";
import { DatasceneComparisonMatrix } from "../DatasceneComparisonMatrix";

type ReportMode = "scan" | "review";

const SECTIONS = [
  ["summary", "Summary"],
  ["scenes", "Scenes"],
  ["structure", "Narrative structure"],
  ["agents", "Narrative agents"],
  ["statistics", "Statistics"],
  ["language", "Quant + POS"],
  ["lenses", "Selected lenses"],
  ["maturity", "Analysis maturity"],
  ["comparison", "Comparison matrix"],
] as const;

const REPORT_MATRIX_STORAGE_KEY = "vaa1.analysis.report.matrix.analyses";

async function loadArtifact(analysisId: string, type: string) {
  const response = await fetch(`/api/local-analysis/${analysisId}/download/${type}`, { cache: "no-store" });
  if (!response.ok) return null;
  return response.json();
}

function list(value: unknown): any[] {
  return Array.isArray(value) ? value : [];
}

function countRows(value: any): number {
  if (Array.isArray(value)) return value.length;
  if (!value || typeof value !== "object") return 0;
  for (const key of ["rows", "items", "results", "relationships", "scene_cards", "scenes", "profiles", "readings"]) {
    if (Array.isArray(value[key])) return value[key].length;
  }
  return 0;
}

function Missing({ children }: { children: React.ReactNode }) {
  return <div className="rounded border border-dashed border-slate-800 p-3 text-[11px] text-slate-500">{children}</div>;
}

export default function AnalysisReportPanel({ videoId: initialVideoId = "" }: { videoId?: string }) {
  const { openPanel } = useLayoutHost();
  const [videoId, setVideoId] = useState(initialVideoId || eventBus.getLast<string>("videoIdChanged") || "");
  const [mode, setMode] = useState<ReportMode>("scan");
  const [active, setActive] = useState("summary");
  const [completion, setCompletion] = useState<any>(null);
  const [artifacts, setArtifacts] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(false);
  const [matrixRows, setMatrixRows] = useState<any[]>([]);
  const [matrixProjectId, setMatrixProjectId] = useState("");
  const [selectedMatrixIds, setSelectedMatrixIds] = useState<string[]>([]);
  const [clusterComparison, setClusterComparison] = useState<any>(null);
  const [clusterComparisonBusy, setClusterComparisonBusy] = useState(false);
  const [clusterComparisonError, setClusterComparisonError] = useState("");
  const [corpusEditions, setCorpusEditions] = useState<any[]>([]);
  const [selectedCorpusEditionIds, setSelectedCorpusEditionIds] = useState<string[]>([]);
  const [corpusComparison, setCorpusComparison] = useState<any>(null);
  const [corpusComparisonBusy, setCorpusComparisonBusy] = useState(false);
  const [corpusComparisonError, setCorpusComparisonError] = useState("");
  const [selectedCorpusCell, setSelectedCorpusCell] = useState<any>(null);

  useEffect(() => {
    const handler = (id: string) => setVideoId(id);
    eventBus.on("videoIdChanged", handler);
    return () => eventBus.off("videoIdChanged", handler);
  }, []);

  useEffect(() => {
    if (!videoId) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([
      apiService.getAnalysisCompletion(videoId),
      loadArtifact(videoId, "mise_en_scene_scene_cards"),
      loadArtifact(videoId, "narrative_lens_reading"),
      loadArtifact(videoId, "narrative_agent_continuity_projection"),
      loadArtifact(videoId, "native_statistical_interpretation"),
      loadArtifact(videoId, "pos_analysis"),
      loadArtifact(videoId, "quan_analysis"),
    ]).then(([nextCompletion, scenes, narrative, agents, statistics, pos, quant]) => {
      if (cancelled) return;
      setCompletion(nextCompletion);
      setArtifacts({ scenes, narrative, agents, statistics, pos, quant });
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [videoId]);

  useEffect(() => {
    let cancelled = false;
    const requestedProject = typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("activeProject")?.trim() || "bond-cop30-helsinki"
      : "";
    setMatrixProjectId(requestedProject);
    VideoService.list(200).then(async (records) => {
      const completed = records.filter((record) => record.status === "completed").slice(0, 30);
      const catalogueRows = completed.map((record) => ({
        id: record.id,
        name: record.name || record.id,
        loadingEvidence: true,
      }));
      if (cancelled) return;
      // Selection is a catalogue concern. Do not make the controls wait for
      // every (potentially large) completion account to hydrate.
      setMatrixRows(catalogueRows);
      let saved: string[] = [];
      try { saved = JSON.parse(getBrowserStorageItem(REPORT_MATRIX_STORAGE_KEY) || "[]"); } catch { saved = []; }
      const eligible = saved.filter((id) => catalogueRows.some((row) => row.id === id));
      setSelectedMatrixIds(eligible.length ? eligible : catalogueRows.map((row) => row.id));

      const rows = await Promise.all(completed.map(async (record) => {
        try {
          const result = await apiService.getAnalysisCompletion(record.id);
          return { id: record.id, name: result.account?.source?.filename || record.name || record.id, ...result.account?.evidence };
        } catch {
          return { id: record.id, name: record.name || record.id, unavailable: true };
        }
      }));
      if (cancelled) return;
      setMatrixRows(rows);
    }).catch(() => {
      if (!cancelled) setClusterComparisonError("The active project's analysis catalogue could not be loaded.");
    });
    return () => { cancelled = true; };
  }, [videoId]);

  const toggleMatrixRow = (id: string) => {
    setSelectedMatrixIds((previous) => {
      const next = previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id];
      setBrowserStorageItem(REPORT_MATRIX_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  };

  const account = completion?.account;
  const evidence = account?.evidence || {};
  const totalClaims = Number(evidence.confirmed || 0) + Number(evidence.candidates || 0) + Number(evidence.withheld || 0);
  const maturity = useMemo(() => [
    ["Confirmed", Number(evidence.confirmed || 0)],
    ["Candidate", Number(evidence.candidates || 0)],
    ["Withheld", Number(evidence.withheld || 0)],
    ["Artifacts", Number(evidence.artifact_count || 0)],
  ] as const, [evidence]);
  const sceneRows = list(artifacts.scenes?.scene_cards || artifacts.scenes?.scenes);
  const agentRows = list(artifacts.agents?.graph_projection?.nodes || artifacts.agents?.canonical_collection?.occurrences);
  const comparisonRows = useMemo(() => {
    const current = account ? [{ id: videoId, name: account.source?.filename || videoId, ...account.evidence }] : [];
    return [...current, ...matrixRows.filter((row) => row.id !== videoId)];
  }, [account, matrixRows, videoId]);

  const projectId = String(
    completion?.hermeneutic_context_ticket?.project_id ||
    account?.scope?.project_id ||
    matrixProjectId ||
    "",
  );

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    apiService.listProjectClusterCorpusEditions(projectId).then((result) => {
      if (cancelled) return;
      const editions = list(result.editions);
      setCorpusEditions(editions);
      setSelectedCorpusEditionIds((current) => current.filter((id) => editions.some((edition: any) => edition.edition_id === id)));
    }).catch(() => { if (!cancelled) setCorpusComparisonError("Cluster corpus edition catalogue unavailable."); });
    return () => { cancelled = true; };
  }, [projectId]);

  const runClusterComparison = async () => {
    const selected = [...new Set([videoId, ...selectedMatrixIds])];
    if (!projectId || selected.length < 2) {
      setClusterComparisonError("Select at least two completed analyses in the active project.");
      return;
    }
    setClusterComparisonBusy(true);
    setClusterComparisonError("");
    try {
      setClusterComparison(await apiService.compareProjectVideoClusters(projectId, selected, videoId));
    } catch (error) {
      setClusterComparisonError(error instanceof Error ? error.message : "Cluster comparison failed");
    } finally {
      setClusterComparisonBusy(false);
    }
  };

  const openClusterCell = (analysisId: string, family: string, interval?: { start?: number } | null) => {
    // Datascene saloon doors: the same action exposes source media and its
    // governed analytical surface, bound to one analysis and source clock.
    openVideoAtTime(analysisId, Number(interval?.start || 0));
    const panelType = family === "audio" ? "Audio" : family === "textual" ? "Transcript" : "Objects";
    openPanel(panelType, { videoId: analysisId });
  };

  const freezeCorpusEdition = async () => {
    const analysisIds = [...new Set([videoId, ...selectedMatrixIds])];
    if (!projectId || !analysisIds.length) return;
    setCorpusComparisonBusy(true); setCorpusComparisonError("");
    try {
      const edition = await apiService.createProjectClusterCorpusEdition(projectId, analysisIds, videoId);
      setCorpusEditions((current) => [...current.filter((value) => value.edition_id !== edition.edition_id), edition]);
      setSelectedCorpusEditionIds((current) => [...new Set([...current, edition.edition_id])]);
    } catch (error) { setCorpusComparisonError(error instanceof Error ? error.message : "Corpus edition freeze failed"); }
    finally { setCorpusComparisonBusy(false); }
  };

  const compareCorpusEditions = async () => {
    if (!projectId || selectedCorpusEditionIds.length < 2) { setCorpusComparisonError("Select at least two immutable corpus editions."); return; }
    setCorpusComparisonBusy(true); setCorpusComparisonError("");
    try { setCorpusComparison(await apiService.compareProjectClusterCorpora(projectId, selectedCorpusEditionIds)); }
    catch (error) { setCorpusComparisonError(error instanceof Error ? error.message : "Corpus comparison failed"); }
    finally { setCorpusComparisonBusy(false); }
  };

  const exportCorpusComparison = async () => {
    if (!projectId || !corpusComparison?.comparison_id) return;
    setCorpusComparisonBusy(true); setCorpusComparisonError("");
    try {
      const bundle = await apiService.exportProjectClusterCorpusComparison(projectId, corpusComparison.comparison_id);
      const url = URL.createObjectURL(new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" }));
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = `datascene-cluster-corpus-${corpusComparison.comparison_id}.json`; anchor.click(); URL.revokeObjectURL(url);
    } catch (error) { setCorpusComparisonError(error instanceof Error ? error.message : "Portable export failed"); }
    finally { setCorpusComparisonBusy(false); }
  };

  const importCorpusComparison = async (file?: File) => {
    if (!projectId || !file) return;
    setCorpusComparisonBusy(true); setCorpusComparisonError("");
    try {
      const bundle = JSON.parse(await file.text());
      const receipt = await apiService.importProjectClusterCorpusComparison(projectId, bundle);
      const catalogue = await apiService.listProjectClusterCorpusEditions(projectId);
      setCorpusEditions(list(catalogue.editions));
      setSelectedCorpusEditionIds(receipt.edition_ids || []);
      setCorpusComparison(await apiService.compareProjectClusterCorpora(projectId, receipt.edition_ids || []));
    } catch (error) { setCorpusComparisonError(error instanceof Error ? error.message : "Portable import failed"); }
    finally { setCorpusComparisonBusy(false); }
  };

  const open = (panel: string) => openPanel(panel, videoId ? { videoId } : {});

  if (!videoId) return <div className="p-4 text-sm text-slate-500">Select an analysis to read its report.</div>;

  return <div className="flex h-full min-h-0 flex-col bg-[#151515] text-slate-200" data-vaa1-analysis-report="true">
    <header className="border-b border-slate-800 px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><div className="text-[10px] uppercase tracking-[0.16em] text-slate-500">Governed analysis report</div><h2 className="mt-1 text-base font-semibold">{account?.source?.filename || "Loading analysis…"}</h2><div className="mt-1 text-[10px] text-slate-500">{completion?.latest_edition?.label || "Working analysis"} · source-media clock · {String(videoId).slice(0, 8)}</div></div>
        <div className="flex rounded border border-slate-800 p-0.5 text-[10px]" aria-label="Report reading mode"><button onClick={() => setMode("scan")} className={`rounded px-2 py-1 ${mode === "scan" ? "bg-slate-700 text-white" : "text-slate-500"}`}>Fast scan</button><button onClick={() => setMode("review")} className={`rounded px-2 py-1 ${mode === "review" ? "bg-slate-700 text-white" : "text-slate-500"}`}>Evidence review</button></div>
      </div>
      <nav className="mt-3 flex gap-1 overflow-x-auto pb-1" aria-label="Analysis report sections">{SECTIONS.map(([id, label]) => <button key={id} onClick={() => setActive(id)} className={`whitespace-nowrap rounded px-2 py-1 text-[10px] ${active === id ? "bg-slate-700 text-white" : "bg-slate-900 text-slate-400"}`}>{label}</button>)}</nav>
    </header>
    <main className="min-h-0 flex-1 overflow-y-auto p-4">
      {loading ? <div className="text-sm text-slate-500">Hydrating governed report sources…</div> : null}
      {!loading && active === "summary" && <section className="space-y-3"><h3 className="text-sm font-semibold">Summary</h3><p className="max-w-3xl text-[12px] leading-6 text-slate-300">This {account?.scope?.analysis_tier || "recorded"} analysis contains {evidence.confirmed || 0} confirmed findings, {evidence.candidates || 0} review candidates and {evidence.withheld || 0} withheld claims across {evidence.artifact_count || 0} governed artifacts. {account?.limitations?.length ? `${account.limitations.length} disclosed limitation(s) remain.` : "No recorded runtime limitation is disclosed in the completion account."}</p>{mode === "review" && <button onClick={() => open("MasterSchema")} className="rounded bg-slate-800 px-2 py-1 text-[10px]">Inspect claims in Master Schema</button>}</section>}
      {!loading && active === "scenes" && <section className="space-y-3"><h3 className="text-sm font-semibold">Scene-based summaries</h3>{sceneRows.length ? <div className="grid gap-2">{sceneRows.slice(0, mode === "scan" ? 5 : 50).map((scene: any, index: number) => <button key={scene.scene_id || index} onClick={() => open("SceneCards")} className="rounded border border-slate-800 p-3 text-left"><div className="text-[11px] font-medium">{scene.title || scene.label || `Scene ${index + 1}`}</div><div className="mt-1 line-clamp-3 text-[10px] leading-5 text-slate-400">{scene.summary || scene.description || "Source-linked scene record; open Scene Cards for evidence."}</div></button>)}</div> : <Missing>No governed scene summaries are available. Open Scene Cards to inspect missingness rather than generating prose.</Missing>}</section>}
      {!loading && active === "structure" && <section className="space-y-3"><h3 className="text-sm font-semibold">Narrative structure viewpoints</h3>{artifacts.narrative ? <><div className="text-[11px] text-slate-400">{countRows(artifacts.narrative)} governed narrative reading(s) are available.</div><button onClick={() => open("MeaningPlot")} className="rounded bg-slate-800 px-2 py-1 text-[10px]">Open narrative structure and evidence</button></> : <Missing>No governed narrative-structure reading is available for this analysis.</Missing>}</section>}
      {!loading && active === "agents" && <section className="space-y-3"><h3 className="text-sm font-semibold">Narrative agent summaries</h3>{artifacts.agents ? <><div className="text-[11px] text-slate-400">{agentRows.length || countRows(artifacts.agents)} source-linked agent record(s) are represented. Candidate and mature states remain distinct.</div><button onClick={() => open("ManualIdentification")} className="rounded bg-slate-800 px-2 py-1 text-[10px]">Open Narrative Agent panel</button></> : <Missing>No Narrative Agent continuity projection is available.</Missing>}</section>}
      {!loading && active === "statistics" && <section className="space-y-3"><h3 className="text-sm font-semibold">Statistical summary</h3>{artifacts.statistics ? <><div className="text-[11px] text-slate-400">{countRows(artifacts.statistics)} measured relationship or indicator record(s). Significance claims retain their method and eligibility.</div><button onClick={() => open("StatsKit")} className="rounded bg-slate-800 px-2 py-1 text-[10px]">Inspect indicators and significance</button></> : <Missing>No native statistical interpretation was produced for this analysis tier.</Missing>}</section>}
      {!loading && active === "language" && <section className="space-y-3"><h3 className="text-sm font-semibold">Quant and POS summaries</h3><div className="grid gap-2 sm:grid-cols-2">{[["POS", artifacts.pos, "POS"], ["Quant", artifacts.quant, "Quant"]].map(([label, value, panel]) => <div key={String(label)} className="rounded border border-slate-800 p-3"><div className="text-[11px] font-medium">{label}</div><div className="mt-1 text-[10px] text-slate-400">{value ? `${countRows(value)} governed row(s) available.` : "Not available for this analysis."}</div><button onClick={() => open(String(panel))} className="mt-2 rounded bg-slate-800 px-2 py-1 text-[10px]">Open {label}</button></div>)}</div></section>}
      {!loading && active === "lenses" && <section className="space-y-3"><h3 className="text-sm font-semibold">Selected-lens summaries</h3><p className="text-[11px] leading-5 text-slate-400">Lens readings remain attributable interpretations. This report indexes available readings; it does not silently merge them into canonical fact.</p><div className="flex gap-2"><button onClick={() => open("MeaningPlot")} className="rounded bg-slate-800 px-2 py-1 text-[10px]">Meaning / Plot</button><button onClick={() => open("StatsKit")} className="rounded bg-slate-800 px-2 py-1 text-[10px]">StatsKit</button></div></section>}
      {!loading && active === "maturity" && <section className="space-y-3"><h3 className="text-sm font-semibold">Analysis maturity graph</h3><div className="max-w-2xl space-y-2" role="img" aria-label="Analysis maturity graph">{maturity.map(([label, value]) => <div key={label}><div className="flex justify-between text-[10px] text-slate-400"><span>{label}</span><span>{value}</span></div><div className="mt-1 h-2 rounded bg-slate-900"><div className="h-2 rounded bg-slate-500" style={{ width: `${Math.max(3, totalClaims ? Math.min(100, value / totalClaims * 100) : value ? 100 : 3)}%` }} /></div></div>)}</div><div className="text-[10px] text-slate-500">Counts describe governed state, not analytical quality. Open Maturation for item-level provenance.</div><button onClick={() => open("DataMaturation")} className="rounded bg-slate-800 px-2 py-1 text-[10px]">Inspect maturity records</button></section>}
      {!loading && active === "comparison" && <section className="space-y-3" data-vaa1-analysis-report-comparison="true"><div><h3 className="text-sm font-semibold">Analysis report comparison matrix</h3><p className="mt-1 text-[10px] text-slate-500">Compare governed maturity and evidence volume across analyses in the active project. Counts are not normalized effect sizes.</p></div>{comparisonRows.length ? <div className="overflow-x-auto"><table className="min-w-full border-collapse text-left text-[10px]"><thead><tr className="border-b border-slate-700 text-slate-500"><th className="p-2">Use</th><th className="p-2">Analysis</th><th className="p-2 text-right">Confirmed</th><th className="p-2 text-right">Candidate</th><th className="p-2 text-right">Withheld</th><th className="p-2 text-right">Artifacts</th><th className="p-2">State</th></tr></thead><tbody>{comparisonRows.map((row) => <tr key={row.id} className={`border-b border-slate-900 ${selectedMatrixIds.includes(row.id) || row.id === videoId ? "text-slate-300" : "text-slate-600"}`}><td className="p-2"><input type="checkbox" checked={selectedMatrixIds.includes(row.id) || row.id === videoId} onChange={() => toggleMatrixRow(row.id)} aria-label={`Compare ${row.name}`} /></td><td className="max-w-[280px] truncate p-2" title={row.name}>{row.name}</td><td className="p-2 text-right">{row.confirmed ?? "—"}</td><td className="p-2 text-right">{row.candidates ?? "—"}</td><td className="p-2 text-right">{row.withheld ?? "—"}</td><td className="p-2 text-right">{row.artifact_count ?? "—"}</td><td className="p-2">{row.unavailable ? "completion account unavailable" : row.id === videoId ? "active" : "project"}</td></tr>)}</tbody></table></div> : <Missing>No completed project analyses are available for comparison.</Missing>}
        <div className="rounded border border-cyan-900/50 bg-cyan-950/10 p-3" data-vaa1-video-cluster-comparison="true">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><h4 className="text-[11px] font-semibold text-cyan-100">Governed exploratory cluster comparison</h4><p className="mt-1 text-[9px] text-slate-500">Video is the outer unit; governed members remain nested in family and maturity population. Shared labels never imply semantic equivalence.</p></div><button type="button" onClick={() => void runClusterComparison()} disabled={clusterComparisonBusy} className="rounded border border-cyan-800 px-2 py-1 text-[10px] text-cyan-100 disabled:opacity-40">{clusterComparisonBusy ? "Comparing…" : "Compare selected cluster accounts"}</button></div>
          {clusterComparisonError ? <div className="mt-2 text-[10px] text-amber-300">{clusterComparisonError}</div> : null}
          {clusterComparison ? <>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[9px] text-slate-500"><span>definition {clusterComparison.comparison_id} · {clusterComparison.analysis_ids.length} videos · saved · exact correction editions</span><span>fields × videos · source ↔ evidence</span></div>
            <div className="mt-2" data-vaa1-cluster-saloon-doors="true">
              <DatasceneComparisonMatrix
                testId="exploratory-clusters"
                columns={clusterComparison.matrix.map((row: any) => ({ id: row.analysis_id, label: row.source_name, title: row.source_name, actions: <><button type="button" onClick={() => openVideoAtTime(row.analysis_id, 0)} className="hover:text-slate-200">Video</button><span>source clock</span></> }))}
                availableColumns={matrixRows.filter((candidate) => !clusterComparison.analysis_ids.includes(candidate.id)).map((candidate) => ({ id: candidate.id, label: candidate.name }))}
                onAddColumn={(id) => setSelectedMatrixIds((current) => [...new Set([...current, id])])}
                onRemoveColumn={(id) => { if (id !== videoId) setSelectedMatrixIds((current) => current.filter((value) => value !== id)); }}
                fields={clusterComparison.families.map((family: string) => ({ id: family, label: family.replaceAll("_", " ") }))}
                renderCell={(field, column) => {
                  const row = clusterComparison.matrix.find((candidate: any) => candidate.analysis_id === column.id);
                  const familyIndex = clusterComparison.families.indexOf(field.id);
                  const cell = row.cells[familyIndex];
                  return <button type="button" onClick={() => openClusterCell(row.analysis_id, field.id, cell.representative_source_interval)} disabled={cell.state === "missing"} className="w-full rounded border border-slate-800 p-2 text-left hover:border-cyan-800 disabled:cursor-not-allowed disabled:border-slate-900 disabled:text-slate-700" data-vaa1-cluster-comparison-cell={`${row.analysis_id}:${field.id}`} aria-label={`${cell.state === "missing" ? "Missing" : "Open source and evidence for"} ${field.id} in ${row.source_name}`}><div>{cell.state === "missing" ? "missing" : `${cell.cluster_count} cluster(s)`}</div><div className="mt-1 font-mono text-slate-500">M {cell.mature_members ?? "—"} · C {cell.candidate_members ?? "—"} · X {cell.excluded_members ?? "—"}</div><div className="mt-1 truncate text-slate-600" title={(cell.providers || []).join(", ")}>{(cell.providers || []).join(", ") || "no governed provider"}</div>{cell.state !== "missing" ? <div className="mt-2 text-[9px] text-cyan-700">Open source ↔ evidence{cell.representative_source_interval ? ` · ${Number(cell.representative_source_interval.start).toFixed(3)}s` : " · interval unavailable"}</div> : null}</button>;
                }}
              />
            </div>
          </> : null}
        </div>
        <div className="rounded border border-violet-900/50 bg-violet-950/10 p-3" data-vaa1-corpus-cluster-comparison="true">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><h4 className="text-[11px] font-semibold text-violet-100">Versioned corpus cluster comparison</h4><p className="mt-1 text-[9px] text-slate-500">Freeze explicit video selections as immutable corpus editions, then compare their nested governed accounts. Aggregation never grants cross-corpus semantic equivalence.</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => void freezeCorpusEdition()} disabled={corpusComparisonBusy} className="rounded border border-violet-900 px-2 py-1 text-[10px] text-violet-200 disabled:opacity-40">Freeze selected videos as edition</button><button type="button" onClick={() => void compareCorpusEditions()} disabled={corpusComparisonBusy || selectedCorpusEditionIds.length < 2} className="rounded border border-violet-800 px-2 py-1 text-[10px] text-violet-100 disabled:opacity-40">Compare selected editions</button><button type="button" onClick={() => void exportCorpusComparison()} disabled={corpusComparisonBusy || !corpusComparison} className="rounded border border-slate-800 px-2 py-1 text-[10px] text-slate-300 disabled:opacity-40">Export portable comparison</button><label className="cursor-pointer rounded border border-slate-800 px-2 py-1 text-[10px] text-slate-300"><span>Import portable comparison</span><input type="file" accept="application/json,.json" className="hidden" aria-label="Import portable corpus comparison file" onChange={(event) => { void importCorpusComparison(event.target.files?.[0]); event.currentTarget.value = ""; }} /></label></div></div>
          {corpusComparisonError ? <div className="mt-2 text-[10px] text-amber-300">{corpusComparisonError}</div> : null}
          <div className="mt-2 flex flex-wrap gap-2">{corpusEditions.length ? corpusEditions.map((edition) => <label key={edition.edition_id} className={`flex max-w-[300px] items-center gap-1 rounded border px-2 py-1 text-[9px] ${edition.freshness?.status === "stale" || edition.freshness?.status === "input_missing" ? "border-rose-900 text-rose-300" : "border-slate-800 text-slate-400"}`}><input type="checkbox" checked={selectedCorpusEditionIds.includes(edition.edition_id)} onChange={() => setSelectedCorpusEditionIds((current) => current.includes(edition.edition_id) ? current.filter((id) => id !== edition.edition_id) : [...current, edition.edition_id])} aria-label={`Compare corpus edition ${edition.title}`} /><span className="truncate" title={`${edition.title} · ${edition.edition_id}`}>{edition.title} · {edition.analysis_ids?.length || 0} videos · {String(edition.edition_id).slice(0, 8)} · {edition.freshness?.status || "unchecked"}{edition.freshness?.affected_families?.length ? ` (${edition.freshness.affected_families.join(", ")})` : ""}</span></label>) : <span className="text-[9px] text-slate-600">No immutable cluster corpus editions yet.</span>}</div>
          {corpusComparison ? <><div className="mt-2 font-mono text-[9px] text-slate-500">definition {corpusComparison.comparison_id} · {corpusComparison.edition_ids.length} editions · saved · nested video accounts retained</div><div className="mt-2 rounded border border-cyan-950/70 bg-cyan-950/5 p-2" data-vaa1-cluster-comparison-diagnostics="true"><div className="text-[10px] uppercase tracking-[0.14em] text-cyan-300">Governed findings and diagnostics</div><div className="mt-1 text-[9px] text-slate-500">Descriptive observations remain candidates. Inferential significance is unsupported until a population, sampling model and test are declared; visual alignment never grants semantic equivalence.</div><div className="mt-2 grid gap-2 lg:grid-cols-2">{list(corpusComparison.diagnostics).map((diagnostic: any) => <div key={diagnostic.diagnostic_id} className="rounded border border-slate-800 p-2" data-vaa1-cluster-family-diagnostic={diagnostic.family}><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-[10px] text-slate-200">{String(diagnostic.family).replaceAll("_", " ")}</span><span className={diagnostic.status === "descriptive_candidate" ? "text-[9px] text-amber-300" : "text-[9px] text-slate-500"}>{diagnostic.status.replaceAll("_", " ")}</span></div><p className="mt-1 text-[9px] text-slate-400">{diagnostic.finding.text}</p><div className="mt-2 grid gap-1 text-[8px] text-slate-500 sm:grid-cols-3"><div>Scope<br/><span className="text-slate-300">{diagnostic.quality.comparable_edition_count}/{diagnostic.quality.total_edition_count} current editions</span></div><div>Significance<br/><span className="text-slate-300">{diagnostic.significance.status}</span></div><div>Relevance<br/><span className="text-amber-300">{diagnostic.relevance.status} · analyst review</span></div></div><div className="mt-2 border-l border-violet-900 pl-2 text-[9px] text-violet-300">Candidate proposition: {diagnostic.proposition.text}</div>{diagnostic.quality.stale_edition_ids.length || diagnostic.quality.missing_edition_ids.length ? <div className="mt-1 text-[8px] text-rose-300">Quality limits: {diagnostic.quality.stale_edition_ids.length} stale · {diagnostic.quality.missing_edition_ids.length} missing edition cells</div> : null}</div>)}</div></div><div className="mt-2" data-vaa1-corpus-cluster-saloon-doors="true"><DatasceneComparisonMatrix testId="exploratory-cluster-corpora" columns={corpusComparison.matrix.map((row: any) => ({ id: row.edition_id, label: `${row.title}${row.freshness?.status === "stale" ? " · stale cells" : ""}`, title: `${row.title} · ${row.analysis_ids.length} videos · ${row.freshness?.status || "unchecked"}` }))} fields={corpusComparison.families.map((family: string) => ({ id: family, label: family.replaceAll("_", " ") }))} renderCell={(field, column) => { const row = corpusComparison.matrix.find((candidate: any) => candidate.edition_id === column.id); const cell = row.cells[corpusComparison.families.indexOf(field.id)]; const contributor = cell.contributors?.[0]; return <button type="button" disabled={cell.state === "missing" || !contributor} onClick={() => setSelectedCorpusCell({ row, cell, family: field.id })} className={`w-full rounded border p-2 text-left disabled:cursor-not-allowed disabled:border-slate-900 disabled:text-slate-700 ${cell.freshness === "stale" ? "border-rose-800 bg-rose-950/10 hover:border-rose-600" : "border-slate-800 hover:border-violet-700"}`} data-vaa1-corpus-cluster-cell={`${row.edition_id}:${field.id}`} data-vaa1-cell-freshness={cell.freshness}><div>{cell.state === "missing" ? "missing" : `${cell.cluster_count} clusters · ${cell.contributing_videos}/${cell.video_denominator} videos`}</div><div className="mt-1 font-mono text-slate-500">M {cell.mature_members ?? "—"} · C {cell.candidate_members ?? "—"} · X {cell.excluded_members ?? "—"}</div>{cell.freshness === "stale" ? <div className="mt-1 text-[9px] text-rose-300">Stale: this family changed after the frozen edition. Freeze a new edition to recompute.</div> : null}{contributor ? <div className="mt-2 text-[9px] text-violet-600">Inspect all contributors · {cell.contributors.length} retained</div> : null}</button>; }} /></div>
          {selectedCorpusCell ? <div className="mt-3 rounded border border-violet-900/60 bg-[#121116] p-3" data-vaa1-corpus-cell-drilldown="true"><div className="flex items-start justify-between gap-2"><div><div className="text-[10px] uppercase tracking-[0.14em] text-violet-300">Contributing evidence</div><div className="mt-1 text-[9px] text-slate-500">{selectedCorpusCell.row.title} · {selectedCorpusCell.family.replaceAll("_", " ")} · {selectedCorpusCell.cell.contributors.length} contributing video(s)</div></div><button type="button" onClick={() => setSelectedCorpusCell(null)} className="text-[10px] text-slate-500 hover:text-white">Close</button></div>{selectedCorpusCell.cell.measurements ? <div className="mt-2 rounded border border-slate-800 p-2 text-[9px]" data-vaa1-corpus-measurement-envelope="true"><div className="flex flex-wrap justify-between gap-2 text-slate-500"><span>Measurement envelope · {selectedCorpusCell.cell.measurements.method} · v{selectedCorpusCell.cell.measurements.version}</span><span>{selectedCorpusCell.cell.measurements.unit_of_analysis}</span></div><div className="mt-2 grid gap-2 sm:grid-cols-4"><div><span className="text-slate-600">Accepted coverage</span><div className="text-slate-300">{selectedCorpusCell.cell.measurements.accepted_evidence.video_coverage.status === "computed" ? `${Math.round(selectedCorpusCell.cell.measurements.accepted_evidence.video_coverage.value * 100)}% · ${selectedCorpusCell.cell.measurements.accepted_evidence.video_coverage.numerator}/${selectedCorpusCell.cell.measurements.accepted_evidence.video_coverage.denominator} videos` : selectedCorpusCell.cell.measurements.accepted_evidence.video_coverage.status}</div></div><div><span className="text-slate-600">Mature share</span><div className="text-slate-300">{selectedCorpusCell.cell.measurements.accepted_evidence.mature_member_share.status === "computed" ? `${Math.round(selectedCorpusCell.cell.measurements.accepted_evidence.mature_member_share.value * 100)}% · n=${selectedCorpusCell.cell.measurements.accepted_evidence.mature_member_share.denominator}` : selectedCorpusCell.cell.measurements.accepted_evidence.mature_member_share.status}</div></div><div><span className="text-slate-600">Recurrence</span><div className="text-slate-300">{selectedCorpusCell.cell.measurements.accepted_evidence.recurrence.status === "computed" ? `${selectedCorpusCell.cell.measurements.accepted_evidence.recurrence.cluster_count} clusters / ${selectedCorpusCell.cell.measurements.accepted_evidence.recurrence.contributing_video_denominator} contributing videos` : selectedCorpusCell.cell.measurements.accepted_evidence.recurrence.status}</div></div><div><span className="text-slate-600">Candidate uncertainty</span><div className="text-amber-300">{selectedCorpusCell.cell.measurements.exploratory_candidates.candidate_share.status === "computed" ? `${Math.round(selectedCorpusCell.cell.measurements.exploratory_candidates.candidate_share.value * 100)}% · n=${selectedCorpusCell.cell.measurements.exploratory_candidates.candidate_share.denominator}` : selectedCorpusCell.cell.measurements.exploratory_candidates.candidate_share.status}</div></div></div><div className="mt-2 text-slate-600">Temporal distribution: {selectedCorpusCell.cell.measurements.temporal_distribution.status}{selectedCorpusCell.cell.measurements.temporal_distribution.reason ? ` · ${selectedCorpusCell.cell.measurements.temporal_distribution.reason}` : ""}</div><div className="mt-1 text-slate-600">Unsupported: {Object.keys(selectedCorpusCell.cell.measurements.unsupported || {}).join(", ") || "none"}</div></div> : null}<div className="mt-2 space-y-2">{selectedCorpusCell.cell.contributors.map((contributor: any) => <div key={`${selectedCorpusCell.row.edition_id}:${selectedCorpusCell.family}:${contributor.analysis_id}`} className="rounded border border-slate-800 p-2" data-vaa1-corpus-contributor={contributor.analysis_id}><div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><div className="truncate text-[10px] text-slate-200" title={contributor.source_name}>{contributor.source_name}</div><div className="mt-1 font-mono text-[8px] text-slate-600">{contributor.analysis_id} · {contributor.source_clock || "source clock unavailable"}</div></div><button type="button" onClick={() => openClusterCell(contributor.analysis_id, selectedCorpusCell.family, contributor.representative_source_interval)} className="rounded border border-violet-800 px-2 py-1 text-[9px] text-violet-200">Open source ↔ family evidence</button></div><div className="mt-2 grid gap-2 text-[9px] text-slate-500 sm:grid-cols-2"><div><span className="text-slate-600">Source coordinate</span><div>{contributor.representative_source_interval ? `${Number(contributor.representative_source_interval.start).toFixed(3)}–${Number(contributor.representative_source_interval.end).toFixed(3)}s` : "Unavailable in frozen decision; no time invented"}</div></div><div><span className="text-slate-600">Provider lineage</span><div>{contributor.providers?.join(", ") || "unsupported"}</div></div><div><span className="text-slate-600">Evidence members</span><div className="break-all">{contributor.member_refs?.length ? contributor.member_refs.join(", ") : "Member identities unavailable in this legacy edition"}</div></div><div><span className="text-slate-600">Governed labels</span><div>{contributor.labels?.join(", ") || "none"}</div></div></div><details className="mt-2"><summary className="cursor-pointer text-[9px] text-slate-500">Canonical decision receipts · {contributor.decision_refs?.length || 0}</summary><div className="mt-1 max-h-32 space-y-1 overflow-y-auto">{(contributor.decision_refs || []).map((receipt: string) => <button key={receipt} type="button" onClick={() => openClusterCell(contributor.analysis_id, selectedCorpusCell.family, contributor.representative_source_interval)} className="block w-full break-all border-l border-slate-800 px-2 py-1 text-left font-mono text-[8px] text-slate-600 hover:text-violet-200">{receipt}</button>)}</div></details></div>)}</div></div> : null}</> : null}
        </div>
      </section>}
    </main>
  </div>;
}
