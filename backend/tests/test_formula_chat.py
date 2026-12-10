import asyncio
import json
import subprocess
import sys

from fastapi.testclient import TestClient

from app_backend.app import create_app
from app_backend.lab import chat, formula_chat, tools
from app_backend.lab.config import load
from app_backend.settings import Settings

TOKEN = "test-token"
AUTH = {"Authorization": f"Bearer {TOKEN}"}
SPHERE = formula_chat.ChatContext(plot_type="polar3d")


def test_context_prompt_names_the_plot_type_and_formula():
    text = formula_chat.context_prompt(
        formula_chat.ChatContext(plot_type="helix", xmin=2, xmax=40, latex="2+\\cos(5\\theta)")
    )
    assert "spring" in text and "\\theta" in text and "2 to 40" in text and "2+\\cos(5\\theta)" in text
    assert formula_chat.context_prompt(None) == ""


def test_suggest_draws_good_formulas_and_reports_bad_ones(tmp_path):
    out = formula_chat.suggest(
        tmp_path,
        SPHERE,
        json.dumps(
            [
                {"latex": "1+0.3\\sin(3\\theta)\\cos(2\\phi)", "name": "Lobes"},
                {"latex": "\\frac{", "name": "Bad"},
            ]
        ),
    )
    good, bad = out["widget"]["items"]
    assert good["ok"] and (tmp_path / "lab" / "chat-plots" / f"{good['image']}.webp").is_file()
    assert not bad["ok"] and bad["image"] is None and bad["error"]
    assert "Lobes" in out["summary"] and "Bad:" in out["summary"]
    assert out["widget"]["region"]["xmax"] == 3.1416


def test_strip_lhs_drops_a_leading_assignment():
    assert formula_chat.strip_lhs("r = \\theta") == "\\theta"
    assert formula_chat.strip_lhs("f(\\theta)=1+\\cos(\\theta)") == "1+\\cos(\\theta)"
    assert formula_chat.strip_lhs("r\\left(\\theta, \\phi\\right) = 2") == "2"
    assert formula_chat.strip_lhs("z^2 + 1") == "z^2 + 1"
    assert formula_chat.strip_lhs("x == 1") == "x == 1"


def test_widget_of_hides_the_widget_from_the_model():
    seen, widget = chat.widget_of(json.dumps({"summary": "s", "widget": {"kind": "plot", "items": []}}))
    assert json.loads(seen) == {"summary": "s"} and widget == {"kind": "plot", "items": []}
    assert chat.widget_of('{"rows": []}') == ('{"rows": []}', None)
    assert chat.widget_of("not json") == ("not json", None)


def test_unsloth_chat_streams_a_widget_with_the_context(tmp_path, monkeypatch):
    cfg = load(tmp_path)
    replies = iter(
        [
            {
                "content": "",
                "tool_calls": [
                    {
                        "id": "c1",
                        "function": {
                            "name": "suggest_formulas",
                            "arguments": json.dumps(
                                {"formulas": json.dumps([{"latex": "2+\\cos(5\\theta)"}])}
                            ),
                        },
                    }
                ],
            },
            {"content": "Pick one."},
        ]
    )
    seen: list[list[dict]] = []

    def fake_chat(self, msgs, **_):
        seen.append(msgs)
        return next(replies)

    monkeypatch.setattr(chat.Unsloth, "chat", fake_chat)
    monkeypatch.setattr(chat, "_db", lambda cfg: tmp_path / "lab.db")
    req = chat.ChatRequest(
        engine="unsloth",
        messages=[{"role": "user", "content": "springs please"}],
        context={"plot_type": "helix", "xmin": 2, "xmax": 40},
    )

    async def collect():
        return [ev async for ev in chat.chat_events(cfg, req)]

    events = asyncio.run(collect())
    kinds = [e.split("\n", 1)[0] for e in events]
    assert "event: widget" in kinds and kinds[-1] == "event: end"
    widget = json.loads(next(e for e in events if e.startswith("event: widget")).split("data: ", 1)[1])
    assert widget["kind"] == "choices" and widget["plot_type"] == "helix" and widget["items"][0]["ok"]
    assert "spring" in seen[0][0]["content"]
    # the model gets the summary back, not the widget
    tool_msg = next(m for m in seen[1] if m["role"] == "tool")
    assert "widget" not in tool_msg["content"]


