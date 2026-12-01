import sqlite3
import subprocess
from pathlib import Path

import mathlab
import pytest
import sympy as sp
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app_backend import canon
from app_backend.lab import dedupe, imports, loop, store
from app_backend.lab.config import LabConfig
from app_backend.lab.repo import LabRepo
from app_backend.lab.runs import RunManager
from app_backend.lab_api import lab_router
from app_backend.settings import Settings
from app_backend.transpiler import ir

z, x = ir.Z, ir.X
k, n = ir.symbol("k", bound=True), ir.symbol("n", bound=True)
beta, alpha, m = sp.symbols("beta alpha m")
N = sp.floor(x)


def a_of(c=beta):
    """The product-of-sine a(z), with coefficient c."""
    return sp.Abs(sp.Product(c * x * sp.sin(sp.pi * z / k) / k, (k, 2, N))) ** (-m)


# ---------------------------------------------------------------- canon


def test_canonical_form_ignores_beta_m_index_names_and_factor_order():
    base = canon.canon_key(a_of())
    assert canon.canon_key(a_of(alpha)) == base
    assert canon.canon_key(a_of(sp.Float(0.078))) == base
    j = ir.symbol("j", bound=True)
    renamed = sp.Abs(sp.Product(sp.sin(sp.pi * z / j) * x / j, (j, 2, N))) ** (-sp.Symbol("c"))
    assert canon.canon_key(renamed) == base
    split = sp.Abs(sp.Product(x / k, (k, 2, N)) * sp.Product(sp.sin(sp.pi * z / k), (k, 2, N))) ** (-m)
    assert canon.canon_key(split) == base
    cos = sp.Abs(sp.Product(sp.cos(sp.pi * z / k), (k, 2, N))) ** (-m)
    assert canon.canon_key(cos) != base


def test_fingerprint_orders_count_divisors():
    """|∏ sin(πz/k)|^(-1) has a pole at n of order #{k in 2..n : k | n}."""
    fp = canon.fingerprint(sp.Abs(sp.Product(sp.sin(sp.pi * z / k), (k, 2, N))) ** (-m))
    orders = dict(zip(canon.INTEGERS.tolist(), fp["orders"], strict=True))
    assert orders[2] == -1 and orders[7] == -1 and orders[6] == -3 and orders[12] == -5 and orders[60] == -11


def test_relation_same_scaled_power_and_unrelated():
    f = sp.Abs(sp.Product(sp.sin(sp.pi * z / k), (k, 2, N)))
    fa, fb = canon.fingerprint(f), canon.fingerprint(3 * f)
    assert canon.relation(fa, canon.fingerprint(f))["how"] == "same"
    r = canon.relation(fb, fa)
    assert r["how"] == "scaled" and r["factor"] == pytest.approx(3)
    p = canon.relation(canon.fingerprint(f**-2), fa)
    assert p["how"] == "power" and p["exponent"] == pytest.approx(-2)
    other = sp.Abs(sp.Product(sp.cos(sp.pi * z / k), (k, 2, N)))
    assert canon.relation(canon.fingerprint(other), fa) is None


def test_dependent_bounds_evaluate_without_the_symbolic_path():
    e = sp.Abs(sp.Product(1 - z / (k**2 * n), (k, 2, n - 1), (n, 2, N))) ** (-m)
    fast = ir.evaluate_loops(e, ir.SAMPLES[:3], {"m": 0.37})
    slow = ir._evaluate_symbolic(e, ir.SAMPLES[:3], {"m": 0.37})
    assert fast == pytest.approx(slow)


@pytest.mark.parametrize(
    "expr, family",
    [
        (sp.Product(sp.sin(sp.pi * z / (k * n)), (k, 2, N), (n, 2, N)), "semiprime"),
        (sp.Product(sp.sin(sp.pi * z / k**2), (k, 2, N)), "prime-power"),
        (sp.Product(sp.cos(sp.pi * z / 2**k), (k, 2, N)), "viete"),
        (sp.Product(sp.sin(sp.pi * k * z) + 1, (k, 2, N)), "riesz"),
        (sp.Product(sp.cos(sp.pi * z / sp.factorial(k)), (k, 2, N)), "factorial"),
        (sp.Product(1 - z**2 / (k**2 * n**2), (k, 2, N), (n, 2, N)), "weierstrass"),
        (a_of(), "divisor"),
        (sp.Abs(sp.Sum(1 - sp.pi**2 * z**2 / 2 ** (2 * k), (k, 2, N))), "viete"),
        (sp.gamma(z), "special"),
        (1 / (1 + z**2), "other"),
    ],
)
def test_families(expr, family):
    assert canon.family(expr) == family


