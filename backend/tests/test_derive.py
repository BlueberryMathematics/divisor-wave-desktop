import subprocess

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from test_lab import remote  # noqa: F401 (fixture)

from app_backend.identities import checks, derive
from app_backend.identities import store as ids
from app_backend.identities_api import identities_router
from app_backend.settings import Settings


@pytest.fixture(autouse=True)
def _no_real_lab(tmp_path, monkeypatch):
    """Routers built from the default config would clone and push to the real lab repo."""
    monkeypatch.setenv("DIVISOR_LAB_REMOTE", str(tmp_path / "no-lab-remote"))
    monkeypatch.setenv("DIVISOR_MACHINE", "pytest")


@pytest.fixture
def lab_remote(remote, monkeypatch):  # noqa: F811
    """A real (temporary) lab remote, for tests that queue through it."""
    monkeypatch.setenv("DIVISOR_LAB_REMOTE", str(remote))
    return remote


BY_ID = {i["id"]: i for i in ids.seed()}
SIN = BY_ID["weierstrass-sin"]
GAMMA = BY_ID["weierstrass-gamma"]
LOGW = BY_ID["log-weierstrass"]


def test_substitution_leaves_bound_names_alone():
    src = "z*nprod(lambda z: 1 - z**2, [1, inf]) + fsum([z*k for k in range(3)])"
    out = derive.subst_src(src, {"z": "2*w", "k": "99"})
    assert out == "2 * w * nprod(lambda z: 1 - z ** 2, [1, inf]) + fsum([2 * w * k for k in range(3)])"


def test_log_turns_products_into_sums():
    assert derive.log_src("pi*z*nprod(lambda n: 1 - z/n, [1, inf])") == (
        "log(pi) + log(z) + nsum(lambda n: log(1 - z / n), [1, inf])"
    )
    assert derive.exp_src("nsum(lambda n: f(n), [1, inf])") == "nprod(lambda n: exp(f(n)), [1, inf])"


def test_tex_substitution_wraps_compound_values():
    assert derive.subst_tex(r"\sin(\pi z)", "z", "2z") == r"\sin(\pi \left(2z\right))"
    assert derive.subst_tex(r"\zeta(z) z", "z", "w") == r"\zeta(w) w"


def test_normal_form_ignores_bound_names():
    assert derive.normal_src("nsum(lambda n: 1/n**2, [1, inf])") == derive.normal_src(
        "nsum(lambda k: 1/k**2, [1, inf])"
    )


@pytest.mark.parametrize(
    ("op", "seeds"),
    [
        ("subst", [SIN]),
        ("specialise", [SIN]),
        ("log", [SIN]),
        ("exp", [LOGW]),
        ("diff", [SIN]),
        ("integrate", [SIN]),
        ("divisor-prod", [SIN]),
        ("divisor-sum", [SIN]),
        ("compose", [SIN, BY_ID["reflection"]]),
        ("mul", [SIN, GAMMA]),
        ("div", [SIN, GAMMA]),
    ],
)
def test_each_operation_gives_verified_identities_that_trace_back(op, seeds):
    r = derive.search(seeds, [op], limit=3, budget=60)
    assert r["candidates"], r["stats"]
    seed_ids = {s["id"] for s in seeds}
    for c in r["candidates"]:
        assert c["derivation"]["op"] == op
        assert derive.parents_of(c["derivation"]) <= seed_ids
        assert c["origin"] == "derived" and c["status"] == "verified"
        assert checks.run(c["check"])["status"] == "verified"  # re-checkable on its own


def test_depth_two_trees_bottom_out_at_the_seeds():
    r = derive.search([SIN], ["subst", "log"], depth=2, limit=12, budget=60)
    deep = [c for c in r["candidates"] if c["depth"] == 2]
    assert deep
    for c in deep:
        inner = c["derivation"]["parents"][0]
        assert isinstance(inner, dict) and inner["op"] in ("subst", "log")
        assert derive.parents_of(c["derivation"]) == {"weierstrass-sin"}


def test_duplicates_and_trivia_are_dropped():
    r = derive.search([SIN, SIN], ["subst"], limit=50, budget=30)
    assert r["stats"]["duplicate"] >= len(derive.SUBSTITUTIONS)
    same = {"id": "x", "name": "x", "lhs": "a", "rhs": "a", "check": {"lhs": "sin(z)", "rhs": "sin(z)"}}
    assert derive.trivial(same)
    assert derive.search([same], ["subst"], budget=10)["candidates"] == []


def test_api_derive_keep_and_reject(tmp_path, lab_remote):
    app = FastAPI()
    app.include_router(identities_router(Settings(token="t", data_dir=tmp_path)), prefix="/api")
    c = TestClient(app)
    ops = {o["name"] for o in c.get("/api/identities/ops").json()}
    assert ops == set(derive.OPS)
    res = c.post("/api/identities/derive", json={"seeds": ["weierstrass-sin"], "ops": ["subst"], "limit": 2})
    cands = res.json()["candidates"]
    assert len(cands) == 2

    bad = dict(cands[1], check=dict(cands[1]["check"], rhs="0"))
    orphan = dict(cands[1], derivation={"op": "subst", "args": {}, "parents": ["not-an-identity"]})
    out = c.post("/api/identities/keep", json={"items": [cands[0], bad, orphan]}).json()
    assert out["kept"] == [cands[0]["id"]]
    assert len(out["rejected"]) == 2

    listed = c.get("/api/identities", params={"origin": "derived"}).json()["items"]
    assert [i["id"] for i in listed] == [cands[0]["id"]]
    assert listed[0]["derivation"]["parents"] == ["weierstrass-sin"]
    log = subprocess.run(
        ["git", "-C", str(lab_remote), "log", "--format=%s"], capture_output=True, text=True
    ).stdout
    assert "import identities" in log  # queued to the test remote, not the real lab
    assert c.post("/api/identities/derive", json={"seeds": ["nope"], "ops": ["subst"]}).status_code == 404
    assert c.post("/api/identities/derive", json={"seeds": ["basel"], "ops": ["nope"]}).status_code == 422
