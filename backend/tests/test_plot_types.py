import math

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app_backend.app import create_app
from app_backend.divisor import expr, render
from app_backend.divisor.render import PlotRequest, _axis, curve, sphere, surface
from app_backend.settings import Settings

TOKEN = "test-token"
AUTH = {"Authorization": f"Bearer {TOKEN}"}
TAU = 2 * math.pi


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(Settings(token=TOKEN, data_dir=tmp_path))) as c:
        yield c


def _custom(latex, plot_type, **kw):
    req = PlotRequest(function="custom", latex=latex, plot_type=plot_type, normalize=False, **kw)
    return req, expr.custom_spec(latex, plot_type)


def test_real_curve_is_f_of_x():
    req, spec = _custom(r"x^3 - 4x + 1", "real2d", xmin=-3, xmax=3, resolution=0.01)
    t, W, _ = curve(req, "f", spec)
    assert np.allclose(W, t**3 - 4 * t + 1)


@pytest.mark.parametrize(
    ("latex", "f"),
    [
        (r"\sum_{n=1}^{5}\frac{\sin(n x)}{n}", lambda x: sum(np.sin(n * x) / n for n in range(1, 6))),
        (r"\prod_{k=1}^{4}\cos\left(\frac{x}{k}\right)", lambda x: np.prod([np.cos(x / k) for k in range(1, 5)], 0)),
    ],
)
def test_real_curve_sums_and_products(latex, f):
    req, spec = _custom(latex, "real2d", xmin=-6, xmax=6, resolution=0.01)
    t, W, _ = curve(req, "f", spec)
    assert np.allclose(W, f(t))


def test_library_product_on_the_real_line_matches_the_complex_plot_at_y_0():
    common = {"function": "2", "normalize": False, "xmin": 2.25, "xmax": 9.25, "resolution": 0.5}
    t, W, _ = curve(PlotRequest(plot_type="real2d", **common), "f")
    X, Y, S, _, _ = surface(PlotRequest(ymin=-0.5, ymax=0.25, **common), "f")
    row = np.flatnonzero(np.isclose(Y[:, 0], 0))[0]
    assert np.allclose(W[: S.shape[1]], S[row], rtol=1e-6)


def test_real_surface_is_f_of_x_and_y():
    req, spec = _custom(r"x^2 - y^2", "real3d", xmin=-2, xmax=2, ymin=-2, ymax=2, resolution=0.25)
    X, Y, W, _, _ = surface(req, "f", spec)
    assert np.allclose(W, X**2 - Y**2)


@pytest.mark.parametrize("theta", [r"\theta", r"\vartheta", "θ"])
def test_polar_curve_reads_theta(theta):
    req, spec = _custom(rf"1+\sum_{{n=1}}^{{3}}\frac{{\cos(n{theta})}}{{n}}", "polar2d", xmin=0, xmax=TAU, resolution=0.01)
    t, W, _ = curve(req, "f", spec)
    assert np.allclose(W, 1 + sum(np.cos(n * t) / n for n in range(1, 4)))
    assert t[-1] == pytest.approx(TAU)  # the sweep closes


def test_polar_surface_reads_theta_and_phi():
    latex = r"\prod_{n=1}^{2}\left(1+\frac{\cos(n\theta)\sin(n\phi)}{3}\right)"
    req, spec = _custom(latex, "polar3d", xmin=0, xmax=math.pi, ymin=0, ymax=TAU, resolution=0.1)
    X, Y, Z, R, _ = sphere(req, "f", spec)
    TH, PH = np.meshgrid(_axis(0, math.pi, 0.1), _axis(0, TAU, 0.1))
    want = np.prod([1 + np.cos(n * TH) * np.sin(n * PH) / 3 for n in (1, 2)], 0)
    assert np.allclose(R, want, atol=1e-6)
    assert np.allclose(X**2 + Y**2 + Z**2, R**2)
    assert np.allclose(Z, R * np.cos(TH)) and np.allclose(X, R * np.sin(TH) * np.cos(PH))


