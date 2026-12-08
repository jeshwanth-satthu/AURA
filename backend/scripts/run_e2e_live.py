"""Live end-to-end integration test against real MongoDB Atlas and Gemini API."""

import asyncio
import json
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient

from app.main import create_app


GOAL = (
    "Investigate delayed order #1042, identify the reason, "
    "check replacement stock, and prepare a customer response."
)


def run_live_e2e() -> None:
    """Execute POST /api/tasks against live MongoDB Atlas + Gemini API."""
    app = create_app()
    with TestClient(app) as client:
        # 1. Verify health & DB connectivity
        health_res = client.get("/api/health")
        db_res = client.get("/api/health/database")

        print("=== HEALTH CHECKS ===")
        print("GET /api/health:", health_res.status_code, health_res.json())
        print("GET /api/health/database:", db_res.status_code, db_res.json())

        # 2. Submit real end-to-end goal
        print("\n=== POST /api/tasks ===")
        create_res = client.post("/api/tasks", json={"goal": GOAL})
        print("Status Code:", create_res.status_code)
        task_data = create_res.json()
        print(json.dumps(task_data, indent=2))

        if create_res.status_code == 201:
            task_id = task_data["task_id"]
            # 3. Verify persisted task retrieval
            get_res = client.get(f"/api/tasks/{task_id}")
            print("\n=== GET /api/tasks/{task_id} ===")
            print("Status Code:", get_res.status_code, "persisted:", get_res.json().get("persisted"))

            # 4. Verify persisted agent & tool events
            events_res = client.get(f"/api/tasks/{task_id}/events")
            print("\n=== GET /api/tasks/{task_id}/events ===")
            print("Status Code:", events_res.status_code)
            print(json.dumps(events_res.json(), indent=2))


if __name__ == "__main__":
    run_live_e2e()
