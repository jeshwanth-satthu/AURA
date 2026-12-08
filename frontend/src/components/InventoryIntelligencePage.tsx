import { Package, Play } from "lucide-react";
import type { TaskDocument } from "../types/aura";
import { RiskBadge } from "./StatusBadge";

interface InventoryIntelligencePageProps {
  tasks: TaskDocument[];
  activeTask: TaskDocument | null;
  isSubmitting: boolean;
  onRunInventoryScan: () => Promise<void>;
}

export function InventoryIntelligencePage({
  tasks,
  activeTask,
  isSubmitting,
  onRunInventoryScan,
}: InventoryIntelligencePageProps) {
  const reportTask =
    (activeTask?.inventory_report ? activeTask : null) ||
    tasks.find((t) => t.inventory_report !== null) ||
    null;
  const report = reportTask?.inventory_report ?? null;

  const total = report?.total_skus_analyzed ?? 0;
  const criticalCount =
    report?.items.filter((i) => i.risk_level === "critical").length ?? 0;
  const highCount =
    report?.items.filter((i) => i.risk_level === "high").length ?? 0;
  const mediumCount =
    report?.items.filter((i) => i.risk_level === "medium").length ?? 0;
  const lowCount =
    report?.items.filter((i) => i.risk_level === "low").length ?? 0;

  const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);
  const totalReorderUnits =
    report?.items.reduce((sum, i) => sum + i.recommended_reorder_qty, 0) ?? 0;

  return (
    <div className="animate-aura-enter space-y-6">
      <section className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-headline text-[24px] font-semibold tracking-tight text-[#F1F5F9]">
            Inventory Intelligence
          </h1>
          <p className="mt-1 text-[13px] text-[#94A3B8]">
            SKU-level net availability, stockout risk scoring, and read-only reorder recommendations from MongoDB.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md border border-[#38BDF8]/30 bg-[#0B293D] px-3 py-1.5 font-mono text-[12px] text-[#7DD3FC]">
            {report
              ? report.requires_human_approval
                ? "Mode: Approval-Gated Reorders"
                : "Mode: Read-Only Recommendations"
              : "Mode: Read-Only"}
          </span>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void onRunInventoryScan()}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#10B981] px-4 py-1.5 text-[12px] font-semibold text-[#002113] transition-colors hover:bg-[#6EE7B7] disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>{isSubmitting ? "Scanning..." : "Run Read-Only Scan"}</span>
          </button>
        </div>
      </section>

      {!report ? (
        <div className="aura-card p-12 text-center">
          <Package className="mx-auto h-8 w-8 text-[#475569]" />
          <p className="mt-3 text-sm font-semibold text-[#F1F5F9]">
            No Inventory Intelligence report available yet
          </p>
          <p className="mt-1 text-xs text-[#94A3B8]">
            Click <strong>Run Read-Only Scan</strong> above to analyze live MongoDB inventory records.
          </p>
        </div>
      ) : (
        <>
          {/* KPI Strip */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <article className="aura-card aura-card-interactive flex flex-col justify-between gap-2 p-4">
              <span className="text-[12px] font-semibold text-[#94A3B8]">
                Monitored SKUs
              </span>
              <p className="font-headline text-[24px] font-semibold text-[#F1F5F9] tabular-nums">
                {report.total_skus_analyzed}
              </p>
              <span className="text-[13px] text-[#94A3B8]">
                Across {report.warehouse_comparison.length} warehouse(s)
              </span>
            </article>

            <article className="aura-card aura-card-interactive flex flex-col justify-between gap-2 border-[#EF4444]/40 p-4">
              <span className="text-[12px] font-semibold text-[#94A3B8]">
                Zero Stock / Critical
              </span>
              <p className="font-headline text-[24px] font-semibold text-[#EF4444] tabular-nums">
                {report.zero_stock_count}
              </p>
              <span className="text-[13px] text-[#94A3B8]">
                {report.below_threshold_count} total below threshold
              </span>
            </article>

            <article className="aura-card aura-card-interactive flex flex-col justify-between gap-2 p-4">
              <span className="text-[12px] font-semibold text-[#94A3B8]">
                Recommended Reorder
              </span>
              <p className="font-headline text-[24px] font-semibold text-[#F1F5F9] tabular-nums">
                {totalReorderUnits}{" "}
                <span className="text-[13px] font-normal text-[#94A3B8]">
                  units
                </span>
              </p>
              <span className="text-[13px] text-[#94A3B8]">
                {report.requires_human_approval
                  ? "Staged for approval"
                  : "Read-only suggestion (no PO)"}
              </span>
            </article>

            <article className="aura-card aura-card-interactive flex flex-col justify-between gap-2 p-4">
              <span className="text-[12px] font-semibold text-[#94A3B8]">
                Sufficient Stock
              </span>
              <p className="font-headline text-[24px] font-semibold text-[#10B981] tabular-nums">
                {report.sufficient_stock_count}
              </p>
              <span className="text-[13px] text-[#94A3B8]">
                {pct(report.sufficient_stock_count)}% healthy catalog
              </span>
            </article>
          </section>

          {/* Risk Distribution + Warehouse Comparison + Calculation Logic */}
          <section className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
            <div className="aura-card flex flex-col justify-between gap-4 p-5 lg:col-span-5">
              <div>
                <h2 className="font-headline text-[15px] font-semibold text-[#F1F5F9]">
                  Stock Risk Distribution
                </h2>
                <p className="text-[13px] text-[#94A3B8]">
                  {total} active SKUs segmented by net-to-threshold status.
                </p>
              </div>
              <div className="flex h-3.5 w-full overflow-hidden rounded border border-[#202B35] bg-[#06090D]">
                <div style={{ width: `${pct(criticalCount)}%` }} className="bg-[#EF4444]" />
                <div style={{ width: `${pct(highCount)}%` }} className="bg-[#F59E0B]" />
                <div style={{ width: `${pct(mediumCount)}%` }} className="bg-[#38BDF8]" />
                <div style={{ width: `${pct(lowCount)}%` }} className="bg-[#10B981]" />
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono text-[12px]">
                <div className="flex items-center justify-between rounded-md bg-[#0D131A] p-2">
                  <span className="text-[#FCA5A5]">Critical</span>
                  <span className="tabular-nums">{criticalCount}</span>
                </div>
                <div className="flex items-center justify-between rounded-md bg-[#0D131A] p-2">
                  <span className="text-[#FCD34D]">High</span>
                  <span className="tabular-nums">{highCount}</span>
                </div>
                <div className="flex items-center justify-between rounded-md bg-[#0D131A] p-2">
                  <span className="text-[#7DD3FC]">Medium</span>
                  <span className="tabular-nums">{mediumCount}</span>
                </div>
                <div className="flex items-center justify-between rounded-md bg-[#0D131A] p-2">
                  <span className="text-[#6EE7B7]">Low (Healthy)</span>
                  <span className="tabular-nums">{lowCount}</span>
                </div>
              </div>
            </div>

            <div className="aura-card flex flex-col justify-between gap-3 p-5 lg:col-span-4">
              <h2 className="font-headline text-[15px] font-semibold text-[#F1F5F9]">
                Warehouse Comparison
              </h2>
              <div className="flex flex-col gap-2.5 text-[13px]">
                {report.warehouse_comparison.map((wh) => (
                  <div
                    key={wh.warehouse}
                    className="flex items-center justify-between rounded-md border border-[#202B35] bg-[#0D131A] p-2.5 font-mono text-[12px]"
                  >
                    <span className="text-[#F1F5F9]">{wh.warehouse}</span>
                    <span className="text-[#94A3B8] tabular-nums">
                      {wh.total_skus} SKUs • Avail {wh.total_available_qty} •{" "}
                      <span
                        className={
                          wh.zero_stock_skus.length > 0
                            ? "text-[#EF4444]"
                            : "text-[#10B981]"
                        }
                      >
                        {wh.zero_stock_skus.length} Zero
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="aura-card flex flex-col justify-between gap-3 p-5 lg:col-span-3">
              <h2 className="font-headline text-[15px] font-semibold text-[#F1F5F9]">
                Calculation Logic
              </h2>
              <div className="space-y-1.5 rounded-md border border-[#202B35] bg-[#06090D] p-3 font-mono text-[11px] text-[#94A3B8]">
                <div className="text-[#10B981]">Net = Available - Reserved</div>
                <div>
                  {report.reorder_formula ||
                    "Reorder = Max(0, TargetBuffer - Max(0, Net))"}
                </div>
              </div>
              <p className="text-[11px] text-[#94A3B8]">
                {report.requires_human_approval
                  ? "POs require Approval Center sign-off."
                  : "Read-only analysis: no PO created and no stock modified."}
              </p>
            </div>
          </section>

          {/* SKU-Level Analysis Table */}
          <section className="aura-card flex flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#202B35] px-5 py-4">
              <h2 className="font-headline text-[15px] font-semibold text-[#F1F5F9]">
                SKU-Level Stock &amp; Reorder Analysis
              </h2>
              <span className="font-mono text-[11px] text-[#94A3B8]">
                Source: MongoDB (Task {reportTask?.task_id.slice(0, 8)})
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#202B35] bg-[#0D131A]">
                    <th className="px-4 py-2.5 text-[12px] font-semibold text-[#94A3B8]">
                      SKU
                    </th>
                    <th className="px-4 py-2.5 text-[12px] font-semibold text-[#94A3B8]">
                      Warehouse
                    </th>
                    <th className="px-4 py-2.5 text-right text-[12px] font-semibold text-[#94A3B8]">
                      Available
                    </th>
                    <th className="px-4 py-2.5 text-right text-[12px] font-semibold text-[#94A3B8]">
                      Reserved
                    </th>
                    <th className="px-4 py-2.5 text-right text-[12px] font-semibold text-[#94A3B8]">
                      Net Available
                    </th>
                    <th className="px-4 py-2.5 text-right text-[12px] font-semibold text-[#94A3B8]">
                      Threshold
                    </th>
                    <th className="px-4 py-2.5 text-right text-[12px] font-semibold text-[#94A3B8]">
                      Rec. Reorder
                    </th>
                    <th className="px-4 py-2.5 text-[12px] font-semibold text-[#94A3B8]">
                      Risk State
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#202B35] font-mono text-[12px]">
                  {report.items.map((item) => (
                    <tr
                      key={`${item.sku}-${item.warehouse}`}
                      className="transition-colors hover:bg-[#18222C]/60"
                    >
                      <td className="px-4 py-3 text-[#F1F5F9]">{item.sku}</td>
                      <td className="px-4 py-3 text-[#94A3B8]">
                        {item.warehouse}
                      </td>
                      <td className="px-4 py-3 text-right text-[#F1F5F9] tabular-nums">
                        {item.available_qty}
                      </td>
                      <td className="px-4 py-3 text-right text-[#94A3B8] tabular-nums">
                        {item.reserved_qty}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-[#F1F5F9] tabular-nums">
                        {item.net_available}
                      </td>
                      <td className="px-4 py-3 text-right text-[#94A3B8] tabular-nums">
                        {item.reorder_threshold}
                      </td>
                      <td className="px-4 py-3 text-right text-[#10B981] tabular-nums">
                        {item.recommended_reorder_qty > 0
                          ? `+${item.recommended_reorder_qty}`
                          : "0"}
                      </td>
                      <td className="px-4 py-3">
                        <RiskBadge risk={item.risk_level} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
