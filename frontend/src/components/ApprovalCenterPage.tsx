import { useState } from "react";
import { Check, CheckCircle2, Mail, RefreshCw, Save, ShieldAlert, Square, X } from "lucide-react";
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
}

const EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

function isValidEmail(value: string): boolean {
  return EMAIL_REGEX.test(value.trim());
}

function EmailDeliveryBadge({ draft }: { draft: EmailDraft }) {
  const status = draft.delivery_status || (draft.sent ? "sent" : "not_sent");

  if (status === "sent" || draft.sent) {
    return (
      <span className="rounded border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
        SENT {draft.sent_at ? `· ${new Date(draft.sent_at).toLocaleString()}` : ""}
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="rounded border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-300">
        FAILED
      </span>
    );
  }
  if (status === "uncertain" || draft.requires_investigation) {
    return (
      <span className="rounded border border-orange-500/35 bg-orange-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-orange-300">
        UNCERTAIN · REQUIRES INVESTIGATION
      </span>
    );
  }
  return (
    <span className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-300">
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
}: ApprovalCenterPageProps) {
  const [actor, setActor] = useState("operator");
  const [notesByTask, setNotesByTask] = useState<Record<string, string>>({});
  const [recipientEdits, setRecipientEdits] = useState<Record<string, string>>({});
  const [savedNotices, setSavedNotices] = useState<Record<string, string>>({});

  const pendingTasks = tasks.filter((t) => t.status === "awaiting_approval");
  const decidedTasks = tasks.filter(
    (t) =>
      (t.requires_human_approval || t.approval_status !== "not_required") &&
      ["approved", "rejected", "cancelled"].includes(t.status)
  );

  const handleSaveRecipient = async (taskId: string, email: string) => {
    setSavedNotices((prev) => ({ ...prev, [taskId]: "" }));
    await onUpdateRecipient(taskId, email.trim(), actor.trim() || "operator");
    setSavedNotices((prev) => ({
      ...prev,
      [taskId]: `Recipient saved as ${email.trim()} (email not sent yet).`,
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <div>
          <span className="font-semibold">Human-in-the-Loop Brevo Gate:</span>{" "}
          You can edit and save the recipient email before approval without sending. Approving records operator sign-off and dispatches the validated email via Brevo. Rejected, cancelled, or unapproved tasks never send emails.
        </div>
      </div>

      {actionError && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          {actionError}
        </div>
      )}

      <div className="flex items-center gap-3 rounded-xl border border-[#1f262e] bg-[#13181f] px-4 py-3">
        <label className="text-xs font-medium text-zinc-400" htmlFor="operator-name">
          Operator Identity:
        </label>
        <input
          id="operator-name"
          type="text"
          value={actor}
          onChange={(e) => setActor(e.target.value)}
          className="rounded-md border border-[#242c35] bg-[#0b0e11] px-2.5 py-1 font-mono text-xs text-zinc-100 focus:border-emerald-500/60 focus:outline-none"
        />
      </div>

      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-zinc-100">
          Pending Human Approval ({pendingTasks.length})
        </h2>

        {pendingTasks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#26303a] bg-[#0e1217] p-10 text-center text-xs text-zinc-500">
            No tasks currently awaiting human approval.
          </div>
        ) : (
          pendingTasks.map((task) => {
            const isBusy = busyTaskId === task.task_id;
            const draft = task.resolution?.email_draft;
            const note = notesByTask[task.task_id] || "";
            const currentRecipient =
              recipientEdits[task.task_id] ?? draft?.to_email ?? "";
            const recipientValid = !draft || isValidEmail(currentRecipient);
            const recipientDirty =
              Boolean(draft) && currentRecipient.trim() !== draft?.to_email;
            const savedNotice = savedNotices[task.task_id];

            return (
              <article
                key={task.task_id}
                className="rounded-xl border border-amber-500/25 bg-[#13181f] p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={task.status} />
                      {task.review && <RiskBadge risk={task.review.risk_level} />}
                    </div>
                    <h3 className="mt-2 text-sm font-semibold text-zinc-100">
                      {task.goal}
                    </h3>
                    <p className="mt-0.5 font-mono text-[11px] text-zinc-500">
                      Task ID: {task.task_id}
                    </p>
                  </div>
                </div>

                {task.resolution && (
                  <div className="mt-4 rounded-lg border border-[#222a33] bg-[#0e1217] p-3.5 text-xs">
                    <div className="font-mono text-[10px] font-semibold text-emerald-400 uppercase">
                      Recommended Action
                    </div>
                    <p className="mt-1 text-zinc-200">
                      {task.resolution.recommended_action}
                    </p>
                  </div>
                )}

                {draft && (
                  <div className="mt-3 rounded-lg border border-[#222a33] bg-[#0e1217] p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                        <Mail className="h-3.5 w-3.5 text-emerald-400" />
                        Customer Email Draft
                      </span>
                      <EmailDeliveryBadge draft={draft} />
                    </div>

                    <div className="space-y-2.5">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <label
                          htmlFor={`recipient-${task.task_id}`}
                          className="w-16 shrink-0 font-mono text-[11px] text-zinc-400"
                        >
                          To:
                        </label>
                        <input
                          id={`recipient-${task.task_id}`}
                          type="email"
                          value={currentRecipient}
                          disabled={isBusy}
                          onChange={(e) => {
                            const val = e.target.value;
                            setRecipientEdits((prev) => ({
                              ...prev,
                              [task.task_id]: val,
                            }));
                            setSavedNotices((prev) => ({
                              ...prev,
                              [task.task_id]: "",
                            }));
                          }}
                          placeholder="customer@example.com"
                          className={`flex-1 rounded-md border bg-[#090c10] px-2.5 py-1.5 font-mono text-xs text-zinc-100 focus:outline-none ${
                            recipientValid
                              ? "border-[#242c35] focus:border-emerald-500/60"
                              : "border-rose-500/60 focus:border-rose-500"
                          }`}
                        />
                        <button
                          type="button"
                          disabled={isBusy || !recipientValid || !recipientDirty}
                          onClick={() =>
                            void handleSaveRecipient(task.task_id, currentRecipient)
                          }
                          className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Save className="h-3.5 w-3.5" />
                          <span>Save Recipient</span>
                        </button>
                      </div>

                      {!recipientValid && (
                        <p className="font-mono text-[11px] text-rose-400">
                          Enter a valid recipient email address before saving or approving.
                        </p>
                      )}

                      {savedNotice && (
                        <p className="inline-flex items-center gap-1.5 font-mono text-[11px] text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>{savedNotice}</span>
                        </p>
                      )}

                      <div className="font-mono text-[11px] text-zinc-400">
                        Subject: {draft.subject}
                      </div>
                    </div>

                    <pre className="mt-2.5 whitespace-pre-wrap rounded border border-[#1b222a] bg-[#090c10] p-3 font-sans text-xs leading-relaxed text-zinc-200">
                      {draft.body}
                    </pre>
                  </div>
                )}

                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    value={note}
                    onChange={(e) =>
                      setNotesByTask((prev) => ({
                        ...prev,
                        [task.task_id]: e.target.value,
                      }))
                    }
                    placeholder="Optional approval / rejection notes..."
                    className="flex-1 rounded-lg border border-[#242c35] bg-[#0b0e11] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500/60 focus:outline-none"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isBusy || !recipientValid}
                      onClick={() =>
                        void onApprove(
                          task.task_id,
                          actor.trim() || "operator",
                          note.trim() || undefined,
                          draft ? currentRecipient.trim() : undefined
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>
                        {isBusy
                          ? "Processing..."
                          : draft
                            ? `Approve & Send to ${currentRecipient.trim() || "recipient"}`
                            : "Approve"}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void onReject(
                          task.task_id,
                          actor.trim() || "operator",
                          note.trim() || undefined
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Reject</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void onCancel(
                          task.task_id,
                          actor.trim() || "operator",
                          note.trim() || undefined
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/60 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800 disabled:opacity-50"
                    >
                      <Square className="h-3 w-3" />
                      <span>Cancel</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </section>

      {decidedTasks.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-sm font-semibold text-zinc-300">
            Reviewed Decisions & Email Delivery ({decidedTasks.length})
          </h2>
          <div className="space-y-3">
            {decidedTasks.map((task) => {
              const draft = task.resolution?.email_draft;
              const isBusy = busyTaskId === task.task_id;
              const canSafeRetry =
                task.status === "approved" &&
                draft?.delivery_status === "failed" &&
                !draft.requires_investigation;

              return (
                <div
                  key={task.task_id}
                  className="rounded-xl border border-[#1f262e] bg-[#13181f] p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-zinc-100">
                        {task.goal}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-zinc-500">
                        Actor: {task.approval_actor || "operator"}
                        {task.approval_notes ? ` · "${task.approval_notes}"` : ""}
                        {draft ? ` · Final Recipient: ${draft.to_email}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={task.status} />
                      {draft && <EmailDeliveryBadge draft={draft} />}
                    </div>
                  </div>

                  {draft && (
                    <div className="mt-3 rounded-lg border border-[#222a33] bg-[#0e1217] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-zinc-400">
                        <span>
                          Final Recipient: <strong className="text-zinc-200">{draft.to_email}</strong> · Subject: {draft.subject}
                        </span>
                        {draft.provider_message_id && (
                          <span className="text-emerald-400">
                            Message ID: {draft.provider_message_id}
                          </span>
                        )}
                      </div>

                      <pre className="mt-2 whitespace-pre-wrap rounded border border-[#1b222a] bg-[#090c10] p-2.5 font-sans text-xs text-zinc-300">
                        {draft.body}
                      </pre>

                      {draft.last_error && (
                        <div className="mt-2 rounded border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 font-mono text-[11px] text-rose-300">
                          {draft.last_error}
                        </div>
                      )}

                      {canSafeRetry && (
                        <div className="mt-3 flex justify-end">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void onRetryEmail(
                                task.task_id,
                                actor.trim() || "operator"
                              )
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${isBusy ? "animate-spin" : ""}`}
                            />
                            <span>Safe Retry Email Delivery</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
