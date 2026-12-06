# Divisor Wave

[📄 Divisor Wave Product Analysis of Prime and Composite Numbers](https://github.com/BlueberryMathematics/divisor-wave-paper/blob/main/legacy/Divisor_Waves_and_their_Connection_to_the_Riemann_Hypothesis.pdf)

[📄 Divisor Wave Product Analysis of Prime and Composite Numbers (new version, in active development)](https://github.com/BlueberryMathematics/divisor-wave-paper/blob/main/new/Divisor_Waves_and_their_Connection_to_the_Riemann_Hypothesis.pdf)

A desktop app for plotting infinite-product functions over the complex plane and researching new ones. Plot any of the 32 built-in products or your own LaTeX, count the zeros at each integer with Green's theorem, and run a formula lab where Unsloth and Claude agents propose, test and score new formulas. It replaces the Electron app in [divisor-wave](https://github.com/BlueberryMathematics/divisor-wave).

![Divisor Wave desktop app: Product of Product Rep. for Sin on the GPU renderer with Green's theorem rings at each integer](docs/img/green-theorem-plot.png)

*Product of Product Rep. for Sin on the WebGPU renderer, with Pole detail and Green's theorem rings at each integer (black: zeros inside, white: none)*

![Divisor Wave desktop app: Lab #784, Q Sec-Gamma-Prime, on the GPU renderer with the Γ scale](docs/img/sec-gamma-prime.png)

*Q Sec-Gamma-Prime, a formula from the lab, drawn with the Γ scale*

![Divisor Wave desktop app: Lab #360, a sum of cos and tan terms, with Pole detail on](docs/img/lab-sum-cos-tan.png)

*Lab #360, a sum of cos and tan terms over Re [0, 50]*

---

## What's in the app

| page | what it does |
|---|---|
| **Plot** | Plots a function from the Library (32 built-ins plus yours), Custom (type LaTeX) or the Lab. Renders with matplotlib, or on the GPU, where you can orbit it. Pole detail sharpens the spikes. Green's theorem draws a ring at each integer showing the zeros inside |
| **Gallery** | Keeps every render. Star them, sort them into collections, filter them, and reopen one with its settings |
| **Lab** | Research runs that propose and score formulas, here or on an overnight box ([LAB.md](LAB.md)) |
| **Formulas** · **OEIS** | Every lab formula by origin, and OEIS sequences matched to them |
| **Identities** | The paper's identities, each checked numerically with mpmath |
| **Papers** | PDF and TeX viewer; pull a paper's formulas into the lab |
| **Transpiler** | Converts formulas between LaTeX, Python, pseudolang, Lean 4, Mathematica, Maple, PARI/GP and SymPy, checking each one numerically |
| **Chat** | Talks to the lab through Unsloth Studio or Claude |

---

## The math

A **divisor wave** of order k ≥ 2 is $a_k(x) = \left| \alpha \frac{x}{k} \sin\!\left(\frac{\pi x}{k}\right) \right|$, zero at every multiple of k. Their product is **a(z)**:

$$a(z) = \left|\prod_{k=2}^{x} \alpha\frac{x}{k}\sin\!\left(\frac{\pi z}{k}\right)\right|$$

It is zero at primes and composites alike, but at a prime only one wave vanishes, giving a sharp cusp, while at a composite several share the zero and pull the curve down. The Weierstrass product for sin,

$$\sin\!\left(\frac{\pi z}{k}\right) = \frac{\pi z}{k}\prod_{n=1}^{\infty}\left(1 - \frac{z^2}{n^2 k^2}\right),$$

swapped in for each wave, truncated at x and started at n = 2 (dropping the n = 1 factor, which is what vanishes at z = k), gives **b(z)**:

$$b(z) = \left|\prod_{k=2}^{x} \frac{\beta x}{k}\left(\pi z \prod_{n=2}^{x}\left(1 - \frac{z^2}{n^2 k^2}\right)\right)\right|$$

Each factor vanishes only at $z = nk$ with n, k ≥ 2. So b(p) ≠ 0 at every prime and b(c) = 0 at every composite, which makes b(z) a continuous prime indicator. The zero at n has order τ(n) − 2, and that order is what the Green's theorem rings count.

<img width="1512" height="894" alt="image" src="https://github.com/user-attachments/assets/92653129-a564-4a8e-948b-db8671c9fd50" />

<img width="3024" height="1790" alt="image" src="https://github.com/user-attachments/assets/8cb2e78a-dfab-4317-9942-82f9fde51a00" />

---

## Running

You need Node 24+, Rust (stable), [uv](https://docs.astral.sh/uv/) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/). The lab also needs Unsloth Studio with a model loaded, or Claude Code.

```bash
npm install
```

```bash
npm run dev
```

On first launch, uv creates the backend's virtualenv. The app keeps its data in the OS app-data folder (`~/Library/Application Support/com.blueberrymathematics.divisorwave` on macOS).

| command | does |
|---|---|
| `npm run dev` | Runs the desktop app with hot reload |
| `npm run build` | Builds a release app and installers |
| `npm run check` | Runs typecheck, lint and the frontend tests |
| `uv run pytest` | Runs the backend tests, in `backend/` |

More docs: [LAB.md](LAB.md) · [TRANSPILER](docs/TRANSPILER.md) · [pseudolang](docs/pseudolang.md) · [GPU renderer](docs/PLOTTING_ENGINE.md) · [developing](docs/DEVELOPING.md)

## License

Apache 2.0, see [LICENSE](LICENSE).
