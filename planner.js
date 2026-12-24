'use strict';
/* Saved outfits, pairing rules, laundry check, week, trips, backup screen. */
let outfits = [], rules = [], trips = [];
const today0 = () => iso(new Date());
const nice = (d, o = { weekday: 'long', month: 'long', day: 'numeric' }) => new Date(d + 'T12:00').toLocaleDateString(undefined, o);
const head = (t, x = 'Close') => `<div class="head"><h2>${t}</h2><button class="link" id="x">${x}</button></div>`;
const live4 = ids => ids.filter(byId);
const strip = ids => `<span class="set">${ids.map(byId).filter(Boolean).map(i => i.wash ? `<span class="dirty">${img(i)}<span class="flag">Laundry</span></span>` : img(i)).join('')}</span>`;
const suggest = (o = {}) => Stylist.suggest(items, { occ, temp: temp(), rules: allRules(), taste: Taste.score, ...o });
async function loadPlanner() { [outfits, rules, trips, votes] = await Promise.all(['outfits', 'rules', 'trips', 'votes'].map(DB.all)); Taste.forget(); }
const changed = () => Backup.edited();

/* a deleted piece leaves no trace in outfits, rules or trips */
async function forgetPiece(id) {
  if (suitOf(id)) await dropSuit(suitOf(id)); await Taste.drop(id);
  for (const r of rules.filter(r => r.a === id || r.b === id)) await DB.del('rules', r.id); rules = rules.filter(r => r.a !== id && r.b !== id);
  for (const o of outfits.filter(o => o.ids.includes(id))) { o.ids = o.ids.filter(x => x !== id); o.ids.length > 1 ? await DB.put('outfits', o) : await DB.del('outfits', o.id); } outfits = outfits.filter(o => o.ids.length > 1);
  for (const t of trips) if (t.days.some(d => d.ids.includes(id))) { t.days.forEach(d => d.ids = d.ids.filter(x => x !== id)); await DB.put('trips', t); }
}

