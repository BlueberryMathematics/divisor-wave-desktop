import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { PlotToolbar, type Tool } from "./plot-toolbar";
import type { Colormap } from "@/lib/divisor";
import type { Grid } from "@/lib/grid";

type Three = typeof import("three/webgpu");

export interface GpuView {
  mode: "2d" | "3d";
  colormap: Colormap;
  height: number;
  lighting: boolean;
  elev: number;
  azim: number;
  trueAspect?: boolean;
  /** Light brightness multiplier (1 = default). */
  lightStrength?: number;
  /** Light direction around the surface in degrees, matplotlib's LightSource azdeg. */
  lightAzim?: number;
  /** Light height above the floor in degrees. */
  lightElev?: number;
  /** 0 = matte, 1 = glossy. */
  shine?: number;
  /** Draw the level line and cross-sections under the mouse. */
  hoverContours?: boolean;
  /** Box, grid lines, ticks and axis names (default on). */
  axes?: boolean;
  /** Green's theorem disks to draw on the surface: green for flux 0, orange otherwise. */
  rings?: { n: number; eps: number; tone: "zero" | "count" | "bad"; count?: number }[];
}

/** Fractional index of v along a grid axis: evenly spaced, or the given sample positions. */
function fracIndex(v: number, lo: number, hi: number, n: number, at?: number[]) {
  if (!at) return Math.min(n - 1, Math.max(0, ((v - lo) / (hi - lo || 1)) * (n - 1)));
  let a = 0;
  let b = at.length - 1;
  if (v <= (at[0] ?? v)) return 0;
  if (v >= (at[b] ?? v)) return b;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if ((at[m] ?? 0) <= v) a = m;
    else b = m;
  }
  const p = at[a] ?? 0;
  const q = at[b] ?? 1;
  return a + (v - p) / (q - p || 1);
}

/** Rings are two tones, a core inside a contrasting rim, since no single hue stands out on every
 * colormap: white with a black rim means no zeros, black with a white rim means some. */
const RING_TONES = {
  zero: { core: 0xffffff, rim: 0x000000 },
  count: { core: 0x000000, rim: 0xffffff },
  bad: { core: 0x9ca3af, rim: 0x000000 },
} as const;

type DragMode = "orbit" | "pan" | "zoom";

/** Where the mouse is on the surface, for the readout. */
interface Probe {
  x: number;
  y: number;
  w: number;
  left: number;
  top: number;
}

export interface GpuPlotHandle {
  /** The current view as a PNG at `scale` x the on-screen size, title included. */
  snapshot: (scale?: number) => Promise<Blob>;
  /** Camera position xyz then orbit target xyz, as saved with a gallery plot. */
  camera: () => number[];
}

interface GpuPlotProps {
  grid: Grid;
  view: GpuView;
  /** A saved camera to open at instead of elev/azim. Applied when it changes. */
  camera?: number[] | null;
  /** Called once a new grid has been drawn. */
  onDrawn?: (grid: Grid) => void;
  /** Extra toolbar buttons, shown as the last group. */
  tools?: Tool[];
  className?: string;
}

const BOX = 5; // matplotlib's set_box_aspect((5, 5, height))

function niceTicks(lo: number, hi: number, count = 5): number[] {
  const span = hi - lo;
  if (!(span > 0)) return [lo];
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => span / s <= count + 1) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step)
    out.push(Number(v.toPrecision(12)));
  return out;
}

function fmt(v: number, log: boolean): string {
  if (log) {
    const s = v < 0 ? "-" : "";
    const a = Math.abs(v);
    return a < 3 ? `${s}${Number((10 ** a - 1).toPrecision(3))}` : `${s}1e${a.toFixed(1)}`;
  }
  return Math.abs(v) >= 1e4 || (Math.abs(v) < 1e-3 && v !== 0)
    ? v.toExponential(1)
    : String(Number(v.toPrecision(4)));
}

function label(T: Three, text: string, px = 34, color = "#c9ced8", bg?: string) {
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d") as CanvasRenderingContext2D;
  const font = `${bg ? "600 " : ""}${px}px system-ui, sans-serif`;
  ctx.font = font;
  const pad = bg ? px * 0.35 : 4;
  c.width = Math.ceil(ctx.measureText(text).width + 2 * pad);
  c.height = Math.ceil(px * 1.3);
  if (bg) {
    // A pill behind the text, so it reads over any colormap.
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(0, 0, c.width, c.height, c.height / 2);
    ctx.fill();
  }
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = "middle";
  ctx.fillText(text, pad, c.height / 2);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  const s = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  const h = 0.28 * (px / 34);
  s.scale.set((h * c.width) / c.height, h, 1);
  s.renderOrder = 10;
  return s;
}

type Scene = InstanceType<Three["Scene"]>;

function addLights(T: Three, scene: Scene, view: GpuView) {
  const bright = view.lightStrength ?? 1;
  scene.add(new T.HemisphereLight(0xffffff, 0x404050, 1.4 * bright));
  const sun = new T.DirectionalLight(0xffffff, 2.2 * bright);
  // matplotlib's azdeg is clockwise from north (+y); elevation is up from the floor.
  const az = ((90 - (view.lightAzim ?? 315)) * Math.PI) / 180;
  const el = ((view.lightElev ?? 45) * Math.PI) / 180;
  sun.position.set(10 * Math.cos(el) * Math.cos(az), 10 * Math.cos(el) * Math.sin(az), 10 * Math.sin(el));
  scene.add(sun);
}

