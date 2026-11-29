"""Prototype runs: headless Claude Code writing a screen from the component library.

A run is `claude -p` in the project root, allowed to read the code, write only inside
src/prototypes/ and run the type checker. Its stream-json output becomes a list of steps the UI
shows live; Vite picks the written file up and the Prototype page renders it. Dev only: a bundled
app has no source tree to write into, so `status()` says unavailable there.
"""

import asyncio
import glob
import json
import os
import re
import shutil
import uuid
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

RunState = Literal["running", "done", "failed", "cancelled"]
TERMINAL: set[RunState] = {"done", "failed", "cancelled"}

ALLOWED_TOOLS = [
    "Read",
    "Glob",
    "Grep",
    "Write(src/prototypes/**)",
    "Edit(src/prototypes/**)",
    "Bash(npx tsc --noEmit:*)",
]


class Step(BaseModel):
    kind: Literal["text", "tool"]
    text: str = ""
    tool: str = ""
    detail: str = ""
    status: Literal["running", "done", "error"] = "done"
    tool_id: str = ""


class Run(BaseModel):
    id: str
    idea: str
    slug: str
    state: RunState = "running"
    steps: list[Step] = Field(default_factory=list)
    result: str = ""
    error: str = ""
    cost_usd: float | None = None
    duration_ms: int | None = None


class RunRequest(BaseModel):
    idea: str = Field(min_length=3, max_length=4000)
    # Set to change an existing prototype instead of starting a new one.
    slug: str | None = Field(default=None, pattern=r"^[a-z0-9][a-z0-9-]{0,59}$")
    model: str | None = Field(default=None, max_length=60)


class Status(BaseModel):
    available: bool
    reason: str = ""
    claude: str = ""
    root: str = ""


def project_root() -> Path | None:
    """The repo root in dev (backend/src/app_backend -> repo); None in a bundled app."""
    env = os.environ.get("APP_PROJECT_ROOT")
    root = Path(env) if env else Path(__file__).resolve().parents[3]
    return root if (root / "package.json").exists() and (root / "src" / "components").is_dir() else None


def find_claude() -> str | None:
    """`claude` on PATH, then the usual install spots, then the copy the Claude desktop app ships."""
    if env := os.environ.get("APP_CLAUDE_BIN"):
        return env
    if found := shutil.which("claude"):
        return found
    home = Path.home()
    for p in (home / ".local/bin/claude", home / ".claude/local/claude"):
        if p.exists():
            return str(p)
    bundled = sorted(
        glob.glob(
            str(home / "Library/Application Support/Claude/claude-code/*/*/claude.app/Contents/MacOS/claude")
        ),
        key=os.path.getmtime,
    )
    return bundled[-1] if bundled else None


def slugify(text: str) -> str:
    words = re.sub(r"[^a-z0-9]+", " ", text.lower()).split()[:5]
    return "-".join(words)[:60].strip("-") or "prototype"


def catalog(root: Path) -> str:
    """One line per component file with its exports, so Claude doesn't spend turns exploring."""
    lines = []
    for folder in ("ui", "agent"):
        for f in sorted((root / "src/components" / folder).glob("*.tsx")):
            if f.name.endswith((".demo.tsx", ".test.tsx")):
                continue
            names = re.findall(r"^export (?:function|const) (\w+)", f.read_text(encoding="utf-8"), re.M)
            if names:
                lines.append(f"@/components/{folder}/{f.stem}: {', '.join(names)}")
    return "\n".join(lines)


def build_prompt(root: Path, req: RunRequest, slug: str, exists: bool) -> str:
    target = f"src/prototypes/{slug}.tsx"
    task = (
        f"Change the prototype in {target} as asked:\n\n{req.idea}"
        if exists
        else f"Build a prototype screen for this idea:\n\n{req.idea}\n\nWrite it to {target}."
    )
    return f"""{task}

You are prototyping inside a React 19 + Tailwind 4 app that has its own component library.
Build the screen from that library so it follows the user's theme, style and icon set.

Rules for the file:
- One file, {target}. Start it with
  `export const meta = {{ title: "Short title", description: "One line on what it shows" }};`
  and default-export a function component that takes no props.
- Import only from react, @/components/ui/*, @/components/agent/*, @/components/icons and
  @/lib/utils (cn, formatBytes). No new packages, no network calls: put realistic sample data
  in the file and make it interactive with local state.
- Icons come from @/components/icons with lucide-style names (the list is in
  src/components/icons/table.ts). Never import an icon library directly.
- Colors and shapes only through the semantic classes: bg-surface, bg-surface-raised,
  bg-surface-sunken, text-ink, text-ink-muted, border (line), bg-accent, text-accent-ink,
  text-good/warn/bad, rounded-surface, rounded-control, shadow-surface. No hex colors,
  no gray-*/slate-* classes. The page gives you a full-width, scrolling area.
- Each component has a .demo.tsx next to it showing real usage; read the ones you use.
- When done, run `npx tsc --noEmit -p .` and fix any errors in your file. Then reply with
  two short sentences on what you built.

Components available:
{catalog(root)}
"""


def describe_tool(name: str, data: dict) -> str:
    for key in ("file_path", "path", "pattern", "command"):
        if isinstance(data.get(key), str):
            value = data[key]
            return value.split("/src/", 1)[-1] if key == "file_path" else value
    return ""


