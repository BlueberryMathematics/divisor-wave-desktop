"""Numeric checks for identities: both sides as small mpmath expressions, evaluated at sample points.

Expressions are parsed and checked against a whitelist before eval (no attributes, subscripts or
builtins), since identities can arrive from other machines through the lab repo.
"""

import ast
import contextlib
import copy
import functools
import json
import math
import threading
import time
from collections.abc import Callable
from functools import cache

import mpmath as mp

mp.mp.dps = 30


def _tau(n: int) -> int:
    n = int(n)
    return sum(1 for d in range(1, n + 1) if n % d == 0)


@cache
def _primes(limit: int) -> tuple[int, ...]:
    sieve = bytearray([1]) * (limit + 1)
    sieve[:2] = b"\x00\x00"
    for i in range(2, math.isqrt(limit) + 1):
        if sieve[i]:
            sieve[i * i :: i] = bytearray(len(sieve[i * i :: i]))
    return tuple(i for i, v in enumerate(sieve) if v)


def _isprime(n) -> bool:
    n = int(n)
    return n >= 2 and all(n % p for p in range(2, math.isqrt(n) + 1))


def _riemann_prodint(f, a, b, n=20000):
    """prod (f(x_k))^dx over a midpoint partition: the product integral's limit definition."""
    h = (mp.mpf(b) - a) / n
    return mp.exp(mp.fsum(mp.log(f(a + (k + mp.mpf(1) / 2) * h)) * h for k in range(n)))


def _nested_sqrt_sum(z, depth=80):
    v = mp.mpf(0)
    for _ in range(depth):
        v = mp.sqrt(z + v)
    return v


def _nested_sqrt_prod(z, depth=80):
    v = mp.mpf(1)
    for _ in range(depth):
        v = mp.sqrt(z * v)
    return v


def _viete_radicals(n=40):
    """sqrt(2)/2 * sqrt(2+sqrt(2))/2 * ... (n factors)."""
    a, out = mp.mpf(0), mp.mpf(1)
    for _ in range(n):
        a = mp.sqrt(2 + a)
        out *= a / 2
    return out


def _euler_product(s, limit=200000):
    return mp.fprod(1 / (1 - mp.mpf(p) ** (-s)) for p in _primes(int(limit)))


def _log_euler_sum(s, limit=200000):
    return mp.fsum(-mp.log(1 - mp.mpf(p) ** (-s)) for p in _primes(int(limit)))


def _z_x(s, x=20000):
    """Z_x(s) = prod_{n=2}^x 1/(1 - (1 - H(n)) n^-s), with H(n) = 1 at composites, 0 at primes."""
    return mp.fprod(1 / (1 - mp.mpf(p) ** (-s)) for p in _primes(int(x)))


def _eta_laplace(s, n=200000):
    """s * int_0^inf A(x) e^{-sx} dx, A(x) = sum_{n <= e^x} (-1)^(n-1)/n, integrated piece by piece."""
    total, a = mp.mpf(0), mp.mpf(0)
    for k in range(1, int(n) + 1):
        a += mp.mpf((-1) ** (k - 1)) / k
        total += a * (mp.mpf(k) ** (-s) - mp.mpf(k + 1) ** (-s))
    return total


def _green_flux(n, N=24, eps=0.35):
    from ..divisor.green import flux

    return flux(int(n), int(N), float(eps))


def _sign_product_M(x):
    """M(x) = prod_{n=2}^x ((-1)^n prod_{k=2}^x (-1)^k), computed term by term."""
    x = int(x)
    inner = 1
    for k in range(2, x + 1):
        inner *= (-1) ** k
    out = 1
    for n in range(2, x + 1):
        out *= (-1) ** n * inner
    return out


def _sign_product_L(x):
    out = 1
    for n in range(2, int(x) + 1):
        out *= (-1) ** n
    return out


