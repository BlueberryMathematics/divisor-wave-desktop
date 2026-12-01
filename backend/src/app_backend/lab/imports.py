"""Imports from any machine into the shared lab: OEIS entries and formulas extracted from papers.

A machine that isn't the writer can't change lab.sql, so it queues a batch in the lab repo
(imports/<machine>/<id>.json, one writer per file) and the writer ingests it on its next poll,
recording imports/done/<id>.json. On the writer itself, ingest runs straight away.

Batch: {"id", "machine", "created", "kind": "formulas" | "oeis" | "dedupe" | "identities", "origin", "ref",
        "items": [...]}
  formulas item: {"latex", "name"?, "notes"?, "tags"?}
  oeis item:     {"anum", "name"?, "data"?, "formula"?, "keywords"?, "author"?, "mine"?, "latex"?}
                 (with "latex", the entry is also added as a formula of origin oeis, ref = anum)
  dedupe item:   {"formula_id", "duplicate_of", "decision": "merge" | "separate", "how"?, "factor"?,
                 "exponent"?} (see dedupe.py; the whole batch is applied at once)
  identities item: an identity as in identities/seed/identities.json (re-checked when ingested)
  identity-dedupe item: {"id", "duplicate_of", "decision": "merge" | "separate", "how"?}
"""

import sqlite3
import time
import uuid
from pathlib import Path

from . import dedupe, origins
from .config import LabConfig
from .repo import LabRepo
from .store import lab_call


def queue(cfg: LabConfig, repo: LabRepo, kind: str, items: list[dict], origin: str, ref: str = "") -> dict:
    batch = {
        "id": time.strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:4],
        "machine": cfg.machine,
        "created": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "kind": kind,
        "origin": origin,
        "ref": ref,
        "items": items,
    }
    rel = f"imports/{cfg.machine}/{batch['id']}.json"
    repo.write_json(rel, batch)
    if cfg.writer:
        ingest(cfg, repo, cfg.main_db)
    elif not repo.push(f"import {kind} {batch['id']} ({len(items)})", [rel]):
        batch["error"] = f"queued locally, push failed: {repo.error}"
    return batch


def pending(repo: LabRepo) -> list[dict]:
    done = {p.stem for p in repo.glob("imports/done/*.json")}
    out = []
    for p in repo.glob("imports/*/*.json"):
        if (
            p.parent.name != "done"
            and p.stem not in done
            and (b := repo.read_json(str(p.relative_to(repo.path))))
        ):
            out.append(
                {k: b.get(k) for k in ("id", "machine", "created", "kind", "origin", "ref")}
                | {"n": len(b.get("items", []))}
            )
    return sorted(out, key=lambda b: b["created"])


def _upsert_oeis(db: Path, item: dict, formula_ids: list[int]) -> None:
    con = sqlite3.connect(db)
    try:
        con.executescript(origins.SCHEMA)
        # a re-import keeps the formulas already linked and Leo's mark
        prev = con.execute(
            "SELECT formula_ids, mine FROM oeis_entries WHERE anum = ?", (item["anum"].upper(),)
        ).fetchone()
        if prev:
            formula_ids = list(
                dict.fromkeys([*(int(i) for i in (prev[0] or "").split(",") if i), *formula_ids])
            )
            item = item | {"mine": bool(prev[1]) or bool(item.get("mine"))}
        con.execute(
            "INSERT OR REPLACE INTO oeis_entries (anum, name, data, formula, keywords, author, mine, "
            "formula_ids, fetched) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                item["anum"].upper(),
                item.get("name", ""),
                item.get("data", ""),
                item.get("formula", ""),
                item.get("keywords", ""),
                item.get("author", ""),
                int(bool(item.get("mine"))),
                ",".join(str(i) for i in formula_ids),
                time.strftime("%Y-%m-%dT%H:%M:%S"),
            ),
        )
        con.commit()
    finally:
        con.close()


