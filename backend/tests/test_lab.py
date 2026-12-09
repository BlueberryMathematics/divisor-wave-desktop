import asyncio
import json
import subprocess
import threading
import time
from pathlib import Path

import pytest

from app_backend.lab import chat, engines, store
from app_backend.lab.config import LabConfig
from app_backend.lab.loop import LoopConfig, parse_blocks, run_loop
from app_backend.lab.repo import LabRepo
from app_backend.lab.runs import Run, RunManager, RunRequest

SIEVE = r"\left|\prod_{k=2}^{\lfloor x\rfloor}\sin\left(\frac{\pi z}{k^{2}}\right)\right|^{-m}"
REPLY = f"NAME: square sieve\nLATEX: {SIEVE}\nIDEA: squares divide\nPREDICT: pole_at:nonsquarefree\n---"
AUTHOR = ["-c", "user.name=LeoBorcherding", "-c", "user.email=borchborchmail@gmail.com"]


class FakeEngine:
    name = "unsloth"

    def ask(self, prompt, system=None, **kw):
        if prompt.startswith("Outcomes"):
            return "OBSERVATION: ok\nNEXT_FOCUS: keep going\nPAPER_WORTHY: none"
        return REPLY


def git(*args, cwd=None):
    subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True)


@pytest.fixture
def remote(tmp_path) -> Path:
    bare = tmp_path / "remote.git"
    git("init", "--bare", "-q", "-b", "main", str(bare))
    seed = tmp_path / "seed"
    git("clone", "-q", str(bare), str(seed))
    db = tmp_path / "seed.db"
    store.lab_call(db, "init")
    store.export_sql(db, seed / "lab.sql")
    git("add", "-A", cwd=seed)
    git(*AUTHOR, "commit", "-qm", "seed", cwd=seed)
    git("push", "-q", "origin", "HEAD:main", cwd=seed)
    return bare


def cfg_for(tmp_path, name, remote, writer) -> LabConfig:
    return LabConfig(data_dir=tmp_path / name, machine=name, writer=writer, remote=str(remote))


def wait_idle(manager: RunManager) -> None:
    # A run is marked done before its last publish; wait for the run thread too, or a pull can beat the push.
    for _ in range(200):
        if not manager.active() and not any(t.name.startswith("run-") for t in threading.enumerate()):
            return
        time.sleep(0.1)


def test_parse_blocks():
    assert parse_blocks("<think>x</think>" + REPLY)[0]["predict"] == "pole_at:nonsquarefree"


def test_sql_roundtrip(tmp_path):
    db = tmp_path / "a.db"
    store.lab_call(db, "init")
    store.export_sql(db, tmp_path / "lab.sql")
    assert store.import_sql(tmp_path / "lab.sql", tmp_path / "b.db")
    assert not store.import_sql(tmp_path / "lab.sql", tmp_path / "b.db")  # unchanged: no rebuild
    assert store.counts(db) == store.counts(tmp_path / "b.db")


def test_loop_adds_and_tests(tmp_path):
    db = tmp_path / "lab.db"
    store.lab_call(db, "init")
    cfg = LoopConfig(rounds=1, per_round=2, workers=2)
    st = run_loop(FakeEngine(), db, cfg, tmp_path / "r.jsonl", log=lambda _: None)
    assert st.proposed == 2 and st.added == 1  # the second worker's proposal is a duplicate
    entry = json.loads((tmp_path / "r.jsonl").read_text())
    assert any(o.get("verdict") for o in entry["outcomes"])
    assert store.counts(db)["hypotheses"] >= 1


