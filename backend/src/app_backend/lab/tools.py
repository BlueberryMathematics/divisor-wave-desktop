"""Lab tools, shared by the chat agent (OpenAI tool calls to Unsloth Studio) and by Claude Code
(the `lab` CLI it may run). One definition, two front doors."""

import contextvars
import json
import os
from pathlib import Path

from . import store
from .config import LabConfig
from .loop import LoopConfig, LoopState, run_round
from .loop import test_proposal as _test
from .prompts import PREDICT_SETS

PREDICTIONS = f"zero_at:SET or pole_at:SET with SET one of {PREDICT_SETS}; or finite, integer, none"


def _short(rows: list[dict], keys=("id", "name", "family", "score", "status", "latex")) -> list[dict]:
    return [{k: r.get(k) for k in keys} for r in rows]


def search_formulas(cfg: LabConfig, db: Path, query: str = "", family: str = "", limit: int = 15):
    return _short(store.formulas(db, q=query, family=family, limit=min(int(limit), 50)))


def show_formula(cfg: LabConfig, db: Path, id: int):
    f = store.formula(db, int(id))
    if not f:
        return {"error": f"no formula {id}"}
    keep = (
        "id",
        "name",
        "family",
        "latex",
        "status",
        "tags",
        "source",
        "notes",
        "params",
        "defaults",
        "parent_id",
    )
    return {
        **{k: f.get(k) for k in keep},
        "hypotheses": f["hypotheses"][:10],
        "score": (f["scores"] or [{}])[-1].get("total"),
    }


def top_formulas(cfg: LabConfig, db: Path, limit: int = 10):
    return store.lab_call(db, "top", "-n", min(int(limit), 30))


def list_hypotheses(cfg: LabConfig, db: Path, status: str = "supported", limit: int = 20):
    rows = store.hypotheses(db, status=status, limit=min(int(limit), 60))
    return [{k: r.get(k) for k in ("id", "statement", "status")} for r in rows]


def add_and_test(cfg: LabConfig, db: Path, latex: str, name: str = "", idea: str = "", predict: str = "none"):
    o = _test(db, {"latex": latex, "name": name, "idea": idea, "predict": predict}, 0, "chat", "chat")
    if rounds := os.environ.get("DIVISOR_LAB_ROUNDS"):  # the lead's own formulas count toward the run too
        with open(rounds, "a", encoding="utf-8") as f:
            f.write(json.dumps({"lead": True, "outcomes": [o]}, default=str) + "\n")
    return o


# The plot the chat was opened from. The in-process chat sets it per turn (asyncio.to_thread copies it);
# the `lab` CLI reads it from DIVISOR_CHAT_CONTEXT.
CHAT_CONTEXT: contextvars.ContextVar[dict | None] = contextvars.ContextVar("chat_context", default=None)


def _chat_context():
    from .formula_chat import ChatContext

    raw = CHAT_CONTEXT.get()
    if raw is None and (env := os.environ.get("DIVISOR_CHAT_CONTEXT")):
        raw = json.loads(env)
    return ChatContext(**(raw or {}))


def suggest_formulas(cfg: LabConfig, db: Path, formulas: str):
    from .formula_chat import suggest

    return suggest(cfg.data_dir, _chat_context(), formulas)


def plot_formula(cfg: LabConfig, db: Path, latex: str, name: str = ""):
    from .formula_chat import plot

    return plot(cfg.data_dir, _chat_context(), latex, name)


def propose_batch(cfg: LabConfig, db: Path, theme: str, n: int = 6, workers: int = 4, focus: str = ""):
    """One research round on Unsloth Studio: `workers` parallel proposers, every proposal tested."""
    from .engines import Unsloth

    st = LoopState(focus=focus or "start broad")
    entry = run_round(
        Unsloth(cfg),
        db,
        LoopConfig(
            per_round=int(n), workers=int(workers), theme=theme, source=cfg.unsloth_model.split("/")[-1]
        ),
        st,
        0,
        lambda _: None,
    )
    if rounds := os.environ.get("DIVISOR_LAB_ROUNDS"):  # the orchestrator's run log
        path = Path(rounds)
        entry["round"] = (len(path.read_text(encoding="utf-8").splitlines()) if path.exists() else 0) + 1
        with open(path, "a", encoding="utf-8") as f:
            f.write(json.dumps(entry, default=str) + "\n")
    return {
        "outcomes": [
            {k: o.get(k) for k in ("id", "name", "latex", "predict", "outcome", "verdict")}
            for o in entry["outcomes"]
        ],
        "review": entry["review"],
        "seconds": entry["seconds"],
    }


