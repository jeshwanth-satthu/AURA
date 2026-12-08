const STATUS_STYLES: Record<string, string> = {
  completed: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  approved: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  awaiting_approval: "border-amber-500/35 bg-amber-500/10 text-amber-300",
  pending: "border-zinc-700 bg-zinc-800/60 text-zinc-300",
  running: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  in_progress: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  rejected: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  failed: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  cancelled: "border-zinc-600 bg-zinc-800/80 text-zinc-400",
};

const RISK_STYLES: Record<string, string> = {
  low: "border-emerald-500/25 bg-emerald-500/10 text-emerald-300",
  medium: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  high: "border-orange-500/30 bg-orange-500/10 text-orange-300",
  critical: "border-rose-500/35 bg-rose-500/15 text-rose-300",
};

export function StatusBadge({ status }: { status: string }) {
  const style =
    STATUS_STYLES[status] || "border-zinc-700 bg-zinc-800/60 text-zinc-300";
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[10px] font-medium uppercase ${style}`}
    >
      {status.replace(/_/g, " ")}
    </span>
  );
}

export function RiskBadge({ risk }: { risk: string }) {
  const style =
    RISK_STYLES[risk] || "border-zinc-700 bg-zinc-800/60 text-zinc-300";
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[10px] font-medium uppercase ${style}`}
    >
      RISK: {risk}
    </span>
  );
}
