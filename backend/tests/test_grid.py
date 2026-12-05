import json

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app_backend.app import create_app
from app_backend.divisor.render import PlotRequest, shrink_grid, surface, surface_bytes
from app_backend.settings import Settings

AUTH = {"Authorization": "Bearer t"}
SMALL = {"xmin": 2, "xmax": 8, "ymin": -1, "ymax": 1, "resolution": 0.25}


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(Settings(token="t", data_dir=tmp_path))) as c:
        yield c


def parse(raw: bytes):
    n = int.from_bytes(raw[:4], "little")
    head = json.loads(raw[4 : 4 + n])
    data = np.frombuffer(raw[4 + n :], dtype="<f4")
    return head, data


def test_grid_is_the_same_surface_matplotlib_draws(client):
    r = client.post("/api/grid", headers=AUTH, json={"function": "2", "normalize": True, **SMALL})
    assert r.status_code == 200
    head, data = parse(r.content)
    _, _, W, _, title = surface(PlotRequest(function="2", normalize=True, **SMALL), "x")
    assert (head["ny"], head["nx"]) == W.shape and data.size == W.size
    np.testing.assert_allclose(data.reshape(W.shape), W.astype(np.float32), rtol=1e-6)
    assert len(head["luts"]["jet"]) == 256 * 3 and head["z"][1] == pytest.approx(float(W.max()), rel=1e-6)


def test_grid_carries_gamma_colors_and_custom_latex(client):
    body = {"function": "2", "normalize": False, "color_by": "gamma", "mode": "3d", **SMALL}
    head, data = parse(client.post("/api/grid", headers=AUTH, json=body).content)
    assert head["gamma"] and data.size == 2 * head["nx"] * head["ny"]
    latex = r"\left|\prod_{k=2}^{\lfloor x\rfloor}\sin\left(\frac{\pi z}{k}\right)\right|^{-m}"
    r = client.post("/api/grid", headers=AUTH, json={"function": "custom", "latex": latex, **SMALL})
    assert r.status_code == 200 and parse(r.content)[0]["nx"] > 0


def test_unknown_function_is_404(client):
    assert client.post("/api/grid", headers=AUTH, json={"function": "nope", **SMALL}).status_code == 404


def test_snapshot_files_a_gpu_png_in_the_gallery(client):
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 32
    params = json.dumps({"function": "2", **SMALL})

    def snap(data):
        form = {"params": params}
        return client.post("/api/plots/snapshot", headers=AUTH, data=form, files={"file": ("a.png", data)})

    r = snap(png)
    assert r.status_code == 201, r.text
    plot = r.json()
    assert plot["params"]["renderer"] == "gpu"
    assert client.get(f"/api/plots/{plot['id']}/image", headers=AUTH).content == png
    assert snap(b"x").status_code == 422


PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 32


def save_live(client, body, grid):
    form = {"params": json.dumps(body)}
    files = {"file": ("a.png", PNG), "grid": ("g.bin", grid)}
    return client.post("/api/plots/snapshot", headers=AUTH, data=form, files=files)


def test_gpu_plot_with_grid_reopens_without_recompute(client, tmp_path):
    body = {"function": "2", "normalize": True, "camera": [1, 2, 3, 0, 0, 0.5], **SMALL}
    grid = client.post("/api/grid", headers=AUTH, json=body).content
    r = save_live(client, body, grid)
    assert r.status_code == 201, r.text
    plot = r.json()
    assert plot["interactive"] and plot["params"]["renderer"] == "gpu"
    assert plot["params"]["camera"] == [1, 2, 3, 0, 0, 0.5]
    stored = tmp_path / "plots" / f"{plot['id']}.grid"
    assert stored.is_file() and stored.stat().st_size < len(grid)
    back = client.get(f"/api/plots/{plot['id']}/grid", headers=AUTH)
    assert back.status_code == 200 and back.content == grid
    assert client.get("/api/plots", headers=AUTH).json()[0]["interactive"]

    # The grid file gone: recomputed from the params, same surface.
    stored.unlink()
    again = client.get(f"/api/plots/{plot['id']}/grid", headers=AUTH)
    assert again.status_code == 200 and parse(again.content)[1].size == parse(grid)[1].size

    assert client.delete(f"/api/plots/{plot['id']}", headers=AUTH).status_code == 204
    assert client.get(f"/api/plots/{plot['id']}/grid", headers=AUTH).status_code == 404


def test_grid_endpoint_refuses_matplotlib_plots_and_bad_grids(client):
    r = save_live(client, {"function": "2", **SMALL}, b"\x10\x00\x00\x00{}")
    assert r.status_code == 422
    snap = client.post(
        "/api/plots/snapshot",
        headers=AUTH,
        data={"params": json.dumps({"function": "2", **SMALL})},
        files={"file": ("a.png", PNG)},
    ).json()
    assert not snap["interactive"]
    assert client.get("/api/plots/nope/grid", headers=AUTH).status_code == 404


