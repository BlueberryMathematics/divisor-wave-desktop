import pytest
from fastapi.testclient import TestClient

from app_backend.app import create_app
from app_backend.divisor import green
from app_backend.settings import Settings

AUTH = {"Authorization": "Bearer t"}


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(Settings(token="t", data_dir=tmp_path))) as c:
        yield c


@pytest.mark.parametrize("n", [2, 3, 4, 5, 6, 8, 9, 12, 16, 17, 24, 30, 36])
def test_flux_counts_the_zeros_of_b_inside_the_disk(n):
    assert round(green.flux(n, 24, 0.35)) == green.zeros_at(n, 24) == green.tau(n) - 2


def test_truncation_below_n_over_2_drops_zeros():
    # 2 * 23 = 46 needs N >= 23; with N = 20 that factor isn't in b_N.
    assert green.zeros_at(46, 20) == 0 and round(green.flux(46, 20, 0.35)) == 0


def test_endpoint_shape(client):
    r = client.post("/api/green", headers=AUTH, json={"N": 12, "xmin": 1.5, "xmax": 12.5, "nx": 40, "ny": 20})
    assert r.status_code == 200
    body = r.json()
    assert len(body["z"]) == 20 and len(body["z"][0]) == 40
    by_n = {g["n"]: g for g in body["rings"]}
    assert by_n[7]["prime"] and by_n[7]["product"] == pytest.approx(1, abs=1e-6)
    assert by_n[12]["zeros"] == 4 and round(by_n[12]["flux"]) == 4
