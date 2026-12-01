"""Duplicate identities and families.

Three ways two identities can be the same:
- form: both sides have the same canonical form (canon.canon_key on the LaTeX read by the transpiler,
  variable renamed to z), up to swapping the sides; where the LaTeX doesn't parse, the check code with
  bound names normalised stands in;
- substitution: one is the other at z → 2z, z/2, z+1, 1 − z, ... (the form of the moved identity);
- values / scaled: both sides take the same values at fixed sample points (up to swapping), or the same
  up to a constant factor, and the LaTeX is alike. Values alone can't tell a duplicate from a different
  identity about the same function (the Weierstrass product and the reflection formula both equal
  sin πz), hence the similarity gate.

Decisions go in identity_duplicates / identity_distinct (CREATE TABLE IF NOT EXISTS, like the formula
dedupe); shared rows are never deleted. Fingerprints are cached per machine by the check's hash.
"""

import collections
import difflib
import hashlib
import json
import re
import sqlite3
import threading
import time
from pathlib import Path

from . import checks, derive

SCHEMA = """
CREATE TABLE IF NOT EXISTS identity_duplicates (
  id TEXT PRIMARY KEY, duplicate_of TEXT NOT NULL, how TEXT, by TEXT, at TEXT);
CREATE TABLE IF NOT EXISTS identity_distinct (
  a TEXT NOT NULL, b TEXT NOT NULL, by TEXT, at TEXT, PRIMARY KEY (a, b));
"""

HOW = ("form", "values", "scaled", "substitution")
SAMPLES = ["0.37+0.11j", "0.81+0.23j", "1.3+0.4j", "0.6", "2.2+0.7j"]
S_SAMPLES = ["2.0", "2.7", "3.5", "2.4+1.3j", "3.1-0.8j"]
INT_SAMPLES = [7, 12, 30]
MAX_CANON_TEX = 400  # longer LaTeX skips SymPy and uses the check-code key
MAX_CANON_OPS = 60
SIMILAR = 0.6  # LaTeX similarity a values/scaled match also needs: same function is not same identity
RTOL = 1e-8
_LOCK = threading.Lock()

# ---------- fingerprints ----------


def _samples(item: dict) -> tuple[str | None, list]:
    var = derive.main_var(item)
    if not var:
        return None, []
    if derive.is_integer_var(item, var):
        return var, INT_SAMPLES
    pts = [
        complex(str(p[var]).replace(" ", ""))
        for p in (item.get("check") or {}).get("points") or []
        if var in p
    ]
    # Dirichlet series and Euler products only converge for Re s > 1; sample where the check does
    right = var == "s" or (pts and min(p.real for p in pts) >= 1)
    return var, [complex(s) for s in (S_SAMPLES if right else SAMPLES)]


def fingerprint(item: dict) -> dict | None:
    """{"var", "lhs", "rhs"}: both sides at the sample points; None without a check."""
    c = item.get("check")
    if not c or not c.get("lhs") or not c.get("rhs"):
        return None
    var, pts = _samples(item)
    try:
        base = checks.sample(c, var, pts)
    except checks.CheckError:
        return None
    enc = lambda vs: [None if v is None else [v.real, v.imag] for v in vs]  # noqa: E731
    return {"var": var, "lhs": enc(base["lhs"]), "rhs": enc(base["rhs"])}


def moved_forms(item: dict) -> dict[str, str]:
    """Form key of the identity at each substitution in derive.SUBSTITUTIONS."""
    out = {}
    for cand in derive.op_subst(item):
        if k := form_key(cand):
            out[cand["derivation"]["args"]["to"]] = k
    return out


def similarity(a: dict, b: dict) -> float:
    """How alike the LaTeX of two identities is: the less alike side, in the better of the two pairings."""

    def r(x: str, y: str) -> float:
        return difflib.SequenceMatcher(
            None, re.sub(r"\\(left|right)|\s", "", x), re.sub(r"\\(left|right)|\s", "", y)
        ).ratio()

    straight = min(r(a["lhs"], b["lhs"]), r(a["rhs"], b["rhs"]))
    swapped = min(r(a["lhs"], b["rhs"]), r(a["rhs"], b["lhs"]))
    return max(straight, swapped)


def _dec(vs: list) -> list:
    return [None if v is None else complex(*v) for v in vs]


