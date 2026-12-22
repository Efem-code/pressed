'use strict';
/* Saved outfits, pairing rules, laundry check, week, trips, backup screen. */
let outfits = [], rules = [], trips = [];
const today0 = () => iso(new Date());
const nice = (d, o = { weekday: 'long', month: 'long', day: 'numeric' }) => new Date(d + 'T12:00').toLocaleDateString(undefined, o);
const head = (t, x = 'Close') => `<div class="head"><h2>${t}</h2><button class="link" id="x">${x}</button></div>`;
const live4 = ids => ids.filter(byId);
const strip = ids => `<span class="set">${ids.map(byId).filter(Boolean).map(i => i.wash ? `<span class="dirty">${img(i)}<span class="flag">Laundry</span></span>` : img(i)).join('')}</span>`;
const suggest = (o = {}) => Stylist.suggest(items, { want, temp: temp(), rules, ...o });
async function loadPlanner() { [outfits, rules, trips] = await Promise.all(['outfits', 'rules', 'trips'].map(DB.all)); }
const changed = () => Backup.edited();

/* a deleted piece leaves no trace in outfits, rules or trips */
async function forgetPiece(id) {
  for (const r of rules.filter(r => r.a === id || r.b === id)) await DB.del('rules', r.id); rules = rules.filter(r => r.a !== id && r.b !== id);
  for (const o of outfits.filter(o => o.ids.includes(id))) { o.ids = o.ids.filter(x => x !== id); o.ids.length > 1 ? await DB.put('outfits', o) : await DB.del('outfits', o.id); } outfits = outfits.filter(o => o.ids.length > 1);
  for (const t of trips) if (t.days.some(d => d.ids.includes(id))) { t.days.forEach(d => d.ids = d.ids.filter(x => x !== id)); await DB.put('trips', t); }
}

