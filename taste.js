'use strict';
/* What you like, learned from thumbs up and down, saved outfits and what you
   actually wear. Plain counting, on the phone. votes: { id, ids[], v 1|-1, date } */
let votes = [];
const Taste = (() => {
  const MAIN = ['top', 'bottom', 'dress', 'jacket', 'layer', 'shoes'], key = ids => [...ids].sort().join(), two = (a, b) => a < b ? a + '|' + b : b + '|' + a;
  let book = null;
  const forget = () => { book = null; };
  function read() {
    const piece = {}, pair = {}, tone = {}, exact = {}, note = (m, k, v, w) => { const e = m[k] ||= [0, 0]; e[0] += v * w; e[1] += w; };
    const learn = (ids, v, w) => { const s = ids.map(byId).filter(i => i && MAIN.includes(i.cat)); s.forEach((a, n) => { note(piece, a.id, v, w); for (const b of s.slice(n + 1)) { note(pair, two(a.id, b.id), v, w); if (a.cat !== 'shoes' && b.cat !== 'shoes') note(tone, two(a.tone.name, b.tone.name), v, w); } }); };
    for (const x of votes) { learn(x.ids, x.v, 1); exact[key(x.ids)] = x.v; }
    for (const o of outfits) if (!(key(o.ids) in exact)) learn(o.ids, 1, .6);
    for (const p of Object.values(plans)) if (p.worn && !(key(p.ids) in exact)) learn(p.ids, 1, .3);
    return { piece, pair, tone, exact };
  }
  /* few votes count for little: each average is pulled toward zero until there is evidence */
  function score(set) {
    const b = book ||= read(), pull = (m, k, n) => m[k] ? m[k][0] / (m[k][1] + n) : 0, s = set.filter(i => MAIN.includes(i.cat)); let p = 0, q = 0, t = 0, n = 0;
    s.forEach((a, i) => { p += pull(b.piece, a.id, 3); for (const c of s.slice(i + 1)) { n++; q += pull(b.pair, two(a.id, c.id), 1); if (a.cat !== 'shoes' && c.cat !== 'shoes') t += pull(b.tone, two(a.tone.name, c.tone.name), 4); } });
    const e = b.exact[key(set.map(i => i.id))] || 0;
    return p / (s.length || 1) * 1.5 + (n ? q / n * 4 + t / n * 2.5 : 0) + (e < 0 ? -8 : e);
  }
  const of = ids => votes.find(x => key(x.ids) === key(ids));
  async function vote(ids, v) {
    const old = of(ids); if (old) { votes = votes.filter(x => x !== old); await DB.del('votes', old.id); }
    if (!old || old.v !== v) { const x = { id: uid(), ids: [...ids], v, date: iso(new Date()) }; await DB.put('votes', x); votes.push(x); }
    forget(); Backup.edited(); return !old || old.v !== v;
  }
  async function reset() { for (const x of votes) await DB.del('votes', x.id); votes = []; forget(); }
  async function drop(id) { for (const x of votes.filter(x => x.ids.includes(id))) await DB.del('votes', x.id); votes = votes.filter(x => !x.ids.includes(id)); forget(); }
  return { score, vote, of, reset, drop, forget };
})();
