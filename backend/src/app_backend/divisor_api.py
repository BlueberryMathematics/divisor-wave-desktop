"""Routes for functions, plots and the user function library."""

import asyncio
import json

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field

from .divisor import compute, expr, green
from .divisor.formula_bridge import LatexToNumpy, NumpyToLatex
from .divisor.render import (
    FUNCTION_NAMES,
    Coefficients,
    PlotRequest,
    PlotType,
    auto_coefficients,
    integer_flux,
    shrink_grid,
    surface_bytes,
)
from .divisor.render_proc import Renderer, RenderStopped
from .lab.collections import Collections
from .lab.config import load as load_lab_config
from .library import (
    Collection,
    MyFormula,
    MyFormulaIn,
    MyFormulaStore,
    Plot,
    PlotMeta,
    PlotStore,
    UserFunction,
    UserFunctionIn,
    UserFunctionStore,
)
from .settings import Settings


class FunctionInfo(BaseModel):
    id: str
    name: str
    latex: str
    term: str
    user: bool = False


class Validation(BaseModel):
    ok: bool
    message: str
    code: str = ""
    # With `expr`: "term" (a product term, can be saved as a user function) or "expr".
    mode: str = ""


class LatexIn(BaseModel):
    latex: str = Field(min_length=1, max_length=2000)
    # Also accept whole expressions (the Plot page's Custom source), not just product terms.
    expr: bool = False
    # Polar plots write their variables as θ and φ.
    plot_type: PlotType = "complex"


class CoefficientsRequest(BaseModel):
    function: str
    latex: str | None = None
    normalize: bool = False
    xmin: float = 2.0
    xmax: float = 20.0
    ymin: float = -5.0
    ymax: float = 5.0
    plot_type: PlotType = "complex"


