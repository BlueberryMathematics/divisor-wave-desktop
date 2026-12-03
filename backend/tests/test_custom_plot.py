import sqlite3

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app_backend.app import create_app
from app_backend.divisor import expr
from app_backend.divisor.compute import compute_grid
from app_backend.divisor.formula_bridge import NumpyToLatex
from app_backend.settings import Settings

TOKEN = "test-token"
AUTH = {"Authorization": f"Bearer {TOKEN}"}
SMALL = {"xmin": 2, "xmax": 8, "ymin": -1, "ymax": 1, "resolution": 0.5, "mode": "2d"}
TERM_1 = r"\beta \frac{x}{k} \sin\!\left(\frac{\pi z}{k}\right)"
# Lab formula 1399, "Q Prime-Power Sieve III": no |.|^{-m}, so it plots |W|.
SIEVE = (
    r"\frac{\sin(\pi z)^3\prod_{k=2}^{\lfloor x\rfloor}"
    r"\left(\frac{k^2}{\pi z}\sin\left(\frac{\pi z}{k^2}\right)\right)^4}"
    r"{\prod_{k=2}^{\lfloor x\rfloor}\left(\frac{k}{\pi z}\sin\left(\frac{\pi z}{k}\right)\right)^2}"
)
GRID = np.meshgrid(np.arange(2.25, 9, 0.5), np.arange(-1.25, 1.3, 0.5))


def _seed_lab(data_dir):
    db = data_dir / "lab" / "mirror.db"
    db.parent.mkdir(parents=True)
    con = sqlite3.connect(db)
    con.execute(
        "CREATE TABLE formulas (id INTEGER PRIMARY KEY, name TEXT, kind TEXT, latex TEXT, sympy TEXT, "
        "defaults TEXT)"
    )
    con.execute(
        "INSERT INTO formulas VALUES (1399, 'Q Prime-Power Sieve III', 'product', ?, '', ?)",
        (SIEVE, '{"N": {}, "Y": {}}'),
    )
    # LaTeX mathlab can't read; the stored sympy is what gets plotted.
    con.execute(
        "INSERT INTO formulas VALUES (7, 'Sympy only', 'function', '\\unknowncmd{z}', 'Abs(sin(pi*z))', NULL)"
    )
    con.commit()
    con.close()


@pytest.fixture
def client(tmp_path):
    _seed_lab(tmp_path)
    with TestClient(create_app(Settings(token=TOKEN, data_dir=tmp_path))) as c:
        yield c


def test_classify_picks_the_dialect():
    assert expr.classify(TERM_1)[0] == "term"
    assert expr.classify(r"\Gamma(z)")[0] == "expr"  # no k: a whole expression, not a product term
    assert expr.classify(NumpyToLatex().get("1"))[0] == "expr"
    with pytest.raises(ValueError):
        expr.classify(r"\frac{")


def test_a_term_matches_its_library_function():
    m, beta = 0.0465, 0.178
    lib = compute_grid("1", "N", *GRID, m_override=m, beta_override=beta)
    custom = expr.compute_grid(expr.custom_spec(TERM_1), "N", *GRID, m=m, beta=beta)
    np.testing.assert_allclose(custom, lib)


def test_a_whole_expression_matches_its_library_function():
    m, beta = 0.0465, 0.178
    lib = compute_grid("1", "N", *GRID, m_override=m, beta_override=beta)
    custom = expr.compute_grid(expr.custom_spec(NumpyToLatex().get("1")), "N", *GRID, m=m, beta=beta)
    np.testing.assert_allclose(custom, lib, rtol=1e-9)


def test_shaping_applies_to_custom_surfaces():
    spec = expr.custom_spec(NumpyToLatex().get("1"))
    w = expr.compute_grid(spec, "N", *GRID, col_normalize=True)
    assert np.isclose(w.max(axis=0), 1).all()


def test_custom_plot_records_its_latex(client):
    res = client.post("/api/plots", headers=AUTH, json={"function": "custom", "latex": r"\Gamma(z)", **SMALL})
    assert res.status_code == 201, res.text
    plot = res.json()
    assert plot["title"] == "Custom formula" and plot["params"]["latex"] == r"\Gamma(z)"
    assert client.get("/api/plots", headers=AUTH).json()[0]["params"]["function"] == "custom"


def test_custom_plot_rejects_bad_latex(client):
    for body in ({"latex": r"\frac{"}, {}):
        res = client.post("/api/plots", headers=AUTH, json={"function": "custom", **body, **SMALL})
        assert res.status_code == 422


def test_lab_plot_renders_formula_1399(client):
    res = client.post("/api/plots", headers=AUTH, json={"function": "lab:1399", **SMALL})
    assert res.status_code == 201, res.text
    plot = res.json()
    assert plot["title"] == "Lab #1399: Q Prime-Power Sieve III"
    assert plot["params"]["latex"] == SIEVE
    img = client.get(f"/api/plots/{plot['id']}/image", headers=AUTH)
    assert img.content[:4] == b"\x89PNG"


