import type {
  AgentEventLog,
  ApiHealthResponse,
  CreateTaskPayload,
  DatabaseHealthResponse,
  ExecutionTraceResponse,
  TaskDocument,
} from "../types/aura";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, "") || "http://localhost:8000";

async function parseJsonSafe<T>(res: Response): Promise<T> {
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Invalid JSON response (${res.status}): ${text.slice(0, 140)}`);
  }
}

async function extractError(res: Response, fallback: string): Promise<string> {
  try {
    const body = await parseJsonSafe<{ detail?: string }>(res);
    return body.detail || `${fallback} (HTTP ${res.status})`;
  } catch {
    return `${fallback} (HTTP ${res.status})`;
  }
}

export async function fetchApiHealth(): Promise<ApiHealthResponse> {
  const res = await fetch(`${API_BASE_URL}/api/health`);
  if (!res.ok) {
    throw new Error(await extractError(res, "Health check failed"));
  }
  return parseJsonSafe<ApiHealthResponse>(res);
}

export async function fetchDatabaseHealth(): Promise<DatabaseHealthResponse> {
  const res = await fetch(`${API_BASE_URL}/api/health/database`);
  return parseJsonSafe<DatabaseHealthResponse>(res);
}

export async function listMultiAgentTasks(limit = 50): Promise<{
  persisted: boolean;
  tasks: TaskDocument[];
}> {
  const res = await fetch(`${API_BASE_URL}/api/tasks?limit=${limit}`);
  if (!res.ok) {
    throw new Error(await extractError(res, "Failed to list tasks"));
  }
  return parseJsonSafe<{ persisted: boolean; tasks: TaskDocument[] }>(res);
}

export async function createMultiAgentTask(
  payload: CreateTaskPayload
): Promise<TaskDocument> {
  const res = await fetch(`${API_BASE_URL}/api/tasks`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await extractError(res, "Failed to execute task"));
  }
  return parseJsonSafe<TaskDocument>(res);
}

export async function getMultiAgentTask(taskId: string): Promise<TaskDocument> {
  const res = await fetch(`${API_BASE_URL}/api/tasks/${encodeURIComponent(taskId)}`);
  if (!res.ok) {
    throw new Error(await extractError(res, "Failed to fetch task"));
  }
  return parseJsonSafe<TaskDocument>(res);
}

export async function getTaskEvents(
  taskId: string
): Promise<{ task_id: string; events: AgentEventLog[] }> {
  const res = await fetch(
    `${API_BASE_URL}/api/tasks/${encodeURIComponent(taskId)}/events`
  );
  if (!res.ok) {
    throw new Error(await extractError(res, "Failed to fetch task events"));
  }
  return parseJsonSafe<{ task_id: string; events: AgentEventLog[] }>(res);
}

export async function getTaskTrace(
  taskId: string
): Promise<ExecutionTraceResponse> {
  const res = await fetch(
    `${API_BASE_URL}/api/tasks/${encodeURIComponent(taskId)}/trace`
  );
  if (!res.ok) {
    throw new Error(await extractError(res, "Failed to fetch execution trace"));
  }
  return parseJsonSafe<ExecutionTraceResponse>(res);
}

export async function updateEmailRecipient(
  taskId: string,
  toEmail: string,
  actor = "operator"
): Promise<TaskDocument> {
  const res = await fetch(
    `${API_BASE_URL}/api/tasks/${encodeURIComponent(taskId)}/email-recipient`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to_email: toEmail, actor }),
    }
  );
  if (!res.ok) {
    throw new Error(await extractError(res, "Failed to update email recipient"));
  }
  return parseJsonSafe<TaskDocument>(res);
}

export async function approveTask(
  taskId: string,
  actor = "operator",
  notes?: string,
  toEmail?: string
): Promise<TaskDocument> {
  const res = await fetch(
    `${API_BASE_URL}/api/tasks/${encodeURIComponent(taskId)}/approve`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        actor,
        notes: notes || null,
        to_email: toEmail || null,
      }),
    }
  );
  if (!res.ok) {
    throw new Error(await extractError(res, "Failed to approve task"));
  }
  return parseJsonSafe<TaskDocument>(res);
}

export async function rejectTask(
  taskId: string,
  actor = "operator",
  notes?: string
): Promise<TaskDocument> {
  const res = await fetch(
    `${API_BASE_URL}/api/tasks/${encodeURIComponent(taskId)}/reject`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actor, notes: notes || null }),
    }
  );
  if (!res.ok) {
    throw new Error(await extractError(res, "Failed to reject task"));
  }
  return parseJsonSafe<TaskDocument>(res);
}

export async function cancelTask(
  taskId: string,
  actor = "operator",
  notes?: string
): Promise<TaskDocument> {
  const res = await fetch(
    `${API_BASE_URL}/api/tasks/${encodeURIComponent(taskId)}/cancel`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actor, notes: notes || null }),
    }
  );
  if (!res.ok) {
    throw new Error(await extractError(res, "Failed to cancel task"));
  }
  return parseJsonSafe<TaskDocument>(res);
}

export async function retryTaskEmail(
  taskId: string,
  actor = "operator",
  notes?: string
): Promise<TaskDocument> {
  const res = await fetch(
    `${API_BASE_URL}/api/tasks/${encodeURIComponent(taskId)}/retry-email`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actor, notes: notes || null }),
    }
  );
  if (!res.ok) {
    throw new Error(await extractError(res, "Failed to retry email delivery"));
  }
  return parseJsonSafe<TaskDocument>(res);
}

// ─── AURA 2.0 Enterprise APIs ──────────────────────────────────────────────

function authHeaders(): Record<string, string> {
  const token =
    window.localStorage.getItem("aura_auth_token") ||
    window.sessionStorage.getItem("aura_auth_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function apiJson<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...authHeaders(),
      ...(options.headers as Record<string, string> | undefined),
    },
  });
  if (!res.ok) {
    throw new Error(await extractError(res, `Request failed: ${path}`));
  }
  return parseJsonSafe<T>(res);
}

export { API_BASE_URL };
