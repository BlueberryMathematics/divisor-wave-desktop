import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Check, Download, Play } from "@/components/icons";
import { Tex } from "@/components/tex";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { plotTypeInfo } from "@/lib/divisor";
import {
  type FormulaChoice,
  myFormulas,
  plotPatch,
  useChatImage,
  type ChatWidget as Widget,
} from "@/lib/formula-chat";
import { cn } from "@/lib/utils";
import { renderOnOpen, usePlot } from "@/stores/plot";

/** A formula tool's answer in the chat: choice cards to pick from, or one large plot. */
export function ChatWidget({ widget }: { widget: Widget }) {
  const one = widget.kind === "plot";
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs text-ink-muted">
        {one ? "Plot" : "Pick one"} · {plotTypeInfo(widget.plot_type).label}
      </span>
      <div
        className={cn("grid gap-2", one ? "grid-cols-1" : "grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]")}
      >
        {widget.items.map((item, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a widget's items never change
          <Choice key={i} item={item} widget={widget} large={one} />
        ))}
      </div>
    </div>
  );
}

function Choice({ item, widget, large }: { item: FormulaChoice; widget: Widget; large: boolean }) {
  const image = useChatImage(item.image);
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const name = item.name || "Formula";

  const plotIt = () => {
    const { params, set, pick } = usePlot.getState();
    set({
      ...plotPatch(params, widget.plot_type, widget.region),
      ...(item.scale === "soft" && { scale: "soft" }),
    });
    pick({ source: "custom", custom: item.latex });
    renderOnOpen.pending = true;
    void navigate({ to: "/" });
  };
  const save = async () => {
    setSaving(true);
    try {
      await myFormulas.add({ name, latex: item.latex, plot_type: widget.plot_type, region: widget.region });
      setSaved(true);
      toast.success(`Saved "${name}"`, { description: "It's in the Library tab for this plot type." });
    } catch (e) {
      toast.error("Couldn't save it", { description: String(e) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className={cn(
        "flex flex-col gap-2 overflow-hidden rounded-area border bg-surface-raised p-2",
        !item.ok && "border-bad/40",
      )}
    >
      {item.ok ? (
        <div
          className={cn("overflow-hidden rounded-md bg-black", large ? "aspect-[16/10]" : "aspect-square")}
        >
          {image ? (
            <img src={image} alt={name} className="size-full object-contain" />
          ) : (
            <div className="flex size-full items-center justify-center">
              <Spinner size="sm" />
            </div>
          )}
        </div>
      ) : (
        <p className="text-xs text-bad">{item.error}</p>
      )}
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-medium">{name}</span>
        {item.idea && <span className="text-xs text-ink-muted">{item.idea}</span>}
      </div>
      <div className="overflow-x-auto text-ink">
        <Tex className="text-[11px]">{item.latex}</Tex>
      </div>
      {item.ok && (
        <div className="mt-auto flex flex-wrap gap-1.5 [&>*]:min-w-0 [&>*]:flex-1">
          <Button size="sm" onClick={plotIt}>
            <Play /> Plot it
          </Button>
          <Button size="sm" variant="secondary" onClick={save} disabled={saving || saved}>
            {saving ? <Spinner size="sm" /> : saved ? <Check /> : <Download />} {saved ? "Saved" : "Save"}
          </Button>
        </div>
      )}
    </div>
  );
}
