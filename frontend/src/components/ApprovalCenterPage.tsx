import { useState } from "react";
import { Check, CheckCircle2, Mail, RefreshCw, Save, ShieldCheck, Square, X } from "lucide-react";
import type { EmailDraft, TaskDocument } from "../types/aura";
import { RiskBadge, StatusBadge } from "./StatusBadge";

interface ApprovalCenterPageProps {
  tasks: TaskDocument[];
  busyTaskId: string | null;
  actionError: string | null;
  onUpdateRecipient: (taskId: string, toEmail: string, actor: string) => Promise<void>;
  onApprove: (
    taskId: string,
    actor: string,
    notes?: string,
    toEmail?: string
  ) => Promise<void>;
  onReject: (taskId: string, actor: string, notes?: string) => Promise<void>;
  onCancel: (taskId: string, actor: string, notes?: string) => Promise<void>;
  onRetryEmail: (taskId: string, actor: string) => Promise<void>;
  onInspectTrace: (task: TaskDocument) => void;
}

const EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

function isValidEmail(value: string): boolean {
  return EMAIL_REGEX.test(value.trim());
}

function EmailDeliveryBadge({ draft }: { draft: EmailDraft }) {
  const status = draft.delivery_status || (draft.sent ? "sent" : "not_sent");

  if (status === "sent" || draft.sent) {
    return (
      <span className="rounded-full border border-[#10B981]/30 bg-[#063B2A] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#6EE7B7]">
        SENT {draft.sent_at ? `· ${new Date(draft.sent_at).toLocaleString()}` : ""}
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="rounded-full border border-[#EF4444]/40 bg-[#3D1215] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#FCA5A5]">
        FAILED
      </span>
    );
  }
  if (status === "uncertain" || draft.requires_investigation) {
    return (
      <span className="rounded-full border border-[#F59E0B]/40 bg-[#3B2706] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[#FCD34D]">
        UNCERTAIN · REQUIRES INVESTIGATION
      </span>
    );
  }
  return (
    <span className="rounded-full border border-[#F59E0B]/30 bg-[#3B2706] px-2.5 py-0.5 font-mono text-[10px] text-[#FCD34D]">
      DRAFT · NOT SENT
    </span>
  );
}

