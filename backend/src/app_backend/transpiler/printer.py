"""A precedence printer for infix languages (pseudolang, Python). Subclasses fill in the spelling."""

import sympy as sp

# precedence: higher binds tighter
IF, OR, AND, NOT, REL, ADD, MUL, NEG, POW, ATOM = range(10)

FUNCS = {
    sp.sin: "sin",
    sp.cos: "cos",
    sp.tan: "tan",
    sp.cot: "cot",
    sp.sec: "sec",
    sp.csc: "csc",
    sp.sinh: "sinh",
    sp.cosh: "cosh",
    sp.tanh: "tanh",
    sp.asin: "asin",
    sp.acos: "acos",
    sp.atan: "atan",
    sp.exp: "exp",
    sp.log: "log",
    sp.gamma: "gamma",
    sp.loggamma: "loggamma",
    sp.zeta: "zeta",
    sp.floor: "floor",
    sp.ceiling: "ceil",
    sp.re: "re",
    sp.im: "im",
    sp.arg: "arg",
    sp.conjugate: "conj",
    sp.sign: "sign",
    sp.erf: "erf",
    sp.factorial: "factorial",
    sp.binomial: "binomial",
    sp.Abs: "abs",
    sp.Min: "min",
    sp.Max: "max",
}
RELS = {
    sp.StrictLessThan: "<",
    sp.LessThan: "<=",
    sp.StrictGreaterThan: ">",
    sp.GreaterThan: ">=",
    sp.Equality: "==",
    sp.Unequality: "!=",
}


