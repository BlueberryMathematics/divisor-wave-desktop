"""Python: readable scalar NumPy/SciPy source (round-trips), and the vectorized source the renderer runs.

Parsing goes through the lab's `mathlab.python_to_sympy`, extended here with conditionals and comparisons.
"""

import ast
import re
import threading

import sympy as sp

from . import ir
from .printer import ATOM, InfixPrinter

_LOCK = threading.Lock()


class Printer(InfixPrinter):
    pow_op = "**"
    consts = {
        sp.pi: "np.pi",
        sp.E: "np.e",
        sp.I: "1j",
        sp.oo: "np.inf",
        sp.EulerGamma: "np.euler_gamma",
        sp.GoldenRatio: "((1 + np.sqrt(5)) / 2)",
    }
    funcs = {
        sp.sin: "np.sin",
        sp.cos: "np.cos",
        sp.tan: "np.tan",
        sp.sinh: "np.sinh",
        sp.cosh: "np.cosh",
        sp.tanh: "np.tanh",
        sp.asin: "np.arcsin",
        sp.acos: "np.arccos",
        sp.atan: "np.arctan",
        sp.exp: "np.exp",
        sp.log: "np.log",
        sp.floor: "np.floor",
        sp.ceiling: "np.ceil",
        sp.re: "np.real",
        sp.im: "np.imag",
        sp.arg: "np.angle",
        sp.conjugate: "np.conj",
        sp.sign: "np.sign",
        sp.gamma: "sps.gamma",
        sp.loggamma: "sps.loggamma",
        sp.zeta: "zeta",
        sp.erf: "sps.erf",
        sp.factorial: "sps.factorial",
        sp.cot: "cot",
        sp.sec: "sec",
        sp.csc: "csc",
        sp.Min: "min",
        sp.Max: "max",
    }

    def abs_(self, s):
        return f"abs({s})"

    def sqrt(self, s):
        return f"np.sqrt({s})"

    def ifelse(self, c, a, b):
        return f"({a} if {c} else {b})"

    def p(self, e):
        if isinstance(e, sp.Symbol) and e.name in ("lambda", "yield", "pass"):
            return e.name + "_", ATOM
        return super().p(e)

    def bigop(self, kind, var, lo, hi, body):
        bound = lambda s: s if s.lstrip("-").isdigit() else f"int({s})"  # noqa: E731
        top = f"{int(hi) + 1}" if hi.lstrip("-").isdigit() else f"{bound(hi)} + 1"
        fn = "np.prod" if kind == "prod" else "np.sum"
        return f"{fn}([{body} for {var} in range({bound(lo)}, {top})])"


def _nt_read():
    from .calls import NT

    return {
        "divisor_sigma": lambda n, k=1: NT["divisor_sigma"](n, k),
        "totient": NT["totient"],
        "mobius": NT["mobius"],
        "primepi": NT["primepi"],
        "prime": NT["prime"],
    }


_NT_READ = _nt_read()


def emit(e: sp.Expr, name: str = "f") -> str:
    from sympy.functions.combinatorial.numbers import divisor_sigma, mobius, primepi, totient

    from . import ir
    from .calls import PRIME

    ps = ir.params(e)
    names = {s.name for s in e.free_symbols}
    if not names & set(ir.GRID) and "n" in ps:  # an integer sequence a(n)
        sig = ", ".join(["n"] + [f"{p}=1.0" for p in ps if p != "n"])
    else:
        sig = ", ".join(["z"] + [f"{p}=1.0" for p in ps])
    pre = []
    if "x" in names:
        pre.append("    x = z.real")
    if "y" in names:
        pre.append("    y = z.imag")
    imports = ["import numpy as np", "import scipy.special as sps"]
    nt = sorted(c.__name__ for c in (divisor_sigma, totient, mobius, primepi, PRIME) if e.has(c))
    if nt:
        imports.append(f"from sympy import {', '.join(nt)}")
    return "\n".join(
        [
            *imports,
            "",
            "",
            f"def {name}({sig}):",
            *pre,
            f"    return {Printer()(e)}",
            "",
        ]
    )


def emit_numpy(e: sp.Expr, name: str = "f") -> str:
    """The vectorized form f(Z, X, Y, **params) the renderer compiles (mathlab's printer)."""
    import mathlab

    return mathlab.to_numpy_source(e, name)


def _extended():
    import mathlab

    class Py(mathlab.PyToSympy):
        def ex(self, n):
            if isinstance(n, ast.IfExp):
                return sp.Piecewise((self.ex(n.body), self.ex(n.test)), (self.ex(n.orelse), True))
            if isinstance(n, ast.Compare) and len(n.ops) == 1:
                a, b = self.ex(n.left), self.ex(n.comparators[0])
                ops = {
                    ast.Lt: sp.Lt,
                    ast.LtE: sp.Le,
                    ast.Gt: sp.Gt,
                    ast.GtE: sp.Ge,
                    ast.Eq: sp.Eq,
                    ast.NotEq: sp.Ne,
                }
                return ops[type(n.ops[0])](a, b)
            if isinstance(n, ast.BoolOp):
                return (sp.And if isinstance(n.op, ast.And) else sp.Or)(*[self.ex(v) for v in n.values])
            if isinstance(n, ast.UnaryOp) and isinstance(n.op, ast.Not):
                return sp.Not(self.ex(n.operand))
            last = mathlab._dotted(n.func).split(".")[-1] if isinstance(n, ast.Call) else ""
            if last in _NT_READ:
                return _NT_READ[last](*[self.ex(a) for a in n.args])
            if isinstance(n, ast.Call) and last in ("min", "max"):
                f = sp.Min if mathlab._dotted(n.func).endswith("min") else sp.Max
                return f(*[self.ex(a) for a in n.args])
            return super().ex(n)

    return mathlab, Py


def parse(src: str, func: str | None = None) -> sp.Expr:
    mathlab, Py = _extended()
    with _LOCK:
        orig = mathlab.PyToSympy
        mathlab.PyToSympy = Py
        try:
            e, _, _ = mathlab.python_to_sympy(src, func)
        finally:
            mathlab.PyToSympy = orig
    # The lab reader takes a def's first argument as z; a sequence a(n) keeps its n.
    name = re.escape(func) if func else r"\w+"
    sig = re.search(r"def\s+" + name + r"\s*\(\s*(\w+)", src)
    if sig and sig.group(1) == "n":
        e = e.xreplace({ir.Z: sp.Symbol("n")})
    return e
