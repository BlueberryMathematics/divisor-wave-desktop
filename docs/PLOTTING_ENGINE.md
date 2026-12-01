# A plotting engine for Divisor Wave

Research and design notes for a GPU engine of our own that sits next to matplotlib and outclasses it.
matplotlib stays as a renderer the user can pick; the engine is a second, better one beside it.
Measured numbers name the machine and commit; everything else is reading, and says so.

## What we do today

| piece | what it does | where |
|---|---|---|
| grid evaluation | NumPy broadcasting over a meshgrid, one product loop per function | `backend/src/app_backend/divisor/compute.py`, `expr.py` (SymPy lambdify for lab and custom formulas) |
| scaling | `|f|^(-m)`, then Γ normalize `W/Γ(W)`, or the new Raw / Log / Soft cap | `compute.py`, `render.py` |
| drawing | matplotlib `plot_surface` (3D) or `pcolormesh` (2D) to a PNG, in a subprocess the Stop button can kill | `render.py`, `render_proc.py` |
| Green's theorem tab | server computes ln\|b_N\| on a grid, the page draws it with Plotly gl3d | `green.py`, `src/components/green/green-3d.tsx` |

Render time for library function 2 at its default region (Re 2..20, Im −5..5), 3D, measured on
the M5 MacBook Pro at `9b089f8`: 0.1 s at step 0.15 (8k points), 0.2 s at 0.05 (72k), 0.6 s at
0.03 (200k). Speed is not the main problem for the library functions. The problems are:

1. **No interaction.** Every rotate, zoom or slider move is a new PNG from the server.
2. **matplotlib's 3D is not a 3D renderer.** It sorts polygons back to front (painter's algorithm), with
   no depth buffer, so intersecting or folded surfaces draw in the wrong order. Lighting is flat.
