"""Research rounds: the model proposes formulas with a checkable prediction, the lab adds, scores and
tests them, and the model reads the outcomes to steer the next round. Each round fans out `workers`
proposal calls at once (Unsloth Studio serves 4 slots by default); lab calls stay serial."""

import json
import random
import re
import sqlite3
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path

from . import dedupe
from .prompts import PREDICT_SETS, PROPOSE, REVIEW, SYSTEM, THEME_GROUPS, THEMES, VIETE
from .store import lab_call


@dataclass
class LoopConfig:
    rounds: int = 12
    per_round: int = 6
    workers: int = 1
    max_minutes: float = 120
    theme: str = ""  # free text; empty cycles through THEMES
    source: str = "qwen3.8-27b"


@dataclass
class LoopState:
    round: int = 0
    proposed: int = 0
    added: int = 0
    supported: int = 0
    focus: str = "start broad"
    recent: str = ""
    seen: list[str] = field(default_factory=list)


def _strip_think(text: str) -> str:
    return re.sub(r"<think>.*?</think>", "", text or "", flags=re.S)


def parse_blocks(text: str) -> list[dict]:
    out = []
    for chunk in re.split(r"\n-{3,}\s*\n?", _strip_think(text).replace("```", "")):
        d = {}
        for key in ("NAME", "LATEX", "IDEA", "PREDICT"):
            m = re.search(rf"^\s*{key}:\s*(.+?)\s*$", chunk, re.M)
            if m:
                d[key.lower()] = m.group(1).strip().strip("$").strip()
        if d.get("latex"):
            out.append(d)
    return out


def parse_review(text: str) -> dict:
    text = _strip_think(text)
    nf = re.search(r"^\s*NEXT_FOCUS:\s*(.+)$", text, re.M)
    pw = re.search(r"^\s*PAPER_WORTHY:\s*(.+)$", text, re.M)
    return {
        "observations": re.findall(r"^\s*OBSERVATION:\s*(.+)$", text, re.M),
        "next_focus": nf.group(1).strip() if nf else None,
        "paper_worthy": [int(x) for x in re.findall(r"\d+", pw.group(1))] if pw else [],
    }


def pick_seed(db: Path, salt: int) -> dict:
    try:
        con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
        con.row_factory = sqlite3.Row
        rows = con.execute(
            "SELECT f.id, f.name, f.latex FROM formulas f LEFT JOIN scores s ON s.formula_id = f.id "
            "WHERE f.kind != 'sequence' AND (f.status = 'known' OR s.total > 0.72) AND length(f.latex) < 400"
        ).fetchall()
        con.close()
    except sqlite3.Error:
        rows = []
    if not rows:
        return {"id": "-", "name": "Viete sin", "latex": VIETE}
    return dict(random.Random(salt).choice(rows))


def _near_duplicate(db: Path, latex: str) -> dict | None:
    """The canonical formula a proposal repeats (same form, values, or up to a factor or exponent)."""
    import mathlab

    try:
        return dedupe.check(db, mathlab.latex_to_sympy(latex))
    except Exception:  # noqa: BLE001 - unparseable: the add below reports it
        return None


def test_proposal(db: Path, p: dict, r: int, seed_id, source: str) -> dict:
    """Add, score and test one proposal. Shared by the loop and the orchestrator's CLI."""
    if near := _near_duplicate(db, p["latex"]):
        res = {"duplicate_of": {"id": near["id"]}, "near": near}
    else:
        res = None
    res = res or lab_call(
        db,
        "add",
        "--latex",
        p["latex"],
        "--name",
        ("Q " + p.get("name", ""))[:100],
        "--family",
        "qwen",
        "--tags",
        f"qwen,round{r}",
        "--source",
        source,
        "--notes",
        (p.get("idea") or "")[:300],
    )
    o = {
        "name": p.get("name"),
        "latex": p["latex"],
        "idea": p.get("idea"),
        "predict": p.get("predict"),
        "seed": seed_id,
    }
    if not res.get("success") and not res.get("duplicate_of"):
        o["outcome"] = "rejected: " + str(res.get("error") or res.get("raw") or res)[:200]
        return o
    if res.get("duplicate_of"):  # old formula, but the prediction may be new: test it anyway
        fid = res["duplicate_of"]["id"]
        o["duplicate_of"] = fid
        if near := res.get("near"):
            o["near"] = {k: near[k] for k in ("how", "factor", "exponent")}
    else:
        fid = res["id"]
        o["id"] = fid
        sc = lab_call(db, "score", fid)
        o["score"] = (sc.get("top") or [{}])[0].get("score") if isinstance(sc, dict) else None
    pred = (p.get("predict") or "none").strip()
    if pred and pred != "none":
        h = lab_call(
            db,
            "hypothesis",
            "add",
            "--statement",
            f"[r{r}] {p.get('name')}: {pred}",
            "--predict",
            f"{fid}|{pred}|2:60",
        )
        if h.get("success"):
            t = lab_call(db, "hypothesis", "test", "--id", h["hypothesis"])
            o.update(
                hypothesis=h["hypothesis"],
                verdict=t.get("status"),
                detail=(t.get("results") or [{}])[0].get("detail"),
            )
    o["outcome"] = (
        f"duplicate of id {fid}" + (f" ({o['near']['how']})" if o.get("near") else "")
        if o.get("duplicate_of")
        else f"added id {fid}, score {o.get('score')}"
    ) + (f", {pred} {o['verdict']}" if o.get("verdict") else "")
    return o


