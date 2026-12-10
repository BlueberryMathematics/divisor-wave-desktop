"""Formula making in the chat: the plot the chat was opened from, and the two tools that answer with
widgets (choice cards with thumbnails, a full plot) instead of text.

A widget result carries `widget`; the chat turns it into its own SSE event and the model only sees
`summary`. Images are WebP files under <data>/lab/chat-plots/, served by GET /lab/chat/plots/<id>.
"""

import io
import json
import math
import re
import threading
import uuid
from pathlib import Path

from pydantic import BaseModel, Field

from ..divisor import expr

PLOT_TYPES: dict[str, tuple[str, str, dict]] = {
    # value: (what it plots, how to write it, default region)
    "complex": (
        "the surface |f(z)| over the complex plane, z = x + iy",
        "write z (or x and y). A product term in k with no \\prod, like "
        "\\beta\\frac{x}{k}\\sin(\\frac{\\pi z}{k}), is read as the divisor wave "
        "|\\prod_{k=2}^{\\lfloor x\\rfloor} term|^{-m}; anything else plots as is.",
        {"xmin": 2, "xmax": 20, "ymin": -5, "ymax": 5},
    ),
    "cpolar": (
        "|f(z)| on a ring: Re z goes once around, Im z runs across",
        "write z, as on the complex plane.",
        {"xmin": 2, "xmax": 20, "ymin": -5, "ymax": 5},
    ),
    "real2d": ("a curve y = f(x)", "write x.", {"xmin": 2, "xmax": 20, "ymin": -5, "ymax": 5}),
    "real3d": ("a height z = f(x, y)", "write x and y.", {"xmin": -5, "xmax": 5, "ymin": -5, "ymax": 5}),
    "polar2d": (
        "a polar curve r = f(θ)",
        "write \\theta (radians).",
        {"xmin": 0, "xmax": 6.2832, "ymin": -5, "ymax": 5},
    ),
    "helix": (
        "a polar curve wound into a spring, r = f(θ) with height θ",
        "write \\theta; a long θ range keeps the turns apart.",
        {"xmin": 2, "xmax": 40, "ymin": -5, "ymax": 5},
    ),
    "polar3d": (
        "a radius over the sphere, r = f(θ, φ), θ from the z axis (0 to π), φ around it (0 to 2π)",
        "write \\theta and \\phi. Keep r positive (add a constant), and put a constant first if the formula "
        "starts with \\prod, or it's read as a divisor product in k.",
        {"xmin": 0, "xmax": 3.1416, "ymin": 0, "ymax": 6.2832},
    ),
}
CURVE_TYPES = ("real2d", "polar2d", "helix")
THUMB_PX, FULL_PX = 360, 1200
# Models like to write "r = ...", "f(\\theta) = ..."; the plot type already says what the formula is.
_LHS = re.compile(r"^\s*(?:[rRyzwWfgh]|\\rho)\s*(?:\([^()=]*\)|\\left\([^=]*?\\right\))?\s*=(?!=)\s*")
_RENDER = threading.Lock()  # pyplot is global state


class ChatContext(BaseModel):
    plot_type: str = "complex"
    xmin: float | None = None
    xmax: float | None = None
    ymin: float | None = None
    ymax: float | None = None
    latex: str | None = Field(default=None, max_length=4000)


def context_prompt(ctx: ChatContext | None) -> str:
    if ctx is None or ctx.plot_type not in PLOT_TYPES:
        return ""
    what, how, region = PLOT_TYPES[ctx.plot_type]
    r = _region(ctx)
    lines = [
        "",
        f"The owner opened this chat from the Plot page to make formulas for {what}. In LaTeX, {how}",
        f"The region is {r['xmin']:g} to {r['xmax']:g}"
        + ("" if ctx.plot_type in CURVE_TYPES else f" by {r['ymin']:g} to {r['ymax']:g}")
        + ".",
    ]
    if ctx.latex:
        lines.append(f"The formula on the page now: {ctx.latex}")
    lines.append(
        "When you have formulas to offer, call suggest_formulas with 2 to 4 of them; the app checks and "
        "draws each, and the owner picks one. Call plot_formula to show one large. The cards already show "
        "each formula, its name and its idea, so after the call write one short sentence at most "
        "(for example which one you'd try first). Never list, number or describe the formulas again in text."
    )
    return "\n".join(lines)


def _region(ctx: ChatContext) -> dict:
    base = dict(PLOT_TYPES.get(ctx.plot_type, PLOT_TYPES["complex"])[2])
    for k in ("xmin", "xmax", "ymin", "ymax"):
        if getattr(ctx, k) is not None:
            base[k] = getattr(ctx, k)
    return base


def plots_dir(data_dir: Path) -> Path:
    return data_dir / "lab" / "chat-plots"


