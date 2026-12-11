// عامل الخدمة: تشغيل دون اتصال + استقبال الإشعارات في الخلفية
const CACHE = 'sspT-__APP_VERSION__';
const CORE = ['./', 'index.html', 'app.js', 'tcrypto.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-180.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
    const u = new URL(e.request.url);
    if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/t/') || u.pathname.endsWith('config.json')) return;
    e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
self.addEventListener('push', e => {
    let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { }
    const n = d.notification || {};
    e.waitUntil(Promise.all([
        self.registration.showNotification(n.title || 'تبليغ جديد من الإدارة', { body: n.body || 'افتح التطبيق للاطلاع', icon: 'icon-192.png', badge: 'icon-192.png', lang: 'ar', dir: 'rtl', tag: 'ssp', renotify: true }),
        self.clients.matchAll({ type: 'window' }).then(cs => cs.forEach(c => c.postMessage({ type: 'sync' })))
    ]));
});
self.addEventListener('notificationclick', e => {
    e.notification.close();
    e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => { for (const c of cs) { if ('focus' in c) { c.postMessage({ type: 'sync' }); return c.focus(); } } return self.clients.openWindow('./'); }));
});