/** The colormap as linear RGB for W values over [lo, hi]. */
function colorizer(grid: Grid, cmap: Colormap, lo: number, hi: number) {
  const lut = grid.luts[cmap];
  const toLin = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    toLin[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }
  return (w: number, out: Float32Array, k: number) => {
    const t = hi > lo ? Math.min(1, Math.max(0, (w - lo) / (hi - lo))) : 0;
    const li = Math.round(t * 255) * 3;
    out[3 * k] = toLin[lut[li] ?? 0] ?? 0;
    out[3 * k + 1] = toLin[lut[li + 1] ?? 0] ?? 0;
    out[3 * k + 2] = toLin[lut[li + 2] ?? 0] ?? 0;
  };
}

/** A curve as a thin tube (WebGPU lines are always 1px), colored per sample. Rings follow the curve by
 * parallel transport, so the tube doesn't twist at sharp turns. */
function tube(T: Three, P: Float32Array, C: Float32Array, n: number, radius: number) {
  const sides = 6;
  const pos = new Float32Array(n * sides * 3);
  const col = new Float32Array(n * sides * 3);
  let nx0 = 0;
  let ny0 = 0;
  let nz0 = 1;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    let tx = (P[3 * b] ?? 0) - (P[3 * a] ?? 0);
    let ty = (P[3 * b + 1] ?? 0) - (P[3 * a + 1] ?? 0);
    let tz = (P[3 * b + 2] ?? 0) - (P[3 * a + 2] ?? 0);
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl;
    ty /= tl;
    tz /= tl;
    // Previous normal with its tangent part removed; a new one when that leaves nothing.
    let d = nx0 * tx + ny0 * ty + nz0 * tz;
    let mx = nx0 - d * tx;
    let my = ny0 - d * ty;
    let mz = nz0 - d * tz;
    let ml = Math.hypot(mx, my, mz);
    if (ml < 1e-6) {
      [mx, my, mz] = Math.abs(tz) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      d = mx * tx + my * ty + mz * tz;
      mx -= d * tx;
      my -= d * ty;
      mz -= d * tz;
      ml = Math.hypot(mx, my, mz) || 1;
    }
    nx0 = mx / ml;
    ny0 = my / ml;
    nz0 = mz / ml;
    const bx = ty * nz0 - tz * ny0;
    const by = tz * nx0 - tx * nz0;
    const bz = tx * ny0 - ty * nx0;
    for (let k = 0; k < sides; k++) {
      const ang = (k / sides) * 2 * Math.PI;
      const c = Math.cos(ang) * radius;
      const sn = Math.sin(ang) * radius;
      const v = i * sides + k;
      pos[3 * v] = (P[3 * i] ?? 0) + c * nx0 + sn * bx;
      pos[3 * v + 1] = (P[3 * i + 1] ?? 0) + c * ny0 + sn * by;
      pos[3 * v + 2] = (P[3 * i + 2] ?? 0) + c * nz0 + sn * bz;
      col[3 * v] = C[3 * i] ?? 0;
      col[3 * v + 1] = C[3 * i + 1] ?? 0;
      col[3 * v + 2] = C[3 * i + 2] ?? 0;
    }
  }
  const idx = new Uint32Array((n - 1) * sides * 6);
  let m = 0;
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < sides; k++) {
      const a = i * sides + k;
      const b = i * sides + ((k + 1) % sides);
      idx.set([a, b, b + sides, a, b + sides, a + sides], m);
      m += 6;
    }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(pos, 3));
  geo.setAttribute("color", new T.BufferAttribute(col, 3));
  geo.setIndex(new T.BufferAttribute(idx, 1));
  return new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true }));
}

/** Curves, spheres and disks: the backend's positions scaled into the plot box, with the axes the
 * matplotlib render draws around them. Returns the framing the camera needs. */
