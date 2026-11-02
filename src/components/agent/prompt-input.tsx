import { type ComponentProps, type KeyboardEvent, type ReactNode, useLayoutEffect, useRef } from "react";
import { ArrowUp, Square } from "@/components/icons";
import { cn } from "@/lib/utils";

/**
 * The message box. Grows with its text up to `maxRows`, then scrolls. Enter sends and
 * Shift+Enter adds a line, except while an IME is composing (so Enter can confirm a Japanese or
 * Chinese candidate). While `busy`, the send button becomes Stop and Escape stops too.
 */
export function PromptInput({
  value,
  onValueChange,
  onSubmit,
  onStop,
  busy = false,
  disabled = false,
  placeholder = "Ask anything…",
  maxRows = 10,
  header,
  toolbar,
  className,
}: {
  value: string;
  onValueChange: (value: string) => void;
  onSubmit: (value: string) => void;
  onStop?: () => void;
  busy?: boolean;
  disabled?: boolean;
  placeholder?: string;
  maxRows?: number;
  /** Above the text: attachments, a quoted message. */
  header?: ReactNode;
  /** Bottom-left: toggles, an attach button, a model picker. */
  toolbar?: ReactNode;
  className?: string;
}) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const canSend = value.trim().length > 0 && !disabled;

  // Size to content. Layout effect, so the box never paints a frame at the wrong height.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure whenever the text changes
  useLayoutEffect(() => {
    const el = textarea.current;
    if (!el) return;
    const line = Number.parseFloat(getComputedStyle(el).lineHeight) || 20;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, line * maxRows)}px`;
  }, [value, maxRows]);

  const submit = () => {
    if (busy || !canSend) return;
    onSubmit(value.trim());
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    } else if (e.key === "Escape" && busy) {
      onStop?.();
    }
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: clicking the padding focuses the textarea, which keyboard users reach directly
    // biome-ignore lint/a11y/useKeyWithClickEvents: as above
    <div
      data-slot="prompt-input"
      data-disabled={disabled || undefined}
      className={cn(
        "flex cursor-text flex-col gap-2 rounded-surface border bg-surface-raised p-2.5 shadow-surface transition-[border-color,box-shadow] focus-within:border-accent/50 focus-within:ring-4 focus-within:ring-accent/10 data-disabled:opacity-60",
        "glass:material glass:rounded-[1.75rem] glass:border-rim glass:p-3 glass:shadow-popover",
        "minimal:rounded-none minimal:border-x-0 minimal:border-t-0 minimal:bg-transparent minimal:px-0 minimal:shadow-none minimal:focus-within:ring-0",
        className,
      )}
      onClick={(e) => {
        if (e.target === e.currentTarget) textarea.current?.focus();
      }}
    >
      {header}
      <textarea
        ref={textarea}
        rows={1}
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => onValueChange(e.target.value)}
        onKeyDown={onKeyDown}
        className="w-full resize-none bg-transparent px-1.5 text-sm leading-6 text-ink outline-none placeholder:text-ink-muted/70 glass:text-[15px]"
      />
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">{toolbar}</div>
        {busy ? (
          <button type="button" aria-label="Stop" onClick={onStop} className={sendStyles}>
            <Square className="size-3 fill-current" />
          </button>
        ) : (
          <button type="button" aria-label="Send" onClick={submit} disabled={!canSend} className={sendStyles}>
            <ArrowUp />
          </button>
        )}
      </div>
    </div>
  );
}

const sendStyles = cn(
  "flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink transition-[opacity,scale] active:scale-90 disabled:opacity-30 [&_svg]:size-4",
  "glass:size-9 glass:shadow-[inset_0_1px_0_rgb(255_255_255/0.35)]",
  "minimal:rounded-md minimal:bg-ink minimal:text-surface",
);

/** A pill in the composer that turns a capability on or off: Think, Search, Code. */
export function PromptToggle({
  pressed,
  onPressedChange,
  icon,
  children,
  className,
  ...props
}: Omit<ComponentProps<"button">, "onChange"> & {
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
  icon?: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={() => onPressedChange(!pressed)}
      className={cn(
        "flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium text-ink-muted transition-colors hover:text-ink [&_svg]:size-3.5",
        "aria-pressed:border-accent/40 aria-pressed:bg-accent/12 aria-pressed:text-accent",
        "glass:border-rim glass:bg-ink/5",
        "minimal:border-transparent minimal:px-1.5 minimal:aria-pressed:border-transparent minimal:aria-pressed:bg-transparent",
        className,
      )}
      {...props}
    >
      {icon}
      {children}
    </button>
  );
}
