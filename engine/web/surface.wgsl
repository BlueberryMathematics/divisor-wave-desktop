@group(0) @binding(1) var<storage, read> grid: array<vec4f>;
struct View { mvp: mat4x4f, zscale: f32, hmax: f32, _a: f32, _b: f32 };
@group(0) @binding(2) var<uniform> V: View;

struct VOut { @builtin(position) pos: vec4f, @location(0) h: f32, @location(1) n: vec3f };

fn hat(i: u32, j: u32) -> f32 { return grid[j * P.nx + i].x; }
fn world(i: u32, j: u32) -> vec3f {
  let x = mix(P.xmin, P.xmax, f32(i) / f32(P.nx - 1u));
  let y = mix(P.ymin, P.ymax, f32(j) / f32(P.ny - 1u));
  return vec3f(x, y, hat(i, j) / V.hmax * V.zscale);
}

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> VOut {
  let i = vi % P.nx;
  let j = vi / P.nx;
  let p = world(i, j);
  let px = world(min(i + 1u, P.nx - 1u), j) - world(max(i, 1u) - 1u, j);
  let py = world(i, min(j + 1u, P.ny - 1u)) - world(i, max(j, 1u) - 1u);
  var o: VOut;
  o.pos = V.mvp * vec4f(p, 1.0);
  o.h = hat(i, j) / V.hmax;
  o.n = normalize(cross(px, py));
  return o;
}

// viridis, polynomial fit (Matt Zucker / mattz, CC0)
fn viridis(t0: f32) -> vec3f {
  let t = clamp(t0, 0.0, 1.0);
  let c0 = vec3f(0.2777273272234177, 0.005407344544966578, 0.3340998053353061);
  let c1 = vec3f(0.1050930431085774, 1.404613529898575, 1.384590162594685);
  let c2 = vec3f(-0.3308618287255563, 0.214847559468213, 0.09509516302823659);
  let c3 = vec3f(-4.634230498983486, -5.799100973351585, -19.33244095627987);
  let c4 = vec3f(6.228269936347081, 14.17993336680509, 56.69055260068105);
  let c5 = vec3f(4.776384997670288, -13.74514537774601, -65.35303263337234);
  let c6 = vec3f(-5.435455855934631, 4.645852612178535, 26.3124352495832);
  return c0 + t * (c1 + t * (c2 + t * (c3 + t * (c4 + t * (c5 + t * c6)))));
}

@fragment
fn fs(v: VOut, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  var n = normalize(v.n);
  if (!ff) { n = -n; }
  let l = normalize(vec3f(-0.4, -0.6, 0.7));
  let d = 0.35 + 0.65 * abs(dot(n, l));
  return vec4f(viridis(v.h) * d, 1.0);
}
