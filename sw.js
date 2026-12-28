/**
 * Service Worker — macht die App offline lauffähig.
 *
 * Ohne diese Datei wäre die App auf eine Internetverbindung angewiesen; mit ihr
 * liegt der gesamte Programmcode auf dem Handy. Genau das ist der Unterschied
 * zwischen einem Lesezeichen und einer installierten App.
 *
 * Auswahl, Häkchen und Clips liegen ohnehin lokal in IndexedDB und werden hier
 * nicht angefasst.
 *
 * WICHTIG: Bei jeder Änderung an den Dateien unten die VERSION hochzählen.
 * Sonst behalten bereits installierte Geräte den alten Stand.
 */

const VERSION = "v25";
const CACHE = `fitness-${VERSION}`;

// Alles, was die App zum Starten braucht. Relative Pfade, damit es auch in einem
// Unterordner funktioniert — GitHub Pages liefert unter /benutzername/projekt/ aus.
const SCHALE = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./src/start.js",
  "./src/app.js",
  "./src/plan.js",
  "./src/heimnetz.js",
  "./src/speicher.js",
  "./src/clip-ordner.js",
  "./src/dienst.js",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskierbar-512.png",
];

self.addEventListener("install", ev => {
  ev.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Nur vollständige Fassungen aktivieren. Bei einem Abbruch bleibt die
    // bisherige Version samt Offline-Dateien für den nächsten Start erhalten.
    await cache.addAll(SCHALE.map(pfad => new Request(pfad, { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", ev => {
  ev.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("fitness-") && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", ev => {
  const anfrage = ev.request;
  if (anfrage.method !== "GET") return;

  const adresse = new URL(anfrage.url);

  if (!adresse.href.startsWith(self.registration.scope)) return;
  // HTML und Module immer zusammen aus der aktiven Fassung ausliefern.
  // Der Browser prüft sw.js unabhängig davon auf Veröffentlichungen.
  ev.respondWith(caches.match(anfrage, { cacheName: CACHE, ignoreSearch: true })
    .then(treffer => treffer ?? fetch(anfrage)));
});
