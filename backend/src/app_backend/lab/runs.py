"""Runs: a research loop or a Claude-orchestrated session, executed in a thread on this machine.

The writer keeps run files in the lab repo and pushes them with lab.sql; other machines keep local
runs under the data dir and ask the writer for shared runs through requests/."""

import asyncio
import json
import threading
import time
import uuid
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

from . import engines, store
from .config import LabConfig
from .loop import LoopConfig, run_loop
from .repo import LabRepo

RunState = Literal["requested", "running", "done", "failed", "cancelled"]
TERMINAL = {"done", "failed", "cancelled"}
PUSH_EVERY = 600


class RunRequest(BaseModel):
    where: Literal["tester", "local"] = "local"
    engine: engines.EngineName = "unsloth"
    mode: Literal["loop", "orchestrate", "identities"] = "loop"
    rounds: int = Field(default=12, ge=1, le=500)
    per_round: int = Field(default=6, ge=1, le=40)
    workers: int = Field(default=4, ge=1, le=16)
    max_minutes: float = Field(default=120, gt=0, le=24 * 60)
    theme: str = Field(default="", max_length=600)


class Run(RunRequest):
    id: str
    machine: str = ""
    state: RunState = "requested"
    round: int = 0
    proposed: int = 0
    added: int = 0
    supported: int = 0
    created: str = ""
    updated: str = ""
    error: str = ""
    log: list[str] = Field(default_factory=list)


def now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S")


