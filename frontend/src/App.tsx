import { useCallback, useEffect, useState } from "react";
import { AboutPage } from "./components/AboutPage";
import { AdvancedAnalyticsPage } from "./components/AdvancedAnalyticsPage";
import { AnalyticsPage } from "./components/AnalyticsPage";
import { ApprovalCenterPage } from "./components/ApprovalCenterPage";
import { AuthFlow } from "./components/auth/AuthFlow";
import { CommandCenterPage } from "./components/CommandCenterPage";
import { CustomerExperiencePage } from "./components/CustomerExperiencePage";
import { ExecutionPlanPage } from "./components/ExecutionPlanPage";
import { FinancialIntelligencePage } from "./components/FinancialIntelligencePage";
import { Header } from "./components/Header";
import { IntegrationsPage } from "./components/IntegrationsPage";
import { InventoryIntelligencePage } from "./components/InventoryIntelligencePage";
import { LiveAgentActivityPage } from "./components/LiveAgentActivityPage";
import { MemoryPage } from "./components/MemoryPage";
import { PredictiveInventoryPage } from "./components/PredictiveInventoryPage";
import { SecurityPermissionsPage } from "./components/SecurityPermissionsPage";
import { SettingsPage } from "./components/SettingsPage";
import { Sidebar } from "./components/Sidebar";
import { TaskHistoryPage } from "./components/TaskHistoryPage";
import { WorkflowBuilderPage } from "./components/WorkflowBuilderPage";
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
    subtitle: "Dispatch natural-language goals to the LangGraph runtime.",
  },
  activity: {
    title: "Live Agent Activity",
    subtitle: "Interactive visual execution graph backed by GET /api/tasks/{task_id}/trace.",
  },
  plan: {
    title: "Execution Plan",
    subtitle: "Structured planner steps, agent assignments, and risk classification.",
  },
  approvals: {
    title: "Approval Center",
    subtitle: "Human-in-the-loop safety gate for Brevo emails and external actions.",
  },
  history: {
    title: "Task History",
    subtitle: `Persisted multi-agent task runs from ${API_BASE_URL}/api/tasks.`,
  },
  inventory: {
    title: "Inventory Intelligence",
    subtitle: "SKU-level stock risk, warehouse comparisons, and reorder calculations.",
  },
  predictive: {
    title: "Predictive Inventory",
    subtitle: "Demand forecasting, days remaining, dead-stock detection, and warehouse transfers.",
  },
  memory: {
    title: "Agent Memory",
    subtitle: "Persistent organization-scoped operational context with PII minimization.",
  },
  cx: {
    title: "Customer Experience",
    subtitle: "Complaint triage, sentiment detection, and policy-safe multilingual drafts.",
  },
  finance: {
    title: "Financial Intelligence",
    subtitle: "Recorded revenue, refunds, margins, and transparent anomaly indicators.",
  },
  integrations: {
    title: "Integrations",
    subtitle: "Modular business adapters, health probes, and webhook signature verification.",
  },
  workflows: {
    title: "Workflow Builder",
    subtitle: "Reusable multi-agent templates and organization workflow rules.",
  },
  security: {
    title: "Security & Permissions",
    subtitle: "RBAC roles, separation of duties, kill switch, and security audit trail.",
  },
  observability: {
    title: "Advanced Analytics",
    subtitle: "Agent latency, bottleneck detection, token telemetry, and deterministic replay.",
  },
  analytics: {
    title: "Analytics",
    subtitle: "Metrics derived strictly from persisted task execution records.",
  },
  settings: {
    title: "Settings",
    subtitle: "Runtime integration status, safety guardrails, and operator preferences.",
  },
  about: {
    title: "About AURA",
    subtitle: "Autonomous Unified Response Agent architecture, capabilities, and governance.",
  },
};

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

const AUTH_STORAGE_KEY = "aura_operator_email";

