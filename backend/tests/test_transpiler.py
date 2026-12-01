import re
import sqlite3
from pathlib import Path

import mathlab
import pytest
import sympy as sp
from fastapi.testclient import TestClient

from app_backend.transpiler import LANGS, TranspileError, equivalent, ir, lean_check, parse, transpile
from app_backend.transpiler import python as py_lang

READERS = [k for k, v in LANGS.items() if v.parse is not None and k != "sympy"]
CATALOG = {fid: mathlab.latex_to_sympy(entry[2]) for fid, entry in mathlab.CATALOG.items()}
SPECIAL = Path(__file__).parents[1] / "src/app_backend/divisor/special_functions.py"
HELPERS = {"__init__", "product_factory", "lamda_function_library"}  # not formulas


@pytest.mark.parametrize("fid", list(CATALOG))
@pytest.mark.parametrize("lang", READERS)
def test_catalog_round_trips(fid, lang):
    e = CATALOG[fid]
    back = parse(LANGS[lang].emit(e), lang)
    ok, why = equivalent(e, back)
    assert ok, f"{lang} #{fid}: {why}\n{LANGS[lang].emit(e)}"


def test_special_functions_methods_read_and_round_trip():
    src = SPECIAL.read_text()
    names = [n for n in mathlab.python_functions(src) if n not in HELPERS]
    assert len(names) >= 26
    for name in names:
        e = py_lang.parse(src, name)
        for lang in ("pseudolang", "lean", "latex"):
            ok, why = equivalent(e, parse(LANGS[lang].emit(e), lang))
            assert ok, f"{name} via {lang}: {why}"


# every direction Leo listed, chained through the registry with its own read-back check
PAIRS = [
    ("latex", "python"),
    ("python", "latex"),
    ("python", "pseudolang"),
    ("pseudolang", "python"),
    ("latex", "pseudolang"),
    ("pseudolang", "latex"),
    ("lean", "python"),
    ("python", "lean"),
    ("lean", "latex"),
    ("latex", "lean"),
    ("lean", "pseudolang"),
    ("pseudolang", "lean"),
]


@pytest.mark.parametrize(("src_lang", "dst_lang"), PAIRS)
@pytest.mark.parametrize("fid", ["1", "2", "8", "15", "25", "29", "45"])
def test_directions(src_lang, dst_lang, fid):
    src = LANGS[src_lang].emit(CATALOG[fid])
    r = transpile(src, src_lang, dst_lang)
    assert r["checked"], f"{src_lang} -> {dst_lang} #{fid}: {r['check']}"
    ok, why = equivalent(CATALOG[fid], parse(r["output"], dst_lang))
    assert ok, why


@pytest.mark.parametrize(
    ("pseudo", "expected"),
    [
        ("prod(k = 2 .. 6) [ k ]", sp.Integer(720)),
        ("sum(n = 1 .. 4) [ n^2 ]", sp.Integer(30)),
        ("|3 - 4*i|", sp.Integer(5)),
        ("if 2 < 3 then 1 else 0", sp.Integer(1)),
        ("gamma(5) + floor(2.7) - sqrt(16)", sp.Integer(22)),
        ("f(z) = beta * z where beta = 2", 2 * sp.Symbol("z")),
        ("2^3^2", sp.Integer(512)),  # right associative
        ("-2^2", sp.Integer(-4)),
    ],
)
def test_pseudolang_reads(pseudo, expected):
    assert sp.simplify(parse(pseudo, "pseudolang").doit() - expected) == 0


def test_piecewise_and_logic_round_trip():
    e = parse("if re(z) < 3 and im(z) > 0 then gamma(z) else |z|^2", "pseudolang")
    for lang in READERS:
        assert equivalent(e, parse(LANGS[lang].emit(e), lang))[0], lang


def test_lean_reads_common_mathlib_spellings():
    e = parse("Complex.abs (∏ k in Finset.Icc 2 5, Complex.sin (π * z / (k : ℂ)))", "lean")
    ref = parse("|prod(k = 2 .. 5) [ sin(pi*z/k) ]|", "pseudolang")
    assert equivalent(e, ref)[0]


def test_lean_definition_header():
    out = LANGS["lean"].emit(CATALOG["2"])
    assert out.splitlines()[1].startswith("noncomputable def f (z : ℂ) (β m : ℝ) : ℝ :=")
    assert "∏ n ∈ Finset.Icc 2 ⌊z.re⌋₊," in out


