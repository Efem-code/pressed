/* Pressed: the ironing board. Runs in a Web Worker, entirely on the phone.
   1. Cut the garment out of a plain background.
   2. Iron it: remove the light and shadow that folds make, keep print and weave.
   3. Find the angle that hangs it straight.
   It relights fabric. It cannot invent cloth hidden inside a fold. */
'use strict';
let src = null; // { w, h, L, A, B, dist, noise }

const LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
const g = t => t > 0.206893 ? t * t * t : (t - 16 / 116) / 7.787;
const enc = c => c <= 0.0031308 ? c * 12.92 * 255 : (1.055 * c ** (1 / 2.4) - 0.055) * 255;
function toRgb(L, a, b) {
  const y = (L + 16) / 116, X = 0.95047 * g(y + a / 500), Y = g(y), Z = 1.08883 * g(y - b / 200);
  return [enc(3.2406 * X - 1.5372 * Y - 0.4986 * Z), enc(-0.9689 * X + 1.8758 * Y + 0.0415 * Z), enc(0.0557 * X - 0.204 * Y + 1.057 * Z)];
}

/* Three box passes: close to a gaussian, and the cost does not grow with radius. */
function blur(a, w, h, r) {
  r = Math.max(1, Math.round(r));
  let s = Float32Array.from(a), d = new Float32Array(a.length);
  const k = 1 / (2 * r + 1);
  for (let p = 0; p < 3; p++) {
    for (let y = 0; y < h; y++) {
      const o = y * w; let t = 0;
      for (let i = -r; i <= r; i++) t += s[o + Math.min(w - 1, Math.max(0, i))];
      for (let x = 0; x < w; x++) { d[o + x] = t * k; t += s[o + Math.min(w - 1, x + r + 1)] - s[o + Math.max(0, x - r)]; }
    }
    const t = new Float32Array(w);
    for (let i = -r; i <= r; i++) { const o = Math.min(h - 1, Math.max(0, i)) * w; for (let x = 0; x < w; x++) t[x] += d[o + x]; }
    for (let y = 0; y < h; y++) {
      const o = y * w, n = Math.min(h - 1, y + r + 1) * w, m = Math.max(0, y - r) * w;
      for (let x = 0; x < w; x++) { s[o + x] = t[x] * k; t[x] += d[n + x] - d[m + x]; }
    }
  }
  return s;
}

function solve(M, v) {
  const n = v.length;
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    [M[i], M[p]] = [M[p], M[i]]; [v[i], v[p]] = [v[p], v[i]];
    const q = M[i][i] || 1e-9;
    for (let r = i + 1; r < n; r++) { const m = M[r][i] / q; for (let c = i; c < n; c++) M[r][c] -= m * M[i][c]; v[r] -= m * v[i]; }
  }
  for (let i = n - 1; i >= 0; i--) { for (let c = i + 1; c < n; c++) v[i] -= M[i][c] * v[c]; v[i] /= M[i][i] || 1e-9; }
  return v;
}
const median = a => { const s = Float32Array.from(a).sort(); return s[s.length >> 1] || 0; };

