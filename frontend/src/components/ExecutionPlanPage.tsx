import { ListChecks } from "lucide-react";
import type { TaskDocument } from "../types/aura";
import { RiskBadge, StatusBadge } from "./StatusBadge";

interface ExecutionPlanPageProps {
  activeTask: TaskDocument | null;
}

export function ExecutionPlanPage({ activeTask }: ExecutionPlanPageProps) {
  if (!activeTask) {
    return (
      <div className="rounded-xl border border-dashed border-[#26303a] bg-[#0e1217] p-12 text-center text-xs text-zinc-500">
        No task selected. Execute a goal in Command Center or select one from Task History to inspect its execution plan.
      </div>
    );
  }

  const plan = activeTask.plan;

  return (
    <section className="rounded-xl border border-[#1f262e] bg-[#13181f] p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ListChecks className="h-4 w-4 text-emerald-400" />
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Structured Execution Plan
            </h2>
            <p className="text-xs text-zinc-400">
              {plan?.summary || activeTask.goal}
            </p>
          </div>
        </div>
        <StatusBadge status={activeTask.status} />
      </div>

      {!plan || plan.steps.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#26303a] bg-[#0e1217] p-8 text-center text-xs text-zinc-500">
          No plan steps recorded for this task.
        </div>
      ) : (
        <div className="space-y-3">
          {plan.steps.map((step, index) => (
            <div
              key={`${step.step_id}-${index}`}
              className="flex flex-col gap-3 rounded-lg border border-[#222a33] bg-[#0e1217] p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-emerald-400">
                    {step.step_id}
                  </span>
                  <span className="rounded border border-[#28313c] bg-[#161c23] px-2 py-0.5 font-mono text-[10px] text-zinc-300 uppercase">
                    AGENT: {step.assigned_agent}
                  </span>
                  <RiskBadge risk={step.risk_level} />
                </div>
                <p className="text-sm text-zinc-200">{step.description}</p>
                {step.notes && (
                  <p className="font-mono text-[11px] text-zinc-500">
                    {step.notes}
                  </p>
                )}
              </div>

              <div className="shrink-0">
                <StatusBadge status={step.status} />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