export function App() {
  const [operatorEmail, setOperatorEmail] = useState<string | null>(() => {
    return (
      window.localStorage.getItem(AUTH_STORAGE_KEY) ||
      window.sessionStorage.getItem(AUTH_STORAGE_KEY)
    );
  });
  const [authView, setAuthView] = useState<"login" | "register">("login");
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
  const hasRunningTask = tasks.some(
    (t) => t.status === "running" || t.status === "pending"
  );
  const section = SECTION_META[activeSection];

  const handleLoginSuccess = (email: string, rememberMe: boolean) => {
    if (rememberMe) {
      window.localStorage.setItem(AUTH_STORAGE_KEY, email);
    } else {
      window.sessionStorage.setItem(AUTH_STORAGE_KEY, email);
    }
    setOperatorEmail(email);
  };

  const handleRegisterSuccess = (
    _fullName: string,
    email: string,
    _organization: string
  ) => {
    window.localStorage.setItem(AUTH_STORAGE_KEY, email);
    setOperatorEmail(email);
  };

  const handleSignOut = () => {
    window.localStorage.removeItem(AUTH_STORAGE_KEY);
    window.sessionStorage.removeItem(AUTH_STORAGE_KEY);
    setOperatorEmail(null);
    setAuthView("login");
  };

  if (!operatorEmail) {
    return (
      <AuthFlow
        initialMode={authView}
        apiHealth={apiHealth}
        onLoginSuccess={handleLoginSuccess}
        onRegisterSuccess={handleRegisterSuccess}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#090D12] text-[#F1F5F9] lg:flex-row">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        apiHealth={apiHealth}
        dbHealth={dbHealth}
        pendingApprovalCount={pendingApprovalCount}
        hasRunningTask={hasRunningTask}
        operatorEmail={operatorEmail}
        onSignOut={handleSignOut}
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

        <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 p-6">
          {systemError && (
            <div className="rounded-md border border-[#EF4444]/40 bg-[#3D1215] px-4 py-3 text-xs text-[#FCA5A5]">
              Backend connection error: {systemError}
            </div>
          )}

          {activeSection === "command" && (
            <CommandCenterPage
              activeTask={activeTask}
              tasks={tasks}
              events={events}
              apiHealth={apiHealth}
              dbHealth={dbHealth}
              isSubmitting={isSubmitting}
              isCancelling={busyTaskId === activeTask?.task_id}
              error={submitError}
              onCreateTask={handleCreateTask}
              onCancelTask={(id) => handleCancel(id)}
              onSelectTask={(id) => setActiveTaskId(id)}
              onNavigateApprovals={() => setActiveSection("approvals")}
              onNavigateActivity={() => setActiveSection("activity")}
              onNavigateHistory={() => setActiveSection("history")}
              onNavigateInventory={() => setActiveSection("inventory")}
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
              onInspectTrace={(task) => {
                setActiveTaskId(task.task_id);
                setActiveSection("activity");
              }}
            />
          )}

          {activeSection === "history" && (
            <TaskHistoryPage
              tasks={tasks}
              activeTaskId={activeTask?.task_id ?? null}
              events={events}
              isLoading={isLoadingTasks}
              onSelectTask={(task) => setActiveTaskId(task.task_id)}
              onInspectTrace={(task) => {
                setActiveTaskId(task.task_id);
                setActiveSection("activity");
              }}
              onCancelTask={(id) => handleCancel(id)}
            />
          )}

          {activeSection === "inventory" && (
            <InventoryIntelligencePage
              tasks={tasks}
              activeTask={activeTask}
              isSubmitting={isSubmitting}
              onRunInventoryScan={() =>
                handleCreateTask(
                  "Identify products below reorder threshold or with zero available stock, compare stock across warehouses, and recommend reorder quantities. Do not modify inventory or place purchase orders."
                )
              }
            />
          )}

          {activeSection === "analytics" && (
            <AnalyticsPage tasks={tasks} persisted={persisted} />
          )}

          {activeSection === "memory" && <MemoryPage />}

          {activeSection === "predictive" && <PredictiveInventoryPage />}

          {activeSection === "integrations" && <IntegrationsPage />}

          {activeSection === "cx" && <CustomerExperiencePage />}

          {activeSection === "finance" && <FinancialIntelligencePage />}

          {activeSection === "security" && <SecurityPermissionsPage />}

          {activeSection === "observability" && (
            <AdvancedAnalyticsPage activeTask={activeTask} />
          )}

          {activeSection === "workflows" && (
            <WorkflowBuilderPage
              onRunTemplate={(goalText) => {
                setActiveSection("command");
                void handleCreateTask(goalText);
              }}
            />
          )}

          {activeSection === "settings" && (
            <SettingsPage
              apiHealth={apiHealth}
              dbHealth={dbHealth}
              operatorEmail={operatorEmail}
              isRefreshing={isRefreshing}
              onRefresh={() => void refreshAll()}
            />
          )}

          {activeSection === "about" && <AboutPage />}
        </main>
      </div>
    </div>
  );
}

export default App;
