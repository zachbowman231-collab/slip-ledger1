// Slip Ledger: keeps a copy of the app on your phone, so it opens with weak or no signal.
// The newest version always wins when there is a connection.
const KEEP = 'slip-app-1';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(KEEP).then(c => c.addAll(['/', '/supabase-2.45.4.js', '/fonts/archivo.woff2', '/fonts/marker.woff2'])).catch(() => {})); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k.startsWith('slip-app-') && k !== KEEP).map(k => caches.delete(k)))).then(() => self.clients.claim())));

// Ask the network, but fall back to the kept copy if it fails or takes too long
async function fresh(e, key, wait, good) {
  const kept = caches.open(KEEP), net = fetch(e.request).then(async r => { if (good(r)) { const copy = r.clone(); e.waitUntil(kept.then(c => c.put(key, copy)).catch(() => {})); } return r; });
  e.waitUntil(net.catch(() => {}));
  const late = new Promise(done => setTimeout(done, wait)).then(async () => (await (await kept).match(key)) || net);
  try { const r = await Promise.race([net, late]); if (r.status < 500) return r; return (await (await kept).match(key)) || r; }
  catch (err) { const old = await (await kept).match(key); if (old) return old; throw err; }
}
const type = (r, t) => r.ok && (r.headers.get('content-type') || '').includes(t);
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (e.request.mode === 'navigate') { if (u.pathname === '/' || u.pathname === '/index.html') e.respondWith(fresh(e, '/', 1500, r => type(r, 'text/html') && !r.redirected)); return; }
  if (/^\/[a-z]+\.json$/.test(u.pathname)) return e.respondWith(fresh(e, u.pathname, 12000, r => type(r, 'json')));
  if (u.pathname === '/drill3d.js' || u.pathname === '/games.js') return e.respondWith(fresh(e, u.pathname, 12000, r => type(r, 'javascript')));
  if (u.pathname === '/supabase-2.45.4.js' || u.pathname.startsWith('/fonts/')) e.respondWith(caches.match(u.pathname).then(r => r || fetch(e.request)));
});

// Phone alerts
self.addEventListener('push', e => {
  let n = {}; try { n = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(n.t || 'Slip Ledger', { body: n.b || '', tag: n.g || 'slip', icon: '/icon-192.png', badge: '/icon-192.png', data: { to: /^x\d/.test(n.g) ? 'Promos' : /^k2/.test(n.g) ? 'Crowns' : /^f/.test(n.g) ? 'Feed' : /^w2/.test(n.g) ? 'Versus' : /^v/.test(n.g) ? 'Saved' : /^y/.test(n.g) ? 'Home' : /^q/.test(n.g) ? 'Research' : 'Bets' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const to = e.notification.data?.to || 'Bets';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async l => { const w = l[0]; if (w) { w.postMessage({ go: to }); return w.focus(); } return self.clients.openWindow('/?go=' + to); }));
});
