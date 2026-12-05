"""Lean 4 / Mathlib: definitions and statements in Mathlib's names and notation.

Output is syntactic only: nothing here runs Lean, so nothing checks that it elaborates. Types are inferred
from the expression (ℕ for product indices and bounds, ℝ for x, y, parameters and |·|, ℂ for z and
anything touching it) and casts are inserted where a narrower value meets a wider context.

The reader takes back what the printer writes plus the common spellings (`∏ k in s, f`, `Complex.abs`).
"""

import re

import sympy as sp

from . import ir
from .printer import ATOM, MUL, POW, InfixPrinter
from .pseudolang import ParseError, Parser

N, ZZ, R, C = 0, 1, 2, 3  # ℕ ⊂ ℤ ⊂ ℝ ⊂ ℂ
TYPE = {N: "ℕ", ZZ: "ℤ", R: "ℝ", C: "ℂ"}
GREEK = {
    "alpha": "α",
    "beta": "β",
    "gamma": "γ",
    "delta": "δ",
    "epsilon": "ε",
    "theta": "θ",
    "kappa": "κ",
    "mu": "μ",
    "nu": "ν",
    "xi": "ξ",
    "rho": "ρ",
    "sigma": "σ",
    "tau": "τ",
    "phi": "φ",
    "chi": "χ",
    "psi": "ψ",
    "omega": "ω",
    "eta": "η",
    "iota": "ι",
}
UNGREEK = {v: k for k, v in GREEK.items()}
RESERVED = {"lambda": "lam", "fun": "fun_", "let": "let_", "have": "have_", "show": "show_", "at": "at_"}

# (complex name, real name or None)
FUNCS = {
    sp.sin: ("Complex.sin", "Real.sin"),
    sp.cos: ("Complex.cos", "Real.cos"),
    sp.tan: ("Complex.tan", "Real.tan"),
    sp.cot: ("Complex.cot", "Real.cot"),
    sp.sinh: ("Complex.sinh", "Real.sinh"),
    sp.cosh: ("Complex.cosh", "Real.cosh"),
    sp.tanh: ("Complex.tanh", "Real.tanh"),
    sp.exp: ("Complex.exp", "Real.exp"),
    sp.log: ("Complex.log", "Real.log"),
    sp.asin: ("Complex.arcsin", "Real.arcsin"),
    sp.acos: ("Complex.arccos", "Real.arccos"),
    sp.atan: ("Complex.arctan", "Real.arctan"),
    sp.gamma: ("Complex.Gamma", "Real.Gamma"),
    sp.zeta: ("riemannZeta", None),
    sp.arg: ("Complex.arg", None),
    sp.conjugate: ("(starRingEnd ℂ)", None),
    sp.sign: (None, "Real.sign"),
}


def _real_valued(e) -> bool:
    return isinstance(e, (sp.Abs, sp.re, sp.im, sp.arg))


