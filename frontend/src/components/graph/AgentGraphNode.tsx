import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { Bot, Clock, Wrench } from "lucide-react";
import type { AgentStageTrace } from "../../types/aura";
import { StatusBadge } from "../StatusBadge";

export interface AgentNodeData extends Record<string, unknown> {
  label: string;
  subtitle: string;
  stage: AgentStageTrace;
  selected: boolean;
  usesGemini: boolean;
  brevoStatus?: string | null;
}

export type AgentFlowNode = Node<AgentNodeData, "agentNode">;

function formatShortTime(ts: string | null): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatDuration(ms: number | null): string {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

function borderForStatus(status: string, selected: boolean): string {
  if (selected) {
    return "border-emerald-400 bg-[#141d24] ring-1 ring-emerald-500/40";
  }
  switch (status) {
    case "completed":
    case "approved":
      return "border-emerald-500/35 bg-[#12181f]";
    case "failed":
    case "rejected":
      return "border-rose-500/45 bg-[#191318]";
    case "retrying":
    case "running":
      return "border-amber-500/45 bg-[#181712]";
    case "not_executed":
    case "skipped":
      return "border-dashed border-[#27303b] bg-[#0e1217]/80 opacity-65";
    default:
      return "border-[#252e38] bg-[#12181f]";
  }
}

export function AgentGraphNode({ data }: NodeProps<AgentFlowNode>) {
  const { label, subtitle, stage, selected, usesGemini, brevoStatus } = data;
  const notExecuted = stage.status === "not_executed" || stage.status === "skipped";

  return (
    <div
      className={`w-[265px] rounded-xl border p-3.5 text-left transition-colors ${borderForStatus(
        stage.status,
        selected
      )}`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2.5 !w-2.5 !border-[#0b0e11] !bg-emerald-500"
      />

      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Bot
            className={`h-4 w-4 shrink-0 ${
              notExecuted ? "text-zinc-500" : "text-emerald-400"
            }`}
          />
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-zinc-100">
              {label}
            </div>
            <div className="truncate text-[10px] text-zinc-500">{subtitle}</div>
          </div>
        </div>
        <StatusBadge status={stage.status} />
      </div>

      <div className="mt-2.5 flex items-center justify-between border-y border-[#1d242d] py-1.5 font-mono text-[10px] text-zinc-400 tabular-nums">
        <span className="inline-flex items-center gap-1">
          <Clock className="h-3 w-3 text-zinc-500" />
          {formatShortTime(stage.started_at)} → {formatShortTime(stage.ended_at)}
        </span>
        <span className="text-emerald-300">{formatDuration(stage.duration_ms)}</span>
      </div>

      <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-zinc-500">
        <span>Attempts: {stage.attempts}</span>
        {usesGemini && !notExecuted && (
          <span className="rounded border border-[#2a333f] bg-[#161c23] px-1.5 py-0.5 text-[9px] text-zinc-300">
            GEMINI
          </span>
        )}
      </div>

      {!notExecuted && (
        <div className="mt-2 space-y-1 text-[11px]">
          {stage.input_summary && (
            <p className="line-clamp-1 text-zinc-400">
              <span className="font-mono text-[9px] text-zinc-500 uppercase">IN: </span>
              {stage.input_summary}
            </p>
          )}
          {stage.output_summary && (
            <p className="line-clamp-2 text-zinc-200">
              <span className="font-mono text-[9px] text-emerald-400 uppercase">OUT: </span>
              {stage.output_summary}
            </p>
          )}
        </div>
      )}

      {(stage.tools_invoked.length > 0 || brevoStatus) && (
        <div className="mt-2.5 flex flex-wrap gap-1 border-t border-[#1d242d] pt-2">
          {stage.tools_invoked.map((tool, i) => (
            <span
              key={`${tool.tool_name}-${i}`}
              className="inline-flex items-center gap-1 rounded border border-sky-500/25 bg-sky-500/10 px-1.5 py-0.5 font-mono text-[9px] text-sky-300"
            >
              <Wrench className="h-2.5 w-2.5" />
              {tool.tool_name}
            </span>
          ))}
          {brevoStatus && (
            <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[9px] text-amber-300">
              brevo: {brevoStatus}
            </span>
          )}
        </div>
      )}

      <Handle
        type="source"
        position={Position.Right}
        className="!h-2.5 !w-2.5 !border-[#0b0e11] !bg-emerald-500"
      />
    </div>
  );
}
