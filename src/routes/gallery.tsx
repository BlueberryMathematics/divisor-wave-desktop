import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { memo, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Page } from "@/components/app-shell";
import { FolderPlus, ImageIcon, Pencil, Plus, RotateCw, Search, Star, Trash2 } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/backend";
import { type Plot, useApi, usePlotImage, viewSummary } from "@/lib/divisor";
import { cn } from "@/lib/utils";
import { usePlot } from "@/stores/plot";

export const Route = createFileRoute("/gallery")({ component: Gallery });

interface Collection {
  name: string;
  count: number;
}

/** "all", "favorites", or a collection's name. */
type Scope = string;
type Mode = "any" | "2d" | "3d";
type Renderer = "any" | "matplotlib" | "gpu";
type Source = "any" | "library" | "custom" | "lab";

const sourceOf = (p: Plot): Exclude<Source, "any"> =>
  p.params.function.startsWith("lab:") ? "lab" : p.params.function === "custom" ? "custom" : "library";

const json = (body: unknown) => ({ body: JSON.stringify(body) });

function Gallery() {
  const { data: plots, reload, setData: setPlots } = useApi<Plot[]>("/api/plots");
  const { data: collections, reload: reloadCollections } = useApi<Collection[]>("/api/collections");
  const load = usePlot((s) => s.load);
  const current = usePlot((s) => s.current);
  const setCurrent = usePlot((s) => s.setCurrent);
  const navigate = useNavigate();

  const [scope, setScope] = useState<Scope>("all");
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<Mode>("any");
  const [renderer, setRenderer] = useState<Renderer>("any");
  const [source, setSource] = useState<Source>("any");

  const refresh = () => {
    reload();
    reloadCollections();
  };

  const run = async (what: string, call: () => Promise<unknown>) => {
    try {
      await call();
      refresh();
    } catch (e) {
      toast.error(what, { description: String(e) });
    }
  };

  // Edits one card in place instead of refetching all plots, so starring stays instant.
  const replace = useCallback(
    (id: string, next: Partial<Plot>) =>
      setPlots((ps) => ps?.map((p) => (p.id === id ? { ...p, ...next } : p)) ?? ps),
    [setPlots],
  );

  const patch = useCallback(
    async (plot: Plot, body: { favorite?: boolean; collections?: string[] }) => {
      replace(plot.id, body);
      try {
        replace(plot.id, await api<Plot>(`/api/plots/${plot.id}`, { method: "PATCH", ...json(body) }));
        if (body.collections) reloadCollections();
      } catch (e) {
        replace(plot.id, { favorite: plot.favorite, collections: plot.collections });
        toast.error("Couldn't update the plot", { description: String(e) });
      }
    },
    [replace, reloadCollections],
  );

  const open = useCallback(
    (plot: Plot) => {
      load(plot.params, plot.id, plot.title);
      void navigate({ to: "/" });
    },
    [load, navigate],
  );

  const remove = useCallback(
    async (plot: Plot) => {
      try {
        await api(`/api/plots/${plot.id}`, { method: "DELETE" });
        setPlots((ps) => ps?.filter((p) => p.id !== plot.id) ?? ps);
        if (current === plot.id) setCurrent(null);
        reloadCollections();
      } catch (e) {
        toast.error("Couldn't delete the plot", { description: String(e) });
      }
    },
    [setPlots, current, setCurrent, reloadCollections],
  );

  const names = useMemo(() => (collections ?? []).map((c) => c.name), [collections]);
  const favorites = plots?.filter((p) => p.favorite).length ?? 0;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (plots ?? []).filter(
      (p) =>
        (scope === "all" || (scope === "favorites" ? p.favorite : p.collections?.includes(scope))) &&
        (mode === "any" || p.params.mode === mode) &&
        (renderer === "any" || p.params.renderer === renderer) &&
        (source === "any" || sourceOf(p) === source) &&
        (!q || p.title.toLowerCase().includes(q) || (p.params.latex ?? "").toLowerCase().includes(q)),
    );
  }, [plots, scope, query, mode, renderer, source]);

  const filtered = query.trim() !== "" || mode !== "any" || renderer !== "any" || source !== "any";
  const inCollection = scope !== "all" && scope !== "favorites";

  return (
    <Page
      title="Gallery"
      description="Every render, newest first. Star the good ones and sort them into collections; open one to pick up its settings."
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <ScopeChip active={scope === "all"} onClick={() => setScope("all")} label="All" count={plots?.length} />
          <ScopeChip
            active={scope === "favorites"}
            onClick={() => setScope("favorites")}
            label={
              <>
                <Star className="size-3.5 fill-current" /> Favorites
              </>
            }
            count={favorites}
          />
          {collections?.map((c) => (
            <ScopeChip key={c.name} active={scope === c.name} onClick={() => setScope(c.name)} label={c.name} count={c.count} />
          ))}
          <NamePopover
            title="New collection"
            action="Create"
            trigger={
              <Button variant="ghost" size="sm">
                <Plus /> Collection
              </Button>
            }
            onSubmit={(name) => {
              void run("Couldn't create the collection", () => api("/api/collections", { method: "POST", ...json({ name }) }));
              setScope(name);
            }}
          />
          {inCollection && (
            <div className="ml-auto flex items-center gap-1">
              <NamePopover
                title={`Rename "${scope}"`}
                action="Rename"
                initial={scope}
                trigger={<IconButton size="sm" label="Rename collection" icon={<Pencil />} />}
                onSubmit={(name) => {
                  void run("Couldn't rename the collection", () =>
                    api(`/api/collections/${encodeURIComponent(scope)}`, { method: "PUT", ...json({ name }) }),
                  );
                  setScope(name);
                }}
              />
              <IconButton
                size="sm"
                label="Delete collection (its plots stay in the gallery)"
                icon={<Trash2 />}
                onClick={() => {
                  void run("Couldn't delete the collection", () =>
                    api(`/api/collections/${encodeURIComponent(scope)}`, { method: "DELETE" }),
                  );
                  setScope("all");
                }}
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-56">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-muted" />
            <Input
              size="sm"
              className="pl-8"
              placeholder="Search titles and formulas"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <SegmentedControl
            size="sm"
            aria-label="Mode"
            value={mode}
            onValueChange={setMode}
            options={[
              { value: "any", label: "2D + 3D" },
              { value: "2d", label: "2D" },
              { value: "3d", label: "3D" },
            ]}
          />
          <SegmentedControl
            size="sm"
            aria-label="Renderer"
            value={renderer}
            onValueChange={setRenderer}
            options={[
              { value: "any", label: "Any renderer" },
              { value: "matplotlib", label: "matplotlib" },
              { value: "gpu", label: "GPU" },
            ]}
          />
          <SegmentedControl
            size="sm"
            aria-label="Source"
            value={source}
            onValueChange={setSource}
            options={[
              { value: "any", label: "Any source" },
              { value: "library", label: "Library" },
              { value: "custom", label: "Custom" },
              { value: "lab", label: "Lab" },
            ]}
          />
          {filtered && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setQuery("");
                setMode("any");
                setRenderer("any");
                setSource("any");
              }}
            >
              Clear filters
            </Button>
          )}
          {plots && (
            <span className="ml-auto text-xs text-ink-muted">
              {shown.length} of {plots.length}
            </span>
          )}
        </div>
      </div>

      {plots && plots.length === 0 && (
        <EmptyState icon={<ImageIcon />} title="No plots yet" description="Renders from the Plot page land here." />
      )}
      {plots && plots.length > 0 && shown.length === 0 && (
        <EmptyState
          icon={scope === "favorites" ? <Star /> : <ImageIcon />}
          title={scope === "favorites" ? "No favorites yet" : inCollection && !filtered ? `"${scope}" is empty` : "Nothing matches"}
          description={
            scope === "favorites"
              ? "Star a plot to keep it here."
              : inCollection && !filtered
                ? "Add plots to it from the folder button on each card."
                : "Try clearing the filters."
          }
        />
      )}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-4">
        {shown.map((plot) => (
          <PlotCard
            key={plot.id}
            plot={plot}
            collections={names}
            onOpen={open}
            onDelete={remove}
            onPatch={patch}
          />
        ))}
      </div>
    </Page>
  );
}