def test_request_from_mac_runs_on_tester(tmp_path, remote, monkeypatch):
    monkeypatch.setattr(engines, "make", lambda cfg, name: FakeEngine())
    mac_cfg = cfg_for(tmp_path, "mac", remote, writer=False)
    mac = RunManager(mac_cfg, LabRepo(mac_cfg))
    req = mac.submit(RunRequest(where="tester", rounds=1, per_round=1, workers=1))
    assert req.state == "requested"

    tester_cfg = cfg_for(tmp_path, "tester", remote, writer=True)
    repo = LabRepo(tester_cfg)
    repo.pull()
    store.import_sql(repo.path / "lab.sql", tester_cfg.main_db)
    tester = RunManager(tester_cfg, repo)
    tester.start(Run.model_validate(repo.read_json(f"requests/{req.id}.json")))
    wait_idle(tester)
    run = tester.get(req.id)
    assert run.state == "done" and run.added == 1, run.log

    mac.repo.pull()
    seen = mac.get(req.id)
    assert seen.state == "done" and seen.machine == "tester"
    assert store.import_sql(mac.repo.path / "lab.sql", mac_cfg.mirror_db)
    assert store.counts(mac_cfg.mirror_db)["formulas"] == store.counts(tester_cfg.main_db)["formulas"]


def test_local_run_uses_scratch(tmp_path, remote, monkeypatch):
    monkeypatch.setattr(engines, "make", lambda cfg, name: FakeEngine())
    cfg = cfg_for(tmp_path, "mac", remote, writer=False)
    manager = RunManager(cfg, LabRepo(cfg))
    manager.repo.pull()
    store.import_sql(manager.repo.path / "lab.sql", cfg.mirror_db)
    before = store.counts(cfg.mirror_db)["formulas"]
    run = manager.submit(RunRequest(where="local", rounds=1, per_round=1, workers=1))
    wait_idle(manager)
    assert manager.get(run.id).state == "done"
    assert store.counts(cfg.scratch_db)["formulas"] == before + 1
    assert store.counts(cfg.mirror_db)["formulas"] == before  # the shared mirror is never written here


def test_unsloth_chat_runs_tool_calls(tmp_path, monkeypatch):
    cfg = LabConfig(data_dir=tmp_path, writer=True)
    store.lab_call(cfg.main_db, "init")
    replies = iter(
        [
            {
                "content": "",
                "tool_calls": [{"id": "c1", "function": {"name": "top_formulas", "arguments": "{}"}}],
            },
            {"content": "The top formula is $b(z)$."},
        ]
    )
    monkeypatch.setattr(engines.Unsloth, "chat", lambda self, msgs, **kw: next(replies))

    async def collect():
        req = chat.ChatRequest(messages=[chat.ChatMessage(role="user", content="what's best?")])
        return [e async for e in chat.chat_events(cfg, req)]

    events = asyncio.run(collect())
    assert [e.split("\n")[0] for e in events] == ["event: tool", "event: tool", "event: delta", "event: end"]
    assert '"status": "done"' in events[1]


def test_imports_reach_the_shared_lab_through_the_writer(tmp_path, remote):
    from app_backend.lab import imports, origins

    mac_cfg = cfg_for(tmp_path, "mac", remote, writer=False)
    mac_repo = LabRepo(mac_cfg)
    batch = imports.queue(
        mac_cfg,
        mac_repo,
        "oeis",
        [{"anum": "a000040", "name": "The prime numbers", "data": "2,3,5,7,11", "mine": False}],
        "oeis",
        "",
    )
    imports.queue(
        mac_cfg, mac_repo, "formulas", [{"latex": SIEVE, "name": "from a paper"}], "paper", "arxiv-1234"
    )
    assert len(imports.pending(mac_repo)) == 2

    tester_cfg = cfg_for(tmp_path, "tester", remote, writer=True)
    repo = LabRepo(tester_cfg)
    repo.pull()
    store.import_sql(repo.path / "lab.sql", tester_cfg.main_db)
    assert imports.ingest(tester_cfg, repo, tester_cfg.main_db) == 2
    assert imports.pending(repo) == []
    RunManager(tester_cfg, repo).publish_db("ingest")

    mac_repo.pull()
    assert imports.done(mac_repo, batch["id"])
    store.import_sql(mac_repo.path / "lab.sql", mac_cfg.mirror_db)
    import sqlite3

    con = sqlite3.connect(mac_cfg.mirror_db)
    assert (
        con.execute("SELECT name FROM oeis_entries WHERE anum='A000040'").fetchone()[0] == "The prime numbers"
    )
    row = con.execute(
        f"SELECT o.origin, o.ref FROM formulas f {origins.ORIGIN_JOIN} WHERE f.name='from a paper'"
    )
    assert row.fetchone() == ("paper", "arxiv-1234")
