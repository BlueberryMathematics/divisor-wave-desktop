"""HTTP routes for the lab: status and sync, formulas and hypotheses, runs, chat."""

import time
from collections.abc import AsyncIterator
from pathlib import Path

from fastapi import APIRouter, HTTPException, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from .lab import engines, store
from .lab.chat import ChatRequest, chat_events
from .lab.config import load
from .lab.repo import LabRepo
from .lab.runs import TERMINAL, Run, RunManager, RunRequest
from .settings import Settings

SSE_HEADERS = {"Cache-Control": "no-cache"}
OFFLINE_AFTER = 3 * 3600


class ConfigPatch(BaseModel):
    unsloth_url: str | None = None
    unsloth_model: str | None = None
    claude_model: str | None = None


def lab_router(settings: Settings) -> tuple[APIRouter, RunManager]:
    cfg = load(settings.data_dir)
    repo = LabRepo(cfg)
    runs = RunManager(cfg, repo)
    r = APIRouter(prefix="/lab")

    def sync() -> None:
        repo.pull()
        if not cfg.writer:
            store.import_sql(repo.path / "lab.sql", cfg.mirror_db)

    def pick_db(which: str) -> Path:
        return cfg.scratch_db if which == "scratch" else cfg.mirror_db

    def machines() -> list[dict]:
        out = []
        for p in repo.glob("machines/*.json"):
            m = repo.read_json(f"machines/{p.name}") or {}
            try:
                age = time.time() - time.mktime(time.strptime(m.get("updated", ""), "%Y-%m-%dT%H:%M:%S"))
            except ValueError:
                age = OFFLINE_AFTER + 1
            if age > OFFLINE_AFTER and m.get("state") != "running":
                m["state"] = "offline"
            out.append(m)
        return out

    @r.get("/status")
    def lab_status() -> dict:
        if repo.last_pull is None:
            sync()
        return {
            "machine": cfg.machine,
            "writer": cfg.writer,
            "repo": {"present": repo.present, "last_pull": repo.last_pull, "error": repo.error},
            "counts": store.counts(cfg.mirror_db),
            "engines": {"unsloth": engines.Unsloth(cfg).status(), "claude": engines.Claude(cfg).status()},
            "machines": machines(),
            "config": {
                "unsloth_url": cfg.unsloth_url,
                "unsloth_model": cfg.unsloth_model,
                "claude_model": cfg.claude_model,
            },
        }

    @r.post("/sync")
    def lab_sync() -> dict:
        sync()
        return lab_status()

    @r.put("/config")
    def put_config(patch: ConfigPatch) -> dict:
        for k, v in patch.model_dump(exclude_none=True).items():
            setattr(cfg, k, v)
        cfg.save()
        return {
            "unsloth_url": cfg.unsloth_url,
            "unsloth_model": cfg.unsloth_model,
            "claude_model": cfg.claude_model,
        }

    @r.get("/formulas")
    def list_formulas(q: str = "", family: str = "", db: str = "shared", limit: int = 100, offset: int = 0):
        return store.formulas(pick_db(db), q=q, family=family, limit=min(limit, 500), offset=offset)

    @r.get("/formulas/{fid}")
    def get_formula(fid: int, db: str = "shared"):
        f = store.formula(pick_db(db), fid)
        if f is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "No such formula")
        return f

    @r.get("/families")
    def list_families(db: str = "shared"):
        return store.families(pick_db(db))

    @r.get("/hypotheses")
    def list_hypotheses(status_: str = "", db: str = "shared", limit: int = 200, status: str = ""):  # noqa: A002
        return store.hypotheses(pick_db(db), status=status or status_, limit=min(limit, 1000))

    @r.get("/runs")
    def list_runs() -> list[Run]:
        return runs.all()

    @r.get("/runs/{run_id}")
    def get_run(run_id: str) -> dict:
        run = runs.get(run_id)
        if run is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "No such run")
        return {**run.model_dump(), "rounds": runs.rounds(run_id)}

    @r.post("/runs", status_code=status.HTTP_201_CREATED)
    def start_run(req: RunRequest) -> Run:
        try:
            return runs.submit(req)
        except RuntimeError as exc:
            raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc

    @r.delete("/runs/{run_id}", status_code=status.HTTP_204_NO_CONTENT)
    def cancel_run(run_id: str) -> None:
        if not runs.cancel(run_id):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Nothing to cancel")

    @r.get("/runs/{run_id}/events")
    async def run_events(run_id: str) -> StreamingResponse:
        if runs.get(run_id) is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "No such run")

        async def stream() -> AsyncIterator[str]:
            async for run in runs.watch(run_id):
                event = "end" if run.state in TERMINAL else "update"
                yield f"event: {event}\ndata: {run.model_dump_json()}\n\n"

        return StreamingResponse(stream(), media_type="text/event-stream", headers=SSE_HEADERS)

    @r.post("/chat")
    async def chat(req: ChatRequest) -> StreamingResponse:
        return StreamingResponse(chat_events(cfg, req), media_type="text/event-stream", headers=SSE_HEADERS)

    return r, runs
