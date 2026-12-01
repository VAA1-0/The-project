"use client";

import { useCallback, useEffect, useState } from "react";
import { API_CONFIG } from "@/lib/config";
import { activeProjectScopeId } from "@/lib/active-project-scope";
import { VideoService } from "@/lib/video-service";
import ProviderAdminForm from "./ProviderAdminForm";

const roles = ["viewer", "reviewer", "analyst", "governance_admin", "project_admin"];
type AccessMember = { analyst_id: string; display_name?: string; email?: string; roles?: string[] };
type AccessView = { members: AccessMember[]; invitations: Array<Record<string, unknown>> };

export default function AdminAccessPanel({ projectId: suppliedProjectId, workspaceId: suppliedWorkspaceId }: { projectId?: string; workspaceId?: string }) {
  const query = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const projectId = suppliedProjectId || query?.get("activeProject") || activeProjectScopeId() || "";
  const workspaceId = suppliedWorkspaceId || query?.get("workspace") || "default";
  const [sessionToken, setSessionToken] = useState(() => typeof window === "undefined" ? "" : sessionStorage.getItem("datascene.session") || "");
  const [username, setUsername] = useState("");
  const [accessKey, setAccessKey] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("analyst");
  const [view, setView] = useState<AccessView | null>(null);
  const [message, setMessage] = useState("");
  const [projectOptions, setProjectOptions] = useState<string[]>(projectId ? [projectId] : []);
  const [scopeDraft, setScopeDraft] = useState(projectId);

  useEffect(() => {
    let active = true;
    void VideoService.list(200).then((analyses) => {
      if (!active) return;
      const ids = analyses
        .map((analysis) => analysis.projectId?.trim() || "")
        .filter((id) => id && id !== "unassigned-saved-work");
      setProjectOptions(Array.from(new Set([...(projectId ? [projectId] : []), ...ids])).sort());
    }).catch(() => {
      if (active && projectId) setProjectOptions([projectId]);
    });
    return () => { active = false; };
  }, [projectId]);

  const applyProjectScope = () => {
    if (!scopeDraft) return;
    const target = new URL("/dashboard", window.location.origin);
    target.searchParams.set("activeProject", scopeDraft);
    if (workspaceId !== "default") target.searchParams.set("workspace", workspaceId);
    window.location.assign(`${target.pathname}${target.search}`);
  };

  const request = useCallback(async (path: string, init: RequestInit = {}) => {
    const response = await fetch(`${API_CONFIG.BASE_URL}${path}`, { ...init, headers: { "Content-Type": "application/json", ...(sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {}), ...(init.headers || {}) } });
    const body = await response.json();
    if (!response.ok) throw new Error(body.detail || "Request failed");
    return body;
  }, [sessionToken]);
  const load = useCallback(async () => {
    if (!projectId || !sessionToken) return;
    try { setView(await request(`/api/admin/access/${encodeURIComponent(projectId)}?workspace_id=${encodeURIComponent(workspaceId)}`)); setMessage(""); }
    catch (error) { setMessage(String(error)); }
  }, [projectId, workspaceId, sessionToken, request]);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);

  const signIn = async () => {
    try {
      const body = await request("/api/auth/local/sign-in", { method: "POST", body: JSON.stringify({ username, access_key: accessKey }) });
      sessionStorage.setItem("datascene.session", body.session_token); setSessionToken(body.session_token); setAccessKey(""); setMessage("Signed in.");
    } catch (error) { setMessage(String(error)); }
  };
  const invite = async () => {
    try {
      const body = await request(`/api/admin/access/${encodeURIComponent(projectId)}/invitations`, { method: "POST", body: JSON.stringify({ email, roles: [role], workspace_id: workspaceId }) });
      setMessage(`Invitation created. Deliver this one-time token securely: ${body.invitation_token}`); setEmail(""); await load();
    } catch (error) { setMessage(String(error)); }
  };
  const changeRole = async (analystId: string, nextRole: string) => {
    try { await request(`/api/admin/access/${encodeURIComponent(projectId)}/members/${encodeURIComponent(analystId)}`, { method: "PATCH", body: JSON.stringify({ roles: [nextRole], workspace_id: workspaceId }) }); await load(); }
    catch (error) { setMessage(String(error)); }
  };

  return <div data-vaa1-admin-access-panel="true" className="h-full overflow-auto bg-[#101113] p-4 text-sm text-slate-200">
    <header className="mb-4 border-b border-cyan-400/20 pb-3"><div className="text-[10px] uppercase tracking-[.18em] text-cyan-300">Admin / access governance</div><h2 className="mt-2 text-lg font-semibold">Analysts, invitations and rights</h2><p className="mt-1 text-xs text-slate-400">Project boundary: {projectId || "not selected"} / {workspaceId}. Online provider sign-in can populate the same session automatically.</p></header>
    <section className="mb-4 max-w-2xl rounded border border-cyan-400/20 p-3">
      <h3 className="font-semibold">Project scope</h3>
      <p className="mt-1 text-xs text-slate-400">Select the governed project for provider credentials, assistant execution, invitations, and access rights.</p>
      <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
        <select className="min-w-0 bg-black/30 p-2" aria-label="Project scope" value={scopeDraft} onChange={event => setScopeDraft(event.target.value)}>
          <option value="">Select a project</option>
          {projectOptions.map(id => <option key={id} value={id}>{id.replaceAll("-", " ")}</option>)}
        </select>
        <button type="button" className="bg-cyan-700 px-3 disabled:cursor-not-allowed disabled:opacity-40" disabled={!scopeDraft || scopeDraft === projectId} onClick={applyProjectScope}>{scopeDraft === projectId && projectId ? "Active" : "Open scope"}</button>
      </div>
    </section>
    {!sessionToken && <section className="mb-4 grid max-w-xl gap-2 rounded border border-white/10 p-3"><h3 className="font-semibold">Standalone sign-in</h3><input className="bg-black/30 p-2" placeholder="Username" value={username} onChange={e => setUsername(e.target.value)} /><input className="bg-black/30 p-2" type="password" placeholder="Configured access key" value={accessKey} onChange={e => setAccessKey(e.target.value)} /><button className="bg-cyan-700 p-2" onClick={signIn}>Sign in</button></section>}
    {sessionToken && !projectId && <section className="mb-4 max-w-2xl rounded border border-amber-300/20 bg-amber-400/5 p-3 text-xs text-amber-100">Open a project scope from the Project panel before configuring providers, credentials, invitations, or rights.</section>}
    {sessionToken && projectId && <ProviderAdminForm projectId={projectId} workspaceId={workspaceId} sessionToken={sessionToken} />}
    {sessionToken && projectId && <><section className="mb-4 grid max-w-2xl grid-cols-[1fr_180px_auto] gap-2 rounded border border-white/10 p-3"><input className="bg-black/30 p-2" placeholder="Verified email to invite" value={email} onChange={e => setEmail(e.target.value)} /><select className="bg-black/30 p-2" value={role} onChange={e => setRole(e.target.value)}>{roles.map(item => <option key={item}>{item}</option>)}</select><button className="bg-cyan-700 px-3" onClick={invite}>Invite</button></section>
    <section className="rounded border border-white/10"><div className="grid grid-cols-[1fr_1fr_220px] bg-black/30 p-2 text-xs uppercase text-slate-400"><span>Analyst</span><span>Account</span><span>Governance role</span></div>{(view?.members || []).map((member) => <div key={member.analyst_id} className="grid grid-cols-[1fr_1fr_220px] border-t border-white/10 p-2"><code>{member.analyst_id}</code><span>{member.display_name || member.email || "Pseudonymous account"}</span><select className="bg-black/30 p-1" value={member.roles?.[0] || "viewer"} onChange={e => changeRole(member.analyst_id, e.target.value)}>{roles.map(item => <option key={item}>{item}</option>)}</select></div>)}</section></>}
    {message && <pre className="mt-4 whitespace-pre-wrap rounded border border-amber-300/20 bg-amber-400/5 p-3 text-xs text-amber-100">{message}</pre>}
  </div>;
}
