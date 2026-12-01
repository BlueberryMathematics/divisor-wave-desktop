"""Duplicate formulas and structural families in the lab db.

Detection (canon.py) is three ways: the same canonical form (β/m choices, factor order), the same values
at the sample points, and the same function up to a constant factor or an exponent (zeros and poles on
2..60 must line up too). Duplicates are grouped under one canonical formula.

Nothing is deleted. A merge is a row in formula_duplicates (formula_id → duplicate_of), a "keep
separate" a row in formula_distinct; both tables are CREATE TABLE IF NOT EXISTS and travel in lab.sql.
Only the writer changes them; other machines queue decisions as imports of kind "dedupe".

Fingerprints are cached next to each db (<db>.canon.json), keyed by the formula's text, since the
mirror is rebuilt from lab.sql on every sync.
"""

import collections
import hashlib
import itertools
import json
import os
import sqlite3
import threading
import time
from pathlib import Path

import formula_db
import sympy as sp

from .. import canon
from . import origins

SCHEMA = """
CREATE TABLE IF NOT EXISTS formula_duplicates (
  formula_id INTEGER PRIMARY KEY REFERENCES formulas(id),
  duplicate_of INTEGER NOT NULL REFERENCES formulas(id), how TEXT, factor REAL, exponent REAL,
  by TEXT, created TEXT);
CREATE TABLE IF NOT EXISTS formula_distinct (
  a INTEGER NOT NULL REFERENCES formulas(id), b INTEGER NOT NULL REFERENCES formulas(id),
  by TEXT, created TEXT, PRIMARY KEY (a, b));
"""

# how a member relates to its canonical formula, strongest first
HOW = ("form", "values", "same", "scaled", "power")

_LOCK = threading.Lock()
_MEM: dict[str, tuple[float, dict]] = {}


def _rows(db: Path, sql: str, params: tuple = ()) -> list[dict]:
    if not db.exists():
        return []
    con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    try:
        return [dict(r) for r in con.execute(sql, params)]
    except sqlite3.OperationalError:  # a mirror from before these tables existed
        return []
    finally:
        con.close()


def _src(row: dict) -> str:
    return hashlib.sha1(f"{row['latex']}\x00{row['sympy']}".encode()).hexdigest()[:16]


def entry(expr: sp.Expr) -> dict:
    return {"key": canon.canon_key(expr), "fp": canon.fingerprint(expr), "family": canon.family(expr)}


def index(db: Path) -> dict[int, dict]:
    """id → {key, fp, family} for every formula (sequences excluded); computes what the cache lacks."""
    with _LOCK:
        mtime = db.stat().st_mtime if db.exists() else 0.0
        hit = _MEM.get(str(db))
        if hit and hit[0] == mtime:
            return hit[1]
        cache_path = db.with_suffix(".canon.json")
        # the scratch db starts as a copy of the mirror, so its cache is a good start (entries check src)
        seed = [cache_path] + sorted(db.parent.glob("*.canon.json"))
        cache = {}
        for p in seed:
            try:
                cache = json.loads(p.read_text())
                break
            except (OSError, ValueError):
                continue
        out, changed = {}, False
        # broken rows lost part of their formula (an indicator stored as a bare symbol): not comparable
        sql = (
            "SELECT id, name, latex, sympy, defaults FROM formulas "
            "WHERE kind != 'sequence' AND status != 'broken'"
        )
        for row in _rows(db, sql):
            src = _src(row)
            c = cache.get(str(row["id"]))
            if not c or c.get("src") != src:
                try:
                    c = {"src": src, **entry(formula_db.expr_of(row))}
                except Exception as ex:  # noqa: BLE001 - a row the lab itself can't read
                    c = {"src": src, "error": f"{type(ex).__name__}: {ex}"[:200]}
                cache[str(row["id"])] = c
                changed = True
            if "error" not in c:
                out[row["id"]] = c
        if changed:
            tmp = cache_path.with_suffix(".tmp")
            tmp.write_text(json.dumps(cache))
            os.replace(tmp, cache_path)
        _MEM[str(db)] = (mtime, out)
        return out


