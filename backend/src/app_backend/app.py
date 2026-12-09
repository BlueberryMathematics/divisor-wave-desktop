from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import APIRouter, Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from . import __version__
from .auth import require_token
from .divisor_api import divisor_router
from .identities_api import identities_router
from .jobs import Job, JobManager, JobRequest
from .lab.collections import Collections
from .lab.config import load as load_lab_config
from .lab_api import lab_router
from .papers_api import papers_router
from .prototype import PrototypeRunner, Run, RunRequest, Status
from .settings import Settings
from .system import SystemInfo, system_info
from .transpile_api import transpile_router


def create_app(settings: Settings) -> FastAPI:
    jobs = JobManager()
    prototypes = PrototypeRunner()

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        yield
        await jobs.shutdown()
        await prototypes.shutdown()

    app = FastAPI(title="app-backend", version=__version__, lifespan=lifespan)
    app.state.settings = settings
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.allowed_origins),
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/health")
    def health() -> dict[str, str]:
        # Unauthenticated on purpose: the shell polls it before the UI has the token.
        return {"status": "ok"}

    api = APIRouter(prefix="/api", dependencies=[Depends(require_token)])

    @api.get("/system")
    def system() -> SystemInfo:
        return system_info()

    @api.get("/jobs")
    def list_jobs() -> list[Job]:
        return jobs.list()

    @api.post("/jobs", status_code=status.HTTP_201_CREATED)
    async def create_job(req: JobRequest) -> Job:
        return jobs.submit(req)

    @api.delete("/jobs/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
    async def cancel_job(job_id: str) -> None:
        if jobs.get(job_id) is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "No such job")
        jobs.cancel(job_id)

    @api.get("/jobs/{job_id}/events")
    async def job_events(job_id: str) -> StreamingResponse:
        if jobs.get(job_id) is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "No such job")

        async def stream() -> AsyncIterator[str]:
            async for job in jobs.watch(job_id):
                event = "end" if job.state in {"done", "cancelled", "failed"} else "update"
                yield f"event: {event}\ndata: {job.model_dump_json()}\n\n"

        return StreamingResponse(
            stream(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"}
        )

    @api.get("/prototypes/status")
    def prototype_status() -> Status:
        return prototypes.status()

    @api.post("/prototypes/runs", status_code=status.HTTP_201_CREATED)
    async def start_prototype(req: RunRequest) -> Run:
        try:
            return prototypes.start(req)
        except RuntimeError as exc:
            raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc

    @api.delete("/prototypes/runs/{run_id}", status_code=status.HTTP_204_NO_CONTENT)
    async def cancel_prototype(run_id: str) -> None:
        if prototypes.get(run_id) is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "No such run")
        prototypes.cancel(run_id)

    @api.get("/prototypes/runs/{run_id}/events")
    async def prototype_events(run_id: str) -> StreamingResponse:
        if prototypes.get(run_id) is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "No such run")

        async def stream() -> AsyncIterator[str]:
            async for run in prototypes.watch(run_id):
                event = "end" if run.state in {"done", "failed", "cancelled"} else "update"
                yield f"event: {event}\ndata: {run.model_dump_json()}\n\n"

        return StreamingResponse(
            stream(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"}
        )

    collections = Collections(load_lab_config(settings.data_dir))
    app.state.collections = collections
    api.include_router(divisor_router(settings, collections))
    lab, _lab_runs = lab_router(settings, collections)
    api.include_router(lab)
    api.include_router(papers_router(settings))
    api.include_router(transpile_router())
    api.include_router(identities_router(settings))
    app.include_router(api)
    return app
