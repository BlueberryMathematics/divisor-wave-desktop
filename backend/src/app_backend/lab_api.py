"""HTTP routes for the lab: status and sync, formulas and hypotheses, runs, chat."""

import time
from collections.abc import AsyncIterator
from pathlib import Path

from fastapi import APIRouter, HTTPException, status
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field

from .lab import dedupe, engines, imports, oeis, origins, store
from .lab.chat import ChatRequest, chat_events
from .lab.collections import CollectionError, Collections
from .lab.config import load
from .lab.formula_chat import plots_dir
from .lab.repo import LabRepo
from .lab.runs import TERMINAL, Run, RunManager, RunRequest
from .settings import Settings

SSE_HEADERS = {"Cache-Control": "no-cache"}
OFFLINE_AFTER = 3 * 3600


class ConfigPatch(BaseModel):
    unsloth_url: str | None = None
    unsloth_model: str | None = None
    claude_model: str | None = None
    oeis_authors: list[str] | None = None


class CollectionRequest(BaseModel):
    repo: str = Field(min_length=3, max_length=200)


class OeisImport(BaseModel):
    anums: list[str] = Field(min_length=1, max_length=50)
    # None: mine when the entry mentions one of oeis_authors
    mine: bool | None = None


class DedupeDecision(BaseModel):
    formula_id: int
    duplicate_of: int
    decision: str = Field(pattern="^(merge|separate)$")
    how: str | None = None
    factor: float | None = None
    exponent: float | None = None


class DedupeRequest(BaseModel):
    decisions: list[DedupeDecision] = Field(min_length=1, max_length=500)


class OeisSearch(BaseModel):
    q: str = Field(min_length=1, max_length=1000)
    start: int = Field(default=0, ge=0)


