import io
import json
import subprocess
import tarfile
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app_backend import papers
from app_backend.lab import imports, store
from app_backend.lab.config import LabConfig
from app_backend.lab.repo import LabRepo
from app_backend.papers import FetchError, Papers
from app_backend.papers_api import papers_router
from app_backend.settings import Settings

AUTHOR = ["-c", "user.name=LeoBorcherding", "-c", "user.email=borchborchmail@gmail.com"]
PDF = b"%PDF-1.4\n% fake\n%%EOF\n"
ATOM = b"""<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <id>http://arxiv.org/abs/2401.01234v1</id>
    <published>2024-01-03T00:00:00Z</published>
    <title>Zeros of
      Sine Products</title>
    <summary>We study products.</summary>
    <author><name>Ada Lovelace</name></author>
    <author><name>B. Riemann</name></author>
  </entry>
</feed>"""
MAIN_TEX = r"""\documentclass{article}
\title{Zeros of Sine Products}
\begin{document}
\input{sec}
\end{document}
"""
SEC_TEX = r"""
\begin{equation}
f(z) = \prod_{k=2}^{\lfloor x\rfloor}\sin\left(\frac{\pi z}{k}\right) \label{eq:f}
\end{equation}
\[ g = \text{not a formula in the dialect} \]
"""
OWN_TEX = r"""\documentclass{article}
\title{Divisibility Sieves\\ \large a subtitle}
\author{Leo J. Borcherding\\\small draft}
\begin{document}
\begin{equation}
S(z) = \prod_{k=2}^{\lfloor x\rfloor}\sin\left(\frac{\pi z}{k^{2}}\right)
\end{equation}
\end{document}
"""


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


def eprint() -> bytes:
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        for name, text in (("main.tex", MAIN_TEX), ("sec.tex", SEC_TEX), ("../evil.tex", "x")):
            data = text.encode()
            info = tarfile.TarInfo(name)
            info.size = len(data)
            tar.addfile(info, io.BytesIO(data))
    return buf.getvalue()


@pytest.fixture
def net(monkeypatch):
    calls: list[str] = []

    def fake(url, timeout=30, accept="*/*"):
        calls.append(url)
        if "export.arxiv.org" in url:
            return ATOM, "application/atom+xml"
        if "arxiv.org/pdf/" in url or url.endswith(".pdf"):
            return PDF, "application/pdf"
        if "arxiv.org/e-print/" in url:
            return eprint(), "application/gzip"
        if "dspace.mit.edu" in url:
            html = (
                '<html><head><title>x</title><meta name="citation_title" content="An MIT Thesis">'
                '<meta name="citation_author" content="Doe, J."><meta name="citation_date" content="2019-05">'
                '<meta name="citation_pdf_url" content="/bitstream/1/thesis.pdf"></head></html>'
            )
            return html.encode(), "text/html"
        if "oeis.org/search" in url:
            return json.dumps(
                [{"name": "Tetrahedral numbers", "author": "_N. J. A. Sloane_"}]
            ).encode(), "json"
        raise FetchError("Couldn't reach the internet (offline?)")

    monkeypatch.setattr(papers, "_fetch", fake)
    return calls


def lib_for(tmp_path, name, remote, writer=False) -> Papers:
    cfg = LabConfig(data_dir=tmp_path / name, machine=name, writer=writer, remote=str(remote))
    return Papers(cfg, LabRepo(cfg))


def test_link_parsing():
    assert papers.arxiv_id("arXiv:2401.01234v2") == "2401.01234v2"
    assert papers.arxiv_id("https://arxiv.org/pdf/2401.01234.pdf") == "2401.01234"
    assert papers.arxiv_id("https://arxiv.org/abs/math/0601001") == "math/0601001"
    assert papers.detect_kind("https://github.com/BlueberryMathematics/divisor-wave") == "github"
    assert papers.detect_kind("https://oeis.org/A000292") == "oeis"
    assert papers.detect_kind("https://dspace.mit.edu/handle/1721.1/1") == "url"


