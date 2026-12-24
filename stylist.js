/* Pressed stylist: plain rules, no network. Scores every sensible combination. */
const CATS = [
  { id: 'top', name: 'Tops', one: 'Top' }, { id: 'bottom', name: 'Bottoms', one: 'Bottom' },
  { id: 'dress', name: 'Dresses and one-pieces', one: 'Dress or one-piece' }, { id: 'jacket', name: 'Blazers and suit jackets', one: 'Blazer' },
  { id: 'layer', name: 'Coats and layers', one: 'Coat or layer' }, { id: 'shoes', name: 'Shoes', one: 'Shoes' }, { id: 'hat', name: 'Hats', one: 'Hat' }, { id: 'extra', name: 'Accessories', one: 'Accessory' }
];
const FEELS = [{ id: 'hot', name: 'Hot', t: 27 }, { id: 'mild', name: 'Mild', t: 18 }, { id: 'cool', name: 'Cool', t: 9 }, { id: 'cold', name: 'Cold', t: -5 }];
const WARM = ['Light', 'Medium', 'Warm'], WARMTH = { top: 2, bottom: 2, dress: 1, jacket: 2, layer: 3, shoes: 2, hat: 2, extra: 2 };
/* straps, laces and brims look like hooks, and these can lie any way round */
const LOOSE = ['shoes', 'hat', 'extra'];
/* level: 1 relaxed, 2 smart, 3 dressed up. strict: only pieces marked for it will do */
const OCCS = [{ id: 'everyday', name: 'Everyday', level: 1 }, { id: 'work', name: 'Work', level: 2 }, { id: 'out', name: 'Going out', level: 2 }, { id: 'gym', name: 'Gym', level: 1, strict: true }, { id: 'formal', name: 'Formal', level: 3 }];
const occs = () => [...OCCS, ...pref.get('occs', [])], occOf = id => occs().find(o => o.id === id) || OCCS[0];
/* pieces from before occasions had a dress level instead */
const goodFor = i => i.occ?.length ? i.occ : [[], ['everyday'], ['everyday', 'work', 'out'], ['work', 'out', 'formal']][i.dress || 1];
const levelOf = ids => { const l = ids.map(o => occOf(o).level); return Math.round(l.reduce((a, b) => a + b, 0) / (l.length || 1)) || 1; };
const listed = l => l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l.at(-1) : l[0] || '';
const titleOf = (tone, also, cat, part) => { const n = tone.name; return `${n[0].toUpperCase() + n.slice(1)}${also ? ' and ' + also : ''} ${part || { top: 'top', bottom: 'bottoms', dress: 'dress', jacket: 'blazer', layer: 'layer', shoes: 'shoes', hat: 'hat', extra: 'accessory' }[cat]}`; };

function toneOf([L, a, b]) {
  const c = Math.hypot(a, b), h = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
  let name, neutral = true;
  if (c < 9) name = L > 86 ? 'white' : L > 28 ? 'grey' : 'black';
  else if (L < 32 && h > 235 && h < 315) name = 'navy';
  else if (h > 45 && h < 105 && c < 26) name = L > 78 ? 'cream' : L > 50 ? 'beige' : 'brown';
  else if (h > 30 && h < 90 && L < 45) name = 'brown';
  else {
    neutral = false;
    name = h < 15 || h >= 345 ? (L > 65 ? 'pink' : 'burgundy') : h < 48 ? (L > 70 ? 'peach' : L > 52 && c < 62 ? 'coral' : 'red') : h < 72 ? 'orange' : h < 105 ? (L < 60 ? 'olive' : 'yellow') : h < 170 ? 'green' : h < 225 ? 'teal' : h < 300 ? 'blue' : h < 325 ? 'purple' : 'pink';
  }
  return { name, neutral, h, c, L };
}

