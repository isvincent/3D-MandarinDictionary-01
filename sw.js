/* 字裡行間 Service Worker
   介面檔：先連網，逾時或斷網改用快取，因此改版後重新整理就會更新。
   辭典資料：先用快取。網址帶有資料版本號，換資料時自動改抓新檔。 */
const SHELL = 'zlhj-shell-v2', TIMEOUT = 3000;
const FILES = ['./', 'index.html', 'css/app.css', 'js/engine.js', 'js/app.js', 'images/landscape.svg', 'icons/icon.svg', 'icons/icon-192.png', 'manifest.webmanifest', 'data/meta.json'];

self.addEventListener('install', e => e.waitUntil(caches.open(SHELL)
  .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));

/* 同網域可能有其他網站，只清除自己舊版的介面快取 */
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k.startsWith('zlhj-shell') && k !== SHELL).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.endsWith('.bin')) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
      if (r.ok) { const c = r.clone(); e.waitUntil(caches.open('zlhj-data-' + u.searchParams.get('v')).then(x => x.put(req, c))); }
      return r;
    })));
    return;
  }
  const cached = () => caches.match(req, { ignoreSearch: true }).then(r => r || (req.mode === 'navigate' ? caches.match('index.html') : undefined));
  const net = fetch(req).then(r => {
    if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(SHELL).then(x => x.put(req, c))); }
    return r;
  });
  const slow = new Promise(ok => setTimeout(ok, TIMEOUT)).then(cached).then(r => r || net);
  e.respondWith(Promise.race([net, slow]).catch(() => cached().then(r => r || Response.error())));
});