def _close(a: list, b: list) -> bool:
    pairs = [(x, y) for x, y in zip(_dec(a), _dec(b), strict=False) if x is not None and y is not None]
    if len(pairs) < max(1, len(a) // 2) or len(a) != len(b):
        return False
    return all(abs(x - y) <= RTOL * max(1.0, abs(y)) for x, y in pairs)


def _ratio(a: list, b: list) -> complex | None:
    """c with a = c·b at every sample, if there is one."""
    pairs = [
        (x, y)
        for x, y in zip(_dec(a), _dec(b), strict=False)
        if x is not None and y is not None and abs(y) > 1e-12
    ]
    if len(pairs) < 3 or len(a) != len(b):
        return None
    c = pairs[0][0] / pairs[0][1]
    if all(abs(x - c * y) <= RTOL * max(1.0, abs(x)) for x, y in pairs) and abs(c) > 1e-12:
        return c
    return None


def form_key(item: dict) -> str | None:
    """Canonical form of both sides, up to swapping them."""
    var = derive.main_var(item)
    keys = []
    for side in ("lhs", "rhs"):
        k = _canon(item.get(side) or "", var)
        if k is None:
            c = item.get("check") or {}
            if not c.get(side):
                return None
            src = derive.subst_src(c[side], {var: "z"}) if var and var != "z" else c[side]
            k = "code:" + derive.normal_src(src)
        keys.append(k)
    return "|".join(sorted(keys))


def _canon(tex: str, var: str | None) -> str | None:
    if not tex:
        return None
    try:
        import sympy as sp

        from .. import canon
        from ..transpiler import parse

        if len(tex) > MAX_CANON_TEX:
            return None
        e = parse(tex, "latex")
        if sp.count_ops(e) > MAX_CANON_OPS:  # canonicalising big trees costs far more than it finds
            return None
        if var and var != "z":
            e = e.xreplace({s: sp.Symbol("z") for s in e.free_symbols if s.name == var})
        return "canon:" + canon.canon_key(e)
    except Exception:  # noqa: BLE001 - the reader doesn't cover every identity; the code key stands in
        return None


def link(a: dict, b: dict) -> dict | None:
    """How b duplicates a, if it does: {"how", "detail"}. a and b are Index entries."""
    if a["form"] and a["form"] == b["form"]:
        return {"how": "form", "detail": "same canonical form"}
    if b["form"]:
        for label, k in a["moved"].items():
            if k == b["form"]:
                return {"how": "substitution", "detail": f"{b['id']} is {a['id']} at {label}"}
    if a["form"]:
        for label, k in b["moved"].items():
            if k == a["form"]:
                return {"how": "substitution", "detail": f"{a['id']} is {b['id']} at {label}"}
    fa, fb = a["fp"], b["fp"]
    if not fa or not fb or fa["var"] is None or fb["var"] is None or len(fa["lhs"]) != len(fb["lhs"]):
        return None
    if min(a["sim"].get(b["id"], 0), 1) < SIMILAR:
        return None
    for swapped in (False, True):
        x, y = (fb["rhs"], fb["lhs"]) if swapped else (fb["lhs"], fb["rhs"])
        if _close(fa["lhs"], x) and _close(fa["rhs"], y):
            return {
                "how": "values",
                "detail": "same values, similar form" + (", sides swapped" if swapped else ""),
            }
        if (c := _ratio(x, fa["lhs"])) is not None and _ratio(y, fa["rhs"]) is not None:
            return {"how": "scaled", "detail": f"both sides × {_fmt(c)}"}
    return None


def _fmt(c: complex) -> str:
    return f"{c.real:.6g}" if abs(c.imag) < 1e-12 else f"{c.real:.4g}{c.imag:+.4g}i"


# ---------- index, decisions, groups ----------


class Index:
    """Fingerprints and form keys per identity, cached on disk by the check's hash."""

    def __init__(self, path: Path) -> None:
        self.path = path
        try:
            self.data: dict = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            self.data = {}

    def entries(self, items: list[dict]) -> dict[str, dict]:
        from .store import check_hash

        with _LOCK:
            out, dirty = {}, False
            for i in items:
                if i.get("kind") == "definition":
                    continue
                tex = hashlib.sha1(f"{i.get('lhs')}\x00{i.get('rhs')}".encode()).hexdigest()[:8]
                h = f"{check_hash(i)}:{tex}"
                e = self.data.get(i["id"])
                if not e or e.get("hash") != h:
                    e = {"hash": h, "form": form_key(i), "fp": fingerprint(i), "moved": moved_forms(i)}
                    self.data[i["id"]] = e
                    dirty = True
                out[i["id"]] = e | {"id": i["id"]}
            if dirty:
                self.path.parent.mkdir(parents=True, exist_ok=True)
                self.path.write_text(json.dumps(self.data), encoding="utf-8")
            return out


def _rows(db: Path, sql: str) -> list[dict]:
    if not db.exists():
        return []
    con = sqlite3.connect(db)
    con.row_factory = sqlite3.Row
    try:
        return [dict(r) for r in con.execute(sql)]
    except sqlite3.Error:
        return []
    finally:
        con.close()


def decisions(db: Path, local: list[dict] = ()) -> tuple[dict[str, dict], set[tuple[str, str]]]:
    merged = {r["id"]: r for r in _rows(db, "SELECT * FROM identity_duplicates")}
    distinct = {(r["a"], r["b"]) for r in _rows(db, "SELECT a, b FROM identity_distinct")}
    for d in local:  # this machine's queued decisions, until the writer has them
        if d["decision"] == "merge":
            merged[d["id"]] = {
                "id": d["id"],
                "duplicate_of": d["duplicate_of"],
                "how": d.get("how"),
                "queued": True,
            }
        else:
            distinct.add(_pair(d["id"], d["duplicate_of"]))
            merged.pop(d["id"], None)
    return merged, distinct


def _pair(a: str, b: str) -> tuple[str, str]:
    return (a, b) if a < b else (b, a)


def resolve(merged: dict[str, dict], i: str) -> str:
    seen = set()
    while i in merged and i not in seen:
        seen.add(i)
        i = merged[i]["duplicate_of"]
    return i


_ORIGIN_RANK = {"paper": 0, "classical": 1, "mine": 2, "oeis": 3, "derived": 4, "generated": 5}
_STATUS_RANK = {"verified": 0, "definition": 1, "unverified": 2, "failed": 3}


def _rank(item: dict) -> tuple:
    return (
        _STATUS_RANK.get(item.get("status"), 9),
        _ORIGIN_RANK.get(item.get("origin"), 9),
        len(item.get("lhs", "")) + len(item.get("rhs", "")),
        item["id"],
    )


def groups(items: list[dict], index: Index, db: Path, local: list[dict] = ()) -> dict:
    """Groups of duplicates under one canonical identity, the ones still to review first."""
    by_id = {i["id"]: i for i in items}
    idx = index.entries(items)
    merged, distinct = decisions(db, local)
    ids = sorted(idx)
    edges: dict[tuple[str, str], dict] = {}
    for n, a in enumerate(ids):
        for b in ids[n + 1 :]:
            if _pair(a, b) in distinct:
                continue
            ea, eb = idx[a] | {"sim": {b: similarity(by_id[a], by_id[b])}}, idx[b]
            if lk := link(ea, eb):
                edges[(a, b)] = lk
    parent = {i: i for i in ids}

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for (a, b), lk in edges.items():
        if lk["how"] != "substitution":  # substitutions are reported pairwise, never chained
            parent[find(a)] = find(b)
    for i, m in merged.items():
        if i in parent and m["duplicate_of"] in parent:
            parent[find(i)] = find(m["duplicate_of"])
    clusters = collections.defaultdict(list)
    for i in ids:
        clusters[find(i)].append(i)
    out = []
    for c in (c for c in clusters.values() if len(c) > 1):
        targets = {resolve(merged, i) for i in c if i in merged}
        head = min(targets or c, key=lambda i: _rank(by_id[i]))
        members = []
        for i in sorted(c):
            if i == head or _pair(i, head) in distinct:
                continue
            lk = edges.get(_pair(i, head)) or {"how": "linked", "detail": "through another member"}
            state = ("queued" if merged[i].get("queued") else "merged") if i in merged else "pending"
            members.append(_brief(by_id[i]) | lk | {"state": state})
        if members:
            members.sort(key=lambda m: (HOW.index(m["how"]) if m["how"] in HOW else 9, m["id"]))
            out.append(
                {
                    "canonical": _brief(by_id[head]),
                    "members": members,
                    "pending": sum(m["state"] == "pending" for m in members),
                }
            )
    for (a, b), lk in edges.items():
        if lk["how"] != "substitution" or find(a) == find(b):
            continue
        head, other = sorted((a, b), key=lambda i: _rank(by_id[i]))
        state = ("queued" if merged[other].get("queued") else "merged") if other in merged else "pending"
        out.append(
            {
                "canonical": _brief(by_id[head]),
                "members": [_brief(by_id[other]) | lk | {"state": state}],
                "pending": int(state == "pending"),
            }
        )
    out.sort(key=lambda g: (-g["pending"], -len(g["members"]), g["canonical"]["id"]))
    return {
        "groups": out,
        "identities": len(idx),
        "pending": sum(g["pending"] for g in out),
        "merged": len(merged),
        "kept_separate": len(distinct),
    }


def _brief(i: dict) -> dict:
    return {k: i.get(k) for k in ("id", "name", "lhs", "rhs", "origin", "status", "kind")} | {
        "family": family(i)
    }


def duplicate_of(db: Path, local: list[dict] = ()) -> dict[str, str]:
    merged, _ = decisions(db, local)
    return {i: resolve(merged, i) for i in merged}


def apply(db: Path, items: list[dict], by: str) -> list[dict]:
    """Writer only. item: {"id", "duplicate_of", "decision": "merge" | "separate", "how"?}."""
    now = time.strftime("%Y-%m-%dT%H:%M:%S")
    con = sqlite3.connect(db)
    out = []
    try:
        con.executescript(SCHEMA)
        for it in items:
            a, b = str(it["id"]), str(it["duplicate_of"])
            if a == b:
                out.append({"id": a, "error": "an identity can't duplicate itself"})
                continue
            if it.get("decision") == "merge":
                con.execute("DELETE FROM identity_distinct WHERE a = ? AND b = ?", _pair(a, b))
                con.execute(
                    "INSERT OR REPLACE INTO identity_duplicates VALUES (?, ?, ?, ?, ?)",
                    (a, b, it.get("how"), by, now),
                )
            elif it.get("decision") == "separate":
                con.execute("DELETE FROM identity_duplicates WHERE id = ? AND duplicate_of = ?", (a, b))
                con.execute(
                    "INSERT OR REPLACE INTO identity_distinct VALUES (?, ?, ?, ?)", (*_pair(a, b), by, now)
                )
            else:
                out.append({"id": a, "error": f"unknown decision {it.get('decision')!r}"})
                continue
            out.append({"id": a, "duplicate_of": b, "decision": it["decision"]})
        con.commit()
    finally:
        con.close()
    return out


# ---------- families ----------

FAMILIES = {
    "sine-product": "Sine products: Weierstrass, a(z), b(z) and kin",
    "gamma": "Γ: reflection, duplication, multiplication, Weierstrass for 1/Γ",
    "viete": "Viète and nested radicals",
    "product-integral": "Product integrals and the sum ↔ product duality",
    "zeta-eta": "ζ, η and Euler products",
    "divisor": "Divisor counting and the sign products",
    "green": "Green's theorem and flux",
    "series": "Other series",
    "other": "Other",
}
_RULES = [
    ("green", r"green|flux|\\oint"),
    ("product-integral", r"product integral|prodint|\\prod_\{?a\}?\^\{?b|riemann|laplace"),
    ("viete", r"vi[eè]te|nested|\\sqrt\{2\s*\+"),
    ("zeta-eta", r"\\zeta|\\eta|euler product|basel|dirichlet"),
    ("gamma", r"\\Gamma|gamma|wallis"),
    ("divisor", r"divisor|\\tau|\\sigma|\bM\(|\bL\(|\bH\(|sign"),
    ("sine-product", r"\\sin|\\cos|sine|weierstrass"),
    ("series", r"\\sum|series|taylor|catalan"),
]


def family(item: dict) -> str:
    """A family set on the identity wins; otherwise the first rule its tags, name or LaTeX match."""
    if item.get("family") in FAMILIES:
        return item["family"]
    text = " ".join(
        [
            item.get("name") or "",
            " ".join(item.get("tags") or []),
            item.get("lhs") or "",
            item.get("rhs") or "",
        ]
    )
    for fam, pat in _RULES:
        if re.search(pat, text, re.I):
            return fam
    return "other"
