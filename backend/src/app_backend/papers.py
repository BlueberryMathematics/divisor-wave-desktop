"""The papers library: Leo's own papers and everything else he reads, with formulas pulled from the TeX.

In the lab repo (one writer per file, the machine that added the paper):
  papers/<id>.json              the record
  papers/files/<id>/<name>      an uploaded file up to 20 MB
On this machine only (<data dir>/papers):
  files/<id>/<name>             an upload too big for git
  cache/<id>/<name>             arXiv PDF and source, downloaded PDFs, GitHub files; re-fetched when missing
  config.json                   {"own_repo": path to the divisor-wave-papers clone}

Formulas extracted from a paper never touch the formula db here: they're queued as an import with
origin "mine" (Leo's papers) or "paper" (anyone else's), ref = paper id, and the writer ingests them.
"""

import contextlib
import gzip
import hashlib
import io
import json
import os
import re
import subprocess
import tarfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

import formula_db

from .lab import imports
from .lab.config import LabConfig
from .lab.repo import LabRepo
from .lab.store import _LOCK as FORMULA_DB_LOCK

KINDS = ("pdf", "arxiv", "url", "own", "github", "oeis")
GIT_LIMIT = 20 * 1024 * 1024
MINE_OWNERS = {"blueberrymathematics", "leoborcherding"}
DEFAULT_OWN_REPO = Path.home() / "git_dev" / "divisor-wave-work" / "divisor-wave-papers"
SKIP_DIRS = {"figures", "figs", "fig", "images", "img", "plots", "legacy-figures"}
UA = "divisor-wave-desktop/0.1 (papers library)"
MAX_CANDIDATES = 500
# figures and tables that sit inside a display environment
NOT_MATH = re.compile(r"\\(includegraphics|hline|toprule|midrule|caption)\b")


class PaperError(RuntimeError):
    def __init__(self, message: str, code: int = 400) -> None:
        super().__init__(message)
        self.code = code


class FetchError(PaperError):
    def __init__(self, message: str) -> None:
        super().__init__(message, 502)


def _fetch(url: str, timeout: float = 30, accept: str = "*/*") -> tuple[bytes, str]:
    """GET a URL; returns (body, content type). Network errors become a FetchError with a plain reason."""
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": accept})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:  # noqa: S310 - Leo's own links
            return res.read(), res.headers.get("Content-Type", "")
    except urllib.error.HTTPError as ex:
        raise FetchError(f"{urllib.parse.urlsplit(url).netloc} answered HTTP {ex.code}") from ex
    except (urllib.error.URLError, TimeoutError, OSError) as ex:
        reason = getattr(ex, "reason", ex)
        raise FetchError(f"Couldn't reach {urllib.parse.urlsplit(url).netloc} (offline?): {reason}") from ex


def _gh(*args: str) -> bytes:
    try:
        p = subprocess.run(["gh", *args], capture_output=True, stdin=subprocess.DEVNULL, timeout=120)
    except FileNotFoundError as ex:
        raise FetchError("The GitHub CLI (gh) isn't installed") from ex
    except subprocess.TimeoutExpired as ex:
        raise FetchError("gh timed out (offline?)") from ex
    if p.returncode:
        raise FetchError(f"gh {' '.join(args[:2])}: {p.stderr.decode(errors='replace').strip()[-300:]}")
    return p.stdout


def _now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S")


def _slug(s: str, n: int = 48) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:n].strip("-") or "paper"


def _file_kind(name: str) -> str | None:
    ext = name.lower().rsplit(".", 1)[-1]
    return {"pdf": "pdf", "tex": "tex"}.get(ext)


def _safe_name(name: str) -> str:
    parts = [p for p in name.replace("\\", "/").split("/") if p not in ("", ".", "..")]
    if not parts:
        raise PaperError("Bad file name")
    return "/".join(parts)


# ---------------------------------------------------------------------------- parsing links

