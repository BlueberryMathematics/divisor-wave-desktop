import asyncio
import time

import pytest

from app_backend.divisor.render import PlotRequest
from app_backend.divisor.render_proc import Renderer, RenderStopped


def test_render_in_a_child_process():
    png = asyncio.run(Renderer().render(PlotRequest(function="2", mode="2d", resolution=0.5), "fn 2"))
    assert png[:8] == b"\x89PNG\r\n\x1a\n"


def test_stop_kills_a_render():
    renderer = Renderer()
    slow = PlotRequest(function="15", mode="3d", resolution=0.05)  # scalar path: minutes

    async def go():
        task = asyncio.create_task(renderer.render(slow, "fn 2"))
        while renderer._proc is None:
            await asyncio.sleep(0.05)
        await asyncio.sleep(0.5)
        t = time.monotonic()
        assert renderer.stop()
        with pytest.raises(RenderStopped):
            await task
        return time.monotonic() - t

    assert asyncio.run(go()) < 5
    assert not renderer.stop()  # nothing left to stop
