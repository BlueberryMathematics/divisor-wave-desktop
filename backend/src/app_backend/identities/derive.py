"""New identities from old ones: substitution, composition, products, ln/exp, calculus, specialisation and
divisor combination, searched combinatorially and gated by the numeric check.

An identity here is the dict the store uses (lhs/rhs LaTeX plus a `check` in the checks dialect). Every
operation rewrites the check expressions as Python ASTs (respecting bound names) and the LaTeX as text,
and records how it was made in `derivation`: {"op", "args", "parents": [id or nested derivation]}.
"""

import ast
import hashlib
import re
import time
from collections.abc import Callable, Iterator
from dataclasses import dataclass

from . import checks

MAX_SRC = 700  # characters of check code per side
MAX_TEX = 900


class DeriveError(ValueError):
    pass


# ---------- AST helpers ----------


class _Subst(ast.NodeTransformer):
    """Replace free occurrences of names; lambdas and comprehensions that rebind a name hide it."""

    def __init__(self, mapping: dict[str, ast.expr]) -> None:
        self.mapping = mapping
        self.hidden: list[set[str]] = []

    def _hidden(self) -> set[str]:
        return set().union(*self.hidden) if self.hidden else set()

    def visit_Name(self, node: ast.Name):
        if node.id in self.mapping and node.id not in self._hidden() and isinstance(node.ctx, ast.Load):
            return ast.copy_location(_clone(self.mapping[node.id]), node)
        return node

    def visit_Lambda(self, node: ast.Lambda):
        self.hidden.append({a.arg for a in node.args.args})
        node.body = self.visit(node.body)
        self.hidden.pop()
        return node

    def _comp(self, node):
        names = {g.target.id for g in node.generators if isinstance(g.target, ast.Name)}
        for g in node.generators:
            g.iter = self.visit(g.iter)
        self.hidden.append(names)
        node.elt = self.visit(node.elt)
        for g in node.generators:
            g.ifs = [self.visit(i) for i in g.ifs]
        self.hidden.pop()
        return node

    visit_ListComp = _comp
    visit_GeneratorExp = _comp


def _clone(node: ast.expr) -> ast.expr:
    return ast.parse(ast.unparse(node), mode="eval").body


def _parse(src: str) -> ast.expr:
    return ast.parse(src, mode="eval").body


def subst_src(src: str, mapping: dict[str, str]) -> str:
    tree = ast.parse(src, mode="eval")
    tree = _Subst({k: _parse(f"({v})") for k, v in mapping.items()}).visit(tree)
    return ast.unparse(tree)


def bound_names(src: str) -> set[str]:
    out = set()
    for node in ast.walk(ast.parse(src, mode="eval")):
        if isinstance(node, ast.Lambda):
            out |= {a.arg for a in node.args.args}
        elif isinstance(node, ast.comprehension) and isinstance(node.target, ast.Name):
            out.add(node.target.id)
    return out


def all_names(src: str) -> set[str]:
    return {n.id for n in ast.walk(ast.parse(src, mode="eval")) if isinstance(n, ast.Name)}


def normal_src(src: str) -> str:
    """Bound names renamed by order of appearance, so `lambda n: f(n)` and `lambda k: f(k)` compare equal."""
    tree = ast.parse(src, mode="eval")
    order: dict[str, str] = {}
    for node in ast.walk(tree):
        if isinstance(node, ast.Lambda):
            for a in node.args.args:
                order.setdefault(a.arg, f"_b{len(order)}")
                a.arg = order[a.arg]
        elif isinstance(node, ast.comprehension) and isinstance(node.target, ast.Name):
            order.setdefault(node.target.id, f"_b{len(order)}")
            node.target.id = order[node.target.id]
    for node in ast.walk(tree):
        if isinstance(node, ast.Name) and node.id in order:
            node.id = order[node.id]
    return ast.unparse(tree)


def _fresh(avoid: set[str], *names: str) -> str:
    for n in names:
        if n not in avoid:
            return n
    i = 0
    while f"{names[0]}{i}" in avoid:
        i += 1
    return f"{names[0]}{i}"


# ---------- LaTeX helpers ----------


def _tex_var(var: str) -> re.Pattern:
    return re.compile(rf"(?<![A-Za-z\\]){re.escape(var)}(?![A-Za-z])")


def _atomic(tex: str) -> bool:
    return bool(re.fullmatch(r"[A-Za-z]|\d+|\\[A-Za-z]+", tex.strip()))


