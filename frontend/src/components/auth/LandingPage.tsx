import { useState } from "react";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Bot,
  CheckCircle2,
  ChevronRight,
  Cpu,
  Database,
  FileCheck2,
  GitBranch,
  Lock,
  Mail,
  Package,
  Radio,
  Search,
  ShieldCheck,
  Sparkles,
  TerminalSquare,
  UserCheck,
} from "lucide-react";
import type { ApiHealthResponse } from "../../types/aura";

interface LandingPageProps {
  apiHealth: ApiHealthResponse | null;
  isLoading: boolean;
  error: string | null;
  onDemoAccess: () => void;
  onOpenLogin: () => void;
  onOpenRegister: () => void;
}

type PreviewTab = "activity" | "inventory" | "approvals";

const AGENT_BARS = [
  {
    id: "planner",
    name: "Planner",
    role: "Intent & Policy",
    height: "54%",
    delay: "0s",
    accent: "from-[#6EE7B7] via-[#10B981] to-[#065F46]",
    glow: "shadow-[0_0_24px_rgba(16,185,129,0.45)]",
    summary: "Extracts goal constraints and action restrictions.",
  },
  {
    id: "investigation",
    name: "Investigation",
    role: "Order & Context",
    height: "68%",
    delay: "0.4s",
    accent: "from-[#7DD3FC] via-[#38BDF8] to-[#075985]",
    glow: "shadow-[0_0_24px_rgba(56,189,248,0.4)]",
    summary: "Queries MongoDB orders and shipment adapters.",
  },
  {
    id: "inventory",
    name: "Inventory",
    role: "Stock & SKU",
    height: "84%",
    delay: "0.8s",
    accent: "from-[#A7F3D0] via-[#10B981] to-[#047857]",
    glow: "shadow-[0_0_28px_rgba(16,185,129,0.55)]",
    summary: "Compares warehouse availability and thresholds.",
  },
  {
    id: "analysis",
    name: "Analysis",
    role: "Reorder Math",
    height: "74%",
    delay: "1.2s",
    accent: "from-[#C4B5FD] via-[#818CF8] to-[#3730A3]",
    glow: "shadow-[0_0_24px_rgba(129,140,248,0.4)]",
    summary: "Computes zero-stock counts and reorder quantities.",
  },
  {
    id: "resolution",
    name: "Resolution",
    role: "Action Draft",
    height: "62%",
    delay: "1.6s",
    accent: "from-[#6EE7B7] via-[#10B981] to-[#065F46]",
    glow: "shadow-[0_0_24px_rgba(16,185,129,0.45)]",
    summary: "Builds policy-safe outputs and optional Brevo drafts.",
  },
  {
    id: "reviewer",
    name: "Reviewer",
    role: "Policy Audit",
    height: "90%",
    delay: "2.0s",
    accent: "from-[#86EFAC] via-[#10B981] to-[#064E3B]",
    glow: "shadow-[0_0_28px_rgba(16,185,129,0.55)]",
    summary: "Verifies resolution against user restrictions.",
  },
];

const AGENT_CARDS = [
  {
    title: "Planner Agent",
    tag: "Stage 01",
    icon: GitBranch,
    desc: "Parses natural-language goals, classifies operational risk, and persists explicit restrictions like no_purchase_orders or no_emails.",
  },
  {
    title: "Investigation Agent",
    tag: "Stage 02A",
    icon: Search,
    desc: "Inspects order records, fulfillment status, and shipment adapters in MongoDB Atlas to establish factual ground truth.",
  },
  {
    title: "Inventory Agent",
    tag: "Stage 02B",
    icon: Package,
    desc: "Reads warehouse stock levels, reserved quantities, and reorder thresholds across active fulfillment locations.",
  },
  {
    title: "Inventory Analysis",
    tag: "Stage 03",
    icon: Cpu,
    desc: "Separates zero-stock SKUs from below-threshold items without double-counting and documents exact reorder formulas.",
  },
  {
    title: "Resolution Agent",
    tag: "Stage 04",
    icon: Sparkles,
    desc: "Synthesizes read-only recommendations or gated action proposals while strictly honoring communication and execution rules.",
  },
  {
    title: "Reviewer Agent",
    tag: "Stage 05",
    icon: ShieldCheck,
    desc: "Audits every proposed resolution against the original goal and blocks policy conflicts before human approval or completion.",
  },
];

