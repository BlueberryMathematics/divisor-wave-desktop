import os
import stat
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app_backend.app import create_app
from app_backend.prototype import Run, RunRequest, apply_event, build_prompt, slugify
from app_backend.settings import Settings

TOKEN = "test-token"
AUTH = {"Authorization": f"Bearer {TOKEN}"}


def test_slugify():
    assert slugify("A kanban board, for my agent tasks!") == "a-kanban-board-for-my"
    assert slugify("!!!") == "prototype"


def test_stream_events_become_steps():
    run = Run(id="r", idea="x", slug="x")
    apply_event(run, {"type": "system", "subtype": "init"})
    apply_event(
        run,
        {
            "type": "assistant",
            "message": {
                "content": [
                    {"type": "text", "text": "Reading the demos."},
                    {
                        "type": "tool_use",
                        "id": "t1",
                        "name": "Read",
                        "input": {"file_path": "/repo/src/components/ui/card.tsx"},
                    },
                ]
            },
        },
    )
    assert [s.kind for s in run.steps] == ["text", "tool"]
    assert run.steps[1].detail == "components/ui/card.tsx"
    assert run.steps[1].status == "running"
    apply_event(run, {"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": "t1"}]}})
    assert run.steps[1].status == "done"
    apply_event(
        run,
        {
            "type": "result",
            "subtype": "success",
            "is_error": False,
            "result": "Built it.",
            "total_cost_usd": 0.12,
        },
    )
    assert (run.state, run.result, run.cost_usd) == ("done", "Built it.", 0.12)


def test_error_result_fails_the_run():
    run = Run(id="r", idea="x", slug="x")
    apply_event(run, {"type": "result", "subtype": "success", "is_error": True, "result": "Not logged in"})
    assert (run.state, run.error) == ("failed", "Not logged in")


def test_prompt_targets_the_one_file_and_lists_components():
    root = Path(__file__).resolve().parents[2]
    text = build_prompt(root, RunRequest(idea="a dashboard"), "a-dashboard", exists=False)
    assert "src/prototypes/a-dashboard.tsx" in text
    assert "@/components/agent/prompt-input: PromptInput" in text


@pytest.fixture
def fake_project(tmp_path, monkeypatch):
    """A project root and a fake `claude` that replays a scripted stream-json run."""
    (tmp_path / "package.json").write_text("{}")
    (tmp_path / "src/components/ui").mkdir(parents=True)
    (tmp_path / "src/prototypes").mkdir()
    script = tmp_path / "claude"
    script.write_text(
        "#!/bin/sh\n"
        'echo \'{"type":"assistant","message":{"content":[{"type":"text","text":"Working"}]}}\'\n'
        "echo 'export default function P() { return null; }' > src/prototypes/fake.tsx\n"
        'echo \'{"type":"result","subtype":"success","is_error":false,"result":"Done."}\'\n'
    )
    script.chmod(script.stat().st_mode | stat.S_IEXEC)
    monkeypatch.setenv("APP_PROJECT_ROOT", str(tmp_path))
    monkeypatch.setenv("APP_CLAUDE_BIN", str(script))
    return tmp_path


@pytest.mark.skipif(os.name == "nt", reason="the fake claude is a sh script")
def test_run_end_to_end_with_a_fake_claude(fake_project):
    with TestClient(create_app(Settings(token=TOKEN, data_dir=fake_project / "data"))) as client:
        assert client.get("/api/prototypes/status", headers=AUTH).json()["available"] is True
        run = client.post("/api/prototypes/runs", headers=AUTH, json={"idea": "fake screen"}).json()
        assert run["slug"] == "fake-screen"
        with client.stream("GET", f"/api/prototypes/runs/{run['id']}/events", headers=AUTH) as res:
            body = "".join(res.iter_text())
        assert "event: end" in body
        assert '"state":"done"' in body and "Working" in body
    assert (fake_project / "src/prototypes/fake.tsx").exists()


def test_unavailable_without_a_source_tree(tmp_path, monkeypatch):
    monkeypatch.setenv("APP_PROJECT_ROOT", str(tmp_path))
    with TestClient(create_app(Settings(token=TOKEN, data_dir=tmp_path / "data"))) as client:
        st = client.get("/api/prototypes/status", headers=AUTH).json()
        assert st["available"] is False and "dev" in st["reason"]
        assert client.post("/api/prototypes/runs", headers=AUTH, json={"idea": "anything"}).status_code == 409
