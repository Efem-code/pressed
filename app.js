'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = $('#view'), sheet = $('#sheet'), body = $('#sheet-body');
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayAt = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const pref = { get(k, v) { try { return JSON.parse(localStorage['pressed-' + k]) ?? v; } catch { return v; } }, set(k, v) { try { localStorage['pressed-' + k] = JSON.stringify(v); } catch { } } };
let items = [], suits = [], plans = {}, urls = {}, backs = {}, hold1 = false, ideas = [], at = 0, current = null, filter = '', washOnly = false, tab = 'pieces';
let occ = pref.get('occ', ['', 'everyday', 'work', 'formal'][pref.get('want', 1)]), feel = pref.get('feel', 'mild'), live = null;
const setLive = w => { live = w ? { t: w.now, rain: w.days[iso(new Date())]?.rain || 0 } : null; };
const byId = id => items.find(i => i.id === id), order = ['top', 'dress', 'bottom', 'jacket', 'layer', 'hat', 'extra', 'shoes'];
function setUrls(p) { for (const [m, b] of [[urls, p.cut], [backs, p.bcut]]) { if (m[p.id]) URL.revokeObjectURL(m[p.id]); if (b) m[p.id] = URL.createObjectURL(b); else delete m[p.id]; } }
const temp = () => live ? live.t : FEELS.find(f => f.id === feel).t;
const img = i => `<img src="${urls[i.id] || ''}" alt="${esc(i.name)}">`;
const inWash = ids => { const l = ids.map(byId).filter(i => i?.wash).map(i => i.name); return l.length ? `<span class="flag">In the laundry: ${esc(l.join(', '))}</span>` : ''; };
let tt; const toast = m => { const t = $('#toast'); (sheet.open ? sheet : document.body).append(t); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, 3200); };
const guard = fn => async (...a) => { try { return await fn(...a); } catch (e) { console.error(e); toast(e?.name === 'QuotaExceededError' ? 'Your phone is out of space. Free some up and try again.' : 'That did not work: ' + (e?.message || e)); } };
const chips = (name, list, val) => `<div class="chips" data-group="${name}">${list.map(([v, l]) => `<button type="button" class="chip" data-v="${v}" aria-pressed="${String(v) === String(val)}">${l}</button>`).join('')}</div>`;
function wire(root, name, fn) { $$(`[data-group=${name}] .chip`, root).forEach(b => b.onclick = () => { $$(`[data-group=${name}] .chip`, root).forEach(x => x.setAttribute('aria-pressed', x === b)); fn(b.dataset.v); }); }
const multi = (name, list, on) => `<div class="chips wrap" data-group="${name}">${list.map(([v, l]) => `<button type="button" class="chip" data-v="${v}" aria-pressed="${on.has(v)}">${l}</button>`).join('')}</div>`;
function wireMulti(root, name, on, fn) { $$(`[data-group=${name}] .chip`, root).forEach(b => b.onclick = () => { const v = b.dataset.v; on.has(v) ? on.delete(v) : on.add(v); b.setAttribute('aria-pressed', on.has(v)); fn?.(); }); }
const open = html => { body.innerHTML = html; if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; };
const close = () => sheet.open && sheet.close();
sheet.addEventListener('click', e => { if (e.target === sheet && !ed) close(); });
sheet.addEventListener('cancel', e => { if (ed) { e.preventDefault(); $('#skip')?.click(); } });
sheet.addEventListener('close', () => document.body.append($('#toast')));