function drawShape(T: Three, scene: Scene, grid: Grid, view: GpuView) {
  const { nx, ny, W } = grid;
  const X = grid.X as Float32Array;
  const Y = grid.Y as Float32Array;
  const Z = grid.Z as Float32Array;
  const n = nx * ny;
  const [ax, ay, az] = grid.aspect ?? [1, 1, 1];
  const frame = grid.frame ?? "box";
  const is3d = frame === "box";
  const [x0, x1] = grid.x;
  const [y0, y1] = grid.y;
  const [z0, z1] = grid.z;
  const bx = BOX * ax;
  const by = BOX * ay;
  const zh = is3d ? BOX * az * (grid.lift ? view.height : 1) : 0;
  // Polar axes sit on the origin; everything else on the middle of its range.
  let R = 0;
  if (frame === "polar") for (let k = 0; k < n; k++) R = Math.max(R, Math.hypot(X[k] ?? 0, Y[k] ?? 0));
  R = R || 1;
  const toX =
    frame === "polar" ? (x: number) => (x * BOX) / (2 * R) : (x: number) => (x - (x0 + x1) / 2) * (bx / (x1 - x0 || 1));
  const toY =
    frame === "polar" ? (y: number) => (y * BOX) / (2 * R) : (y: number) => (y - (y0 + y1) / 2) * (by / (y1 - y0 || 1));
  const toZ = (z: number) => (is3d ? (z - z0) * (zh / (z1 - z0 || 1)) : 0);
  const [lo, hi] = grid.c ?? grid.z;
  const paint = colorizer(grid, view.colormap, lo, hi);
  const P = new Float32Array(n * 3);
  const C = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) {
    P[3 * k] = toX(X[k] ?? 0);
    P[3 * k + 1] = toY(Y[k] ?? 0);
    P[3 * k + 2] = toZ(Z[k] ?? 0);
    paint(W[k] ?? 0, C, k);
  }
  if (grid.shape === "curve") {
    scene.add(tube(T, P, C, n, is3d ? 0.03 : 0.022));
  } else {
    const idx = new Uint32Array((nx - 1) * (ny - 1) * 6);
    let m = 0;
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i;
        idx.set([a, a + 1, a + nx + 1, a, a + nx + 1, a + nx], m);
        m += 6;
      }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.BufferAttribute(P, 3));
    geo.setAttribute("color", new T.BufferAttribute(C, 3));
    geo.setIndex(new T.BufferAttribute(idx, 1));
    const lit = grid.lit || (is3d && view.lighting);
    if (lit) geo.computeVertexNormals();
    const mat = lit
      ? new T.MeshStandardMaterial({
          vertexColors: true,
          side: T.DoubleSide,
          roughness: 1 - 0.85 * (view.shine ?? 0.45),
          metalness: 0,
        })
      : new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
    scene.add(new T.Mesh(geo, mat));
    if (lit) addLights(T, scene, view);
  }

  const lines: number[] = [];
  const seg = (a: number[], b: number[]) => lines.push(...a, ...b);
  const put = (text: string, p: [number, number, number], px?: number) => {
    if (view.axes === false) return;
    const sp = label(T, text, px);
    sp.position.set(...p);
    scene.add(sp);
  };
  const [xName, yName, zName] = grid.axes ?? ["x", "y", "z"];
  const circle = (r: number, z: number) => {
    for (let i = 0; i < 128; i++) {
      const a = (i / 128) * 2 * Math.PI;
      const b = ((i + 1) / 128) * 2 * Math.PI;
      seg([toX(r * Math.cos(a)), toY(r * Math.sin(a)), z], [toX(r * Math.cos(b)), toY(r * Math.sin(b)), z]);
    }
  };
  const ring = grid.ring;
  if (ring) {
    // Re z marked around the ring, the band's edges as circles; x/y ticks would mean nothing here.
    const at = (r: number, a: number, z: number): [number, number, number] => [
      toX(r * Math.cos(a)),
      toY(r * Math.sin(a)),
      z,
    ];
    for (const r of [ring.inner, ring.outer])
      for (let i = 0; i < 128; i++) {
        const a = (i / 128) * 2 * Math.PI;
        const b = ((i + 1) / 128) * 2 * Math.PI;
        seg(at(r, a, 0.01), at(r, b, 0.01));
      }
    ring.angles.forEach((a, i) => {
      seg(at(ring.inner, a, 0.01), at(ring.outer, a, 0.01));
      put(ring.labels[i] ?? "", at(ring.outer * 1.12, a, 0));
    });
    if (is3d) {
      const zt = niceTicks(z0, z1, 6);
      const bx0 = toX(ring.outer * 1.25);
      for (const z of zt) put(fmt(z, false), [bx0, 0, toZ(z)]);
      seg([bx0 - 0.2, 0, 0], [bx0 - 0.2, 0, zh]);
      put(zName, [bx0, 0, zh + 0.35], 38);
    }
    put("Re z around · Im z across", [0, toY(-ring.outer) - 0.7, 0], 30);
  } else if (frame === "polar") {
    // Rings at round radii, spokes every 30 degrees, angles around the rim.
    const rt = niceTicks(0, R, 4).filter((r) => r > 0 && r <= R * 1.001);
    for (const r of [...rt, R]) circle(r, 0.01);
    for (let deg = 0; deg < 360; deg += 30) {
      const a = (deg * Math.PI) / 180;
      seg([0, 0, 0.01], [toX(R * Math.cos(a)), toY(R * Math.sin(a)), 0.01]);
      put(`${deg}°`, [toX(1.1 * R * Math.cos(a)), toY(1.1 * R * Math.sin(a)), 0]);
    }
    for (const r of rt) put(fmt(r, false), [toX(r * Math.cos(Math.PI / 12)), toY(r * Math.sin(Math.PI / 12)), 0], 26);
  } else {
    const ax0 = -bx / 2;
    const ax1 = bx / 2;
    const ay0 = -by / 2;
    const ay1 = by / 2;
    const xt = niceTicks(x0, x1);
    const yt = niceTicks(y0, y1);
    seg([ax0, ay0, 0], [ax1, ay0, 0]);
    seg([ax1, ay0, 0], [ax1, ay1, 0]);
    seg([ax1, ay1, 0], [ax0, ay1, 0]);
    seg([ax0, ay1, 0], [ax0, ay0, 0]);
    if (is3d) {
      const zt = niceTicks(z0, z1, 6);
      for (const z of zt) {
        seg([ax0, ay1, toZ(z)], [ax1, ay1, toZ(z)]);
        seg([ax0, ay0, toZ(z)], [ax0, ay1, toZ(z)]);
        put(fmt(z, false), [ax1 + 0.35, ay1 + 0.1, toZ(z)]);
      }
      for (const x of xt) seg([toX(x), ay1, 0], [toX(x), ay1, zh]);
      for (const y of yt) seg([ax0, toY(y), 0], [ax0, toY(y), zh]);
      seg([ax0, ay1, 0], [ax0, ay1, zh]);
      seg([ax1, ay1, 0], [ax1, ay1, zh]);
      seg([ax0, ay0, 0], [ax0, ay0, zh]);
      put(zName, [ax1 + 0.55, ay1 + 0.2, zh + 0.35], 38);
    } else {
      // Flat: faint grid lines across the plot.
      for (const x of xt) seg([toX(x), ay0, -0.01], [toX(x), ay1, -0.01]);
      for (const y of yt) seg([ax0, toY(y), -0.01], [ax1, toY(y), -0.01]);
    }
    for (const x of xt) put(fmt(x, false), [toX(x), ay0 - 0.32, 0]);
    for (const y of yt) put(fmt(y, grid.log && !is3d), [is3d ? ax1 + 0.42 : ax0 - 0.45, toY(y), 0]);
    put(xName, [0, ay0 - 0.85, 0], 38);
    put(yName, is3d ? [ax1 + 1.6, 0, 0] : [ax0 - 1.3, 0, 0], 38);
  }
  const lg = new T.BufferGeometry();
  lg.setAttribute("position", new T.BufferAttribute(new Float32Array(lines), 3));
  if (view.axes !== false)
    scene.add(new T.LineSegments(lg, new T.LineBasicMaterial({ color: 0x8a8f99, transparent: true, opacity: 0.42 })));
  // Flat plots report their extent with room for the labels, so the camera can fit them to the canvas.
  const reach = frame === "polar" ? BOX * 1.3 : 0;
  return {
    is3d,
    zh,
    big: Math.max(bx, by, zh),
    w: reach || bx + 2.4,
    h: reach || by + 1.8,
  };
}

