/* Pressed service worker: the app has to open at the wardrobe with no signal. */
/* BUILD is rewritten by deploy.sh on every deploy. It has to change or the
   browser sees an identical service worker, keeps the old one, and the update
   never reaches the phone. */
const BUILD = '20261224-1';
const PREFIX = 'pressed-';
const CACHE = PREFIX + BUILD;
/* The busy-background tool is about 20 MB. It is fetched the first time it is
   needed, then kept across updates. Change this name when vendor/ changes. */
const TOOLS = 'pressed-tools-1';
const SHELL = [
  './', './index.html', './styles.css', './db.js', './stylist.js', './studio.js', './iron.js', './heic.js', './upright.js', './upright.bin', './category.bin', './taste.js', './queue.js', './weather.js', './backup.js', './planner.js', './suits.js', './app.js', './fonts/familjen.woff2',
  './manifest.webmanifest', './icon-192.png', './icon-512.png'
];

self.addEventListener('install', e => {
  /* cache: 'reload' skips the browser's HTTP cache (GitHub Pages sends
     max-age=600). Every file must come back 200: storing an error page from a
     half-published deploy would serve a blank app forever, so a bad response
     fails the install instead and the browser simply tries again next launch. */
  e.waitUntil(caches.open(CACHE)
    .then(c => Promise.all(SHELL.map(u => fetch(u, { cache: 'reload' }).then(r => {
      if (!r.ok) throw new Error(u + ' -> ' + r.status);
      return c.put(u, r);
    }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  /* Every app lives on the same origin (efem-code.github.io), so they share
     one CacheStorage. Only clear this app's old builds, never another app's. */
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE && k !== TOOLS).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== location.origin) return;

  if (new URL(req.url).pathname.includes('/vendor/')) {
    e.respondWith(caches.open(TOOLS).then(async c => { const hit = await c.match(req.url); if (hit) return hit; const res = await fetch(req); if (res.ok) await c.put(req.url, res.clone()); return res; }));
    return;
  }
  /* One version at a time: page, styles and code all come from this build's
     cache, so a new page never runs with old code. A new BUILD replaces the
     whole set, and index.html reloads itself when that happens. */
  const page = req.mode === 'navigate';
  e.respondWith(caches.open(CACHE).then(c => c.match(page ? './index.html' : req, { ignoreSearch: page })).then(hit => hit || fetch(req)));
});
