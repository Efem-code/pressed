/* Pressed stylist: plain rules, no network. Scores every sensible combination. */
const CATS = [
  { id: 'top', name: 'Tops', one: 'Top' }, { id: 'bottom', name: 'Bottoms', one: 'Bottom' },
  { id: 'dress', name: 'Dresses and suits', one: 'Dress or suit' }, { id: 'layer', name: 'Layers', one: 'Layer' },
  { id: 'shoes', name: 'Shoes', one: 'Shoes' }, { id: 'extra', name: 'Extras', one: 'Extra' }
];
const FEELS = [{ id: 'hot', name: 'Hot', t: 27 }, { id: 'mild', name: 'Mild', t: 18 }, { id: 'cool', name: 'Cool', t: 9 }, { id: 'cold', name: 'Cold', t: -5 }];
const DRESS = ['Casual', 'Smart', 'Dressy'], WARM = ['Light', 'Medium', 'Warm'];

function toneOf([L, a, b]) {
  const c = Math.hypot(a, b), h = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
  let name, neutral = true;
  if (c < 9) name = L > 86 ? 'white' : L > 28 ? 'grey' : 'black';
  else if (L < 32 && h > 235 && h < 315) name = 'navy';
  else if (h > 45 && h < 105 && c < 26) name = L > 78 ? 'cream' : L > 50 ? 'beige' : 'brown';
  else if (h > 30 && h < 90 && L < 45) name = 'brown';
  else {
    neutral = false;
    name = h < 15 || h >= 345 ? (L > 65 ? 'pink' : 'burgundy') : h < 48 ? (L > 70 ? 'peach' : 'red') : h < 72 ? 'orange' : h < 105 ? (L < 60 ? 'olive' : 'yellow') : h < 170 ? 'green' : h < 225 ? 'teal' : h < 300 ? 'blue' : h < 325 ? 'purple' : 'pink';
  }
  return { name, neutral, h, c, L };
}

