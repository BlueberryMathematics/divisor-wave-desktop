import type { PlotType } from "./divisor";

/** A ready-made formula for a plot type other than the complex plane, loaded into the Custom source. */
export interface Example {
  id: string;
  name: string;
  plot_type: PlotType;
  latex: string;
}

const sphere = (id: string, name: string, latex: string): Example => ({ id, name, plot_type: "polar3d", latex });

export const EXAMPLES: Example[] = [
  sphere(
    "equator-waves",
    "Divisor waves around the equator",
    String.raw`1+\frac{1}{2}\prod_{k=2}^{6}\left|\sin\left(\frac{k\phi}{2}\right)\right|^{1/3}\sin(\theta)`,
  ),
  sphere(
    "waves-both-ways",
    "Divisor waves both ways",
    String.raw`1+\frac{1}{3}\prod_{k=2}^{4}\left|\sin\left(\frac{k\phi}{2}\right)\sin(k\theta)\right|^{1/4}`,
  ),
  sphere(
    "divisor-sphere",
    "Divisor sphere",
    String.raw`0.4+\prod_{k=2}^{7}\left|\sin(3\phi k^{-1})\sin(k\theta)\right|^{1/5}`,
  ),
  sphere(
    "ripples",
    "Product of ripples",
    String.raw`\prod_{k=1}^{4}\left(1+\frac{\cos(k\theta)\cos(k\phi)}{4}\right)`,
  ),
  sphere("fourier", "Fourier sum", String.raw`1+\sum_{n=1}^{6}\frac{\sin(n\theta)\cos(n\phi)}{n^2}`),
  sphere("flower", "Flower", String.raw`\left|\sin(3\theta)\cos(4\phi)\right|+0.3`),
  sphere(
    "flower-series",
    "Flower series",
    String.raw`0.3+\sum_{n=1}^{12}\frac{\left|\sin(3n\theta)\cos(4n\phi)\right|}{n^{2}}`,
  ),
  sphere(
    "infinite-flower",
    "Infinite flower",
    String.raw`0.3+\sum_{n=0}^{4}2^{-n}\left|\sin(6\cdot 2^{n}\theta)\cos(4\cdot 2^{n}\phi)\right|`,
  ),
  sphere(
    "infinite-flower-product",
    "Infinite flower, product",
    String.raw`-0.7+\prod_{n=0}^{4}\left(1+2^{-n}\left|\sin(6\cdot 2^{n}\theta)\cos(4\cdot 2^{n}\phi)\right|\right)`,
  ),
  sphere(
    "swirl",
    "Swirl",
    String.raw`-0.6+\prod_{n=0}^{4}\left(1+2^{-n}\left|\sin(2^{n}(5\phi+3\theta))\right|\right)`,
  ),
  sphere(
    "cross-hatched",
    "Cross-hatched",
    String.raw`-0.5+\prod_{n=0}^{3}\left(1+2^{-n}\left|\cos(2^{n}(4\phi+5\theta))\cos(2^{n}(4\phi-5\theta))\right|\right)`,
  ),
  sphere("twisted-bands", "Twisted bands", String.raw`0.4+\prod_{k=1}^{4}\left|\cos(k\phi+2k\theta)\right|^{1/k}`),
  sphere(
    "euler-sine",
    "Euler sine",
    String.raw`0.3+\left|\prod_{k=1}^{6}\left(1-9\sin^{2}(\phi)\cos^{2}(\theta)k^{-2}\right)\right|`,
  ),
  sphere(
    "riesz",
    "Riesz sphere",
    String.raw`\prod_{n=1}^{3}\left(1+\frac{1}{2}\cos(3^{n}\phi)\right)^{1/3}\left(0.6+\sin(\theta)\right)`,
  ),
  sphere("golf-ball", "Golf ball", String.raw`1+0.08\sin(12\theta)\sin(12\phi)`),
  sphere("seashell", "Seashell", String.raw`e^{\phi/5}\sin(\theta)+0.1`),
  sphere(
    "spiral-shell",
    "Spiral shell",
    String.raw`\prod_{k=1}^{3}\left(1+\frac{1}{2k}\sin(3k\phi+k\theta\cdot 6)\right)e^{\phi/8}\sin(\theta)+0.15`,
  ),
  sphere("apple", "Apple", String.raw`1-\cos(\theta)+0.15`),
];

export const examplesFor = (t: PlotType) => EXAMPLES.filter((e) => e.plot_type === t);
