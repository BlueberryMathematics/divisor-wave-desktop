"""OEIS from this machine: live lookup and search on oeis.org (through oeis_crawl), and what is queued.

Entries are never written here; they go through imports.queue and the writer adds them to the lab."""

import json
import urllib.error

import oeis_crawl

from .repo import LabRepo

NET_ERRORS = (urllib.error.URLError, OSError, TimeoutError, json.JSONDecodeError)


class OeisUnreachable(RuntimeError):
    pass


def norm(anum: str) -> str:
    return oeis_crawl.anum(anum)


def _records(page) -> list[dict]:
    # fmt=json returns a list now; older responses wrapped it in {"results": [...]}
    if isinstance(page, dict):
        return page.get("results") or []
    return page or []


def _lines(v) -> list[str]:
    return [v] if isinstance(v, str) else list(v or [])


def is_mine(raw: dict, authors: list[str]) -> bool:
    text = " ".join([raw.get("author") or "", raw.get("name") or "", *_lines(raw.get("comment"))]).lower()
    return any(a.strip() and a.strip().lower() in text for a in authors)


def item(raw: dict, authors: list[str]) -> dict:
    """An oeis_entries row (imports' oeis item) from an OEIS JSON record. No latex: OEIS formulas
    are plain-text math the lab can't parse."""
    return {
        "anum": f"A{int(raw['number']):06d}",
        "name": raw.get("name") or "",
        "data": raw.get("data") or "",
        "formula": "\n".join(_lines(raw.get("formula"))),
        "keywords": raw.get("keyword") or "",
        "author": raw.get("author") or "",
        "mine": is_mine(raw, authors),
    }


def _search(q: str, start: int = 0) -> list[dict]:
    try:
        return _records(oeis_crawl.search(q, start))
    except NET_ERRORS as ex:
        raise OeisUnreachable(f"oeis.org: {ex}") from ex


def fetch(anum: str, authors: list[str]) -> dict | None:
    hits = _search(f"id:{norm(anum)}")
    return item(hits[0], authors) if hits else None


def search(q: str, authors: list[str], start: int = 0) -> list[dict]:
    return [
        item(r, authors) | {"first_terms": oeis_crawl.terms(r.get("data"))[:12]}
        for r in _search(q, start)
        if r.get("number") is not None
    ]


def queued(repo: LabRepo) -> dict[str, dict]:
    """A-number -> its item in a batch the writer hasn't ingested yet (latest batch wins)."""
    from . import imports

    out = {}
    for b in imports.pending(repo):
        if b["kind"] != "oeis":
            continue
        batch = repo.read_json(f"imports/{b['machine']}/{b['id']}.json") or {}
        for it in batch.get("items", []):
            if it.get("anum"):
                out[it["anum"].upper()] = it | {"batch": b["id"], "queued": b["created"]}
    return out