const Stylist = (() => {
  const pair = (x, y) => {
    const a = x.tone, b = y.tone;
    if (a.neutral && b.neutral) return a.name === b.name && a.name !== 'black' ? 0 : 2 + Math.min(1, Math.abs(a.L - b.L) / 50);
    if (a.neutral || b.neutral) return 3;
    let d = Math.abs(a.h - b.h); d = Math.min(d, 360 - d);
    return d < 35 ? 1.5 : d > 150 ? 1 : -2;
  };
  const days = d => (Date.now() - new Date(d + 'T12:00')) / 864e5;
  const rest = i => { const l = (i.worn || []).at(-1); if (!l) return 0.8; const n = days(l); return n < 3 ? -4 : n < 7 ? -1.5 : n < 14 ? 0 : 0.6; };
  function score(set, want, temp) {
    let s = 0, n = 0;
    for (let i = 0; i < set.length; i++) for (let j = i + 1; j < set.length; j++) { s += pair(set[i], set[j]); n++; }
    if (n) s /= n;
    for (const i of set) { s += rest(i) * (i.cat === 'shoes' || i.cat === 'extra' ? 0.25 : 1); if (i.cat !== 'extra') s -= Math.abs(i.dress - want) * 1.6; }
    const need = temp >= 24 ? 1 : temp >= 14 ? 1.5 : temp >= 5 ? 2.2 : 3;
    const body = set.filter(i => !['shoes', 'extra', 'layer'].includes(i.cat)), av = body.reduce((t, i) => t + i.warm, 0) / (body.length || 1), layer = set.find(i => i.cat === 'layer');
    s -= Math.abs(av - need) * 1.4;
    if (layer) s += temp >= 22 ? -5 : temp < 14 ? 2.5 - Math.abs(layer.warm - need) : 0.3 - Math.abs(layer.warm - 1.5);
    return s;
  }
  /* pairing rules: never together, always together */
  const allowed = (set, rules, final) => { const has = id => set.some(i => i.id === id); return rules.every(r => r.type === 'never' ? !(has(r.a) && has(r.b)) : !final || has(r.a) === has(r.b)); };
  /* bring in the partner of every "always" piece, or give up if its place is taken */
  function complete(set, items, rules) {
    let s = set;
    for (let n = 0; n < 8; n++) {
      const r = rules.find(r => r.type === 'always' && s.some(i => i.id === r.a) !== s.some(i => i.id === r.b)); if (!r) break;
      const b = items.find(i => i.id === (s.some(i => i.id === r.a) ? r.b : r.a));
      if (!b || b.wash || s.some(i => i.cat === b.cat) || ['top', 'bottom', 'dress'].includes(b.cat)) return null; s = [...s, b];
    }
    return allowed(s, rules, true) ? s : null;
  }
  function suggest(items, { want, temp, avoid = [], rules = [], have = null }) {
    rules = rules.filter(r => items.some(i => i.id === r.a) && items.some(i => i.id === r.b));
    const packed = s => have ? s.reduce((t, i) => t + (have.has(i.id) ? { bottom: 2.4, layer: 3, shoes: 3, dress: -3, top: -3, extra: 1 }[i.cat] : i.cat === 'shoes' || i.cat === 'layer' ? -2 : -.5), 0) : 0, rate = s => score(s, want, temp) + packed(s);
    const of = c => items.filter(i => i.cat === c && !i.wash && !avoid.includes(i.id));
    const mix = (a, n) => a.map(x => [Math.random(), x]).sort((p, q) => p[0] - q[0]).slice(0, n).map(x => x[1]);
    const base = mix(of('dress'), 30).map(d => [d]);
    for (const t of mix(of('top'), 40)) for (const b of mix(of('bottom'), 40)) base.push([t, b]);
    const top = base.map(s => complete(s, items, rules)).filter(Boolean).map(s => [rate(s) + Math.random() * 0.8, s]).sort((a, b) => b[0] - a[0]).slice(0, 40);
    const grow = (s, cat, must) => { let best = must ? null : s, z = must ? -1e9 : rate(s); if (s.some(i => i.cat === cat)) return s; for (const x of of(cat)) { const t = complete([...s, x], items, rules); if (!t) continue; const v = rate(t); if (v > z) { z = v; best = t; } } return best || s; };
    const seen = {}, out = [];
    for (const [r, s] of top.map(([r, s]) => { let o = temp < 22 ? grow(s, 'layer', temp < 12) : s; o = grow(o, 'shoes', true); o = grow(o, 'extra', false); return [rate(o) + Math.random() * 0.8, o]; }).sort((a, b) => b[0] - a[0])) {
      /* do not offer the same hero piece five times running */
      const k = s[0].id; if ((seen[k] = (seen[k] || 0) + 1) > 3) continue; out.push(s.map(i => i.id));
    }
    return out;
  }
  /* a small suitcase: one outfit a day, leaning on pieces already packed */
  function pack(items, days, want, rules) {
    const clean = items.map(i => ({ ...i, wash: false })), have = new Set(), uses = {};
    return days.map((d, n) => {
      const tired = clean.filter(i => (uses[i.id] || 0) >= ({ top: Math.ceil(days.length / 6), dress: 1, bottom: 3 }[i.cat] || 99)).map(i => i.id);
      const o = [[...tired], []].map(avoid => Stylist.suggest(clean, { want, temp: d.temp, rules, have, avoid })[0]).find(Boolean) || [];
      o.forEach(id => { have.add(id); uses[id] = (uses[id] || 0) + 1; }); return { ...d, ids: o };
    });
  }
  function why(set, temp, rain = 0) {
    const body = set.filter(i => ['top', 'bottom', 'dress', 'layer'].includes(i.cat)), names = [...new Set(body.map(i => i.tone.name))], bold = body.filter(i => !i.tone.neutral);
    const col = names.length === 1 ? `All ${names[0]}, head to toe.` : !bold.length ? `Easy neutrals: ${names.join(' and ')}.` : bold.length === 1 ? `The ${bold[0].tone.name} stands out against ${body.filter(i => i.tone.neutral).map(i => i.tone.name).filter((v, i, a) => a.indexOf(v) === i).join(' and ') || 'nothing else'}.` : `Colour on colour: ${names.join(' and ')}.`;
    const lay = set.find(i => i.cat === 'layer');
    const w = temp < 12 ? (lay ? ' The layer covers the cold.' : ' Add a coat. There is no clean layer in your closet.') : '';
    const old = set.filter(i => i.cat !== 'extra').find(i => i.worn?.length && days(i.worn.at(-1)) > 30);
    return col + w + (rain >= 50 ? temp <= 0 ? ' Snow is likely, so wear something warm and waterproof.' : ' Rain is likely, so take something waterproof.' : '') + (old ? ` You have not worn the ${old.name.toLowerCase()} in over a month.` : '');
  }
  return { suggest, why, score, pack };
})();
