"""The identities database: the paper's sine-product, Γ and series identities, classical ones, and any the
lab adds, each with a numeric check.

The shared copy is the `identities` table in the lab db (CREATE TABLE IF NOT EXISTS only, like
lab/origins.py), written only by the writer and synced in lab.sql. The seed file (classical and
paper-extracted identities, all public) fills any id the table doesn't have yet, so every machine sees
them before the writer has run. Checks run locally on demand and are cached per machine.
"""

import hashlib
import json
import re
import sqlite3
import time
from pathlib import Path

from . import checks

SEED = Path(__file__).parent / "seed" / "identities.json"
ORIGINS = ("paper", "classical", "generated", "derived", "oeis", "mine")
STATUSES = ("verified", "failed", "unverified", "definition")

SCHEMA = """
CREATE TABLE IF NOT EXISTS identities (
  id TEXT PRIMARY KEY,
  name TEXT,
  lhs TEXT,
  rhs TEXT,
  origin TEXT,
  ref TEXT DEFAULT '',
  section TEXT DEFAULT '',
  page INTEGER,
  tex_line INTEGER,
  conditions TEXT DEFAULT '',
  kind TEXT DEFAULT 'identity',
  tags TEXT DEFAULT '[]',
  check_json TEXT,
  sympy_json TEXT,
  match_json TEXT DEFAULT '[]',
  notes TEXT DEFAULT '',
  status TEXT DEFAULT 'unverified',
  max_error REAL,
  verified TEXT,
  derivation_json TEXT,
  provenance_json TEXT,
  family TEXT DEFAULT '',
  created TEXT,
  updated TEXT);
"""

JSON_FIELDS = {
    "tags": "tags",
    "check": "check_json",
    "sympy": "sympy_json",
    "match": "match_json",
    "derivation": "derivation_json",
    "provenance": "provenance_json",
}
PLAIN = (
    "id",
    "name",
    "lhs",
    "rhs",
    "origin",
    "ref",
    "section",
    "page",
    "tex_line",
    "conditions",
    "kind",
    "notes",
    "family",
)


def seed() -> list[dict]:
    return json.loads(SEED.read_text(encoding="utf-8"))["identities"]


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:60] or "identity"


def check_hash(item: dict) -> str:
    return hashlib.sha1(json.dumps(item.get("check"), sort_keys=True).encode()).hexdigest()[:12]


def evaluate(item: dict) -> dict:
    """The stored verdict for an identity: definitions aren't checked; everything else must pass its check."""
    if item.get("kind") == "definition":
        return {"status": "definition", "max_error": None}
    r = checks.run(item.get("check") or {})
    return {"status": r["status"], "max_error": r["max_error"], "error": r.get("error")}


def _row_to_item(row: sqlite3.Row) -> dict:
    d = {k: row[k] for k in PLAIN}
    for k, col in JSON_FIELDS.items():
        d[k] = json.loads(row[col]) if row[col] else ([] if k in ("tags", "match") else None)
    d = {k: v for k, v in d.items() if v is not None or k in ("page", "tex_line", "check")}
    d |= {"status": row["status"], "max_error": row["max_error"], "verified": row["verified"]}
    return d


def rows(db: Path) -> list[dict]:
    if not db.exists():
        return []
    con = sqlite3.connect(db)
    con.row_factory = sqlite3.Row
    try:
        if not con.execute("SELECT 1 FROM sqlite_master WHERE name = 'identities'").fetchone():
            return []
        return [_row_to_item(r) for r in con.execute("SELECT * FROM identities")]
    finally:
        con.close()


