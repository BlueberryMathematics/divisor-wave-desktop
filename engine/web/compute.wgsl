@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;  // (height, ln|f|, arg f, 0)

@compute @workgroup_size(8, 8)
fn grid(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= P.nx || id.y >= P.ny) { return; }
  let fx = f32(id.x) / f32(P.nx - 1u);
  let fy = f32(id.y) / f32(P.ny - 1u);
  let z = vec2f(mix(P.xmin, P.xmax, fx), mix(P.ymin, P.ymax, fy));
  let la = eval_log(z);
  out[id.y * P.nx + id.x] = vec4f(height(la.x), la.x, la.y, 0.0);
}
