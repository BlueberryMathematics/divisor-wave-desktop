import { createFileRoute } from "@tanstack/react-router";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useRef, useState } from "react";
import { Page } from "@/components/app-shell";
import { NotebookPen, Pin, Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Textarea } from "@/components/ui/input";
import { Inspector, InspectorFacts, InspectorSection } from "@/components/ui/inspector";
import { createNote, db, type Note, updateNote } from "@/lib/db";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/notes")({ component: Notes });

/** Local-only data: lives in IndexedDB, works with no backend. */
function Notes() {
  const notes = useLiveQuery(() => db.notes.orderBy("updatedAt").reverse().toArray(), []);
  const sorted = notes ? [...notes].sort((a, b) => b.pinned - a.pinned) : [];
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = sorted.find((n) => n.id === selectedId) ?? sorted[0];

  const add = async () => setSelectedId(await createNote());

  return (
    <Page
      title="Notes"
      actions={
        <Button onClick={add} data-shortcut="new">
          <Plus /> New note
        </Button>
      }
    >
      {sorted.length === 0 ? (
        <EmptyState
          icon={<NotebookPen />}
          title="No notes yet"
          description="Notes are stored on this device in IndexedDB, so they work without the backend."
          action={
            <Button onClick={add}>
              <Plus /> New note
            </Button>
          }
        />
      ) : (
        <div className="grid min-h-96 grid-cols-[16rem_1fr] gap-4">
          <Card className="flex flex-col gap-0.5 overflow-y-auto p-2">
            {sorted.map((n) => (
              <button
                type="button"
                key={n.id}
                onClick={() => setSelectedId(n.id)}
                className={cn(
                  "flex items-center gap-2 rounded-item px-3 py-2 text-left text-sm hover:bg-surface-sunken",
                  n.id === selected?.id && "bg-surface-sunken font-medium",
                )}
              >
                {n.pinned === 1 && <Pin className="size-3 shrink-0 text-accent" />}
                <span className="truncate">{n.title || "Untitled"}</span>
              </button>
            ))}
          </Card>
          {selected && (
            <>
              <NoteEditor key={selected.id} note={selected} onDeleted={() => setSelectedId(null)} />
              <Inspector>
                <InspectorSection title="This note">
                  <InspectorFacts
                    items={[
                      ["Words", selected.body.trim() ? selected.body.trim().split(/\s+/).length : 0],
                      ["Characters", selected.body.length],
                      ["Pinned", selected.pinned ? "Yes" : "No"],
                      ["Edited", new Date(selected.updatedAt).toLocaleDateString()],
                    ]}
                  />
                </InspectorSection>
                <InspectorSection title="All notes">
                  <InspectorFacts
                    items={[
                      ["Notes", sorted.length],
                      ["Pinned", sorted.filter((n) => n.pinned).length],
                    ]}
                  />
                </InspectorSection>
              </Inspector>
            </>
          )}
        </div>
      )}
    </Page>
  );
}

const SAVE_DELAY_MS = 300;

/**
 * Typing goes to local state and is written to IndexedDB after a short pause, so a keystroke
 * never waits on a database round trip or re-renders the list. Keyed by note id; a pending
 * edit is flushed when switching notes or leaving the page.
 */
function NoteEditor({ note, onDeleted }: { note: Note; onDeleted: () => void }) {
  const [draft, setDraft] = useState({ title: note.title, body: note.body });
  const pending = useRef<Partial<Note> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const flush = () => {
    clearTimeout(timer.current);
    if (pending.current) void updateNote(note.id, pending.current);
    pending.current = null;
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: flush once on unmount only
  useEffect(() => flush, []);

  const edit = (patch: Partial<Pick<Note, "title" | "body">>) => {
    setDraft((d) => ({ ...d, ...patch }));
    pending.current = { ...pending.current, ...patch };
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DELAY_MS);
  };

  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex gap-2">
        <Input value={draft.title} onChange={(e) => edit({ title: e.target.value })} aria-label="Title" />
        <Button
          variant="secondary"
          size="icon"
          aria-label={note.pinned ? "Unpin" : "Pin"}
          onClick={() => updateNote(note.id, { pinned: note.pinned ? 0 : 1 })}
        >
          <Pin className={cn(note.pinned === 1 && "fill-current text-accent")} />
        </Button>
        <Button
          variant="secondary"
          size="icon"
          aria-label="Delete"
          onClick={() => {
            pending.current = null;
            clearTimeout(timer.current);
            void db.notes.delete(note.id);
            onDeleted();
          }}
        >
          <Trash2 />
        </Button>
      </div>
      <Textarea
        className="flex-1"
        value={draft.body}
        onChange={(e) => edit({ body: e.target.value })}
        placeholder="Write something…"
        aria-label="Body"
      />
      <p className="text-xs text-ink-muted">Edited {new Date(note.updatedAt).toLocaleString()}</p>
    </Card>
  );
}
