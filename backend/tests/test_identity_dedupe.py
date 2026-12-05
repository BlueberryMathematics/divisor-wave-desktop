import sqlite3

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from test_lab import cfg_for, remote  # noqa: F401 (fixture)

from app_backend.identities import dedupe, derive
from app_backend.identities import store as ids
from app_backend.identities_api import identities_router
from app_backend.lab import imports, store
from app_backend.lab.repo import LabRepo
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


def entries(tmp_path, items):
    return dedupe.Index(tmp_path / "idx.json").entries(items)


def link(tmp_path, a, b):
    e = entries(tmp_path, [a, b])
    return dedupe.link(e[a["id"]] | {"sim": {b["id"]: dedupe.similarity(a, b)}}, e[b["id"]])


def test_a_restatement_is_the_same_form(tmp_path):
    swapped = dict(
        SIN,
        id="swapped",
        lhs=SIN["rhs"],
        rhs=SIN["lhs"],
        check=dict(SIN["check"], lhs=SIN["check"]["rhs"].replace("n", "k"), rhs=SIN["check"]["lhs"]),
    )
    assert link(tmp_path, SIN, swapped)["how"] == "form"
    assert link(tmp_path, BY_ID["eta-cos-series"], BY_ID["eta-dirichlet"])["how"] == "form"


def test_a_substitution_is_a_near_duplicate(tmp_path):
    moved = next(c for c in derive.op_subst(SIN) if c["derivation"]["args"]["to"] == "2z")
    lk = link(tmp_path, SIN, moved)
    assert lk["how"] == "substitution" and "2z" in lk["detail"]


def test_same_function_is_not_a_duplicate(tmp_path):
    # both equal sin(πz); different identities
    assert link(tmp_path, SIN, BY_ID["reflection"]) is None
    assert link(tmp_path, BY_ID["eta-zeta"], BY_ID["eta-dirichlet"]) is None


def test_scaled_copy(tmp_path):
    c = SIN["check"]
    scaled = dict(
        SIN,
        id="scaled",
        lhs=r"3\sin(\pi z)",
        rhs=r"3\pi z\prod_{n=1}^{\infty}\left(1-\frac{z^2}{n^2}\right)",
        check=dict(c, lhs=f"3*({c['lhs']})", rhs=f"3*({c['rhs']})"),
    )
    lk = link(tmp_path, SIN, scaled)
    assert lk and lk["how"] in ("form", "scaled")


def test_families():
    assert dedupe.family(SIN) == "sine-product"
    assert dedupe.family(BY_ID["legendre-duplication"]) == "gamma"
    assert dedupe.family(BY_ID["viete-cos"]) == "viete"
    assert dedupe.family(BY_ID["eta-dirichlet"]) == "zeta-eta"
    assert dedupe.family(BY_ID["identity-3"]) == "product-integral"


def test_groups_merge_and_keep_separate(tmp_path):
    db = tmp_path / "lab.db"
    store.lab_call(db, "init")
    items = [BY_ID["eta-cos-series"], BY_ID["eta-dirichlet"], SIN]
    for i in items:
        i |= {"status": "verified"}
    index = dedupe.Index(tmp_path / "idx.json")
    g = dedupe.groups(items, index, db)
    assert g["pending"] == 1
    head, member = g["groups"][0]["canonical"]["id"], g["groups"][0]["members"][0]["id"]
    assert {head, member} == {"eta-cos-series", "eta-dirichlet"}

    dedupe.apply(db, [{"id": member, "duplicate_of": head, "decision": "merge", "how": "form"}], by="t")
    assert dedupe.duplicate_of(db) == {member: head}
    assert dedupe.groups(items, index, db)["groups"][0]["members"][0]["state"] == "merged"
    assert sqlite3.connect(db).execute("SELECT count(*) FROM identity_duplicates").fetchone()[0] == 1

    dedupe.apply(db, [{"id": member, "duplicate_of": head, "decision": "separate"}], by="t")
    assert dedupe.duplicate_of(db) == {}
    assert dedupe.groups(items, index, db)["groups"] == []


def test_decisions_reach_the_writer(tmp_path, remote):  # noqa: F811
    mac = cfg_for(tmp_path, "mac", remote, writer=False)
    mac_repo = LabRepo(mac)
    item = {"id": "eta-dirichlet", "duplicate_of": "eta-cos-series", "decision": "merge", "how": "form"}
    imports.queue(mac, mac_repo, "identity-dedupe", [item], "dedupe", "")
    tester = cfg_for(tmp_path, "tester", remote, writer=True)
    repo = LabRepo(tester)
    repo.pull()
    store.import_sql(repo.path / "lab.sql", tester.main_db)
    assert imports.ingest(tester, repo, tester.main_db) == 1
    assert dedupe.duplicate_of(tester.main_db) == {"eta-dirichlet": "eta-cos-series"}


def test_api(tmp_path, lab_remote):
    app = FastAPI()
    app.include_router(identities_router(Settings(token="t", data_dir=tmp_path)), prefix="/api")
    c = TestClient(app)
    listed = c.get("/api/identities", params={"sort": "family"}).json()
    fams = [i["family"] for i in listed["items"]]
    order = list(dedupe.FAMILIES)
    assert fams == sorted(fams, key=order.index)
    assert {f["family"] for f in listed["families"]} <= set(dedupe.FAMILIES)
    gamma = c.get("/api/identities", params={"family": "gamma"}).json()["items"]
    assert gamma and all(i["family"] == "gamma" for i in gamma)

    groups = c.get("/api/identities/duplicates").json()
    pair = next(g for g in groups["groups"] if g["canonical"]["id"] in ("eta-cos-series", "eta-dirichlet"))
    head, member = pair["canonical"]["id"], pair["members"][0]["id"]
    out = c.post(
        "/api/identities/duplicates",
        json={"items": [{"id": member, "duplicate_of": head, "decision": "merge", "how": "form"}]},
    )
    assert out.json()["shared"] is False  # not the writer: queued, shown here straight away
    one = next(i for i in c.get("/api/identities").json()["items"] if i["id"] == member)
    assert one["duplicate_of"] == head
    hidden = c.get("/api/identities", params={"duplicates": False}).json()["items"]
    assert member not in {i["id"] for i in hidden}
    bad = c.post(
        "/api/identities/duplicates", json={"items": [{"id": "x", "duplicate_of": head, "decision": "merge"}]}
    )
    assert bad.status_code == 404

    cands = c.post("/api/identities/derive", json={"seeds": [SIN["id"]], "ops": ["subst"], "limit": 1}).json()
    c.post("/api/identities/keep", json={"items": cands["candidates"]})
    tree = c.get("/api/identities/tree").json()["families"]
    sine = next(f for f in tree if f["family"] == "sine-product")
    root = next(n for n in sine["roots"] if n["id"] == SIN["id"])
    assert [k["id"] for k in root["children"]] == [cands["candidates"][0]["id"]]
