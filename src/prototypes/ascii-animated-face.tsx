export const meta = {
  title: "ASCII Face",
  description: "A live ASCII face that blinks, follows your cursor, changes mood and lip-syncs lines you type.",
};

import { type FormEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { MessageSquare, Play, RotateCcw, Send, Sparkles, Square } from "@/components/icons";
import { Suggestions } from "@/components/agent/suggestions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

type Mood = "happy" | "neutral" | "surprised" | "sad" | "angry" | "sleepy";
type Charset = "classic" | "blocks" | "dots";
type Size = "s" | "m" | "l";

interface Expr {
  smile: number;
  open: number;
  width: number;
  browTilt: number;
  browLift: number;
  eye: number;
}

const MOODS: Record<Mood, Expr> = {
  happy: { smile: 0.13, open: 0.04, width: 0.34, browTilt: 0, browLift: -0.02, eye: 0.85 },
  neutral: { smile: 0, open: 0, width: 0.26, browTilt: 0, browLift: 0, eye: 1 },
  surprised: { smile: 0, open: 0.55, width: 0.13, browTilt: 0, browLift: -0.09, eye: 1.25 },
  sad: { smile: -0.1, open: 0, width: 0.24, browTilt: -0.45, browLift: 0, eye: 0.7 },
  angry: { smile: -0.06, open: 0.03, width: 0.28, browTilt: 0.55, browLift: 0.03, eye: 0.7 },
  sleepy: { smile: 0.02, open: 0.02, width: 0.14, browTilt: -0.1, browLift: 0.03, eye: 0.12 },
};

const CHARSETS: Record<Charset, { ramp: string; line: string; dark: string; pupil: string }> = {
  classic: { ramp: " .:-=+*#", line: "#", dark: "%", pupil: "@" },
  blocks: { ramp: " ░░▒▒▓", line: "▓", dark: "█", pupil: "█" },
  dots: { ramp: " ·.:∙•", line: "●", dark: "●", pupil: "◉" },
};

const SIZES: Record<Size, { cols: number; rows: number; font: string }> = {
  s: { cols: 48, rows: 24, font: "text-[13px] leading-[15px]" },
  m: { cols: 66, rows: 33, font: "text-[10px] leading-[11px]" },
  l: { cols: 92, rows: 46, font: "text-[7px] leading-[8px]" },
};

const LINES = [
  { title: "Hello there, I'm made entirely of characters.", icon: <MessageSquare /> },
  { title: "Every frame is a few thousand glyphs recomputed.", icon: <Sparkles /> },
  { title: "Move your cursor and I'll keep an eye on it.", icon: <MessageSquare /> },
  { title: "Oh no, someone set me to blocks mode again!", icon: <Sparkles /> },
];

type Tone = "fill" | "feature" | "pupil";
type Run = { tone: Tone; text: string };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function renderFace(
  cols: number,
  rows: number,
  t: number,
  e: Expr,
  blink: number,
  look: { x: number; y: number },
  cs: (typeof CHARSETS)[Charset],
): Run[][] {
  const aspect = (cols * 0.55) / rows;
  const bob = Math.sin(t * 1.3) * 0.02;
  const sway = look.x * 0.04;
  const rx = 0.78;
  const ry = 0.92;
  const L = { x: -0.45, y: -0.55, z: 0.7 };
  const ramp = cs.ramp;
  const out: Run[][] = [];

  for (let y = 0; y < rows; y++) {
    const row: Run[] = [];
    const push = (tone: Tone, ch: string) => {
      const last = row[row.length - 1];
      if (last && last.tone === tone) last.text += ch;
      else row.push({ tone, text: ch });
    };
    for (let x = 0; x < cols; x++) {
      const u = (((x + 0.5) / cols) * 2 - 1) * aspect - sway;
      const v = ((y + 0.5) / rows) * 2 - 1 - bob;
      const hd = (u / rx) ** 2 + (v / ry) ** 2;

      // Floating z's while asleep, outside the head.
      if (hd > 1.05) {
        const zt = (t * 0.6) % 1;
        const zx = 0.85 + zt * 0.25;
        const zy = -0.75 - zt * 0.3;
        const zzz = e.eye < 0.3 && Math.abs(u - zx) < 0.05 && Math.abs(v - zy) < 0.06;
        push(zzz ? "feature" : "fill", zzz ? "z" : " ");
        continue;
      }

      let ch: string | null = null;
      let tone: Tone = "feature";

      for (const side of [-1, 1]) {
        const cx = side * 0.31;
        const cy = -0.12;
        const ex = (u - cx) / 0.17;
        const open = Math.max(0.04, e.eye * blink);
        const ey = (v - cy) / (0.13 * open);
        const ed = ex * ex + ey * ey;
        if (open < 0.2) {
          if (Math.abs(ex) < 1 && Math.abs(v - cy) < 0.03) ch = cs.line === "#" ? "-" : cs.line;
        } else if (ed < 1) {
          const px = u - (cx + look.x * 0.07);
          const py = v - (cy + look.y * 0.05 * open);
          if (px * px + (py * 1.2) ** 2 < 0.065 ** 2) {
            ch = cs.pupil;
            tone = "pupil";
          } else ch = ed > 0.72 ? cs.line : " ";
        }
        // Brows: inner end raised (sad) or lowered (angry) by browTilt.
        const bx = (u - cx) / 0.18;
        if (Math.abs(bx) < 1) {
          const by = -0.36 + e.browLift - Math.max(0, open - 1) * 0.1 + e.browTilt * 0.08 * (bx * -side) + bx * bx * 0.03;
          if (Math.abs(v - by) < 0.028) ch = cs.dark === "%" ? "=" : cs.dark;
        }
      }

      if (!ch && Math.abs(u) < 0.035 && v > 0.04 && v < 0.2) ch = cs.line === "#" ? "|" : cs.ramp.at(-1)!;
      if (!ch && Math.abs(u) < 0.08 && Math.abs(v - 0.21) < 0.02) ch = cs.line === "#" ? "_" : cs.ramp.at(-1)!;

      // Mouth: a parabola whose depth is the smile, thickness the open amount.
      const mw = e.width;
      if (!ch && Math.abs(u) < mw) {
        const k = 1 - (u / mw) ** 2;
        const mid = 0.46 + e.smile * k - e.smile * 0.5;
        const half = 0.022 + e.open * 0.17 * Math.sqrt(k);
        const dv = Math.abs(v - mid);
        if (dv < half) ch = e.open > 0.08 && dv < half - 0.04 ? cs.dark : cs.line;
      }

      if (!ch) {
        tone = "fill";
        if (hd > 0.88) ch = ramp.at(-2)!;
        else {
          const nz = Math.sqrt(Math.max(0, 1 - hd));
          const lit = Math.max(0, (u / rx) * L.x + (v / ry) * L.y + nz * L.z);
          ch = ramp[1 + Math.min(ramp.length - 4, Math.floor((1 - lit) * (ramp.length - 3)))] ?? " ";
        }
      }
      push(tone, ch);
    }
    out.push(row);
  }
  return out;
}

const TONE_CLASS: Record<Tone, string> = {
  fill: "text-ink-muted",
  feature: "text-ink",
  pupil: "text-accent",
};

export default function AsciiAnimatedFace() {
  const [mood, setMood] = useState<Mood>("happy");
  const [charset, setCharset] = useState<Charset>("classic");
  const [size, setSize] = useState<Size>("m");
  const [fps, setFps] = useState(30);
  const [playing, setPlaying] = useState(true);
  const [autoBlink, setAutoBlink] = useState(true);
  const [follow, setFollow] = useState(true);
  const [draft, setDraft] = useState("");
  const [speech, setSpeech] = useState<{ text: string; start: number } | null>(null);
  const [frame, setFrame] = useState<{ rows: Run[][]; n: number; blinks: number }>({ rows: [], n: 0, blinks: 0 });

  const live = useRef({ mood, charset, size, fps, autoBlink, follow, speech });
  live.current = { mood, charset, size, fps, autoBlink, follow, speech };
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const sim = useRef({
    expr: { ...MOODS.happy },
    look: { x: 0, y: 0 },
    nextBlink: 1.5,
    blinkAt: -1,
    blinks: 0,
    n: 0,
    t: 0,
    last: 0,
  });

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
      const cfg = live.current;
      if (acc < 1 / cfg.fps) return;
      const step = acc;
      acc = 0;
      const s = sim.current;
      s.t += step;

      const target = { ...MOODS[cfg.mood] };
      let caption = 0;
      if (cfg.speech) {
        const elapsed = (now - cfg.speech.start) / 1000;
        const idx = Math.floor(elapsed * 14);
        if (idx < cfg.speech.text.length) {
          const c = (cfg.speech.text[idx] ?? " ").toLowerCase();
          const vowel = "aeiouy".includes(c);
          const gap = /[\s,.!?']/.test(c);
          caption = gap ? 0.02 : vowel ? 0.45 : 0.2;
          target.width = Math.max(target.width, vowel ? 0.18 : 0.22);
        }
      }
      target.open = Math.max(target.open, caption);
      const k = 1 - Math.exp(-step * (cfg.speech ? 22 : 6));
      for (const key of Object.keys(target) as (keyof Expr)[]) s.expr[key] = lerp(s.expr[key], target[key], k);

      // Look: the cursor if it's over the face, otherwise an idle wander.
      const p = cfg.follow ? pointer.current : null;
      const want = p ?? { x: Math.sin(s.t * 0.7) * 0.6 + Math.sin(s.t * 1.9) * 0.2, y: Math.sin(s.t * 0.5) * 0.4 };
      s.look.x = lerp(s.look.x, Math.max(-1, Math.min(1, want.x)), 1 - Math.exp(-step * 8));
      s.look.y = lerp(s.look.y, Math.max(-1, Math.min(1, want.y)), 1 - Math.exp(-step * 8));

      if (cfg.autoBlink && s.t >= s.nextBlink) {
        s.blinkAt = s.t;
        s.blinks++;
        s.nextBlink = s.t + 2 + Math.random() * 3.5;
      }
      const bp = (s.t - s.blinkAt) / 0.16;
      const blink = bp >= 0 && bp < 1 ? Math.abs(bp * 2 - 1) : 1;

      const { cols, rows } = SIZES[cfg.size];
      s.n++;
      setFrame({ rows: renderFace(cols, rows, s.t, s.expr, blink, s.look, CHARSETS[cfg.charset]), n: s.n, blinks: s.blinks });
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  useEffect(() => {
    if (!speech) return;
    const ms = (speech.text.length / 14) * 1000 + 400;
    const id = setTimeout(() => setSpeech(null), ms);
    return () => clearTimeout(id);
  }, [speech]);

  const say = (text: string) => {
    if (!text.trim()) return;
    setSpeech({ text: text.trim(), start: performance.now() });
    if (mood === "sleepy") setMood("neutral");
  };

  const onSubmit = (ev: FormEvent) => {
    ev.preventDefault();
    say(draft);
    setDraft("");
  };

  const onPointerMove = (ev: PointerEvent<HTMLDivElement>) => {
    const r = ev.currentTarget.getBoundingClientRect();
    pointer.current = {
      x: ((ev.clientX - r.left) / r.width) * 2 - 1,
      y: ((ev.clientY - r.top) / r.height) * 2 - 1,
    };
  };

  const blinkNow = () => {
    const s = sim.current;
    s.blinkAt = s.t;
    s.blinks++;
  };

  const reset = () => {
    setMood("neutral");
    setCharset("classic");
    setSize("m");
    setFps(30);
    setSpeech(null);
    sim.current.blinks = 0;
  };

  const spoken = speech
    ? speech.text.slice(0, Math.floor(((performance.now() - speech.start) / 1000) * 14) + 1)
    : null;
  const asText = () => frame.rows.map((r) => r.map((s) => s.text).join("")).join("\n");

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
      <PageHeader
        eyebrow="Prototype"
        title="ASCII Face"
        description="A procedural face drawn from text, recomputed every frame. Hover it, change its mood, or give it something to say."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={reset}>
              <RotateCcw /> Reset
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
              className="relative flex min-h-[380px] cursor-crosshair items-center justify-center bg-surface-sunken p-6 select-none"
              onPointerMove={onPointerMove}
              onPointerLeave={() => {
                pointer.current = null;
              }}
              onDoubleClick={blinkNow}
            >
              <pre aria-label="Animated ASCII face" className={cn("font-mono whitespace-pre", SIZES[size].font)}>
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
                {speech && <Badge tone="warn">Speaking</Badge>}
              </div>
              <div className="absolute top-2 right-2">
                <CopyButton text={asText} label="Copy frame" />
              </div>
              {spoken && (
                <div className="absolute inset-x-6 bottom-4 mx-auto w-fit max-w-full rounded-control border bg-surface-raised px-3 py-1.5 text-sm shadow-surface">
                  {spoken}
                  <span className="ml-0.5 animate-pulse text-ink-muted">▍</span>
                </div>
              )}
            </div>
            <Separator />
            <CardBody className="flex flex-wrap items-center justify-between gap-3">
              <SegmentedControl
                aria-label="Mood"
                size="sm"
                value={mood}
                onValueChange={setMood}
                options={(Object.keys(MOODS) as Mood[]).map((m) => ({
                  value: m,
                  label: m.charAt(0).toUpperCase() + m.slice(1),
                }))}
              />
              <span className="text-xs text-ink-muted">Double-click the face to blink</span>
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Make it talk</CardTitle>
                <CardDescription>The mouth opens wider on vowels and closes on spaces and punctuation.</CardDescription>
              </div>
            </CardHeader>
            <CardBody className="flex flex-col gap-3">
              <form onSubmit={onSubmit} className="flex gap-2">
                <Input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Type a line for the face to say"
                  className="flex-1"
                />
                <Button type="submit" disabled={!draft.trim()}>
                  <Send /> Say
                </Button>
              </form>
              <Suggestions items={LINES} onSelect={say} />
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
                <FieldLabel>Character set</FieldLabel>
                <SegmentedControl
                  aria-label="Character set"
                  size="sm"
                  value={charset}
                  onValueChange={setCharset}
                  options={[
                    { value: "classic", label: "Classic" },
                    { value: "blocks", label: "Blocks" },
                    { value: "dots", label: "Dots" },
                  ]}
                />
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
                <Slider value={fps} min={4} max={60} onValueChange={(v) => setFps(v as number)} />
              </Field>
              <Separator />
              <Switch checked={autoBlink} onCheckedChange={setAutoBlink}>
                Blink on its own
              </Switch>
              <Switch checked={follow} onCheckedChange={setFollow}>
                Follow the cursor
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
                ["Blinks", frame.blinks.toString()],
                ["Glyphs", (SIZES[size].cols * SIZES[size].rows).toLocaleString()],
                ["Mood", mood],
              ].map(([k, v]) => (
                <div key={k} className="rounded-control bg-surface-sunken px-3 py-2">
                  <div className="text-xs text-ink-muted">{k}</div>
                  <div className="mt-0.5 font-mono text-sm capitalize">{v}</div>
                </div>
              ))}
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
