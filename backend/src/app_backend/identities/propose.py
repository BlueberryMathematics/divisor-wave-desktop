"""The lab's "identities" mode: Unsloth or Claude reads a cluster of related identities and formulas and
proposes new identities that connect them. Every proposal passes the numeric check and the dedupe before
it is kept (origin "generated", with the model, run, round and idea in its provenance)."""

import hashlib
import json
import random
import re
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path

from . import checks, dedupe, derive
from . import store as ids

SYSTEM = """You are a research assistant in a number-theory lab that studies divisor-wave products: sine
products like prod_k sin(pi z / k), the Weierstrass and Gamma products they come from, Viete's nested
radicals, the eta/zeta Euler products, and product integrals.
You propose IDENTITIES: two expressions that are equal, with a numeric check the lab runs in mpmath.
Be precise and honest. Prefer identities that connect two of the given ones (substitute one into another,
multiply or divide products, take logs, specialise, sum or multiply over divisors k = 2..floor(x)).
Never restate a given identity, and never propose something that is true only trivially (X = X)."""

DIALECT = """The CHECK lines are Python expressions over mpmath, with only these names:
  pi e euler(γ) inf j  sin cos tan csc sec cot exp log sqrt abs re im gamma rgamma(1/Γ) loggamma
  factorial zeta altzeta(η) floor  nsum(lambda n: f(n), [a, inf]) nprod(lambda n: f(n), [a, inf])
  fsum([...]) fprod([... for k in range(a, b)]) quad(lambda t: f(t), [a, b]) diff(lambda z: f(z), z)
  range int; no attributes, imports or strings. Use VAR for the free variable."""

PROPOSE = """Here are {n_given} related identities from the lab (id, LaTeX, then its numeric check):
{given}
{formulas}
Focus: {focus}
Already proposed this run (do not repeat):
{seen}

Propose {n} NEW identities that connect these. For each, give exactly these lines, then a line with ---

NAME: short name
LHS: left side in LaTeX
RHS: right side in LaTeX
VAR: the free variable (z, s or x), or none for a constant identity
CHECK_LHS: the left side in the check dialect
CHECK_RHS: the right side in the check dialect
IDEA: one sentence: which identities it joins and how

{dialect}"""

REVIEW = """Outcomes of your last proposals (kept = verified and new):
{outcomes}
In one line, what should the next round try? Answer as
NEXT_FOCUS: ..."""

POINTS = {
    "z": [{"z": "0.31"}, {"z": "0.77"}, {"z": "1.4+0.6j"}],
    "s": [{"s": "2"}, {"s": "3.5"}, {"s": "2.5+1.5j"}],
    "x": [{"x": 7}, {"x": 12}, {"x": 30}],
    "n": [{"n": 3}, {"n": 6}, {"n": 11}],
}


@dataclass
class ProposeConfig:
    rounds: int = 12
    per_round: int = 6
    max_minutes: float = 120
    theme: str = ""
    source: str = "qwen3.8-27b"
    run_id: str = ""


@dataclass
class ProposeState:
    round: int = 0
    proposed: int = 0
    added: int = 0
    supported: int = 0
    focus: str = "connect identities from different families"
    seen: list[str] = field(default_factory=list)


def _strip_think(text: str) -> str:
    return re.sub(r"<think>.*?</think>", "", text or "", flags=re.S)


def parse_blocks(text: str) -> list[dict]:
    out = []
    for chunk in re.split(r"\n-{3,}\s*\n?", _strip_think(text).replace("```", "")):
        d = {}
        for key in ("NAME", "LHS", "RHS", "VAR", "CHECK_LHS", "CHECK_RHS", "IDEA"):
            m = re.search(rf"^\s*{key}:\s*(.+?)\s*$", chunk, re.M)
            if m:
                d[key.lower()] = m.group(1).strip().strip("$").strip()
        if d.get("lhs") and d.get("rhs") and d.get("check_lhs") and d.get("check_rhs"):
            out.append(d)
    return out