function load({ data, w, h }) {
  const n = w * h, L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const r = LIN[data[p]], G = LIN[data[p + 1]], b = LIN[data[p + 2]];
    const x = f((0.4124 * r + 0.3576 * G + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * G + 0.0722 * b), z = f((0.0193 * r + 0.1192 * G + 0.9505 * b) / 1.08883);
    L[i] = 116 * y - 16; A[i] = 500 * (x - y); B[i] = 200 * (y - z);
  }
  /* The background is whatever runs round the edge. A quadratic surface follows
     lamp falloff; reweighting ignores a sleeve that touches the frame. */
  const soft = [L, A, B].map(c => blur(c, w, h, 1)), pts = [];
  const bx = Math.max(4, w * 0.035 | 0), by = Math.max(4, h * 0.035 | 0), st = Math.max(1, Math.round(Math.sqrt(n) / 300));
  for (let y = 0; y < h; y += st) for (let x = 0; x < w; x += st) if (x < bx || x >= w - bx || y < by || y >= h - by) pts.push(y * w + x);
  const basis = (x, y) => { const u = x / w * 2 - 1, v = y / h * 2 - 1; return [1, u, v, u * u, v * v, u * v]; };
  const F = pts.map(i => basis(i % w, i / w | 0));
  const mid = soft.map(c => median(pts.map(i => c[i])));
  let W = pts.map(i => { const d = Math.hypot(0.6 * (soft[0][i] - mid[0]), soft[1][i] - mid[1], soft[2][i] - mid[2]); return 1 / (1 + (d / 8) ** 4); });
  let C, res;
  for (let it = 0; it < 5; it++) {
    C = soft.map(c => {
      const M = Array.from({ length: 6 }, (_, i) => { const r = new Float64Array(6); r[i] = 1e-3; return r; }), v = new Float64Array(6);
      F.forEach((q, k) => { const o = W[k], t = o * c[pts[k]]; for (let i = 0; i < 6; i++) { v[i] += q[i] * t; for (let j = 0; j < 6; j++) M[i][j] += o * q[i] * q[j]; } });
      return solve(M, v);
    });
    res = F.map((q, k) => { let s = 0; C.forEach((c, ch) => { let e = soft[ch][pts[k]]; for (let i = 0; i < 6; i++) e -= c[i] * q[i]; s += (ch ? 1 : 0.36) * e * e; }); return Math.sqrt(s); });
    const m = Math.max(2, median(res)); W = res.map(r => 1 / (1 + (r / (3 * m)) ** 4));
  }
  const dist = new Float32Array(n), shade = new Uint8Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const q = basis(x, y), i = y * w + x; let s = 0;
    for (let ch = 0; ch < 3; ch++) {
      let e = soft[ch][i]; for (let k = 0; k < 6; k++) e -= C[ch][k] * q[k];
      /* a soft shadow beside the garment is darker, same colour: count it less */
      s += (ch ? 1 : e < 0 ? 0.2 : 0.4) * e * e;
    }
    dist[i] = Math.sqrt(s);
    /* could this be the floor in shadow? Same hue, dimmer, colour fading with the light */
    const at = C.map(c => { let v = 0; for (let k = 0; k < 6; k++) v += c[k] * q[k]; return v; }), drop = at[0] - soft[0][i], z = (soft[0][i] + 16) / (at[0] + 16);
    shade[i] = drop > 0 && drop < 40 && Math.hypot(soft[1][i] - at[1] * z, soft[2][i] - at[2] * z) < 5 ? 1 : 0;
  }
  src = { w, h, L, A, B, dist, shade, soft, Ls: soft[0], noise: median(res), rough: Float32Array.from(res).sort()[res.length * .85 | 0], small: shrink(data, w, h), score: null };
}

/* Busy backgrounds: a small neural network (U2-Netp, on the phone) finds the
   garment roughly, then local colour sharpens the edge. */
