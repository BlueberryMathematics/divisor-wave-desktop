"""/api/identities: the identities database (list, search, detail, numeric check, queue new ones)."""

import threading
from typing import Literal

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field

from .identities import checks, derive
from .identities import dedupe as idedupe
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


class Decision(BaseModel):
    id: str
    duplicate_of: str
    decision: Literal["merge", "separate"]
    how: str | None = None


class DecideRequest(BaseModel):
    items: list[Decision] = Field(min_length=1, max_length=200)


class KeepRequest(BaseModel):
    items: list[dict] = Field(min_length=1, max_length=100)


class QueueRequest(BaseModel):
    items: list[NewIdentity] = Field(min_length=1, max_length=200)
    origin: str = "generated"
    ref: str = ""


def _first_root(d: dict) -> str:
    """The identity a nested derivation starts from (its first leaf)."""
    p = d["parents"][0]
    return p if isinstance(p, str) else _first_root(p)


def identities_router(settings: Settings) -> APIRouter:
    cfg = load(settings.data_dir)
    repo = LabRepo(cfg)
    cache = ids.Cache(settings.data_dir / "identities" / "checks.json")
    local = ids.Local(settings.data_dir / "identities" / "local.json")
    index = idedupe.Index(settings.data_dir / "identities" / "dedupe-index.json")
    decided = ids.Local(settings.data_dir / "identities" / "decisions.json")
    r = APIRouter(prefix="/identities")
    lock = threading.Lock()

    def warm() -> None:
        with lock:
            ids.fill(ids.all_items(db(), cache, local), cache)
            index.entries(ids.all_items(db(), cache, local))

    def queued_decisions() -> list[dict]:
        return [] if cfg.writer else list(decided.items.values())

    def db():
        return cfg.main_db if cfg.writer else cfg.mirror_db

    def find(identity_id: str) -> dict:
        item = next((i for i in ids.all_items(db(), cache, local) if i["id"] == identity_id), None)
        if item is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, f"No identity {identity_id}")
        return item

    @r.get("")
    def list_identities(
        q: str = "",
        tag: str = "",
        origin: str = "",
        status_: str = "",
        kind: str = "",
        family: str = "",
        sort: str = "paper",
        duplicates: bool = True,
    ) -> dict:
        items = ids.all_items(db(), cache, local)
        dup = idedupe.duplicate_of(db(), queued_decisions())
        for i in items:
            i["family"] = idedupe.family(i)
            i["duplicate_of"] = dup.get(i["id"])
        families = {f: sum(1 for i in items if i["family"] == f) for f in idedupe.FAMILIES}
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
            and (not family or i["family"] == family)
            and (duplicates or not i["duplicate_of"])
        ]
        order = list(idedupe.FAMILIES)
        paper = lambda i: (i.get("origin") != "paper", i.get("tex_line") or 10**6, i["id"])  # noqa: E731
        keys = {
            "family": lambda i: (order.index(i["family"]), *paper(i)),
            "status": lambda i: (ids.STATUSES.index(i["status"]), *paper(i)),
            "origin": lambda i: (
                ids.ORIGINS.index(i["origin"]) if i.get("origin") in ids.ORIGINS else 99,
                *paper(i),
            ),
            "name": lambda i: (i.get("name") or "").lower(),
        }
        out.sort(key=keys.get(sort, paper))
        return {
            "items": out,
            "tags": tags,
            "counts": counts,
            "total": len(items),
            "families": [
                {"family": f, "label": idedupe.FAMILIES[f], "n": n} for f, n in families.items() if n
            ],
        }

    @r.get("/duplicates")
    def duplicates_view() -> dict:
        with lock:
            items = ids.all_items(db(), cache, local)
            return idedupe.groups(items, index, db(), queued_decisions()) | {"writer": cfg.writer}

    @r.post("/duplicates")
    def decide(req: DecideRequest) -> dict:
        known = {i["id"] for i in ids.all_items(db(), cache, local)}
        items = [d.model_dump() for d in req.items]
        if bad := [d["id"] for d in items if d["id"] not in known or d["duplicate_of"] not in known]:
            raise HTTPException(status.HTTP_404_NOT_FOUND, f"No identity {bad}")
        if cfg.writer:
            return {"applied": idedupe.apply(cfg.main_db, items, by=cfg.machine), "shared": True}
        imports.queue(cfg, repo, "identity-dedupe", items, "dedupe", "")
        decided.add([d | {"id": d["id"]} for d in items])
        return {"applied": items, "shared": False}

    @r.get("/tree")
    def tree() -> dict:
        """Each identity with the derived ones that come from it, grouped by family."""
        items = ids.all_items(db(), cache, local)
        children: dict[str, list[str]] = {}
        for i in items:
            if i.get("derivation"):
                for p in i["derivation"]["parents"]:
                    children.setdefault(p if isinstance(p, str) else _first_root(p), []).append(i["id"])
        brief = {
            i["id"]: {k: i.get(k) for k in ("id", "name", "lhs", "rhs", "status", "origin")}
            | {"family": idedupe.family(i), "derivation": i.get("derivation")}
            for i in items
        }
        derived = {c for cs in children.values() for c in cs}

        def node(i: str, seen: frozenset = frozenset()) -> dict:
            kids = [
                node(c, seen | {i}) for c in sorted(set(children.get(i, []))) if c not in seen and c in brief
            ]
            return brief[i] | {"children": kids}

        roots = [node(i) for i in brief if i not in derived]
        fams = [
            {"family": f, "label": label, "roots": [n for n in roots if n["family"] == f]}
            for f, label in idedupe.FAMILIES.items()
        ]
        return {"families": [f for f in fams if f["roots"]]}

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
