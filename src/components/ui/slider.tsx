import { Slider as BaseSlider } from "@base-ui/react/slider";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

type SliderProps = ComponentProps<typeof BaseSlider.Root> & {
  /** Accessible names per thumb, e.g. ["Minimum", "Maximum"] for a range. */
  thumbLabels?: string[];
  /** A CSS background for the track (a hue rainbow, a gradient); replaces the filled indicator. */
  track?: string;
};

/** Single value or a range: pass an array as value/defaultValue to get one thumb per entry. */
export function Slider({ className, thumbLabels, track, ...props }: SliderProps) {
  const initial = props.value ?? props.defaultValue;
  const thumbs = Array.isArray(initial) ? initial.length : 1;
  return (
    <BaseSlider.Root
      data-slot="slider"
      className={cn("w-full data-disabled:opacity-50", className)}
      {...props}
    >
      <BaseSlider.Control className="flex h-5 w-full touch-none items-center select-none">
        <BaseSlider.Track
          className={cn(
            "relative h-1.5 w-full rounded-full bg-ink/15 glass:h-1 minimal:h-px",
            track && "h-2.5 shadow-[inset_0_0_0_1px_rgb(0_0_0/0.08)] glass:h-2.5 minimal:h-2",
          )}
          style={track ? { background: track } : undefined}
        >
          {!track && <BaseSlider.Indicator className="rounded-full bg-accent" />}
          {Array.from({ length: thumbs }, (_, i) => (
            <BaseSlider.Thumb
              // biome-ignore lint/suspicious/noArrayIndexKey: thumbs are positional
              key={i}
              index={thumbs > 1 ? i : undefined}
              aria-label={thumbLabels?.[i]}
              className="size-4 rounded-full border-2 border-accent bg-surface-raised shadow-sm transition-[scale] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent data-dragging:scale-110 glass:size-5 glass:border-0 glass:bg-white glass:shadow-[0_1px_5px_rgb(0_0_0/0.3)] minimal:size-3 minimal:border-0 minimal:bg-ink minimal:shadow-none"
            />
          ))}
        </BaseSlider.Track>
      </BaseSlider.Control>
    </BaseSlider.Root>
  );
}