def scale_for(ctx: ChatContext, latex: str) -> str:
    """ "soft" when poles dwarf the rest (a product's |∏|^-m on a curve becomes a few stray spikes on a
    raw scale; the soft cap W/(1+W) keeps the shape and shows the zeros as dips), else "auto"."""
    if ctx.plot_type in ("complex", "cpolar"):
        return "auto"  # these normalize
    import numpy as np

    from ..divisor.render import _eval, norm_flag

    r = _region(ctx)
    if ctx.plot_type in CURVE_TYPES:
        X, Y = np.linspace(r["xmin"], r["xmax"], 2000)[None, :], np.zeros((1, 2000))
    else:
        X, Y = np.meshgrid(np.linspace(r["xmin"], r["xmax"], 60), np.linspace(r["ymin"], r["ymax"], 60))
    req = _request(ctx, latex, 100, "auto")
    try:
        W = np.abs(_eval(req, expr.custom_spec(latex, ctx.plot_type), X, Y, norm_flag(req)))
    except Exception:  # noqa: BLE001 - the draw reports the error
        return "auto"
    W = W[np.isfinite(W)]
    if W.size < 10:
        return "soft"
    typical = float(np.median(W)) or float(np.percentile(W, 75)) or 1e-12
    return "soft" if float(np.percentile(W, 99)) / typical > 1e3 else "auto"


def _request(ctx: ChatContext, latex: str, points: int, scale: str):
    from ..divisor.render import PlotRequest

    r = _region(ctx)
    if ctx.plot_type in ("complex", "cpolar"):
        points *= 4  # divisor waves have poles at the integers; a coarse grid steps over them
    span = r["xmax"] - r["xmin"]
    if ctx.plot_type in CURVE_TYPES:
        step = span / (points * 4)
    else:
        step = math.sqrt(span * (r["ymax"] - r["ymin"]) / points)
    return PlotRequest(
        function="custom",
        latex=latex,
        plot_type=ctx.plot_type,  # type: ignore[arg-type]
        resolution=round(max(step, 1e-4), 5),
        normalize=ctx.plot_type in ("complex", "cpolar"),
        scale=scale,  # type: ignore[arg-type]
        **r,
    )


def _draw(data_dir: Path, ctx: ChatContext, latex: str, name: str, px: int, points: int, scale: str) -> str:
    from PIL import Image

    from ..divisor.render import render_png

    spec = expr.custom_spec(latex, ctx.plot_type)
    req = _request(ctx, latex, points, scale)
    with _RENDER:
        png = render_png(req, name or "Formula", spec)
    out = plots_dir(data_dir)
    out.mkdir(parents=True, exist_ok=True)
    pid = uuid.uuid4().hex[:12]
    with Image.open(io.BytesIO(png)) as im:
        im.thumbnail((px, px))
        im.convert("RGB").save(out / f"{pid}.webp", "WEBP", quality=85, method=4)
    return pid


def _formulas(formulas) -> list[dict]:
    if isinstance(formulas, str):
        formulas = json.loads(formulas)
    if isinstance(formulas, dict):
        formulas = [formulas]
    out = []
    for f in formulas[:6]:
        if isinstance(f, str):
            f = {"latex": f}
        if isinstance(f, dict) and str(f.get("latex", "")).strip():
            item = {k: str(f.get(k, "")).strip()[:4000] for k in ("latex", "name", "idea")}
            item["latex"] = strip_lhs(item["latex"])
            out.append(item)
    if not out:
        raise ValueError('formulas is a JSON list like [{"latex": "...", "name": "...", "idea": "..."}]')
    return out


def strip_lhs(latex: str) -> str:
    return _LHS.sub("", latex, count=1).strip()


def suggest(data_dir: Path, ctx: ChatContext, formulas) -> dict:
    items = []
    for f in _formulas(formulas):
        item = {**f, "ok": True, "error": None, "image": None, "scale": scale_for(ctx, f["latex"])}
        try:
            item["image"] = _draw(data_dir, ctx, f["latex"], f["name"], THUMB_PX, 6000, item["scale"])
        except Exception as ex:  # noqa: BLE001
            item.update(ok=False, error=str(ex)[:300])
        items.append(item)
    good = [i["name"] or i["latex"][:40] for i in items if i["ok"]]
    bad = [f"{i['name'] or i['latex'][:40]}: {i['error']}" for i in items if not i["ok"]]
    summary = f"Shown to the owner as choices: {', '.join(good) or 'none'}."
    if bad:
        summary += f" These failed to parse or draw, fix them before offering again: {'; '.join(bad)}"
    return {
        "summary": summary,
        "widget": {"kind": "choices", "plot_type": ctx.plot_type, "region": _region(ctx), "items": items},
    }


def plot(data_dir: Path, ctx: ChatContext, latex: str, name: str = "") -> dict:
    latex = strip_lhs(latex)
    scale = scale_for(ctx, latex)
    image = _draw(data_dir, ctx, latex, name, FULL_PX, 40000, scale)
    return {
        "summary": f"Plotted {name or latex[:40]} for the owner.",
        "widget": {
            "kind": "plot",
            "plot_type": ctx.plot_type,
            "region": _region(ctx),
            "items": [
                {
                    "latex": latex,
                    "name": name,
                    "idea": "",
                    "ok": True,
                    "error": None,
                    "image": image,
                    "scale": scale,
                }
            ],
        },
    }
