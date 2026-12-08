import { Bot, Cpu, Database, GitBranch, Mail, ShieldCheck } from "lucide-react";

const AGENTS = [
  {
    name: "Planner Agent",
    role: "Decomposes natural-language goals into structured, risk-classified LangGraph execution steps.",
  },
  {
    name: "Investigation Agent",
    role: "Queries MongoDB orders and shipment tracking adapters to diagnose delays and exceptions.",
  },
  {
    name: "Inventory Agent",
    role: "Checks replacement SKU availability in MongoDB for order recovery workflows.",
  },
  {
    name: "Inventory Analysis Agent",
    role: "Scans catalog inventory to score stockout risk, compare warehouses, and compute reorder quantities.",
  },
  {
    name: "Resolution Agent",
    role: "Synthesizes evidence-grounded recommendations and drafts customer communications when requested.",
  },
  {
    name: "Reviewer / Safety Agent",
    role: "Audits outputs against evidence and explicit goal restrictions before routing to human approval.",
  },
];

export function AboutPage() {
  return (
    <div className="animate-aura-enter space-y-6">
      {/* Hero Card */}
      <section className="aura-card flex flex-col items-start justify-between gap-6 p-6 sm:flex-row sm:items-center">
        <div className="flex items-center gap-4">
          <img
            src="/aura-logo.jpg"
            alt="AURA Logo"
            className="h-14 w-14 rounded-lg border border-[#202B35] object-cover"
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-headline text-[24px] font-semibold tracking-tight text-[#F1F5F9]">
                AURA Operations Platform
              </h1>
              <span className="rounded-full border border-[#10B981]/30 bg-[#063B2A] px-2.5 py-0.5 font-mono text-[10px] text-[#6EE7B7]">
                OPS ENGINE v2.4
              </span>
            </div>
            <p className="mt-1 text-[13px] text-[#94A3B8]">
              Autonomous Unified Response Agent — Enterprise multi-agent orchestration with human-in-the-loop governance.
            </p>
          </div>
        </div>
      </section>

      {/* Architecture & Stack */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="aura-card space-y-2 p-4">
          <GitBranch className="h-4 w-4 text-[#10B981]" />
          <div className="text-sm font-semibold text-[#F1F5F9]">LangGraph</div>
          <p className="text-xs text-[#94A3B8]">
            Stateful conditional routing, bounded retries, and mid-flight cancellation.
          </p>
        </div>
        <div className="aura-card space-y-2 p-4">
          <Cpu className="h-4 w-4 text-[#10B981]" />
          <div className="text-sm font-semibold text-[#F1F5F9]">Google Gemini</div>
          <p className="text-xs text-[#94A3B8]">
            Structured JSON reasoning with transient backoff and fallback model resilience.
          </p>
        </div>
        <div className="aura-card space-y-2 p-4">
          <Database className="h-4 w-4 text-[#10B981]" />
          <div className="text-sm font-semibold text-[#F1F5F9]">MongoDB Atlas</div>
          <p className="text-xs text-[#94A3B8]">
            Persists task state, execution traces, order records, inventory, and audit logs.
          </p>
        </div>
        <div className="aura-card space-y-2 p-4">
          <Mail className="h-4 w-4 text-[#10B981]" />
          <div className="text-sm font-semibold text-[#F1F5F9]">Brevo Email</div>
          <p className="text-xs text-[#94A3B8]">
            Approval-gated transactional delivery with recipient editing and duplicate protection.
          </p>
        </div>
      </section>

      {/* 6 Specialized Agents */}
      <section className="aura-card space-y-4 p-6">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-[#10B981]" />
          <h2 className="font-headline text-[16px] font-semibold text-[#F1F5F9]">
            Multi-Agent Architecture (6 Nodes)
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {AGENTS.map((agent) => (
            <div
              key={agent.name}
              className="rounded-md border border-[#202B35] bg-[#0D131A] p-4"
            >
              <div className="text-[13px] font-semibold text-[#10B981]">
                {agent.name}
              </div>
              <p className="mt-1.5 text-[12px] leading-relaxed text-[#94A3B8]">
                {agent.role}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Governance */}
      <section className="aura-card flex items-start gap-3 p-5">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#10B981]" />
        <div className="text-[13px] text-[#94A3B8]">
          <strong className="font-semibold text-[#F1F5F9]">
            Zero-Fabrication &amp; Auditability Guarantee:
          </strong>{" "}
          All order lookups, inventory quantities, execution timings, and delivery statuses are derived strictly from real database queries, tool responses, and persisted MongoDB event logs.
        </div>
      </section>
    </div>
  );
}
