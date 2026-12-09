import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Page } from "@/components/app-shell";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  ImageIcon,
  MessageSquare,
  Minus,
  Play,
  RotateCcw,
  Sparkle,
  Square,
} from "@/components/icons";
import { NumberField } from "@/components/number-field";
import { CustomLatexEditor, FunctionPicker, useLatexValidation } from "@/components/plot/function-picker";
import { GpuPlot, type GpuPlotHandle } from "@/components/plot/gpu-plot";
import { PlotToolbar, type Tool } from "@/components/plot/plot-toolbar";
import { Tex } from "@/components/tex";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { CopyButton } from "@/components/ui/copy-button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, FieldLabel } from "@/components/ui/field";
import { IconButton } from "@/components/ui/icon-button";
import { Inspector, InspectorSection } from "@/components/ui/inspector";
import { Progress } from "@/components/ui/progress";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/backend";
import {
  activePreset,
  COLORMAPS,
  type Colormap,
  convertLatex,
  type FunctionInfo,
  fetchFlux,
  fitCoefficients,
  gridPoints,
  type IntegerFlux,
  MAX_POINTS,
  PLOT_TYPES,
  type PlotParams,
  type PlotType,
  plotTypeInfo,
  renderPlot,
  SCALE_CHOICES,
  saveSnapshot,
  saveView,
  scaleChoice,
  stopRender,
  useApi,
  usePlotImage,
  VIEW_PRESETS,
  withScale,
} from "@/lib/divisor";
import { contextFor } from "@/lib/formula-chat";
import { fetchGrid, fetchSavedGrid, type Grid } from "@/lib/grid";
import { inDesktop } from "@/lib/platform";
import { selection } from "@/lib/plot-source";
import { expectedSeconds, recordRender, renderProgress } from "@/lib/render-estimate";
import { cn } from "@/lib/utils";
import { useLabChat } from "@/stores/lab-chat";
import { renderOnOpen, usePlot } from "@/stores/plot";

export const Route = createFileRoute("/")({ component: PlotPage });

// The region each plot type was last used with, so switching away and back keeps yours.
const lastRegion = new Map<PlotType, Pick<PlotParams, "xmin" | "xmax" | "ymin" | "ymax" | "resolution">>();

// A remembered sphere region only counts when θ stays inside 0..π (a plot opened from the gallery
// can carry a complex-plane region like −2..2, which draws a fraction of the sphere, folded).
function regionFor(t: PlotType) {
  const r = lastRegion.get(t);
  if (r && t === "polar3d" && (r.xmin < 0 || r.xmax > Math.PI + 1e-3)) return plotTypeInfo(t).region;
  return r ?? plotTypeInfo(t).region;
}