def _H(n) -> int:
    """The paper's binary indicator: 1 at composites, 0 at primes."""
    return 0 if _isprime(n) else 1


def _divisor_wave_count(x):
    """lim_{N -> inf, N even} sum_{X >= 2} cos^N(pi x / X): 1 exactly when X divides x."""
    x = int(x)
    return sum(1 for X in range(2, x + 1) if x % X == 0)


def _seq(f, a, b):
    return [f(i) for i in range(int(a), int(b) + 1)]


NAMES: dict[str, object] = {
    "pi": mp.pi,
    "e": mp.e,
    "euler": mp.euler,
    "inf": mp.inf,
    "j": mp.j,
    "sin": mp.sin,
    "cos": mp.cos,
    "tan": mp.tan,
    "csc": mp.csc,
    "sec": mp.sec,
    "cot": mp.cot,
    "exp": mp.exp,
    "log": mp.log,
    "sqrt": mp.sqrt,
    "abs": abs,
    "re": mp.re,
    "im": mp.im,
    "gamma": mp.gamma,
    "rgamma": mp.rgamma,
    "loggamma": mp.loggamma,
    "factorial": mp.factorial,
    "zeta": mp.zeta,
    "altzeta": mp.altzeta,
    "nsum": mp.nsum,
    "nprod": mp.nprod,
    "fsum": mp.fsum,
    "fprod": mp.fprod,
    "quad": mp.quad,
    "diff": mp.diff,
    "floor": mp.floor,
    "tau": _tau,
    "isprime": _isprime,
    "H": _H,
    "riemann_prodint": _riemann_prodint,
    "nested_sqrt_sum": _nested_sqrt_sum,
    "nested_sqrt_prod": _nested_sqrt_prod,
    "viete_radicals": _viete_radicals,
    "euler_product": _euler_product,
    "log_euler_sum": _log_euler_sum,
    "Z_x": _z_x,
    "eta_laplace": _eta_laplace,
    "green_flux": _green_flux,
    "sign_M": _sign_product_M,
    "sign_L": _sign_product_L,
    "divisor_wave_count": _divisor_wave_count,
    "seq": _seq,
    "range": range,
    "int": int,
}

_ALLOWED = (
    ast.Expression,
    ast.BinOp,
    ast.UnaryOp,
    ast.Call,
    ast.Name,
    ast.Load,
    ast.Constant,
    ast.Lambda,
    ast.arguments,
    ast.arg,
    ast.List,
    ast.Tuple,
    ast.IfExp,
    ast.Compare,
    ast.operator,
    ast.unaryop,
    ast.cmpop,
    ast.keyword,
    ast.ListComp,
    ast.GeneratorExp,
    ast.comprehension,
    ast.Store,
)


class CheckError(ValueError):
    pass


def compile_expr(src: str, variables: set[str]) -> Callable[[dict], object]:
    try:
        tree = ast.parse(src, mode="eval")
    except SyntaxError as ex:
        raise CheckError(f"syntax: {ex.msg}") from ex
    bound = set(variables)
    for node in ast.walk(tree):
        if not isinstance(node, _ALLOWED):
            raise CheckError(f"not allowed in a check: {type(node).__name__}")
        if isinstance(node, ast.Lambda):
            bound |= {a.arg for a in node.args.args}
        if isinstance(node, ast.comprehension):
            if not isinstance(node.target, ast.Name):
                raise CheckError("comprehension targets must be plain names")
            bound.add(node.target.id)
        if isinstance(node, ast.Constant) and not isinstance(node.value, (int, float, complex)):
            raise CheckError("only numeric constants")
    for node in ast.walk(tree):
        if isinstance(node, ast.Name) and node.id not in NAMES and node.id not in bound:
            raise CheckError(f"unknown name {node.id!r}")
    code = compile(tree, "<identity>", "eval")
    # names go in globals so lambdas and comprehensions can see them
    return lambda env: eval(code, {"__builtins__": {}} | NAMES | env)  # noqa: S307 (whitelisted AST)


