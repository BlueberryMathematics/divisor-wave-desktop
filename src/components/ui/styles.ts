import { cva } from "class-variance-authority";

/** Shared look for text-like controls: Input, Textarea, Select trigger. */
export const fieldStyles = cva(
  [
    "w-full rounded-field border bg-surface text-sm text-ink transition-[border-color,box-shadow,background-color] placeholder:text-ink-muted/70 focus-visible:outline-2 focus-visible:outline-offset-0 disabled:cursor-not-allowed disabled:opacity-50 data-disabled:cursor-not-allowed data-disabled:opacity-50 data-invalid:border-bad data-invalid:focus-visible:outline-bad",
    "classic:shadow-[inset_0_1px_2px_rgb(0_0_0/0.05)]",
    // Glass: a recessed translucent capsule; focus glows instead of drawing a hard ring.
    "glass:border-rim glass:bg-ink/5 glass:focus-visible:outline-0 glass:focus-visible:ring-4 glass:focus-visible:ring-accent/25 glass:focus-visible:border-accent/60 dark:glass:bg-black/20",
    // Minimal: just the baseline.
    "minimal:rounded-none minimal:border-0 minimal:border-b minimal:bg-transparent minimal:focus-visible:outline-0 minimal:focus-visible:border-accent",
  ],
  {
    variants: {
      size: {
        sm: "h-8 px-2.5 text-xs",
        md: "h-9 px-3",
        lg: "h-10 px-3.5 glass:h-11 glass:text-base",
      },
    },
    defaultVariants: { size: "md" },
  },
);

/** Floating surfaces: select lists, menus, popovers. */
export const popupStyles =
  "pop z-popover rounded-popup border material p-1 text-sm text-ink shadow-popover outline-none glass:border-rim glass:p-1.5";

/** A row inside a popup list. */
export const popupItemStyles =
  "flex cursor-default items-center gap-2 rounded-item px-2 py-1.5 outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-ink data-disabled:opacity-50 glass:px-2.5 minimal:data-highlighted:bg-surface-sunken minimal:data-highlighted:text-ink";

/** Dimmed layer behind modal dialogs. */
export const backdropStyles =
  "scrim fixed inset-0 z-popover transition-opacity duration-200 data-starting-style:opacity-0 data-ending-style:opacity-0";

/** Centered modal surface. */
export const modalStyles =
  "pop fixed top-1/2 left-1/2 z-popover flex max-h-[calc(100vh-4rem)] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-modal border material text-ink shadow-popover outline-none glass:border-rim";
