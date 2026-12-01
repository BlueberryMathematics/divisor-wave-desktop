"""Table-driven reader and printer for the call-style languages OEIS programs come in (Mathematica,
Maple, PARI/GP). Each language module fills in a `Spec`: names, constants, operators and how a
product, sum or conditional is spelled. Expression level only: loops and statements aren't read.
"""

import re
from dataclasses import dataclass, field

import sympy as sp
from sympy.functions.combinatorial.numbers import divisor_sigma, mobius, primepi, totient

from . import ir
from .printer import ATOM, InfixPrinter
from .pseudolang import ParseError, Parser


class PRIME(sp.Function):  # noqa: N801 - the n-th prime; SymPy's prime() is a plain function, not a node
    @classmethod
    def eval(cls, n):
        if n.is_Integer and n > 0:
            return sp.Integer(sp.prime(int(n)))
        return None


PRIME.__name__ = "prime"


def tau(n):
    return divisor_sigma(n, 0)


@dataclass
class Spec:
    name: str
    funcs: dict  # source name -> callable building the IR
    printed: dict  # IR class -> source name
    consts: dict  # source name -> IR constant
    printed_consts: dict  # IR constant -> source text
    ops: dict = field(default_factory=dict)  # source operator -> pseudolang operator
    rels: dict = field(default_factory=dict)
    lb: str = "("
    rb: str = ")"
    implicit_mul: bool = False
    name_re: str = r"[A-Za-z_][A-Za-z_0-9]*"


def tokenizer(spec: Spec):
    ops = sorted(spec.ops, key=len, reverse=True)
    extra = "|".join(re.escape(o) for o in ops)
    pat = re.compile(
        r"\s*(?:(?P<num>\d+\.\d*(?:[eE][-+]?\d+)?|\.\d+|\d+(?:[eE][-+]?\d+)?)"
        rf"|(?P<name>{spec.name_re})"
        rf"|(?P<op>{extra + '|' if extra else ''}\.\.|<=|>=|==|!=|[-+*/^()\[\]{{}},|<>=!;:]))"
    )

    def tokenize(src: str):
        src = re.sub(r"(?m)(\\\\.*$|#.*$|\(\*.*?\*\))", "", src).strip().rstrip(";")
        out, pos = [], 0
        while pos < len(src):
            m = pat.match(src, pos)
            if not m or m.end() == pos:
                raise ParseError(f"{spec.name}: unexpected {src[pos : pos + 12]!r}")
            kind, val = m.lastgroup, m.group(m.lastgroup)
            if kind == "op" and val in spec.ops:
                val = spec.ops[val]
                if val in ("and", "or", "not"):
                    kind = "name"
            out.append((kind, val))
            pos = m.end()
        out.append(("end", ""))
        return out

    return tokenize


class CallReader(Parser):
    spec: Spec

    @property
    def consts(self):
        return self.spec.consts

    def expr(self, rbp):
        left = self.prefix()
        while True:
            op = self.infix_op()
            if op is None and self.spec.implicit_mul and rbp < 6 and self._starts_atom():
                left = left * self.expr(6)
                continue
            if op is None or self.INFIX[op] <= rbp:
                break
            self.next()
            left = self.apply(op, left)
        return left

    def _starts_atom(self):
        kind, val = self.peek()
        return (
            kind == "num"
            or (kind == "name" and val not in self.INFIX and val not in ("then", "else"))
            or val == "("
        )

    def args(self):
        self.expect(self.spec.lb)
        out = []
        if not self.at(self.spec.rb):
            out.append(self.item())
            while self.at(","):
                self.next()
                out.append(self.item())
        self.expect(self.spec.rb)
        return out

    def item(self):
        """An argument: an expression, a list {a, b, c}, or a binding `k = a .. b`."""
        if self.at("{"):
            self.next()
            items = [self.item()]
            while self.at(","):
                self.next()
                items.append(self.item())
            self.expect("}")
            return ("list", items)
        if (
            self.peek()[0] == "name"
            and self.peek(1)[1] in ("=", "==")
            and self.spec.name in ("Maple", "PARI/GP")
        ):
            var = self.next()[1]
            self.next()
            lo = self.expr(4)
            if self.at(".."):
                self.next()
                return ("range", var, lo, self.expr(0))
            return ("bind", var, lo)
        return self.expr(0)

    def prefix(self):
        kind, val = self.peek()
        if kind == "name" and self.peek(1)[1] == self.spec.lb and val not in self.bound:
            self.next()
            return self.call(val)
        return super().prefix()

    def call(self, name):
        f = self.spec.funcs.get(name)
        if f == "BIG":
            return self.big(name)
        args = self.args()
        if f is None:
            if any(isinstance(a, tuple) for a in args):
                raise ParseError(f"{self.spec.name}: can't read {name}{self.spec.lb}...{self.spec.rb}")
            return sp.Function(name)(*args)
        try:
            return f(*args)
        except TypeError as exc:
            raise ParseError(f"{self.spec.name}: {name} takes other arguments ({exc})") from None

    def big(self, name):  # language modules override
        raise NotImplementedError

    def bind_body(self, var, read_body):
        self.bound.append(var)
        try:
            return read_body()
        finally:
            self.bound.pop()


class CallPrinter(InfixPrinter):
    spec: Spec

    @property
    def funcs(self):
        return self.spec.printed

    @property
    def consts(self):
        return self.spec.printed_consts

    def call(self, name, args):
        return f"{name}{self.spec.lb}{', '.join(args)}{self.spec.rb}"

    def abs_(self, s):
        return self.call(self.spec.printed[sp.Abs], [s])

    def sqrt(self, s):
        return self.call(self.spec.printed["sqrt"], [s])

    def p(self, e):
        if isinstance(e, divisor_sigma) and e.args[1] == 0 and "tau" in self.spec.printed:
            return self.call(self.spec.printed["tau"], [self.p(e.args[0])[0]]), ATOM
        if isinstance(e, sp.log) and len(e.args) == 2:
            return self.log2(*[self.p(a)[0] for a in e.args]), ATOM
        if e.func in _REWRITE and e.func not in self.spec.printed:  # e.g. PARI has no sec
            return self.p(_REWRITE[e.func](e.args[0]))
        return super().p(e)

    def log2(self, x, base):
        return self.call(self.spec.printed[sp.log], [x, base])


_REWRITE = {
    sp.sec: lambda a: sp.Pow(sp.cos(a), -1, evaluate=False),
    sp.csc: lambda a: sp.Pow(sp.sin(a), -1, evaluate=False),
    sp.cot: lambda a: sp.cos(a) / sp.sin(a),
}


def rebind(big, var):
    """A Product/Sum whose index was read before it was known to be one: make it the integer index."""
    name = var.name if isinstance(var, sp.Symbol) else str(var)
    old, new = ir.symbol(name), ir.symbol(name, bound=True)
    fn = big.function.xreplace({old: new})
    # SymPy folds a nested Product into one multi-limit node, so inner bounds (k up to 2n) need it too.
    lims = [
        (new if lim[0] == old else lim[0], *(b.xreplace({old: new}) for b in lim[1:])) for lim in big.limits
    ]
    return type(big)(fn, *lims)


NT = {
    "divisor_sigma": divisor_sigma,
    "totient": totient,
    "mobius": mobius,
    "primepi": primepi,
    "prime": PRIME,
    "tau": tau,
}
