const REGION = { xmin: 2, xmax: 20, ymin: -5, ymax: 5, m: 0.36, beta: 0.1468 };
const $ = (id) => document.getElementById(id);
const fail = (msg) => { $("err").style.display = "block"; $("err").textContent = msg; throw new Error(msg); };
const text = (f) => fetch(f).then((r) => r.text());

if (!navigator.gpu) fail("This browser has no WebGPU.");
const adapter = await navigator.gpu.requestAdapter();
if (!adapter) fail("No WebGPU adapter.");
const device = await adapter.requestDevice();
const format = navigator.gpu.getPreferredCanvasFormat();
const [core, comp, surf, dom] = await Promise.all(["fn2.wgsl", "compute.wgsl", "surface.wgsl", "domain.wgsl"].map(text));

device.addEventListener("uncapturederror", (e) => fail(String(e.error.message)));
for (const [name, code] of [["compute", core + comp], ["surface", core + surf], ["domain", core + dom]]) {
  const info = await device.createShaderModule({ code }).getCompilationInfo();
  const errs = info.messages.filter((x) => x.type === "error");
  if (errs.length) fail(`${name}: ${errs.map((x) => `${x.lineNum}:${x.linePos} ${x.message}`).join("; ")}`);
}
const params = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
const view = device.createBuffer({ size: 80, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
const compPipe = device.createComputePipeline({
  layout: "auto",
  compute: { module: device.createShaderModule({ code: core + comp }), entryPoint: "grid" },
});
const surfMod = device.createShaderModule({ code: core + surf });
const surfPipe = device.createRenderPipeline({
  layout: "auto",
  vertex: { module: surfMod, entryPoint: "vs" },
  fragment: { module: surfMod, entryPoint: "fs", targets: [{ format }] },
  primitive: { topology: "triangle-list" },
  depthStencil: { format: "depth24plus", depthWriteEnabled: true, depthCompare: "less" },
  multisample: { count: 4 },
});
const domMod = device.createShaderModule({ code: core + dom });
const domPipe = device.createRenderPipeline({
  layout: "auto",
  vertex: { module: domMod, entryPoint: "vs" },
  fragment: { module: domMod, entryPoint: "fs", targets: [{ format }] },
});

let nx = 0, ny = 0, gridBuf, indexBuf, indexCount, hmax = 1;

function writeParams() {
  const b = new ArrayBuffer(32), f = new Float32Array(b), u = new Uint32Array(b);
  f.set([REGION.xmin, REGION.xmax, REGION.ymin, REGION.ymax]);
  u[4] = nx; u[5] = ny; f[6] = REGION.m; f[7] = REGION.beta;
  device.queue.writeBuffer(params, 0, b);
}

async function compute(n) {
  nx = n; ny = Math.round(n * (REGION.ymax - REGION.ymin) / (REGION.xmax - REGION.xmin));
  writeParams();
  gridBuf = device.createBuffer({ size: nx * ny * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const read = device.createBuffer({ size: nx * ny * 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const bg = device.createBindGroup({ layout: compPipe.getBindGroupLayout(0), entries: [
    { binding: 0, resource: { buffer: params } }, { binding: 1, resource: { buffer: gridBuf } }] });
  const t0 = performance.now();
  const enc = device.createCommandEncoder();
  const pass = enc.beginComputePass();
  pass.setPipeline(compPipe); pass.setBindGroup(0, bg);
  pass.dispatchWorkgroups(Math.ceil(nx / 8), Math.ceil(ny / 8)); pass.end();
  device.queue.submit([enc.finish()]);
  await device.queue.onSubmittedWorkDone();
  const ms = performance.now() - t0;
  const enc2 = device.createCommandEncoder();
  enc2.copyBufferToBuffer(gridBuf, 0, read, 0, nx * ny * 16);
  device.queue.submit([enc2.finish()]);
  await read.mapAsync(GPUMapMode.READ);
  const data = new Float32Array(read.getMappedRange().slice(0));
  read.unmap();
  hmax = 0; for (let i = 0; i < data.length; i += 4) if (Number.isFinite(data[i])) hmax = Math.max(hmax, data[i]);
  const idx = new Uint32Array((nx - 1) * (ny - 1) * 6); let k = 0;
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    idx.set([a, b, d, a, d, c], k); k += 6;
  }
  indexBuf = device.createBuffer({ size: idx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(indexBuf, 0, idx); indexCount = idx.length;
  $("stats").textContent = `${nx}×${ny} = ${(nx * ny).toLocaleString()} points, compute ${ms.toFixed(1)} ms, max height ${hmax.toFixed(2)}`;
  window.__engineStats = { nx, ny, ms, hmax };
  window.__engineData = data;
}

// camera
let az = -70 * Math.PI / 180, el = 30 * Math.PI / 180, dist = 26;
const sc = $("surf");
sc.addEventListener("pointermove", (e) => { if (e.buttons) { az -= e.movementX * 0.01; el = Math.min(1.5, Math.max(-0.2, el + e.movementY * 0.01)); } });
sc.addEventListener("wheel", (e) => { e.preventDefault(); dist *= Math.exp(e.deltaY * 0.001); }, { passive: false });

function mvp(aspect) {
  const cx = (REGION.xmin + REGION.xmax) / 2, cy = (REGION.ymin + REGION.ymax) / 2;
  const eye = [cx + dist * Math.cos(el) * Math.cos(az), cy + dist * Math.cos(el) * Math.sin(az), dist * Math.sin(el)];
  const f = norm(sub([cx, cy, 0.8], eye)), s = norm(cross(f, [0, 0, 1])), u = cross(s, f);
  const V = [s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -dot(s, eye), -dot(u, eye), dot(f, eye), 1];
  const fov = 0.6, n = 0.1, fa = 200, t = 1 / Math.tan(fov / 2);
  const P = [t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, fa / (n - fa), -1, 0, 0, (n * fa) / (n - fa), 0];
  return mul(P, V);
}
const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
function mul(A, B) { const r = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let rr = 0; rr < 4; rr++) for (let k = 0; k < 4; k++) r[c * 4 + rr] += A[k * 4 + rr] * B[c * 4 + k]; return r; }

function setup(canvas) {
  const ctx = canvas.getContext("webgpu");
  ctx.configure({ device, format, alphaMode: "opaque" });
  return ctx;
}
const sctx = setup(sc), dctx = setup($("dom"));
const msaa = device.createTexture({ size: [sc.width, sc.height], sampleCount: 4, format, usage: GPUTextureUsage.RENDER_ATTACHMENT });
const depth = device.createTexture({ size: [sc.width, sc.height], sampleCount: 4, format: "depth24plus", usage: GPUTextureUsage.RENDER_ATTACHMENT });

function frame() {
  const m = mvp(sc.width / sc.height);
  const vb = new Float32Array(20); vb.set(m); vb[16] = Number($("zs").value); vb[17] = hmax || 1;
  device.queue.writeBuffer(view, 0, vb);
  const bg = device.createBindGroup({ layout: surfPipe.getBindGroupLayout(0), entries: [
    { binding: 0, resource: { buffer: params } }, { binding: 1, resource: { buffer: gridBuf } }, { binding: 2, resource: { buffer: view } }] });
  const enc = device.createCommandEncoder();
  const p = enc.beginRenderPass({
    colorAttachments: [{ view: msaa.createView(), resolveTarget: sctx.getCurrentTexture().createView(), loadOp: "clear", storeOp: "discard", clearValue: { r: 0.04, g: 0.05, b: 0.07, a: 1 } }],
    depthStencilAttachment: { view: depth.createView(), depthLoadOp: "clear", depthClearValue: 1, depthStoreOp: "discard" },
  });
  p.setPipeline(surfPipe); p.setBindGroup(0, bg); p.setIndexBuffer(indexBuf, "uint32"); p.drawIndexed(indexCount); p.end();
  device.queue.submit([enc.finish()]);
  requestAnimationFrame(frame);
}

function drawDomain() {
  const bg = device.createBindGroup({ layout: domPipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: params } }] });
  const enc = device.createCommandEncoder();
  const p = enc.beginRenderPass({ colorAttachments: [{ view: dctx.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store" }] });
  p.setPipeline(domPipe); p.setBindGroup(0, bg); p.draw(3); p.end();
  device.queue.submit([enc.finish()]);
}

$("res").addEventListener("change", async () => { await compute(Number($("res").value)); drawDomain(); });
await compute(Number($("res").value));
drawDomain();
requestAnimationFrame(frame);
