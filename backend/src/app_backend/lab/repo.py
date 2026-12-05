"""The lab repo (BlueberryMathematics/divisor-wave-lab), git-synced between machines.

  lab.sql              the formula db as SQL text; only the writer (tester) changes it
  runs/<id>.json       a run's state, written by whoever runs it
  runs/<id>.rounds.jsonl
  requests/<id>.json   a run asked for from another machine; the writer picks it up
  requests/<id>.cancel
  machines/<name>.json heartbeat

Each file has one writer, so pull --rebase never conflicts.
"""

import json
import subprocess
import threading
import time
from pathlib import Path

from .config import LabConfig

_GIT_LOCK = threading.Lock()


class RepoError(RuntimeError):
    pass


class LabRepo:
    def __init__(self, cfg: LabConfig) -> None:
        self.cfg = cfg
        self.path = cfg.repo
        self.last_pull: str | None = None
        self.error: str | None = None

    def _git(self, *args: str, check: bool = True) -> str:
        p = subprocess.run(
            ["git", "-C", str(self.path), *args],
            capture_output=True,
            text=True,
            encoding="utf-8",
            stdin=subprocess.DEVNULL,
            timeout=180,
        )
        if check and p.returncode:
            raise RepoError(f"git {' '.join(args[:2])}: {(p.stderr or p.stdout).strip()[-400:]}")
        return p.stdout

    @property
    def present(self) -> bool:
        return (self.path / ".git").is_dir()

    def ensure(self) -> None:
        if self.present:
            return
        self.path.parent.mkdir(parents=True, exist_ok=True)
        p = subprocess.run(
            ["git", "clone", "--quiet", self.cfg.remote, str(self.path)],
            capture_output=True,
            text=True,
            stdin=subprocess.DEVNULL,
            timeout=600,
        )
        if p.returncode:
            raise RepoError(f"clone {self.cfg.remote}: {p.stderr.strip()[-400:]}")

    def pull(self) -> bool:
        """Returns True when it pulled; records the error otherwise (offline is normal)."""
        with _GIT_LOCK:
            try:
                self.ensure()
                if self._git("remote", check=False).strip():
                    self._git("pull", "--rebase", "--autostash", "--quiet")
                self.last_pull, self.error = time.strftime("%Y-%m-%dT%H:%M:%S"), None
                return True
            except (RepoError, subprocess.TimeoutExpired, OSError) as ex:
                self.error = str(ex)
                return False

    def push(self, message: str, paths: list[str]) -> bool:
        """Commit the given repo-relative paths and push. False (with .error) when offline or rejected."""
        with _GIT_LOCK:
            try:
                self.ensure()
                self._git("add", "--", *paths)
                if not self._git("status", "--porcelain", "--", *paths).strip():
                    return True
                self._git(
                    "-c",
                    "user.name=LeoBorcherding",
                    "-c",
                    "user.email=borchborchmail@gmail.com",
                    "commit",
                    "--quiet",
                    "-m",
                    message,
                )
                for _ in range(3):
                    self._git("pull", "--rebase", "--autostash", "--quiet", check=False)
                    if not subprocess.run(
                        ["git", "-C", str(self.path), "push", "--quiet"],
                        capture_output=True,
                        stdin=subprocess.DEVNULL,
                        timeout=180,
                    ).returncode:
                        self.error = None
                        return True
                    time.sleep(3)
                raise RepoError("push rejected three times")
            except (RepoError, subprocess.TimeoutExpired, OSError) as ex:
                self.error = str(ex)
                return False

    def read_json(self, rel: str) -> dict | None:
        p = self.path / rel
        try:
            return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None
        except (OSError, json.JSONDecodeError):
            return None

    def write_json(self, rel: str, data: dict) -> None:
        self.ensure()  # a write into an empty folder would stop the clone
        p = self.path / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(data, indent=1, default=str) + "\n", encoding="utf-8")

    def glob(self, pattern: str) -> list[Path]:
        return sorted(self.path.glob(pattern)) if self.path.exists() else []
