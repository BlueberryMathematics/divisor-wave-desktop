import json

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app_backend.app import create_app
from app_backend.divisor.render import PlotRequest, surface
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