def lab_router(settings: Settings, cols: Collections | None = None) -> tuple[APIRouter, RunManager]:
    cfg = load(settings.data_dir)
    repo = LabRepo(cfg)
    runs = RunManager(cfg, repo)
    r = APIRouter(prefix="/lab")

    def sync() -> None:
        repo.pull()
        if not cfg.writer:
            store.import_sql(repo.path / "lab.sql", cfg.mirror_db)

    cols = cols or Collections(cfg)
    cols.sync_default = sync

    def pick_db(which: str) -> Path:
        if which == "collection":
            return cols.db()
        return cfg.scratch_db if which == "scratch" else cfg.mirror_db

    def col_call(fn, *args) -> dict:
        try:
            fn(*args)
        except CollectionError as ex:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(ex)) from ex
        return cols.status()

    @r.get("/collections")
    def list_collections() -> dict:
        if cols.active not in cols.pulled and not cols.db().exists():
            cols.pull()
        return cols.status()

    @r.post("/collections")
    def add_collection(req: CollectionRequest) -> dict:
        return col_call(cols.add, req.repo)

    @r.put("/collections/active")
    def select_collection(req: CollectionRequest) -> dict:
        def pick(repo: str) -> None:
            cols.select(repo)
            if not cols.db().exists():
                cols.pull()

        return col_call(pick, req.repo)

    @r.post("/collections/pull")
    def pull_collection() -> dict:
        cols.pull()
        return cols.status()

    @r.delete("/collections/{owner}/{name}")
    def remove_collection(owner: str, name: str) -> dict:
        return col_call(cols.remove, f"{owner}/{name}")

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
                "oeis_authors": cfg.oeis_authors,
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
            "oeis_authors": cfg.oeis_authors,
        }

    def parse_origin(origin: str) -> tuple[str, ...]:
        picked = tuple(dict.fromkeys(o.strip() for o in origin.split(",") if o.strip()))
        if bad := [o for o in picked if o not in origins.ORIGINS]:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                f"Unknown origin {', '.join(bad)}; one of {origins.ORIGINS}",
            )
        return picked

    @r.get("/formulas")
    def list_formulas(
        q: str = "",
        family: str = "",
        origin: str = "",
        shape: str = "",
        sort: str = "new",
        duplicates: bool = True,
        db: str = "shared",
        limit: int = 100,
        offset: int = 0,
    ):
        path = pick_db(db)
        if sort not in store.SORTS:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"sort is one of {list(store.SORTS)}")
        idx = dedupe.index(path)
        rows = store.formulas(
            path,
            q=q,
            family=family,
            origin=parse_origin(origin),
            ids=dedupe.shape_ids(path, shape) if shape else None,
            exclude=dedupe.duplicate_ids(path) if not duplicates else None,
            sort=sort,
            limit=min(limit, 500),
            offset=offset,
        )
        merged, _ = dedupe.decisions(path)
        return [
            r
            | {
                "shape": (idx.get(r["id"]) or {}).get("family"),
                "duplicate_of": dedupe.resolve(merged, r["id"]) if r["id"] in merged else None,
            }
            for r in rows
        ]

    @r.get("/shapes")
    def list_shapes(db: str = "shared") -> list[dict]:
        return dedupe.shapes(pick_db(db))

    @r.get("/duplicates")
    def list_duplicates(db: str = "shared") -> dict:
        queued = imports.queued_dedupe(repo) if db == "shared" else {}
        return dedupe.groups(pick_db(db), queued) | {"writer": cfg.writer}

    @r.post("/duplicates")
    def decide_duplicates(req: DedupeRequest) -> dict:
        items = [d.model_dump() for d in req.decisions]
        batch = imports.queue(cfg, repo, "dedupe", items, "dedupe")
        if cfg.writer:  # queue already applied it here; other machines need lab.sql
            runs.publish_db(f"{cfg.machine}: {len(items)} duplicate decision(s)")
        return {
            "batch": {k: batch.get(k) for k in ("id", "machine", "created", "error")} | {"n": len(items)},
            "writer": cfg.writer,
        }

    @r.get("/origins")
    def origin_counts(db: str = "shared") -> dict:
        return store.origin_counts(pick_db(db))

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

    @r.get("/oeis")
    def list_oeis(q: str = "", mine: bool | None = None, limit: int = 100, offset: int = 0):
        return store.oeis_list(
            cfg.mirror_db, q=q, mine=mine, queued=oeis.queued(repo), limit=min(limit, 500), offset=offset
        )

    @r.get("/oeis/{anum}")
    def get_oeis(anum: str) -> dict:
        try:
            a = oeis.norm(anum)
        except ValueError as exc:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc
        e = store.oeis_entry(cfg.mirror_db, a, queued=oeis.queued(repo))
        if e is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, f"{a} is not in the lab")
        return e

    def local_state() -> dict[str, str]:
        rows = store.oeis_list(cfg.mirror_db, queued=oeis.queued(repo), limit=10**6)
        return {r["anum"]: "queued" if r["queued"] and r["state"] != "fetched" else r["state"] for r in rows}

    @r.post("/oeis/search")
    def search_oeis(req: OeisSearch) -> dict:
        try:
            results = oeis.search(req.q, cfg.oeis_authors, req.start)
        except oeis.OeisUnreachable as exc:
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, f"Could not reach {exc}") from exc
        have = local_state()
        return {
            "q": req.q,
            "start": req.start,
            "results": [x | {"have": have.get(x["anum"])} for x in results],
        }

    @r.post("/oeis/import")
    def import_oeis(req: OeisImport) -> dict:
        try:
            anums = list(dict.fromkeys(oeis.norm(a) for a in req.anums))
        except ValueError as exc:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc
        items, failed = [], []
        for a in anums:
            try:
                it = oeis.fetch(a, cfg.oeis_authors)
            except oeis.OeisUnreachable as exc:
                failed.append({"anum": a, "error": str(exc)})
                continue
            if it is None:
                failed.append({"anum": a, "error": "not found on OEIS"})
            else:
                items.append(it | ({"mine": req.mine} if req.mine is not None else {}))
        if not items:
            raise HTTPException(
                status.HTTP_502_BAD_GATEWAY, "; ".join(f"{f['anum']}: {f['error']}" for f in failed)[:600]
            )
        batch = imports.queue(cfg, repo, "oeis", items, "oeis")
        if cfg.writer:  # queue already ingested it here; other machines need lab.sql
            runs.publish_db(f"{cfg.machine}: imported {len(items)} OEIS entries")
        return {
            "batch": {k: batch.get(k) for k in ("id", "machine", "created", "error")} | {"n": len(items)},
            "writer": cfg.writer,
            "items": [{k: it[k] for k in ("anum", "name", "mine")} for it in items],
            "failed": failed,
        }

    @r.get("/imports")
    def list_imports(limit: int = 20) -> dict:
        return {
            "writer": cfg.writer,
            "oeis_authors": cfg.oeis_authors,
            "pending": imports.pending(repo),
            "done": imports.recent(repo, min(limit, 200)),
        }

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

    @r.get("/chat/plots/{pid}")
    def chat_plot(pid: str) -> FileResponse:
        path = plots_dir(cfg.data_dir) / f"{pid}.webp"
        if not pid.isalnum() or not path.is_file():
            raise HTTPException(status.HTTP_404_NOT_FOUND, "No such plot")
        return FileResponse(path, media_type="image/webp")

    @r.post("/chat")
    async def chat(req: ChatRequest) -> StreamingResponse:
        return StreamingResponse(chat_events(cfg, req), media_type="text/event-stream", headers=SSE_HEADERS)

    return r, runs