# ---------------------------------------------------------------- the lab db

SINE = r"\left|\prod_{k=2}^{\lfloor x\rfloor}\frac{\beta x\sin\left(\frac{\pi z}{k}\right)}{k}\right|^{-m}"
SINE_ALPHA = SINE.replace(r"\beta", r"\alpha")
SINE_INV = SINE.replace("^{-m}", "^{m}")
COS = r"\left|\prod_{k=2}^{\lfloor x\rfloor}\cos\left(\frac{\pi z}{2^{k}}\right)\right|^{-m}"


def seed_db(db: Path) -> dict[str, int]:
    store.lab_call(db, "init")
    ids = {}
    for name, latex in (("sine", SINE), ("alpha", SINE_ALPHA), ("inverse", SINE_INV), ("viete", COS)):
        ids[name] = store.lab_call(db, "add", "--latex", latex, "--name", name, "--force")["id"]
    con = sqlite3.connect(db)
    con.execute("INSERT INTO scores (formula_id, total) VALUES (?, 9.5)", (ids["alpha"],))
    con.execute(
        "INSERT INTO hypotheses (statement, predictions) VALUES ('h', ?)", (f"{ids['inverse']}|poles|2:60",)
    )
    con.commit()
    con.close()
    return ids


def test_groups_merge_and_keep_separate(tmp_path):
    db = tmp_path / "lab.db"
    ids = seed_db(db)
    g = dedupe.groups(db)
    assert len(g["groups"]) == 1 and g["pending"] == 2
    grp = g["groups"][0]
    assert grp["canonical"]["id"] == ids["alpha"]  # the scored one stands for the group
    how = {mm["id"]: (mm["how"], mm["exponent"]) for mm in grp["members"]}
    assert how[ids["sine"]][0] == "form"
    assert how[ids["inverse"]] == ("power", pytest.approx(-1))
    assert {mm["shape"] for mm in grp["members"]} == {"divisor"}

    dedupe.apply(
        db,
        [{"formula_id": ids["sine"], "duplicate_of": ids["alpha"], "decision": "merge", "how": "form"}],
        "t",
    )
    dedupe.apply(
        db, [{"formula_id": ids["inverse"], "duplicate_of": ids["alpha"], "decision": "separate"}], "t"
    )
    g = dedupe.groups(db)
    assert g["merged"] == 1 and g["kept_separate"] == 1 and g["pending"] == 0
    assert [(mm["id"], mm["state"]) for mm in g["groups"][0]["members"]] == [(ids["sine"], "merged")]

    con = sqlite3.connect(db)  # nothing deleted; scores and hypotheses stay with their rows
    assert con.execute("SELECT count(*) FROM formulas").fetchone()[0] == 4
    assert con.execute("SELECT formula_id FROM scores").fetchall() == [(ids["alpha"],)]
    assert con.execute("SELECT count(*) FROM hypotheses").fetchone()[0] == 1
    con.close()

    # un-merging is a keep-separate on the same pair; sine and its inverse are still an open question
    dedupe.apply(db, [{"formula_id": ids["sine"], "duplicate_of": ids["alpha"], "decision": "separate"}], "t")
    (left,) = dedupe.groups(db)["groups"]
    assert left["canonical"]["id"] == ids["sine"] and [mm["id"] for mm in left["members"]] == [ids["inverse"]]