def divisor_router(settings: Settings, cols: Collections | None = None) -> APIRouter:
    plots = PlotStore(settings.data_dir / "plots")
    user_fns = UserFunctionStore(settings.data_dir / "functions.json")
    my_formulas = MyFormulaStore(settings.data_dir / "my-formulas.json")
    compute.load_user_functions([f.model_dump() for f in user_fns.all()])
    # pyplot keeps global state, so renders take turns.
    render_lock = asyncio.Lock()
    renderer = Renderer()
    ntl = NumpyToLatex()
    cols = cols or Collections(load_lab_config(settings.data_dir))
    api = APIRouter()

    def names() -> dict[str, str]:
        return FUNCTION_NAMES | {f.id: f.name for f in user_fns.all()}

    @api.get("/functions")
    def list_functions() -> list[FunctionInfo]:
        formulas, terms = ntl.all_formulas(), ntl.all_terms()
        builtin = [
            FunctionInfo(id=fid, name=name, latex=formulas.get(fid, ""), term=terms.get(fid, ""))
            for fid, name in FUNCTION_NAMES.items()
        ]
        user = [FunctionInfo(id=f.id, name=f.name, latex="", term=f.latex, user=True) for f in user_fns.all()]
        return builtin + user

    @api.post("/functions/validate")
    def validate(req: LatexIn) -> Validation:
        ltn = LatexToNumpy()
        if req.expr:
            try:
                mode, message = expr.classify(expr.angle_vars(req.latex, req.plot_type))
                if req.plot_type != "complex":
                    # classify speaks in z; the polar and real types name their own variables.
                    message = (
                        "Product term in k, plotted as |∏ term|^(-m)"
                        if mode == "term"
                        else "Expression, plotted as is"
                    )
            except ValueError as exc:
                return Validation(ok=False, message=str(exc))
            return Validation(
                ok=True,
                message=message,
                code=ltn.compile_term(expr.angle_vars(req.latex, req.plot_type)) if mode == "term" else "",
                mode=mode,
            )
        ok, message = ltn.validate(req.latex)
        return Validation(ok=ok, message=message, code=ltn.compile_term(req.latex) if ok else "")

    @api.post("/convert")
    def convert(req: LatexIn) -> list[dict]:
        """The formula written in the other coordinate system (polar <-> real)."""
        try:
            return expr.conversions(req.latex, req.plot_type)
        except ValueError as exc:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc

    @api.get("/user-functions")
    def list_user_functions() -> list[UserFunction]:
        return user_fns.all()

    def _reload() -> None:
        compute.load_user_functions([f.model_dump() for f in user_fns.all()])

    def _check(fn: UserFunctionIn) -> None:
        ok, message = LatexToNumpy().validate(fn.latex)
        if not ok:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, message)

    @api.post("/user-functions", status_code=status.HTTP_201_CREATED)
    def create_user_function(fn: UserFunctionIn) -> UserFunction:
        _check(fn)
        saved = user_fns.save(fn)
        _reload()
        return saved

    @api.put("/user-functions/{fn_id}")
    def update_user_function(fn_id: str, fn: UserFunctionIn) -> UserFunction:
        if fn_id not in {f.id for f in user_fns.all()}:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "No such function")
        _check(fn)
        saved = user_fns.save(fn, fn_id)
        _reload()
        return saved

    @api.delete("/user-functions/{fn_id}", status_code=status.HTTP_204_NO_CONTENT)
    def delete_user_function(fn_id: str) -> None:
        if not user_fns.delete(fn_id):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "No such function")
        _reload()

    def resolve(
        function: str, latex: str | None, plot_type: str = "complex"
    ) -> tuple[str, dict | None, str | None]:
        """(title, formula spec or None for a library id, latex to record)."""
        if function == "custom":
            if not latex:
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Custom plots need latex")
            try:
                return "Custom formula", expr.custom_spec(latex, plot_type), latex
            except ValueError as exc:
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc
        if function.startswith("lab:"):
            # lab:<id> is the shared lab; lab:<owner>/<name>#<id> is another collection
            repo, _, fid = function[4:].rpartition("#")
            known = not repo or repo in cols.repos
            row = expr.lab_row(cols.db(repo or cols.default), int(fid)) if known and fid.isdigit() else None
            if row is None:
                raise HTTPException(status.HTTP_404_NOT_FOUND, f"No lab formula {fid}")
            return f"Lab #{fid}: {row['name']}", expr.lab_spec(row), row["latex"]
        name = names().get(function)
        if name is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, f"No function {function}")
        return name, None, latex

    @api.post("/plots", status_code=status.HTTP_201_CREATED)
    async def create_plot(req: PlotRequest) -> Plot:
        name, formula, latex = resolve(req.function, req.latex, req.plot_type)
        req = req.model_copy(update={"latex": latex})
        async with render_lock:
            try:
                png = await renderer.render(req, name, [f.model_dump() for f in user_fns.all()], formula)
            except RenderStopped as exc:
                raise HTTPException(status.HTTP_409_CONFLICT, "Render stopped") from exc
            except Exception as exc:
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Render failed: {exc}") from exc
        return plots.add(png, name, req)

    @api.post("/grid")
    def plot_grid(req: PlotRequest) -> Response:
        """The same surface a matplotlib render draws, as raw floats for the GPU renderer."""
        name, formula, _ = resolve(req.function, req.latex, req.plot_type)
        try:
            return Response(surface_bytes(req, name, formula), media_type="application/octet-stream")
        except Exception as exc:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Grid failed: {exc}") from exc

    @api.post("/flux")
    def plot_flux(req: PlotRequest) -> dict:
        """Green's theorem at each integer for the plotted function: flux of ln|f| out of a small disk."""
        _, formula, _ = resolve(req.function, req.latex, req.plot_type)
        try:
            return integer_flux(req, formula)
        except Exception as exc:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Flux failed: {exc}") from exc

    async def _png(file: UploadFile) -> bytes:
        png = await file.read()
        if not png.startswith(b"\x89PNG"):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Not a PNG")
        return png

    @api.post("/plots/snapshot", status_code=status.HTTP_201_CREATED)
    async def save_snapshot(
        params: str = Form(...),
        file: UploadFile = File(...),  # noqa: B008
        grid: UploadFile | None = File(None),  # noqa: B008
    ) -> Plot:
        """A GPU render filed in the gallery: its PNG, and with `grid` (the `/grid` bytes) a live 3D plot."""
        try:
            req = PlotRequest.model_validate_json(params).model_copy(update={"renderer": "gpu"})
        except ValueError as exc:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc
        png = await _png(file)
        blob = None
        if grid is not None:
            try:
                blob = shrink_grid(await grid.read())
            except (ValueError, KeyError, TypeError) as exc:
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Bad grid: {exc}") from exc
        name, _, latex = resolve(req.function, req.latex, req.plot_type)
        return plots.add(png, name, req.model_copy(update={"latex": latex}), blob)

    @api.get("/plots/{plot_id}/grid")
    def saved_grid(plot_id: str) -> Response:
        """A GPU plot's stored grid, or the same grid recomputed from its params if the file is gone."""
        plot = plots.get(plot_id)
        if plot is None or plot.params.renderer != "gpu":
            raise HTTPException(status.HTTP_404_NOT_FOUND, "No GPU plot")
        blob = plots.grid(plot_id)
        if blob is None:
            name, formula, _ = resolve(plot.params.function, plot.params.latex, plot.params.plot_type)
            try:
                blob = surface_bytes(plot.params, name, formula)
            except Exception as exc:
                raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Grid failed: {exc}") from exc
        return Response(blob, media_type="application/octet-stream")

    @api.put("/plots/{plot_id}/view")
    async def save_view(
        plot_id: str,
        file: UploadFile = File(...),  # noqa: B008
        camera: str | None = Form(None),
    ) -> Plot:
        """Re-frames a GPU plot: a new thumbnail and the camera it reopens at."""
        try:
            cam = None if camera is None else [float(v) for v in json.loads(camera)]
            if cam is not None and len(cam) != 6:
                raise ValueError("camera needs 6 numbers")
        except (ValueError, TypeError) as exc:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc
        plot = plots.update_view(plot_id, await _png(file), cam)
        if plot is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "No such plot")
        return plot

    @api.post("/green")
    def green_theorem(req: green.GreenRequest) -> dict:
        return green.compute(req)

    @api.post("/plots/cancel")
    def cancel_plot() -> dict[str, bool]:
        return {"stopped": renderer.stop()}

    @api.get("/plots")
    def list_plots() -> list[Plot]:
        return plots.all()

    @api.get("/my-formulas")
    def list_my_formulas() -> list[MyFormula]:
        return my_formulas.all()

    @api.post("/my-formulas", status_code=status.HTTP_201_CREATED)
    def add_my_formula(f: MyFormulaIn) -> MyFormula:
        try:
            expr.custom_spec(f.latex, f.plot_type)
        except ValueError as exc:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc
        return my_formulas.add(f)

    @api.delete("/my-formulas/{fid}", status_code=status.HTTP_204_NO_CONTENT)
    def delete_my_formula(fid: str) -> None:
        if not my_formulas.delete(fid):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "No such formula")

    @api.get("/plots/{plot_id}/image")
    def plot_image(plot_id: str, thumb: bool = False) -> FileResponse:
        path = plots.thumb(plot_id) if thumb else plots.png(plot_id)
        if path is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "No such plot")
        return FileResponse(path, media_type="image/webp" if path.suffix == ".webp" else "image/png")

    @api.patch("/plots/{plot_id}")
    def update_plot(plot_id: str, meta: PlotMeta) -> Plot:
        """Favorite a plot or set which collections it's in."""
        plot = plots.update_meta(plot_id, meta)
        if plot is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "No such plot")
        return plot

    class CollectionName(BaseModel):
        name: str = Field(min_length=1, max_length=60)

    @api.get("/collections")
    def list_collections() -> list[Collection]:
        return plots.collections()

    @api.post("/collections")
    def add_collection(body: CollectionName) -> list[Collection]:
        return plots.add_collection(body.name)

    @api.put("/collections/{name}")
    def rename_collection(name: str, body: CollectionName) -> list[Collection]:
        return plots.rename_collection(name, body.name)

    @api.delete("/collections/{name}")
    def delete_collection(name: str) -> list[Collection]:
        return plots.delete_collection(name)

    @api.delete("/plots/{plot_id}", status_code=status.HTTP_204_NO_CONTENT)
    def delete_plot(plot_id: str) -> None:
        if not plots.delete(plot_id):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "No such plot")

    @api.post("/coefficients")
    async def coefficients(req: CoefficientsRequest) -> Coefficients:
        _, formula, _ = resolve(req.function, req.latex, req.plot_type)
        if formula is not None:
            fitted = await asyncio.to_thread(expr.fit, formula, req.xmin, req.xmax, req.ymin, req.ymax)
            if fitted is None:
                return Coefficients(m=None, beta=None, samples=0, note="too few finite samples, or flat")
            m, beta, samples = fitted
            return Coefficients(m=m, beta=beta, samples=samples, note=f"{samples}/225 pts")
        try:
            return await asyncio.to_thread(
                auto_coefficients, req.function, req.normalize, req.xmin, req.xmax, req.ymin, req.ymax
            )
        except ValueError as exc:
            # Library functions only: user functions have no scalar form to sample.
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(exc)) from exc

    return api