class PrototypeRunner:
    def __init__(self) -> None:
        self._runs: dict[str, Run] = {}
        self._tasks: dict[str, asyncio.Task[None]] = {}
        self._changed: dict[str, asyncio.Condition] = {}

    def status(self) -> Status:
        root = project_root()
        claude = find_claude()
        if root is None:
            return Status(
                available=False, reason="Prototyping needs the source tree, so it only runs in dev."
            )
        if claude is None:
            return Status(
                available=False,
                reason="Claude Code isn't installed. Install it, then reload.",
                root=str(root),
            )
        return Status(available=True, claude=claude, root=str(root))

    def get(self, run_id: str) -> Run | None:
        return self._runs.get(run_id)

    def start(self, req: RunRequest) -> Run:
        st = self.status()
        if not st.available:
            raise RuntimeError(st.reason)
        root = Path(st.root)
        slug = req.slug or slugify(req.idea)
        exists = (root / "src/prototypes" / f"{slug}.tsx").exists()
        if not req.slug:
            # A new idea never overwrites an older prototype with the same opening words.
            base, n = slug, 2
            while (root / "src/prototypes" / f"{slug}.tsx").exists():
                slug, n = f"{base}-{n}", n + 1
            exists = False
        run = Run(id=uuid.uuid4().hex[:12], idea=req.idea, slug=slug)
        self._runs[run.id] = run
        self._changed[run.id] = asyncio.Condition()
        args = [
            st.claude,
            "-p",
            build_prompt(root, req, slug, exists),
            "--output-format",
            "stream-json",
            "--verbose",
            "--strict-mcp-config",
            # Only project settings: the user's own allow rules (a broad Bash(python:*), say)
            # would otherwise widen what a run may do beyond ALLOWED_TOOLS.
            "--setting-sources",
            "project,local",
            "--permission-mode",
            "default",
            "--max-turns",
            "40",
            "--allowedTools",
            *ALLOWED_TOOLS,
        ]
        if req.model:
            args += ["--model", req.model]
        self._tasks[run.id] = asyncio.create_task(self._run(run.id, args, root))
        return run

    def cancel(self, run_id: str) -> bool:
        task = self._tasks.get(run_id)
        if task is None or task.done():
            return False
        task.cancel()
        return True

    async def shutdown(self) -> None:
        for task in self._tasks.values():
            task.cancel()
        await asyncio.gather(*self._tasks.values(), return_exceptions=True)

    async def watch(self, run_id: str) -> AsyncIterator[Run]:
        cond = self._changed[run_id]
        while True:
            run = self._runs[run_id].model_copy(deep=True)
            yield run
            if run.state in TERMINAL:
                return
            async with cond:
                await cond.wait()

    async def _notify(self, run_id: str) -> None:
        async with self._changed[run_id]:
            self._changed[run_id].notify_all()

    async def _run(self, run_id: str, args: list[str], root: Path) -> None:
        run = self._runs[run_id]
        proc = await asyncio.create_subprocess_exec(
            *args,
            cwd=root,
            stdin=asyncio.subprocess.DEVNULL,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            limit=16 * 1024 * 1024,
        )
        try:
            assert proc.stdout is not None
            async for line in proc.stdout:
                try:
                    event = json.loads(line)
                except ValueError:
                    continue
                if apply_event(run, event):
                    await self._notify(run_id)
            await proc.wait()
            if run.state == "running":
                stderr = (await proc.stderr.read()).decode(errors="replace") if proc.stderr else ""
                run.state = "failed"
                run.error = stderr.strip()[-2000:] or f"claude exited with code {proc.returncode}"
        except asyncio.CancelledError:
            proc.terminate()
            run.state = "cancelled"
            raise
        except Exception as exc:  # noqa: BLE001 - surface anything to the UI
            run.state = "failed"
            run.error = str(exc)
        finally:
            if proc.returncode is None:
                proc.kill()
            for step in run.steps:
                if step.status == "running":
                    step.status = "error" if run.state != "done" else "done"
            await self._notify(run_id)


def apply_event(run: Run, event: dict) -> bool:
    """Folds one stream-json event into the run. Returns True when something visible changed."""
    kind = event.get("type")
    if kind == "assistant":
        for block in event.get("message", {}).get("content", []):
            if block.get("type") == "text" and block.get("text", "").strip():
                run.steps.append(Step(kind="text", text=block["text"].strip()))
            elif block.get("type") == "tool_use":
                run.steps.append(
                    Step(
                        kind="tool",
                        tool=block.get("name", ""),
                        detail=describe_tool(block.get("name", ""), block.get("input") or {}),
                        status="running",
                        tool_id=block.get("id", ""),
                    )
                )
        return True
    if kind == "user":
        for block in event.get("message", {}).get("content", []):
            if isinstance(block, dict) and block.get("type") == "tool_result":
                for step in run.steps:
                    if step.tool_id == block.get("tool_use_id"):
                        step.status = "error" if block.get("is_error") else "done"
        return True
    if kind == "result":
        run.cost_usd = event.get("total_cost_usd")
        run.duration_ms = event.get("duration_ms")
        run.result = event.get("result") or ""
        if event.get("is_error") or event.get("subtype") != "success":
            run.state = "failed"
            run.error = run.result or event.get("subtype", "failed")
        else:
            run.state = "done"
        return True
    return False
