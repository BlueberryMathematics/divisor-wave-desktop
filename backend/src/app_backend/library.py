"""Saved plots and user-defined functions, kept as files under the data directory."""

import json
import threading
import uuid
import zlib
from datetime import UTC, datetime
from pathlib import Path

from pydantic import BaseModel, Field

from .divisor.render import PlotRequest

THUMB_PX = 720


class Plot(BaseModel):
    id: str
    title: str
    created: datetime
    params: PlotRequest
    # A GPU plot with its grid saved, so the gallery can reopen it as a rotatable 3D view.
    interactive: bool = False
    favorite: bool = False
    collections: list[str] = Field(default_factory=list)


class PlotMeta(BaseModel):
    """What the gallery can change on a saved plot."""

    favorite: bool | None = None
    collections: list[str] | None = None


class Collection(BaseModel):
    name: str
    count: int


class PlotStore:
    """One PNG plus one JSON sidecar per plot, and a zlib'd float32 grid for interactive GPU plots."""

    def __init__(self, root: Path) -> None:
        self.root = root
        self._lock = threading.Lock()
        root.mkdir(parents=True, exist_ok=True)

    def add(self, png: bytes, title: str, params: PlotRequest, grid: bytes | None = None) -> Plot:
        plot = Plot(
            id=uuid.uuid4().hex[:12],
            title=title,
            created=datetime.now(UTC),
            params=params,
            interactive=grid is not None,
        )
        if grid is not None:
            (self.root / f"{plot.id}.grid").write_bytes(zlib.compress(grid, 6))
        (self.root / f"{plot.id}.png").write_bytes(png)
        (self.root / f"{plot.id}.json").write_text(plot.model_dump_json())
        return plot

    def get(self, plot_id: str) -> Plot | None:
        path = self.root / f"{plot_id}.json"
        if not plot_id.isalnum() or not path.is_file():
            return None
        return Plot.model_validate_json(path.read_text())

    def grid(self, plot_id: str) -> bytes | None:
        path = self.root / f"{plot_id}.grid"
        if not plot_id.isalnum() or not path.is_file():
            return None
        try:
            return zlib.decompress(path.read_bytes())
        except zlib.error:
            return None

    def update_view(self, plot_id: str, png: bytes, camera: list[float] | None) -> Plot | None:
        """A new thumbnail and saved camera for a plot, as re-framed in the GPU view."""
        plot = self.get(plot_id)
        if plot is None:
            return None
        plot = plot.model_copy(update={"params": plot.params.model_copy(update={"camera": camera})})
        (self.root / f"{plot.id}.png").write_bytes(png)
        (self.root / f"{plot.id}.json").write_text(plot.model_dump_json())
        return plot

    def update_meta(self, plot_id: str, meta: PlotMeta) -> Plot | None:
        with self._lock:
            plot = self.get(plot_id)
            if plot is None:
                return None
            patch = meta.model_dump(exclude_none=True)
            if "collections" in patch:
                patch["collections"] = _clean_names(patch["collections"])
                self._register(patch["collections"])
            plot = plot.model_copy(update=patch)
            (self.root / f"{plot.id}.json").write_text(plot.model_dump_json())
            return plot

    # Collections: names live on the plots, plus an index file (not .json, which all() reads as plots)
    # so an empty collection isn't lost.

    @property
    def _collections_path(self) -> Path:
        return self.root / "collections.index"

    def _registered(self) -> list[str]:
        try:
            return list(json.loads(self._collections_path.read_text()).get("collections", []))
        except (OSError, ValueError):
            return []

    def _register(self, names: list[str]) -> None:
        known = self._registered()
        added = [n for n in names if n not in known]
        if added:
            self._collections_path.write_text(json.dumps({"collections": known + added}, ensure_ascii=False))

    def collections(self) -> list[Collection]:
        counts: dict[str, int] = {n: 0 for n in self._registered()}
        for plot in self.all():
            for name in plot.collections:
                counts[name] = counts.get(name, 0) + 1
        return [Collection(name=n, count=c) for n, c in counts.items()]

    def add_collection(self, name: str) -> list[Collection]:
        with self._lock:
            self._register(_clean_names([name]))
        return self.collections()

    def rename_collection(self, old: str, new: str) -> list[Collection]:
        (new,) = _clean_names([new]) or (old,)
        with self._lock:
            known = self._registered()
            known = [new if n == old else n for n in known]
            self._collections_path.write_text(
                json.dumps({"collections": list(dict.fromkeys(known))}, ensure_ascii=False)
            )
            for plot in self.all():
                if old in plot.collections:
                    names = list(dict.fromkeys(new if n == old else n for n in plot.collections))
                    (self.root / f"{plot.id}.json").write_text(
                        plot.model_copy(update={"collections": names}).model_dump_json()
                    )
        return self.collections()

    def delete_collection(self, name: str) -> list[Collection]:
        """Removes the collection; its plots stay in the gallery."""
        with self._lock:
            known = [n for n in self._registered() if n != name]
            self._collections_path.write_text(json.dumps({"collections": known}, ensure_ascii=False))
            for plot in self.all():
                if name in plot.collections:
                    names = [n for n in plot.collections if n != name]
                    (self.root / f"{plot.id}.json").write_text(
                        plot.model_copy(update={"collections": names}).model_dump_json()
                    )
        return self.collections()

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

    def thumb(self, plot_id: str) -> Path | None:
        """A small WebP of the plot for the gallery, rebuilt when the PNG is newer. Falls back to the PNG."""
        png = self.png(plot_id)
        if png is None:
            return None
        thumb = self.root / f"{plot_id}.thumb.webp"
        try:
            if thumb.is_file() and thumb.stat().st_mtime >= png.stat().st_mtime:
                return thumb
            from PIL import Image

            with Image.open(png) as im:
                im.thumbnail((THUMB_PX, THUMB_PX))
                im.convert("RGB").save(thumb, "WEBP", quality=82, method=4)
            return thumb
        except (OSError, ValueError):
            return png

    def delete(self, plot_id: str) -> bool:
        if not plot_id.isalnum():
            return False
        found = False
        for suffix in (".png", ".json", ".grid", ".thumb.webp"):
            path = self.root / f"{plot_id}{suffix}"
            if path.exists():
                path.unlink()
                found = True
        return found


