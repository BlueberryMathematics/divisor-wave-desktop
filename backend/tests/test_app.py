import time

import pytest
from fastapi.testclient import TestClient

from app_backend.app import create_app
from app_backend.settings import Settings

TOKEN = "test-token"
AUTH = {"Authorization": f"Bearer {TOKEN}"}


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(Settings(token=TOKEN, data_dir=tmp_path))) as c:
        yield c


def test_health_is_public(client):
    assert client.get("/api/health").json() == {"status": "ok"}


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer nope"}])
def test_api_requires_token(client, headers):
    assert client.get("/api/system", headers=headers).status_code == 401


def test_system_info(client):
    info = client.get("/api/system", headers=AUTH).json()
    assert info["cpu_count"] >= 1
    assert info["python"].count(".") == 2


def test_cors_allows_the_tauri_origin(client):
    res = client.options(
        "/api/system",
        headers={"Origin": "tauri://localhost", "Access-Control-Request-Method": "GET"},
    )
    assert res.headers["access-control-allow-origin"] == "tauri://localhost"


def test_job_streams_progress_to_completion(client):
    job = client.post("/api/jobs", json={"label": "t", "steps": 3, "step_seconds": 0}, headers=AUTH).json()
    with client.stream("GET", f"/api/jobs/{job['id']}/events", headers=AUTH) as res:
        body = "".join(res.iter_text())
    assert body.rstrip().splitlines()[-2] == "event: end"
    assert '"state":"done"' in body
    assert '"progress":1.0' in body


def test_cancel_job(client):
    job = client.post("/api/jobs", json={"steps": 500, "step_seconds": 1}, headers=AUTH).json()
    assert client.delete(f"/api/jobs/{job['id']}", headers=AUTH).status_code == 204
    for _ in range(50):
        state = next(j["state"] for j in client.get("/api/jobs", headers=AUTH).json() if j["id"] == job["id"])
        if state == "cancelled":
            break
        time.sleep(0.02)
    assert state == "cancelled"


def test_unknown_job_is_404(client):
    assert client.delete("/api/jobs/missing", headers=AUTH).status_code == 404
