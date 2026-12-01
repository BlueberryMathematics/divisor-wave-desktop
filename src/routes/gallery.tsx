import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Page } from "@/components/app-shell";
import { ImageIcon, RotateCw, Trash2 } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/backend";
import { type Plot, useApi, usePlotImage, viewSummary } from "@/lib/divisor";
import { usePlot } from "@/stores/plot";

export const Route = createFileRoute("/gallery")({ component: Gallery });

function Gallery() {
  const { data: plots, reload } = useApi<Plot[]>("/api/plots");
  const load = usePlot((s) => s.load);
  const current = usePlot((s) => s.current);
  const setCurrent = usePlot((s) => s.setCurrent);
  const navigate = useNavigate();

  const open = (plot: Plot) => {
    load(plot.params, plot.id, plot.title);
    void navigate({ to: "/" });
  };

  const remove = async (plot: Plot) => {
    try {
      await api(`/api/plots/${plot.id}`, { method: "DELETE" });
      if (current === plot.id) setCurrent(null);
      reload();
    } catch (e) {
      toast.error("Couldn't delete the plot", { description: String(e) });
    }
  };

  return (
    <Page title="Gallery" description="Every render, newest first. Open one to pick up its settings; 3D ones reopen rotatable.">
      {plots && plots.length === 0 && (
        <EmptyState
          icon={<ImageIcon />}
          title="No plots yet"
          description="Renders from the Plot page land here."
        />
      )}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-4">
        {plots?.map((plot) => (
          <PlotCard key={plot.id} plot={plot} onOpen={() => open(plot)} onDelete={() => remove(plot)} />
        ))}
      </div>
    </Page>
  );
}

function PlotCard({ plot, onOpen, onDelete }: { plot: Plot; onOpen: () => void; onDelete: () => void }) {
  const url = usePlotImage(plot.id);
  const p = plot.params;
  return (
    <figure className="group flex flex-col overflow-hidden rounded-surface border bg-surface-raised">
      <button
        type="button"
        onClick={onOpen}
        className="relative aspect-[4/3] bg-black"
        aria-label={`Open ${plot.title}`}
      >
        {plot.interactive && (
          <Badge className="absolute right-2 bottom-2 bg-black/70 text-white" title="Opens as a rotatable 3D view">
            <RotateCw className="size-3" /> 3D
          </Badge>
        )}
        {url ? (
          <img src={url} alt={plot.title} className="size-full object-contain" />
        ) : (
          <Skeleton className="size-full" />
        )}
      </button>
      <figcaption className="flex items-start gap-2 p-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{plot.title}</div>
          <div className="text-xs text-ink-muted">
            {p.mode.toUpperCase()} · {viewSummary(p)} · Re [{p.xmin}, {p.xmax}] · Im [{p.ymin}, {p.ymax}] ·{" "}
            {new Date(plot.created).toLocaleString()}
          </div>
        </div>
        <IconButton size="sm" label="Delete" icon={<Trash2 />} onClick={onDelete} />
      </figcaption>
    </figure>
  );
}
