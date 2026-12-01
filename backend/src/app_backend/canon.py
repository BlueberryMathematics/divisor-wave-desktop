"""Canonical forms and numeric fingerprints of formulas, for finding duplicates.

Shared by the formula dedupe (lab/dedupe.py) and the identities. Everything takes a SymPy expression
in the transpiler's conventions (transpiler/ir.py): z complex, x = Re z, y = Im z, integer indices,
any other free symbol a parameter.

- `canonical` / `canon_key`: the expression with every parameter set to 1 (so β and m choices don't
  matter), float coefficients dropped, products and moduli split into sorted factors, and indices
  renamed by nesting depth. Equal keys mean the same formula up to those choices.
- `fingerprint`: values at fixed off-integer points plus the order of the zero or pole at each integer
  2..60, both with parameters at 1.
- `relation`: whether two fingerprints are the same function, a constant multiple (|f| = c |g|) or a
  power (|f| = c |g|^a) of one another.
"""

import hashlib
import math

import numpy as np
import sympy as sp

from .transpiler import ir

INTEGERS = np.arange(2, 61)
_DELTA = 1e-6  # z = n + δ and n + 2δ: floor(x) is still n, and the ratio gives the local order
POINTS = np.concatenate([ir.SAMPLES, INTEGERS + _DELTA, INTEGERS + 2 * _DELTA]).astype(complex)
_NS = len(ir.SAMPLES)


def _bound(expr) -> set:
    return {lim[0] for b in expr.atoms(sp.Product, sp.Sum) for lim in b.limits}


def normalize(expr: sp.Expr) -> sp.Expr:
    """Grid symbols by name (other readers make plain x, y), every parameter set to 1."""
    expr = sp.sympify(expr)
    grid = {s: ir.GRID[s.name] for s in expr.free_symbols if s.name in ir.GRID}
    expr = expr.xreplace(grid)
    bound = _bound(expr)
    ps = {s: sp.Integer(1) for s in expr.free_symbols if s not in ir.GRID.values() and s not in bound}
    return expr.xreplace(ps)


def _drop_float_coeffs(e):
    return e.replace(
        lambda x: x.is_Mul and x.args and x.args[0].is_Float,
        lambda x: x.func(*x.args[1:]),
    )


def _split(e):
    """∏(f·g) → ∏f·∏g, |a·b| → |a|·|b|, (a·b)^p → a^p·b^p: factor order stops mattering."""
    e = e.replace(
        lambda x: isinstance(x, sp.Product) and x.function.is_Mul,
        lambda x: sp.Mul(*[sp.Product(f, *x.limits) for f in x.function.args]),
    )
    e = e.replace(
        lambda x: isinstance(x, sp.Abs) and x.args[0].is_Mul, lambda x: sp.Mul(*map(sp.Abs, x.args[0].args))
    )
    return sp.expand_power_base(e, force=True)


def _rename_indices(e, depth=0):
    if isinstance(e, (sp.Product, sp.Sum)):
        lims, sub = [], {}
        for j, (v, lo, hi) in enumerate(e.limits):
            new = sp.Symbol(f"i{depth}_{j}", integer=True)
            sub[v] = new
            lims.append(
                (new, _rename_indices(lo.xreplace(sub), depth), _rename_indices(hi.xreplace(sub), depth))
            )
        body = _rename_indices(e.function.xreplace(sub), depth + 1)
        return type(e)(body, *lims)
    if not e.args:
        return e
    return e.func(*[_rename_indices(a, depth) for a in e.args])


def canonical(expr: sp.Expr) -> sp.Expr:
    e = _drop_float_coeffs(normalize(expr))
    for _ in range(3):  # splitting can expose new products of products
        nxt = _split(e)
        if nxt == e:
            break
        e = nxt
    return _rename_indices(e)


def canon_key(expr: sp.Expr) -> str:
    return hashlib.sha1(sp.srepr(canonical(expr)).encode()).hexdigest()[:16]


def _values(e: sp.Expr) -> np.ndarray:
    import mathlab

    if not ir._dependent_bounds(e):
        try:
            f, _, _ = mathlab.compile_expr(e)
            Zp = POINTS[None, :]
            with np.errstate(all="ignore"):
                return np.asarray(f(Zp, Zp.real, Zp.imag), dtype=complex).reshape(-1)[: len(POINTS)]
        except Exception:  # noqa: BLE001 - fall through to the slow path
            pass
    return ir.evaluate(e, POINTS)


def fingerprint(expr: sp.Expr) -> dict:
    """{"values": [[re, im]] at the sample points, "orders": zero (+) / pole (-) order at 2..60, "hash"}."""
    w = _values(normalize(expr))
    if w.shape != POINTS.shape:
        w = np.broadcast_to(w, POINTS.shape)
    vals = w[:_NS]
    a, b = np.abs(w[_NS : _NS + len(INTEGERS)]), np.abs(w[_NS + len(INTEGERS) :])
    with np.errstate(all="ignore"):
        orders = np.log(b / a) / math.log(2)
    orders = [round(float(o), 1) if np.isfinite(o) else None for o in orders]
    parts = ["nan" if not np.isfinite(v) else f"{v.real:.6e},{v.imag:.6e}" for v in vals]
    return {
        "values": [[float(v.real), float(v.imag)] for v in vals],
        "orders": orders,
        "hash": hashlib.sha1("|".join(parts).encode()).hexdigest()[:16],
    }


def signature(fp: dict) -> str:
    """Zero/pole pattern on 2..60, up to an exponent: the bucket near-duplicates are looked for in."""
    o = [0.0 if v is None else v for v in fp["orders"]]
    first = next((v for v in o if abs(v) > 0.05), 0.0)
    s = 1 / abs(first) if first else 1.0
    if first < 0:
        s = -s
    return ",".join(f"{v * s:.1f}" for v in o)


