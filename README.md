# Divisor Wave

[📄 Divisor Wave Product Analysis of Prime and Composite Numbers](https://github.com/BlueberryMathematics/divisor-wave-paper/blob/main/legacy/Divisor_Waves_and_their_Connection_to_the_Riemann_Hypothesis.pdf)

[📄 Divisor Wave Product Analysis of Prime and Composite Numbers (new version, in active development)](https://github.com/BlueberryMathematics/divisor-wave-paper/blob/main/new/Divisor_Waves_and_their_Connection_to_the_Riemann_Hypothesis.pdf)

A Tauri desktop app for plotting infinite-product functions over the complex plane and researching new ones. It replaces the Electron app in [divisor-wave](https://github.com/BlueberryMathematics/divisor-wave), and adds a formula lab where Unsloth and Claude agents propose, test and score new formulas, plus a paper library.

![Divisor Wave desktop app: Product of Product Rep. for Sin on the GPU renderer with Green's theorem rings at each integer](docs/img/green-theorem-plot.png)

*The desktop app: Product of Product Rep. for Sin on the WebGPU renderer, with Pole detail and Green's theorem flux rings at each integer (black ring: zeros inside, white: none)*

![Divisor Wave desktop app: Lab #784, Q Sec-Gamma-Prime, on the GPU renderer with the Γ scale](docs/img/sec-gamma-prime.png)

*A formula from the lab, Q Sec-Gamma-Prime, picked from the Lab list and drawn on the GPU with the Γ scale*

![Divisor Wave desktop app: Lab #360, a sum of cos and tan terms, with Pole detail on](docs/img/lab-sum-cos-tan.png)

*Lab #360, a sum of cos and tan terms over Re [0, 50], with Pole detail and true proportions*

![Divisor Wave: Product of Product Rep. for Sin (Normalized, Jet colormap)](https://raw.githubusercontent.com/BlueberryMathematics/divisor-wave/master/assets/divisor-wave-1.png)

*Product of Product Representation for Sin, Normalized, Jet colormap, x∈[2,20], y∈[-5,5]*

---

## Mathematical Background

A **divisor wave** of order k is a real-variable function of the form:

$$a_k(x) = \left| \alpha \frac{x}{k} \sin\!\left(\frac{\pi x}{k}\right) \right|$$

where k is an integer greater than 1. Its zeros fall at every integer multiple of k, and its amplitude grows as α(x/k). The product over all k from 2 to x gives **a(z)**:

$$a(z) = \left|\prod_{k=2}^{x} \alpha\frac{x}{k}\sin\!\left(\frac{\pi z}{k}\right)\right|$$

a(z) is zero at both primes and composites, but the shape of each zero differs: at a prime p only a_p vanishes, so the function touches zero in a sharp cusp; at a composite several divisor waves share the zero and pull the function down in a curve.

Substituting the Weierstrass product for sin gives **b(z)**:

$$b(z) = \left|\prod_{k=2}^{x} \frac{\beta x}{k}\left(\pi z \prod_{n=2}^{x}\left(1 - \frac{z^2}{n^2 k^2}\right)\right)\right|$$

The factor $(1 - z^2/n^2k^2)$ is zero only when $z = nk$ with n, k ≥ 2, so **b(p) ≠ 0** at every prime and **b(c) = 0** at every composite: b(z) is a continuous prime indicator. Extending both to the complex plane and composing them with other product representations (Riesz, Viète) is the central object of study.

Surfaces are drawn with the real axis left to right, the imaginary axis front to back, and the magnitude as height.

---

## What's in the app

| page | what it does |
|---|---|
| **Plot** | 3D and 2D renders with a function picker: **Library** (the 32 built-in functions plus your own), **Custom** (type LaTeX, see it rendered live, plot it), **Lab** (any formula in the lab). Stop button and a progress bar while it renders. |
| **Functions** | the library and your saved functions |
| **Lab** | start research runs on this machine or the overnight box, watch rounds live |
| **Formulas** | every formula in the lab, filtered by origin: generated in the lab, mine, extracted from a paper |
| **OEIS** | OEIS entries linked to the lab, kept apart from the formulas, with import from oeis.org |
| **Papers** | PDFs, arXiv and MIT links, my own papers; PDF and TeX viewer, formulas pulled out of a paper into the lab |
| **Chat** | talk to the lab through Unsloth Studio (tool calls into the lab) or Claude |

LaTeX becomes NumPy in two places: `formula_bridge.LatexToNumpy` for single product terms, and the `divisor-lab` package's `mathlab` for whole expressions.

How the lab, the engines and the overnight machine fit together is in [LAB.md](LAB.md).

---

## Structure

```
src/                          React UI
  routes/                     one file per page (plot, lab/, papers, chat, ...)
  components/plot/            function picker
  components/lab/  papers/    lab, OEIS and paper views
src-tauri/                    Rust shell, starts and supervises the Python backend
backend/src/app_backend/
  divisor/                    renderer, the 32 special functions, LaTeX to NumPy
  lab/                        research loop, engines (Unsloth, Claude), lab-repo sync, lab-runner
  papers.py                   paper library
scripts/lab-writer.ps1        the overnight box: its own Unsloth Studio, then lab-runner
```

---

## Running

**Requirements:** Node 24+, Rust (stable), [uv](https://docs.astral.sh/uv/), and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your OS. The lab needs Unsloth Studio with a model loaded, Claude Code, or both.

```bash
npm install
```

```bash
npm run dev
```

The backend's virtualenv is created by uv on first launch. App data lives in `~/.divisor-wave` (`APP_DATA_DIR` to move it).

| command | does |
|---|---|
| `npm run dev` | desktop app with hot reload |
| `npm run check` | typecheck, lint, frontend tests |
| `uv run pytest` | backend tests, in `backend/` |
| `uv run lab-runner` | the headless lab writer, in `backend/` |

The shell, theming and component details from the template are in [docs/DEVELOPING.md](docs/DEVELOPING.md).

---

The paper lives in [divisor-wave-paper](https://github.com/BlueberryMathematics/divisor-wave-paper).

## License

Apache 2.0, see [LICENSE](LICENSE).
