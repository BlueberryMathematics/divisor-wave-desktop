# Divisor Wave

A desktop app for plotting infinite-product functions over the complex plane, and for researching new ones. Plot any of the 32 built-in products or your own LaTeX, check the zeros and poles at each integer with Green's theorem, and run a formula lab where Unsloth and Claude agents propose, test and score new formulas.

![Divisor Wave desktop app: Product of Product Rep. for Sin on the GPU renderer with Green's theorem rings at each integer](docs/img/green-theorem-plot.png)

*Product of Product Rep. for Sin on the WebGPU renderer, with Pole detail and Green's theorem flux rings at each integer (black ring: zeros inside, white: none)*

![Divisor Wave desktop app: Lab #784, Q Sec-Gamma-Prime, on the GPU renderer with the Γ scale](docs/img/sec-gamma-prime.png)

*Q Sec-Gamma-Prime, a formula from the lab, picked from the Lab list and drawn with the Γ scale*

![Divisor Wave desktop app: Lab #360, a sum of cos and tan terms, with Pole detail on](docs/img/lab-sum-cos-tan.png)

*Lab #360, a sum of cos and tan terms over Re [0, 50], with Pole detail and true proportions*

**Papers:** [Divisor Wave Product Analysis of Prime and Composite Numbers](https://github.com/BlueberryMathematics/divisor-wave-paper/blob/main/legacy/Divisor_Waves_and_their_Connection_to_the_Riemann_Hypothesis.pdf) · [new version, in active development](https://github.com/BlueberryMathematics/divisor-wave-paper/blob/main/new/Divisor_Waves_and_their_Connection_to_the_Riemann_Hypothesis.pdf)

This app replaces the Electron app in [divisor-wave](https://github.com/BlueberryMathematics/divisor-wave).

[Features](#features) · [The math](#the-math) · [Getting started](#getting-started) · [Development](#development) · [Docs](#docs)

---

## Features

### Plotting

- **Three ways to pick a function:** the **Library** (the 32 built-in products plus your saved ones), **Custom** (type LaTeX, see it rendered live, plot it), or the **Lab** (any formula the lab has found).
- **Two renderers.** matplotlib for publication-style stills, or a WebGPU renderer you can orbit and zoom, where colormap, height and lighting change live.
- **Pole detail.** Uses the same number of points, packed tighter where the surface bends hardest. Each pole is located exactly, so its spike reaches its true height instead of being clipped by the grid.
- **Green's theorem at each integer.** Draws a ring around every integer n and measures the flux of ln|f| through it. That flux counts the zeros and poles inside, so composites and primes show up as black and white rings.
- **Shaping:** Raw, Γ, Log and Soft cap scales; per-column normalization; power stretch; and an exact-proportions mode.
- **Gallery.** Every render is kept. Star the good ones, sort them into collections, filter by mode, renderer or source, and open one to pick its settings back up.

### Research

| page | what it does |
|---|---|
| **Lab** | Starts research runs on this machine or on an overnight box, and shows each round live as agents propose and score formulas |
| **Formulas** | Every formula in the lab, filtered by origin: generated, mine, extracted from a paper, or OEIS |
| **Identities** | Every identity in the paper plus the classical ones it relies on, each checked numerically with mpmath |
| **OEIS** | OEIS sequences kept apart from the lab's formulas, with the lab formulas that match each one, and import from oeis.org |
| **Papers** | PDFs, arXiv links and my own papers, with a PDF and TeX viewer. Formulas can be pulled out of a paper into the lab |
| **Green's theorem** | The product form of Green's theorem on its own page. It checks that the flux/2π at n equals τ(n) − 2 for a truncated b(z) |
| **Transpiler** | Converts a formula between LaTeX, Python, pseudolang, Lean 4, Mathematica, Maple, PARI/GP and SymPy. Each conversion is read back and checked numerically |
| **Chat** | Talks to the lab through Unsloth Studio (with tool calls into the lab) or Claude |
| **Notes** | Local notes, stored on this device |

How the lab, its engines and the overnight machine fit together is in [LAB.md](LAB.md).

---

## The math

A **divisor wave** of order k is a real-variable function of the form

$$a_k(x) = \left| \alpha \frac{x}{k} \sin\!\left(\frac{\pi x}{k}\right) \right|$$

where k is an integer greater than 1. It is zero at every multiple of k, and its amplitude grows like α(x/k). Multiplying the divisor waves for k = 2 to x gives **a(z)**:

$$a(z) = \left|\prod_{k=2}^{x} \alpha\frac{x}{k}\sin\!\left(\frac{\pi z}{k}\right)\right|$$

a(z) is zero at both primes and composites, but the zeros have different shapes. At a prime p only a_p vanishes, so the function touches zero in a sharp cusp. At a composite, several divisor waves share the zero and pull the function down in a curve.

Substituting the Weierstrass product for sin gives **b(z)**:

$$b(z) = \left|\prod_{k=2}^{x} \frac{\beta x}{k}\left(\pi z \prod_{n=2}^{x}\left(1 - \frac{z^2}{n^2 k^2}\right)\right)\right|$$

The factor $(1 - z^2/n^2k^2)$ is zero only when $z = nk$ with n, k ≥ 2. So **b(p) ≠ 0** at every prime and **b(c) = 0** at every composite, which makes b(z) a continuous prime indicator. The zero at n has order τ(n) − 2, the number of divisors other than 1 and n. That order is what the Green's theorem rings count.

The central object of study is extending both functions to the complex plane and composing them with other product representations (Riesz, Viète).

![Divisor Wave: Product of Product Rep. for Sin (Normalized, Jet colormap)](https://raw.githubusercontent.com/BlueberryMathematics/divisor-wave/master/assets/divisor-wave-1.png)

*b(z) normalized, Jet colormap, x∈[2,20], y∈[-5,5]. In every plot the real axis runs left to right, the imaginary axis front to back, and height is magnitude.*

---

## Getting started

**Requirements:**

- Node 24+, Rust (stable) and [uv](https://docs.astral.sh/uv/).
- The [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your OS.
- For the lab: Unsloth Studio with a model loaded, Claude Code, or both.

```bash
npm install
```

```bash
npm run dev
```

On first launch, uv creates the backend's virtualenv. The desktop app keeps its data (plots, lab, papers) in the OS app-data folder. On macOS that is `~/Library/Application Support/com.blueberrymathematics.divisorwave`. A backend started on its own uses `~/.divisor-wave`; set `APP_DATA_DIR` to move it.

---

## Development

| command | does |
|---|---|
| `npm run dev` | Runs the desktop app with hot reload |
| `npm run dev:web` | Runs the frontend alone in a browser, with demo data and no Tauri |
| `npm run build` | Builds a release app and its installers |
| `npm run typecheck` / `npm test` | Runs the TypeScript checks and the frontend tests |
| `uv run pytest` | Runs the backend tests, from `backend/` |
| `uv run lab-runner` | Runs the headless lab writer, from `backend/` |

```
src/                          React UI
  routes/                     one file per page (plot, gallery, lab/, papers, chat, ...)
  components/plot/            function picker, WebGPU renderer
  components/lab/  papers/    lab, OEIS and paper views
src-tauri/                    Rust shell, starts and supervises the Python backend
backend/src/app_backend/
  divisor/                    renderer, the 32 special functions, Green's theorem, LaTeX to NumPy
  transpiler/                 formula conversion through SymPy
  lab/                        research loop, engines (Unsloth, Claude), lab-repo sync, lab-runner
  papers.py                   paper library
scripts/lab-writer.ps1        the overnight box: its own Unsloth Studio, then lab-runner
```

LaTeX becomes NumPy in two places: `formula_bridge.LatexToNumpy` for single product terms, and the `divisor-lab` package's `mathlab` for whole expressions.

---

## Docs

- [LAB.md](LAB.md): the lab, its engines and machines
- [docs/TRANSPILER.md](docs/TRANSPILER.md): how formulas move between notations
- [docs/pseudolang.md](docs/pseudolang.md): the readable formula language
- [docs/PLOTTING_ENGINE.md](docs/PLOTTING_ENGINE.md): design notes for the GPU renderer
- [docs/DEVELOPING.md](docs/DEVELOPING.md): the shell, theming and components

## License

Apache 2.0, see [LICENSE](LICENSE).