TOOLS = {
    "search_formulas": (
        search_formulas,
        "Search the lab's formulas by text (name, LaTeX, notes, tags).",
        {
            "query": ("string", "text to look for"),
            "family": ("string", "optional family filter"),
            "limit": ("integer", "max rows, default 15"),
        },
        ["query"],
    ),
    "show_formula": (
        show_formula,
        "Show one formula with its score and the hypotheses tested on it.",
        {"id": ("integer", "formula id")},
        ["id"],
    ),
    "top_formulas": (
        top_formulas,
        "The highest-scoring formulas in the lab.",
        {"limit": ("integer", "how many, default 10")},
        [],
    ),
    "list_hypotheses": (
        list_hypotheses,
        "Hypotheses by status: supported, refuted, open, inconclusive.",
        {
            "status": ("string", "status filter, default supported"),
            "limit": ("integer", "max rows, default 20"),
        },
        [],
    ),
    "add_and_test": (
        add_and_test,
        "Add a formula in the lab's LaTeX, score it, and test one prediction on "
        f"integers 2..60. predict is {PREDICTIONS}.",
        {
            "latex": ("string", "the formula"),
            "name": ("string", "short name"),
            "idea": ("string", "one line"),
            "predict": ("string", "the prediction"),
        },
        ["latex"],
    ),
    "suggest_formulas": (
        suggest_formulas,
        "Offer the owner 2 to 4 formulas for the plot type they're working in, as cards they pick from. "
        "The app parses and draws each one and tells you which failed.",
        {"formulas": ("string", 'JSON list: [{"latex": "...", "name": "short name", "idea": "one line"}]')},
        ["formulas"],
    ),
    "plot_formula": (
        plot_formula,
        "Draw one formula large in the chat, in the plot type and region the owner is working in.",
        {"latex": ("string", "the formula"), "name": ("string", "short name")},
        ["latex"],
    ),
    "propose_batch": (
        propose_batch,
        "Run one research round on the Unsloth model: several parallel workers "
        "propose formulas on a theme and the lab tests every one. Slow (minutes).",
        {
            "theme": ("string", "what to explore"),
            "n": ("integer", "proposals, default 6"),
            "workers": ("integer", "parallel workers, default 4"),
            "focus": ("string", "optional direction"),
        },
        ["theme"],
    ),
}


def openai_schemas(exclude: tuple[str, ...] = ()) -> list[dict]:
    out = []
    for name, (_, desc, params, required) in TOOLS.items():
        if name in exclude:
            continue
        props = {k: {"type": t, "description": d} for k, (t, d) in params.items()}
        out.append(
            {
                "type": "function",
                "function": {
                    "name": name,
                    "description": desc,
                    "parameters": {"type": "object", "properties": props, "required": required},
                },
            }
        )
    return out


def call(cfg: LabConfig, db: Path, name: str, args: dict | str) -> str:
    if name not in TOOLS:
        return json.dumps({"error": f"unknown tool {name}"})
    if isinstance(args, str):
        try:
            args = json.loads(args or "{}")
        except json.JSONDecodeError:
            return json.dumps({"error": "arguments were not valid JSON"})
    fn, _, params, _ = TOOLS[name]
    try:
        result = fn(cfg, db, **{k: v for k, v in args.items() if k in params})
    except Exception as ex:  # noqa: BLE001
        result = {"error": f"{type(ex).__name__}: {ex}"}
    return json.dumps(result, default=str)[:12000]
