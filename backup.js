/* One .zip in the phone's Downloads: real photos you can open, plus closet.json
   that Pressed reads to restore everything. */
const Backup = (() => {
  const T = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n; });
  const crc = u => { let c = ~0; for (let i = 0; i < u.length; i++) c = T[(c ^ u[i]) & 255] ^ c >>> 8; return ~c >>> 0; };
  async function zip(files) {
    const body = [], dir = []; let off = 0;
    const D = new Date(), dt = ((D.getFullYear() - 1980) << 9 | (D.getMonth() + 1) << 5 | D.getDate()) << 16 >>> 0 | D.getHours() << 11 | D.getMinutes() << 5;
    for (const [name, blob] of files) {
      const n = new TextEncoder().encode(name), u = new Uint8Array(await blob.arrayBuffer()), c = crc(u);
      const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint32(10, dt >>> 0, true); h.setUint32(14, c, true); h.setUint32(18, u.length, true); h.setUint32(22, u.length, true); h.setUint16(26, n.length, true);
      const e = new DataView(new ArrayBuffer(46)); e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true); e.setUint16(6, 20, true); e.setUint16(8, 0x800, true); e.setUint32(12, dt >>> 0, true); e.setUint32(16, c, true); e.setUint32(20, u.length, true); e.setUint32(24, u.length, true); e.setUint16(28, n.length, true); e.setUint32(42, off, true);
      body.push(h.buffer, n, blob); dir.push(e.buffer, n); off += 30 + n.length + u.length;
    }
    const size = dir.reduce((s, x) => s + x.byteLength, 0), z = new DataView(new ArrayBuffer(22)); z.setUint32(0, 0x06054b50, true); z.setUint16(8, files.length, true); z.setUint16(10, files.length, true); z.setUint32(12, size, true); z.setUint32(16, off, true);
    return new Blob([...body, ...dir, z.buffer], { type: 'application/zip' });
  }
  async function unzip(file) {
    const tail = new DataView(await file.slice(Math.max(0, file.size - 65557)).arrayBuffer()); let p = tail.byteLength - 22; while (p >= 0 && tail.getUint32(p, true) !== 0x06054b50) p--; if (p < 0) throw new Error('that file is not a Pressed backup');
    const n = tail.getUint16(p + 10, true), at = tail.getUint32(p + 16, true), v = new DataView(await file.slice(at, at + tail.getUint32(p + 12, true)).arrayBuffer()), out = new Map(); let q = 0;
    for (let i = 0; i < n; i++) {
      const how = v.getUint16(q + 10, true), len = v.getUint32(q + 20, true), nl = v.getUint16(q + 28, true), skip = v.getUint16(q + 30, true) + v.getUint16(q + 32, true), off = v.getUint32(q + 42, true), name = new TextDecoder().decode(new Uint8Array(v.buffer, q + 46, nl));
      out.set(name, async type => { const h = new DataView(await file.slice(off, off + 30).arrayBuffer()), s = off + 30 + h.getUint16(26, true) + h.getUint16(28, true); let b = file.slice(s, s + len); if (how === 8) b = await new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob(); return new Blob([await b.arrayBuffer()], { type }); });
      q += 46 + nl + skip;
    }
    return out;
  }
  const TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }, ext = b => Object.keys(TYPES).find(k => TYPES[k] === b.type) || 'jpg';
  const everything = async () => ({ app: 'pressed', v: 4, items, suits, votes, occs: pref.get('occs', []), plans: Object.values(plans), outfits: await DB.all('outfits'), rules: await DB.all('rules'), trips: await DB.all('trips') });
  async function build() {
    const files = [], photos = [], name = new Map(items.map(i => [i.id, i.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 40) || 'piece']));
    for (const p of await DB.all('photos')) { const n = `${name.get(p.id) || 'piece'} ${p.id}`, e = { id: p.id }; for (const [k, dir] of [['cut', 'Ironed'], ['orig', 'Originals'], ['bcut', 'Ironed backs'], ['borig', 'Original backs']]) if (p[k]) { e[k] = `${dir}/${n}.${ext(p[k])}`; files.push([e[k], p[k]]); } photos.push(e); }
    files.unshift(['closet.json', new Blob([JSON.stringify({ ...await everything(), photos })])]);
    return new File([await zip(files)], `Pressed backup ${iso(new Date())}.zip`, { type: 'application/zip' });
  }
  const done = () => pref.set('backup', { at: Date.now(), edits: pref.get('edits', 0) });
  async function restore(file) {
    let j, read; const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
    if (head[0] === 80 && head[1] === 75) {
      const z = await unzip(file), c = z.get('closet.json'); if (!c) throw new Error('that file is not a Pressed backup'); j = JSON.parse(await (await c()).text());
      read = async p => { const o = {}; for (const k of ['cut', 'orig', 'bcut', 'borig']) if (p[k] && z.has(p[k])) o[k] = await z.get(p[k])(TYPES[p[k].split('.').pop()] || 'image/jpeg'); return o; };
    } else { try { j = JSON.parse(await file.text()); } catch { } read = async p => ({ cut: unb64(p.cut), orig: unb64(p.orig) }); }
    if (j?.app !== 'pressed' || !Array.isArray(j.items)) throw new Error('that file is not a Pressed backup');
    const okId = x => typeof x === 'string' && /^[a-z0-9]+$/.test(x), ids = a => (Array.isArray(a) ? a : []).filter(okId), three = (v, d) => Math.min(3, Math.max(1, Math.round(+v) || d)), day = x => /^\d{4}-\d\d-\d\d$/.test(x);
    let n = 0;
    for (const i of j.items) {
      const p = okId(i.id) && CATS.some(c => c.id === i.cat) && i.tone && j.photos?.find(p => p.id === i.id); if (!p) continue;
      const ph = await read(p); if (!ph.cut || !ph.orig) continue;
      if (!ph.bcut || !ph.borig) { delete ph.bcut; delete ph.borig; }
      const t = i.tone, item = { ...i, name: String(i.name || 'Piece').slice(0, 60), brand: String(i.brand || '').slice(0, 60), back: ph.bcut ? i.back || {} : null, tone: { name: String(t.name).replace(/[^a-z]/gi, ''), neutral: !!t.neutral, h: +t.h || 0, c: +t.c || 0, L: +t.L || 0 }, warm: three(i.warm, 2), dress: three(i.dress, 1), occ: ids(i.occ), wash: !!i.wash, worn: (Array.isArray(i.worn) ? i.worn : []).filter(day) };
      await DB.saveItem(item, { id: i.id, ...ph }); n++;
    }
    const mine = pref.get('occs', []); for (const o of j.occs || []) if (okId(o.id) && !mine.some(x => x.id === o.id)) mine.push({ id: o.id, name: String(o.name || 'Occasion').slice(0, 24), level: three(o.level, 1) }); pref.set('occs', mine);
    for (const v of j.votes || []) if (okId(v.id) && (v.v === 1 || v.v === -1)) await DB.put('votes', { id: v.id, ids: ids(v.ids), v: v.v, date: day(v.date) ? v.date : '' });
    for (const s of j.suits || []) if (okId(s.id) && okId(s.jacket) && okId(s.pants)) await DB.put('suits', { id: s.id, name: String(s.name || 'Suit').slice(0, 60), brand: String(s.brand || '').slice(0, 60), split: !!s.split, jacket: s.jacket, pants: s.pants, created: +s.created || 0 });
    for (const p of j.plans || []) if (day(p.date)) await DB.put('plans', { date: p.date, ids: ids(p.ids), worn: !!p.worn, asked: !!p.asked });
    for (const o of j.outfits || []) if (okId(o.id)) await DB.put('outfits', { id: o.id, name: String(o.name || 'Outfit').slice(0, 60), ids: ids(o.ids), created: +o.created || 0 });
    for (const r of j.rules || []) if (okId(r.id) && okId(r.a) && okId(r.b)) await DB.put('rules', { id: r.id, type: r.type === 'always' ? 'always' : 'never', a: r.a, b: r.b });
    for (const t of j.trips || []) if (okId(t.id) && Array.isArray(t.days)) await DB.put('trips', { id: t.id, name: String(t.name || 'Trip').slice(0, 60), note: String(t.note || '').slice(0, 200), occ: okId(t.occ) ? t.occ : ['', 'everyday', 'work', 'formal'][three(t.want, 1)], days: t.days.filter(d => day(d.date)).map(d => ({ date: d.date, temp: +d.temp || 0, rain: +d.rain || 0, ids: ids(d.ids) })), packed: ids(t.packed), list: (Array.isArray(t.list) ? t.list : []).map(x => ({ t: String(x.t).slice(0, 80), done: !!x.done })) });
    return n;
  }
  function unb64(s) { const m = /^data:(image\/(?:png|jpeg|webp));base64,(.*)$/.exec(s); if (!m) throw new Error('that file is not a Pressed backup'); return new Blob([Uint8Array.from(atob(m[2]), c => c.charCodeAt(0))], { type: m[1] }); }
  const edited = () => pref.set('edits', pref.get('edits', 0) + 1);
  /* remind when there is something to lose: 3 pieces never saved, 8 changes since, or two weeks with any change */
  function due() {
    if (items.length < 3 || Date.now() < pref.get('snooze', 0)) return '';
    const b = pref.get('backup', null); if (!b) return `Your ${items.length} pieces exist only in this browser. Save a backup to your phone.`;
    const n = pref.get('edits', 0) - b.edits, d = Math.floor((Date.now() - b.at) / 864e5);
    return n >= 8 || n > 0 && d >= 14 ? `Your closet has changed since your last backup ${d ? d + (d === 1 ? ' day' : ' days') + ' ago' : 'today'}.` : '';
  }
  return { build, done, restore, due, edited };
})();
