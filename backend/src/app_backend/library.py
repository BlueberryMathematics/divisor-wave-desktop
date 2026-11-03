"""Saved plots and user-defined functions, kept as files under the data directory."""

import json
import threading
import uuid
from datetime import UTC, datetime
from pathlib import Path

from pydantic import BaseModel, Field

from .divisor.render import PlotRequest


class Plot(BaseModel):
    id: str
    title: str
    created: datetime
    params: PlotRequest


class PlotStore:
    """One PNG plus one JSON sidecar per plot."""

    def __init__(self, root: Path) -> None:
        self.root = root
        root.mkdir(parents=True, exist_ok=True)

    def add(self, png: bytes, title: str, params: PlotRequest) -> Plot:
        plot = Plot(id=uuid.uuid4().hex[:12], title=title, created=datetime.now(UTC), params=params)
        (self.root / f"{plot.id}.png").write_bytes(png)
        (self.root / f"{plot.id}.json").write_text(plot.model_dump_json())
        return plot

    def all(self) -> list[Plot]:
        plots = []
        for meta in self.root.glob("*.json"):
            try:
                plots.append(Plot.model_validate_json(meta.read_text()))
            except ValueError:
                continue
        return sorted(plots, key=lambda p: p.created, reverse=True)

    def png(self, plot_id: str) -> Path | None:
        path = self.root / f"{plot_id}.png"
        return path if plot_id.isalnum() and path.is_file() else None

    def delete(self, plot_id: str) -> bool:
        if not plot_id.isalnum():
            return False
        found = False
        for suffix in (".png", ".json"):
            path = self.root / f"{plot_id}{suffix}"
            if path.exists():
                path.unlink()
                found = True
        return found


class Coeffs(BaseModel):
    m: float = 0.0125
    beta: float = 0.054


class UserFunctionIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    latex: str = Field(min_length=1, max_length=2000)
    defaults: Coeffs = Field(default_factory=Coeffs)


class UserFunction(UserFunctionIn):
    id: str


class UserFunctionStore:
    """`functions.json`, ids `u1`, `u2`, ... so they never collide with the built-in 1-32."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self._lock = threading.Lock()
        path.parent.mkdir(parents=True, exist_ok=True)

    def all(self) -> list[UserFunction]:
        if not self.path.exists():
            return []
        data = json.loads(self.path.read_text())
        return [UserFunction.model_validate(f) for f in data.get("functions", [])]

    def _write(self, functions: list[UserFunction]) -> None:
        payload = {"functions": [f.model_dump() for f in functions]}
        self.path.write_text(json.dumps(payload, indent=2, ensure_ascii=False))

    def save(self, fn: UserFunctionIn, fn_id: str | None = None) -> UserFunction:
        with self._lock:
            functions = self.all()
            if fn_id is None:
                taken = [int(f.id[1:]) for f in functions if f.id[1:].isdigit()]
                fn_id = f"u{max(taken, default=0) + 1}"
            saved = UserFunction(id=fn_id, **fn.model_dump())
            functions = [f for f in functions if f.id != fn_id] + [saved]
            self._write(functions)
            return saved

    def delete(self, fn_id: str) -> bool:
        with self._lock:
            functions = self.all()
            kept = [f for f in functions if f.id != fn_id]
            self._write(kept)
            return len(kept) != len(functions)
