'use strict';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = $('#view'), sheet = $('#sheet'), body = $('#sheet-body');
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayAt = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const pref = { get(k, v) { try { return JSON.parse(localStorage['pressed-' + k]) ?? v; } catch { return v; } }, set(k, v) { try { localStorage['pressed-' + k] = JSON.stringify(v); } catch { } } };
let items = [], plans = {}, urls = {}, ideas = [], at = 0, current = null, filter = '', washOnly = false;
let want = pref.get('want', 1), feel = pref.get('feel', 'mild'), live = null;
const byId = id => items.find(i => i.id === id), order = ['top', 'dress', 'bottom', 'layer', 'shoes', 'extra'];
const temp = () => live ? live.t : FEELS.find(f => f.id === feel).t;
const img = i => `<img src="${urls[i.id] || ''}" alt="${esc(i.name)}">`;
const inWash = ids => { const l = ids.map(byId).filter(i => i?.wash).map(i => i.name); return l.length ? `<span class="flag">In the laundry: ${esc(l.join(', '))}</span>` : ''; };
let tt; const toast = m => { const t = $('#toast'); (sheet.open ? sheet : document.body).append(t); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, 3200); };
const guard = fn => async (...a) => { try { return await fn(...a); } catch (e) { console.error(e); toast(e?.name === 'QuotaExceededError' ? 'Your phone is out of space. Free some up and try again.' : 'That did not work: ' + (e?.message || e)); } };
const chips = (name, list, val) => `<div class="chips" data-group="${name}">${list.map(([v, l]) => `<button type="button" class="chip" data-v="${v}" aria-pressed="${String(v) === String(val)}">${l}</button>`).join('')}</div>`;
function wire(root, name, fn) { $$(`[data-group=${name}] .chip`, root).forEach(b => b.onclick = () => { $$(`[data-group=${name}] .chip`, root).forEach(x => x.setAttribute('aria-pressed', x === b)); fn(b.dataset.v); }); }
const open = html => { body.innerHTML = html; if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; };
const close = () => sheet.open && sheet.close();
sheet.addEventListener('click', e => { if (e.target === sheet && !ed) close(); });
sheet.addEventListener('cancel', e => { if (ed) { e.preventDefault(); $('#skip')?.click(); } });
sheet.addEventListener('close', () => document.body.append($('#toast')));

