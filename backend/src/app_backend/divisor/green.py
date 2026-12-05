"""The product Green's theorem applied to b(z): the flux of ln|b_N| out of a small disk around each
integer n, which by the argument principle counts the zeros of b_N inside it (tau(n) - 2 for N >= n/2).
"""

import math

import numpy as np
from pydantic import BaseModel, Field


class GreenRequest(BaseModel):
    N: int = Field(default=24, ge=4, le=80)
    xmin: float = Field(default=1.5, ge=0.5)
    xmax: float = Field(default=24.5, le=200)
    ymin: float = Field(default=-1.6, ge=-10)
    ymax: float = Field(default=1.6, le=10)
    eps: float = Field(default=0.35, gt=0, lt=1)
    beta: float = Field(default=1.0, gt=0)
    nx: int = Field(default=320, ge=20, le=600)
    ny: int = Field(default=90, ge=10, le=300)
    samples: int = Field(default=720, ge=32, le=4096)


def _roots(N: int) -> np.ndarray:
    k = np.arange(2, N + 1)
    return np.outer(k, k).ravel().astype(float)


def log_abs_b(z: np.ndarray, N: int, beta: float = 1.0) -> np.ndarray:
    """ln|b_N(z)|, summed as logs so it never overflows."""
    a = _roots(N)
    const = sum(math.log(beta * N / k) for k in range(2, N + 1))
    out = np.full(z.shape, const) + (N - 1) * np.log(np.abs(np.pi * z))
    for chunk in np.array_split(a, max(1, len(a) // 256)):
        out += np.log(np.abs(1 - (z[..., None] / chunk) ** 2)).sum(axis=-1)
    return out


def dlog_b(z: np.ndarray, N: int) -> np.ndarray:
    """b_N'/b_N."""
    a = _roots(N)
    return (N - 1) / z + (-2 * z[..., None] / (a**2 - z[..., None] ** 2)).sum(axis=-1)


def flux(n: int, N: int, eps: float, samples: int = 720) -> float:
    """(1/2pi) * outward flux of grad ln|b_N| through the circle |z - n| = eps."""
    th = np.linspace(0, 2 * np.pi, samples, endpoint=False)
    u = np.exp(1j * th)
    dn = (dlog_b(n + eps * u, N) * u).real  # d/dr ln|f| = Re(f'/f * e^{i theta})
    return float(dn.sum() * eps * (2 * np.pi / samples) / (2 * np.pi))


def zeros_at(n: int, N: int) -> int:
    return sum(1 for m in range(2, N + 1) if n % m == 0 and 2 <= n // m <= N)


def tau(n: int) -> int:
    return sum(1 for d in range(1, n + 1) if n % d == 0)


def compute(req: GreenRequest) -> dict:
    xs = np.linspace(req.xmin, req.xmax, req.nx)
    ys = np.linspace(req.ymin, req.ymax, req.ny)
    X, Y = np.meshgrid(xs, ys)
    L = log_abs_b(X + 1j * Y, req.N, req.beta)
    finite = L[np.isfinite(L)]
    floor = float(np.percentile(finite, 2)) if finite.size else -10.0
    L = np.where(np.isfinite(L), np.maximum(L, floor), floor)

    th = np.linspace(0, 2 * np.pi, 97)
    rings = []
    for n in range(max(2, math.ceil(req.xmin + req.eps)), math.floor(req.xmax - req.eps) + 1):
        f = flux(n, req.N, req.eps, req.samples)
        rz = n + req.eps * np.exp(1j * th)
        ring_l = log_abs_b(rz, req.N, req.beta)
        # outward normal derivative at 12 points, for the arrows
        ah = np.linspace(0, 2 * np.pi, 12, endpoint=False)
        au = np.exp(1j * ah)
        az = n + req.eps * au
        rings.append(
            {
                "n": n,
                "flux": round(f, 6),
                "zeros": zeros_at(n, req.N),
                "tau": tau(n),
                "prime": tau(n) == 2,
                "product": math.exp(2 * math.pi * f) if f < 100 else None,
                "ring": {
                    "x": rz.real.tolist(),
                    "y": rz.imag.tolist(),
                    "z": np.maximum(ring_l, floor).tolist(),
                },
                "arrows": {
                    "x": az.real.tolist(),
                    "y": az.imag.tolist(),
                    "z": np.maximum(log_abs_b(az, req.N, req.beta), floor).tolist(),
                    "dn": (dlog_b(az, req.N) * au).real.tolist(),
                    "ux": au.real.tolist(),
                    "uy": au.imag.tolist(),
                },
            }
        )
    return {
        "N": req.N,
        "eps": req.eps,
        "floor": floor,
        "x": xs.tolist(),
        "y": ys.tolist(),
        "z": L.tolist(),
        "rings": rings,
    }