def test_lab_plot_falls_back_to_stored_sympy(client):
    assert client.post("/api/plots", headers=AUTH, json={"function": "lab:7", **SMALL}).status_code == 201


def test_unknown_lab_id(client):
    for fid in ("lab:5", "lab:abc"):
        assert client.post("/api/plots", headers=AUTH, json={"function": fid, **SMALL}).status_code == 404


def test_validate_reports_the_mode(client):
    def check(latex, **kw):
        return client.post("/api/functions/validate", headers=AUTH, json={"latex": latex, **kw}).json()

    term = check(TERM_1, expr=True)
    assert term["ok"] and term["mode"] == "term" and term["code"]
    assert check(r"\Gamma(z)", expr=True)["mode"] == "expr"
    assert not check(r"\frac{", expr=True)["ok"]
    # Without expr the endpoint keeps checking product terms only, as the user function editor expects.
    assert not check(NumpyToLatex().get("1"))["ok"]


def test_fit_works_for_custom_and_lab(client):
    for body in ({"function": "custom", "latex": TERM_1}, {"function": "lab:1399"}):
        res = client.post("/api/coefficients", headers=AUTH, json=body)
        assert res.status_code == 200, res.text
        assert res.json()["samples"] > 0


def test_clip_spikes_caps_poles_and_leaves_normal_grids_alone():
    import numpy as np

    from app_backend.divisor.render import clip_spikes

    smooth = np.linspace(0, 2, 400).reshape(20, 20)
    assert clip_spikes(smooth)[1] is None
    spiky = smooth.copy()
    spiky[3, 3], spiky[5, 5] = 1e304, np.inf
    out, cap = clip_spikes(spiky)
    assert cap is not None and cap < 10 and np.isfinite(out).all() and out.max() == cap


def test_monotone_scales_keep_poles_rising_where_gamma_folds():
    import numpy as np
    import scipy.special

    from app_backend.divisor.render import PlotRequest, apply_scale, norm_flag, title_for

    w = np.array([0.0, 0.5, 1.5, 10.0, 1e3, 1e6])
    gamma = w[1:] / scipy.special.gamma(w[1:])
    assert gamma[-1] < gamma[1]  # Γ normalize folds the tallest value back below a small one
    for scale in ("log", "soft"):
        out = apply_scale(w, scale)
        assert np.all(np.diff(out) > 0) and out[0] == 0
    assert apply_scale(w, "soft").max() < 1 and apply_scale(np.array([1e300]), "soft")[0] <= 1
    assert np.allclose(apply_scale(-w, "log"), -apply_scale(w, "log"))

    req = PlotRequest(function="2", normalize=True, scale="soft")
    assert norm_flag(req) == "N" and "Soft cap" in title_for(req, "f")
    assert norm_flag(PlotRequest(function="2", normalize=True)) == "Y"


def test_soft_scale_renders(client):
    r = client.post(
        "/api/plots", headers=AUTH, json={**SMALL, "function": "2", "normalize": True, "scale": "soft"}
    )
    assert r.status_code == 201, r.text
    assert r.json()["params"]["scale"] == "soft"


def test_log_ticks_read_as_real_values():
    from app_backend.divisor.render import _log_tick

    assert _log_tick(0, 0) == "0" and _log_tick(1, 0) == "9" and _log_tick(30, 0) == "$10^{30}$"


def test_gamma_colors_render_on_a_log_surface(client):
    body = {**SMALL, "mode": "3d", "function": "2", "scale": "log", "color_by": "gamma"}
    r = client.post("/api/plots", headers=AUTH, json=body)
    assert r.status_code == 201, r.text
    assert r.json()["params"]["color_by"] == "gamma"


def test_lighting_renders_on_gamma_surface(client):
    body = {**SMALL, "mode": "3d", "function": "2", "normalize": True, "lighting": True, "height": 3}
    r = client.post("/api/plots", headers=AUTH, json=body)
    assert r.status_code == 201, r.text
    assert r.json()["params"]["lighting"] is True


def test_gallery_keeps_view_settings(client):
    body = {**SMALL, "mode": "3d", "function": "2", "scale": "soft", "height": 3, "lighting": True}
    made = client.post("/api/plots", headers=AUTH, json=body).json()
    saved = next(p for p in client.get("/api/plots", headers=AUTH).json() if p["id"] == made["id"])
    assert saved["params"] | body == saved["params"]


def test_older_saved_plots_load_with_view_defaults(tmp_path):
    import json

    from app_backend.library import PlotStore

    store = PlotStore(tmp_path)
    from app_backend.divisor.render import PlotRequest

    plot = store.add(b"png", "old", PlotRequest(function="2"))
    side = tmp_path / f"{plot.id}.json"
    data = json.loads(side.read_text())
    for k in ("scale", "height", "lighting", "color_by"):
        data["params"].pop(k)
    side.write_text(json.dumps(data))
    loaded = next(p for p in PlotStore(tmp_path).all() if p.id == plot.id)
    assert (loaded.params.scale, loaded.params.height, loaded.params.lighting) == ("auto", 1.0, False)