def test_arxiv_add_fetches_pdf_and_source(tmp_path, remote, net):
    lib = lib_for(tmp_path, "mac", remote)
    rec = lib.add_link("2401.01234")
    assert rec["title"] == "Zeros of Sine Products" and rec["authors"] == ["Ada Lovelace", "B. Riemann"]
    assert rec["year"] == 2024 and not rec["mine"] and "fetch_error" not in rec
    assert {f["kind"] for f in rec["files"]} == {"pdf", "tex"}
    tex_name = next(f["name"] for f in rec["files"] if f["kind"] == "tex")
    tex, _ = lib.file_path(rec["id"], tex_name)
    assert "\\prod_{k=2}" in tex.read_text()  # \input inlined
    assert not (tmp_path / "mac" / "papers" / "cache" / "evil.tex").exists()
    # cached, not in git
    assert not (lib.repo.path / "papers" / "files" / rec["id"]).exists()
    assert (
        subprocess.run(
            ["git", "-C", str(remote), "show", f"main:papers/{rec['id']}.json"], capture_output=True
        ).returncode
        == 0
    )

    cands = lib.formulas(rec["id"])
    assert len(cands) == 2
    assert cands[0]["parses"] and cands[0]["function"] and cands[0]["lhs"] == "f(z)"
    assert not cands[1]["parses"]


def test_refetches_missing_cache(tmp_path, remote, net):
    mac = lib_for(tmp_path, "mac", remote)
    rec = mac.add_link("https://arxiv.org/abs/2401.01234")
    other = lib_for(tmp_path, "tester", remote, writer=True)
    other.repo.pull()
    pdf, kind = other.file_path(rec["id"], f"{rec['files'][0]['name']}")
    assert kind == "pdf" and pdf.read_bytes() == PDF


def test_offline_degrades(tmp_path, remote, monkeypatch):
    def offline(url, timeout=30, accept="*/*"):
        raise FetchError("Couldn't reach export.arxiv.org (offline?)")

    monkeypatch.setattr(papers, "_fetch", offline)
    lib = lib_for(tmp_path, "mac", remote)
    rec = lib.add_link("2401.01234")
    assert "offline" in rec["fetch_error"] and rec["files"] == []
    rec = lib.add_link("https://example.org/paper.pdf")
    assert rec["kind"] == "url" and "link only" in rec["fetch_error"]


def test_url_with_citation_pdf(tmp_path, remote, net):
    rec = lib_for(tmp_path, "mac", remote).add_link("https://dspace.mit.edu/handle/1721.1/1")
    assert rec["title"] == "An MIT Thesis" and rec["year"] == 2019
    assert rec["files"] == [{"name": "thesis.pdf", "kind": "pdf"}]


def test_oeis_and_github(tmp_path, remote, net, monkeypatch):
    lib = lib_for(tmp_path, "mac", remote)
    rec = lib.add_link("https://oeis.org/A000292")
    assert rec["kind"] == "oeis" and rec["mine"] and rec["title"] == "A000292: Tetrahedral numbers"

    tree = {
        "tree": [
            {"path": "paper/main.tex", "type": "blob", "size": 10},
            {"path": "paper/main.pdf", "type": "blob", "size": 20},
            {"path": "paper/figures/plot.pdf", "type": "blob", "size": 5},
            {"path": "README.md", "type": "blob", "size": 5},
        ]
    }

    def gh(*args):
        if args[-1] == "repos/BlueberryMathematics/divisor-wave":
            return json.dumps({"default_branch": "master", "description": "Divisor waves"}).encode()
        if "git/trees" in args[-1]:
            return json.dumps(tree).encode()
        if "contents/paper/main.tex" in args[-1]:
            return OWN_TEX.encode()
        raise AssertionError(args)

    monkeypatch.setattr(papers, "_gh", gh)
    rec = lib.add_link("https://github.com/BlueberryMathematics/divisor-wave")
    assert rec["mine"] and [f["name"] for f in rec["files"]] == ["paper/main.tex", "paper/main.pdf"]
    path, kind = lib.file_path(rec["id"], "paper/main.tex")
    assert kind == "tex" and "Divisibility" in path.read_text()


def test_upload_small_goes_to_git_big_stays_local(tmp_path, remote, monkeypatch):
    lib = lib_for(tmp_path, "mac", remote)
    rec = lib.add_upload("Some Paper.pdf", PDF, mine=False)
    assert (lib.repo.path / "papers" / "files" / rec["id"] / "some-paper.pdf").read_bytes() == PDF
    monkeypatch.setattr(papers, "GIT_LIMIT", 4)
    big = lib.add_upload("Big.pdf", PDF + b"x", mine=True)
    assert big["files"][0]["local_only"] and "20 MB" in big["local_note"]
    assert lib.file_path(big["id"], "big.pdf")[0].read_bytes() == PDF + b"x"
    with pytest.raises(papers.PaperError):
        lib.add_upload("notes.txt", b"hi")


def own_repo(tmp_path) -> Path:
    root = tmp_path / "divisor-wave-papers"
    d = root / "papers" / "02-divisibility-sieves"
    d.mkdir(parents=True)
    (d / "paper.tex").write_text(OWN_TEX)
    (d / "paper.pdf").write_bytes(PDF)
    return root


