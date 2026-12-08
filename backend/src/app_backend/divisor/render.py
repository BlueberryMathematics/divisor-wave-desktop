"""Renders a function to PNG: a surface over the complex plane, a real curve or surface, or a polar one."""

import io
import json
import math
from typing import Literal, get_args

import matplotlib.pyplot as plt
import numpy as np
from matplotlib.collections import LineCollection
from matplotlib.colors import LightSource, Normalize
from matplotlib.ticker import FuncFormatter, MaxNLocator
from mpl_toolkits.axes_grid1 import make_axes_locatable
from pydantic import BaseModel, Field, model_validator

from . import compute
from .compute import compute_grid
from .special_functions import Special_Functions

FUNCTION_NAMES: dict[str, str] = {
    "1": "Product of Sin",
    "2": "Product of Product Rep. for Sin",
    "3": "Product of Product Rep. for Sin (Complex)",
    "4": "Complex Playground Demo",
    "5": "Riesz Product — Cos",
    "6": "Riesz Product — Sin",
    "7": "Riesz Product — Tan",
    "8": "Viète Product — Cos",
    "9": "Viète Product — Sin",
    "10": "Viète Product — Tan",
    "11": "Cos of Product of Sin",
    "12": "Sin of Product of Sin",
    "13": "Cos of Product Rep. of Sin",
    "14": "Sin of Product Rep. of Sin",
    "15": "Binary Prime Indicator H",
    "16": "Prime Output Indicator J",
    "17": "BOPIF Q Alternation Series",
    "18": "Dirichlet Eta from BOPIF",
    "19": "Basic: |loggamma(z)|",
    "20": "Basic: 1/(1+z²)",
    "21": "Basic: |z^z|",
    "22": "Basic: gamma(z)",
    "23": "Log of Product Rep. for Sin",
    "24": "Gamma of Product Rep. for Sin",
    "25": "Gamma Form Product Rep. for Sin",
    "26": "Custom Riesz — Tan",
    "27": "Custom Viète — Cos",
    "28": "Half-Base Viète — Sin",
    "29": "Log-Power-Base Viète — Sin",
    "30": "Riesz Tan + Prime Indicator",
    "31": "Nested Roots Product for 2",
    "32": "Product Factory (Custom Formula)",
}

Colormap = Literal["prism", "jet", "plasma", "viridis", "magma"]
COLORMAPS = get_args(Colormap)

# Each point is one Python call on the scalar fallback path, so cap the grid size.
MAX_POINTS = 400_000

# complex: |f(z)| over z = x + iy. real2d: y = f(x). real3d: z = f(x, y). polar2d: r = f(θ), with θ over
# [xmin, xmax]. polar3d: r = f(θ, φ), θ (from the z axis) over [xmin, xmax] and φ over [ymin, ymax].
# helix: r = f(θ) wound into a spring, height θ, so a long θ range keeps every turn apart.
# cpolar: |f(z)| with z = r e^{iθ}, r over [xmin, xmax] and θ over [ymin, ymax], drawn over the disk.
PlotType = Literal["complex", "cpolar", "real2d", "real3d", "polar2d", "polar3d", "helix"]
CURVES = ("real2d", "polar2d", "helix")
# Drawn as a height field over (x, y), so the GPU renderer can show them too.
HEIGHT_FIELDS = ("complex", "real3d")
AXES = {"complex": ("Real Axis", "Imaginary Axis", "Value"), "real3d": ("x", "y", "z = f(x, y)")}
TYPE_TAGS = {"cpolar": "[z = re^{iθ}]", "helix": "[spring r = f(θ)]", "real2d": "[y = f(x)]", "real3d": "[z = f(x, y)]", "polar2d": "[r = f(θ)]", "polar3d": "[r = f(θ, φ)]"}


class PlotRequest(BaseModel):
    # A library or user id, "custom" (plots `latex`), or "lab:<id>" (a lab formula).
    function: str
    # Kept on lab plots too, so the gallery shows what was plotted even if the lab row changes.
    latex: str | None = Field(default=None, max_length=4000)
    plot_type: PlotType = "complex"
    # Curves only: draw r = f(θ) on x/y axes, or y = f(x) on polar axes. Same points, other grid.
    swap_axes: bool = False
    # Complex polar: "ring" bends the plane's strip into an annulus, Re z around it and Im z across, one
    # turn over [xmin, xmax]. "radial" is z = r e^{iθ}, r over [xmin, xmax] and θ over [ymin, ymax].
    polar_map: Literal["ring", "radial"] = "ring"
    # Off: no box, grid lines, ticks or axis names (the colorbar stays).
    show_axes: bool = True
    mode: Literal["2d", "3d"] = "3d"
    normalize: bool = False
    # "log" and "soft" plot the raw function on a monotone scale, so tall poles keep rising; Γ normalize
    # (W / Γ(W)) peaks near W ≈ 1.5 and folds large values back to 0.
    scale: Literal["auto", "log", "soft"] = "auto"
    colormap: Colormap = "viridis"
    # Which renderer drew it: matplotlib here, or the GPU renderer in the app (saved via /plots/snapshot).
    renderer: Literal["matplotlib", "gpu"] = "matplotlib"
    # GPU renderer only: the saved orbit camera, position xyz then target xyz. matplotlib uses elev/azim.
    camera: list[float] | None = Field(default=None, min_length=6, max_length=6)
    resolution: float = Field(default=0.15, gt=0, le=5)
    xmin: float = 2.0
    xmax: float = 20.0
    ymin: float = -5.0
    ymax: float = 5.0
    elev: float = Field(default=30.0, ge=-90, le=90)
    azim: float = Field(default=-70.0, ge=-360, le=360)
    m: float | None = None
    beta: float | None = None
    col_normalize: bool = False
    power_stretch: float = Field(default=1.0, gt=0, le=1)
    # 3D box height relative to its 5 x 5 floor.
    height: float = Field(default=1.0, ge=0.25, le=6)
    # 3D floor in the region's own proportions (a long strip stays long) instead of a square.
    true_aspect: bool = False
    # Lighting: brightness multiplier, direction (LightSource azdeg) and height in degrees. shine and
    # hover_contours are GPU-only and accepted so one params object serves both renderers.
    light_strength: float = Field(default=1.0, ge=0.1, le=5)
    light_azim: float = Field(default=315.0, ge=0, le=360)
    light_elev: float = Field(default=45.0, ge=0, le=90)
    shine: float = Field(default=0.45, ge=0, le=1)
    hover_contours: bool = False
    # Pole detail: same point count, rows and columns respaced to crowd in where the surface bends.
    adaptive: bool = False
    # Green's theorem at the integers: disk radius for /api/flux (the toggle itself lives in the app).
    green: bool = False
    green_eps: float = Field(default=0.35, ge=0.05, le=0.49)
    # "gamma" colors a 3D surface by the Γ-normalized values instead of its own height.
    color_by: Literal["height", "gamma"] = "height"
    # Shade a 3D surface with a light source, so steep walls read as shapes.
    lighting: bool = False

    @model_validator(mode="after")
    def _check_region(self) -> "PlotRequest":
        if self.xmax <= self.xmin or self.ymax <= self.ymin:
            raise ValueError("Each range needs max > min")
        points = (self.xmax - self.xmin) / self.resolution
        if self.plot_type == "cpolar" and self.polar_map == "radial":
            points *= (self.ymax - self.ymin) / _theta_step(self)
        elif self.plot_type not in CURVES:
            points *= (self.ymax - self.ymin) / self.resolution
        if points > MAX_POINTS:
            raise ValueError(f"{points:,.0f} grid points; raise the resolution step (max {MAX_POINTS:,})")
        return self