def subst_tex(tex: str, var: str, repl: str) -> str:
    r = repl if _atomic(repl) else rf"\left({repl}\right)"
    return _tex_var(var).sub(lambda _m: r, tex)


def _wrap(tex: str) -> str:
    return tex if _atomic(tex) else rf"\left({tex}\right)"


_BIG = re.compile(
    r"^(?P<pre>.*?)\\(?P<op>prod|sum)_(?P<sub>\{[^{}]*\}|\S)\^(?P<sup>\{[^{}]*\}|\S)(?P<body>.+)$", re.S
)


def _log_tex(tex: str) -> str:
    m = _BIG.match(tex.strip())
    if m and m["op"] == "prod":
        body = rf"\sum_{m['sub']}^{m['sup']}\ln{_wrap(m['body'].strip())}"
        pre = m["pre"].strip()
        return rf"\ln{_wrap(pre)} + {body}" if pre else body
    return rf"\ln{_wrap(tex)}"


def _exp_tex(tex: str) -> str:
    m = _BIG.match(tex.strip())
    if m and m["op"] == "sum" and not m["pre"].strip():
        return rf"\prod_{m['sub']}^{m['sup']}e^{{{m['body'].strip()}}}"
    return rf"e^{{{tex}}}"


# ---------- product <-> sum rewrites on the check code ----------

_PROD = {"nprod": "nsum", "fprod": "fsum"}
_SUM = {v: k for k, v in _PROD.items()}


def _factors(node: ast.expr) -> list[ast.expr]:
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Mult):
        return _factors(node.left) + _factors(node.right)
    return [node]


def _log_of(node: ast.expr) -> ast.expr:
    """log of one factor: nprod/fprod become sums of logs, exp(x) becomes x, anything else log(x)."""
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
        f = node.func.id
        if f == "exp" and len(node.args) == 1:
            return node.args[0]
        if f == "nprod" and node.args and isinstance(node.args[0], ast.Lambda):
            lam = node.args[0]
            lam.body = _call("log", lam.body)
            return ast.Call(ast.Name("nsum", ast.Load()), [lam, *node.args[1:]], [])
        if f == "fprod" and node.args and isinstance(node.args[0], (ast.ListComp, ast.GeneratorExp)):
            comp = node.args[0]
            comp.elt = _call("log", comp.elt)
            return ast.Call(ast.Name("fsum", ast.Load()), [comp], [])
    return _call("log", node)


def _exp_of(node: ast.expr) -> ast.expr:
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
        f = node.func.id
        if f == "log" and len(node.args) == 1:
            return node.args[0]
        if f == "nsum" and node.args and isinstance(node.args[0], ast.Lambda):
            lam = node.args[0]
            lam.body = _call("exp", lam.body)
            return ast.Call(ast.Name("nprod", ast.Load()), [lam, *node.args[1:]], [])
        if f == "fsum" and node.args and isinstance(node.args[0], (ast.ListComp, ast.GeneratorExp)):
            comp = node.args[0]
            comp.elt = _call("exp", comp.elt)
            return ast.Call(ast.Name("fprod", ast.Load()), [comp], [])
    return _call("exp", node)


def _call(fn: str, arg: ast.expr) -> ast.expr:
    return ast.Call(ast.Name(fn, ast.Load()), [arg], [])


def log_src(src: str) -> str:
    parts = [_log_of(f) for f in _factors(_parse(src))]
    out = parts[0]
    for p in parts[1:]:
        out = ast.BinOp(out, ast.Add(), p)
    return ast.unparse(ast.fix_missing_locations(out))


def exp_src(src: str) -> str:
    return ast.unparse(ast.fix_missing_locations(_exp_of(_parse(src))))


# ---------- identities as values ----------


def main_var(item: dict) -> str | None:
    pts = (item.get("check") or {}).get("points") or []
    return next(iter(pts[0]), None) if pts and pts[0] else None


def is_integer_var(item: dict, var: str) -> bool:
    for p in (item.get("check") or {}).get("points") or []:
        v = str(p.get(var, ""))
        if "j" in v:
            return False
        try:
            if float(v) != int(float(v)):
                return False
        except ValueError:
            return False
    return True


def continuous_var(item: dict) -> str | None:
    v = main_var(item)
    return v if v and not is_integer_var(item, v) else None