const NET = 320;
let net;
function shrink(d, w, h) {
  const t = new Float32Array(3 * NET * NET), mean = [0.485, 0.456, 0.406], sd = [0.229, 0.224, 0.225]; let hi = 1;
  for (let y = 0; y < NET; y++) for (let x = 0; x < NET; x++) {
    const x0 = x * w / NET | 0, x1 = Math.max(x0 + 1, (x + 1) * w / NET | 0), y0 = y * h / NET | 0, y1 = Math.max(y0 + 1, (y + 1) * h / NET | 0), s = [0, 0, 0]; let n = 0;
    for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) { const p = (v * w + u) * 4; s[0] += d[p]; s[1] += d[p + 1]; s[2] += d[p + 2]; n++; }
    for (let c = 0; c < 3; c++) { const z = s[c] / n; t[c * NET * NET + y * NET + x] = z; if (z > hi) hi = z; }
  }
  for (let c = 0; c < 3; c++) for (let i = 0; i < NET * NET; i++) { const k = c * NET * NET + i; t[k] = (t[k] / hi - mean[c]) / sd[c]; }
  return t;
}
async function find() {
  if (!net) {
    net = (async () => {
      importScripts('vendor/ort.wasm.min.js');
      ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = new URL('vendor/', location.href).href;
      const r = await fetch('vendor/u2netp.onnx'); if (!r.ok) throw new Error('model ' + r.status);
      return ort.InferenceSession.create(new Uint8Array(await r.arrayBuffer()), { executionProviders: ['wasm'] });
    })();
    net.catch(() => { net = null; });
  }
  const s = await net, o = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', src.small, [1, 3, NET, NET]) }), q = o[s.outputNames[0]].data;
  let lo = 1e9, hi = -1e9; for (const v of q) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const { w, h, soft } = src, n = w * h, p = new Float32Array(n), k = hi - lo || 1;
  for (let y = 0; y < h; y++) {
    const v = Math.min(NET - 1.001, Math.max(0, (y + .5) * NET / h - .5)), y0 = v | 0, fy = v - y0;
    for (let x = 0; x < w; x++) { const u = Math.min(NET - 1.001, Math.max(0, (x + .5) * NET / w - .5)), x0 = u | 0, fx = u - x0, j = y0 * NET + x0; p[y * w + x] = (((q[j] * (1 - fx) + q[j + 1] * fx) * (1 - fy) + (q[j + NET] * (1 - fx) + q[j + NET + 1] * fx) * fy) - lo) / k; }
  }
  /* what do sure-garment and sure-background look like near each pixel? */
  const F = new Float32Array(n), G = new Float32Array(n), far = blur(p, w, h, Math.max(w, h) / 160), R = Math.max(w, h) / 45;
  for (let i = 0; i < n; i++) { F[i] = p[i] > .9 && far[i] > .85 ? 1 : 0; G[i] = p[i] < .1 && far[i] < .15 ? 1 : 0; }
  const wf = blur(F, w, h, R), wg = blur(G, w, h, R), df = new Float32Array(n), dg = new Float32Array(n);
  soft.forEach((c, ch) => {
    const a = blur(F.map((v, i) => v * c[i]), w, h, R), b = blur(G.map((v, i) => v * c[i]), w, h, R), z = ch ? 1 : .5;
    for (let i = 0; i < n; i++) { if (wf[i] > 1e-3) df[i] += z * (c[i] - a[i] / wf[i]) ** 2; if (wg[i] > 1e-3) dg[i] += z * (c[i] - b[i] / wg[i]) ** 2; }
  });
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) { const sure = wf[i] > 1e-3 && wg[i] > 1e-3, c = sure ? dg[i] / (df[i] + dg[i] + 60) : p[i], mix = p[i] > .97 || p[i] < .03 ? 0 : .55; out[i] = p[i] * (1 - mix) + c * mix; }
  src.score = blur(out, w, h, 1);
}

