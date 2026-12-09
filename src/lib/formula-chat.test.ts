import { describe, expect, it } from "vitest";
import { applyChatEvent, type ChatMessage } from "@/stores/lab-chat";
import { DEFAULT_PARAMS } from "./divisor";
import { contextFor, contextLabel, plotPatch } from "./formula-chat";

const base: ChatMessage = { id: "a", role: "assistant", content: "", parts: [], state: "streaming" };

describe("formula chat", () => {
  it("adds a widget part after its tool call, leaving the text history alone", () => {
    let m = applyChatEvent(base, "tool", { id: "t1", name: "suggest_formulas", args: {}, status: "running" });
    m = applyChatEvent(m, "widget", { id: "t1", kind: "choices", plot_type: "helix", region: {}, items: [] });
    m = applyChatEvent(m, "tool", { id: "t1", name: "suggest_formulas", args: {}, status: "done" });
    expect(m.parts.map((p) => p.kind)).toEqual(["tool", "widget"]);
    expect(m.content).toBe("");
  });

  it("describes the plot the chat was opened from", () => {
    const helix = contextFor(
      { ...DEFAULT_PARAMS, plot_type: "helix", xmin: 2, xmax: 40 },
      " 2+\\cos(5\\theta) ",
    );
    expect(helix.latex).toBe("2+\\cos(5\\theta)");
    expect(contextLabel(helix)).toBe("Polar spring · θ 2 to 40");
    const sphere = contextFor(
      { ...DEFAULT_PARAMS, plot_type: "polar3d", xmin: 0, xmax: 3.1416, ymin: 0, ymax: 6.2832 },
      "",
    );
    expect(sphere.latex).toBeNull();
    expect(contextLabel(sphere)).toBe("Spherical surface · θ 0 to 3.142, φ 0 to 6.283");
  });

  it("plots a pick in its own plot type and region", () => {
    const fromComplex = plotPatch({ ...DEFAULT_PARAMS, plot_type: "complex" }, "polar3d", null);
    expect(fromComplex).toMatchObject({ plot_type: "polar3d", xmin: 0, ymax: 6.2832, resolution: 0.03 });
    const same = plotPatch({ ...DEFAULT_PARAMS, plot_type: "helix", resolution: 0.01 }, "helix", {
      xmax: 60,
    });
    expect(same).toEqual({ plot_type: "helix", xmax: 60 });
  });
});
