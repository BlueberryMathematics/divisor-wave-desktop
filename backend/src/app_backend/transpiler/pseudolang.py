"""Pseudolang: a plain-ASCII notation for these formulas, read the way they're spoken.

    prod(k = 2 .. floor(x)) [ beta * x / k * sin(pi * z / k) ]
    |w|^(-m)          if re(z) < 2 then 0 else gamma(z)          sqrt(n), zeta(s), loggamma(z)

Grammar and examples are in docs/pseudolang.md.
"""

import re

import sympy as sp

from . import ir
from .printer import InfixPrinter

FUNCS = {
    "sin": sp.sin,
    "cos": sp.cos,
    "tan": sp.tan,
    "cot": sp.cot,
    "sec": sp.sec,
    "csc": sp.csc,
    "sinh": sp.sinh,
    "cosh": sp.cosh,
    "tanh": sp.tanh,
    "asin": sp.asin,
    "acos": sp.acos,
    "atan": sp.atan,
    "exp": sp.exp,
    "log": sp.log,
    "ln": sp.log,
    "sqrt": sp.sqrt,
    "abs": sp.Abs,
    "floor": sp.floor,
    "ceil": sp.ceiling,
    "re": sp.re,
    "im": sp.im,
    "arg": sp.arg,
    "conj": sp.conjugate,
    "sign": sp.sign,
    "gamma": sp.gamma,
    "loggamma": sp.loggamma,
    "zeta": sp.zeta,
    "erf": sp.erf,
    "factorial": sp.factorial,
    "binomial": sp.binomial,
    "min": sp.Min,
    "max": sp.Max,
    "tau": lambda n: _nt("tau")(n),
    "sigma": lambda n, k=1: _nt("divisor_sigma")(n, k),
    "phi": lambda n: _nt("totient")(n),
    "mobius": lambda n: _nt("mobius")(n),
    "primepi": lambda n: _nt("primepi")(n),
    "prime": lambda n: _nt("prime")(n),
}


def _nt(name):
    from .calls import NT

    return NT[name]


CONSTS = {
    "pi": sp.pi,
    "e": sp.E,
    "i": sp.I,
    "inf": sp.oo,
    "euler_gamma": sp.EulerGamma,
    "golden": sp.GoldenRatio,
    "nan": sp.nan,
    "true": sp.true,
    "false": sp.false,
}
KEYWORDS = {"if", "then", "else", "and", "or", "not", "prod", "sum", "where"}

_TOKEN = re.compile(
    r"\s*(?:(?P<num>\d+\.\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?|\d+(?:[eE][-+]?\d+)?)"
    r"|(?P<name>[A-Za-z_][A-Za-z_0-9]*)|(?P<op>\.\.|<=|>=|==|!=|[-+*/^()\[\],|<>=!]))"
)


class ParseError(ValueError):
    pass


def tokenize(src: str) -> list[tuple[str, str]]:
    src = re.sub(r"#[^\n]*", "", src)
    out, pos = [], 0
    src = src.rstrip()
    while pos < len(src):
        m = _TOKEN.match(src, pos)
        if not m or m.end() == pos:
            raise ParseError(f"unexpected {src[pos : pos + 12]!r} at {pos}")
        kind = m.lastgroup
        out.append((kind, m.group(kind)))
        pos = m.end()
    out.append(("end", ""))
    return out