class InfixPrinter:
    pow_op = "^"
    rels = RELS
    funcs = FUNCS
    consts = {
        sp.pi: "pi",
        sp.E: "e",
        sp.I: "i",
        sp.oo: "inf",
        sp.EulerGamma: "euler_gamma",
        sp.GoldenRatio: "golden",
    }

    def __call__(self, e) -> str:
        return self.p(e)[0]

    def wrap(self, e, min_prec: int) -> str:
        s, prec = self.p(e)
        return f"({s})" if prec < min_prec else s

    # --- spellings subclasses change
    def abs_(self, s: str) -> str:
        return f"abs({s})"

    def bigop(self, kind: str, var: str, lo: str, hi: str, body: str) -> str:
        return f"{kind}({var} = {lo} .. {hi}) [ {body} ]"

    def ifelse(self, c: str, a: str, b: str) -> str:
        return f"if {c} then {a} else {b}"

    def sqrt(self, s: str) -> str:
        return f"sqrt({s})"

    def logic(self, op: str) -> str:
        return op

    def number(self, e) -> str:
        if isinstance(e, sp.Float):
            return repr(float(e))
        return str(e)

    def call(self, name: str, args: list[str]) -> str:
        return f"{name}({', '.join(args)})"

    # --- the walk
    def p(self, e):  # noqa: C901
        if e in self.consts:
            return self.consts[e], ATOM
        if isinstance(e, sp.Symbol):
            return e.name, ATOM
        if isinstance(e, sp.Integer):
            return str(e), ATOM if e >= 0 else NEG
        if isinstance(e, sp.Rational):
            return f"{e.p}/{e.q}", MUL
        if isinstance(e, sp.Float):
            s = self.number(e)
            return s, NEG if s.startswith("-") else ATOM
        if e is sp.zoo or e is sp.nan:
            return "nan", ATOM
        if e == -sp.oo:
            return f"-{self.consts[sp.oo]}", NEG
        if isinstance(e, sp.Add):
            return self.add(e)
        if isinstance(e, sp.Mul):
            return self.mul(e)
        if isinstance(e, sp.Pow):
            return self.pow(e)
        if isinstance(e, sp.Abs):
            return self.abs_(self.p(e.args[0])[0]), ATOM
        if isinstance(e, (sp.Product, sp.Sum)):
            return self.big(e)
        if isinstance(e, sp.Piecewise):
            return self.piecewise(e)
        if type(e) in RELS:
            return f"{self.wrap(e.lhs, ADD)} {self.rels[type(e)]} {self.wrap(e.rhs, ADD)}", REL
        if isinstance(e, sp.And):
            return f" {self.logic('and')} ".join(self.wrap(a, NOT) for a in e.args), AND
        if isinstance(e, sp.Or):
            return f" {self.logic('or')} ".join(self.wrap(a, AND) for a in e.args), OR
        if isinstance(e, sp.Not):
            return f"{self.logic('not')} {self.wrap(e.args[0], NOT)}", NOT
        if e is sp.true or e is sp.false:
            return str(bool(e)).lower(), ATOM
        if isinstance(e, sp.log) and len(e.args) == 2:
            return self.call("log", [self.p(a)[0] for a in e.args]), ATOM
        if e.func in self.funcs:
            return self.call(self.funcs[e.func], [self.p(a)[0] for a in e.args]), ATOM
        if isinstance(e, sp.Function):
            return self.call(type(e).__name__, [self.p(a)[0] for a in e.args]), ATOM
        raise ValueError(f"can't print {type(e).__name__}: {e}")

    def add(self, e):
        terms = list(e.as_ordered_terms())
        out = self.wrap(terms[0], ADD)
        for t in terms[1:]:
            if t.could_extract_minus_sign():
                out += f" - {self.wrap(-t, MUL)}"
            else:
                out += f" + {self.wrap(t, ADD)}"
        return out, ADD

    def mul(self, e):
        if e.could_extract_minus_sign():
            inner = -e
            return f"-{self.wrap(inner, POW if not isinstance(inner, sp.Mul) else MUL)}", NEG
        num, den = [], []
        for f in e.as_ordered_factors():
            if isinstance(f, sp.Rational) and not isinstance(f, sp.Integer):
                if f.p != 1:
                    num.append(sp.Integer(f.p))
                den.append(sp.Integer(f.q))
            elif isinstance(f, sp.Pow) and _divides(f):
                den.append(f.base if f.exp == -1 else sp.Pow(f.base, -f.exp, evaluate=False))
            else:
                num.append(f)
        top = " * ".join(self.wrap(f, MUL) for f in num) if num else "1"
        if not den:
            return top, MUL
        bottom = " * ".join(self.wrap(f, POW) for f in den)
        if len(den) > 1:
            bottom = f"({bottom})"
        return f"{top} / {bottom}", MUL

    def pow(self, e):
        b, x = e.base, e.exp
        if x == sp.Rational(1, 2):
            return self.sqrt(self.p(b)[0]), ATOM
        if _divides(e):
            inv = b if x == -1 else sp.Pow(b, -x, evaluate=False)
            return f"1 / {self.wrap(inv, POW)}", MUL
        base = self.wrap(b, ATOM)
        xs, xp = self.p(x)
        exp = xs if xp == ATOM and not xs.startswith("-") else f"({xs})"
        return f"{base}{self.pow_op}{exp}", POW

    def big(self, e):
        kind = "prod" if isinstance(e, sp.Product) else "sum"
        out = self.p(e.function)[0]
        for var, lo, hi in e.limits:  # limits run innermost first
            out = self.bigop(kind, var.name, self.p(lo)[0], self.p(hi)[0], out)
        return out, ATOM

    def piecewise(self, e):
        pieces = list(e.args)
        if pieces[-1][1] == sp.true:
            out, pieces = self.p(pieces[-1][0])[0], pieces[:-1]
        else:
            out = "nan"
        for val, cond in reversed(pieces):
            out = self.ifelse(self.p(cond)[0], self.wrap(val, OR), out)
        return out, IF


def _divides(e) -> bool:
    """b^(-n) reads as 1/b^n, except |w|^(-m) with a symbolic m, which is how these formulas are written."""
    return e.exp.could_extract_minus_sign() and (e.exp.is_number or not isinstance(e.base, sp.Abs))
