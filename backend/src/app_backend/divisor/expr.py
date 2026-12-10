"""Plots LaTeX that isn't in the library: typed by hand, or a formula from the lab db.

Two dialects reach here. A product term in k (what user functions store) goes through formula_bridge
and the library's |prod term|^{-m} wrapper; anything else is a whole expression and goes through the
lab's mathlab, which also understands lab rows whose LaTeX it can't parse via their stored sympy.
"""

import re
import sqlite3
from pathlib import Path
from typing import Literal

import numpy as np

from . import compute
from .formula_bridge import LatexToNumpy

Mode = Literal["term", "expr"]

# m and beta for a term with no defaults of its own, same as a new user function.
TERM_DEFAULTS = (0.0125, 0.054)

# A free k, not the k in \kappa or \ker.
_FREE_K = re.compile(r"(?<![\\A-Za-z])k(?![A-Za-z])")

# Polar plots write their angles as θ and φ; the parsers only know z, x and y. r = f(θ) evaluates with
# z = x = θ, and r = f(θ, φ) with x = θ, y = φ, so θ maps to x (real, so \lfloor\theta\rfloor works) and
# φ to y. (mathlab would read \phi as the golden ratio.)
_THETA = re.compile(r"\\(?:var)?theta(?![A-Za-z])|θ|ϑ")
_PHI = re.compile(r"\\(?:var)?phi(?![A-Za-z])|φ|ϕ")


def angle_vars(latex: str, plot_type: str = "complex") -> str:
    """`latex` with θ and φ rewritten to the variables a polar plot evaluates them as."""
    if plot_type in ("polar2d", "helix"):
        return _THETA.sub(" x ", latex)
    if plot_type == "polar3d":
        return _PHI.sub(" y ", _THETA.sub(" x ", latex))
    return latex


def classify(latex: str) -> tuple[Mode, str]:
    """Which dialect `latex` is, plus a status message. Raises ValueError when neither parses."""
    ok, message = LatexToNumpy().validate(latex)
    if ok and _FREE_K.search(latex) and "\\prod" not in latex and "\\sum" not in latex:
        return "term", "Product term in k, plotted as |∏ term|^(-m)"
    try:
        import mathlab

        mathlab.compile_expr(mathlab.latex_to_sympy(latex))
    except Exception as exc:  # noqa: BLE001 - any parser or compile failure is a validation message
        if ok:
            return "term", "Product term, plotted as |∏ term|^(-m)"
        raise ValueError(f"{type(exc).__name__}: {exc}") from exc
    return "expr", "Expression in z, plotted as is"


def custom_spec(latex: str, plot_type: str = "complex") -> dict:
    latex = angle_vars(latex, plot_type)
    mode, _ = classify(latex)
    return {"mode": mode, "latex": latex}


def lab_row(db: Path, fid: int) -> dict | None:
    if not db.exists():
        return None
    con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    try:
        row = con.execute(
            "SELECT id, name, latex, sympy, defaults FROM formulas WHERE id = ? AND kind != 'sequence'",
            (fid,),
        ).fetchone()
    finally:
        con.close()
    return dict(row) if row else None


def lab_spec(row: dict) -> dict:
    return {"mode": "lab", **row}


def _form(spec: dict) -> dict:
    import mathlab

    if spec["mode"] == "lab":
        import formula_db

        return formula_db.form_of(spec)
    return mathlab.resolve_formula(latex=spec["latex"])


def _term_grid(spec, normalize, X, Y, m, beta):
    term = LatexToNumpy().make_term_fn(spec["latex"])
    m = TERM_DEFAULTS[0] if m is None else m
    beta = TERM_DEFAULTS[1] if beta is None else beta

    def vec(Xc, Yc, m, beta, normalize):
        return compute._single(Xc, Yc, m, beta, normalize, lambda Z3, k, X3: term(Z3, k, X3, beta=beta))

    return compute._threaded_vec(vec, X, Y, m, beta, normalize)


def _expr_grid(spec, normalize, X, Y, m, beta):
    import mathlab
    import scipy.special

    form = _form(spec)
    f, _, _ = mathlab.compile_expr(form["expr"])
    overrides = {k: v for k, v in (("m", m), ("beta", beta)) if v is not None}
    vals, _ = mathlab.param_values(form, normalize, overrides)

    def vec(Xc, Yc, _m, _beta, normalize):
        Zc = Xc + 1j * Yc
        with np.errstate(all="ignore"):
            W = np.asarray(f(Zc, Xc, Yc, **vals), dtype=complex) * np.ones_like(Zc)
            if normalize == "Y":
                W = W / scipy.special.gamma(W)
        return W

    W = compute._threaded_vec(vec, X, Y, m, beta, normalize)
    # Real or |W| is decided over the whole grid, not per thread chunk.
    return mathlab.to_real(W, "auto")[0]