def test_lab_cli_reads_the_context_from_the_environment(tmp_path):
    env = {
        "APP_DATA_DIR": str(tmp_path),
        "DIVISOR_CHAT_CONTEXT": json.dumps({"plot_type": "polar2d"}),
        "PATH": "/usr/bin:/bin",
    }
    p = subprocess.run(
        [sys.executable, "-m", "app_backend.lab.cli", "plot-formula", "\\cos(4\\theta)", "--name", "Rose"],
        capture_output=True,
        text=True,
        env=env,
        check=True,
    )
    out = json.loads(p.stdout)
    assert out["widget"]["kind"] == "plot" and out["widget"]["plot_type"] == "polar2d"
    assert tools.CHAT_CONTEXT.get() is None


def test_my_formulas_api_and_chat_plot_route(tmp_path):
    with TestClient(create_app(Settings(token=TOKEN, data_dir=tmp_path))) as c:
        body = {
            "name": "Lobes",
            "latex": "1+0.3\\sin(3\\theta)",
            "plot_type": "polar3d",
            "region": {"xmin": 0},
        }
        saved = c.post("/api/my-formulas", headers=AUTH, json=body)
        assert saved.status_code == 201, saved.text
        assert [f["name"] for f in c.get("/api/my-formulas", headers=AUTH).json()] == ["Lobes"]
        bad = c.post("/api/my-formulas", headers=AUTH, json={**body, "latex": "\\frac{"})
        assert bad.status_code == 422
        assert c.delete(f"/api/my-formulas/{saved.json()['id']}", headers=AUTH).status_code == 204
        assert c.get("/api/my-formulas", headers=AUTH).json() == []

        pid = formula_chat.plot(tmp_path, SPHERE, "1+0.2\\cos(4\\phi)")["widget"]["items"][0]["image"]
        img = c.get(f"/api/lab/chat/plots/{pid}", headers=AUTH)
        assert img.status_code == 200 and img.headers["content-type"] == "image/webp"
        assert c.get("/api/lab/chat/plots/..%2Fx", headers=AUTH).status_code == 404


def test_parse_command_reads_a_claude_lab_call():
    from app_backend.lab.cli import parse_command

    assert parse_command("""lab suggest-formulas '[{"latex": "\\\\theta"}]'""") == (
        "suggest_formulas",
        {"formulas": '[{"latex": "\\\\theta"}]'},
    )
    assert parse_command('lab plot-formula "\\cos(4\\theta)" --name Rose') == (
        "plot_formula",
        {"latex": "\\cos(4\\theta)", "name": "Rose"},
    )
    assert parse_command("ls -la") is None
    assert parse_command("lab no-such-tool") is None
    assert parse_command("lab 'unclosed") is None


def test_poles_draw_on_the_soft_scale_and_bounded_products_do_not(tmp_path):
    spring = formula_chat.ChatContext(plot_type="helix")
    poles = "\\left|\\prod_{k=2}^{\\lfloor\\theta\\rfloor}\\sin(\\frac{\\pi\\theta}{k})\\right|^{-m}"
    bounded = "1+\\left|\\prod_{k=2}^{\\lfloor\\theta\\rfloor}\\cos(\\frac{\\pi\\theta}{2^{k}})\\right|"
    assert formula_chat.scale_for(spring, poles) == "soft"
    assert formula_chat.scale_for(spring, bounded) == "auto"
    assert formula_chat.scale_for(spring, "2+\\cos(5\\theta)") == "auto"
    assert formula_chat.scale_for(formula_chat.ChatContext(plot_type="complex"), poles) == "auto"
    items = formula_chat.suggest(tmp_path, spring, [{"latex": poles}, {"latex": bounded}])["widget"]["items"]
    assert [(i["ok"], i["scale"]) for i in items] == [(True, "soft"), (True, "auto")]
