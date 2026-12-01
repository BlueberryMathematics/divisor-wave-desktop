"""transpile(src, from_lang, to_lang): parse into the SymPy IR, print in the target, then read the
output back and check it numerically against the IR when the target has a reader."""

from collections.abc import Callable
from dataclasses import dataclass

import sympy as sp

from . import ir, latex, lean, maple, mathematica, pari, pseudolang, python


def _sympy_parse(src: str) -> sp.Expr:
    e = sp.sympify(src, locals={"z": ir.Z, "x": ir.X, "y": ir.Y})
    return e


@dataclass(frozen=True)
class Lang:
    name: str
    label: str
    parse: Callable[[str], sp.Expr] | None
    emit: Callable[[sp.Expr], str]


LANGS: dict[str, Lang] = {
    "latex": Lang("latex", "LaTeX", latex.parse, latex.emit),
    "python": Lang("python", "Python (NumPy/SciPy)", python.parse, python.emit),
    "numpy": Lang("numpy", "NumPy, vectorized (renderer)", None, python.emit_numpy),
    "pseudolang": Lang("pseudolang", "Pseudolang", pseudolang.parse, pseudolang.emit),
    "lean": Lang("lean", "Lean 4 / Mathlib (syntactic)", lean.parse, lean.emit),
    "mathematica": Lang("mathematica", "Mathematica (OEIS %t)", mathematica.parse, mathematica.emit),
    "maple": Lang("maple", "Maple (OEIS %p)", maple.parse, maple.emit),
    "pari": Lang("pari", "PARI/GP (OEIS)", pari.parse, pari.emit),
    "sympy": Lang("sympy", "SymPy", _sympy_parse, sp.srepr),
}


class TranspileError(ValueError):
    pass


def parse(src: str, lang: str) -> sp.Expr:
    lg = LANGS.get(lang)
    if lg is None:
        raise TranspileError(f"unknown language {lang!r}; known: {', '.join(LANGS)}")
    if lg.parse is None:
        raise TranspileError(f"{lg.label} is output only")
    try:
        return lg.parse(src)
    except Exception as exc:  # noqa: BLE001 - every reader's failure is a user-facing message
        raise TranspileError(f"{lg.label}: {type(exc).__name__}: {exc}") from exc


def emit(e: sp.Expr, lang: str) -> str:
    lg = LANGS.get(lang)
    if lg is None:
        raise TranspileError(f"unknown language {lang!r}; known: {', '.join(LANGS)}")
    try:
        return lg.emit(e)
    except Exception as exc:  # noqa: BLE001
        raise TranspileError(f"{lg.label}: can't print this: {type(exc).__name__}: {exc}") from exc


def _num(v: complex) -> list[float] | None:
    return [float(v.real), float(v.imag)] if v == v else None  # NaN -> None


def transpile(src: str, from_lang: str, to_lang: str, check: bool = True) -> dict:
    """The output, plus (when the target has a reader) the output read back and evaluated against the
    source at the sample points: `checked`, the worst relative error, and each point's two values."""
    e = parse(src, from_lang)
    out = emit(e, to_lang)
    try:
        tex = latex.emit(e)
    except Exception:  # noqa: BLE001 - the preview is optional
        tex = ""
    result = {
        "output": out,
        "latex": tex,
        "ir": str(e),
        "params": ir.params(e),
        "checked": None,
        "check": "",
        "samples": [],
    }
    if check and LANGS[to_lang].parse is not None:
        try:
            back = LANGS[to_lang].parse(out)
            ok, why = ir.equivalent(e, back)
            va, vb = ir.evaluate(e), ir.evaluate(back)
            result["samples"] = [
                {"z": _num(p), "source": _num(a), "output": _num(b)}
                for p, a, b in zip(ir.SAMPLES, va, vb, strict=True)
            ]
        except Exception as exc:  # noqa: BLE001
            ok, why = False, f"output doesn't read back: {type(exc).__name__}: {exc}"
        result.update(checked=ok, check=why)
    return result
