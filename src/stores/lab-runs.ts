import { create } from "zustand";
import { followRun, isActive, lab, type Run, type StartRun } from "@/lib/lab";

interface Store {
  runs: Record<string, Run>;
  error: string | null;
  load: () => Promise<void>;
  start: (body: StartRun) => Promise<Run>;
  cancel: (id: string) => Promise<void>;
  /** Streams a local run until it ends. Tester runs have no stream; `load` polls them. */
  follow: (id: string) => void;
  stopFollowing: () => void;
}

const streams = new Map<string, AbortController>();

const put = (runs: Record<string, Run>, run: Run) => ({ ...runs, [run.id]: run });

export const useLabRuns = create<Store>()((set, get) => ({
  runs: {},
  error: null,
  load: async () => {
    try {
      const list = await lab.runs();
      set({ runs: Object.fromEntries(list.map((r) => [r.id, r])), error: null });
      for (const r of list) if (r.where === "local" && isActive(r)) get().follow(r.id);
    } catch (e) {
      set({ error: String(e) });
    }
  },
  start: async (body) => {
    const run = await lab.startRun(body);
    set((s) => ({ runs: put(s.runs, run) }));
    if (run.where === "local") get().follow(run.id);
    return run;
  },
  cancel: async (id) => {
    await lab.cancelRun(id);
    set((s) => {
      const run = s.runs[id];
      return run && isActive(run) ? { runs: put(s.runs, { ...run, state: "cancelled" }) } : s;
    });
  },
  follow: (id) => {
    if (streams.has(id)) return;
    const ctrl = new AbortController();
    streams.set(id, ctrl);
    followRun(id, (run) => set((s) => ({ runs: put(s.runs, run) })), ctrl.signal)
      .catch(() => {
        // Lost the stream (backend restart, page left): the 30 s poll picks the run back up.
      })
      .finally(() => streams.delete(id));
  },
  stopFollowing: () => {
    for (const c of streams.values()) c.abort();
    streams.clear();
  },
}));