SCALE_TAGS = {"log": "[Log scale]", "soft": "[Soft cap W/(1+W)]"}


def apply_scale(W: np.ndarray, scale: str) -> np.ndarray:
    """Monotone rescaling of the raw surface: signed log10(1 + |W|), or W / (1 + |W|) into (-1, 1)."""
    W = np.asarray(W, dtype=float)
    if scale == "log":
        return np.sign(W) * np.log10(1 + np.abs(W))
    if scale == "soft":
        return W / (1 + np.abs(W))
    return W


def _log_tick(v: float, _pos: int) -> str:
    """A tick on the log10(1 + |W|) axis, labelled with the real value it stands for."""
    if abs(v) < 1e-9:
        return "0"
    sign = "-" if v < 0 else ""
    v = abs(v)
    return f"{sign}{10**v - 1:.3g}" if v < 3 else f"{sign}$10^{{{v:.3g}}}$"


_LOG_TICKS = FuncFormatter(_log_tick)


def norm_flag(req: PlotRequest) -> str:
    return "Y" if req.normalize and req.scale == "auto" else "N"


def title_for(req: PlotRequest, name: str) -> str:
    parts = [name, SCALE_TAGS.get(req.scale) or ("[Normalized]" if req.normalize else "[Raw]")]
    if req.plot_type in TYPE_TAGS:
        ring = req.plot_type == "cpolar" and req.polar_map == "ring"
        parts.insert(1, "[ring: Re z around, Im z across]" if ring else TYPE_TAGS[req.plot_type])
    if req.swap_axes and req.plot_type in ("real2d", "polar2d"):
        parts.insert(2, "[on polar axes]" if req.plot_type == "real2d" else "[on x/y axes]")
    coeffs = [f"m={req.m}" if req.m is not None else "", f"β={req.beta}" if req.beta is not None else ""]
    if any(coeffs):
        parts.append("[" + ", ".join(c for c in coeffs if c) + "]")
    if req.col_normalize:
        parts.append("+col-norm")
    if req.power_stretch < 1.0:
        parts.append(f"p={req.power_stretch:.2f}")
    if _gamma_colors(req):
        parts.append("[Γ colors]")
    return "  ".join(parts)


def _theta_step(req) -> float:
    """θ step for complex polar: samples on the outer rim sit one resolution step apart, like the plane's."""
    return req.resolution / max(abs(req.xmax), abs(req.xmin), req.resolution)


def disk(req: PlotRequest, name: str, formula: dict | None = None):
    """(R, TH, W, title) for complex polar: where each sample is drawn (radius, angle) and its value."""
    if req.polar_map == "ring":
        X, Y = np.meshgrid(_axis(req.xmin, req.xmax, req.resolution), _axis(req.ymin, req.ymax, req.resolution))
        W, title = _shaped(req, name, _grid(req, formula, X, Y, norm_flag(req)))
        # Inner hole as wide as the band, so the ring reads as a ring.
        return Y - 2 * req.ymin + req.ymax, 2 * np.pi * (X - req.xmin) / (req.xmax - req.xmin), W, title
    R, TH = np.meshgrid(_axis(req.xmin, req.xmax, req.resolution), _axis(req.ymin, req.ymax, _theta_step(req)))
    W, title = _shaped(req, name, _grid(req, formula, R * np.cos(TH), R * np.sin(TH), norm_flag(req)))
    return R, TH, W, title


def _ring_ticks(req: PlotRequest) -> tuple[np.ndarray, list[str]]:
    """Angles around the ring and the Re z each one stands for."""
    xs = MaxNLocator(8).tick_values(req.xmin, req.xmax)
    xs = xs[(xs >= req.xmin) & (xs < req.xmax - 1e-9)]
    return 2 * np.pi * (xs - req.xmin) / (req.xmax - req.xmin), [f"{v:g}" for v in xs]


def render_disk_png(req: PlotRequest, name: str, formula: dict | None = None) -> bytes:
    R, TH, W, title = disk(req, name, formula)
    cmap = plt.get_cmap(req.colormap)
    with plt.style.context("dark_background"):
        if req.mode == "2d":
            fig = plt.figure(figsize=(10, 9))
            ax = fig.add_subplot(111, projection="polar")
            mesh = ax.pcolormesh(TH, R, W, cmap=cmap, shading="auto")
            if req.polar_map == "ring":
                ang, labels = _ring_ticks(req)
                ax.set_xticks(ang, labels)
                ax.set_yticks([])
                ax.set_xlabel("Re z around, Im z across")
            _colorbar(fig, ax, mesh, req, "|f|", pad=0.1, shrink=0.8)
        else:
            fig = plt.figure(figsize=(13, 11))
            ax = fig.add_subplot(111, projection="3d")
            ax.view_init(elev=req.elev, azim=req.azim)
            X, Y = R * np.cos(TH), R * np.sin(TH)
            norm = _spread(W)
            rgb = cmap(norm(W))[..., :3]
            if req.lighting:
                light = LightSource(azdeg=req.light_azim, altdeg=req.light_elev)
                rgb = light.shade_rgb(rgb, W, blend_mode="soft", vert_exag=0.3)
                rgb = 1 - (1 - np.clip(rgb, 0, 1)) ** req.light_strength
            ax.plot_surface(X, Y, W, rstride=1, cstride=1, facecolors=rgb, shade=False, linewidth=0, antialiased=False)
            ax.set_box_aspect((1, 1, 0.6 * req.height))
            _dark_panes(ax)
            ring = req.polar_map == "ring"
            ax.set_xlabel("" if ring else "Re z = r cos θ")
            ax.set_ylabel("" if ring else "Im z = r sin θ")
            if ring:
                # Re z marked around the outer edge instead of x/y ticks, which mean nothing here.
                ax.set_xticks([])
                ax.set_yticks([])
                ang, labels = _ring_ticks(req)
                rim = float(np.max(R)) * 1.12
                for a, lab in zip(ang, labels):
                    ax.text(rim * np.cos(a), rim * np.sin(a), float(np.min(W)), lab, ha="center", fontsize=9)
            ax.set_zlabel("|f|")
            _colorbar(fig, ax, plt.cm.ScalarMappable(norm=norm, cmap=cmap), req, "|f|", shrink=0.6, pad=0.08)
        ax.set_title(title)
        return _png(fig, req)


