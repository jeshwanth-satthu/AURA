import { useCallback, useEffect, useState } from "react";
import { Archive, BrainCircuit, Plus, Search, ShieldCheck, Trash2 } from "lucide-react";
import { apiJson } from "../lib/api";

interface MemoryItem {
  memory_id: string;
  memory_type: string;
  title: string;
  content: string;
  provenance: string;
  confidence: number;
  verified_fact: boolean;
  archived: boolean;
  updated_at: string;
}

export function MemoryPage() {
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [query, setQuery] = useState("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [memoryType, setMemoryType] = useState("long_term");
  const [verifiedFact, setVerifiedFact] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMemories = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (query.trim()) {
        const res = await apiJson<{ results: { item: MemoryItem }[] }>(
          `/api/memory/search?q=${encodeURIComponent(query.trim())}`
        );
        setMemories(res.results.map((r) => r.item));
      } else {
        const res = await apiJson<{ memories: MemoryItem[] }>("/api/memory");
        setMemories(res.memories);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load memories");
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    void loadMemories();
  }, [loadMemories]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    setError(null);
    try {
      await apiJson<MemoryItem>("/api/memory", {
        method: "POST",
        body: JSON.stringify({
          memory_type: memoryType,
          title: title.trim(),
          content: content.trim(),
          verified_fact: verifiedFact,
        }),
      });
      setTitle("");
      setContent("");
      setVerifiedFact(false);
      await loadMemories();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create memory");
    }
  };

  const handleArchive = async (id: string) => {
    await apiJson(`/api/memory/${id}/archive`, { method: "POST" });
    await loadMemories();
  };

  const handleDelete = async (id: string) => {
    await apiJson(`/api/memory/${id}`, { method: "DELETE" });
    await loadMemories();
  };

  return (
    <div className="animate-aura-enter space-y-6">
      <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BrainCircuit className="h-5 w-5 text-[#10B981]" />
            <div>
              <h2 className="font-headline text-base font-semibold text-white">
                Persistent Agent Memory
              </h2>
              <p className="text-[12px] text-[#94A3B8]">
                Organization-scoped operational context with PII minimization and keyword fallback retrieval. Never overrides safety policies.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-white/[0.1] bg-[#070A09] px-3 py-1.5">
            <Search className="h-3.5 w-3.5 text-[#64748B]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search memory..."
              className="bg-transparent text-[12px] text-white placeholder-[#64748B] focus:outline-none"
            />
          </div>
        </div>

        <form onSubmit={handleCreate} className="mt-5 grid gap-3 border-t border-white/[0.07] pt-5 md:grid-cols-12">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Memory title (e.g. Carrier SLA rule)"
            className="rounded-xl border border-white/[0.1] bg-[#070A09] px-3 py-2 text-[12px] text-white placeholder-[#64748B] md:col-span-3"
          />
          <input
            type="text"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Operational pattern or verified business preference..."
            className="rounded-xl border border-white/[0.1] bg-[#070A09] px-3 py-2 text-[12px] text-white placeholder-[#64748B] md:col-span-5"
          />
          <select
            value={memoryType}
            onChange={(e) => setMemoryType(e.target.value)}
            className="rounded-xl border border-white/[0.1] bg-[#070A09] px-3 py-2 text-[12px] text-white md:col-span-2"
          >
            <option value="long_term">Long Term</option>
            <option value="preference">Preference</option>
            <option value="pattern">Pattern</option>
            <option value="verified_fact">Verified Fact</option>
            <option value="short_term">Short Term</option>
          </select>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#86EFAC] px-3 py-2 text-[12px] font-semibold text-[#032215] hover:bg-[#A7F3D0] md:col-span-2"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Store Memory</span>
          </button>

          <label className="flex items-center gap-2 text-[11px] text-[#94A3B8] md:col-span-12">
            <input
              type="checkbox"
              checked={verifiedFact}
              onChange={(e) => setVerifiedFact(e.target.checked)}
              className="accent-[#10B981]"
            />
            <span>Mark as operator-verified business fact</span>
          </label>
        </form>
      </div>

      {error && (
        <div className="rounded-xl border border-[#EF4444]/40 bg-[#3D1215] px-4 py-3 text-[12px] text-[#FCA5A5]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-8 text-center text-[12px] text-[#94A3B8]">
          Loading persistent memories...
        </div>
      ) : memories.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/[0.1] bg-[#0B100E] p-8 text-center text-[12px] text-[#64748B]">
          No memories stored for this organization yet.
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {memories.map((m) => (
            <div key={m.memory_id} className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-headline text-[14px] font-semibold text-white">
                      {m.title}
                    </span>
                    {m.verified_fact && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#10B981]/35 bg-[#063B2A] px-2 py-0.5 font-mono text-[10px] text-[#6EE7B7]">
                        <ShieldCheck className="h-3 w-3" />
                        Verified
                      </span>
                    )}
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-[#64748B]">
                    {m.memory_type} • provenance: {m.provenance} • confidence: {Math.round(m.confidence * 100)}%
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleArchive(m.memory_id)}
                    title="Archive"
                    className="rounded-lg border border-white/[0.08] p-1.5 text-[#94A3B8] hover:text-white"
                  >
                    <Archive className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(m.memory_id)}
                    title="Delete"
                    className="rounded-lg border border-white/[0.08] p-1.5 text-[#FCA5A5] hover:bg-[#3D1215]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <p className="mt-3 text-[12px] leading-relaxed text-[#CBD5E1]">{m.content}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
