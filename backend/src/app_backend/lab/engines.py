"""The two model backends: Unsloth Studio over its OpenAI API, and Claude Code headless (`claude -p`)."""

import json
import os
import subprocess
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Literal

from ..prototype import find_claude
from .config import LabConfig

EngineName = Literal["unsloth", "claude"]


class EngineError(RuntimeError):
    pass


def _log(cfg: LabConfig, entry: dict) -> None:
    cfg.log_dir.mkdir(parents=True, exist_ok=True)
    with open(cfg.log_dir / (time.strftime("%Y-%m-%d") + ".jsonl"), "a", encoding="utf-8") as f:
        f.write(json.dumps(entry, default=str) + "\n")


class Unsloth:
    name: EngineName = "unsloth"

    def __init__(self, cfg: LabConfig) -> None:
        self.cfg = cfg

    def _post(self, path: str, body: dict, timeout: float) -> dict:
        key = self.cfg.unsloth_key()
        req = urllib.request.Request(
            self.cfg.unsloth_url.rstrip("/") + path,
            json.dumps(body).encode(),
            {"Content-Type": "application/json", **({"Authorization": f"Bearer {key}"} if key else {})},
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.load(r)
        except urllib.error.HTTPError as ex:
            raise EngineError(f"Unsloth Studio {ex.code}: {ex.read().decode(errors='replace')[:400]}") from ex
        except (urllib.error.URLError, TimeoutError) as ex:
            raise EngineError(f"Unsloth Studio unreachable at {self.cfg.unsloth_url}: {ex}") from ex

    def chat(
        self,
        messages: list[dict],
        *,
        tools: list[dict] | None = None,
        max_tokens: int = 4000,
        temperature: float = 0.6,
        think: bool = False,
        tag: str = "chat",
        timeout: float = 900,
    ) -> dict:
        """One completion. Returns the assistant message (content, tool_calls, reasoning_content)."""
        body: dict[str, Any] = {
            "model": self.cfg.unsloth_model,
            "messages": messages,
            "max_tokens": max_tokens,
            "temperature": temperature,
            "top_p": 0.95,
            "top_k": 20,
            # Thinking on spends the whole budget reasoning on hard prompts and returns nothing.
            "chat_template_kwargs": {"enable_thinking": bool(think)},
        }
        if tools:
            body["tools"] = tools
        t = time.time()
        d = self._post("/v1/chat/completions", body, timeout)
        msg = d["choices"][0]["message"]
        _log(
            self.cfg,
            {
                "engine": "unsloth",
                "tag": tag,
                "seconds": round(time.time() - t, 1),
                "usage": d.get("usage"),
                "messages": messages[-2:],
                "reply": msg,
            },
        )
        return msg

    def ask(self, prompt: str, system: str | None = None, **kw) -> str:
        msgs = ([{"role": "system", "content": system}] if system else []) + [
            {"role": "user", "content": prompt}
        ]
        return self.chat(msgs, **kw).get("content") or ""

    def status(self) -> dict:
        key = self.cfg.unsloth_key()
        base = self.cfg.unsloth_url.rstrip("/")
        out: dict[str, Any] = {
            "url": self.cfg.unsloth_url,
            "model": self.cfg.unsloth_model,
            "has_key": bool(key),
        }
        try:
            with urllib.request.urlopen(base + "/api/health", timeout=4):
                pass
        except urllib.error.HTTPError:
            pass  # answered, so it's up
        except Exception as ex:  # noqa: BLE001
            out.update(reachable=False, ready=False, error=str(ex)[:200])
            return out
        out["reachable"] = True
        # /v1/models scans every cached model (50 s on a full HF cache), so it's refreshed in the
        # background and the last answer is reported.
        cached = _MODELS.get(base)
        if cached is None or time.time() - cached[0] > 60:
            _refresh_models(base, key)
        if cached is None:
            out.update(ready=bool(key), checking=True)
        else:
            _, loaded, error = cached
            out.update(loaded=loaded, ready=bool(loaded) and not error)
            if error:
                out["error"] = error
        return out


_MODELS: dict[str, tuple[float, list[str], str | None]] = {}
_REFRESHING: set[str] = set()


def _refresh_models(base: str, key: str | None) -> None:
    if base in _REFRESHING:
        return
    _REFRESHING.add(base)

    def work() -> None:
        try:
            auth = {"Authorization": f"Bearer {key}"} if key else {}
            req = urllib.request.Request(base + "/v1/models", headers=auth)
            with urllib.request.urlopen(req, timeout=180) as r:
                models = json.load(r).get("data", [])
            _MODELS[base] = (time.time(), [m["id"] for m in models if m.get("loaded")], None)
        except urllib.error.HTTPError as ex:
            _MODELS[base] = (time.time(), [], f"HTTP {ex.code}" + (" (key?)" if ex.code == 401 else ""))
        except Exception as ex:  # noqa: BLE001
            _MODELS[base] = (time.time(), [], str(ex)[:200])
        finally:
            _REFRESHING.discard(base)

    threading.Thread(target=work, daemon=True).start()


class Claude:
    name: EngineName = "claude"

    def __init__(self, cfg: LabConfig) -> None:
        self.cfg = cfg

    def base_args(self) -> list[str]:
        exe = find_claude()
        if not exe:
            raise EngineError("Claude Code not found (install it, or set APP_CLAUDE_BIN).")
        args = [exe, "--strict-mcp-config", "--setting-sources", "project,local"]
        if self.cfg.claude_model:
            args += ["--model", self.cfg.claude_model]
        return args

    def ask(
        self, prompt: str, system: str | None = None, *, tag: str = "ask", timeout: float = 900, **_
    ) -> str:
        """A plain completion: no tools, no saved session."""
        args = [
            *self.base_args(),
            "-p",
            prompt,
            "--output-format",
            "json",
            "--tools",
            "",
            "--no-session-persistence",
            "--max-turns",
            "1",
        ]
        if system:
            args += ["--system-prompt", system]
        t = time.time()
        p = subprocess.run(
            args,
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=timeout,
            stdin=subprocess.DEVNULL,
            cwd=self.cfg.data_dir,
        )
        try:
            d = json.loads(p.stdout)
        except json.JSONDecodeError as ex:
            raise EngineError(f"claude failed: {(p.stderr or p.stdout)[-400:]}") from ex
        if d.get("is_error"):
            raise EngineError(f"claude: {d.get('result')}")
        _log(
            self.cfg,
            {
                "engine": "claude",
                "tag": tag,
                "seconds": round(time.time() - t, 1),
                "cost_usd": d.get("total_cost_usd"),
                "prompt": prompt[-2000:],
                "reply": d.get("result"),
            },
        )
        return d.get("result") or ""

    def status(self) -> dict:
        exe = find_claude()
        return {
            "found": bool(exe),
            "path": exe or "",
            "model": self.cfg.claude_model or "default",
            "ready": bool(exe),
        }


def make(cfg: LabConfig, name: EngineName):
    return Claude(cfg) if name == "claude" else Unsloth(cfg)


def env_with_lab_cli() -> dict[str, str]:
    """PATH with this venv's scripts first, so a spawned `claude` can call `lab ...`."""
    import sys

    env = dict(os.environ)
    env["PATH"] = str(Path(sys.executable).parent) + os.pathsep + env.get("PATH", "")
    # A propose-batch call takes minutes; past Bash's default 2 min timeout claude moves it to the
    # background, then ends its -p session before the round lands.
    env.update(
        BASH_DEFAULT_TIMEOUT_MS="1800000",
        BASH_MAX_TIMEOUT_MS="1800000",
        CLAUDE_CODE_DISABLE_BACKGROUND_TASKS="1",
    )
    return env