def _gamma_colors(req: PlotRequest) -> bool:
    return req.plot_type in HEIGHT_FIELDS and req.mode == "3d" and req.color_by == "gamma" and norm_flag(req) != "Y"


def _grid(req: PlotRequest, formula: dict | None, X: np.ndarray, Y: np.ndarray, flag: str) -> np.ndarray:
    if formula is not None:
        from . import expr

        return expr.compute_grid(
            formula,
            flag,
            X,
            Y,
            m=req.m,
            beta=req.beta,
            col_normalize=req.col_normalize,
            power_stretch=req.power_stretch,
        )
    return compute_grid(
        req.function,
        flag,
        X,
        Y,
        m_override=req.m,
        beta_override=req.beta,
        col_normalize=req.col_normalize,
        power_stretch=req.power_stretch,
    )


def surface(req: PlotRequest, name: str, formula: dict | None = None):
    """The grid both renderers draw: (X, Y, W, G or None, title). `formula` is a spec from expr.custom_spec /
    lab_spec; without one, `req.function` is a library id."""
    xs, ys = np.arange(req.xmin, req.xmax, req.resolution), np.arange(req.ymin, req.ymax, req.resolution)
    if req.adaptive and req.plot_type == "complex":
        xs, ys = adaptive_axes(req, formula, xs, ys)
    X, Y = np.meshgrid(xs, ys)
    W = _grid(req, formula, X, Y, norm_flag(req))
    # Γ pattern: the Γ-normalized surface's colors painted onto this one, so its bands follow the real shape.
    G = _grid(req, formula, X, Y, "Y") if _gamma_colors(req) else None
    W, title = _shaped(req, name, W)
    return X, Y, W, G, title


def _axis(lo: float, hi: float, step: float) -> np.ndarray:
    """lo to hi in steps of `step`, hi included, so a polar sweep closes."""
    return np.linspace(lo, hi, max(2, int(round((hi - lo) / step)) + 1))


def _shaped(req: PlotRequest, name: str, W: np.ndarray) -> tuple[np.ndarray, str]:
    """Scale, then cap the poles; returns the values and the title saying what was done."""
    W = apply_scale(W, req.scale)
    # Log already tames poles; capping it would hide exactly the heights the scale is there to show.
    if req.scale == "log":
        W, clipped = np.where(np.isfinite(W), W, np.max(W[np.isfinite(W)], initial=0)), None
    else:
        W, clipped = clip_spikes(W)
    return W, title_for(req, name) + (f"  [clipped at {clipped:.3g}]" if clipped is not None else "")


def curve(req: PlotRequest, name: str, formula: dict | None = None):
    """(t, W, title) for a curve: y = f(x) over x, or r = f(θ) over θ, both evaluated on the real line."""
    t = _axis(req.xmin, req.xmax, req.resolution)
    T = t[None, :]
    W = _grid(req, formula, T, np.zeros_like(T), norm_flag(req))[0]
    W, title = _shaped(req, name, W)
    return t, W, title


def sphere(req: PlotRequest, name: str, formula: dict | None = None):
    """(X, Y, Z, R, title) for r = f(θ, φ): θ measured from the z axis, φ around it."""
    TH, PH = np.meshgrid(_axis(req.xmin, req.xmax, req.resolution), _axis(req.ymin, req.ymax, req.resolution))
    R, title = _shaped(req, name, _grid(req, formula, TH, PH, norm_flag(req)))
    return R * np.sin(TH) * np.cos(PH), R * np.sin(TH) * np.sin(PH), R * np.cos(TH), R, title


ADAPT_GAIN = 12.0


def _respace(coarse: np.ndarray, rough: np.ndarray, n: int) -> np.ndarray:
    """n points over coarse's span, spaced so each gap holds an equal share of 1 + gain * roughness."""
    peak = rough.max()
    dens = 1.0 + ADAPT_GAIN * (rough / peak if peak > 0 else rough)
    # Widen each bump a little so the sides of a pole get points too, not just its center line.
    dens = np.convolve(np.pad(dens, 2, mode="edge"), np.ones(5) / 5, mode="valid")
    seg = 0.5 * (dens[1:] + dens[:-1]) * np.diff(coarse)
    cdf = np.concatenate([[0.0], np.cumsum(seg)])
    return np.interp(np.linspace(0, cdf[-1], n), cdf, coarse)


def adaptive_axes(req: PlotRequest, formula: dict | None, xs: np.ndarray, ys: np.ndarray):
    """Respaces xs and ys (same lengths, same ends) toward the columns and rows where a coarse pass
    at twice the step bends hardest. Poles of these products sit on a few lines, so a tensor grid
    catches them without breaking the mesh into patches."""
    if len(xs) < 8 or len(ys) < 8:
        return xs, ys
    cx = np.append(xs[::2], xs[-1]) if (len(xs) - 1) % 2 else xs[::2]
    cy = np.append(ys[::2], ys[-1]) if (len(ys) - 1) % 2 else ys[::2]
    CX, CY = np.meshgrid(cx, cy)
    W = apply_scale(_grid(req, formula, CX, CY, norm_flag(req)), req.scale)
    W, _ = clip_spikes(np.where(np.isfinite(W), W, np.nan))
    span = float(np.ptp(W)) or 1.0
    W = W / span
    # Bend per node: |second difference|, plus the slope so a steep wall counts too.
    def bend(A: np.ndarray, axis: int) -> np.ndarray:
        d1 = np.abs(np.diff(A, axis=axis))
        d2 = np.abs(np.diff(A, n=2, axis=axis))
        pad = [(0, 0)] * 2
        pad[axis] = (1, 1)
        d2 = np.pad(d2, pad, mode="edge")
        pad[axis] = (0, 1)
        return d2 + 0.5 * np.pad(d1, pad, mode="edge")

    rx = bend(W, 1).max(axis=0)
    ry = bend(W, 0).max(axis=1)
    xs2, ys2 = _respace(cx, rx, len(xs)), _respace(cy, ry, len(ys))
    # Lines through every pole and through the exact peak of the ring around it, so a spike reaches
    # its true height instead of whatever the nearest sample happened to catch.
    px, py, rims = pole_lines(req, formula, cx, cy)
    if len(px):
        xs2 = np.unique(np.clip(np.concatenate([xs2, px, *rims[0]]), xs[0], xs[-1]))
        ys2 = np.unique(np.clip(np.concatenate([ys2, py, *rims[1]]), ys[0], ys[-1]))
    return xs2, ys2


