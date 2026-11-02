import { beforeEach, describe, expect, it } from "vitest";
import { createNote, db, updateNote } from "./db";

describe("notes db", () => {
  beforeEach(() => db.notes.clear());

  it("creates and updates a note, bumping updatedAt", async () => {
    const id = await createNote("Hello", "world");
    const before = await db.notes.get(id);
    await new Promise((r) => setTimeout(r, 2));
    await updateNote(id, { pinned: 1 });
    const after = await db.notes.get(id);
    expect(after?.title).toBe("Hello");
    expect(after?.pinned).toBe(1);
    expect(after!.updatedAt).toBeGreaterThan(before!.updatedAt);
  });
});
