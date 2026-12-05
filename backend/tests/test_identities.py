import sqlite3

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from test_lab import cfg_for, remote  # noqa: F401 (fixture)

from app_backend.identities import checks
from app_backend.identities import store as ids
from app_backend.identities_api import identities_router
from app_backend.lab import imports, store
from app_backend.lab.repo import LabRepo
from app_backend.lab.runs import RunManager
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


# The paper's own mistakes, found by the numeric checks. If one of these starts passing,
# either the paper was fixed (update the seed) or a check got weaker (fix the check).
KNOWN_FAILURES = {
    "preemen-divisor-sum",
    "sin-over-k-weierstrass",
    "weierstrass-sin-from-2",
    "reflection-equals-weierstrass-from-2",
    "weierstrass-gamma-from-2",
    "log-gamma-from-2",
    "sin-from-two-gamma-products",
    "M-4",
    "eta-laplace",
}


@pytest.fixture(scope="module")
def verdicts() -> dict[str, dict]:
    return {i["id"]: ids.evaluate(i) for i in ids.seed()}


def test_seed_is_well_formed():
    items = ids.seed()
    assert len({i["id"] for i in items}) == len(items) > 50
    for i in items:
        assert i["lhs"] and i["rhs"] and i["origin"] in ids.ORIGINS
        assert i["kind"] == "definition" or i.get("check"), i["id"]


def test_every_seed_check_runs_and_only_the_known_ones_fail(verdicts):
    unverified = {k: v.get("error") for k, v in verdicts.items() if v["status"] == "unverified"}
    assert unverified == {}
    failed = {k for k, v in verdicts.items() if v["status"] == "failed"}
    assert failed == KNOWN_FAILURES


def test_core_identities_verify(verdicts):
    core = (
        "identity-2-product-integral",
        "identity-3",
        "weierstrass-sin",
        "product-green",
        "reflection",
        "legendre-duplication",
        "gauss-multiplication-3",
        "eta-zeta",
        "eta-euler-product",
        "viete-cos",
    )
    for name in core:
        assert verdicts[name]["status"] == "verified", name
    verified = [k for k, v in verdicts.items() if v["status"] == "verified"]
    assert len(verified) >= 50


def test_check_engine_catches_a_wrong_identity():
    r = checks.run({"points": [{"z": "0.3"}, {"z": "1.7"}], "lhs": "sin(2*z)", "rhs": "2*sin(z)"})
    assert r["status"] == "failed" and r["max_error"] > 0.1
    ok = checks.run(
        {"points": [{"z": "0.3"}, {"z": "0.2+0.5j"}], "lhs": "sin(2*z)", "rhs": "2*sin(z)*cos(z)"}
    )
    assert ok["status"] == "verified" and ok["max_error"] < 1e-20


@pytest.mark.parametrize(
    "src",
    [
        "__import__('os')",
        "z.__class__",
        "open('x')",
        "(lambda: 0).__globals__",
        "[c for c in ().__class__.__mro__]",
        "'abc'",
    ],
)
def test_expressions_are_whitelisted(src):
    with pytest.raises(checks.CheckError):
        checks.compile_expr(src, {"z"})


def test_line_gives_an_error_curve():
    by_id = {i["id"]: i for i in ids.seed()}
    out = checks.line(by_id["reflection"]["check"])
    assert out and len(out["x"]) == len(out["error"]) >= 20
    assert max(e for e in out["error"] if e is not None) < 1e-10
    slow = checks.line(by_id["eta-laplace"]["check"], budget=0.5)  # nested sums: fewer samples, still a curve
    assert slow and len(slow["x"]) >= 3


def test_identities_queue_through_the_writer(tmp_path, remote):  # noqa: F811
    mac = cfg_for(tmp_path, "mac", remote, writer=False)
    mac_repo = LabRepo(mac)
    new = {
        "id": "double-angle",
        "name": "Double angle",
        "lhs": r"\sin 2z",
        "rhs": r"2\sin z\cos z",
        "check": {"points": [{"z": "0.4"}], "lhs": "sin(2*z)", "rhs": "2*sin(z)*cos(z)"},
    }
    imports.queue(mac, mac_repo, "identities", [new], "generated", "test")

    tester = cfg_for(tmp_path, "tester", remote, writer=True)
    repo = LabRepo(tester)
    repo.pull()
    store.import_sql(repo.path / "lab.sql", tester.main_db)
    assert imports.ingest(tester, repo, tester.main_db) == 1
    RunManager(tester, repo).publish_db("ingest")

    mac_repo.pull()
    store.import_sql(mac_repo.path / "lab.sql", mac.mirror_db)
    con = sqlite3.connect(mac.mirror_db)
    row = con.execute("SELECT origin, status FROM identities WHERE id='double-angle'").fetchone()
    assert row == ("generated", "verified")


def test_ensure_is_idempotent(tmp_path):
    db = tmp_path / "lab.db"
    store.lab_call(db, "init")
    assert ids.ensure(db) == len(ids.seed())
    assert ids.ensure(db) == 0
    statuses = {r["id"]: r["status"] for r in ids.rows(db)}
    assert {k for k, s in statuses.items() if s == "failed"} == KNOWN_FAILURES


def test_api(tmp_path, monkeypatch):
    monkeypatch.setenv("DIVISOR_LAB_WRITER", "0")
    app = FastAPI()
    app.include_router(identities_router(Settings(token="t", data_dir=tmp_path)), prefix="/api")
    c = TestClient(app)
    body = c.get("/api/identities").json()
    assert body["total"] == len(ids.seed()) and body["tags"]
    failed = c.get("/api/identities", params={"status_": "failed", "origin": "paper"}).json()["items"]
    assert {i["id"] for i in failed} <= KNOWN_FAILURES
    q = c.get("/api/identities", params={"q": "duplication"}).json()["items"]
    assert "legendre-duplication" in {i["id"] for i in q}
    one = c.get("/api/identities/weierstrass-gamma-from-2").json()
    assert one["rhs"] and isinstance(one["formulas"], list)
    v = c.post("/api/identities/weierstrass-gamma-from-2/verify").json()
    assert v["status"] == "failed" and v["line"]["x"]
    assert c.get("/api/identities/nope").status_code == 404
