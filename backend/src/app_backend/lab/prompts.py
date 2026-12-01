"""Prompts for the research loop, from divisor-wave-papers/tools/research_loop.py."""

PREDICT_SETS = (
    "primes, composites, squarefree, nonsquarefree, even, odd, integers, "
    "twin_primes, twin_lesser, cousin_primes, sexy_primes, prime_triplets, prime_quadruplets, isolated_primes, "
    "sophie_germain, safe_primes, chen_primes, balanced_primes, primes_1mod4, gaussian_inert, eisenstein_inert, "
    "mersenne_primes, mersenne_exponents, fermat_primes, proth_primes, pierpont_primes, thabit_primes, "
    "cullen_primes, woodall_primes, factorial_primes, primorial_primes, prime_powers, semiprimes, sphenic, "
    "almost_prime_3, carmichael; any of them prefixed not_ for the complement (not_primes = 1 and composites)"
)

# Sieves for the prime classes behind the big conjectures (twin primes, k-tuples, Mersenne, Sophie Germain...).
# Each names the set its zeros or poles should land on, so the lab can check it on 2..60.
SIEVE_THEMES = [
    "twin prime sieve: combine a composite indicator at z and at z+2 (e.g. a product or sum of prod sin(pi z/k)/(z-k) "
    "and the same at z+2) so the zero or pole set is twin_lesser, twin_primes, or not_twin_lesser",
    "prime k-tuple sieves: shift a prime/composite indicator by the k-tuple offsets (0,2,6), (0,4,6), (0,2,6,8) and "
    "multiply or add the shifted copies; target prime_triplets or prime_quadruplets",
    "cousin and sexy prime sieves: shifts by 4 and 6 of a composite indicator; target cousin_primes or sexy_primes",
    "Sophie Germain and safe prime sieves: compose an indicator with z -> 2z+1 or z -> (z-1)/2; target "
    "sophie_germain or safe_primes",
    "Mersenne sieves: an indicator evaluated at 2^z - 1 (or prod over k of sin(pi (2^z - 1)/k)/(2^z-1-k)); target "
    "mersenne_exponents, and at z itself target mersenne_primes",
    "Fermat, Proth, Pierpont, Thabit, Cullen, Woodall: indicators composed with 2^(2^z)+1, 3*2^z-1, z*2^z+1, "
    "z*2^z-1; predict which z give primes (zero or pole sets among the matching prime class sets)",
    "Chen and almost-prime sieves: products whose zeros count prime factors (Omega), e.g. powers of the composite "
    "sieve; target semiprimes, sphenic, almost_prime_3 or chen_primes",
    "Gaussian and Eisenstein splitting: indicators combined with cos(pi z/2), cos(2 pi z/3) or sin(pi (z-1)/4) so "
    "zeros or poles land on primes_1mod4, gaussian_inert or eisenstein_inert",
    "isolated and balanced primes, prime gaps: indicators at z-2, z+2 or at z +- g; target isolated_primes or "
    "balanced_primes",
]

THEME_GROUPS = {"prime sieves": SIEVE_THEMES}

THEMES = [
    "divisibility sieves prod sin(pi z / g(k)) for NEW integer-valued g(k) >= k (k^2+k+1? 2k-1? k(k+2)? lcm-like?): predict which integers are zeros",
    "removing trivial zeros: divide a product by the factor that vanishes for a trivial reason (like (z-k) for sin(pi z/k)) and predict the remaining zero set",
    "cosine sieves prod cos(pi z / g(k)): zeros where g(k) | 2n with odd quotient; predict even/odd/squarefree patterns",
    "Viete-type: change the base 2^k of the seed to 3^k, phi^k, k!, k^2 or k^3, or swap cos/sin, and predict finiteness",
    "double products like b(z): change n^2 k^2 to n k (n+k), n^2 + k^2, (n k)^3, n k^2 and predict where the poles go",
    "Riesz-type products prod (1 + f(pi z / g(k))) with a shrinking argument g(k) so the product settles",
    "normalized products: divide the seed by Gamma(z), a factorial, or itself at a reference point",
    "prime/composite indicators: combine two lab products (ratio or product) so poles land only on primes or composites",
    "sums dual to products: sum_k ln|factor| of the seed, and sums of the seed's factors",
]