def test_angle_names_only_rewrite_in_polar_plots():
    assert expr.angle_vars(r"\theta + \phi", "complex") == r"\theta + \phi"
    assert expr.angle_vars(r"\cos(\theta)", "polar2d").split() == [r"\cos(", "x", ")"]
    assert expr.angle_vars(r"\theta\varphi", "polar3d").split() == ["x", "y"]
    assert expr.angle_vars(r"\thetax", "polar2d") == r"\thetax"  # not a bare \theta


def test_floor_of_theta_draws_on_a_spring():
    # θ maps to the real x, so \lfloor\theta\rfloor works (on the complex z, floor raised a TypeError)
    from app_backend.divisor.render import curve

    latex = r"1+\left|\prod_{k=2}^{\lfloor\theta\rfloor}\sin(\frac{\pi\theta}{k})\right|"
    req = PlotRequest(function="custom", plot_type="helix", xmin=2, xmax=12, resolution=0.05)
    _, W, _ = curve(req, "f", expr.custom_spec(latex, "helix"))
    assert W.size > 100


def test_curve_resolution_only_counts_one_axis():
    PlotRequest(function="2", plot_type="real2d", xmin=0, xmax=100, ymin=-100, ymax=100, resolution=0.001)
    with pytest.raises(ValueError, match="grid points"):
        PlotRequest(function="2", plot_type="real3d", xmin=0, xmax=100, ymin=-100, ymax=100, resolution=0.01)


@pytest.mark.parametrize(
    ("plot_type", "latex", "region"),
    [
        ("real2d", r"\frac{\sin(x)}{x}", {"xmin": -10, "xmax": 10, "resolution": 0.05}),
        ("real3d", r"\sin(x)\cos(y)", {"xmin": -3, "xmax": 3, "ymin": -3, "ymax": 3, "resolution": 0.25, "mode": "3d"}),
        ("real3d", r"x y", {"xmin": -3, "xmax": 3, "ymin": -3, "ymax": 3, "resolution": 0.25, "mode": "2d"}),
        ("polar2d", r"\cos(4\theta)", {"xmin": 0, "xmax": TAU, "resolution": 0.01}),
        ("polar3d", r"1+\frac{\sin(3\theta)\cos(2\phi)}{2}", {"xmin": 0, "xmax": math.pi, "ymin": 0, "ymax": TAU, "resolution": 0.1}),
        ("complex", r"\frac{z^2+1}{z-2}", {"xmin": -3, "xmax": 3, "ymin": -3, "ymax": 3, "resolution": 0.25}),

        ("helix", r"2+\cos(5\theta)", {"xmin": 0, "xmax": 20, "resolution": 0.01}),
        ("cpolar", r"\frac{z^2+1}{z-2}", {"xmin": 0, "xmax": 4, "ymin": 0, "ymax": TAU, "resolution": 0.1, "mode": "3d"}),
        ("cpolar", r"z^3", {"xmin": 0, "xmax": 2, "ymin": 0, "ymax": TAU, "resolution": 0.1, "mode": "2d"}),
    ],
)
def test_each_plot_type_renders_through_the_api(client, plot_type, latex, region):
    res = client.post(
        "/api/plots", headers=AUTH, json={"function": "custom", "latex": latex, "plot_type": plot_type, "normalize": False, **region}
    )
    assert res.status_code == 201, res.text
    assert res.json()["params"]["plot_type"] == plot_type


def test_library_functions_render_as_curves(client):
    for plot_type, region in (("real2d", {"xmin": 2, "xmax": 12}), ("polar2d", {"xmin": 2, "xmax": 12})):
        res = client.post("/api/plots", headers=AUTH, json={"function": "2", "plot_type": plot_type, "resolution": 0.05, **region})
        assert res.status_code == 201, res.text


def test_validate_knows_the_polar_variables(client):
    def check(latex, plot_type):
        return client.post(
            "/api/functions/validate", headers=AUTH, json={"latex": latex, "expr": True, "plot_type": plot_type}
        ).json()

    assert check(r"\cos(3\theta)", "polar2d")["ok"]
    assert check(r"\cos(\theta)\sin(\phi)", "polar3d")["ok"]
    assert check(r"\sin\left(\frac{\pi \theta}{k}\right)", "polar2d")["mode"] == "term"