MAX_POLES = 80


def _eval(req: PlotRequest, formula: dict | None, X: np.ndarray, Y: np.ndarray, flag: str) -> np.ndarray:
    """The surface at arbitrary points, before the whole-grid shaping (column normalize, stretch)."""
    plain = req.model_copy(update={"col_normalize": False, "power_stretch": 1.0})
    X, Y = np.broadcast_arrays(np.asarray(X, dtype=float), np.asarray(Y, dtype=float))
    shape = X.shape
    X2, Y2 = (X.reshape(1, -1), Y.reshape(1, -1)) if X.ndim != 2 else (X, Y)
    with np.errstate(all="ignore"):
        return np.asarray(_grid(plain, formula, X2, Y2, flag), dtype=float).reshape(shape)


def pole_lines(req: PlotRequest, formula: dict | None, cx: np.ndarray, cy: np.ndarray):
    """Poles of the surface (where the raw magnitude blows up) found on the coarse grid and refined,
    plus, per pole, the offsets along +-x and +-y where the plotted value peaks on its way in.

    Approaching a pole |f| runs continuously up to infinity, so a normalized surface W/Γ(W) passes its
    maximum on a thin ring around it: the spike's true top. Raw surfaces have no ring; there the line
    just off the pole carries it to the cap. Returns (px, py, ((x lines), (y lines)))."""
    hx, hy = float(np.median(np.diff(cx))), float(np.median(np.diff(cy)))
    CX, CY = np.meshgrid(cx, cy)
    # Raw magnitude without the 0 that non-finite values become: a pole is where it is largest.
    raw = _eval(req, formula, CX, CY, "N")
    L = np.where(np.isfinite(raw) & (raw > 0), np.log(np.where(raw > 0, raw, 1)), -np.inf)
    L = np.where(raw == 0, np.inf, L)  # 0 here means the power overflowed at the pole itself
    finite = L[np.isfinite(L)]
    if finite.size < 16:
        return np.array([]), np.array([]), ((), ())
    # Small m makes these poles rise only logarithmically, so the bar is a percentile, not a z-score.
    thresh = float(np.percentile(finite, 97))
    P = np.pad(L, 1, constant_values=-np.inf)
    peak = (L >= thresh) & np.all(
        [L >= P[1 + di : P.shape[0] - 1 + di, 1 + dj : P.shape[1] - 1 + dj] for di in (-1, 0, 1) for dj in (-1, 0, 1)],
        axis=0,
    )
    j, i = np.nonzero(peak)
    if not len(i):
        return np.array([]), np.array([]), ((), ())
    order = np.argsort(-np.nan_to_num(L[j, i], posinf=1e300))[:MAX_POLES]
    px, py = cx[i[order]].astype(float), cy[j[order]].astype(float)
    # Zoom in on each pole: 9 x 9 samples, keep the largest, shrink the box, three times.
    t = np.linspace(-1, 1, 9)
    bx, by = hx, hy
    for _ in range(4):
        X = px[:, None, None] + bx * t[None, None, :]
        Y = py[:, None, None] + by * t[None, :, None]
        X, Y = np.broadcast_arrays(X, Y)
        R = _eval(req, formula, X.reshape(len(px), -1), Y.reshape(len(px), -1), "N")
        R = np.where(R == 0, np.inf, np.nan_to_num(R, nan=-np.inf))
        best = np.argmax(R, axis=1)
        px, py = X.reshape(len(px), -1)[np.arange(len(px)), best], Y.reshape(len(px), -1)[np.arange(len(px)), best]
        bx, by = bx / 4, by / 4
    # Snap to a nearby integer or half-integer when the refined spot is that close: the poles of these
    # products sit on them, and the zoom above only gets within h/256.
    for v, h in ((px, hx), (py, hy)):
        snap = np.round(v * 2) / 2
        close = np.abs(v - snap) < h / 64
        v[close] = snap[close]

    flag = norm_flag(req)
    xlines, ylines = [], []
    if flag == "Y":
        # Ring peak along each of the four directions, searched outward then refined by golden section in
        # log distance. With a small m the ring can sit 1e-24 from the pole; Im offsets that small are
        # still representable next to y = 0 (Re offsets next to n aren't, and those just stay at the pole).
        r = np.geomspace(1e-80, 8 * max(hx, hy), 240)
        phi = (np.sqrt(5) - 1) / 2
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            V = _eval(req, formula, px[:, None] + dx * r, py[:, None] + dy * r, "Y")
            k = np.clip(np.argmax(np.nan_to_num(V, nan=-np.inf), axis=1), 1, len(r) - 2)
            a, b = np.log(r[k - 1]), np.log(r[k + 1])
            for _ in range(40):
                c, d = b - phi * (b - a), a + phi * (b - a)
                fc = _eval(req, formula, px + dx * np.exp(c), py + dy * np.exp(c), "Y")
                fd = _eval(req, formula, px + dx * np.exp(d), py + dy * np.exp(d), "Y")
                left = np.nan_to_num(fc, nan=-np.inf) >= np.nan_to_num(fd, nan=-np.inf)
                b, a = np.where(left, d, b), np.where(left, a, c)
            rr = np.exp((a + b) / 2)
            (xlines if dx else ylines).append(px + dx * rr if dx else py + dy * rr)
    else:
        # Raw: a hair off the pole is already past the cap.
        for sgn in (1, -1):
            xlines.append(px + sgn * hx * 1e-3)
            ylines.append(py + sgn * hy * 1e-3)
    return px, py, (tuple(xlines), tuple(ylines))


