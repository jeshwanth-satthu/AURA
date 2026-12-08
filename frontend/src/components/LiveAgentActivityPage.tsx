import { useEffect, useState } from "react";
import {
  ArrowRight,
  GitBranch,
  GitCommitHorizontal,
  Mail,
  RefreshCw,
  ShieldCheck,
  Terminal,
  UserCheck,
} from "lucide-react";
import type {
  AgentEventLog,
  AgentRole,
  AgentStageTrace,
  ExecutionTraceResponse,
  TaskDocument,
} from "../types/aura";
import { ExecutionGraph } from "./graph/ExecutionGraph";
import { NodeDetailPanel } from "./graph/NodeDetailPanel";
import { RiskBadge, StatusBadge } from "./StatusBadge";

interface LiveAgentActivityPageProps {
  activeTask: TaskDocument | null;
  tasks: TaskDocument[];
  trace: ExecutionTraceResponse | null;
  events: AgentEventLog[];
  isPolling: boolean;
  eventsError: string | null;
  onSelectTask: (taskId: string) => void;
  onRefreshEvents: () => void;
}

const AGENT_TITLES: Record<AgentRole, string> = {
  planner: "1. Planner Agent",
  investigation: "2a. Investigation Agent",
  inventory: "2b. Inventory Agent",
  inventory_analysis: "2c. Inventory Analysis Agent",
  resolution: "3. Resolution Agent",
  reviewer: "4. Reviewer / Safety Agent",
};

const ACTOR_BADGE: Record<string, string> = {
  agent: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  tool: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  human: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  system: "border-zinc-700 bg-zinc-800/60 text-zinc-300",
};

const TRANSITION_STYLE: Record<string, string> = {
  transition: "border-[#242c35] bg-[#0e1217] text-zinc-300",
  retry: "border-amber-500/35 bg-amber-500/10 text-amber-200",
  replan: "border-orange-500/35 bg-orange-500/10 text-orange-200",
  halt: "border-rose-500/35 bg-rose-500/10 text-rose-200",
};

