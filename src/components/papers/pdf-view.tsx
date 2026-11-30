import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { useEffect, useRef, useState } from "react";
import { Minus, Plus } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

// pdf.js draws onto canvases, so it needs no frame-src in the CSP and looks the same in every webview.
async function openPdf(data: ArrayBuffer): Promise<PDFDocumentLoadingTask> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  return pdfjs.getDocument({ data });
}

export function PdfView({ load, className }: { load: () => Promise<ArrayBuffer>; className?: string }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    let task: PDFDocumentLoadingTask | null = null;
    setDoc(null);
    setError(null);
    load()
      .then(openPdf)
      .then((t) => {
        task = t;
        if (!alive) void t.destroy();
        return t.promise;
      })
      .then((d) => alive && setDoc(d))
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
      void task?.destroy();
    };
  }, [load]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div className={cn("relative flex min-h-0 flex-col", className)}>
      <div className="flex items-center gap-1 border-b px-2 py-1 text-xs text-ink-muted">
        <span>{doc ? `${doc.numPages} page${doc.numPages === 1 ? "" : "s"}` : ""}</span>
        <span className="ml-auto tabular-nums">{Math.round(zoom * 100)}%</span>
        <Button
          size="sm"
          variant="ghost"
          aria-label="Zoom out"
          onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
        >
          <Minus />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label="Zoom in"
          onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
        >
          <Plus />
        </Button>
      </div>
      <div ref={box} className="min-h-0 flex-1 overflow-auto bg-surface-sunken p-3">
        {error ? (
          <p className="p-4 text-sm text-bad">Couldn't open the PDF: {error}</p>
        ) : !doc ? (
          <div className="flex justify-center p-8">
            <Spinner />
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            {Array.from({ length: doc.numPages }, (_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: page numbers are the identity
              <PdfPage key={i} doc={doc} n={i + 1} width={Math.max(200, (width - 24) * zoom)} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** One page, drawn when it scrolls near the viewport. */
function PdfPage({ doc, n, width }: { doc: PDFDocumentProxy; n: number; width: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [seen, setSeen] = useState(n <= 2);
  const [aspect, setAspect] = useState(1.294);

  useEffect(() => {
    const el = canvas.current;
    if (!el || seen) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setSeen(true), {
      rootMargin: "800px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);

  useEffect(() => {
    const el = canvas.current;
    if (!seen || !el || width <= 0) return;
    let task: { cancel: () => void; promise: Promise<void> } | null = null;
    let alive = true;
    doc.getPage(n).then((page) => {
      if (!alive) return;
      const base = page.getViewport({ scale: 1 });
      setAspect(base.height / base.width);
      const dpr = window.devicePixelRatio || 1;
      const vp = page.getViewport({ scale: (width / base.width) * dpr });
      el.width = Math.floor(vp.width);
      el.height = Math.floor(vp.height);
      task = page.render({ canvas: el, viewport: vp });
      task.promise.catch(() => {});
    });
    return () => {
      alive = false;
      task?.cancel();
    };
  }, [doc, n, seen, width]);

  return (
    <canvas
      ref={canvas}
      aria-label={`Page ${n}`}
      className="bg-white shadow-control"
      style={{ width, height: width * aspect }}
    />
  );
}
