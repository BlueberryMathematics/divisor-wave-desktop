"""Headless lab writer for the overnight machine: `python -m app_backend.lab.runner`.

Pulls the lab repo every minute, starts requested runs one at a time, and publishes lab.sql, run files
and a heartbeat. Runs with DIVISOR_LAB_WRITER=1 (set here)."""

import argparse
import os
import time

os.environ.setdefault("DIVISOR_LAB_WRITER", "1")

from ..identities import store as identities  # noqa: E402
from . import imports, origins, store  # noqa: E402
from .config import load  # noqa: E402
from .repo import LabRepo  # noqa: E402
from .runs import Run, RunManager  # noqa: E402
from .settings_dir import data_dir  # noqa: E402

IDLE_HEARTBEAT = 2 * 3600


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--once", action="store_true", help="one poll, for testing")
    ap.add_argument("--poll", type=float, default=60)
    a = ap.parse_args(argv)
    cfg = load(data_dir())
    cfg.writer = True
    repo = LabRepo(cfg)
    runs = RunManager(cfg, repo)
    if not repo.pull():
        print("pull failed:", repo.error, flush=True)
    if not cfg.main_db.exists():
        store.import_sql(repo.path / "lab.sql", cfg.main_db)
        print("db from lab.sql:", store.counts(cfg.main_db), flush=True)
    origins.ensure(cfg.main_db)
    if n := identities.ensure(cfg.main_db, identities.Cache(cfg.data_dir / "identities" / "checks.json")):
        print(f"added {n} seed identities", flush=True)
        runs.publish_db(f"{cfg.machine}: {n} seed identities")
    # a run that was going when the machine stopped is over
    for r in runs.all():
        if r.state == "running" and r.machine == cfg.machine and not runs.active():
            r.state, r.error = "failed", "interrupted (runner restarted)"
            runs._save(r)
    last_beat = 0.0
    print(f"runner on {cfg.machine}, repo {repo.path}", flush=True)
    while True:
        repo.pull()
        if not runs.active() and (n := imports.ingest(cfg, repo, cfg.main_db)):
            print(f"ingested {n} import batch(es)", flush=True)
            runs.publish_db(f"{cfg.machine}: ingested {n} import batch(es)")
        if not runs.active():
            done = {r.id for r in runs.all() if r.state != "requested"}
            for p in repo.glob("requests/*.json"):
                if p.stem in done or (p.with_suffix(".cancel")).exists():
                    continue
                req = repo.read_json(f"requests/{p.name}")
                if req:
                    run = Run.model_validate(req)
                    print("starting", run.id, run.mode, run.engine, flush=True)
                    runs.start(run)
                    break
        if not runs.active() and time.time() - last_beat > IDLE_HEARTBEAT:
            runs.heartbeat(None)
            repo.push(f"{cfg.machine} idle", ["machines"])
            last_beat = time.time()
        if a.once:
            while runs.active():
                time.sleep(2)
            return
        time.sleep(a.poll)


if __name__ == "__main__":
    main()