def decisions(db: Path) -> tuple[dict[int, dict], set[tuple[int, int]]]:
    merged = {r["formula_id"]: r for r in _rows(db, "SELECT * FROM formula_duplicates")}
    distinct = {(r["a"], r["b"]) for r in _rows(db, "SELECT a, b FROM formula_distinct")}
    return merged, distinct


def resolve(merged: dict[int, dict], fid: int) -> int:
    """Follow duplicate_of to the formula that stands for the group."""
    seen = set()
    while fid in merged and fid not in seen:
        seen.add(fid)
        fid = merged[fid]["duplicate_of"]
    return fid


def _pair(a: int, b: int) -> tuple[int, int]:
    return (a, b) if a < b else (b, a)


def _link(a: dict, b: dict) -> dict | None:
    if a["key"] == b["key"]:
        return {"how": "form", "factor": 1.0, "exponent": 1.0}
    if a["fp"]["hash"] == b["fp"]["hash"]:
        return {"how": "values", "factor": 1.0, "exponent": 1.0}
    return canon.relation(a["fp"], b["fp"])


def edges(idx: dict[int, dict], distinct: set) -> dict[tuple[int, int], dict]:
    """Every related pair: same key or hash anywhere, relations within a zero/pole-signature bucket."""
    out = {}
    for field in ("key", "hash"):
        groups = collections.defaultdict(list)
        for fid, e in idx.items():
            groups[e["key"] if field == "key" else e["fp"]["hash"]].append(fid)
        for ids in groups.values():
            for a, b in itertools.combinations(sorted(ids), 2):
                out.setdefault(
                    (a, b), {"how": "form" if field == "key" else "values", "factor": 1.0, "exponent": 1.0}
                )
    buckets = collections.defaultdict(list)
    for fid, e in idx.items():
        buckets[canon.signature(e["fp"])].append(fid)
    for ids in buckets.values():
        for a, b in itertools.combinations(sorted(ids), 2):
            if (a, b) not in out and (r := canon.relation(idx[a]["fp"], idx[b]["fp"])):
                out[(a, b)] = r
    return {p: r for p, r in out.items() if p not in distinct}


def _meta(db: Path, ids: list[int]) -> dict[int, dict]:
    if not ids:
        return {}
    tables = {r["name"] for r in _rows(db, "SELECT name FROM sqlite_master WHERE type='table'")}
    join = origins.ORIGIN_JOIN if "formula_origins" in tables else ""
    ocol = origins.ORIGIN_COL if join else "'generated'"
    rows = _rows(
        db,
        f"SELECT f.id, f.name, f.family, f.latex, f.status, f.created, {ocol} AS origin, "
        "(SELECT max(total) FROM scores s WHERE s.formula_id = f.id) AS score, "
        "(SELECT count(*) FROM hypotheses h WHERE h.predictions LIKE f.id || '|%') AS hypotheses "
        f"FROM formulas f {join} WHERE f.id IN ({','.join('?' * len(ids))})",
        tuple(ids),
    )
    return {r["id"]: r for r in rows}


def _rank(m: dict) -> tuple:
    """Which member stands for a group: Leo's own, then the best scored, then the oldest."""
    return (m.get("origin") != "mine", -(m.get("score") or 0), m["id"])


