import { type ReactNode, useState } from "react";
import { ChevronDown, WrapText } from "@/components/icons";
import { CopyButton } from "@/components/ui/copy-button";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/utils";

/**
 * A code sample with a header (language or filename), copy, a soft-wrap toggle and line numbers.
 * Long blocks start folded to `collapseAfter` lines. No highlighter is bundled: pass already
 * highlighted markup as `children` (Shiki, Prism...) and `code` is still what gets copied.
 */
export function CodeBlock({
  code,
  language,
  filename,
  lineNumbers = false,
  collapseAfter = 18,
  children,
  className,
}: {
  code: string;
  language?: string;
  filename?: string;
  lineNumbers?: boolean;
  collapseAfter?: number;
  children?: ReactNode;
  className?: string;
}) {
  const lines = code.replace(/\n$/, "").split("\n");
  const long = lines.length > collapseAfter + 4;
  const [expanded, setExpanded] = useState(!long);
  const [wrap, setWrap] = useState(false);

  return (
    <figure
      data-slot="code-block"
      className={cn(
        "group/code overflow-hidden rounded-surface border bg-surface-sunken text-[13px]",
        "glass:border-rim glass:bg-black/[0.04] dark:glass:bg-black/25",
        "minimal:rounded-md",
        className,
      )}
    >
      <figcaption className="flex h-9 items-center gap-2 border-b pr-1.5 pl-3.5 text-xs text-ink-muted minimal:border-b-0">
        <span className="flex-1 truncate font-mono">{filename ?? language ?? "text"}</span>
        <IconButton
          label={wrap ? "Don't wrap lines" : "Wrap lines"}
          size="sm"
          icon={<WrapText />}
          aria-pressed={wrap}
          className="aria-pressed:text-accent"
          onClick={() => setWrap((w) => !w)}
        />
        <CopyButton text={code} label="Copy code" />
      </figcaption>
      <div
        className={cn("relative", !expanded && "overflow-hidden")}
        style={expanded ? undefined : { maxHeight: `${collapseAfter * 1.6 + 1.5}em` }}
      >
        <pre
          className={cn(
            "overflow-x-auto p-3.5 font-mono leading-[1.6] text-ink",
            wrap ? "whitespace-pre-wrap break-words" : "whitespace-pre",
          )}
        >
          {children ??
            (lineNumbers ? (
              <code className="grid grid-cols-[auto_1fr] gap-x-4">
                {lines.map((line, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: lines are positional
                  <span key={i} className="contents">
                    <span className="text-right text-ink-muted/60 select-none tabular-nums">{i + 1}</span>
                    <span>{line || " "}</span>
                  </span>
                ))}
              </code>
            ) : (
              <code>{code}</code>
            ))}
        </pre>
        {!expanded && (
          <div className="absolute inset-x-0 bottom-0 flex h-16 items-end justify-center bg-linear-to-t from-surface-sunken to-transparent pb-2 glass:from-surface">
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="flex items-center gap-1 rounded-full border bg-surface-raised px-3 py-1 text-xs font-medium text-ink-muted shadow-control hover:text-ink glass:border-rim [&_svg]:size-3.5"
            >
              <ChevronDown /> Show all {lines.length} lines
            </button>
          </div>
        )}
      </div>
    </figure>
  );
}
