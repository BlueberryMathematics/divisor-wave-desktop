import { api } from "@/lib/backend";

export interface Language {
  id: string;
  label: string;
  /** False for output-only targets (the vectorized NumPy the renderer runs). */
  reads: boolean;
}

export interface Sample {
  z: [number, number] | null;
  source: [number, number] | null;
  output: [number, number] | null;
}

export interface TranspileResult {
  output: string;
  latex: string;
  ir: string;
  params: string[];
  /** True/false once the output was read back and compared numerically; null when the target has no reader. */
  checked: boolean | null;
  check: string;
  samples: Sample[];
}

export interface LeanCheck {
  ran: boolean;
  ok: boolean | null;
  message: string;
}

export const languages = () => api<Language[]>("/api/transpile/languages");

export const transpile = (src: string, from_lang: string, to_lang: string) =>
  api<TranspileResult>("/api/transpile", {
    method: "POST",
    body: JSON.stringify({ src, from_lang, to_lang }),
  });

export const leanStatus = () =>
  api<{ available: boolean; project: string | null; reason: string }>("/api/transpile/lean");

export const leanCheck = (src: string) =>
  api<LeanCheck>("/api/transpile/lean", { method: "POST", body: JSON.stringify({ src }) });

/** a + bi, compact. */
export function fmtComplex(v: [number, number] | null): string {
  if (!v) return "NaN";
  const [re, im] = v;
  const f = (x: number) =>
    Math.abs(x) >= 1e5 || (x !== 0 && Math.abs(x) < 1e-4)
      ? x.toExponential(4)
      : String(Number(x.toPrecision(6)));
  if (im === 0) return f(re);
  return `${f(re)} ${im < 0 ? "−" : "+"} ${f(Math.abs(im))}i`;
}

/** |a − b| / max(|a|, |b|), the same measure the backend reports. */
export function relErr(a: [number, number] | null, b: [number, number] | null): number | null {
  if (!a || !b) return null;
  const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
  const s = Math.max(Math.hypot(...a), Math.hypot(...b));
  return s > 0 ? d / s : d;
}

export const EXAMPLES: Record<string, string> = {
  latex: String.raw`\left|\prod_{k=2}^{\lfloor x\rfloor}\beta\frac{x}{k}\sin\left(\frac{\pi z}{k}\right)\right|^{-m}`,
  pseudolang: "|prod(k = 2 .. floor(x)) [ beta * x * sin(pi * z / k) / k ]|^(-m)",
  python:
    "def f(z, beta=1.0, m=1.0):\n    x = z.real\n    return abs(np.prod([beta * x * np.sin(np.pi * z / k) / k for k in range(2, int(np.floor(x)) + 1)])) ** (-m)",
  lean: "noncomputable def f (z : ℂ) (β m : ℝ) : ℝ :=\n  ‖∏ k ∈ Finset.Icc 2 ⌊z.re⌋₊, (β : ℂ) * (z.re : ℂ) * Complex.sin ((Real.pi : ℂ) * z / (k : ℂ)) / (k : ℂ)‖ ^ (-m)",
  mathematica: "Abs[Product[beta x Sin[Pi z/k]/k, {k, 2, Floor[x]}]]^(-m)",
  maple: "abs(mul(beta*x*sin(Pi*z/k)/k, k = 2 .. floor(x)))^(-m)",
  pari: "abs(prod(k = 2, floor(x), beta*x*sin(Pi*z/k)/k))^(-m)",
  sympy: "Abs(Product(beta*x*sin(pi*z/k)/k, (k, 2, floor(x))))**(-m)",
};