ARXIV_NEW = r"\d{4}\.\d{4,5}(?:v\d+)?"
ARXIV_OLD = r"[a-z][a-z\-]*(?:\.[A-Z]{2})?/\d{7}(?:v\d+)?"
ARXIV_RE = re.compile(rf"^(?:arxiv:)?({ARXIV_NEW}|{ARXIV_OLD})$", re.I)
ARXIV_URL_RE = re.compile(rf"arxiv\.org/(?:abs|pdf|e-print|html)/({ARXIV_NEW}|{ARXIV_OLD})", re.I)
OEIS_RE = re.compile(r"(?:oeis\.org/)?\b(A\d{6})\b", re.I)
GITHUB_RE = re.compile(r"github\.com/([\w.-]+)/([\w.-]+?)(?:\.git)?(?:/(?:tree|blob)/([^/]+)(?:/(.*))?)?/?$")


def arxiv_id(text: str) -> str | None:
    text = text.strip()
    if m := ARXIV_RE.match(text):
        return m.group(1)
    if m := ARXIV_URL_RE.search(text):
        return re.sub(r"\.pdf$", "", m.group(1))
    return None


def detect_kind(link: str) -> str:
    link = link.strip()
    if arxiv_id(link):
        return "arxiv"
    if GITHUB_RE.search(link):
        return "github"
    if "oeis.org" in link or re.fullmatch(r"A\d{6}", link, re.I):
        return "oeis"
    return "url"


# ---------------------------------------------------------------------------- TeX helpers


def _braced(src: str, cmd: str) -> str:
    """The balanced {...} argument of the first \\cmd, or ''."""
    m = re.search(rf"\\{cmd}\s*(?:\[[^\]]*\])?\s*{{", src)
    if not m:
        return ""
    depth, i = 1, m.end()
    while i < len(src) and depth:
        depth += {"{": 1, "}": -1}.get(src[i], 0)
        i += 1
    return src[m.end() : i - 1]


def _plain(tex: str) -> str:
    s = re.sub(r"\\\\(\[[^\]]*\])?", " ", tex)
    s = re.sub(r"\\(?:small|large|Large|normalsize|footnotesize|textbf|emph|textit)\b", "", s)
    s = s.replace("$", "").replace("{", "").replace("}", "").replace("~", " ")
    return re.sub(r"\s+", " ", s).strip()


def tex_meta(src: str) -> dict:
    names = re.sub(
        r"\\\\.*?(?=\\and\b|$)", "", _braced(src, "author"), flags=re.S
    )  # drop \\ affiliation lines
    authors = [_plain(a) for a in re.split(r"\\and\b|,", names) if _plain(a)]
    return {"title": _plain(_braced(src, "title")), "authors": authors}


def inline_inputs(main: Path, root: Path, depth: int = 0) -> str:
    text = main.read_text(encoding="utf-8", errors="replace")
    if depth > 3:
        return text

    def sub(m: re.Match) -> str:
        name = m.group(2).strip()
        for cand in (root / name, root / f"{name}.tex"):
            with contextlib.suppress(OSError, ValueError):
                if cand.resolve().is_relative_to(root.resolve()) and cand.is_file():
                    return inline_inputs(cand, root, depth + 1)
        return m.group(0)

    return re.sub(r"\\(input|include)\{([^}]+)\}", sub, text)


def unpack_eprint(data: bytes, dest: Path, stem: str) -> str | None:
    """arXiv e-print: gzip'd tar, gzip'd single .tex, or a PDF. Writes <stem>.tex (inputs inlined)."""
    if data[:2] == b"\x1f\x8b":
        with contextlib.suppress(OSError, EOFError):
            data = gzip.decompress(data)
    if data[:4] == b"%PDF":
        return None
    src = dest / "src"
    src.mkdir(parents=True, exist_ok=True)
    try:
        with tarfile.open(fileobj=io.BytesIO(data)) as tar:
            for m in tar.getmembers():
                if not m.isfile() or m.size > 50 * 1024 * 1024:
                    continue
                rel = _safe_name(m.name)
                out = src / rel
                out.parent.mkdir(parents=True, exist_ok=True)
                if f := tar.extractfile(m):
                    out.write_bytes(f.read())
    except tarfile.TarError:
        (src / "main.tex").write_bytes(data)
    texs = [p for p in src.rglob("*.tex") if p.is_file()]
    docs = [p for p in texs if "\\documentclass" in p.read_text(encoding="utf-8", errors="replace")]
    if not (docs or texs):
        return None
    main = max(docs or texs, key=lambda p: p.stat().st_size)
    name = f"{stem}.tex"
    (dest / name).write_text(inline_inputs(main, main.parent), encoding="utf-8")
    return name


