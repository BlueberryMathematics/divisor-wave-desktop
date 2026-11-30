"""HTTP routes for the papers library (see papers.py)."""

from typing import Literal

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse, PlainTextResponse
from pydantic import BaseModel

from .lab.config import load
from .lab.repo import LabRepo
from .papers import KINDS, PaperError, Papers
from .settings import Settings


class AddLink(BaseModel):
    link: str
    kind: Literal["arxiv", "url", "github", "oeis"] | None = None
    title: str = ""
    mine: bool | None = None
    tags: list[str] = []
    notes: str = ""


class Patch(BaseModel):
    title: str | None = None
    authors: list[str] | None = None
    year: int | None = None
    tags: list[str] | None = None
    notes: str | None = None
    mine: bool | None = None


class Extract(BaseModel):
    indices: list[int]
    file: str = ""


class OwnRepo(BaseModel):
    own_repo: str


def papers_router(settings: Settings) -> APIRouter:
    cfg = load(settings.data_dir)
    repo = LabRepo(cfg)
    lib = Papers(cfg, repo)
    r = APIRouter(prefix="/papers")

    def call(fn, *args, **kw):
        try:
            return fn(*args, **kw)
        except PaperError as ex:
            raise HTTPException(ex.code, str(ex)) from ex

    @r.get("")
    def list_papers(mine: bool | None = None, q: str = "", sync: bool = False) -> dict:
        if sync or repo.last_pull is None:
            repo.pull()
        return {
            "papers": lib.all(mine=mine, q=q),
            "kinds": list(KINDS),
            "machine": cfg.machine,
            "repo_error": repo.error,
        }

    @r.get("/config")
    def get_config() -> dict:
        return lib.config()

    @r.put("/config")
    def put_config(body: OwnRepo) -> dict:
        return lib.set_own_repo(body.own_repo)

    @r.post("", status_code=status.HTTP_201_CREATED)
    def add(body: AddLink) -> dict:
        return call(lib.add_link, body.link, body.kind, body.title, body.mine, body.tags, body.notes)

    @r.post("/upload", status_code=status.HTTP_201_CREATED)
    async def upload(
        file: UploadFile = File(...),  # noqa: B008
        title: str = Form(""),
        mine: bool = Form(False),
        tags: str = Form(""),
    ) -> dict:
        data = await file.read()
        tag_list = [t.strip() for t in tags.split(",") if t.strip()]
        return call(lib.add_upload, file.filename or "", data, title, mine, tag_list)

    @r.post("/scan-own")
    def scan_own() -> dict:
        return call(lib.scan_own)

    @r.get("/{pid}")
    def get_paper(pid: str) -> dict:
        rec = call(lib._need, pid)
        return {**rec, "batches": lib.batches(pid), "editable": rec.get("machine") == cfg.machine}

    @r.patch("/{pid}")
    def patch_paper(pid: str, body: Patch) -> dict:
        return call(lib.update, pid, body.model_dump(exclude_none=True))

    @r.post("/{pid}/refresh")
    def refresh(pid: str) -> dict:
        return call(lib.refresh, pid)

    @r.delete("/{pid}", status_code=status.HTTP_204_NO_CONTENT)
    def delete(pid: str) -> None:
        call(lib.delete, pid)

    @r.get("/{pid}/file/{name:path}")
    def get_file(pid: str, name: str):
        path, kind = call(lib.file_path, pid, name)
        if kind == "pdf":
            return FileResponse(path, media_type="application/pdf")
        return PlainTextResponse(path.read_text(encoding="utf-8", errors="replace"))

    @r.get("/{pid}/formulas")
    def formulas(pid: str, file: str = "") -> dict:
        cands = call(lib.formulas, pid, file)
        return {"formulas": cands, "parsed": sum(c["parses"] for c in cands), "total": len(cands)}

    @r.post("/{pid}/extract")
    def extract(pid: str, body: Extract) -> dict:
        return call(lib.extract, pid, body.indices, body.file)

    return r
