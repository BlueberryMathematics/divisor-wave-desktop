// Domain coloring, evaluated per pixel: hue = arg f, brightness bands = ln|f|.
struct VOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f };

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> VOut {
  let p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var o: VOut;
  o.pos = vec4f(p[vi], 0.0, 1.0);
  o.uv = p[vi] * 0.5 + 0.5;
  return o;
}

fn hsv(h: f32, s: f32, v: f32) -> vec3f {
  let k = vec3f(5.0, 3.0, 1.0);
  let p = abs(fract(vec3f(h) + k / 6.0) * 6.0 - 3.0);
  return v * mix(vec3f(1.0), clamp(p - 1.0, vec3f(0.0), vec3f(1.0)), s);
}

@fragment
fn fs(v: VOut) -> @location(0) vec4f {
  let z = vec2f(mix(P.xmin, P.xmax, v.uv.x), mix(P.ymin, P.ymax, v.uv.y));
  let la = eval_log(z);
  let hue = fract(la.y / 6.2831853);
  let band = fract(la.x / 24.0);                // a band every e^24 in |f| (ln|f| spans hundreds here)
  let val = 0.55 + 0.45 * band;
  return vec4f(hsv(hue, 0.85, val), 1.0);
}