def log_abs(fp: dict) -> np.ndarray:
    v = np.array([complex(*p) for p in fp["values"]])
    with np.errstate(all="ignore"):
        return np.log(np.abs(v))


def relation(a: dict, b: dict, tol: float = 1e-6) -> dict | None:
    """How a relates to b: same, |a| = c|b| (scaled) or |a| = c|b|^p (power); None if neither."""
    la, lb = log_abs(a), log_abs(b)
    ok = np.isfinite(la) & np.isfinite(lb)
    if ok.sum() < 5 or np.ptp(lb[ok]) < 1e-3:
        return None
    va = np.array([complex(*p) for p in a["values"]])[ok]
    vb = np.array([complex(*p) for p in b["values"]])[ok]
    if np.allclose(va, vb, rtol=1e-7, atol=0):
        return {"how": "same", "factor": 1.0, "exponent": 1.0}
    p, c = np.polyfit(lb[ok], la[ok], 1)
    resid = np.max(np.abs(la[ok] - (c + p * lb[ok])))
    if resid > tol * (1 + np.max(np.abs(la[ok]))):
        return None
    ord_a = np.array([0.0 if v is None else v for v in a["orders"]])
    ord_b = np.array([0.0 if v is None else v for v in b["orders"]])
    if np.max(np.abs(ord_a - p * ord_b)) > 0.3:  # zeros and poles must line up too
        return None
    how = "scaled" if abs(p - 1) < 1e-6 else "power"
    return {"how": how, "factor": float(math.exp(c)), "exponent": float(round(p, 6))}


# ---------------------------------------------------------------- families

FAMILIES = {
    "semiprime": "Semiprime sieve: a trig factor over two indices (πz / kn)",
    "prime-power": "Prime-power sieve: πz / k², k³, k^β",
    "viete": "Viète / geometric: πz / 2^k, 3^k, φ^k",
    "riesz": "Riesz: the index in the numerator (πkz)",
    "factorial": "Factorial scale: πz / k!",
    "log": "Log scale: πz log k / k",
    "weierstrass": "Weierstrass: ∏(1 − z² / k²n²) and kin",
    "divisor": "Divisor sieve: πz / k",
    "special": "Special functions: Γ, ζ, log Γ with no sieve",
    "series": "Other sums",
    "other": "Other products",
}
_ORDER = list(FAMILIES)
_TRIG = (sp.sin, sp.cos, sp.tan, sp.cot, sp.sec, sp.csc, sp.sinh, sp.cosh, sp.tanh)


def _arg_shape(a, bound) -> str | None:
    num, den = sp.fraction(sp.together(a))
    lift = [f for f in sp.Mul.make_args(num) if f.is_Pow and f.exp.could_extract_minus_sign()]  # 2**(-k)
    num, den = num / sp.Mul(*lift), den * sp.Mul(*[1 / f for f in lift])
    in_num, in_den = num.free_symbols & bound, den.free_symbols & bound
    if any(
        f.as_base_exp()[0].is_number and f.as_base_exp()[1].free_symbols & bound
        for f in sp.Mul.make_args(num)
    ):
        return "viete"  # (1/2)^k
    if not in_den:
        return "riesz" if in_num else None
    if len(in_den) >= 2 or any(p.is_Mul and len(p.free_symbols & bound) >= 2 for p in sp.Mul.make_args(den)):
        return "semiprime"
    for f in sp.Mul.make_args(den):
        b, ex = f.as_base_exp()
        if b.is_number and ex.free_symbols & bound:
            return "viete"
        if b in bound and ex != 1:
            return "prime-power"
        if isinstance(f, sp.factorial):
            return "factorial"
    if any(isinstance(g, sp.log) and g.free_symbols & bound for g in sp.preorder_traversal(num)):
        return "log"
    return "divisor"


def family(expr: sp.Expr) -> str:
    """One structural family, the most specific shape found (see FAMILIES)."""
    e = sp.sympify(expr)
    e = e.xreplace({s: ir.GRID[s.name] for s in e.free_symbols if s.name in ir.GRID})
    bound = _bound(e)
    found = set()
    for f in e.atoms(*_TRIG):
        if (f.args[0].has(ir.Z) or f.args[0].has(ir.X)) and (s := _arg_shape(f.args[0], bound)):
            found.add(s)
    for p in e.atoms(sp.Product):
        body = p.function
        if (
            body.has(ir.Z)
            and any(
                isinstance(t, sp.Pow) and t.base in (ir.Z,) and t.exp == 2
                for t in sp.preorder_traversal(body)
            )
            and not body.atoms(*_TRIG)
        ):
            found.add("weierstrass")
    if not found:  # no trig sieve: the z-terms of exp(-u²) and 1 - u² bodies carry the same shapes
        for big in e.atoms(sp.Product, sp.Sum):
            terms = [a for f in e.atoms(sp.exp) if big.function.has(f) for a in [f.args[0]]]
            terms += [t for t in sp.Add.make_args(big.function) if t.has(ir.Z)]
            for t in terms:
                if t.has(ir.Z) and t.free_symbols & bound:
                    u = sp.powdenest(sp.sqrt(t), force=True) if t.has(ir.Z**2) else t
                    if s := _arg_shape(u, bound):
                        found.add(s)
    if not found:
        if e.atoms(sp.gamma, sp.zeta, sp.loggamma):
            found.add("special")
        elif e.atoms(sp.Sum):
            found.add("series")
        else:
            found.add("other")
    return min(found, key=_ORDER.index)
