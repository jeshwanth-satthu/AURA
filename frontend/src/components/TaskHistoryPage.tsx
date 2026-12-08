import { Eye, History, Square } from "lucide-react";
import type { TaskDocument } from "../types/aura";
import { RiskBadge, StatusBadge } from "./StatusBadge";

interface TaskHistoryPageProps {
  tasks: TaskDocument[];
  activeTaskId: string | null;
  isLoading: boolean;
  onSelectTask: (task: TaskDocument) => void;
  onInspectTrace: (task: TaskDocument) => void;
  onCancelTask: (taskId: string) => Promise<void>;
}

export function TaskHistoryPage({
  tasks,
  activeTaskId,
  isLoading,
  onSelectTask,
  onInspectTrace,
  onCancelTask,
}: TaskHistoryPageProps) {
  return (
    <section className="rounded-xl border border-[#1f262e] bg-[#13181f] p-5">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold text-zinc-100">
            Persisted Task History
          </h2>
        </div>
        <span className="font-mono text-xs text-zinc-500 tabular-nums">
          {tasks.length} {tasks.length === 1 ? "record" : "records"}
        </span>
      </div>

      {isLoading ? (
        <div className="p-10 text-center text-xs text-zinc-400">
          Loading tasks from backend...
        </div>
      ) : tasks.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#26303a] bg-[#0e1217] p-10 text-center text-xs text-zinc-500">
          No persisted tasks found in MongoDB yet.
        </div>
      ) : (
        <div className="space-y-2.5">
          {tasks.map((task) => {
            const isSelected = task.task_id === activeTaskId;
            const canCancel =
              !task.cancelled &&
              ["pending", "running", "awaiting_approval"].includes(task.status);

            return (
              <div
                key={task.task_id}
                className={`flex flex-col gap-3 rounded-lg border p-4 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                  isSelected
                    ? "border-emerald-500/40 bg-emerald-500/5"
                    : "border-[#222a33] bg-[#0e1217]"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={task.status} />
                    {task.review && <RiskBadge risk={task.review.risk_level} />}
                    <span className="font-mono text-[10px] text-zinc-500">
                      {new Date(task.created_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-2 truncate text-sm font-medium text-zinc-100">
                    {task.goal}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-zinc-500">
                    ID: {task.task_id} · Node: {task.current_node} · Retries: {task.retry_count}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onInspectTrace(task)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#2a3440] bg-[#161c23] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-emerald-500/40 hover:text-emerald-300"
                  >
                    <span>Trace</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectTask(task)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Inspect</span>
                  </button>
                  {canCancel && (
                    <button
                      type="button"
                      onClick={() => void onCancelTask(task.task_id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                    >
                      <Square className="h-3 w-3" />
                      <span>Cancel</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