def test_errors_are_transpile_errors():
    with pytest.raises(TranspileError, match="unknown language"):
        transpile("z", "cobol", "latex")
    with pytest.raises(TranspileError, match="output only"):
        transpile("z", "numpy", "latex")
    with pytest.raises(TranspileError, match="Pseudolang"):
        transpile("prod(k = 2) [", "pseudolang", "latex")


def _lab_db() -> Path | None:
    p = Path.home() / ".divisor-wave/lab/mirror.db"
    return p if p.exists() else None


# Pinned, so formulas tester adds later don't change what this checks; ids missing from a mirror are skipped.
# 1475 has an inner bound that uses the outer index (k up to 2n).
LAB_IDS = (*range(25, 1476, 25), 1399, 1410, 1411)


@pytest.mark.skipif(_lab_db() is None, reason="no lab mirror on this machine")
def test_lab_formulas_round_trip():
    """Every lab formula with a usable IR, read from the local mirror (no lab data in the repo)."""
    import formula_db

    con = sqlite3.connect(f"file:{_lab_db()}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    rows = [
        dict(r)
        for r in con.execute(
            "SELECT id, name, latex, sympy, defaults FROM formulas "
            f"WHERE id IN ({','.join(map(str, LAB_IDS))})"
        )
    ]
    tried = 0
    for r in rows:
        try:
            e = formula_db.form_of(r)["expr"]
        except Exception:  # noqa: BLE001 - rows the lab itself can't read
            continue
        if e.has(sp.zoo) or any(not re.fullmatch(r"[A-Za-z_]\w*", s.name) for s in e.free_symbols):
            continue
        tried += 1
        for lang in READERS:
            ok, why = equivalent(e, parse(LANGS[lang].emit(e), lang))
            assert ok, f"lab #{r['id']} via {lang}: {why}"
    assert tried >= 3


def test_api(tmp_path, monkeypatch):
    from app_backend.app import create_app
    from app_backend.settings import Settings

    monkeypatch.setenv("APP_DATA_DIR", str(tmp_path))
    client = TestClient(create_app(Settings.from_env("t")))
    h = {"Authorization": "Bearer t"}
    langs = client.get("/api/transpile/languages", headers=h).json()
    assert {lg["id"] for lg in langs} >= {"latex", "python", "pseudolang", "lean"}
    r = client.post(
        "/api/transpile",
        headers=h,
        json={
            "src": r"\left|\prod_{k=2}^{\lfloor x\rfloor}\sin\left(\frac{\pi z}{k}\right)\right|^{-m}",
            "from_lang": "latex",
            "to_lang": "pseudolang",
        },
    )
    assert r.status_code == 200 and r.json()["checked"] is True
    assert r.json()["output"] == "|prod(k = 2 .. floor(x)) [ sin(pi * z / k) ]|^(-m)"
    assert (
        client.post(
            "/api/transpile", headers=h, json={"src": "((", "from_lang": "pseudolang", "to_lang": "latex"}
        ).status_code
        == 422
    )


# OEIS-style programs: the same sequence in each language, checked exactly at integer n
N = sp.Symbol("n")
OEIS = {
    "A000005 + A000010": {  # number of divisors plus Euler's totient
        "pari": "a(n) = numdiv(n) + eulerphi(n)",
        "maple": "a := n -> numtheory[tau](n) + numtheory[phi](n)",
        "mathematica": "DivisorSigma[0, n] + EulerPhi[n]",
        "pseudolang": "tau(n) + phi(n)",
    },
    "Mobius-weighted powers of 2": {
        "pari": "sum(d = 1, n, moebius(d)*2^d)",
        "maple": "add(mobius(d)*2^d, d = 1 .. n)",
        "mathematica": "Sum[MoebiusMu[d] 2^d, {d, 1, n}]",
        "pseudolang": "sum(d = 1 .. n) [ mobius(d) * 2^d ]",
    },
    "product of primes up to n": {
        "pari": "prod(k = 1, primepi(n), prime(k))",
        "maple": "mul(ithprime(k), k = 1 .. numtheory[pi](n))",
        "mathematica": "Product[Prime[k], {k, 1, PrimePi[n]}]",
        "pseudolang": "prod(k = 1 .. primepi(n)) [ prime(k) ]",
    },
    "sigma_2 conditional": {
        "pari": "if(n < 10, sigma(n, 2), n^2)",
        "maple": "piecewise(n < 10, numtheory[sigma](n, 2), n^2)",
        "mathematica": "If[n < 10, DivisorSigma[2, n], n^2]",
        "pseudolang": "if n < 10 then sigma(n, 2) else n^2",
    },
}


def _values(e):
    return [sp.nsimplify(sp.sympify(e).subs(N, v).doit()) for v in (1, 2, 6, 12, 30)]


