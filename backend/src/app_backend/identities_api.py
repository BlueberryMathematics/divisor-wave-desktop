"""/api/identities: the identities database (list, search, detail, numeric check, queue new ones)."""

import threading

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field

from .identities import checks, derive
from .identities import store as ids
from .lab import imports
from .lab.config import load
from .lab.repo import LabRepo
from .settings import Settings


class NewIdentity(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    lhs: str = Field(min_length=1, max_length=4000)
    rhs: str = Field(min_length=1, max_length=4000)
    id: str | None = Field(default=None, max_length=80)
    conditions: str = ""
    tags: list[str] = []
    notes: str = ""
    kind: str = "identity"
    check: dict | None = None
    match: list[str] = []


class DeriveRequest(BaseModel):
    seeds: list[str] = Field(min_length=1, max_length=40)
    ops: list[str] = Field(min_length=1)
    depth: int = Field(default=1, ge=1, le=3)
    limit: int = Field(default=40, ge=1, le=300)
    budget: float = Field(default=45, ge=1, le=600)


class KeepRequest(BaseModel):
    items: list[dict] = Field(min_length=1, max_length=100)


class QueueRequest(BaseModel):
    items: list[NewIdentity] = Field(min_length=1, max_length=200)
    origin: str = "generated"
    ref: str = ""


def identities_router(settings: Settings) -> APIRouter:
    cfg = load(settings.data_dir)
    repo = LabRepo(cfg)
    cache = ids.Cache(settings.data_dir / "identities" / "checks.json")
    local = ids.Local(settings.data_dir / "identities" / "local.json")
    r = APIRouter(prefix="/identities")
    lock = threading.Lock()

    def warm() -> None:
        with lock:
            ids.fill(ids.all_items(db(), cache, local), cache)

    def db():
        return cfg.main_db if cfg.writer else cfg.mirror_db

    def find(identity_id: str) -> dict:
        item = next((i for i in ids.all_items(db(), cache, local) if i["id"] == identity_id), None)
        if item is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, f"No identity {identity_id}")
        return item

    @r.get("")
    def list_identities(
        q: str = "", tag: str = "", origin: str = "", status_: str = "", kind: str = ""
    ) -> dict:
        items = ids.all_items(db(), cache, local)
        tags = sorted({t for i in items for t in i.get("tags") or []})
        counts = {s: sum(1 for i in items if i["status"] == s) for s in ids.STATUSES}
        ql = q.lower().strip()
        out = [
            i
            for i in items
            if (
                not ql
                or ql
                in " ".join(
                    str(i.get(k) or "") for k in ("id", "name", "lhs", "rhs", "notes", "section")
                ).lower()
            )
            and (not tag or tag in (i.get("tags") or []))
            and (not origin or i.get("origin") == origin)
            and (not status_ or i["status"] == status_)
            and (not kind or i.get("kind") == kind)
        ]
        out.sort(key=lambda i: (i.get("origin") != "paper", i.get("tex_line") or 10**6, i["id"]))
        return {"items": out, "tags": tags, "counts": counts, "total": len(items)}

    @r.get("/ops")
    def operations() -> list[dict]:
        return [
            {"name": o.name, "label": o.label, "arity": o.arity, "help": o.help} for o in derive.OPS.values()
        ]

    @r.post("/derive")
    def run_derive(req: DeriveRequest) -> dict:
        items = ids.all_items(db(), cache, local)
        by_id = {i["id"]: i for i in items}
        missing = [s for s in req.seeds if s not in by_id]
        if missing:
            raise HTTPException(status.HTTP_404_NOT_FOUND, f"No identity {missing}")
        try:
            return derive.search(
                [by_id[s] for s in req.seeds],
                req.ops,
                depth=req.depth,
                limit=req.limit,
                budget=req.budget,
                known=items,
            )
        except derive.DeriveError as ex:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(ex)) from ex

    @r.post("/keep")
    def keep(req: KeepRequest) -> dict:
        """Re-checks each candidate here (never trusts the client's verdict) and stores the ones that pass."""
        kept, rejected = [], []
        known = {i["id"] for i in ids.all_items(db(), cache, local)}
        for raw in req.items:
            try:
                item = derive.candidate(raw)
                if unknown := derive.parents_of(item["derivation"]) - known:
                    raise derive.DeriveError(f"unknown parent identities {sorted(unknown)}")
            except derive.DeriveError as ex:
                rejected.append({"id": raw.get("id"), "reason": str(ex)})
                continue
            result = checks.run(item["check"])
            if result["status"] != "verified":
                rejected.append(
                    {"id": item["id"], "reason": result.get("error") or f"check {result['status']}"}
                )
                continue
            cache.put(item, result)
            kept.append(item)
        if not kept:
            return {"kept": [], "rejected": rejected, "shared": False}
        if cfg.writer:
            for item in kept:
                ids.upsert(cfg.main_db, item)
            shared = True
        else:
            imports.queue(cfg, repo, "identities", kept, "derived", "derive")
            local.add(kept)
            shared = False
        return {"kept": [i["id"] for i in kept], "rejected": rejected, "shared": shared}

    @r.get("/{identity_id}")
    def get_identity(identity_id: str) -> dict:
        item = find(identity_id)
        return item | {
            "formulas": ids.linked_formulas(cfg.mirror_db if cfg.mirror_db.exists() else db(), item)
        }

    @r.post("/{identity_id}/verify")
    def verify(identity_id: str) -> dict:
        item = find(identity_id)
        if item.get("kind") == "definition":
            return {"status": "definition", "max_error": None, "points": [], "line": None, "symbolic": None}
        result = checks.run(item.get("check") or {})
        cache.put(item, result)
        try:
            line = checks.line(item.get("check") or {})
        except checks.CheckError:
            line = None
        return result | {"line": line, "symbolic": checks.symbolic(item.get("sympy"))}

    @r.post("", status_code=status.HTTP_202_ACCEPTED)
    def queue(req: QueueRequest) -> dict:
        if req.origin not in ids.ORIGINS:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"origin must be one of {ids.ORIGINS}")
        items = [i.model_dump() | {"id": i.id or ids.slug(i.name)} for i in req.items]
        return imports.queue(cfg, repo, "identities", items, req.origin, req.ref)

    threading.Thread(target=warm, name="identities-warm", daemon=True).start()
    return r
