import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface Suggestion {
  title: string;
  description?: string;
  icon?: ReactNode;
  /** What gets sent; defaults to the title. */
  prompt?: string;
}

/** Starter prompts for an empty conversation. */
export function Suggestions({
  items,
  onSelect,
  columns = 2,
  className,
}: {
  items: Suggestion[];
  onSelect: (prompt: string) => void;
  columns?: 1 | 2;
  className?: string;
}) {
  return (
    <div
      data-slot="suggestions"
      className={cn("grid w-full gap-2 text-left", columns === 2 && "sm:grid-cols-2", className)}
    >
      {items.map((s) => (
        <button
          type="button"
          key={s.title}
          onClick={() => onSelect(s.prompt ?? s.title)}
          className={cn(
            "group flex items-start gap-3 rounded-surface border bg-surface-raised px-3.5 py-3 text-left text-sm transition-[background-color,border-color,scale] hover:border-ink-muted/30 hover:bg-surface-sunken active:scale-[0.99] [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-ink-muted",
            "glass:border-rim glass:bg-ink/4 glass:hover:bg-ink/8",
            "minimal:rounded-none minimal:border-0 minimal:border-b minimal:bg-transparent minimal:px-0 minimal:hover:bg-transparent minimal:hover:text-accent",
          )}
        >
          {s.icon}
          <span className="flex flex-col gap-0.5">
            <span className="font-medium text-ink group-hover:text-inherit">{s.title}</span>
            {s.description && <span className="text-xs text-ink-muted">{s.description}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}
