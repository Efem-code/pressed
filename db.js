/* Pressed storage. Everything lives on the phone, in IndexedDB.
   items:  { id, name, cat, color, tone, warm 1-3, dress 1-3, wash, worn[date], edit, created }
   photos: { id (same as item), orig: Blob, cut: Blob }
   plans:  { date 'YYYY-MM-DD', ids[], worn } */
const DB = (() => {
  let p;
  const open = () => p ||= new Promise((ok, no) => {
    const r = indexedDB.open('pressed', 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('items', { keyPath: 'id' }); d.createObjectStore('photos', { keyPath: 'id' }); d.createObjectStore('plans', { keyPath: 'date' }); };
    r.onsuccess = () => ok(r.result); r.onerror = () => { p = null; no(r.error); };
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
