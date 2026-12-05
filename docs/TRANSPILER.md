# Math transpiler

`backend/src/app_backend/transpiler/` moves a formula between the notations Divisor Wave meets:
LaTeX in papers, NumPy in the renderer, a readable pseudolang for people and agents, and Lean 4 for
statements we may one day want checked. Every direction goes through one intermediate form.

## The IR: SymPy

Every language parses into a SymPy expression and prints from one. The alternative was a small tree of
our own; SymPy wins because:

- the lab already speaks it: `mathlab.latex_to_sympy`, `python_to_sympy` and `to_numpy_source` (in the
  `divisor-lab` package) are the LaTeX and Python halves, so they get wrapped instead of rewritten;
- it has the node types these formulas need: `Product`, `Sum`, `Abs`, `floor`, `gamma`, `loggamma`,
  `zeta`, `Piecewise`, `re`/`im`, with bound variables kept separate from free ones;
- equivalence is testable numerically (evaluate both sides on sample points), which is how the round
  trips are tested, since two correct translations rarely match as strings.

What SymPy can't carry is Lean's type information (ℕ vs ℝ vs ℂ, casts, `Nat.floor`). The Lean module
infers types from the expression instead (see below), so that doesn't need a second IR.

Symbols follow the plotter: `z` is the complex variable, `x = Re z`, `y = Im z`, product and sum
indices (`k`, `n`, ...) are integers, everything else free (`m`, `beta`, `alpha`, ...) is a real
parameter.

## Languages

| language | what it's for here | parse (→ IR) | print (IR →) | status |
|---|---|---|---|---|
| LaTeX | papers, the lab db, the formula display | `mathlab.LatexParser` | SymPy's LaTeX printer, with `\lfloor`/`\left|` cleanups | now (wraps existing) |
| Python / NumPy | the renderer, user functions, the lab's Python | `mathlab.python_to_sympy` | `mathlab.to_numpy_source` | now (wraps existing) |
| SymPy source | debugging, agents, notebooks | `sympy.sympify` | `sympy.srepr` / `str` | now (free) |
| pseudolang | a plain notation people and small models can read and write without LaTeX | own parser | own printer | now (new, defined in `pseudolang.md`) |
| Lean 4 / Mathlib | definitions and statements, later proofs | own parser for the subset we print | own printer with type inference | now; elaborates against Mathlib when a Lean project is set up |
| Mathematica | OEIS `%t` programs, Wolfram-sourced papers | own reader: `Product[f, {k, a, b}]`, implicit multiplication, `If`, `Piecewise`, `Log[b, x]`, `DivisorSigma`, `EulerPhi`, `MoebiusMu`, `PrimePi`, `Prime` | own printer | done, expression level |
| Maple | OEIS `%p` programs (the most common program in old entries) | own reader: `mul`/`product`, `add`/`sum`, `piecewise`, `GAMMA`, `lnGAMMA`, `numtheory[tau/sigma/phi/mobius/pi]` with or without the prefix, `ithprime`, `a := n -> ...` | own printer | done, expression level |
| PARI/GP | OEIS `(PARI)` programs, the most common modern one | own reader: `prod(k = a, b, f)`, `sum`, `if`, `lngamma`, `numdiv`, `sigma`, `eulerphi`, `moebius`, `primepi`, `prime`, `a(n) = ...` | own printer (rewrites `sec`/`csc` it lacks) | done, expression level |
| Lisp (S-expressions) | an exact, unambiguous dump of the IR tree; Maxima speaks it | trivial reader | trivial printer | later, cheap |
| C++ | fast native evaluation if NumPy gets too slow | none needed | SymPy's `cxxcode` (no `Product`/`Sum`: needs loop emission) | later |
| Cython | same reason as C++, staying in Python | none needed | loops over the NumPy source | later |
| Ruby | no source of formulas we've met, no consumer | none | none | skip |

## Lean

Output is Lean 4 with Mathlib names and notation. Transpiling doesn't run Lean, so the output is
marked syntactic until it is checked (below). The printer infers a type for every node (ℕ for bounds,
ℝ for `x`, `y`, `m`, `|·|`, ℂ for `z` and anything touching it) and inserts casts where an ℕ or ℝ
meets ℂ:

```lean
noncomputable def b (z : ℂ) (m β : ℝ) : ℝ :=
  ‖∏ n ∈ Finset.Icc 2 ⌊z.re⌋₊, (β * (z.re : ℂ) / (n : ℂ) * Real.pi * z *
      ∏ k ∈ Finset.Icc 2 ⌊z.re⌋₊, (1 - z ^ 2 / ((k : ℂ) ^ 2 * (n : ℂ) ^ 2)))‖ ^ (-m)
```

- Products and sums print as `∏ k ∈ Finset.Icc a b, f k` (the `∈` form Mathlib switched to in 2024).
- `⌊x⌋₊` (`Nat.floor`) for upper bounds, since `Finset.Icc` needs ℕ; `⌊x⌋` (`Int.floor`) elsewhere.
- `Complex.sin`, `Complex.Gamma`, `riemannZeta`, `Complex.exp`, `Complex.log`; `‖w‖` for the modulus
  (Mathlib deprecated `Complex.abs` for the norm).
- A big-operator body looser than `*` gets brackets: Mathlib reads the body at precedence 67, so
  `∏ k ∈ s, 1 - w` would mean `(∏ k ∈ s, 1) - w`.