function formatTime(ts: string | null): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function LiveAgentActivityPage({
  activeTask,
  tasks,
  trace,
  events,
  isPolling,
  eventsError,
  onSelectTask,
  onRefreshEvents,
}: LiveAgentActivityPageProps) {
  const [selectedAgent, setSelectedAgent] = useState<AgentRole | null>(null);

  useEffect(() => {
    setSelectedAgent(null);
  }, [activeTask?.task_id]);

  const displayEvents = trace?.events ?? events;

  const selectedStage: AgentStageTrace | null =
    trace && selectedAgent
      ? trace.stages.find((s) => s.agent === selectedAgent) ?? {
          agent: selectedAgent,
          status: "not_executed",
          started_at: null,
          ended_at: null,
          duration_ms: null,
          input_summary: null,
          output_summary: null,
          tools_invoked: [],
          evidence_sources: [],
          attempts: 0,
        }
      : null;

  const externalExecuted = Boolean(trace?.external_actions.email_draft?.sent);
  const externalStatusLabel = !trace?.external_actions.has_email_draft
    ? "not_executed"
    : trace.external_actions.email_draft?.delivery_status ||
      (externalExecuted ? "sent" : "not_sent");

  return (
    <div className="space-y-6">
      {/* Trace Header & Historical Task Selector */}
      <section className="flex flex-col gap-3 rounded-xl border border-[#1f262e] bg-[#13181f] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-semibold tracking-wider text-emerald-400 uppercase">
              Visual Multi-Agent Execution Graph
            </span>
            {trace && <StatusBadge status={trace.task_status} />}
            {trace && (
              <span className="rounded border border-[#252e38] bg-[#0e1217] px-2 py-0.5 font-mono text-[10px] text-zinc-400">
                {trace.persisted ? "MONGODB PERSISTED" : "SESSION MEMORY"}
              </span>
            )}
          </div>
          <p className="mt-1 truncate text-xs text-zinc-400">
            {trace
              ? `${trace.goal} (${trace.task_id})`
              : "Select a task to inspect its persisted LangGraph execution graph."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select task trace"
            value={activeTask?.task_id ?? ""}
            onChange={(e) => {
              if (e.target.value) onSelectTask(e.target.value);
            }}
            className="max-w-xs rounded-lg border border-[#242c35] bg-[#0b0e11] px-3 py-1.5 font-mono text-xs text-zinc-200 focus:border-emerald-500/60 focus:outline-none"
          >
            {tasks.length === 0 ? (
              <option value="">No persisted tasks</option>
            ) : (
              tasks.map((t) => (
                <option key={t.task_id} value={t.task_id}>
                  [{t.status.toUpperCase()}] {t.goal.slice(0, 44)}
                  {t.goal.length > 44 ? "…" : ""}
                </option>
              ))
            )}
          </select>

          <button
            type="button"
            disabled={!activeTask || isPolling}
            onClick={onRefreshEvents}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isPolling ? "animate-spin" : ""}`} />
            <span>{isPolling ? "Syncing..." : "Refresh Trace"}</span>
          </button>
        </div>
      </section>

      {eventsError && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          {eventsError}
        </div>
      )}

      {!activeTask ? (
        <div className="rounded-xl border border-dashed border-[#26303a] bg-[#0e1217] p-12 text-center text-xs text-zinc-500">
          Run a task in Command Center or select a historical task above to inspect its execution graph.
        </div>
      ) : !trace ? (
        <div className="rounded-xl border border-[#1f262e] bg-[#13181f] p-10 text-center">
          <div className="mx-auto h-5 w-5 animate-spin rounded-full border-2 border-emerald-400 border-t-transparent" />
          <p className="mt-3 text-xs text-zinc-400">
            Loading persisted execution trace from <code>GET /api/tasks/&#123;task_id&#125;/trace</code>...
          </p>
        </div>
      ) : (
        <>
          {/* Interactive React Flow Execution Graph */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GitBranch className="h-4 w-4 text-emerald-400" />
                <h2 className="text-sm font-semibold text-zinc-100">
                  Interactive LangGraph Execution Flow
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] text-zinc-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" /> Executed Handoff
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-amber-500" /> Retry / Replan
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-zinc-600" /> Conditional (Not Executed)
                </span>
              </div>
            </div>

            <ExecutionGraph
              trace={trace}
              selectedAgent={selectedAgent}
              onSelectAgent={(agent) => setSelectedAgent(agent)}
            />

            <NodeDetailPanel
              stage={selectedStage}
              label={selectedAgent ? AGENT_TITLES[selectedAgent] : ""}
              trace={trace}
              activeTask={activeTask}
              onClose={() => setSelectedAgent(null)}
            />
          </section>

          {/* 3-Column Governance & External Action Separation */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="rounded-xl border border-[#1f262e] bg-[#13181f] p-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-100">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  AI Reviewer Verdict
                </span>
                {trace.ai_review ? (
                  <RiskBadge risk={trace.ai_review.risk_level} />
                ) : (
                  <StatusBadge status="pending" />
                )}
              </div>
              <div className="mt-2.5 flex items-center gap-2">
                <StatusBadge
                  status={
                    trace.ai_review
                      ? trace.ai_review.approved
                        ? "approved"
                        : "rejected"
                      : "pending"
                  }
                />
              </div>
              <p className="mt-2 text-xs text-zinc-400">
                {trace.ai_review?.feedback || "AI safety review has not completed."}
              </p>
            </div>

            <div className="rounded-xl border border-[#1f262e] bg-[#13181f] p-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-100">
                  <UserCheck className="h-4 w-4 text-amber-400" />
                  Human Approval Gate
                </span>
                <StatusBadge status={trace.human_approval.approval_status} />
              </div>
              <div className="mt-2.5 space-y-1 font-mono text-[11px] text-zinc-300">
                <div>
                  Actor: {trace.human_approval.approval_actor || "None"}
                </div>
                <div>
                  Decision Time: {formatTime(trace.human_approval.decided_at)}
                </div>
                {trace.human_approval.approval_notes && (
                  <div className="text-zinc-400">
                    Notes: &ldquo;{trace.human_approval.approval_notes}&rdquo;
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-[#1f262e] bg-[#13181f] p-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-100">
                  <Mail className="h-4 w-4 text-emerald-400" />
                  External Action (Brevo)
                </span>
                <StatusBadge status={externalStatusLabel} />
              </div>
              {!trace.external_actions.has_email_draft ||
              !trace.external_actions.email_draft ? (
                <p className="mt-2.5 text-xs text-zinc-500">
                  Not executed (no external action requested).
                </p>
              ) : (
                <div className="mt-2.5 space-y-1 font-mono text-[11px] text-zinc-300">
                  <div>To: {trace.external_actions.email_draft.to_email}</div>
                  <div>
                    Executed:{" "}
                    {trace.external_actions.email_draft.sent ? "YES (SENT)" : "NO"}
                  </div>
                  <div>
                    Sent At:{" "}
                    {formatTime(trace.external_actions.email_draft.sent_at || null)}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Actual Agent Transitions */}
          <section className="rounded-xl border border-[#1f262e] bg-[#13181f] p-4">
            <div className="mb-3 flex items-center gap-2">
              <GitCommitHorizontal className="h-4 w-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-zinc-100">
                Observed Transitions & Retries
              </h2>
            </div>
            {trace.transitions.length === 0 ? (
              <p className="text-xs text-zinc-500">
                No transitions recorded yet.
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {trace.transitions.map((tr, idx) => (
                  <div
                    key={`${tr.timestamp}-${idx}`}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs ${
                      TRANSITION_STYLE[tr.event_type] || TRANSITION_STYLE.transition
                    }`}
                  >
                    <span className="font-mono font-semibold">{tr.from_agent}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                    <span className="font-mono font-semibold">{tr.to_agent}</span>
                    <span className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10px] uppercase">
                      {tr.event_type}
                    </span>
                    <span className="text-[11px] opacity-80">· {tr.reason}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Chronological Task Timeline */}
          <section className="rounded-xl border border-[#1f262e] bg-[#13181f] p-5">
            <div className="mb-4 flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <Terminal className="h-4 w-4 text-emerald-400" />
                Task Execution Timeline ({displayEvents.length} events)
              </span>
              <span className="font-mono text-[11px] text-zinc-500">
                GET /api/tasks/&#123;task_id&#125;/trace
              </span>
            </div>

            {displayEvents.length === 0 ? (
              <p className="text-xs text-zinc-500">No events recorded.</p>
            ) : (
              <ol className="relative space-y-3 border-l border-[#242c35] pl-5">
                {displayEvents.map((ev) => (
                  <li key={ev.event_id} className="relative">
                    <span className="absolute -left-[25px] top-2.5 h-2.5 w-2.5 rounded-full border border-[#0b0e11] bg-emerald-400" />
                    <div className="rounded-lg border border-[#222a33] bg-[#0e1217] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded border px-2 py-0.5 font-mono text-[10px] uppercase ${
                              ACTOR_BADGE[ev.actor_type] || ACTOR_BADGE.system
                            }`}
                          >
                            {ev.actor_type}: {ev.actor_name}
                          </span>
                          <span className="font-mono text-xs font-medium text-zinc-200">
                            {ev.action}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge status={ev.status} />
                          <span className="font-mono text-[10px] text-zinc-500 tabular-nums">
                            {formatTime(ev.timestamp)}
                          </span>
                        </div>
                      </div>
                      {Object.keys(ev.details || {}).length > 0 && (
                        <pre className="mt-2 overflow-x-auto rounded border border-[#1a2028] bg-[#090c10] p-2 font-mono text-[11px] text-zinc-400">
                          {JSON.stringify(ev.details, null, 2)}
                        </pre>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}
    </div>
  );
}
