export type NavSection =
  | "command"
  | "activity"
  | "plan"
  | "approvals"
  | "history"
  | "inventory"
  | "predictive"
  | "memory"
  | "cx"
  | "finance"
  | "integrations"
  | "workflows"
  | "security"
  | "observability"
  | "analytics"
  | "settings"
  | "about";

export type RiskLevel = "low" | "medium" | "high" | "critical";
export type StepStatus = "pending" | "in_progress" | "completed" | "failed" | "skipped";
export type TaskStatus =
  | "pending"
  | "running"
  | "awaiting_approval"
  | "approved"
  | "rejected"
  | "cancelled"
  | "failed"
  | "completed";
export type AgentRole =
  | "planner"
  | "investigation"
  | "inventory"
  | "inventory_analysis"
  | "resolution"
  | "reviewer";

export interface HealthIntegrations {
  gemini_configured: boolean;
  gemini_model: string;
  mongodb_configured: boolean;
  brevo_configured?: boolean;
  langgraph_ready: boolean;
}

export interface ApiHealthResponse {
  status: string;
  service: string;
  environment: string;
  timestamp: string;
  integrations: HealthIntegrations;
}

export interface DatabaseHealthResponse {
  status: "ok" | "unconfigured" | "error";
  configured: boolean;
  connected: boolean;
  database: string;
  latency_ms: number | null;
  error: string | null;
}

export interface ExecutionStep {
  step_id: string;
  description: string;
  assigned_agent: AgentRole;
  status: StepStatus;
  risk_level: RiskLevel;
  notes: string | null;
}

export interface ExecutionPlan {
  summary: string;
  steps: ExecutionStep[];
}

export interface ShipmentEvent {
  tracking_number: string;
  timestamp: string;
  location: string;
  status: string;
  details: string;
  source: string;
}

export interface InvestigationFindings {
  order_id: string | null;
  order_found: boolean;
  order: Record<string, unknown> | null;
  tracking_number: string | null;
  shipment_events: ShipmentEvent[];
  summary: string;
  evidence_refs: string[];
}

export interface InventoryFindings {
  sku: string | null;
  in_stock: boolean;
  available_qty: number;
  item: Record<string, unknown> | null;
  summary: string;
  evidence_refs: string[];
}

export interface InventoryItemAnalysis {
  sku: string;
  name: string | null;
  warehouse: string;
  available_qty: number;
  reserved_qty: number;
  net_available: number;
  reorder_threshold: number;
  is_below_threshold?: boolean;
  stock_status: string;
  risk_level: RiskLevel;
  recommended_reorder_qty: number;
  missing_fields: string[];
  calculation_explanation: string;
}

export interface WarehouseInventorySummary {
  warehouse: string;
  total_skus: number;
  total_available_qty: number;
  total_reserved_qty: number;
  zero_stock_skus: string[];
  below_threshold_skus: string[];
}

export interface InventoryIntelligenceReport {
  total_skus_analyzed: number;
  zero_stock_count: number;
  low_stock_only_count?: number;
  below_threshold_count: number;
  sufficient_stock_count: number;
  missing_fields_count: number;
  reorder_formula?: string;
  items: InventoryItemAnalysis[];
  warehouse_comparison: WarehouseInventorySummary[];
  recommendations: string[];
  requires_human_approval: boolean;
  summary: string;
  evidence_refs: string[];
}

export type EmailDeliveryStatus =
  | "not_sent"
  | "sending"
  | "sent"
  | "failed"
  | "uncertain";

export interface EmailDraft {
  to_email: string;
  subject: string;
  body: string;
  requires_approval: boolean;
  sent: boolean;
  delivery_status?: EmailDeliveryStatus;
  provider?: string;
  provider_message_id?: string | null;
  provider_response?: Record<string, unknown> | null;
  sent_at?: string | null;
  last_error?: string | null;
  requires_investigation?: boolean;
  attempt_count?: number;
}

export interface ResolutionProposal {
  recommended_action: string;
  action_type: string;
  requires_external_action: boolean;
  email_draft: EmailDraft | null;
  rationale: string;
  evidence_refs: string[];
}

export interface ReviewVerdict {
  approved: boolean;
  risk_level: RiskLevel;
  unsupported_claims: string[];
  issues: string[];
  feedback: string;
}

export interface TaskDocument {
  task_id: string;
  goal: string;
  order_id: string | null;
  sku: string | null;
  status: TaskStatus;
  current_node: string;
  retry_count: number;
  max_retries: number;
  iteration_count: number;
  cancelled: boolean;
  requires_human_approval: boolean;
  approval_status: "not_required" | "pending" | "approved" | "rejected";
  approval_actor: string | null;
  approval_notes: string | null;
  persisted: boolean;
  plan: ExecutionPlan | null;
  investigation: InvestigationFindings | null;
  inventory: InventoryFindings | null;
  inventory_report: InventoryIntelligenceReport | null;
  resolution: ResolutionProposal | null;
  review: ReviewVerdict | null;
  error: string | null;
  created_at: string;
  updated_at: string;
}

export interface AgentEventLog {
  event_id: string;
  task_id: string;
  timestamp: string;
  actor_type: "agent" | "tool" | "system" | "human";
  actor_name: string;
  action: string;
  status: string;
  details: Record<string, unknown>;
}

export interface CreateTaskPayload {
  goal: string;
  order_id?: string;
  sku?: string;
  max_retries?: number;
}

export interface ToolInvocationTrace {
  tool_name: string;
  action: string;
  status: string;
  timestamp: string;
  details: Record<string, unknown>;
}

export interface AgentStageTrace {
  agent: AgentRole;
  status: string;
  started_at: string | null;
  ended_at: string | null;
  duration_ms: number | null;
  input_summary: string | null;
  output_summary: string | null;
  tools_invoked: ToolInvocationTrace[];
  evidence_sources: string[];
  attempts: number;
}

export interface AgentTransitionTrace {
  timestamp: string;
  from_agent: string;
  to_agent: string;
  reason: string;
  event_type: "transition" | "retry" | "replan" | "halt";
}

export interface ExecutionTraceResponse {
  task_id: string;
  goal: string;
  task_status: TaskStatus;
  persisted: boolean;
  created_at: string;
  updated_at: string;
  retry_count: number;
  max_retries: number;
  stages: AgentStageTrace[];
  transitions: AgentTransitionTrace[];
  ai_review: ReviewVerdict | null;
  human_approval: {
    requires_human_approval: boolean;
    approval_status: string;
    approval_actor: string | null;
    approval_notes: string | null;
    decided_at: string | null;
  };
  external_actions: {
    has_email_draft: boolean;
    email_draft: EmailDraft | null;
    email_events: AgentEventLog[];
  };
  events: AgentEventLog[];
}

export interface AgentStatusResponse {
  langgraph_ready: boolean;
  gemini_configured: boolean;
  gemini_model: string;
  mongodb_configured: boolean;
  nodes: string[];
}

export interface OperationalTask {
  id: string;
  title: string;
  agent_role: string;
  priority: "high" | "medium" | "low" | string;
  rationale: string;
  status: string;
  created_at: string;
}

export interface ActivityEvent {
  id: string;
  timestamp: string;
  source: "API" | "MongoDB" | "Gemini" | "LangGraph";
  level: "info" | "success" | "warning" | "error";
  message: string;
  detail?: string;
}
