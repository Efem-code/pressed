/* Pressed studio: the main-thread half of the ironing board. */
const Studio = (() => {
  /* a lane is one worker with one photo in hand; the editor and the queue each have their own */
  function lane() {
    let w, seq = 0; const wait = new Map();
    const worker = () => { if (!w) { w = new Worker('iron.js'); w.onmessage = e => { const p = wait.get(e.data.id); wait.delete(e.data.id); e.data.err ? p.no(new Error(e.data.err)) : p.ok(e.data.r); }; w.onerror = () => { for (const p of wait.values()) p.no(new Error('The photo tool stopped')); wait.clear(); w = null; }; } return w; };
    return { run: (opt, img) => new Promise((ok, no) => { const id = ++seq; wait.set(id, { ok, no }); worker().postMessage({ id, opt, img }, img ? [img.data.buffer] : []); }), stop: () => { w?.terminate(); w = null; } };
  }
  const { run } = lane();
  const canvas = (W, H) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(W)), height: Math.max(1, Math.round(H)) });
  const blob = (c, type, q) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('Could not save the photo')), type, q));
  async function native(file) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch { const u = URL.createObjectURL(file); try { const i = new Image(); i.src = u; await i.decode(); return i; } finally { setTimeout(() => URL.revokeObjectURL(u), 2000); } }
  }
  /* HEIC is converted once per photo, in its own worker that is closed afterwards to free memory */
  const turned = new WeakMap();
  const isHeic = async f => { const t = String.fromCharCode(...new Uint8Array(await f.slice(4, 32).arrayBuffer())); return t.startsWith('ftyp') && /hei[cxms]|hev[cxms]|mif1|msf1/.test(t); };
  async function heic(file) {
    const buf = await file.arrayBuffer(), k = new Worker('heic.js');
    try {
      const r = await new Promise((ok, no) => { k.onmessage = e => e.data.err ? no(new Error('heic: ' + e.data.err)) : ok(e.data); k.onerror = () => no(new Error('heic: stopped')); k.postMessage({ id: 1, buf }, [buf]); });
      const c = canvas(r.w, r.h); c.getContext('2d').putImageData(new ImageData(r.data, r.w, r.h), 0, 0); return await blob(c, 'image/jpeg', .94);
    } finally { k.terminate(); }
  }
  async function decode(file) {
    if (turned.has(file)) return native(turned.get(file));
    try { return await native(file); } catch (e) { if (!await isHeic(file)) throw e; const j = await heic(file); turned.set(file, j); return native(j); }
  }
  async function open(file, rot = 0) {
    const b = await decode(file), W = b.width, H = b.height, k = Math.min(1, 1000 / Math.max(W, H)), turn = rot % 2;
    const c = canvas((turn ? H : W) * k, (turn ? W : H) * k), x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high'; x.translate(c.width / 2, c.height / 2); x.rotate(rot * Math.PI / 2); x.drawImage(b, -W * k / 2, -H * k / 2, W * k, H * k); b.close?.();
    return c;
  }
  const pixels = c => ({ data: c.getContext('2d').getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height });
  /* cropped, straightened garment on nothing */
  function trim(r) {
    if (!r.box) return null;
    const a = r.angle * Math.PI / 180, co = Math.cos(a), si = Math.sin(a), cx = r.w / 2, cy = r.h / 2;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let y = r.box[1]; y <= r.box[3]; y += 2) for (let x = r.box[0]; x <= r.box[2]; x += 2) if (r.mask[y * r.w + x]) { const u = (x - cx) * co - (y - cy) * si, v = (x - cx) * si + (y - cy) * co; if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v; }
    const s = canvas(r.w, r.h); s.getContext('2d').putImageData(new ImageData(r.data, r.w, r.h), 0, 0);
    const pad = 4, c = canvas(x1 - x0 + pad * 2, y1 - y0 + pad * 2), g = c.getContext('2d');
    g.imageSmoothingQuality = 'high'; g.translate(pad - x0, pad - y0); g.rotate(a); g.drawImage(s, -cx, -cy);
    return c;
  }
  return { open, pixels, run, lane, trim, blob, canvas };
})();
