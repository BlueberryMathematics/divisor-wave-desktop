import { describe, expect, it } from "vitest";
import { SseParser } from "./sse";

describe("SseParser", () => {
  it("parses events split across chunks", () => {
    const p = new SseParser();
    expect(p.push("event: progress\nda")).toEqual([]);
    expect(p.push('ta: {"pct":10}\n\nevent: done\ndata: ok\n\n')).toEqual([
      { event: "progress", data: '{"pct":10}', id: undefined },
      { event: "done", data: "ok", id: undefined },
    ]);
  });

  it("joins multi-line data, skips comments and normalises CRLF", () => {
    const p = new SseParser();
    expect(p.push(": keepalive\r\nid: 7\r\ndata: a\r\ndata: b\r\n\r\n")).toEqual([
      { event: "message", data: "a\nb", id: "7" },
    ]);
  });

  it("drops blocks without data", () => {
    expect(new SseParser().push("event: ping\n\n")).toEqual([]);
  });
});
