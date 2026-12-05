import { describe, expect, it } from "vitest";
import { applyChatEvent, type ChatMessage } from "./lab-chat";

const base: ChatMessage = { id: "a", role: "assistant", content: "", parts: [], state: "streaming" };

describe("applyChatEvent", () => {
  it("appends deltas and upserts tools in arrival order", () => {
    let m = applyChatEvent(base, "delta", { text: "Look" });
    m = applyChatEvent(m, "delta", { text: "ing" });
    m = applyChatEvent(m, "tool", {
      id: "t1",
      name: "search_formulas",
      args: { q: "sieve" },
      status: "running",
    });
    m = applyChatEvent(m, "tool", {
      id: "t1",
      name: "search_formulas",
      args: { q: "sieve" },
      status: "done",
      result: "3 rows",
    });
    m = applyChatEvent(m, "delta", { text: "Found 3." });
    m = applyChatEvent(m, "end", { content: "LookingFound 3.", session_id: "s" });
    expect(m.parts.map((p) => p.kind)).toEqual(["text", "tool", "text"]);
    expect(m.parts[1]).toMatchObject({ tool: { status: "done", result: "3 rows" } });
    expect(m.state).toBe("done");
  });

  it("uses the end content when nothing streamed", () => {
    const m = applyChatEvent(base, "end", { content: "Whole answer" });
    expect(m.parts).toEqual([{ kind: "text", text: "Whole answer" }]);
  });

  it("records errors", () => {
    expect(applyChatEvent(base, "error", { message: "boom" })).toMatchObject({
      state: "error",
      error: "boom",
    });
  });
});
