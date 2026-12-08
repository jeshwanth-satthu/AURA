import { useState } from "react";
import { AlertCircle, ArrowRight, Bot, CheckCircle2, Layers } from "lucide-react";
import type { OperationalTask } from "../types/aura";

interface TaskBoardProps {
  tasks: OperationalTask[];
  geminiConfigured: boolean;
  persisted: boolean;
  isSubmitting: boolean;
  submitError: string | null;
  lastSummary: string | null;
  onSubmitObjective: (objective: string) => Promise<void>;
}

const PRIORITY_STYLES: Record<string, string> = {
  high: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  medium: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  low: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
};

export function TaskBoard({
  tasks,
  geminiConfigured,
  persisted,
  isSubmitting,
  submitError,
  lastSummary,
  onSubmitObjective,
}: TaskBoardProps) {
  const [objective, setObjective] = useState("");

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = objective.trim();
    if (!trimmed || isSubmitting) return;
    await onSubmitObjective(trimmed);
    setObjective("");
  };

  return (
    <section className="flex flex-col gap-5">
      <div className="rounded-xl border border-[#1f262e] bg-[#13181f] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Autonomous Objective Planner
            </h2>
            <p className="text-xs text-zinc-400">
              Dispatch an operational goal to the backend Gemini planner and LangGraph verifier.
            </p>
          </div>
          <span
            className={`rounded-md border px-2 py-0.5 font-mono text-[11px] ${
              persisted
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-[#28313c] bg-[#181f28] text-zinc-400"
            }`}
          >
            {persisted ? "MONGODB PERSISTENCE ON" : "SESSION MEMORY MODE"}
          </span>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
            placeholder="e.g. Diagnose checkout API latency spike and draft rollback checklist"
            className="flex-1 rounded-lg border border-[#242c35] bg-[#0b0e11] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500/60 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isSubmitting || objective.trim().length < 3}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-medium text-zinc-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span>{isSubmitting ? "Orchestrating..." : "Run Planner"}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        {!geminiConfigured && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>
              <code>GEMINI_API_KEY</code> is not configured in <code>backend/.env</code>. Submitting will return a real 503 configuration error until a key is set.
            </span>
          </div>
        )}

        {submitError && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
            <span>{submitError}</span>
          </div>
        )}

        {lastSummary && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span>{lastSummary}</span>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-[#1f262e] bg-[#13181f] p-5">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-zinc-100">
              Operational Task Cards
            </h2>
          </div>
          <span className="font-mono text-xs text-zinc-400 tabular-nums">
            {tasks.length} {tasks.length === 1 ? "task" : "tasks"}
          </span>
        </div>

        {tasks.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#26303a] bg-[#0e1217] px-6 py-12 text-center">
            <Bot className="h-8 w-8 text-zinc-600" />
            <p className="mt-3 text-sm font-medium text-zinc-300">
              No operational tasks yet
            </p>
            <p className="mt-1 max-w-md text-xs text-zinc-500">
              Tasks appear here only when generated by the backend Gemini planner or loaded from MongoDB Atlas.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {tasks.map((task) => {
              const priorityStyle =
                PRIORITY_STYLES[task.priority?.toLowerCase()] ||
                "border-zinc-700 bg-zinc-800/50 text-zinc-300";
              return (
                <article
                  key={task.id}
                  className="flex flex-col justify-between rounded-lg border border-[#222a33] bg-[#0e1217] p-4 transition-colors hover:border-emerald-500/35"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-300">
                        {task.agent_role}
                      </span>
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[10px] uppercase ${priorityStyle}`}
                      >
                        {task.priority}
                      </span>
                    </div>
                    <h3 className="mt-3 text-sm font-semibold text-zinc-100">
                      {task.title}
                    </h3>
                    {task.rationale && (
                      <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                        {task.rationale}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-[#1b222a] pt-2.5 font-mono text-[11px] text-zinc-500">
                    <span>STATUS: {task.status.toUpperCase()}</span>
                    <span>
                      {new Date(task.created_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      })}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