def cluster(items: list[dict], db: Path, rng: random.Random, size: int = 6) -> tuple[list[dict], list[dict]]:
    """A seed identity, others from its family or sharing a tag, plus lab formulas linked to them."""
    pool = [
        i for i in items if i.get("check") and i.get("status") == "verified" and i.get("kind") != "definition"
    ]
    if not pool:
        return [], []
    seed = rng.choice(pool)
    fam, tags = dedupe.family(seed), set(seed.get("tags") or [])
    near = [
        i
        for i in pool
        if i["id"] != seed["id"] and (dedupe.family(i) == fam or tags & set(i.get("tags") or []))
    ]
    far = [i for i in pool if i["id"] != seed["id"] and i not in near]
    rng.shuffle(near)
    rng.shuffle(far)
    picked = [seed, *near[: size - 2], *far[:1]]  # one from elsewhere, to connect across families
    formulas = [f for i in picked for f in ids.linked_formulas(db, i, limit=2)][:4]
    return picked, formulas


def _given(items: list[dict]) -> str:
    out = []
    for i in items:
        c = i["check"]
        var = derive.main_var(i) or "none"
        out.append(f"- {i['id']}: {i['lhs']} = {i['rhs']}\n  VAR {var}; CHECK {c['lhs']}  ==  {c['rhs']}")
    return "\n".join(out)


def candidate(p: dict, run: str, source: str, r: int) -> dict:
    """A proposal as an identity, with check points for its variable."""
    var = (p.get("var") or "none").strip().lower()
    var = None if var in ("none", "-", "") else var
    if var and var not in POINTS:
        raise derive.DeriveError(f"variable {var!r} is not one of {sorted(POINTS)}")
    check = {"lhs": p["check_lhs"], "rhs": p["check_rhs"], "tol": 1e-9}
    if var:
        check["points"] = POINTS[var]
    names = {var} if var else set()
    try:
        for side in (check["lhs"], check["rhs"]):
            checks.compile_expr(side, names)
    except checks.CheckError as ex:
        raise derive.DeriveError(str(ex)) from ex
    key = hashlib.sha1(f"{check['lhs']}={check['rhs']}".encode()).hexdigest()[:10]
    return {
        "id": f"generated-{key}",
        "name": p.get("name") or "proposed identity",
        "lhs": p["lhs"],
        "rhs": p["rhs"],
        "origin": "generated",
        "kind": "identity",
        "tags": ["generated"],
        "check": check,
        "notes": p.get("idea", ""),
        "provenance": {"model": source, "run": run, "round": r, "idea": p.get("idea", "")},
    }


def judge(item: dict, known: list[dict], index: dedupe.Index) -> dict:
    """{"verdict": kept | failed | error | trivial | duplicate, ...} for one proposal."""
    if derive.trivial(item):
        return {"verdict": "trivial"}
    r = checks.run(item["check"])
    if r["status"] == "unverified":
        return {"verdict": "error", "error": r.get("error")}
    if r["status"] == "failed":
        return {"verdict": "failed", "max_error": r["max_error"]}
    if derive.trivial(item, r):
        return {"verdict": "trivial"}
    entries = index.entries([*known, item])
    mine = entries[item["id"]]
    for k in known:
        if k["id"] == item["id"]:
            return {"verdict": "duplicate", "of": k["id"], "how": "same check"}
        if k["id"] in entries and (
            lk := dedupe.link(entries[k["id"]] | {"sim": {item["id"]: dedupe.similarity(k, item)}}, mine)
        ):
            return {"verdict": "duplicate", "of": k["id"], "how": lk["how"]}
    return {"verdict": "kept", "max_error": r["max_error"]}


