import { useEffect, useState } from "react";
import { AlertCircle, DollarSign, RefreshCw, ShieldAlert } from "lucide-react";
import { apiJson } from "../lib/api";

interface FinanceSummary {
  data_available: boolean;
  status: string;
  message?: string;
  actual_recorded_figures: {
    transaction_count: number;
    gross_revenue: number;
    refunds_total: number;
    net_revenue: number;
    payment_success_rate: number | null;
    refund_rate: number | null;
  };
  margin_data_available: boolean;
  product_margins: {
    sku: string;
    unit_cost: number;
    selling_price: number;
    gross_margin: number;
    margin_pct: number;
  }[];
  suspicious_indicators: {
    rule: string;
    reason: string;
  }[];
}

export function FinancialIntelligencePage() {
  const [data, setData] = useState<FinanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiJson<FinanceSummary>("/api/finance/summary");
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load financial summary");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="animate-aura-enter space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5">
        <div className="flex items-center gap-2.5">
          <DollarSign className="h-5 w-5 text-[#10B981]" />
          <div>
            <h2 className="font-headline text-base font-semibold text-white">
              Financial Operations Intelligence
            </h2>
            <p className="text-[12px] text-[#94A3B8]">
              Actual recorded transaction figures, margin checks, and rule-based anomaly flags. Never fabricates missing financial data or executes unapproved refunds.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#121917] px-3 py-2 text-[12px] font-medium text-white hover:border-[#10B981]/40"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-[#EF4444]/40 bg-[#3D1215] px-4 py-3 text-[12px] text-[#FCA5A5]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-8 text-center text-[12px] text-[#94A3B8]">
          Loading financial records...
        </div>
      ) : data ? (
        <>
          {!data.data_available && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-white/[0.1] bg-[#0F1614] p-4 text-[12px] text-[#CBD5E1]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FCD34D]" />
              <span>{data.message || "No recorded financial transactions in database yet."}</span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-4">
              <div className="text-[11px] text-[#94A3B8]">Gross Revenue (Actual)</div>
              <div className="mt-1.5 font-headline text-2xl font-semibold text-white">
                ${data.actual_recorded_figures.gross_revenue.toFixed(2)}
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-4">
              <div className="text-[11px] text-[#94A3B8]">Refunds Total (Actual)</div>
              <div className="mt-1.5 font-headline text-2xl font-semibold text-[#FCA5A5]">
                ${data.actual_recorded_figures.refunds_total.toFixed(2)}
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-4">
              <div className="text-[11px] text-[#94A3B8]">Net Revenue (Actual)</div>
              <div className="mt-1.5 font-headline text-2xl font-semibold text-[#6EE7B7]">
                ${data.actual_recorded_figures.net_revenue.toFixed(2)}
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-4">
              <div className="text-[11px] text-[#94A3B8]">Payment Success Rate</div>
              <div className="mt-1.5 font-headline text-2xl font-semibold text-white">
                {data.actual_recorded_figures.payment_success_rate !== null
                  ? `${data.actual_recorded_figures.payment_success_rate}%`
                  : "N/A"}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5">
            <h3 className="flex items-center gap-2 font-headline text-[14px] font-semibold text-white">
              <ShieldAlert className="h-4 w-4 text-[#FCD34D]" />
              Suspicious Transaction Indicators ({data.suspicious_indicators.length})
            </h3>
            {data.suspicious_indicators.length === 0 ? (
              <p className="mt-3 text-[12px] text-[#64748B]">
                No rule-based anomalies flagged.
              </p>
            ) : (
              <ul className="mt-3 space-y-2 text-[12px] text-[#FDE68A]">
                {data.suspicious_indicators.map((ind, i) => (
                  <li key={i} className="rounded-xl border border-[#F59E0B]/30 bg-[#2C1E08]/40 px-3 py-2">
                    <span className="font-mono font-semibold">{ind.rule}: </span>
                    {ind.reason}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
