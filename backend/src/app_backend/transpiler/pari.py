"""PARI/GP, the most common program in modern OEIS entries: `prod(k = 2, floor(x), sin(Pi*z/k))`.

Reads `prod`, `sum`, `if`, `lngamma`, `zeta` and the number-theory names (`numdiv`, `sigma`, `eulerphi`,
`moebius`, `primepi`, `prime`). Expression level: `for` loops and `vector(...)` aren't read.
"""

import sympy as sp

from .calls import NT, CallPrinter, CallReader, Spec, rebind, tokenizer
from .pseudolang import ParseError

_F = {
    "sin": sp.sin,
    "cos": sp.cos,
    "tan": sp.tan,
    "cotan": sp.cot,
    "sinh": sp.sinh,
    "cosh": sp.cosh,
    "tanh": sp.tanh,
    "asin": sp.asin,
    "acos": sp.acos,
    "atan": sp.atan,
    "exp": sp.exp,
    "log": sp.log,
    "sqrt": sp.sqrt,
    "abs": sp.Abs,
    "floor": sp.floor,
    "ceil": sp.ceiling,
    "real": sp.re,
    "imag": sp.im,
    "arg": sp.arg,
    "conj": sp.conjugate,
    "sign": sp.sign,
    "gamma": sp.gamma,
    "lngamma": sp.loggamma,
    "zeta": sp.zeta,
    "binomial": sp.binomial,
    "min": sp.Min,
    "max": sp.Max,
    "factorial": sp.factorial,
    "numdiv": NT["tau"],
    "eulerphi": NT["totient"],
    "moebius": NT["mobius"],
    "primepi": NT["primepi"],
    "prime": NT["prime"],
    "sigma": lambda n, k=1: NT["divisor_sigma"](n, k),
    "prod": "BIG",
    "sum": "BIG",
    "if": "BIG",
}
_P = {v: k for k, v in _F.items() if not isinstance(v, str) and k not in ("sigma",)}
_P.update({"sqrt": "sqrt", "tau": "numdiv"})

SPEC = Spec(
    name="PARI/GP",
    funcs=_F,
    printed=_P,
    consts={"Pi": sp.pi, "I": sp.I, "Euler": sp.EulerGamma, "oo": sp.oo},
    printed_consts={
        sp.pi: "Pi",
        sp.E: "exp(1)",
        sp.I: "I",
        sp.oo: "oo",
        sp.EulerGamma: "Euler",
        sp.GoldenRatio: "((1 + sqrt(5))/2)",
    },
    ops={"&&": "and", "||": "or", "!": "not", "!=": "!="},
)
tokenize = tokenizer(SPEC)


class Reader(CallReader):
    spec = SPEC

    def big(self, name):
        args = self.args()
        if name == "if":
            c, a, b = (args + [sp.Integer(0)])[:3]
            return sp.Piecewise((a, c), (b, True))
        if len(args) != 3 or not (isinstance(args[0], tuple) and args[0][0] == "bind"):
            raise ParseError(f"PARI/GP: {name} needs (k = a, b, body)")
        _, var, lo = args[0]
        op = sp.Product if name == "prod" else sp.Sum
        return rebind(op(args[2], (sp.Symbol(var), lo, args[1])), sp.Symbol(var))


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
        return f"log({x})/log({base})"

    def p(self, e):
        from sympy.functions.combinatorial.numbers import divisor_sigma

        if isinstance(e, divisor_sigma) and e.args[1] != 0:
            return f"sigma({self.p(e.args[0])[0]}, {self.p(e.args[1])[0]})", 9
        return super().p(e)

    def bigop(self, kind, var, lo, hi, body):
        return f"{kind}({var} = {lo}, {hi}, {body})"

    def ifelse(self, c, a, b):
        return f"if({c}, {a}, {b})"


def parse(src: str) -> sp.Expr:
    src = src.split("->", 1)[1] if "->" in src else src  # a(n) = ... or n -> ...
    src = src.split("=", 1)[1] if src.lstrip().startswith("a(") and "=" in src else src
    return Reader(tokenize(src)).parse()


def emit(e: sp.Expr) -> str:
    return Printer()(e)