def test_save_view_updates_thumbnail_and_camera(client, tmp_path):
    body = {"function": "2", **SMALL}
    plot = save_live(client, body, client.post("/api/grid", headers=AUTH, json=body).content).json()
    new_png = PNG + b"new"
    r = client.put(
        f"/api/plots/{plot['id']}/view",
        headers=AUTH,
        data={"camera": json.dumps([4, 5, 6, 0, 0, 0])},
        files={"file": ("a.png", new_png)},
    )
    assert r.status_code == 200, r.text
    assert r.json()["params"]["camera"] == [4, 5, 6, 0, 0, 0] and r.json()["interactive"]
    assert (tmp_path / "plots" / f"{plot['id']}.png").read_bytes() == new_png
    bad = client.put(
        f"/api/plots/{plot['id']}/view",
        headers=AUTH,
        data={"camera": "[1, 2]"},
        files={"file": ("a.png", new_png)},
    )
    assert bad.status_code == 422


def test_shrink_grid_caps_large_grids():
    req = PlotRequest(function="2", xmin=2, xmax=20, ymin=-5, ymax=5, resolution=0.05)
    blob = surface_bytes(req, "x")
    head, data = parse(blob)
    small = shrink_grid(blob, max_points=head["nx"] * head["ny"] // 4)
    h2, d2 = parse(small)
    assert h2["nx"] * h2["ny"] <= head["nx"] * head["ny"] // 4 and d2.size == h2["nx"] * h2["ny"]
    assert h2["x"][0] == head["x"][0] and h2["x"][1] <= head["x"][1]
    np.testing.assert_array_equal(
        d2.reshape(h2["ny"], h2["nx"])[0], data.reshape(head["ny"], head["nx"])[0, ::2]
    )
    assert shrink_grid(blob) == blob


def test_favorites_and_collections(client):
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 32
    params = json.dumps({"function": "2", **SMALL})

    def snap():
        r = client.post("/api/plots/snapshot", headers=AUTH, data={"params": params}, files={"file": ("a.png", png)})
        return r.json()["id"]

    a, b = snap(), snap()
    r = client.patch(f"/api/plots/{a}", headers=AUTH, json={"favorite": True, "collections": [" Demo ", "Demo", "Poles"]})
    assert r.status_code == 200 and r.json()["favorite"] is True and r.json()["collections"] == ["Demo", "Poles"]
    client.patch(f"/api/plots/{b}", headers=AUTH, json={"collections": ["Demo"]})
    client.post("/api/collections", headers=AUTH, json={"name": "Empty"})
    counts = {c["name"]: c["count"] for c in client.get("/api/collections", headers=AUTH).json()}
    assert counts == {"Demo": 2, "Poles": 1, "Empty": 0}

    client.put("/api/collections/Demo", headers=AUTH, json={"name": "Show"})
    plots = {p["id"]: p for p in client.get("/api/plots", headers=AUTH).json()}
    assert plots[a]["collections"] == ["Show", "Poles"] and plots[b]["collections"] == ["Show"]
    assert plots[b]["favorite"] is False

    client.delete("/api/collections/Show", headers=AUTH)
    plots = {p["id"]: p for p in client.get("/api/plots", headers=AUTH).json()}
    assert plots[a]["collections"] == ["Poles"] and len(plots) == 2
    assert client.patch("/api/plots/nope", headers=AUTH, json={"favorite": True}).status_code == 404


def test_gallery_thumb_is_a_small_webp_and_falls_back_to_the_png(client, tmp_path):
    import io

    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGB", (2000, 1200), (200, 30, 30)).save(buf, "PNG")
    form = {"params": json.dumps({"function": "2", **SMALL})}
    plot = client.post(
        "/api/plots/snapshot", headers=AUTH, data=form, files={"file": ("a.png", buf.getvalue())}
    ).json()
    r = client.get(f"/api/plots/{plot['id']}/image?thumb=1", headers=AUTH)
    assert r.headers["content-type"] == "image/webp"
    assert max(Image.open(io.BytesIO(r.content)).size) == 720
    assert (tmp_path / "plots" / f"{plot['id']}.thumb.webp").is_file()
    client.delete(f"/api/plots/{plot['id']}", headers=AUTH)
    assert not (tmp_path / "plots" / f"{plot['id']}.thumb.webp").exists()

    fake = b"\x89PNG\r\n\x1a\n" + b"0" * 32
    plot = client.post("/api/plots/snapshot", headers=AUTH, data=form, files={"file": ("a.png", fake)}).json()
    assert client.get(f"/api/plots/{plot['id']}/image?thumb=1", headers=AUTH).content == fake
