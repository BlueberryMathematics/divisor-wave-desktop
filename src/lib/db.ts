import Dexie, { type EntityTable } from "dexie";
import { appConfig } from "@/app.config";

export interface Note {
  id: number;
  title: string;
  body: string;
  pinned: 0 | 1;
  updatedAt: number;
}

/** Local, per-install storage (IndexedDB). Bump the version and add a store spec to migrate. */
export const db = new Dexie(appConfig.id) as Dexie & {
  notes: EntityTable<Note, "id">;
};

db.version(1).stores({
  notes: "++id, updatedAt, pinned",
});

export function createNote(title = "Untitled", body = "") {
  return db.notes.add({ title, body, pinned: 0, updatedAt: Date.now() });
}

export function updateNote(id: number, patch: Partial<Omit<Note, "id">>) {
  return db.notes.update(id, { ...patch, updatedAt: Date.now() });
}