def _clean_names(names: list[str]) -> list[str]:
    return list(dict.fromkeys(n.strip()[:60] for n in names if n.strip()))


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


class MyFormulaIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    latex: str = Field(min_length=1, max_length=4000)
    plot_type: str = Field(min_length=1, max_length=20)
    # The region it was made for, so picking it later plots the same view.
    region: dict[str, float] | None = None


class MyFormula(MyFormulaIn):
    id: str
    created: str


class MyFormulaStore:
    """`my-formulas.json`: formulas saved from the chat for any plot type, listed in the Library tab."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self._lock = threading.Lock()
        path.parent.mkdir(parents=True, exist_ok=True)

    def all(self) -> list[MyFormula]:
        if not self.path.exists():
            return []
        return [MyFormula.model_validate(f) for f in json.loads(self.path.read_text()).get("formulas", [])]

    def _write(self, items: list[MyFormula]) -> None:
        self.path.write_text(
            json.dumps({"formulas": [f.model_dump() for f in items]}, indent=2, ensure_ascii=False)
        )

    def add(self, f: MyFormulaIn) -> MyFormula:
        with self._lock:
            items = self.all()
            saved = MyFormula(
                id=f"m{uuid.uuid4().hex[:8]}", created=datetime.now(UTC).isoformat(), **f.model_dump()
            )
            self._write([*items, saved])
            return saved

    def delete(self, fid: str) -> bool:
        with self._lock:
            items = self.all()
            kept = [f for f in items if f.id != fid]
            self._write(kept)
            return len(kept) != len(items)
