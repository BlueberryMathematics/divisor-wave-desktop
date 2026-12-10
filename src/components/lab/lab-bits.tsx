import { Fragment, type ReactNode } from "react";
import { Tex } from "@/components/tex";
import { Badge } from "@/components/ui/badge";
import { splitTex, toneOf } from "@/lib/lab";
import { cn } from "@/lib/utils";

/** A status word as a badge: supported is green, refuted red, running amber. */
export function StatusBadge({
  status,
  className,
}: {
  status: string | null | undefined;
  className?: string;
}) {
  if (!status) return null;
  return (
    <Badge tone={toneOf(status)} className={className}>
      {status}
    </Badge>
  );
}

const INLINE = /\*\*([^*\n]+)\*\*|`([^`\n]+)`|(?<![\w*])\*(?=\S)([^*\n]*?\S)\*(?![\w*])/g;

/** The bits of markdown chat models write: **bold**, *italic*, `code`, and "- " bullets. */
export function inlineMarkdown(text: string): ReactNode[] {
  const src = text.replace(/^([ \t]*)[-*] (?=\S)/gm, "$1• ");
  const out: ReactNode[] = [];
  let last = 0;
  for (let m = INLINE.exec(src); m; m = INLINE.exec(src)) {
    if (m.index > last) out.push(src.slice(last, m.index));
    const k = out.length;
    if (m[1] !== undefined) out.push(<strong key={k}>{m[1]}</strong>);
    else if (m[2] !== undefined)
      out.push(
        <code key={k} className="rounded bg-surface-sunken px-1 font-mono text-[0.9em]">
          {m[2]}
        </code>,
      );
    else out.push(<em key={k}>{m[3]}</em>);
    last = m.index + m[0].length;
  }
  if (last < src.length) out.push(src.slice(last));
  return out;
}

/** Prose with `$...$` and `$$...$$` rendered by KaTeX; paragraphs split on blank lines. */
export function TexText({ children, className }: { children: string; className?: string }) {
  const paragraphs = children.split(/\n{2,}/);
  return (
    <div className={cn("flex flex-col gap-2 whitespace-pre-wrap", className)}>
      {paragraphs.map((para, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: paragraphs only grow at the end while streaming
        <p key={i}>
          {splitTex(para).map((part, j) =>
            part.kind === "text" ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: derived from the text, stable per render
              <Fragment key={j}>{inlineMarkdown(part.text)}</Fragment>
            ) : (
              // biome-ignore lint/suspicious/noArrayIndexKey: as above
              <Tex key={j} block={part.block}>
                {part.text}
              </Tex>
            ),
          )}
        </p>
      ))}
    </div>
  );
}

/** Pretty-prints whatever JSON the backend put in a results/params column. */
export function JsonBlock({ value, className }: { value: unknown; className?: string }) {
  if (value === null || value === undefined || value === "") return null;
  let text: string;
  if (typeof value === "string") {
    try {
      text = JSON.stringify(JSON.parse(value), null, 2);
    } catch {
      text = value;
    }
  } else text = JSON.stringify(value, null, 2);
  return (
    <pre
      className={cn(
        "max-h-56 overflow-auto rounded-item bg-surface-sunken p-2.5 font-mono text-xs leading-relaxed whitespace-pre-wrap text-ink",
        className,
      )}
    >
      {text}
    </pre>
  );
}
