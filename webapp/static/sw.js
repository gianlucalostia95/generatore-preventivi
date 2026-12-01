/* Service worker dell'app installabile (PWA).
   - Le pagine e i dati arrivano SEMPRE dal server (rete prima di tutto):
     preventivi, clienti e storico non vengono mai mostrati da una copia
     vecchia salvata sul telefono.
   - Solo i file statici (CSS, JS, icone) vengono tenuti in cache, per
     aprire l'app piu' in fretta.
   - Se il server non e' raggiungibile, al posto di una pagina di errore
     del browser viene mostrata la pagina "offline.html". */
const VERSIONE_CACHE = "preventivi-v1";
const PAGINA_OFFLINE = "/static/offline.html";
const FILE_DA_PRECARICARE = [
  PAGINA_OFFLINE,
  "/static/css/style.css",
  "/static/favicon.svg",
  "/static/icone/icona-192.png",
];

self.addEventListener("install", (evento) => {
  evento.waitUntil(
    caches.open(VERSIONE_CACHE).then((cache) => cache.addAll(FILE_DA_PRECARICARE))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches.keys().then((chiavi) =>
      Promise.all(chiavi.filter((c) => c !== VERSIONE_CACHE).map((c) => caches.delete(c)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (evento) => {
  const richiesta = evento.request;
  if (richiesta.method !== "GET") return;
  const url = new URL(richiesta.url);
  if (url.origin !== self.location.origin) return;

  // Navigazione tra le pagine: sempre dal server, pagina offline se non risponde.
  if (richiesta.mode === "navigate") {
    evento.respondWith(fetch(richiesta).catch(() => caches.match(PAGINA_OFFLINE)));
    return;
  }

  // File statici: rete prima (cosi' gli aggiornamenti arrivano subito),
  // copia in cache come riserva.
  if (url.pathname.startsWith("/static/")) {
    evento.respondWith(
      fetch(richiesta)
        .then((risposta) => {
          const copia = risposta.clone();
          caches.open(VERSIONE_CACHE).then((cache) => cache.put(richiesta, copia));
          return risposta;
        })
        .catch(() => caches.match(richiesta))
    );
  }
  // Tutto il resto (API, PDF, esportazioni) passa direttamente al server.
});