def integer_flux(req: PlotRequest, formula: dict | None = None, samples: int = 360) -> dict:
    """Green's theorem on the plotted function f at each integer n in the region: the outward flux of
    grad ln|f| through |z - n| = eps, over 2 pi. Where ln|f| is harmonic (f analytic, nonzero) that is
    zeros minus poles of f inside the disk, so a surface W = |g|^-m gives -m per zero of g. Uses the raw
    surface (no Γ normalization, scale, column normalize or power stretch), and a radial central difference for the normal derivative."""
    eps = req.green_eps
    lo, hi = math.ceil(max(req.xmin + eps, 1)), math.floor(req.xmax - eps)
    ns = list(range(lo, hi + 1))[:200] if req.ymin <= -eps and req.ymax >= eps else []
    if not ns:
        return {"eps": eps, "rings": []}
    th = np.linspace(0, 2 * np.pi, samples, endpoint=False)
    u = np.exp(1j * th)
    h = 0.04 * eps
    rows = [n + r * u for n in ns for r in (eps - h, eps + h)]
    Z = np.array(rows + [np.full(samples, complex(n, 0)) for n in ns])
    with np.errstate(all="ignore"):
        # Before column normalize and power stretch: those rescale ln|f| and would scale the count with them.
        W = np.abs(_eval(req, formula, Z.real, Z.imag, "N"))
        L = np.log(W)
    k = len(ns)
    # For a surface |g|^-m, -flux/m counts g's zeros minus poles. Expression formulas have no such m.
    m = None
    if formula is None and req.function in compute._DEFAULTS:
        m = compute._resolve(req.function, "N", req.m, req.beta)[0]
    elif formula is not None and formula.get("mode") == "term":
        from . import expr

        m = req.m if req.m is not None else expr.TERM_DEFAULTS[0]
    rings = []
    for i, n in enumerate(ns):
        inner, outer = L[2 * i], L[2 * i + 1]
        ok = np.isfinite(inner) & np.isfinite(outer)
        # Bad samples (a zero or pole on the circle itself) make the number meaningless.
        f = float(np.mean((outer - inner) / (2 * h)) * eps) if ok.mean() > 0.98 else None
        c = float(W[2 * k + i][0])
        count = None if f is None or not m else round(-f / m, 3)
        rings.append({"n": n, "flux": None if f is None else round(f, 5), "count": count, "center": c if math.isfinite(c) else None})
    return {"eps": eps, "m": m, "rings": rings}


def _luts() -> dict:
    ramp = np.linspace(0, 1, 256)
    return {c: (plt.get_cmap(c)(ramp)[:, :3] * 255).round().astype(int).ravel().tolist() for c in COLORMAPS}


def shape_bytes(req: PlotRequest, name: str, formula: dict | None = None) -> bytes:
    """Every type that isn't a height field, as geometry for the GPU renderer: a header with kind "shape",
    then float32 blocks W (color value), X, Y, Z (positions in data units), each ny x nx. A curve has ny = 1.

    `frame` picks the axes drawn around it: "xy" and "polar" are flat (seen from above), "box" is 3D.
    `aspect` is the box's proportions; `lift` says the height slider scales its z."""
    t = req.plot_type
    swap = req.swap_axes and t in ("real2d", "polar2d")
    if t in CURVES:
        th, W, title = curve(req, name, formula)
        if t == "helix":
            X, Y, Z, frame, axes = W * np.cos(th), W * np.sin(th), th, "box", ("x = r cos θ", "y = r sin θ", "θ")
        elif (t == "polar2d") != swap:
            # Polar axes: a polar curve, or y = f(x) as the points (x, f(x)) placed by their angle and radius.
            r, a = (W, th) if t == "polar2d" else (np.hypot(th, W), np.arctan2(W, th))
            X, Y, Z, frame, axes = r * np.cos(a), r * np.sin(a), 0 * th, "polar", ("θ", "r", "")
        elif t == "polar2d":
            X, Y, Z, frame, axes = W * np.cos(th), W * np.sin(th), 0 * th, "xy", ("x = r cos θ", "y = r sin θ", "")
        else:
            X, Y, Z, frame, axes = th, W, 0 * th, "xy", ("x", "y = f(x)", "")
        X, Y, Z, W = (a[None, :] for a in (X, Y, Z, W))
        lo, hi = float(np.min(W)), float(np.max(W))
        c = (lo, hi if hi > lo else lo + 1)
    elif t == "polar3d":
        X, Y, Z, W, title = sphere(req, name, formula)
        frame, axes = "box", ("x", "y", "z")
    else:  # cpolar
        R, TH, W, title = disk(req, name, formula)
        X, Y = R * np.cos(TH), R * np.sin(TH)
        flat = req.mode == "2d"
        Z = 0 * W if flat else W
        ring = req.polar_map == "ring"
        frame, axes = ("polar", ("θ", "r", "")) if flat else ("box", ("", "", "|f|") if ring else ("Re z", "Im z", "|f|"))
    if t not in CURVES or t == "helix":
        n = _spread(W)
        c = (float(n.vmin), float(n.vmax))
    span = [float(np.ptp(a)) or 1.0 for a in (X, Y, Z)]
    if frame == "xy" and t == "real2d" and not swap:
        aspect, lift = (2.2, 1.0, 0.0), False
    elif frame in ("xy", "polar"):
        m = max(span[0], span[1])
        aspect, lift = (span[0] / m, span[1] / m, 0.0), False
    elif t == "polar3d":
        m = max(span)
        aspect, lift = tuple(v / m for v in span), False
    else:
        m = max(span[0], span[1])
        aspect, lift = (span[0] / m, span[1] / m, 1.6 if t == "helix" else 0.6), True
    blocks = [np.nan_to_num(np.asarray(a, dtype=np.float32), nan=0.0, posinf=0.0, neginf=0.0) for a in (W, X, Y, Z)]
    head = {
        "kind": "shape",
        "shape": "curve" if t in CURVES else "surface",
        "frame": frame,
        "nx": int(W.shape[1]),
        "ny": int(W.shape[0]),
        "x": [float(np.min(X)), float(np.max(X))],
        "y": [float(np.min(Y)), float(np.max(Y))],
        "z": [float(np.min(Z)), float(np.max(Z))],
        "c": list(c),
        "aspect": list(aspect),
        "lift": lift,
        # The sphere is shaded by its normals in matplotlib too, so it always gets light here.
        "lit": t == "polar3d",
        "layers": 4,
        "title": title,
        "gamma": False,
        "log": req.scale == "log",
        "luts": _luts(),
        "axes": axes,
    }
    if t == "cpolar" and req.polar_map == "ring":
        ang, labels = _ring_ticks(req)
        head["ring"] = {"angles": ang.tolist(), "labels": labels, "inner": float(np.min(R)), "outer": float(np.max(R))}
    return _pack(head, b"".join(b.tobytes() for b in blocks))


