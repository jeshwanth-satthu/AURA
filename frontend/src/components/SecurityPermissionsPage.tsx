import { useEffect, useState } from "react";
import { AlertTriangle, Lock, Shield, ShieldCheck } from "lucide-react";
import { apiJson } from "../lib/api";

interface PermissionsPayload {
  current_role: string;
  org_id: string;
  permissions: string[];
}

interface PolicyPayload {
  require_separation_of_duties: boolean;
  approval_expiry_hours: number;
  high_risk_financial_threshold: number;
}

interface KillSwitchPayload {
  enabled: boolean;
  reason: string | null;
}

interface AuditEntry {
  audit_id: string;
  action: string;
  actor_email: string | null;
  outcome: string;
  timestamp: string;
}

export function SecurityPermissionsPage() {
  const [perms, setPerms] = useState<PermissionsPayload | null>(null);
  const [policy, setPolicy] = useState<PolicyPayload | null>(null);
  const [killSwitch, setKillSwitch] = useState<KillSwitchPayload | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [authRequiredMsg, setAuthRequiredMsg] = useState<string | null>(null);

  const load = async () => {
    setAuthRequiredMsg(null);
    try {
      const [pRes, polRes, ksRes, aRes] = await Promise.all([
        apiJson<PermissionsPayload>("/api/security/permissions"),
        apiJson<PolicyPayload>("/api/security/policies"),
        apiJson<KillSwitchPayload>("/api/security/kill-switch"),
        apiJson<{ audit_logs: AuditEntry[] }>("/api/security/audit"),
      ]);
      setPerms(pRes);
      setPolicy(polRes);
      setKillSwitch(ksRes);
      setAuditLogs(aRes.audit_logs);
    } catch (err) {
      setAuthRequiredMsg(
        err instanceof Error
          ? `${err.message} (Sign in via /api/auth/login or /api/auth/register for RBAC admin controls.)`
          : "Authentication required for security controls."
      );
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleToggleKillSwitch = async () => {
    if (!killSwitch) return;
    const updated = await apiJson<KillSwitchPayload>("/api/security/kill-switch", {
      method: "PUT",
      body: JSON.stringify({
        enabled: !killSwitch.enabled,
        reason: !killSwitch.enabled ? "Operator emergency pause" : "Resumed by operator",
      }),
    });
    setKillSwitch(updated);
    await load();
  };

  const handleToggleSoD = async () => {
    if (!policy) return;
    const updated = await apiJson<PolicyPayload>("/api/security/policies", {
      method: "PUT",
      body: JSON.stringify({
        require_separation_of_duties: !policy.require_separation_of_duties,
      }),
    });
    setPolicy(updated);
    await load();
  };

  return (
    <div className="animate-aura-enter space-y-6">
      <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5">
        <div className="flex items-center gap-2.5">
          <Shield className="h-5 w-5 text-[#10B981]" />
          <div>
            <h2 className="font-headline text-base font-semibold text-white">
              Security, RBAC & Enterprise Governance
            </h2>
            <p className="text-[12px] text-[#94A3B8]">
              Role-based access control, separation of duties, emergency kill switch, and immutable security audit trail.
            </p>
          </div>
        </div>
      </div>

      {authRequiredMsg ? (
        <div className="rounded-2xl border border-[#F59E0B]/35 bg-[#2C1E08]/45 p-5 text-[13px] text-[#FDE68A]">
          <div className="flex items-center gap-2 font-semibold">
            <Lock className="h-4 w-4" />
            <span>Authenticated Session Required</span>
          </div>
          <p className="mt-1.5 text-[12px] text-[#CBD5E1]">{authRequiredMsg}</p>
        </div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5">
              <div className="text-[11px] uppercase tracking-wider text-[#64748B]">Current Role</div>
              <div className="mt-2 font-headline text-xl font-semibold text-[#6EE7B7]">
                {perms?.current_role || "—"}
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {perms?.permissions.slice(0, 6).map((p) => (
                  <span key={p} className="rounded bg-[#121917] px-1.5 py-0.5 font-mono text-[10px] text-[#94A3B8]">
                    {p}
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5">
              <div className="text-[11px] uppercase tracking-wider text-[#64748B]">Separation of Duties</div>
              <div className="mt-2 font-headline text-xl font-semibold text-white">
                {policy?.require_separation_of_duties ? "Enforced" : "Standard"}
              </div>
              <button
                type="button"
                onClick={() => void handleToggleSoD()}
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] bg-[#121917] px-3 py-1.5 text-[12px] font-medium text-white hover:border-[#10B981]/40"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#10B981]" />
                <span>Toggle Separation Policy</span>
              </button>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5">
              <div className="text-[11px] uppercase tracking-wider text-[#64748B]">Emergency Kill Switch</div>
              <div className={`mt-2 font-headline text-xl font-semibold ${killSwitch?.enabled ? "text-[#FCA5A5]" : "text-[#6EE7B7]"}`}>
                {killSwitch?.enabled ? "PAUSED (ACTIVE)" : "Disengaged"}
              </div>
              <button
                type="button"
                onClick={() => void handleToggleKillSwitch()}
                className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-[#EF4444]/40 bg-[#3D1215]/70 px-3 py-1.5 text-[12px] font-semibold text-[#FCA5A5] hover:bg-[#3D1215]"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>{killSwitch?.enabled ? "Disable Kill Switch" : "Engage Kill Switch"}</span>
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0B100E] p-5">
            <h3 className="font-headline text-[14px] font-semibold text-white">
              Security Audit Trail ({auditLogs.length})
            </h3>
            <div className="mt-3 space-y-2">
              {auditLogs.slice(0, 12).map((entry) => (
                <div key={entry.audit_id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#070A09] px-3.5 py-2 text-[12px]">
                  <span className="font-mono text-[#6EE7B7]">{entry.action}</span>
                  <span className="text-[#CBD5E1]">{entry.actor_email || "system"}</span>
                  <span className="font-mono text-[11px] text-[#64748B]">{entry.outcome} • {entry.timestamp}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
