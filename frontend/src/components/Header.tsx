import { RefreshCw } from "lucide-react";
import type { ApiHealthResponse } from "../types/aura";

interface HeaderProps {
  title: string;
  subtitle: string;
  apiHealth: ApiHealthResponse | null;
  isRefreshing: boolean;
  lastCheckedAt: string | null;
  onRefresh: () => void;
}

export function Header({
  title,
  apiHealth,
  isRefreshing,
  lastCheckedAt,
  onRefresh,
}: HeaderProps) {
  const nominal = apiHealth?.status === "ok";

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[#202B35] bg-[#0D131A] px-6">
      <div className="flex min-w-0 items-center gap-3">
        <span className="font-mono text-[12px] font-semibold text-[#94A3B8]">
          AURA
        </span>
        <span className="text-[#475569]">/</span>
        <span className="truncate text-[13px] font-semibold text-[#F1F5F9]">
          {title}
        </span>
      </div>

      <div className="flex items-center gap-3">
        <div
          className={`hidden items-center gap-2 rounded-full border px-2.5 py-1 sm:flex ${
            nominal
              ? "border-[#10B981]/30 bg-[#063B2A]/60"
              : "border-[#EF4444]/30 bg-[#3D1215]/60"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              nominal ? "bg-[#10B981]" : "bg-[#EF4444]"
            }`}
          />
          <span
            className={`text-[11px] font-semibold ${
              nominal ? "text-[#6EE7B7]" : "text-[#FCA5A5]"
            }`}
          >
            {nominal ? "All Systems Nominal" : "Backend Unreachable"}
          </span>
        </div>

        {lastCheckedAt && (
          <span className="hidden font-mono text-[11px] text-[#94A3B8] md:inline-block">
            Synced {lastCheckedAt}
          </span>
        )}

        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#202B35] bg-[#111820] px-3 py-1.5 text-xs font-semibold text-[#F1F5F9] transition-colors hover:border-[#10B981]/50 hover:bg-[#18222C] disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 text-[#10B981] ${
              isRefreshing ? "animate-spin" : ""
            }`}
          />
          <span>{isRefreshing ? "Syncing..." : "Refresh"}</span>
        </button>
      </div>
    </header>
  );
}
