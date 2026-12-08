import { Terminal } from "lucide-react";
import type { ActivityEvent } from "../types/aura";

interface AgentActivityPanelProps {
  events: ActivityEvent[];
}

const LEVEL_STYLES: Record<ActivityEvent["level"], string> = {
  info: "text-zinc-300 border-zinc-700 bg-zinc-800/40",
  success: "text-emerald-300 border-emerald-500/30 bg-emerald-500/10",
  warning: "text-amber-300 border-amber-500/30 bg-amber-500/10",
  error: "text-rose-300 border-rose-500/30 bg-rose-500/10",
};

export function AgentActivityPanel({ events }: AgentActivityPanelProps) {
  return (
    <aside className="flex flex-col rounded-xl border border-[#1f262e] bg-[#13181f] p-5">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold text-zinc-100">
            Agent Activity Stream
          </h2>
        </div>
        <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
          {events.length} events
        </span>
      </div>

      {events.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-[#26303a] bg-[#0e1217] px-4 py-10 text-center">
          <p className="text-xs font-medium text-zinc-400">
            Waiting for live system events...
          </p>
        </div>
      ) : (
        <div className="space-y-2.5 overflow-y-auto pr-1 max-h-[520px]">
          {events.map((event) => (
            <div
              key={event.id}
              className="rounded-lg border border-[#1f262e] bg-[#0e1217] p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium ${LEVEL_STYLES[event.level]}`}
                >
                  {event.source}
                </span>
                <span className="font-mono text-[10px] text-zinc-500 tabular-nums">
                  {event.timestamp}
                </span>
              </div>
              <p className="mt-2 text-xs font-medium text-zinc-200">
                {event.message}
              </p>
              {event.detail && (
                <p className="mt-1 break-words font-mono text-[11px] text-zinc-500">
                  {event.detail}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}