const Stylist = (() => {
  const pair = (x, y) => {
    const a = x.tone, b = y.tone; if (x.suit && x.suit === y.suit) return 3;
    if (a.neutral && b.neutral) return a.name === b.name && a.name !== 'black' ? 0 : 2 + Math.min(1, Math.abs(a.L - b.L) / 50);
    if (a.neutral || b.neutral) return 3;
    let d = Math.abs(a.h - b.h); d = Math.min(d, 360 - d);
    return d < 35 ? 1.5 : d > 150 ? 1 : -2;
  };
  const days = d => (Date.now() - new Date(d + 'T12:00')) / 864e5;
  const rest = i => { const l = (i.worn || []).at(-1); if (!l) return 0.8; const n = days(l); return n < 3 ? -4 : n < 7 ? -1.5 : n < 14 ? 0 : 0.6; };
  const isSuit = set => set.some(j => j.cat === 'jacket' && j.suit && set.some(p => p.cat === 'bottom' && p.suit === j.suit));
  function score(set, occ, temp) {
    let s = 0, n = 0; const want = occ.level;
    for (let i = 0; i < set.length; i++) for (let j = i + 1; j < set.length; j++) { s += pair(set[i], set[j]); n++; }
    if (n) s /= n;
    for (const i of set) { s += rest(i) * (['shoes', 'hat', 'extra'].includes(i.cat) ? 0.25 : 1); if (i.cat !== 'extra') { const g = goodFor(i); if (!g.includes(occ.id)) s -= occ.strict ? i.cat === 'layer' ? 1.5 : 7 : 1 + Math.abs(levelOf(g) - want) * 1.6; } }
    const need = temp >= 24 ? 1 : temp >= 14 ? 1.5 : temp >= 5 ? 2.2 : 3;
    const body = set.filter(i => ['top', 'bottom', 'dress'].includes(i.cat)), av = body.reduce((t, i) => t + i.warm, 0) / (body.length || 1), layer = set.find(i => i.cat === 'layer');
    s -= Math.abs(av - need) * 1.4;
    if (layer) s += temp >= 22 ? -5 : temp < 14 ? 2.5 - Math.abs(layer.warm - need) : 0.3 - Math.abs(layer.warm - 1.5);
    const j = set.find(i => i.cat === 'jacket'), hat = set.some(i => i.cat === 'hat');
    if (j) s += occ.strict ? -7 : [0, -1.2, 0.4, 1.5][want] - (temp >= 24 ? want === 3 ? 0.5 : 2 : 0) + (isSuit(set) ? [0, 0, 0.3, 1.5][want] : 0);
    if (hat) s += temp < 5 ? 0.8 : temp >= 24 ? 0.4 : -0.6;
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
  function suggest(items, { occ, temp, avoid = [], rules = [], have = null, taste = null }) {
    occ = occOf(occ);
    rules = rules.filter(r => items.some(i => i.id === r.a) && items.some(i => i.id === r.b));
    const packed = s => have ? s.reduce((t, i) => t + (have.has(i.id) ? { bottom: 2.4, layer: 3, jacket: 3, shoes: 3, dress: -3, top: -3, hat: 1, extra: 1 }[i.cat] : i.cat === 'shoes' || i.cat === 'layer' ? -2 : -.5), 0) : 0, rate = s => score(s, occ, temp) + packed(s) + (taste ? taste(s) : 0);
    const of = c => items.filter(i => i.cat === c && !i.wash && !avoid.includes(i.id) && (!occ.strict || !['top', 'bottom', 'dress'].includes(c) || goodFor(i).includes(occ.id)));
    const mix = (a, n) => a.map(x => [Math.random(), x]).sort((p, q) => p[0] - q[0]).slice(0, n).map(x => x[1]);
    const base = mix(of('dress'), 30).map(d => [d]);
    for (const t of mix(of('top'), 40)) for (const b of mix(of('bottom'), 40)) base.push([t, b]);
    const top = base.map(s => complete(s, items, rules)).filter(Boolean).map(s => [rate(s) + Math.random() * 0.8, s]).sort((a, b) => b[0] - a[0]).slice(0, 40);
    const grow = (s, cat, must) => { let best = must ? null : s, z = must ? -1e9 : rate(s); if (s.some(i => i.cat === cat)) return s; for (const x of of(cat)) { const t = complete([...s, x], items, rules); if (!t) continue; const v = rate(t); if (v > z) { z = v; best = t; } } return best || s; };
    const seen = {}, out = [];
    for (const [r, s] of top.map(([r, s]) => { let o = grow(s, 'jacket', false); if (temp < 22) o = grow(o, 'layer', temp < 12); o = grow(o, 'shoes', true); o = grow(o, 'hat', false); o = grow(o, 'extra', false); return [rate(o) + Math.random() * 0.8, o]; }).sort((a, b) => b[0] - a[0])) {
      /* do not offer the same hero piece five times running */
      const k = s[0].id; if ((seen[k] = (seen[k] || 0) + 1) > 3) continue; out.push(s.map(i => i.id));
    }
    return out;
  }
  /* a small suitcase: one outfit a day, leaning on pieces already packed */
  function pack(items, days, occ, rules, taste) {
    const clean = items.map(i => ({ ...i, wash: false })), have = new Set(), uses = {};
    return days.map((d, n) => {
      const tired = clean.filter(i => (uses[i.id] || 0) >= ({ top: Math.ceil(days.length / 6), dress: 1, bottom: 3 }[i.cat] || 99)).map(i => i.id);
      const o = [[...tired], []].map(avoid => Stylist.suggest(clean, { occ, temp: d.temp, rules, have, avoid, taste })[0]).find(Boolean) || [];
      o.forEach(id => { have.add(id); uses[id] = (uses[id] || 0) + 1; }); return { ...d, ids: o };
    });
  }
  function why(set, temp, rain = 0) {
    const body = set.filter(i => ['top', 'bottom', 'dress', 'jacket', 'layer'].includes(i.cat)), and = listed, names = [...new Set(body.map(i => i.tone.name))], bold = body.filter(i => !i.tone.neutral);
    const col = names.length === 1 ? `All ${names[0]}, head to toe.` : !bold.length ? `Easy neutrals: ${and(names)}.` : bold.length === 1 ? `The ${bold[0].tone.name} stands out against ${and([...new Set(body.filter(i => i.tone.neutral).map(i => i.tone.name))])}.` : `Colour on colour: ${and(names)}.`;
    const lay = set.find(i => i.cat === 'layer');
    const w = temp < 12 ? (lay ? ' The layer covers the cold.' : ' Add a coat. There is no clean one in your closet.') : '';
    const old = set.filter(i => !['hat', 'extra'].includes(i.cat)).find(i => i.worn?.length && days(i.worn.at(-1)) > 30);
    return (isSuit(set) ? 'A full suit. ' : '') + col + w + (rain >= 50 ? temp <= 0 ? ' Snow is likely, so wear something warm and waterproof.' : ' Rain is likely, so take something waterproof.' : '') + (old ? ` You have not worn the ${old.name.toLowerCase()} in over a month.` : '');
  }
  return { suggest, why, score, pack };
})();
