import { PreviewCard } from "@base-ui/react/preview-card";
import type { ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { popupStyles } from "@/components/ui/styles";
import { cn } from "@/lib/utils";

export interface Source {
  title: string;
  url: string;
  snippet?: string;
}

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** A letter mark tinted by the site's name, so the same site always gets the same color. */
function SiteMark({ url }: { url: string }) {
  const h = host(url);
  let hue = 0;
  for (const c of h) hue = (hue * 31 + c.charCodeAt(0)) % 360;
  return (
    <span
      aria-hidden
      className="flex size-4 shrink-0 items-center justify-center rounded-[4px] text-[9px] font-bold text-white uppercase glass:rounded-full"
      style={{ background: `oklch(0.6 0.13 ${hue})` }}
    >
      {h[0]}
    </span>
  );
}

const chip =
  "inline-flex h-7 max-w-52 items-center gap-1.5 rounded-full border bg-surface-raised pr-2.5 pl-1.5 text-xs text-ink-muted transition-colors hover:text-ink glass:border-rim glass:bg-ink/5 minimal:rounded-md minimal:border-transparent minimal:bg-surface-sunken";

/** The pages an answer drew on. Shows the first `max`; the rest sit behind a "+N" chip. */
export function Sources({
  sources,
  max = 4,
  className,
}: {
  sources: Source[];
  max?: number;
  className?: string;
}) {
  const shown = sources.slice(0, max);
  const rest = sources.slice(max);
  return (
    <div data-slot="sources" className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {shown.map((s) => (
        <a key={s.url} href={s.url} target="_blank" rel="noreferrer" title={s.title} className={chip}>
          <SiteMark url={s.url} />
          <span className="truncate">{host(s.url)}</span>
        </a>
      ))}
      {rest.length > 0 && (
        <Popover>
          <PopoverTrigger className={cn(chip, "pl-2.5")}>+{rest.length}</PopoverTrigger>
          <PopoverContent align="start" className="flex w-72 flex-col p-1">
            {rest.map((s) => (
              <a
                key={s.url}
                href={s.url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded-item px-2 py-1.5 hover:bg-surface-sunken"
              >
                <SiteMark url={s.url} />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm text-ink">{s.title}</span>
                  <span className="truncate text-xs text-ink-muted">{host(s.url)}</span>
                </span>
              </a>
            ))}
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}

/** An inline [n] marker in the answer; hovering it previews the source. */
export function Citation({
  index,
  source,
  children,
}: {
  index: number;
  source: Source;
  children?: ReactNode;
}) {
  return (
    <PreviewCard.Root>
      <PreviewCard.Trigger
        href={source.url}
        target="_blank"
        rel="noreferrer"
        className="mx-0.5 inline-flex h-4 min-w-4 -translate-y-px items-center justify-center rounded-full bg-accent/12 px-1 align-middle text-[10px] font-semibold text-accent no-underline hover:bg-accent hover:text-accent-ink minimal:rounded-sm minimal:bg-transparent minimal:underline"
      >
        {children ?? index}
      </PreviewCard.Trigger>
      <PreviewCard.Portal>
        <PreviewCard.Positioner sideOffset={6} className="z-popover">
          <PreviewCard.Popup className={cn(popupStyles, "flex w-72 flex-col gap-1.5 p-3")}>
            <span className="flex items-center gap-1.5 text-xs text-ink-muted">
              <SiteMark url={source.url} />
              {host(source.url)}
            </span>
            <span className="text-sm font-medium">{source.title}</span>
            {source.snippet && <span className="line-clamp-3 text-xs text-ink-muted">{source.snippet}</span>}
          </PreviewCard.Popup>
        </PreviewCard.Positioner>
      </PreviewCard.Portal>
    </PreviewCard.Root>
  );
}