def run_round(
    engine, db: Path, cfg: ProposeConfig, st: ProposeState, r: int, index: dedupe.Index, rng: random.Random
) -> dict:
    t0 = time.time()
    items = _known(db)
    given, formulas = cluster(items, db, rng)
    ftext = (
        "Lab formulas that use them:\n"
        + "\n".join(f"- formula {f['id']}: {f['latex']}" for f in formulas)
        + "\n"
        if formulas
        else ""
    )
    text = engine.ask(
        PROPOSE.format(
            n_given=len(given),
            given=_given(given),
            formulas=ftext,
            focus=cfg.theme or st.focus,
            seen="\n".join("- " + s for s in st.seen[-30:]) or "(none)",
            n=cfg.per_round,
            dialect=DIALECT,
        ),
        system=SYSTEM,
        tag=f"identities-r{r}",
        max_tokens=4000,
        temperature=0.8,
    )
    outcomes = []
    for p in parse_blocks(text)[: cfg.per_round]:
        st.seen.append(f"{p['lhs']} = {p['rhs']}")
        o = {"name": p.get("name"), "lhs": p["lhs"], "rhs": p["rhs"], "idea": p.get("idea")}
        try:
            item = candidate(p, cfg.run_id, cfg.source, r)
        except derive.DeriveError as ex:
            outcomes.append(o | {"verdict": "error", "error": str(ex)})
            continue
        v = judge(item, items, index)
        if v["verdict"] == "kept":
            ids.upsert(db, item)
            items.append(item | {"status": "verified"})
            o["id"] = item["id"]
        outcomes.append(o | v | {"latex": f"{p['lhs']} = {p['rhs']}", "outcome": _outcome(v)})
    review = _strip_think(
        engine.ask(
            REVIEW.format(outcomes=json.dumps(outcomes, indent=1)[:8000]),
            system=SYSTEM,
            tag=f"identities-review-r{r}",
            max_tokens=600,
        )
    )
    if m := re.search(r"^\s*NEXT_FOCUS:\s*(.+)$", review, re.M):
        st.focus = m.group(1).strip()
    st.round = r
    st.proposed += len(outcomes)
    st.supported += sum(1 for o in outcomes if o["verdict"] in ("kept", "duplicate"))
    st.added += sum(1 for o in outcomes if o["verdict"] == "kept")
    return {
        "round": r,
        "mode": "identities",
        "themes": [cfg.theme or "connect identities"],
        "review": {"observations": [], "next_focus": st.focus, "paper_worthy": []},
        "given": [i["id"] for i in given],
        "formulas": [f["id"] for f in formulas],
        "focus": st.focus,
        "outcomes": outcomes,
        "seconds": round(time.time() - t0, 1),
        "at": time.strftime("%Y-%m-%d %H:%M:%S"),
    }


def _outcome(v: dict) -> str:
    match v["verdict"]:
        case "kept":
            return f"kept, verified (max error {v['max_error']:.1e})"
        case "duplicate":
            return f"duplicate of {v['of']} ({v['how']})"
        case "failed":
            return f"failed the numeric check (max error {v['max_error']:.3g})"
        case "error":
            return f"could not check: {v.get('error')}"
    return v["verdict"]


def _known(db: Path) -> list[dict]:
    """Seed plus whatever the db holds (the table wins)."""
    by_id = {i["id"]: i for i in ids.seed()}
    by_id |= {i["id"]: i for i in ids.rows(db)}
    return list(by_id.values())


def run_identities(
    engine,
    db: Path,
    cfg: ProposeConfig,
    rounds_log: Path,
    index_path: Path,
    *,
    log: Callable[[str], None] = print,
    on_round: Callable[[dict, ProposeState], None] | None = None,
    should_stop: Callable[[], bool] = lambda: False,
) -> ProposeState:
    st = ProposeState()
    start = time.time()
    rng = random.Random(cfg.run_id or None)
    index = dedupe.Index(index_path)
    ids.ensure(db, ids.Cache(index_path.parent / "checks.json"))
    rounds_log.parent.mkdir(parents=True, exist_ok=True)
    for r in range(1, cfg.rounds + 1):
        if should_stop():
            log("stopped")
            break
        if (time.time() - start) / 60 > cfg.max_minutes:
            log("time cap reached")
            break
        try:
            entry = run_round(engine, db, cfg, st, r, index, rng)
        except Exception as ex:  # noqa: BLE001
            log(f"round {r} failed: {type(ex).__name__}: {ex}")
            time.sleep(5 if should_stop() else 30)
            continue
        with open(rounds_log, "a", encoding="utf-8") as f:
            f.write(json.dumps(entry, default=str) + "\n")
        verdicts = [o["verdict"] for o in entry["outcomes"]]
        log(
            f"round {r} {entry['seconds']}s: {len(verdicts)} proposed, {verdicts.count('kept')} kept, "
            f"{verdicts.count('duplicate')} duplicate, {verdicts.count('failed')} failed"
        )
        if on_round:
            on_round(entry, st)
    return st
