import { Database, GitBranch, Server, Sparkles } from "lucide-react";
import type {
  AgentStatusResponse,
  ApiHealthResponse,
  DatabaseHealthResponse,
} from "../types/aura";

interface SystemHealthPanelProps {
  apiHealth: ApiHealthResponse | null;
  dbHealth: DatabaseHealthResponse | null;
  agentStatus: AgentStatusResponse | null;
  apiError: string | null;
}

export function SystemHealthPanel({
  apiHealth,
  dbHealth,
  agentStatus,
  apiError,
}: SystemHealthPanelProps) {
  const apiOk = apiHealth?.status === "ok";
  const dbOk = dbHealth?.connected === true;
  const geminiOk = apiHealth?.integrations.gemini_configured ?? false;
  const langgraphOk = agentStatus?.langgraph_ready ?? apiHealth?.integrations.langgraph_ready ?? false;

  return (
    <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <div className="rounded-xl border border-[#1f262e] bg-[#13181f] p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-400">API Gateway</span>
          <Server className="h-4 w-4 text-emerald-400" />
        </div>
        <div className="mt-2 flex items-baseline justify-between">
          <span className="text-lg font-semibold text-zinc-100">
            {apiOk ? "Operational" : "Unreachable"}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-medium ${
              apiOk
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-rose-500/15 text-rose-300"
            }`}
          >
            {apiOk ? "200 OK" : "ERROR"}
          </span>
        </div>
        <p className="mt-2 truncate text-xs text-zinc-500">
          {apiError ? apiError : apiHealth ? apiHealth.service : "Waiting for backend..."}
        </p>
      </div>

      <div className="rounded-xl border border-[#1f262e] bg-[#13181f] p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-400">MongoDB Atlas</span>
          <Database className="h-4 w-4 text-emerald-400" />
        </div>
        <div className="mt-2 flex items-baseline justify-between">
          <span className="text-lg font-semibold text-zinc-100">
            {dbOk
              ? "Connected"
              : dbHealth?.configured
                ? "Disconnected"
                : "Not Configured"}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-medium tabular-nums ${
              dbOk
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-amber-500/15 text-amber-300"
            }`}
          >
            {dbHealth?.latency_ms != null ? `${dbHealth.latency_ms} ms` : dbHealth?.status?.toUpperCase() || "N/A"}
          </span>
        </div>
        <p className="mt-2 truncate text-xs text-zinc-500">
          {dbHealth?.error
            ? dbHealth.error
            : dbHealth
              ? `Database: ${dbHealth.database}`
              : "Checking /api/health/database..."}
        </p>
      </div>

      <div className="rounded-xl border border-[#1f262e] bg-[#13181f] p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-400">Gemini Engine</span>
          <Sparkles className="h-4 w-4 text-emerald-400" />
        </div>
        <div className="mt-2 flex items-baseline justify-between">
          <span className="text-lg font-semibold text-zinc-100">
            {geminiOk ? "Configured" : "Key Required"}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-medium ${
              geminiOk
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-zinc-700/60 text-zinc-300"
            }`}
          >
            BACKEND ONLY
          </span>
        </div>
        <p className="mt-2 truncate font-mono text-xs text-zinc-500">
          Model: {apiHealth?.integrations.gemini_model || "gemini-2.5-flash"}
        </p>
      </div>

      <div className="rounded-xl border border-[#1f262e] bg-[#13181f] p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-400">LangGraph Runtime</span>
          <GitBranch className="h-4 w-4 text-emerald-400" />
        </div>
        <div className="mt-2 flex items-baseline justify-between">
          <span className="text-lg font-semibold text-zinc-100">
            {langgraphOk ? "Compiled" : "Unavailable"}
          </span>
          <span
            className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-medium ${
              langgraphOk
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-rose-500/15 text-rose-300"
            }`}
          >
            {agentStatus ? `${agentStatus.nodes.length} NODES` : "GRAPH"}
          </span>
        </div>
        <p className="mt-2 truncate font-mono text-xs text-zinc-500">
          {agentStatus ? agentStatus.nodes.join(" → ") : "planner → verifier"}
        </p>
      </div>
    </section>
  );
}
