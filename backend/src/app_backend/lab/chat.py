"""The lab chat: Unsloth Studio with the lab tools as OpenAI tool calls (the app runs them), or Claude Code
with the same tools as the `lab` CLI. Both yield the same events for the UI."""

import asyncio
import json
import subprocess
import uuid
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

from . import store, tools
from .cli import parse_command
from .config import LabConfig
from .engines import Claude, Unsloth, env_with_lab_cli
from .formula_chat import ChatContext, context_prompt
from .prompts import SYSTEM

MAX_TOOL_ROUNDS = 10

CHAT_SYSTEM = (
    SYSTEM
    + """

You are chatting with the lab's owner. Use the lab tools to look things up and to test ideas instead of
guessing; say which formula ids and hypothesis results your answer rests on. Write math in LaTeX between
$...$ (inline) or $$...$$ (display). Keep answers short."""
)

CLAUDE_TOOLS_NOTE = """
Lab tools are shell commands (each prints JSON): `lab search-formulas "<text>"`, `lab show-formula <id>`,
`lab top-formulas`, `lab list-hypotheses --status supported`, `lab add-and-test "<latex>" --name ...
--predict ...`, `lab propose-batch "<theme>" --n 6 --workers 4` (Unsloth workers, slow),
`lab suggest-formulas '<json list>'` and `lab plot-formula "<latex>" --name ...` (the owner sees these as
cards and plots; quote the JSON in single quotes)."""


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=40000)


class ChatRequest(BaseModel):
    engine: Literal["unsloth", "claude"] = "unsloth"
    messages: list[ChatMessage] = Field(min_length=1, max_length=200)
    session_id: str | None = Field(default=None, max_length=80)
    # Set when the chat was opened from the Plot page: formula making for that plot type.
    context: ChatContext | None = None


def sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, default=str)}\n\n"


def widget_of(result: str) -> tuple[str, dict | None]:
    """(what the model sees, the widget for the UI) from a tool's JSON result."""
    try:
        data = json.loads(result)
    except (json.JSONDecodeError, TypeError):
        return result, None
    if isinstance(data, dict) and isinstance(data.get("widget"), dict):
        return json.dumps({"summary": data.get("summary", "")}), data["widget"]
    return result, None


def _db(cfg: LabConfig) -> Path:
    if not cfg.writer and not cfg.scratch_db.exists():
        store.fresh_scratch(cfg.mirror_db, cfg.scratch_db)
    return cfg.main_db


async def chat_unsloth(cfg: LabConfig, req: ChatRequest) -> AsyncIterator[str]:
    eng, db = Unsloth(cfg), _db(cfg)
    system = CHAT_SYSTEM + context_prompt(req.context)
    msgs: list[dict] = [{"role": "system", "content": system}] + [
        {"role": m.role, "content": m.content} for m in req.messages
    ]
    tools.CHAT_CONTEXT.set(req.context.model_dump() if req.context else None)
    schemas = tools.openai_schemas()
    text = ""
    for _ in range(MAX_TOOL_ROUNDS):
        msg = await asyncio.to_thread(eng.chat, msgs, tools=schemas, max_tokens=3000, tag="chat")
        content = (msg.get("content") or "").strip()
        calls = msg.get("tool_calls") or []
        if content:
            chunk = ("\n\n" if text else "") + content
            text += chunk
            yield sse("delta", {"text": chunk})
        if not calls:
            break
        msgs.append({"role": "assistant", "content": msg.get("content") or "", "tool_calls": calls})
        for c in calls:
            fn = c.get("function", {})
            cid = c.get("id") or uuid.uuid4().hex[:8]
            yield sse(
                "tool", {"id": cid, "name": fn.get("name"), "args": fn.get("arguments"), "status": "running"}
            )
            result = await asyncio.to_thread(
                tools.call, cfg, db, fn.get("name", ""), fn.get("arguments") or "{}"
            )
            failed = '"error"' in result[:40]
            result, widget = widget_of(result)
            if widget:
                yield sse("widget", {"id": cid, **widget})
            yield sse(
                "tool",
                {
                    "id": cid,
                    "name": fn.get("name"),
                    "args": fn.get("arguments"),
                    "status": "error" if failed else "done",
                    "result": result[:4000],
                },
            )
            msgs.append({"role": "tool", "tool_call_id": cid, "content": result})
    yield sse("end", {"content": text, "session_id": None})