def surface_bytes(req: PlotRequest, name: str, formula: dict | None = None) -> bytes:
    """The grid for the GPU renderer: a little-endian u32 header length, a JSON header, then float32 W
    (and G after it when present), row-major ny x nx. Types that aren't height fields go through shape_bytes."""
    if req.plot_type not in HEIGHT_FIELDS:
        return shape_bytes(req, name, formula)
    X, Y, W, G, title = surface(req, name, formula)
    W = np.nan_to_num(W.astype(np.float32), nan=0.0, posinf=0.0, neginf=0.0)
    luts = _luts()
    head = {
        "nx": int(X.shape[1]),
        "ny": int(X.shape[0]),
        "x": [float(X[0, 0]), float(X[0, -1])],
        "y": [float(Y[0, 0]), float(Y[-1, 0])],
        "z": [float(W.min()), float(W.max())],
        "title": title,
        "gamma": G is not None,
        "log": req.scale == "log",
        "luts": luts,
        "axes": AXES[req.plot_type],
    }
    if req.adaptive:
        head |= {"xs": X[0].astype(float).round(6).tolist(), "ys": Y[:, 0].astype(float).round(6).tolist()}
    body = W.tobytes()
    if G is not None:
        body += np.nan_to_num(G.astype(np.float32)).tobytes()
    return _pack(head, body)


def _pack(head: dict, body: bytes) -> bytes:
    raw = json.dumps(head).encode()
    raw += b" " * (-(len(raw) + 4) % 4)  # keep the floats 4-byte aligned
    return len(raw).to_bytes(4, "little") + raw + body


GRID_MAX_STORED = 400_000