def test_a_step_that_lands_on_poles_keeps_the_same_range():
    """0.05 puts a row on Im = 0, right on the poles; 0.06 doesn't. Both should scale alike."""
    from app_backend.divisor.render import PlotRequest, surface

    tops = []
    for step in (0.06, 0.05):
        req = PlotRequest(function="2", xmin=2, xmax=20, ymin=-5, ymax=5, resolution=step, mode="3d")
        tops.append(float(surface(req, "f")[2].max()))
    assert tops[1] < tops[0] * 1.15


def test_true_aspect_renders_a_long_floor():
    from app_backend.divisor.render import PlotRequest, floor_ratio, render_png

    assert floor_ratio(30, 4) == 7.5 and floor_ratio(100, 1) == 8 and floor_ratio(4, 4) == 1
    req = PlotRequest(function="2", xmin=0, xmax=30, ymin=-2, ymax=2, resolution=0.2, mode="3d", true_aspect=True)
    assert render_png(req, "f")[:8] == b"\x89PNG\r\n\x1a\n"


def test_lighting_controls_change_the_render():
    from app_backend.divisor.render import PlotRequest, render_png

    base = dict(function="2", xmin=2, xmax=10, ymin=-2, ymax=2, resolution=0.2, mode="3d", lighting=True)
    dim = render_png(PlotRequest(**base, light_strength=0.5), "f")
    bright = render_png(PlotRequest(**base, light_strength=3, light_azim=90, light_elev=70), "f")
    assert dim[:8] == bright[:8] == b"\x89PNG\r\n\x1a\n" and dim != bright


def test_pole_detail_packs_points_onto_the_pole_line():
    from app_backend.divisor.render import PlotRequest, surface, surface_bytes, shrink_grid
    import json

    base = dict(function="2", mode="3d", xmin=2, xmax=20, ymin=-5, ymax=5, resolution=0.05)
    X0, Y0, *_ = surface(PlotRequest(**base), "t")
    X1, Y1, *_ = surface(PlotRequest(**base, adaptive=True), "t")
    # Same budget, plus a few lines through each pole and its ring peak.
    assert X0.shape[0] <= X1.shape[0] <= 1.2 * X0.shape[0] and X0.shape[1] <= X1.shape[1] <= 1.2 * X0.shape[1]
    assert (X1[0, 0], X1[0, -1]) == pytest.approx((X0[0, 0], X0[0, -1]))
    near = lambda Y: int((abs(Y[:, 0]) < 0.3).sum())  # noqa: E731
    assert near(Y1) >= 3 * near(Y0)
    assert (np.diff(X1[0]) > 0).all() and (np.diff(Y1[:, 0]) > 0).all()

    blob = shrink_grid(surface_bytes(PlotRequest(**base, adaptive=True), "t"), max_points=10_000)
    n = int.from_bytes(blob[:4], "little")
    head = json.loads(blob[4 : 4 + n])
    assert len(head["xs"]) == head["nx"] and len(head["ys"]) == head["ny"]
    assert head["x"] == [head["xs"][0], head["xs"][-1]]


def test_flux_at_integers_counts_zeros_at_composites():
    from app_backend.divisor.render import PlotRequest, integer_flux

    # Product of Product Rep. for Sin: tau(n) - 2 zeros at n, none at a prime; shaping doesn't change it.
    for shaping in ({}, {"power_stretch": 0.15}, {"col_normalize": True}):
        req = PlotRequest(function="2", mode="3d", xmin=1.5, xmax=25.5, ymin=-2, ymax=2, green=True, **shaping)
        counts = {x["n"]: x["count"] for x in integer_flux(req)["rings"]}
        for n, want in {3: 0, 4: 1, 5: 0, 6: 2, 7: 0, 9: 1, 11: 0, 12: 4, 24: 6, 25: 1}.items():
            assert counts[n] == pytest.approx(want, abs=0.1), (shaping, n)


def test_flux_endpoint(client):
    r = client.post("/api/flux", headers=AUTH, json={"function": "20", "xmin": 0.5, "xmax": 4.5, "ymin": -2, "ymax": 2})
    assert r.status_code == 200
    body = r.json()
    assert [x["n"] for x in body["rings"]] == [1, 2, 3, 4]
    assert body["m"] is None and all(abs(x["flux"]) < 0.01 for x in body["rings"])


def test_pole_detail_lifts_every_composite_spike_to_the_top():
    from app_backend.divisor.render import PlotRequest, surface

    base = dict(function="2", mode="3d", xmin=0, xmax=30, ymin=-9, ymax=9, resolution=0.04, normalize=True, power_stretch=0.15)
    X, Y, W, *_ = surface(PlotRequest(**base, adaptive=True), "t")
    top = float(W.max())
    for n in (22, 24, 25, 26, 27, 28):
        near = np.abs(X[0] - n) < 0.5
        assert float(W[:, near].max()) == pytest.approx(top, rel=1e-3), n
