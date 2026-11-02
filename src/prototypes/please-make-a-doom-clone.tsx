export const meta = {
  title: "Doom clone",
  description:
    "A raycast shooter on a canvas: WASD to move, mouse to look and shoot, demons that chase you, health and ammo pickups.",
};

import { useCallback, useEffect, useRef, useState } from "react";
import { Gauge, Play, RotateCcw, Settings2 } from "@/components/icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { Card, CardBody, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Kbd } from "@/components/ui/kbd";
import { PageHeader } from "@/components/ui/page-header";
import { Progress } from "@/components/ui/progress";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

// 0 floor, 1..3 wall kinds (shade), 4 exit door.
const MAP = [
  "1111111111111111111111",
  "1000000000010000000001",
  "1022000000010002200001",
  "1020000000000000200001",
  "1000000330000000000001",
  "1000000330000000000001",
  "1110000000001111100001",
  "1000000000001000000001",
  "1000111000001000220001",
  "1000100000001000000001",
  "1000100000000000000001",
  "1000000020000333000001",
  "1000000020000000000001",
  "1011111120000000011101",
  "1000000000000000010001",
  "1000220000003000010001",
  "1000220000003000000001",
  "1000000000000000000001",
  "1000000011110000000401",
  "1111111111111111111111",
].map((row) => row.split("").map(Number));

const MAP_W = MAP[0]!.length;
const MAP_H = MAP.length;

type Enemy = { x: number; y: number; hp: number; cool: number; dead: number; alive: boolean };
type Pickup = { x: number; y: number; kind: "health" | "ammo"; taken: boolean };
type Keys = Record<string, boolean>;

type World = {
  px: number;
  py: number;
  angle: number;
  hp: number;
  ammo: number;
  kills: number;
  score: number;
  flash: number;
  hurt: number;
  bob: number;
  enemies: Enemy[];
  pickups: Pickup[];
  over: "none" | "dead" | "won";
  started: boolean;
  time: number;
  message: { text: string; until: number } | null;
};

type Hud = Pick<World, "hp" | "ammo" | "kills" | "score" | "over" | "started" | "time"> & {
  fps: number;
  total: number;
  message: string | null;
};

const ENEMY_SPAWNS: [number, number][] = [
  [8, 3],
  [16, 4],
  [5, 10],
  [12, 8],
  [19, 10],
  [8, 15],
  [15, 15],
  [3, 17],
  [12, 17],
  [18, 2],
];

const PICKUP_SPAWNS: Pickup[] = [
  { x: 2.5, y: 7.5, kind: "health", taken: false },
  { x: 10.5, y: 12.5, kind: "ammo", taken: false },
  { x: 18.5, y: 7.5, kind: "ammo", taken: false },
  { x: 6.5, y: 17.5, kind: "health", taken: false },
  { x: 20.5, y: 17.5, kind: "ammo", taken: false },
  { x: 11.5, y: 2.5, kind: "health", taken: false },
];

function freshWorld(): World {
  return {
    px: 2.5,
    py: 2.5,
    angle: 0.4,
    hp: 100,
    ammo: 24,
    kills: 0,
    score: 0,
    flash: 0,
    hurt: 0,
    bob: 0,
    enemies: ENEMY_SPAWNS.map(([x, y]) => ({ x: x + 0.5, y: y + 0.5, hp: 2, cool: 0, dead: 0, alive: true })),
    pickups: PICKUP_SPAWNS.map((p) => ({ ...p })),
    over: "none",
    started: false,
    time: 0,
    message: null,
  };
}

const RESOLUTIONS = { low: 240, mid: 360, high: 540 } as const;
type Res = keyof typeof RESOLUTIONS;

type Theme = {
  accent: string;
  ink: string;
  inkMuted: string;
  surface: string;
  sunken: string;
  raised: string;
  line: string;
  good: string;
  warn: string;
  bad: string;
};

// Custom properties come back from getComputedStyle unevaluated (nested var()/calc()), which the
// canvas rejects. Resolve each one through a probe element's `color`, then normalize it via a
// scratch canvas so whatever the engine returns (oklch, color(srgb), rgb) is something fillStyle takes.
function readTheme(el: HTMLElement): Theme {
  const probe = document.createElement("span");
  probe.style.display = "none";
  el.parentElement?.appendChild(probe);
  const scratch = document.createElement("canvas").getContext("2d");
  const v = (name: string, fallback: string) => {
    probe.style.color = `var(${name})`;
    const computed = getComputedStyle(probe).color;
    if (!computed || !scratch) return fallback;
    scratch.fillStyle = "#010203";
    scratch.fillStyle = computed;
    const out = scratch.fillStyle;
    return out === "#010203" ? fallback : out;
  };
  const theme = {
    accent: v("--accent", "rebeccapurple"),
    ink: v("--ink", "black"),
    inkMuted: v("--ink-muted", "gray"),
    surface: v("--surface", "white"),
    sunken: v("--surface-sunken", "whitesmoke"),
    raised: v("--surface-raised", "white"),
    line: v("--line", "silver"),
    good: v("--good", "green"),
    warn: v("--warn", "orange"),
    bad: v("--bad", "red"),
  };
  probe.remove();
  return theme;
}

