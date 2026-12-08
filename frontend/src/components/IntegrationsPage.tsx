import { useEffect, useState } from "react";
import { CheckCircle2, Plug, RefreshCw, ShieldAlert } from "lucide-react";
import { apiJson } from "../lib/api";

interface IntegrationItem {
  provider: string;
  display_name: string;
  category: string;
  configured: boolean;
  connected: boolean;
  is_demo: boolean;
  status: string;
  required_env_vars: string[];
  setup_guide: string;
}

export function IntegrationsPage() {
  const [items, setItems] = useState<IntegrationItem[]>([]);
  const [testing, setTesting] = useState<string | null>(null);
  const [testMessage, setTestMessage] = useState<string | null>(null);

  const load = async () => {
    const res = await apiJson<{ integrations: IntegrationItem[] }>("/api/integrations");
    setItems(res.integrations);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleTest = async (provider: string) => {
    setTesting(provider);
    setTestMessage(null);
    try {
      const res = await apiJson<{ display_name: string; status: string; error?: string }>(
        `/api/integrations/${provider}/test`,
        { method: "POST" }
      );
      setTestMessage(`${res.display_name}: ${res.status}${res.error ? ` — ${res.error}` : ""}`);
      await load();
    } finally {
      setTesting(null);
    }
  };

  return (
    <div className="animate-aura-enter space-y-6">
      <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5">
        <div className="flex items-center gap-2.5">
          <Plug className="h-5 w-5 text-[#10B981]" />
          <div>
            <h2 className="font-headline text-base font-semibold text-white">
              Business Integrations Registry
            </h2>
            <p className="text-[12px] text-[#94A3B8]">
              Server-side credentials only. Unconfigured providers honestly report unconfigured status; seeded shipment adapter is labeled as demonstration data.
            </p>
          </div>
        </div>
        {testMessage && (
          <div className="mt-4 rounded-xl border border-white/[0.1] bg-[#101715] px-4 py-2.5 font-mono text-[12px] text-[#CBD5E1]">
            {testMessage}
          </div>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => (
          <div key={item.provider} className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-headline text-[14px] font-semibold text-white">
                  {item.display_name}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[10px] ${
                    item.is_demo
                      ? "bg-[#0B2942] text-[#7DD3FC]"
                      : item.connected
                        ? "bg-[#063B2A] text-[#6EE7B7]"
                        : "bg-[#1E293B] text-[#94A3B8]"
                  }`}
                >
                  {item.connected ? <CheckCircle2 className="h-3 w-3" /> : <ShieldAlert className="h-3 w-3" />}
                  {item.status}
                </span>
              </div>
              <p className="mt-2 text-[12px] leading-relaxed text-[#94A3B8]">{item.setup_guide}</p>
              {item.required_env_vars.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {item.required_env_vars.map((env) => (
                    <span
                      key={env}
                      className="rounded border border-white/[0.08] bg-[#070A09] px-1.5 py-0.5 font-mono text-[10px] text-[#64748B]"
                    >
                      {env}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={testing === item.provider}
              onClick={() => void handleTest(item.provider)}
              className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#121917] px-3 py-2 text-[12px] font-medium text-white hover:border-[#10B981]/40 disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{testing === item.provider ? "Testing..." : "Test Connection"}</span>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
