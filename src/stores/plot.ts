import { create } from "zustand";
import { persist } from "zustand/middleware";
import { DEFAULT_PARAMS, type PlotParams } from "@/lib/divisor";
import { applyPicker, DEFAULT_CUSTOM, type Picker, pickerFor } from "@/lib/plot-source";

interface PlotState {
  params: PlotParams;
  picker: Picker;
  /** The plot shown on the Plot page. */
  current: string | null;
  set: (patch: Partial<PlotParams>) => void;
  /** Changes the picker's source or selection and points the params at it. */
  pick: (patch: Partial<Picker>) => void;
  load: (params: PlotParams, plotId: string, title?: string) => void;
  setCurrent: (plotId: string | null) => void;
  reset: () => void;
  /** The formula box above the plot: full width, shrunk to the left, or moved into the sidebar. */
  formulaView: "full" | "compact" | "hidden";
  setFormulaView: (v: "full" | "compact" | "hidden") => void;
  /** The Green's theorem chip strip under the plot, open or folded to its header. */
  fluxOpen: boolean;
  setFluxOpen: (open: boolean) => void;
}

/** Set before navigating to the Plot page to have it render as soon as it can (the chat's "Plot it"). */
export const renderOnOpen = { pending: false };

const DEFAULT_PICKER: Picker = {
  source: "library",
  library: DEFAULT_PARAMS.function,
  custom: DEFAULT_CUSTOM,
  lab: null,
};

export const usePlot = create<PlotState>()(
  persist(
    (set) => ({
      params: DEFAULT_PARAMS,
      picker: DEFAULT_PICKER,
      current: null,
      set: (patch) => set((s) => ({ params: { ...s.params, ...patch } })),
      pick: (patch) =>
        set((s) => {
          const picker = { ...s.picker, ...patch };
          return { picker, params: applyPicker(s.params, picker) };
        }),
      load: (params, current, title) =>
        set((s) => {
          const full = { ...DEFAULT_PARAMS, ...params };
          return { params: full, current, picker: pickerFor(full, s.picker, title) };
        }),
      setCurrent: (current) => set({ current }),
      formulaView: "full",
      setFormulaView: (formulaView) => set({ formulaView }),
      fluxOpen: true,
      setFluxOpen: (fluxOpen) => set({ fluxOpen }),
      // Keeps the function, as before the picker existed; only the settings go back to defaults.
      reset: () => set((s) => ({ params: applyPicker(DEFAULT_PARAMS, s.picker) })),
    }),
    {
      name: "divisor-wave.plot",
      // State saved before the picker existed: rebuild it from the function it was plotting.
      merge: (saved, current) => {
        const s = { ...current, ...(saved as Partial<PlotState>) };
        const params = { ...DEFAULT_PARAMS, ...s.params };
        return { ...s, params, picker: s.picker ?? pickerFor(params, DEFAULT_PICKER) };
      },
    },
  ),
);
