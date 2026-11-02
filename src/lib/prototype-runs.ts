import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { api, apiFetch } from "@/lib/backend";
import { readSse } from "@/lib/sse";

/** Mirrors `Step` and `Run` in backend/src/app_backend/prototype.py. */
export interface RunStep {
  kind: "text" | "tool";
  text: string;
  tool: string;
  detail: string;
  status: "running" | "done" | "error";
  tool_id: string;
}

export interface PrototypeRun {
  id: string;
  idea: string;
  slug: string;
  state: "running" | "done" | "failed" | "cancelled";
  steps: RunStep[];
  result: string;
  error: string;
  cost_usd: number | null;
  duration_ms: number | null;
}

export interface PrototypeStatus {
  available: boolean;
  reason: string;
  claude: string;
  root: string;
}

interface Store {
  runs: Record<string, PrototypeRun>;
  /** The prototype shown, by slug; null is the "new idea" screen. */
  selected: string | null;
  select: (slug: string | null) => void;
  start: (idea: string, opts?: { slug?: string; model?: string }) => Promise<void>;
  cancel: (id: string) => Promise<void>;
  follow: (id: string) => Promise<void>;
}

const following = new Set<string>();

/**
 * Prototype runs and the selection, kept in sessionStorage: Vite reloads the page when Claude
 * writes a new file, and this brings the conversation back and re-attaches to a run in flight.
 */
export const usePrototypes = create<Store>()(
  persist(
    (set, get) => ({
      runs: {},
      selected: null,
      select: (selected) => set({ selected }),
      start: async (idea, opts = {}) => {
        const run = await api<PrototypeRun>("/api/prototypes/runs", {
          method: "POST",
          body: JSON.stringify({ idea, slug: opts.slug ?? null, model: opts.model ?? null }),
        });
        set((s) => ({ runs: { ...s.runs, [run.id]: run }, selected: run.slug }));
        void get().follow(run.id);
      },
      cancel: async (id) => {
        await apiFetch(`/api/prototypes/runs/${id}`, { method: "DELETE" });
      },
      follow: async (id) => {
        if (following.has(id)) return;
        following.add(id);
        try {
          const res = await apiFetch(`/api/prototypes/runs/${id}/events`);
          for await (const ev of readSse(res)) {
            const run = JSON.parse(ev.data) as PrototypeRun;
            set((s) => ({ runs: { ...s.runs, [run.id]: run } }));
            if (ev.event === "end") break;
          }
        } catch {
          // The backend restarted and forgot the run: show it as failed rather than spinning forever.
          set((s) => {
            const run = s.runs[id];
            if (run?.state !== "running") return s;
            return {
              runs: {
                ...s.runs,
                [id]: { ...run, state: "failed", error: "Lost the connection to this run." },
              },
            };
          });
        } finally {
          following.delete(id);
        }
      },
    }),
    {
      name: "prototype-runs",
      storage: createJSONStorage(() => sessionStorage),
      partialize: (s) => ({ runs: s.runs, selected: s.selected }),
    },
  ),
);