def html_meta(html: str, base: str) -> dict:
    def meta(name: str) -> list[str]:
        pat = rf'<meta[^>]+name=["\']{name}["\'][^>]+content=["\']([^"\']*)["\']'
        alt = rf'<meta[^>]+content=["\']([^"\']*)["\'][^>]+name=["\']{name}["\']'
        return re.findall(pat, html, re.I) + re.findall(alt, html, re.I)

    title = (meta("citation_title") or [""])[0]
    if not title and (m := re.search(r"<title[^>]*>(.*?)</title>", html, re.I | re.S)):
        title = re.sub(r"\s+", " ", m.group(1)).strip()
    pdf = (meta("citation_pdf_url") or [""])[0]
    date = (meta("citation_publication_date") or meta("citation_date") or [""])[0]
    return {
        "title": title,
        "authors": meta("citation_author"),
        "year": int(y.group()) if (y := re.search(r"\b(1[89]|20)\d\d\b", date)) else None,
        "pdf_url": urllib.parse.urljoin(base, pdf) if pdf else "",
    }


# ---------------------------------------------------------------------------- formula candidates


def _clean_rhs(rhs: str) -> str:
    rhs = re.sub(r"\\q?quad\b.*$", "", rhs, flags=re.S)  # what follows a \qquad is commentary
    rhs = re.sub(r"\\(,|!|;|:)", " ", rhs).replace("\\times", "\\cdot ")
    return rhs.strip().rstrip(",.;").strip()


def candidates(src: str) -> list[dict]:
    """Display formulas in a TeX source, each marked with whether the lab's LaTeX dialect parses it."""
    mathlab = formula_db.mathlab
    out = []
    with FORMULA_DB_LOCK:
        raws = [r for r in formula_db._tex_formulas(src) if not NOT_MATH.search(r)][:MAX_CANDIDATES]
        for i, raw in enumerate(raws):
            parts = formula_db._top_level_split(raw)
            lhs, rhs = (parts[0], parts[1]) if len(parts) > 1 else ("", parts[0])
            rhs = _clean_rhs(rhs)
            parses, function, error = False, False, ""
            try:
                expr = mathlab.latex_to_sympy(rhs)
                parses = True
                names = {str(s) for s in expr.free_symbols}
                function = bool(names & {"z", "x", "s"})
            except Exception as ex:  # noqa: BLE001 - any parser failure just means "not in the dialect"
                error = f"{type(ex).__name__}: {ex}"[:160]
            out.append(
                {
                    "index": i,
                    "raw": raw,
                    "lhs": lhs.strip(),
                    "latex": rhs,
                    "parses": parses,
                    "function": function,
                    "error": error,
                }
            )
    return out


# ---------------------------------------------------------------------------- the library


