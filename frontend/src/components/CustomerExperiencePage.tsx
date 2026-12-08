import { useState } from "react";
import { MessageSquareHeart, Send, ShieldCheck } from "lucide-react";
import { apiJson } from "../lib/api";

interface TriageResult {
  triage_id: string;
  category: string;
  urgency: string;
  sentiment: string;
  escalation_recommended: boolean;
  recommended_action: string;
  rationale: string;
  language: string;
  draft_response: string | null;
  internal_notes_stripped: boolean;
  auto_sent: boolean;
}

export function CustomerExperiencePage() {
  const [message, setMessage] = useState("");
  const [orderId, setOrderId] = useState("");
  const [language, setLanguage] = useState("en");
  const [noEmails, setNoEmails] = useState(false);
  const [result, setResult] = useState<TriageResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleTriage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (message.trim().length < 3) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiJson<TriageResult>("/api/cx/triage", {
        method: "POST",
        body: JSON.stringify({
          customer_message: message.trim(),
          order_id: orderId.trim() || undefined,
          language,
          no_emails: noEmails,
        }),
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to triage complaint");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="animate-aura-enter space-y-6">
      <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5">
        <div className="flex items-center gap-2.5">
          <MessageSquareHeart className="h-5 w-5 text-[#10B981]" />
          <div>
            <h2 className="font-headline text-base font-semibold text-white">
              AI Customer Experience Triage
            </h2>
            <p className="text-[12px] text-[#94A3B8]">
              Classify complaint urgency & sentiment, verify order context, strip internal notes, and draft multilingual responses without auto-sending.
            </p>
          </div>
        </div>

        <form onSubmit={handleTriage} className="mt-5 space-y-4">
          <textarea
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Paste customer message or complaint..."
            className="w-full rounded-xl border border-white/[0.1] bg-[#070A09] px-3.5 py-2.5 text-[13px] text-white placeholder-[#64748B]"
          />

          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              placeholder="Order ID (optional, e.g. 1042)"
              className="rounded-xl border border-white/[0.1] bg-[#070A09] px-3 py-2 font-mono text-[12px] text-white placeholder-[#64748B]"
            />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="rounded-xl border border-white/[0.1] bg-[#070A09] px-3 py-2 text-[12px] text-white"
            >
              <option value="en">English (en)</option>
              <option value="es">Spanish (es)</option>
              <option value="fr">French (fr)</option>
              <option value="de">German (de)</option>
              <option value="hi">Hindi (hi)</option>
            </select>
            <label className="flex items-center gap-2 text-[12px] text-[#94A3B8]">
              <input
                type="checkbox"
                checked={noEmails}
                onChange={(e) => setNoEmails(e.target.checked)}
                className="accent-[#10B981]"
              />
              <span>Enforce no_emails (no draft)</span>
            </label>
            <button
              type="submit"
              disabled={loading || message.trim().length < 3}
              className="ml-auto inline-flex items-center gap-2 rounded-xl bg-[#86EFAC] px-4 py-2 text-[13px] font-semibold text-[#032215] hover:bg-[#A7F3D0] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{loading ? "Analyzing..." : "Triage Complaint"}</span>
            </button>
          </div>
        </form>
      </div>

      {error && (
        <div className="rounded-xl border border-[#EF4444]/40 bg-[#3D1215] px-4 py-3 text-[12px] text-[#FCA5A5]">
          {error}
        </div>
      )}

      {result && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5 space-y-3">
            <h3 className="font-headline text-[14px] font-semibold text-white">Triage Verdict</h3>
            <div className="flex flex-wrap gap-2 font-mono text-[11px]">
              <span className="rounded-full bg-[#121917] px-2.5 py-1 text-[#6EE7B7]">category: {result.category}</span>
              <span className="rounded-full bg-[#121917] px-2.5 py-1 text-[#FCD34D]">urgency: {result.urgency}</span>
              <span className="rounded-full bg-[#121917] px-2.5 py-1 text-[#FCA5A5]">sentiment: {result.sentiment}</span>
              <span className="rounded-full bg-[#121917] px-2.5 py-1 text-[#7DD3FC]">action: {result.recommended_action}</span>
            </div>
            <p className="text-[12px] text-[#CBD5E1]">{result.rationale}</p>
            <div className="flex items-center gap-2 text-[11px] text-[#6EE7B7]">
              <ShieldCheck className="h-4 w-4" />
              <span>Internal operational notes stripped • Auto-send disabled (requires approval)</span>
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5">
            <h3 className="font-headline text-[14px] font-semibold text-white">
              Customer Draft ({result.language.toUpperCase()})
            </h3>
            <pre className="mt-3 whitespace-pre-wrap rounded-xl border border-white/[0.07] bg-[#070A09] p-3.5 font-sans text-[12px] text-[#E2E8F0]">
              {result.draft_response || "No draft generated (no_emails restriction active)."}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
