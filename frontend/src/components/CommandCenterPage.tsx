import { useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Cpu,
  Database,
  Layers,
  Lock,
  Mail,
  Package,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  TerminalSquare,
} from "lucide-react";
import type {
  AgentEventLog,
  ApiHealthResponse,
  DatabaseHealthResponse,
  TaskDocument,
} from "../types/aura";
import { RiskBadge, StatusBadge } from "./StatusBadge";

interface CommandCenterPageProps {
  activeTask: TaskDocument | null;
  tasks: TaskDocument[];
  events: AgentEventLog[];
  apiHealth: ApiHealthResponse | null;
  dbHealth: DatabaseHealthResponse | null;
  isSubmitting: boolean;
  isCancelling: boolean;
  error: string | null;
  onCreateTask: (goal: string, orderId?: string, sku?: string) => Promise<void>;
  onCancelTask: (taskId: string) => Promise<void>;
  onSelectTask: (taskId: string) => void;
  onNavigateApprovals: () => void;
  onNavigateActivity: () => void;
  onNavigateHistory: () => void;
  onNavigateInventory: () => void;
}

const DEMO_GOAL =
  "Investigate delayed order #1042, identify the reason, check replacement stock, and prepare a customer response.";
const DEMO_INVENTORY_READONLY =
  "Identify products below reorder threshold or with zero available stock, compare stock across warehouses, and recommend reorder quantities. Do not modify inventory or place purchase orders.";

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good Morning, Operator";
  if (hour < 17) return "Good Afternoon, Operator";
  return "Good Evening, Operator";
}

function normalizeAgentBucket(agentName: string): string {
  const lower = agentName.toLowerCase();
  if (lower.includes("planner")) return "Planner";
  if (lower.includes("investigat")) return "Invest";
  if (lower.includes("analysis")) return "Analysis";
  if (lower.includes("inventory")) return "Inventory";
  if (lower.includes("resolution")) return "Resolve";
  if (lower.includes("review")) return "Review";
  return "System";
}

