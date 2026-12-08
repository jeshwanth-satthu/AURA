import { useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Database,
  Mail,
  Package,
  ShieldAlert,
  Square,
  Truck,
} from "lucide-react";
import type { TaskDocument } from "../types/aura";
import { RiskBadge, StatusBadge } from "./StatusBadge";

interface CommandCenterPageProps {
  activeTask: TaskDocument | null;
  geminiConfigured: boolean;
  isSubmitting: boolean;
  isCancelling: boolean;
  error: string | null;
  onCreateTask: (goal: string, orderId?: string, sku?: string) => Promise<void>;
  onCancelTask: (taskId: string) => Promise<void>;
  onNavigateApprovals: () => void;
}

const DEMO_GOAL =
  "Investigate delayed order #1042, identify the reason, check replacement stock, and prepare a customer response.";
const DEMO_INVENTORY_GOAL =
  "Identify products below reorder threshold or with zero available stock, compare stock across warehouses, and recommend reorder quantities.";

export function CommandCenterPage({
  activeTask,
  geminiConfigured,
  isSubmitting,
  isCancelling,
  error,
  onCreateTask,
  onCancelTask,
  onNavigateApprovals,
}: CommandCenterPageProps) {
  const [goal, setGoal] = useState("");
  const [orderId, setOrderId] = useState("");
  const [sku, setSku] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = goal.trim();
    if (trimmed.length < 3 || isSubmitting) return;
    await onCreateTask(
      trimmed,
      orderId.trim() || undefined,
      sku.trim() || undefined
    );
  };

  const canCancel =
    activeTask &&
    !activeTask.cancelled &&
    ["pending", "running", "awaiting_approval"].includes(activeTask.status);

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[#1f262e] bg-[#13181f] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Autonomous Multi-Agent Command Input
            </h2>
            <p className="text-xs text-zinc-400">
              Submits a natural-language goal to <code>POST /api/tasks</code> across Planner, Investigation, Inventory, Resolution, and Reviewer agents.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setGoal(DEMO_GOAL);
                setOrderId("ORD-1042");
                setSku("");
              }}
              className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] text-emerald-300 transition-colors hover:bg-emerald-500/20"
            >
              Load Order #1042 Demo
            </button>
            <button
              type="button"
              onClick={() => {
                setGoal(DEMO_INVENTORY_GOAL);
                setOrderId("");
                setSku("");
              }}
              className="rounded-md border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 font-mono text-[11px] text-sky-300 transition-colors hover:bg-sky-500/20"
            >
              Load Inventory Intelligence Demo
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <textarea
            rows={2}
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="Describe an operational incident or customer order goal..."
            className="w-full rounded-lg border border-[#242c35] bg-[#0b0e11] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500/60 focus:outline-none"
          />

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <input
              type="text"
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              placeholder="Optional Order ID (e.g. ORD-1042)"
              className="rounded-lg border border-[#242c35] bg-[#0b0e11] px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500/60 focus:outline-none sm:w-56"
            />
            <input
              type="text"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder="Optional SKU (e.g. SKU-SENSOR-PRO)"
              className="rounded-lg border border-[#242c35] bg-[#0b0e11] px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500/60 focus:outline-none sm:w-56"
            />
            <div className="flex flex-1 justify-end gap-2">
              {canCancel && activeTask && (
                <button
                  type="button"
                  disabled={isCancelling}
                  onClick={() => void onCancelTask(activeTask.task_id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-300 transition-colors hover:bg-rose-500/20 disabled:opacity-50"
                >
                  <Square className="h-3.5 w-3.5" />
                  <span>{isCancelling ? "Stopping..." : "Stop / Cancel"}</span>
                </button>
              )}
              <button
                type="submit"
                disabled={isSubmitting || goal.trim().length < 3}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span>{isSubmitting ? "Executing LangGraph..." : "Execute Task"}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </form>

        {!geminiConfigured && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>
              Backend reports <code>GEMINI_API_KEY</code> is not configured. Task execution will return HTTP 503.
            </span>
          </div>
        )}

        {error && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {isSubmitting && (
        <div className="rounded-xl border border-emerald-500/25 bg-[#13181f] p-6 text-center">
          <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-emerald-400 border-t-transparent" />
          <p className="mt-3 text-sm font-medium text-zinc-200">
            Running 5-agent LangGraph workflow...
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Planner → Investigation → Inventory → Resolution → Reviewer
          </p>
        </div>
      )}

      {!isSubmitting && !activeTask && (
        <div className="rounded-xl border border-dashed border-[#26303a] bg-[#0e1217] p-10 text-center">
          <p className="text-sm font-medium text-zinc-300">
            No active task selected
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Execute a goal above or select a previous run from Task History.
          </p>
        </div>
      )}

      {activeTask && (
        <section className="space-y-4">
          <div className="rounded-xl border border-[#1f262e] bg-[#13181f] p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={activeTask.status} />
                  {activeTask.review && (
                    <RiskBadge risk={activeTask.review.risk_level} />
                  )}
                  <span className="rounded border border-[#252e38] bg-[#0e1217] px-2 py-0.5 font-mono text-[10px] text-zinc-400">
                    {activeTask.persisted ? "MONGODB PERSISTED" : "SESSION MEMORY"}
                  </span>
                </div>
                <h3 className="mt-2.5 text-sm font-semibold text-zinc-100">
                  {activeTask.goal}
                </h3>
                <p className="mt-1 font-mono text-[11px] text-zinc-500">
                  Task ID: {activeTask.task_id} · Node: {activeTask.current_node} · Retries: {activeTask.retry_count}/{activeTask.max_retries}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {activeTask.status === "awaiting_approval" && (
                  <button
                    type="button"
                    onClick={onNavigateApprovals}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    <span>Review in Approval Center</span>
                  </button>
                )}
                {canCancel && (
                  <button
                    type="button"
                    disabled={isCancelling}
                    onClick={() => void onCancelTask(activeTask.task_id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                  >
                    <Square className="h-3.5 w-3.5" />
                    <span>Cancel</span>
                  </button>
                )}
              </div>
            </div>

            {activeTask.plan?.summary && (
              <div className="mt-4 rounded-lg border border-[#222a33] bg-[#0e1217] p-3 text-xs text-zinc-300">
                <span className="font-mono text-[10px] font-semibold text-emerald-400 uppercase">
                  Execution Summary:{" "}
                </span>
                {activeTask.plan.summary}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {activeTask.investigation && (
              <div className="rounded-xl border border-[#1f262e] bg-[#13181f] p-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200">
                    <Truck className="h-4 w-4 text-emerald-400" />
                    Investigation & Shipment
                  </span>
                  <span className="font-mono text-[10px] text-zinc-500">
                    {activeTask.investigation.order_id || "No Order ID"}
                  </span>
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-zinc-300">
                  {activeTask.investigation.summary}
                </p>
                {activeTask.investigation.shipment_events.length > 0 && (
                  <div className="mt-3 space-y-1.5">
                    {activeTask.investigation.shipment_events.map((ev, idx) => (
                      <div
                        key={`${ev.timestamp}-${idx}`}
                        className="rounded border border-[#222a33] bg-[#0e1217] px-2.5 py-1.5 text-[11px]"
                      >
                        <div className="flex items-center justify-between font-mono text-[10px] text-zinc-400">
                          <span>{ev.location}</span>
                          <span className="text-amber-300">
                            {ev.status.toUpperCase()} ({ev.source})
                          </span>
                        </div>
                        <p className="mt-0.5 text-zinc-300">{ev.details}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTask.inventory && (
              <div className="rounded-xl border border-[#1f262e] bg-[#13181f] p-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200">
                    <Package className="h-4 w-4 text-emerald-400" />
                    MongoDB Inventory Check
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-300">
                    <Database className="h-3 w-3" />
                    {activeTask.inventory.sku || "No SKU"}
                  </span>
                </div>
                <div className="mt-2.5 flex items-center gap-4 font-mono text-xs">
                  <span
                    className={
                      activeTask.inventory.in_stock
                        ? "text-emerald-400"
                        : "text-rose-400"
                    }
                  >
                    {activeTask.inventory.in_stock ? "IN STOCK" : "OUT OF STOCK"}
                  </span>
                  <span className="text-zinc-400 tabular-nums">
                    Available Qty: {activeTask.inventory.available_qty}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-zinc-300">
                  {activeTask.inventory.summary}
                </p>
              </div>
            )}
          </div>

          {activeTask.inventory_report && (
            <div className="rounded-xl border border-[#1f262e] bg-[#13181f] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-100">
                  <Package className="h-4 w-4 text-emerald-400" />
                  Inventory Intelligence Report
                </span>
                <span className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-300">
                  {activeTask.inventory_report.requires_human_approval
                    ? "REQUIRES HUMAN APPROVAL FOR REORDERS"
                    : "READ-ONLY SUGGESTIONS · NO PO CREATED"}
                </span>
              </div>

              <p className="text-xs text-zinc-300">
                {activeTask.inventory_report.summary}
              </p>

              {activeTask.inventory_report.reorder_formula && (
                <div className="rounded-lg border border-[#222a33] bg-[#0e1217] px-3 py-2 font-mono text-[11px] text-zinc-400">
                  <span className="text-emerald-400">Reorder Formula: </span>
                  {activeTask.inventory_report.reorder_formula}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 font-mono text-xs">
                <div className="rounded-lg border border-[#222a33] bg-[#0e1217] p-3">
                  <div className="text-[10px] text-zinc-500">TOTAL SKUS</div>
                  <div className="mt-1 text-lg font-semibold text-zinc-100 tabular-nums">
                    {activeTask.inventory_report.total_skus_analyzed}
                  </div>
                </div>
                <div className="rounded-lg border border-rose-500/25 bg-[#0e1217] p-3">
                  <div className="text-[10px] text-rose-400">ZERO STOCK</div>
                  <div className="mt-1 text-lg font-semibold text-rose-300 tabular-nums">
                    {activeTask.inventory_report.zero_stock_count}
                  </div>
                </div>
                <div className="rounded-lg border border-amber-500/25 bg-[#0e1217] p-3">
                  <div className="text-[10px] text-amber-400">LOW STOCK (&gt;0)</div>
                  <div className="mt-1 text-lg font-semibold text-amber-300 tabular-nums">
                    {activeTask.inventory_report.low_stock_only_count ?? 0}
                  </div>
                </div>
                <div className="rounded-lg border border-orange-500/25 bg-[#0e1217] p-3">
                  <div className="text-[10px] text-orange-400">TOTAL BELOW THRESHOLD</div>
                  <div className="mt-1 text-lg font-semibold text-orange-300 tabular-nums">
                    {activeTask.inventory_report.below_threshold_count}
                  </div>
                </div>
                <div className="rounded-lg border border-emerald-500/25 bg-[#0e1217] p-3">
                  <div className="text-[10px] text-emerald-400">SUFFICIENT</div>
                  <div className="mt-1 text-lg font-semibold text-emerald-300 tabular-nums">
                    {activeTask.inventory_report.sufficient_stock_count}
                  </div>
                </div>
              </div>

              {activeTask.inventory_report.items.length > 0 && (
                <div className="space-y-2">
                  <div className="font-mono text-[10px] text-zinc-400 uppercase">
                    SKU Risk & Reorder Calculations
                  </div>
                  {activeTask.inventory_report.items.map((item) => (
                    <div
                      key={`${item.sku}-${item.warehouse}`}
                      className="rounded-lg border border-[#222a33] bg-[#0e1217] p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-zinc-100">
                          {item.sku} {item.name ? `· ${item.name}` : ""} ({item.warehouse})
                        </span>
                        <div className="flex items-center gap-2">
                          <StatusBadge status={item.stock_status} />
                          <RiskBadge risk={item.risk_level} />
                        </div>
                      </div>
                      <p className="mt-1.5 font-mono text-[11px] text-zinc-400">
                        {item.calculation_explanation}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {activeTask.inventory_report.warehouse_comparison.length > 0 && (
                <div className="space-y-2">
                  <div className="font-mono text-[10px] text-zinc-400 uppercase">
                    Warehouse Comparison
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {activeTask.inventory_report.warehouse_comparison.map((wh) => (
                      <div
                        key={wh.warehouse}
                        className="rounded-lg border border-[#222a33] bg-[#0e1217] p-3 font-mono text-[11px]"
                      >
                        <div className="font-semibold text-emerald-300">
                          {wh.warehouse}
                        </div>
                        <div className="mt-1 text-zinc-400">
                          SKUs: {wh.total_skus} · Avail: {wh.total_available_qty} · Reserved: {wh.total_reserved_qty}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeTask.inventory_report.recommendations.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-mono text-[10px] text-emerald-400 uppercase">
                    Recommendations (Pending Human Approval)
                  </div>
                  <ul className="list-disc space-y-1 pl-4 text-xs text-zinc-300">
                    {activeTask.inventory_report.recommendations.map((rec, i) => (
                      <li key={i}>{rec}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {activeTask.resolution && (
            <div className="rounded-xl border border-[#1f262e] bg-[#13181f] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  Resolution & Safety Verdict
                </span>
                {activeTask.resolution.email_draft && (
                  <span className="inline-flex items-center gap-1.5 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-300">
                    <Mail className="h-3 w-3" />
                    DRAFT ONLY · SENT: {String(activeTask.resolution.email_draft.sent).toUpperCase()}
                  </span>
                )}
              </div>
              <p className="mt-2.5 text-xs font-medium text-zinc-100">
                {activeTask.resolution.recommended_action}
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                {activeTask.resolution.rationale}
              </p>
              {activeTask.review && (
                <div className="mt-3 rounded-lg border border-[#222a33] bg-[#0e1217] p-3 text-xs text-zinc-300">
                  <span className="font-mono text-[10px] text-emerald-400 uppercase">
                    Reviewer Verdict:{" "}
                  </span>
                  {activeTask.review.feedback || "Verified against tool evidence."}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