export function LandingPage({
  apiHealth,
  isLoading,
  error,
  onDemoAccess,
  onOpenLogin,
  onOpenRegister,
}: LandingPageProps) {
  const [activeAgentId, setActiveAgentId] = useState<string>("inventory");
  const [previewTab, setPreviewTab] = useState<PreviewTab>("activity");
  const nominal = apiHealth?.status === "ok";

  const activeBar =
    AGENT_BARS.find((bar) => bar.id === activeAgentId) ?? AGENT_BARS[2];

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#060908] text-[#F1F5F9] selection:bg-[#10B981]/30 selection:text-white">
      {/* Ambient emerald & cool prism background lighting */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-40 -top-36 h-[540px] w-[720px] rounded-full bg-[radial-gradient(circle,rgba(16,185,129,0.16),transparent_68%)] blur-2xl" />
        <div className="absolute right-[-120px] top-12 h-[560px] w-[620px] rounded-full bg-[radial-gradient(circle,rgba(56,189,248,0.10),transparent_68%)] blur-3xl" />
        <div
          className="absolute inset-0 opacity-[0.035]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #94A3B8 1px, transparent 1px), linear-gradient(to bottom, #94A3B8 1px, transparent 1px)",
            backgroundSize: "56px 56px",
          }}
        />
      </div>

      {/* Floating Dual-Pill Top Navigation */}
      <header className="relative z-30 mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 pt-5 sm:px-6 lg:px-8">
        {/* Left Navigation Pill */}
        <div className="flex items-center gap-6 rounded-full border border-white/[0.09] bg-[#0B100E]/85 px-4 py-2 shadow-[0_12px_40px_rgba(0,0,0,0.45)] backdrop-blur-xl sm:px-5">
          <a href="#top" className="flex items-center gap-2.5">
            <img
              src="/aura-logo.jpg"
              alt="AURA Logo"
              className="h-7 w-7 rounded-md border border-white/10 object-cover"
            />
            <span className="font-headline text-[15px] font-semibold tracking-tight text-white">
              aura<span className="text-[#10B981]">.ai</span>
            </span>
          </a>

          <nav className="hidden items-center gap-5 text-[13px] font-medium text-[#94A3B8] md:flex">
            <a
              href="#preview"
              className="transition-colors hover:text-white"
            >
              Console
            </a>
            <a
              href="#agents"
              className="transition-colors hover:text-white"
            >
              Agents
            </a>
            <a
              href="#governance"
              className="transition-colors hover:text-white"
            >
              Governance
            </a>
            <button
              type="button"
              onClick={() => {
                setPreviewTab("inventory");
                document
                  .getElementById("preview")
                  ?.scrollIntoView({ behavior: "smooth" });
              }}
              className="transition-colors hover:text-white"
            >
              Inventory
            </button>
            <button
              type="button"
              onClick={() => {
                setPreviewTab("approvals");
                document
                  .getElementById("preview")
                  ?.scrollIntoView({ behavior: "smooth" });
              }}
              className="transition-colors hover:text-white"
            >
              Approvals
            </button>
          </nav>
        </div>

        {/* Right Action Pill */}
        <div className="flex items-center gap-1.5 rounded-full border border-white/[0.09] bg-[#0B100E]/85 p-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.45)] backdrop-blur-xl">
          <button
            type="button"
            onClick={onOpenLogin}
            className="rounded-full px-3.5 py-1.5 text-[13px] font-medium text-[#CBD5E1] transition-colors hover:bg-white/[0.06] hover:text-white"
          >
            Sign In
          </button>
          <button
            type="button"
            disabled={isLoading}
            onClick={onDemoAccess}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#86EFAC] px-4 py-1.5 text-[13px] font-semibold text-[#032215] shadow-[0_0_24px_rgba(134,239,172,0.3)] transition-all duration-150 hover:bg-[#A7F3D0] disabled:opacity-60"
          >
            <span>{isLoading ? "Entering..." : "Demo Access"}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Main Hero Section */}
      <main id="top" className="relative z-20 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <section className="grid items-center gap-12 pb-12 pt-12 lg:grid-cols-12 lg:gap-8 lg:pb-16 lg:pt-16">
          {/* Hero Left Copy */}
          <div className="lg:col-span-6">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#0D1411]/90 px-3 py-1.5 text-[11px] font-medium text-[#CBD5E1] backdrop-blur-md">
              <span
                className={`h-2 w-2 rounded-full ${
                  nominal
                    ? "bg-[#10B981] shadow-[0_0_8px_#10B981]"
                    : "bg-[#F59E0B]"
                }`}
              />
              <span>
                LangGraph Multi-Agent Runtime
                {nominal ? " • API Online" : " • Demo Ready"}
              </span>
            </div>

            <h1 className="font-headline text-4xl font-semibold leading-[1.06] tracking-[-0.03em] text-white sm:text-5xl lg:text-[56px]">
              Precision Autonomy
              <span className="block bg-gradient-to-r from-white via-[#E2E8F0] to-[#94A3B8] bg-clip-text text-transparent">
                for Modern Operations
              </span>
            </h1>

            <p className="mt-5 max-w-[490px] text-[15px] leading-relaxed text-[#94A3B8] sm:text-[16px]">
              Empower your operations team with specialized AI agents,
              persisted LangGraph execution traces, and policy-enforced
              human-in-the-loop approvals.
            </p>

            {error && (
              <div
                role="alert"
                className="mt-5 flex max-w-[460px] items-start gap-2 rounded-lg border border-[#EF4444]/40 bg-[#3D1215]/90 px-3.5 py-2.5 text-[12px] text-[#FCA5A5]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
                <span>{error}</span>
              </div>
            )}

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={isLoading}
                onClick={onDemoAccess}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-[14px] font-semibold text-[#060908] shadow-[0_10px_30px_rgba(255,255,255,0.12)] transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#E2E8F0] disabled:opacity-60"
              >
                <span>
                  {isLoading ? "Launching Console..." : "Enter Demo Console"}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onOpenLogin}
                className="inline-flex items-center gap-2 rounded-xl border border-white/[0.12] bg-[#101614]/85 px-5 py-3 text-[14px] font-medium text-[#E2E8F0] backdrop-blur-md transition-all duration-150 hover:border-white/[0.24] hover:bg-[#17201D]"
              >
                <span>Sign In</span>
              </button>

              <button
                type="button"
                onClick={onOpenRegister}
                className="inline-flex items-center gap-1 px-3 py-2 text-[13px] font-medium text-[#94A3B8] transition-colors hover:text-[#6EE7B7]"
              >
                <span>Create account</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Subtle Metadata Strip */}
            <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-white/[0.07] pt-5 text-[12px] text-[#64748B]">
              <span className="inline-flex items-center gap-1.5 text-[#94A3B8]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#10B981]" />
                Policy-Safe Guardrails
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#94A3B8]">
                <Database className="h-3.5 w-3.5 text-[#38BDF8]" />
                MongoDB Atlas Traces
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#94A3B8]">
                <Mail className="h-3.5 w-3.5 text-[#86EFAC]" />
                Brevo Approval Gate
              </span>
            </div>
          </div>

          {/* Hero Right 3D Glassmorphic Agent Prisms */}
          <div className="relative lg:col-span-6">
            <div className="relative mx-auto flex h-[360px] max-w-[520px] items-center justify-center sm:h-[420px]">
              {/* Glow behind glass panes */}
              <div className="pointer-events-none absolute inset-6 rounded-full bg-[radial-gradient(circle_at_55%_45%,rgba(16,185,129,0.22),rgba(56,189,248,0.12)_45%,transparent_72%)] blur-2xl" />

              {/* Back Glass Pane 3 */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-2 top-5 h-[280px] w-[240px] rounded-2xl border border-indigo-300/20 bg-gradient-to-br from-indigo-400/[0.08] via-white/[0.02] to-transparent shadow-[inset_0_1px_1px_rgba(255,255,255,0.2)] backdrop-blur-sm sm:right-6 sm:h-[320px] sm:w-[270px]"
                style={{
                  transform:
                    "perspective(1000px) rotateY(-22deg) rotateX(6deg) translateZ(-40px)",
                }}
              />

              {/* Middle Glass Pane 2 */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-9 top-8 h-[280px] w-[240px] rounded-2xl border border-cyan-300/25 bg-gradient-to-br from-cyan-400/[0.09] via-emerald-400/[0.04] to-transparent shadow-[inset_0_1px_1px_rgba(255,255,255,0.24)] backdrop-blur-md sm:right-14 sm:h-[320px] sm:w-[270px]"
                style={{
                  transform:
                    "perspective(1000px) rotateY(-22deg) rotateX(6deg) translateZ(-10px)",
                }}
              />

              {/* Front Interactive Prism Pane */}
              <div
                className="relative z-10 flex h-[290px] w-[285px] flex-col justify-between rounded-2xl border border-emerald-300/35 bg-gradient-to-br from-[#0F1B17]/80 via-[#091210]/70 to-[#0B1118]/80 p-5 shadow-[0_25px_70px_rgba(0,0,0,0.65),inset_0_1px_1px_rgba(255,255,255,0.28)] backdrop-blur-xl transition-transform duration-300 hover:scale-[1.015] sm:h-[330px] sm:w-[325px]"
                style={{
                  transform:
                    "perspective(1000px) rotateY(-14deg) rotateX(4deg)",
                }}
              >
                {/* Prism Header */}
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#6EE7B7]">
                      Execution Prism
                    </div>
                    <div className="mt-0.5 text-[13px] font-semibold text-white">
                      {activeBar.name} Stage
                    </div>
                  </div>
                  <span className="rounded-full border border-[#10B981]/35 bg-[#10B981]/15 px-2.5 py-0.5 font-mono text-[10px] font-medium text-[#6EE7B7]">
                    {activeBar.role}
                  </span>
                </div>

                {/* Glowing Vertical Telemetry Bars */}
                <div className="my-4 flex h-[155px] items-end justify-between gap-2.5 px-1">
                  {AGENT_BARS.map((bar) => {
                    const selected = bar.id === activeAgentId;
                    return (
                      <button
                        key={bar.id}
                        type="button"
                        onClick={() => setActiveAgentId(bar.id)}
                        onMouseEnter={() => setActiveAgentId(bar.id)}
                        title={`${bar.name}: ${bar.role}`}
                        className="group relative flex h-full flex-1 flex-col items-center justify-end focus:outline-none"
                      >
                        <div
                          className={`animate-aura-bar w-full rounded-t-md bg-gradient-to-t ${bar.accent} ${bar.glow} transition-all duration-200 ${
                            selected
                              ? "ring-2 ring-white/60 brightness-110"
                              : "opacity-75 group-hover:opacity-100"
                          }`}
                          style={{
                            height: bar.height,
                            animationDelay: bar.delay,
                          }}
                        />
                        <span
                          className={`mt-2 font-mono text-[9px] uppercase tracking-wider transition-colors ${
                            selected
                              ? "font-semibold text-white"
                              : "text-[#64748B] group-hover:text-[#CBD5E1]"
                          }`}
                        >
                          {bar.name.slice(0, 4)}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Active Stage Caption */}
                <div className="rounded-xl border border-white/[0.08] bg-black/35 px-3 py-2 text-[11px] text-[#CBD5E1]">
                  {activeBar.summary}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Peeking Interactive Product Preview Window (Matches Reference Bottom UI) */}
        <section id="preview" className="relative pb-20 pt-2">
          <div className="overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0A0F0D] shadow-[0_30px_120px_rgba(0,0,0,0.85)]">
            <div className="grid min-h-[430px] lg:grid-cols-12">
              {/* Preview Mini Sidebar */}
              <aside className="border-b border-white/[0.07] bg-[#080C0B] p-4 lg:col-span-3 lg:border-b-0 lg:border-r">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <img
                      src="/aura-logo.jpg"
                      alt="AURA"
                      className="h-6 w-6 rounded border border-white/10 object-cover"
                    />
                    <span className="font-headline text-[14px] font-semibold text-white">
                      aura<span className="text-[#10B981]">.ai</span>
                    </span>
                  </div>
                  <span className="rounded border border-white/[0.08] px-1.5 py-0.5 font-mono text-[10px] text-[#64748B]">
                    v2.4
                  </span>
                </div>

                <div className="mt-4 flex items-center gap-2 rounded-lg border border-white/[0.07] bg-[#0E1412] px-3 py-2 text-[12px] text-[#64748B]">
                  <Search className="h-3.5 w-3.5" />
                  <span>Search task ID or SKU...</span>
                </div>

                <div className="mt-5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#64748B]">
                  Platform
                </div>
                <div className="mt-2 space-y-1">
                  <button
                    type="button"
                    onClick={() => setPreviewTab("activity")}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[12px] font-medium transition-colors ${
                      previewTab === "activity"
                        ? "border border-[#10B981]/35 bg-[#10B981]/15 text-[#A7F3D0]"
                        : "text-[#94A3B8] hover:bg-white/[0.04] hover:text-white"
                    }`}
                  >
                    <Radio className="h-3.5 w-3.5" />
                    <span>Live Agent Activity</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPreviewTab("inventory")}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[12px] font-medium transition-colors ${
                      previewTab === "inventory"
                        ? "border border-[#10B981]/35 bg-[#10B981]/15 text-[#A7F3D0]"
                        : "text-[#94A3B8] hover:bg-white/[0.04] hover:text-white"
                    }`}
                  >
                    <Package className="h-3.5 w-3.5" />
                    <span>Inventory Intelligence</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPreviewTab("approvals")}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[12px] font-medium transition-colors ${
                      previewTab === "approvals"
                        ? "border border-[#10B981]/35 bg-[#10B981]/15 text-[#A7F3D0]"
                        : "text-[#94A3B8] hover:bg-white/[0.04] hover:text-white"
                    }`}
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    <span>Approval Center</span>
                  </button>
                </div>

                <div className="mt-6 font-mono text-[10px] uppercase tracking-[0.14em] text-[#64748B]">
                  Connected Runtimes
                </div>
                <div className="mt-2 space-y-1.5 text-[12px] text-[#94A3B8]">
                  <div className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#0D1311] px-3 py-2">
                    <span>LangGraph</span>
                    <span className="font-mono text-[10px] text-[#10B981]">
                      ACTIVE
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#0D1311] px-3 py-2">
                    <span>MongoDB Atlas</span>
                    <span className="font-mono text-[10px] text-[#38BDF8]">
                      PERSISTED
                    </span>
                  </div>
                </div>
              </aside>

              {/* Preview Main Canvas */}
              <div className="flex flex-col justify-between p-5 sm:p-6 lg:col-span-9">
                {/* Preview Top Bar */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#111916] px-3 py-1 text-[11px] text-[#CBD5E1]">
                        <Lock className="h-3 w-3 text-[#10B981]" />
                        Safety Guardrails
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#10B981]/30 bg-[#063B2A]/70 px-3 py-1 text-[11px] text-[#6EE7B7]">
                        <Activity className="h-3 w-3" />
                        Trace Stream
                      </span>
                      <span className="font-mono text-[11px] text-[#64748B]">
                        API:{" "}
                        <span className="text-[#E2E8F0]">
                          {nominal ? "Healthy" : "Standby"}
                        </span>
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={onDemoAccess}
                        className="rounded-lg bg-[#86EFAC] px-3.5 py-1.5 text-[12px] font-semibold text-[#032215] transition-colors hover:bg-[#A7F3D0]"
                      >
                        Open Live Console
                      </button>
                      <div className="hidden items-center gap-2 rounded-lg border border-white/[0.07] bg-[#0E1412] px-2.5 py-1 sm:flex">
                        <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#10B981]/20 text-[11px] font-semibold text-[#6EE7B7]">
                          DO
                        </div>
                        <div className="leading-tight">
                          <div className="text-[11px] font-medium text-white">
                            Demo Operator
                          </div>
                          <div className="text-[10px] text-[#64748B]">
                            Enterprise Sandbox
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Preview Tab Heading */}
                  <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <h2 className="font-headline text-xl font-semibold text-white">
                        {previewTab === "activity"
                          ? "Multi-Agent Execution Overview"
                          : previewTab === "inventory"
                            ? "Inventory Intelligence Preview"
                            : "Human-in-the-Loop Approval Gate"}
                      </h2>
                      <p className="mt-1 text-[12px] text-[#94A3B8]">
                        {previewTab === "activity"
                          ? "Interactive node graph backed by real persisted LangGraph execution traces."
                          : previewTab === "inventory"
                            ? "SKU-level stock risk with explicit zero-stock and reorder threshold formulas."
                            : "AI Reviewer policy audit separated cleanly from human Brevo execution approval."}
                      </p>
                    </div>
                    <span className="rounded-full border border-white/[0.08] bg-[#101715] px-2.5 py-1 font-mono text-[10px] text-[#94A3B8]">
                      Interactive Preview
                    </span>
                  </div>

                  {/* Preview Tab Body */}
                  {previewTab === "activity" && (
                    <div className="mt-5 space-y-4">
                      <div className="grid gap-3 sm:grid-cols-5">
                        {[
                          { name: "Planner", ms: "180 ms", status: "Done" },
                          { name: "Inventory", ms: "240 ms", status: "Done" },
                          { name: "Analysis", ms: "310 ms", status: "Done" },
                          { name: "Resolution", ms: "420 ms", status: "Done" },
                          { name: "Reviewer", ms: "195 ms", status: "Approved" },
                        ].map((node) => (
                          <div
                            key={node.name}
                            className="rounded-xl border border-white/[0.08] bg-[#0F1613] p-3.5"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-[12px] font-semibold text-white">
                                {node.name}
                              </span>
                              <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
                            </div>
                            <div className="mt-2 font-mono text-[11px] text-[#6EE7B7]">
                              {node.status}
                            </div>
                            <div className="mt-1 font-mono text-[10px] text-[#64748B]">
                              {node.ms} • attempt 1
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="grid gap-3 md:grid-cols-2">
                        <div className="rounded-xl border border-white/[0.08] bg-[#0F1613] p-4">
                          <div className="text-[11px] font-medium text-[#94A3B8]">
                            Persisted Action Restrictions
                          </div>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <span className="rounded-md border border-[#10B981]/30 bg-[#063B2A]/60 px-2 py-1 font-mono text-[10px] text-[#6EE7B7]">
                              no_purchase_orders=true
                            </span>
                            <span className="rounded-md border border-[#10B981]/30 bg-[#063B2A]/60 px-2 py-1 font-mono text-[10px] text-[#6EE7B7]">
                              no_inventory_modification=true
                            </span>
                            <span className="rounded-md border border-white/[0.08] bg-[#141D1A] px-2 py-1 font-mono text-[10px] text-[#CBD5E1]">
                              email_draft=null
                            </span>
                          </div>
                        </div>
                        <div className="rounded-xl border border-white/[0.08] bg-[#0F1613] p-4">
                          <div className="text-[11px] font-medium text-[#94A3B8]">
                            Governance Outcome
                          </div>
                          <div className="mt-2 flex items-center justify-between text-[13px] font-semibold text-white">
                            <span>Completed (Read-Only Report)</span>
                            <span className="font-mono text-[11px] text-[#10B981]">
                              requires_external_action=false
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {previewTab === "inventory" && (
                    <div className="mt-5 grid gap-3 sm:grid-cols-3">
                      <div className="rounded-xl border border-white/[0.08] bg-[#0F1613] p-4">
                        <div className="text-[11px] text-[#94A3B8]">
                          Zero-Stock SKUs
                        </div>
                        <div className="mt-2 font-headline text-2xl font-semibold text-[#FCA5A5]">
                          Counted Separately
                        </div>
                        <p className="mt-1 text-[11px] text-[#64748B]">
                          Recognized below threshold without double-counting totals.
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/[0.08] bg-[#0F1613] p-4">
                        <div className="text-[11px] text-[#94A3B8]">
                          Reorder Formula
                        </div>
                        <div className="mt-2 font-mono text-[12px] text-[#6EE7B7]">
                          max(0, target - available)
                        </div>
                        <p className="mt-1 text-[11px] text-[#64748B]">
                          Documented transparently in every inventory report.
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/[0.08] bg-[#0F1613] p-4">
                        <div className="text-[11px] text-[#94A3B8]">
                          Warehouse Comparison
                        </div>
                        <div className="mt-2 font-headline text-2xl font-semibold text-white">
                          Multi-Site View
                        </div>
                        <p className="mt-1 text-[11px] text-[#64748B]">
                          Detects stock imbalances before placing any orders.
                        </p>
                      </div>
                    </div>
                  )}

                  {previewTab === "approvals" && (
                    <div className="mt-5 grid gap-3 sm:grid-cols-3">
                      <div className="rounded-xl border border-white/[0.08] bg-[#0F1613] p-4">
                        <div className="flex items-center gap-2 text-[12px] font-semibold text-white">
                          <FileCheck2 className="h-4 w-4 text-[#10B981]" />
                          1. AI Reviewer Audit
                        </div>
                        <p className="mt-2 text-[12px] text-[#94A3B8]">
                          Rejects any resolution contradicting explicit user
                          restrictions.
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/[0.08] bg-[#0F1613] p-4">
                        <div className="flex items-center gap-2 text-[12px] font-semibold text-white">
                          <UserCheck className="h-4 w-4 text-[#38BDF8]" />
                          2. Human Approval Gate
                        </div>
                        <p className="mt-2 text-[12px] text-[#94A3B8]">
                          Required only when external communication or actions
                          are requested.
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/[0.08] bg-[#0F1613] p-4">
                        <div className="flex items-center gap-2 text-[12px] font-semibold text-white">
                          <Mail className="h-4 w-4 text-[#86EFAC]" />
                          3. Brevo Dispatch
                        </div>
                        <p className="mt-2 text-[12px] text-[#94A3B8]">
                          Read-only reports never trigger accidental email
                          sends.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 6-Agent Orchestration Section */}
        <section id="agents" className="border-t border-white/[0.07] py-16">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#10B981]">
                Multi-Agent Architecture
              </div>
              <h2 className="mt-2 font-headline text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                Six specialized agents. One auditable graph.
              </h2>
            </div>
            <button
              type="button"
              onClick={onDemoAccess}
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#6EE7B7] hover:text-[#A7F3D0]"
            >
              <span>Inspect live graph in Demo Console</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {AGENT_CARDS.map((agent) => {
              const Icon = agent.icon;
              return (
                <div
                  key={agent.title}
                  className="group rounded-2xl border border-white/[0.08] bg-[#0B100E]/90 p-5 transition-all duration-200 hover:border-[#10B981]/35 hover:bg-[#0E1512]"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-[#121A17] text-[#6EE7B7]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <span className="font-mono text-[10px] uppercase tracking-wider text-[#64748B]">
                      {agent.tag}
                    </span>
                  </div>
                  <h3 className="mt-4 font-headline text-[15px] font-semibold text-white">
                    {agent.title}
                  </h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-[#94A3B8]">
                    {agent.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Governance & Safety Section */}
        <section id="governance" className="border-t border-white/[0.07] py-16">
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-6">
              <Bot className="h-5 w-5 text-[#10B981]" />
              <h3 className="mt-4 font-headline text-base font-semibold text-white">
                Zero-Fabrication Execution Traces
              </h3>
              <p className="mt-2 text-[13px] leading-relaxed text-[#94A3B8]">
                Every node status, attempt count, tool invocation, and timestamp
                is backed directly by persisted MongoDB execution records.
              </p>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-6">
              <ShieldCheck className="h-5 w-5 text-[#38BDF8]" />
              <h3 className="mt-4 font-headline text-base font-semibold text-white">
                Strict Restriction Enforcement
              </h3>
              <p className="mt-2 text-[13px] leading-relaxed text-[#94A3B8]">
                Explicit constraints in your prompt are persisted across every
                downstream agent and audited by the Reviewer before completion.
              </p>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-6">
              <TerminalSquare className="h-5 w-5 text-[#86EFAC]" />
              <h3 className="mt-4 font-headline text-base font-semibold text-white">
                Instant Demo or Operator Auth
              </h3>
              <p className="mt-2 text-[13px] leading-relaxed text-[#94A3B8]">
                Explore the full command center immediately with Demo Access or
                sign in with your operator workspace credentials.
              </p>
            </div>
          </div>
        </section>

        {/* Closing CTA & Footer */}
        <footer className="border-t border-white/[0.07] py-10">
          <div className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-white/[0.08] bg-gradient-to-r from-[#0C1512] via-[#0B1110] to-[#0B1014] p-6 sm:flex-row sm:items-center sm:p-8">
            <div>
              <h3 className="font-headline text-lg font-semibold text-white">
                Ready to inspect AURA in action?
              </h3>
              <p className="mt-1 text-[13px] text-[#94A3B8]">
                Launch the live operations console with Demo Access or sign in to
                your workspace.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onOpenLogin}
                className="rounded-xl border border-white/[0.12] bg-[#111917] px-4 py-2.5 text-[13px] font-medium text-white transition-colors hover:border-white/25"
              >
                Sign In
              </button>
              <button
                type="button"
                disabled={isLoading}
                onClick={onDemoAccess}
                className="inline-flex items-center gap-2 rounded-xl bg-[#86EFAC] px-4 py-2.5 text-[13px] font-semibold text-[#032215] transition-colors hover:bg-[#A7F3D0] disabled:opacity-60"
              >
                <span>{isLoading ? "Entering..." : "Enter Demo Console"}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 text-[12px] text-[#64748B]">
            <span>AURA — Autonomous Unified Response Agent</span>
            <span>FastAPI • LangGraph • Gemini • MongoDB Atlas • Brevo</span>
          </div>
        </footer>
      </main>
    </div>
  );
}