class Papers:
    def __init__(self, cfg: LabConfig, repo: LabRepo) -> None:
        self.cfg, self.repo = cfg, repo
        self.home = cfg.data_dir / "papers"
        self._cand: dict[tuple, list[dict]] = {}
        self._lock = threading.Lock()

    # config
    def own_repo(self) -> Path:
        if env := os.environ.get("DIVISOR_PAPERS_REPO"):
            return Path(env).expanduser()
        p = self.home / "config.json"
        with contextlib.suppress(OSError, json.JSONDecodeError):
            if own := json.loads(p.read_text()).get("own_repo"):
                return Path(own).expanduser()
        return DEFAULT_OWN_REPO

    def set_own_repo(self, path: str) -> dict:
        self.home.mkdir(parents=True, exist_ok=True)
        (self.home / "config.json").write_text(json.dumps({"own_repo": path}, indent=2))
        return self.config()

    def config(self) -> dict:
        own = self.own_repo()
        return {
            "own_repo": str(own),
            "own_repo_found": (own / "papers").is_dir(),
            "machine": self.cfg.machine,
        }

    # records
    def _rel(self, pid: str) -> str:
        return f"papers/{pid}.json"

    def get(self, pid: str) -> dict | None:
        if not re.fullmatch(r"[a-z0-9][a-z0-9._-]*", pid):
            return None
        return self.repo.read_json(self._rel(pid))

    def all(self, mine: bool | None = None, q: str = "") -> list[dict]:
        out = []
        for p in self.repo.glob("papers/*.json"):
            rec = self.repo.read_json(f"papers/{p.name}")
            if not rec or (mine is not None and bool(rec.get("mine")) != mine):
                continue
            if q:
                hay = (
                    " ".join(str(rec.get(k) or "") for k in ("title", "notes", "url", "arxiv_id", "id"))
                    + " ".join(rec.get("authors") or [])
                    + " ".join(rec.get("tags") or [])
                )
                if not all(w in hay.lower() for w in q.lower().split()):
                    continue
            out.append(rec)
        return sorted(out, key=lambda r: r.get("added") or "", reverse=True)

    def _save(self, rec: dict, extra: list[str] | None = None) -> dict:
        self.repo.write_json(self._rel(rec["id"]), rec)
        if not self.repo.push(f"paper {rec['id']}", [self._rel(rec["id"]), *(extra or [])]):
            rec = {**rec, "sync_error": f"saved locally, push failed: {self.repo.error}"}
        return rec

    def _new(self, pid: str, kind: str, **fields) -> dict:
        if (old := self.get(pid)) and old.get("machine") != self.cfg.machine:
            raise PaperError(f"{pid} was added on {old.get('machine')}; change it there", 409)
        rec = {
            "id": pid,
            "title": "",
            "authors": [],
            "year": None,
            "kind": kind,
            "mine": False,
            "url": "",
            "arxiv_id": "",
            "files": [],
            "tags": [],
            "notes": "",
            "added": (old or {}).get("added") or _now(),
            "machine": self.cfg.machine,
            "extracted_batch": (old or {}).get("extracted_batch"),
        }
        rec.update({k: v for k, v in fields.items() if v is not None})
        return rec

    def _cache(self, pid: str) -> Path:
        d = self.home / "cache" / pid
        d.mkdir(parents=True, exist_ok=True)
        return d

    # adding
    def add_link(
        self,
        link: str,
        kind: str | None = None,
        title: str = "",
        mine: bool | None = None,
        tags: list[str] | None = None,
        notes: str = "",
    ) -> dict:
        link = link.strip()
        if not link:
            raise PaperError("Paste a link, an arXiv id or an A-number")
        kind = kind or detect_kind(link)
        add = {
            "arxiv": self._add_arxiv,
            "github": self._add_github,
            "oeis": self._add_oeis,
            "url": self._add_url,
        }
        if kind not in add:
            raise PaperError(f"Can't add a {kind!r} paper from a link")
        rec = add[kind](link, mine)
        if title:
            rec["title"] = title
        rec["tags"] = sorted({*(rec.get("tags") or []), *(tags or [])})
        if notes:
            rec["notes"] = notes
        return self._save(rec)

    def _add_arxiv(self, link: str, mine: bool | None) -> dict:
        aid = arxiv_id(link)
        if not aid:
            raise PaperError(f"Not an arXiv id: {link}")
        pid = "arxiv-" + _slug(aid.replace("/", "-"), 40)
        rec = self._new(pid, "arxiv", arxiv_id=aid, url=f"https://arxiv.org/abs/{aid}", title=f"arXiv:{aid}")
        rec["mine"] = bool(mine)
        try:
            body, _ = _fetch(f"https://export.arxiv.org/api/query?id_list={urllib.parse.quote(aid)}")
            rec.update(parse_arxiv_atom(body))
        except (FetchError, ET.ParseError, PaperError) as ex:
            rec["fetch_error"] = str(ex)
            return rec
        return self._fetch_arxiv_files(rec)

    def _fetch_arxiv_files(self, rec: dict) -> dict:
        aid, d = rec["arxiv_id"], self._cache(rec["id"])
        stem = _slug(aid.replace("/", "-"), 40)
        files, errors = [], []
        try:
            pdf, _ = _fetch(f"https://arxiv.org/pdf/{aid}", timeout=90)
            if pdf[:4] == b"%PDF":
                (d / f"{stem}.pdf").write_bytes(pdf)
                files.append({"name": f"{stem}.pdf", "kind": "pdf"})
        except FetchError as ex:
            errors.append(f"PDF: {ex}")
        try:
            src, _ = _fetch(f"https://arxiv.org/e-print/{aid}", timeout=90)
            if name := unpack_eprint(src, d, stem):
                files.append({"name": name, "kind": "tex"})
        except FetchError as ex:
            errors.append(f"source: {ex}")
        rec["files"] = files or rec.get("files") or []
        rec.pop("fetch_error", None)
        if errors:
            rec["fetch_error"] = "; ".join(errors)
        return rec

    def _add_url(self, link: str, mine: bool | None) -> dict:
        parts = urllib.parse.urlsplit(link if "://" in link else f"https://{link}")
        if parts.scheme not in ("http", "https") or not parts.netloc:
            raise PaperError(f"Not a web link: {link}")
        url = urllib.parse.urlunsplit(parts)
        pid = "url-" + _slug(parts.netloc.removeprefix("www.").split(".")[0], 16) + "-"
        pid += hashlib.sha1(url.encode()).hexdigest()[:8]
        rec = self._new(pid, "url", url=url, title=Path(parts.path).name or parts.netloc)
        rec["mine"] = bool(mine)
        try:
            body, ctype = _fetch(url, timeout=60)
        except FetchError as ex:
            rec["fetch_error"] = f"{ex}. Saved the link only."
            return rec
        if body[:4] != b"%PDF" and "pdf" not in ctype:
            meta = html_meta(body[:500_000].decode("utf-8", errors="replace"), url)
            rec.update({k: meta[k] for k in ("title", "authors", "year") if meta[k]})
            if not meta["pdf_url"]:
                return rec
            try:
                body, _ = _fetch(meta["pdf_url"], timeout=90)
            except FetchError as ex:
                rec["fetch_error"] = f"PDF link on the page: {ex}"
                return rec
            if body[:4] != b"%PDF":
                return rec
            rec["pdf_url"] = meta["pdf_url"]
        name = _slug(Path(urllib.parse.urlsplit(rec.get("pdf_url") or url).path).stem or "paper") + ".pdf"
        (self._cache(pid) / name).write_bytes(body)
        rec["files"] = [{"name": name, "kind": "pdf"}]
        return rec

    def _add_github(self, link: str, mine: bool | None) -> dict:
        m = GITHUB_RE.search(link)
        if not m:
            raise PaperError(f"Not a GitHub repo link: {link}")
        owner, name, ref, sub = m.groups()
        pid = "gh-" + _slug(f"{owner}-{name}", 60)
        rec = self._new(pid, "github", url=f"https://github.com/{owner}/{name}", title=name.replace("-", " "))
        rec["mine"] = owner.lower() in MINE_OWNERS if mine is None else mine
        rec["github"] = {"repo": f"{owner}/{name}", "ref": ref or "", "path": sub or ""}
        try:
            info = json.loads(_gh("api", f"repos/{owner}/{name}"))
            ref = ref or info.get("default_branch") or "main"
            rec["github"]["ref"] = ref
            if info.get("description"):
                rec["notes"] = info["description"]
            tree = json.loads(_gh("api", f"repos/{owner}/{name}/git/trees/{ref}?recursive=1"))
        except (FetchError, json.JSONDecodeError) as ex:
            rec["fetch_error"] = str(ex)
            return rec
        files = []
        for t in tree.get("tree", []):
            path = t.get("path", "")
            if t.get("type") != "blob" or not _file_kind(path) or (sub and not path.startswith(sub)):
                continue
            if set(path.lower().split("/")[:-1]) & SKIP_DIRS:
                continue
            files.append({"name": path, "kind": _file_kind(path), "size": t.get("size")})
        rec["files"] = files[:60]
        if not files:
            rec["fetch_error"] = "No .tex or .pdf files outside figure folders"
        return rec

    def _add_oeis(self, link: str, mine: bool | None) -> dict:
        m = OEIS_RE.search(link)
        if not m:  # a profile or wiki page
            url = link if "://" in link else f"https://{link}"
            who = urllib.parse.unquote(url.rstrip("/").rsplit("/", 1)[-1]).replace("User:", "")
            rec = self._new("oeis-" + _slug(who, 40), "oeis", url=url, title=f"OEIS: {who.replace('_', ' ')}")
            rec["mine"] = True if mine is None else mine
            return rec
        anum = m.group(1).upper()
        rec = self._new(f"oeis-{anum.lower()}", "oeis", url=f"https://oeis.org/{anum}", title=anum)
        rec["mine"] = True if mine is None else mine
        rec["anum"] = anum
        try:
            body, _ = _fetch(f"https://oeis.org/search?q=id:{anum}&fmt=json")
            data = json.loads(body)
            hits = data if isinstance(data, list) else data.get("results") or []
            if hits:
                h = hits[0]
                rec["title"] = f"{anum}: {h.get('name', '')}".strip(": ")
                if h.get("author"):
                    rec["authors"] = [re.sub(r"_", "", h["author"]).strip()]
                if y := re.search(r"\b(19|20)\d\d\b", h.get("created", "")):
                    rec["year"] = int(y.group())
        except (FetchError, json.JSONDecodeError) as ex:
            rec["fetch_error"] = str(ex)
        return rec

    def add_upload(
        self, filename: str, data: bytes, title: str = "", mine: bool = False, tags: list[str] | None = None
    ) -> dict:
        kind = _file_kind(filename or "")
        if not kind:
            raise PaperError("Drop a .pdf or a .tex file")
        if kind == "pdf" and data[:4] != b"%PDF":
            raise PaperError(f"{filename} isn't a PDF")
        stem = Path(filename).stem
        pid = f"{'mine' if mine else 'pdf'}-{_slug(stem, 40)}-{hashlib.sha1(data).hexdigest()[:6]}"
        name = _slug(stem, 60) + f".{kind}"
        rec = self._new(pid, "own" if mine and kind == "tex" else "pdf", mine=mine, tags=tags or [])
        rec["title"] = title or stem.replace("_", " ").replace("-", " ")
        if kind == "tex":
            meta = tex_meta(data.decode("utf-8", errors="replace"))
            rec["title"] = title or meta["title"] or rec["title"]
            rec["authors"] = meta["authors"]
        extra = []
        if len(data) <= GIT_LIMIT:
            rel = f"papers/files/{pid}/{name}"
            out = self.repo.path / rel
            self.repo.ensure()
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_bytes(data)
            extra.append(rel)
            rec["files"] = [{"name": name, "kind": kind}]
        else:
            out = self.home / "files" / pid / name
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_bytes(data)
            rec["files"] = [{"name": name, "kind": kind, "local_only": True}]
            rec["local_note"] = f"Over 20 MB, so the file stays on {self.cfg.machine} and isn't synced"
        return self._save(rec, extra)

    def scan_own(self) -> dict:
        root = self.own_repo()
        if not (root / "papers").is_dir():
            raise PaperError(
                f"No papers/ folder in {root}. Set the path to your divisor-wave-papers clone.", 404
            )
        added, skipped = [], []
        for d in sorted(p for p in (root / "papers").iterdir() if p.is_dir()):
            tex = d / "paper.tex"
            if not tex.is_file():
                continue
            pid = "own-" + _slug(d.name, 60)
            old = self.get(pid)
            if old and old.get("machine") != self.cfg.machine:
                skipped.append({"id": pid, "why": f"added on {old.get('machine')}"})
                continue
            meta = tex_meta(tex.read_text(encoding="utf-8", errors="replace"))
            files = [{"name": "paper.pdf", "kind": "pdf"}] if (d / "paper.pdf").is_file() else []
            files.append({"name": "paper.tex", "kind": "tex"})
            rec = self._new(
                pid,
                "own",
                mine=True,
                title=meta["title"] or d.name,
                authors=meta["authors"],
                year=time.localtime(tex.stat().st_mtime).tm_year,
                files=files,
                own_dir=str(d.relative_to(root)),
                url="https://github.com/BlueberryMathematics/divisor-wave-papers",
                tags=sorted({"divisor-wave-papers", *((old or {}).get("tags") or [])}),
                notes=(old or {}).get("notes", ""),
            )
            if rec != old:
                self.repo.write_json(self._rel(pid), rec)
                added.append(pid)
        pushed = True
        if added:
            pushed = self.repo.push(f"papers: scan own ({len(added)})", [self._rel(p) for p in added])
        return {
            "root": str(root),
            "updated": added,
            "skipped": skipped,
            "sync_error": None if pushed else self.repo.error,
        }

    def refresh(self, pid: str) -> dict:
        rec = self._need(pid)
        if rec.get("machine") != self.cfg.machine:
            raise PaperError(f"{pid} was added on {rec.get('machine')}; refresh it there", 409)
        if rec["kind"] in ("arxiv", "url", "github", "oeis"):
            link = rec.get("arxiv_id") or rec.get("url")
            keep = {k: rec[k] for k in ("tags", "notes") if rec.get(k)}
            title = rec["title"] if rec.get("title_set") else ""
            return self.add_link(link, rec["kind"], title=title, mine=rec.get("mine"), **keep)
        return rec

    def update(self, pid: str, patch: dict) -> dict:
        rec = self._need(pid)
        if rec.get("machine") != self.cfg.machine:
            raise PaperError(f"{pid} was added on {rec.get('machine')}; edit it there", 409)
        for k in ("title", "authors", "year", "tags", "notes", "mine"):
            if k in patch and patch[k] is not None:
                rec[k] = patch[k]
        if patch.get("title"):
            rec["title_set"] = True
        return self._save(rec)

    def delete(self, pid: str) -> None:
        rec = self._need(pid)
        if rec.get("machine") != self.cfg.machine:
            raise PaperError(f"{pid} was added on {rec.get('machine')}; delete it there", 409)
        paths = [self._rel(pid)]
        (self.repo.path / self._rel(pid)).unlink(missing_ok=True)
        files = self.repo.path / "papers" / "files" / pid
        if files.is_dir():
            for f in sorted(files.rglob("*"), reverse=True):
                f.unlink() if f.is_file() else f.rmdir()
            files.rmdir()
            paths.append(f"papers/files/{pid}")
        for d in (self.home / "cache" / pid, self.home / "files" / pid):
            if d.is_dir():
                for f in sorted(d.rglob("*"), reverse=True):
                    f.unlink() if f.is_file() else f.rmdir()
                d.rmdir()
        self.repo.push(f"paper {pid}: remove", paths)

    def _need(self, pid: str) -> dict:
        rec = self.get(pid)
        if rec is None:
            raise PaperError("No such paper", 404)
        return rec

    # files
    def file_path(self, pid: str, name: str) -> tuple[Path, str]:
        rec = self._need(pid)
        name = _safe_name(name)
        entry = next((f for f in rec.get("files", []) if f["name"] == name), None)
        if entry is None:
            raise PaperError(f"{pid} has no file {name}", 404)
        places = [
            self.repo.path / "papers" / "files" / pid / name,
            self.home / "files" / pid / name,
            self.home / "cache" / pid / name,
        ]
        if rec.get("own_dir"):
            places.append(self.own_repo() / rec["own_dir"] / name)
        for p in places:
            if p.is_file():
                return p, entry["kind"]
        if entry.get("local_only"):
            raise PaperError(f"{name} is only on {rec.get('machine')} (over 20 MB, not synced)", 404)
        return self._refetch(rec, name), entry["kind"]

    def _refetch(self, rec: dict, name: str) -> Path:
        d = self._cache(rec["id"])
        with self._lock:
            if (d / name).is_file():
                return d / name
            if rec["kind"] == "arxiv":
                self._fetch_arxiv_files(dict(rec))
            elif rec["kind"] == "github":
                gh = rec.get("github") or {}
                q = f"?ref={urllib.parse.quote(gh['ref'])}" if gh.get("ref") else ""
                data = _gh(
                    "api",
                    "-H",
                    "Accept: application/vnd.github.raw",
                    f"repos/{gh['repo']}/contents/{name}{q}",
                )
                (d / name).parent.mkdir(parents=True, exist_ok=True)
                (d / name).write_bytes(data)
            elif rec["kind"] == "url":
                data, _ = _fetch(rec.get("pdf_url") or rec["url"], timeout=90)
                if data[:4] == b"%PDF":
                    (d / name).write_bytes(data)
            elif rec["kind"] == "own":
                raise PaperError(f"{name} isn't in {self.own_repo()}; pull divisor-wave-papers there", 404)
        if not (d / name).is_file():
            raise FetchError(f"Couldn't fetch {name} again")
        return d / name

    # formulas
    def tex_sources(self, pid: str, file: str = "") -> list[tuple[str, str]]:
        rec = self._need(pid)
        names = [
            f["name"] for f in rec.get("files", []) if f["kind"] == "tex" and (not file or f["name"] == file)
        ]
        if not names:
            raise PaperError("This paper has no TeX source", 404)
        return [(n, self.file_path(pid, n)[0].read_text(encoding="utf-8", errors="replace")) for n in names]

    def formulas(self, pid: str, file: str = "") -> list[dict]:
        out: list[dict] = []
        for name, src in self.tex_sources(pid, file):
            key = (pid, name, hashlib.sha1(src.encode()).hexdigest())
            if key not in self._cand:
                self._cand[key] = candidates(src)
            out += [{**c, "file": name} for c in self._cand[key]]
        for i, c in enumerate(out):
            c["index"] = i
        return out

    def extract(self, pid: str, indices: list[int], file: str = "") -> dict:
        rec = self._need(pid)
        cands = self.formulas(pid, file)
        picked = [cands[i] for i in dict.fromkeys(indices) if 0 <= i < len(cands)]
        # the writer's add would only fail on these
        skipped = [c["index"] for c in picked if not c["parses"]]
        picked = [c for c in picked if c["parses"]]
        if not picked:
            raise PaperError("Pick at least one formula the lab can parse")
        short = (rec.get("title") or pid)[:40]
        items = [
            {
                "latex": c["latex"],
                "name": f"{short}: {c['lhs'] or c['latex'][:40]}".replace("\\", "")[:100],
                "notes": f"{c['file']}: {c['raw']}"[:500],
            }
            for c in picked
        ]
        origin = "mine" if rec.get("mine") else "paper"
        batch = imports.queue(self.cfg, self.repo, kind="formulas", items=items, origin=origin, ref=pid)
        if rec.get("machine") == self.cfg.machine:
            rec["extracted_batch"] = batch["id"]
            self._save(rec)
        return {
            "batch": {k: batch.get(k) for k in ("id", "machine", "created", "origin", "ref", "error")}
            | {"n": len(items), "state": self.batch_state(batch["id"])},
            "writer": self.cfg.writer,
            "skipped": skipped,
        }

    def batch_state(self, batch_id: str) -> str:
        return "done" if imports.done(self.repo, batch_id) else "queued"

    def batches(self, pid: str) -> list[dict]:
        out = []
        for p in self.repo.glob("imports/*/*.json"):
            if p.parent.name == "done":
                continue
            b = self.repo.read_json(str(p.relative_to(self.repo.path))) or {}
            if b.get("ref") == pid and b.get("kind") == "formulas":
                d = imports.done(self.repo, b["id"])
                out.append(
                    {k: b.get(k) for k in ("id", "machine", "created", "origin")}
                    | {
                        "n": len(b.get("items", [])),
                        "state": "done" if d else "queued",
                        "ingested": (d or {}).get("ingested"),
                        "added": sum(
                            1 for r in (d or {}).get("results", []) if r.get("id") and not r.get("duplicate")
                        ),
                        "duplicates": sum(1 for r in (d or {}).get("results", []) if r.get("duplicate")),
                    }
                )
        return sorted(out, key=lambda b: b["created"] or "", reverse=True)


def parse_arxiv_atom(body: bytes) -> dict:
    ns = {"a": "http://www.w3.org/2005/Atom"}
    root = ET.fromstring(body)
    entry = root.find("a:entry", ns)
    title = entry.findtext("a:title", "", ns) if entry is not None else ""
    if entry is None or not title or title.strip() == "Error" or entry.find("a:published", ns) is None:
        raise PaperError("arXiv has no paper with that id", 404)
    published = entry.findtext("a:published", "", ns)
    return {
        "title": re.sub(r"\s+", " ", title).strip(),
        "authors": [
            re.sub(r"\s+", " ", a.findtext("a:name", "", ns)).strip() for a in entry.findall("a:author", ns)
        ],
        "year": int(published[:4]) if published[:4].isdigit() else None,
        "abstract": re.sub(r"\s+", " ", entry.findtext("a:summary", "", ns)).strip(),
    }