3. **Dynamic range.** These products overflow float64 near poles and vanish near zeros. Γ normalize
   folds tall values back to 0 (the hollow tubes on lab #296), and `clip_spikes` has to cap the rest.
   The honest view of a complex function, its phase plus log modulus (domain coloring), isn't offered.
4. **Resolution is bounded by the grid.** A pole's wall is only as sharp as the step, and a finer step
   costs CPU time and PNG size on every change.
5. **Two renderers already.** The Green's theorem tab had to reach for Plotly to be interactive.

## Two renderers, one request

- Both renderers take the same plot request (function or formula, region, resolution, scale, colormap,
  view) and the same formulas from the library, the lab and the transpiler. A `renderer` field
  (`"matplotlib"` or `"gpu"`) picks one per plot; the Plot page offers both, and the gallery records which made each image.
- matplotlib keeps what it's good at: a familiar static look, and a reference the GPU output is checked against.
- The GPU engine has to beat it, not match it, on four axes:

| axis | matplotlib today | target for the engine |
|---|---|---|
| interactivity | a new PNG per rotate or slider move | 60 fps orbit, zoom and parameter sliders, no server round trip |
| speed | 0.55 s of NumPy alone for 1.15M points, and a 400k-point draw cap | milliseconds per million points on the GPU |
| quality | painter's-algorithm 3D, flat shading, fixed grid | depth buffer, lighting, MSAA, per-pixel evaluation, contours and rings on the surface |
| dynamic range | float64 overflow at poles, Γ fold-back, spike clipping | log-domain evaluation, domain coloring, log and soft-cap scales without clipping |

## What a better engine needs

- **Evaluate the functions on the GPU.** Not just draw a mesh the CPU made: run the products in a compute
  or fragment shader, so a pixel or vertex is evaluated where it is drawn.
- **Work in the log domain.** Accumulate `ln|term|` and `arg term` instead of multiplying. A product of
  2,000 terms never overflows, poles and zeros become ±large finite numbers, and `|f|^(-m)` becomes
  `exp(-m·L)`. This also removes most of the need for double precision (below).
- **A real depth-buffered 3D view.** Orbit, zoom and pan at 60 fps, lighting, and contour or ring overlays
  like the Green's theorem tab.
- **Domain coloring and log scales** as first-class views, next to the height surface.
- **Publication export.** PNG at any size, SVG/PDF with vector axes and labels, from the same scene.
- **Headless.** The lab runner, batch renders and paper figures have to work with no window.
- **Cross-platform inside Tauri.** macOS, Windows and Linux. tester is Windows with AMD cards and
  Smart App Control on; the Mac is Apple silicon.
- **Formulas come from the transpiler.** The lab adds formulas all the time, so shaders have to be
  generated from the transpiler's SymPy IR, not written by hand.
- **Apache 2.0 compatible.** No GPL code linked into the app.

## Options

| option | GPU evaluation | 3D / interaction | export + headless | macOS / Windows / Linux in Tauri | license | effort to MVP | verdict |
|---|---|---|---|---|---|---|---|
| **Rust + wgpu (WGSL)** | yes, compute and fragment shaders | full control, depth buffer | offscreen wgpu, any size; vector axes via a 2D lib | native on Metal / DX12 / Vulkan; wgpu is already a Tauri dependency family | MIT/Apache | medium | **recommended core** |
| **WebGPU in the Tauri webview (TS + WGSL)** | yes, same WGSL as above | full control | browser canvas only; no headless | macOS 26 WKWebView and WebView2 have WebGPU; WebKitGTK (Linux) doesn't reliably | MIT (our code) | low | **recommended first front end** |
| WebGL2 / three.js / regl | fragment shaders only, no compute | good | no headless | everywhere | MIT | low | fallback for Linux |
| Swift + Metal | yes | excellent on Mac | yes on Mac | **Mac only**; tester (Windows) and Linux are out | Apple SDK | medium | no |
| C++ + Vulkan / Filament | yes | full control | yes | everywhere, but MoltenVK on Mac and a C++ build in a Rust/TS app | Apache (Filament) | high | no: more work than wgpu for the same result |
| VTK / ParaView | partial (VTK-m) | good, scientific | yes | everywhere, heavy | BSD | high | good ideas, too heavy to embed |
| Julia + Makie (GLMakie/WGLMakie) | no (CPU eval) | very good plotting model | CairoMakie for vectors | needs a Julia runtime in the app | MIT | medium | borrow the design, not the runtime |
| Python: pygfx / fastplotlib (wgpu-py), VisPy, Datoviz, PyVista | pygfx: shaders possible; others draw meshes | good | yes (offscreen) | Python side only; not in the webview | BSD/MIT | low | **useful bridge** for headless renders from the existing backend |
| Bevy | yes (wgpu under it) | game engine ECS | yes | native window, not in the webview | MIT/Apache | medium-high | maybe later for "game-like" scenes; an engine is more than a plot needs |
| Godot | yes (GDShader) | game engine | yes | separate runtime/window | MIT | high | no: editor-centric, poor embedding |
| Unity / Unreal | yes | game engine | yes | separate runtime; license terms | proprietary | very high | no |
| Blender (bpy, Cycles/EEVEE) | geometry nodes, not our math | beautiful renders, not interactive plots | yes, headless bpy | separate 300+ MB process | **GPL** | high | no for the app; fine as an offline "hero render" tool, kept out of the bundle |

What the mature tools get right, and what we take from each:

- **Mathematica** (`Plot3D`, `ComplexPlot3D`): adaptive sampling that refines where the function bends,
  and `ComplexPlot` domain coloring with log-modulus contours. Take: domain coloring, contour lines on
  the surface, adaptive refinement near poles.
- **Makie:** one scene graph with several backends (GL for interaction, Cairo for vector export,
  WGL for the web). Take: one scene description, several backends.
- **ParaView / VTK:** pipelines (source, filter, mapper) and LOD while interacting. Take: render a coarse
  grid while the user drags, a fine one when they let go.

## Prototype result (phase 0)

`engine/web/` (open `index.html` from any static server in a WebGPU browser). Library function 2 over
Re 2..20, Im −5..5 with Γ normalize, measured in the Claude app's browser pane on the M5 MacBook Pro at
this branch's first commit:

| grid | points | GPU compute (WGSL) | NumPy `compute_grid` (CPU) |
|---|---|---|---|
| 360 × 200 | 72,000 | ~5 ms | 0.03 s |
| 720 × 400 | 288,000 | ~3 ms | 0.12 s |
| 1440 × 800 | 1,152,000 | 7–8 ms | 0.55 s (and matplotlib's 400k-point cap refuses to draw it) |

- **Accuracy:** on the 72,000-point grid, the f32 log-domain GPU heights match NumPy's float64 grid to a
  max absolute error of 3e-5 (mean 1.6e-7, none above 0.01), with both peaking at 2.0068.
- **Interaction:** the surface orbits and zooms at display rate with a real depth buffer and 4x MSAA;
  the matplotlib PNG beside it is the same region and colormap.
- **Domain coloring:** evaluated per pixel straight from the formula, so it has no grid at all.
- GPU timings are wall time from submit to `onSubmittedWorkDone` after warm-up; the first dispatch
  includes shader compilation (~100 ms).

## Phase 1: the GPU renderer in the app

The Plot page has a **Renderer: matplotlib | GPU** switch over the same plot request. The GPU side
does not evaluate on the GPU yet; it renders on it. The backend computes exactly the surface matplotlib
would draw (`render.surface()`: resolve, `compute_grid`, scale, spike clip, Γ colors) and sends it as
float32 from `POST /api/grid`, so library functions, custom LaTeX and lab formulas all work today and the
two renderers can't drift. The frontend draws it with three.js `WebGPURenderer`, which drops to WebGL2 by
itself where there is no WebGPU, using matplotlib's own colormap tables. Orbit and zoom are live; Export PNG
renders at 2x off screen and saves to the gallery through `POST /api/plots/snapshot` with
`renderer: "gpu"`. GPU evaluation (the WGSL library from phase 0) slots in behind the same grid later.

![GPU renderer vs matplotlib](img/gpu-vs-matplotlib.png)

Same requests, M5 Mac, WebGPU backend:

| plot | points | matplotlib render | GPU |
|---|---|---|---|
| library fn 2, Re 2..20, Im −5..5, res 0.03 | 200,400 | 3.5 s per PNG, fixed view | grid fetch, then rotate and zoom at display rate |
| library fn 15, same region | 200,400 | 4.8 s | 2.5 s to first frame (grid on the CPU), then live |
| lab #296, Re 0..30, Im −9..9, res 0.05 | 216,000 | 3.7 s | live, correct depth sorting where matplotlib's painter sort smears the walls |

Where it runs: a native `WKWebView` on macOS 26.6 (probed with a small Swift harness, the same engine
Tauri uses) reports `navigator.gpu`, gets an adapter and a device (2 GB max buffer) and has WebGL2.
The app's CSP needs nothing new: three.js WebGPU uses no `eval`, and the grid is a `fetch`.
Linux WebKitGTK takes the WebGL2 path.

## Precision

WGSL has no portable float64 (WebGPU has no `f64`; wgpu's `SHADER_F64` works on Vulkan and DX12 but not
on Metal). Plain float32 multiplication of these products would overflow or underflow immediately.
In the log domain it doesn't: `L = Σ ln|termₖ|` stays in a few hundred or thousand units for every
function in the library, f32 keeps about 7 significant digits of it, and the error after 2,000 terms is
around 1e-4 in `L`, below what any colormap shows. Where a formula needs more (Γ normalize near its
peak, cancellations in sums like lab #296), the shader library can use double-float (two-f32) arithmetic,
or the CPU path stays the reference. The plan is to check each library function against the NumPy
float64 grid, not to assume.

## Recommendation

**Write the engine in Rust on wgpu, with WGSL shaders generated from the transpiler IR, and ship its first
front end as WebGPU inside the Tauri webview.** Tradeoff in one line: more upfront work than adopting a
Python plotting library, in exchange for one shader codebase that runs interactively in the app, headless
for the lab, and the same on macOS, Windows and Linux.

Why not the others, in short:
- Swift/Metal locks out tester and Linux.
- Blender is GPL and is a renderer, not a plotting system.
- Game engines (Godot, Unity, Unreal, even Bevy) bring an editor, a runtime and a window model we'd fight.
  Most of what makes them "game-like" (depth, lighting, 60 fps orbit, LOD) is a few hundred lines on wgpu.

The same WGSL runs in two places:
1. **In the webview** via the browser's WebGPU (macOS 26+ WKWebView, WebView2 on Windows). This is the
   fastest way to something Leo can use, with no native-window plumbing. On Linux, where WebKitGTK's
   WebGPU isn't dependable yet, fall back to a WebGL2 fragment-shader path (domain coloring and surfaces
   work there too; compute does not).
2. **Native, headless** via a small Rust crate (`engine/`) on wgpu: offscreen render to PNG at any size,
   axes and labels drawn as vectors for SVG/PDF, called from the Python backend (PyO3 module or a CLI)
   so the lab runner and paper figures use it. Later, the same crate can draw into a native wgpu layer
   under a transparent webview (Tauri's multi-webview `unstable` feature) if the webview path hits limits.

```mermaid
flowchart LR
  subgraph Formula["Formula sources"]
    L[Library functions] --> IR
    Lab[Lab / custom LaTeX] --> T[transpiler] --> IR[SymPy IR]
  end
  IR --> G[WGSL codegen<br/>complex + log-domain ops]
  G --> S[shader module<br/>eval_logabs_arg(z)]
  subgraph Web["Tauri webview (interactive)"]
    S --> CW[WebGPU compute: grid of L, arg]
    CW --> R3[3D surface: depth, light, rings]
    S --> DC[fragment: domain coloring per pixel]
  end
  subgraph Native["engine/ crate on wgpu (headless)"]
    S --> CN[compute + offscreen render]
    CN --> PNG[PNG any size]
    CN --> VEC[SVG / PDF: vector axes + raster surface]
  end
  PY[Python backend / lab-runner] -->|PyO3 or CLI| Native
```

## Phased plan

| phase | what | done when |
|---|---|---|
| 0 (this branch) | prototype in `engine/web/`: function 2 evaluated in a WGSL compute shader in the log domain, a depth-buffered 3D surface with orbit, and per-pixel domain coloring; matplotlib's render of the same region beside it | it runs in a WebGPU browser and the shape matches the matplotlib PNG |
| 1 | WGSL shader library: complex arithmetic, ln\|·\|/arg accumulation, sin/cos/exp/log on complex, Γ and log-Γ (Lanczos), floor-bounded products and sums; tests that compare each library function against `compute.py` on a grid | the 32 library functions agree with NumPy within a stated tolerance |
| 2 | WGSL emitter in the transpiler (`transpile(src, "latex", "wgsl")`), so lab formulas render on the GPU | lab formulas with products/sums render without hand-written shaders |
| 3 | (renderer picker landed early, see phase 1) a `renderer` choice on the Plot page (matplotlib or GPU) over the same request: surface, domain coloring, contours, Green's rings; coarse-while-dragging LOD | the same plot request renders in both, side by side, and Leo can rotate #296 at 60 fps on the Mac and on tester |
| 4 | `engine/` Rust crate: headless PNG at any size, SVG/PDF axes, PyO3 module for the backend and lab-runner | paper figures and lab thumbnails come from the engine |
| 5 | Linux fallback (WebGL2 path) and, if needed, a native wgpu layer under the webview | all three OSes interactive |

## Open questions

- ~~Is WebGPU on by default in WKWebView on macOS 26?~~ Yes, checked on 26.6 (see phase 1).
- Smart App Control on tester blocks unsigned native binaries we build. The webview path avoids that;
  the native `engine/` crate would need to ship inside the signed app bundle, not be built on tester.

## Sources

- [Safari 26 ships WebGPU by default](https://app.cinevva.com/news/2025-09-15-safari-webgpu), [gpuweb implementation status](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status)
- [WebGPU/WebGL2 in Tauri's Linux webview (open question)](https://github.com/777555777/pano-retouch/issues/5), [WebGPU on Linux in 2026](https://enterno.io/en/s/research-webgpu-adoption-browsers-2026)
- [wry wgpu example](https://github.com/tauri-apps/wry/blob/dev/examples/wgpu.rs), [FabianLars/tauri-v2-wgpu via discussion](https://github.com/orgs/tauri-apps/discussions/11918), [webview over native GPU content](https://github.com/tauri-apps/tauri/issues/8246)
