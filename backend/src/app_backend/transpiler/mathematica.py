"""Mathematica / Wolfram Language, the `%t` programs in OEIS: `Product[Sin[Pi z/k], {k, 2, Floor[x]}]`.

Reads implicit multiplication (`Pi z`), `If`, `Piecewise`, `Log[b, x]` and the number-theory names OEIS
uses (`DivisorSigma`, `EulerPhi`, `MoebiusMu`, `PrimePi`, `Prime`).
"""

import sympy as sp

from .calls import NT, CallPrinter, CallReader, Spec, rebind, tokenizer
from .pseudolang import ParseError

_F = {
    "Sin": sp.sin,
    "Cos": sp.cos,
    "Tan": sp.tan,
    "Cot": sp.cot,
    "Sec": sp.sec,
    "Csc": sp.csc,
    "Sinh": sp.sinh,
    "Cosh": sp.cosh,
    "Tanh": sp.tanh,
    "ArcSin": sp.asin,
    "ArcCos": sp.acos,
    "ArcTan": sp.atan,
    "Exp": sp.exp,
    "Sqrt": sp.sqrt,
    "Abs": sp.Abs,
    "Floor": sp.floor,
    "Ceiling": sp.ceiling,
    "Re": sp.re,
    "Im": sp.im,
    "Arg": sp.arg,
    "Conjugate": sp.conjugate,
    "Sign": sp.sign,
    "Gamma": sp.gamma,
    "LogGamma": sp.loggamma,
    "Zeta": sp.zeta,
    "Erf": sp.erf,
    "Factorial": sp.factorial,
    "Binomial": sp.binomial,
    "Min": sp.Min,
    "Max": sp.Max,
    "EulerPhi": NT["totient"],
    "MoebiusMu": NT["mobius"],
    "PrimePi": NT["primepi"],
    "Prime": NT["prime"],
    "Log": lambda a, b=None: sp.log(a) if b is None else sp.log(b, a),
    "DivisorSigma": lambda k, n: NT["divisor_sigma"](n, k),
    "Product": "BIG",
    "Sum": "BIG",
    "If": "BIG",
    "Piecewise": "BIG",
    "Power": sp.Pow,
    "Times": sp.Mul,
    "Plus": sp.Add,
}
_P = {v: k for k, v in _F.items() if not isinstance(v, str) and k not in ("Power", "Times", "Plus")}
_P.update({sp.log: "Log", "sqrt": "Sqrt"})

SPEC = Spec(
    name="Mathematica",
    funcs=_F,
    printed=_P,
    consts={
        "Pi": sp.pi,
        "E": sp.E,
        "I": sp.I,
        "Infinity": sp.oo,
        "EulerGamma": sp.EulerGamma,
        "GoldenRatio": sp.GoldenRatio,
        "True": sp.true,
        "False": sp.false,
    },
    printed_consts={
        sp.pi: "Pi",
        sp.E: "E",
        sp.I: "I",
        sp.oo: "Infinity",
        sp.EulerGamma: "EulerGamma",
        sp.GoldenRatio: "GoldenRatio",
    },
    ops={"&&": "and", "||": "or", "!": "not", "!=": "!="},
    lb="[",
    rb="]",
    implicit_mul=True,
)
tokenize = tokenizer(SPEC)


class Reader(CallReader):
    spec = SPEC

    def big(self, name):
        if name in ("Product", "Sum"):
            args = self.args()
            body, iters = args[0], args[1:]
            op = sp.Product if name == "Product" else sp.Sum
            for it in reversed(iters):
                if not (isinstance(it, tuple) and it[0] == "list" and len(it[1]) in (2, 3)):
                    raise ParseError("Mathematica: iterators must be {k, max} or {k, min, max}")
                var, *bounds = it[1]
                lo, hi = (sp.Integer(1), bounds[0]) if len(bounds) == 1 else bounds
                body = rebind(op(body, (var, lo, hi)), var)
            return body
        args = self.args()
        if name == "If":
            c, a, b = args
            return sp.Piecewise((a, c), (b, True))
        pieces, default = args[0], (args[1] if len(args) > 1 else sp.nan)
        return sp.Piecewise(*[(it[1][0], it[1][1]) for it in pieces[1]], (default, True))


class Printer(CallPrinter):
    spec = SPEC
    rels = {
        sp.StrictLessThan: "<",
        sp.LessThan: "<=",
        sp.StrictGreaterThan: ">",
        sp.GreaterThan: ">=",
        sp.Equality: "==",
        sp.Unequality: "!=",
    }

    def logic(self, op):
        return {"and": "&&", "or": "||", "not": "!"}[op]

    def log2(self, x, base):
        return f"Log[{base}, {x}]"

    def p(self, e):
        from sympy.functions.combinatorial.numbers import divisor_sigma

        if isinstance(e, divisor_sigma):
            n, k = e.args
            return f"DivisorSigma[{self.p(k)[0]}, {self.p(n)[0]}]", 9
        return super().p(e)

    def bigop(self, kind, var, lo, hi, body):
        return f"{'Product' if kind == 'prod' else 'Sum'}[{body}, {{{var}, {lo}, {hi}}}]"

    def ifelse(self, c, a, b):
        return f"If[{c}, {a}, {b}]"


def parse(src: str) -> sp.Expr:
    src = src.split(":=", 1)[1] if ":=" in src else src
    return Reader(tokenize(src)).parse()


def emit(e: sp.Expr) -> str:
    return Printer()(e)
