import { useCallback, useEffect, useState } from "react";
import { AnalyticsPage } from "./components/AnalyticsPage";
import { ApprovalCenterPage } from "./components/ApprovalCenterPage";
import { CommandCenterPage } from "./components/CommandCenterPage";
import { ExecutionPlanPage } from "./components/ExecutionPlanPage";
import { Header } from "./components/Header";
import { LiveAgentActivityPage } from "./components/LiveAgentActivityPage";
import { Sidebar } from "./components/Sidebar";
import { TaskHistoryPage } from "./components/TaskHistoryPage";
import {
  API_BASE_URL,
  approveTask,
  cancelTask,
  createMultiAgentTask,
  fetchApiHealth,
  fetchDatabaseHealth,
  getTaskEvents,
  getTaskTrace,
  listMultiAgentTasks,
  rejectTask,
  retryTaskEmail,
  updateEmailRecipient,
} from "./lib/api";
import type {
  AgentEventLog,
  ApiHealthResponse,
  DatabaseHealthResponse,
  ExecutionTraceResponse,
  NavSection,
  TaskDocument,
} from "./types/aura";

const SECTION_META: Record<NavSection, { title: string; subtitle: string }> = {
  command: {
    title: "Command Center",
    subtitle: "Dispatch natural-language goals to the 5-agent LangGraph runtime.",
  },
  activity: {
    title: "Live Agent Activity",
    subtitle: "Real-time agent & tool execution logs from GET /api/tasks/{task_id}/events.",
  },
  plan: {
    title: "Execution Plan",
    subtitle: "Structured planner steps, agent assignments, and risk classification.",
  },
  approvals: {
    title: "Approval Center",
    subtitle: "Human-in-the-loop safety gate for customer communications and external actions.",
  },
  history: {
    title: "Task History",
    subtitle: `Persisted multi-agent task runs from ${API_BASE_URL}/api/tasks.`,
  },
  analytics: {
    title: "Operations Analytics",
    subtitle: "Metrics derived strictly from persisted task execution records.",
  },
};

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function App() {
  const [activeSection, setActiveSection] = useState<NavSection>("command");
  const [apiHealth, setApiHealth] = useState<ApiHealthResponse | null>(null);
  const [dbHealth, setDbHealth] = useState<DatabaseHealthResponse | null>(null);
  const [tasks, setTasks] = useState<TaskDocument[]>([]);
  const [persisted, setPersisted] = useState(false);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [events, setEvents] = useState<AgentEventLog[]>([]);
  const [trace, setTrace] = useState<ExecutionTraceResponse | null>(null);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingTasks, setIsLoadingTasks] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPollingEvents, setIsPollingEvents] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  const [systemError, setSystemError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);

  const activeTask =
    tasks.find((t) => t.task_id === activeTaskId) || tasks[0] || null;

  const refreshAll = useCallback(async () => {
    setIsRefreshing(true);
    setIsLoadingTasks(true);
    setSystemError(null);

    try {
      const [health, db, taskList] = await Promise.all([
        fetchApiHealth(),
        fetchDatabaseHealth(),
        listMultiAgentTasks(),
      ]);
      setApiHealth(health);
      setDbHealth(db);
      setPersisted(taskList.persisted);
      setTasks(taskList.tasks);
      setActiveTaskId((prev) => prev || taskList.tasks[0]?.task_id || null);
      setLastCheckedAt(nowTimeLabel());
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Backend unreachable";
      setSystemError(msg);
    } finally {
      setIsRefreshing(false);
      setIsLoadingTasks(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const loadEventsForTask = useCallback(async (taskId: string) => {
    setIsPollingEvents(true);
    setEventsError(null);
    try {
      const [eventsRes, traceRes] = await Promise.all([
        getTaskEvents(taskId),
        getTaskTrace(taskId),
      ]);
      setEvents(eventsRes.events);
      setTrace(traceRes);
    } catch (err) {
      setEventsError(
        err instanceof Error ? err.message : "Failed to load task execution trace"
      );
    } finally {
      setIsPollingEvents(false);
    }
  }, []);

  useEffect(() => {
    if (!activeTask) {
      setEvents([]);
      setTrace(null);
      return;
    }
    void loadEventsForTask(activeTask.task_id);

    if (activeTask.status === "running" || activeTask.status === "pending") {
      const timer = window.setInterval(() => {
        void loadEventsForTask(activeTask.task_id);
      }, 2500);
      return () => window.clearInterval(timer);
    }
    return undefined;
  }, [activeTask?.task_id, activeTask?.status, loadEventsForTask]);

  const upsertTaskInList = (updated: TaskDocument) => {
    setTasks((prev) => {
      const exists = prev.some((t) => t.task_id === updated.task_id);
      if (!exists) return [updated, ...prev];
      return prev.map((t) => (t.task_id === updated.task_id ? updated : t));
    });
    setActiveTaskId(updated.task_id);
  };

  const handleCreateTask = async (
    goal: string,
    orderId?: string,
    sku?: string
  ) => {
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const created = await createMultiAgentTask({
        goal,
        order_id: orderId,
        sku,
      });
      upsertTaskInList(created);
      await loadEventsForTask(created.task_id);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Failed to execute task"
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateRecipient = async (
    taskId: string,
    toEmail: string,
    actor: string
  ) => {
    setBusyTaskId(taskId);
    setActionError(null);
    try {
      const updated = await updateEmailRecipient(taskId, toEmail, actor);
      upsertTaskInList(updated);
      await loadEventsForTask(taskId);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to update recipient"
      );
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleApprove = async (
    taskId: string,
    actor: string,
    notes?: string,
    toEmail?: string
  ) => {
    setBusyTaskId(taskId);
    setActionError(null);
    try {
      const updated = await approveTask(taskId, actor, notes, toEmail);
      upsertTaskInList(updated);
      await loadEventsForTask(taskId);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to approve task"
      );
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleReject = async (taskId: string, actor: string, notes?: string) => {
    setBusyTaskId(taskId);
    setActionError(null);
    try {
      const updated = await rejectTask(taskId, actor, notes);
      upsertTaskInList(updated);
      await loadEventsForTask(taskId);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to reject task"
      );
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleCancel = async (taskId: string, actor = "operator", notes?: string) => {
    setBusyTaskId(taskId);
    setActionError(null);
    try {
      const updated = await cancelTask(taskId, actor, notes);
      upsertTaskInList(updated);
      await loadEventsForTask(taskId);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to cancel task"
      );
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleRetryEmail = async (taskId: string, actor = "operator") => {
    setBusyTaskId(taskId);
    setActionError(null);
    try {
      const updated = await retryTaskEmail(taskId, actor);
      upsertTaskInList(updated);
      await loadEventsForTask(taskId);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to retry email delivery"
      );
    } finally {
      setBusyTaskId(null);
    }
  };

  const pendingApprovalCount = tasks.filter(
    (t) => t.status === "awaiting_approval"
  ).length;
  const section = SECTION_META[activeSection];

  return (
    <div className="flex min-h-screen bg-[#0b0e11] text-zinc-100">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        apiHealth={apiHealth}
        dbHealth={dbHealth}
        pendingApprovalCount={pendingApprovalCount}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          title={section.title}
          subtitle={section.subtitle}
          apiHealth={apiHealth}
          isRefreshing={isRefreshing}
          lastCheckedAt={lastCheckedAt}
          onRefresh={() => void refreshAll()}
        />

        <main className="flex-1 space-y-6 p-6">
          {systemError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              Backend connection error: {systemError}
            </div>
          )}

          {activeSection === "command" && (
            <CommandCenterPage
              activeTask={activeTask}
              geminiConfigured={apiHealth?.integrations.gemini_configured ?? false}
              isSubmitting={isSubmitting}
              isCancelling={busyTaskId === activeTask?.task_id}
              error={submitError}
              onCreateTask={handleCreateTask}
              onCancelTask={(id) => handleCancel(id)}
              onNavigateApprovals={() => setActiveSection("approvals")}
            />
          )}

          {activeSection === "activity" && (
            <LiveAgentActivityPage
              activeTask={activeTask}
              tasks={tasks}
              trace={trace}
              events={events}
              isPolling={isPollingEvents}
              eventsError={eventsError}
              onSelectTask={(taskId) => setActiveTaskId(taskId)}
              onRefreshEvents={() => {
                if (activeTask) void loadEventsForTask(activeTask.task_id);
              }}
            />
          )}

          {activeSection === "plan" && (
            <ExecutionPlanPage activeTask={activeTask} />
          )}

          {activeSection === "approvals" && (
            <ApprovalCenterPage
              tasks={tasks}
              busyTaskId={busyTaskId}
              actionError={actionError}
              onUpdateRecipient={handleUpdateRecipient}
              onApprove={handleApprove}
              onReject={handleReject}
              onCancel={handleCancel}
              onRetryEmail={handleRetryEmail}
            />
          )}

          {activeSection === "history" && (
            <TaskHistoryPage
              tasks={tasks}
              activeTaskId={activeTask?.task_id ?? null}
              isLoading={isLoadingTasks}
              onSelectTask={(task) => {
                setActiveTaskId(task.task_id);
                setActiveSection("command");
              }}
              onInspectTrace={(task) => {
                setActiveTaskId(task.task_id);
                setActiveSection("activity");
              }}
              onCancelTask={(id) => handleCancel(id)}
            />
          )}

          {activeSection === "analytics" && (
            <AnalyticsPage tasks={tasks} persisted={persisted} />
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
