import sqlite3
import subprocess
import urllib.error
from pathlib import Path

import oeis_crawl
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app_backend.lab import imports, origins, store
from app_backend.lab.config import LabConfig
from app_backend.lab.repo import LabRepo
from app_backend.lab.runs import RunManager
from app_backend.lab_api import lab_router
from app_backend.settings import Settings

SIEVE = r"\left|\prod_{k=2}^{\lfloor x\rfloor}\sin\left(\frac{\pi z}{k^{2}}\right)\right|^{-m}"
OTHER = r"\left|\prod_{k=2}^{\lfloor x\rfloor}\cos\left(\frac{\pi z}{k}\right)\right|^{-m}"
AUTHOR = ["-c", "user.name=LeoBorcherding", "-c", "user.email=borchborchmail@gmail.com"]
RAW = {
    287324: {
        "number": 287324,
        "name": "a(n) = A008412(n-1) + A008412(n-2) for n>1, a(0)=0, a(1)=1.",
        "data": "0,1,9,40,120",
        "formula": ["G.f.: x*(x + 1)^5 / (x - 1)^4."],
        "keyword": "nonn,easy",
        "author": "_Leo James Borcherding_, May 23 2017",
    },
    40: {"number": 40, "name": "The prime numbers.", "data": "2,3,5,7,11", "keyword": "core,nonn"},
}


def git(*args, cwd=None):
    subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True)


@pytest.fixture
def remote(tmp_path) -> Path:
    bare = tmp_path / "remote.git"
    git("init", "--bare", "-q", "-b", "main", str(bare))
    seed = tmp_path / "seed"
    git("clone", "-q", str(bare), str(seed))
    db = tmp_path / "seed.db"
    store.lab_call(db, "init")
    store.export_sql(db, seed / "lab.sql")
    git("add", "-A", cwd=seed)
    git(*AUTHOR, "commit", "-qm", "seed", cwd=seed)
    git("push", "-q", "origin", "HEAD:main", cwd=seed)
    return bare


@pytest.fixture
def fake_oeis(monkeypatch):
    def search(query, start=0):
        if query.startswith("id:"):
            n = int(query[4:])
            return [RAW[n]] if n in RAW else None
        return [r for r in RAW.values() if query.lower() in r["name"].lower()]

    monkeypatch.setattr(oeis_crawl, "search", search)