async def chat_claude(cfg: LabConfig, req: ChatRequest) -> AsyncIterator[str]:
    db = _db(cfg)
    session = req.session_id or str(uuid.uuid4())
    resume = ["--resume", session] if req.session_id else ["--session-id", session]
    prompt = req.messages[-1].content
    args = [
        *Claude(cfg).base_args(),
        "-p",
        prompt,
        *resume,
        "--output-format",
        "stream-json",
        "--verbose",
        "--append-system-prompt",
        CHAT_SYSTEM + CLAUDE_TOOLS_NOTE + context_prompt(req.context),
        "--permission-mode",
        "default",
        "--max-turns",
        "30",
        "--tools",
        "Bash",
        "--allowedTools",
        "Bash(lab:*)",
    ]
    env = env_with_lab_cli()
    env.update(DIVISOR_LAB_DB=str(db), APP_DATA_DIR=str(cfg.data_dir))
    if req.context:
        env["DIVISOR_CHAT_CONTEXT"] = req.context.model_dump_json()
    work = cfg.data_dir / "lab" / "chat"
    work.mkdir(parents=True, exist_ok=True)
    proc = await asyncio.create_subprocess_exec(
        *args,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        stdin=subprocess.DEVNULL,
        env=env,
        cwd=work,
        limit=2**24,
    )
    text, names = "", {}
    assert proc.stdout
    try:
        async for raw in proc.stdout:
            try:
                ev = json.loads(raw)
            except json.JSONDecodeError:
                continue
            kind = ev.get("type")
            for block in ev.get("message", {}).get("content", []) if kind in ("assistant", "user") else []:
                if block.get("type") == "text" and block.get("text", "").strip():
                    chunk = ("\n\n" if text else "") + block["text"].strip()
                    text += chunk
                    yield sse("delta", {"text": chunk})
                elif block.get("type") == "tool_use":
                    name, args = block.get("name"), block.get("input")
                    if isinstance(args, dict) and (lab := parse_command(str(args.get("command", "")))):
                        name, args = lab
                    names[block["id"]] = name
                    yield sse(
                        "tool",
                        {"id": block["id"], "name": name, "args": json.dumps(args), "status": "running"},
                    )
                elif block.get("type") == "tool_result":
                    content = block.get("content")
                    if isinstance(content, list):
                        content = "\n".join(c.get("text", "") for c in content if isinstance(c, dict))
                    content, widget = widget_of(str(content).strip())
                    if widget:
                        yield sse("widget", {"id": block.get("tool_use_id"), **widget})
                    yield sse(
                        "tool",
                        {
                            "id": block.get("tool_use_id"),
                            "name": names.get(block.get("tool_use_id")) or "lab",
                            "status": "error" if block.get("is_error") else "done",
                            "result": str(content)[:4000],
                        },
                    )
            if kind == "result":
                if ev.get("is_error"):
                    yield sse("error", {"message": str(ev.get("result"))[:1000]})
                session = ev.get("session_id") or session
        await proc.wait()
    finally:
        if proc.returncode is None:
            proc.kill()
    yield sse("end", {"content": text, "session_id": session})


async def chat_events(cfg: LabConfig, req: ChatRequest) -> AsyncIterator[str]:
    try:
        gen = chat_claude(cfg, req) if req.engine == "claude" else chat_unsloth(cfg, req)
        async for ev in gen:
            yield ev
    except Exception as ex:  # noqa: BLE001
        yield sse("error", {"message": f"{type(ex).__name__}: {ex}"})