function cut(tol, strokes, smart) {
  const { w, h, dist, shade, Ls, noise } = src, n = w * h, step = 2.5 * 2 ** ((tol - 50) / 25);
  const t = Math.min(20, Math.max(6, noise * 3 + 3)) * 2 ** ((tol - 50) / 25);
  const dist0 = smart ? new Uint8Array(n) : null, bg = new Uint8Array(n), q = new Int32Array(n); let a = 0, b = 0;
  /* A floor shadow fades in gradually; a garment starts with a sharp step. So
     follow shadow inwards only while the light changes gently. */
  const add = (i, from = i) => { if (!bg[i] && (smart ? !dist0[i] : dist[i] < t || shade[i] && Math.abs(Ls[i] - Ls[from]) < step)) { bg[i] = 1; q[b++] = i; } };
  if (smart) { const lim = Math.max(.08, Math.min(.92, .45 + (tol - 50) / 110)); for (let i = 0; i < n; i++) { dist0[i] = src.score[i] < lim ? 0 : 1; } }
  for (let x = 0; x < w; x++) { add(x); add(n - 1 - x); }
  for (let y = 0; y < h; y++) { add(y * w); add(y * w + w - 1); }
  while (a < b) { const i = q[a++], x = i % w; if (x) add(i - 1, i); if (x < w - 1) add(i + 1, i); if (i >= w) add(i - w, i); if (i < n - w) add(i + w, i); }
  /* keep the big pieces (two for a pair of shoes), drop lint */
  const lab = new Int32Array(n), size = [0], off = [0];
  for (let s = 0; s < n; s++) if (!bg[s] && !lab[s]) {
    const id = size.length; a = b = 0; q[b++] = s; lab[s] = id;
    const go = i => { if (!bg[i] && !lab[i]) { lab[i] = id; q[b++] = i; } };
    while (a < b) { const i = q[a++], x = i % w; if (x) go(i - 1); if (x < w - 1) go(i + 1); if (i >= w) go(i - w); if (i < n - w) go(i + w); }
    let edge = 0; for (let j = 0; j < b; j++) { const x = q[j] % w, y = q[j] / w | 0; if (!x || !y || x === w - 1 || y === h - 1) edge++; }
    size.push(b); off.push(edge > (w + h) / 60);
  }
  const big = size.reduce((m, v) => Math.max(m, v), 0), m = new Float32Array(n);
  for (let i = 0; i < n; i++) m[i] = lab[i] && size[lab[i]] > big * 0.12 && (!off[lab[i]] || size[lab[i]] === big) ? 1 : 0;
  /* smooth the outline: this is what takes the ripple out of a hem */
  const sm = blur(m, w, h, Math.max(1, Math.max(w, h) / 420));
  for (let i = 0; i < n; i++) m[i] = sm[i] > 0.55 ? 1 : 0;
  for (const s of strokes || []) {
    const v = s.keep ? 1 : 0, r = s.r * w;
    const dab = (cx, cy) => { for (let y = Math.max(0, cy - r | 0); y <= Math.min(h - 1, cy + r); y++) for (let x = Math.max(0, cx - r | 0); x <= Math.min(w - 1, cx + r); x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) m[y * w + x] = v; };
    s.pts.forEach(([x, y], i) => {
      const [px, py] = i ? s.pts[i - 1] : [x, y], k = Math.max(1, Math.ceil(Math.hypot((x - px) * w, (y - py) * h) / (r / 2)));
      for (let j = 1; j <= k; j++) dab((px + (x - px) * j / k) * w, (py + (y - py) * j / k) * h);
    });
  }
  return m;
}

/* Sort the fabric into its dyed colours. Shades of one dye merge; stripes and
   prints stay apart, because a printed edge is abrupt and a fold is gradual. */
