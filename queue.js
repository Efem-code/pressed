'use strict';
/* Many photos at once. They wait in storage, get ironed one by one while you do
   something else, and survive closing the app. Then you check them in one go.
   queue: { id, n, file, state waiting|ready|failed, why, cut, cat, sure, warm, occ, name, edit, tone, also, color } */
const Queue = (() => {
  let list = [], busy = false, total = 0, lane = null;
  const PLAIN = { tol: 50, iron: 90, straight: true, rot: 0, strokes: [], mode: 'auto', hanger: true }, pics = {};
  const wait = ms => new Promise(ok => setTimeout(ok, ms)), of = s => list.filter(q => q.state === s);
  async function load() { list = (await DB.all('queue')).sort((a, b) => a.n - b.n); total = of('waiting').length; bar(); run(); }
  async function add(files) {
    let n = Date.now(), kept = 0;
    for (const f of files) { const q = { id: uid(), n: n++, file: new Blob([await f.arrayBuffer()], { type: f.type }), state: 'waiting' }; await DB.put('queue', q); list.push(q); total++; kept++; bar(); }
    toast(`${kept} photos added. Keep using the app while they iron.`); run();
  }
  async function one(q) {
    let c = await Studio.open(q.file, 0), rot = 0, px = Studio.pixels(c);
    const first = await lane.run({ ...PLAIN, iron: 0, hanger: false }, px), g = await Upright.read(first).catch(() => ({ turn: 0, cat: 'top', sure: false }));
    px = null; if (g.turn) { rot = g.turn; px = Studio.pixels(await Studio.open(q.file, rot)); }
    const edit = { ...PLAIN, rot }, r = await lane.run({ ...edit, hanger: !LOOSE.includes(g.cat) }, px), cut = Studio.trim(r);
    if (r.note) throw new Error('offline'); if (!cut || r.cover < .02) throw new Error('empty');
    const tone = toneOf(r.lab), also = r.second ? toneOf(r.second).name : '';
    Object.assign(q, { state: 'ready', cut: await Studio.blob(cut, 'image/webp', .9), file: await Studio.blob(c, 'image/jpeg', .9), cat: g.cat, sure: g.sure, rough: r.cover > .88, warm: WARMTH[g.cat], edit, tone, also: also === tone.name ? '' : also, color: r.hex });
  }
  async function run() {
    if (busy) return; busy = true; let lock = null;
    try {
      while (of('waiting').length) {
        /* the editor needs the phone's full attention */
        while (ed) await wait(400);
        const q = of('waiting')[0]; lane ||= Studio.lane(); lock ||= await navigator.wakeLock?.request('screen').catch(() => null);
        try { await one(q); } catch (e) { console.warn('queue', e); if (!list.includes(q)) continue; q.state = 'failed'; q.why = /offline/.test(e.message) ? 'Needs a connection the first time. Connect and try again.' : e.message === 'empty' ? 'Nothing found in this photo. Retake it on a plain surface.' : 'This photo could not be opened.'; }
        if (list.includes(q)) await DB.put('queue', q); bar(); grow();
      }
    } catch (e) { console.error(e); toast(e?.name === 'QuotaExceededError' ? 'Your phone is out of space. Free some up, then reopen the app to carry on.' : 'Ironing stopped. Reopen the app to carry on.'); }
    finally { busy = false; total = of('waiting').length; lane?.stop(); lane = null; lock?.release?.(); bar(); }
  }
  function bar() {
    const el = $('#qbar'), w = of('waiting').length, r = of('ready').length + of('failed').length; el.hidden = !w && !r; document.body.classList.toggle('queued', !el.hidden); if (el.hidden) return;
    el.innerHTML = `<span>${w ? `Ironing ${total - w + 1} of ${total}` : `${r} ${r === 1 ? 'piece' : 'pieces'} ironed`}</span>${r ? `<button type="button" class="chip" id="qgo">Check ${r}</button>` : ''}${w ? `<i style="width:${(total - w) / total * 100}%"></i>` : ''}`;
    if (r) $('#qgo').onclick = review;
  }
  const pic = q => pics[q.id] ||= URL.createObjectURL(q.cut || q.file), done = () => list.filter(q => q.state !== 'waiting');
  async function drop(q) { list = list.filter(x => x !== q); await DB.del('queue', q.id); if (pics[q.id]) { URL.revokeObjectURL(pics[q.id]); delete pics[q.id]; } bar(); }
  const title = q => q.name || titleOf(q.tone, q.also, q.cat);
  const row = q => q.state === 'failed' ? `<li data-id="${q.id}"><img src="${pic(q)}" alt=""><div><p>${q.why}</p><div class="tools"><button class="link" data-do="retry">Try again</button><button class="link" data-do="drop">Remove</button></div></div></li>`
    : `<li data-id="${q.id}"><img src="${pic(q)}" alt=""><div><select aria-label="What is it?">${CATS.map(c => `<option value="${c.id}" ${c.id === q.cat ? 'selected' : ''}>${c.one}</option>`).join('')}</select>${q.sure ? '' : '<p class="hint">Not sure about this one. Is it right?</p>'}${q.rough ? '<p class="hint">Some background may be left. Tap Fix photo.</p>' : ''}<input type="text" maxlength="60" aria-label="Title" value="${esc(q.name || '')}" placeholder="${esc(titleOf(q.tone, q.also, q.cat))}"><div class="tools"><button class="link" data-do="edit">Fix photo or details</button><button class="link" data-do="drop">Remove</button></div></div></li>`;
  let good = null;
  function review() {
    good ||= new Set(pref.get('lastocc', ['everyday']).filter(o => occs().some(x => x.id === o))); if (!done().length) return close();
    open(`${head('Check your clothes')}<fieldset><legend>These are good for</legend>${multi('qo', occs().map(o => [o.id, esc(o.name)]), good)}</fieldset><ul class="check" id="qlist">${done().map(row).join('')}</ul><div class="stick"><button class="btn wide" id="qall"></button></div>`);
    $('#x').onclick = close; wireMulti(body, 'qo', good); done().forEach(hook); count();
    $('#qall').onclick = guard(async e => {
      e.target.disabled = true; const go = list.filter(q => q.state === 'ready' && $(`#qlist [data-id="${q.id}"]`));
      for (const q of go) await hang(q);
      pref.set('lastocc', [...good]); changed(); close(); goCloset(); toast(`${go.length} ${go.length === 1 ? 'piece' : 'pieces'} in your closet`);
    });
  }
  const count = () => { const b = $('#qall'); if (!b) return; const n = $$('#qlist li').filter(l => list.find(q => q.id === l.dataset.id)?.state === 'ready').length; b.disabled = !n; b.textContent = n ? `Hang up ${n} ${n === 1 ? 'piece' : 'pieces'}` : 'Nothing to hang up'; };
  function hook(q) {
    const li = $(`#qlist [data-id="${q.id}"]`), save = guard(() => DB.put('queue', q)); if (!li) return;
    const sel = $('select', li), inp = $('input', li);
    if (sel) sel.onchange = () => { q.cat = sel.value; q.sure = true; q.warm = WARMTH[q.cat]; inp.placeholder = titleOf(q.tone, q.also, q.cat); $('.hint', li)?.remove(); save(); };
    if (inp) inp.onchange = () => { q.name = inp.value.trim(); save(); };
    $$('[data-do]', li).forEach(b => b.onclick = guard(async () => {
      if (b.dataset.do === 'drop') { await drop(q); li.remove(); done().length ? count() : close(); }
      if (b.dataset.do === 'retry') { q.state = 'waiting'; delete q.why; total++; await DB.put('queue', q); li.remove(); count(); bar(); run(); if (!done().length) close(); }
      if (b.dataset.do === 'edit') { const r = await edit(q.file, null, { preset: { name: q.name, cat: q.cat, warm: q.warm, occ: [...good], edit: q.edit } }); if (byId(r)) await drop(q); if (done().length) review(); else goCloset(); }
    }));
  }
  /* a photo that finishes while the list is open joins it at the end */
  function grow() { const ul = $('#qlist'); if (!ul || !sheet.open || ed) return; for (const q of done()) if (!$(`[data-id="${q.id}"]`, ul)) { ul.insertAdjacentHTML('beforeend', row(q)); hook(q); } count(); }
  async function hang(q) {
    const occ = good.size ? [...good] : ['everyday'], it = { id: q.id, name: title(q), brand: '', cat: q.cat, warm: q.warm, occ, dress: levelOf(occ), wash: false, worn: [], created: q.n, color: q.color, tone: q.tone, edit: q.edit, back: null }, ph = { id: q.id, orig: q.file, cut: q.cut };
    await DB.saveItem(it, ph); setUrls(ph); items = items.filter(i => i.id !== it.id).concat(it); await drop(q);
  }
  return { load, add, review };
})();
