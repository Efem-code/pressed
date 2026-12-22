/* Reads HEIC photos (the default on many Samsung phones and iPhones), which
   Chrome cannot open. Uses libheif, on the phone. Returns a picture at most
   1600 px on its long side, turned the right way up. */
'use strict';
let lib;
const ready = () => lib ||= (async () => {
  importScripts('vendor/libheif.js');
  const r = await fetch('vendor/libheif.wasm'); if (!r.ok) throw new Error('offline');
  const m = libheif({ wasmBinary: await r.arrayBuffer() }); return m.ready ? (await m.ready, m) : await m;
})().catch(e => { lib = null; throw new Error('offline'); });
/* Phones normally store the turn as an 'irot' box, which libheif applies. Some
   files only carry it in EXIF, so read that when there is no such box. */
function exifTurn(u) {
  const at = (i, t) => { for (let j = 0; j < t.length; j++) if (u[i + j] !== t.charCodeAt(j)) return false; return true; };
  for (let i = 0; i < Math.min(u.length, 65536); i++) if (at(i, 'irot') || at(i, 'imir')) return 1;
  /* the word also appears in the file's index, so check that real EXIF follows */
  for (let i = 0; i < u.length - 14; i++) if (u[i] === 69 && at(i, 'Exif\0\0') && (at(i + 6, 'II*\0') || at(i + 6, 'MM\0*'))) {
    const v = new DataView(u.buffer, u.byteOffset + i + 6), le = u[i + 6] === 73;
    try { const o = v.getUint32(4, le), n = v.getUint16(o, le); for (let k = 0; k < n; k++) if (v.getUint16(o + 2 + k * 12, le) === 0x0112) return v.getUint16(o + 10 + k * 12, le); } catch { }
  }
  return 1;
}
onmessage = async e => {
  const { id, buf } = e.data;
  try {
    const m = await ready(), list = new m.HeifDecoder().decode(new Uint8Array(buf)); if (!list.length) throw new Error('no picture inside');
    const im = list.find(i => i.is_primary?.()) || list[0], w = im.get_width(), h = im.get_height();
    const full = await new Promise((ok, no) => im.display({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }, d => d ? ok(d.data) : no(new Error('damaged photo'))));
    list.forEach(i => i.free?.());
    const k = Math.min(1, 1600 / Math.max(w, h)), W = Math.round(w * k), H = Math.round(h * k), out = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) { const y0 = y * h / H | 0, y1 = Math.max(y0 + 1, (y + 1) * h / H | 0); for (let x = 0; x < W; x++) { const x0 = x * w / W | 0, x1 = Math.max(x0 + 1, (x + 1) * w / W | 0); let r = 0, g = 0, b = 0; for (let v = y0; v < y1; v++) for (let u = x0, p = (v * w + x0) * 4; u < x1; u++, p += 4) { r += full[p]; g += full[p + 1]; b += full[p + 2]; } const n = (y1 - y0) * (x1 - x0), q = (y * W + x) * 4; out[q] = r / n; out[q + 1] = g / n; out[q + 2] = b / n; out[q + 3] = 255; } }
    const o = exifTurn(new Uint8Array(buf)); if (![3, 6, 8].includes(o)) return postMessage({ id, w: W, h: H, data: out }, [out.buffer]);
    const w2 = o === 3 ? W : H, h2 = o === 3 ? H : W, src = new Uint32Array(out.buffer), t = new Uint32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [X, Y] = o === 6 ? [H - 1 - y, x] : o === 8 ? [y, W - 1 - x] : [W - 1 - x, H - 1 - y]; t[Y * w2 + X] = src[y * W + x]; }
    postMessage({ id, w: w2, h: h2, data: new Uint8ClampedArray(t.buffer) }, [t.buffer]);
  } catch (err) { postMessage({ id, err: String(err?.message || err) }); }
};
