import { useState } from "react";
import { CheckCircle2, Database, Mail, RefreshCw, Server, ShieldCheck, Sparkles } from "lucide-react";
import { API_BASE_URL } from "../lib/api";
import type { ApiHealthResponse, DatabaseHealthResponse } from "../types/aura";

interface SettingsPageProps {
  apiHealth: ApiHealthResponse | null;
  dbHealth: DatabaseHealthResponse | null;
  operatorEmail: string;
  isRefreshing: boolean;
  onRefresh: () => void;
}

export function SettingsPage({
  apiHealth,
  dbHealth,
  operatorEmail,
  isRefreshing,
  onRefresh,
}: SettingsPageProps) {
  const [defaultActor, setDefaultActor] = useState(
    () => window.localStorage.getItem("aura_default_actor") || "operator"
  );
  const [pollSeconds, setPollSeconds] = useState(
    () => window.localStorage.getItem("aura_poll_seconds") || "2.5"
  );
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const handleSavePrefs = (e: React.FormEvent) => {
    e.preventDefault();
    window.localStorage.setItem("aura_default_actor", defaultActor.trim() || "operator");
    window.localStorage.setItem("aura_poll_seconds", pollSeconds);
    setSavedMsg("Operator preferences saved locally.");
    window.setTimeout(() => setSavedMsg(null), 3000);
  };

  return (
    <div className="animate-aura-enter space-y-6">
      <section className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-headline text-[24px] font-semibold tracking-tight text-[#F1F5F9]">
            Platform Settings &amp; Integrations
          </h1>
          <p className="mt-1 text-[13px] text-[#94A3B8]">
            Live backend integration diagnostics and operator workspace preferences. Credentials remain strictly server-side.
          </p>
        </div>

        <button
          type="button"
          disabled={isRefreshing}
          onClick={onRefresh}
          className="inline-flex items-center gap-2 self-start rounded-md border border-[#202B35] bg-[#111820] px-3.5 py-2 text-xs font-semibold text-[#F1F5F9] hover:border-[#10B981]/50 disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 text-[#10B981] ${isRefreshing ? "animate-spin" : ""}`}
          />
          <span>{isRefreshing ? "Checking..." : "Re-verify Connections"}</span>
        </button>
      </section>

      {/* Live Integration Diagnostics */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="aura-card space-y-3 p-5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
              <Server className="h-4 w-4 text-[#10B981]" />
              FastAPI &amp; LangGraph Runtime
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                apiHealth?.status === "ok"
                  ? "bg-[#063B2A] text-[#6EE7B7]"
                  : "bg-[#3D1215] text-[#FCA5A5]"
              }`}
            >
              {apiHealth?.status === "ok" ? "ONLINE" : "OFFLINE"}
            </span>
          </div>
          <div className="space-y-1.5 font-mono text-[12px] text-[#94A3B8]">
            <div>Endpoint: {API_BASE_URL}</div>
            <div>Environment: {apiHealth?.environment || "unknown"}</div>
            <div>
              LangGraph Compiled:{" "}
              {String(apiHealth?.integrations.langgraph_ready ?? false).toUpperCase()}
            </div>
          </div>
        </div>

        <div className="aura-card space-y-3 p-5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
              <Database className="h-4 w-4 text-[#10B981]" />
              MongoDB Atlas
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                dbHealth?.connected
                  ? "bg-[#063B2A] text-[#6EE7B7]"
                  : "bg-[#3B2706] text-[#FCD34D]"
              }`}
            >
              {dbHealth?.connected ? "CONNECTED" : dbHealth?.status?.toUpperCase() || "UNKNOWN"}
            </span>
          </div>
          <div className="space-y-1.5 font-mono text-[12px] text-[#94A3B8]">
            <div>Database: {dbHealth?.database || "aura_ops"}</div>
            <div>
              Latency:{" "}
              {dbHealth?.latency_ms != null ? `${dbHealth.latency_ms} ms` : "—"}
            </div>
            {dbHealth?.error && (
              <div className="text-[#FCA5A5]">Error: {dbHealth.error}</div>
            )}
          </div>
        </div>

        <div className="aura-card space-y-3 p-5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
              <Sparkles className="h-4 w-4 text-[#10B981]" />
              Google Gemini API
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                apiHealth?.integrations.gemini_configured
                  ? "bg-[#063B2A] text-[#6EE7B7]"
                  : "bg-[#3B2706] text-[#FCD34D]"
              }`}
            >
              {apiHealth?.integrations.gemini_configured ? "CONFIGURED" : "UNSET"}
            </span>
          </div>
          <div className="space-y-1.5 font-mono text-[12px] text-[#94A3B8]">
            <div>
              Active Model: {apiHealth?.integrations.gemini_model || "gemini-2.5-flash"}
            </div>
            <div>Key Storage: Server-side only (backend/.env)</div>
          </div>
        </div>

        <div className="aura-card space-y-3 p-5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
              <Mail className="h-4 w-4 text-[#10B981]" />
              Brevo Transactional Email
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                apiHealth?.integrations.brevo_configured
                  ? "bg-[#063B2A] text-[#6EE7B7]"
                  : "bg-[#3B2706] text-[#FCD34D]"
              }`}
            >
              {apiHealth?.integrations.brevo_configured ? "CONFIGURED" : "UNSET"}
            </span>
          </div>
          <div className="space-y-1.5 font-mono text-[12px] text-[#94A3B8]">
            <div>Gate Policy: Explicit human approval required</div>
            <div>Key Storage: Server-side only (backend/.env)</div>
          </div>
        </div>
      </section>

      {/* Operator Preferences & Safety Policy */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form onSubmit={handleSavePrefs} className="aura-card space-y-4 p-5">
          <h2 className="font-headline text-[15px] font-semibold text-[#F1F5F9]">
            Operator Preferences
          </h2>

          <div className="space-y-1.5">
            <label className="block text-[12px] font-semibold text-[#94A3B8]">
              Signed-in Session
            </label>
            <div className="rounded-md border border-[#202B35] bg-[#06090D] px-3 py-2 font-mono text-[12px] text-[#F1F5F9]">
              {operatorEmail}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="pref-actor"
              className="block text-[12px] font-semibold text-[#94A3B8]"
            >
              Default Approval Actor Name
            </label>
            <input
              id="pref-actor"
              type="text"
              value={defaultActor}
              onChange={(e) => setDefaultActor(e.target.value)}
              className="w-full rounded-md border border-[#202B35] bg-[#06090D] px-3 py-2 font-mono text-[12px] text-[#F1F5F9] focus:border-[#10B981] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="pref-poll"
              className="block text-[12px] font-semibold text-[#94A3B8]"
            >
              Active Task Event Polling Interval
            </label>
            <select
              id="pref-poll"
              value={pollSeconds}
              onChange={(e) => setPollSeconds(e.target.value)}
              className="w-full rounded-md border border-[#202B35] bg-[#06090D] px-3 py-2 font-mono text-[12px] text-[#F1F5F9] focus:border-[#10B981] focus:outline-none"
            >
              <option value="2.5">2.5 seconds (Default)</option>
              <option value="5">5 seconds</option>
              <option value="10">10 seconds</option>
            </select>
          </div>

          {savedMsg && (
            <div className="inline-flex items-center gap-1.5 text-xs text-[#6EE7B7]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{savedMsg}</span>
            </div>
          )}

          <div>
            <button
              type="submit"
              className="rounded-md bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#002113] transition-colors hover:bg-[#6EE7B7]"
            >
              Save Preferences
            </button>
          </div>
        </form>

        <div className="aura-card space-y-4 p-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#10B981]" />
            <h2 className="font-headline text-[15px] font-semibold text-[#F1F5F9]">
              Enforced Safety Guardrails
            </h2>
          </div>
          <ul className="space-y-2.5 text-[13px] text-[#94A3B8]">
            <li className="rounded-md border border-[#202B35] bg-[#0D131A] p-3">
              <span className="font-semibold text-[#F1F5F9]">
                Human-in-the-Loop Email Gate:
              </span>{" "}
              Drafts are never dispatched automatically; Brevo sends only after explicit operator approval.
            </li>
            <li className="rounded-md border border-[#202B35] bg-[#0D131A] p-3">
              <span className="font-semibold text-[#F1F5F9]">
                Goal Restriction Enforcement:
              </span>{" "}
              Explicit prohibitions (e.g. read-only inventory, no purchase orders) are persisted and verified by the Reviewer agent.
            </li>
            <li className="rounded-md border border-[#202B35] bg-[#0D131A] p-3">
              <span className="font-semibold text-[#F1F5F9]">
                Uncertain Timeout Protection:
              </span>{" "}
              Timed-out Brevo deliveries are marked <code>uncertain</code> and never auto-retried to prevent duplicates.
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}
