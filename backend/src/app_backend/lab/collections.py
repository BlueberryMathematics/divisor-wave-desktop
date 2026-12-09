"""Formula collections: lab repos (each with a lab.sql at its root) the plot picker can read from.

The default collection is the shared lab itself (cfg.remote), backed by the existing mirror. Others are
cloned under <data>/lab/collections/<owner>__<name>/ and imported to a db next to it. For now only repos
owned by ADMIN_OWNERS can be added.
"""

import hashlib
import json
import os
import re
import sqlite3
import subprocess
import threading
import time
from pathlib import Path

from .config import LabConfig

ADMIN_OWNERS = ("BlueberryMathematics", "LeoBorcherding")
GITHUB = "https://github.com"
PULL_EVERY = 300  # seconds between background pulls of the active collection
_REPO = re.compile(r"^([A-Za-z0-9-]+)/([A-Za-z0-9._-]+)$")
_LOCK = threading.Lock()


class CollectionError(ValueError):
    pass


def slug(remote: str) -> str:
    """owner/name from a GitHub URL or an owner/name string."""
    s = remote.strip().removesuffix("/").removesuffix(".git")
    s = re.sub(r"^(https?://github\.com/|git@github\.com:)", "", s)
    if not _REPO.match(s):
        raise CollectionError(f"Not a GitHub repo: {remote!r} (use owner/name)")
    return s


def _deny_attach(action: int, *_args) -> int:
    # lab.sql is text from a repo; ATTACH would let it write a sqlite file anywhere on disk.
    return (
        sqlite3.SQLITE_DENY if action in (sqlite3.SQLITE_ATTACH, sqlite3.SQLITE_DETACH) else sqlite3.SQLITE_OK
    )


def import_untrusted(sql: Path, db: Path) -> bool:
    """Like store.import_sql, with ATTACH denied. Returns whether it rebuilt."""
    if not sql.exists():
        return False
    digest = hashlib.sha256(sql.read_bytes()).hexdigest()
    stamp = db.with_suffix(".sha256")
    if db.exists() and stamp.exists() and stamp.read_text() == digest:
        return False
    db.parent.mkdir(parents=True, exist_ok=True)
    tmp = db.with_suffix(".db.tmp")
    tmp.unlink(missing_ok=True)
    con = sqlite3.connect(tmp)
    try:
        con.set_authorizer(_deny_attach)
        con.executescript(sql.read_text(encoding="utf-8"))
        con.commit()
    finally:
        con.close()
    os.replace(tmp, db)
    stamp.write_text(digest)
    return True


class Collections:
    def __init__(self, cfg: LabConfig) -> None:
        self.cfg = cfg
        try:
            self.default = slug(cfg.remote)
        except CollectionError:  # a local or non-GitHub lab remote
            self.default = cfg.remote
        self.sync_default = lambda: None  # set by the lab router: pulls the shared lab into cfg.mirror_db
        self.root = cfg.data_dir / "lab" / "collections"
        self.file = cfg.data_dir / "lab" / "collections.json"
        self.pulled: dict[str, str] = {}
        self.errors: dict[str, str] = {}
        state = self._read()
        self.repos: list[str] = [self.default, *(r for r in state.get("repos", []) if r != self.default)]
        self.active: str = state.get("active") if state.get("active") in self.repos else self.default

    def _read(self) -> dict:
        try:
            return json.loads(self.file.read_text()) if self.file.exists() else {}
        except (OSError, json.JSONDecodeError):
            return {}

    def _save(self) -> None:
        self.file.parent.mkdir(parents=True, exist_ok=True)
        self.file.write_text(json.dumps({"repos": self.repos[1:], "active": self.active}, indent=2))

    def _dir(self, repo: str) -> Path:
        return self.root / repo.replace("/", "__")

    def db(self, repo: str | None = None) -> Path:
        repo = repo or self.active
        return self.cfg.mirror_db if repo == self.default else self._dir(repo).with_suffix(".db")

    def add(self, remote: str) -> str:
        repo = slug(remote)
        if repo.split("/")[0] not in ADMIN_OWNERS:
            raise CollectionError(f"Only repos from {' or '.join(ADMIN_OWNERS)} can be added for now")
        if repo not in self.repos:
            if not self.pull(repo):
                raise CollectionError(self.errors.pop(repo, f"Couldn't pull {repo}"))
            self.repos.append(repo)
        self.active = repo
        self._save()
        return repo

    def remove(self, repo: str) -> None:
        if repo == self.default:
            raise CollectionError("The lab itself can't be removed")
        if repo in self.repos:
            self.repos.remove(repo)
        if self.active == repo:
            self.active = self.default
        self._save()

    def select(self, repo: str) -> None:
        if repo not in self.repos:
            raise CollectionError(f"No collection {repo}")
        self.active = repo
        self._save()

    def pull(self, repo: str | None = None) -> bool:
        repo = repo or self.active
        try:
            if repo == self.default:
                self.sync_default()
            else:
                with _LOCK:
                    self._pull_other(repo)
            self.pulled[repo] = time.strftime("%Y-%m-%dT%H:%M:%S")
            self.errors.pop(repo, None)
            return True
        except (CollectionError, subprocess.SubprocessError, OSError, sqlite3.Error) as ex:
            self.errors[repo] = str(ex)
            return False

    def _pull_other(self, repo: str) -> None:
        path = self._dir(repo)

        def git(*args: str, cwd: Path | None = None) -> None:
            p = subprocess.run(
                ["git", *args], cwd=cwd, capture_output=True, text=True, stdin=subprocess.DEVNULL, timeout=300
            )
            if p.returncode:
                raise CollectionError(f"git {args[0]} {repo}: {(p.stderr or p.stdout).strip()[-300:]}")

        if (path / ".git").is_dir():
            git("fetch", "--quiet", "--depth", "1", "origin", cwd=path)
            git("reset", "--quiet", "--hard", "FETCH_HEAD", cwd=path)
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            git("clone", "--quiet", "--depth", "1", f"{GITHUB}/{repo}.git", str(path))
        if not (path / "lab.sql").exists():
            raise CollectionError(f"{repo} has no lab.sql at its root")
        import_untrusted(path / "lab.sql", self.db(repo))

    def status(self) -> dict:
        return {
            "active": self.active,
            "default": self.default,
            "admin_owners": list(ADMIN_OWNERS),
            "collections": [
                {
                    "repo": r,
                    "pulled": self.pulled.get(r),
                    "error": self.errors.get(r),
                    "present": self.db(r).exists(),
                }
                for r in self.repos
            ],
        }

    def start_auto_pull(self, every: float = PULL_EVERY) -> threading.Thread:
        """Pull the active collection now and every `every` seconds, so pushes to it show up on their own."""

        def loop() -> None:
            while True:
                self.pull()
                time.sleep(every)

        t = threading.Thread(target=loop, name="collections-pull", daemon=True)
        t.start()
        return t
