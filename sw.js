// MonBudget CI — Service Worker
// ⚠️ Changer le numéro de version à CHAQUE mise à jour de l'app
const V = 'mbc-v7';
const META = 'mbc-meta';          // réglages des rappels (jamais supprimé)
const SHELL = ['./', './index.html'];

// ── Rappels : 13h et 20h (heure locale de l'appareil) ──
const SLOTS = [
  { k: '13', h: 13, title: '💸 MonBudget CI', body: "Avez-vous noté vos dépenses de ce matin ? Ça prend 10 secondes." },
  { k: '20', h: 20, title: '📝 MonBudget CI', body: "Faites le point sur votre journée : enregistrez vos dépenses avant de dormir." }
];
const WINDOW_H = 3; // un rappel en retard reste valable 3 h

const metaUrl = k => new URL(k, self.registration.scope).href;
async function metaGet(k) {
  try { const c = await caches.open(META); const r = await c.match(metaUrl(k)); return r ? await r.json() : null; }
  catch (e) { return null; }
}
async function metaSet(k, v) {
  try { const c = await caches.open(META); await c.put(metaUrl(k), new Response(JSON.stringify(v))); }
  catch (e) {}
}
function dayKey(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

async function checkReminders() {
  const cfg = await metaGet('cfg');
  if (!cfg || !cfg.on) return;
  try { if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') return; } catch (e) {}
  const now = new Date(), h = now.getHours(), today = dayKey(now);
  const sent = (await metaGet('sent')) || {};
  for (const s of SLOTS) {
    if (h >= s.h && h < s.h + WINDOW_H && sent[s.k] !== today) {
      sent[s.k] = today;                 // marqué avant l'envoi : jamais deux fois le même jour
      await metaSet('sent', sent);
      await self.registration.showNotification(s.title, { body: s.body, tag: 'mbc-' + s.k });
    }
  }
}

// ── Installation / activation ──
self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== V && k !== META).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// ── Mode hors ligne : cache d'abord, réseau ensuite ──
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request).then(cached => {
      if (cached) return cached;
      return fetch(e.request)
        .then(res => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(V).then(c => c.put(e.request, clone));
          }
          return res;
        })
        .catch(() => caches.match('./index.html'));
    })
  );
});

// ── Déclencheurs des rappels ──
self.addEventListener('periodicsync', e => {          // app fermée (Chrome Android, app installée)
  if (e.tag === 'mbc-reminder') e.waitUntil(checkReminders());
});
self.addEventListener('message', e => {               // app ouverte / en arrière-plan
  if (e.data && e.data.type === 'CHECK') e.waitUntil(checkReminders());
});

// ── Toucher une notification ouvre l'onglet Dépenses ──
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const c of list) {
        if ('focus' in c) { c.postMessage({ type: 'GO_DEP' }); return c.focus(); }
      }
      return self.clients.openWindow(self.registration.scope + '#depenses');
    })
  );
});
