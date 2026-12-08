import { useEffect, useState } from "react";
import { Activity, Play, RefreshCw } from "lucide-react";
import { apiJson } from "../lib/api";
import type { TaskDocument } from "../types/aura";

interface MetricsResponse {
  tasks_analyzed: number;
  agents: {
    agent: string;
    runs: number;
    success_rate_pct: number | null;
    avg_duration_ms: number | null;
    failures: number;
  }[];
  bottleneck: {
    agent: string | null;
    avg_duration_ms: number | null;
  };
  error_categories: Record<string, number>;
  token_telemetry: {
    observed: boolean;
    prompt_tokens: number | null;
    completion_tokens: number | null;
    estimated_cost_usd: number | null;
  };
  circuit_breakers: Record<string, { state: string; consecutive_failures: number }>;
}

export function AdvancedAnalyticsPage({ activeTask }: { activeTask: TaskDocument | null }) {
  const [metrics, setMetrics] = useState<MetricsResponse | null>(null);
  const [replaySummary, setReplaySummary] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiJson<MetricsResponse>("/api/observability/metrics");
      setMetrics(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleReplay = async () => {
    if (!activeTask) return;
    const res = await apiJson<{
      replay_id: string;
      total_events: number;
      external_actions_executed: boolean;
      final_status: string;
    }>(`/api/observability/tasks/${encodeURIComponent(activeTask.task_id)}/replay`, {
      method: "POST",
    });
    setReplaySummary(
      `Replay ${res.replay_id.slice(0, 8)}: ${res.total_events} persisted events replayed safely (external_actions_executed=${String(res.external_actions_executed)}, status=${res.final_status}).`
    );
  };

  return (
    <div className="animate-aura-enter space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5">
        <div className="flex items-center gap-2.5">
          <Activity className="h-5 w-5 text-[#10B981]" />
          <div>
            <h2 className="font-headline text-base font-semibold text-white">
              Advanced Observability & Performance
            </h2>
            <p className="text-[12px] text-[#94A3B8]">
              Agent latency, bottleneck detection, circuit breakers, real token telemetry (never fabricated), and read-only execution replay.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {activeTask && (
            <button
              type="button"
              onClick={() => void handleReplay()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#86EFAC] px-3.5 py-2 text-[12px] font-semibold text-[#032215] hover:bg-[#A7F3D0]"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Deterministic Replay</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#121917] px-3 py-2 text-[12px] text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {replaySummary && (
        <div className="rounded-xl border border-[#10B981]/35 bg-[#063B2A]/45 px-4 py-3 font-mono text-[12px] text-[#6EE7B7]">
          {replaySummary}
        </div>
      )}

      {loading || !metrics ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-8 text-center text-[12px] text-[#94A3B8]">
          Loading observability metrics...
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-4">
              <div className="text-[11px] text-[#94A3B8]">Tasks Analyzed</div>
              <div className="mt-1.5 font-headline text-2xl font-semibold text-white">
                {metrics.tasks_analyzed}
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-4">
              <div className="text-[11px] text-[#94A3B8]">Slowest Bottleneck Stage</div>
              <div className="mt-1.5 font-headline text-xl font-semibold text-[#FCD34D]">
                {metrics.bottleneck.agent
                  ? `${metrics.bottleneck.agent} (${metrics.bottleneck.avg_duration_ms} ms)`
                  : "None detected"}
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-4">
              <div className="text-[11px] text-[#94A3B8]">Gemini Token Telemetry</div>
              <div className="mt-1.5 font-headline text-xl font-semibold text-white">
                {metrics.token_telemetry.observed
                  ? `$${metrics.token_telemetry.estimated_cost_usd?.toFixed(4)}`
                  : "Not returned by run"}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5">
            <h3 className="font-headline text-[14px] font-semibold text-white">
              Agent Latency & Success Breakdown
            </h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-[12px]">
                <thead>
                  <tr className="border-b border-white/[0.07] text-[10px] uppercase tracking-wider text-[#64748B]">
                    <th className="pb-2">Agent</th>
                    <th className="pb-2">Runs</th>
                    <th className="pb-2">Success Rate</th>
                    <th className="pb-2">Avg Duration</th>
                    <th className="pb-2">Failures</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {metrics.agents.map((ag) => (
                    <tr key={ag.agent}>
                      <td className="py-2.5 font-mono text-[#6EE7B7]">{ag.agent}</td>
                      <td className="py-2.5 text-white">{ag.runs}</td>
                      <td className="py-2.5 text-[#CBD5E1]">
                        {ag.success_rate_pct !== null ? `${ag.success_rate_pct}%` : "N/A"}
                      </td>
                      <td className="py-2.5 font-mono text-[#CBD5E1]">
                        {ag.avg_duration_ms !== null ? `${ag.avg_duration_ms} ms` : "N/A"}
                      </td>
                      <td className="py-2.5 font-mono text-[#FCA5A5]">{ag.failures}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
