/*
 * Service worker: rende l'app utilizzabile offline.
 * VERSIONE e FILE vengono inseriti da scripts/build.mjs a ogni build, cosi'
 * ogni nuova versione sostituisce in blocco la precedente.
 */
const VERSIONE = "__VERSIONE__";
const FILE = __FILE__;
const CACHE = `preventivi-${VERSIONE}`;

self.addEventListener("install", (evento) => {
  evento.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILE)));
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((nomi) => Promise.all(nomi.filter((n) => n.startsWith("preventivi-") && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

// L'utente sceglie quando passare alla nuova versione ("Aggiorna ora").
self.addEventListener("message", (evento) => {
  if (evento.data === "attiva") self.skipWaiting();
});

self.addEventListener("fetch", (evento) => {
  const richiesta = evento.request;
  if (richiesta.method !== "GET" || new URL(richiesta.url).origin !== self.location.origin) return;
  if (richiesta.mode === "navigate") {
    // Pagina: sempre la versione in cache (l'app e' una sola pagina).
    evento.respondWith(caches.match("index.html", { ignoreSearch: true }).then((r) => r || fetch(richiesta)));
    return;
  }
  evento.respondWith(caches.match(richiesta, { ignoreSearch: true }).then((r) => r || fetch(richiesta)));
});