/* cards at the top of Today */
function notices() {
  const due = Backup.due(), d = lastWorn();
  return (d ? `<section class="note" id="askwash"><p>${d === today0() ? 'Done for the day?' : `You wore this on ${nice(d, { weekday: 'long' })}.`} Tap what needs washing.</p><div class="pickwash">${plans[d].ids.map(byId).filter(i => i && !i.wash).map(i => `<button type="button" data-id="${i.id}" aria-pressed="${['top', 'dress'].includes(i.cat)}" aria-label="${esc(i.name)}">${img(i)}</button>`).join('')}</div><button class="btn" id="washgo">Done</button></section>` : '')
    + (due ? `<section class="note"><p>${esc(due)}</p><div class="row"><button class="btn" id="bknow">Save backup</button><button class="btn alt" id="bklater">Later</button></div></section>` : '');
}
function lastWorn() {
  const t = today0(), old = iso(dayAt(-7));
  return Object.keys(plans).filter(d => plans[d].worn && !plans[d].asked && d >= old && (d < t || d === t && new Date().getHours() >= 20) && plans[d].ids.some(i => byId(i) && !byId(i).wash)).sort().at(-1);
}
function wireNotices(redraw) {
  const d = lastWorn(), box = $('#askwash');
  if (box) {
    $$('.pickwash button').forEach(b => b.onclick = () => b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'));
    $('#washgo').onclick = guard(async () => {
      const ids = $$('.pickwash [aria-pressed=true]').map(b => b.dataset.id);
      for (const id of ids) { const i = byId(id); i.wash = true; await DB.put('items', i); }
      for (const p of Object.values(plans)) if (p.worn && p.date <= d && !p.asked) { p.asked = true; await DB.put('plans', p); }
      if (ids.length) { changed(); if (current?.some(x => ids.includes(x)) && !plans[today0()]) current = null; } redraw(); toast(ids.length ? `${ids.length} in the laundry` : 'Everything stays in the closet');
    });
  }
  if ($('#bknow')) { $('#bknow').onclick = guard(async () => { await saveBackup(); redraw(); }); $('#bklater').onclick = () => { pref.set('snooze', Date.now() + 3 * 864e5); redraw(); }; }
}

/* saved outfits */
function saveOutfit(ids) {
  const same = outfits.find(o => [...o.ids].sort().join() === [...ids].sort().join()); if (same) return toast(`Already saved as ${same.name}`);
  open(`${head('Save outfit')}${lay(ids, false)}<label class="f"><span>Name</span><input type="text" id="on" maxlength="60" placeholder="${esc(byId(ids[0]).name)} outfit"></label><button class="btn" id="ok" style="margin-top:14px;width:100%">Save outfit</button>`);
  $('#x').onclick = close;
  $('#ok').onclick = guard(async () => { const o = { id: uid(), name: $('#on').value.trim() || $('#on').placeholder, ids: [...ids], created: Date.now() }; await DB.put('outfits', o); outfits.push(o); changed(); close(); toast('Saved. Find it in Closet, under Outfits.'); });
}
function drawOutfits(el) {
  el.innerHTML = outfits.length ? [...outfits].sort((a, b) => b.created - a.created).map(o => `<button class="saved" data-id="${o.id}"><b>${esc(o.name)}</b>${strip(o.ids)}</button>`).join('') : '<p style="margin-top:20px">No saved outfits yet. In Today, find one you like and tap Save outfit.</p>';
  $$('.saved', el).forEach(b => b.onclick = () => openOutfit(outfits.find(o => o.id === b.dataset.id)));
}
function openOutfit(o) {
  open(`${head(esc(o.name))}${lay(live4(o.ids), false)}${inWash(o.ids)}<div class="row" style="margin-top:12px"><button class="btn" id="useit">Wear today</button><button class="btn alt" id="planit">Plan for a day</button></div><button class="btn bad" id="del">Delete outfit</button>`);
  $('#x').onclick = close;
  $('#useit').onclick = guard(async () => { current = live4(o.ids); await wear(today0(), current); close(); location.hash = '#today'; toast('Marked as worn today'); });
  $('#planit').onclick = () => { current = live4(o.ids); pickDay(); };
  $('#del').onclick = guard(async () => { await DB.del('outfits', o.id); outfits = outfits.filter(x => x !== o); changed(); close(); closet(); });
}

/* pairing rules */
const partner = (r, id) => byId(r.a === id ? r.b : r.a);
const rulesHtml = id => { const l = rules.filter(r => r.a === id || r.b === id); return `<section class="rules"><h3>Pairing rules</h3>${l.map(r => `<div class="rule">${img(partner(r, id))}<span>${r.type === 'never' ? 'Never with' : 'Always with'} ${esc(partner(r, id).name)}</span><button class="link" data-rm="${r.id}" aria-label="Remove rule">Remove</button></div>`).join('')}<div class="tools"><button class="link" data-new="never">Never wear with…</button><button class="link" data-new="always">Always wear with…</button></div></section>`; };
function wireRules(id) {
  $$('[data-rm]', body).forEach(b => b.onclick = guard(async () => { await DB.del('rules', b.dataset.rm); rules = rules.filter(r => r.id !== b.dataset.rm); changed(); current = null; piece(id); }));
  $$('[data-new]', body).forEach(b => b.onclick = () => {
    const type = b.dataset.new, me = byId(id), clash = c => c === me.cat || me.cat === 'dress' && ['top', 'bottom'].includes(c) || c === 'dress' && ['top', 'bottom'].includes(me.cat);
    const list = items.filter(i => !clash(i.cat) && !rules.some(r => [r.a, r.b].includes(id) && [r.a, r.b].includes(i.id)));
    open(`${head(`${type === 'never' ? 'Never' : 'Always'} wear with ${esc(me.name)}`, 'Back')}${list.length ? `<div class="grid">${list.map(i => `<button data-id="${i.id}" aria-label="${esc(i.name)}">${img(i)}</button>`).join('')}</div>` : '<p>There is nothing else it could be worn with yet.</p>'}`);
    $('#x').onclick = () => piece(id);
    $$('.grid button', body).forEach(g => g.onclick = guard(async () => { const r = { id: uid(), type, a: id, b: g.dataset.id }; await DB.put('rules', r); rules.push(r); changed(); current = null; piece(id); }));
  });
}

/* week */
const tempOn = d => { const x = live !== null || Weather.saved() ? Weather.day(d) : null; return x ? Weather.feels(x) : FEELS.find(f => f.id === feel).t; };
const wet = t => t <= 0 ? 'Snow' : 'Rain';
const sky = d => { const x = Weather.day(d); return x ? `<span class="sky">${x.hi}° / ${x.lo}°${x.rain >= 30 ? `<br>${wet(x.hi)} ${x.rain}%` : ''}</span>` : ''; };
function week() {
  view.innerHTML = `<div class="head"><h1>Week</h1><button class="link" id="fill">Fill empty days</button></div>${Weather.saved() ? '' : '<button class="link" id="wk">Add the forecast to each day</button>'}
  ${[...Array(7)].map((_, n) => { const d = dayAt(n), k = iso(d), s = live4(plans[k]?.ids || []); return `<button class="day ${n ? '' : 'now'}" data-d="${k}"><span><strong>${d.getDate()}</strong>${n ? d.toLocaleDateString(undefined, { weekday: 'short' }) : 'Today'}${sky(k)}</span>${s.length ? strip(s) : '<span class="muted">Nothing planned</span>'}</button>`; }).join('')}
  <section class="trips"><h2>Trips</h2>${trips.filter(t => (t.days.at(-1)?.date || '') >= iso(dayAt(-3))).sort((a, b) => a.days[0].date < b.days[0].date ? -1 : 1).map(t => `<button class="saved" data-trip="${t.id}"><b>${esc(t.name)}</b><span class="muted">${nice(t.days[0].date, { month: 'short', day: 'numeric' })}, ${t.days.length} ${t.days.length === 1 ? 'day' : 'days'}</span></button>`).join('')}<button class="btn alt" id="trip">Pack for a trip</button></section>`;
  if ($('#wk')) $('#wk').onclick = guard(async () => { $('#wk').textContent = 'Checking…'; try { setLive(await Weather.locate()); } catch { toast('Could not get the forecast. Check that location is allowed.'); } week(); });
  $('#fill').onclick = guard(async () => {
    if (!ready()) return toast('Add a top and a bottom, or a dress, first.');
    const used = []; let n0 = 0, miss = 0;
    for (let n = 0; n < 7; n++) {
      const k = iso(dayAt(n)), have = live4(plans[k]?.ids || []); if (have.length) { used.push(have); continue; }
      const o = [used.slice(-2).flat().filter(x => ['top', 'dress'].includes(byId(x).cat)), []].map(avoid => suggest({ temp: tempOn(k), avoid })).find(l => l.length); if (!o) { miss++; continue; }
      const past = used.map(String), ids = o.find(x => !past.includes(String(x))) || o[0]; plans[k] = { date: k, ids, worn: false }; await DB.put('plans', plans[k]); used.push(ids); n0++;
    }
    if (n0) changed(); week(); toast(miss ? 'Your pairing rules leave no outfit for some days.' : n0 ? `Planned ${n0} ${n0 === 1 ? 'day' : 'days'}` : 'Every day already has an outfit');
  });
  $$('.day').forEach(b => b.onclick = () => openDay(b.dataset.d));
  $$('[data-trip]').forEach(b => b.onclick = () => openTrip(trips.find(t => t.id === b.dataset.trip)));
  $('#trip').onclick = newTrip;
}
function openDay(k) {
  const p = plans[k], have = live4(p?.ids || []), t = tempOn(k), rain = Weather.day(k)?.rain || 0; let list = [], n = 0, ids = have, dirty = false;
  if (!have.length) { if (!ready()) return toast('Add a top and a bottom, or a dress, first.'); list = suggest({ temp: t }); ids = list[0] || []; dirty = true; }
  const draw = () => {
    open(`${head(nice(k))}${ids.length ? `${lay(ids, false)}${inWash(ids)}<p>${esc(Stylist.why(ids.map(byId), t, rain))}</p>` : '<p>Your pairing rules leave no outfit. Remove a rule or add more clothes.</p>'}
    <div class="row" style="margin-top:12px">${dirty && ids.length ? '<button class="btn" id="keep">Plan this</button>' : ''}<button class="btn alt" id="other">Another idea</button></div>
    ${outfits.length ? `<h3>Or use a saved outfit</h3>${chips('sv', outfits.map(o => [o.id, esc(o.name)]), '')}` : ''}${have.length ? '<button class="btn bad" id="clr">Clear this day</button>' : ''}`);
    $('#x').onclick = close;
    $('#other').onclick = () => { if (n + 1 >= list.length) { list = suggest({ temp: t }); n = -1; } if (!list.length) return toast('No other outfit fits. Add more clothes for variety.'); ids = list[++n]; dirty = true; draw(); };
    if ($('#keep')) $('#keep').onclick = guard(async () => { await unwear(k); plans[k] = { date: k, ids: [...ids], worn: false }; await DB.put('plans', plans[k]); if (k === today0()) current = null; changed(); close(); week(); toast('Planned'); });
    wire(body, 'sv', v => { ids = live4(outfits.find(o => o.id === v).ids); dirty = true; draw(); });
    if ($('#clr')) $('#clr').onclick = guard(async () => { await unwear(k); delete plans[k]; await DB.del('plans', k); if (k === today0()) current = null; changed(); close(); week(); });
  };
  draw();
}
async function unwear(k) { if (plans[k]?.worn) for (const i of items) if (i.worn?.includes(k)) { i.worn = i.worn.filter(x => x !== k); await DB.put('items', i); } }

/* trips */
function newTrip() {
  if (!ready()) return toast('Add a top and a bottom, or a dress, first.');
  let f = 'fc', w = want;
  open(`${head('Pack for a trip', 'Cancel')}<label class="f"><span>Where to?</span><input type="text" id="tw" maxlength="60" placeholder="City or town" autocomplete="off"></label>
  <div class="two"><label class="f"><span>First day</span><input type="date" id="td" value="${iso(dayAt(1))}" min="${today0()}"></label><label class="f"><span>Days</span><input type="number" id="tn" min="1" max="21" value="3" inputmode="numeric"></label></div>
  <fieldset><legend>Weather</legend>${chips('tf', [['fc', 'Use the forecast'], ...FEELS.map(x => [x.id, x.name])], f)}</fieldset><fieldset><legend>Dress level</legend>${chips('tl', DRESS.map((x, i) => [i + 1, x]), w)}</fieldset><button class="btn" id="go" style="margin-top:16px;width:100%">Make my packing list</button>`);
  $('#x').onclick = close; wire(body, 'tf', v => f = v); wire(body, 'tl', v => w = +v);
  $('#go').onclick = guard(async e => {
    const where = $('#tw').value.trim(), start = $('#td').value, n = Math.min(21, Math.max(1, Math.round(+$('#tn').value) || 0)); if (!start) return toast('Pick the first day.'); if (f === 'fc' && !where) return toast('Enter a place, or pick how the weather will feel.');
    e.target.disabled = true; e.target.textContent = 'Packing…';
    try {
      let wx = null, name = where || 'Trip', note = ''; if (f === 'fc') { let p; try { p = await Weather.place(where); } catch { throw new Error('the forecast could not be reached. Pick how it will feel instead'); } if (!p) return toast('That place was not found. Check the spelling, or pick how it will feel.'); wx = p.wx; name = p.name.split(',')[0]; note = `Forecast for ${p.name}.`; }
      const dates = [...Array(n)].map((_, i) => { const d = new Date(start + 'T12:00'); d.setDate(d.getDate() + i); return iso(d); }), known = dates.map(d => Weather.day(d, wx)), some = known.filter(Boolean);
      if (wx && !some.length) return toast('That is too far ahead for a forecast. Pick how it will feel instead.');
      const mid = some.length ? Math.round(some.reduce((s, x) => s + Weather.feels(x), 0) / some.length) : FEELS.find(x => x.id === f)?.t;
      if (wx && some.length < n) note += ` The last ${n - some.length} ${n - some.length === 1 ? 'day is' : 'days are'} a guess, because forecasts reach 16 days.`;
      const days = Stylist.pack(items, dates.map((date, i) => ({ date, temp: known[i] ? Weather.feels(known[i]) : mid, rain: known[i]?.rain || 0 })), w, rules); if (!days.some(d => d.ids.length)) return toast('Your pairing rules leave no outfit to pack.');
      const t = { id: uid(), name, note, want: w, days, packed: [], list: [`Underwear for ${n + 1} days`, `Socks for ${n + 1} days`, 'Sleepwear', 'Toiletries', 'Chargers', ...(days.some(d => d.rain >= 50) ? ['Umbrella or rain jacket'] : [])].map(t => ({ t, done: false })) };
      await DB.put('trips', t); trips.push(t); changed(); week(); openTrip(t);
    } finally { if (e.target.isConnected) { e.target.disabled = false; e.target.textContent = 'Make my packing list'; } }
  });
}
function openTrip(t) {
  const save = () => DB.put('trips', t), all = order.flatMap(c => [...new Set(t.days.flatMap(d => d.ids))].filter(id => byId(id)?.cat === c));
  t.packed = t.packed.filter(id => all.includes(id)); const left = all.length + t.list.length - t.packed.length - t.list.filter(x => x.done).length;
  open(`${head(esc(t.name))}<p class="muted">${esc(t.note)}</p><p><b>${left ? `${left} left to pack` : 'All packed'}</b></p>
  <div class="grid">${all.map(id => `<button class="pk" data-id="${id}" aria-pressed="${t.packed.includes(id)}" aria-label="${esc(byId(id).name)}">${img(byId(id))}${t.packed.includes(id) ? '<span class="flag ok">Packed</span>' : byId(id).wash ? '<span class="flag">Laundry</span>' : ''}</button>`).join('')}</div>
  <div class="ticks">${t.list.map((x, i) => `<label><input type="checkbox" data-i="${i}" ${x.done ? 'checked' : ''}>${esc(x.t)}</label>`).join('')}</div><form class="two add1" id="ax"><input type="text" id="at" maxlength="80" placeholder="Add something else" aria-label="Add something else"><button class="btn alt">Add</button></form>
  <h3>What to wear</h3>${t.days.map(d => `<div class="day"><span><strong>${+d.date.slice(8)}</strong>${nice(d.date, { weekday: 'short' })}<span class="sky">${d.temp}°${d.rain >= 30 ? `<br>${wet(d.temp)} ${d.rain}%` : ''}</span></span>${strip(d.ids)}</div>`).join('')}
  <div class="row" style="margin-top:14px"><button class="btn" id="tow">Add outfits to my plan</button><button class="btn alt" id="again">Try other outfits</button></div><button class="btn bad" id="del">Delete trip</button>`);
  const redo = () => { const y = sheet.scrollTop; openTrip(t); sheet.scrollTop = y; };
  $('#x').onclick = close;
  $$('.pk', body).forEach(b => b.onclick = guard(async () => { const id = b.dataset.id; t.packed = t.packed.includes(id) ? t.packed.filter(x => x !== id) : [...t.packed, id]; redo(); await save(); }));
  $$('.ticks input', body).forEach(c => c.onchange = guard(async () => { t.list[+c.dataset.i].done = c.checked; redo(); await save(); }));
  $('#ax').onsubmit = e => { e.preventDefault(); const v = $('#at').value.trim(); if (v) { t.list.push({ t: v, done: false }); guard(save)(); redo(); } };
  $('#again').onclick = guard(async () => { t.days = Stylist.pack(items, t.days.map(({ date, temp, rain }) => ({ date, temp, rain })), t.want, rules); await save(); redo(); });
  $('#tow').onclick = guard(async () => { let kept = 0; for (const d of t.days) { if (!d.ids.length) continue; if (live4(plans[d.date]?.ids || []).length) { kept++; continue; } plans[d.date] = { date: d.date, ids: [...d.ids], worn: false }; await DB.put('plans', plans[d.date]); } changed(); week(); toast(kept ? `Added. ${kept} ${kept === 1 ? 'day was' : 'days were'} already planned and left alone.` : 'Added to your plan'); });
  $('#del').onclick = guard(async () => { await DB.del('trips', t.id); trips = trips.filter(x => x !== t); changed(); close(); week(); });
}

/* backup and settings */
const saveBackup = async () => { toast('Packing your closet…'); await Backup.save(); toast('Backup saved in your Downloads folder'); };
function more() {
  const b = pref.get('backup', null);
  open(`${head('Backup and settings')}<div class="stack"><p>Your clothes are stored only in this browser. A backup is one zip file in your phone's Downloads folder, with every photo inside. ${b ? `Last saved ${new Date(b.at).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}.` : '<b>You have not saved one yet.</b>'}</p><div class="row"><button class="btn" id="out">Save backup</button><button class="btn alt" id="in">Restore backup</button></div><p class="muted">To keep a copy in Google Drive, open the file in your Files app and share it to Drive.</p>
  <h3>AI ironing</h3><p>${AI.key() ? 'Your Google key is saved in this browser.' : 'Optional. Needs your own Google key, and Google charges you for each photo.'}</p><button class="btn alt" id="aik">${AI.key() ? 'Change or remove key' : 'Set up AI ironing'}</button>
  ${pref.get('spot', null) ? '<h3>Weather</h3><p>Your approximate area is saved in this browser.</p><button class="btn alt" id="wxoff">Forget my location</button>' : ''}
  <h3>Share the app</h3><p>Friends who open the link get their own empty closet. They never see yours.</p><button class="btn alt" id="tell">Share the app</button></div><input type="file" id="bf" accept=".zip,.json,application/zip,application/json" hidden>`);
  $('#x').onclick = close; $('#out').onclick = guard(async () => { await saveBackup(); }); $('#in').onclick = () => $('#bf').click(); $('#aik').onclick = () => aiKey();
  if ($('#wxoff')) $('#wxoff').onclick = () => { Weather.forget(); setLive(null); close(); toast('Location forgotten'); };
  $('#bf').onchange = guard(async e => { const f = e.target.files[0]; if (!f) return; toast('Restoring…'); const n = await Backup.restore(f); for (const u of Object.values(urls)) URL.revokeObjectURL(u); urls = {}; plans = {}; current = null; await loadAll(); close(); closet(); toast(`${n} ${n === 1 ? 'piece' : 'pieces'} restored`); });
  $('#tell').onclick = guard(async () => { const url = location.href.split('#')[0]; if (navigator.share) { try { await navigator.share({ title: 'Pressed', url }); } catch (e) { if (e.name !== 'AbortError') throw e; } } else { await navigator.clipboard.writeText(url); toast('Link copied'); } });
}

/* second dialog, so the editor underneath stays put */
const sub = $('#sub'), subBody = $('#sub-body');
const openSub = html => { subBody.innerHTML = html; if (!sub.open) sub.showModal(); };
sub.addEventListener('close', () => (sheet.open ? sheet : document.body).append($('#toast')));
function aiKey(then) {
  openSub(`<div class="head"><h2>Set up AI ironing</h2><button class="link" id="sx">Cancel</button></div><div class="stack"><p>This uses Google's image model to redraw the garment without creases. It needs your own Google key with billing turned on. Google charges per photo, likely somewhere under 15 US cents. Check the current price before you start.</p>
  <ol><li>Open <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> and create a key.</li><li>Paste it below.</li></ol><label class="f"><span>Google key</span><input type="password" id="gk" autocomplete="off" spellcheck="false"></label><p class="muted">The key is stored unencrypted in this browser and sent only to Google. It is not part of your backups. Set a spending limit in your Google account.</p><div class="row"><button class="btn" id="gs">Save key</button>${AI.key() ? '<button class="btn bad" id="gr">Remove key</button>' : ''}</div></div>`);
  $('#sx').onclick = () => sub.close();
  $('#gs').onclick = () => { const v = $('#gk').value.trim(); if (v.length < 20 || /\s/.test(v)) return toast('That does not look like a Google key.'); AI.setKey(v); sub.addEventListener('close', () => { toast('Key saved'); then ? then() : sheet.open && !ed && more(); }, { once: true }); sub.close(); };
  if ($('#gr')) $('#gr').onclick = () => { AI.setKey(''); sub.close(); toast('Key removed'); if (sheet.open && !ed) more(); };
}
const aiAsk = () => new Promise(ok => {
  openSub(`<div class="head"><h2>Send this photo to Google?</h2></div><div class="stack"><p>Only the cut-out garment is sent, not the room behind it. Google charges your account for each try. AI can change small details such as logos or buttons, so compare the result with your photo.</p><div class="row"><button class="btn" id="yes">Send and iron</button><button class="btn alt" id="no">Cancel</button></div></div>`);
  let v = false; $('#yes').onclick = () => { v = true; sub.close(); }; $('#no').onclick = () => sub.close(); sub.addEventListener('close', () => ok(v), { once: true });
});
