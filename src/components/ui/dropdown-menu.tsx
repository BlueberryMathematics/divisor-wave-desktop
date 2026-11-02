import { Menu } from "@base-ui/react/menu";
import type { ComponentProps, ReactNode } from "react";
import { Check, ChevronRight } from "@/components/icons";
import { cn } from "@/lib/utils";
import { formatKeys } from "./kbd";
import { popupItemStyles, popupStyles } from "./styles";

/** A menu opened from a button. The item components below are shared with ContextMenu. */
export const DropdownMenu = Menu.Root;
export const DropdownMenuTrigger = Menu.Trigger;

type PositionProps = Pick<ComponentProps<typeof Menu.Positioner>, "side" | "align" | "sideOffset">;

export function DropdownMenuContent({
  className,
  side,
  align = "start",
  sideOffset = 4,
  ...props
}: ComponentProps<typeof Menu.Popup> & PositionProps) {
  return (
    <Menu.Portal>
      <Menu.Positioner className="z-popover outline-none" side={side} align={align} sideOffset={sideOffset}>
        <Menu.Popup data-slot="menu" className={cn(popupStyles, "min-w-48", className)} {...props} />
      </Menu.Positioner>
    </Menu.Portal>
  );
}

function Shortcut({ keys }: { keys: string }) {
  return (
    <span className="ml-auto pl-6 text-xs tracking-wide text-current opacity-60">
      {formatKeys(keys).join("")}
    </span>
  );
}

type MenuItemProps = ComponentProps<typeof Menu.Item> & {
  icon?: ReactNode;
  shortcut?: string;
  tone?: "default" | "danger";
};

export function MenuItem({ className, icon, shortcut, tone = "default", children, ...props }: MenuItemProps) {
  return (
    <Menu.Item
      data-slot="menu-item"
      className={cn(
        popupItemStyles,
        "[&_svg]:size-4 [&_svg]:shrink-0",
        tone === "danger" && "text-bad data-highlighted:bg-bad data-highlighted:text-white",
        className,
      )}
      {...props}
    >
      {icon}
      {children}
      {shortcut && <Shortcut keys={shortcut} />}
    </Menu.Item>
  );
}

export function MenuCheckboxItem({
  className,
  children,
  ...props
}: ComponentProps<typeof Menu.CheckboxItem>) {
  return (
    <Menu.CheckboxItem className={cn(popupItemStyles, "pl-8 relative", className)} {...props}>
      <Menu.CheckboxItemIndicator className="absolute left-2 flex">
        <Check className="size-4" />
      </Menu.CheckboxItemIndicator>
      {children}
    </Menu.CheckboxItem>
  );
}

export const MenuRadioGroup = Menu.RadioGroup;

export function MenuRadioItem({ className, children, ...props }: ComponentProps<typeof Menu.RadioItem>) {
  return (
    <Menu.RadioItem className={cn(popupItemStyles, "pl-8 relative", className)} {...props}>
      <Menu.RadioItemIndicator className="absolute left-3 flex">
        <span className="size-1.5 rounded-full bg-current" />
      </Menu.RadioItemIndicator>
      {children}
    </Menu.RadioItem>
  );
}

export const MenuGroup = Menu.Group;

export function MenuLabel({ className, ...props }: ComponentProps<typeof Menu.GroupLabel>) {
  return (
    <Menu.GroupLabel
      className={cn("px-2 pt-2 pb-1 text-xs font-medium text-ink-muted select-none", className)}
      {...props}
    />
  );
}

export function MenuSeparator({ className, ...props }: ComponentProps<typeof Menu.Separator>) {
  return <Menu.Separator className={cn("-mx-1 my-1 h-px bg-line", className)} {...props} />;
}

/** A nested menu: `<MenuSub><MenuSubTrigger>More</MenuSubTrigger><MenuSubContent>…</MenuSubContent></MenuSub>`. */
export const MenuSub = Menu.SubmenuRoot;

export function MenuSubTrigger({
  className,
  children,
  ...props
}: ComponentProps<typeof Menu.SubmenuTrigger>) {
  return (
    <Menu.SubmenuTrigger
      className={cn(
        popupItemStyles,
        "data-popup-open:not-data-highlighted:bg-surface-sunken [&_svg]:size-4",
        className,
      )}
      {...props}
    >
      {children}
      <ChevronRight className="ml-auto opacity-60" />
    </Menu.SubmenuTrigger>
  );
}

export function MenuSubContent({ className, ...props }: ComponentProps<typeof Menu.Popup>) {
  return (
    <Menu.Portal>
      <Menu.Positioner className="z-popover outline-none" sideOffset={2} alignOffset={-4}>
        <Menu.Popup className={cn(popupStyles, "min-w-44", className)} {...props} />
      </Menu.Positioner>
    </Menu.Portal>
  );
}