- Where Mathlib has no name, the printer rewrites: `sec`/`csc` as `1 / cos`, `1 / sin`; complex
  `arcsin`/`arccos` in logs; complex `sign` as `w / ‖w‖`; `min`/`max` pinned to ℝ. `erf` and any
  undefined function are declared `opaque … : ℂ → ℂ` above the definition.
- The parser reads back what the printer writes plus the common spellings (`∏ k in s, f`,
  `Finset.prod`, `Complex.abs`), not arbitrary Lean.

**Checking.** The Transpiler tab's "Check with Lean" button (`/api/transpile/lean`) runs
`lake env lean` on the output inside a Lean 4 + Mathlib project: `DIVISOR_LEAN_PROJECT`, else
`~/.divisor-wave/lean` (a folder or a symlink). Without one the button is disabled and the output stays
"Syntactic only". To set one up (about 6 GB, most of it Mathlib's prebuilt cache):

```bash
curl -sSfL https://raw.githubusercontent.com/leanprover/elan/master/elan-init.sh | sh -s -- -y --no-modify-path --default-toolchain none
~/.elan/bin/lake +leanprover-community/mathlib4:lean-toolchain new divisor-lean math
ln -s "$PWD/divisor-lean" ~/.divisor-wave/lean
```

`lake new … math` fetches the cache itself. A check takes about 15 s (loading Mathlib dominates).
`test_lean_output_elaborates` elaborates every catalog formula plus the edge cases in one file
whenever a project is present, and is skipped otherwise.

## Sources of formulas

| source | what's there | what it needs | when |
|---|---|---|---|
| OEIS | `%F` formulas (plain text, often LaTeX-ish), `%p` Maple, `%t` Mathematica, `(PARI)`, `(Python)`, `(Magma)` programs | PARI and Maple expression parsers first (most entries carry one of them); Mathematica via SymPy's parser; the `%F` free text needs a tolerant pseudolang-like reader | later, after the core |
| arXiv | LaTeX source through the e-print endpoint | the LaTeX parser plus macro expansion (`\newcommand`, `\DeclareMathOperator`), and picking display equations out of a whole paper | later; the Papers tab already extracts formulas, this would feed it |
| MIT (OCW, DSpace) | mostly PDFs, some LaTeX | PDF to LaTeX (OCR of math), which is its own project | later |
| Mandelbulb-style fractals | escape-time iterations (`z ← z^n + c` in a 3D "triplex" algebra), not closed forms | an iteration node in the IR (SymPy has none) and a renderer that does distance estimation, not `f(z)` on a grid | later, and only if the app grows a fractal view |

## Pseudolang

Defined in [`pseudolang.md`](pseudolang.md). It is plain ASCII, one expression per formula, written
the way the formulas are spoken: `prod(k = 2 .. floor(x)) [ sin(pi*z/k) ]`, `|w|`, `gamma(z)`,
`if a < b then u else v`. It's what an agent or a person types when LaTeX is too noisy and Python is
too machine-shaped, and it round-trips through the IR like the rest.

## Now / later / skip

**Now**
- SymPy IR, registry, `/api/transpile`: everything else hangs off them.
- LaTeX and Python/NumPy, wrapping `mathlab`: the two the app already uses every day.
- Pseudolang: new, small, and the format agents in the lab loop can write reliably.
- Lean 4, syntactic: Leo asked for it, the printer is cheap, and it fixes the notation before proofs.
- Round-trip tests on the catalog and lab formulas, numeric equivalence.

**Done since** (the second round): PARI/GP, Maple and Mathematica readers and printers at expression
level, with the number-theory functions OEIS programs use (τ, σ_k, φ, μ, π(n), the n-th prime). They
carry through pseudolang (`tau`, `sigma`, `phi`, `mobius`, `primepi`, `prime`), Python (SymPy's
functions) and Lean (`ArithmeticFunction.sigma`, `Nat.totient`, `ArithmeticFunction.moebius`,
`Nat.primeCounting`, `Nat.nth Nat.Prime`). A formula in `n` with no `z` prints as a sequence: Python
`def f(n)`, Lean `def f (n : ℕ) : ℤ` with ℕ-valued functions cast to ℤ so subtraction isn't truncated.
Tested by writing the same sequences in all four OEIS-facing languages and comparing exact values.

**Done since** (the third round): Lean elaboration against Mathlib, the fixes it forced (big-operator
precedence, names Mathlib lacks, literal bounds pinned to ℕ, `n ^ z` typed ℂ, `≠`/`≤`), and nested
products whose inner bound uses the outer index (`k` up to `2n`), which every printer had written
inside out.

**Later**
- Lean statements and proofs (`theorem … := by …`), now that definitions elaborate.
- Statement-level OEIS programs: `for` loops, `vector(...)`, `Table[...]`, `seq(...)`, `isprime` tests,
  and fetching an entry's `%p`/`%t`/`(PARI)` lines straight into the lab.
- LaTeX for the number-theory functions (`\tau(n)`, `\sigma_k(n)`, `\varphi(n)`, `\mu(n)`): `\pi(n)` collides
  with the constant, so it needs a rule for when a Greek letter is a function.
- arXiv LaTeX with macro expansion, feeding the Papers tab.
- Lisp/S-expression dump (cheap, good for debugging the IR).
- C++/Cython loop emission, only if NumPy rendering becomes the bottleneck.
- Iteration IR for fractals, only with a fractal view to render it.
- PDF-to-LaTeX for MIT and other PDF-only sources.

**Skip**
- Ruby: no formulas arrive in it and nothing here consumes it.