def groups(db: Path, queued: dict[int, dict] | None = None) -> dict:
    """Groups of duplicates under a canonical formula, pending ones first."""
    idx = index(db)
    merged, distinct = decisions(db)
    es = edges(idx, distinct)
    parent = {i: i for i in idx}

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for a, b in es:
        parent[find(a)] = find(b)
    for fid, m in merged.items():  # a decided merge holds even if detection no longer links the pair
        if fid in parent and m["duplicate_of"] in parent:
            parent[find(fid)] = find(m["duplicate_of"])
    clusters = collections.defaultdict(list)
    for i in idx:
        clusters[find(i)].append(i)
    clusters = [c for c in clusters.values() if len(c) > 1]
    meta = _meta(db, [i for c in clusters for i in c])
    queued = queued or {}
    out = []
    for c in clusters:
        targets = {resolve(merged, i) for i in c if i in merged}
        canon_id = min(targets or c, key=lambda i: _rank(meta.get(i, {"id": i})))
        members = []
        for i in sorted(c):
            if i == canon_id or _pair(i, canon_id) in distinct:  # kept apart from this group's formula
                continue
            link = (
                es.get(_pair(i, canon_id))
                or _link(idx[i], idx[canon_id])
                or {"how": "linked", "factor": None, "exponent": None}
            )
            if i in merged:
                state = "merged"
                link = {k: merged[i][k] for k in ("how", "factor", "exponent")} | {
                    "how": merged[i]["how"] or link["how"]
                }
            elif i in queued:
                state = "queued"
            else:
                state = "pending"
            members.append(meta.get(i, {"id": i}) | link | {"state": state, "shape": idx[i]["family"]})
        if not members:
            continue
        out.append(
            {
                "canonical": meta.get(canon_id, {"id": canon_id}) | {"shape": idx[canon_id]["family"]},
                "members": sorted(
                    members, key=lambda m: (HOW.index(m["how"]) if m["how"] in HOW else 9, m["id"])
                ),
                "pending": sum(m["state"] == "pending" for m in members),
            }
        )
    out.sort(key=lambda g: (-g["pending"], -len(g["members"]), g["canonical"]["id"]))
    return {
        "groups": out,
        "formulas": len(idx),
        "pending": sum(g["pending"] for g in out),
        "merged": len(merged),
        "kept_separate": len(distinct),
    }


def apply(db: Path, items: list[dict], by: str) -> list[dict]:
    """Writer only. item: {"formula_id", "duplicate_of", "decision": "merge" | "separate", "how"?, ...}."""
    now = time.strftime("%Y-%m-%dT%H:%M:%S")
    con = sqlite3.connect(db)
    out = []
    try:
        con.executescript(SCHEMA)
        for it in items:
            a, b = int(it["formula_id"]), int(it["duplicate_of"])
            if a == b:
                out.append({"formula_id": a, "error": "a formula can't duplicate itself"})
                continue
            if it.get("decision") == "merge":
                con.execute("DELETE FROM formula_distinct WHERE a = ? AND b = ?", _pair(a, b))
                con.execute(
                    "INSERT OR REPLACE INTO formula_duplicates VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (a, b, it.get("how"), it.get("factor"), it.get("exponent"), by, now),
                )
            elif it.get("decision") == "separate":
                con.execute(
                    "DELETE FROM formula_duplicates WHERE formula_id = ? AND duplicate_of = ?", (a, b)
                )
                con.execute(
                    "INSERT OR REPLACE INTO formula_distinct VALUES (?, ?, ?, ?)", (*_pair(a, b), by, now)
                )
            else:
                out.append({"formula_id": a, "error": f"unknown decision {it.get('decision')!r}"})
                continue
            out.append({"formula_id": a, "duplicate_of": b, "decision": it["decision"]})
        con.commit()
    finally:
        con.close()
    _MEM.pop(str(db), None)
    return out


def shapes(db: Path) -> list[dict]:
    """Structural families with counts, in FAMILIES order."""
    c = collections.Counter(e["family"] for e in index(db).values())
    return [{"family": f, "label": canon.FAMILIES[f], "n": c[f]} for f in canon.FAMILIES if c[f]]


def shape_ids(db: Path, family: str) -> list[int]:
    return sorted(i for i, e in index(db).items() if e["family"] == family)


def duplicate_ids(db: Path) -> set[int]:
    merged, _ = decisions(db)
    return set(merged)


def check(db: Path, expr: sp.Expr) -> dict | None:
    """A new proposal against the canonical set: the formula it duplicates and how, or None."""
    idx = index(db)
    merged, _ = decisions(db)
    try:
        new = entry(expr)
    except Exception:  # noqa: BLE001 - let the normal add report it
        return None
    sig = canon.signature(new["fp"])
    best = None
    for fid, e in idx.items():
        if fid in merged:
            continue
        if (
            e["key"] != new["key"]
            and e["fp"]["hash"] != new["fp"]["hash"]
            and canon.signature(e["fp"]) != sig
        ):
            continue
        if (r := _link(new, e)) and (best is None or HOW.index(r["how"]) < HOW.index(best["how"])):
            best = r | {"id": fid}
    return best