def _num(v):
    if isinstance(v, str):
        v = v.replace(" ", "")
        return mp.mpmathify(complex(v)) if "j" in v else mp.mpf(v)
    return mp.mpmathify(v)


def _diff(a, b) -> float:
    if isinstance(a, list) or isinstance(b, list):
        a, b = list(a), list(b)
        if len(a) != len(b):
            return math.inf
        return max((_diff(x, y) for x, y in zip(a, b, strict=True)), default=0.0)
    d = abs(_num(a) - _num(b))
    scale = max(1, abs(_num(b)))
    return float(d / scale)


def _fmt(v) -> str:
    if isinstance(v, list):
        return "[" + ", ".join(_fmt(x) for x in v[:16]) + (", …" if len(v) > 16 else "") + "]"
    return mp.nstr(_num(v), 12)


# mpmath's precision is process-global and nsum/nprod change it, so checks never run concurrently
_MP_LOCK = threading.RLock()


def _serial(fn):
    @functools.wraps(fn)
    def wrapped(*a, **kw):
        with _MP_LOCK:
            return fn(*a, **kw)

    return wrapped


_MEMO: dict[str, dict] = {}
_MEMO_MAX = 4096


def _memo(fn):
    """Same check, same answer: results are kept per process, keyed by the check's JSON."""

    @functools.wraps(fn)
    def wrapped(check, *args):
        key = json.dumps([fn.__name__, check, [str(a) for a in args]], sort_keys=True, default=str)
        if key not in _MEMO:
            if len(_MEMO) >= _MEMO_MAX:
                _MEMO.clear()
            _MEMO[key] = fn(check, *args)
        return copy.deepcopy(_MEMO[key])

    return wrapped


@_memo
@_serial
def run(check: dict) -> dict:
    """{"status": verified|failed|unverified, "max_error", "points": [...], "error"?}."""
    if not check or not check.get("lhs") or not check.get("rhs"):
        return {"status": "unverified", "max_error": None, "points": [], "error": "no numeric check"}
    points = check.get("points") or [{}]
    names = set().union(*(p.keys() for p in points))
    tol = float(check.get("tol", 1e-10))
    try:
        lhs, rhs = compile_expr(check["lhs"], names), compile_expr(check["rhs"], names)
    except CheckError as ex:
        return {"status": "unverified", "max_error": None, "points": [], "error": str(ex)}
    out, worst = [], 0.0
    for p in points:
        env = {k: _num(v) for k, v in p.items()}
        try:
            a, b = lhs(env), rhs(env)
            err = _diff(a, b)
            out.append(
                {"at": {k: str(v) for k, v in p.items()}, "lhs": _fmt(a), "rhs": _fmt(b), "error": err}
            )
        except Exception as ex:  # noqa: BLE001
            return {
                "status": "unverified",
                "max_error": None,
                "points": out,
                "error": f"{type(ex).__name__}: {ex}",
            }
        worst = max(worst, err)
    return {"status": "verified" if worst <= tol else "failed", "max_error": worst, "tol": tol, "points": out}


LINE_BUDGET = 6.0  # seconds
SAMPLE_BUDGET = 4.0  # seconds per fingerprint


def _default_line(check: dict) -> dict | None:
    """Without an explicit line: sweep the first variable across the span of its check points."""
    pts = check.get("points") or []
    if not pts or not pts[0]:
        return None
    var = next(iter(pts[0]))
    vals = [_num(p[var]) for p in pts if var in p]
    re = [mp.re(v) for v in vals]
    lo, hi = min(re), max(re)
    if hi - lo < 1e-9:
        lo, hi = lo - 1, hi + 1
    im = mp.im(vals[0])
    fixed = {k: v for k, v in pts[0].items() if k != var}
    if not im and all(mp.isint(v) for v in vals):
        lo, hi = int(lo), max(int(hi), int(lo) + 12)
        return {"var": var, "from": lo, "to": hi, "n": hi - lo + 1, "fixed": fixed, "integer": True}
    ends = (mp.mpc(lo, im), mp.mpc(hi, im)) if im else (lo, hi)
    return {"var": var, "from": ends[0], "to": ends[1], "n": 40, "fixed": fixed}


