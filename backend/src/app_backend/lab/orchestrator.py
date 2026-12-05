"""Claude Code as research lead: it plans themes, fans each one out to Unsloth workers through
`lab propose-batch`, reads the outcomes, and steers. Claude thinks; the local model does the volume."""

import json
import subprocess
import time
from collections.abc import Callable
from pathlib import Path

from .config import LabConfig
from .engines import Claude, env_with_lab_cli
from .loop import LoopState
from .prompts import PREDICT_SETS, SYSTEM, THEME_GROUPS


def _theme_line(theme: str) -> str:
    group = THEME_GROUPS.get(theme.strip().lower())
    if group:
        lines = "\n".join(f"  - {t}" for t in group)
        return (
            f"Focus on {theme}, working through these themes:\n{lines}\n"
            f"Predictions can name any of: {PREDICT_SETS}."
        )
    return f"Focus on: {theme}" if theme else ""


BRIEF = """You lead a number-theory lab that studies divisor-wave products. A local model (Qwen, served by
Unsloth Studio) is your team of proposers; the lab parses, scores and tests whatever they propose.

Tools, through the shell only (each prints JSON):
  lab propose-batch "<theme>" --n {per_round} --workers {workers} [--focus "<direction>"]
      one round: {workers} parallel workers propose {per_round} formulas on the theme, every one is tested.
      Takes minutes. This is how you spend the budget.
  lab top-formulas --limit 10          lab list-hypotheses --status supported
  lab search-formulas "<text>"         lab show-formula <id>
  lab add-and-test "<latex>" --name "<n>" --predict "<prediction>"   (one formula of your own)

Run every lab command in the foreground and wait for its output: never in the background, never
by polling files. This session ends the moment you stop, and anything still running is lost.
Budget: at most {rounds} propose-batch rounds and about {minutes:.0f} minutes. {theme_line}
Work like a lead: start from what the lab already supports, pick a theme, run a batch, read which
predictions held and which failed, and choose the next theme from that. Prefer predictions about WHERE
zeros or poles are; "finite" claims are cheap. Never claim a result the lab did not test.
Finish with a short report: what held, what failed, which formula ids deserve a paper and why.

Lab notation and known results, as the proposers see them:
{system}"""


def orchestrate(
    cfg: LabConfig,
    run,
    db: Path,
    rounds_log: Path,
    *,
    log: Callable[[str], None],
    on_round: Callable[[dict, LoopState], None],
    should_stop: Callable[[], bool],
) -> str:
    prompt = BRIEF.format(
        per_round=run.per_round,
        workers=run.workers,
        rounds=run.rounds,
        minutes=run.max_minutes,
        theme_line=_theme_line(run.theme),
        system=SYSTEM,
    )
    args = [
        *Claude(cfg).base_args(),
        "-p",
        prompt,
        "--output-format",
        "stream-json",
        "--verbose",
        "--permission-mode",
        "default",
        "--max-turns",
        str(run.rounds * 4 + 10),
        "--allowedTools",
        "Bash(lab:*)",
        "--tools",
        "Bash",
    ]
    env = env_with_lab_cli()
    env.update(DIVISOR_LAB_DB=str(db), DIVISOR_LAB_ROUNDS=str(rounds_log), APP_DATA_DIR=str(cfg.data_dir))
    rounds_log.parent.mkdir(parents=True, exist_ok=True)
    work = cfg.data_dir / "lab" / "orchestrator"
    work.mkdir(parents=True, exist_ok=True)
    proc = subprocess.Popen(
        args,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        stdin=subprocess.DEVNULL,
        text=True,
        encoding="utf-8",
        env=env,
        cwd=work,
    )
    deadline = time.time() + run.max_minutes * 60 + 300
    st, seen_rounds, result = LoopState(), 0, ""
    log(f"claude orchestrating ({run.rounds} rounds x {run.workers} workers)")
    assert proc.stdout
    for line in proc.stdout:
        if should_stop() or time.time() > deadline:
            proc.kill()
            log("stopped" if should_stop() else "time cap reached")
            break
        try:
            ev = json.loads(line)
        except json.JSONDecodeError:
            continue
        if ev.get("type") == "assistant":
            for block in ev.get("message", {}).get("content", []):
                if block.get("type") == "text" and block["text"].strip():
                    log("claude: " + block["text"].strip()[:300])
                elif block.get("type") == "tool_use":
                    log("$ " + str(block.get("input", {}).get("command", ""))[:200])
        elif ev.get("type") == "result":
            result = ev.get("result") or ""
            log(f"done, cost ${ev.get('total_cost_usd') or 0:.2f}")
        # a propose-batch call appends a round; fold it into the run's counters
        entries = (
            [json.loads(x) for x in rounds_log.read_text(encoding="utf-8").splitlines()]
            if rounds_log.exists()
            else []
        )
        for entry in entries[seen_rounds:]:
            outs = entry.get("outcomes", [])
            if not entry.get("lead"):  # the lead's own add-and-test isn't a round
                st.round = entry.get("round", st.round + 1)
            st.proposed += len(outs)
            st.added += sum(1 for o in outs if o.get("id"))
            st.supported += sum(1 for o in outs if o.get("verdict") == "supported")
            on_round(entry, st)
        seen_rounds = len(entries)
    proc.wait(timeout=30)
    if result:
        (rounds_log.parent / (rounds_log.name.replace(".rounds.jsonl", "") + ".report.md")).write_text(
            result, encoding="utf-8"
        )
    return result
