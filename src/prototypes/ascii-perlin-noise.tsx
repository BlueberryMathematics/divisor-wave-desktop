export const meta = {
  title: "ASCII Perlin Noise",
  description: "A live field of Perlin noise drawn in text: tune octaves, scale and speed, drag to pan, pick a palette.",
};

import { type PointerEvent, useEffect, useRef, useState } from "react";
import { Play, RotateCcw, Sparkles, Square } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";
import { Field, FieldLabel } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

type Charset = "classic" | "blocks" | "dots" | "binary";
type Size = "s" | "m" | "l";
type Palette = "mono" | "contours" | "terrain";
type Tone = "deep" | "low" | "mid" | "high" | "peak";
type Run = { tone: Tone; text: string };

const CHARSETS: Record<Charset, string> = {
  classic: " .:-=+*#%@",
  blocks: " ░░▒▒▓▓██",
  dots: " ·∙•●",
  binary: " 01",
};

const SIZES: Record<Size, { cols: number; rows: number; font: string }> = {
  s: { cols: 56, rows: 26, font: "text-[13px] leading-[15px]" },
  m: { cols: 80, rows: 38, font: "text-[10px] leading-[11px]" },
  l: { cols: 120, rows: 56, font: "text-[7px] leading-[8px]" },
};

const TONE_CLASS: Record<Tone, string> = {
  deep: "text-ink-muted/50",
  low: "text-ink-muted",
  mid: "text-ink",
  high: "text-accent",
  peak: "text-good",
};

const TERRAIN_LEGEND: { tone: Tone; label: string }[] = [
  { tone: "deep", label: "Water" },
  { tone: "low", label: "Sand" },
  { tone: "peak", label: "Grass" },
  { tone: "mid", label: "Rock" },
  { tone: "high", label: "Snow" },
];

// Classic Perlin gradient noise in 3D; the third axis is time so the field drifts smoothly.
function makePerlin(seed: number) {
  const p = new Uint8Array(512);
  const base = Array.from({ length: 256 }, (_, i) => i);
  let s = seed >>> 0 || 1;
  const rnd = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [base[i], base[j]] = [base[j]!, base[i]!];
  }
  for (let i = 0; i < 512; i++) p[i] = base[i & 255]!;

  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const grad = (h: number, x: number, y: number, z: number) => {
    const g = h & 15;
    const u = g < 8 ? x : y;
    const v = g < 4 ? y : g === 12 || g === 14 ? x : z;
    return ((g & 1) === 0 ? u : -u) + ((g & 2) === 0 ? v : -v);
  };

  return (x: number, y: number, z: number) => {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    const Z = Math.floor(z) & 255;
    x -= Math.floor(x);
    y -= Math.floor(y);
    z -= Math.floor(z);
    const u = fade(x);
    const v = fade(y);
    const w = fade(z);
    const A = p[X]! + Y;
    const AA = p[A]! + Z;
    const AB = p[A + 1]! + Z;
    const B = p[X + 1]! + Y;
    const BA = p[B]! + Z;
    const BB = p[B + 1]! + Z;
    return lerp(
      lerp(
        lerp(grad(p[AA]!, x, y, z), grad(p[BA]!, x - 1, y, z), u),
        lerp(grad(p[AB]!, x, y - 1, z), grad(p[BB]!, x - 1, y - 1, z), u),
        v,
      ),
      lerp(
        lerp(grad(p[AA + 1]!, x, y, z - 1), grad(p[BA + 1]!, x - 1, y, z - 1), u),
        lerp(grad(p[AB + 1]!, x, y - 1, z - 1), grad(p[BB + 1]!, x - 1, y - 1, z - 1), u),
        v,
      ),
      w,
    );
  };
}

interface Params {
  scale: number;
  octaves: number;
  persistence: number;
  lacunarity: number;
  contrast: number;
  offset: { x: number; y: number };
}

interface Frame {
  rows: Run[][];
  min: number;
  max: number;
  ms: number;
  n: number;
}