def test_new_proposal_is_checked_against_the_canonical_set(tmp_path):
    db = tmp_path / "lab.db"
    ids = seed_db(db)
    near = dedupe.check(db, mathlab.latex_to_sympy(SINE.replace(r"\beta", "a")))
    assert near and near["how"] == "form" and near["id"] in (ids["sine"], ids["alpha"])
    assert dedupe.check(db, mathlab.latex_to_sympy(SINE.replace("{k}", "{k^{3}}"))) is None

    before = store.counts(db)["formulas"]
    o = loop.test_proposal(db, {"latex": SINE_INV.replace(r"\beta", "c"), "name": "again"}, 1, None, "test")
    assert o["duplicate_of"] in ids.values() and o["near"]["how"] in dedupe.HOW
    assert "duplicate of id" in o["outcome"]
    assert store.counts(db)["formulas"] == before


# ---------------------------------------------------------------- imports and the API

AUTHOR = ["-c", "user.name=LeoBorcherding", "-c", "user.email=borchborchmail@gmail.com"]


def git(*args, cwd=None):
    subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True)


@pytest.fixture
def remote(tmp_path) -> tuple[Path, dict]:
    bare = tmp_path / "remote.git"
    git("init", "--bare", "-q", "-b", "main", str(bare))
    seed = tmp_path / "seed"
    git("clone", "-q", str(bare), str(seed))
    ids = seed_db(tmp_path / "seed.db")
    store.export_sql(tmp_path / "seed.db", seed / "lab.sql")
    git("add", "-A", cwd=seed)
    git(*AUTHOR, "commit", "-qm", "seed", cwd=seed)
    git("push", "-q", "origin", "HEAD:main", cwd=seed)
    return bare, ids


def make_client(tmp_path, bare, monkeypatch, name="mac") -> TestClient:
    monkeypatch.setenv("DIVISOR_LAB_REMOTE", str(bare))
    monkeypatch.setenv("DIVISOR_MACHINE", name)
    monkeypatch.delenv("DIVISOR_LAB_REPO", raising=False)
    monkeypatch.delenv("DIVISOR_LAB_WRITER", raising=False)
    router, _ = lab_router(Settings(token="t", data_dir=tmp_path / name))
    app = FastAPI()
    app.include_router(router, prefix="/api")
    return TestClient(app)


def test_decisions_from_another_machine_wait_for_the_writer(tmp_path, remote, monkeypatch):
    bare, ids = remote
    c = make_client(tmp_path, bare, monkeypatch)
    c.get("/api/lab/status")
    g = c.get("/api/lab/duplicates").json()
    assert g["writer"] is False and g["pending"] == 2

    shapes = {s["family"]: s["n"] for s in c.get("/api/lab/shapes").json()}
    assert shapes == {"divisor": 3, "viete": 1}
    viete = c.get("/api/lab/formulas?shape=viete").json()
    assert [f["id"] for f in viete] == [ids["viete"]] and viete[0]["shape"] == "viete"
    assert c.get("/api/lab/formulas?sort=score").json()[0]["id"] == ids["alpha"]
    assert c.get("/api/lab/formulas?sort=nope").status_code == 422

    body = {"decisions": [{"formula_id": ids["sine"], "duplicate_of": ids["alpha"], "decision": "merge"}]}
    assert (
        c.post(
            "/api/lab/duplicates", json={"decisions": [body["decisions"][0] | {"decision": "x"}]}
        ).status_code
        == 422
    )
    res = c.post("/api/lab/duplicates", json=body).json()
    assert res["writer"] is False and res["batch"]["n"] == 1
    states = {mm["id"]: mm["state"] for mm in c.get("/api/lab/duplicates").json()["groups"][0]["members"]}
    assert states[ids["sine"]] == "queued"

    tester = LabConfig(data_dir=tmp_path / "tester", machine="tester", writer=True, remote=str(bare))
    repo = LabRepo(tester)
    repo.pull()
    store.import_sql(repo.path / "lab.sql", tester.main_db)
    assert imports.ingest(tester, repo, tester.main_db) == 1
    RunManager(tester, repo).publish_db("ingest")

    c.post("/api/lab/sync")
    g = c.get("/api/lab/duplicates").json()
    assert g["merged"] == 1
    listed = {f["id"]: f for f in c.get("/api/lab/formulas").json()}
    assert listed[ids["sine"]]["duplicate_of"] == ids["alpha"] and len(listed) == 4
    hidden = {f["id"] for f in c.get("/api/lab/formulas?duplicates=false").json()}
    assert ids["sine"] not in hidden and len(hidden) == 3
