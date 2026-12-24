'use strict';
/* A suit links a jacket and a pair of pants. Both stay real pieces, with their
   own photos, laundry and history. suits: { id, name, brand, jacket, pants, split } */
const parts = s => [byId(s.jacket), byId(s.pants)].filter(Boolean);
const suitOf = id => suits.find(s => s.jacket === id || s.pants === id);
/* unless you wear the halves separately, one always brings the other */
const allRules = () => [...rules, ...suits.filter(s => !s.split).map(s => ({ type: 'always', a: s.jacket, b: s.pants }))];
const duo = (s, back) => `<span class="duo">${parts(s).map(i => `<img src="${back && backs[i.id] || urls[i.id]}" alt="${esc(i.name)}">`).join('')}</span>`;

function suitForm(d = { name: '', brand: '', split: false, jacket: null, pants: null }) {
  const slot = (k, label) => { const i = byId(d[k]), free = items.filter(x => (k === 'jacket' ? ['jacket', 'layer'] : ['bottom']).includes(x.cat) && (!suitOf(x.id) || suitOf(x.id).id === d.id)); return `<section class="slot"><h3>${label}</h3>${i ? img(i) : '<p class="muted">No photo yet</p>'}<button class="btn ${i ? 'alt' : ''} wide" data-shoot="${k}">${i ? 'Change photo' : 'Add photo'}</button>${free.some(x => x.id !== d[k]) ? `<button class="link" data-from="${k}">Pick from closet</button>` : ''}</section>`; };
  open(`${head(d.id ? 'Edit suit' : 'New suit', 'Cancel')}<div class="slots">${slot('jacket', 'Jacket')}${slot('pants', 'Pants')}</div>
  <label class="f"><span>Title</span><input type="text" id="sn" maxlength="60" value="${esc(d.name)}" placeholder="${byId(d.jacket) ? esc(byId(d.jacket).tone.name.replace(/^./, c => c.toUpperCase())) + ' suit' : ''}"></label>${brandField(d.brand)}
  <label class="tick"><input type="checkbox" id="sp" ${d.split ? 'checked' : ''}>I also wear the jacket and pants separately</label><button class="btn wide" id="ok" style="margin-top:14px" ${byId(d.jacket) && byId(d.pants) ? '' : 'disabled'}>Save suit</button><input type="file" id="sfile" accept="image/*" hidden>`);
  const hold = () => { d.name = $('#sn').value; d.brand = $('#br').value; d.split = $('#sp').checked; };
  let part = '';
  $('#x').onclick = () => { close(); if (items.length) goCloset(); if (!d.id && (d.jacket || d.pants)) toast('Suit not saved. The pieces are still in your closet.'); };
  $$('[data-shoot]', body).forEach(b => b.onclick = () => { part = b.dataset.shoot; $('#sfile').click(); });
  $('#sfile').onchange = guard(async e => { const f = e.target.files[0]; if (!f) return; hold(); const r = await edit(f, null, { cat: part === 'jacket' ? 'jacket' : 'bottom', part: part === 'jacket' ? 'suit jacket' : 'suit pants', heading: part === 'jacket' ? 'Suit jacket' : 'Suit pants' }); if (byId(r)) d[part] = r; suitForm(d); });
  $$('[data-from]', body).forEach(b => b.onclick = () => {
    hold(); const k = b.dataset.from, l = items.filter(x => (k === 'jacket' ? ['jacket', 'layer'] : ['bottom']).includes(x.cat) && (!suitOf(x.id) || suitOf(x.id).id === d.id));
    open(`${head(k === 'jacket' ? 'Pick the jacket' : 'Pick the pants', 'Back')}<div class="grid">${l.map(i => `<button data-id="${i.id}" aria-label="${esc(i.name)}" aria-pressed="${i.id === d[k]}">${img(i)}</button>`).join('')}</div>`);
    $('#x').onclick = () => suitForm(d); $$('.grid button', body).forEach(g => g.onclick = () => { d[k] = g.dataset.id; suitForm(d); });
  });
  $('#ok').onclick = guard(async () => {
    hold(); const s = { id: d.id || uid(), name: d.name.trim() || $('#sn').placeholder, brand: d.brand.trim(), split: d.split, jacket: d.jacket, pants: d.pants, created: d.created || Date.now() };
    for (const i of items) { const on = i.id === s.jacket || i.id === s.pants; if (!on && i.suit !== s.id) continue; if (on) { i.suit = s.id; if (!i.brand) i.brand = s.brand; if (i.id === s.jacket) i.cat = 'jacket'; } else delete i.suit; await DB.put('items', i); }
    await DB.put('suits', s); suits = suits.filter(x => x.id !== s.id).concat(s); changed(); close(); goCloset(); toast('Suit saved');
  });
}