def run_round(engine, db: Path, cfg: LoopConfig, st: LoopState, r: int, log: Callable[[str], None]) -> dict:
    t0 = time.time()
    workers = max(1, cfg.workers)
    n_each = max(1, -(-cfg.per_round // workers))
    pool = THEME_GROUPS.get(cfg.theme.strip().lower(), [cfg.theme] if cfg.theme else THEMES)
    themes = [pool[(r * workers + w) % len(pool)] for w in range(workers)]
    seeds = [pick_seed(db, r * 7919 + w * 104729 + int(time.time()) // 3600) for w in range(workers)]
    seen = "\n".join("- " + x for x in st.seen[-40:]) or "(none)"

    def propose(w: int) -> list[dict]:
        text = engine.ask(
            PROPOSE.format(
                theme=themes[w],
                sets=PREDICT_SETS,
                focus=st.focus,
                recent=st.recent or "(none yet)",
                n=n_each,
                seed_id=seeds[w]["id"],
                seed_name=seeds[w]["name"],
                seed_latex=seeds[w]["latex"],
                seen=seen,
            ),
            system=SYSTEM,
            tag=f"propose-r{r}w{w}",
            max_tokens=4000,
            temperature=0.9,
        )
        return [dict(p, _worker=w) for p in parse_blocks(text)[:n_each]]

    with ThreadPoolExecutor(workers) as pool:
        batches = list(pool.map(propose, range(workers)))
    props = [p for b in batches for p in b]
    log(f"round {r}: {len(props)} proposals from {workers} worker(s)")
    outcomes = []
    for p in props:
        st.seen.append(p["latex"])
        outcomes.append(test_proposal(db, p, r, seeds[p["_worker"]]["id"], cfg.source))
    review = parse_review(
        engine.ask(
            REVIEW.format(outcomes=json.dumps(outcomes, indent=1)[:12000]),
            system=SYSTEM,
            tag=f"review-r{r}",
            max_tokens=1500,
        )
    )
    st.round, st.proposed = r, st.proposed + len(props)
    st.added += sum(1 for o in outcomes if o.get("id"))
    st.supported += sum(1 for o in outcomes if o.get("verdict") == "supported")
    st.focus = review.get("next_focus") or st.focus
    st.recent = "\n".join(f"- {o.get('id', '-')} {o.get('name')}: {o.get('outcome')}" for o in outcomes)[
        :3000
    ]
    return {
        "round": r,
        "themes": themes,
        "seeds": seeds,
        "focus": st.focus,
        "outcomes": outcomes,
        "review": review,
        "seconds": round(time.time() - t0, 1),
        "at": time.strftime("%Y-%m-%d %H:%M:%S"),
    }


def run_loop(
    engine,
    db: Path,
    cfg: LoopConfig,
    rounds_log: Path,
    *,
    log: Callable[[str], None] = print,
    on_round: Callable[[dict, LoopState], None] | None = None,
    should_stop: Callable[[], bool] = lambda: False,
) -> LoopState:
    st = LoopState()
    start = time.time()
    rounds_log.parent.mkdir(parents=True, exist_ok=True)
    for r in range(1, cfg.rounds + 1):
        if should_stop():
            log("stopped")
            break
        if (time.time() - start) / 60 > cfg.max_minutes:
            log("time cap reached")
            break
        try:
            entry = run_round(engine, db, cfg, st, r, log)
        except Exception as ex:  # noqa: BLE001
            log(f"round {r} failed: {type(ex).__name__}: {ex}")
            time.sleep(5 if should_stop() else 30)
            continue
        with open(rounds_log, "a", encoding="utf-8") as f:
            f.write(json.dumps(entry, default=str) + "\n")
        log(
            f"round {r} {entry['seconds']}s: {len(entry['outcomes'])} tested, "
            f"{sum(1 for o in entry['outcomes'] if o.get('verdict') == 'supported')} supported"
        )
        if on_round:
            on_round(entry, st)
    return st
