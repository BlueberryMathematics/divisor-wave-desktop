import { useEffect, useState } from "react";
import { CopyButton } from "@/components/ui/copy-button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

export function TexView({ load, className }: { load: () => Promise<string>; className?: string }) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setText(null);
    setError(null);
    load().then(
      (t) => alive && setText(t),
      (e) => alive && setError(String(e)),
    );
    return () => {
      alive = false;
    };
  }, [load]);

  if (error) return <p className="p-4 text-sm text-bad">Couldn't load the TeX: {error}</p>;
  if (text === null)
    return (
      <div className="flex justify-center p-8">
        <Spinner />
      </div>
    );
  const lines = text.split("\n");
  return (
    <div className={cn("relative min-h-0 overflow-auto bg-surface-sunken", className)}>
      <CopyButton text={text} className="sticky top-2 float-right mr-2" />
      <pre className="p-3 font-mono text-xs leading-relaxed text-ink">
        {lines.map((line, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: line numbers are the identity here
          <div key={i} className="flex">
            <span className="w-10 shrink-0 pr-3 text-right text-ink-muted/60 select-none">{i + 1}</span>
            <span className="whitespace-pre-wrap break-all">{line || " "}</span>
          </div>
        ))}
      </pre>
    </div>
  );
}