class Parser:
    """Pratt parser. Subclassed by the Lean reader, which swaps tokens and a few prefix forms."""

    funcs = FUNCS
    consts = CONSTS

    def __init__(self, tokens):
        self.t, self.i, self.bound = tokens, 0, []

    def peek(self, k: int = 0):
        return self.t[min(self.i + k, len(self.t) - 1)]

    def next(self):
        tok = self.t[self.i]
        self.i += 1
        return tok

    def expect(self, val: str):
        tok = self.next()
        if tok[1] != val:
            raise ParseError(f"expected {val!r}, got {tok[1]!r}")
        return tok

    def at(self, val: str) -> bool:
        return self.peek()[1] == val and self.peek()[0] in ("op", "name")

    # binding powers
    INFIX = {
        "or": 1,
        "and": 2,
        "<": 4,
        "<=": 4,
        ">": 4,
        ">=": 4,
        "==": 4,
        "!=": 4,
        "+": 5,
        "-": 5,
        "*": 6,
        "/": 6,
        "^": 8,
    }

    def parse(self):
        e = self.expr(0)
        if self.peek()[0] != "end":
            raise ParseError(f"unexpected {self.peek()[1]!r}")
        return e

    def infix_op(self):
        kind, val = self.peek()
        if kind in ("op", "name") and val in self.INFIX:
            return val
        return None

    def expr(self, rbp: int):
        left = self.prefix()
        while True:
            op = self.infix_op()
            if op is None or self.INFIX[op] <= rbp:
                break
            self.next()
            left = self.apply(op, left)
        return left

    def apply(self, op, left):
        bp = self.INFIX[op]
        if op == "^":
            return sp.Pow(left, self.expr(bp - 1))  # right associative
        right = self.expr(bp)
        return {
            "+": lambda: left + right,
            "-": lambda: left - right,
            "*": lambda: left * right,
            "/": lambda: left / right,
            "<": lambda: sp.Lt(left, right),
            "<=": lambda: sp.Le(left, right),
            ">": lambda: sp.Gt(left, right),
            ">=": lambda: sp.Ge(left, right),
            "==": lambda: sp.Eq(left, right),
            "!=": lambda: sp.Ne(left, right),
            "and": lambda: sp.And(left, right),
            "or": lambda: sp.Or(left, right),
        }[op]()

    def name(self, val: str):
        if val in self.bound:
            return ir.symbol(val, bound=True)
        if val in self.consts:
            return self.consts[val]
        return ir.symbol(val)

    def prefix(self):  # noqa: C901
        kind, val = self.next()
        if kind == "num":
            return sp.Integer(val) if re.fullmatch(r"\d+", val) else sp.Float(val)
        if val == "-":
            return -self.expr(7)
        if val == "+":
            return self.expr(7)
        if val == "not":
            return sp.Not(self.expr(3))
        if val == "(":
            e = self.expr(0)
            self.expect(")")
            return e
        if val == "|":
            e = self.expr(0)
            self.expect("|")
            return sp.Abs(e)
        if val == "if":
            c = self.expr(0)
            self.expect("then")
            a = self.expr(0)
            self.expect("else")
            b = self.expr(0)
            return sp.Piecewise((a, c), (b, True))
        if val in ("prod", "sum"):
            return self.bigop(val)
        if kind == "name":
            if self.at("(") and val in self.funcs:
                return self.call(val)
            if self.at("(") and val not in self.bound and val not in self.consts and val not in ir.GRID:
                return self.call(val)
            return self.name(val)
        raise ParseError(f"unexpected {val!r}")

    def args(self):
        self.expect("(")
        out = []
        if not self.at(")"):
            out.append(self.expr(0))
            while self.at(","):
                self.next()
                out.append(self.expr(0))
        self.expect(")")
        return out

    def call(self, name):
        a = self.args()
        if name in self.funcs:
            return self.funcs[name](*a)
        return sp.Function(name)(*a)

    def bigop(self, kind):
        self.expect("(")
        var = self.next()[1]
        self.expect("=")
        lo = self.expr(0)
        self.expect("..")
        hi = self.expr(0)
        self.expect(")")
        self.expect("[")
        self.bound.append(var)
        body = self.expr(0)
        self.bound.pop()
        self.expect("]")
        op = sp.Product if kind == "prod" else sp.Sum
        return op(body, (ir.symbol(var, bound=True), lo, hi))


class Printer(InfixPrinter):
    def abs_(self, s):
        return f"|{s}|"

    def p(self, e):
        nt = _nt_print(e, self)
        return nt if nt else super().p(e)


def _nt_print(e, pr):
    """tau(n), sigma(n, k), phi(n), mobius(n), primepi(n): the number-theory names, shared by printers."""
    from sympy.functions.combinatorial.numbers import divisor_sigma, mobius, primepi, totient

    from .printer import ATOM

    if isinstance(e, divisor_sigma):
        n, k = (pr.p(a)[0] for a in e.args)
        return (pr.call("tau", [n]) if e.args[1] == 0 else pr.call("sigma", [n, k])), ATOM
    for cls, name in ((totient, "phi"), (mobius, "mobius"), (primepi, "primepi")):
        if isinstance(e, cls):
            return pr.call(name, [pr.p(e.args[0])[0]]), ATOM
    return None


def parse(src: str) -> sp.Expr:
    """An expression, optionally `name(z) = expr` and a trailing `where m = 1, beta = 2`."""
    body, _, where = src.partition(" where ")
    m = re.match(r"\s*[A-Za-z_]\w*\s*\([^)]*\)\s*=(?!=)", body)
    if m:
        body = body[m.end() :]
    e = Parser(tokenize(body)).parse()
    if where.strip():
        subs = {}
        for part in where.split(","):
            k, _, v = part.partition("=")
            subs[ir.symbol(k.strip())] = Parser(tokenize(v)).parse()
        e = e.subs(subs)
    return e


def emit(e: sp.Expr) -> str:
    return Printer()(e)
