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

  const successCount = approved + completed;
  const successRate = total > 0 ? ((successCount / total) * 100).toFixed(1) : "0.0";
  const humanDecided = approved + rejected;
  const approvalRate =
    humanDecided > 0 ? ((approved / humanDecided) * 100).toFixed(1) : "0.0";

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
    <div className="animate-aura-enter space-y-6">
      <section className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-headline text-[24px] font-semibold tracking-tight text-[#F1F5F9]">
            Operations Analytics
          </h1>
          <p className="mt-1 text-[13px] text-[#94A3B8]">
            Throughput, human approval rate, and risk distribution derived strictly from persisted tasks.
          </p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-md border border-[#202B35] bg-[#111820] px-3 py-1.5 font-mono text-[12px] text-[#94A3B8]">
          <BarChart3 className="h-3.5 w-3.5 text-[#10B981]" />
          SOURCE: {persisted ? "MONGODB ATLAS" : "SESSION MEMORY"}
        </span>
      </section>

      {total === 0 ? (
        <div className="aura-card p-12 text-center text-xs text-[#94A3B8]">
          No persisted task data yet. Run a task in Command Center to populate real analytics.
        </div>
      ) : (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <article className="aura-card aura-card-interactive flex flex-col justify-between gap-2 p-4">
              <span className="text-[12px] font-semibold text-[#94A3B8]">
                Completion Rate
              </span>
              <p className="font-headline text-[24px] font-semibold text-[#10B981] tabular-nums">
                {successRate}%
              </p>
              <span className="text-[13px] text-[#94A3B8]">
                {successCount} / {total} runs
              </span>
            </article>

            <article className="aura-card aura-card-interactive flex flex-col justify-between gap-2 p-4">
              <span className="text-[12px] font-semibold text-[#94A3B8]">
                Human Approval Rate
              </span>
              <p className="font-headline text-[24px] font-semibold text-[#F1F5F9] tabular-nums">
                {approvalRate}%
              </p>
              <span className="text-[13px] text-[#94A3B8]">
                {approved} approved · {rejected} rejected
              </span>
            </article>

            <article className="aura-card aura-card-interactive flex flex-col justify-between gap-2 p-4">
              <span className="text-[12px] font-semibold text-[#94A3B8]">
                Awaiting Human Gate
              </span>
              <p className="font-headline text-[24px] font-semibold text-[#F59E0B] tabular-nums">
                {awaiting}
              </p>
              <span className="text-[13px] text-[#94A3B8]">
                Pending operator review
              </span>
            </article>

            <article className="aura-card aura-card-interactive flex flex-col justify-between gap-2 p-4">
              <span className="text-[12px] font-semibold text-[#94A3B8]">
                Avg. Retries / Task
              </span>
              <p className="font-headline text-[24px] font-semibold text-[#38BDF8] tabular-nums">
                {avgRetries}
              </p>
              <span className="text-[13px] text-[#94A3B8]">
                LangGraph bounded retries
              </span>
            </article>
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="aura-card p-5">
              <h2 className="mb-4 font-headline text-[15px] font-semibold text-[#F1F5F9]">
                Task Status Breakdown
              </h2>
              <div className="space-y-3 text-xs">
                {[
                  { label: "Awaiting Approval", count: awaiting, color: "bg-[#F59E0B]" },
                  { label: "Approved", count: approved, color: "bg-[#10B981]" },
                  { label: "Completed", count: completed, color: "bg-[#10B981]" },
                  { label: "Rejected", count: rejected, color: "bg-[#EF4444]" },
                  { label: "Cancelled", count: cancelled, color: "bg-[#475569]" },
                  { label: "Failed", count: failed, color: "bg-[#EF4444]" },
                ].map((row) => {
                  const pct = total > 0 ? Math.round((row.count / total) * 100) : 0;
                  return (
                    <div key={row.label} className="space-y-1">
                      <div className="flex justify-between font-mono text-[11px]">
                        <span className="text-[#F1F5F9]">{row.label}</span>
                        <span className="text-[#94A3B8] tabular-nums">
                          {row.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[#06090D]">
                        <div
                          className={`h-full transition-all duration-300 ${row.color}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="aura-card p-5">
              <h2 className="mb-4 font-headline text-[15px] font-semibold text-[#F1F5F9]">
                Reviewer Risk Classification ({reviewed.length} reviewed)
              </h2>
              <div className="space-y-3 text-xs">
                {[
                  { label: "Low Risk", count: riskCounts.low, color: "bg-[#10B981]" },
                  { label: "Medium Risk", count: riskCounts.medium, color: "bg-[#F59E0B]" },
                  { label: "High Risk", count: riskCounts.high, color: "bg-orange-400" },
                  { label: "Critical Risk", count: riskCounts.critical, color: "bg-[#EF4444]" },
                ].map((row) => {
                  const pct =
                    reviewed.length > 0
                      ? Math.round((row.count / reviewed.length) * 100)
                      : 0;
                  return (
                    <div key={row.label} className="space-y-1">
                      <div className="flex justify-between font-mono text-[11px]">
                        <span className="text-[#F1F5F9]">{row.label}</span>
                        <span className="text-[#94A3B8] tabular-nums">
                          {row.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[#06090D]">
                        <div
                          className={`h-full transition-all duration-300 ${row.color}`}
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
