import { BarChart3 } from "lucide-react";
import type { TaskDocument } from "../types/aura";

interface AnalyticsPageProps {
  tasks: TaskDocument[];
  persisted: boolean;
}

export function AnalyticsPage({ tasks, persisted }: AnalyticsPageProps) {
  const total = tasks.length;
  const awaiting = tasks.filter((t) => t.status === "awaiting_approval").length;
  const approved = tasks.filter((t) => t.status === "approved").length;
  const completed = tasks.filter((t) => t.status === "completed").length;
  const rejected = tasks.filter((t) => t.status === "rejected").length;
  const cancelled = tasks.filter((t) => t.status === "cancelled").length;
  const failed = tasks.filter((t) => t.status === "failed").length;

  const avgRetries =
    total > 0
      ? (tasks.reduce((sum, t) => sum + t.retry_count, 0) / total).toFixed(2)
      : "0.00";

  const reviewed = tasks.filter((t) => t.review !== null);
  const riskCounts = {
    low: reviewed.filter((t) => t.review?.risk_level === "low").length,
    medium: reviewed.filter((t) => t.review?.risk_level === "medium").length,
    high: reviewed.filter((t) => t.review?.risk_level === "high").length,
    critical: reviewed.filter((t) => t.review?.risk_level === "critical").length,
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between rounded-xl border border-[#1f262e] bg-[#13181f] px-5 py-3.5">
        <div className="flex items-center gap-2 text-xs text-zinc-300">
          <BarChart3 className="h-4 w-4 text-emerald-400" />
          <span>
            All metrics below are computed directly from{" "}
            <code>GET /api/tasks</code> ({total} {total === 1 ? "task" : "tasks"}).
          </span>
        </div>
        <span className="font-mono text-[11px] text-zinc-400">
          SOURCE: {persisted ? "MONGODB ATLAS" : "SESSION MEMORY"}
        </span>
      </div>

      {total === 0 ? (
        <div className="rounded-xl border border-dashed border-[#26303a] bg-[#0e1217] p-12 text-center text-xs text-zinc-500">
          No persisted task data yet. Run a task in Command Center to populate real analytics.
        </div>
      ) : (
        <>
          <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-xl border border-[#1f262e] bg-[#13181f] p-4">
              <div className="text-xs text-zinc-400">Total Tasks</div>
              <div className="mt-2 font-mono text-2xl font-semibold text-zinc-100 tabular-nums">
                {total}
              </div>
            </div>
            <div className="rounded-xl border border-[#1f262e] bg-[#13181f] p-4">
              <div className="text-xs text-zinc-400">Awaiting Approval</div>
              <div className="mt-2 font-mono text-2xl font-semibold text-amber-300 tabular-nums">
                {awaiting}
              </div>
            </div>
            <div className="rounded-xl border border-[#1f262e] bg-[#13181f] p-4">
              <div className="text-xs text-zinc-400">Approved / Completed</div>
              <div className="mt-2 font-mono text-2xl font-semibold text-emerald-400 tabular-nums">
                {approved + completed}
              </div>
            </div>
            <div className="rounded-xl border border-[#1f262e] bg-[#13181f] p-4">
              <div className="text-xs text-zinc-400">Avg. Reviewer Retries</div>
              <div className="mt-2 font-mono text-2xl font-semibold text-zinc-100 tabular-nums">
                {avgRetries}
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="rounded-xl border border-[#1f262e] bg-[#13181f] p-5">
              <h3 className="mb-3 text-sm font-semibold text-zinc-100">
                Task Status Breakdown
              </h3>
              <div className="space-y-2.5 text-xs">
                {[
                  { label: "Awaiting Approval", count: awaiting, color: "bg-amber-400" },
                  { label: "Approved", count: approved, color: "bg-emerald-400" },
                  { label: "Completed", count: completed, color: "bg-emerald-500" },
                  { label: "Rejected", count: rejected, color: "bg-rose-400" },
                  { label: "Cancelled", count: cancelled, color: "bg-zinc-500" },
                  { label: "Failed", count: failed, color: "bg-rose-500" },
                ].map((row) => {
                  const pct = total > 0 ? Math.round((row.count / total) * 100) : 0;
                  return (
                    <div key={row.label} className="space-y-1">
                      <div className="flex justify-between font-mono text-[11px]">
                        <span className="text-zinc-300">{row.label}</span>
                        <span className="text-zinc-400 tabular-nums">
                          {row.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1e252d]">
                        <div
                          className={`h-full ${row.color}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-xl border border-[#1f262e] bg-[#13181f] p-5">
              <h3 className="mb-3 text-sm font-semibold text-zinc-100">
                Reviewer Risk Classification ({reviewed.length} reviewed)
              </h3>
              <div className="space-y-2.5 text-xs">
                {[
                  { label: "Low Risk", count: riskCounts.low, color: "bg-emerald-400" },
                  { label: "Medium Risk", count: riskCounts.medium, color: "bg-amber-400" },
                  { label: "High Risk", count: riskCounts.high, color: "bg-orange-400" },
                  { label: "Critical Risk", count: riskCounts.critical, color: "bg-rose-500" },
                ].map((row) => {
                  const pct =
                    reviewed.length > 0
                      ? Math.round((row.count / reviewed.length) * 100)
                      : 0;
                  return (
                    <div key={row.label} className="space-y-1">
                      <div className="flex justify-between font-mono text-[11px]">
                        <span className="text-zinc-300">{row.label}</span>
                        <span className="text-zinc-400 tabular-nums">
                          {row.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1e252d]">
                        <div
                          className={`h-full ${row.color}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