function ScopeChip({
  active,
  onClick,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  label: React.ReactNode;
  count?: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex h-7 items-center gap-1.5 rounded-control border px-2.5 text-sm transition-colors",
        active ? "border-accent bg-accent text-accent-ink" : "bg-surface-raised text-ink hover:bg-surface-sunken",
      )}
    >
      {label}
      {count !== undefined && <span className={cn("text-xs tabular-nums", active ? "opacity-80" : "text-ink-muted")}>{count}</span>}
    </button>
  );
}

/** A trigger that opens a one-field form for a collection name. */
function NamePopover({
  title,
  action,
  initial = "",
  trigger,
  onSubmit,
}: {
  title: string;
  action: string;
  initial?: string;
  trigger: React.ReactElement;
  onSubmit: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(initial);
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setName(initial);
      }}
    >
      <PopoverTrigger render={trigger} />
      <PopoverContent className="w-64">
        <PopoverTitle>{title}</PopoverTitle>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const n = name.trim();
            if (!n) return;
            onSubmit(n);
            setOpen(false);
          }}
        >
          <Input size="sm" autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Name" />
          <Button size="sm" type="submit" disabled={!name.trim()}>
            {action}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

const PlotCard = memo(function PlotCard({
  plot,
  collections,
  onOpen: open,
  onDelete: remove,
  onPatch,
}: {
  plot: Plot;
  collections: string[];
  onOpen: (plot: Plot) => void;
  onDelete: (plot: Plot) => void;
  onPatch: (plot: Plot, body: { favorite?: boolean; collections?: string[] }) => void;
}) {
  const onOpen = () => open(plot);
  const onDelete = () => remove(plot);
  const onFavorite = () => onPatch(plot, { favorite: !plot.favorite });
  const onCollections = (cols: string[]) => onPatch(plot, { collections: cols });
  const ref = useRef<HTMLElement>(null);
  const near = useNearViewport(ref);
  const url = usePlotImage(plot.id, { thumb: true, enabled: near });
  const p = plot.params;
  const mine = plot.collections ?? [];
  const [fresh, setFresh] = useState("");
  return (
    <figure
      ref={ref}
      className="group no-backdrop flex flex-col overflow-hidden rounded-surface border bg-surface-raised [contain-intrinsic-size:auto_22rem] [content-visibility:auto]"
    >
      <div className="relative aspect-[4/3] bg-black">
        <button type="button" onClick={onOpen} className="size-full" aria-label={`Open ${plot.title}`}>
          {url ? <img src={url} alt={plot.title} className="size-full object-contain" /> : <Skeleton className="size-full" />}
        </button>
        <button
          type="button"
          onClick={onFavorite}
          aria-pressed={plot.favorite ?? false}
          aria-label={plot.favorite ? "Unfavorite" : "Favorite"}
          title={plot.favorite ? "Unfavorite" : "Favorite"}
          className={cn(
            "absolute top-2 left-2 flex size-7 items-center justify-center rounded-full bg-black/60 transition-opacity",
            plot.favorite ? "text-[#fbbf24]" : "text-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
          )}
        >
          <Star className={cn("size-4", plot.favorite && "fill-current")} />
        </button>
        {plot.interactive && (
          <Badge className="pointer-events-none absolute right-2 bottom-2 bg-black/70 text-white" title="Opens as a rotatable 3D view">
            <RotateCw className="size-3" /> 3D
          </Badge>
        )}
      </div>
      <figcaption className="flex items-start gap-1 p-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{plot.title}</div>
          <div className="text-xs text-ink-muted">
            {p.mode.toUpperCase()} · {viewSummary(p)} · Re [{p.xmin}, {p.xmax}] · Im [{p.ymin}, {p.ymax}] ·{" "}
            {new Date(plot.created).toLocaleString()}
          </div>
          {mine.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {mine.map((c) => (
                <span key={c} className="rounded-item bg-surface-sunken px-1.5 py-px text-[11px] text-ink-muted">
                  {c}
                </span>
              ))}
            </div>
          )}
        </div>
        <Popover>
          <PopoverTrigger render={<IconButton size="sm" label="Collections" icon={<FolderPlus />} />} />
          <PopoverContent className="w-60">
            <PopoverTitle>Collections</PopoverTitle>
            <div className="mt-2 flex max-h-56 flex-col gap-1.5 overflow-y-auto">
              {collections.length === 0 && <p className="text-xs text-ink-muted">No collections yet.</p>}
              {collections.map((c) => (
                <Checkbox
                  key={c}
                  checked={mine.includes(c)}
                  onCheckedChange={(on) => onCollections(on ? [...mine, c] : mine.filter((x) => x !== c))}
                >
                  {c}
                </Checkbox>
              ))}
            </div>
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const n = fresh.trim();
                if (!n) return;
                onCollections([...mine, n]);
                setFresh("");
              }}
            >
              <Input size="sm" value={fresh} maxLength={60} onChange={(e) => setFresh(e.target.value)} placeholder="New collection" />
              <Button size="sm" type="submit" disabled={!fresh.trim()}>
                Add
              </Button>
            </form>
          </PopoverContent>
        </Popover>
        <IconButton size="sm" label="Delete" icon={<Trash2 />} onClick={onDelete} />
      </figcaption>
    </figure>
  );
});

/** True once the element comes within a screen of the viewport; stays true. */
function useNearViewport(ref: RefObject<HTMLElement | null>) {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && setNear(true), { rootMargin: "100% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, near]);
  return near;
}