@pytest.mark.parametrize("seq", list(OEIS))
def test_oeis_programs_agree(seq):
    forms = {lang: parse(src, lang) for lang, src in OEIS[seq].items()}
    want = _values(forms["pseudolang"])
    for lang, e in forms.items():
        assert _values(e) == want, f"{seq}: {lang} gives {_values(e)}, pseudolang {want}"
        for out in ("pari", "maple", "mathematica", "pseudolang", "python", "lean"):
            back = parse(LANGS[out].emit(e), out)
            assert _values(back) == want, f"{seq}: {lang} -> {out}: {LANGS[out].emit(e)}"


def test_oeis_values_are_right():
    assert _values(parse("numdiv(n) + eulerphi(n)", "pari")) == [2, 3, 6, 10, 16]
    assert _values(parse("Product[Prime[k], {k, 1, PrimePi[n]}]", "mathematica")) == [
        1,
        2,
        30,
        2310,
        6469693230,
    ]


def test_lean_writes_sequences_over_naturals():
    out = LANGS["lean"].emit(parse("sum(d = 1, n, moebius(d)*2^d)", "pari"))
    assert "noncomputable def f (n : ℕ) : ℤ :=" in out
    assert "∑ d ∈ Finset.Icc 1 n, 2 ^ d * ArithmeticFunction.moebius d" in out  # moebius is ℤ-valued
    out = LANGS["lean"].emit(parse("eulerphi(n) - numdiv(n)", "pari"))
    assert "(Nat.totient n : ℤ)" in out and "-(ArithmeticFunction.sigma 0 n : ℤ)" in out  # no ℕ subtraction


def test_dependent_bounds_keep_their_nesting():
    """Product(f, (k, 1, 2n), (n, 1, N)): k is innermost, and its bound depends on n."""
    k, n = ir.symbol("k", bound=True), ir.symbol("n", bound=True)
    e = sp.Product(1 - ir.Z / (k * (2 * n + 1)), (k, 1, 2 * n), (n, 1, sp.floor(ir.X)))
    for lang in READERS:
        ok, why = equivalent(e, parse(LANGS[lang].emit(e), lang))
        assert ok, f"{lang}: {why}"


LEAN_CASES = [
    "if re(z) < 2 then 0 else gamma(z)",
    "if x < 1 and y > 0 or not x == 3 then zeta(z) else loggamma(z)",
    "exp(z) + log(z) + sqrt(z) + tan(z) + cot(z) + sec(z) + csc(z)",
    "sinh(z) * cosh(z) / tanh(z) + asin(z) + acos(z) + atan(z)",
    "floor(x) + ceil(y) + abs(z) + arg(z) + conj(z) + sign(x)",
    "erf(z) + min(x, y) + max(x, y)",
    "euler_gamma + golden + e^z + i * z",
    "sum(n = 1 .. 60) [ (-1)^(n + 1) / n^z ]",
    "prod(k = 1 .. n) [ prime(k) ] - 1",
    "sigma(n, 3) + tau(n) * mobius(n) - phi(n)",
]


@pytest.mark.parametrize("src", LEAN_CASES)
def test_lean_gaps_print_and_read_back(src):
    e = parse(src, "pseudolang")
    out = LANGS["lean"].emit(e)
    assert "sec" not in out and "arcsin" not in out and "arccos" not in out and "!=" not in out
    back = parse(out, "lean")
    if "n" in {s.name for s in e.free_symbols}:  # a sequence: compare exact values
        n = sp.Symbol("n")
        for v in (1, 2, 6, 12):
            assert e.subs(n, v).doit() == back.subs(n, v).doit()
        return
    ok, why = equivalent(e, back)
    assert ok, why


@pytest.mark.skipif(not lean_check.available()["available"], reason="no Lean + Mathlib project")
def test_lean_output_elaborates():
    """Slow (~1 min): every catalog formula and the cases above, elaborated by Lean against Mathlib."""
    defs = [LANGS["lean"].emit(e).replace("def f ", f"def c{i} ") for i, e in enumerate(CATALOG.values())]
    lean = LANGS["lean"].emit
    defs += [lean(parse(s, "pseudolang")).replace("def f ", f"def g{i} ") for i, s in enumerate(LEAN_CASES)]
    seen, body = set(), []
    for d in defs:  # one opaque declaration per name across the file
        for line in d.splitlines():
            if line.startswith("opaque") and line in seen:
                continue
            seen.add(line)
            body.append(line)
    r = lean_check.check("\n".join(body), timeout=900)
    assert r["ok"], r["message"]