def upsert(db: Path, item: dict, *, verify: bool = True, cache: "Cache | None" = None) -> dict:
    """Writer only. Inserts or replaces one identity, re-running its check."""
    item = dict(item)
    item["id"] = item.get("id") or slug(item.get("name") or item.get("lhs", ""))
    item.setdefault("kind", "identity")
    if not verify:
        verdict = {"status": "unverified", "max_error": None}
    elif cache and item.get("kind") != "definition" and (c := cache.get(item)):
        verdict = {"status": c["status"], "max_error": c["max_error"], "error": c.get("error")}
    else:
        verdict = evaluate(item)
        if cache and item.get("kind") != "definition":
            cache.put(item, verdict, save=False)
    now = time.strftime("%Y-%m-%dT%H:%M:%S")
    values = {k: item.get(k) for k in PLAIN} | {
        "name": item.get("name", ""),
        "origin": item.get("origin") or "generated",
        "kind": item["kind"],
        "family": item.get("family") or "",
        "status": verdict["status"],
        "max_error": verdict["max_error"],
        "verified": now,
        "updated": now,
    }
    for k, col in JSON_FIELDS.items():
        v = item.get(k)
        values[col] = json.dumps(v or []) if k in ("tags", "match") else (json.dumps(v) if v else None)
    con = sqlite3.connect(db)
    try:
        con.executescript(SCHEMA)
        prev = con.execute("SELECT created FROM identities WHERE id = ?", (item["id"],)).fetchone()
        values["created"] = prev[0] if prev else now
        cols = ", ".join(values)
        con.execute(
            f"INSERT OR REPLACE INTO identities ({cols}) VALUES ({', '.join('?' * len(values))})",  # noqa: S608
            tuple(values.values()),
        )
        con.commit()
    finally:
        con.close()
    return {"id": item["id"], **verdict}


def ensure(db: Path, cache: "Cache | None" = None) -> int:
    """Writer only: create the table and add the seed identities it lacks. Returns how many it added."""
    con = sqlite3.connect(db)
    try:
        con.executescript(SCHEMA)
        have = {r[0] for r in con.execute("SELECT id FROM identities")}
    finally:
        con.close()
    added = 0
    for item in seed():
        if item["id"] not in have:
            upsert(db, item, cache=cache)
            added += 1
    if cache and added:
        cache.save()
    return added


class Cache:
    """This machine's check results, keyed by identity id and the check's hash."""

    def __init__(self, path: Path) -> None:
        self.path = path
        try:
            self.data: dict = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            self.data = {}

    def get(self, item: dict) -> dict | None:
        e = self.data.get(item["id"])
        return e if e and e.get("hash") == check_hash(item) else None

    def put(self, item: dict, verdict: dict, save: bool = True) -> None:
        self.data[item["id"]] = {"hash": check_hash(item), "checked": time.strftime("%Y-%m-%dT%H:%M:%S")} | {
            k: verdict.get(k) for k in ("status", "max_error", "error")
        }
        if save:
            self.save()

    def save(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(json.dumps(self.data, indent=1), encoding="utf-8")


def fill(items: list[dict], cache: Cache) -> int:
    """Check what this machine has no result for (seed rows on a fresh install). Returns how many ran."""
    todo = [i for i in items if i.get("kind") != "definition" and not i.get("shared") and not cache.get(i)]
    for item in todo:
        cache.put(item, checks.run(item.get("check") or {}), save=False)
    if todo:
        cache.save()
    return len(todo)


class Local:
    """Identities kept on this machine and queued for the writer, shown until the shared table has them."""

    def __init__(self, path: Path) -> None:
        self.path = path
        try:
            self.items: dict[str, dict] = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            self.items = {}

    def add(self, items: list[dict]) -> None:
        for i in items:
            self.items[i["id"]] = i
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(json.dumps(self.items, indent=1), encoding="utf-8")


def all_items(db: Path, cache: Cache, local: Local | None = None) -> list[dict]:
    """Seed, then this machine's queued ones, then the shared table (which wins), with local check results."""
    blank = {"status": None, "max_error": None, "verified": None, "shared": False}
    by_id = {i["id"]: i | blank for i in seed()}
    for i in local.items.values() if local else []:
        by_id[i["id"]] = i | blank | {"queued": True}
    for r in rows(db):
        by_id[r["id"]] = r | {"shared": True}
    out = []
    for item in by_id.values():
        if item.get("kind") == "definition":
            item["status"] = "definition"
        elif c := cache.get(item):
            item |= {"status": c["status"], "max_error": c["max_error"], "verified": c["checked"]}
        item["status"] = item["status"] or "unverified"
        out.append(item)
    return out


def linked_formulas(db: Path, item: dict, limit: int = 30) -> list[dict]:
    """Lab formulas whose LaTeX matches every pattern in the identity's `match` list."""
    pats = [re.compile(p) for p in item.get("match") or []]
    if not pats or not db.exists():
        return []
    con = sqlite3.connect(db)
    try:
        found = []
        for fid, name, latex in con.execute("SELECT id, name, latex FROM formulas ORDER BY id DESC"):
            if latex and all(p.search(latex) for p in pats):
                found.append({"id": fid, "name": name, "latex": latex})
                if len(found) >= limit:
                    break
        return found
    except sqlite3.Error:
        return []
    finally:
        con.close()