def shrink_grid(blob: bytes, max_points: int = GRID_MAX_STORED) -> bytes:
    """Checks a grid from `surface_bytes` and strides it down to at most `max_points` for storage.
    Raises ValueError on anything that isn't one."""
    if len(blob) < 8:
        raise ValueError("Grid too short")
    n = int.from_bytes(blob[:4], "little")
    if n % 4 or 4 + n > len(blob):
        raise ValueError("Bad grid header")
    head = json.loads(blob[4 : 4 + n])
    nx, ny = int(head["nx"]), int(head["ny"])
    layers = int(head.get("layers") or (2 if head.get("gamma") else 1))
    floats = np.frombuffer(blob, dtype="<f4", offset=4 + n)
    if nx < 2 or ny < (1 if head.get("kind") == "shape" else 2) or floats.size != layers * nx * ny:
        raise ValueError("Grid size doesn't match its header")
    step = 1
    while (-(-nx // step)) * (-(-ny // step)) > max_points:
        step += 1
    if step == 1:
        return blob
    grids = floats.reshape(layers, ny, nx)[:, ::step, ::step]
    if head.get("kind") == "shape":
        # Positions travel with the samples, so striding needs no range bookkeeping.
        head |= {"nx": grids.shape[2], "ny": grids.shape[1]}
        return _pack(head, np.ascontiguousarray(grids, dtype="<f4").tobytes())
    (x0, x1), (y0, y1) = head["x"], head["y"]
    last_x, last_y = (nx - 1) // step * step, (ny - 1) // step * step
    head |= {
        "nx": grids.shape[2],
        "ny": grids.shape[1],
        "x": [x0, x0 + (x1 - x0) * last_x / (nx - 1)],
        "y": [y0, y0 + (y1 - y0) * last_y / (ny - 1)],
        "z": [float(grids[0].min()), float(grids[0].max())],
    }
    if "xs" in head:
        xs, ys = head["xs"][::step], head["ys"][::step]
        head |= {"xs": xs, "ys": ys, "x": [xs[0], xs[-1]], "y": [ys[0], ys[-1]]}
    return _pack(head, np.ascontiguousarray(grids, dtype="<f4").tobytes())


def floor_ratio(xspan: float, yspan: float) -> float:
    """Width over depth of a true-proportion 3D floor, capped so an extreme strip stays drawable."""
    return float(np.clip(xspan / yspan, 1 / 8, 8)) if yspan > 0 else 1.0


def _png(fig, req: PlotRequest | None = None) -> bytes:
    if req is not None and not req.show_axes:
        for ax in fig.axes:
            if getattr(ax, "_colorbar", None) is None:
                ax.set_axis_off()
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=150, bbox_inches="tight")
    plt.close(fig)
    return buf.getvalue()


def _colored_line(ax, u: np.ndarray, v: np.ndarray, c: np.ndarray, cmap) -> LineCollection:
    """The curve (u, v) as segments colored by c, so the colormap reads along it."""
    pts = np.column_stack([u, v]).reshape(-1, 1, 2)
    lc = LineCollection(np.concatenate([pts[:-1], pts[1:]], axis=1), cmap=cmap, linewidths=1.6)
    lo, hi = float(np.min(c)), float(np.max(c))
    lc.set_norm(Normalize(lo, hi if hi > lo else lo + 1))
    lc.set_array(0.5 * (c[:-1] + c[1:]))
    ax.add_collection(lc)
    return lc


def _colorbar(fig, ax, mappable, req: PlotRequest, label: str, **kw) -> None:
    bar = fig.colorbar(mappable, ax=ax, label=label, **kw)
    if req.scale == "log":
        bar.ax.yaxis.set_major_formatter(_LOG_TICKS)


def _dark_panes(ax) -> None:
    for axis in (ax.xaxis, ax.yaxis, ax.zaxis):
        axis.set_pane_color((0.08, 0.08, 0.1, 1))
        axis._axinfo["grid"]["color"] = (1, 1, 1, 0.15)


def _spread(v: np.ndarray) -> Normalize:
    """Colors over the 2nd to 98th percentile, so a nearly constant radius still shows its ripples."""
    lo, hi = (float(x) for x in np.percentile(v[np.isfinite(v)], [2, 98]))
    return Normalize(lo, hi if hi > lo else lo + 1e-9)


def render_helix_png(req: PlotRequest, name: str, formula: dict | None = None) -> bytes:
    from mpl_toolkits.mplot3d.art3d import Line3DCollection

    t, W, title = curve(req, name, formula)
    cmap = plt.get_cmap(req.colormap)
    with plt.style.context("dark_background"):
        fig = plt.figure(figsize=(11, 12))
        ax = fig.add_subplot(111, projection="3d")
        ax.view_init(elev=req.elev, azim=req.azim)
        pts = np.column_stack([W * np.cos(t), W * np.sin(t), t]).reshape(-1, 1, 3)
        lc = Line3DCollection(np.concatenate([pts[:-1], pts[1:]], axis=1), cmap=cmap, linewidths=1.4)
        lc.set_norm(_spread(W))
        lc.set_array(0.5 * (W[:-1] + W[1:]))
        ax.add_collection3d(lc)
        reach = max(float(np.max(np.abs(W))), 1e-9) * 1.05
        ax.set_xlim(-reach, reach)
        ax.set_ylim(-reach, reach)
        ax.set_zlim(t[0], t[-1])
        ax.set_box_aspect((1, 1, 1.6 * req.height))
        _dark_panes(ax)
        ax.set_xlabel("x = r cos θ")
        ax.set_ylabel("y = r sin θ")
        ax.set_zlabel("θ")
        _colorbar(fig, ax, lc, req, "r", shrink=0.6, pad=0.08)
        ax.set_title(title)
        return _png(fig, req)


def render_curve_png(req: PlotRequest, name: str, formula: dict | None = None) -> bytes:
    if req.plot_type == "helix":
        return render_helix_png(req, name, formula)
    t, W, title = curve(req, name, formula)
    cmap = plt.get_cmap(req.colormap)
    with plt.style.context("dark_background"):
        polar_axes = (req.plot_type == "polar2d") != req.swap_axes
        if req.plot_type == "real2d" and req.swap_axes:
            # The points (x, f(x)) in polar coordinates.
            t, W = np.arctan2(W, t), np.hypot(t, W)
        elif req.plot_type == "polar2d" and req.swap_axes:
            fig, ax = plt.subplots(figsize=(10, 9))
            lc = _colored_line(ax, W * np.cos(t), W * np.sin(t), W, cmap)
            ax.autoscale()
            ax.set_aspect("equal", adjustable="datalim")
            ax.grid(alpha=0.2)
            ax.set_xlabel("x = r cos θ")
            ax.set_ylabel("y = r sin θ")
            _colorbar(fig, ax, lc, req, "r", pad=0.02, shrink=0.8)
            ax.set_title(title)
            return _png(fig, req)
        if polar_axes:
            fig = plt.figure(figsize=(10, 9))
            ax = fig.add_subplot(111, projection="polar")
            # A negative r is drawn on the opposite side, as in the usual polar convention.
            lc = _colored_line(ax, np.where(W < 0, t + np.pi, t), np.abs(W), W, cmap)
            ax.set_rlim(0, max(float(np.max(np.abs(W))), 1e-9) * 1.05)
            _colorbar(fig, ax, lc, req, "r", pad=0.1, shrink=0.8)
        else:
            fig, ax = plt.subplots(figsize=(14, 6.5))
            lc = _colored_line(ax, t, W, W, cmap)
            ax.set_xlim(t[0], t[-1])
            lo, hi = float(np.min(W)), float(np.max(W))
            pad = 0.05 * (hi - lo) or 0.5
            ax.set_ylim(lo - pad, hi + pad)
            ax.grid(alpha=0.2)
            ax.set_xlabel("x")
            ax.set_ylabel("y = f(x)")
            if req.scale == "log":
                ax.yaxis.set_major_formatter(_LOG_TICKS)
            _colorbar(fig, ax, lc, req, "y", pad=0.01)
        ax.set_title(title)
        return _png(fig, req)


def render_sphere_png(req: PlotRequest, name: str, formula: dict | None = None) -> bytes:
    X, Y, Z, R, title = sphere(req, name, formula)
    cmap = plt.get_cmap(req.colormap)
    with plt.style.context("dark_background"):
        fig = plt.figure(figsize=(12, 11))
        ax = fig.add_subplot(111, projection="3d")
        ax.view_init(elev=req.elev, azim=req.azim)
        norm = _spread(R)
        rgb = cmap(norm(R))[..., :3]
        # Shade by the surface's own normals, so the shape reads even where the color is flat.
        n = np.cross(np.stack([np.gradient(X, axis=1), np.gradient(Y, axis=1), np.gradient(Z, axis=1)], -1),
                     np.stack([np.gradient(X, axis=0), np.gradient(Y, axis=0), np.gradient(Z, axis=0)], -1))
        n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-12
        az, el = np.radians(req.light_azim), np.radians(req.light_elev)
        lit = np.abs(n @ np.array([np.cos(el) * np.cos(az), np.cos(el) * np.sin(az), np.sin(el)]))
        rgb = rgb * (0.35 + 0.65 * lit[..., None])
        if req.lighting:
            rgb = 1 - (1 - np.clip(rgb, 0, 1)) ** req.light_strength
        ax.plot_surface(X, Y, Z, rstride=1, cstride=1, facecolors=rgb, shade=False, linewidth=0, antialiased=False)
        # Equal axes, so a sphere looks round.
        half = max(float(np.ptp(a)) for a in (X, Y, Z)) / 2 or 1.0
        for a, setlim in ((X, ax.set_xlim), (Y, ax.set_ylim), (Z, ax.set_zlim)):
            mid = (float(np.max(a)) + float(np.min(a))) / 2
            setlim(mid - half, mid + half)
        ax.set_box_aspect((1, 1, 1))
        _dark_panes(ax)
        ax.set_xlabel("x")
        ax.set_ylabel("y")
        ax.set_zlabel("z")
        mappable = plt.cm.ScalarMappable(norm=norm, cmap=cmap)
        _colorbar(fig, ax, mappable, req, "r", shrink=0.6, pad=0.08)
        ax.set_title(title)
        return _png(fig, req)


def render_png(req: PlotRequest, name: str, formula: dict | None = None) -> bytes:
    if req.plot_type in CURVES:
        return render_curve_png(req, name, formula)
    if req.plot_type == "polar3d":
        return render_sphere_png(req, name, formula)
    if req.plot_type == "cpolar":
        return render_disk_png(req, name, formula)
    X, Y, W, G, title = surface(req, name, formula)
    xlabel, ylabel, zlabel = AXES[req.plot_type]
    cmap = plt.get_cmap(req.colormap)

    with plt.style.context("dark_background"):
        if req.mode == "2d":
            height = 6.5
            width = min(26.0, max(8.0, height * (req.xmax - req.xmin) / (req.ymax - req.ymin) + 1.2))
            fig, ax = plt.subplots(figsize=(width, height))
            mesh = ax.pcolormesh(X, Y, W, cmap=cmap, shading="auto")
            ax.set_aspect("equal", adjustable="box")
            # A colorbar axis exactly as tall as the plot.
            cax = make_axes_locatable(ax).append_axes("right", size="2.5%", pad=0.1)
            bar = fig.colorbar(mesh, cax=cax, label=zlabel)
            if req.scale == "log":
                bar.ax.yaxis.set_major_formatter(_LOG_TICKS)
        else:
            r = floor_ratio(req.xmax - req.xmin, req.ymax - req.ymin) if req.true_aspect else 1.0
            # A long floor shrinks the box to fit its long side; grow the height with it so it still reads.
            lift = max(1.0, r / 2.5)
            fig = plt.figure(figsize=(min(32.0, 7 + 6 * r), max(7.0, 11 - 0.6 * r)) if r > 1 else (19, 11))
            ax = fig.add_subplot(111, projection="3d")
            ax.view_init(elev=req.elev, azim=req.azim)
            ax.set_box_aspect((5 * r, 5, req.height * lift), zoom=1.3 if r > 1.5 else 1)
            if r > 2:
                ax.yaxis.set_major_locator(MaxNLocator(3))
                ax.zaxis.set_major_locator(MaxNLocator(4))
            if G is not None or req.lighting:
                if G is not None:
                    rgb = cmap(np.clip(np.nan_to_num(G) / 2.0, 0, 1))[..., :3]
                else:
                    lo, hi = float(np.nanmin(W)), float(np.nanmax(W))
                    rgb = cmap((W - lo) / (hi - lo) if hi > lo else np.zeros_like(W))[..., :3]
                # Γ-normalized heights span about 0..2, so they need more exaggeration than a log surface.
                exag = 4.0 if norm_flag(req) == "Y" else 0.3
                light = LightSource(azdeg=req.light_azim, altdeg=req.light_elev)
                shaded = light.shade_rgb(rgb, W, blend_mode="soft", vert_exag=exag)
                # Brightness: above 1 lifts the darks toward white, below 1 darkens, never clipping.
                shaded = 1 - (1 - np.clip(shaded, 0, 1)) ** req.light_strength
                ax.plot_surface(X, Y, W, rstride=1, cstride=1, facecolors=shaded, shade=False, linewidth=0)
            else:
                ax.plot_surface(X, Y, W, rstride=1, cstride=1, cmap=cmap)
            ax.set_zlabel(zlabel, labelpad=12)
            if req.scale == "log":
                ax.zaxis.set_major_formatter(_LOG_TICKS)
        ax.set_xlabel(xlabel, labelpad=14 if req.mode == "3d" else 4)
        ax.set_ylabel(ylabel)
        ax.set_title(title)
        return _png(fig, req)


def clip_spikes(W: np.ndarray) -> tuple[np.ndarray, float | None]:
    """Caps poles to the typical range, so the height axis and colormap look the same whatever the
    grid step. A step that lands a sample on a pole otherwise stretches both and flattens the rest.

    The typical range is the 0.5th to 99.5th percentile; values more than half that span outside it
    are capped. Returns the grid and the upper cap (None when nothing was capped). Non-finite points
    become the upper cap.
    """
    W = np.asarray(W, dtype=float)
    finite = np.isfinite(W)
    if not finite.any():
        return np.zeros_like(W), None
    lo, hi = (float(v) for v in np.percentile(W[finite], [0.5, 99.5]))
    pad = 0.5 * (hi - lo) or 0.5 * abs(hi) or 1.0
    floor, cap = lo - pad, hi + pad
    if finite.all() and W[finite].min() >= floor and W[finite].max() <= cap:
        return W, None
    return np.clip(np.where(finite, W, cap), floor, cap), cap


class Coefficients(BaseModel):
    m: float | None
    beta: float | None
    samples: int
    note: str


class _WithOverrides(Special_Functions):
    """Pins `self.m` / `self.beta`, which each special function assigns internally."""

    def __init__(self, plot_type: str, m: float, beta: float) -> None:
        self.__dict__["_pinned"] = {"m": m, "beta": beta}
        super().__init__(plot_type)

    def __setattr__(self, name: str, value: object) -> None:
        super().__setattr__(name, self.__dict__["_pinned"].get(name, value))


def auto_coefficients(
    function: str, normalize: bool, xmin: float, xmax: float, ymin: float, ymax: float, n: int = 15
) -> Coefficients:
    """
    Fit m and β from a coarse sample at m = β = 1: m = 1/std(log|f|) evens out the spread,
    β = exp(mean(log|f|) / mean term count) centres the geometric mean.
    """
    fn = _WithOverrides("3D", 1.0, 1.0).lamda_function_library("Y" if normalize else "N", selection=function)
    logs, terms = [], []
    for x in np.linspace(max(xmin + 0.5, 2.5), xmax - 0.5, n):
        for y in np.linspace(ymin + 0.5, ymax - 0.5, n):
            try:
                raw = float(fn(complex(x, y)))
            except Exception:
                continue
            if raw > 0 and np.isfinite(raw):
                logs.append(np.log(raw))
                terms.append(max(int(x) - 1, 1))

    total = n * n
    if len(logs) < 10:
        return Coefficients(
            m=None, beta=None, samples=len(logs), note=f"only {len(logs)}/{total} valid samples"
        )
    mu, sigma, n_avg = float(np.mean(logs)), float(np.std(logs)), float(np.mean(terms))
    if sigma < 1e-6:
        return Coefficients(
            m=None, beta=None, samples=len(logs), note="near-zero variance, function looks constant"
        )
    return Coefficients(
        m=float(np.clip(1.0 / sigma, 0.0001, 2.0)),
        beta=float(np.clip(np.exp(mu / max(n_avg, 1.0)), 0.0001, 2.0)),
        samples=len(logs),
        note=f"{len(logs)}/{total} pts · log μ={mu:.3f} σ={sigma:.3f} N̄={n_avg:.0f}",
    )


def _main(argv: list[str]) -> None:
    """`python -m app_backend.divisor.render <request json> <name> <out.png> [user fns [formula]]`."""
    import json

    req, name, out = PlotRequest.model_validate_json(argv[0]), argv[1], argv[2]
    if len(argv) > 3:  # the parent's user function library; a fresh process has none loaded
        from .compute import load_user_functions

        with open(argv[3], encoding="utf-8") as f:
            load_user_functions(json.load(f))
    formula = None
    if len(argv) > 4:
        with open(argv[4], encoding="utf-8") as f:
            formula = json.load(f)
    with open(out, "wb") as f:
        f.write(render_png(req, name, formula))


if __name__ == "__main__":
    import sys

    _main(sys.argv[1:])