class Printer(InfixPrinter):
    pow_op = " ^ "
    rels = {
        sp.StrictLessThan: "<",
        sp.LessThan: "≤",
        sp.StrictGreaterThan: ">",
        sp.GreaterThan: "≥",
        sp.Equality: "=",
        sp.Unequality: "≠",
    }

    def __init__(self, nat: frozenset = frozenset(), want=None):
        self.want = [want]
        self.nat = nat  # free symbols that are natural-number arguments (OEIS's n)

    # --- types
    def ty(self, e):  # noqa: C901
        from sympy.functions.combinatorial.numbers import divisor_sigma, mobius, primepi, totient

        from .calls import PRIME

        if isinstance(e, (divisor_sigma, totient, primepi, PRIME)):
            return N
        if isinstance(e, mobius):
            return ZZ
        if isinstance(e, sp.Symbol):
            if e == ir.Z:
                return C
            if e.is_integer or e.name in self.nat:
                return N
            return R
        if e is sp.I:
            return C
        if e in (sp.pi, sp.E, sp.EulerGamma, sp.GoldenRatio):
            return R
        if isinstance(e, sp.Number):
            return None
        if _real_valued(e):
            return R
        if isinstance(e, (sp.floor, sp.ceiling)):
            return ZZ
        if isinstance(e, (sp.gamma, sp.zeta, sp.loggamma)):
            return C if not (isinstance(e, sp.gamma) and self.ty(e.args[0]) in (None, N, ZZ, R)) else R
        if isinstance(e, (sp.Product, sp.Sum)):
            return self.ty(e.function)
        if isinstance(e, sp.Piecewise):
            ts = [self.ty(v) for v, _ in e.args]
            return max((t for t in ts if t is not None), default=None)
        if isinstance(e, sp.Pow) and e.exp == sp.Rational(1, 2):
            t = self.ty(e.base)
            return C if t == C else R
        if isinstance(e, sp.Pow) and not (e.exp.is_Integer and e.exp > 0) and self.ty(e.base) in (N, ZZ):
            return max(R, self.ty(e.exp) or R)
        if isinstance(e, sp.Mul) and any(
            isinstance(f, sp.Pow) and f.exp.could_extract_minus_sign() for f in e.args
        ):
            t = max((self.ty(a) for a in e.args if self.ty(a) is not None), default=None)
            return max(t if t is not None else R, R)  # division leaves ℕ/ℤ
        ts = [self.ty(a) for a in e.args if isinstance(a, sp.Basic) and not isinstance(a, sp.Tuple)]
        ts = [t for t in ts if t is not None]
        if isinstance(e, (sp.Rel, sp.And, sp.Or, sp.Not)):
            return None
        if isinstance(e, sp.Function) and ts:
            return max(max(ts), R)
        return max(ts) if ts else None

    def ctx(self):
        return self.want[-1]

    def p(self, e):
        want = self.ctx()
        t = self.ty(e)
        inner = max(t, want) if (t is not None and want is not None) else (want if t is None else t)
        if isinstance(e, (sp.Rel, sp.And, sp.Or, sp.Not)):
            inner = None
        self.want.append(inner)
        try:
            s, prec = self._p(e)
        finally:
            self.want.pop()
        # Only leaves are cast; compound nodes were printed in the wider type already (no ℕ subtraction).
        if t is not None and want is not None and t < want and _leaf(e):
            return f"({s} : {TYPE[want]})", ATOM
        return s, prec

    def _p(self, e):  # noqa: C901
        if isinstance(e, sp.Symbol):
            if e == ir.X:
                return "z.re", ATOM
            if e == ir.Y:
                return "z.im", ATOM
            return name_out(e.name), ATOM
        if e is sp.pi:
            return "Real.pi", ATOM
        if e is sp.E:
            return "Real.exp 1", ATOM
        if e is sp.I:
            return "Complex.I", ATOM
        if e is sp.EulerGamma:
            return "Real.eulerMascheroniConstant", ATOM
        if e is sp.GoldenRatio:
            return "Real.goldenRatio", ATOM
        if isinstance(e, sp.Rational) and not isinstance(e, sp.Integer):
            return f"{e.p} / {e.q}", MUL
        if isinstance(e, sp.Abs):
            self.want[-1] = C if self.ty(e.args[0]) == C else R
            return f"‖{self.p(e.args[0])[0]}‖", ATOM
        if isinstance(e, (sp.re, sp.im)):
            if e.args[0] == ir.Z:
                return f"z.{'re' if isinstance(e, sp.re) else 'im'}", ATOM
            self.want[-1] = C
            return f"({self.p(e.args[0])[0]}).{'re' if isinstance(e, sp.re) else 'im'}", ATOM
        if isinstance(e, (sp.floor, sp.ceiling)):
            self.want[-1] = R
            arg = self.p(e.args[0])[0]
            nat = "₊" if self.want[-2] == N else ""
            return (f"⌊{arg}⌋{nat}" if isinstance(e, sp.floor) else f"⌈{arg}⌉{nat}"), ATOM
        if isinstance(e, sp.loggamma):
            self.want[-1] = C
            return f"Complex.log (Complex.Gamma ({self.p(e.args[0])[0]}))", ATOM
        if e.func in FUNCS:
            cname, rname = FUNCS[e.func]
            real_args = all(self.ty(a) in (None, N, ZZ, R) for a in e.args)
            name = rname if rname and (real_args or cname is None) else cname
            self.want[-1] = R if name == rname else C
            return f"{name} ({', '.join(self.p(a)[0] for a in e.args)})", ATOM
        if isinstance(e, (sp.Min, sp.Max)):
            self.want[-1] = R
            args = " ".join(_atom(self.p(a)[0]) for a in e.args)
            # pinned to ℝ: an outer `(… : ℂ)` would otherwise elaborate max at ℂ, which has no order
            return f"({'min' if isinstance(e, sp.Min) else 'max'} {args} : ℝ)", ATOM
        nt = self._nt(e)
        if nt:
            return nt
        if isinstance(e, sp.Pow):
            return self.pow(e)
        return super().p(e)

    def _nt(self, e):
        from sympy.functions.combinatorial.numbers import divisor_sigma, mobius, primepi, totient

        from .calls import PRIME

        def arg(a):
            self.want.append(N)
            try:
                return self.p(a)[0]
            finally:
                self.want.pop()

        if isinstance(e, divisor_sigma):
            return f"ArithmeticFunction.sigma {arg(e.args[1])} {_atom(arg(e.args[0]))}", ATOM
        if isinstance(e, totient):
            return f"Nat.totient {_atom(arg(e.args[0]))}", ATOM
        if isinstance(e, mobius):
            return f"ArithmeticFunction.moebius {_atom(arg(e.args[0]))}", ATOM
        if isinstance(e, primepi):
            return f"Nat.primeCounting {_atom(arg(e.args[0]))}", ATOM
        if isinstance(e, PRIME):
            return f"Nat.nth Nat.Prime ({arg(e.args[0])} - 1)", ATOM
        return None

    # --- spellings
    def number(self, e):
        return repr(float(e))

    def abs_(self, s):
        return f"‖{s}‖"

    def sqrt(self, s):
        return f"Real.sqrt ({s})" if self.ctx() != C else f"({s}) ^ (1 / 2 : ℂ)"

    def ifelse(self, c, a, b):
        return f"if {c} then {a} else {b}"

    def logic(self, op):
        return {"and": "∧", "or": "∨", "not": "¬"}[op]

    def call(self, name, args):
        return f"{name} {' '.join(f'({a})' for a in args)}"

    def pow(self, e):
        b, x = e.base, e.exp
        if x == sp.Rational(1, 2):
            return self.sqrt(self.p(b)[0]), ATOM
        if x.could_extract_minus_sign() and (x.is_number or not isinstance(b, sp.Abs)):
            inv = b if x == -1 else sp.Pow(b, -x, evaluate=False)
            return f"1 / {self.wrap(inv, POW)}", MUL
        base = self.wrap(b, ATOM)
        if x.is_Integer or self.ty(x) == N:  # Monoid.npow: exponent stays ℕ
            self.want.append(N)
            try:
                xs = self.wrap(x, ATOM)
            finally:
                self.want.pop()
        else:
            xs = self.wrap(x, ATOM)
        return f"{base} ^ {xs}", POW

    def big(self, e):
        op = "∏" if isinstance(e, sp.Product) else "∑"
        body, prec = self.p(e.function)
        if prec < MUL:  # Mathlib reads a big-operator body at precedence 67, so `+`/`-` would escape it
            body = f"({body})"
        for var, lo, hi in e.limits:  # limits run innermost first
            self.want.append(N)
            try:
                los, his = self.p(lo)[0], self.p(hi)[0]
            finally:
                self.want.pop()
            los = f"({los} : ℕ)" if los.isdigit() and his.isdigit() else _atom(los)
            body = f"({op} {name_out(var.name)} ∈ Finset.Icc {los} {_atom(his)}, {body})"
        return body, ATOM

    def piecewise(self, e):
        s, _ = super().piecewise(e)
        return f"({s})", ATOM