def tables(db: Path) -> set[str]:
    con = sqlite3.connect(db)
    try:
        return {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    finally:
        con.close()


def add(db: Path, latex: str, name: str) -> int:
    return store.lab_call(db, "add", "--latex", latex, "--name", name)["id"]


def test_mirror_without_origin_tables_reads_as_generated(tmp_path):
    db = tmp_path / "mirror.db"
    store.lab_call(db, "init")
    fid = add(db, SIEVE, "sieve")
    store.lab_call(db, "link-oeis", str(fid), "A8412", "--relation", "related")
    before = tables(db)
    assert "formula_origins" not in before

    assert [f["origin"] for f in store.formulas(db)] == ["generated"]
    assert store.formulas(db, origin=("paper",)) == []
    counts = store.origin_counts(db)
    assert counts["counts"]["generated"] == 1 and not counts["tracked"]
    assert store.oeis_list(db) == [
        {
            "anum": "A008412",
            "name": "",
            "mine": False,
            "state": "linked",
            "fetched": None,
            "keywords": "",
            "author": "",
            "linked": 1,
            "queued": None,
        }
    ]
    detail = store.formula(db, fid)
    assert detail["origin"] == "generated" and detail["oeis"][0]["anum"] == "A008412"
    assert tables(db) == before  # reads never create tables


def test_origin_filter_and_oeis_links(tmp_path):
    db = tmp_path / "lab.db"
    store.lab_call(db, "init")
    gen, paper = add(db, SIEVE, "sieve"), add(db, OTHER, "from a paper")
    origins.ensure(db)
    origins.set_origin(db, paper, "paper", "arxiv-1234")
    imports._upsert_oeis(db, {"anum": "a287324", "name": "Leo's", "mine": True}, [gen])

    assert [f["id"] for f in store.formulas(db, origin=("paper",))] == [paper]
    assert {f["id"] for f in store.formulas(db, origin=("paper", "generated"))} == {gen, paper}
    assert store.formulas(db, origin=("paper",))[0]["origin_ref"] == "arxiv-1234"
    assert store.origin_counts(db)["counts"] == {"generated": 1, "mine": 0, "paper": 1, "oeis": 0}

    assert [e["anum"] for e in store.oeis_list(db, mine=True)] == ["A287324"]
    assert store.oeis_list(db, mine=False) == []
    entry = store.oeis_entry(db, "A287324")
    assert entry["state"] == "fetched" and [f["id"] for f in entry["formulas"]] == [gen]
    assert entry["formulas"][0]["relations"] == ["imported"]
    assert store.formula(db, gen)["oeis"] == [
        {"anum": "A287324", "relation": "imported", "name": "Leo's", "state": "fetched"}
    ]

    # a re-import without a formula or the mark keeps both
    imports._upsert_oeis(db, {"anum": "A287324", "name": "Leo's, refetched"}, [])
    entry = store.oeis_entry(db, "A287324")
    assert entry["mine"] and [f["id"] for f in entry["formulas"]] == [gen]


def make_client(tmp_path, remote, monkeypatch, name="mac") -> TestClient:
    monkeypatch.setenv("DIVISOR_LAB_REMOTE", str(remote))
    monkeypatch.setenv("DIVISOR_MACHINE", name)
    monkeypatch.delenv("DIVISOR_LAB_REPO", raising=False)
    monkeypatch.delenv("DIVISOR_LAB_WRITER", raising=False)
    router, _ = lab_router(Settings(token="t", data_dir=tmp_path / name))
    app = FastAPI()
    app.include_router(router, prefix="/api")
    return TestClient(app)


def test_import_from_mac_waits_for_the_writer(tmp_path, remote, monkeypatch, fake_oeis):
    c = make_client(tmp_path, remote, monkeypatch)
    assert c.get("/api/lab/formulas?origin=nope").status_code == 422
    assert c.get("/api/lab/oeis/zzz").status_code == 422
    assert c.get("/api/lab/oeis/A000040").status_code == 404

    found = c.post("/api/lab/oeis/search", json={"q": "prime"}).json()["results"]
    assert [(r["anum"], r["have"], r["first_terms"][:2]) for r in found] == [("A000040", None, [2, 3])]

    res = c.post("/api/lab/oeis/import", json={"anums": ["287324", "A000040", "A999999"]}).json()
    assert res["writer"] is False and res["batch"]["n"] == 2
    assert {i["anum"]: i["mine"] for i in res["items"]} == {"A287324": True, "A000040": False}
    assert res["failed"] == [{"anum": "A999999", "error": "not found on OEIS"}]

    listed = {e["anum"]: e for e in c.get("/api/lab/oeis").json()}
    assert listed["A287324"]["state"] == "queued" and listed["A287324"]["mine"]
    assert c.get("/api/lab/oeis/A287324").json()["formula"].startswith("G.f.")
    assert [e["anum"] for e in c.get("/api/lab/oeis?mine=true").json()] == ["A287324"]
    assert c.post("/api/lab/oeis/search", json={"q": "prime"}).json()["results"][0]["have"] == "queued"
    pending = c.get("/api/lab/imports").json()
    assert [b["n"] for b in pending["pending"]] == [2] and pending["done"] == []

    tester = LabConfig(data_dir=tmp_path / "tester", machine="tester", writer=True, remote=str(remote))
    repo = LabRepo(tester)
    repo.pull()
    store.import_sql(repo.path / "lab.sql", tester.main_db)
    assert imports.ingest(tester, repo, tester.main_db) == 1
    RunManager(tester, repo).publish_db("ingest")

    c.post("/api/lab/sync")
    entry = c.get("/api/lab/oeis/A287324").json()
    assert entry["state"] == "fetched" and entry["mine"] and entry["queued"] is None
    assert entry["terms"][:3] == ["0", "1", "9"]
    after = c.get("/api/lab/imports").json()
    assert after["pending"] == [] and after["done"][0]["kind"] == "oeis" and after["done"][0]["n"] == 2
    assert c.get("/api/lab/origins").json()["tracked"] is True


def test_import_offline_and_forced_mine(tmp_path, remote, monkeypatch):
    c = make_client(tmp_path, remote, monkeypatch)

    def offline(query, start=0):
        raise urllib.error.URLError("nodename nor servname provided")

    monkeypatch.setattr(oeis_crawl, "search", offline)
    res = c.post("/api/lab/oeis/import", json={"anums": ["A000040"]})
    assert res.status_code == 502 and "oeis.org" in res.json()["detail"]
    assert c.post("/api/lab/oeis/search", json={"q": "x"}).status_code == 502
    assert c.get("/api/lab/imports").json()["pending"] == []

    monkeypatch.setattr(oeis_crawl, "search", lambda q, start=0: [RAW[40]])
    res = c.post("/api/lab/oeis/import", json={"anums": ["A40"], "mine": True}).json()
    assert res["items"] == [{"anum": "A000040", "name": "The prime numbers.", "mine": True}]


def test_oeis_authors_is_editable(tmp_path, remote, monkeypatch, fake_oeis):
    c = make_client(tmp_path, remote, monkeypatch)
    assert c.put("/api/lab/config", json={"oeis_authors": ["prime"]}).json()["oeis_authors"] == ["prime"]
    res = c.post("/api/lab/oeis/search", json={"q": "prime"}).json()["results"]
    assert res[0]["mine"] is True  # the name mentions an author on the list