def compute_grid(spec, normalize, X, Y, m=None, beta=None, col_normalize=False, power_stretch=1.0):
    """Same contract as compute.compute_grid, for a spec from custom_spec / lab_spec."""
    grid = _term_grid if spec["mode"] == "term" else _expr_grid
    W = grid(spec, normalize, X, Y, m, beta)
    return compute.shape(np.where(np.isfinite(W), W, 0.0), col_normalize, power_stretch)


def fit(spec, xmin, xmax, ymin, ymax, n=15) -> tuple[float, float, int] | None:
    """m and beta from a coarse sample at m = beta = 1, the fit auto_coefficients does for the library."""
    xs = np.linspace(max(xmin + 0.5, 2.5), xmax - 0.5, n)
    ys = np.linspace(ymin + 0.5, ymax - 0.5, n)
    X, Y = np.meshgrid(xs, ys)
    if spec["mode"] == "term":
        with np.errstate(all="ignore"):
            raw = 1.0 / _term_grid(spec, "N", X, Y, 1.0, 1.0)
    else:
        raw = np.abs(_expr_grid(spec, "N", X, Y, 1.0, 1.0))
    ok = (raw > 0) & np.isfinite(raw)
    if ok.sum() < 10:
        return None
    logs = np.log(raw[ok])
    sigma = float(np.std(logs))
    if sigma < 1e-6:
        return None
    n_avg = float(np.mean(np.maximum(np.floor(X[ok]) - 1, 1)))
    m = float(np.clip(1 / sigma, 1e-4, 2.0))
    beta = float(np.clip(np.exp(float(np.mean(logs)) / n_avg), 1e-4, 2.0))
    return m, beta, int(ok.sum())


def conversions(latex: str, plot_type: str) -> list[dict]:
    """The formula in the other coordinate system: [{label, latex}]. Raises ValueError if it doesn't parse."""
    import mathlab
    import sympy as sp

    try:
        e = mathlab.latex_to_sympy(angle_vars(latex, plot_type))
    except Exception as exc:  # noqa: BLE001 - parser errors become a message
        raise ValueError(f"{type(exc).__name__}: {exc}") from exc
    x, y, z = mathlab.X, mathlab.Y, mathlab.Z
    r, th, ph = sp.Symbol("r", positive=True), sp.Symbol("theta", real=True), sp.Symbol("phi", real=True)
    X, Y, Zc = sp.Symbol("x", real=True), sp.Symbol("y", real=True), sp.Symbol("z", real=True)
    rho = sp.sqrt(X**2 + Y**2)
    def tex(v) -> str:
        return sp.latex(v, inv_trig_style="full").replace(r"\operatorname{atan}_{2}", r"\operatorname{atan2}")
    if plot_type == "real2d":
        g = e.subs({z: x, y: 0})
        return [
            {"label": "Polar, implicit", "latex": f"r\\sin\\theta = {tex(g.subs(x, r * sp.cos(th)))}"},
            {"label": "Polar, per point", "latex": f"r = {tex(sp.sqrt(x**2 + g**2))},\\quad \\theta = {tex(sp.atan2(g, x))}"},
        ]
    if plot_type == "helix":
        f = e.subs({z: th, x: th, y: 0})
        return [{"label": "Real, parametric", "latex": f"(x, y, z) = {tex(sp.Tuple(f * sp.cos(th), f * sp.sin(th), th))}"}]
    if plot_type == "polar2d":
        f = e.subs({z: th, x: th, y: 0})
        return [
            {"label": "Real, parametric", "latex": f"x = {tex(f * sp.cos(th))},\\quad y = {tex(f * sp.sin(th))}"},
            {"label": "Real, implicit", "latex": f"{tex(rho)} = {tex(f.subs(th, sp.atan2(Y, X)))}"},
        ]
    if plot_type == "real3d":
        sub = {x: r * sp.cos(th), y: r * sp.sin(th), z: r * sp.cos(th) + sp.I * r * sp.sin(th)}
        return [{"label": "Polar (cylindrical)", "latex": f"z = {tex(sp.simplify(e.subs(sub)))}"}]
    if plot_type == "polar3d":
        f = e.subs({x: th, y: ph, z: th + sp.I * ph})
        R = sp.sqrt(X**2 + Y**2 + Zc**2)
        return [
            {"label": "Real, parametric", "latex": f"(x, y, z) = {tex(sp.Tuple(f * sp.sin(th) * sp.cos(ph), f * sp.sin(th) * sp.sin(ph), f * sp.cos(th)))}"},
            {"label": "Real, implicit", "latex": f"{tex(R)} = {tex(f.subs({th: sp.acos(Zc / R), ph: sp.atan2(Y, X)}, simultaneous=True))}"},
        ]
    sub = {z: r * sp.exp(sp.I * th), x: r * sp.cos(th), y: r * sp.sin(th)}
    return [{"label": "Polar, z = re^{iθ}", "latex": f"f = {tex(e.subs(sub, simultaneous=True))}"}]
