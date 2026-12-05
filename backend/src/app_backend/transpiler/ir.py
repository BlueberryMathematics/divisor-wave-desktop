"""The shared intermediate form: SymPy expressions, with the plotter's symbol conventions.

z is the complex variable, x = Re z, y = Im z (real), product/sum indices are integers, and every other
free symbol is a parameter. Equivalence is numeric: both sides evaluated on the same sample points.
"""

import math

import numpy as np
import sympy as sp

Z = sp.Symbol("z")
X = sp.Symbol("x", real=True)
Y = sp.Symbol("y", real=True)
GRID = {"z": Z, "x": X, "y": Y}


def symbol(name: str, bound: bool = False) -> sp.Symbol:
    """The IR symbol for a name: the grid symbols, an integer index, or a parameter."""
    if name in GRID and not bound:
        return GRID[name]
    return sp.Symbol(name, integer=True) if bound else sp.Symbol(name)


def params(expr: sp.Expr) -> list[str]:
    bound = {
        lim[0]
        for node in sp.preorder_traversal(expr)
        if isinstance(node, (sp.Product, sp.Sum))
        for lim in node.limits
    }
    return sorted(s.name for s in expr.free_symbols if s not in GRID.values() and s not in bound)


# Off-integer points, so poles and zeros at integers don't decide a comparison.
SAMPLES = np.array(
    [
        2.37 + 0.21j,
        3.61 - 0.43j,
        4.13 + 0.77j,
        5.49 + 0.05j,
        6.83 - 0.31j,
        7.27 + 0.58j,
        2.91 - 0.66j,
        4.71 + 0.12j,
    ]
)


def evaluate(expr: sp.Expr, points=SAMPLES, values: dict | None = None) -> np.ndarray:
    """expr at each point. Parameters get fixed, distinct values (0.37, 0.381, ...) unless given."""
    import mathlab

    names = params(expr)
    vals = {p: 0.37 + 0.011 * i for i, p in enumerate(names)}
    vals.update(values or {})
    if _dependent_bounds(expr):
        try:
            return evaluate_loops(expr, points, vals)
        except Exception:  # noqa: BLE001 - something lambdify can't print: the slow, exact path
            return _evaluate_symbolic(expr, points, vals)
    try:
        f, _, _ = mathlab.compile_expr(expr)
    except ValueError:  # no vectorized translation (Piecewise, logic): evaluate symbolically per point
        return _evaluate_symbolic(expr, points, vals)
    out = []
    for p in np.atleast_1d(points):
        Zp = np.array([[complex(p)]])
        try:
            with np.errstate(all="ignore"):
                v = complex(np.asarray(f(Zp, Zp.real, Zp.imag, **vals)).ravel()[0])
        except (OverflowError, ZeroDivisionError, ValueError):
            v = complex("nan")
        out.append(v)
    return np.array(out)


def _dependent_bounds(expr) -> bool:
    """A bound that uses another index (k up to 2n): mathlab's NumPy printer nests those the wrong way."""
    bigs = list(expr.atoms(sp.Product, sp.Sum))
    idx = {lim[0] for b in bigs for lim in b.limits}
    return any((lim[1].free_symbols | lim[2].free_symbols) & idx for b in bigs for lim in b.limits)


_LAMBDAS: dict = {}


def _lambda(e, syms):
    key = (e, syms)
    if key not in _LAMBDAS:
        _LAMBDAS[key] = sp.lambdify(syms, e, modules=["scipy", "numpy"])
    return _LAMBDAS[key]


def _loops(e, env: dict, shape) -> np.ndarray:
    """e over every point at once; a product or sum loops its index, masked by each point's bounds."""
    if isinstance(e, (sp.Product, sp.Sum)):
        (v, lo, hi), rest = e.limits[-1], e.limits[:-1]
        body = type(e)(e.function, *rest) if rest else e.function
        lo_a = np.broadcast_to(np.real(_loops(lo, env, shape)), shape).astype(int)
        hi_a = np.broadcast_to(np.floor(np.real(_loops(hi, env, shape)) + 1e-9), shape).astype(int)
        prod = isinstance(e, sp.Product)
        acc = np.full(shape, 1 if prod else 0, dtype=complex)
        if hi_a.size and hi_a.max() >= lo_a.min():
            for k in range(int(lo_a.min()), int(hi_a.max()) + 1):
                inside = (lo_a <= k) & (k <= hi_a)
                with np.errstate(all="ignore"):
                    val = np.broadcast_to(_loops(body, env | {v: k}, shape), shape)
                    acc = np.where(inside, acc * val if prod else acc + val, acc)
        return acc
    bigs = e.atoms(sp.Product, sp.Sum)
    top = [b for b in bigs if not any(o != b and o.has(b) for o in bigs)]  # outermost only
    dummies = {sp.Dummy(f"b{i}"): b for i, b in enumerate(top)}
    rest = e.xreplace({b: d for d, b in dummies.items()})
    syms = tuple(sorted(rest.free_symbols, key=str))
    args = [_loops(dummies[s], env, shape) if s in dummies else env[s] for s in syms]
    with np.errstate(all="ignore"):
        return np.asarray(_lambda(rest, syms)(*args), dtype=complex)


def evaluate_loops(expr, points, vals: dict) -> np.ndarray:
    """Exact nesting (a bound may use an outer index), vectorised over the points; no mathlab."""
    pts = np.atleast_1d(np.asarray(points, dtype=complex))
    env = {Z: pts, X: pts.real, Y: pts.imag} | {sp.Symbol(k): v for k, v in vals.items()}
    expr = expr.xreplace({s: GRID[s.name] for s in expr.free_symbols if s.name in GRID})
    return np.broadcast_to(_loops(expr, env, pts.shape), pts.shape).copy()


def _evaluate_symbolic(expr, points, vals) -> np.ndarray:
    subs0 = {sp.Symbol(k): v for k, v in vals.items()}
    out = []
    for p in np.atleast_1d(points):
        p = complex(p)
        e = expr.xreplace(
            {**subs0, Z: sp.Float(p.real) + sp.I * sp.Float(p.imag), X: sp.Float(p.real), Y: sp.Float(p.imag)}
        )
        try:
            out.append(complex(e.doit().evalf()))
        except (TypeError, ValueError):
            out.append(complex("nan"))
    return np.array(out)


def equivalent(a: sp.Expr, b: sp.Expr, rtol: float = 1e-7, points=SAMPLES) -> tuple[bool, str]:
    """Numerically equal on the sample points (where both sides are finite)."""
    if params(a) != params(b):
        return False, f"parameters differ: {params(a)} vs {params(b)}"
    va, vb = evaluate(a, points), evaluate(b, points)
    ok = np.isfinite(va) & np.isfinite(vb)
    if ok.sum() < max(2, len(va) // 2):
        if np.array_equal(np.isfinite(va), np.isfinite(vb)) and not ok.any():
            return True, "both non-finite everywhere"
        return False, f"only {int(ok.sum())} finite sample points"
    scale = np.maximum(np.abs(va[ok]), np.abs(vb[ok]))
    err = np.abs(va[ok] - vb[ok]) / np.where(scale > 0, scale, 1)
    worst = float(err.max())
    return worst <= rtol, f"max relative error {worst:.2e}" if not math.isnan(worst) else "nan"
