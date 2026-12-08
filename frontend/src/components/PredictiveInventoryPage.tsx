import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, TrendingUp } from "lucide-react";
import { apiJson } from "../lib/api";

interface PredictiveReport {
  forecast_available: boolean;
  status: string;
  data_period_days: number;
  minimum_required_days: number;
  methodology: string;
  assumptions: string[];
  missing_data: string[];
  total_skus_evaluated: number;
  items: {
    sku: string;
    warehouse: string;
    available_qty: number;
    net_available: number;
    forecast_available: boolean;
    estimated_days_remaining: number | null;
    stockout_risk: string;
    seasonal_trend: string;
    lead_time_reorder_qty: number | null;
    reason: string;
  }[];
  warehouse_transfers: {
    sku: string;
    from_warehouse: string;
    to_warehouse: string;
    suggested_qty: number;
  }[];
}

export function PredictiveInventoryPage() {
  const [report, setReport] = useState<PredictiveReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiJson<PredictiveReport>("/api/inventory/predictive");
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load predictive inventory");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReport();
  }, []);

  return (
    <div className="animate-aura-enter space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5">
        <div className="flex items-center gap-2.5">
          <TrendingUp className="h-5 w-5 text-[#10B981]" />
          <div>
            <h2 className="font-headline text-base font-semibold text-white">
              Predictive Inventory Intelligence
            </h2>
            <p className="text-[12px] text-[#94A3B8]">
              Demand forecasting, stockout risk, dead-stock detection, and read-only transfer recommendations.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadReport()}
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
          Evaluating sales history and stock snapshots...
        </div>
      ) : report ? (
        <>
          <div
            className={`rounded-2xl border p-5 ${
              report.forecast_available
                ? "border-[#10B981]/35 bg-[#063B2A]/35"
                : "border-[#F59E0B]/40 bg-[#2C1E08]/55"
            }`}
          >
            <div className="flex items-start gap-3">
              {report.forecast_available ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 text-[#10B981]" />
              ) : (
                <AlertTriangle className="mt-0.5 h-5 w-5 text-[#FCD34D]" />
              )}
              <div className="space-y-1.5">
                <div className="font-headline text-[14px] font-semibold text-white">
                  {report.forecast_available
                    ? `Forecasting Ready (${report.data_period_days} days observed)`
                    : "Forecasting Unavailable — Insufficient Historical Sales Data"}
                </div>
                <p className="text-[12px] text-[#CBD5E1]">{report.methodology}</p>
                {report.missing_data.length > 0 && (
                  <ul className="list-disc pl-4 text-[12px] text-[#FDE68A]">
                    {report.missing_data.map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5">
            <h3 className="font-headline text-[14px] font-semibold text-white">
              SKU Forecast & Coverage ({report.items.length})
            </h3>
            {report.items.length === 0 ? (
              <p className="mt-4 text-[12px] text-[#64748B]">
                No inventory items found in MongoDB.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-[12px]">
                  <thead>
                    <tr className="border-b border-white/[0.07] text-[10px] uppercase tracking-wider text-[#64748B]">
                      <th className="pb-2">SKU</th>
                      <th className="pb-2">Warehouse</th>
                      <th className="pb-2">Net Avail</th>
                      <th className="pb-2">Days Left</th>
                      <th className="pb-2">Risk</th>
                      <th className="pb-2">Trend</th>
                      <th className="pb-2">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {report.items.map((item, idx) => (
                      <tr key={`${item.sku}-${idx}`}>
                        <td className="py-2.5 font-mono text-[#6EE7B7]">{item.sku}</td>
                        <td className="py-2.5 text-[#CBD5E1]">{item.warehouse}</td>
                        <td className="py-2.5 font-mono text-white">{item.net_available}</td>
                        <td className="py-2.5 font-mono text-[#CBD5E1]">
                          {item.estimated_days_remaining !== null ? `${item.estimated_days_remaining}d` : "Unavailable"}
                        </td>
                        <td className="py-2.5 font-mono uppercase text-[#FCD34D]">{item.stockout_risk}</td>
                        <td className="py-2.5 text-[#94A3B8]">{item.seasonal_trend}</td>
                        <td className="max-w-xs truncate py-2.5 text-[11px] text-[#64748B]">{item.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
