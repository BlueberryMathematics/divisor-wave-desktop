import { Avatar as BaseAvatar } from "@base-ui/react/avatar";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const SIZES = { sm: "size-6 text-[10px]", md: "size-8 text-xs", lg: "size-10 text-sm" } as const;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

/**
 * A person or an agent. Falls back to initials (or `icon`) until the image loads, or if it fails.
 * `tone="accent"` gives agents a filled mark that follows the color theme.
 */
export function Avatar({
  name,
  src,
  icon,
  size = "md",
  tone = "neutral",
  className,
}: {
  name: string;
  src?: string;
  icon?: ReactNode;
  size?: keyof typeof SIZES;
  tone?: "neutral" | "accent";
  className?: string;
}) {
  return (
    <BaseAvatar.Root
      data-slot="avatar"
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-medium select-none [&_svg]:size-[55%]",
        tone === "accent"
          ? "bg-accent text-accent-ink glass:shadow-[inset_0_1px_0_rgb(255_255_255/0.35)]"
          : "bg-surface-sunken text-ink-muted ring-1 ring-line ring-inset",
        "minimal:rounded-md",
        SIZES[size],
        className,
      )}
    >
      {src && <BaseAvatar.Image src={src} alt={name} className="size-full object-cover" />}
      <BaseAvatar.Fallback aria-label={name}>{icon ?? initials(name)}</BaseAvatar.Fallback>
    </BaseAvatar.Root>
  );
}
