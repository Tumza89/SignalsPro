// SignalsPro service worker.
// Change VERSION on every release and keep it the same as APP_VER in index.html: it makes phones drop the old files and pick up the new ones.
const VERSION = '2026.12.23.10';
const CACHE = 'signalspro-' + VERSION;
const FONTS = 'signalspro-fonts';                       // fonts are kept between versions so the app looks right offline
const CORE = ['./', 'app.html', 'index.html', 'manifest.json', 'icon-192.png'];   // app.html is saved at install so the app can open with no internet
const NET_WAIT = 4000;                                  // on a slow or weak connection, show the saved app after 4 seconds

self.addEventListener('install', e => {
  // cache the basics, but never fail the install because one file is missing
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(CORE.map(u => c.add(new Request(u, { cache: 'reload' }))))));
  self.skipWaiting();                                   // do not wait for every tab to close
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== FONTS).map(k => caches.delete(k))))   // delete old versions
      .then(() => self.clients.claim())                 // take over the open pages straight away
  );
});

// every page is saved under its own address (without ?query), so visiting one page never replaces another
const pageKey = u => u.origin + (u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname);

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);

  // Google Fonts: saved copy first, so the text looks the same offline
  if (u.origin === 'https://fonts.googleapis.com' || u.origin === 'https://fonts.gstatic.com') {
    e.respondWith(caches.open(FONTS).then(c => c.match(r).then(m => m || fetch(r).then(res => {
      if (res && (res.ok || res.type === 'opaque')) c.put(r, res.clone());
      return res;
    }))));
    return;
  }

  if (u.origin !== self.location.origin) return;       // data feeds are never cached here
  const isPage = r.mode === 'navigate' || u.pathname === '/' || u.pathname.endsWith('/index.html') || u.pathname.endsWith('/');
  if (isPage) {
    // the app itself: network first so the newest version wins, the saved copy when offline or when the network is too slow
    const key = pageKey(u);
    const saved = () => caches.match(key).then(m => m || caches.match('index.html')).then(m => m || caches.match('./'));
    const net = fetch(r, { cache: 'no-store' }).then(res => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
      return res;
    });
    e.respondWith(new Promise(resolve => {
      let done = false;
      const finish = v => { if (!done && v) { done = true; resolve(v); } };
      const timer = setTimeout(() => saved().then(finish), NET_WAIT);
      net.then(res => { clearTimeout(timer); finish(res); })
        .catch(() => { clearTimeout(timer); saved().then(m => { if (m) finish(m); else if (!done) { done = true; resolve(Response.error()); } }); });
    }));
    return;
  }

  // icons and other small files: saved copy first, then the network
  e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => {
    if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(r, copy)); }
    return res;
  })));
});

// tapping a notification opens or focuses the app
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow('./');
  }));
});