export function ApprovalCenterPage({
  tasks,
  busyTaskId,
  actionError,
  onUpdateRecipient,
  onApprove,
  onReject,
  onCancel,
  onRetryEmail,
  onInspectTrace,
}: ApprovalCenterPageProps) {
  const [actor, setActor] = useState("operator");
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [notesByTask, setNotesByTask] = useState<Record<string, string>>({});
  const [recipientEdits, setRecipientEdits] = useState<Record<string, string>>({});
  const [savedNotices, setSavedNotices] = useState<Record<string, string>>({});

  const pendingTasks = tasks.filter((t) => t.status === "awaiting_approval");
  const decidedTasks = tasks.filter(
    (t) =>
      (t.requires_human_approval || t.approval_status !== "not_required") &&
      ["approved", "rejected", "cancelled"].includes(t.status)
  );

  const activeApprovalTask =
    pendingTasks.find((t) => t.task_id === selectedTaskId) ||
    decidedTasks.find((t) => t.task_id === selectedTaskId) ||
    pendingTasks[0] ||
    decidedTasks[0] ||
    null;

  const handleSaveRecipient = async (taskId: string, email: string) => {
    setSavedNotices((prev) => ({ ...prev, [taskId]: "" }));
    await onUpdateRecipient(taskId, email.trim(), actor.trim() || "operator");
    setSavedNotices((prev) => ({
      ...prev,
      [taskId]: `Recipient saved as ${email.trim()} (email not sent yet).`,
    }));
  };

  const draft = activeApprovalTask?.resolution?.email_draft ?? null;
  const currentRecipient = activeApprovalTask
    ? recipientEdits[activeApprovalTask.task_id] ?? draft?.to_email ?? ""
    : "";
  const recipientValid = !draft || isValidEmail(currentRecipient);
  const recipientDirty =
    Boolean(draft) && currentRecipient.trim() !== draft?.to_email;
  const savedNotice = activeApprovalTask
    ? savedNotices[activeApprovalTask.task_id]
    : "";
  const isBusy = activeApprovalTask
    ? busyTaskId === activeApprovalTask.task_id
    : false;
  const note = activeApprovalTask
    ? notesByTask[activeApprovalTask.task_id] || ""
    : "";
  const isPending = activeApprovalTask?.status === "awaiting_approval";
  const canSafeRetry =
    activeApprovalTask?.status === "approved" &&
    draft?.delivery_status === "failed" &&
    !draft.requires_investigation;

  return (
    <div className="animate-aura-enter space-y-6">
      <section className="space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h1 className="font-headline text-[24px] font-semibold tracking-tight text-[#F1F5F9]">
              Human-in-the-Loop Approval Center
            </h1>
            <p className="mt-1 text-[13px] text-[#94A3B8]">
              Review AI-staged external communications and reorder actions before execution.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 rounded-md border border-[#202B35] bg-[#111820] px-3 py-1.5">
              <span className="text-[11px] font-semibold text-[#94A3B8]">
                Operator:
              </span>
              <input
                type="text"
                value={actor}
                onChange={(e) => setActor(e.target.value)}
                className="w-28 bg-transparent font-mono text-[12px] text-[#F1F5F9] focus:outline-none"
              />
            </div>
            <span className="rounded-md border border-[#F59E0B]/30 bg-[#3B2706] px-3 py-1.5 font-mono text-[12px] text-[#FCD34D]">
              {pendingTasks.length} Awaiting Sign-off
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-md border border-[#10B981]/40 bg-[#111820] p-3.5">
          <ShieldCheck className="h-5 w-5 shrink-0 text-[#10B981]" />
          <p className="text-[13px] text-[#F1F5F9]">
            <strong className="font-semibold text-[#10B981]">
              Execution Safety Guarantee:
            </strong>{" "}
            AURA never sends customer emails via Brevo or modifies inventory without explicit human approval. You can edit the recipient before signing off.
          </p>
        </div>
      </section>

      {actionError && (
        <div className="rounded-md border border-[#EF4444]/40 bg-[#3D1215] px-4 py-2.5 text-xs text-[#FCA5A5]">
          {actionError}
        </div>
      )}

      <section className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        {/* Left 4 Cols: Queue */}
        <div className="space-y-4 xl:col-span-4">
          <h2 className="font-headline text-[15px] font-semibold text-[#F1F5F9]">
            Pending Queue ({pendingTasks.length})
          </h2>

          {pendingTasks.length === 0 ? (
            <div className="aura-card p-6 text-center text-xs text-[#94A3B8]">
              No tasks currently awaiting human approval.
            </div>
          ) : (
            <div className="space-y-2.5">
              {pendingTasks.map((t) => {
                const selected = t.task_id === activeApprovalTask?.task_id;
                return (
                  <button
                    key={t.task_id}
                    type="button"
                    onClick={() => setSelectedTaskId(t.task_id)}
                    className={`w-full rounded-md border p-4 text-left transition-all ${
                      selected
                        ? "border-[#10B981] bg-[#111820] ring-1 ring-[#10B981]/40"
                        : "border-[#202B35] bg-[#111820] hover:border-[#475569]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-[#10B981]">
                        {t.task_id.slice(0, 8)}
                      </span>
                      {t.review && <RiskBadge risk={t.review.risk_level} />}
                    </div>
                    <p className="mt-2 line-clamp-2 text-[13px] font-semibold text-[#F1F5F9]">
                      {t.goal}
                    </p>
                    {t.resolution?.email_draft && (
                      <p className="mt-1 truncate font-mono text-[11px] text-[#94A3B8]">
                        To: {t.resolution.email_draft.to_email}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {decidedTasks.length > 0 && (
            <div className="space-y-2 pt-2">
              <h3 className="font-headline text-[13px] font-semibold text-[#94A3B8]">
                Reviewed Decisions ({decidedTasks.length})
              </h3>
              <div className="space-y-2">
                {decidedTasks.slice(0, 6).map((t) => {
                  const selected = t.task_id === activeApprovalTask?.task_id;
                  return (
                    <button
                      key={t.task_id}
                      type="button"
                      onClick={() => setSelectedTaskId(t.task_id)}
                      className={`w-full rounded-md border p-3 text-left transition-colors ${
                        selected
                          ? "border-[#10B981] bg-[#18222C]"
                          : "border-[#202B35] bg-[#111820] hover:border-[#475569]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-[#94A3B8]">
                          {t.task_id.slice(0, 8)}
                        </span>
                        <StatusBadge status={t.status} />
                      </div>
                      <p className="mt-1 truncate text-[12px] text-[#F1F5F9]">
                        {t.goal}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right 8 Cols: Active Inspector */}
        <div className="xl:col-span-8">
          {!activeApprovalTask ? (
            <div className="aura-card p-12 text-center text-xs text-[#94A3B8]">
              Select a pending or reviewed task from the queue to inspect its resolution and email draft.
            </div>
          ) : (
            <div className="aura-card space-y-5 p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#202B35] pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-[12px] text-[#10B981]">
                      {activeApprovalTask.task_id.slice(0, 8)}
                    </span>
                    <StatusBadge status={activeApprovalTask.status} />
                    {draft && <EmailDeliveryBadge draft={draft} />}
                  </div>
                  <h2 className="mt-1.5 font-headline text-[16px] font-semibold text-[#F1F5F9]">
                    {activeApprovalTask.goal}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onInspectTrace(activeApprovalTask)}
                  className="rounded-md border border-[#202B35] bg-[#18222C] px-3 py-1.5 text-[12px] font-semibold text-[#F1F5F9] hover:bg-[#202B35]"
                >
                  View Agent Graph
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-md border border-[#202B35] bg-[#0D131A] p-4">
                  <span className="text-[11px] font-semibold text-[#10B981]">
                    AI Recommendation
                  </span>
                  <p className="mt-1.5 text-[13px] text-[#F1F5F9]">
                    {activeApprovalTask.resolution?.recommended_action ||
                      "No recommendation."}
                  </p>
                </div>
                <div className="rounded-md border border-[#202B35] bg-[#0D131A] p-4">
                  <span className="text-[11px] font-semibold text-[#94A3B8]">
                    Verified Evidence &amp; Review
                  </span>
                  <p className="mt-1.5 text-[12px] text-[#94A3B8]">
                    {activeApprovalTask.review?.feedback || "Reviewed by AI Safety."}
                  </p>
                  {activeApprovalTask.resolution?.evidence_refs && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {activeApprovalTask.resolution.evidence_refs.map((ref) => (
                        <span
                          key={ref}
                          className="rounded border border-[#202B35] bg-[#06090D] px-1.5 py-0.5 font-mono text-[10px] text-[#6EE7B7]"
                        >
                          {ref}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {draft && (
                <div className="space-y-3 border-t border-[#202B35] pt-4">
                  <div className="flex items-center justify-between">
                    <h3 className="inline-flex items-center gap-2 font-headline text-[14px] font-semibold text-[#F1F5F9]">
                      <Mail className="h-4 w-4 text-[#10B981]" />
                      Customer Email Draft
                    </h3>
                    <span className="font-mono text-[11px] text-[#94A3B8]">
                      Provider: Brevo Transactional API
                    </span>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <label
                      htmlFor={`recipient-${activeApprovalTask.task_id}`}
                      className="w-20 shrink-0 text-[12px] font-semibold text-[#94A3B8]"
                    >
                      Recipient:
                    </label>
                    <input
                      id={`recipient-${activeApprovalTask.task_id}`}
                      type="email"
                      value={currentRecipient}
                      disabled={isBusy || !isPending}
                      onChange={(e) => {
                        const val = e.target.value;
                        setRecipientEdits((prev) => ({
                          ...prev,
                          [activeApprovalTask.task_id]: val,
                        }));
                        setSavedNotices((prev) => ({
                          ...prev,
                          [activeApprovalTask.task_id]: "",
                        }));
                      }}
                      className={`flex-1 rounded-md border bg-[#06090D] px-3 py-2 font-mono text-[12px] text-[#F1F5F9] focus:outline-none ${
                        recipientValid
                          ? "border-[#202B35] focus:border-[#10B981]"
                          : "border-[#EF4444]"
                      }`}
                    />
                    {isPending && (
                      <button
                        type="button"
                        disabled={isBusy || !recipientValid || !recipientDirty}
                        onClick={() =>
                          void handleSaveRecipient(
                            activeApprovalTask.task_id,
                            currentRecipient
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#10B981]/35 bg-[#063B2A] px-3 py-2 text-[12px] font-semibold text-[#6EE7B7] hover:bg-[#10B981]/20 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Save className="h-3.5 w-3.5" />
                        <span>Save Recipient</span>
                      </button>
                    )}
                  </div>

                  {!recipientValid && (
                    <p className="font-mono text-[11px] text-[#FCA5A5]">
                      Enter a valid email address before saving or approving.
                    </p>
                  )}

                  {savedNotice && (
                    <p className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#6EE7B7]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{savedNotice}</span>
                    </p>
                  )}

                  <div className="rounded-md border border-[#202B35] bg-[#06090D] p-3 font-mono text-[12px] text-[#94A3B8]">
                    Subject: <span className="text-[#F1F5F9]">{draft.subject}</span>
                  </div>

                  <pre className="whitespace-pre-wrap rounded-md border border-[#202B35] bg-[#06090D] p-3.5 font-sans text-[13px] leading-relaxed text-[#F1F5F9]">
                    {draft.body}
                  </pre>

                  {draft.last_error && (
                    <div className="rounded-md border border-[#EF4444]/40 bg-[#3D1215] px-3 py-2 font-mono text-[11px] text-[#FCA5A5]">
                      {draft.last_error}
                    </div>
                  )}
                </div>
              )}

              {isPending ? (
                <div className="space-y-3 border-t border-[#202B35] pt-4">
                  <input
                    type="text"
                    value={note}
                    onChange={(e) =>
                      setNotesByTask((prev) => ({
                        ...prev,
                        [activeApprovalTask.task_id]: e.target.value,
                      }))
                    }
                    placeholder="Optional operator notes..."
                    className="w-full rounded-md border border-[#202B35] bg-[#06090D] px-3 py-2 text-[12px] text-[#F1F5F9] placeholder-[#94A3B8]/60 focus:border-[#10B981] focus:outline-none"
                  />
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <span className="font-mono text-[11px] text-[#94A3B8]">
                      External action is BLOCKED until approved.
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void onCancel(
                            activeApprovalTask.task_id,
                            actor.trim() || "operator",
                            note.trim() || undefined
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#202B35] bg-[#18222C] px-3 py-2 text-[12px] font-semibold text-[#94A3B8] hover:text-[#F1F5F9] disabled:opacity-50"
                      >
                        <Square className="h-3 w-3" />
                        <span>Cancel</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void onReject(
                            activeApprovalTask.task_id,
                            actor.trim() || "operator",
                            note.trim() || undefined
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#EF4444]/40 bg-[#3D1215] px-4 py-2 text-[12px] font-semibold text-[#FCA5A5] hover:bg-[#EF4444] hover:text-[#2D0606] disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>Reject Action</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || !recipientValid}
                        onClick={() =>
                          void onApprove(
                            activeApprovalTask.task_id,
                            actor.trim() || "operator",
                            note.trim() || undefined,
                            draft ? currentRecipient.trim() : undefined
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#10B981] px-4 py-2 text-[12px] font-semibold text-[#002113] hover:bg-[#6EE7B7] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>
                          {isBusy
                            ? "Processing..."
                            : draft
                              ? `Approve & Send to ${currentRecipient.trim()}`
                              : "Approve Action"}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#202B35] pt-4 font-mono text-[11px] text-[#94A3B8]">
                  <span>
                    Decision by {activeApprovalTask.approval_actor || "operator"}
                    {draft ? ` · Final Recipient: ${draft.to_email}` : ""}
                  </span>
                  {canSafeRetry && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void onRetryEmail(
                          activeApprovalTask.task_id,
                          actor.trim() || "operator"
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#F59E0B]/40 bg-[#3B2706] px-3 py-1.5 font-sans text-xs font-semibold text-[#FCD34D] hover:bg-[#F59E0B]/20 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${isBusy ? "animate-spin" : ""}`}
                      />
                      <span>Safe Retry Email Delivery</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
