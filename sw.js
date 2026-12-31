// Service worker: aplikace běží i bez internetu.
// Při instalaci uloží všechny soubory aplikace do cache „trener-<verze>“ (verzi a seznam doplní
// `trener.py mobil-build`). Data sportovce jsou v IndexedDB – na ta se tady nesahá.
const CACHE = "trener-3ed1263c9541";
const SOUBORY = ["./", "dashboard.css", "dashboard.js", "dnes.js", "hlava.js", "icon-180.png", "icon-192.png", "icon-512.png", "index.html", "logika/bolest.js", "logika/doporuceni.js", "logika/sila.js", "logika/sp.js", "logika/zaklad.js", "manifest.webmanifest", "mobil.css", "pc-beh.js", "plan.js", "pohledy.js", "pravidla.js", "start.js", "sync.js", "trenink.js", "uloziste.js", "zavody.js"];

self.addEventListener("install", (e) => {
  // cache: "reload" – jinak by se do nové verze mohly dostat staré soubory z HTTP cache (hosting posílá max-age).
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SOUBORY.map((u) => new Request(u, { cache: "reload" })))));
});

// Nová verze převezme řízení až po zavření aplikace, nebo když sportovec klepne na „Načíst novou verzi“.
self.addEventListener("message", (e) => {
  if (e.data === "aktivuj") self.skipWaiting();
});

// Po aktivaci smazat staré cache této aplikace (jen soubory aplikace, ne data).
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((klice) => Promise.all(
    klice.filter((k) => k.startsWith("trener-") && k !== CACHE).map((k) => caches.delete(k)))));
});

// Nejdřív cache, teprve pak síť.
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