def _leaf(e) -> bool:
    from sympy.functions.combinatorial.numbers import divisor_sigma, mobius, primepi, totient

    from .calls import PRIME

    if isinstance(e, (divisor_sigma, mobius, primepi, totient, PRIME)):
        return True
    return (
        isinstance(e, (sp.Symbol, sp.floor, sp.ceiling, sp.Abs, sp.re, sp.im, sp.arg))
        or e in (sp.pi, sp.E, sp.EulerGamma, sp.GoldenRatio)
        or (isinstance(e, sp.Function) and e.func in FUNCS)
        or isinstance(e, (sp.Min, sp.Max))
    )


def _atom(s: str) -> str:
    return s if re.fullmatch(r"[\w.₊⌊⌋⌈⌉]+|\(.*\)|⌊.*⌋₊?|⌈.*⌉₊?", s) else f"({s})"


def name_out(n: str) -> str:
    return GREEK.get(n, RESERVED.get(n, n))


_OPAQUE = {sp.erf: "erf"}  # no Mathlib definition yet: declared opaque so the def still elaborates


def _prepare(e: sp.Expr) -> sp.Expr:
    """Rewrite what Mathlib has no name for: sec/csc, complex arcsin/arccos and sign."""
    cplx = lambda a: Printer().ty(a) == C  # noqa: E731
    e = e.replace(lambda x: isinstance(x, sp.sec), lambda x: 1 / sp.cos(x.args[0]))
    e = e.replace(lambda x: isinstance(x, sp.csc), lambda x: 1 / sp.sin(x.args[0]))
    e = e.replace(
        lambda x: isinstance(x, (sp.asin, sp.acos)) and cplx(x.args[0]), lambda x: x.rewrite(sp.log)
    )
    return e.replace(
        lambda x: isinstance(x, sp.sign) and cplx(x.args[0]), lambda x: x.args[0] / sp.Abs(x.args[0])
    )


