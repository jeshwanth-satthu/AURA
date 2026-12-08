import { AlertCircle, Clock, Database, Mail, ShieldCheck, Wrench, X } from "lucide-react";
import type {
  AgentStageTrace,
  ExecutionTraceResponse,
  TaskDocument,
} from "../../types/aura";
import { RiskBadge, StatusBadge } from "../StatusBadge";

interface NodeDetailPanelProps {
  stage: AgentStageTrace | null;
  label: string;
  trace: ExecutionTraceResponse;
  activeTask: TaskDocument | null;
  onClose: () => void;
}

function formatFullTime(ts: string | null): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleString();
}

function formatDuration(ms: number | null): string {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function NodeDetailPanel({
  stage,
  label,
  trace,
  activeTask,
  onClose,
}: NodeDetailPanelProps) {
  if (!stage) {
    return (
      <aside className="rounded-xl border border-dashed border-[#26303a] bg-[#0e1217] p-6 text-center text-xs text-zinc-500">
        Click any agent node in the execution graph to inspect its inputs, outputs, tool calls, evidence references, and timestamps.
      </aside>
    );
  }

  const relatedErrorEvents = trace.events.filter(
    (ev) =>
      ev.actor_name === stage.agent &&
      (ev.status === "failed" || ev.status === "retrying")
  );
  const taskLevelError =
    activeTask?.error && activeTask.current_node === stage.agent
      ? activeTask.error
      : null;

  return (
    <aside className="rounded-xl border border-[#1f262e] bg-[#13181f] p-5 space-y-4">
      <div className="flex items-start justify-between gap-3 border-b border-[#1f262e] pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-zinc-100">{label}</h3>
            <StatusBadge status={stage.status} />
          </div>
          <p className="mt-1 font-mono text-[11px] text-zinc-500">
            Attempts: {stage.attempts} · Task Retries: {trace.retry_count}/
            {trace.max_retries}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close node detail panel"
          className="rounded-md border border-[#252e38] bg-[#0e1217] p-1 text-zinc-400 hover:text-zinc-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-2 rounded-lg border border-[#222a33] bg-[#0e1217] p-3 font-mono text-[11px] text-zinc-300 sm:grid-cols-3">
        <div>
          <span className="inline-flex items-center gap-1 text-[10px] text-zinc-500 uppercase">
            <Clock className="h-3 w-3" /> Started
          </span>
          <div className="mt-0.5 text-zinc-200">{formatFullTime(stage.started_at)}</div>
        </div>
        <div>
          <span className="text-[10px] text-zinc-500 uppercase">Completed</span>
          <div className="mt-0.5 text-zinc-200">{formatFullTime(stage.ended_at)}</div>
        </div>
        <div>
          <span className="text-[10px] text-zinc-500 uppercase">Duration</span>
          <div className="mt-0.5 text-emerald-300 tabular-nums">
            {formatDuration(stage.duration_ms)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-lg border border-[#222a33] bg-[#0e1217] p-3 text-xs">
          <div className="font-mono text-[10px] text-zinc-500 uppercase">
            Input Summary
          </div>
          <p className="mt-1 text-zinc-300">
            {stage.input_summary || "No input recorded for this stage."}
          </p>
        </div>
        <div className="rounded-lg border border-[#222a33] bg-[#0e1217] p-3 text-xs">
          <div className="font-mono text-[10px] text-emerald-400 uppercase">
            Output Summary
          </div>
          <p className="mt-1 text-zinc-200">
            {stage.output_summary || "No output recorded for this stage."}
          </p>
        </div>
      </div>

      {stage.tools_invoked.length > 0 && (
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 font-mono text-[10px] text-sky-300 uppercase">
            <Wrench className="h-3.5 w-3.5" />
            <span>Tool Invocations ({stage.tools_invoked.length})</span>
          </div>
          <div className="space-y-2">
            {stage.tools_invoked.map((tool, i) => (
              <div
                key={`${tool.timestamp}-${i}`}
                className="rounded-lg border border-sky-500/20 bg-[#0b0f14] p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="font-semibold text-sky-300">
                    {tool.tool_name} · {tool.action}
                  </span>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={tool.status} />
                    <span className="text-[10px] text-zinc-500">
                      {formatFullTime(tool.timestamp)}
                    </span>
                  </div>
                </div>
                <pre className="mt-2 overflow-x-auto rounded border border-[#1a2028] bg-[#070a0d] p-2 font-mono text-[11px] text-zinc-400">
                  {JSON.stringify(tool.details, null, 2)}
                </pre>
              </div>
            ))}
          </div>
        </div>
      )}

      {stage.evidence_sources.length > 0 && (
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 font-mono text-[10px] text-zinc-400 uppercase">
            <Database className="h-3.5 w-3.5 text-emerald-400" />
            <span>Evidence References</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {stage.evidence_sources.map((src) => (
              <span
                key={src}
                className="rounded border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] text-emerald-300"
              >
                {src}
              </span>
            ))}
          </div>
        </div>
      )}

      {stage.agent === "reviewer" && trace.ai_review && (
        <div className="rounded-lg border border-[#222a33] bg-[#0e1217] p-3.5 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-200">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              AI Reviewer Verdict
            </span>
            <RiskBadge risk={trace.ai_review.risk_level} />
          </div>
          <p className="text-zinc-300">{trace.ai_review.feedback}</p>
          {trace.ai_review.issues.length > 0 && (
            <div className="rounded border border-rose-500/30 bg-rose-500/10 p-2 text-rose-200">
              Issues: {trace.ai_review.issues.join("; ")}
            </div>
          )}
        </div>
      )}

      {stage.agent === "resolution" && trace.external_actions.email_draft && (
        <div className="rounded-lg border border-[#222a33] bg-[#0e1217] p-3.5 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-200">
              <Mail className="h-4 w-4 text-emerald-400" />
              Brevo External Email Action
            </span>
            <StatusBadge
              status={
                trace.external_actions.email_draft.delivery_status ||
                (trace.external_actions.email_draft.sent ? "sent" : "not_sent")
              }
            />
          </div>
          <div className="font-mono text-[11px] text-zinc-400">
            To: {trace.external_actions.email_draft.to_email} · Sent:{" "}
            {String(trace.external_actions.email_draft.sent).toUpperCase()}
          </div>
          {trace.external_actions.email_draft.last_error && (
            <div className="rounded border border-rose-500/30 bg-rose-500/10 p-2 font-mono text-[11px] text-rose-200">
              {trace.external_actions.email_draft.last_error}
            </div>
          )}
        </div>
      )}

      {(taskLevelError || relatedErrorEvents.length > 0) && (
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 font-mono text-[10px] text-rose-300 uppercase">
            <AlertCircle className="h-3.5 w-3.5" />
            <span>Errors & Retry Events</span>
          </div>
          {taskLevelError && (
            <div className="rounded border border-rose-500/30 bg-rose-500/10 p-2.5 font-mono text-[11px] text-rose-200">
              {taskLevelError}
            </div>
          )}
          {relatedErrorEvents.map((ev) => (
            <div
              key={ev.event_id}
              className="rounded border border-amber-500/25 bg-amber-500/10 p-2.5 font-mono text-[11px] text-amber-200"
            >
              [{ev.status}] {ev.action}: {String(ev.details.error || "")}
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}
