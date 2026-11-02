import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button, type ButtonProps } from "./button";
import { Tooltip } from "./tooltip";

type IconButtonProps = Omit<ButtonProps, "size" | "children" | "aria-label"> & {
  /** Required: names the action for screen readers and shows as the tooltip. */
  label: string;
  icon: ReactNode;
  size?: "sm" | "md";
  /** Shortcut shown in the tooltip, e.g. "mod+s". */
  shortcut?: string;
};

export function IconButton({
  label,
  icon,
  size = "md",
  variant = "ghost",
  shortcut,
  className,
  ...props
}: IconButtonProps) {
  return (
    <Tooltip content={label} shortcut={shortcut}>
      <Button
        data-slot="icon-button"
        variant={variant}
        size="icon"
        aria-label={label}
        className={cn(
          "glass:rounded-full",
          variant === "ghost" && "minimal:text-ink-muted minimal:hover:text-ink",
          variant === "secondary" &&
            "glass:shadow-[inset_0_1px_0_rgb(255_255_255/0.4),0_2px_8px_-2px_rgb(0_0_0/0.15)]",
          size === "sm" && "size-7 [&_svg]:size-3.5",
          className,
        )}
        {...props}
      >
        {icon}
      </Button>
    </Tooltip>
  );
}
