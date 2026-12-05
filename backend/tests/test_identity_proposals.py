import json
import sqlite3

from app_backend.identities import propose
from app_backend.identities import store as ids
from app_backend.lab import store

SIN = next(i for i in ids.seed() if i["id"] == "weierstrass-sin")

REPLY = f"""<think>try a few</think>
NAME: Pythagoras for the sine product
LHS: \\sin^2(\\pi z) + \\cos^2(\\pi z)
RHS: 1
VAR: z
CHECK_LHS: sin(pi*z)**2 + cos(pi*z)**2
CHECK_RHS: 1
IDEA: joins the sine and cosine products
---
NAME: wrong one
LHS: \\sin(2z)
RHS: 2\\sin z
VAR: z
CHECK_LHS: sin(2*z)
CHECK_RHS: 2*sin(z)
IDEA: deliberately false
---
NAME: restated Weierstrass
LHS: {SIN["lhs"]}
RHS: {SIN["rhs"]}
VAR: z
CHECK_LHS: {SIN["check"]["lhs"]}
CHECK_RHS: {SIN["check"]["rhs"]}
IDEA: nothing new
---
NAME: escapes the dialect
LHS: x
RHS: x
VAR: z
CHECK_LHS: __import__('os').getcwd()
CHECK_RHS: 1
IDEA: should be refused
---
"""


class FakeEngine:
    def __init__(self):
        self.prompts = []

    def ask(self, prompt, system=None, **kw):
        self.prompts.append(prompt)
        return "NEXT_FOCUS: Gamma products" if prompt.startswith("Outcomes") else REPLY


def test_parse_blocks():
    blocks = propose.parse_blocks(REPLY)
    assert [b["name"] for b in blocks] == [
        "Pythagoras for the sine product",
        "wrong one",
        "restated Weierstrass",
        "escapes the dialect",
    ]
    assert blocks[0]["var"] == "z" and blocks[0]["check_rhs"] == "1"


def test_a_round_keeps_only_new_verified_identities(tmp_path):
    db = tmp_path / "lab.db"
    store.lab_call(db, "init")
    engine = FakeEngine()
    cfg = propose.ProposeConfig(rounds=1, per_round=6, source="qwen-test", run_id="run-1")
    st = propose.run_identities(
        engine, db, cfg, tmp_path / "rounds.jsonl", tmp_path / "idx.json", log=lambda _: None
    )

    entry = json.loads((tmp_path / "rounds.jsonl").read_text().splitlines()[0])
    verdicts = {o["name"]: o["verdict"] for o in entry["outcomes"]}
    assert verdicts == {
        "Pythagoras for the sine product": "kept",
        "wrong one": "failed",
        "restated Weierstrass": "duplicate",
        "escapes the dialect": "error",
    }
    assert (st.proposed, st.added, st.supported, st.focus) == (4, 1, 2, "Gamma products")
    assert "CHECK" in engine.prompts[0] and len(entry["given"]) >= 2

    row = (
        sqlite3.connect(db)
        .execute("SELECT origin, status, provenance_json FROM identities WHERE origin = 'generated'")
        .fetchall()
    )
    assert len(row) == 1 and row[0][:2] == ("generated", "verified")
    prov = json.loads(row[0][2])
    assert prov == {
        "model": "qwen-test",
        "run": "run-1",
        "round": 1,
        "idea": "joins the sine and cosine products",
    }


def test_run_request_accepts_the_mode():
    from app_backend.lab.runs import RunRequest

    assert RunRequest(mode="identities").mode == "identities"