def is_product(item: dict) -> bool:
    c = item.get("check") or {}
    text = f"{item.get('lhs', '')} {item.get('rhs', '')} {c.get('lhs', '')} {c.get('rhs', '')}"
    return "prod" in text or "product" in " ".join(item.get("tags") or [])


def _ref(item: dict) -> str | dict:
    return item.get("derivation") or item["id"]


def parents_of(derivation: dict | str) -> set[str]:
    """Every seed id a derivation tree bottoms out at."""
    if isinstance(derivation, str):
        return {derivation}
    return set().union(*(parents_of(p) for p in derivation.get("parents", [])))


def _make(op: str, args: dict, parents: list[dict], name: str, lhs: str, rhs: str, check: dict) -> dict:
    deriv = {"op": op, "args": args, "parents": [_ref(p) for p in parents]}
    tags = sorted({t for p in parents for t in p.get("tags") or []} | {"derived"})
    key = hashlib.sha1(f"{check['lhs']}={check['rhs']}".encode()).hexdigest()[:10]
    return {
        "id": f"derived-{key}",
        "name": name,
        "lhs": lhs,
        "rhs": rhs,
        "origin": "derived",
        "kind": "identity",
        "tags": tags,
        "conditions": "; ".join(c for c in {p.get("conditions") or "" for p in parents} if c),
        "check": check,
        "derivation": deriv,
        "notes": "",
    }


def _check(parent: dict, lhs: str, rhs: str, points: list[dict] | None = None) -> dict:
    c = parent.get("check") or {}
    out = {"lhs": lhs, "rhs": rhs, "tol": max(float(c.get("tol", 1e-10)), 1e-10)}
    pts = c.get("points") if points is None else points
    if pts:
        out["points"] = pts
    return out


def _real_points(item: dict) -> list[dict]:
    return [
        p for p in (item.get("check") or {}).get("points") or [] if "j" not in "".join(map(str, p.values()))
    ]


# ---------- the operations ----------

# (label, python template, LaTeX template); {v} is the variable
SUBSTITUTIONS = [
    ("2z", "2*{v}", "2{v}"),
    ("3z", "3*{v}", "3{v}"),
    ("z/2", "{v}/2", r"\frac{{{v}}}{{2}}"),
    ("z/3", "{v}/3", r"\frac{{{v}}}{{3}}"),
    ("z+1", "{v} + 1", "{v}+1"),
    ("1-z", "1 - {v}", "1-{v}"),
    ("2z+1", "2*{v} + 1", "2{v}+1"),
    ("z^2", "{v}**2", "{v}^{{2}}"),
    ("1/z", "1/{v}", r"\frac{{1}}{{{v}}}"),
]
SPECIAL_POINTS = [
    ("1/2", "0.5", r"\tfrac{1}{2}"),
    ("1/3", "1/3", r"\tfrac{1}{3}"),
    ("1/4", "0.25", r"\tfrac{1}{4}"),
]


def op_subst(item: dict) -> Iterator[dict]:
    v = continuous_var(item)
    if not v:
        return
    c = item["check"]
    for label, py, tex in SUBSTITUTIONS:
        p, t = py.format(v=v), tex.format(v=v)
        yield _make(
            "subst",
            {"var": v, "to": label.replace("z", v)},
            [item],
            f"{item['name']} at {v} → {label.replace('z', v)}",
            subst_tex(item["lhs"], v, t),
            subst_tex(item["rhs"], v, t),
            _check(item, subst_src(c["lhs"], {v: p}), subst_src(c["rhs"], {v: p})),
        )


def op_specialise(item: dict) -> Iterator[dict]:
    v = main_var(item)
    if not v or is_integer_var(item, v):
        return
    c = item["check"]
    rest = [{k: x for k, x in p.items() if k != v} for p in c.get("points") or []]
    rest = [dict(t) for t in {tuple(sorted(p.items())) for p in rest}] or [{}]
    for label, py, tex in SPECIAL_POINTS:
        yield _make(
            "specialise",
            {"var": v, "at": label},
            [item],
            f"{item['name']} at {v} = {label}",
            subst_tex(item["lhs"], v, tex),
            subst_tex(item["rhs"], v, tex),
            _check(item, subst_src(c["lhs"], {v: py}), subst_src(c["rhs"], {v: py}), rest),
        )


