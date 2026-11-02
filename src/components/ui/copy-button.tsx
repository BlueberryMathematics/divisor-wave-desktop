import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy } from "@/components/icons";
import { IconButton } from "./icon-button";

/** Copies text and reports `copied` for a moment afterwards, for a check-mark confirmation. */
export function useCopy(resetMs = 2000) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = useCallback(
    async (text: string) => {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), resetMs);
    },
    [resetMs],
  );
  return { copied, copy };
}

export function CopyButton({
  text,
  label = "Copy",
  size = "sm",
  className,
}: {
  /** The text, or a function that builds it on click (cheap for long content). */
  text: string | (() => string);
  label?: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const { copied, copy } = useCopy();
  return (
    <IconButton
      label={copied ? "Copied" : label}
      size={size}
      className={className}
      icon={copied ? <Check className="text-good" /> : <Copy />}
      onClick={() => void copy(typeof text === "function" ? text() : text)}
    />
  );
}