def _opaques(e: sp.Expr) -> str:
    decls = sorted(
        {_OPAQUE[f.func] for f in e.atoms(sp.Function) if f.func in _OPAQUE}
        | {f.func.__name__ for f in e.atoms(sp.core.function.AppliedUndef)}
    )
    return "".join(f"opaque {d} : ℂ → ℂ\n" for d in decls) + ("\n" if decls else "")


def emit(e: sp.Expr, name: str = "f") -> str:
    e = _prepare(e)
    ps = ir.params(e)
    grid = {s.name for s in e.free_symbols} & set(ir.GRID)
    if not grid and "n" in ps:  # an integer sequence a(n), the OEIS shape: n is ℕ, the value ℤ
        pr = Printer(nat=frozenset({"n"}), want=ZZ)
        rest = [p for p in ps if p != "n"]
        args = "(n : ℕ)" + (f" ({' '.join(name_out(p) for p in rest)} : ℝ)" if rest else "")
        t = max(pr.ty(e) or ZZ, ZZ)
        return (
            f"-- Lean 4 + Mathlib, syntactic only (not elaborated)\n{_opaques(e)}"
            f"noncomputable def {name} {args} : {TYPE[t]} :=\n  {pr(e)}\n"
        )
    pr = Printer()
    t = pr.ty(e)
    body = pr(e)
    args = "(z : ℂ)" + (f" ({' '.join(name_out(p) for p in ps)} : ℝ)" if ps else "")
    return (
        f"-- Lean 4 + Mathlib, syntactic only (not elaborated)\n{_opaques(e)}"
        f"noncomputable def {name} {args} : {TYPE[t if t is not None and t >= R else R]} :=\n  {body}\n"
    )


# ---------------------------------------------------------------- reader

_TOK = re.compile(
    r"\s*(?:(?P<num>\d+\.\d*(?:[eE][-+]?\d+)?|\d+(?:[eE][-+]?\d+)?)"
    r"|(?P<name>[A-Za-z_Ͱ-Ͽἀ-῿][\w.'Ͱ-Ͽ]*)"
    r"|(?P<op>\.re\b|\.im\b|⌋₊|⌉₊|:=|\.\.|<=|>=|==|!=|≤|≥|≠|∧|∨|¬|∏|∑|∈|‖|⌊|⌋|⌈|⌉|ℂ|ℝ|ℕ|ℤ|↑|π|[-+*/^()\[\],|<>=:]))"
)
_OPMAP = {"≤": "<=", "≥": ">=", "≠": "!=", "=": "==", "∧": "and", "∨": "or", "¬": "not"}

LEAN_FUNCS = {
    **{c: f for f, (c, _) in FUNCS.items()},
    **{r: f for f, (_, r) in FUNCS.items() if r},
    "Real.sqrt": sp.sqrt,
    "Complex.abs": sp.Abs,
    "abs": sp.Abs,
    "Complex.re": sp.re,
    "Complex.im": sp.im,
    "Real.logGamma": sp.loggamma,
    "Complex.logGamma": sp.loggamma,
    "Nat.factorial": sp.factorial,
    "Nat.nth": None,
    "Int.floor": sp.floor,
    "Nat.floor": sp.floor,
    "Int.ceil": sp.ceiling,
    "Nat.choose": sp.binomial,
    "min": sp.Min,
    "max": sp.Max,
    "starRingEnd": None,
}
LEAN_CONSTS = {
    "Real.pi": sp.pi,
    "π": sp.pi,
    "Complex.I": sp.I,
    "Real.eulerMascheroniConstant": sp.EulerGamma,
    "goldenRatio": sp.GoldenRatio,
    "Real.goldenRatio": sp.GoldenRatio,
    "true": sp.true,
    "false": sp.false,
    "True": sp.true,
    "False": sp.false,
}
_ARITY = {sp.binomial: 2, sp.Min: 2, sp.Max: 2}
_ARITY_BY_NAME = {"ArithmeticFunction.sigma": 2}


