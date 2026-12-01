from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field

from .transpiler import LANGS, TranspileError, lean_check, transpile


class TranspileRequest(BaseModel):
    src: str = Field(min_length=1, max_length=20000)
    from_lang: str
    to_lang: str
    check: bool = True


def transpile_router() -> APIRouter:
    api = APIRouter(prefix="/transpile", tags=["transpile"])

    @api.get("/languages")
    def languages() -> list[dict]:
        return [{"id": k, "label": v.label, "reads": v.parse is not None} for k, v in LANGS.items()]

    @api.post("")
    def run(req: TranspileRequest) -> dict:
        try:
            return transpile(req.src, req.from_lang, req.to_lang, req.check)
        except TranspileError as exc:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc

    class LeanCheck(BaseModel):
        src: str = Field(min_length=1, max_length=20000)

    @api.get("/lean")
    def lean_status() -> dict:
        return lean_check.available()

    @api.post("/lean")
    def lean_run(req: LeanCheck) -> dict:
        return lean_check.check(req.src)

    return api