export function CommandCenterPage({
  activeTask,
  tasks,
  events,
  apiHealth,
  dbHealth,
  isSubmitting,
  isCancelling,
  error,
  onCreateTask,
  onCancelTask,
  onSelectTask,
  onNavigateApprovals,
  onNavigateActivity,
  onNavigateHistory,
  onNavigateInventory,
}: CommandCenterPageProps) {
  const [goal, setGoal] = useState("");
  const [orderId, setOrderId] = useState("");
  const [sku, setSku] = useState("");
  const [hoveredTaskIndex, setHoveredTaskIndex] = useState<number | null>(null);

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

  const totalTasks = tasks.length;
  const completedCount = tasks.filter(
    (t) => t.status === "completed" || t.status === "approved"
  ).length;
  const awaitingCount = tasks.filter(
    (t) => t.status === "awaiting_approval"
  ).length;
  const runningCount = tasks.filter(
    (t) => t.status === "running" || t.status === "pending"
  ).length;
  const failedCount = tasks.filter(
    (t) => t.status === "failed" || t.status === "rejected"
  ).length;

  const completionPct =
    totalTasks > 0 ? Math.round((completedCount / totalTasks) * 100) : 0;

  const latestInventoryReport =
    activeTask?.inventory_report ||
    tasks.find((t) => t.inventory_report !== null)?.inventory_report ||
    null;

  const geminiConfigured = apiHealth?.integrations.gemini_configured ?? false;
  const brevoConfigured = apiHealth?.integrations.brevo_configured ?? false;
  const apiOnline = apiHealth?.status === "ok";
  const dbConnected = Boolean(dbHealth?.connected);

  // Recent tasks ordered oldest -> newest for the left timeline chart (max 10)
  const timelineTasks = useMemo(() => {
    return tasks.slice(0, 10).reverse();
  }, [tasks]);

  const timelinePoints = useMemo(() => {
    if (timelineTasks.length === 0) return [];
    const width = 320;
    const height = 110;
    const padX = 14;
    const padY = 14;
    const stepX =
      timelineTasks.length > 1
        ? (width - padX * 2) / (timelineTasks.length - 1)
        : 0;

    return timelineTasks.map((t, idx) => {
      const score =
        t.status === "completed" || t.status === "approved"
          ? 92
          : t.status === "awaiting_approval"
            ? 68
            : t.status === "running"
              ? 52
              : t.status === "pending"
                ? 35
                : 22;
      const x =
        timelineTasks.length === 1 ? width / 2 : padX + idx * stepX;
      const y = height - padY - ((score / 100) * (height - padY * 2));
      return { x, y, task: t, score };
    });
  }, [timelineTasks]);

  const linePath = useMemo(() => {
    if (timelinePoints.length === 0) return "";
    return timelinePoints
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");
  }, [timelinePoints]);

  const areaPath = useMemo(() => {
    if (timelinePoints.length === 0) return "";
    const first = timelinePoints[0];
    const last = timelinePoints[timelinePoints.length - 1];
    return `${linePath} L ${last.x.toFixed(1)} 110 L ${first.x.toFixed(1)} 110 Z`;
  }, [linePath, timelinePoints]);

  const activePoint =
    hoveredTaskIndex !== null && timelinePoints[hoveredTaskIndex]
      ? timelinePoints[hoveredTaskIndex]
      : timelinePoints[timelinePoints.length - 1] ?? null;

  // Agent stage bar counts from real persisted events of activeTask
  const stageBars = useMemo(() => {
    const buckets = [
      "Planner",
      "Invest",
      "Inventory",
      "Analysis",
      "Resolve",
      "Review",
    ];
    const counts: Record<string, number> = {
      Planner: 0,
      Invest: 0,
      Inventory: 0,
      Analysis: 0,
      Resolve: 0,
      Review: 0,
    };
    for (const evt of events) {
      const bucket = normalizeAgentBucket(evt.actor_name);
      if (bucket in counts) counts[bucket] += 1;
    }
    const maxCount = Math.max(1, ...Object.values(counts));
    return buckets.map((label) => ({
      label,
      count: counts[label],
      segments:
        counts[label] === 0
          ? 1
          : Math.max(2, Math.round((counts[label] / maxCount) * 8)),
    }));
  }, [events]);

  // Breakdown segments for right donut
  const breakdown = useMemo(() => {
    const safeTotal = Math.max(1, totalTasks);
    const items = [
      {
        label: "Completed",
        count: completedCount,
        pct: Math.round((completedCount / safeTotal) * 100),
        color: "#10B981",
      },
      {
        label: "Awaiting Approval",
        count: awaitingCount,
        pct: Math.round((awaitingCount / safeTotal) * 100),
        color: "#F59E0B",
      },
      {
        label: "Running / Pending",
        count: runningCount,
        pct: Math.round((runningCount / safeTotal) * 100),
        color: "#38BDF8",
      },
      {
        label: "Failed / Rejected",
        count: failedCount,
        pct: Math.round((failedCount / safeTotal) * 100),
        color: "#EF4444",
      },
    ];
    return items;
  }, [awaitingCount, completedCount, failedCount, runningCount, totalTasks]);

  // Semicircular dial math (radius 92, circumference half = pi * 92 = 289)
  const dialRadius = 92;
  const dialArcLen = Math.PI * dialRadius;
  const dialDashOffset = dialArcLen * (1 - completionPct / 100);

  // Detect live restriction keywords in current draft goal
  const draftLower = goal.toLowerCase();
  const detectedRestrictions = [
    draftLower.includes("purchase order") && draftLower.includes("do not")
      ? "no_purchase_orders"
      : null,
    draftLower.includes("inventory") &&
    (draftLower.includes("do not modify") || draftLower.includes("read-only"))
      ? "no_inventory_modification"
      : null,
    draftLower.includes("email") && draftLower.includes("do not")
      ? "no_emails"
      : null,
  ].filter(Boolean) as string[];

  return (
    <div className="animate-aura-enter space-y-5">
      {/* HERO HEADER + SEMICIRCULAR PRECISION TELEMETRY DIAL */}
      <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-b from-[#0E1512] via-[#0A0F0D] to-[#080C0A] p-5 shadow-[0_24px_80px_rgba(0,0,0,0.6)] sm:p-6">
        {/* Subtle top radial ambient glow */}
        <div className="pointer-events-none absolute left-1/2 top-0 h-44 w-[520px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(16,185,129,0.14),transparent_70%)] blur-2xl" />

        {/* Top Row: Greeting | Center Dial | Right Runtime Pill */}
        <div className="relative z-10 grid items-center gap-6 lg:grid-cols-12">
          {/* Greeting */}
          <div className="lg:col-span-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-[#94A3B8]">
              <span
                className={`h-2 w-2 rounded-full ${
                  apiOnline
                    ? "bg-[#10B981] shadow-[0_0_8px_#10B981]"
                    : "bg-[#F59E0B]"
                }`}
              />
              <span>LangGraph Operations Command</span>
            </div>
            <h1 className="mt-3 font-headline text-2xl font-semibold tracking-tight text-white sm:text-[28px]">
              {getGreeting()}
            </h1>
            <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-[#94A3B8]">
              Real-time orchestration, policy-safe inventory audits, and gated
              approvals backed by MongoDB Atlas.
            </p>
          </div>

          {/* Center Semicircular Precision Arc Dial */}
          <div className="flex flex-col items-center justify-center lg:col-span-4">
            <div className="relative flex h-[142px] w-[240px] items-end justify-center">
              <svg
                viewBox="0 0 220 124"
                className="h-full w-full overflow-visible"
                aria-label="Task Completion Gauge"
              >
                <defs>
                  <linearGradient
                    id="auraDialGrad"
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="0%"
                  >
                    <stop offset="0%" stopColor="#10B981" />
                    <stop offset="65%" stopColor="#6EE7B7" />
                    <stop offset="100%" stopColor="#38BDF8" />
                  </linearGradient>
                </defs>

                {/* Outer subtle track */}
                <path
                  d="M 18 110 A 92 92 0 0 1 202 110"
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="8"
                  strokeLinecap="round"
                />

                {/* Tick marks along the arc */}
                {Array.from({ length: 19 }).map((_, idx) => {
                  const angle = Math.PI + (idx / 18) * Math.PI;
                  const r1 = 76;
                  const r2 = idx % 3 === 0 ? 83 : 80;
                  const x1 = 110 + r1 * Math.cos(angle);
                  const y1 = 110 + r1 * Math.sin(angle);
                  const x2 = 110 + r2 * Math.cos(angle);
                  const y2 = 110 + r2 * Math.sin(angle);
                  return (
                    <line
                      key={idx}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={
                        idx % 6 === 0
                          ? "rgba(110,231,183,0.75)"
                          : "rgba(148,163,184,0.3)"
                      }
                      strokeWidth={idx % 6 === 0 ? "1.6" : "1"}
                    />
                  );
                })}

                {/* Progress arc */}
                <path
                  d="M 18 110 A 92 92 0 0 1 202 110"
                  fill="none"
                  stroke="url(#auraDialGrad)"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={dialArcLen}
                  strokeDashoffset={dialDashOffset}
                  style={{ transition: "stroke-dashoffset 500ms ease-out" }}
                />
              </svg>

              {/* Center Dial Text */}
              <div className="pointer-events-none absolute bottom-2 text-center">
                <div className="text-[10px] font-medium uppercase tracking-[0.14em] text-[#94A3B8]">
                  Resolution Rate
                </div>
                <div className="mt-0.5 font-headline text-3xl font-semibold tracking-tight text-white">
                  {completionPct}%
                </div>
                <div className="font-mono text-[11px] text-[#6EE7B7]">
                  {completedCount} / {totalTasks} tasks resolved
                </div>
              </div>
            </div>
          </div>

          {/* Right 3-Cell Compact Telemetry Card */}
          <div className="lg:col-span-4 lg:flex lg:justify-end">
            <div className="grid w-full max-w-sm grid-cols-3 divide-x divide-white/[0.08] rounded-xl border border-white/[0.08] bg-[#101715]/90 p-3">
              <div className="pr-3">
                <div className="text-[10px] uppercase tracking-wider text-[#64748B]">
                  Active Task
                </div>
                <div className="mt-1 truncate font-mono text-[12px] font-semibold text-white">
                  {activeTask ? activeTask.task_id : "None"}
                </div>
              </div>
              <div className="px-3">
                <div className="text-[10px] uppercase tracking-wider text-[#64748B]">
                  API Runtime
                </div>
                <div className="mt-1 flex items-center gap-1.5 font-mono text-[12px] font-medium text-[#6EE7B7]">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      apiOnline ? "bg-[#10B981]" : "bg-[#F59E0B]"
                    }`}
                  />
                  <span>{apiOnline ? "Active" : "Standby"}</span>
                </div>
              </div>
              <div className="pl-3">
                <div className="text-[10px] uppercase tracking-wider text-[#64748B]">
                  Database
                </div>
                <div className="mt-1 flex items-center gap-1.5 font-mono text-[12px] font-medium text-[#7DD3FC]">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      dbConnected ? "bg-[#38BDF8]" : "bg-[#F59E0B]"
                    }`}
                  />
                  <span>{dbConnected ? "Atlas" : "Check"}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 4 Flanking KPI Cards */}
        <div className="relative z-10 mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-white/[0.08] bg-[#101715]/85 p-4 transition-colors hover:border-white/[0.16]">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-[#94A3B8]">
                Total Tasks
              </span>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-[#151E1B] text-[#6EE7B7]">
                <Layers className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-2.5 flex items-baseline gap-2.5">
              <span className="font-headline text-2xl font-semibold text-white">
                {totalTasks}
              </span>
              <span className="font-mono text-[11px] text-[#10B981]">
                {geminiConfigured ? "Gemini Ready" : "Deterministic"}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#101715]/85 p-4 transition-colors hover:border-white/[0.16]">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-[#94A3B8]">
                Completed Runs
              </span>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-[#151E1B] text-[#10B981]">
                <CheckCircle2 className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-2.5 flex items-baseline gap-2.5">
              <span className="font-headline text-2xl font-semibold text-white">
                {completedCount}
              </span>
              <span className="font-mono text-[11px] text-[#94A3B8]">
                {completionPct}% resolution
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onNavigateApprovals}
            className="rounded-xl border border-white/[0.08] bg-[#101715]/85 p-4 text-left transition-colors hover:border-[#F59E0B]/40"
          >
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-[#94A3B8]">
                Awaiting Approval
              </span>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-[#151E1B] text-[#FCD34D]">
                <Mail className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-2.5 flex items-baseline gap-2.5">
              <span className="font-headline text-2xl font-semibold text-white">
                {awaitingCount}
              </span>
              <span className="font-mono text-[11px] text-[#FCD34D]">
                {brevoConfigured ? "Brevo Gate" : "Human Gate"}
              </span>
            </div>
          </button>

          <div className="rounded-xl border border-white/[0.08] bg-[#101715]/85 p-4 transition-colors hover:border-white/[0.16]">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-[#94A3B8]">
                Active / Attention
              </span>
              <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-[#151E1B] text-[#7DD3FC]">
                <Activity className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-2.5 flex items-baseline gap-2.5">
              <span className="font-headline text-2xl font-semibold text-white">
                {runningCount}
              </span>
              <span className="font-mono text-[11px] text-[#94A3B8]">
                running • {failedCount} failed
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* COMMAND DISPATCH BAR */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <TerminalSquare className="h-4 w-4 text-[#10B981]" />
              <h2 className="font-headline text-[15px] font-semibold text-white">
                Dispatch Multi-Agent Goal
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setGoal(DEMO_GOAL);
                  setOrderId("1042");
                  setSku("SKU-104");
                }}
                className="rounded-lg border border-white/[0.08] bg-[#121917] px-3 py-1.5 text-[11px] font-medium text-[#CBD5E1] transition-colors hover:border-[#10B981]/40 hover:text-white"
              >
                Preset: Delayed Order #1042
              </button>
              <button
                type="button"
                onClick={() => {
                  setGoal(DEMO_INVENTORY_READONLY);
                  setOrderId("");
                  setSku("");
                }}
                className="rounded-lg border border-white/[0.08] bg-[#121917] px-3 py-1.5 text-[11px] font-medium text-[#CBD5E1] transition-colors hover:border-[#10B981]/40 hover:text-white"
              >
                Preset: Read-Only Inventory Scan
              </button>
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <textarea
                rows={2}
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Describe an operational goal (e.g., Investigate delayed order #1042, or scan inventory without placing purchase orders)..."
                className="w-full rounded-xl border border-white/[0.1] bg-[#070A09] px-3.5 py-2.5 text-[13px] text-white placeholder-[#64748B] focus:border-[#10B981] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 lg:col-span-4">
              <div>
                <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#64748B]">
                  Order ID (Opt)
                </label>
                <input
                  type="text"
                  value={orderId}
                  onChange={(e) => setOrderId(e.target.value)}
                  placeholder="1042"
                  className="w-full rounded-xl border border-white/[0.1] bg-[#070A09] px-3 py-2 font-mono text-[12px] text-white placeholder-[#475569] focus:border-[#10B981] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#64748B]">
                  SKU (Opt)
                </label>
                <input
                  type="text"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="SKU-104"
                  className="w-full rounded-xl border border-white/[0.1] bg-[#070A09] px-3 py-2 font-mono text-[12px] text-white placeholder-[#475569] focus:border-[#10B981] focus:outline-none"
                />
              </div>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-[#EF4444]/40 bg-[#3D1215] px-3 py-2 text-[12px] text-[#FCA5A5]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {detectedRestrictions.length > 0 ? (
                detectedRestrictions.map((flag) => (
                  <span
                    key={flag}
                    className="inline-flex items-center gap-1 rounded-full border border-[#10B981]/35 bg-[#063B2A]/70 px-2.5 py-0.5 font-mono text-[10px] text-[#6EE7B7]"
                  >
                    <Lock className="h-3 w-3" />
                    {flag}
                  </span>
                ))
              ) : (
                <span className="text-[11px] text-[#64748B]">
                  Explicit constraints in your prompt are persisted and audited by the Reviewer agent.
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              {canCancel && activeTask && (
                <button
                  type="button"
                  disabled={isCancelling}
                  onClick={() => void onCancelTask(activeTask.task_id)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#EF4444]/40 bg-[#3D1215]/70 px-3.5 py-2 text-[12px] font-semibold text-[#FCA5A5] transition-colors hover:bg-[#3D1215] disabled:opacity-50"
                >
                  <Square className="h-3.5 w-3.5" />
                  <span>{isCancelling ? "Cancelling..." : "Cancel Active"}</span>
                </button>
              )}

              <button
                type="submit"
                disabled={isSubmitting || goal.trim().length < 3}
                className="inline-flex items-center gap-2 rounded-xl bg-[#86EFAC] px-4 py-2 text-[13px] font-semibold text-[#032215] transition-all hover:bg-[#A7F3D0] disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                <span>{isSubmitting ? "Dispatching..." : "Dispatch Goal"}</span>
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* MIDDLE 3-COLUMN ANALYTICS BENTO ROW */}
      <section className="grid gap-4 lg:grid-cols-3">
        {/* Card 1: Execution Trajectory */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-headline text-[14px] font-semibold text-white">
                Task Execution Trajectory
              </h3>
              <p className="mt-0.5 text-[11px] text-[#64748B]">
                Recent persisted runs ({timelineTasks.length})
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateHistory}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-[#121917] text-[#94A3B8] hover:text-white"
              title="Open Task History"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {timelinePoints.length === 0 ? (
            <div className="mt-6 flex h-[130px] items-center justify-center rounded-xl border border-dashed border-white/[0.08] text-[12px] text-[#64748B]">
              Dispatch a task to view execution trajectory.
            </div>
          ) : (
            <div className="mt-4">
              <div className="flex items-baseline justify-between">
                <span className="font-headline text-2xl font-semibold text-white">
                  {activePoint ? activePoint.task.task_id : "—"}
                </span>
                {activePoint && (
                  <StatusBadge status={activePoint.task.status} />
                )}
              </div>

              <svg
                viewBox="0 0 320 110"
                className="mt-3 h-[120px] w-full overflow-visible"
              >
                <defs>
                  <linearGradient
                    id="auraAreaFill"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="0%" stopColor="#10B981" stopOpacity="0.32" />
                    <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                  </linearGradient>
                </defs>

                {[28, 56, 84].map((y) => (
                  <line
                    key={y}
                    x1="0"
                    y1={y}
                    x2="320"
                    y2={y}
                    stroke="rgba(255,255,255,0.05)"
                    strokeDasharray="3 3"
                  />
                ))}

                <path d={areaPath} fill="url(#auraAreaFill)" />
                <path
                  d={linePath}
                  fill="none"
                  stroke="#6EE7B7"
                  strokeWidth="2"
                  strokeLinecap="round"
                />

                {timelinePoints.map((pt, idx) => {
                  const isCurrent =
                    activePoint?.task.task_id === pt.task.task_id;
                  return (
                    <g
                      key={pt.task.task_id}
                      onMouseEnter={() => setHoveredTaskIndex(idx)}
                      onClick={() => onSelectTask(pt.task.task_id)}
                      className="cursor-pointer"
                    >
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isCurrent ? 5 : 3.2}
                        fill={isCurrent ? "#86EFAC" : "#10B981"}
                        stroke="#0B100E"
                        strokeWidth="1.5"
                      />
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </div>

        {/* Card 2: Agent Stage Pulse Matrix */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-headline text-[14px] font-semibold text-white">
                Agent Stage Activity
              </h3>
              <p className="mt-0.5 text-[11px] text-[#64748B]">
                {activeTask
                  ? `${events.length} trace events on ${activeTask.task_id}`
                  : "Select a task to view agent stage events"}
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateActivity}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-[#121917] text-[#94A3B8] hover:text-white"
              title="Open Live Execution Graph"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-6 grid h-[132px] grid-cols-6 items-end gap-2.5">
            {stageBars.map((bar) => (
              <div
                key={bar.label}
                className="flex h-full flex-col items-center justify-end gap-2"
                title={`${bar.label}: ${bar.count} events`}
              >
                <div className="flex w-full flex-col-reverse gap-1">
                  {Array.from({ length: 8 }).map((_, segIdx) => {
                    const active = segIdx < bar.segments && bar.count > 0;
                    return (
                      <div
                        key={segIdx}
                        className={`h-2 w-full rounded-[2px] transition-colors ${
                          active
                            ? segIdx >= 5
                              ? "bg-[#86EFAC] shadow-[0_0_8px_rgba(134,239,172,0.45)]"
                              : "bg-[#10B981]/80"
                            : "bg-white/[0.05]"
                        }`}
                      />
                    );
                  })}
                </div>
                <span className="font-mono text-[9px] uppercase tracking-wider text-[#64748B]">
                  {bar.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Card 3: Outcome Breakdown Donut */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-headline text-[14px] font-semibold text-white">
                Outcome Overview
              </h3>
              <p className="mt-0.5 text-[11px] text-[#64748B]">
                Persisted task distribution
              </p>
            </div>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-[#121917] text-[#6EE7B7]">
              <Database className="h-3.5 w-3.5" />
            </span>
          </div>

          <div className="mt-5 flex items-center gap-5">
            {/* Donut SVG */}
            <div className="relative h-28 w-28 shrink-0">
              <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="none"
                  stroke="rgba(255,255,255,0.06)"
                  strokeWidth="12"
                />
                {(() => {
                  const circ = 2 * Math.PI * 38;
                  let offset = 0;
                  return breakdown.map((item) => {
                    if (item.count === 0 || totalTasks === 0) return null;
                    const len = (item.count / totalTasks) * circ;
                    const el = (
                      <circle
                        key={item.label}
                        cx="50"
                        cy="50"
                        r="38"
                        fill="none"
                        stroke={item.color}
                        strokeWidth="12"
                        strokeDasharray={`${len} ${circ - len}`}
                        strokeDashoffset={-offset}
                      />
                    );
                    offset += len;
                    return el;
                  });
                })()}
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-headline text-lg font-semibold text-white">
                  {totalTasks}
                </span>
                <span className="font-mono text-[9px] uppercase text-[#64748B]">
                  tasks
                </span>
              </div>
            </div>

            {/* Legend */}
            <div className="min-w-0 flex-1 space-y-2">
              {breakdown.map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between text-[12px]"
                >
                  <span className="flex items-center gap-2 truncate text-[#CBD5E1]">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="font-mono text-[11px] text-[#94A3B8]">
                    {item.pct}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* BOTTOM 2-COLUMN BENTO ROW: RECENT TASKS LEDGER + ACTIVE TASK SPOTLIGHT */}
      <section className="grid gap-4 lg:grid-cols-12">
        {/* Left: Recent Tasks Ledger */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5 lg:col-span-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-headline text-[14px] font-semibold text-white">
                Recent Operations Ledger
              </h3>
              <p className="mt-0.5 text-[11px] text-[#64748B]">
                Click any task to inspect its multi-agent state
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateHistory}
              className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#121917] px-2.5 py-1 text-[11px] font-medium text-[#CBD5E1] hover:text-white"
            >
              <span>View All</span>
              <ArrowUpRight className="h-3 w-3" />
            </button>
          </div>

          <div className="mt-4 overflow-x-auto">
            {tasks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/[0.08] py-10 text-center text-[12px] text-[#64748B]">
                No persisted tasks yet. Dispatch a goal above to begin.
              </div>
            ) : (
              <table className="w-full text-left text-[12px]">
                <thead>
                  <tr className="border-b border-white/[0.06] text-[10px] uppercase tracking-wider text-[#64748B]">
                    <th className="pb-2.5 font-medium">Task</th>
                    <th className="pb-2.5 font-medium">Goal</th>
                    <th className="pb-2.5 font-medium">Risk</th>
                    <th className="pb-2.5 text-right font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {tasks.slice(0, 5).map((task) => {
                    const selected = activeTask?.task_id === task.task_id;
                    return (
                      <tr
                        key={task.task_id}
                        onClick={() => onSelectTask(task.task_id)}
                        className={`cursor-pointer transition-colors ${
                          selected
                            ? "bg-[#10B981]/[0.08]"
                            : "hover:bg-white/[0.03]"
                        }`}
                      >
                        <td className="py-3 pr-3 font-mono text-[11px] font-semibold text-[#6EE7B7]">
                          {task.task_id}
                        </td>
                        <td className="max-w-[200px] truncate py-3 pr-3 text-[#E2E8F0]">
                          {task.goal}
                        </td>
                        <td className="py-3 pr-3">
                          <RiskBadge
                            risk={
                              task.review?.risk_level ??
                              task.plan?.steps[0]?.risk_level ??
                              "low"
                            }
                          />
                        </td>
                        <td className="py-3 text-right">
                          <StatusBadge status={task.status} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Right: Active Task Spotlight (3 Elevated Sub-Cards) */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5 lg:col-span-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-headline text-[14px] font-semibold text-white">
                Active Task Spotlight
              </h3>
              <p className="mt-0.5 text-[11px] text-[#64748B]">
                {activeTask
                  ? `${activeTask.task_id} • ${activeTask.current_node || "Completed"}`
                  : "No task selected"}
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateActivity}
              className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#121917] px-2.5 py-1 text-[11px] font-medium text-[#6EE7B7] hover:border-[#10B981]/40"
            >
              <span>Inspect Trace</span>
              <ArrowUpRight className="h-3 w-3" />
            </button>
          </div>

          {!activeTask ? (
            <div className="mt-4 rounded-xl border border-dashed border-white/[0.08] py-10 text-center text-[12px] text-[#64748B]">
              Select or dispatch a task to inspect its Planner, Resolution, and
              Reviewer outputs.
            </div>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {/* Sub-Card 1: Planner & Policy */}
              <div className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#111815] p-3.5">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-white">
                      <Cpu className="h-3.5 w-3.5 text-[#10B981]" />
                      Planner
                    </span>
                    <RiskBadge
                      risk={
                        activeTask.review?.risk_level ??
                        activeTask.plan?.steps[0]?.risk_level ??
                        "low"
                      }
                    />
                  </div>
                  <p className="mt-2.5 line-clamp-3 text-[11px] leading-relaxed text-[#94A3B8]">
                    {activeTask.plan?.summary ||
                      "Awaiting planner classification."}
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5 font-mono text-[10px] text-[#6EE7B7]">
                  <span>{activeTask.plan?.steps.length ?? 0} steps</span>
                  <span>
                    {activeTask.requires_human_approval
                      ? "APPROVAL GATE"
                      : "READ-ONLY / AUTO"}
                  </span>
                </div>
              </div>

              {/* Sub-Card 2: Resolution / Inventory */}
              <div className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#111815] p-3.5">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-white">
                      {latestInventoryReport ? (
                        <Package className="h-3.5 w-3.5 text-[#38BDF8]" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5 text-[#38BDF8]" />
                      )}
                      {latestInventoryReport ? "Inventory" : "Resolution"}
                    </span>
                    <button
                      type="button"
                      onClick={onNavigateInventory}
                      className="font-mono text-[10px] text-[#7DD3FC] hover:underline"
                    >
                      Open
                    </button>
                  </div>
                  <p className="mt-2.5 line-clamp-3 text-[11px] leading-relaxed text-[#94A3B8]">
                    {activeTask.resolution?.recommended_action ||
                      latestInventoryReport?.summary ||
                      "No resolution summary generated yet."}
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5 font-mono text-[10px] text-[#94A3B8]">
                  <span>
                    {latestInventoryReport
                      ? `${latestInventoryReport.zero_stock_count} zero-stock`
                      : "Draft"}
                  </span>
                  <span>
                    {activeTask.resolution?.requires_external_action
                      ? "EXT ACTION"
                      : "NO EXT ACTION"}
                  </span>
                </div>
              </div>

              {/* Sub-Card 3: Reviewer & Gate */}
              <div className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#111815] p-3.5">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-white">
                      {activeTask.review?.approved === false ? (
                        <ShieldAlert className="h-3.5 w-3.5 text-[#EF4444]" />
                      ) : (
                        <ShieldCheck className="h-3.5 w-3.5 text-[#10B981]" />
                      )}
                      Reviewer
                    </span>
                    <span className="font-mono text-[10px] text-[#6EE7B7]">
                      {activeTask.review?.approved
                        ? "APPROVED"
                        : activeTask.review
                          ? "REJECTED"
                          : "PENDING"}
                    </span>
                  </div>
                  <p className="mt-2.5 line-clamp-3 text-[11px] leading-relaxed text-[#94A3B8]">
                    {activeTask.review?.feedback ||
                      "Waiting for policy & compliance audit."}
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5">
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#94A3B8]">
                    <Clock3 className="h-3 w-3" />
                    {activeTask.approval_status}
                  </span>
                  <button
                    type="button"
                    onClick={onNavigateApprovals}
                    className="font-mono text-[10px] font-semibold text-[#86EFAC] hover:underline"
                  >
                    Approvals
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
