# AURA 2.0 Architecture Audit & Upgrade Roadmap

> **Phase 0 Deliverable** — Audited against the existing AURA repository (`c:\Users\jeshw\OneDrive\Desktop\AURA`).  
> **Baseline Status:** `43 passed` backend tests (`backend/.venv/Scripts/pytest.exe -q`), frontend production build passing (`tsc -b && vite build`).

---

## 1. Current Codebase Inventory

### Backend (`backend/app/`)
| Layer | Existing Files | Current Capabilities |
| --- | --- | --- |
| **Config & Entry** | `main.py`, `core/config.py` | FastAPI lifespan, CORS, Pydantic `Settings` (`MONGODB_URI`, `GEMINI_API_KEY`, `BREVO_API_KEY`) |
| **Database** | `db/mongodb.py`, `db/task_repository.py` | Async Motor client (`aura_ops`), `agent_tasks` and `agent_events` collections with in-memory fallback when DB is disconnected |
| **Models** | `models/task.py` | `TaskDocument`, `ActionRestrictions`, `ExecutionPlan`, `InvestigationFindings`, `InventoryFindings`, `InventoryIntelligenceReport`, `ResolutionProposal`, `ReviewVerdict`, `AgentEventLog`, `ExecutionTraceResponse` |
| **LangGraph Engine** | `agents/engine.py`, `agents/state.py`, `agents/graph.py` | Typed `MultiAgentState` & `AgentContext`; sequential conditional graph across 6 nodes; cancellation & bounded reviewer->resolution retry |
| **Agent Nodes** | `agents/nodes/{planner,investigation,inventory,inventory_analysis,resolution,reviewer,common}.py` | Goal decomposition, restriction extraction, order + seeded shipment lookup, catalog inventory risk, email drafting, policy compliance review |
| **Tools** | `tools/{policy,orders,inventory,inventory_analytics,shipment}.py` | Deterministic regex restriction/communication detector, MongoDB order/inventory lookups, deterministic zero-stock/below-threshold/reorder math, `SeededShipmentTrackingAdapter` |
| **Services** | `services/{gemini_service,brevo_service,trace_service}.py` | Server-side `google-genai` wrapper with retry/fallback model, Brevo transactional email sender, persisted trace builder |
| **API Routes** | `api/routes/{health,agents,tasks}.py` | `/api/health`, `/api/health/database`, `/api/agents/*`, `/api/tasks` CRUD, `/events`, `/trace`, `/approve`, `/reject`, `/cancel`, `/retry-email`, `/email-recipient` |

### Frontend (`frontend/src/`)
| Layer | Existing Files | Current Capabilities |
| --- | --- | --- |
| **App & Client** | `App.tsx`, `lib/api.ts`, `types/aura.ts` | Polling-based task/trace/health sync, typed API client, `NavSection` routing |
| **Auth / Landing** | `components/auth/{AuthFlow,LandingPage,AuthSplitLayout,LoginPage,RegisterPage}.tsx` | Split-layout auth UI, Demo Access, floating-pill SaaS Landing Page (currently client-side session only) |
| **Operations UI** | `CommandCenterPage`, `LiveAgentActivityPage`, `ApprovalCenterPage`, `TaskHistoryPage`, `InventoryIntelligencePage`, `AnalyticsPage`, `ExecutionPlanPage`, `SettingsPage`, `AboutPage` | Command dispatch, React Flow execution graph (`@xyflow/react`), Brevo approval gate, SKU risk report |

---

## 2. Gap Analysis & Architectural Risks

1. **No Backend Authentication, RBAC, or Multi-Tenant Isolation (High Risk)**
   - `AuthFlow.tsx` currently stores `aura_operator_email` in `localStorage`/`sessionStorage` without backend verification, password hashing, JWT/cookie sessions, or `org_id` scoping.
   - **Risk:** Anyone hitting `/api/tasks` directly bypasses RBAC, separation of duties, and tenant boundaries.
2. **Sequential-Only LangGraph Topology**
   - `_route_after_planner` in `engine.py` routes sequentially (`planner -> investigation -> inventory -> resolution -> reviewer`). Independent investigation and inventory subtasks cannot run concurrently.