def op_log(item: dict) -> Iterator[dict]:
    c = item["check"]
    pts = _real_points(item) if c.get("points") else None
    if pts == []:
        return
    out = _make(
        "log",
        {},
        [item],
        f"ln of {item['name']}",
        _log_tex(item["lhs"]),
        _log_tex(item["rhs"]),
        _check(item, log_src(c["lhs"]), log_src(c["rhs"]), pts),
    )
    out["conditions"] = "; ".join(x for x in (out["conditions"], "real arguments, both sides positive") if x)
    yield out


def op_exp(item: dict) -> Iterator[dict]:
    c = item["check"]
    yield _make(
        "exp",
        {},
        [item],
        f"exp of {item['name']}",
        _exp_tex(item["lhs"]),
        _exp_tex(item["rhs"]),
        _check(item, exp_src(c["lhs"]), exp_src(c["rhs"])),
    )


def op_diff(item: dict) -> Iterator[dict]:
    v = continuous_var(item)
    if not v:
        return
    c = item["check"]
    yield _make(
        "diff",
        {"var": v},
        [item],
        f"d/d{v} of {item['name']}",
        rf"\frac{{d}}{{d{v}}}{_wrap(item['lhs'])}",
        rf"\frac{{d}}{{d{v}}}{_wrap(item['rhs'])}",
        _check(item, f"diff(lambda {v}: {c['lhs']}, {v})", f"diff(lambda {v}: {c['rhs']}, {v})"),
    )


def op_integrate(item: dict) -> Iterator[dict]:
    v = continuous_var(item)
    pts = _real_points(item)
    if not v or len(pts) < 2:
        return
    c = item["check"]
    lo = str(pts[0][v])
    t = _fresh(all_names(c["lhs"]) | all_names(c["rhs"]), "t", "u", "w")
    yield _make(
        "integrate",
        {"var": v, "from": lo},
        [item],
        f"∫ of {item['name']} from {lo}",
        rf"\int_{{{lo}}}^{{{v}}}{subst_tex(item['lhs'], v, t)}\,d{t}",
        rf"\int_{{{lo}}}^{{{v}}}{subst_tex(item['rhs'], v, t)}\,d{t}",
        _check(
            item,
            f"quad(lambda {t}: {subst_src(c['lhs'], {v: t})}, [{lo}, {v}])",
            f"quad(lambda {t}: {subst_src(c['rhs'], {v: t})}, [{lo}, {v}])",
            [p for p in pts[1:3]],  # real points only: the path stays on the real line
        ),
    )


def _divisor(item: dict, kind: str) -> Iterator[dict]:
    v = continuous_var(item)
    if not v:
        return
    c = item["check"]
    used = all_names(c["lhs"]) | all_names(c["rhs"])
    j = _fresh(used, "k", "j", "m")
    x = _fresh(used | {j}, "x", "X")
    f = "fprod" if kind == "prod" else "fsum"
    frac = r"\frac{" + v + "}{" + j + "}"
    texop = r"\prod" if kind == "prod" else r"\sum"
    top = texop + "_{" + j + "=2}^{" + r"\lfloor " + x + r"\rfloor}"

    def side(src: str) -> str:
        return f"{f}([{subst_src(src, {v: f'{v}/{j}'})} for {j} in range(2, int(floor({x})) + 1)])"

    def big(tex: str) -> str:
        return top + _wrap(subst_tex(tex, v, frac))

    base = (c.get("points") or [])[:2]
    pts = [p | {x: 6} for p in base] + [p | {x: 9} for p in base[:1]]
    yield _make(
        f"divisor-{kind}",
        {"var": v, "index": j, "upto": x},
        [item],
        f"{item['name']} {'multiplied' if kind == 'prod' else 'summed'} over k = 2..⌊{x}⌋",
        big(item["lhs"]),
        big(item["rhs"]),
        _check(item, side(c["lhs"]), side(c["rhs"]), pts),
    )


def op_divisor_prod(item: dict) -> Iterator[dict]:
    yield from _divisor(item, "prod")


def op_divisor_sum(item: dict) -> Iterator[dict]:
    yield from _divisor(item, "sum")


def op_compose(outer: dict, inner: dict) -> Iterator[dict]:
    """outer(inner): with inner L₂ = R₂, outer's variable takes L₂ on the left and R₂ on the right."""
    vo, vi = continuous_var(outer), continuous_var(inner)
    if not vo or not vi or outer["id"] == inner["id"]:
        return
    co, ci = outer["check"], inner["check"]
    if vi in bound_names(co["lhs"]) | bound_names(co["rhs"]):
        return
    yield _make(
        "compose",
        {"outer_var": vo},
        [outer, inner],
        f"{outer['name']} ∘ {inner['name']}",
        subst_tex(outer["lhs"], vo, inner["lhs"]),
        subst_tex(outer["rhs"], vo, inner["rhs"]),
        _check(inner, subst_src(co["lhs"], {vo: ci["lhs"]}), subst_src(co["rhs"], {vo: ci["rhs"]})),
    )