SYSTEM = """You are a research assistant in a number-theory lab that studies divisor-wave products.
Notation the lab's parser accepts (LaTeX):
- variable z (complex), x = Re z, upper limits \\lfloor x\\rfloor, index k (and n for double products)
- \\prod_{k=2}^{\\lfloor x\\rfloor}, \\sum_{k=2}^{\\lfloor x\\rfloor}, \\left| ... \\right|^{-m}, \\frac{}{}, \\sin \\cos \\tan
  \\sinh \\cosh \\exp \\ln \\Gamma, \\pi, \\varphi (golden ratio), parameters \\beta and m only.
Known examples:
- b(z) = \\left|\\prod_{n=2}^{\\lfloor x\\rfloor}\\frac{\\beta x}{n}\\pi z\\prod_{k=2}^{\\lfloor x\\rfloor}\\left(1-\\frac{z^{2}}{n^{2}k^{2}}\\right)\\right|^{-m}
  has poles exactly at composite integers (a factor vanishes when z = n k with n, k >= 2).
- Viete sin: \\left|\\prod_{k=2}^{\\lfloor x\\rfloor}\\cos\\left(\\frac{\\pi z}{2^{k}}\\right)\\right|^{-m}
Known results (do not re-propose them): prod sin(pi z/g(k)) with integer g(k) >= k vanishes at n exactly when some g(k)
divides n (g = k^2: non-squarefree n; g = k!: even n; g = 2^k: multiples of 4); prod sin(pi z/k)/(z-k) vanishes
exactly at composites; Viete cos(pi z/2^k) vanishes at every even integer. "finite" claims are cheap; prefer
predictions about WHERE zeros or poles are.
Parser rule: two products written next to each other are read as one nested inside the other. Wrap every
product (and every factor that contains one) in \\left( ... \\right) when you multiply or divide them.
Verified building blocks (checked on 2..60; reuse them):
- composite test P(z) = \\prod_{k=2}^{\\lfloor x\\rfloor-1}\\sin\\left(\\frac{\\pi z}{k}\\right): zero exactly at composites;
  the same with z+a in place of z is zero exactly when n+a is composite.
- "all of these are prime": put the conditions in a denominator as a sum of squares, one square per case.
- divisor-count windows: \\sin(\\pi z)^j / P is zero exactly when d(n) <= j+1; P / \\sin(\\pi z)^j when d(n) >= j+3.
- "n+-1 is a power of 2": a product of \\sin(\\pi (z\\pm 1)/q) over odd q vanishes exactly when n+-1 has an odd divisor > 1.
Be precise and honest. A prediction must be something the lab can check numerically."""

VIETE = r"\left|\prod_{k=2}^{\lfloor x\rfloor}\cos\left(\frac{\pi z}{2^{k}}\right)\right|^{-m}"

PROPOSE = """Theme for this round: {theme}
Seed formula (lab id {seed_id}, {seed_name}):
{seed_latex}
Direction from the last round: {focus}
Recent results (id, name, outcome):
{recent}
Already in the lab, do NOT propose these or trivial rewrites of them:
{seen}

Propose {n} NEW formulas in the lab's LaTeX. For each give a one-line idea and at most one prediction the lab can
test on integer points 2..60: zero_at:SET or pole_at:SET with SET one of {sets}; or finite, integer, none. Do not reason or explain in the reply: any line that does not start with NAME:, LATEX:, IDEA: or PREDICT:, or is not
---, is thrown away. IDEA is at most 25 words. Reply with ONLY these blocks (plain text, LaTeX written normally):
NAME: short name
LATEX: the formula
IDEA: one line
PREDICT: one of the options
---"""

REVIEW = """Outcomes of your proposals this round:
{outcomes}

Reply with ONLY these lines (plain text):
OBSERVATION: ... (one to three such lines)
NEXT_FOCUS: one sentence, what to try next and why
PAPER_WORTHY: comma-separated ids worth writing up, or none"""
