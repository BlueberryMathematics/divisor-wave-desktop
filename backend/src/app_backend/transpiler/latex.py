"""LaTeX: the lab's parser (`mathlab.latex_to_sympy`) in, SymPy's LaTeX printer out."""

import re

import sympy as sp
from sympy.printing.latex import LatexPrinter

from . import ir

_MATHRM = re.compile(r"\\mathrm\{([A-Za-z][A-Za-z0-9\\_]*)\}")
_CASES = re.compile(r"\\begin\{cases\}(.*?)\\end\{cases\}", re.S)
_RELS = [(r"\leq", sp.Le), (r"\geq", sp.Ge), (r"\neq", sp.Ne), ("<", sp.Lt), (">", sp.Gt), ("=", sp.Eq)]
_GREEK = {
    "alpha",
    "beta",
    "gamma",
    "delta",
    "epsilon",
    "zeta",
    "eta",
    "theta",
    "iota",
    "kappa",
    "lambda",
    "mu",
    "nu",
    "xi",
    "pi",
    "rho",
    "sigma",
    "tau",
    "upsilon",
    "phi",
    "chi",
    "psi",
    "omega",
}


def parse(src: str) -> sp.Expr:
    import mathlab

    src = src.strip().strip("$").strip()
    src = re.sub(r"^\\(?:begin|end)\{(?:equation|align)\*?\}", "", src).strip()
    # \mathrm{long_name} is one symbol; the lab parser would read it letter by letter.
    names: dict[str, str] = {}

    def hold(m):
        key = f"q_{{zzmr{len(names)}}}"
        names[f"q_zzmr{len(names)}"] = m.group(1).replace("\\_", "_")
        return key

    cases: dict[str, sp.Expr] = {}

    def hold_cases(m):
        key = f"q_{{zzcs{len(cases)}}}"
        cases[f"q_zzcs{len(cases)}"] = _cases(m.group(1))
        return key

    src = src.replace(r"\operatorname{re}", r"\Re").replace(r"\operatorname{im}", r"\Im")
    src = _CASES.sub(hold_cases, _MATHRM.sub(hold, src))
    e = mathlab.latex_to_sympy(src)
    swap = {s: ir.symbol(names[s.name]) for s in e.free_symbols if s.name in names}
    swap.update({s: cases[s.name] for s in e.free_symbols if s.name in cases})
    return e.xreplace(swap) if swap else e


def _cond(src: str):
    src = src.strip()
    for op, f in ((r"\vee", sp.Or), (r"\wedge", sp.And)):
        if op in src:
            return f(*[_cond(part) for part in src.split(op)])
    if src.startswith(r"\neg"):
        return sp.Not(_cond(src[4:]))
    for op, rel in _RELS:
        if op in src:
            a, b = src.split(op, 1)
            return rel(parse(a), parse(b))
    raise SyntaxError(f"can't read the condition {src!r}")


def _cases(body: str) -> sp.Piecewise:
    pieces = []
    for row in re.split(r"\\\\", body):
        if not row.strip():
            continue
        val, _, cond = row.partition("&")
        cond = re.sub(r"\\text\{\s*(?:for|if)\s*\}(?:\\[:;,!]|\s)*", "", cond).strip()
        otherwise = re.fullmatch(r"\\text\{\s*otherwise\s*\}", cond)
        pieces.append((parse(val), sp.true if otherwise else _cond(cond)))
    return sp.Piecewise(*pieces)


class _Printer(LatexPrinter):
    """One \\prod/\\sum per index (the parser doesn't read SymPy's \\substack form)."""

    def _big(self, e, cmd):
        out = self._print(e.function)
        if isinstance(e.function, sp.Add):
            out = rf"\left({out}\right)"
        for var, lo, hi in e.limits:  # limits run innermost first
            out = rf"\{cmd}_{{{self._print(var)}={self._print(lo)}}}^{{{self._print(hi)}}} {out}"
        return out

    def _print_Pow(self, e):
        # \Gamma^{2}(z) reads back as a symbol Gamma: bracket an applied function instead.
        fn = isinstance(e.base, sp.Function) and not isinstance(e.base, sp.Abs)
        if fn and e.exp != sp.Rational(1, 2) and not e.exp.could_extract_minus_sign():
            return rf"\left({self._print(e.base)}\right)^{{{self._print(e.exp)}}}"
        return super()._print_Pow(e)

    def _print_Symbol(self, e, style="plain"):
        n = e.name
        if re.fullmatch(r"[A-Za-z](_[A-Za-z0-9]+)?", n) or n in _GREEK:
            return super()._print_Symbol(e)
        return rf"\mathrm{{{n.replace('_', chr(92) + '_')}}}"

    def _print_re(self, e, exp=None):
        return rf"\Re\left({self._print(e.args[0])}\right)"

    def _print_im(self, e, exp=None):
        return rf"\Im\left({self._print(e.args[0])}\right)"

    def _print_GoldenRatio(self, e):
        return r"\frac{1 + \sqrt{5}}{2}"

    def _print_Product(self, e):
        return self._big(e, "prod")

    def _print_Sum(self, e):
        return self._big(e, "sum")


def emit(e: sp.Expr) -> str:
    s = _Printer({"mul_symbol": None}).doprint(e)
    return s.replace(r"\left\lfloor{", r"\left\lfloor ").replace(r"}\right\rfloor", r"\right\rfloor")