def _binary(a: dict, b: dict, kind: str) -> Iterator[dict]:
    if not (is_product(a) and is_product(b)) or a["id"] == b["id"]:
        return
    if kind == "mul" and a.get("depth", 0) == b.get("depth", 0) and a["id"] > b["id"]:
        return  # a×b and b×a are the same identity
    va, vb = main_var(a), main_var(b)
    if (va is None) != (vb is None):
        return
    ca, cb = a["check"], b["check"]
    bl, br, btl, btr = cb["lhs"], cb["rhs"], b["lhs"], b["rhs"]
    if va and vb != va:
        if not continuous_var(b) or not continuous_var(a) or va in all_names(bl) | all_names(br):
            return
        bl, br = subst_src(bl, {vb: va}), subst_src(br, {vb: va})
        btl, btr = subst_tex(btl, vb, va), subst_tex(btr, vb, va)
    sym, name = ("*", "×") if kind == "mul" else ("/", "÷")
    if kind == "mul":
        tl, tr = rf"{_wrap(a['lhs'])}{_wrap(btl)}", rf"{_wrap(a['rhs'])}{_wrap(btr)}"
    else:
        tl, tr = rf"\frac{{{a['lhs']}}}{{{btl}}}", rf"\frac{{{a['rhs']}}}{{{btr}}}"
    yield _make(
        kind,
        {},
        [a, b],
        f"{a['name']} {name} {b['name']}",
        tl,
        tr,
        _check(a, f"({ca['lhs']}) {sym} ({bl})", f"({ca['rhs']}) {sym} ({br})"),
    )


def op_mul(a: dict, b: dict) -> Iterator[dict]:
    yield from _binary(a, b, "mul")


def op_div(a: dict, b: dict) -> Iterator[dict]:
    yield from _binary(a, b, "div")


@dataclass(frozen=True)
class Op:
    name: str
    label: str
    arity: int
    fn: Callable[..., Iterator[dict]]
    help: str


OPS: dict[str, Op] = {
    o.name: o
    for o in [
        Op("subst", "Substitute", 1, op_subst, "z → 2z, 3z, z/2, z/3, z+1, 1−z, 2z+1, z², 1/z"),
        Op("specialise", "Specialise", 1, op_specialise, "z = 1/2, 1/3, 1/4"),
        Op("log", "ln (product → sum)", 1, op_log, "take ln of both sides; products become sums of logs"),
        Op("exp", "exp (sum → product)", 1, op_exp, "exponentiate both sides; sums become products"),
        Op("diff", "Differentiate", 1, op_diff, "d/dz of both sides"),
        Op("integrate", "Integrate", 1, op_integrate, "∫ from the first check point to z"),
        Op("divisor-prod", "Product over divisors", 1, op_divisor_prod, "∏_{k=2}^{⌊x⌋} at z/k, like b(z)"),
        Op("divisor-sum", "Sum over divisors", 1, op_divisor_sum, "Σ_{k=2}^{⌊x⌋} at z/k"),
        Op("compose", "Compose", 2, op_compose, "put one identity inside another"),
        Op("mul", "Multiply", 2, op_mul, "multiply two product identities"),
        Op("div", "Divide", 2, op_div, "divide two product identities"),
    ]
}


# ---------- search ----------


def _key(item: dict) -> frozenset:
    c = item["check"]
    return frozenset({normal_src(c["lhs"]), normal_src(c["rhs"])})


def _numeric_key(result: dict) -> tuple | None:
    pts = result.get("points") or []
    if not pts:
        return None
    sides = tuple(sorted((p["lhs"], p["rhs"]) for p in pts))
    return tuple(sorted((tuple(s) for s in zip(*sides, strict=True)), key=str))


_INFINITE = {"nsum", "nprod"}


def nested_infinite(src: str) -> bool:
    """An infinite sum or product inside another one's summand: far too slow to check."""
    for node in ast.walk(ast.parse(src, mode="eval")):
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in _INFINITE:
            inner = [n for a in node.args for n in ast.walk(a)]
            if any(
                isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id in _INFINITE
                for n in inner
            ):
                return True
    return False