function renderField(
  noise: (x: number, y: number, z: number) => number,
  cols: number,
  rows: number,
  t: number,
  prm: Params,
  ramp: string,
  palette: Palette,
  invert: boolean,
): Frame {
  const t0 = performance.now();
  const out: Run[][] = [];
  let min = 1;
  let max = 0;
  // Monospace cells are roughly twice as tall as they are wide, so stretch x to keep blobs round.
  const aspect = 0.5;
  const levels = ramp.length - 1;

  for (let y = 0; y < rows; y++) {
    const row: Run[] = [];
    const push = (tone: Tone, ch: string) => {
      const last = row[row.length - 1];
      if (last && last.tone === tone) last.text += ch;
      else row.push({ tone, text: ch });
    };
    for (let x = 0; x < cols; x++) {
      let amp = 1;
      let freq = 1;
      let sum = 0;
      let norm = 0;
      const nx = (x * aspect + prm.offset.x) / prm.scale;
      const ny = (y + prm.offset.y) / prm.scale;
      for (let o = 0; o < prm.octaves; o++) {
        sum += noise(nx * freq, ny * freq, t * (0.6 + o * 0.15)) * amp;
        norm += amp;
        amp *= prm.persistence;
        freq *= prm.lacunarity;
      }
      // fBm lands in roughly [-0.7, 0.7]; contrast pushes it toward the ends before clamping.
      let v = 0.5 + (sum / norm) * 0.75 * prm.contrast;
      v = Math.min(1, Math.max(0, v));
      if (invert) v = 1 - v;
      if (v < min) min = v;
      if (v > max) max = v;

      let ch: string;
      let tone: Tone;
      if (palette === "contours") {
        const band = v * 8;
        const frac = band - Math.floor(band);
        const edge = frac < 0.12 || frac > 0.88;
        ch = edge ? (Math.floor(band) % 2 === 0 ? ramp[levels]! : ramp[Math.max(1, levels - 3)]!) : " ";
        tone = Math.floor(band) >= 6 ? "high" : Math.floor(band) >= 3 ? "mid" : "low";
      } else if (palette === "terrain") {
        if (v < 0.38) {
          tone = "deep";
          ch = v < 0.3 ? ramp[1]! : ramp[2]!;
        } else if (v < 0.44) {
          tone = "low";
          ch = ramp[Math.min(levels, 3)]!;
        } else if (v < 0.62) {
          tone = "peak";
          ch = ramp[Math.min(levels, 4 + Math.floor((v - 0.44) * 20))]!;
        } else if (v < 0.76) {
          tone = "mid";
          ch = ramp[Math.min(levels, 6 + Math.floor((v - 0.62) * 15))]!;
        } else {
          tone = "high";
          ch = ramp[levels]!;
        }
      } else {
        ch = ramp[Math.round(v * levels)]!;
        tone = v > 0.82 ? "high" : v > 0.55 ? "mid" : "low";
      }
      push(tone, ch);
    }
    out.push(row);
  }
  return { rows: out, min, max, ms: performance.now() - t0, n: 0 };
}

const DEFAULTS: Params = {
  scale: 18,
  octaves: 4,
  persistence: 0.5,
  lacunarity: 2,
  contrast: 1.2,
  offset: { x: 0, y: 0 },
};