/* cards at the top of Today */
function notices() {
  const due = Backup.due(), d = lastWorn();
  return installNote() + (d ? `<section class="note" id="askwash"><p>${d === today0() ? 'Done for the day?' : `You wore this on ${nice(d, { weekday: 'long' })}.`} Tap what needs washing.</p><div class="pickwash">${plans[d].ids.map(byId).filter(i => i && !i.wash).map(i => `<button type="button" data-id="${i.id}" aria-pressed="${['top', 'dress'].includes(i.cat)}" aria-label="${esc(i.name)}">${img(i)}</button>`).join('')}</div><button class="btn" id="washgo">Done</button></section>` : '')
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
  $('#ok').onclick = guard(async () => { const o = { id: uid(), name: $('#on').value.trim() || $('#on').placeholder, ids: [...ids], created: Date.now() }; await DB.put('outfits', o); outfits.push(o); Taste.forget(); changed(); close(); toast('Saved. Find it in Closet, under Outfits.'); });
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
  $('#del').onclick = guard(async () => { await DB.del('outfits', o.id); outfits = outfits.filter(x => x !== o); Taste.forget(); changed(); close(); closet(); });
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
const pickOcc = (id, v) => `<select id="${id}">${occs().map(o => `<option value="${o.id}" ${o.id === v ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>`;
const weekOcc = weekday => pref.get(weekday ? 'wd' : 'we', 'everyday'), occOn = k => weekOcc(new Date(k + 'T12:00').getDay() % 6 ? 1 : 0);
function week() {
  view.innerHTML = `<div class="head"><h1>Week</h1><button class="link" id="fill">Fill empty days</button></div>${Weather.saved() ? '' : '<button class="link" id="wk">Add the forecast to each day</button>'}
  <div class="two"><label class="f"><span>Weekdays are for</span>${pickOcc('wd', weekOcc(1))}</label><label class="f"><span>Weekends are for</span>${pickOcc('we', weekOcc(0))}</label></div>
  ${[...Array(7)].map((_, n) => { const d = dayAt(n), k = iso(d), s = live4(plans[k]?.ids || []); return `<button class="day ${n ? '' : 'now'}" data-d="${k}"><span><strong>${d.getDate()}</strong>${n ? d.toLocaleDateString(undefined, { weekday: 'short' }) : 'Today'}${sky(k)}</span>${s.length ? strip(s) : '<span class="muted">Nothing planned</span>'}</button>`; }).join('')}
  <section class="trips"><h2>Trips</h2>${trips.filter(t => (t.days.at(-1)?.date || '') >= iso(dayAt(-3))).sort((a, b) => a.days[0].date < b.days[0].date ? -1 : 1).map(t => `<button class="saved" data-trip="${t.id}"><b>${esc(t.name)}</b><span class="muted">${nice(t.days[0].date, { month: 'short', day: 'numeric' })}, ${t.days.length} ${t.days.length === 1 ? 'day' : 'days'}</span></button>`).join('')}<button class="btn alt" id="trip">Pack for a trip</button></section>`;
  if ($('#wk')) $('#wk').onclick = guard(async () => { $('#wk').textContent = 'Checking…'; try { setLive(await Weather.locate()); } catch { toast('Could not get the forecast. Check that location is allowed.'); } week(); });
  for (const id of ['wd', 'we']) $('#' + id).onchange = e => pref.set(id, e.target.value);
  $('#fill').onclick = guard(async () => {
    if (!ready()) return toast('Add a top and a bottom, or a dress, first.');
    const used = []; let n0 = 0, miss = 0;
    for (let n = 0; n < 7; n++) {
      const k = iso(dayAt(n)), have = live4(plans[k]?.ids || []); if (have.length) { used.push(have); continue; }
      const o = [used.slice(-2).flat().filter(x => ['top', 'dress'].includes(byId(x).cat)), []].map(avoid => suggest({ occ: occOn(k), temp: tempOn(k), avoid })).find(l => l.length); if (!o) { miss++; continue; }
      const past = used.map(String), ids = o.find(x => !past.includes(String(x))) || o[0]; plans[k] = { date: k, ids, worn: false }; await DB.put('plans', plans[k]); used.push(ids); n0++;
    }
    if (n0) changed(); week(); toast(miss ? 'Some days have no outfit. Check your pairing rules, and that enough is clean and marked for the occasion.' : n0 ? `Planned ${n0} ${n0 === 1 ? 'day' : 'days'}` : 'Every day already has an outfit');
  });
  $$('.day').forEach(b => b.onclick = () => openDay(b.dataset.d));
  $$('[data-trip]').forEach(b => b.onclick = () => openTrip(trips.find(t => t.id === b.dataset.trip)));
  $('#trip').onclick = newTrip;
}
function openDay(k) {
  const p = plans[k], have = live4(p?.ids || []), t = tempOn(k), rain = Weather.day(k)?.rain || 0; let list = [], n = 0, ids = have, dirty = false, on = occOn(k); const more1 = () => suggest({ occ: on, temp: t });
  if (!have.length) { if (!ready()) return toast('Add a top and a bottom, or a dress, first.'); list = more1(); ids = list[0] || []; dirty = true; }
  const draw = () => {
    open(`${head(nice(k))}${chips('do', occs().map(o => [o.id, esc(o.name)]), on)}${ids.length ? `${lay(ids, false)}${inWash(ids)}<p>${esc(Stylist.why(ids.map(byId), t, rain))}</p>` : '<p>No outfit fits this. Mark more clothes for the occasion, or check your pairing rules.</p>'}
    <div class="row" style="margin-top:12px">${dirty && ids.length ? '<button class="btn" id="keep">Plan this</button>' : ''}<button class="btn alt" id="other">Another idea</button></div>
    ${outfits.length ? `<h3>Or use a saved outfit</h3>${chips('sv', outfits.map(o => [o.id, esc(o.name)]), '')}` : ''}${have.length ? '<button class="btn bad" id="clr">Clear this day</button>' : ''}`);
    $('#x').onclick = close;
    $('#other').onclick = () => { if (n + 1 >= list.length) { list = more1(); n = -1; } if (!list.length) return toast('No other outfit fits. Add more clothes for variety.'); ids = list[++n]; dirty = true; draw(); };
    if ($('#keep')) $('#keep').onclick = guard(async () => { await unwear(k); plans[k] = { date: k, ids: [...ids], worn: false }; await DB.put('plans', plans[k]); if (k === today0()) current = null; changed(); close(); week(); toast('Planned'); });
    wire(body, 'do', v => { on = v; list = more1(); n = 0; ids = list[0] || []; dirty = true; draw(); });
    wire(body, 'sv', v => { ids = live4(outfits.find(o => o.id === v).ids); dirty = true; draw(); });
    if ($('#clr')) $('#clr').onclick = guard(async () => { await unwear(k); delete plans[k]; await DB.del('plans', k); if (k === today0()) current = null; changed(); close(); week(); });
  };
  draw();
}
async function unwear(k) { if (plans[k]?.worn) for (const i of items) if (i.worn?.includes(k)) { i.worn = i.worn.filter(x => x !== k); await DB.put('items', i); } }

/* trips */
function newTrip() {
  if (!ready()) return toast('Add a top and a bottom, or a dress, first.');
  let f = 'fc', w = occ;
  open(`${head('Pack for a trip', 'Cancel')}<label class="f"><span>Where to?</span><input type="text" id="tw" maxlength="60" placeholder="City or town" autocomplete="off"></label>
  <div class="two"><label class="f"><span>First day</span><input type="date" id="td" value="${iso(dayAt(1))}" min="${today0()}"></label><label class="f"><span>Days</span><input type="number" id="tn" min="1" max="21" value="3" inputmode="numeric"></label></div>
  <fieldset><legend>Weather</legend>${chips('tf', [['fc', 'Use the forecast'], ...FEELS.map(x => [x.id, x.name])], f)}</fieldset><fieldset><legend>What is it for?</legend>${chips('tl', occs().map(o => [o.id, esc(o.name)]), w)}</fieldset><button class="btn" id="go" style="margin-top:16px;width:100%">Make my packing list</button>`);
  $('#x').onclick = close; wire(body, 'tf', v => f = v); wire(body, 'tl', v => w = v);
  $('#go').onclick = guard(async e => {
    const where = $('#tw').value.trim(), start = $('#td').value, n = Math.min(21, Math.max(1, Math.round(+$('#tn').value) || 0)); if (!start) return toast('Pick the first day.'); if (f === 'fc' && !where) return toast('Enter a place, or pick how the weather will feel.');
    e.target.disabled = true; e.target.textContent = 'Packing…';
    try {
      let wx = null, name = where || 'Trip', note = ''; if (f === 'fc') { let p; try { p = await Weather.place(where); } catch { throw new Error('the forecast could not be reached. Pick how it will feel instead'); } if (!p) return toast('That place was not found. Check the spelling, or pick how it will feel.'); wx = p.wx; name = p.name.split(',')[0]; note = `Forecast for ${p.name}.`; }
      const dates = [...Array(n)].map((_, i) => { const d = new Date(start + 'T12:00'); d.setDate(d.getDate() + i); return iso(d); }), known = dates.map(d => Weather.day(d, wx)), some = known.filter(Boolean);
      if (wx && !some.length) return toast('That is too far ahead for a forecast. Pick how it will feel instead.');
      const mid = some.length ? Math.round(some.reduce((s, x) => s + Weather.feels(x), 0) / some.length) : FEELS.find(x => x.id === f)?.t;
      if (wx && some.length < n) note += ` The last ${n - some.length} ${n - some.length === 1 ? 'day is' : 'days are'} a guess, because forecasts reach 16 days.`;
      const days = Stylist.pack(items, dates.map((date, i) => ({ date, temp: known[i] ? Weather.feels(known[i]) : mid, rain: known[i]?.rain || 0 })), w, allRules(), Taste.score); if (!days.some(d => d.ids.length)) return toast('No outfit fits. Mark more clothes for that occasion, or check your pairing rules.');
      const t = { id: uid(), name, note, occ: w, days, packed: [], list: [`Underwear for ${n + 1} days`, `Socks for ${n + 1} days`, 'Sleepwear', 'Toiletries', 'Chargers', ...(days.some(d => d.rain >= 50) ? ['Umbrella or rain jacket'] : [])].map(t => ({ t, done: false })) };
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
  $('#again').onclick = guard(async () => { t.days = Stylist.pack(items, t.days.map(({ date, temp, rain }) => ({ date, temp, rain })), t.occ || ['', 'everyday', 'work', 'formal'][t.want || 1], allRules(), Taste.score); await save(); redo(); });
  $('#tow').onclick = guard(async () => { let kept = 0; for (const d of t.days) { if (!d.ids.length) continue; if (live4(plans[d.date]?.ids || []).length) { kept++; continue; } plans[d.date] = { date: d.date, ids: [...d.ids], worn: false }; await DB.put('plans', plans[d.date]); } changed(); week(); toast(kept ? `Added. ${kept} ${kept === 1 ? 'day was' : 'days were'} already planned and left alone.` : 'Added to your plan'); });
  $('#del').onclick = guard(async () => { await DB.del('trips', t.id); trips = trips.filter(x => x !== t); changed(); close(); week(); });
}

/* backup and settings */
async function saveBackup() {
  toast('Packing your closet…'); const f = await Backup.build();
  if (!isIOS || !navigator.canShare?.({ files: [f] })) { download(f); Backup.done(); return toast('Backup saved in your Downloads folder'); }
  /* iPhone: files leave a home screen app through the share sheet, which needs its own tap */
  await new Promise(ok => {
    open(`${head('Your backup is ready', 'Cancel')}<p>Tap the button, then pick Save to Files.</p><button class="btn wide" id="sf1" style="margin-top:14px">Save to Files</button>`);
    $('#x').onclick = () => { close(); ok(); };
    $('#sf1').onclick = guard(async () => { try { await navigator.share({ files: [f] }); } catch (e) { if (e.name === 'AbortError') return; throw e; } Backup.done(); close(); ok(); toast('Backup saved'); });
  });
}
function more() {
  const b = pref.get('backup', null);
  open(`${head('Backup and settings')}<div class="stack"><p>Your clothes are stored only in this browser. A backup is one zip file ${isIOS ? 'you save to the Files app' : "in your phone's Downloads folder"}, with every photo inside. ${b ? `Last saved ${new Date(b.at).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}.` : '<b>You have not saved one yet.</b>'}</p><div class="row"><button class="btn" id="out">Save backup</button><button class="btn alt" id="in">Restore backup</button></div><p class="muted">To keep a copy in Google Drive, ${isIOS ? 'pick Google Drive instead of Files when you save.' : 'open the file in your Files app and share it to Drive.'}</p>
  ${pref.get('spot', null) ? '<h3>Weather</h3><p>Your approximate area is saved in this browser.</p><button class="btn alt" id="wxoff">Forget my location</button>' : ''}
  <h3>Occasions</h3><p>${esc(listed(occs().map(o => o.name)))}.</p><button class="btn alt" id="oc">Edit occasions</button>
  <h3>Your taste</h3><p>${votes.length ? `Learned from ${votes.length} ${votes.length === 1 ? 'vote' : 'votes'}, plus what you save and wear.` : 'Tap Like or Not for me under an outfit in Today, and suggestions will follow.'}</p>${votes.length ? '<button class="btn alt" id="tr">Clear my votes</button>' : ''}
  <h3>Share the app</h3><p>Friends who open the link get their own empty closet. They never see yours.</p><button class="btn alt" id="tell">Share the app</button></div><input type="file" id="bf" accept=".zip,.json,application/zip,application/json" hidden>`);
  $('#x').onclick = close; $('#out').onclick = guard(async () => { await saveBackup(); }); $('#in').onclick = () => $('#bf').click();
  $('#oc').onclick = occasions; if ($('#tr')) { let sure = false; $('#tr').onclick = guard(async e => { if (!sure) { sure = true; e.target.textContent = 'Tap again to clear'; return; } await Taste.reset(); current = null; more(); toast('Votes cleared'); }); }
  if ($('#wxoff')) $('#wxoff').onclick = () => { Weather.forget(); setLive(null); close(); toast('Location forgotten'); };
  $('#bf').onchange = guard(async e => { const f = e.target.files[0]; if (!f) return; toast('Restoring…'); const n = await Backup.restore(f); for (const id of Object.keys(urls)) setUrls({ id }); plans = {}; current = null; await loadAll(); close(); closet(); toast(`${n} ${n === 1 ? 'piece' : 'pieces'} restored`); });
  $('#tell').onclick = guard(async () => { const url = location.href.split('#')[0]; if (navigator.share) { try { await navigator.share({ title: 'Pressed', url }); } catch (e) { if (e.name !== 'AbortError') throw e; } } else { await navigator.clipboard.writeText(url); toast('Link copied'); } });
}

/* occasions: which exist, and which clothes belong to them */
const bare = id => items.some(i => i.cat === 'dress' && !i.wash && goodFor(i).includes(id)) || ['top', 'bottom'].every(c => items.some(i => i.cat === c && !i.wash && goodFor(i).includes(id)));
function occasions() {
  open(`${head('Occasions', 'Back')}${occs().map(o => `<div class="rule"><span><b>${esc(o.name)}</b><br><span class="muted">${n1(items.filter(i => goodFor(i).includes(o.id)).length)}</span></span><button class="link" data-tag="${o.id}">Choose clothes</button>${OCCS.includes(o) || OCCS.some(x => x.id === o.id) ? '' : `<button class="link" data-rm="${o.id}">Remove</button>`}</div>`).join('')}
  <h3>Add your own</h3><form id="of"><label class="f"><span>Name</span><input type="text" id="oname" maxlength="24" placeholder="Golf, church, hiking"></label><fieldset><legend>How dressed up?</legend>${chips('ol', [[1, 'Relaxed'], [2, 'Smart'], [3, 'Dressed up']], 1)}</fieldset><button class="btn wide" style="margin-top:14px">Add occasion</button></form>`);
  let level = 1; $('#x').onclick = more; wire(body, 'ol', v => level = +v);
  $$('[data-tag]', body).forEach(b => b.onclick = () => tagFor(b.dataset.tag, occasions));
  $$('[data-rm]', body).forEach(b => b.onclick = guard(async () => { const id = b.dataset.rm; pref.set('occs', pref.get('occs', []).filter(o => o.id !== id)); for (const i of items) if (i.occ?.includes(id)) { i.occ = i.occ.filter(x => x !== id); if (!i.occ.length) i.occ = ['everyday']; i.dress = levelOf(i.occ); await DB.put('items', i); } if (occ === id) pref.set('occ', occ = 'everyday'); for (const w of ['wd', 'we']) if (pref.get(w, '') === id) pref.set(w, 'everyday'); current = null; changed(); occasions(); }));
  $('#of').onsubmit = e => { e.preventDefault(); const name = $('#oname').value.trim(); if (!name) return toast('Give it a name.'); if (occs().some(o => o.name.toLowerCase() === name.toLowerCase())) return toast('You already have that one.'); const o = { id: uid(), name, level }; pref.set('occs', [...pref.get('occs', []), o]); changed(); tagFor(o.id, occasions); };
}
const n1 = n => `${n} ${n === 1 ? 'piece' : 'pieces'}`;
function tagFor(id, back) {
  const on = new Set(items.filter(i => goodFor(i).includes(id)).map(i => i.id));
  open(`${head(`Clothes for ${esc(occOf(id).name)}`, back ? 'Back' : 'Cancel')}<p>Tap everything you would wear for it.</p>${CATS.map(c => { const l = items.filter(i => i.cat === c.id); return l.length ? `<h3>${c.name}</h3><div class="grid tag">${l.map(i => `<button type="button" data-id="${i.id}" aria-pressed="${on.has(i.id)}" aria-label="${esc(i.name)}">${img(i)}</button>`).join('')}</div>` : ''; }).join('')}<div class="stick"><button class="btn wide" id="tgo">Save</button></div>`);
  $('#x').onclick = back || close; $$('.tag button', body).forEach(b => b.onclick = () => { const k = b.dataset.id; on.has(k) ? on.delete(k) : on.add(k); b.setAttribute('aria-pressed', on.has(k)); });
  $('#tgo').onclick = guard(async () => { for (const i of items) { const g = goodFor(i), had = g.includes(id); if (had === on.has(i.id)) continue; i.occ = had ? g.filter(x => x !== id) : [...g, id]; if (!i.occ.length) i.occ = ['everyday']; i.dress = levelOf(i.occ); await DB.put('items', i); } current = null; changed(); if (back) back(); else { close(); route(); } toast('Saved'); });
}