def _add_formula(db: Path, latex: str, name: str, notes: str, tags: str, origin: str, ref: str) -> dict:
    res = lab_call(
        db,
        "add",
        "--latex",
        latex,
        "--name",
        name[:100] or ref or origin,
        "--family",
        origin,
        "--tags",
        ",".join(t for t in (origin, tags) if t),
        "--source",
        f"{origin}:{ref}" if ref else origin,
        "--notes",
        notes[:500],
    )
    fid = res.get("id") or (res.get("duplicate_of") or {}).get("id")
    if fid and res.get("id"):  # a duplicate keeps the origin it already had
        origins.set_origin(db, int(fid), origin, ref)
    return {
        "latex": latex[:120],
        "id": fid,
        "duplicate": bool(res.get("duplicate_of")),
        "error": None if fid else str(res.get("error") or res.get("raw"))[:200],
    }


def ingest(cfg: LabConfig, repo: LabRepo, db: Path) -> int:
    """Writer only. Applies every pending batch; returns how many it applied."""
    origins.ensure(db)
    n = 0
    for b in pending(repo):
        batch = repo.read_json(f"imports/{b['machine']}/{b['id']}.json") or {}
        results = []
        if batch.get("kind") == "dedupe":
            results = dedupe.apply(db, batch.get("items", []), by=batch.get("machine", cfg.machine))
        elif batch.get("kind") == "identity-dedupe":
            from ..identities import dedupe as identity_dedupe

            results = identity_dedupe.apply(db, batch.get("items", []), by=batch.get("machine", cfg.machine))
        for item in batch.get("items", []) if batch.get("kind") not in ("dedupe", "identity-dedupe") else []:
            if batch.get("kind") == "oeis":
                fids = []
                if item.get("latex"):
                    r = _add_formula(
                        db,
                        item["latex"],
                        f"{item['anum']} {item.get('name', '')}",
                        item.get("formula", ""),
                        "oeis",
                        "oeis",
                        item["anum"].upper(),
                    )
                    results.append(r)
                    fids = [r["id"]] if r["id"] else []
                _upsert_oeis(db, item, fids)
                results.append({"anum": item["anum"]})
            elif batch.get("kind") == "identities":
                from ..identities import store as identities

                results.append(
                    identities.upsert(
                        db, item | {"origin": item.get("origin") or batch.get("origin", "generated")}
                    )
                )
            elif item.get("latex"):
                results.append(
                    _add_formula(
                        db,
                        item["latex"],
                        item.get("name", ""),
                        item.get("notes", ""),
                        item.get("tags", ""),
                        batch.get("origin", "paper"),
                        batch.get("ref", ""),
                    )
                )
        repo.write_json(
            f"imports/done/{b['id']}.json",
            {
                "id": b["id"],
                "ingested": time.strftime("%Y-%m-%dT%H:%M:%S"),
                "by": cfg.machine,
                "results": results,
            },
        )
        n += 1
    return n


def queued_dedupe(repo: LabRepo) -> dict[int, dict]:
    """formula_id → its decision in a dedupe batch the writer hasn't ingested yet (latest wins)."""
    out = {}
    for b in pending(repo):
        if b["kind"] == "dedupe":
            for it in (repo.read_json(f"imports/{b['machine']}/{b['id']}.json") or {}).get("items", []):
                out[int(it["formula_id"])] = it | {"batch": b["id"]}
    return out


def done(repo: LabRepo, batch_id: str) -> dict | None:
    return repo.read_json(f"imports/done/{batch_id}.json")


def recent(repo: LabRepo, limit: int = 20) -> list[dict]:
    """Ingested batches, newest first, with what the batch was."""
    out = []
    for p in repo.glob("imports/done/*.json"):
        d = repo.read_json(f"imports/done/{p.name}") or {}
        src = (
            next(
                (
                    repo.read_json(str(q.relative_to(repo.path)))
                    for q in repo.glob(f"imports/*/{p.name}")
                    if q.parent.name != "done"
                ),
                None,
            )
            or {}
        )
        out.append(
            {k: src.get(k) for k in ("machine", "created", "kind", "origin", "ref")}
            | {
                "id": d.get("id", p.stem),
                "ingested": d.get("ingested"),
                "by": d.get("by"),
                "n": len(src.get("items", [])),
            }
            | {"results": d.get("results", [])}
        )
    return sorted(out, key=lambda b: b["ingested"] or "", reverse=True)[:limit]