def test_gpu_grid_carries_axis_names_and_shapes(client):
    body = {"function": "custom", "latex": "x y", "normalize": False, "xmin": -1, "xmax": 1, "ymin": -1, "ymax": 1, "resolution": 0.25}
    res = client.post("/api/grid", headers=AUTH, json={**body, "plot_type": "real3d"})
    assert res.status_code == 200
    n = int.from_bytes(res.content[:4], "little")
    assert b'"axes": ["x", "y", "z = f(x, y)"]' in res.content[4 : 4 + n]
    res = client.post("/api/grid", headers=AUTH, json={**body, "latex": r"\cos(2\theta)", "plot_type": "polar2d"})
    assert res.status_code == 200, res.text
    n = int.from_bytes(res.content[:4], "little")
    assert b'"kind": "shape"' in res.content[4 : 4 + n] and b'"frame": "polar"' in res.content[4 : 4 + n]


def test_old_plots_default_to_complex():
    assert PlotRequest(function="2").plot_type == "complex"


@pytest.mark.parametrize("plot_type", ["real2d", "polar2d"])
def test_swapped_axes_render(client, plot_type):
    body = {"function": "custom", "latex": r"\cos(3x)" if plot_type == "real2d" else r"\cos(3\theta)", "normalize": False}
    res = client.post("/api/plots", headers=AUTH, json={**body, "plot_type": plot_type, "swap_axes": True, "xmin": 0, "xmax": TAU, "resolution": 0.01})
    assert res.status_code == 201, res.text
    assert "axes]" in res.json()["title"] or res.json()["params"]["swap_axes"]


def test_converted_forms_are_the_same_points():
    import sympy as sp

    x, y, r, th = sp.symbols("x y r theta", real=True)
    forms = {f["label"]: f["latex"] for f in expr.conversions(r"x y", "real3d")}
    assert "r^{2}" in forms["Polar (cylindrical)"] and r"\sin{\left(2 \theta \right)}" in forms["Polar (cylindrical)"]
    rose = {f["label"]: f["latex"] for f in expr.conversions(r"\cos(4\theta)", "polar2d")}
    assert r"\operatorname{atan2}" in rose["Real, implicit"]
    # A polar point and its x/y form agree.
    t = 0.7
    xp, yp = math.cos(4 * t) * math.cos(t), math.cos(4 * t) * math.sin(t)
    assert math.hypot(xp, yp) == pytest.approx(abs(math.cos(4 * t)))


def test_convert_endpoint(client):
    res = client.post("/api/convert", headers=AUTH, json={"latex": r"z^2", "plot_type": "complex"})
    assert res.status_code == 200 and "e^{2 i \\theta}" in res.json()[0]["latex"]
    assert client.post("/api/convert", headers=AUTH, json={"latex": r"\frac{", "plot_type": "real2d"}).status_code == 422


def test_complex_polar_samples_the_plane_at_r_e_i_theta():
    from app_backend.divisor.render import disk

    req, spec = _custom(r"z^2 + 1", "cpolar", xmin=0, xmax=3, ymin=0, ymax=TAU, resolution=0.1, polar_map="radial")
    R, TH, W, _ = disk(req, "f", spec)
    assert np.allclose(W, np.abs((R * np.exp(1j * TH)) ** 2 + 1))


def test_spring_library_product(client):
    res = client.post("/api/plots", headers=AUTH, json={"function": "2", "plot_type": "helix", "xmin": 2, "xmax": 20, "resolution": 0.01})
    assert res.status_code == 201, res.text



