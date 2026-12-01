// Library function 2 (Product Rep. for Sin), evaluated in the log domain:
//   f(z) = prod_{n=2}^{X} beta (x/n) (pi z) prod_{k=2}^{X} (1 - z^2/(n^2 k^2)),  X = floor(Re z)
//   L = ln|f|, A = arg f, W = |f|^(-m) = exp(-m L), Gamma normalize = W / Gamma(W).
struct Params {
  xmin: f32, xmax: f32, ymin: f32, ymax: f32,
  nx: u32, ny: u32, m: f32, beta: f32,
};
@group(0) @binding(0) var<uniform> P: Params;

const PI: f32 = 3.14159265358979;

fn cmul(a: vec2f, b: vec2f) -> vec2f { return vec2f(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }

// ln|f| and arg f, summed term by term so nothing overflows.
fn eval_log(z: vec2f) -> vec2f {
  let X = i32(floor(z.x));
  var L = 0.0;
  var A = 0.0;
  let z2 = cmul(z, z);
  let pz = PI * z;
  let lpz = log(length(pz));
  let apz = atan2(pz.y, pz.x);
  for (var n = 2; n <= X; n++) {
    let nf = f32(n);
    L += log(P.beta * z.x / nf) + lpz;
    A += apz;
    for (var k = 2; k <= X; k++) {
      let a2 = nf * nf * f32(k * k);
      let t = vec2f(1.0 - z2.x / a2, -z2.y / a2);
      L += log(max(length(t), 1e-30));
      A += atan2(t.y, t.x);
    }
  }
  return vec2f(L, A);
}

// ln Gamma(x), Lanczos (g = 7); WGSL has no recursion, so the reflection is written out.
fn lanczos(x0: f32) -> f32 {
  let x = x0 - 1.0;
  var a = 0.99999999999980993;
  let c = array<f32, 8>(676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
                        12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7);
  for (var i = 0; i < 8; i++) { a += c[i] / (x + f32(i) + 1.0); }
  let t = x + 7.5;
  return 0.9189385332046727 + (x + 0.5) * log(t) - t + log(a);
}
fn lgamma(x: f32) -> f32 {
  if (x < 0.5) { return log(PI / abs(sin(PI * x))) - lanczos(1.0 - x); }
  return lanczos(x);
}

// W / Gamma(W) from ln|f|, as the Plot page's Gamma normalize does.
fn height(L: f32) -> f32 {
  let lw = -P.m * L;
  if (lw >= 80.0) { return 0.0; }
  return exp(lw - lgamma(exp(lw)));
}
