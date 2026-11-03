import katex from "katex";
import "katex/dist/katex.min.css";
import { useMemo } from "react";
import { cn } from "@/lib/utils";

/** LaTeX rendered with KaTeX. Bad input shows in red instead of throwing. */
export function Tex({
  children,
  block,
  className,
}: {
  children: string;
  block?: boolean;
  className?: string;
}) {
  const html = useMemo(
    () => katex.renderToString(children, { displayMode: block, throwOnError: false, strict: "ignore" }),
    [children, block],
  );
  return (
    <span
      className={cn(block && "block overflow-x-auto py-1", className)}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: KaTeX output, escaped by KaTeX
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