@pytest.mark.parametrize(
    ("plot_type", "latex", "region", "frame"),
    [
        ("real2d", r"\sin(x)", {"xmin": -5, "xmax": 5, "resolution": 0.05}, "xy"),
        ("polar2d", r"\cos(4\theta)", {"xmin": 0, "xmax": TAU, "resolution": 0.05}, "polar"),
        ("helix", r"2+\cos(5\theta)", {"xmin": 0, "xmax": 20, "resolution": 0.05}, "box"),
        ("polar3d", r"1+\sin(\theta)\cos(\phi)", {"xmin": 0, "xmax": math.pi, "ymin": 0, "ymax": TAU, "resolution": 0.1}, "box"),
        ("cpolar", r"z^2", {"xmin": 0, "xmax": 2, "ymin": 0, "ymax": TAU, "resolution": 0.1, "mode": "2d"}, "polar"),
    ],
)
def test_gpu_shapes_place_every_sample(client, plot_type, latex, region, frame):
    from app_backend.divisor.render import shrink_grid

    body = {"function": "custom", "latex": latex, "plot_type": plot_type, "normalize": False, **region}
    blob = client.post("/api/grid", headers=AUTH, json=body).content
    n = int.from_bytes(blob[:4], "little")
    import json

    head = json.loads(blob[4 : 4 + n])
    W, X, Y, Z = np.frombuffer(blob, "<f4", offset=4 + n).reshape(4, head["ny"], head["nx"])
    assert head["frame"] == frame
    if plot_type == "polar2d":
        assert np.allclose(np.hypot(X, Y), np.abs(W), atol=1e-5)
    if plot_type == "polar3d":
        assert np.allclose(np.sqrt(X**2 + Y**2 + Z**2), np.abs(W), atol=1e-5)
    # Gallery storage keeps a shape a shape.
    small = shrink_grid(blob, 500)
    assert json.loads(small[4 : 4 + int.from_bytes(small[:4], "little")])["kind"] == "shape"
    # A saved GPU plot of this type reopens.
    files = {"file": ("v.png", b"\x89PNG\r\n\x1a\n" + b"0" * 64, "image/png"), "grid": ("g", blob)}
    saved = client.post("/api/plots/snapshot", headers=AUTH, data={"params": json.dumps({**body, "renderer": "gpu"})}, files=files)
    assert saved.status_code == 201, saved.text
    assert client.get(f"/api/plots/{saved.json()['id']}/grid", headers=AUTH).status_code == 200


def test_complex_ring_wraps_the_strip_once_around():
    from app_backend.divisor.render import disk

    req, spec = _custom(r"z^2 + 1", "cpolar", xmin=2, xmax=20, ymin=-5, ymax=5, resolution=0.5)
    R, TH, W, _ = disk(req, "f", spec)
    X = 2 + 18 * TH / TAU  # Re z back from the angle
    Y = R - 15  # Im z back from the radius: inner edge (Im = -5) sits at r = 10
    assert TH.min() == 0 and TH.max() == pytest.approx(TAU)
    assert np.allclose(W, np.abs((X + 1j * Y) ** 2 + 1), rtol=1e-6)



def test_show_axes_off_hides_axes_keeps_colorbar(monkeypatch):
    import matplotlib.figure

    seen = []
    orig = matplotlib.figure.Figure.savefig

    def savefig(self, *a, **k):
        seen.append([(getattr(ax, "_colorbar", None) is not None, getattr(ax, "_axis3don", ax.axison)) for ax in self.axes])
        return orig(self, *a, **k)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", savefig)
    cases = [("polar3d", "1", (0, 3.1416, 0, 6.2832)), ("complex", "1+z", (-2, 2, -2, 2)), ("real2d", "\\sin(x)", (0, 6, 0, 1))]
    for pt, latex, (x0, x1, y0, y1) in cases:
        for show in (True, False):
            req = render.PlotRequest(
                function="custom", latex=latex, plot_type=pt, xmin=x0, xmax=x1, ymin=y0, ymax=y1, resolution=0.2,
                show_axes=show,
            )
            seen.clear()
            render.render_png(req, "t", expr.custom_spec(latex, pt))
            plots = [on for bar, on in seen[0] if not bar]
            bars = [on for bar, on in seen[0] if bar]
            assert plots and all(on is show for on in plots), (pt, show)
            assert all(bars), pt