function dyes(m, Ls) {
  const { w, h, A, B } = src, idx = [];
  for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) if (m[y * w + x]) idx.push(y * w + x);
  if (idx.length < 20) return null;
  const d2 = (i, c) => 0.36 * (Ls[i] - c[0]) ** 2 + (A[i] - c[1]) ** 2 + (B[i] - c[2]) ** 2;
  const C = [[median(idx.map(i => Ls[i])), median(idx.map(i => A[i])), median(idx.map(i => B[i]))]];
  while (C.length < 6) {
    const ds = idx.map(i => Math.min(...C.map(c => d2(i, c)))), o = [...ds.keys()].sort((x, y) => ds[x] - ds[y]), far = idx[o[o.length * 0.98 | 0]];
    C.push([Ls[far], A[far], B[far]]);
  }
  const near = i => { let k = 0, z = 1e9; for (let j = 0; j < C.length; j++) { const d = d2(i, C[j]); if (d < z) { z = d; k = j; } } return k; };
  let N;
  for (let it = 0; it < 10; it++) {
    const S = C.map(() => [0, 0, 0, 0]);
    for (const i of idx) { const s = S[near(i)]; s[0] += Ls[i]; s[1] += A[i]; s[2] += B[i]; s[3]++; }
    S.forEach((s, k) => { if (s[3]) C[k] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; }); N = S.map(s => s[3]);
  }
  const map = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) if (m[i]) map[i] = near(i);
  const K = C.length, jump = Array.from({ length: K }, () => Array.from({ length: K }, () => [0, 0]));
  const R = 4;
  /* only count a border with solid colour on both sides, not the blur between two dyes */
  for (let y = R; y < h - 2 * R; y += 2) for (let x = R; x < w - 2 * R; x++) {
    const i = y * w + x; if (!m[i]) continue;
    for (const o of [R, R * w]) { const j = i + o; if (m[j] && map[j] !== map[i] && m[i - o] && m[j + o] && map[i - o] === map[i] && map[j + o] === map[j]) { const p = jump[Math.min(map[i], map[j])][Math.max(map[i], map[j])]; p[0] += Math.abs(Ls[i] - Ls[j]); p[1]++; } }
  }
  const G = C.map((c, k) => ({ c: [...c], n: N[k], ks: [k] })).filter(x => x.n);
  for (let again = true; again;) {
    again = false;
    out: for (let i = 0; i < G.length; i++) for (let j = i + 1; j < G.length; j++) {
      const p = G[i], q = G[j], dL = Math.abs(p.c[0] - q.c[0]), dC = Math.hypot(p.c[1] - q.c[1], p.c[2] - q.c[2]);
      let s = 0, t = 0; for (const u of p.ks) for (const v of q.ks) { const e = jump[Math.min(u, v)][Math.max(u, v)]; s += e[0]; t += e[1]; }
      const sharp = t ? s / t / Math.max(dL, 1) : 0;
      if (dC < 5 && dL < 8 || dC < 12 && dL < 32 && sharp < 0.6) {
        const z = p.n + q.n; p.c = p.c.map((v, k) => (v * p.n + q.c[k] * q.n) / z); p.n = z; p.ks.push(...q.ks); G.splice(j, 1); again = true; break out;
      }
    }
  }
  const to = new Uint8Array(K); G.forEach((x, k) => x.ks.forEach(o => { to[o] = k; }));
  for (let i = 0; i < w * h; i++) map[i] = to[map[i]];
  return { map, G };
}

