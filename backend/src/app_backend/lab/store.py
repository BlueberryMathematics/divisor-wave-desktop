"""The formula db: in-process calls into formula_db, lab.sql export/import, and read queries for the UI."""

import contextlib
import hashlib
import io
import json
import os
import shutil
import sqlite3
import threading
from pathlib import Path

import formula_db

from . import origins

# formula_db is not thread-safe (module state, one connection per call); model calls run in parallel,
# lab calls go one at a time.
_LOCK = threading.Lock()


def lab_call(db: Path, *args) -> dict:
    buf, errbuf = io.StringIO(), io.StringIO()
    err = None
    with _LOCK, contextlib.redirect_stdout(buf), contextlib.redirect_stderr(errbuf):
        try:
            formula_db.main(["--db", str(db), *[str(a) for a in args]])
        except SystemExit as ex:
            err = ex.code
        except Exception as ex:  # noqa: BLE001
            return {"success": False, "error": f"{type(ex).__name__}: {ex}"}
    text = buf.getvalue().strip() or (err if isinstance(err, str) else "") or errbuf.getvalue().strip()
    try:
        return json.loads(text)
    except Exception:  # noqa: BLE001
        return {"success": False, "raw": text[:2000]}


def export_sql(db: Path, out: Path) -> bool:
    """Write the db as SQL text (diffs and packs well in git). Returns whether the file changed."""
    con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
    try:
        text = "\n".join(con.iterdump()) + "\n"
    finally:
        con.close()
    if out.exists() and out.read_text(encoding="utf-8") == text:
        return False
    tmp = out.with_suffix(".sql.tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, out)
    return True


def import_sql(sql: Path, db: Path) -> bool:
    """Rebuild db from lab.sql when it changed since the last import. Returns whether it rebuilt."""
    if not sql.exists():
        return False
    digest = hashlib.sha256(sql.read_bytes()).hexdigest()
    stamp = db.with_suffix(".sha256")
    if db.exists() and stamp.exists() and stamp.read_text() == digest:
        return False
    db.parent.mkdir(parents=True, exist_ok=True)
    tmp = db.with_suffix(".db.tmp")
    tmp.unlink(missing_ok=True)
    con = sqlite3.connect(tmp)
    try:
        con.executescript(sql.read_text(encoding="utf-8"))
        con.commit()
    finally:
        con.close()
    with _LOCK:
        os.replace(tmp, db)
    stamp.write_text(digest)
    return True


def fresh_scratch(mirror: Path, scratch: Path) -> None:
    """Local runs start from the shared lab, so their dedupe and seeds match what tester knows."""
    scratch.parent.mkdir(parents=True, exist_ok=True)
    if mirror.exists():
        with _LOCK:
            shutil.copyfile(mirror, scratch)
    elif not scratch.exists():
        lab_call(scratch, "init")


def _rows(db: Path, sql: str, params: tuple = ()) -> list[dict]:
    if not db.exists():
        return []
    con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    try:
        return [dict(r) for r in con.execute(sql, params).fetchall()]
    finally:
        con.close()


def counts(db: Path) -> dict[str, int]:
    out = {}
    for table in ("formulas", "hypotheses", "scores", "sequences", "oeis_links"):
        rows = _rows(db, f"SELECT count(*) AS n FROM {table}")
        out[table] = rows[0]["n"] if rows else 0
    out["supported"] = (
        _rows(db, "SELECT count(*) AS n FROM hypotheses WHERE status='supported'") or [{"n": 0}]
    )[0]["n"]
    return out


def _tables(db: Path) -> set[str]:
    return {r["name"] for r in _rows(db, "SELECT name FROM sqlite_master WHERE type = 'table'")}


def _origin_sql(tables: set[str]) -> tuple[str, str, str]:
    """(join, origin column, ref column); a mirror from before origins existed reads as generated."""
    if "formula_origins" in tables:
        return origins.ORIGIN_JOIN, origins.ORIGIN_COL, "COALESCE(o.ref, '')"
    return "", "'generated'", "''"


def _ids(text: str | None) -> list[int]:
    return [int(i) for i in (text or "").split(",") if i.strip().isdigit()]


SORTS = {
    "new": "f.id DESC",
    "old": "f.id ASC",
    "score": "s.total IS NULL, s.total DESC, f.id DESC",
    "name": "f.name COLLATE NOCASE, f.id",
}


def formulas(
    db: Path,
    q: str = "",
    family: str = "",
    origin: tuple[str, ...] = (),
    ids: list[int] | None = None,
    exclude: set[int] | None = None,
    sort: str = "new",
    limit: int = 100,
    offset: int = 0,
) -> list[dict]:
    join, ocol, rcol = _origin_sql(_tables(db))
    where, params = ["f.kind != 'sequence'"], []
    if ids is not None:  # ids come from the structural index, never from the request
        where.append(f"f.id IN ({','.join(str(int(i)) for i in ids) or 'NULL'})")
    if exclude:
        where.append(f"f.id NOT IN ({','.join(str(int(i)) for i in exclude)})")
    if q:
        where.append("(f.name LIKE ? OR f.latex LIKE ? OR f.notes LIKE ? OR f.tags LIKE ?)")
        params += [f"%{q}%"] * 4
    if family:
        where.append("f.family = ?")
        params.append(family)
    if origin:
        where.append(f"{ocol} IN ({','.join('?' * len(origin))})")
        params += list(origin)
    sql = (
        "SELECT f.id, f.slug, f.name, f.family, f.latex, f.status, f.tags, f.source, f.notes, f.created, "
        f"s.total AS score, {ocol} AS origin, {rcol} AS origin_ref "
        f"FROM formulas f LEFT JOIN scores s ON s.formula_id = f.id {join} "
        f"WHERE {' AND '.join(where)} ORDER BY {SORTS[sort]} LIMIT ? OFFSET ?"
    )
    return _rows(db, sql, (*params, limit, offset))


def origin_counts(db: Path) -> dict:
    tables = _tables(db)
    join, ocol, _ = _origin_sql(tables)
    counts = dict.fromkeys(origins.ORIGINS, 0)
    if "formulas" in tables:
        sql = (
            f"SELECT {ocol} AS origin, count(*) AS n FROM formulas f {join} "
            "WHERE f.kind != 'sequence' GROUP BY 1"
        )
        for r in _rows(db, sql):
            counts[r["origin"]] = r["n"]
    return {
        "counts": counts,
        "tracked": "formula_origins" in tables,
        "oeis_entries": len(_oeis_index(db, tables)) if tables else 0,
    }


def formula(db: Path, fid: int) -> dict | None:
    rows = _rows(db, "SELECT * FROM formulas WHERE id = ?", (fid,))
    if not rows:
        return None
    out = rows[0]
    tables = _tables(db)
    join, ocol, rcol = _origin_sql(tables)
    out |= _rows(
        db, f"SELECT {ocol} AS origin, {rcol} AS origin_ref FROM formulas f {join} WHERE f.id = ?", (fid,)
    )[0]
    out["hypotheses"] = _rows(
        db,
        "SELECT id, statement, status, results FROM hypotheses WHERE predictions LIKE ? ORDER BY id DESC",
        (f"{fid}|%",),
    )
    out["scores"] = _rows(db, "SELECT * FROM scores WHERE formula_id = ?", (fid,))
    index = _oeis_index(db, tables)
    out["oeis"] = [
        {"anum": a, "relation": rel, "name": e["name"], "state": e["state"]}
        for a, e in sorted(index.items())
        for f, rel in e["links"]
        if f == fid
    ]
    return out


def _oeis_index(db: Path, tables: set[str]) -> dict[str, dict]:
    """Every A-number the lab knows: fetched entries plus ones only linked from a formula."""
    out: dict[str, dict] = {}
    if "oeis_entries" in tables:
        for r in _rows(db, "SELECT * FROM oeis_entries"):
            r["anum"] = r["anum"].upper()
            r["mine"] = bool(r["mine"])
            r["state"] = "fetched"
            r["links"] = [(i, "imported") for i in _ids(r.pop("formula_ids"))]
            out[r["anum"]] = r
    if "oeis_links" in tables:
        for r in _rows(db, "SELECT formula_id, anum, relation FROM oeis_links WHERE anum IS NOT NULL"):
            a = r["anum"].upper()
            e = out.setdefault(
                a,
                {
                    "anum": a,
                    **dict.fromkeys(("name", "data", "formula", "keywords", "author"), ""),
                    "mine": False,
                    "fetched": None,
                    "state": "linked",
                    "links": [],
                },
            )
            link = (r["formula_id"], r["relation"] or "linked")
            if r["formula_id"] is not None and link not in e["links"]:
                e["links"].append(link)
    return out


def _with_queued(index: dict[str, dict], queued: dict[str, dict]) -> dict[str, dict]:
    for a, it in queued.items():
        if a in index:
            index[a]["queued"] = it["batch"]
        else:
            index[a] = {
                "anum": a,
                **{k: it.get(k) or "" for k in ("name", "data", "formula", "keywords", "author")},
                "mine": bool(it.get("mine")),
                "fetched": None,
                "state": "queued",
                "links": [],
                "queued": it["batch"],
            }
    return index


def oeis_list(
    db: Path,
    q: str = "",
    mine: bool | None = None,
    queued: dict | None = None,
    limit: int = 100,
    offset: int = 0,
) -> list[dict]:
    index = _with_queued(_oeis_index(db, _tables(db)), queued or {})
    ql = q.strip().lower()
    rows = []
    for a in sorted(index):
        e = index[a]
        if mine is not None and e["mine"] != mine:
            continue
        if ql and not any(
            ql in str(e.get(k) or "").lower()
            for k in ("anum", "name", "keywords", "author", "formula", "data")
        ):
            continue
        rows.append(
            {k: e.get(k) for k in ("anum", "name", "mine", "state", "fetched", "keywords", "author")}
            | {"linked": len({f for f, _ in e["links"]}), "queued": e.get("queued")}
        )
    return rows[offset : offset + limit]


def oeis_entry(db: Path, anum: str, queued: dict | None = None) -> dict | None:
    tables = _tables(db)
    e = _with_queued(_oeis_index(db, tables), queued or {}).get(anum.upper())
    if e is None:
        return None
    links = e.pop("links")
    e.setdefault("queued", None)
    e["terms"] = [t.strip() for t in (e.get("data") or "").split(",") if t.strip()]
    e["formulas"] = []
    if ids := sorted({f for f, _ in links}):
        join, ocol, rcol = _origin_sql(tables)
        rel = {}
        for f, r in links:
            rel.setdefault(f, []).append(r)
        found = _rows(
            db,
            "SELECT f.id, f.slug, f.name, f.family, f.latex, f.status, "
            f"{ocol} AS origin, {rcol} AS origin_ref FROM formulas f {join} "
            f"WHERE f.id IN ({','.join('?' * len(ids))}) ORDER BY f.id",
            tuple(ids),
        )
        e["formulas"] = [f | {"relations": rel[f["id"]]} for f in found]
    return e


def hypotheses(db: Path, status: str = "", limit: int = 200) -> list[dict]:
    where = "WHERE status = ?" if status else ""
    params = (status,) if status else ()
    return _rows(
        db,
        f"SELECT id, statement, predictions, status, results FROM hypotheses {where} "
        "ORDER BY id DESC LIMIT ?",
        (*params, limit),
    )


def families(db: Path) -> list[dict]:
    return _rows(db, "SELECT family, count(*) AS n FROM formulas GROUP BY family ORDER BY n DESC")