async function boot() {
  items = await DB.all('items'); for (const p of await DB.all('plans')) plans[p.date] = p;
  for (const p of await DB.all('photos')) urls[p.id] = URL.createObjectURL(p.cut);
  navigator.storage?.persist?.().catch(() => { });
  addEventListener('hashchange', route); route();
}
function route() {
  const t = location.hash.slice(1) || 'today';
  $$('.tabs a').forEach(a => a.dataset.tab === t ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  ({ closet, week }[t] || today)(); scrollTo(0, 0);
}

/* today */
const HANGER = '<svg viewBox="0 0 74 40" fill="none" stroke="#50617f" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M31 9a6 6 0 1 1 8 5.600q-2 .9-2 3.400L6 36h62L37 18"/></svg>';
const ready = () => items.some(i => i.cat === 'dress' && !i.wash) || items.some(i => i.cat === 'top' && !i.wash) && items.some(i => i.cat === 'bottom' && !i.wash);
const welcome = () => `<div class="empty"><svg viewBox="0 0 360 56" aria-hidden="true"><rect y="8" width="360" height="5" fill="#a47c2c"/>${[50, 145, 240].map(x => `<g transform="translate(${x} 5) scale(1.1)" fill="none" stroke="#50617f" stroke-width="2"><path d="M31 9a6 6 0 1 1 8 5.600q-2 .9-2 3.400L6 36h62L37 18"/></g>`).join('')}</svg>
<h1>Your closet is empty</h1><p>Lay one piece flat on a plain floor or bed in a different colour from the fabric. Take the photo from straight above. Pressed cuts it out and irons it.</p><button class="btn" data-add>Add your first piece</button></div>`;
function today() {
  if (!items.length) { view.innerHTML = welcome(); $('[data-add]').onclick = add; return; }
  const d = iso(new Date()), plan = plans[d];
  view.innerHTML = `<div class="head"><h1>${new Date().toLocaleDateString(undefined, { weekday: 'long' })}</h1><button class="link" id="wx">${live ? `${live.t}°C now` : 'Use my weather'}</button></div>
  ${chips('feel', FEELS.map(f => [f.id, f.name]), live ? '' : feel)}${chips('want', DRESS.map((n, i) => [i + 1, n]), want)}<div id="fit"></div>`;
  wire(view, 'feel', v => { feel = v; live = null; pref.set('feel', v); $('#wx').textContent = 'Use my weather'; fresh(); });
  wire(view, 'want', v => { want = +v; pref.set('want', want); fresh(); });
  $('#wx').onclick = guard(weather);
  if (plan && plan.ids.some(byId)) { current = plan.ids.filter(byId); fit(); } else if (current?.length && current.every(byId)) fit(); else fresh();
}
function fresh() {
  if (!ready()) { $('#fit').innerHTML = `<div class="empty"><p>${items.some(i => i.wash) ? 'Not enough clean clothes for an outfit. Mark something as clean in your closet, or add more.' : 'Add at least one top and one bottom, or a dress, and outfits will show up here.'}</p><button class="btn" data-add>Add clothes</button></div>`; $('[data-add]').onclick = add; return; }
  ideas = Stylist.suggest(items, { want, temp: temp() }); at = 0; current = ideas[0]; fit();
}
const lay = (ids, tap = true) => { const s = ids.map(byId).filter(Boolean).sort((a, b) => order.indexOf(a.cat) - order.indexOf(b.cat)); return `<div class="lay ${s.some(i => i.cat === 'layer') ? '' : 'nolayer'}">${s.map(i => `<button type="button" class="${i.cat}" data-id="${i.id}" ${tap ? '' : 'disabled'} aria-label="Swap ${esc(i.name)}">${img(i)}</button>`).join('')}</div>`; };
function fit() {
  const d = iso(new Date()), p = plans[d], worn = p?.worn && String(p.ids) === String(current);
  $('#fit').innerHTML = `${lay(current)}${inWash(current)}<p>${esc(Stylist.why(current.map(byId), temp()))} <span class="muted">Tap a piece to swap it.</span></p>
  <div class="row" style="margin-top:14px"><button class="btn" id="wear" ${worn ? 'disabled' : ''}>${worn ? 'Wearing this today' : 'Wear this today'}</button><button class="btn alt" id="next">Another idea</button></div>
  <div class="row"><button class="link" id="later">Plan for another day</button><button class="link" id="share" style="margin-left:auto">Share outfit</button></div>`;
  $$('.lay button').forEach(b => b.onclick = () => swap(b.dataset.id));
  $('#next').onclick = () => { if (!ideas.length || at + 1 >= ideas.length) return ideas.length === 1 ? toast('That is the only outfit these clothes make. Add more for variety.') : fresh(); current = ideas[++at]; fit(); };
  $('#wear').onclick = guard(async () => { await wear(d, current); toast('Marked as worn today'); fit(); });
  $('#later').onclick = pickDay; $('#share').onclick = guard(() => share(current));
}
async function wear(d, ids) {
  const was = plans[d]?.worn ? plans[d].ids : [];
  for (const i of items) { const on = ids.includes(i.id), had = was.includes(i.id); if (on === had) continue; const s = new Set(i.worn || []); on ? s.add(d) : s.delete(d); i.worn = [...s].sort(); await DB.put('items', i); }
  plans[d] = { date: d, ids: [...ids], worn: true }; await DB.put('plans', plans[d]);
}
function swap(id) {
  const cat = byId(id).cat, list = items.filter(i => i.cat === cat && !i.wash), opt = ['layer', 'shoes', 'extra'].includes(cat);
  open(`<div class="head"><h2>Swap the ${CATS.find(c => c.id === cat).one.toLowerCase()}</h2><button class="link" id="x">Close</button></div><div class="grid">${list.map(i => `<button data-id="${i.id}" aria-pressed="${i.id === id}">${img(i)}</button>`).join('')}</div>${opt ? '<button class="btn alt" id="rm">Leave it out</button>' : ''}`);
  $('#x').onclick = close; $$('.grid button', body).forEach(b => b.onclick = () => { current = current.map(x => x === id ? b.dataset.id : x); close(); fit(); });
  if (opt) $('#rm').onclick = () => { current = current.filter(x => x !== id); close(); fit(); };
}
function pickDay() {
  open(`<div class="head"><h2>Which day?</h2><button class="link" id="x">Close</button></div>${chips('day', [...Array(7)].map((_, n) => { const d = dayAt(n + 1); return [iso(d), d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' }) + (plans[iso(d)] ? ' (replace)' : '')]; }), '')}`);
  $('#x').onclick = close; wire(body, 'day', guard(async v => { plans[v] = { date: v, ids: [...current], worn: false }; await DB.put('plans', plans[v]); close(); toast('Added to your week'); }));
}
async function weather() {
  $('#wx').textContent = 'Checking…';
  try {
    const p = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { timeout: 12000, maximumAge: 36e5 }));
    /* one decimal is about 10 km: near enough for weather, not for an address */
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.coords.latitude.toFixed(1)}&longitude=${p.coords.longitude.toFixed(1)}&current=apparent_temperature`);
    if (!r.ok) throw 0; live = { t: Math.round((await r.json()).current.apparent_temperature) }; current = null; today();
  } catch { if ($('#wx')) $('#wx').textContent = 'Use my weather'; toast('Could not get the weather. Pick how it feels instead.'); }
}
async function share(ids) {
  const W = 1080, H = 1350, c = Studio.canvas(W, H), g = c.getContext('2d'), s = ids.map(byId), L = s.some(i => i.cat === 'layer');
  const box = { top: L ? [.3, .03, .42, .43] : [.18, .03, .5, .43], bottom: L ? [.32, .47, .38, .5] : [.22, .47, .42, .5], dress: [.24, .03, .48, .92], layer: [.01, .06, .32, .54], shoes: [.71, .72, .27, .24], extra: [.73, .08, .25, .28] };
  g.fillStyle = '#f6f9fd'; g.fillRect(0, 0, W, H);
  for (const i of s) { const m = new Image(); m.src = urls[i.id]; await m.decode(); const [x, y, w, h] = box[i.cat], k = Math.min(w * W / m.width, h * H / m.height); g.drawImage(m, (x + w / 2) * W - m.width * k / 2, (y + h / 2) * H - m.height * k / 2, m.width * k, m.height * k); }
  await send(new File([await Studio.blob(c, 'image/jpeg', .92)], 'outfit.jpg', { type: 'image/jpeg' }));
}
async function send(file) {
  if (navigator.canShare?.({ files: [file] })) { try { return await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; } }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* closet */
function closet() {
  if (!items.length) return today();
  view.innerHTML = `<div class="head"><h1>Closet</h1><button class="link" id="more">Backup and share</button></div><input type="text" id="q" placeholder="Search by name or colour" aria-label="Search your closet" value="${esc(filter)}"><div id="basket"></div><div id="rails"></div>`;
  const draw = () => {
    const dirty = items.filter(i => i.wash);
    $('#basket').innerHTML = dirty.length ? `<div class="head basket"><button class="chip" id="only" aria-pressed="${washOnly}">In the laundry: ${dirty.length}</button><button class="link" id="clean">Mark all clean</button></div>` : '';
    if (dirty.length) { $('#only').onclick = () => { washOnly = !washOnly; draw(); }; $('#clean').onclick = guard(async () => { for (const i of dirty) { i.wash = false; await DB.put('items', i); } washOnly = false; current = null; draw(); toast('Everything is clean'); }); } else washOnly = false;
    const q = filter.trim().toLowerCase(), hit = items.filter(i => (!washOnly || i.wash) && (!q || `${i.name} ${i.tone.name}`.toLowerCase().includes(q)));
    $('#rails').innerHTML = CATS.map(c => { const l = hit.filter(i => i.cat === c.id).sort((a, b) => a.wash - b.wash || b.created - a.created), flat = ['shoes', 'extra'].includes(c.id); return l.length ? `<section class="rail"><h2>${c.name} <span>${l.length}</span></h2><div class="bar"></div><div class="hang">${l.map(i => `<button class="peg ${flat ? 'flat' : ''} ${i.wash ? 'wash' : ''}" data-id="${i.id}">${flat ? '' : HANGER}${img(i)}${i.wash ? '<span class="flag">Laundry</span>' : ''}<b>${esc(i.name)}</b></button>`).join('')}</div></section>` : ''; }).join('') || '<p style="margin-top:20px">Nothing matches that search.</p>';
    $$('.peg').forEach(b => b.onclick = () => piece(b.dataset.id));
  };
  $('#q').oninput = e => { filter = e.target.value; draw(); }; $('#more').onclick = more; draw();
}
function piece(id) {
  const i = byId(id), n = i.worn?.length || 0;
  open(`<div class="head"><h2>${esc(i.name)}</h2><button class="link" id="x">Close</button></div><img class="big" src="${urls[id]}" alt=""><p>${n ? `Worn ${n} ${n === 1 ? 'time' : 'times'}, last on ${new Date(i.worn.at(-1) + 'T12:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}.` : 'Not worn yet.'} <span class="muted">${WARM[i.warm - 1]}, ${DRESS[i.dress - 1].toLowerCase()}, ${i.tone.name}.</span></p>
  <div class="row" style="margin-top:14px"><button class="btn" id="wash">${i.wash ? 'Mark as clean' : 'Put in the laundry'}</button><button class="btn alt" id="edit">Edit</button></div><button class="btn bad" id="del">Delete</button>`);
  $('#x').onclick = close;
  $('#wash').onclick = guard(async () => { i.wash = !i.wash; await DB.put('items', i); current = null; close(); closet(); toast(i.wash ? 'In the laundry. It will not be suggested.' : 'Clean and back in rotation'); });
  $('#edit').onclick = guard(async () => { const p = await DB.get('photos', id); edit(p.orig, i); });
  let sure = false; $('#del').onclick = guard(async e => {
    if (!sure) { sure = true; e.target.textContent = 'Tap again to delete for good'; return; }
    await DB.dropItem(id); URL.revokeObjectURL(urls[id]); delete urls[id]; items = items.filter(x => x.id !== id); current = null;
    for (const p of Object.values(plans)) if (p.ids.includes(id)) { p.ids = p.ids.filter(x => x !== id); if (p.ids.length) await DB.put('plans', p); else { delete plans[p.date]; await DB.del('plans', p.date); } }
    close(); route();
  });
}
const b64 = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(b); });
function unb64(s) { const m = /^data:(image\/(?:png|jpeg|webp));base64,(.*)$/.exec(s); if (!m) throw new Error('that file is not a Pressed backup'); return new Blob([Uint8Array.from(atob(m[2]), c => c.charCodeAt(0))], { type: m[1] }); }
function more() {
  open(`<div class="head"><h2>Backup and share</h2><button class="link" id="x">Close</button></div><div class="stack"><p>Your clothes are stored only in this browser. Clearing its data erases them, so save a backup now and then.</p><div class="row"><button class="btn" id="out">Save a backup</button><button class="btn alt" id="in">Restore a backup</button></div><p>Friends who open the app get their own empty closet. They never see yours.</p><button class="btn alt" id="tell">Share the app</button></div><input type="file" id="bf" accept=".json,application/json" hidden>`);
  $('#x').onclick = close;
  $('#out').onclick = guard(async () => { toast('Packing your closet…'); const ph = []; for (const p of await DB.all('photos')) ph.push({ id: p.id, orig: await b64(p.orig), cut: await b64(p.cut) }); await send(new File([JSON.stringify({ app: 'pressed', v: 1, items, plans: Object.values(plans), photos: ph })], `pressed-${iso(new Date())}.json`, { type: 'application/json' })); });
  $('#in').onclick = () => $('#bf').click();
  $('#bf').onchange = guard(async e => {
    const f = e.target.files[0]; if (!f) return; let j; try { j = JSON.parse(await f.text()); } catch { } if (j?.app !== 'pressed') throw new Error('that file is not a Pressed backup');
    const ok = j.items.filter(i => /^[a-z0-9]+$/.test(i.id) && CATS.some(c => c.id === i.cat) && i.tone);
    for (const i of ok) { const p = j.photos.find(p => p.id === i.id); if (!p) continue; const ph = { id: i.id, orig: unb64(p.orig), cut: unb64(p.cut) }; i.tone.name = esc(i.tone.name); i.warm = Math.min(3, Math.max(1, +i.warm || 2)); i.dress = Math.min(3, Math.max(1, +i.dress || 1)); await DB.saveItem(i, ph); if (urls[i.id]) URL.revokeObjectURL(urls[i.id]); urls[i.id] = URL.createObjectURL(ph.cut); }
    items = await DB.all('items'); for (const p of j.plans || []) if (/^\d{4}-\d\d-\d\d$/.test(p.date)) { plans[p.date] = p; await DB.put('plans', p); }
    close(); closet(); toast('Backup restored');
  });
  $('#tell').onclick = guard(async () => { const url = location.href.split('#')[0]; if (navigator.share) { try { await navigator.share({ title: 'Pressed', url }); } catch (e) { if (e.name !== 'AbortError') throw e; } } else { await navigator.clipboard.writeText(url); toast('Link copied'); } });
}

/* week */
function week() {
  view.innerHTML = `<div class="head"><h1>Week</h1><button class="link" id="fill">Fill empty days</button></div>${[...Array(7)].map((_, n) => { const d = dayAt(n), k = iso(d), s = (plans[k]?.ids || []).map(byId).filter(Boolean); return `<button class="day ${n ? '' : 'now'}" data-d="${k}"><span><strong>${d.getDate()}</strong>${n ? d.toLocaleDateString(undefined, { weekday: 'short' }) : 'Today'}</span><span class="set">${s.length ? s.map(i => i.wash ? `<span class="dirty">${img(i)}<span class="flag">Laundry</span></span>` : img(i)).join('') : '<span class="muted">Nothing planned</span>'}</span></button>`; }).join('')}`;
  $('#fill').onclick = guard(async () => {
    if (!ready()) return toast('Add a top and a bottom, or a dress, first.');
    let used = [], n0 = 0;
    for (let n = 0; n < 7; n++) { const k = iso(dayAt(n)), have = plans[k]?.ids.filter(byId); if (have?.length) { used.push(have); continue; }
      const main = used.slice(-2).flat().filter(x => ['top', 'dress'].includes(byId(x).cat)); let o = Stylist.suggest(items, { want, temp: temp(), avoid: main }); if (!o.length) o = Stylist.suggest(items, { want, temp: temp() });
      const past = used.map(String), pick = o.find(x => !past.includes(String(x))) || o[0]; plans[k] = { date: k, ids: pick, worn: false }; await DB.put('plans', plans[k]); used.push(pick); n0++; }
    week(); toast(n0 ? `Planned ${n0} ${n0 === 1 ? 'day' : 'days'}` : 'Every day already has an outfit');
  });
  $$('.day').forEach(b => b.onclick = () => {
    const k = b.dataset.d, p = plans[k], isToday = k === iso(new Date()); if (!p?.ids.some(byId)) { location.hash = '#today'; if (!isToday) toast('Find an outfit you like, then tap Plan for another day'); return; }
    open(`<div class="head"><h2>${new Date(k + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</h2><button class="link" id="x">Close</button></div>${lay(p.ids, false)}${inWash(p.ids)}<button class="btn alt" id="clr">Clear this day</button>`);
    $('#x').onclick = close; $('#clr').onclick = guard(async () => { if (p.worn) for (const i of items) if (i.worn?.includes(k)) { i.worn = i.worn.filter(x => x !== k); await DB.put('items', i); } delete plans[k]; await DB.del('plans', k); if (isToday) current = null; close(); week(); });
  });
}

/* add and edit */
let ed = null;
const add = () => $('#pick').click();
$('#add').onclick = add;
$('#pick').onchange = guard(async e => { const q = [...e.target.files]; e.target.value = ''; for (let n = 0; n < q.length; n++) { const go = await edit(q[n], null, q.length > 1 ? `${n + 1} of ${q.length}` : ''); if (go === 'stop') break; } if (items.length) { current = null; location.hash === '#closet' ? closet() : location.hash = '#closet'; } });
function edit(file, item, count = '') {
  return new Promise(done => {
    const last = pref.get('last', { cat: 'top', warm: 2, dress: 1 }), st = { cat: item?.cat || last.cat, warm: item?.warm || last.warm, dress: item?.dress || last.dress, tol: 50, iron: 90, straight: true, rot: 0, strokes: [], ...structuredClone(item?.edit || {}) };
    let src, out, cutc, tool = '', raw = false, busy = false, again = false, reload = false, gone = false; ed = st;
    open(`<div class="head"><h2>${item ? 'Edit' : 'New piece'} ${count ? `<span class="muted">${count}</span>` : ''}</h2><button class="link" id="skip">${item ? 'Cancel' : count ? 'Skip' : 'Cancel'}</button></div>
    <div class="stage" id="stage"><span class="busy">Ironing…</span></div><div id="warn" class="warn" hidden></div>
    <div class="tools"><button class="link" id="ba">See original</button><button class="link" id="turn">Turn</button><button class="link" id="er" aria-pressed="false">Erase</button><button class="link" id="ke" aria-pressed="false">Bring back</button><button class="link" id="un" hidden>Undo</button></div>
    <label class="f"><span>Iron</span><input type="range" id="iron" min="0" max="100" value="${st.iron}"></label>
    <label class="f"><span>Background removal</span><input type="range" id="tol" min="0" max="100" value="${st.tol}"></label>
    <label style="display:flex;gap:10px;align-items:center;min-height:44px"><input type="checkbox" id="str" ${st.straight ? 'checked' : ''} style="width:22px;height:22px;accent-color:var(--lining)">Hang it straight</label>
    <fieldset><legend>What is it?</legend>${chips('cat', CATS.map(c => [c.id, c.one]), st.cat)}</fieldset>
    <fieldset><legend>How warm?</legend>${chips('warm', WARM.map((n, i) => [i + 1, n]), st.warm)}</fieldset>
    <fieldset><legend>Dress level</legend>${chips('dress', DRESS.map((n, i) => [i + 1, n]), st.dress)}</fieldset>
    <label class="f"><span>Name</span><input type="text" id="nm" maxlength="60" value="${esc(item?.name || '')}"></label>
    <div class="row" style="margin-top:16px"><button class="btn" id="save" disabled>${item ? 'Save changes' : 'Hang it up'}</button></div>`);
    const stage = $('#stage'), show = el => stage.replaceChildren(el);
    const auto = () => out ? `${out.tone.name[0].toUpperCase() + out.tone.name.slice(1)}${out.also ? ' and ' + out.also : ''} ${{ top: 'top', bottom: 'bottoms', dress: 'dress', layer: 'layer', shoes: 'shoes', extra: 'extra' }[st.cat]}` : '';
    const paint = () => {
      if (!out) return;
      if (raw && !tool) return show(src);
      if (!tool) return cutc ? show(cutc) : show(src);
      const c = Studio.canvas(src.width, src.height), g = c.getContext('2d'); c.className = 'paint'; g.drawImage(src, 0, 0);
      const v = g.getImageData(0, 0, c.width, c.height), d = v.data; for (let i = 0, p = 0; i < out.mask.length; i++, p += 4) if (!out.mask[i]) { d[p] = d[p] * .3 + 140; d[p + 1] = d[p + 1] * .3 + 28; d[p + 2] = d[p + 2] * .3 + 66; } g.putImageData(v, 0, 0); show(c);
      let s = null; const at = e => { const b = c.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]; };
      c.onpointerdown = e => { c.setPointerCapture(e.pointerId); s = { keep: tool === 'keep', r: 12 / c.getBoundingClientRect().width, pts: [at(e)] }; mark(); };
      c.onpointermove = e => { if (s) { s.pts.push(at(e)); mark(); } };
      c.onpointerup = c.onpointercancel = () => { if (!s) return; st.strokes.push(s); s = null; go(); };
      const mark = () => { const [x, y] = s.pts.at(-1); g.fillStyle = s.keep ? '#f6f9fdcc' : '#a3214fcc'; g.beginPath(); g.arc(x * c.width, y * c.height, s.r * c.width, 0, 7); g.fill(); };
    };
    const go = async (load = false) => {
      reload ||= load; if (busy) { again = true; return; } busy = true;
      const flag = Object.assign(document.createElement('span'), { className: 'busy', textContent: 'Ironing…' }); stage.append(flag);
      try {
        do {
          again = false; const fresh = reload; reload = false; if (fresh) src = await Studio.open(file, st.rot);
          const r = await Studio.run({ tol: st.tol, iron: st.iron, straight: st.straight, strokes: st.strokes }, fresh ? Studio.pixels(src) : null); if (gone) return;
          out = r; out.tone = toneOf(r.lab); out.also = r.second && toneOf(r.second).name; if (out.also === out.tone.name) out.also = ''; cutc = Studio.trim(r);
        } while (again);
        const w = $('#warn'), bad = !cutc || out.cover < .02 ? 'No garment found. Lower the background removal, or retake the photo on a plain surface in a different colour.' : out.cover > .88 ? 'The background is still there. Raise the background removal, or retake the photo on a plain surface with space around the garment.' : '';
        w.hidden = !bad; w.textContent = bad; $('#save').disabled = !cutc; $('#nm').placeholder = auto(); $('#un').hidden = !st.strokes.length; paint();
      } catch (e) { if (!gone) { console.error(e); $('#warn').hidden = false; $('#warn').textContent = 'This photo could not be opened. Try a JPEG or take a new one.'; } } finally { busy = false; flag.remove(); }
    };
    let timer; const soon = () => { clearTimeout(timer); timer = setTimeout(go, 120); };
    $('#iron').oninput = e => { st.iron = +e.target.value; soon(); }; $('#tol').oninput = e => { st.tol = +e.target.value; soon(); };
    $('#str').onchange = e => { st.straight = e.target.checked; go(); };
    $('#turn').onclick = () => { st.rot = (st.rot + 1) % 4; st.strokes = []; go(true); };
    $('#ba').onclick = e => { raw = !raw; e.target.textContent = raw ? 'See ironed' : 'See original'; if (tool) setTool(''); paint(); };
    const setTool = t => { tool = t; for (const [id, v] of [['er', 'erase'], ['ke', 'keep']]) { $('#' + id).setAttribute('aria-pressed', t === v); $('#' + id).textContent = t === v ? 'Done' : v === 'keep' ? 'Bring back' : 'Erase'; } paint(); };
    $('#er').onclick = () => setTool(tool === 'erase' ? '' : 'erase'); $('#ke').onclick = () => setTool(tool === 'keep' ? '' : 'keep');
    $('#un').onclick = () => { st.strokes.pop(); go(); };
    wire(body, 'cat', v => { st.cat = v; $('#nm').placeholder = auto(); }); wire(body, 'warm', v => st.warm = +v); wire(body, 'dress', v => st.dress = +v);
    const end = r => { gone = true; ed = null; clearTimeout(timer); close(); done(r); };
    $('#skip').onclick = () => end(count ? 'skip' : 'stop');
    $('#save').onclick = guard(async e => {
      e.target.disabled = true;
      try {
        clearTimeout(timer); go(); await new Promise(ok => { const t = () => busy ? setTimeout(t, 40) : ok(); t(); });
        const id = item?.id || uid(), cut = await Studio.blob(cutc, 'image/webp', .9);
        let orig = file; if (!item) { const c = await Studio.open(file, 0); orig = await Studio.blob(c, 'image/jpeg', .9); }
        const it = { worn: [], wash: false, created: Date.now(), ...item, id, name: $('#nm').value.trim() || auto(), cat: st.cat, warm: st.warm, dress: st.dress, color: out.hex, tone: out.tone, edit: { tol: st.tol, iron: st.iron, straight: st.straight, rot: st.rot, strokes: st.strokes } };
        await DB.saveItem(it, { id, orig, cut }); if (urls[id]) URL.revokeObjectURL(urls[id]); urls[id] = URL.createObjectURL(cut); items = items.filter(x => x.id !== id).concat(it);
        pref.set('last', { cat: st.cat, warm: st.warm, dress: st.dress }); end('saved'); if (item) route();
      } finally { if (!gone) e.target.disabled = false; }
    });
    go(true);
  });
}

try { if (location.protocol === 'https:') navigator.serviceWorker?.register('sw.js').catch(() => { }); } catch { /* not allowed inside a preview */ }
boot().catch(e => { view.innerHTML = `<div class="empty"><h1>Pressed could not open</h1><p>Your browser blocked storage. Leave private browsing, then reload.</p></div>`; console.error(e); });