@_serial
def line(check: dict, budget: float = LINE_BUDGET) -> dict | None:
    """|LHS - RHS| (and both sides' real parts) along check["line"] = {var, from, to, n, fixed?}."""
    spec = (check.get("line") or _default_line(check)) if check else None
    if not spec:
        return None
    var, n = spec["var"], int(spec.get("n", 60))
    fixed = {k: _num(v) for k, v in (spec.get("fixed") or {}).items()}
    lhs = compile_expr(check["lhs"], {var, *fixed})
    rhs = compile_expr(check["rhs"], {var, *fixed})
    a, b = _num(spec["from"]), _num(spec["to"])
    if spec.get("integer"):
        n = min(n, int(b - a) + 1)
    started = time.monotonic()
    with contextlib.suppress(Exception):
        lhs(fixed | {var: a}), rhs(fixed | {var: a})
    # slow checks (nested sums) get fewer samples, so the detail view answers in seconds
    n = max(3, min(n, int(budget / max(time.monotonic() - started, 1e-6))))
    xs, errs, ls, rs = [], [], [], []
    for i in range(n):
        t = a + (b - a) * i / (n - 1)
        if spec.get("integer"):
            t = mp.mpf(round(t))
        try:
            lv, rv = _num(lhs(fixed | {var: t})), _num(rhs(fixed | {var: t}))
            errs.append(float(abs(lv - rv)))
            ls.append(float(mp.re(lv)))
            rs.append(float(mp.re(rv)))
        except Exception:  # noqa: BLE001
            errs.append(None)
            ls.append(None)
            rs.append(None)
        xs.append(float(mp.re(t)))
    return {"var": var, "x": xs, "error": errs, "lhs": ls, "rhs": rs}


def symbolic(spec: dict | None) -> dict | None:
    """SymPy simplify(lhs - rhs) == 0 for identities that carry a sympy form."""
    if not spec:
        return None
    import sympy as sp

    try:
        ns = {
            n: getattr(sp, n) for n in ("sin", "cos", "tan", "exp", "log", "gamma", "pi", "sqrt", "E", "csc")
        }
        z = sp.Symbol("z")
        lhs = sp.sympify(spec["lhs"], locals=ns | {"z": z})
        rhs = sp.sympify(spec["rhs"], locals=ns | {"z": z})
        d = sp.simplify(sp.gammasimp(sp.expand_trig(lhs - rhs)))
        return {"equal": d == 0, "residual": str(d)[:200]}
    except Exception as ex:  # noqa: BLE001
        return {"equal": None, "residual": f"{type(ex).__name__}: {ex}"[:200]}


@_memo
@_serial
def sample(check: dict, var: str | None, values: list) -> dict:
    """Both sides at var = each value, other variables at the first check point: {"lhs": [...], "rhs": [...]}.

    Values are complex or None where a side doesn't evaluate."""
    pts = check.get("points") or [{}]
    fixed = {k: _num(v) for k, v in pts[0].items() if k != var}
    names = set(fixed) | ({var} if var else set())
    out = {}
    started = time.monotonic()
    for side in ("lhs", "rhs"):
        f = compile_expr(check[side], names)
        vals = []
        for v in values if var else [None]:
            if time.monotonic() - started > SAMPLE_BUDGET:
                vals.append(None)  # out of time: the rest count as unknown, not as different
                continue
            try:
                r = _num(f(fixed | ({var: _num(v)} if var else {})))
                vals.append(complex(r) if mp.isfinite(r) else None)
            except Exception:  # noqa: BLE001
                vals.append(None)
        out[side] = vals
    return out
