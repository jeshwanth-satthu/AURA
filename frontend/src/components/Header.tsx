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
  subtitle,
  apiHealth,
  isRefreshing,
  lastCheckedAt,
  onRefresh,
}: HeaderProps) {
  return (
    <header className="flex h-16 shrink-0 items-center justify-between border-b border-[#1f262e] bg-[#0f1318]/80 px-6 backdrop-blur">
      <div>
        <h1 className="text-base font-semibold tracking-tight text-zinc-100">
          {title}
        </h1>
        <p className="text-xs text-zinc-400">{subtitle}</p>
      </div>

      <div className="flex items-center gap-3">
        {apiHealth && (
          <span className="hidden rounded-md border border-[#242c35] bg-[#161c23] px-2.5 py-1 font-mono text-[11px] text-zinc-300 sm:inline-block">
            ENV: {apiHealth.environment.toUpperCase()}
          </span>
        )}
        {lastCheckedAt && (
          <span className="hidden font-mono text-[11px] text-zinc-500 md:inline-block">
            Synced {lastCheckedAt}
          </span>
        )}
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-500/20 disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
          />
          <span>{isRefreshing ? "Syncing..." : "Refresh"}</span>
        </button>
      </div>
    </header>
  );
}
