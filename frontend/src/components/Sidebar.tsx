import {
  Activity,
  BarChart3,
  CheckSquare,
  History,
  ListChecks,
  Radio,
  TerminalSquare,
} from "lucide-react";
import type {
  ApiHealthResponse,
  DatabaseHealthResponse,
  NavSection,
} from "../types/aura";

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  apiHealth: ApiHealthResponse | null;
  dbHealth: DatabaseHealthResponse | null;
  pendingApprovalCount: number;
}

const NAV_ITEMS: {
  id: NavSection;
  label: string;
  icon: typeof TerminalSquare;
}[] = [
  { id: "command", label: "Command Center", icon: TerminalSquare },
  { id: "activity", label: "Live Agent Activity", icon: Radio },
  { id: "plan", label: "Execution Plan", icon: ListChecks },
  { id: "approvals", label: "Approval Center", icon: CheckSquare },
  { id: "history", label: "Task History", icon: History },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  apiHealth,
  dbHealth,
  pendingApprovalCount,
}: SidebarProps) {
  const apiOnline = apiHealth?.status === "ok";
  const dbOnline = dbHealth?.connected === true;

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-[#1f262e] bg-[#0f1318]">
      <div className="flex h-16 items-center gap-3 border-b border-[#1f262e] px-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
          <Activity className="h-5 w-5" />
        </div>
        <div>
          <div className="text-sm font-semibold tracking-wide text-zinc-100">
            AURA
          </div>
          <div className="text-[11px] font-medium tracking-wider text-zinc-500 uppercase">
            AI Command Center
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-1 px-3 py-4">
        <div className="px-2 pb-2 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
          Operations
        </div>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                isActive
                  ? "border border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                  : "border border-transparent text-zinc-400 hover:bg-[#161c23] hover:text-zinc-200"
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon
                  className={`h-4 w-4 ${
                    isActive ? "text-emerald-400" : "text-zinc-500"
                  }`}
                />
                <span>{item.label}</span>
              </span>
              {item.id === "approvals" && pendingApprovalCount > 0 && (
                <span className="rounded-full bg-amber-500/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300 tabular-nums">
                  {pendingApprovalCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-[#1f262e] p-4">
        <div className="rounded-lg border border-[#1f262e] bg-[#13181f] p-3">
          <div className="mb-2.5 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
            System Telemetry
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">FastAPI Core</span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
                <span
                  className={`h-2 w-2 rounded-full ${
                    apiOnline ? "bg-emerald-400" : "bg-rose-400"
                  }`}
                />
                <span className={apiOnline ? "text-emerald-400" : "text-rose-400"}>
                  {apiOnline ? "ONLINE" : "OFFLINE"}
                </span>
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">MongoDB Atlas</span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
                <span
                  className={`h-2 w-2 rounded-full ${
                    dbOnline
                      ? "bg-emerald-400"
                      : dbHealth?.configured
                        ? "bg-amber-400"
                        : "bg-zinc-500"
                  }`}
                />
                <span
                  className={
                    dbOnline
                      ? "text-emerald-400"
                      : dbHealth?.configured
                        ? "text-amber-400"
                        : "text-zinc-400"
                  }
                >
                  {dbOnline
                    ? "CONNECTED"
                    : dbHealth?.configured
                      ? "DEGRADED"
                      : "UNSET"}
                </span>
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">Gemini Model</span>
              <span className="font-mono text-[11px] text-zinc-300">
                {apiHealth?.integrations.gemini_configured ? "READY" : "UNSET"}
              </span>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
