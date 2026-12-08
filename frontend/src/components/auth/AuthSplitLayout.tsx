import type { ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import type { ApiHealthResponse } from "../../types/aura";

interface AuthSplitLayoutProps {
  headline: string;
  description: string;
  apiHealth: ApiHealthResponse | null;
  children: ReactNode;
}

export function AuthSplitLayout({
  headline,
  description,
  apiHealth,
  children,
}: AuthSplitLayoutProps) {
  const nominal = apiHealth?.status === "ok";

  return (
    <div className="min-h-screen bg-[#090D12] text-[#F1F5F9] lg:grid lg:grid-cols-12">
      {/* Left Showcase Panel */}
      <section className="relative hidden flex-col justify-between overflow-hidden border-r border-[#202B35] bg-[#0D131A] p-10 lg:col-span-6 lg:flex xl:p-14">
        {/* Subtle grid background */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #94A3B8 1px, transparent 1px), linear-gradient(to bottom, #94A3B8 1px, transparent 1px)",
            backgroundSize: "36px 36px",
          }}
        />
        <div className="pointer-events-none absolute -top-24 left-1/4 h-72 w-72 rounded-full bg-[#10B981]/10 blur-3xl" />

        {/* Brand Header */}
        <div className="relative z-10 flex items-center gap-3">
          <img
            src="/aura-logo.jpg"
            alt="AURA Logo"
            className="h-10 w-10 rounded-md border border-[#202B35] object-cover"
          />
          <div className="flex flex-col">
            <span className="font-headline text-[16px] font-semibold tracking-tight text-[#F1F5F9]">
              AURA
            </span>
            <span className="font-mono text-[10px] tracking-wider text-[#94A3B8]">
              AUTONOMOUS UNIFIED RESPONSE AGENT
            </span>
          </div>
        </div>

        {/* Headline & Abstract Multi-Agent Network */}
        <div className="relative z-10 my-auto space-y-8 py-8">
          <div className="max-w-lg space-y-3">
            <h1 className="font-headline text-[34px] font-semibold leading-[1.15] tracking-tight text-[#F1F5F9] xl:text-[38px]">
              {headline}
            </h1>
            <p className="text-[14px] leading-relaxed text-[#94A3B8]">
              {description}
            </p>
          </div>

          {/* Abstract Connected AI Agents & Workflow Nodes */}
          <div className="rounded-xl border border-[#202B35] bg-[#090D12]/90 p-5 shadow-lg">
            <div className="mb-3 flex items-center justify-between font-mono text-[10px] text-[#94A3B8]">
              <span>LANGGRAPH ORCHESTRATION TOPOLOGY</span>
              <span className="text-[#10B981]">5 AGENTS · GATED</span>
            </div>

            <svg
              viewBox="0 0 520 170"
              className="w-full"
              role="img"
              aria-label="Abstract visualization of connected AURA AI agents"
            >
              {/* Connection lines */}
              <path
                d="M95 85 L185 40 M95 85 L185 130 M285 40 L345 85 M285 130 L345 85 M430 85 L465 85"
                stroke="#202B35"
                strokeWidth="1.75"
                fill="none"
              />
              <path
                d="M95 85 L185 40 M285 40 L345 85"
                stroke="#10B981"
                strokeWidth="1.75"
                strokeDasharray="4 4"
                fill="none"
                opacity="0.7"
              />

              {/* Planner Node */}
              <g transform="translate(10, 62)">
                <rect
                  width="86"
                  height="46"
                  rx="6"
                  fill="#111820"
                  stroke="#10B981"
                  strokeOpacity="0.55"
                />
                <circle cx="14" cy="17" r="3" fill="#10B981" />
                <text x="23" y="20" fill="#F1F5F9" fontSize="10" fontFamily="Spline Sans Mono">
                  Planner
                </text>
                <text x="12" y="35" fill="#94A3B8" fontSize="8" fontFamily="Spline Sans Mono">
                  decompose
                </text>
              </g>

              {/* Investigation Node */}
              <g transform="translate(185, 16)">
                <rect
                  width="102"
                  height="46"
                  rx="6"
                  fill="#111820"
                  stroke="#202B35"
                />
                <circle cx="14" cy="17" r="3" fill="#38BDF8" />
                <text x="23" y="20" fill="#F1F5F9" fontSize="10" fontFamily="Spline Sans Mono">
                  Investigate
                </text>
                <text x="12" y="35" fill="#94A3B8" fontSize="8" fontFamily="Spline Sans Mono">
                  orders + trk
                </text>
              </g>

              {/* Inventory Node */}
              <g transform="translate(185, 108)">
                <rect
                  width="102"
                  height="46"
                  rx="6"
                  fill="#111820"
                  stroke="#202B35"
                />
                <circle cx="14" cy="17" r="3" fill="#10B981" />
                <text x="23" y="20" fill="#F1F5F9" fontSize="10" fontFamily="Spline Sans Mono">
                  Inventory
                </text>
                <text x="12" y="35" fill="#94A3B8" fontSize="8" fontFamily="Spline Sans Mono">
                  atlas stock
                </text>
              </g>

              {/* Resolution Node */}
              <g transform="translate(345, 62)">
                <rect
                  width="86"
                  height="46"
                  rx="6"
                  fill="#111820"
                  stroke="#202B35"
                />
                <circle cx="14" cy="17" r="3" fill="#10B981" />
                <text x="23" y="20" fill="#F1F5F9" fontSize="10" fontFamily="Spline Sans Mono">
                  Resolve
                </text>
                <text x="12" y="35" fill="#94A3B8" fontSize="8" fontFamily="Spline Sans Mono">
                  draft action
                </text>
              </g>

              {/* Reviewer Gate */}
              <g transform="translate(465, 68)">
                <rect
                  width="44"
                  height="34"
                  rx="6"
                  fill="#063B2A"
                  stroke="#10B981"
                  strokeOpacity="0.6"
                />
                <text x="9" y="21" fill="#6EE7B7" fontSize="9" fontFamily="Spline Sans Mono">
                  GATE
                </text>
              </g>
            </svg>
          </div>
        </div>

        {/* Bottom Status & Security Reassurance */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-t border-[#202B35] pt-5 font-mono text-[11px] text-[#94A3B8]">
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#10B981]" />
            <span>SOC2-ready audit trails · Human-approved actions</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`h-2 w-2 rounded-full ${
                nominal ? "bg-[#10B981]" : "bg-[#F59E0B]"
              }`}
            />
            <span>{nominal ? "System Nominal" : "Standby"}</span>
          </span>
        </div>
      </section>

      {/* Right Form Panel */}
      <section className="flex min-h-screen flex-col justify-between bg-[#090D12] px-6 py-8 sm:px-12 lg:col-span-6 lg:px-16">
        {/* Mobile Brand Header */}
        <div className="flex items-center justify-between lg:hidden">
          <div className="flex items-center gap-2.5">
            <img
              src="/aura-logo.jpg"
              alt="AURA Logo"
              className="h-8 w-8 rounded-md border border-[#202B35] object-cover"
            />
            <span className="font-headline text-[15px] font-semibold text-[#F1F5F9]">
              AURA
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#202B35] bg-[#111820] px-2.5 py-1 font-mono text-[10px] text-[#94A3B8]">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                nominal ? "bg-[#10B981]" : "bg-[#F59E0B]"
              }`}
            />
            {nominal ? "Nominal" : "Standby"}
          </span>
        </div>

        <div className="mx-auto my-auto w-full max-w-md py-6">{children}</div>

        <div className="mx-auto flex w-full max-w-md items-center justify-between border-t border-[#202B35] pt-4 font-mono text-[11px] text-[#94A3B8]">
          <span>AURA Operations Platform</span>
          <span>Encrypted Session</span>
        </div>
      </section>
    </div>
  );
}
