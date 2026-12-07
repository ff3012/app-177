// WICHTIG - CACHE_NAME bei JEDER Änderung an /offline-kalender oder einer seiner Komponenten
// (KalenderWithLayers und alles darunter) hochzählen! Der activate-Handler unten räumt nur Caches
// auf, deren Schlüssel vom AKTUELLEN CACHE_NAME abweicht - ein bereits installiertes Gerät führt
// install nie erneut aus, nur weil sich der Inhalt von /offline-kalender in einem späteren Deploy
// geändert hat. Ohne diesen Versionsbump bleibt ein bereits installiertes Gerät auf unbestimmte
// Zeit beim alten, gecachten Stand - siehe auch "Build & Einbindung" im Design-Spec.
const CACHE_NAME = 'ff-purkersdorf-shell-v4';
const OFFLINE_URL = '/offline.html';
const OFFLINE_KALENDER_URL = '/offline-kalender';
const STATIC_PRECACHE_URLS = [OFFLINE_URL, '/icons/icon-192.png', '/icons/icon-512.png'];

// Next.js baut /offline-kalender mit inhaltsgehashten JS/CSS-Dateien (_next/static/...) - die
// exakten Dateinamen sind erst zur Build-Zeit bekannt, nicht vorher fest eintragbar. Statt eines
// zusätzlichen Build-Schritts (Workbox o.ä., bewusst nicht eingeführt - siehe root CLAUDE.md,
// "hand-written, no next-pwa/similar dependency") liest dieser Schritt die tatsächlich
// ausgelieferte HTML-Antwort und cached jede darin referenzierte /_next/-Datei mit. Fragil
// gegenüber Änderungen an Next.js' HTML-Struktur, aber für diesen Piloten bewusst akzeptiert -
// siehe docs/superpowers/specs/2026-08-28-android-offline-kalender-design.md.
async function precacheOfflineKalender(cache) {
  try {
    const response = await fetch(OFFLINE_KALENDER_URL);
    if (!response.ok) return;
    const html = await response.clone().text();
    await cache.put(OFFLINE_KALENDER_URL, response);
    const assetUrls = [...html.matchAll(/(?:src|href)="(\/_next\/[^"]+)"/g)].map((m) => m[1]);
    await Promise.all(
      assetUrls.map((url) =>
        fetch(url)
          .then(async (res) => {
            if (!res.ok) return;
            // next/font lädt die Barlow/IBM Plex Mono .woff2-Dateien nicht direkt aus dem HTML,
            // sondern über @font-face { src: url(...) } INNERHALB der gecachten CSS-Datei - ein
            // reiner HTML-Scrape (oben) findet sie deshalb nie. Für jede .css-Datei den Text
            // zusätzlich nach url(/_next/...)-Referenzen durchsuchen und diese Fonts mitcachen,
            // gleiches best-effort-Prinzip wie der Rest dieser Funktion.
            const cssClone = url.endsWith('.css') ? res.clone() : null;
            await cache.put(url, res);
            if (!cssClone) return;
            const css = await cssClone.text();
            const fontUrls = [...css.matchAll(/url\((\/_next\/[^)]+)\)/g)].map((m) =>
              m[1].replace(/^['"]|['"]$/g, '')
            );
            await Promise.all(
              fontUrls.map((fontUrl) =>
                fetch(fontUrl)
                  .then((fontRes) => fontRes.ok && cache.put(fontUrl, fontRes))
                  .catch(() => {})
              )
            );
          })
          .catch(() => {})
      )
    );
  } catch {
    // best-effort - siehe Kommentar oben. Ohne vollständigen Precache zeigt der Offline-Fallback
    // ggf. eine unvollständig gestylte Seite, aber keinen Absturz.
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_PRECACHE_URLS).then(() => precacheOfflineKalender(cache)))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

// Navigationen: network-first mit Offline-Fallback (bevorzugt /offline-kalender, sonst die alte
// bare offline.html). /_next/-Assets: ebenfalls network-first, aber bei Fehlschlag aus dem Cache
// bedient, falls sie beim Precache-Schritt oben mitgesichert wurden - das deckt genau die JS/CSS-
// Dateien ab, die /offline-kalender zum Rendern braucht. Alles andere (API-Calls, Server Actions,
// POST, Bilder, sonstige Assets) bleibt unangetastet, damit keine veralteten Daten/Formulare
// zwischengespeichert werden.
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const requestPath = new URL(event.request.url).pathname;
  const isNavigation = event.request.mode === 'navigate';
  const isNextStaticAsset = requestPath.startsWith('/_next/');
  if (!isNavigation && !isNextStaticAsset) return;

  event.respondWith(
    fetch(event.request).catch(async () => {
      if (isNavigation) {
        const kalender = await caches.match(OFFLINE_KALENDER_URL);
        if (kalender) {
          // Den gespeicherten Offline-Kalender NUR unter seiner eigenen Adresse ausliefern. Früher wurde sein HTML
          // unter der Adresse jeder beliebigen Seite (z. B. /meine-feuerwehr) ausgeliefert, sobald eine Anfrage kurz
          // scheiterte (etwa direkt nach dem Aufwachen der App ohne Netz). Next.js hydratisiert dann Inhalt einer
          // anderen Route als die der Adresse und wirft "Application error: a client-side exception has occurred"
          // (weißer Bildschirm, erst nach einem Neustart der App wieder gut). Deshalb für alle anderen Adressen
          // umleiten, sodass Adresse und Inhalt übereinstimmen.
          if (requestPath === OFFLINE_KALENDER_URL) return kalender;
          return Response.redirect(new URL(OFFLINE_KALENDER_URL, self.location.origin).href, 302);
        }
        const fallback = await caches.match(OFFLINE_URL);
        return fallback || Response.error();
      }
      const cached = await caches.match(event.request);
      return cached || Response.error();
    })
  );
});

// News-Modul: eingehende Web-Push-Nachricht als Benachrichtigung anzeigen. data.url (falls vorhanden)
// wird an showNotification durchgereicht, damit notificationclick unten weiß, wohin ein Tap führen soll.
self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = { title: 'BFKDO St. Pölten', body: '' };
  try {
    payload = event.data.json();
  } catch {
    payload.body = event.data.text();
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: payload.data,
    })
  );
});

// Klick auf die Benachrichtigung: öffnet/fokussiert data.url (die konkrete News-Meldung), fällt auf
// /kalender zurück, falls keine data.url mitgeschickt wurde (z. B. der ältere, News-unabhängige
// Kalender-Sofortversand). Ein bereits offenes Fenster wird fokussiert UND zur Ziel-URL navigiert -
// focus() allein würde die zuvor geöffnete Seite unverändert lassen. navigate() kann ablehnen (z. B. bei
// einem Fenster, das dieser Service Worker nicht kontrolliert) - in dem Fall auf openWindow() zurückfallen
// statt den Nutzer stillschweigend auf der alten Seite sitzen zu lassen (genau der Bug, den dieses
// Feature eigentlich beheben soll).
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/kalender';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      const existing = clientList.find((c) => c.url.includes(self.location.origin));
      if (existing) {
        return existing
          .focus()
          .then(() => existing.navigate(url))
          .catch(() => self.clients.openWindow(url));
      }
      return self.clients.openWindow(url);
    })
  );
});
