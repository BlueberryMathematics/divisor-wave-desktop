import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_PARAMS, type PlotParams } from "@/lib/divisor";

interface PlotState {
  params: PlotParams;
  /** The plot shown on the Plot page. */
  current: string | null;
  set: (patch: Partial<PlotParams>) => void;
  load: (params: PlotParams, plotId: string) => void;
  setCurrent: (plotId: string | null) => void;
  reset: () => void;
}

export const usePlot = create<PlotState>()(
  persist(
    (set) => ({
      params: DEFAULT_PARAMS,
      current: null,
      set: (patch) => set((s) => ({ params: { ...s.params, ...patch } })),
      load: (params, current) => set({ params: { ...DEFAULT_PARAMS, ...params }, current }),
      setCurrent: (current) => set({ current }),
      reset: () => set({ params: DEFAULT_PARAMS }),
    }),
    { name: "divisor-wave.plot" },
  ),
);