def test_scan_own_and_extract_queues_mine(tmp_path, remote, monkeypatch):
    monkeypatch.setenv("DIVISOR_PAPERS_REPO", str(own_repo(tmp_path)))
    mac = lib_for(tmp_path, "mac", remote)
    res = mac.scan_own()
    assert res["updated"] == ["own-02-divisibility-sieves"] and res["sync_error"] is None
    rec = mac.get("own-02-divisibility-sieves")
    assert rec["mine"] and rec["kind"] == "own" and rec["title"] == "Divisibility Sieves a subtitle"
    assert rec["authors"] == ["Leo J. Borcherding"]
    assert mac.scan_own()["updated"] == []  # unchanged: nothing rewritten

    out = mac.extract(rec["id"], [0])
    assert out["batch"]["state"] == "queued" and out["batch"]["n"] == 1
    assert mac.get(rec["id"])["extracted_batch"] == out["batch"]["id"]
    assert mac.batches(rec["id"])[0]["origin"] == "mine"

    # the writer ingests it into the shared db with origin mine, ref = the paper
    tester = lib_for(tmp_path, "tester", remote, writer=True)
    tester.repo.pull()
    store.import_sql(tester.repo.path / "lab.sql", tester.cfg.main_db)
    assert imports.ingest(tester.cfg, tester.repo, tester.cfg.main_db) == 1
    import sqlite3

    con = sqlite3.connect(tester.cfg.main_db)
    row = con.execute("SELECT origin, ref FROM formula_origins").fetchone()
    assert row == ("mine", rec["id"])
    assert tester.batches(rec["id"])[0]["state"] == "done"

    # one writer per record: tester can't delete what the Mac added
    with pytest.raises(papers.PaperError) as ex:
        tester.delete(rec["id"])
    assert ex.value.code == 409


def test_someone_elses_paper_extracts_as_paper(tmp_path, remote, net):
    lib = lib_for(tmp_path, "mac", remote)
    rec = lib.add_link("2401.01234")
    out = lib.extract(rec["id"], [0, 1, 0, 99])
    assert out["skipped"] == [1]
    assert out["batch"]["n"] == 1 and out["batch"]["origin"] == "paper" and out["batch"]["ref"] == rec["id"]


@pytest.fixture
def client(tmp_path, remote, monkeypatch, net):
    monkeypatch.setenv("DIVISOR_LAB_REMOTE", str(remote))
    monkeypatch.setenv("DIVISOR_MACHINE", "mac")
    monkeypatch.setenv("DIVISOR_PAPERS_REPO", str(own_repo(tmp_path)))
    app = FastAPI()
    app.include_router(papers_router(Settings(token="t", data_dir=tmp_path / "data")), prefix="/api")
    with TestClient(app) as c:
        yield c


def test_api_flow(client):
    up = client.post(
        "/api/papers/upload",
        files={"file": ("Draft.pdf", PDF, "application/pdf")},
        data={"mine": "true", "tags": "draft, sieve"},
    )
    assert up.status_code == 201, up.text
    pid = up.json()["id"]
    assert up.json()["tags"] == ["draft", "sieve"]
    res = client.get(f"/api/papers/{pid}/file/draft.pdf")
    assert res.headers["content-type"] == "application/pdf" and res.content == PDF

    assert client.post("/api/papers/scan-own").json()["updated"] == ["own-02-divisibility-sieves"]
    assert client.get("/api/papers/own-02-divisibility-sieves/file/paper.tex").text.startswith(
        "\\documentclass"
    )
    f = client.get("/api/papers/own-02-divisibility-sieves/formulas").json()
    assert f["total"] == 1 and f["parsed"] == 1

    add = client.post("/api/papers", json={"link": "arXiv:2401.01234"})
    assert add.status_code == 201 and add.json()["kind"] == "arxiv"

    mine = client.get("/api/papers", params={"mine": True}).json()["papers"]
    assert {p["id"] for p in mine} == {pid, "own-02-divisibility-sieves"}
    assert [p["id"] for p in client.get("/api/papers", params={"q": "sine products"}).json()["papers"]] == [
        "arxiv-2401-01234"
    ]

    got = client.get("/api/papers/own-02-divisibility-sieves").json()
    assert got["editable"] and got["batches"] == []
    assert client.get("/api/papers/nope").status_code == 404
    assert client.delete(f"/api/papers/{pid}").status_code == 204
    assert client.get(f"/api/papers/{pid}").status_code == 404