export default function AsciiPerlinNoise() {
  const [seed, setSeed] = useState(1337);
  const [charset, setCharset] = useState<Charset>("classic");
  const [palette, setPalette] = useState<Palette>("mono");
  const [size, setSize] = useState<Size>("m");
  const [params, setParams] = useState<Params>(DEFAULTS);
  const [speed, setSpeed] = useState(0.35);
  const [fps, setFps] = useState(24);
  const [playing, setPlaying] = useState(true);
  const [invert, setInvert] = useState(false);
  const [frame, setFrame] = useState<Frame>({ rows: [], min: 0, max: 0, ms: 0, n: 0 });

  const live = useRef({ charset, palette, size, params, speed, fps, invert });
  live.current = { charset, palette, size, params, speed, fps, invert };
  const noise = useRef(makePerlin(seed));
  const sim = useRef({ t: 0, n: 0 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    noise.current = makePerlin(seed);
  }, [seed]);

  const draw = (step: number) => {
    const cfg = live.current;
    const s = sim.current;
    s.t += step * cfg.speed;
    s.n++;
    const { cols, rows } = SIZES[cfg.size];
    const f = renderField(noise.current, cols, rows, s.t, cfg.params, CHARSETS[cfg.charset], cfg.palette, cfg.invert);
    f.n = s.n;
    setFrame(f);
  };

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let acc = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (now - prev) / 1000);
      prev = now;
      acc += dt;
      if (acc < 1 / live.current.fps) return;
      const step = acc;
      acc = 0;
      draw(step);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  // While paused, still redraw when anything that changes the picture moves.
  useEffect(() => {
    if (playing) return;
    draw(0);
  }, [playing, seed, charset, palette, size, params, invert]);

  const set = <K extends keyof Params>(key: K, value: Params[K]) => setParams((p) => ({ ...p, [key]: value }));

  const onPointerDown = (ev: PointerEvent<HTMLDivElement>) => {
    ev.currentTarget.setPointerCapture(ev.pointerId);
    drag.current = { x: ev.clientX, y: ev.clientY, ox: params.offset.x, oy: params.offset.y };
  };
  const onPointerMove = (ev: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const r = ev.currentTarget.getBoundingClientRect();
    const { cols, rows } = SIZES[size];
    const cw = r.width / cols;
    const chh = r.height / rows;
    set("offset", { x: d.ox - ((ev.clientX - d.x) / cw) * 0.5, y: d.oy - (ev.clientY - d.y) / chh });
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  const reseed = () => setSeed(Math.floor(Math.random() * 0xffffff));
  const reset = () => {
    setParams(DEFAULTS);
    setSpeed(0.35);
    setFps(24);
    setInvert(false);
    setSeed(1337);
    sim.current = { t: 0, n: 0 };
  };

  const asText = () => frame.rows.map((r) => r.map((s) => s.text).join("")).join("\n");
  const glyphs = SIZES[size].cols * SIZES[size].rows;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
      <PageHeader
        eyebrow="Prototype"
        title="ASCII Perlin Noise"
        description="Layered gradient noise sampled once per character and mapped onto a brightness ramp. Drag the field to pan it."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={reset}>
              <RotateCcw /> Reset
            </Button>
            <Button variant="secondary" size="sm" onClick={reseed}>
              <Sparkles /> New seed
            </Button>
            <Button size="sm" onClick={() => setPlaying((p) => !p)}>
              {playing ? <Square /> : <Play />}
              {playing ? "Pause" : "Play"}
            </Button>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="flex flex-col gap-4">
          <Card className="overflow-hidden">
            <div
              className="relative flex min-h-[420px] cursor-grab items-center justify-center overflow-hidden bg-surface-sunken p-6 select-none active:cursor-grabbing"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            >
              <pre aria-label="Animated Perlin noise field" className={cn("font-mono whitespace-pre", SIZES[size].font)}>
                {frame.rows.map((row, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: rows are positional
                  <div key={i}>
                    {row.map((run, j) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: runs are positional
                      <span key={j} className={TONE_CLASS[run.tone]}>
                        {run.text}
                      </span>
                    ))}
                  </div>
                ))}
              </pre>
              <div className="absolute top-3 left-3 flex gap-1.5">
                <Badge tone={playing ? "good" : "neutral"}>{playing ? `${fps} fps` : "Paused"}</Badge>
                <Badge>seed {seed.toString(16)}</Badge>
              </div>
              <div className="absolute top-2 right-2">
                <CopyButton text={asText} label="Copy frame" />
              </div>
            </div>
            <Separator />
            <CardBody className="flex flex-wrap items-center justify-between gap-3">
              <SegmentedControl
                aria-label="Palette"
                size="sm"
                value={palette}
                onValueChange={setPalette}
                options={[
                  { value: "mono", label: "Density" },
                  { value: "contours", label: "Contours" },
                  { value: "terrain", label: "Terrain" },
                ]}
              />
              {palette === "terrain" ? (
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                  {TERRAIN_LEGEND.map((l) => (
                    <span key={l.label} className="flex items-center gap-1 text-ink-muted">
                      <span className={cn("font-mono", TONE_CLASS[l.tone])}>█</span>
                      {l.label}
                    </span>
                  ))}
                </div>
              ) : (
                <span className="text-xs text-ink-muted">Drag to pan, scroll the sliders to shape it</span>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>How the field is built</CardTitle>
                <CardDescription>
                  Each octave adds finer noise at a lower weight. Persistence sets how fast the weight drops, lacunarity
                  how fast the frequency rises.
                </CardDescription>
              </div>
            </CardHeader>
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <Field>
                <div className="flex justify-between">
                  <FieldLabel>Scale</FieldLabel>
                  <span className="font-mono text-xs text-ink-muted">{params.scale} cells</span>
                </div>
                <Slider value={params.scale} min={4} max={60} onValueChange={(v) => set("scale", v as number)} />
              </Field>
              <Field>
                <div className="flex justify-between">
                  <FieldLabel>Octaves</FieldLabel>
                  <span className="font-mono text-xs text-ink-muted">{params.octaves}</span>
                </div>
                <Slider value={params.octaves} min={1} max={8} onValueChange={(v) => set("octaves", v as number)} />
              </Field>
              <Field>
                <div className="flex justify-between">
                  <FieldLabel>Persistence</FieldLabel>
                  <span className="font-mono text-xs text-ink-muted">{params.persistence.toFixed(2)}</span>
                </div>
                <Slider
                  value={params.persistence}
                  min={0.1}
                  max={0.9}
                  step={0.05}
                  onValueChange={(v) => set("persistence", v as number)}
                />
              </Field>
              <Field>
                <div className="flex justify-between">
                  <FieldLabel>Lacunarity</FieldLabel>
                  <span className="font-mono text-xs text-ink-muted">{params.lacunarity.toFixed(1)}</span>
                </div>
                <Slider
                  value={params.lacunarity}
                  min={1.5}
                  max={3.5}
                  step={0.1}
                  onValueChange={(v) => set("lacunarity", v as number)}
                />
              </Field>
              <Field>
                <div className="flex justify-between">
                  <FieldLabel>Contrast</FieldLabel>
                  <span className="font-mono text-xs text-ink-muted">{params.contrast.toFixed(2)}×</span>
                </div>
                <Slider
                  value={params.contrast}
                  min={0.5}
                  max={2.5}
                  step={0.05}
                  onValueChange={(v) => set("contrast", v as number)}
                />
              </Field>
              <Field>
                <div className="flex justify-between">
                  <FieldLabel>Drift speed</FieldLabel>
                  <span className="font-mono text-xs text-ink-muted">{speed.toFixed(2)}</span>
                </div>
                <Slider value={speed} min={0} max={1.5} step={0.05} onValueChange={(v) => setSpeed(v as number)} />
              </Field>
            </CardBody>
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Rendering</CardTitle>
            </CardHeader>
            <CardBody className="flex flex-col gap-4">
              <Field>
                <FieldLabel>Character ramp</FieldLabel>
                <SegmentedControl
                  aria-label="Character ramp"
                  size="sm"
                  value={charset}
                  onValueChange={setCharset}
                  options={[
                    { value: "classic", label: "Classic" },
                    { value: "blocks", label: "Blocks" },
                    { value: "dots", label: "Dots" },
                    { value: "binary", label: "01" },
                  ]}
                />
                <div className="rounded-control bg-surface-sunken px-3 py-1.5 font-mono text-sm tracking-[0.3em] text-ink">
                  {CHARSETS[charset].slice(1)}
                </div>
              </Field>
              <Field>
                <FieldLabel>Resolution</FieldLabel>
                <SegmentedControl
                  aria-label="Resolution"
                  size="sm"
                  value={size}
                  onValueChange={setSize}
                  options={(Object.keys(SIZES) as Size[]).map((s) => ({
                    value: s,
                    label: `${SIZES[s].cols}×${SIZES[s].rows}`,
                  }))}
                />
              </Field>
              <Field>
                <div className="flex justify-between">
                  <FieldLabel>Frame rate</FieldLabel>
                  <span className="font-mono text-xs text-ink-muted">{fps} fps</span>
                </div>
                <Slider value={fps} min={2} max={60} onValueChange={(v) => setFps(v as number)} />
              </Field>
              <Separator />
              <Switch checked={invert} onCheckedChange={setInvert}>
                Invert ramp
              </Switch>
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Stats</CardTitle>
            </CardHeader>
            <CardBody className="grid grid-cols-2 gap-3">
              {[
                ["Frame", frame.n.toLocaleString()],
                ["Glyphs", glyphs.toLocaleString()],
                ["Samples", (glyphs * params.octaves).toLocaleString()],
                ["Render", `${frame.ms.toFixed(1)} ms`],
                ["Min", frame.min.toFixed(2)],
                ["Max", frame.max.toFixed(2)],
              ].map(([k, v]) => (
                <div key={k} className="rounded-control bg-surface-sunken px-3 py-2">
                  <div className="text-xs text-ink-muted">{k}</div>
                  <div className="mt-0.5 font-mono text-sm">{v}</div>
                </div>
              ))}
              <div className="col-span-2 rounded-control bg-surface-sunken px-3 py-2">
                <div className="text-xs text-ink-muted">Offset</div>
                <div className="mt-0.5 font-mono text-sm">
                  {params.offset.x.toFixed(1)}, {params.offset.y.toFixed(1)}
                </div>
              </div>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