3. **Partial Failure Recovery & No Idempotency Keys**
   - `GeminiService` handles transient 429/503 retries and fallback models, but there is no unified failure taxonomy across tools/integrations, no circuit breaker state, and no idempotency key store preventing duplicate Brevo/external sends.
4. **No Persistent Agent Memory**
   - Context from completed tasks, verified facts, and operator preferences is not stored or retrieved across tasks.
5. **Deterministic-Only Inventory (3 Demo SKUs)**
   - `inventory_analytics.py` computes current stock risk accurately, but lacks historical sales ingestion, demand forecasting, days-of-inventory, dead-stock detection, and explicit "insufficient historical data" guards.
6. **Missing Customer Experience, Financial Intelligence, & Real Integrations**
   - No complaint triage/sentiment/multilingual CX agent, no financial reporting/margin/anomaly module, and no modular adapter registry for Shopify, WooCommerce, Shiprocket, Stripe, Razorpay, WhatsApp, or Slack.
7. **Polling-Only Observability & Missing Usage/Cost Telemetry**
   - No SSE stream (`/events/stream`), no correlation IDs across requests/nodes/tools, no Gemini token/cost capture, and no deterministic execution replay endpoint.

---

## 3. Dependency Map Across Modules

```text
Phase 1: Foundations (Auth, RBAC, Org/Tenant Scoping, Config, Audit, Idempotency, Correlation IDs)
   ├──▶ Phase 2A: Self-Healing & Circuit Breakers (Module 3)
   ├──▶ Phase 2B: Persistent Agent Memory scoped by org_id (Module 1)
   ├──▶ Phase 2C: Parallel LangGraph Orchestration + Idempotency (Module 2)
   ├──▶ Phase 3: Predictive Inventory (M4), CX Agent (M6), Financial Intelligence (M8)
   ├──▶ Phase 4: Real-World Business Integration Adapters (M5)
   └──▶ Phase 5: SSE Observability, Cost Metrics, Replay, Custom Workflows & UI (M9, M10)
```

---

## 4. Phased Implementation Plan

### Phase 1 — Security, Multi-Tenancy & Foundations (Modules 7 & 10 Core)
- **Backend Files to Add/Update:**
  - `app/core/config.py`, `backend/.env.example`: Add `JWT_SECRET_KEY`, `JWT_ALGORITHM`, `ACCESS_TOKEN_EXPIRE_MINUTES`, `DEMO_ACCESS_ENABLED`, integration placeholders.
  - `app/core/security.py` (new): PBKDF2-HMAC-SHA256 / bcrypt password hashing, JWT creation/verification, `RequestContext` dependency (`user_id`, `org_id`, `role`), RBAC (`owner`, `admin`, `ops_manager`, `operator`, `viewer`), and backward-compatible single-org default migration (`default_org`) so existing 43 tests & single-org DB records remain intact.
  - `app/models/auth.py`, `app/models/governance.py` (new): User, Organization, ApprovalPolicy, AuditEntry, KillSwitch, IdempotencyRecord models.
  - `app/db/indexes.py` (new) + `db/mongodb.py`: Create indexes on `agent_tasks` (`org_id`, `task_id`, `created_at`), `agent_events` (`task_id`, `org_id`, `timestamp`), `users`, `approval_policies`, `idempotency_keys`, `audit_logs`.
  - `app/api/routes/auth.py`, `app/api/routes/security.py` (new): `/api/auth/login`, `/api/auth/register`, `/api/auth/demo`, `/api/auth/me`, `/api/security/policies`, `/api/security/kill-switch`, `/api/security/users`, `/api/security/audit`.
  - `app/api/routes/tasks.py`: Enforce tenant isolation, RBAC checks, separation-of-duties on `/approve`, kill-switch check, and idempotency keys on external execution.
- **Acceptance Criteria:** Cross-tenant access returns 403/404; viewer cannot create/approve tasks; creator cannot self-approve restricted actions when policy requires separation of duties; kill switch blocks external actions; all existing 43 tests pass.