def trivial(item: dict, result: dict | None = None) -> str | None:
    """Why a candidate says nothing: both sides the same code, or both sides zero everywhere checked."""
    c = item["check"]
    if normal_src(c["lhs"]) == normal_src(c["rhs"]):
        return "both sides are the same expression"
    if result and result.get("points"):
        try:
            if all(abs(checks._num(p["lhs"])) < 1e-12 for p in result["points"]):
                return "0 = 0"
        except (TypeError, ValueError):
            pass
    return None


def search(
    seeds: list[dict],
    ops: list[str],
    *,
    depth: int = 1,
    limit: int = 60,
    budget: float = 45.0,
    known: list[dict] = (),
) -> dict:
    """Breadth-first over `ops`, `depth` levels deep. Returns verified candidates and why the rest went."""
    started = time.monotonic()
    unknown = [o for o in ops if o not in OPS]
    if unknown:
        raise DeriveError(f"unknown operations: {unknown}")
    seeds = [s for s in seeds if s.get("check") and s.get("kind") != "definition"]
    seen = {_key(i) for i in [*known, *seeds] if i.get("check")}
    seen_num: set = set()
    stats = {"tried": 0, "kept": 0, "failed": 0, "error": 0, "trivial": 0, "duplicate": 0, "too_big": 0}
    found: list[dict] = []
    frontier = seeds
    out_of_time = False
    for level in range(1, depth + 1):
        nxt: list[dict] = []

        def gen(frontier=frontier) -> Iterator[dict]:
            for name in ops:
                op = OPS[name]
                if op.arity == 1:
                    for item in frontier:
                        yield from op.fn(item)
                else:
                    for a in frontier:
                        for b in seeds:
                            yield from op.fn(a, b)

        for cand in gen():
            if len(found) >= limit:
                break
            if time.monotonic() - started > budget:
                out_of_time = True
                break
            stats["tried"] += 1
            c = cand["check"]
            if (
                max(len(c["lhs"]), len(c["rhs"])) > MAX_SRC
                or max(len(cand["lhs"]), len(cand["rhs"])) > MAX_TEX
            ):
                stats["too_big"] += 1
                continue
            if nested_infinite(c["lhs"]) or nested_infinite(c["rhs"]):
                stats["too_big"] += 1
                continue
            if trivial(cand):
                stats["trivial"] += 1
                continue
            k = _key(cand)
            if k in seen:
                stats["duplicate"] += 1
                continue
            seen.add(k)
            result = checks.run(c)
            if result["status"] == "unverified":
                stats["error"] += 1
                continue
            if result["status"] == "failed":
                stats["failed"] += 1
                continue
            if trivial(cand, result):
                stats["trivial"] += 1
                continue
            nk = _numeric_key(result)
            if nk is not None and nk in seen_num:
                stats["duplicate"] += 1
                continue
            if nk is not None:
                seen_num.add(nk)
            cand |= {"status": "verified", "max_error": result["max_error"], "depth": level}
            found.append(cand)
            nxt.append(cand)
            stats["kept"] += 1
        if out_of_time or len(found) >= limit:
            break
        frontier = nxt
    return {
        "candidates": found,
        "stats": stats | {"seconds": round(time.monotonic() - started, 1)},
        "out_of_time": out_of_time,
    }


_KEEP = ("id", "name", "lhs", "rhs", "tags", "conditions", "check", "derivation", "notes")


def candidate(raw: dict) -> dict:
    """A candidate posted back by the client, reduced to the fields a derived identity may carry."""
    item = {k: raw.get(k) for k in _KEEP}
    c = item.get("check") or {}
    if not (item["lhs"] and item["rhs"] and c.get("lhs") and c.get("rhs") and item.get("derivation")):
        raise DeriveError("a derived identity needs both sides, a check and its derivation")
    try:
        for side in (c["lhs"], c["rhs"]):
            checks.compile_expr(side, {k for p in c.get("points") or [] for k in p})
    except checks.CheckError as ex:
        raise DeriveError(str(ex)) from ex
    if not parents_of(item["derivation"]):
        raise DeriveError("derivation has no parents")
    key = hashlib.sha1(f"{c['lhs']}={c['rhs']}".encode()).hexdigest()[:10]
    return item | {
        "id": f"derived-{key}",
        "origin": "derived",
        "kind": "identity",
        "tags": list(item["tags"] or []),
    }
