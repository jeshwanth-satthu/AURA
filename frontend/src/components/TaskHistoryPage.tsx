import { useState } from "react";
import { Square } from "lucide-react";
import type { AgentEventLog, TaskDocument } from "../types/aura";
import { StatusBadge } from "./StatusBadge";

interface TaskHistoryPageProps {
  tasks: TaskDocument[];
  activeTaskId: string | null;
  events: AgentEventLog[];
  isLoading: boolean;
  onSelectTask: (task: TaskDocument) => void;
  onInspectTrace: (task: TaskDocument) => void;
  onCancelTask: (taskId: string) => Promise<void>;
}

export function TaskHistoryPage({
  tasks,
  activeTaskId,
  events,
  isLoading,
  onSelectTask,
  onInspectTrace,
  onCancelTask,
}: TaskHistoryPageProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const filtered = tasks.filter((t) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      t.task_id.toLowerCase().includes(q) ||
      t.goal.toLowerCase().includes(q);
    const matchesStatus =
      statusFilter === "all" || t.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const selectedTask =
    tasks.find((t) => t.task_id === activeTaskId) || filtered[0] || null;

  return (
    <div className="animate-aura-enter space-y-6">
      <section className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div>
          <h1 className="font-headline text-[24px] font-semibold tracking-tight text-[#F1F5F9]">
            Execution Task History
          </h1>
          <p className="mt-1 text-[13px] text-[#94A3B8]">
            Searchable audit log of autonomous agent runs and chronological persisted events.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Task ID or goal..."
            className="w-60 rounded-md border border-[#202B35] bg-[#111820] px-3 py-1.5 text-[13px] text-[#F1F5F9] placeholder-[#94A3B8] focus:border-[#10B981] focus:outline-none"
          />
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-[#202B35] bg-[#111820] px-3 py-1.5 text-[13px] text-[#F1F5F9] focus:border-[#10B981] focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="awaiting_approval">Awaiting Approval</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled</option>
            <option value="failed">Failed</option>
          </select>
        </div>
      </section>

      <section className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        <div className="aura-card overflow-hidden xl:col-span-8">
          {isLoading ? (
            <div className="p-10 text-center text-xs text-[#94A3B8]">
              Loading tasks from backend...
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#94A3B8]">
              No matching persisted tasks found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#202B35] bg-[#0D131A]">
                    <th className="px-4 py-2.5 text-[12px] font-semibold text-[#94A3B8]">
                      Task ID
                    </th>
                    <th className="px-4 py-2.5 text-[12px] font-semibold text-[#94A3B8]">
                      Goal
                    </th>
                    <th className="px-4 py-2.5 text-[12px] font-semibold text-[#94A3B8]">
                      Status
                    </th>
                    <th className="px-4 py-2.5 text-right text-[12px] font-semibold text-[#94A3B8]">
                      Retries
                    </th>
                    <th className="px-4 py-2.5 text-right text-[12px] font-semibold text-[#94A3B8]">
                      Date
                    </th>
                    <th className="px-4 py-2.5 text-right text-[12px] font-semibold text-[#94A3B8]">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#202B35]">
                  {filtered.map((task) => {
                    const isSelected = task.task_id === selectedTask?.task_id;
                    const canCancel =
                      !task.cancelled &&
                      ["pending", "running", "awaiting_approval"].includes(
                        task.status
                      );

                    return (
                      <tr
                        key={task.task_id}
                        onClick={() => onSelectTask(task)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-[#18222C]/80"
                            : "hover:bg-[#18222C]/40"
                        }`}
                      >
                        <td className="px-4 py-3 font-mono text-[12px] text-[#10B981]">
                          {task.task_id.slice(0, 8)}
                        </td>
                        <td className="max-w-xs truncate px-4 py-3 text-[13px] text-[#F1F5F9]">
                          {task.goal}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={task.status} />
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[12px] tabular-nums">
                          {task.retry_count}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[12px] text-[#94A3B8] tabular-nums">
                          {new Date(task.created_at).toLocaleString([], {
                            month: "short",
                            day: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </td>
                        <td
                          className="px-4 py-3 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onInspectTrace(task)}
                              className="rounded border border-[#202B35] bg-[#18222C] px-2 py-1 text-[11px] font-semibold text-[#F1F5F9] hover:border-[#10B981]/50"
                            >
                              Trace
                            </button>
                            {canCancel && (
                              <button
                                type="button"
                                onClick={() => void onCancelTask(task.task_id)}
                                className="inline-flex items-center gap-1 rounded border border-[#EF4444]/40 bg-[#3D1215] px-2 py-1 text-[11px] font-semibold text-[#FCA5A5]"
                              >
                                <Square className="h-2.5 w-2.5" />
                                Cancel
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Chronological Events Side Panel */}
        <div className="aura-card flex flex-col gap-4 p-5 xl:col-span-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#202B35] pb-3">
            <div>
              <span className="font-mono text-[11px] text-[#10B981]">
                {selectedTask ? selectedTask.task_id.slice(0, 8) : "NO TASK"}
              </span>
              <h2 className="font-headline text-[14px] font-semibold text-[#F1F5F9]">
                Chronological Events
              </h2>
            </div>
            {selectedTask && (
              <button
                type="button"
                onClick={() => onInspectTrace(selectedTask)}
                className="shrink-0 rounded-md bg-[#10B981] px-3 py-1.5 text-[11px] font-semibold text-[#002113] transition-colors hover:bg-[#6EE7B7]"
              >
                Execution Graph
              </button>
            )}
          </div>

          {!selectedTask || events.length === 0 ? (
            <p className="text-xs text-[#94A3B8]">
              Select a task to view its persisted event timeline.
            </p>
          ) : (
            <ol className="ml-2 flex flex-col gap-3 border-l border-[#202B35] pl-4 text-[13px]">
              {events.map((ev) => (
                <li key={ev.event_id}>
                  <span className="block font-mono text-[11px] text-[#94A3B8]">
                    {new Date(ev.timestamp).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    })}
                  </span>
                  <span className="font-semibold text-[#F1F5F9]">
                    {ev.actor_name}
                  </span>{" "}
                  <span className="text-[#94A3B8]">
                    {ev.action.replace(/_/g, " ")} ({ev.status})
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>
    </div>
  );
}
