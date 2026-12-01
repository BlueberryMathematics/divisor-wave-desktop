"""Maple, the `%p` programs in OEIS: `mul(sin(Pi*z/k), k = 2 .. floor(x))`.

Reads `mul`/`product`, `add`/`sum`, `piecewise`, `GAMMA`, `lnGAMMA`, `Zeta` and the numtheory names
OEIS uses, with or without the `numtheory[...]` prefix (`tau`, `sigma`, `phi`, `mobius`, `pi`, `ithprime`).
"""

import sympy as sp

from .calls import NT, CallPrinter, CallReader, Spec, rebind, tokenizer
from .pseudolang import ParseError

_F = {
    "sin": sp.sin,
    "cos": sp.cos,
    "tan": sp.tan,
    "cot": sp.cot,
    "sec": sp.sec,
    "csc": sp.csc,
    "sinh": sp.sinh,
    "cosh": sp.cosh,
    "tanh": sp.tanh,
    "arcsin": sp.asin,
    "arccos": sp.acos,
    "arctan": sp.atan,
    "exp": sp.exp,
    "ln": sp.log,
    "sqrt": sp.sqrt,
    "abs": sp.Abs,
    "floor": sp.floor,
    "ceil": sp.ceiling,
    "Re": sp.re,
    "Im": sp.im,
    "argument": sp.arg,
    "conjugate": sp.conjugate,
    "signum": sp.sign,
    "GAMMA": sp.gamma,
    "lnGAMMA": sp.loggamma,
    "Zeta": sp.zeta,
    "erf": sp.erf,
    "factorial": sp.factorial,
    "binomial": sp.binomial,
    "min": sp.Min,
    "max": sp.Max,
    "log": lambda a, b=None: sp.log(a) if b is None else sp.log(a, b),
    "ithprime": NT["prime"],
    **{
        f"{pre}{k}": v
        for pre in ("", "numtheory[")
        for k, v in (
            ("tau" + ("]" if pre else ""), NT["tau"]),
            ("phi" + ("]" if pre else ""), NT["totient"]),
            ("mobius" + ("]" if pre else ""), NT["mobius"]),
            ("sigma" + ("]" if pre else ""), lambda n, k=1: NT["divisor_sigma"](n, k)),
        )
    },
    "numtheory[pi]": NT["primepi"],
    "mul": "BIG",
    "product": "BIG",
    "add": "BIG",
    "sum": "BIG",
    "piecewise": "BIG",
}
_P = {
    sp.sin: "sin",
    sp.cos: "cos",
    sp.tan: "tan",
    sp.cot: "cot",
    sp.sec: "sec",
    sp.csc: "csc",
    sp.sinh: "sinh",
    sp.cosh: "cosh",
    sp.tanh: "tanh",
    sp.asin: "arcsin",
    sp.acos: "arccos",
    sp.atan: "arctan",
    sp.exp: "exp",
    sp.log: "ln",
    "sqrt": "sqrt",
    sp.Abs: "abs",
    sp.floor: "floor",
    sp.ceiling: "ceil",
    sp.re: "Re",
    sp.im: "Im",
    sp.arg: "argument",
    sp.conjugate: "conjugate",
    sp.sign: "signum",
    sp.gamma: "GAMMA",
    sp.loggamma: "lnGAMMA",
    sp.zeta: "Zeta",
    sp.erf: "erf",
    sp.factorial: "factorial",
    sp.binomial: "binomial",
    sp.Min: "min",
    sp.Max: "max",
    NT["totient"]: "numtheory[phi]",
    NT["mobius"]: "numtheory[mobius]",
    NT["primepi"]: "numtheory[pi]",
    NT["prime"]: "ithprime",
    "tau": "numtheory[tau]",
}

SPEC = Spec(
    name="Maple",
    funcs=_F,
    printed=_P,
    consts={
        "Pi": sp.pi,
        "I": sp.I,
        "infinity": sp.oo,
        "gamma": sp.EulerGamma,
        "true": sp.true,
        "false": sp.false,
    },
    printed_consts={
        sp.pi: "Pi",
        sp.E: "exp(1)",
        sp.I: "I",
        sp.oo: "infinity",
        sp.EulerGamma: "gamma",
        sp.GoldenRatio: "((1 + sqrt(5))/2)",
    },
    ops={"<>": "!=", "=": "=="},
    name_re=r"numtheory\[[A-Za-z]+\]|[A-Za-z_][A-Za-z_0-9]*",
)
tokenize = tokenizer(SPEC)


class Reader(CallReader):
    spec = SPEC

    def big(self, name):
        args = self.args()
        if name == "piecewise":
            pairs = [(args[i + 1], args[i]) for i in range(0, len(args) - 1, 2)]
            default = args[-1] if len(args) % 2 else sp.nan
            return sp.Piecewise(*pairs, (default, True))
        if len(args) != 2 or not (isinstance(args[1], tuple) and args[1][0] == "range"):
            raise ParseError(f"Maple: {name} needs (body, k = a .. b)")
        _, var, lo, hi = args[1]
        op = sp.Product if name in ("mul", "product") else sp.Sum
        return rebind(op(args[0], (sp.Symbol(var), lo, hi)), sp.Symbol(var))


class Printer(CallPrinter):
    spec = SPEC
    rels = {
        sp.StrictLessThan: "<",
        sp.LessThan: "<=",
        sp.StrictGreaterThan: ">",
        sp.GreaterThan: ">=",
        sp.Equality: "=",
        sp.Unequality: "<>",
    }

    def log2(self, x, base):
        return f"log[{base}]({x})"

    def p(self, e):
        from sympy.functions.combinatorial.numbers import divisor_sigma

        if isinstance(e, divisor_sigma) and e.args[1] != 0:
            return f"numtheory[sigma]({self.p(e.args[0])[0]}, {self.p(e.args[1])[0]})", 9
        return super().p(e)

    def bigop(self, kind, var, lo, hi, body):
        return f"{'mul' if kind == 'prod' else 'add'}({body}, {var} = {lo} .. {hi})"

    def piecewise(self, e):
        parts = []
        for val, cond in e.args:
            if cond == sp.true:
                parts.append(self.p(val)[0])
            else:
                parts += [self.p(cond)[0], self.p(val)[0]]
        return f"piecewise({', '.join(parts)})", 9


def parse(src: str) -> sp.Expr:
    src = src.split("->", 1)[1] if "->" in src else src  # a(n) -> ... or n -> ...
    src = src.split(":=", 1)[1] if ":=" in src else src
    return Reader(tokenize(src)).parse()


def emit(e: sp.Expr) -> str:
    return Printer()(e)
