export const meta = {
  title: "Paint",
  description: "A minimalist MS Paint: pencil, brush, eraser, line, rectangle and ellipse on a canvas with undo.",
};

import { type PointerEvent, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import {
  Ban,
  Download,
  Minus,
  Paintbrush,
  Pencil,
  Redo2,
  Shapes,
  Square,
  Trash2,
  Undo2,
} from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Kbd } from "@/components/ui/kbd";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { Toolbar, ToolbarButton, ToolbarGroup, ToolbarSeparator } from "@/components/ui/toolbar";
import { cn } from "@/lib/utils";

type ToolId = "pencil" | "brush" | "eraser" | "line" | "rect" | "ellipse";

const TOOLS: { id: ToolId; label: string; key: string; icon: ReactNode }[] = [
  { id: "pencil", label: "Pencil", key: "p", icon: <Pencil /> },
  { id: "brush", label: "Brush", key: "b", icon: <Paintbrush /> },
  { id: "eraser", label: "Eraser", key: "e", icon: <Ban /> },
  { id: "line", label: "Line", key: "l", icon: <Minus /> },
  { id: "rect", label: "Rectangle", key: "r", icon: <Square /> },
  { id: "ellipse", label: "Ellipse", key: "o", icon: <Shapes /> },
];

// Paint colors are canvas data, not UI styling.
const PALETTE = [
  { name: "Ink", value: "oklch(0.22 0 0)" },
  { name: "Graphite", value: "oklch(0.55 0 0)" },
  { name: "Chalk", value: "oklch(0.98 0 0)" },
  { name: "Tomato", value: "oklch(0.64 0.21 29)" },
  { name: "Tangerine", value: "oklch(0.75 0.17 60)" },
  { name: "Lemon", value: "oklch(0.9 0.17 100)" },
  { name: "Leaf", value: "oklch(0.68 0.17 145)" },
  { name: "Teal", value: "oklch(0.68 0.11 195)" },
  { name: "Sky", value: "oklch(0.7 0.14 240)" },
  { name: "Indigo", value: "oklch(0.5 0.2 275)" },
  { name: "Plum", value: "oklch(0.55 0.2 320)" },
  { name: "Rose", value: "oklch(0.78 0.12 350)" },
];

const W = 1200;
const H = 750;
const HISTORY = 40;

