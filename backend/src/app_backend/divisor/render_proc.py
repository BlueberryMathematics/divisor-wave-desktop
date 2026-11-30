"""Renders in a child process so a render can be stopped: killing the process tree also stops the
ProcessPool workers compute_grid starts, which a thread can't do."""

import asyncio
import json
import os
import signal
import subprocess
import sys
import tempfile
from pathlib import Path

from .render import PlotRequest


class RenderStopped(Exception):
    pass


class Renderer:
    def __init__(self) -> None:
        self._proc: subprocess.Popen | None = None
        self._stopped = False

    async def render(
        self,
        req: PlotRequest,
        name: str,
        user_functions: list[dict] | None = None,
        formula: dict | None = None,
    ) -> bytes:
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "plot.png"
            fns = Path(tmp) / "user_functions.json"
            fns.write_text(json.dumps(user_functions or []), encoding="utf-8")
            spec = Path(tmp) / "formula.json"
            if formula is not None:
                spec.write_text(json.dumps(formula), encoding="utf-8")
            group = (
                {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP}
                if os.name == "nt"
                else {"start_new_session": True}
            )
            self._stopped = False
            self._proc = subprocess.Popen(
                [
                    sys.executable,
                    "-m",
                    "app_backend.divisor.render",
                    req.model_dump_json(),
                    name,
                    str(out),
                    str(fns),
                    *([str(spec)] if formula is not None else []),
                ],
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.PIPE,
                **group,
            )
            try:
                _, err = await asyncio.to_thread(self._proc.communicate)
                code = self._proc.returncode
            finally:
                self._proc = None
            if self._stopped:
                raise RenderStopped
            if code:
                lines = err.decode(errors="replace").strip().splitlines()
                raise RuntimeError(lines[-1] if lines else f"renderer exited {code}")
            return out.read_bytes()

    def stop(self) -> bool:
        proc = self._proc
        if proc is None:
            return False
        self._stopped = True
        if os.name == "nt":
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(proc.pid)], capture_output=True)
        else:
            os.killpg(proc.pid, signal.SIGKILL)
        return True
