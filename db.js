/* Pressed storage. Everything lives on the phone, in IndexedDB.
   items:  { id, name, brand, cat, color, tone, warm 1-3, occ[occasion ids], dress 1-3 (from occ), wash, worn[date], edit, back, suit, created }
   photos: { id (same as item), orig: Blob, cut: Blob, borig?, bcut? (the back) }
   suits:  { id, name, brand, jacket, pants, split }
   plans:  { date 'YYYY-MM-DD', ids[], worn, asked }
   outfits { id, name, ids[] }   rules { id, type never|always, a, b }
   votes   see taste.js   queue see queue.js
   trips   { id, name, note, occ, days[{date, temp, rain, ids}], packed[], list[{t, done}] } */
const DB = (() => {
  let p;
  const open = () => p ||= new Promise((ok, no) => {
    const r = indexedDB.open('pressed', 4);
    r.onupgradeneeded = () => { const d = r.result; for (const s of ['items', 'photos', 'plans', 'outfits', 'rules', 'trips', 'suits', 'votes', 'queue']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: s === 'plans' ? 'date' : 'id' }); };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); p = null; }; ok(r.result); }; r.onerror = () => { p = null; no(r.error); };
  });
  const tx = async (stores, mode, fn) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction(stores, mode), r = fn(t); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error); }); };
  return {
    all: s => tx(s, 'readonly', t => t.objectStore(s).getAll()),
    get: (s, k) => tx(s, 'readonly', t => t.objectStore(s).get(k)),
    put: (s, v) => tx(s, 'readwrite', t => t.objectStore(s).put(v)),
    del: (s, k) => tx(s, 'readwrite', t => t.objectStore(s).delete(k)),
    saveItem: (item, photo) => tx(['items', 'photos'], 'readwrite', t => { t.objectStore('items').put(item); if (photo) t.objectStore('photos').put(photo); }),
    dropItem: id => tx(['items', 'photos'], 'readwrite', t => { t.objectStore('items').delete(id); t.objectStore('photos').delete(id); })
  };
})();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