function openSuit(s) {
  const p = parts(s), dirty = p.some(i => i.wash), hasBack = p.some(i => backs[i.id]);
  open(`${head(esc(s.name))}${s.brand ? `<p class="muted">${esc(s.brand)}</p>` : ''}${hasBack ? chips('sv', [['', 'Front'], ['b', 'Back']], '') : ''}<div class="suitbig" id="sbig">${duo(s)}</div><p>${s.split ? 'Worn as a suit or separately.' : 'Always worn together.'}</p>${inWash(p.map(i => i.id))}
  <div class="row" style="margin-top:12px"><button class="btn" id="use">Build an outfit</button><button class="btn alt" id="wash">${dirty ? 'Mark as clean' : 'To laundry'}</button></div>
  <div class="tools">${p.map(i => `<button class="link" data-p="${i.id}">Open ${i.id === s.jacket ? 'jacket' : 'pants'}</button>`).join('')}<button class="link" id="es">Edit suit</button></div><button class="btn bad" id="un">Split up suit, keep both pieces</button>`);
  $('#x').onclick = close; wire(body, 'sv', v => $('#sbig').innerHTML = duo(s, !!v)); $$('[data-p]', body).forEach(b => b.onclick = () => piece(b.dataset.p)); $('#es').onclick = () => suitForm({ ...s });
  $('#use').onclick = () => {
    if (dirty) return toast('Part of this suit is in the laundry.');
    const only = items.filter(i => i.cat === 'bottom' ? i.id === s.pants : i.cat === 'jacket' ? i.id === s.jacket : i.cat !== 'dress'), l = Stylist.suggest(only, { occ: 'formal', temp: temp(), taste: Taste.score, rules: [...rules, { type: 'always', a: s.jacket, b: s.pants }] });
    if (!l.length) return toast('Add a clean shirt or top to wear with it.'); ideas = l; at = 0; current = l[0]; close(); hold1 = true; location.hash === '#today' ? today() : location.hash = '#today';
  };
  $('#wash').onclick = guard(async () => { for (const i of p) { i.wash = !dirty; await DB.put('items', i); } changed(); current = null; close(); closet(); toast(dirty ? 'Clean and back in rotation' : 'The suit is in the laundry'); });
  $('#un').onclick = guard(async () => { await dropSuit(s); close(); closet(); toast('Split up. Both pieces are in your closet.'); });
}
async function dropSuit(s) { for (const i of parts(s)) { delete i.suit; await DB.put('items', i); } await DB.del('suits', s.id); suits = suits.filter(x => x !== s); current = null; changed(); }

/* what fits next to what is already on */
function addPiece() {
  const has = c => current.some(id => byId(id).cat === c), can = CATS.filter(c => !has(c.id) && !(has('dress') ? ['top', 'bottom'].includes(c.id) : c.id === 'dress') && items.some(i => i.cat === c.id && !i.wash));
  if (!can.length) return toast('Nothing left to add. Add shoes, hats or layers to your closet first.');
  const draw = c => {
    open(`${head('Add a piece')}${chips('ac', can.map(x => [x.id, x.name]), c)}<div class="grid">${items.filter(i => i.cat === c && !i.wash).map(i => `<button data-id="${i.id}" aria-label="${esc(i.name)}">${img(i)}</button>`).join('')}</div>`);
    $('#x').onclick = close; wire(body, 'ac', draw); $$('.grid button', body).forEach(b => b.onclick = () => { current = withSuit([...current, b.dataset.id], b.dataset.id); close(); fit(); });
  };
  draw((can.find(c => ['shoes', 'hat'].includes(c.id)) || can[0]).id);
}
/* choosing half of a set suit brings the other half; leaving its pants takes the jacket off */
function withSuit(ids, id, gone) {
  const s = suitOf(id), g = gone && suitOf(gone); let l = ids;
  if (g && !g.split && g !== s && gone === g.pants) l = l.filter(x => x !== g.jacket);
  if (s && !s.split) { const mate = s.jacket === id ? s.pants : s.jacket, cat = byId(mate)?.cat; if (cat && !l.includes(mate)) l = [...l.filter(x => byId(x).cat !== cat && (cat !== 'bottom' || byId(x).cat !== 'dress')), mate]; }
  return l;
}
