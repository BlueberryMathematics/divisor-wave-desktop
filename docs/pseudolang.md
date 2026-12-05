# Pseudolang

A plain-ASCII notation for Divisor Wave formulas, written the way they're read aloud. It's what a
person or an agent types when LaTeX is too noisy and Python too machine-shaped. Reader and printer are
in `backend/src/app_backend/transpiler/pseudolang.py`; it converts to and from every other language
through the transpiler.

```
|prod(k = 2 .. floor(x)) [ beta * x * sin(pi * z / k) / k ]|^(-m)
```

## Grammar

```
formula   := [ name "(" args ")" "=" ] expr [ "where" name "=" expr { "," name "=" expr } ]
expr      := "if" expr "then" expr "else" expr | or
or        := and { "or" and }
and       := not { "and" not }
not       := "not" not | rel
rel       := sum [ ("<" | "<=" | ">" | ">=" | "==" | "!=") sum ]
sum       := product { ("+" | "-") product }
product   := unary { ("*" | "/") unary }
unary     := ("-" | "+") unary | power
power     := atom [ "^" unary ]                 # right associative: 2^3^2 = 2^9
atom      := number | name | name "(" args ")" | "(" expr ")" | "|" expr "|"
           | ("prod" | "sum") "(" name "=" expr ".." expr ")" "[" expr "]"
```

Multiplication is always written out (`2 * z`, not `2z`). `#` starts a comment.

## Names

| kind | names |
|---|---|
| variables | `z` (complex), `x` = Re z, `y` = Im z |
| constants | `pi`, `e`, `i`, `inf`, `euler_gamma`, `golden`, `nan`, `true`, `false` |
| functions | `sin cos tan cot sec csc sinh cosh tanh asin acos atan exp log ln sqrt abs floor ceil re im arg conj sign gamma loggamma zeta erf factorial binomial min max` |
| number theory | `tau(n)` divisors, `sigma(n, k)` (k defaults to 1), `phi(n)` totient, `mobius(n)`, `primepi(n)`, `prime(n)` the n-th prime |
| indices | the variable of a `prod`/`sum` is an integer inside its brackets (so `i` there is the index, not √-1) |
| parameters | any other name (`m`, `beta`, `alpha`, `c`, ...) |

An unknown name followed by `(` is an undefined function, kept as is.

## Examples

| meaning | pseudolang |
|---|---|
| a(z), product of sine | `\|prod(k = 2 .. floor(x)) [ beta * x * sin(pi * z / k) / k ]\|^(-m)` |
| b(z), Weierstrass product | `\|prod(n = 2 .. floor(x)) [ pi * beta * x * z * prod(k = 2 .. floor(x)) [ 1 - z^2 / (k^2 * n^2) ] / n ]\|^(-m)` |
| Viète cosine | `\|prod(k = 2 .. floor(x)) [ cos(pi * z / 2^k) ]\|^(-m)` |
| a series | `sum(n = 1 .. 60) [ (-1)^(n + 1) / n^z ]` |
| piecewise | `if re(z) < 2 then 0 else gamma(z)` |
| a named definition | `b(z) = beta * z where beta = 0.078` |
| an OEIS-style sequence | `sum(d = 1 .. n) [ mobius(d) * 2^d ]` |

The printer writes the same forms back: `|w|^(-m)` stays on top of the fraction, other negative powers
become division (`pi * z / 2^k`), and every product body gets its brackets.
