import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  [
    "inline-flex items-center justify-center gap-2 rounded-control text-sm font-medium whitespace-nowrap transition-[background-color,color,box-shadow,scale,opacity] active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
    // Minimal: no press bounce, lighter weight.
    "minimal:font-normal minimal:active:scale-100 minimal:active:opacity-70",
  ],
  {
    variants: {
      variant: {
        primary: [
          "bg-accent text-accent-ink hover:bg-accent/90",
          // Classic: a pressed-metal edge, light on top, dark underneath.
          "classic:bg-linear-to-b classic:from-white/12 classic:to-transparent classic:shadow-[inset_0_1px_0_rgb(255_255_255/0.18),0_1px_2px_rgb(0_0_0/0.18),0_0_0_1px_color-mix(in_oklch,var(--accent)_80%,black)]",
          // Glass: a lit capsule with a soft glow under it.
          "glass:shadow-[inset_0_1px_0_rgb(255_255_255/0.35),0_6px_16px_-6px_color-mix(in_oklch,var(--accent)_70%,transparent)]",
        ],
        secondary: [
          "border bg-surface-raised shadow-control hover:bg-surface-sunken",
          "glass:border-rim glass:bg-white/45 glass:hover:bg-white/60 dark:glass:bg-white/10 dark:glass:hover:bg-white/16",
          // Minimal: text on a hairline, nothing raised.
          "minimal:bg-transparent minimal:hover:bg-surface-sunken",
        ],
        ghost:
          "hover:bg-surface-sunken glass:hover:bg-ink/8 minimal:hover:bg-transparent minimal:hover:text-accent",
        danger: "bg-bad text-white hover:bg-bad/90",
      },
      size: {
        sm: "h-8 px-3 minimal:h-7 minimal:px-2.5",
        md: "h-9 px-4 glass:px-5 minimal:h-8 minimal:px-3",
        icon: "size-9 minimal:size-8",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export type ButtonProps = ComponentProps<"button"> & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
