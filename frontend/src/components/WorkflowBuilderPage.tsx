import { useEffect, useState } from "react";
import { Play, Plus, Trash2, Workflow } from "lucide-react";
import { apiJson } from "../lib/api";

interface WorkflowTemplate {
  template_id: string;
  name: string;
  description: string;
  goal_template: string;
  enabled_agents: string[];
  is_builtin: boolean;
}

export function WorkflowBuilderPage({
  onRunTemplate,
}: {
  onRunTemplate: (goal: string) => void;
}) {
  const [templates, setTemplates] = useState<WorkflowTemplate[]>([]);
  const [name, setName] = useState("");
  const [goalTemplate, setGoalTemplate] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const res = await apiJson<{ templates: WorkflowTemplate[] }>("/api/workflows/templates");
    setTemplates(res.templates);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !goalTemplate.trim()) return;
    setError(null);
    try {
      await apiJson("/api/workflows/templates", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          description: "Custom organization workflow template",
          goal_template: goalTemplate.trim(),
        }),
      });
      setName("");
      setGoalTemplate("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save template");
    }
  };

  const handleDelete = async (id: string) => {
    await apiJson(`/api/workflows/templates/${id}`, { method: "DELETE" });
    await load();
  };

  return (
    <div className="animate-aura-enter space-y-6">
      <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5">
        <div className="flex items-center gap-2.5">
          <Workflow className="h-5 w-5 text-[#10B981]" />
          <div>
            <h2 className="font-headline text-base font-semibold text-white">
              Custom Workflow Builder & Templates
            </h2>
            <p className="text-[12px] text-[#94A3B8]">
              Create reusable multi-agent workflow templates scoped to your organization and dispatch them into the LangGraph runtime.
            </p>
          </div>
        </div>

        <form onSubmit={handleCreate} className="mt-5 grid gap-3 border-t border-white/[0.07] pt-5 md:grid-cols-12">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Template name"
            className="rounded-xl border border-white/[0.1] bg-[#070A09] px-3 py-2 text-[12px] text-white placeholder-[#64748B] md:col-span-4"
          />
          <input
            type="text"
            value={goalTemplate}
            onChange={(e) => setGoalTemplate(e.target.value)}
            placeholder="Goal prompt template..."
            className="rounded-xl border border-white/[0.1] bg-[#070A09] px-3 py-2 text-[12px] text-white placeholder-[#64748B] md:col-span-6"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#86EFAC] px-3 py-2 text-[12px] font-semibold text-[#032215] hover:bg-[#A7F3D0] md:col-span-2"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Save Template</span>
          </button>
        </form>
      </div>

      {error && (
        <div className="rounded-xl border border-[#EF4444]/40 bg-[#3D1215] px-4 py-3 text-[12px] text-[#FCA5A5]">
          {error}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {templates.map((tpl) => (
          <div key={tpl.template_id} className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-headline text-[15px] font-semibold text-white">{tpl.name}</h3>
                <span className="rounded-full bg-[#121917] px-2.5 py-0.5 font-mono text-[10px] text-[#6EE7B7]">
                  {tpl.is_builtin ? "BUILT-IN" : "CUSTOM"}
                </span>
              </div>
              <p className="mt-2 text-[12px] text-[#94A3B8]">{tpl.goal_template}</p>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3">
              <button
                type="button"
                onClick={() => onRunTemplate(tpl.goal_template)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#10B981]/20 px-3 py-1.5 text-[12px] font-semibold text-[#6EE7B7] hover:bg-[#10B981]/30"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Run Workflow</span>
              </button>
              {!tpl.is_builtin && (
                <button
                  type="button"
                  onClick={() => void handleDelete(tpl.template_id)}
                  className="rounded-lg border border-white/[0.08] p-1.5 text-[#FCA5A5] hover:bg-[#3D1215]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