/** The GPU renderer: the backend's grid drawn with three.js on WebGPU, falling back to WebGL2. */
export const GpuPlot = forwardRef<GpuPlotHandle, GpuPlotProps>(
  function GpuPlot({ grid, view, camera, onDrawn, tools, className }, ref) {
    const host = useRef<HTMLDivElement>(null);
    const state = useRef<{
      T: Three;
      renderer: InstanceType<Three["WebGPURenderer"]>;
      scene: InstanceType<Three["Scene"]>;
      camera: InstanceType<Three["PerspectiveCamera"]> | InstanceType<Three["OrthographicCamera"]>;
      controls: { update: () => void; dispose: () => void };
    } | null>(null);
    const [backend, setBackend] = useState<string>("");
    const [error, setError] = useState<string | null>(null);

    const drawnCb = useRef(onDrawn);
    drawnCb.current = onDrawn;
    const drawn = useRef<Grid | null>(null);

    const takeSnapshot = async (scale = 2): Promise<Blob> => {
      const s = state.current;
      if (!s) throw new Error("Nothing rendered yet");
      const { T, renderer, scene, camera } = s;
      const size = renderer.getSize(new T.Vector2());
      const w = Math.round(size.x * scale);
      const h = Math.round(size.y * scale);
      const rt = new T.RenderTarget(w, h, { samples: 4 });
      rt.texture.colorSpace = T.SRGBColorSpace;
      renderer.setRenderTarget(rt);
      await renderer.renderAsync(scene, camera);
      const px = (await renderer.readRenderTargetPixelsAsync(rt, 0, 0, w, h)) as Uint8Array;
      renderer.setRenderTarget(null);
      rt.dispose();
      const titleH = Math.round(44 * scale);
      const out = document.createElement("canvas");
      out.width = w;
      out.height = h + titleH;
      const ctx = out.getContext("2d") as CanvasRenderingContext2D;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, out.width, out.height);
      const img = ctx.createImageData(w, h);
      const flip = !(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend;
      for (let y = 0; y < h; y++) {
        const src = (flip ? h - 1 - y : y) * w * 4;
        img.data.set(px.subarray(src, src + w * 4), y * w * 4);
      }
      ctx.putImageData(img, 0, titleH);
      ctx.fillStyle = "#e6e8ee";
      let font = Math.round(18 * scale);
      ctx.font = `${font}px system-ui, sans-serif`;
      const fit = ctx.measureText(grid.title).width;
      if (fit > w * 0.94) {
        font = Math.max(8, Math.floor((font * w * 0.94) / fit));
        ctx.font = `${font}px system-ui, sans-serif`;
      }
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(grid.title, w / 2, titleH / 2);
      return new Promise<Blob>((ok, bad) =>
        out.toBlob((b) => (b ? ok(b) : bad(new Error("PNG encode failed"))), "image/png"),
      );
};

    useImperativeHandle(ref, () => ({
      camera: () => {
        const s = state.current;
        if (!s) return [];
        const t = (s.controls as unknown as { target: { x: number; y: number; z: number } }).target;
        const p = s.camera.position;
        return [p.x, p.y, p.z, t.x, t.y, t.z].map((v) => Number(v.toFixed(4)));
      },
      snapshot: takeSnapshot,
    }));

    // Renderer, camera and controls live as long as the component.
    useEffect(() => {
      let disposed = false;
      let cleanup = () => {};
      (async () => {
        try {
          const T = await import("three/webgpu");
          const { OrbitControls } = await import("three/addons/controls/OrbitControls.js");
          const el = host.current;
          if (!el || disposed) return;
          const renderer = new T.WebGPURenderer({ antialias: true });
          await renderer.init();
          if (disposed) return renderer.dispose();
          renderer.setPixelRatio(window.devicePixelRatio);
          renderer.setClearColor(0x000000, 1);
          el.appendChild(renderer.domElement);
          Object.assign(renderer.domElement.style, { display: "block", position: "absolute", inset: "0" });
          const scene = new T.Scene();
          const camera = new T.PerspectiveCamera(28, 1, 0.05, 500);
          camera.up.set(0, 0, 1);
          const controls = new OrbitControls(camera, renderer.domElement);
          controls.enableDamping = true;
          const resize = () => {
            const w = el.clientWidth;
            const h = el.clientHeight || Math.round(w * 0.62);
            renderer.setSize(w, h, false);
            renderer.domElement.style.width = "100%";
            renderer.domElement.style.height = el.clientHeight ? "100%" : `${h}px`;
            if ("aspect" in camera) {
              camera.aspect = w / h;
              camera.updateProjectionMatrix();
            }
          };
          // The canvas stretches with CSS while the sidebar animates; the GPU buffer is resized once it settles.
          let settle: ReturnType<typeof setTimeout> | undefined;
          const ro = new ResizeObserver(() => {
            clearTimeout(settle);
            settle = setTimeout(resize, 150);
          });
          ro.observe(el);
          resize();
          state.current = { T, renderer, scene, camera, controls };
          setBackend(
            (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? "WebGPU" : "WebGL2",
          );
          renderer.setAnimationLoop(() => {
            const s = state.current;
            if (!s) return;
            s.controls.update();
            renderer.render(s.scene, s.camera);
          });
          cleanup = () => {
            ro.disconnect();
            clearTimeout(settle);
            renderer.setAnimationLoop(null);
            controls.dispose();
            renderer.dispose();
            renderer.domElement.remove();
            state.current = null;
          };
          setReady((n) => n + 1);
        } catch (e) {
          setError(String(e));
        }
      })();
      return () => {
        disposed = true;
        cleanup();
      };
    }, []);

    const [ready, setReady] = useState(0);
    const lastMode = useRef<string>("");
    const lastFit = useRef(0);
    const home = useRef<() => void>(() => {});
    const [drag, setDrag] = useState<DragMode>("orbit");
    const [spin, setSpin] = useState(false);
    const [probe, setProbe] = useState<Probe | null>(null);
    // What the hover handler needs from the last draw.
    const surface = useRef<{
      mesh: InstanceType<Three["Mesh"]>;
      overlay: InstanceType<Three["Group"]>;
      nx: number;
      ny: number;
      W: Float32Array | number[];
      gx: (i: number) => number;
      gy: (j: number) => number;
      toX: (x: number) => number;
      toY: (y: number) => number;
      toZ: (z: number) => number;
    } | null>(null);

    // Rebuild the scene when the grid or the view changes; keep the camera unless the mode changed.
    useEffect(() => {
      const s = state.current;
      if (!s || !ready) return;
      const { T, scene } = s;
      scene.traverse((o) => {
        const m = o as {
          geometry?: { dispose: () => void };
          material?: { dispose: () => void; map?: { dispose: () => void } };
        };
        m.geometry?.dispose();
        m.material?.map?.dispose();
        m.material?.dispose();
      });
      scene.clear();

      // Camera: matplotlib's elev/azim on first show, a mode switch or the proportions toggle. A new
      // grid otherwise keeps the user's angle and zoom; a longer or shorter floor only rescales the distance.
      const finish = (is3d: boolean, zh: number, d: number, framing: string) => {
        const orbit = s.controls as unknown as { target: InstanceType<Three["Vector3"]> };
        if (lastMode.current === framing && lastFit.current > 0 && d !== lastFit.current) {
          const off = s.camera.position.clone().sub(orbit.target).multiplyScalar(d / lastFit.current);
          s.camera.position.copy(orbit.target.clone().add(off));
          s.controls.update();
        }
        lastFit.current = d;
        home.current = () => {
          const el = (view.elev * Math.PI) / 180;
          const az = (view.azim * Math.PI) / 180;
          const target = new T.Vector3(0, 0, zh / 2);
          const dir = is3d
            ? new T.Vector3(Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el))
            : new T.Vector3(0, -0.0001, 1);
          s.camera.position.copy(target.clone().addScaledVector(dir, d));
          (
            s.controls as unknown as { target: InstanceType<Three["Vector3"]>; enableRotate: boolean }
          ).target.copy(target);
          (s.controls as unknown as { enableRotate: boolean }).enableRotate = is3d;
          s.camera.lookAt(target);
        };
        if (lastMode.current !== framing) {
          lastMode.current = framing;
          home.current();
        }
        if (drawn.current !== grid) {
          drawn.current = grid;
          const g = grid;
          requestAnimationFrame(() => requestAnimationFrame(() => drawnCb.current?.(g)));
        }
      };
      const cam = s.camera as unknown as { fov: number; aspect: number };
      const hfov = 2 * Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect);

      if (grid.kind === "shape") {
        surface.current = null;
        const f = drawShape(T, scene, grid, view);
        const vfov = (cam.fov * Math.PI) / 180;
        const flat = Math.max(f.w / 2 / Math.tan(hfov / 2), f.h / 2 / Math.tan(vfov / 2));
        finish(f.is3d, f.zh, f.is3d ? Math.max(15, 2.1 * f.big) : flat, `shape:${grid.frame}`);
        return;
      }

      const { nx, ny, W, G } = grid;
      const [x0, x1] = grid.x;
      const [y0, y1] = grid.y;
      const [z0, z1] = grid.z;
      const is3d = view.mode === "3d";
      const span = Math.max(x1 - x0, y1 - y0);
      // True proportions: the floor keeps the region's width:depth (capped at 8:1), depth stays BOX.
      const ratio = Math.min(8, Math.max(1 / 8, (x1 - x0) / (y1 - y0 || 1)));
      const sx = is3d ? (BOX * (view.trueAspect ? ratio : 1)) / (x1 - x0) : BOX / span;
      const sy = is3d ? BOX / (y1 - y0) : BOX / span;
      // Same lift as the backend's: a long floor would otherwise flatten the surface.
      const zh = is3d ? view.height * (view.trueAspect ? Math.max(1, ratio / 2.5) : 1) : 0;
      const zs = z1 > z0 ? zh / (z1 - z0) : 0;
      const toX = (x: number) => (x - (x0 + x1) / 2) * sx;
      const toY = (y: number) => (y - (y0 + y1) / 2) * sy;
      const toZ = (z: number) => (z - z0) * zs;

      const lut = grid.luts[view.colormap];
      const toLin = new Float32Array(256);
      for (let i = 0; i < 256; i++) {
        const c = i / 255;
        toLin[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      }
      // Pole detail sends its own uneven sample positions.
      const gx = (i: number) => grid.xs?.[i] ?? x0 + ((x1 - x0) * i) / Math.max(1, nx - 1);
      const gy = (j: number) => grid.ys?.[j] ?? y0 + ((y1 - y0) * j) / Math.max(1, ny - 1);
      const pos = new Float32Array(nx * ny * 3);
      const col = new Float32Array(nx * ny * 3);
      for (let j = 0; j < ny; j++) {
        const y = gy(j);
        for (let i = 0; i < nx; i++) {
          const k = j * nx + i;
          const x = gx(i);
          const w = W[k] ?? 0;
          pos[3 * k] = toX(x);
          pos[3 * k + 1] = toY(y);
          pos[3 * k + 2] = toZ(w);
          const t =
            G && is3d ? Math.min(1, Math.max(0, (G[k] ?? 0) / 2)) : z1 > z0 ? (w - z0) / (z1 - z0) : 0;
          const li = Math.round(Math.min(1, Math.max(0, t)) * 255) * 3;
          col[3 * k] = toLin[lut[li] ?? 0] ?? 0;
          col[3 * k + 1] = toLin[lut[li + 1] ?? 0] ?? 0;
          col[3 * k + 2] = toLin[lut[li + 2] ?? 0] ?? 0;
        }
      }
      const idx = new Uint32Array((nx - 1) * (ny - 1) * 6);
      let n = 0;
      for (let j = 0; j < ny - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          const a = j * nx + i;
          idx.set([a, a + 1, a + nx + 1, a, a + nx + 1, a + nx], n);
          n += 6;
        }
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.BufferAttribute(pos, 3));
      geo.setAttribute("color", new T.BufferAttribute(col, 3));
      geo.setIndex(new T.BufferAttribute(idx, 1));
      const lit = is3d && view.lighting;
      if (lit) geo.computeVertexNormals();
      const mat = lit
        ? new T.MeshStandardMaterial({
            vertexColors: true,
            side: T.DoubleSide,
            roughness: 1 - 0.85 * (view.shine ?? 0.45),
            metalness: 0,
          })
        : new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
      const mesh = new T.Mesh(geo, mat);
      scene.add(mesh);
      if (lit) addLights(T, scene, view);
      const overlay = new T.Group();
      scene.add(overlay);
      surface.current = { mesh, overlay, nx, ny, W, gx, gy, toX, toY, toZ };

      // Green's theorem disks, traced on the surface just above it.
      if (view.rings?.length) {
        const height = (x: number, y: number) => {
          const fi = fracIndex(x, x0, x1, nx, grid.xs);
          const fj = fracIndex(y, y0, y1, ny, grid.ys);
          const i = Math.min(nx - 2, Math.floor(fi));
          const j = Math.min(ny - 2, Math.floor(fj));
          const a = fi - i;
          const b = fj - j;
          const w = (ii: number, jj: number) => W[jj * nx + ii] ?? 0;
          return (
            (1 - a) * (1 - b) * w(i, j) + a * (1 - b) * w(i + 1, j) + (1 - a) * b * w(i, j + 1) + a * b * w(i + 1, j + 1)
          );
        };
        const lift = is3d ? 0.02 : 0.03;
        for (const r of view.rings) {
          if (r.n - r.eps < x0 || r.n + r.eps > x1 || -r.eps < y0 || r.eps > y1) continue;
          const pts: InstanceType<Three["Vector3"]>[] = [];
          let top = 0;
          for (let t = 0; t < 96; t++) {
            const th = (t / 96) * 2 * Math.PI;
            const x = r.n + r.eps * Math.cos(th);
            const y = r.eps * Math.sin(th);
            const z = is3d ? toZ(height(x, y)) + lift : lift;
            top = Math.max(top, z);
            pts.push(new T.Vector3(toX(x), toY(y), z));
          }
          // A tube, not a line: WebGPU lines are always 1px.
          const curve = new T.CatmullRomCurve3(pts, true);
          const w = 0.018 * Math.max(1, sx * r.eps * 2);
          const tone = RING_TONES[r.tone];
          // The rim is a fatter tube around the core; it skips the depth buffer so the core draws over it.
          const rim = new T.Mesh(
            new T.TubeGeometry(curve, 96, w * 1.45, 6, true),
            new T.MeshBasicMaterial({ color: tone.rim, depthWrite: false }),
          );
          const core = new T.Mesh(new T.TubeGeometry(curve, 96, w, 6, true), new T.MeshBasicMaterial({ color: tone.core }));
          rim.renderOrder = 6;
          core.renderOrder = 7;
          scene.add(rim, core);
          const tag =
            r.tone === "count"
              ? label(T, String(r.n), 15, "#ffffff", "rgba(0,0,0,0.92)")
              : label(T, String(r.n), 15, "#111111", "rgba(255,255,255,0.94)");
          tag.position.set(toX(r.n), toY(r.eps) + 0.05, top + 0.08);
          scene.add(tag);
        }
      }

      // Axes: the box, grid lines on the back panes, tick labels, titles.
      const ax0 = toX(x0);
      const ax1 = toX(x1);
      const ay0 = toY(y0);
      const ay1 = toY(y1);
      const lines: number[] = [];
      const seg = (a: number[], b: number[]) => lines.push(...a, ...b);
      const xt = niceTicks(x0, x1);
      const yt = niceTicks(y0, y1);
      const zt = is3d ? niceTicks(z0, z1, 6) : [];
      const pane = 0.42;
      const floor = is3d ? 0 : 0.01;
      seg([ax0, ay0, floor], [ax1, ay0, floor]);
      seg([ax1, ay0, floor], [ax1, ay1, floor]);
      seg([ax1, ay1, floor], [ax0, ay1, floor]);
      seg([ax0, ay1, floor], [ax0, ay0, floor]);
      if (is3d) {
        for (const x of xt) seg([toX(x), ay1, 0], [toX(x), ay1, zh]);
        for (const y of yt) seg([ax0, toY(y), 0], [ax0, toY(y), zh]);
        for (const z of zt) {
          seg([ax0, ay1, toZ(z)], [ax1, ay1, toZ(z)]);
          seg([ax0, ay0, toZ(z)], [ax0, ay1, toZ(z)]);
        }
        seg([ax0, ay1, 0], [ax0, ay1, zh]);
        seg([ax1, ay1, 0], [ax1, ay1, zh]);
        seg([ax0, ay0, 0], [ax0, ay0, zh]);
      }
      const lg = new T.BufferGeometry();
      lg.setAttribute("position", new T.BufferAttribute(new Float32Array(lines), 3));
      if (view.axes !== false)
        scene.add(
          new T.LineSegments(
            lg,
            new T.LineBasicMaterial({ color: 0x8a8f99, transparent: true, opacity: pane }),
          ),
        );
      // A long floor puts the camera farther back, so labels and their gaps grow with it.
      const k = is3d && view.trueAspect ? Math.max(1, ratio / 2) : 1;
      const put = (text: string, p: [number, number, number], px?: number) => {
        if (view.axes === false) return;
        const s = label(T, text, px);
        s.scale.multiplyScalar(k);
        s.position.set(...p);
        scene.add(s);
      };
      for (const x of xt) put(fmt(x, false), [toX(x), ay0 - 0.32 * k, 0]);
      for (const y of yt) put(fmt(y, false), [ax1 + 0.42 * k, toY(y), 0]);
      for (const z of zt) put(fmt(z, grid.log), [ax1 + 0.35 * k, ay1 + 0.1 * k, toZ(z)]);
      const [xName, yName, zName] = grid.axes ?? ["Real Axis", "Imaginary Axis", "Value"];
      put(xName, [0, ay0 - 0.85 * k, 0], 38);
      put(yName, [ax1 + 1.6 * k, 0, 0], 38);
      if (is3d) put(zName, [ax1 + 0.55 * k, ay1 + 0.2 * k, zh + 0.35 * k], 38);

      // A long floor: back off until its full width fits the view's horizontal field of view.
      const fit = view.trueAspect && is3d ? (BOX * ratio * 0.72) / Math.tan(hfov / 2) : 0;
      finish(is3d, zh, is3d ? Math.max(15, fit) : 13, `${view.mode}:${view.trueAspect ? 1 : 0}`);
    }, [grid, view, ready]);

    // Toolbar: what a left-drag does, and auto-spin.
    useEffect(() => {
      const s = state.current;
      if (!s || !ready) return;
      const c = s.controls as unknown as {
        mouseButtons: { LEFT: number; MIDDLE: number; RIGHT: number };
        autoRotate: boolean;
        autoRotateSpeed: number;
      };
      const M = s.T.MOUSE;
      c.mouseButtons.LEFT = drag === "pan" ? M.PAN : drag === "zoom" ? M.DOLLY : M.ROTATE;
      c.mouseButtons.RIGHT = drag === "pan" ? M.ROTATE : M.PAN;
      c.autoRotate = spin;
      c.autoRotateSpeed = 1.5;
    }, [drag, spin, ready]);

    // Hover contours: the level line at the value under the mouse, plus the Re and Im cross-sections.
    useEffect(() => {
      const s = state.current;
      const el = host.current;
      if (!s || !ready || !el || !view.hoverContours || view.mode !== "3d") {
        surface.current?.overlay.clear();
        setProbe(null);
        return;
      }
      const { T } = s;
      const ray = new T.Raycaster();
      let frame = 0;
      let last: PointerEvent | null = null;
      const clear = () => {
        const o = surface.current?.overlay;
        o?.children.forEach((c) => {
          const l = c as unknown as { geometry: { dispose: () => void }; material: { dispose: () => void } };
          l.geometry.dispose();
          l.material.dispose();
        });
        o?.clear();
      };
      const update = () => {
        frame = 0;
        const e = last;
        const sf = surface.current;
        if (!e || !sf) return;
        const r = el.getBoundingClientRect();
        const ndc = new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, s.camera);
        const hit = ray.intersectObject(sf.mesh, false)[0];
        clear();
        if (!hit) return setProbe(null);
        const { nx, ny, W, gx, gy, toX, toY, toZ } = sf;
        const face = hit.face as { a: number } | null | undefined;
        const k = face ? face.a : 0;
        const ci = k % nx;
        const cj = Math.floor(k / nx);
        const level = W[cj * nx + ci] ?? 0;
        const lift = 0.004;
        const pts: number[] = [];
        // Marching squares: one segment per cell the level passes through.
        for (let j = 0; j < ny - 1; j++)
          for (let i = 0; i < nx - 1; i++) {
            const v = [W[j * nx + i] ?? 0, W[j * nx + i + 1] ?? 0, W[(j + 1) * nx + i + 1] ?? 0, W[(j + 1) * nx + i] ?? 0];
            const c = [
              [gx(i), gy(j)],
              [gx(i + 1), gy(j)],
              [gx(i + 1), gy(j + 1)],
              [gx(i), gy(j + 1)],
            ] as const;
            const cut: number[][] = [];
            for (let e2 = 0; e2 < 4; e2++) {
              const a = v[e2] as number;
              const b = v[(e2 + 1) % 4] as number;
              if ((a < level) !== (b < level) && a !== b) {
                const t = (level - a) / (b - a);
                const p = c[e2] as readonly [number, number];
                const q = c[(e2 + 1) % 4] as readonly [number, number];
                cut.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
              }
            }
            for (let m = 0; m + 1 < cut.length; m += 2) {
              const p = cut[m] as number[];
              const q = cut[m + 1] as number[];
              pts.push(toX(p[0] as number), toY(p[1] as number), toZ(level) + lift);
              pts.push(toX(q[0] as number), toY(q[1] as number), toZ(level) + lift);
            }
          }
        const add = (arr: number[], color: number, opacity: number) => {
          const g = new T.BufferGeometry();
          g.setAttribute("position", new T.Float32BufferAttribute(arr, 3));
          const l = new T.LineSegments(g, new T.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false }));
          l.renderOrder = 5;
          sf.overlay.add(l);
        };
        if (pts.length) add(pts, 0xffffff, 0.9);
        // Cross-sections through the point, along Re and along Im.
        const across: number[] = [];
        for (let i = 0; i < nx - 1; i++) {
          across.push(toX(gx(i)), toY(gy(cj)), toZ(W[cj * nx + i] ?? 0) + lift);
          across.push(toX(gx(i + 1)), toY(gy(cj)), toZ(W[cj * nx + i + 1] ?? 0) + lift);
        }
        for (let j = 0; j < ny - 1; j++) {
          across.push(toX(gx(ci)), toY(gy(j)), toZ(W[j * nx + ci] ?? 0) + lift);
          across.push(toX(gx(ci)), toY(gy(j + 1)), toZ(W[(j + 1) * nx + ci] ?? 0) + lift);
        }
        add(across, 0xffffff, 0.45);
        setProbe({ x: gx(ci), y: gy(cj), w: level, left: e.clientX - r.left, top: e.clientY - r.top });
      };
      const move = (e: PointerEvent) => {
        if (e.buttons) return; // dragging the camera
        last = e;
        if (!frame) frame = requestAnimationFrame(update);
      };
      const leave = () => {
        last = null;
        clear();
        setProbe(null);
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerleave", leave);
      return () => {
        cancelAnimationFrame(frame);
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerleave", leave);
        clear();
      };
    }, [view.hoverContours, view.mode, ready, grid]);

    const copyImage = async () => {
      try {
        const blob = await takeSnapshot(2);
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        toast.success("Image copied");
      } catch (e) {
        toast.error("Couldn't copy the image", { description: String(e) });
      }
    };

    const applyCamera = (cam: number[]) => {
      const s = state.current;
      if (!s || cam.length !== 6) return;
      const [px, py, pz, tx, ty, tz] = cam as [number, number, number, number, number, number];
      s.camera.position.set(px, py, pz);
      (s.controls as unknown as { target: { set: (x: number, y: number, z: number) => void } }).target.set(
        tx,
        ty,
        tz,
      );
      s.controls.update();
    };

    useEffect(() => {
      const s = state.current;
      if (!s || !ready || camera?.length !== 6) return;
      const [px, py, pz, tx, ty, tz] = camera as [number, number, number, number, number, number];
      s.camera.position.set(px, py, pz);
      (s.controls as unknown as { target: { set: (x: number, y: number, z: number) => void } }).target.set(
        tx,
        ty,
        tz,
      );
      s.controls.update();
    }, [camera, ready]);

    return (
      <div className={cn("flex flex-col", className)}>
        <div ref={host} className="relative min-h-0 w-full flex-1 overflow-hidden rounded-surface border bg-black">
          <PlotToolbar
            groups={[
              [{ id: "camera", label: "Copy image", onClick: () => void copyImage() }],
              [
                { id: "zoom", label: "Drag to zoom", active: drag === "zoom", onClick: () => setDrag("zoom") },
                { id: "pan", label: "Drag to pan", active: drag === "pan", onClick: () => setDrag("pan") },
                { id: "orbit", label: "Drag to orbit", active: drag === "orbit", onClick: () => setDrag("orbit") },
                ...(view.mode === "3d"
                  ? [{ id: "spin" as const, label: "Spin", active: spin, onClick: () => setSpin((v) => !v) }]
                  : []),
              ],
              [
                { id: "home", label: "Reset view", onClick: () => home.current() },
                ...(camera?.length === 6
                  ? [{ id: "saved" as const, label: "Back to the saved view", onClick: () => applyCamera(camera) }]
                  : []),
              ],
              ...(tools?.length ? [tools] : []),
            ]}
          />
          {probe && (
            <div
              className="pointer-events-none absolute z-10 rounded-[4px] border border-white/25 bg-black/75 px-2 py-1 font-mono text-[11px] leading-snug text-white"
              style={{ left: probe.left + 14, top: probe.top + 14 }}
            >
              <div>Re {probe.x.toFixed(2)}</div>
              <div>Im {probe.y.toFixed(2)}</div>
              <div>
                {grid.log ? "log " : ""}value {Number(probe.w.toPrecision(4))}
              </div>
            </div>
          )}
        </div>
        <div className="mt-1 flex shrink-0 justify-between text-ink-muted text-xs">
          <span>{error ? `GPU renderer failed: ${error}` : grid.title}</span>
          <span>
            {backend &&
              `${backend} · ${(grid.nx * grid.ny).toLocaleString()} points · drag to orbit, scroll to zoom`}
          </span>
        </div>
      </div>
    );
  },
);
