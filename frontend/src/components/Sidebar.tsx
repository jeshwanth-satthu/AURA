import {
  Activity,
  BarChart3,
  BrainCircuit,
  CheckSquare,
  DollarSign,
  History,
  Info,
  ListChecks,
  LogOut,
  MessageSquareHeart,
  Package,
  Plug,
  Radio,
  Settings,
  Shield,
  TerminalSquare,
  TrendingUp,
  Workflow,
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
  hasRunningTask: boolean;
  operatorEmail?: string;
  onSignOut?: () => void;
}

const NAV_ITEMS: {
  id: NavSection;
  label: string;
  icon: typeof TerminalSquare;
}[] = [
  { id: "command", label: "Command Center", icon: TerminalSquare },
  { id: "activity", label: "Live Agent Activity", icon: Radio },
  { id: "approvals", label: "Approvals", icon: CheckSquare },
  { id: "history", label: "Task History", icon: History },
  { id: "inventory", label: "Inventory Intelligence", icon: Package },
  { id: "predictive", label: "Predictive Inventory", icon: TrendingUp },
  { id: "memory", label: "Agent Memory", icon: BrainCircuit },
  { id: "cx", label: "Customer Experience", icon: MessageSquareHeart },
  { id: "finance", label: "Financial Intelligence", icon: DollarSign },
  { id: "integrations", label: "Integrations", icon: Plug },
  { id: "workflows", label: "Workflow Builder", icon: Workflow },
  { id: "security", label: "Security & Permissions", icon: Shield },
  { id: "observability", label: "Advanced Analytics", icon: Activity },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "plan", label: "Execution Plan", icon: ListChecks },
  { id: "settings", label: "Settings", icon: Settings },
  { id: "about", label: "About", icon: Info },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  apiHealth,
  dbHealth,
  pendingApprovalCount,
  hasRunningTask,
  operatorEmail,
  onSignOut,
}: SidebarProps) {
  const apiOnline = apiHealth?.status === "ok";
  const dbOnline = dbHealth?.connected === true;

  return (
    <aside className="flex w-full shrink-0 flex-col justify-between border-b border-[#202B35] bg-[#0D131A] lg:w-60 lg:border-b-0 lg:border-r">
      <div>
        <div className="flex h-14 items-center justify-between border-b border-[#202B35] px-4">
          <div className="flex items-center gap-2.5">
            <img
              src="/aura-logo.jpg"
              alt="AURA Logo"
              className="h-9 w-9 rounded-md border border-[#202B35] object-cover"
            />
            <div className="flex flex-col">
              <span className="font-headline text-[15px] font-semibold leading-none tracking-tight text-[#F1F5F9]">
                AURA
              </span>
              <span className="mt-1 font-mono text-[10px] leading-none tracking-wider text-[#94A3B8]">
                OPS ENGINE v2.4
              </span>
            </div>
          </div>
        </div>

        <nav className="flex flex-col gap-1 p-3" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-[13px] font-semibold transition-all duration-150 ${
                  isActive
                    ? "border border-[#202B35] bg-[#18222C] text-[#F1F5F9] shadow-sm"
                    : "border border-transparent text-[#94A3B8] hover:bg-[#111820] hover:text-[#F1F5F9]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 transition-colors ${
                      isActive ? "text-[#10B981]" : "text-[#94A3B8]"
                    }`}
                  />
                  <span>{item.label}</span>
                </span>
                {item.id === "activity" && hasRunningTask && (
                  <span
                    className="h-2 w-2 rounded-full bg-[#10B981] animate-pulse"
                    aria-label="Active run"
                  />
                )}
                {item.id === "approvals" && pendingApprovalCount > 0 && (
                  <span className="inline-flex items-center justify-center rounded-full bg-[#3B2706] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#FCD34D] tabular-nums">
                    {pendingApprovalCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="hidden flex-col gap-3 border-t border-[#202B35] bg-[#06090D] p-4 lg:flex">
        <div className="space-y-1.5 rounded-md border border-[#202B35] bg-[#111820] p-2.5 text-[11px] font-mono">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[#94A3B8]">
              <span
                className={`h-2 w-2 rounded-full ${
                  apiOnline ? "bg-[#10B981]" : "bg-[#EF4444]"
                }`}
              />
              <span>FastAPI</span>
            </span>
            <span className={apiOnline ? "text-[#10B981]" : "text-[#EF4444]"}>
              {apiOnline ? "ONLINE" : "OFFLINE"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[#94A3B8]">
              <span
                className={`h-2 w-2 rounded-full ${
                  dbOnline
                    ? "bg-[#10B981]"
                    : dbHealth?.configured
                      ? "bg-[#F59E0B]"
                      : "bg-[#475569]"
                }`}
              />
              <span>MongoDB</span>
            </span>
            <span
              className={
                dbOnline
                  ? "text-[#10B981]"
                  : dbHealth?.configured
                    ? "text-[#F59E0B]"
                    : "text-[#94A3B8]"
              }
            >
              {dbOnline
                ? `${dbHealth?.latency_ms ?? 0}ms`
                : dbHealth?.configured
                  ? "DEGRADED"
                  : "UNSET"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#94A3B8]">Gemini</span>
            <span className="text-[#F1F5F9]">
              {apiHealth?.integrations.gemini_configured ? "READY" : "UNSET"}
            </span>
          </div>
        </div>

        {onSignOut && (
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="truncate font-mono text-[11px] text-[#94A3B8]">
              {operatorEmail || "operator@aura.ops"}
            </span>
            <button
              type="button"
              onClick={onSignOut}
              title="Sign out"
              className="inline-flex items-center gap-1 rounded border border-[#202B35] bg-[#111820] px-2 py-1 text-[11px] font-semibold text-[#94A3B8] transition-colors hover:border-[#475569] hover:text-[#F1F5F9]"
            >
              <LogOut className="h-3 w-3" />
              <span>Sign out</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