### Phase 2 — Agent Intelligence: Memory, Parallel LangGraph & Self-Healing (Modules 1, 2, 3)
- **Backend Files to Add/Update:**
  - `app/models/memory.py`, `app/services/memory_service.py`, `app/api/routes/memory.py` (new): Short-term vs long-term memory in `agent_memories`, keyword/relevance + optional embedding retrieval, provenance/confidence/TTL, PII minimization, CRUD + archive, and safety rule that memory never overrides `ActionRestrictions`.
  - `app/services/resilience.py` (new): Failure classifier (`transient`, `permanent`, `quota`, `configuration`, `permission`, `validation`, `external`), bounded exponential backoff + jitter, per-integration circuit breakers, retry/replan history tracking.
  - `app/agents/state.py`, `app/agents/engine.py`: Support parallel LangGraph fan-out (`planner -> [investigation, inventory]` concurrently when independent, synchronizing at `resolution`), per-branch status/duration/error tracking, and parallel-safe cancellation/timeouts.
- **Acceptance Criteria:** Concurrent branch execution verified in tests; memory retrieval logged in trace without overriding restrictions; circuit breaker opens on repeated failures; Gemini quota error avoids blind retries.

### Phase 3 — Business Intelligence Modules (Modules 4, 6, 8)
- **Backend Files to Add/Update:**
  - `app/tools/predictive_inventory.py`, `app/api/routes/inventory.py` (new): Demand forecasting from `sales_history` (explicitly reporting `forecast_available=false` and required fields when historical data is insufficient — never fabricating forecasts from the 3 demo SKUs), days-of-inventory, dead-stock detection, warehouse transfer suggestions.
  - `app/agents/nodes/customer_experience.py`, `app/tools/cx_triage.py`, `app/api/routes/cx.py` (new): Complaint classification (category, urgency, sentiment), verified order lookup, policy-grounded multilingual draft generation, internal-note stripping, no auto-send without approval.
  - `app/tools/financial_analytics.py`, `app/api/routes/finance.py` (new): Revenue/refund/payment success reporting, margin analysis (only when cost & price exist), transparent rule-based anomaly flags, strict separation of actuals vs AI estimates.
- **Acceptance Criteria:** Insufficient sales/financial data returns honest `unavailable` states with clear data requirements; CX drafts strip internal notes and honor `no_emails`.

### Phase 4 — Real-World Business Integrations (Module 5)
- **Backend Files to Add/Update:**
  - `app/integrations/base.py`, `app/integrations/registry.py`, `app/integrations/adapters/{shopify,woocommerce,shiprocket,stripe,razorpay,whatsapp,slack}.py`, `app/api/routes/integrations.py` (new): Common adapter interface, health checks, rate-limit/timeout handling, HMAC webhook signature verification, clear "unconfigured / setup guide" state when credentials are absent, preserving `SeededShipmentTrackingAdapter` labeled as demonstration data.
- **Acceptance Criteria:** Unconfigured adapters never report `connected: true`; webhook signature verification rejects invalid signatures.

### Phase 5 — Observability, Custom Workflows & AURA 2.0 Frontend (Modules 9, 10 + UI)
- **Backend Files to Add/Update:**
  - `app/services/observability_service.py`, `app/api/routes/observability.py`, `app/api/routes/workflows.py` (new): SSE stream `/api/tasks/{id}/events/stream` (with polling fallback), Gemini token & documented cost tracking, correlation IDs, bottleneck detection, deterministic replay (zero external side effects), org settings & custom workflow templates.
- **Frontend Files to Add/Update:**
  - `types/aura.ts`, `lib/api.ts`, `Sidebar.tsx`, `App.tsx`
  - Upgrade existing: `CommandCenterPage`, `LiveAgentActivityPage` + `ExecutionGraph` (parallel branch edges & failure recovery panel), `ApprovalCenterPage` (policy & separation-of-duties visibility), `InventoryIntelligencePage`, `AnalyticsPage`.
  - Add new pages: `MemoryPage`, `PredictiveInventoryPage`, `IntegrationsPage`, `CustomerExperiencePage`, `FinancialIntelligencePage`, `SecurityPermissionsPage`, `AdvancedAnalyticsPage`, `WorkflowBuilderPage`.

### Phase 6 — Full Verification & Documentation
- Run full backend `pytest` suite covering all 43+ existing tests and new module/security/cross-tenant/idempotency/replay tests.
- Run `cd frontend; npm run build` (`tsc -b && vite build`).
- Update `README.md`, integration setup docs, and `.env.example`, and deliver the final 10-point implementation report.
