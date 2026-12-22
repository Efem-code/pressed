/* Which way is up? A phone held flat over a bed cannot tell, so look at the
   garment: collar, hem, sleeves, legs. A tiny network (130 KB, on the phone)
   scores all four turns. Trained on Fashion-MNIST by Zalando Research (MIT). */
const Upright = (() => {
  const N = 24, H = 112, G = 32, SHAPE = [2 * N * N * H, H, H * G, G, G], SURE = 0.93;
  let net;
  const load = () => net ||= (async () => {
    const r = await fetch('upright.bin'); if (!r.ok) throw new Error('upright ' + r.status);
    const b = await r.arrayBuffer(); let o = 0;
    return SHAPE.map(n => { const s = new DataView(b).getFloat32(o, true), q = new Int8Array(b, o + 4, n); o += 4 + n; return Float32Array.from(q, v => v * s); });
  })().catch(e => { net = null; throw e; });
  /* shrink the cut-out garment to 24 x 24: its shape, and its light and dark */
  function look({ w, h, data, mask, box }) {
    const [x0, y0, X1, Y1] = box, x1 = X1 + 1, y1 = Y1 + 1, s = Math.max(x1 - x0, y1 - y0), ox = (x0 + x1 - s) / 2, oy = (y0 + y1 - s) / 2, a = new Float32Array(N * N), v = new Float32Array(N * N), k = s / N;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      let n = 0, c = 0, l = 0;
      for (let y = Math.round(oy + j * k); y < oy + (j + 1) * k; y += 2) for (let x = Math.round(ox + i * k); x < ox + (i + 1) * k; x += 2) { n++; if (x < 0 || y < 0 || x >= w || y >= h) continue; const p = y * w + x; if (mask[p]) { c++; l += (data[p * 4] * .299 + data[p * 4 + 1] * .587 + data[p * 4 + 2] * .114) / 255; } }
      a[j * N + i] = n ? c / n : 0; v[j * N + i] = c ? l / c : 0;
    }
    let W = 0, m = 0, d = 0; for (let i = 0; i < N * N; i++) { W += a[i]; m += v[i] * a[i]; } m /= W; for (let i = 0; i < N * N; i++) d += (v[i] - m) ** 2 * a[i]; d = Math.sqrt(d / W) + .04;
    for (let i = 0; i < N * N; i++) { v[i] = Math.max(-2.5, Math.min(2.5, (v[i] - m) / d)) * a[i] * .5; a[i] -= .4; }
    return [a, v];
  }
  const spin = g => { const o = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) o[y * N + x] = g[(N - 1 - x) * N + y]; return o; }; /* a quarter turn clockwise */
  const flip = g => { const o = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) o[y * N + x] = g[y * N + N - 1 - x]; return o; };
  function score([a, v], [A, ab, B, bb, C]) {
    const h = new Float32Array(H), g = new Float32Array(G); h.set(ab); g.set(bb);
    for (let i = 0; i < N * N; i++) for (let j = 0; j < H; j++) h[j] += a[i] * A[i * H + j] + v[i] * A[(N * N + i) * H + j];
    for (let i = 0; i < H; i++) if (h[i] > 0) for (let j = 0; j < G; j++) g[j] += h[i] * B[i * G + j];
    let s = 0; for (let j = 0; j < G; j++) if (g[j] > 0) s += g[j] * C[j]; return s;
  }
  async function chances(r) {
    /* four opinions: with shading and by shape alone (bold prints mislead), each also in the mirror */
    const W = await load(), g = look(r), none = new Float32Array(N * N), sum = [0, 0, 0, 0];
    const soft = s => { const m = Math.max(...s), e = s.map(x => Math.exp(x - m)), t = e.reduce((x, y) => x + y); return e.map(x => x / t); };
    for (const see of [g, [g[0], none]]) for (const mirror of [false, true]) {
      let q = mirror ? see.map(flip) : see; const s = []; for (let k = 0; k < 4; k++) { s.push(score(q, W)); q = q.map(spin); }
      soft(s).forEach((p, k) => sum[mirror ? (4 - k) % 4 : k] += Math.log(p + 1e-9) / 4);
    }
    return soft(sum);
  }
  /* quarter turns clockwise that put it upright; 0 when it is fine or unclear */
  async function turns(r) { if (!r.box) return 0; const p = await chances(r), k = p.indexOf(Math.max(...p)); return p[k] >= SURE || p[k] >= 0.6 && p[0] < 0.08 ? k : 0; }
  return { turns, chances };
})();