function isWall(x: number, y: number) {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  if (cx < 0 || cy < 0 || cx >= MAP_W || cy >= MAP_H) return true;
  return MAP[cy]![cx]! > 0;
}

function canStand(x: number, y: number, r = 0.25) {
  return !isWall(x - r, y - r) && !isWall(x + r, y - r) && !isWall(x - r, y + r) && !isWall(x + r, y + r);
}

// Straight line of sight on the grid, used by enemies to decide whether to bite.
function lineClear(x0: number, y0: number, x1: number, y1: number) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.ceil(Math.hypot(dx, dy) * 8);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (isWall(x0 + dx * t, y0 + dy * t)) return false;
  }
  return true;
}

export default function DoomClone() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const world = useRef<World>(freshWorld());
  const keys = useRef<Keys>({});
  const mouseDx = useRef(0);
  const fire = useRef(false);
  const themeRef = useRef<Theme | null>(null);

  const [hud, setHud] = useState<Hud>({
    hp: 100,
    ammo: 24,
    kills: 0,
    score: 0,
    over: "none",
    started: false,
    time: 0,
    fps: 0,
    total: ENEMY_SPAWNS.length,
    message: null,
  });
  // Pointer lock is a bonus, not a requirement: the Tauri WebKit view never grants it, so the
  // game runs on a plain "playing" flag and falls back to hover/arrow-key turning.
  const playingRef = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [locked, setLocked] = useState(false);
  const [res, setRes] = useState<Res>("mid");
  const [fov, setFov] = useState(66);
  const [sens, setSens] = useState(50);
  const [minimap, setMinimap] = useState(true);
  const [showFps, setShowFps] = useState(true);
  const settings = useRef({ res, fov, sens });
  settings.current = { res, fov, sens };

  const setPlay = useCallback((on: boolean) => {
    playingRef.current = on;
    setPlaying(on);
    if (!on) {
      keys.current = {};
      if (document.pointerLockElement) document.exitPointerLock?.();
    }
  }, []);

  const reset = useCallback(() => {
    world.current = freshWorld();
    world.current.started = true;
    world.current.message = { text: "Find the exit. Kill what gets in the way.", until: 4 };
  }, []);

  const play = useCallback(() => {
    const c = canvasRef.current;
    if (!c) return;
    if (!world.current.started || world.current.over !== "none") reset();
    setPlay(true);
    c.focus({ preventScroll: true });
    try {
      // Returns a promise in some engines, undefined in others, throws in WKWebView.
      const r = c.requestPointerLock?.() as unknown;
      if (r instanceof Promise) r.catch(() => {});
    } catch {
      // No pointer lock here. Hover look and arrow keys still work.
    }
  }, [reset, setPlay]);

  const restart = useCallback(() => {
    reset();
    if (!playingRef.current) play();
  }, [play, reset]);

  // Input listeners.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const down = (e: KeyboardEvent) => {
      if (!playingRef.current) return;
      const k = e.key.toLowerCase();
      if (k === "escape") {
        setPlay(false);
        return;
      }
      if (["w", "a", "s", "d", "q", "e", "shift", " ", "arrowleft", "arrowright", "arrowup", "arrowdown"].includes(k)) {
        e.preventDefault();
        keys.current[k] = true;
        if (k === " " && !e.repeat) fire.current = true;
      }
    };
    const up = (e: KeyboardEvent) => {
      keys.current[e.key.toLowerCase()] = false;
    };
    // Under pointer lock the canvas receives every mouse event; without it, only while hovering.
    const move = (e: MouseEvent) => {
      if (playingRef.current) mouseDx.current += e.movementX;
    };
    const mdown = (e: MouseEvent) => {
      if (playingRef.current && e.button === 0) {
        e.preventDefault();
        fire.current = true;
      }
    };
    const lockChange = () => {
      const on = document.pointerLockElement === canvas;
      setLocked(on);
      // Esc under lock fires this instead of a keydown.
      if (!on && playingRef.current) setPlay(false);
    };
    const blur = () => {
      if (playingRef.current) setPlay(false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    canvas.addEventListener("mousemove", move);
    canvas.addEventListener("mousedown", mdown);
    document.addEventListener("pointerlockchange", lockChange);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      canvas.removeEventListener("mousemove", move);
      canvas.removeEventListener("mousedown", mdown);
      document.removeEventListener("pointerlockchange", lockChange);
      window.removeEventListener("blur", blur);
    };
  }, [setPlay]);

  // Theme colors: re-read when the app theme changes (class or data attributes on html/body).
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    themeRef.current = readTheme(c);
    const obs = new MutationObserver(() => {
      themeRef.current = readTheme(c);
    });
    obs.observe(document.documentElement, { attributes: true, subtree: false });
    obs.observe(document.body, { attributes: true, subtree: false });
    return () => obs.disconnect();
  }, []);

  // Game loop.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let last = performance.now();
    let hudAt = 0;
    let fpsAcc = 0;
    let fpsN = 0;
    let fps = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      fpsAcc += dt;
      fpsN++;
      if (fpsAcc >= 0.5) {
        fps = Math.round(fpsN / fpsAcc);
        fpsAcc = 0;
        fpsN = 0;
      }

      const w = world.current;
      const live = w.started && w.over === "none" && playingRef.current;
      if (live) step(w, dt);
      else mouseDx.current = 0;
      fire.current = false;

      const theme = themeRef.current ?? readTheme(canvas);
      render(ctx, canvas, w, theme);

      if (now - hudAt > 100) {
        hudAt = now;
        setHud({
          hp: w.hp,
          ammo: w.ammo,
          kills: w.kills,
          score: w.score,
          over: w.over,
          started: w.started,
          time: w.time,
          fps,
          total: w.enemies.length,
          message: w.message && w.message.until > w.time ? w.message.text : null,
        });
      }
      raf = requestAnimationFrame(tick);
    };

    const step = (w: World, dt: number) => {
      const { sens: s } = settings.current;
      w.time += dt;
      w.angle += (mouseDx.current * 0.0025 * s) / 50;
      mouseDx.current = 0;
      const k = keys.current;
      if (k.arrowleft || k.q) w.angle -= 2.2 * dt;
      if (k.arrowright || k.e) w.angle += 2.2 * dt;

      const run = k.shift ? 1.6 : 1;
      const speed = 3 * run * dt;
      let mx = 0;
      let my = 0;
      const fx = Math.cos(w.angle);
      const fy = Math.sin(w.angle);
      if (k.w || k.arrowup) {
        mx += fx;
        my += fy;
      }
      if (k.s || k.arrowdown) {
        mx -= fx;
        my -= fy;
      }
      if (k.a) {
        mx += fy;
        my -= fx;
      }
      if (k.d) {
        mx -= fy;
        my += fx;
      }
      const len = Math.hypot(mx, my);
      if (len > 0) {
        mx = (mx / len) * speed;
        my = (my / len) * speed;
        if (canStand(w.px + mx, w.py)) w.px += mx;
        if (canStand(w.px, w.py + my)) w.py += my;
        w.bob += dt * 10 * run;
      }

      w.flash = Math.max(0, w.flash - dt * 8);
      w.hurt = Math.max(0, w.hurt - dt * 3);

      // Shooting: hitscan down the center column against the nearest enemy within a narrow cone.
      if (fire.current) {
        if (w.ammo > 0) {
          w.ammo--;
          w.flash = 1;
          let best: Enemy | null = null;
          let bestD = Infinity;
          for (const e of w.enemies) {
            if (!e.alive) continue;
            const dx = e.x - w.px;
            const dy = e.y - w.py;
            const d = Math.hypot(dx, dy);
            let rel = Math.atan2(dy, dx) - w.angle;
            rel = Math.atan2(Math.sin(rel), Math.cos(rel));
            const halfWidth = Math.atan2(0.35, d);
            if (Math.abs(rel) < halfWidth && d < bestD && lineClear(w.px, w.py, e.x, e.y)) {
              best = e;
              bestD = d;
            }
          }
          if (best) {
            best.hp--;
            best.cool = Math.max(best.cool, 0.4);
            if (best.hp <= 0) {
              best.alive = false;
              best.dead = 0;
              w.kills++;
              w.score += 100;
              if (w.kills === w.enemies.length) w.message = { text: "All clear. The exit is open.", until: w.time + 4 };
            }
          }
        } else {
          w.message = { text: "Out of ammo. Find a clip.", until: w.time + 1.5 };
        }
      }

      // Enemies chase, bite when adjacent.
      for (const e of w.enemies) {
        if (!e.alive) {
          e.dead += dt;
          continue;
        }
        e.cool = Math.max(0, e.cool - dt);
        const dx = w.px - e.x;
        const dy = w.py - e.y;
        const d = Math.hypot(dx, dy);
        if (d < 9 && lineClear(e.x, e.y, w.px, w.py)) {
          if (d > 0.9) {
            const sp = 1.4 * dt;
            const nx = e.x + (dx / d) * sp;
            const ny = e.y + (dy / d) * sp;
            if (canStand(nx, e.y, 0.2)) e.x = nx;
            if (canStand(e.x, ny, 0.2)) e.y = ny;
          } else if (e.cool === 0) {
            e.cool = 1;
            w.hp -= 12;
            w.hurt = 1;
            w.message = { text: "Bitten.", until: w.time + 0.8 };
            if (w.hp <= 0) {
              w.hp = 0;
              w.over = "dead";
              setPlay(false);
            }
          }
        }
      }

      // Pickups.
      for (const p of w.pickups) {
        if (p.taken) continue;
        if (Math.hypot(p.x - w.px, p.y - w.py) < 0.5) {
          if (p.kind === "health") {
            if (w.hp >= 100) continue;
            w.hp = Math.min(100, w.hp + 25);
            w.message = { text: "Picked up a medkit.", until: w.time + 1.5 };
          } else {
            w.ammo += 12;
            w.message = { text: "Picked up a clip.", until: w.time + 1.5 };
          }
          p.taken = true;
          w.score += 25;
        }
      }

      // Exit tile.
      if (MAP[Math.floor(w.py)]![Math.floor(w.px)]! === 0 && isWall(w.px + fx * 0.4, w.py + fy * 0.4)) {
        const tx = Math.floor(w.px + fx * 0.4);
        const ty = Math.floor(w.py + fy * 0.4);
        if (MAP[ty]?.[tx] === 4) {
          w.over = "won";
          w.score += 500 + Math.max(0, Math.round(300 - w.time * 2));
          setPlay(false);
        }
      }
    };

    const render = (c: CanvasRenderingContext2D, cv: HTMLCanvasElement, w: World, t: Theme) => {
      const H = RESOLUTIONS[settings.current.res];
      const W = Math.round(H * (16 / 10));
      if (cv.width !== W || cv.height !== H) {
        cv.width = W;
        cv.height = H;
      }
      const fovRad = (settings.current.fov * Math.PI) / 180;
      const half = H / 2;
      const bobY = w.started && w.over === "none" ? Math.sin(w.bob) * (H / 120) : 0;

      // Sky and floor.
      c.fillStyle = t.surface;
      c.fillRect(0, 0, W, half + bobY);
      c.fillStyle = t.sunken;
      c.fillRect(0, half + bobY, W, H);
      // Floor fog: darker near the horizon.
      const bands = 12;
      for (let i = 0; i < bands; i++) {
        c.fillStyle = `rgb(0 0 0 / ${(0.35 * (bands - i)) / bands})`;
        c.fillRect(0, half + bobY + (i * half) / bands, W, half / bands + 1);
      }
      c.fillStyle = t.ink;
      for (let i = 0; i < bands; i++) {
        c.globalAlpha = (0.25 * (bands - i)) / bands;
        c.fillRect(0, half + bobY - ((i + 1) * half) / bands, W, half / bands + 1);
      }
      c.globalAlpha = 1;

      // Walls via DDA.
      const zbuf = new Float32Array(W);
      const dirX = Math.cos(w.angle);
      const dirY = Math.sin(w.angle);
      const planeScale = Math.tan(fovRad / 2);
      const planeX = -dirY * planeScale;
      const planeY = dirX * planeScale;

      for (let x = 0; x < W; x++) {
        const cam = (2 * x) / W - 1;
        const rx = dirX + planeX * cam;
        const ry = dirY + planeY * cam;
        let mapX = Math.floor(w.px);
        let mapY = Math.floor(w.py);
        const ddx = rx === 0 ? 1e30 : Math.abs(1 / rx);
        const ddy = ry === 0 ? 1e30 : Math.abs(1 / ry);
        const stepX = rx < 0 ? -1 : 1;
        const stepY = ry < 0 ? -1 : 1;
        let sdx = rx < 0 ? (w.px - mapX) * ddx : (mapX + 1 - w.px) * ddx;
        let sdy = ry < 0 ? (w.py - mapY) * ddy : (mapY + 1 - w.py) * ddy;
        let side = 0;
        let tile = 1;
        for (let i = 0; i < 64; i++) {
          if (sdx < sdy) {
            sdx += ddx;
            mapX += stepX;
            side = 0;
          } else {
            sdy += ddy;
            mapY += stepY;
            side = 1;
          }
          const tt = MAP[mapY]?.[mapX];
          if (tt === undefined || tt > 0) {
            tile = tt ?? 1;
            break;
          }
        }
        const dist = side === 0 ? sdx - ddx : sdy - ddy;
        zbuf[x] = dist;
        const lineH = Math.min(H * 4, H / Math.max(dist, 1e-4));
        const top = half - lineH / 2 + bobY;

        c.fillStyle = tile === 4 ? t.good : tile === 3 ? t.accent : tile === 2 ? t.inkMuted : t.line;
        c.fillRect(x, top, 1, lineH);
        // Distance and side shading.
        const shade = Math.min(0.85, dist / 14 + (side === 1 ? 0.18 : 0));
        c.fillStyle = `rgb(0 0 0 / ${shade})`;
        c.fillRect(x, top, 1, lineH);
        // Texture-ish stripes on the exit so it reads as a door.
        if (tile === 4) {
          const u = side === 0 ? w.py + dist * ry : w.px + dist * rx;
          if (Math.abs(((u % 1) + 1) % 1 - 0.5) < 0.06) {
            c.fillStyle = `rgb(255 255 255 / 0.5)`;
            c.fillRect(x, top, 1, lineH);
          }
        }
      }

      // Sprites: enemies, corpses, pickups. Sorted far to near.
      type Sprite = { x: number; y: number; kind: "enemy" | "corpse" | "health" | "ammo"; hit: boolean; d: number };
      const sprites: Sprite[] = [];
      for (const e of w.enemies) {
        sprites.push({
          x: e.x,
          y: e.y,
          kind: e.alive ? "enemy" : "corpse",
          hit: e.alive && e.cool > 0.2 && e.cool <= 0.4,
          d: Math.hypot(e.x - w.px, e.y - w.py),
        });
      }
      for (const p of w.pickups) {
        if (!p.taken) sprites.push({ x: p.x, y: p.y, kind: p.kind, hit: false, d: Math.hypot(p.x - w.px, p.y - w.py) });
      }
      sprites.sort((a, b) => b.d - a.d);

      const invDet = 1 / (planeX * dirY - dirX * planeY);
      for (const s of sprites) {
        const sx = s.x - w.px;
        const sy = s.y - w.py;
        const tx = invDet * (dirY * sx - dirX * sy);
        const ty = invDet * (-planeY * sx + planeX * sy);
        if (ty <= 0.1) continue;
        const screenX = Math.floor((W / 2) * (1 + tx / ty));
        const fullH = Math.abs(Math.floor(H / ty));
        const scale = s.kind === "enemy" ? 0.8 : s.kind === "corpse" ? 0.35 : 0.4;
        const sh = fullH * scale;
        const sw = sh * (s.kind === "corpse" ? 1.6 : 0.7);
        const floorY = half + fullH / 2 + bobY;
        const top = floorY - sh;
        const left = Math.floor(screenX - sw / 2);
        const right = Math.floor(screenX + sw / 2);
        const shade = Math.min(0.75, ty / 14);

        for (let x = Math.max(0, left); x < Math.min(W, right); x++) {
          if (ty >= zbuf[x]!) continue;
          const u = (x - left) / Math.max(1, right - left);
          drawSpriteColumn(c, s.kind, s.hit, u, x, top, sh, t, shade, w.time);
        }
      }

      // Weapon: a dark pistol silhouette, kicks on fire.
      if (w.started) {
        const gw = W * 0.16;
        const gh = H * 0.28;
        const kick = w.flash * H * 0.04;
        const gx = W / 2 - gw / 2 + Math.sin(w.bob) * (W / 80);
        const gy = H - gh + kick + Math.abs(Math.cos(w.bob)) * (H / 60);
        c.fillStyle = t.ink;
        c.fillRect(gx + gw * 0.3, gy + gh * 0.35, gw * 0.4, gh);
        c.fillRect(gx + gw * 0.38, gy, gw * 0.24, gh * 0.45);
        c.fillStyle = t.inkMuted;
        c.fillRect(gx + gw * 0.44, gy + gh * 0.05, gw * 0.12, gh * 0.35);
        if (w.flash > 0.4) {
          c.fillStyle = t.warn;
          c.globalAlpha = w.flash;
          const r = gw * 0.3 * w.flash;
          c.beginPath();
          c.arc(gx + gw / 2, gy - r * 0.3, r, 0, Math.PI * 2);
          c.fill();
          c.globalAlpha = 1;
        }
      }

      // Crosshair.
      c.fillStyle = t.ink;
      c.globalAlpha = 0.8;
      c.fillRect(W / 2 - 1, half - 6, 2, 4);
      c.fillRect(W / 2 - 1, half + 2, 2, 4);
      c.fillRect(W / 2 - 6, half - 1, 4, 2);
      c.fillRect(W / 2 + 2, half - 1, 4, 2);
      c.globalAlpha = 1;

      // Hurt tint.
      if (w.hurt > 0) {
        c.fillStyle = t.bad;
        c.globalAlpha = w.hurt * 0.45;
        c.fillRect(0, 0, W, H);
        c.globalAlpha = 1;
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [setPlay]);

  const alive = hud.started && hud.over === "none" && playing;
  const remaining = hud.total - hud.kills;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6">
      <PageHeader
        eyebrow={<Badge>Prototype</Badge>}
        title="Doom clone"
        description="A software raycaster drawn on a canvas, colored from your theme. Click the viewport to play."
        actions={
          <Button variant="secondary" onClick={restart}>
            <RotateCcw />
            Restart
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="flex flex-col gap-4">
          <div
            ref={frameRef}
            className="relative aspect-[16/10] w-full overflow-hidden rounded-surface border bg-surface-sunken shadow-surface"
          >
            <canvas
              ref={canvasRef}
              tabIndex={0}
              aria-label="Game viewport"
              className={cn(
                "size-full outline-none [image-rendering:pixelated]",
                locked ? "cursor-none" : "cursor-crosshair",
              )}
            />

            {/* Overlays. */}
            {!playing && (
              <div
                className="absolute inset-0 flex items-center justify-center bg-ink/40 p-6 backdrop-blur-[2px]"
                onClick={play}
              >
                <Card className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
                  <CardHeader>
                    <CardTitle>
                      {hud.over === "dead" ? "You died" : hud.over === "won" ? "Level cleared" : hud.started ? "Paused" : "E1M1 (sort of)"}
                    </CardTitle>
                    <CardDescription>
                      {hud.over === "dead" && `The demons got you after ${hud.time.toFixed(0)}s. Score ${hud.score}.`}
                      {hud.over === "won" &&
                        `You reached the exit in ${hud.time.toFixed(0)}s with ${hud.kills}/${hud.total} kills. Score ${hud.score}.`}
                      {hud.over === "none" && hud.started && "Paused. Click to keep going."}
                      {hud.over === "none" && !hud.started && "Ten demons, a few pickups and a green door. Click to begin."}
                    </CardDescription>
                  </CardHeader>
                  <CardBody className="flex flex-col gap-3">
                    <Button onClick={play} className="w-full">
                      <Play />
                      {hud.over !== "none" ? "Play again" : hud.started ? "Resume" : "Start"}
                    </Button>
                    <p className="text-center text-xs text-ink-muted">
                      <Kbd keys="esc" /> pauses. Mouse over the view turns you; so do <Kbd>Q</Kbd> <Kbd>E</Kbd> and the arrows.
                    </p>
                  </CardBody>
                </Card>
              </div>
            )}

            {alive && hud.message && (
              <div className="pointer-events-none absolute inset-x-0 top-4 flex justify-center">
                <span className="rounded-control bg-surface/85 px-3 py-1 text-sm font-medium text-ink shadow-surface">
                  {hud.message}
                </span>
              </div>
            )}

            {/* In-viewport HUD strip. */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-3">
              <div className="flex gap-2">
                <Stat label="Health" value={hud.hp} tone={hud.hp > 50 ? "good" : hud.hp > 25 ? "warn" : "bad"} />
                <Stat label="Ammo" value={hud.ammo} tone={hud.ammo > 6 ? "neutral" : "warn"} />
              </div>
              <div className="flex gap-2">
                <Stat label="Kills" value={`${hud.kills}/${hud.total}`} tone="neutral" />
                {showFps && <Stat label="FPS" value={hud.fps} tone="neutral" />}
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Status</CardTitle>
              </CardHeader>
              <CardBody className="flex flex-col gap-3">
                <Field>
                  <div className="flex justify-between text-sm">
                    <FieldLabel>Health</FieldLabel>
                    <span className={cn("tabular-nums", hud.hp <= 25 ? "text-bad" : "text-ink-muted")}>{hud.hp}%</span>
                  </div>
                  <Progress value={hud.hp} />
                </Field>
                <Field>
                  <div className="flex justify-between text-sm">
                    <FieldLabel>Ammo</FieldLabel>
                    <span className="tabular-nums text-ink-muted">{hud.ammo}</span>
                  </div>
                  <Progress value={Math.min(100, (hud.ammo / 48) * 100)} />
                </Field>
                <Separator />
                <div className="flex flex-wrap gap-2 text-sm">
                  <Badge tone={remaining === 0 ? "good" : "bad"}>{remaining} demons left</Badge>
                  <Badge>Score {hud.score}</Badge>
                  <Badge>{hud.time.toFixed(0)}s</Badge>
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Controls</CardTitle>
              </CardHeader>
              <CardBody>
                <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-sm">
                  <dt className="flex gap-1">
                    <Kbd>W</Kbd>
                    <Kbd>A</Kbd>
                    <Kbd>S</Kbd>
                    <Kbd>D</Kbd>
                  </dt>
                  <dd className="text-ink-muted">Move and strafe</dd>
                  <dt className="flex gap-1">
                    <Kbd>Mouse</Kbd>
                    <Kbd>Q</Kbd>
                    <Kbd>E</Kbd>
                  </dt>
                  <dd className="text-ink-muted">Turn</dd>
                  <dt className="flex gap-1">
                    <Kbd>Click</Kbd>
                    <Kbd>Space</Kbd>
                  </dt>
                  <dd className="text-ink-muted">Fire</dd>
                  <dt>
                    <Kbd keys="shift" />
                  </dt>
                  <dd className="text-ink-muted">Run</dd>
                  <dt>
                    <Kbd keys="esc" />
                  </dt>
                  <dd className="text-ink-muted">Pause</dd>
                </dl>
              </CardBody>
            </Card>
          </div>
        </div>

        <div className="flex flex-col gap-4">
          {minimap && (
            <Card>
              <CardHeader>
                <CardTitle>Map</CardTitle>
                <CardDescription>You, the demons, the pickups and the exit.</CardDescription>
              </CardHeader>
              <CardBody>
                <Minimap world={world} tick={hud.time} />
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Settings2 className="size-4" />
                Settings
              </CardTitle>
            </CardHeader>
            <CardBody className="flex flex-col gap-5">
              <Field>
                <FieldLabel>Render resolution</FieldLabel>
                <SegmentedControl
                  aria-label="Render resolution"
                  size="sm"
                  value={res}
                  onValueChange={setRes}
                  options={[
                    { value: "low", label: "240p" },
                    { value: "mid", label: "360p" },
                    { value: "high", label: "540p" },
                  ]}
                />
              </Field>
              <Field>
                <div className="flex justify-between">
                  <FieldLabel>Field of view</FieldLabel>
                  <span className="text-sm tabular-nums text-ink-muted">{fov}°</span>
                </div>
                <Slider min={50} max={110} step={1} value={fov} onValueChange={(v) => setFov(v as number)} />
              </Field>
              <Field>
                <div className="flex justify-between">
                  <FieldLabel>Mouse sensitivity</FieldLabel>
                  <span className="text-sm tabular-nums text-ink-muted">{sens}</span>
                </div>
                <Slider min={10} max={100} step={1} value={sens} onValueChange={(v) => setSens(v as number)} />
              </Field>
              <Separator />
              <label className="flex items-center justify-between gap-3 text-sm">
                <span>Show minimap</span>
                <Switch checked={minimap} onCheckedChange={setMinimap} />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm">
                <span className="flex items-center gap-2">
                  <Gauge className="size-4 text-ink-muted" />
                  Show FPS
                </span>
                <Switch checked={showFps} onCheckedChange={setShowFps} />
              </label>
            </CardBody>
          </Card>

          <Callout tone="info" title="How it's drawn">
            One ray per screen column walks the grid (DDA) and paints a wall slice; sprites are depth-sorted and clipped
            against the wall z-buffer. All colors come from the theme's CSS variables.
          </Callout>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number | string; tone: "good" | "warn" | "bad" | "neutral" }) {
  return (
    <div className="flex flex-col rounded-control bg-surface/85 px-3 py-1.5 shadow-surface backdrop-blur-sm">
      <span className="text-[10px] uppercase tracking-wide text-ink-muted">{label}</span>
      <span
        className={cn(
          "text-lg font-semibold tabular-nums leading-tight",
          tone === "good" && "text-good",
          tone === "warn" && "text-warn",
          tone === "bad" && "text-bad",
          tone === "neutral" && "text-ink",
        )}
      >
        {value}
      </span>
    </div>
  );
}

function drawSpriteColumn(
  c: CanvasRenderingContext2D,
  kind: "enemy" | "corpse" | "health" | "ammo",
  hit: boolean,
  u: number,
  x: number,
  top: number,
  h: number,
  t: Theme,
  shade: number,
  time: number,
) {
  const paint = (y0: number, y1: number, color: string) => {
    c.fillStyle = color;
    c.fillRect(x, top + y0 * h, 1, (y1 - y0) * h + 1);
  };
  const dark = (y0: number, y1: number) => {
    c.fillStyle = `rgb(0 0 0 / ${shade})`;
    c.fillRect(x, top + y0 * h, 1, (y1 - y0) * h + 1);
  };
  const cx = Math.abs(u - 0.5) * 2; // 0 center, 1 edge

  if (kind === "enemy") {
    // Horned blob: head 0..0.35, body 0.3..1, legs taper.
    const body = hit ? t.warn : t.bad;
    if (cx < 0.55 && u > 0.1 && u < 0.9) {
      const headTop = cx < 0.3 ? 0.08 : 0.14;
      paint(headTop, 0.38, body);
    }
    if (cx > 0.55 && cx < 0.85) paint(0.0, 0.14, body); // horns
    const bodyW = 1 - cx * 0.4;
    if (bodyW > 0.6) paint(0.34, 0.86, body);
    if (cx > 0.3 && cx < 0.75) paint(0.84, 1, body); // legs
    // Eyes.
    if (cx > 0.18 && cx < 0.38) paint(0.2, 0.26, t.warn);
    // Belly stripe.
    if (cx < 0.25) paint(0.5, 0.8, t.ink);
    if (cx < 0.55 && u > 0.1 && u < 0.9) dark(cx < 0.3 ? 0.08 : 0.14, 0.38);
    if (bodyW > 0.6) dark(0.34, 1);
  } else if (kind === "corpse") {
    if (cx < 0.95) paint(0.6, 1, t.bad);
    if (cx < 0.95) dark(0.6, 1);
  } else if (kind === "health") {
    const bob = Math.sin(time * 3) * 0.05;
    if (cx < 0.9) paint(0.3 + bob, 1 + bob, t.raised);
    // Red cross.
    if (cx < 0.22) paint(0.4 + bob, 0.9 + bob, t.bad);
    if (cx < 0.7) paint(0.58 + bob, 0.72 + bob, t.bad);
    if (cx < 0.9) dark(0.3 + bob, 1 + bob);
  } else {
    const bob = Math.sin(time * 3 + 1) * 0.05;
    if (cx < 0.8) paint(0.5 + bob, 1 + bob, t.inkMuted);
    if (cx < 0.5) paint(0.6 + bob, 0.9 + bob, t.warn);
    if (cx < 0.8) dark(0.5 + bob, 1 + bob);
  }
}

function Minimap({ world, tick }: { world: { current: World }; tick: number }) {
  void tick; // re-render on each HUD tick
  const w = world.current;
  const cell = 100 / MAP_W;
  return (
    <div className="relative aspect-[22/20] w-full overflow-hidden rounded-control bg-surface-sunken">
      <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} className="absolute inset-0 size-full">
        {MAP.map((row, y) =>
          row.map((v, x) =>
            v === 0 ? null : (
              <rect
                key={`${x}-${y}`}
                x={x}
                y={y}
                width={1}
                height={1}
                className={cn(
                  v === 4 ? "fill-good" : v === 3 ? "fill-accent" : v === 2 ? "fill-ink-muted" : "fill-ink/60",
                )}
              />
            ),
          ),
        )}
        {w.pickups
          .filter((p) => !p.taken)
          .map((p, i) => (
            <circle key={`p${i}`} cx={p.x} cy={p.y} r={0.25} className={p.kind === "health" ? "fill-good" : "fill-warn"} />
          ))}
        {w.enemies.map((e, i) =>
          e.alive ? (
            <circle key={`e${i}`} cx={e.x} cy={e.y} r={0.3} className="fill-bad" />
          ) : (
            <circle key={`e${i}`} cx={e.x} cy={e.y} r={0.2} className="fill-bad/40" />
          ),
        )}
        <g transform={`translate(${w.px} ${w.py}) rotate(${(w.angle * 180) / Math.PI})`}>
          <polygon points="0.45,0 -0.3,-0.3 -0.15,0 -0.3,0.3" className="fill-accent" />
        </g>
      </svg>
      <span className="absolute right-2 bottom-1 text-[10px] text-ink-muted" style={{ fontSize: cell > 4 ? 10 : 9 }}>
        {MAP_W}×{MAP_H}
      </span>
    </div>
  );
}