def _lean_nt():
    from .calls import NT

    return {
        "ArithmeticFunction.sigma": lambda k, n: NT["divisor_sigma"](n, k),
        "Nat.totient": NT["totient"],
        "ArithmeticFunction.moebius": NT["mobius"],
        "Nat.primeCounting": NT["primepi"],
    }


LEAN_FUNCS.update(_lean_nt())


def tokenize(src: str):
    src = re.sub(r"--[^\n]*", "", src)
    out, pos = [], 0
    src = src.rstrip()
    while pos < len(src):
        m = _TOK.match(src, pos)
        if not m or m.end() == pos:
            raise ParseError(f"unexpected {src[pos : pos + 12]!r} at {pos}")
        kind, val = m.lastgroup, m.group(m.lastgroup)
        if kind == "op":
            val = _OPMAP.get(val, val)
            if val in ("and", "or", "not", ".re", ".im"):
                kind = "name"
        out.append((kind, val))
        pos = m.end()
    out.append(("end", ""))
    return out


class Reader(Parser):
    consts = LEAN_CONSTS

    def name(self, val):
        if val in ("z.re", "Complex.re z"):
            return ir.X
        if val == "z.im":
            return ir.Y
        if val.endswith(".re") or val.endswith(".im"):
            base = self.name(val[:-3])
            return (sp.re if val.endswith(".re") else sp.im)(base)
        val = UNGREEK.get(val, {v: k for k, v in RESERVED.items()}.get(val, val))
        return super().name(val)

    def atom_arg(self):
        return self.expr(9)

    def prefix(self):  # noqa: C901
        kind, val = self.peek()
        if val == "(":
            self.next()
            e = self.expr(0)
            if self.at(":"):
                self.next()
                self.next()  # the type
            self.expect(")")
            return self.postfix(e)
        if val == "↑":
            self.next()
            return self.expr(9)
        if val == "‖":
            self.next()
            e = self.expr(0)
            self.expect("‖")
            return sp.Abs(e)
        if val in ("⌊", "⌈"):
            self.next()
            e = self.expr(0)
            self.next()  # the closing ⌋, ⌋₊, ⌉ or ⌉₊
            return sp.floor(e) if val == "⌊" else sp.ceiling(e)
        if val in ("∏", "∑"):
            self.next()
            var = UNGREEK.get(self.next()[1]) or self.t[self.i - 1][1]
            sep = self.next()[1]
            if sep not in ("∈", "in"):
                raise ParseError(f"expected ∈ after {var}, got {sep!r}")
            fs = self.next()[1]
            if fs not in ("Finset.Icc", "Finset.range"):
                raise ParseError(f"only Finset.Icc and Finset.range ranges are read, got {fs!r}")
            lo = self.atom_arg()
            hi = self.atom_arg() if fs == "Finset.Icc" else None
            if fs == "Finset.range":
                lo, hi = sp.Integer(0), lo - 1
            self.expect(",")
            self.bound.append(var)
            body = self.expr(0)
            self.bound.pop()
            return (sp.Product if val == "∏" else sp.Sum)(body, (ir.symbol(var, bound=True), lo, hi))
        if (
            kind == "name"
            and val in ("Complex.log",)
            and self.peek(1)[1] == "("
            and self.peek(2)[1] == "Complex.Gamma"
        ):
            self.next()
            self.expect("(")
            self.next()
            arg = self.atom_arg()
            self.expect(")")
            return sp.loggamma(arg)
        if kind == "name" and val == "Real.exp" and self.peek(1) == ("num", "1"):
            self.next()
            self.next()
            return sp.E
        if kind == "name" and val in LEAN_FUNCS:
            self.next()
            f = LEAN_FUNCS[val]
            if val == "Nat.nth" and self.peek()[1] == "Nat.Prime":
                self.next()
                from .calls import NT

                return NT["prime"](self.atom_arg() + 1)
            args = [self.atom_arg() for _ in range(_ARITY_BY_NAME.get(val, _ARITY.get(f, 1)))]
            return f(*args)
        if kind == "name" and val == "(starRingEnd":
            raise ParseError("conjugate is not read")
        return super().prefix()

    def postfix(self, e):
        while self.peek()[0] == "name" and self.peek()[1] in (".re", ".im"):
            e = (sp.re if self.next()[1] == ".re" else sp.im)(e)
        return e


def parse(src: str) -> sp.Expr:
    if ":=" in src:
        src = src.split(":=", 1)[1]
    src = src.replace("(starRingEnd ℂ)", "conj")
    return Reader(tokenize(src)).parse()
