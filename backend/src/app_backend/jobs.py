"""In-memory background jobs with progress you can subscribe to. Swap `_work` for real work."""

import asyncio
import uuid
from collections.abc import AsyncIterator
from typing import Literal

from pydantic import BaseModel, Field

JobState = Literal["queued", "running", "done", "cancelled", "failed"]
TERMINAL: set[JobState] = {"done", "cancelled", "failed"}


class Job(BaseModel):
    id: str
    label: str
    state: JobState = "queued"
    progress: float = 0.0
    message: str = ""


class JobRequest(BaseModel):
    label: str = Field(default="Job", max_length=200)
    steps: int = Field(default=20, ge=1, le=500)
    step_seconds: float = Field(default=0.1, ge=0, le=5)


class JobManager:
    def __init__(self) -> None:
        self._jobs: dict[str, Job] = {}
        self._tasks: dict[str, asyncio.Task[None]] = {}
        self._changed: dict[str, asyncio.Condition] = {}

    def list(self) -> list[Job]:
        return list(self._jobs.values())

    def get(self, job_id: str) -> Job | None:
        return self._jobs.get(job_id)

    def submit(self, req: JobRequest) -> Job:
        job = Job(id=uuid.uuid4().hex[:12], label=req.label)
        self._jobs[job.id] = job
        self._changed[job.id] = asyncio.Condition()
        self._tasks[job.id] = asyncio.create_task(self._run(job.id, req))
        return job

    def cancel(self, job_id: str) -> bool:
        task = self._tasks.get(job_id)
        if task is None or task.done():
            return False
        task.cancel()
        return True

    async def shutdown(self) -> None:
        for task in self._tasks.values():
            task.cancel()
        await asyncio.gather(*self._tasks.values(), return_exceptions=True)

    async def watch(self, job_id: str) -> AsyncIterator[Job]:
        """Yields the job now and after every change, ending once it reaches a terminal state."""
        cond = self._changed[job_id]
        while True:
            job = self._jobs[job_id].model_copy()
            yield job
            if job.state in TERMINAL:
                return
            async with cond:
                await cond.wait()

    async def _update(self, job_id: str, **changes: object) -> None:
        job = self._jobs[job_id]
        for key, value in changes.items():
            setattr(job, key, value)
        async with self._changed[job_id]:
            self._changed[job_id].notify_all()

    async def _run(self, job_id: str, req: JobRequest) -> None:
        try:
            await self._update(job_id, state="running", message="Starting")
            await self._work(job_id, req)
            await self._update(job_id, state="done", progress=1.0, message="Finished")
        except asyncio.CancelledError:
            await self._update(job_id, state="cancelled", message="Cancelled")
        except Exception as exc:
            await self._update(job_id, state="failed", message=str(exc))

    async def _work(self, job_id: str, req: JobRequest) -> None:
        for step in range(1, req.steps + 1):
            await asyncio.sleep(req.step_seconds)
            await self._update(job_id, progress=step / req.steps, message=f"Step {step}/{req.steps}")
