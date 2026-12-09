import sqlite3
import subprocess
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app_backend.app import create_app
from app_backend.lab import collections, store
from app_backend.lab.collections import CollectionError, Collections, import_untrusted, slug
from app_backend.lab.config import load
from app_backend.settings import Settings

TOKEN = "test-token"
AUTH = {"Authorization": f"Bearer {TOKEN}"}
SMALL = {"xmin": 2, "xmax": 8, "ymin": -1, "ymax": 1, "resolution": 0.5, "mode": "2d"}


def lab_sql(*rows: tuple[int, str]) -> str:
    """A real lab schema (from `lab init`) holding the given (id, name) formulas, dumped as lab.sql."""
    with tempfile.TemporaryDirectory() as d:
        db = Path(d) / "lab.db"
        store.lab_call(db, "init")
        con = sqlite3.connect(db)
        for fid, name in rows:
            con.execute(
                "INSERT INTO formulas (id, slug, name, kind, family, latex, sympy) "
                "VALUES (?, ?, ?, 'function', 'f', '\\sin(z)', 'sin(z)')",
                (fid, name.lower().replace(" ", "-"), name),
            )
        con.commit()
        text = "\n".join(con.iterdump()) + "\n"
        con.close()
    return text


SQL = lab_sql((3, "Collection wave"))


def git(*args, cwd=None):
    subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True)


@pytest.fixture
def hub(tmp_path, monkeypatch):
    """A fake GitHub: hub/<owner>/<name>.git bare repos, each holding a lab.sql."""
    root = tmp_path / "hub"

    def make(repo: str, sql: str = SQL) -> None:
        work = tmp_path / "work" / repo
        work.mkdir(parents=True)
        git("init", "-q", "-b", "main", cwd=work)
        (work / "lab.sql").write_text(sql)
        git("add", ".", cwd=work)
        git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "lab", cwd=work)
        git("clone", "-q", "--bare", str(work), str(root / f"{repo}.git"))

    monkeypatch.setattr(collections, "GITHUB", root.as_uri())
    monkeypatch.setenv("DIVISOR_LAB_REMOTE", "https://github.com/BlueberryMathematics/divisor-wave-lab.git")
    make.root = root
    return make


def cols_for(tmp_path) -> Collections:
    return Collections(load(tmp_path / "data"))


def test_slug_reads_urls_and_owner_name():
    assert slug("https://github.com/LeoBorcherding/my-lab.git") == "LeoBorcherding/my-lab"
    assert slug("git@github.com:BlueberryMathematics/x") == "BlueberryMathematics/x"
    assert slug(" LeoBorcherding/lab/ ") == "LeoBorcherding/lab"
    for bad in ("nope", "a/b/c", "../etc/passwd", "a/b;rm"):
        with pytest.raises(CollectionError):
            slug(bad)


def test_only_admin_owners_can_be_added(tmp_path, hub):
    hub("someone/lab")
    with pytest.raises(CollectionError, match="BlueberryMathematics or LeoBorcherding"):
        cols_for(tmp_path).add("someone/lab")


def test_add_pulls_selects_and_persists(tmp_path, hub):
    hub("LeoBorcherding/more-lab")
    cols = cols_for(tmp_path)
    assert cols.add("https://github.com/LeoBorcherding/more-lab") == "LeoBorcherding/more-lab"
    assert cols.active == "LeoBorcherding/more-lab"
    con = sqlite3.connect(cols.db())
    assert con.execute("SELECT name FROM formulas").fetchall() == [("Collection wave",)]
    con.close()

    again = cols_for(tmp_path)
    assert again.repos == ["BlueberryMathematics/divisor-wave-lab", "LeoBorcherding/more-lab"]
    assert again.active == "LeoBorcherding/more-lab"
    again.remove("LeoBorcherding/more-lab")
    assert cols_for(tmp_path).active == "BlueberryMathematics/divisor-wave-lab"
    with pytest.raises(CollectionError):
        again.remove("BlueberryMathematics/divisor-wave-lab")


def test_pull_picks_up_a_new_push(tmp_path, hub):
    hub("LeoBorcherding/more-lab")
    cols = cols_for(tmp_path)
    cols.add("LeoBorcherding/more-lab")
    work = tmp_path / "work" / "LeoBorcherding/more-lab"
    (work / "lab.sql").write_text(lab_sql((3, "Collection wave"), (4, "New")))
    git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qam", "more", cwd=work)
    git("push", "-q", str(hub.root / "LeoBorcherding/more-lab.git"), "main", cwd=work)
    assert cols.pull()
    con = sqlite3.connect(cols.db())
    assert con.execute("SELECT count(*) FROM formulas").fetchone() == (2,)
    con.close()


def test_repo_without_lab_sql_is_refused(tmp_path, hub):
    hub.root.mkdir(parents=True, exist_ok=True)
    cols = cols_for(tmp_path)
    work = tmp_path / "work" / "LeoBorcherding/nolab"
    work.mkdir(parents=True)
    git("init", "-q", "-b", "main", cwd=work)
    (work / "README.md").write_text("x")
    git("add", ".", cwd=work)
    git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "x", cwd=work)
    git("clone", "-q", "--bare", str(work), str(hub.root / "LeoBorcherding/nolab.git"))
    with pytest.raises(CollectionError, match="no lab.sql"):
        cols.add("LeoBorcherding/nolab")
    assert "LeoBorcherding/nolab" not in cols.repos


def test_import_denies_attach(tmp_path):
    target = tmp_path / "elsewhere.db"
    sql = tmp_path / "lab.sql"
    sql.write_text(f"ATTACH DATABASE '{target}' AS x; CREATE TABLE x.t (a);")
    with pytest.raises(sqlite3.DatabaseError):
        import_untrusted(sql, tmp_path / "out.db")
    assert not target.exists()


def test_api_lists_selects_and_plots_from_a_collection(tmp_path, hub):
    hub("LeoBorcherding/more-lab")
    data = tmp_path / "data"
    with TestClient(create_app(Settings(token=TOKEN, data_dir=data))) as c:
        c.app.state.collections.sync_default = lambda: None  # no real lab repo in tests
        res = c.post("/api/lab/collections", headers=AUTH, json={"repo": "LeoBorcherding/more-lab"})
        assert res.status_code == 200, res.text
        assert res.json()["active"] == "LeoBorcherding/more-lab"
        rows = c.get("/api/lab/formulas?db=collection", headers=AUTH).json()
        assert [r["name"] for r in rows] == ["Collection wave"]

        assert (
            c.post(
                "/api/plots", headers=AUTH, json={"function": "lab:LeoBorcherding/more-lab#3", **SMALL}
            ).status_code
            == 201
        )
        assert (
            c.post("/api/plots", headers=AUTH, json={"function": "lab:someone/else#3", **SMALL}).status_code
            == 404
        )

        bad = c.post("/api/lab/collections", headers=AUTH, json={"repo": "someone/lab"})
        assert bad.status_code == 422
        back = c.put(
            "/api/lab/collections/active",
            headers=AUTH,
            json={"repo": "BlueberryMathematics/divisor-wave-lab"},
        )
        assert back.json()["active"] == "BlueberryMathematics/divisor-wave-lab"