async function press({ tol = 50, iron = 90, straight = true, strokes = [], mode = 'auto' }) {
  const { w, h, L, A, B } = src, n = w * h, unit = Math.max(w, h) / 1000;
  let smart = mode === 'smart', note = '', m;
  if (mode === 'auto') smart = src.auto ??= busy();
  if (smart && !src.score) try { await find(); } catch (e) { smart = false; note = 'offline'; }
  m = cut(tol, strokes, smart);
  const Ls = blur(L, w, h, 1), dy = dyes(m, Ls), out = new Uint8ClampedArray(n * 4);
  let S = null, hex = '#888888', lab = [55, 0, 0], second = null;
  if (dy) {
    const top = dy.G.reduce((a, b) => b.n > a.n ? b : a); lab = top.c;
    const nx = dy.G.filter(x => x !== top).sort((a, b) => b.n - a.n)[0]; if (nx && nx.n > top.n * 0.25) second = nx.c;
    hex = '#' + toRgb(...top.c).map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
    if (iron > 0) {
      /* shading = how far each pixel sits from its own dye, trusted only away from print edges */
      const sh = new Float32Array(n), ok = new Float32Array(n), e = 3;
      for (let y = e; y < h - e; y++) for (let x = e; x < w - e; x++) {
        const i = y * w + x; if (!m[i]) continue;
        const k = dy.map[i], v = Ls[i] - dy.G[k].c[0];
        const same = j => m[j] && dy.map[j] === k;
        if (Math.abs(v) < 38 && same(i - e) && same(i + e) && same(i - e * w) && same(i + e * w)) { sh[i] = v; ok[i] = 1; }
      }
      const r1 = 2 * unit, r2 = 9 * unit, a1 = blur(sh, w, h, r1), b1 = blur(ok, w, h, r1), a2 = blur(sh, w, h, r2), b2 = blur(ok, w, h, r2);
      S = a1;
      for (let i = 0; i < n; i++) { const c = Math.min(1, b1[i] * 1.6), fine = b1[i] > 0.02 ? a1[i] / b1[i] : 0, wide = b2[i] > 0.01 ? a2[i] / b2[i] : 0; S[i] = c * fine + (1 - c) * wide; }
    }
  }
  const k = iron / 100, edge = blur(m, w, h, 1);
  let x0 = w, y0 = h, x1 = 0, y1 = 0, area = 0;
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const al = Math.max(0, Math.min(1, (edge[i] - 0.45) / 0.45)); if (!al) continue;
    const c = toRgb(L[i] - (S ? S[i] * k : 0), A[i], B[i]);
    out[p] = c[0]; out[p + 1] = c[1]; out[p + 2] = c[2]; out[p + 3] = al * 255;
    const x = i % w, y = i / w | 0; area++;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return { w, h, data: out, box: area ? [x0, y0, x1, y1] : null, cover: area / n, angle: straight && area ? hang(m) : 0, hex, lab, second, smart, note, rough: src.rough, mask: Uint8Array.from(m) };
}

/* A plain floor gives an even border and one clean shape. Anything else needs the network. */
function busy() {
  const { w, h, rough } = src; if (rough > 5.5) return true;
  const m = cut(50, []); let a = 0, e = 0;
  for (let i = 0; i < w * h; i++) a += m[i];
  for (let x = 0; x < w; x++) e += m[x] + m[(h - 1) * w + x]; for (let y = 0; y < h; y++) e += m[y * w] + m[y * w + w - 1];
  a /= w * h; e /= 2 * (w + h); return a < .03 || a > .8 || e > .12;
}

/* Most clothes mirror left to right. Try small turns, keep the most symmetrical. */
function hang(m) {
  const { w, h } = src, P = []; let sx = 0, sy = 0;
  const st = Math.max(2, Math.round(Math.max(w, h) / 160));
  for (let y = 0; y < h; y += st) for (let x = 0; x < w; x += st) if (m[y * w + x]) { P.push([x, y]); sx += x; sy += y; }
  if (P.length < 50) return 0;
  const cx = sx / P.length, cy = sy / P.length;
  const score = deg => {
    const t = deg * Math.PI / 180, c = Math.cos(2 * t), s = Math.sin(2 * t); let hit = 0;
    /* mirror across an axis leaning by t through the centre */
    for (const [x, y] of P) { const u = x - cx, v = y - cy, X = Math.round(cx - c * u + s * v), Y = Math.round(cy + s * u + c * v); if (X >= 0 && Y >= 0 && X < w && Y < h && m[Y * w + X]) hit++; }
    return hit / P.length - Math.abs(deg) * 0.0004;
  };
  let best = 0, z = score(0); const flat = z;
  for (let d = -25; d <= 25; d += 1) { const s = score(d); if (s > z) { z = s; best = d; } }
  return z > 0.8 && z - flat > 0.01 ? best : 0;
}

/* one job at a time: the photo in hand must not change halfway */
let line = Promise.resolve();
onmessage = e => {
  const { id, img, opt } = e.data;
  line = line.then(async () => {
    try { if (img) load(img); const r = await press(opt); postMessage({ id, r }, [r.data.buffer, r.mask.buffer]); }
    catch (err) { postMessage({ id, err: String(err && err.message || err) }); }
  });
};