function PlotPage() {
  const { params, picker, set, current, setCurrent, reset } = usePlot();
  const { data: functions, ready, reload: reloadFunctions } = useApi<FunctionInfo[]>("/api/functions");
  const image = usePlotImage(current);
  const [busy, setBusy] = useState(false);
  const [fitting, setFitting] = useState(false);
  const [grid, setGrid] = useState<Grid | null>(null);
  const [saving, setSaving] = useState(false);
  const gpuRef = useRef<GpuPlotHandle>(null);
  // "app" fills the window's content, "screen" also puts the window in macOS/OS fullscreen.
  const [expand, setExpand] = useState<"off" | "app" | "screen">("off");
  useEffect(() => {
    if (expand === "off") return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setExpand("off");
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expand]);
  useEffect(() => {
    if (expand !== "screen" || !inDesktop) return;
    const win = import("@tauri-apps/api/window").then((m) => m.getCurrentWindow());
    void win.then((w) => w.setFullscreen(true));
    return () => void win.then((w) => w.setFullscreen(false));
  }, [expand]);
  const plotTools: Tool[] = [
    {
      id: "axes",
      label: params.show_axes === false ? "Show axes and grid" : "Hide axes and grid",
      active: params.show_axes !== false,
      onClick: () => set({ show_axes: params.show_axes === false }),
    },
    ...(expand === "off"
      ? [
          { id: "expand" as const, label: "Fill the window", onClick: () => setExpand("app") },
          { id: "fullscreen" as const, label: "Full screen", onClick: () => setExpand("screen") },
        ]
      : [{ id: "shrink" as const, label: "Exit full view (Esc)", onClick: () => setExpand("off") }]),
  ];
  const info = plotTypeInfo(params.plot_type);
  const isComplex = info.value === "complex";
  const radial = info.value === "cpolar" && params.polar_map === "radial";
  const axes = radial ? (["r", "θ"] as const) : info.axes;
  const gpu = params.renderer === "gpu";
  // Complex polar draws |f| over a disk, with the same 3D surface / 2D heatmap choice as the plane.
  const hasModes = info.heightField || info.value === "cpolar";
  const show3d = hasModes ? params.mode === "3d" : info.value === "polar3d" || info.value === "helix";
  // What the View settings apply to: a surface you can light, and a z the height slider stretches.
  const surface3d = show3d && info.value !== "helix";
  const stretch = show3d && info.value !== "polar3d";
  const setPlotType = (t: PlotType) => {
    if (t === info.value) return;
    const { xmin, xmax, ymin, ymax, resolution } = params;
    lastRegion.set(info.value, { xmin, xmax, ymin, ymax, resolution });
    set({ plot_type: t, ...regionFor(t) });
  };
  // The saved camera of the gallery plot on screen, the plot id the grid belongs to, and a fresh
  // render waiting to be filed in the gallery once it's drawn.
  const [savedCamera, setSavedCamera] = useState<number[] | null>(null);
  const formulaView = usePlot((s) => s.formulaView);
  const setFormulaView = usePlot((s) => s.setFormulaView);
  const fluxOpen = usePlot((s) => s.fluxOpen);
  const setFluxOpen = usePlot((s) => s.setFluxOpen);
  const [flux, setFlux] = useState<{ eps: number; rings: IntegerFlux[] } | null>(null);
  const gridFor = useRef<string | null>(null);
  const tried = useRef<string | null>(null);
  const pending = useRef<{ grid: Grid; params: typeof params; at: number } | null>(null);

  // A GPU plot opened from the gallery (or still current from last time): its stored grid, no recompute.
  useEffect(() => {
    if (!gpu || !current || tried.current === current) return;
    tried.current = current;
    let cancelled = false;
    fetchSavedGrid(current)
      .then((g) => {
        if (cancelled) return;
        gridFor.current = current;
        setSavedCamera(usePlot.getState().params.camera ?? null);
        setGrid(g);
      })
      .catch(() => {}); // not a GPU plot: nothing to reopen
    return () => {
      cancelled = true;
      if (gridFor.current !== current) tried.current = null;
    };
  }, [gpu, current]);
  const navigate = useNavigate();

  const selected = picker.source === "library" ? functions?.find((f) => f.id === params.function) : undefined;
  const custom = picker.source === "custom";
  const { validation, checking, mode } = useLatexValidation(picker.custom, custom, info.value);
  const shown = {
    library: { title: selected?.name, latex: selected ? selected.latex || selected.term : "" },
    custom: {
      title: "Custom formula",
      // A product term previews with the wrapper it's plotted with.
      latex:
        mode === "term"
          ? String.raw`\left|\prod_{k=2}^{\lfloor x\rfloor}${picker.custom}\right|^{-m}`
          : picker.custom,
    },
    lab: {
      title: picker.lab ? `Lab #${picker.lab.id}${picker.lab.name ? `: ${picker.lab.name}` : ""}` : undefined,
      latex: picker.lab?.latex ?? "",
    },
  }[picker.source];
  // Green's theorem at the integers: recomputed when the function, region or disk changes, not the view.
  const fluxKey =
    params.green && isComplex
      ? JSON.stringify([
          params.function,
          params.latex,
          params.xmin,
          params.xmax,
          params.ymin,
          params.ymax,
          params.m,
          params.beta,
          params.green_eps,
        ])
      : null;
  useEffect(() => {
    if (!fluxKey) return setFlux(null);
    let cancelled = false;
    const id = setTimeout(() => {
      fetchFlux(usePlot.getState().params)
        .then((r) => !cancelled && setFlux(r))
        .catch((e) => !cancelled && toast.error("Green's theorem failed", { description: String(e) }));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [fluxKey]);
  const nothing = !selection(picker) || (custom && validation?.ok === false);
  const points = gridPoints(params);
  const tooBig = points > MAX_POINTS;
  const badRange = params.xmax <= params.xmin || (!info.curve && params.ymax <= params.ymin);

  const [started, setStarted] = useState<{ at: number; expected: number | null } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!started) return;
    const id = setInterval(() => setElapsed((Date.now() - started.at) / 1000), 250);
    return () => clearInterval(id);
  }, [started]);

  const render = async () => {
    if (busy || nothing || tooBig || badRange) return;
    setBusy(true);
    const at = Date.now();
    setElapsed(0);
    setStarted({ at, expected: expectedSeconds(params.function, points) });
    try {
      if (gpu) {
        const g = await fetchGrid(params);
        pending.current = { grid: g, params, at };
        setSavedCamera(null);
        setGrid(g);
      } else {
        const plot = await renderPlot(params);
        recordRender(params.function, points, (Date.now() - at) / 1000);
        setCurrent(plot.id);
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) toast.info("Render stopped");
      else toast.error("Render failed", { description: String(e) });
    } finally {
      setBusy(false);
      setStarted(null);
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the page can render
  useEffect(() => {
    if (!renderOnOpen.pending || !ready) return;
    renderOnOpen.pending = false;
    void render();
  }, [ready]);

  // Every GPU render goes to the gallery as a live plot: thumbnail, grid and camera.
  const fileRender = async (drawn: Grid) => {
    const job = pending.current;
    const view = gpuRef.current;
    if (!job || job.grid !== drawn || !view) return;
    pending.current = null;
    try {
      const plot = await saveSnapshot(
        { ...job.params, camera: view.camera() },
        await view.snapshot(1),
        drawn.raw,
      );
      recordRender(job.params.function, gridPoints(job.params), (Date.now() - job.at) / 1000);
      gridFor.current = plot.id;
      tried.current = plot.id;
      setCurrent(plot.id);
    } catch (e) {
      toast.error("Couldn't save the plot to the gallery", { description: String(e) });
    }
  };

  // Re-frames the gallery plot at the current camera, with a 2x thumbnail.
  const saveCurrentView = async () => {
    const view = gpuRef.current;
    if (!view || !current || gridFor.current !== current) return;
    setSaving(true);
    try {
      const plot = await saveView(current, await view.snapshot(2), view.camera());
      toast.success("View saved", { description: plot.title });
    } catch (e) {
      toast.error("Couldn't save the view", { description: String(e) });
    } finally {
      setSaving(false);
    }
  };

  const stop = () => {
    stopRender().catch((e) => toast.error("Couldn't stop the render", { description: String(e) }));
  };

  const fit = async () => {
    setFitting(true);
    try {
      const c = await fitCoefficients(params);
      if (c.m === null || c.beta === null)
        toast.warning("Couldn't fit coefficients", { description: c.note });
      else {
        set({ m: Number(c.m.toPrecision(4)), beta: Number(c.beta.toPrecision(4)) });
        toast.success("Coefficients fitted", { description: c.note });
      }
    } catch (e) {
      toast.error("Couldn't fit coefficients", { description: String(e) });
    } finally {
      setFitting(false);
    }
  };

  return (
    <Page
      fill
      title={shown.title ?? "Plot"}
      description={`${isComplex ? "" : `${info.form} · `}${hasModes ? `${params.mode.toUpperCase()} · ` : ""}${{ raw: "raw", gamma: "normalized", log: "log scale", soft: "soft cap" }[scaleChoice(params)]} · ${Math.round(points).toLocaleString()} points`}
      actions={
        busy ? (
          <div className="flex items-center gap-3">
            <div className="flex w-48 flex-col gap-1">
              <Progress value={renderProgress(elapsed, started?.expected ?? null)} />
              <span className="text-xs tabular-nums text-ink-muted">
                Rendering {Math.round(elapsed)} s
                {started?.expected ? ` of ~${Math.max(1, Math.round(started.expected))} s` : ""}
              </span>
            </div>
            <Button variant="secondary" onClick={stop}>
              <Square /> Stop
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            {formulaView === "hidden" && shown.latex.trim() && (
              <Button variant="secondary" onClick={() => setFormulaView("compact")}>
                <Eye /> Formula
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() => {
                useLabChat.getState().setContext(contextFor(params, shown.latex));
                void navigate({ to: "/chat" });
              }}
            >
              <MessageSquare /> Open in chat
            </Button>
            {gpu && grid && (
              <Button variant="secondary" onClick={saveCurrentView} disabled={saving || !current}>
                {saving ? <Spinner size="sm" /> : <Download />} Save view
              </Button>
            )}
            <Button onClick={render} disabled={!ready || tooBig || badRange || nothing}>
              <Play /> Render
            </Button>
          </div>
        )
      }
    >
      {(shown.latex || custom) && formulaView !== "hidden" && (
        <div
          className={cn(
            "tex-color relative rounded-surface border bg-surface-raised text-ink",
            formulaView === "compact"
              ? "flex items-center gap-1 self-start py-1 pr-10 pl-1 [&_.katex-display]:m-0 [&_.katex]:text-[0.7em]!"
              : "px-4 py-2",
          )}
        >
          <div className={cn("flex gap-0.5", formulaView === "full" && "absolute top-2 left-2")}>
            <IconButton
              size="sm"
              label={formulaView === "compact" ? "Expand formula" : "Shrink formula to the left"}
              icon={formulaView === "compact" ? <ChevronRight /> : <ChevronLeft />}
              onClick={() => setFormulaView(formulaView === "compact" ? "full" : "compact")}
            />
            <IconButton
              size="sm"
              label="Hide formula (it stays in the sidebar)"
              icon={<Minus />}
              onClick={() => setFormulaView("hidden")}
            />
          </div>
          {shown.latex.trim() && (
            <CopyButton
              text={shown.latex}
              label="Copy LaTeX"
              className={cn(
                "absolute right-2",
                formulaView === "full" ? "top-2" : "top-1/2 -translate-y-1/2",
              )}
            />
          )}
          {shown.latex.trim() ? (
            <Tex block>{shown.latex}</Tex>
          ) : (
            <p className="py-2 text-sm text-ink-muted">Your formula shows here as you type.</p>
          )}
          {formulaView === "full" && !isComplex && shown.latex.trim() && (
            <Conversions latex={shown.latex} plotType={info.value} />
          )}
        </div>
      )}
      {custom && (
        <CustomLatexEditor
          validation={validation}
          checking={checking}
          onRender={render}
          onSaved={() => reloadFunctions()}
        />
      )}

      {tooBig && (
        <Callout tone="warn" title="Grid too large">
          {Math.round(points).toLocaleString()} points; the limit is {MAX_POINTS.toLocaleString()}. Raise the
          resolution step or shrink the ranges.
        </Callout>
      )}

      {(gpu && grid) || (!gpu && image) ? (
        <div
          className={cn(
            "flex min-h-80 flex-1 shrink! flex-col",
            expand !== "off" && "fixed inset-0 z-50 min-h-0 bg-black p-2",
          )}
        >
          {gpu && grid ? (
            <GpuPlot
              ref={gpuRef}
              className="min-h-0 flex-1"
              grid={grid}
              camera={savedCamera}
              onDrawn={fileRender}
              tools={plotTools}
              view={{
                mode: show3d ? "3d" : "2d",
                colormap: params.colormap,
                height: params.height,
                lighting: params.lighting,
                trueAspect: params.true_aspect,
                lightStrength: params.light_strength,
                lightAzim: params.light_azim,
                lightElev: params.light_elev,
                shine: params.shine,
                hoverContours: params.hover_contours,
                axes: params.show_axes !== false,
                rings: flux?.rings.map((r) => ({
                  n: r.n,
                  eps: flux.eps,
                  tone: ringTone(r),
                  count: r.count === null ? undefined : Math.round(r.count),
                })),
                elev: params.elev,
                azim: params.azim,
              }}
            />
          ) : (
            <div className="relative min-h-0 flex-1">
              <img
                src={image ?? undefined}
                alt={shown.title ?? "Plot"}
                className="size-full rounded-surface border bg-black object-contain"
              />
              <PlotToolbar groups={[plotTools]} />
            </div>
          )}
        </div>
      ) : (
        <EmptyState
          icon={busy ? <Spinner /> : <ImageIcon />}
          title={busy ? "Rendering…" : "Nothing rendered yet"}
          description={
            busy ? "Large grids take a while." : "Pick a function and region on the right, then Render."
          }
          action={
            <Button variant="secondary" onClick={() => navigate({ to: "/gallery" })}>
              Open the gallery
            </Button>
          }
        />
      )}

      {flux && flux.rings.length > 0 && (
        <FluxStrip rings={flux.rings} eps={flux.eps} open={fluxOpen} onOpenChange={setFluxOpen} />
      )}

      <Inspector>
        <InspectorSection title="Plot">
          <Select
            items={PLOT_TYPES.map((t) => ({ value: t.value, label: `${t.label} · ${t.form}` }))}
            value={info.value}
            onValueChange={(v) => v && setPlotType(v as PlotType)}
          >
            <SelectTrigger size="sm" className="w-full" aria-label="Plot type" />
            <SelectContent>
              {PLOT_TYPES.map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  <span className="flex w-full items-baseline justify-between gap-3">
                    <span>{t.label}</span>
                    <span className="font-mono text-xs text-ink-muted">{t.form}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-ink-muted text-xs">{info.hint}</p>
          {hasModes && (
            <SegmentedControl
              size="sm"
              aria-label="Plot mode"
              value={params.mode}
              onValueChange={(mode) => set({ mode })}
              options={[
                { value: "3d", label: "3D surface" },
                { value: "2d", label: "2D heatmap" },
              ]}
            />
          )}
          {info.value === "cpolar" && (
            <SegmentedControl
              size="sm"
              aria-label="Complex polar layout"
              value={radial ? "radial" : "ring"}
              onValueChange={(polar_map) =>
                set({
                  polar_map,
                  ...(polar_map === "radial"
                    ? { xmin: 0, xmax: 20, ymin: 0, ymax: 6.2832, resolution: 0.15 }
                    : info.region),
                })
              }
              options={[
                { value: "ring", label: "Ring: Re around" },
                { value: "radial", label: "z = re^{iθ}" },
              ]}
            />
          )}
          {(info.value === "real2d" || info.value === "polar2d") && (
            <Switch
              size="sm"
              checked={params.swap_axes ?? false}
              onCheckedChange={(swap_axes) => set({ swap_axes })}
            >
              {info.value === "polar2d" ? "Draw on real x/y axes" : "Draw on polar axes"}
            </Switch>
          )}
          {
            <Field>
              <FieldLabel>Renderer</FieldLabel>
              <SegmentedControl
                size="sm"
                aria-label="Renderer"
                value={params.renderer}
                onValueChange={(renderer) => set({ renderer })}
                options={[
                  { value: "matplotlib", label: "matplotlib" },
                  { value: "gpu", label: "GPU" },
                ]}
              />
              <p className="text-ink-muted text-xs">
                {gpu
                  ? "Drawn on the GPU: drag to orbit, scroll to zoom. Colormap, height and lighting change live."
                  : "A PNG rendered by the backend."}
              </p>
            </Field>
          }
        </InspectorSection>

        <InspectorSection title="Function">
          {formulaView === "hidden" && shown.latex.trim() && (
            <div className="tex-color flex items-start gap-1 overflow-x-auto rounded-area border bg-surface-raised p-1 text-ink [&_.katex-display]:m-0 [&_.katex]:text-[0.75em]!">
              <IconButton
                size="sm"
                label="Show the formula above the plot"
                icon={<Eye />}
                onClick={() => setFormulaView("compact")}
              />
              <Tex block>{shown.latex}</Tex>
            </div>
          )}
          <FunctionPicker functions={functions} />
          <Field>
            <FieldLabel>Scale</FieldLabel>
            <SegmentedControl
              size="sm"
              aria-label="Scale"
              value={scaleChoice(params)}
              onValueChange={(c) => set(withScale(c))}
              options={SCALE_CHOICES.map(({ value, label }) => ({ value, label }))}
            />
            <p className="text-ink-muted text-xs">
              {SCALE_CHOICES.find((c) => c.value === scaleChoice(params))?.hint}
            </p>
          </Field>
        </InspectorSection>

        <InspectorSection title="Region">
          <div className="grid grid-cols-2 gap-2">
            <NumberField
              label={`${axes[0]} min`}
              value={params.xmin}
              onChange={(v) => v !== null && set({ xmin: v })}
            />
            <NumberField
              label={`${axes[0]} max`}
              value={params.xmax}
              onChange={(v) => v !== null && set({ xmax: v })}
            />
            {axes[1] && (
              <>
                <NumberField
                  label={`${axes[1]} min`}
                  value={params.ymin}
                  onChange={(v) => v !== null && set({ ymin: v })}
                />
                <NumberField
                  label={`${axes[1]} max`}
                  value={params.ymax}
                  onChange={(v) => v !== null && set({ ymax: v })}
                />
              </>
            )}
          </div>
          {(axes as readonly string[]).includes("θ") && (
            <p className="text-xs text-ink-muted">Angles in radians: π ≈ 3.1416, 2π ≈ 6.2832.</p>
          )}
          {info.value === "polar3d" && (params.xmin < 0 || params.xmax > Math.PI + 1e-3) && (
            <p className="text-xs text-warn">
              θ outside 0 to π folds the sphere over itself.{" "}
              <button type="button" className="underline" onClick={() => set(info.region)}>
                Use the full sphere
              </button>
            </p>
          )}
          <NumberField
            label="Resolution step"
            value={params.resolution}
            step={0.01}
            onChange={(v) => v !== null && v > 0 && set({ resolution: v })}
          />
          {isComplex && (
            <>
              <Switch
                size="sm"
                checked={params.adaptive ?? false}
                onCheckedChange={(adaptive) => set({ adaptive })}
              >
                Pole detail
              </Switch>
              <p className="text-xs text-ink-muted">
                Same number of points, packed tighter where the surface bends hardest, so poles come out
                sharp.
              </p>
            </>
          )}
        </InspectorSection>

        <InspectorSection title="View">
          <Field>
            <FieldLabel>Colormap</FieldLabel>
            <Select
              items={COLORMAPS.map((c) => ({ value: c, label: c }))}
              value={params.colormap}
              onValueChange={(v) => v && set({ colormap: v as Colormap })}
            >
              <SelectTrigger size="sm" className="w-full" />
              <SelectContent>
                {COLORMAPS.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Switch
            size="sm"
            checked={params.show_axes !== false}
            onCheckedChange={(show_axes) => set({ show_axes })}
          >
            Axes and grid lines
          </Switch>
          {show3d && (
            <>
              {info.heightField && (
                <div className="flex flex-wrap gap-1.5">
                  {VIEW_PRESETS.map((v) => (
                    <Button
                      key={v.id}
                      size="sm"
                      variant={activePreset(params) === v.id ? "primary" : "secondary"}
                      onClick={() => set(v.patch)}
                    >
                      {v.label}
                    </Button>
                  ))}
                </div>
              )}
              <SliderRow
                label="Elevation"
                value={params.elev}
                min={-90}
                max={90}
                onChange={(elev) => set({ elev })}
              />
              <SliderRow
                label="Azimuth"
                value={params.azim}
                min={-180}
                max={180}
                onChange={(azim) => set({ azim })}
              />
              {stretch && (
                <SliderRow
                  label="Height"
                  value={params.height}
                  min={0.25}
                  max={6}
                  step={0.25}
                  onChange={(height) => set({ height })}
                />
              )}
              {surface3d && (
                <Switch size="sm" checked={params.lighting} onCheckedChange={(lighting) => set({ lighting })}>
                  Lighting
                </Switch>
              )}
              {surface3d && params.lighting && (
                <div className="flex flex-col gap-3 border-l-2 border-line pl-3">
                  <SliderRow
                    label="Brightness"
                    value={params.light_strength ?? 1}
                    min={0.2}
                    max={4}
                    step={0.1}
                    onChange={(light_strength) => set({ light_strength })}
                  />
                  <SliderRow
                    label="Direction"
                    value={params.light_azim ?? 315}
                    min={0}
                    max={360}
                    step={5}
                    onChange={(light_azim) => set({ light_azim })}
                  />
                  <SliderRow
                    label="Light height"
                    value={params.light_elev ?? 45}
                    min={5}
                    max={90}
                    step={5}
                    onChange={(light_elev) => set({ light_elev })}
                  />
                  {gpu && (
                    <SliderRow
                      label="Shine"
                      value={params.shine ?? 0.45}
                      min={0}
                      max={1}
                      step={0.05}
                      onChange={(shine) => set({ shine })}
                    />
                  )}
                </div>
              )}
              {gpu && info.heightField && (
                <Switch
                  size="sm"
                  checked={params.hover_contours ?? false}
                  onCheckedChange={(hover_contours) => set({ hover_contours })}
                >
                  Hover contours
                </Switch>
              )}
              {info.heightField && (
                <Switch
                  size="sm"
                  checked={params.true_aspect ?? false}
                  onCheckedChange={(true_aspect) => set({ true_aspect })}
                >
                  True proportions
                </Switch>
              )}
              {info.heightField && scaleChoice(params) !== "gamma" && (
                <Switch
                  size="sm"
                  checked={params.color_by === "gamma"}
                  onCheckedChange={(on) => set({ color_by: on ? "gamma" : "height" })}
                >
                  Color by Γ pattern
                </Switch>
              )}
            </>
          )}
        </InspectorSection>

        {isComplex && (
          <InspectorSection title="Green's theorem">
            <Switch size="sm" checked={params.green ?? false} onCheckedChange={(green) => set({ green })}>
              Flux at each integer
            </Switch>
            {params.green && (
              <>
                <SliderRow
                  label="Disk radius ε"
                  value={params.green_eps ?? 0.35}
                  min={0.05}
                  max={0.49}
                  step={0.01}
                  onChange={(green_eps) => set({ green_eps })}
                />
                <p className="text-xs text-ink-muted">
                  Flux of ln|f| out of a disk around each integer, over 2π. For a surface |g|^−m the count is
                  −flux/m: zeros minus poles of g inside. Black rings have zeros inside, white ones don't.
                </p>
              </>
            )}
          </InspectorSection>
        )}

        <InspectorSection title="Coefficients">
          <div className="grid grid-cols-2 gap-2">
            <NumberField label="m" placeholder="default" value={params.m} onChange={(m) => set({ m })} />
            <NumberField
              label="β"
              placeholder="default"
              value={params.beta}
              onChange={(beta) => set({ beta })}
            />
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={fit}
              disabled={
                !ready || fitting || nothing || functions?.find((f) => f.id === params.function)?.user
              }
            >
              {fitting ? <Spinner size="sm" /> : <Sparkle />} Fit
            </Button>
            <Button size="sm" variant="ghost" onClick={() => set({ m: null, beta: null })}>
              Use defaults
            </Button>
          </div>
        </InspectorSection>

        <InspectorSection title="Shaping">
          <Switch
            size="sm"
            checked={params.col_normalize}
            onCheckedChange={(col_normalize) => set({ col_normalize })}
          >
            Normalize each column
          </Switch>
          <SliderRow
            label="Power stretch"
            value={params.power_stretch}
            min={0.05}
            max={1}
            step={0.05}
            onChange={(power_stretch) => set({ power_stretch })}
          />
        </InspectorSection>

        <Button size="sm" variant="ghost" className="self-start" onClick={reset}>
          <RotateCcw /> Reset settings
        </Button>
      </Inspector>
    </Page>
  );
}

/** The formula written in the other coordinate system, under the original above the plot. */
function Conversions({ latex, plotType }: { latex: string; plotType: PlotType }) {
  const [forms, setForms] = useState<{ label: string; latex: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!latex.trim()) return setForms(null);
    let stale = false;
    const id = setTimeout(() => {
      convertLatex(latex, plotType).then(
        (f) => {
          if (stale) return;
          setForms(f);
          setError(null);
        },
        (e) => {
          if (stale) return;
          setForms(null);
          setError(String(e));
        },
      );
    }, 300);
    return () => {
      stale = true;
      clearTimeout(id);
    };
  }, [latex, plotType]);
  if (error)
    return <p className="border-t pt-2 text-xs text-ink-muted">Can't convert this formula: {error}</p>;
  if (!forms) return null;
  return (
    <div className="mt-1 grid gap-2 border-t pt-2 md:grid-cols-2">
      {forms.map((f) => (
        <div key={f.label} className="relative min-w-0 rounded-area border bg-surface p-2 pr-8">
          <p className="text-xs text-ink-muted">Converted · {f.label}</p>
          <div className="overflow-x-auto [&_.katex-display]:my-1 [&_.katex]:text-[0.8em]!">
            <Tex block>{f.latex}</Tex>
          </div>
          <CopyButton text={f.latex} label="Copy LaTeX" className="absolute top-1.5 right-1.5" />
        </div>
      ))}
    </div>
  );
}

function SliderRow({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-sm">
        <span>{label}</span>
        <span className="text-ink-muted tabular-nums">{value}</span>
      </div>
      <Slider
        value={value}
        min={min}
        max={max}
        step={step}
        thumbLabels={[label]}
        onValueChange={(v) => onChange(Array.isArray(v) ? v[0] : v)}
      />
    </div>
  );
}

function ringTone(r: IntegerFlux): "zero" | "count" | "bad" {
  const v = r.count ?? r.flux;
  if (v === null) return "bad";
  return Math.abs(v) < 0.5 ? "zero" : "count";
}

/** One chip per integer, n over its zero count (or raw flux when the surface has no m), in a single
 * scrolling row that folds down to its header. */
function FluxStrip({
  rings,
  eps,
  open,
  onOpenChange,
}: {
  rings: IntegerFlux[];
  eps: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const counts = rings.some((r) => r.count !== null);
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-expanded={open}
        className="flex items-center gap-1.5 self-start text-xs text-ink-muted hover:text-ink"
      >
        {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
        <span className="font-medium">Flux around each integer</span>
        <span>
          · ε = {eps} · {counts ? "zeros − poles inside" : "flux of ln|f| / 2π"} · black ring: zeros, white:
          none
        </span>
      </button>
      {open && (
        <div className="flex gap-1 overflow-x-auto pb-1">
          {rings.map((r) => {
            const tone = ringTone(r);
            const v = counts ? r.count : r.flux;
            return (
              <div
                key={r.n}
                title={`n = ${r.n}, flux ${r.flux ?? "n/a (zero or pole on the circle)"}`}
                className={cn(
                  "flex shrink-0 items-baseline gap-1 rounded-item border px-1.5 py-px font-mono text-[11px] tabular-nums",
                  // Same code as the rings: filled black = has zeros, white = none. Fixed colors, not the
                  // theme's, so a chip always matches its ring.
                  tone === "count" && "border-black bg-black text-white",
                  tone === "zero" && "border-black/40 bg-white text-black",
                  tone === "bad" && "text-ink-muted",
                )}
              >
                <span className="font-semibold">{r.n}</span>
                <span className="opacity-80">
                  {v === null ? "—" : counts ? Math.round(v * 100) / 100 : v.toFixed(3)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
