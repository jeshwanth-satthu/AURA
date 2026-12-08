# AURA — Autonomous Multi-Agent Operations Platform

AURA is a full-stack multi-agent operations platform built with **React + Vite + TypeScript + Tailwind CSS**, **Python + FastAPI**, **Google Gemini API** (backend-only), **MongoDB Atlas**, and **LangGraph**.

---

## Architecture

```text
AURA/
├── backend/
│   ├── app/
│   │   ├── agents/        # LangGraph state & compiled multi-agent graph
│   │   ├── api/routes/    # /api/health, /api/health/database, /api/agents/*
│   │   ├── core/          # Pydantic settings & environment configuration
│   │   ├── db/            # Async MongoDB Atlas manager (Motor)
│   │   ├── services/      # Server-side Gemini API integration (google-genai)
│   │   └── main.py        # FastAPI application entrypoint
│   ├── tests/             # Pytest suite
│   ├── .env.example
│   ├── pytest.ini
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/    # Sidebar, Header, SystemHealthPanel, TaskBoard, AgentActivityPanel
│   │   ├── lib/           # Typed API client
│   │   ├── types/         # TypeScript interfaces
│   │   └── App.tsx
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   └── vite.config.ts
└── .gitignore
```

---

## Prerequisites (Windows)

- **Python 3.10+** (`python --version`)
- **Node.js 20+** and **npm** (`node --version`, `npm --version`)
- **MongoDB Atlas** cluster URI (optional for initial boot, required for `/api/health/database` to report `connected: true` and for task persistence)
- **Google Gemini API Key** (optional for initial boot, required for `POST /api/agents/plan`)

---

## Windows Setup Instructions

### 1. Backend Setup (PowerShell)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `backend\.env` and set your credentials (never commit `.env`):
- `MONGODB_URI` — your MongoDB Atlas connection string
- `MONGODB_DB_NAME` — database name (default: `aura_ops`)
- `GEMINI_API_KEY` — your Google Gemini API key (kept strictly on the backend)
- `GEMINI_MODEL` — default `gemini-2.5-flash`

Start the FastAPI server:

```powershell
.\.venv\Scripts\uvicorn.exe app.main:app --reload --host 0.0.0.0 --port 8000
```

### 2. Frontend Setup (PowerShell)

Open a new PowerShell terminal:

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

The dashboard will be available at `http://localhost:5173`.

---

## API Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | API status, Gemini config status, MongoDB config status, LangGraph readiness |
| `GET` | `/api/health/database` | Live MongoDB Atlas `ping` check with latency (`503` if unconfigured or unreachable) |
| `GET` | `/api/agents/status` | LangGraph node topology and integration readiness |
| `GET` | `/api/agents/tasks` | List persisted operational tasks from MongoDB |
| `POST` | `/api/agents/plan` | Decompose an operational objective via Gemini and validate via LangGraph |

---

## Running Tests & Builds

### Backend Tests

```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
```

### Frontend Typecheck & Production Build

```powershell
cd frontend
npm run build
```