export default function Prototype() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const undoRef = useRef<ImageData[]>([]);
  const redoRef = useRef<ImageData[]>([]);
  const drag = useRef<{ start: { x: number; y: number }; last: { x: number; y: number }; base: ImageData } | null>(
    null,
  );

  const [tool, setTool] = useState<ToolId>("brush");
  const [color, setColor] = useState("oklch(0.22 0 0)");
  const [size, setSize] = useState(6);
  const [filled, setFilled] = useState(false);
  const [history, setHistory] = useState({ undo: 0, redo: 0 });
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);

  const ctx = () => canvasRef.current?.getContext("2d", { willReadFrequently: true }) ?? null;
  const syncHistory = () => setHistory({ undo: undoRef.current.length, redo: redoRef.current.length });

  const snapshot = useCallback(() => {
    const c = ctx();
    if (!c) return;
    undoRef.current = [...undoRef.current.slice(-(HISTORY - 1)), c.getImageData(0, 0, W, H)];
    redoRef.current = [];
    syncHistory();
  }, []);

  const step = useCallback((from: typeof undoRef, to: typeof undoRef) => {
    const c = ctx();
    const prev = from.current.pop();
    if (!c || !prev) return;
    to.current.push(c.getImageData(0, 0, W, H));
    c.putImageData(prev, 0, 0);
    syncHistory();
  }, []);
  const undo = useCallback(() => step(undoRef, redoRef), [step]);
  const redo = useCallback(() => step(redoRef, undoRef), [step]);

  const clear = () => {
    snapshot();
    ctx()?.clearRect(0, 0, W, H);
  };

  const save = () => {
    const url = canvasRef.current?.toDataURL("image/png");
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = "untitled.png";
    a.click();
    toast.success("Saved untitled.png", { description: `${W} × ${H} PNG` });
  };

  // A starter sketch so the canvas isn't blank on first open.
  useEffect(() => {
    const c = ctx();
    if (!c) return;
    c.lineCap = "round";
    c.lineJoin = "round";
    c.fillStyle = "oklch(0.9 0.17 100)";
    c.beginPath();
    c.arc(960, 170, 80, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "oklch(0.68 0.17 145)";
    c.fillRect(0, 590, W, 160);
    c.fillStyle = "oklch(0.64 0.21 29)";
    c.fillRect(300, 400, 260, 190);
    c.strokeStyle = "oklch(0.22 0 0)";
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(280, 400);
    c.lineTo(430, 270);
    c.lineTo(580, 400);
    c.closePath();
    c.stroke();
    c.fillStyle = "oklch(0.7 0.14 240)";
    c.fillRect(470, 450, 60, 60);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, [contenteditable]")) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if (!mod && !e.altKey) {
        const t = TOOLS.find((x) => x.key === e.key.toLowerCase());
        if (t) setTool(t.id);
        if (e.key === "[") setSize((s) => Math.max(1, s - 2));
        if (e.key === "]") setSize((s) => Math.min(60, s + 2));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  const toCanvas = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };

  const strokeWidth = tool === "pencil" ? Math.max(1, Math.round(size / 3)) : size;

  const prep = (c: CanvasRenderingContext2D) => {
    c.lineCap = tool === "pencil" ? "square" : "round";
    c.lineJoin = "round";
    c.lineWidth = tool === "eraser" ? size * 2 : strokeWidth;
    c.strokeStyle = color;
    c.fillStyle = color;
    c.globalCompositeOperation = tool === "eraser" ? "destination-out" : "source-over";
  };

  const drawShape = (c: CanvasRenderingContext2D, a: { x: number; y: number }, b: { x: number; y: number }) => {
    c.beginPath();
    if (tool === "line") {
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.stroke();
      return;
    }
    if (tool === "rect") c.rect(a.x, a.y, b.x - a.x, b.y - a.y);
    else c.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2);
    filled ? c.fill() : c.stroke();
  };

  const onDown = (e: PointerEvent<HTMLCanvasElement>) => {
    const c = ctx();
    if (!c || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    snapshot();
    const p = toCanvas(e);
    drag.current = { start: p, last: p, base: c.getImageData(0, 0, W, H) };
    prep(c);
    if (tool === "pencil" || tool === "brush" || tool === "eraser") {
      c.beginPath();
      c.moveTo(p.x, p.y);
      c.lineTo(p.x + 0.01, p.y);
      c.stroke();
    }
  };

  const onMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const p = toCanvas(e);
    setCursor({ x: Math.round(p.x), y: Math.round(p.y) });
    const d = drag.current;
    const c = ctx();
    if (!d || !c) return;
    prep(c);
    if (tool === "pencil" || tool === "brush" || tool === "eraser") {
      c.beginPath();
      c.moveTo(d.last.x, d.last.y);
      c.lineTo(p.x, p.y);
      c.stroke();
    } else {
      c.putImageData(d.base, 0, 0);
      drawShape(c, d.start, p);
    }
    d.last = p;
  };

  const onUp = () => {
    drag.current = null;
    const c = ctx();
    if (c) c.globalCompositeOperation = "source-over";
  };

  const isShape = tool === "rect" || tool === "ellipse";
  const activeTool = TOOLS.find((t) => t.id === tool);

  return (
    <div className="flex min-h-full flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <Toolbar aria-label="Tools">
          <ToolbarGroup className="flex gap-0.5">
            {TOOLS.map((t) => (
              <Tooltip key={t.id} content={t.label} shortcut={t.key}>
                <ToolbarButton
                  aria-label={t.label}
                  aria-pressed={tool === t.id}
                  data-pressed={tool === t.id || undefined}
                  onClick={() => setTool(t.id)}
                >
                  {t.icon}
                </ToolbarButton>
              </Tooltip>
            ))}
          </ToolbarGroup>
          <ToolbarSeparator />
          <ToolbarGroup className="flex gap-0.5">
            <Tooltip content="Undo" shortcut="mod+z">
              <ToolbarButton aria-label="Undo" disabled={!history.undo} onClick={undo}>
                <Undo2 />
              </ToolbarButton>
            </Tooltip>
            <Tooltip content="Redo" shortcut="mod+shift+z">
              <ToolbarButton aria-label="Redo" disabled={!history.redo} onClick={redo}>
                <Redo2 />
              </ToolbarButton>
            </Tooltip>
          </ToolbarGroup>
          <ToolbarSeparator />
          <ToolbarGroup className="flex gap-0.5">
            <Tooltip content="Clear canvas">
              <ToolbarButton aria-label="Clear canvas" onClick={clear}>
                <Trash2 />
              </ToolbarButton>
            </Tooltip>
            <Tooltip content="Save as PNG">
              <ToolbarButton aria-label="Save as PNG" onClick={save}>
                <Download />
              </ToolbarButton>
            </Tooltip>
          </ToolbarGroup>
        </Toolbar>

        <div className="flex items-center gap-3 rounded-control border bg-surface-raised px-3 py-1.5">
          <span className="text-xs text-ink-muted">Size</span>
          <Slider
            className="w-28"
            min={1}
            max={60}
            value={size}
            onValueChange={(v) => setSize(v as number)}
            aria-label="Brush size"
          />
          <span className="w-8 text-right font-mono text-xs text-ink-muted">{size}px</span>
        </div>

        <label
          className={cn(
            "flex items-center gap-2 rounded-control border bg-surface-raised px-3 py-1.5 text-xs text-ink-muted",
            !isShape && "opacity-50",
          )}
        >
          <Switch checked={filled} onCheckedChange={setFilled} disabled={!isShape} />
          Fill shapes
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Color">
        <span
          className="mr-1 size-8 rounded-control border shadow-surface"
          style={{ backgroundColor: color }}
          aria-hidden
        />
        {PALETTE.map((p) => (
          <Tooltip key={p.name} content={p.name}>
            <button
              type="button"
              role="radio"
              aria-checked={color === p.value}
              aria-label={p.name}
              onClick={() => setColor(p.value)}
              className={cn(
                "size-6 rounded-full border transition-[scale] hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                color === p.value && "ring-2 ring-accent ring-offset-2 ring-offset-surface",
              )}
              style={{ backgroundColor: p.value }}
            />
          </Tooltip>
        ))}
      </div>

      <div className="flex flex-1 items-start justify-center rounded-surface bg-surface-sunken p-6">
        <canvas
          ref={canvasRef}
          width={W}
          height={H}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onPointerLeave={() => setCursor(null)}
          className="aspect-[8/5] w-full max-w-5xl touch-none cursor-crosshair rounded-control bg-surface-raised shadow-surface"
        />
      </div>

      <div className="flex items-center gap-3 text-xs text-ink-muted">
        <Badge>{activeTool?.label}</Badge>
        <span className="font-mono">{cursor ? `${cursor.x}, ${cursor.y}px` : "—"}</span>
        <span className="font-mono">
          {W} × {H}
        </span>
        <span className="ml-auto flex items-center gap-1.5">
          <Kbd>[</Kbd>
          <Kbd>]</Kbd> size
        </span>
      </div>
    </div>
  );
}
