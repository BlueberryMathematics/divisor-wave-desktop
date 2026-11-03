import numpy as np
import pytest
from fastapi.testclient import TestClient

from app_backend.app import create_app
from app_backend.divisor.compute import compute_grid
from app_backend.settings import Settings

TOKEN = "test-token"
AUTH = {"Authorization": f"Bearer {TOKEN}"}
SMALL = {"xmin": 2, "xmax": 8, "ymin": -1, "ymax": 1, "resolution": 0.5}


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(Settings(token=TOKEN, data_dir=tmp_path))) as c:
        yield c


def test_product_rep_separates_primes_from_composites():
    # b(c) = 0 at a composite, so b^-m is non-finite there and comes back as 0; primes stay finite.
    xs = np.array([[7.0, 9.0, 11.0, 12.0, 13.0]])
    w = compute_grid("2", "N", xs, np.zeros_like(xs))[0]
    assert (w[[0, 2, 4]] > 0).all()
    assert (w[[1, 3]] == 0).all()


def test_product_of_sin_peaks_at_integers():
    xs = np.array([[6.5, 7.0, 7.5, 7.9, 8.0, 8.1]])
    w = compute_grid("1", "N", xs, np.zeros_like(xs))[0]
    assert w[1] > 4 * max(w[0], w[2]) and w[4] > 4 * max(w[3], w[5])


def test_lists_every_builtin_function(client):
    fns = client.get("/api/functions", headers=AUTH).json()
    assert {f["id"] for f in fns} >= {str(i) for i in range(1, 33)}
    assert next(f for f in fns if f["id"] == "1")["latex"]


@pytest.mark.parametrize("mode", ["2d", "3d"])
def test_render_saves_a_png(client, mode):
    plot = client.post("/api/plots", headers=AUTH, json={"function": "1", "mode": mode, **SMALL}).json()
    assert plot["title"] == "Product of Sin"
    img = client.get(f"/api/plots/{plot['id']}/image", headers=AUTH)
    assert img.headers["content-type"] == "image/png" and img.content[:4] == b"\x89PNG"
    assert [p["id"] for p in client.get("/api/plots", headers=AUTH).json()] == [plot["id"]]
    assert client.delete(f"/api/plots/{plot['id']}", headers=AUTH).status_code == 204
    assert client.get("/api/plots", headers=AUTH).json() == []


def test_rejects_an_oversized_grid(client):
    res = client.post("/api/plots", headers=AUTH, json={"function": "1", "resolution": 0.001})
    assert res.status_code == 422


def test_user_function_round_trip(client):
    latex = r"\beta \frac{x}{k} \sin\!\left(\frac{\pi z}{k}\right)"
    assert client.post("/api/functions/validate", headers=AUTH, json={"latex": latex}).json()["ok"]
    bad = client.post("/api/user-functions", headers=AUTH, json={"name": "Bad", "latex": r"\frac{"})
    assert bad.status_code == 422

    fn = client.post("/api/user-functions", headers=AUTH, json={"name": "Mine", "latex": latex}).json()
    assert fn["id"] == "u1"
    plot = client.post("/api/plots", headers=AUTH, json={"function": "u1", **SMALL}).json()
    assert plot["title"] == "Mine"

    assert client.delete("/api/user-functions/u1", headers=AUTH).status_code == 204
    assert client.post("/api/plots", headers=AUTH, json={"function": "u1", **SMALL}).status_code == 404


def test_auto_coefficients(client):
    res = client.post("/api/coefficients", headers=AUTH, json={"function": "1"}).json()
    assert res["samples"] > 0
    assert res["m"] is None or 0 < res["m"] <= 2