async function boot() {
  try { localStorage.removeItem('pressed-gemini'); } catch { } /* key from the removed AI ironing */
  await loadAll(); setLive(Weather.saved());
  navigator.storage?.persist?.().catch(() => { });
  addEventListener('hashchange', route); route(); Queue.load().catch(e => console.error(e));
  /* a newer forecast, if you allowed one before; the screen changes only when the number does */
  Weather.refresh().then(w => { if (w && live && !ed && !sheet.open) { const t = live.t; setLive(w); if (live.t !== t && $('#fit') && !plans[iso(new Date())]) { current = null; today(); } else if ($('.day')) week(); } }).catch(() => { });
}
async function loadAll() {
  items = await DB.all('items'); for (const p of await DB.all('plans')) plans[p.date] = p;
  suits = (await DB.all('suits')).filter(s => byId(s.jacket) && byId(s.pants));
  for (const p of await DB.all('photos')) setUrls(p);
  await loadPlanner();
}
function route() {
  const t = location.hash.slice(1) || 'today';
  $$('.tabs a').forEach(a => a.dataset.tab === t ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  ({ closet, week }[t] || today)(); scrollTo(0, 0);
}

/* iPhone and iPad (new iPads say they are Macs, but Macs have no touch) */
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
const installNote = () => isIOS && !navigator.standalone ? '<section class="note"><p><b>Add Pressed to your Home Screen first.</b> Safari can delete your closet if you do not open it for a week, and the Home Screen app starts with its own empty closet.</p><p style="margin:0">Tap the Share button in Safari, then Add to Home Screen.</p></section>' : '';

/* today */
const HANGER = '<svg viewBox="0 0 74 40" fill="none" stroke="#50617f" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M31 9a6 6 0 1 1 8 5.600q-2 .9-2 3.400L6 36h62L37 18"/></svg>';
const ready = () => items.some(i => i.cat === 'dress' && !i.wash) || items.some(i => i.cat === 'top' && !i.wash) && items.some(i => i.cat === 'bottom' && !i.wash);
const welcome = () => `${installNote()}<div class="empty"><svg viewBox="0 0 360 56" aria-hidden="true"><rect y="8" width="360" height="5" fill="#a47c2c"/>${[50, 145, 240].map(x => `<g transform="translate(${x} 5) scale(1.1)" fill="none" stroke="#50617f" stroke-width="2"><path d="M31 9a6 6 0 1 1 8 5.600q-2 .9-2 3.400L6 36h62L37 18"/></g>`).join('')}</svg>
<h1>Your closet is empty</h1><p>Lay one piece flat on a plain floor or bed in a different colour from the fabric. Take the photo from straight above. Pressed cuts it out and irons it.</p><button class="btn" data-add>Add your first piece</button></div>`;
function today() {
  if (!items.length) { view.innerHTML = welcome(); $('[data-add]').onclick = add; return; }
  const d = iso(new Date()), plan = plans[d];
  view.innerHTML = `<div class="head"><h1>${new Date().toLocaleDateString(undefined, { weekday: 'long' })}</h1><button class="link" id="wx">${live ? `${live.t}°C now` : 'Use my weather'}</button></div><div id="notes">${notices()}</div>
  ${chips('feel', FEELS.map(f => [f.id, f.name]), live ? '' : feel)}${chips('occ', occs().map(o => [o.id, esc(o.name)]), occ)}<div id="fit"></div>`;
  const redo = () => today(); wireNotices(redo);
  wire(view, 'feel', v => { feel = v; live = null; pref.set('feel', v); $('#wx').textContent = 'Use my weather'; fresh(); });
  wire(view, 'occ', v => { occ = v; pref.set('occ', occ); fresh(); });
  $('#wx').onclick = guard(weather);
  if (hold1) { hold1 = false; return fit(); }
  if (plan && plan.ids.some(byId)) { current = plan.ids.filter(byId); fit(); } else if (current?.length && current.every(byId)) fit(); else fresh();
}
function fresh() {
  if (!ready()) { $('#fit').innerHTML = `<div class="empty"><p>${items.some(i => i.wash) ? 'Not enough clean clothes for an outfit. Mark something as clean in your closet, or add more.' : 'Add at least one top and one bottom, or a dress, and outfits will show up here.'}</p><button class="btn" data-add>Add clothes</button></div>`; $('[data-add]').onclick = add; return; }
  ideas = suggest(); at = 0; current = ideas[0];
  if (!current && occOf(occ).strict && !bare(occ)) { $('#fit').innerHTML = `<div class="empty"><p>No outfit is marked for ${esc(occOf(occ).name)} yet, or it is all in the laundry. Pick the tops, bottoms and shoes you wear for it.</p><button class="btn" id="tag">Choose clothes</button></div>`; $('#tag').onclick = () => tagFor(occ); return; }
  if (!current) { $('#fit').innerHTML = '<div class="empty"><p>Your pairing rules leave no outfit from what is clean. Remove a rule from a piece in your closet, or add more clothes.</p></div>'; return; }
  fit();
}
const THUMB = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M3 10h4v11H3zM7 11l4-8c2 0 3 1 3 3l-1 4h6c1.500 0 2.300 1.200 2 2.500l-1.500 6.500c-.3 1.200-1.200 2-2.500 2H7"/></svg>';
/* where each piece lies on the board: left, top, width, height */
function places(set) {
  const has = c => set.some(i => i.cat === c), L = has('layer') || has('jacket'), both = has('layer') && has('jacket');
  return { top: L ? [.3, .03, .42, .43] : [.18, .03, .5, .43], bottom: L ? [.32, .47, .38, .5] : [.22, .47, .42, .5], dress: L ? [.28, .03, .44, .92] : [.2, .03, .48, .92], jacket: both ? [.01, .03, .31, .45] : [.01, .06, .32, .54], layer: both ? [.01, .5, .31, .47] : [.01, .06, .32, .54], hat: [.73, .03, .25, .18], extra: has('hat') ? [.73, .26, .25, .24] : [.73, .08, .25, .28], shoes: [.71, .72, .27, .24] };
}
const lay = (ids, tap = true) => { const s = ids.map(byId).filter(Boolean).sort((a, b) => order.indexOf(a.cat) - order.indexOf(b.cat)), P = places(s); return `<div class="lay">${s.map(i => { const [x, y, w, h] = P[i.cat].map(v => v * 100 + '%'); return `<button type="button" class="${i.cat}" style="left:${x};top:${y};width:${w};height:${h}" data-id="${i.id}" ${tap ? '' : 'disabled'} aria-label="Swap ${esc(i.name)}">${img(i)}</button>`; }).join('')}</div>`; };
function fit() {
  const d = iso(new Date()), p = plans[d], worn = p?.worn && String(p.ids) === String(current);
  const mine = Taste.of(current)?.v || 0;
  $('#fit').innerHTML = `${lay(current)}${inWash(current)}<div class="votes"><button type="button" id="up" aria-pressed="${mine > 0}">${THUMB}Like</button><button type="button" id="down" aria-pressed="${mine < 0}">${THUMB}Not for me</button></div><p>${esc(Stylist.why(current.map(byId), temp(), live?.rain || 0))} <span class="muted">Tap a piece to swap it.</span></p>
  <div class="row" style="margin-top:14px"><button class="btn" id="wear" ${worn ? 'disabled' : ''}>${worn ? 'Worn today' : 'Wear today'}</button><button class="btn alt" id="next">Another idea</button></div>
  <div class="tools"><button class="link" id="plus">Add a piece</button><button class="link" id="fav">Save outfit</button><button class="link" id="later">Plan for another day</button><button class="link" id="share">Share</button></div>`;
  $$('.lay button').forEach(b => b.onclick = () => swap(b.dataset.id));
  $('#up').onclick = guard(async () => { const on = await Taste.vote(current, 1); fit(); toast(on ? 'Noted. You will see more like this.' : 'Like removed'); });
  $('#down').onclick = guard(async () => { const on = await Taste.vote(current, -1); if (!on) { fit(); return toast('Vote removed'); } const old = String(current); fresh(); if (String(current) === old && ideas.length > 1) { current = ideas[++at]; fit(); } toast('Noted. You will see less like this.'); });
  $('#next').onclick = () => { if (!ideas.length || at + 1 >= ideas.length) return ideas.length === 1 ? toast('That is the only outfit these clothes make. Add more for variety.') : fresh(); current = ideas[++at]; fit(); };
  $('#wear').onclick = guard(async () => { await wear(d, current); toast('Marked as worn today'); fit(); });
  $('#plus').onclick = addPiece; $('#later').onclick = pickDay; $('#fav').onclick = () => saveOutfit(current); $('#share').onclick = guard(() => share(current));
}
async function wear(d, ids) {
  const was = plans[d]?.worn ? plans[d].ids : [];
  for (const i of items) { const on = ids.includes(i.id), had = was.includes(i.id); if (on === had) continue; const s = new Set(i.worn || []); on ? s.add(d) : s.delete(d); i.worn = [...s].sort(); await DB.put('items', i); }
  plans[d] = { date: d, ids: [...ids], worn: true }; await DB.put('plans', plans[d]); Taste.forget(); changed();
}
function swap(id) {
  const cat = byId(id).cat, list = items.filter(i => i.cat === cat && !i.wash), opt = !['top', 'bottom', 'dress'].includes(cat);
  open(`<div class="head"><h2>Swap the ${CATS.find(c => c.id === cat).one.toLowerCase()}</h2><button class="link" id="x">Close</button></div><div class="grid">${list.map(i => `<button data-id="${i.id}" aria-pressed="${i.id === id}">${img(i)}</button>`).join('')}</div>${opt ? '<button class="btn alt" id="rm">Leave it out</button>' : ''}`);
  $('#x').onclick = close; $$('.grid button', body).forEach(b => b.onclick = () => { const n = b.dataset.id; current = withSuit(current.map(x => x === id ? n : x), n, id); close(); fit(); });
  if (opt) $('#rm').onclick = () => { current = current.filter(x => x !== id); close(); fit(); };
}
function pickDay() {
  open(`<div class="head"><h2>Which day?</h2><button class="link" id="x">Close</button></div>${chips('day', [...Array(7)].map((_, n) => { const d = dayAt(n + 1); return [iso(d), d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' }) + (plans[iso(d)] ? ' (replace)' : '')]; }), '')}`);
  $('#x').onclick = close; wire(body, 'day', guard(async v => { plans[v] = { date: v, ids: [...current], worn: false }; await DB.put('plans', plans[v]); changed(); close(); toast('Added to your week'); }));
}
async function weather() {
  $('#wx').textContent = 'Checking…';
  try { setLive(await Weather.locate()); current = null; today();
  } catch { if ($('#wx')) $('#wx').textContent = 'Use my weather'; toast('Could not get the weather. Pick how it feels instead.'); }
}
async function share(ids) {
  const W = 1080, H = 1350, c = Studio.canvas(W, H), g = c.getContext('2d'), s = ids.map(byId), box = places(s);
  g.fillStyle = '#f6f9fd'; g.fillRect(0, 0, W, H);
  for (const i of s) { const m = new Image(); m.src = urls[i.id]; await m.decode(); const [x, y, w, h] = box[i.cat], k = Math.min(w * W / m.width, h * H / m.height); g.drawImage(m, (x + w / 2) * W - m.width * k / 2, (y + h / 2) * H - m.height * k / 2, m.width * k, m.height * k); }
  await send(new File([await Studio.blob(c, 'image/jpeg', .92)], 'outfit.jpg', { type: 'image/jpeg' }));
}
async function send(file) {
  if (navigator.canShare?.({ files: [file] })) { try { return await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; } }
  download(file);
}
function download(file) { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }

/* closet */
function closet() {
  if (!items.length) return today();
  view.innerHTML = `<div class="head"><h1>Closet</h1><button class="link" id="more">Backup and settings</button></div>${chips('tab', [['pieces', 'Pieces'], ['outfits', `Outfits${outfits.length ? ' (' + outfits.length + ')' : ''}`]], tab)}<div id="notes">${Backup.due() ? `<section class="note"><p>${esc(Backup.due())}</p><div class="row"><button class="btn" id="bknow">Save backup</button><button class="btn alt" id="bklater">Later</button></div></section>` : ''}</div><input type="text" id="q" placeholder="Search by title, brand or colour" aria-label="Search your closet" value="${esc(filter)}"><div id="basket"></div><div id="rails"></div>`;
  $('#more').onclick = more; wireNotices(closet); wire(view, 'tab', v => { tab = v; closet(); });
  if (tab === 'outfits') { $('#q').remove(); return drawOutfits($('#rails')); }
  const draw = () => {
    const dirty = items.filter(i => i.wash);
    $('#basket').innerHTML = dirty.length ? `<div class="head basket"><button class="chip" id="only" aria-pressed="${washOnly}">In the laundry: ${dirty.length}</button><button class="link" id="clean">Mark all clean</button></div>` : '';
    if (dirty.length) { $('#only').onclick = () => { washOnly = !washOnly; draw(); }; $('#clean').onclick = guard(async () => { for (const i of dirty) { i.wash = false; await DB.put('items', i); } washOnly = false; changed(); current = null; draw(); toast('Everything is clean'); }); } else washOnly = false;
    const q = filter.trim().toLowerCase(), hit = items.filter(i => (!washOnly || i.wash) && (!q || `${i.name} ${i.brand || ''} ${i.tone.name} ${suitOf(i.id) ? suitOf(i.id).name + ' ' + suitOf(i.id).brand + ' suit' : ''}`.toLowerCase().includes(q)));
    /* a set suit hangs once, on its own rail */
    const hung = suits.filter(s => hit.some(i => i.suit === s.id)).sort((a, b) => b.created - a.created), solo = i => washOnly || !suitOf(i.id) || suitOf(i.id).split;
    $('#rails').innerHTML = ((hung.length ? `<section class="rail"><h2>Suits <span>${hung.length}</span></h2><div class="bar"></div><div class="hang">${hung.map(s => { const w = parts(s).some(i => i.wash); return `<button class="peg suit ${w ? 'wash' : ''}" data-suit="${s.id}">${HANGER}${duo(s)}${w ? '<span class="flag">Laundry</span>' : ''}<b>${esc(s.name)}</b><small>${esc(s.brand)}</small></button>`; }).join('')}</div></section>` : '') + CATS.map(c => { const l = hit.filter(i => i.cat === c.id && solo(i)).sort((a, b) => a.wash - b.wash || b.created - a.created), flat = ['shoes', 'hat', 'extra'].includes(c.id); return l.length ? `<section class="rail"><h2>${c.name} <span>${l.length}</span></h2><div class="bar"></div><div class="hang">${l.map(i => `<button class="peg ${flat ? 'flat' : ''} ${i.wash ? 'wash' : ''}" data-id="${i.id}">${flat ? '' : HANGER}${img(i)}${i.wash ? '<span class="flag">Laundry</span>' : ''}<b>${esc(i.name)}</b><small>${esc(i.brand || '')}</small></button>`).join('')}</div></section>` : ''; }).join('')) || '<p style="margin-top:20px">Nothing matches that search.</p>';
    $$('.peg').forEach(b => b.onclick = () => b.dataset.suit ? openSuit(suits.find(s => s.id === b.dataset.suit)) : piece(b.dataset.id));
  };
  $('#q').oninput = e => { filter = e.target.value; draw(); }; draw();
}
function piece(id) {
  const i = byId(id), n = i.worn?.length || 0, s = suitOf(id);
  open(`<div class="head"><h2>${esc(i.name)}</h2><button class="link" id="x">Close</button></div>${i.brand ? `<p class="muted">${esc(i.brand)}</p>` : ''}${backs[id] ? chips('sd', [['', 'Front'], ['b', 'Back']], '') : ''}<img class="big" id="big" src="${urls[id]}" alt="${esc(i.name)}">${backs[id] ? '' : '<button class="link" id="ab">Add back photo</button>'}${s ? `<button class="link" id="ts">Part of ${esc(s.name)}</button>` : ''}<p>${n ? `Worn ${n} ${n === 1 ? 'time' : 'times'}, last on ${new Date(i.worn.at(-1) + 'T12:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}.` : 'Not worn yet.'} <span class="muted">${WARM[i.warm - 1]}, ${i.tone.name}. Good for ${esc(listed(goodFor(i).map(o => occs().find(x => x.id === o)?.name.toLowerCase()).filter(Boolean)) || 'everyday')}.</span></p>
  <div class="row" style="margin-top:14px"><button class="btn" id="wash">${i.wash ? 'Mark as clean' : 'To laundry'}</button><button class="btn alt" id="edit">Edit</button></div>${rulesHtml(id)}<button class="btn bad" id="del">Delete</button>`);
  wireRules(id);
  $('#x').onclick = close;
  $('#wash').onclick = guard(async () => { i.wash = !i.wash; await DB.put('items', i); changed(); current = null; close(); closet(); toast(i.wash ? 'In the laundry. It will not be suggested.' : 'Clean and back in rotation'); });
  wire(body, 'sd', v => $('#big').src = v ? backs[id] : urls[id]); if (s) $('#ts').onclick = () => openSuit(s);
  const change = guard(async (side, extra) => { const p = await DB.get('photos', id); edit(p.orig, i, { side, back: p.borig, ...extra }); });
  $('#edit').onclick = () => change('front'); if ($('#ab')) $('#ab').onclick = async () => { await change('front'); $('#sb').click(); };
  let sure = false; $('#del').onclick = guard(async e => {
    if (!sure) { sure = true; e.target.textContent = 'Tap again to delete for good'; return; }
    await DB.dropItem(id); await forgetPiece(id); changed(); setUrls({ id }); items = items.filter(x => x.id !== id); current = null;
    for (const p of Object.values(plans)) if (p.ids.includes(id)) { p.ids = p.ids.filter(x => x !== id); if (p.ids.length) await DB.put('plans', p); else { delete plans[p.date]; await DB.del('plans', p.date); } }
    close(); route();
  });
}
/* add and edit */
let ed = null;
const goCloset = () => { current = null; location.hash === '#closet' ? closet() : location.hash = '#closet'; };
const brands = () => [...new Set([...items, ...suits].map(i => i.brand).filter(Boolean))].sort();
const brandField = v => `<label class="f"><span>Brand</span><input type="text" id="br" maxlength="60" list="brands" autocomplete="off" value="${esc(v || '')}"></label><datalist id="brands">${brands().map(b => `<option value="${esc(b)}">`).join('')}</datalist>`;
function add() {
  open(`${head('What are you adding?')}<div class="stack"><button class="btn wide" id="one">Clothes, shoes or hats</button><p class="muted">Pick one photo, or your whole wardrobe at once. Several photos iron in the background, then you check them together.</p><button class="btn alt wide" id="two">A full suit</button><p class="muted">Jacket and pants, kept together as a set.</p></div>`);
  $('#x').onclick = close; $('#one').onclick = () => { close(); $('#pick').click(); }; $('#two').onclick = () => suitForm();
}
$('#add').onclick = add;
$('#pick').onchange = guard(async e => { const q = [...e.target.files]; e.target.value = ''; if (q.length > 1) return Queue.add(q); if (q.length && await edit(q[0], null) !== 'stop') goCloset(); });

/* One editor for both sides of a piece. o: count, cat (fixed), heading, side, back (stored back photo).
   preset (guesses from the queue).
   Resolves with the piece's id, or 'skip' or 'stop'. */
function edit(file, item, o = {}) {
  return new Promise(done => {
    const plain = { tol: 50, iron: 90, straight: true, rot: 0, strokes: [], mode: 'auto', hanger: true }, keep = s => ({ tol: s.tol, iron: s.iron, straight: s.straight, rot: s.rot, strokes: s.strokes, mode: s.mode, hanger: s.hanger, turned: s.turned });
    const base = item || o.preset, meta = { cat: o.cat || base?.cat || 'top', warm: base?.warm || 2, occ: new Set(base ? goodFor(base) : o.cat ? ['work', 'out', 'formal'] : pref.get('lastocc', ['everyday'])) };
    /* guess what it is, until you say */
    let guess = !base && !o.cat, warmSet = !!base;
    /* v counts changes, d is the change last ironed: a side is finished when they match */
    /* free: the app may turn this photo upright, because nobody has turned or painted it yet */
    const make = (f, set) => { const st = { ...plain, ...structuredClone(set?.ai ? {} : set || {}) }; return { file: f, st, src: null, out: null, cutc: null, v: 0, d: 0, free: !st.turned && !st.rot && !st.strokes.length, spun: 0 }; };
    const S = { front: make(file, base?.edit), back: o.back ? make(o.back, item?.back) : null };
    let side = 'front', me = S.front, tool = '', raw = false, busy = false, again = false, gone = false, loaded = null, dropBack = false; ed = meta;
    open(`<div class="head"><h2>${o.heading || (item ? 'Edit' : 'New piece')} ${o.count ? `<span class="muted">${o.count}</span>` : ''}</h2><button class="link" id="skip">${o.count ? 'Skip' : 'Cancel'}</button></div>
    <div class="chips" id="sides"><button type="button" class="chip" id="sf">Front</button><button type="button" class="chip" id="sb"></button></div>
    <div class="stage" id="stage"><span class="busy">Ironing…</span></div><div id="warn" class="warn" hidden></div>
    <div class="tools"><button class="link" id="ba">See original</button><button class="link" id="turn">Turn</button><button class="link" id="er" aria-pressed="false">Erase</button><button class="link" id="ke" aria-pressed="false">Bring back</button><button class="link" id="un" hidden>Undo</button><button class="link" id="nob" hidden>Remove back photo</button></div>
    <label class="f"><span>Title</span><input type="text" id="nm" maxlength="60" value="${esc(base?.name || '')}"></label>${brandField(item?.brand)}
    ${o.cat ? '' : `<fieldset><legend>What is it?</legend>${chips('cat', CATS.map(c => [c.id, c.one]), meta.cat)}<p class="hint" id="hint" hidden>Not sure about this one. Is it right?</p></fieldset>`}
    <fieldset><legend>How warm?</legend>${chips('warm', WARM.map((n, i) => [i + 1, n]), meta.warm)}</fieldset>
    <fieldset><legend>Good for</legend>${multi('gf', occs().map(x => [x.id, esc(x.name)]), meta.occ)}</fieldset>
    <details><summary>Adjust the photo</summary><label class="f"><span>Iron</span><input type="range" id="iron" min="0" max="100"></label>
    <fieldset><legend>Background</legend>${chips('mode', [['auto', 'Automatic'], ['plain', 'Plain'], ['smart', 'Busy']], '')}</fieldset>
    <label class="f"><span>Background removal</span><input type="range" id="tol" min="0" max="100"></label>
    <label style="display:flex;gap:10px;align-items:center;min-height:44px"><input type="checkbox" id="str" style="width:22px;height:22px;accent-color:var(--lining)">Hang it straight</label>
    <label style="display:flex;gap:10px;align-items:center;min-height:44px"><input type="checkbox" id="hgr" style="width:22px;height:22px;accent-color:var(--lining)">Take out the hanger</label></details>
    <div class="row" style="margin-top:16px"><button class="btn" id="save" disabled>${item ? 'Save changes' : 'Hang it up'}</button></div><input type="file" id="bk" accept="image/*" hidden>`);
    const stage = $('#stage'), show = el => stage.replaceChildren(el);
    const auto = () => { const f = S.front.out; return f ? titleOf(f.tone, f.also, meta.cat, o.part) : item?.name || ''; };
    /* put this side's settings into the controls */
    const sync = () => {
      const st = me.st; $('#iron').value = st.iron; $('#tol').value = st.tol; $('#str').checked = st.straight; $('#hgr').checked = st.hanger; $$('[data-group=mode] .chip', body).forEach(b => b.setAttribute('aria-pressed', b.dataset.v === st.mode));
      $('#sf').setAttribute('aria-pressed', side === 'front'); $('#sb').setAttribute('aria-pressed', side === 'back'); $('#sb').textContent = S.back ? 'Back' : 'Add back photo'; $('#nob').hidden = side !== 'back'; $('#un').hidden = !st.strokes.length;
    };
    const turnTo = s => { side = s; me = S[s]; tool = ''; raw = false; $('#ba').textContent = 'See original'; setTool(''); $('#warn').hidden = true; sync(); if (!me.v) me.v = 1; if (me.v !== me.d || !me.src) go(); else judge(); };
    const paint = () => {
      const { out, src, cutc, st } = me; if (!out) return;
      if (raw && !tool) return show(src);
      if (!tool) return cutc ? show(cutc) : show(src);
      const c = Studio.canvas(src.width, src.height), g = c.getContext('2d'); c.className = 'paint'; g.drawImage(src, 0, 0);
      const v = g.getImageData(0, 0, c.width, c.height), d = v.data; for (let i = 0, p = 0; i < out.mask.length; i++, p += 4) if (!out.mask[i]) { d[p] = d[p] * .3 + 140; d[p + 1] = d[p + 1] * .3 + 28; d[p + 2] = d[p + 2] * .3 + 66; } g.putImageData(v, 0, 0); show(c);
      let s = null; const at = e => { const b = c.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]; };
      c.onpointerdown = e => { c.setPointerCapture(e.pointerId); s = { keep: tool === 'keep', r: 12 / c.getBoundingClientRect().width, pts: [at(e)] }; mark(); };
      c.onpointermove = e => { if (s) { s.pts.push(at(e)); mark(); } };
      c.onpointerup = c.onpointercancel = () => { if (!s) return; st.strokes.push(s); s = null; touch(); };
      const mark = () => { const [x, y] = s.pts.at(-1); g.fillStyle = s.keep ? '#f6f9fdcc' : '#a3214fcc'; g.beginPath(); g.arc(x * c.width, y * c.height, s.r * c.width, 0, 7); g.fill(); };
    };
    const judge = () => {
      const { out, cutc, st } = me; if (!out) return;
      const w = $('#warn'), bad = out.note ? 'The tool for busy backgrounds needs a connection the first time. Connect, then tap Busy again under Adjust the photo.' : !cutc || out.cover < .02 ? 'Nothing found. Retake the photo on a plain surface in a different colour, or lower the background removal under Adjust the photo.' : out.cover > .88 ? 'The background is still there. Tap Busy under Adjust the photo, or retake the photo with space around the piece.' : '';
      w.hidden = !bad; w.textContent = bad; $('#save').disabled = !cutc; $('#nm').placeholder = auto(); $('#un').hidden = !st.strokes.length; paint();
    };
    const go = async () => {
      if (busy) { again = true; return; } busy = true;
      const flag = Object.assign(document.createElement('span'), { className: 'busy', textContent: 'Ironing…' }); stage.append(flag);
      try {
        do {
          again = false; const m = me, v = m.v, key = m.st.rot, fresh = loaded !== m || m.turned !== key || !m.src;
          if (fresh) { m.src = await Studio.open(m.file, key); m.turned = key; loaded = m; }
          let px = fresh ? Studio.pixels(m.src) : null;
          if (m.free && !loose()) {
            /* first look, hanger and all: it is a good clue to which end is the top */
            m.free = false; const q = await Studio.run({ ...keep(m.st), iron: 0, hanger: false }, px); px = null; if (gone) return;
            const look = await Upright.read(q).catch(() => ({ turn: 0 })); if (gone) return;
            if (guess && look.cat) { guess = false; press('cat', meta.cat = look.cat); $('#hint').hidden = look.sure; if (!warmSet) press('warm', meta.warm = WARMTH[meta.cat]); }
            const k = loose() ? 0 : look.turn;
            if (k && !m.st.turned && m.v === v) { m.st.rot = (m.st.rot + k) % 4; m.spun = k; m.v++; again = true; toast('Turned upright. If that is wrong, tap Turn.'); continue; }
          }
          const r = await Studio.run({ ...keep(m.st), hanger: m.st.hanger && !loose() }, px); if (gone) return;
          r.tone = toneOf(r.lab); r.also = r.second && toneOf(r.second).name; if (r.also === r.tone.name) r.also = ''; m.out = r; m.cutc = Studio.trim(r); m.d = v;
        } while (again);
        judge();
      } catch (e) { loaded = null; if (!gone) { console.error(e); $('#warn').hidden = false; $('#warn').textContent = /heic: offline/.test(e.message) ? 'Your phone saved this as HEIC. The tool that opens it needs a connection the first time. Connect and add the photo again.' : 'This photo could not be opened. Take a new one, or pick a JPEG.'; } } finally { busy = false; flag.remove(); }
    };
    const press = (g, v) => $$(`[data-group=${g}] .chip`, body).forEach(b => b.setAttribute('aria-pressed', b.dataset.v === String(v)));
    const loose = () => LOOSE.includes(meta.cat);
    const idle = () => new Promise(ok => { const t = () => busy ? setTimeout(t, 40) : ok(); t(); });
    let timer; const touch = () => { me.v++; clearTimeout(timer); go(); }, soon = () => { me.v++; clearTimeout(timer); timer = setTimeout(go, 120); };
    $('#iron').oninput = e => { me.st.iron = +e.target.value; soon(); }; $('#tol').oninput = e => { me.st.tol = +e.target.value; soon(); };
    $('#str').onchange = e => { me.st.straight = e.target.checked; touch(); };
    $('#hgr').onchange = e => { me.st.hanger = e.target.checked; touch(); };
    wire(body, 'mode', v => { me.st.mode = v; touch(); });
    $('#turn').onclick = () => { me.free = false; me.spun = 0; me.st.turned = true; me.st.rot = (me.st.rot + 1) % 4; me.st.strokes = []; touch(); };
    $('#ba').onclick = () => { raw = !raw; if (tool) setTool(''); $('#ba').textContent = raw ? 'See ironed' : 'See original'; paint(); };
    const setTool = t => { tool = t; for (const [id, v] of [['er', 'erase'], ['ke', 'keep']]) { $('#' + id).setAttribute('aria-pressed', t === v); $('#' + id).textContent = t === v ? 'Done' : v === 'keep' ? 'Bring back' : 'Erase'; } paint(); };
    $('#er').onclick = () => setTool(tool === 'erase' ? '' : 'erase'); $('#ke').onclick = () => setTool(tool === 'keep' ? '' : 'keep');
    $('#un').onclick = () => { me.st.strokes.pop(); touch(); };
    $('#sf').onclick = () => side === 'front' || turnTo('front'); $('#sb').onclick = () => S.back ? side === 'back' || turnTo('back') : $('#bk').click();
    $('#bk').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) { S.back = make(f, { mode: S.front.st.mode }); S.back.isNew = true; dropBack = false; turnTo('back'); } };
    $('#nob').onclick = () => { S.back = null; dropBack = true; turnTo('front'); };
    wire(body, 'cat', v => { const was = loose(); guess = false; if ($('#hint')) $('#hint').hidden = true; meta.cat = v; if (!warmSet) press('warm', meta.warm = WARMTH[v]); $('#nm').placeholder = auto(); if (loose() !== was) { for (const s of [S.front, S.back]) if (s) { if (loose() && s.spun) { s.st.rot = (s.st.rot + 4 - s.spun) % 4; s.st.strokes = []; s.spun = 0; s.free = true; } if (s.v) s.v++; } go(); } }); wire(body, 'warm', v => { meta.warm = +v; warmSet = true; }); wireMulti(body, 'gf', meta.occ);
    const end = r => { gone = true; ed = null; clearTimeout(timer); close(); done(r); };
    $('#skip').onclick = () => end(o.count ? 'skip' : 'stop');
    $('#save').onclick = guard(async e => {
      e.target.disabled = true;
      try {
        clearTimeout(timer); await idle();
        for (const s of [S.front, S.back]) if (s && s.v !== s.d) { me = s; await go(); await idle(); if (s.v !== s.d || !s.cutc) throw new Error('one of the photos could not be cut out'); }
        if (S.front.v && !S.front.cutc || S.back?.v && !S.back.cutc) throw new Error('one of the photos has nothing in it. Check Front and Back');
        const id = item?.id || uid(), old = item ? await DB.get('photos', id) : {}, ph = { ...old, id }, small = async f => Studio.blob(await Studio.open(f, 0), 'image/jpeg', .9);
        if (S.front.cutc) ph.cut = await Studio.blob(S.front.cutc, 'image/webp', .9); if (!item) ph.orig = await small(file);
        if (S.back?.cutc) ph.bcut = await Studio.blob(S.back.cutc, 'image/webp', .9); if (S.back?.isNew) ph.borig = await small(S.back.file); if (dropBack && !S.back) { delete ph.bcut; delete ph.borig; }
        const f = S.front.out, it = { worn: [], wash: false, created: Date.now(), ...item, id, name: $('#nm').value.trim() || auto(), brand: $('#br').value.trim(), cat: meta.cat, warm: meta.warm, occ: meta.occ.size ? [...meta.occ] : ['everyday'], dress: levelOf(meta.occ.size ? [...meta.occ] : ['everyday']), ...(f ? { color: f.hex, tone: f.tone } : {}), edit: keep(S.front.st), back: S.back ? keep(S.back.st) : null };
        await DB.saveItem(it, ph); changed(); setUrls(ph); items = items.filter(x => x.id !== id).concat(it);
        if (!o.cat && !item) pref.set('lastocc', it.occ); end(id); if (item) { current = null; route(); piece(id); }
      } finally { if (!gone) e.target.disabled = false; }
    });
    turnTo(o.side === 'back' && S.back ? 'back' : 'front');
  });
}

try { if (location.protocol === 'https:') navigator.serviceWorker?.register('sw.js').catch(() => { }); } catch { /* not allowed inside a preview */ }
addEventListener('DOMContentLoaded', () => boot().catch(e => { view.innerHTML = `<div class="empty"><h1>Pressed could not open</h1><p>Your browser blocked storage. Leave private browsing, then reload.</p></div>`; console.error(e); }));
