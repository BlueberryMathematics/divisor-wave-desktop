"""Every built-in example in src/lib/examples.ts parses and renders finite on its plot type."""

import re
from pathlib import Path

import numpy as np

from app_backend.divisor import expr, render

SRC = Path(__file__).resolve().parents[2] / "src" / "lib" / "examples.ts"


def examples():
    text = SRC.read_text()
    return re.findall(r'sphere\(\s*"([^"]+)",\s*"[^"]+",\s*String\.raw`([^`]+)`', text)


def test_examples_found():
    assert len(examples()) >= 15


def test_examples_render():
    for ex_id, latex in examples():
        spec = expr.custom_spec(latex, "polar3d")
        req = render.PlotRequest(
            function="custom", latex=latex, plot_type="polar3d", xmin=0, xmax=3.1416, ymin=0, ymax=6.2832, resolution=0.1
        )
        W, *_ = render.sphere(req, "x", spec)
        assert np.isfinite(W).all(), ex_id
