import { useEffect, useRef } from "react";
import type { GreenResult } from "@/lib/green";

const PRIME = "#34d399";
const COMPOSITE = "#f97316";

function inkColor(el: HTMLElement) {
  return getComputedStyle(el).color || "#ddd";
}

/** ln|b_N| as a surface, each integer's contour on it, and the outward normal derivative as arrows. */
export function Green3D({
  data,
  arrows,
  className,
}: {
  data: GreenResult;
  arrows: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let cancelled = false;
    const lift = (data.z.flat().reduce((a, b) => Math.max(a, b), -Infinity) - data.floor) * 0.01;
    void import("plotly.js-gl3d-dist-min").then(({ default: Plotly }) => {
      if (cancelled) return;
      const ink = inkColor(el);
      const traces: unknown[] = [
        {
          type: "surface",
          x: data.x,
          y: data.y,
          z: data.z,
          colorscale: "Viridis",
          showscale: false,
          opacity: 0.95,
          hovertemplate: "Re %{x:.2f}<br>Im %{y:.2f}<br>ln|b| %{z:.2f}<extra></extra>",
          contours: { z: { show: true, usecolormap: true, highlightcolor: "#fff", project: { z: false } } },
          lighting: { ambient: 0.6, diffuse: 0.7, specular: 0.15, roughness: 0.6 },
        },
      ];
      for (const r of data.rings) {
        const color = r.prime ? PRIME : COMPOSITE;
        traces.push({
          type: "scatter3d",
          mode: "lines",
          x: r.ring.x,
          y: r.ring.y,
          z: r.ring.z.map((z) => z + lift),
          line: { color, width: 6 },
          name: `n = ${r.n}`,
          showlegend: false,
          hovertemplate: `n = ${r.n}<br>flux / 2π = ${r.flux.toFixed(3)}<br>zeros inside = ${r.zeros}<extra></extra>`,
        });
        if (arrows) {
          traces.push({
            type: "cone",
            x: r.arrows.x,
            y: r.arrows.y,
            z: r.arrows.z.map((z) => z + lift),
            u: r.arrows.dn.map((d, i) => d * (r.arrows.ux[i] ?? 0)),
            v: r.arrows.dn.map((d, i) => d * (r.arrows.uy[i] ?? 0)),
            w: r.arrows.dn.map(() => 0),
            sizemode: "scaled",
            sizeref: 0.5,
            anchor: "tail",
            colorscale: [
              [0, color],
              [1, color],
            ],
            showscale: false,
            hoverinfo: "skip",
          });
        }
      }
      traces.push({
        type: "scatter3d",
        mode: "text",
        x: data.rings.map((r) => r.n),
        y: data.rings.map(() => 0),
        z: data.rings.map((r) => Math.max(...r.ring.z) + lift * 8),
        text: data.rings.map((r) => (r.prime ? `${r.n}` : `${r.n}·${r.zeros}`)),
        textfont: { color: data.rings.map((r) => (r.prime ? PRIME : COMPOSITE)), size: 11 },
        showlegend: false,
        hoverinfo: "skip",
      });
      const axis = (title: string) => ({
        title: { text: title, font: { color: ink } },
        color: ink,
        gridcolor: "rgba(127,127,127,0.25)",
        zerolinecolor: "rgba(127,127,127,0.4)",
        backgroundcolor: "rgba(0,0,0,0)",
      });
      void Plotly.react(
        el,
        traces,
        {
          paper_bgcolor: "rgba(0,0,0,0)",
          font: { color: ink },
          margin: { l: 0, r: 0, t: 0, b: 0 },
          scene: {
            xaxis: axis("Re z"),
            yaxis: axis("Im z"),
            zaxis: axis("ln |b_N(z)|"),
            aspectmode: "manual",
            aspectratio: { x: 2.6, y: 0.9, z: 0.75 },
            camera: { eye: { x: 0.35, y: -2.05, z: 1.05 }, center: { x: 0, y: 0, z: -0.12 } },
          },
        },
        { displaylogo: false, responsive: true },
      ).then(() => Plotly.Plots.resize(el));
    });
    return () => {
      cancelled = true;
    };
  }, [data, arrows]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      void import("plotly.js-gl3d-dist-min").then(({ default: Plotly }) => {
        if (el.querySelector(".plot-container")) Plotly.Plots.resize(el);
      });
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (el) void import("plotly.js-gl3d-dist-min").then(({ default: Plotly }) => Plotly.purge(el));
    };
  }, []);

  return <div ref={ref} className={className} />;
}