class RunManager:
    def __init__(self, cfg: LabConfig, repo: LabRepo) -> None:
        self.cfg, self.repo = cfg, repo
        self._runs: dict[str, Run] = {}
        self._stop: dict[str, threading.Event] = {}
        self._lock = threading.Lock()
        self._last_push = 0.0

    # where a run's files live on this machine
    def run_dir(self) -> Path:
        return self.repo.path / "runs" if self.cfg.writer else self.cfg.data_dir / "lab" / "local-runs"

    def _save(self, run: Run) -> None:
        run.updated = now()
        d = self.run_dir()
        d.mkdir(parents=True, exist_ok=True)
        (d / f"{run.id}.json").write_text(run.model_dump_json(indent=1), encoding="utf-8")

    def _log(self, run: Run, line: str) -> None:
        run.log = [*run.log, f"{time.strftime('%H:%M:%S')} {line}"][-60:]
        self._save(run)

    def active(self) -> Run | None:
        return next((r for r in self._runs.values() if r.state == "running"), None)

    # ---- listing (local + shared) ----
    def all(self) -> list[Run]:
        seen: dict[str, Run] = {}
        dirs = [self.repo.path / "runs", self.cfg.data_dir / "lab" / "local-runs"]
        for d in dirs:
            for p in sorted(d.glob("*.json")) if d.exists() else []:
                try:
                    run = Run.model_validate_json(p.read_text(encoding="utf-8"))
                except ValueError:
                    continue
                seen[run.id] = run
        for p in self.repo.glob("requests/*.json"):
            if p.stem not in seen and (req := self.repo.read_json(f"requests/{p.name}")):
                seen[p.stem] = Run.model_validate(req)
        seen.update(self._runs)
        return sorted(seen.values(), key=lambda r: r.created, reverse=True)

    def get(self, run_id: str) -> Run | None:
        return next((r for r in self.all() if r.id == run_id), None)

    def rounds(self, run_id: str) -> list[dict]:
        for d in (self.repo.path / "runs", self.cfg.data_dir / "lab" / "local-runs"):
            p = d / f"{run_id}.rounds.jsonl"
            if p.exists():
                entries = [json.loads(x) for x in p.read_text(encoding="utf-8").splitlines() if x.strip()]
                rounds = [e for e in entries if not e.get("lead")]
                lead = [o for e in entries if e.get("lead") for o in e.get("outcomes", [])]
                if lead:  # formulas the orchestrator built itself, shown as one card
                    own = {"round": 0, "lead": True, "themes": ["Claude's own formulas"], "outcomes": lead}
                    rounds.append(own)
                return rounds
        return []

    # ---- starting ----
    def submit(self, req: RunRequest) -> Run:
        run = Run(
            **req.model_dump(),
            id=time.strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:4],
            machine=self.cfg.machine,
            created=now(),
        )
        if req.where == "tester" and not self.cfg.writer:
            self.repo.write_json(f"requests/{run.id}.json", run.model_dump())
            if not self.repo.push(f"request {run.id}", [f"requests/{run.id}.json"]):
                raise RuntimeError(f"Saved the request but could not push it: {self.repo.error}")
            return run
        return self.start(run)

    def start(self, run: Run) -> Run:
        with self._lock:
            if self.active():
                raise RuntimeError("A run is already going on this machine.")
            run.state, run.machine = "running", self.cfg.machine
            self._runs[run.id] = run
            self._stop[run.id] = threading.Event()
        self._save(run)
        threading.Thread(target=self._execute, args=(run,), daemon=True, name=f"run-{run.id}").start()
        return run

    def cancel(self, run_id: str) -> bool:
        if ev := self._stop.get(run_id):
            ev.set()
            return True
        if not self.cfg.writer and (self.repo.path / "requests" / f"{run_id}.json").exists():
            (self.repo.path / "requests" / f"{run_id}.cancel").write_text(now())
            return self.repo.push(f"cancel {run_id}", [f"requests/{run_id}.cancel"])
        return False

    def stop_requested(self, run_id: str) -> bool:
        ev = self._stop.get(run_id)
        if ev and not ev.is_set() and (self.repo.path / "requests" / f"{run_id}.cancel").exists():
            ev.set()
        return bool(ev and ev.is_set())

    # ---- executing ----
    def _execute(self, run: Run) -> None:
        db = self.cfg.main_db
        try:
            if not self.cfg.writer:
                store.fresh_scratch(self.cfg.mirror_db, self.cfg.scratch_db)
            elif not db.exists():
                store.lab_call(db, "init")
            engine = engines.make(self.cfg, run.engine)
            rounds_log = self.run_dir() / f"{run.id}.rounds.jsonl"
            log = lambda line: self._log(run, line)  # noqa: E731

            def on_round(entry: dict, st) -> None:
                run.round, run.proposed, run.added, run.supported = (
                    st.round,
                    st.proposed,
                    st.added,
                    st.supported,
                )
                self._save(run)
                self.publish(run)

            if run.mode == "identities":
                from ..identities.propose import ProposeConfig, run_identities

                run_identities(
                    engine,
                    db,
                    ProposeConfig(
                        rounds=run.rounds,
                        per_round=run.per_round,
                        max_minutes=run.max_minutes,
                        theme=run.theme,
                        source=self.cfg.unsloth_model.split("/")[-1] if run.engine == "unsloth" else "claude",
                        run_id=run.id,
                    ),
                    rounds_log,
                    self.cfg.data_dir / "identities" / "dedupe-index.json",
                    log=log,
                    on_round=on_round,
                    should_stop=lambda: self.stop_requested(run.id),
                )
            elif run.mode == "orchestrate":
                from .orchestrator import orchestrate

                orchestrate(
                    self.cfg,
                    run,
                    db,
                    rounds_log,
                    log=log,
                    on_round=on_round,
                    should_stop=lambda: self.stop_requested(run.id),
                )
            else:
                cfg = LoopConfig(
                    rounds=run.rounds,
                    per_round=run.per_round,
                    workers=run.workers,
                    max_minutes=run.max_minutes,
                    theme=run.theme,
                    source=self.cfg.unsloth_model.split("/")[-1] if run.engine == "unsloth" else "claude",
                )
                run_loop(
                    engine,
                    db,
                    cfg,
                    rounds_log,
                    log=log,
                    on_round=on_round,
                    should_stop=lambda: self.stop_requested(run.id),
                )
            run.state = "cancelled" if self.stop_requested(run.id) else "done"
        except Exception as ex:  # noqa: BLE001
            run.state, run.error = "failed", f"{type(ex).__name__}: {ex}"
            self._log(run, run.error)
        self._save(run)
        self.publish(run, force=True)

    def publish(self, run: Run, force: bool = False) -> None:
        """Writer only: export lab.sql and push run files, at most every PUSH_EVERY seconds."""
        if not self.cfg.writer or (not force and time.time() - self._last_push < PUSH_EVERY):
            return
        self._last_push = time.time()
        store.export_sql(self.cfg.main_db, self.repo.path / "lab.sql")
        self.heartbeat(run)
        self.repo.push(
            f"{run.id}: round {run.round}/{run.rounds}, {run.supported} supported",
            ["lab.sql", "runs", "machines"],
        )

    def publish_db(self, message: str) -> bool:
        """Writer only: export lab.sql and push it with imports/done, outside any run."""
        store.export_sql(self.cfg.main_db, self.repo.path / "lab.sql")
        return self.repo.push(message, ["lab.sql", "imports"])

    def heartbeat(self, run: Run | None = None) -> None:
        self.repo.write_json(
            f"machines/{self.cfg.machine}.json",
            {
                "name": self.cfg.machine,
                "state": "running" if run and run.state == "running" else "idle",
                "run_id": run.id if run else None,
                "round": run.round if run else 0,
                "rounds": run.rounds if run else 0,
                "updated": now(),
            },
        )

    async def watch(self, run_id: str) -> AsyncIterator[Run]:
        last = None
        while True:
            run = self._runs.get(run_id) or self.get(run_id)
            if run is None:
                return
            stamp = (run.updated, run.state, len(run.log))
            if stamp != last:
                last = stamp
                yield run
            if run.state in TERMINAL:
                return
            await asyncio.sleep(1)
