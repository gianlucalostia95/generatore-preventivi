/**
 * Avvio dell'app: navigazione tra le pagine, gestione globale degli
 * errori, archiviazione persistente e aggiornamenti offline.
 */
import * as db from "./db.js";
import { h, svuota, notifica, impostaGestoreErrori, segnalaErrore, conferma } from "./ui.js";
import { appNativa } from "./file.js";
import { proteggiUscita, ciSonoModifiche } from "./navigazione.js";
import { VERSIONE } from "./versione.js";
import { vistaHome } from "./viste/home.js";
import { vistaPreventivo } from "./viste/preventivo.js";
import { vistaDocumento } from "./viste/documento.js";
import { vistaStorico } from "./viste/storico.js";
import { vistaClienti } from "./viste/clienti.js";
import { vistaImpostazioni } from "./viste/impostazioni.js";
import { vistaInfo } from "./viste/info.js";

const ROTTE = [
  [/^\/?$/, () => vistaHome()],
  [/^\/nuovo$/, (_, q) => vistaPreventivo({ clienteId: q.get("cliente") })],
  [/^\/modifica\/(\d+)$/, (m) => vistaPreventivo({ id: Number(m[1]) })],
  [/^\/duplica\/(\d+)$/, (m) => vistaPreventivo({ duplicaDa: Number(m[1]) })],
  [/^\/documento\/(\d+)$/, (m) => vistaDocumento(Number(m[1]))],
  [/^\/storico$/, (_, q) => vistaStorico({ stato: q.get("stato") })],
  [/^\/clienti$/, () => vistaClienti()],
  [/^\/impostazioni$/, () => vistaImpostazioni()],
  [/^\/info\/(privacy|termini|guida)$/, (m) => vistaInfo(m[1])],
];

// ---------------------------------------------------------------------------
// Errori: mostrati all'utente in modo comprensibile e registrati in locale
// ---------------------------------------------------------------------------
function messaggioErrore(e) {
  if (e instanceof db.ErroreValidazione) return Object.values(e.errori)[0] || "Controlla i dati inseriti.";
  if (e instanceof db.ErroreOperazione) return e.message;
  if (e?.name === "QuotaExceededError") return "Spazio di archiviazione esaurito sul dispositivo: libera spazio e riprova.";
  if (e?.name === "AbortError") return null;
  return "Si e' verificato un errore imprevisto. Riprova; se si ripete, trovi i dettagli in Impostazioni › Diagnostica.";
}

impostaGestoreErrori((e) => {
  const messaggio = messaggioErrore(e);
  if (messaggio) notifica(messaggio, "errore");
  if (!(e instanceof db.ErroreValidazione) && !(e instanceof db.ErroreOperazione) && e?.name !== "AbortError") {
    console.error(e);
    db.registraErrore(e?.message || String(e), e?.stack || "");
  }
});
window.addEventListener("error", (ev) => segnalaErrore(ev.error || new Error(ev.message)));
window.addEventListener("unhandledrejection", (ev) => segnalaErrore(ev.reason));

// ---------------------------------------------------------------------------
// Navigazione (hash router)
// ---------------------------------------------------------------------------
let hashCorrente = location.hash;
let numeroNavigazione = 0;

window.addEventListener("beforeunload", (ev) => {
  if (ciSonoModifiche()) {
    ev.preventDefault();
    ev.returnValue = "";
  }
});

async function naviga() {
  if (ciSonoModifiche() && location.hash !== hashCorrente) {
    const destinazione = location.hash;
    history.replaceState(null, "", hashCorrente || "#/");
    const esci = await conferma("Modifiche non salvate", "Hai modifiche non salvate. Vuoi uscire senza salvarle?", { conferma: "Esci senza salvare", pericolo: true });
    if (!esci) return;
    proteggiUscita(null);
    history.replaceState(null, "", destinazione);
  }
  proteggiUscita(null);
  hashCorrente = location.hash;
  const numero = ++numeroNavigazione;

  const [percorso, query = ""] = location.hash.replace(/^#/, "").split("?");
  const parametri = new URLSearchParams(query);
  const principale = document.getElementById("contenuto");
  aggiornaMenu(percorso);
  for (const [schema, crea] of ROTTE) {
    const m = percorso.match(schema);
    if (!m) continue;
    try {
      const vista = await crea(m, parametri);
      if (numero !== numeroNavigazione) return; // nel frattempo l'utente e' andato altrove
      svuota(principale, vista);
    } catch (e) {
      segnalaErrore(e);
      svuota(principale, h("div", { class: "vuoto" }, h("p", {}, "Impossibile aprire la pagina."), h("a", { href: "#/", class: "bottone bottone-secondario" }, "Torna alla home")));
    }
    window.scrollTo(0, 0);
    principale.querySelector("h1")?.focus({ preventScroll: true });
    return;
  }
  svuota(principale, h("div", { class: "vuoto" }, h("p", {}, "Pagina non trovata."), h("a", { href: "#/", class: "bottone bottone-secondario" }, "Torna alla home")));
}

function aggiornaMenu(percorso) {
  const sezione = percorso.split("/")[1] || "";
  const corrispondenze = { "": "home", nuovo: "nuovo", modifica: "nuovo", duplica: "nuovo", documento: "storico", storico: "storico", clienti: "clienti", impostazioni: "impostazioni", info: "impostazioni" };
  for (const link of document.querySelectorAll("[data-menu]")) {
    const attivo = link.dataset.menu === corrispondenze[sezione];
    link.classList.toggle("attiva", attivo);
    if (attivo) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}

// ---------------------------------------------------------------------------
// Avvio
// ---------------------------------------------------------------------------
async function avvia() {
  document.documentElement.classList.toggle("app-nativa", appNativa());
  document.getElementById("versione-app").textContent = VERSIONE;
  try {
    await db.apri();
  } catch (e) {
    console.error(e);
    svuota(document.getElementById("contenuto"),
      h("div", { class: "avviso avviso-errore" },
        h("h1", {}, "Archivio non disponibile"),
        h("p", {}, "Il browser non permette di salvare dati su questo dispositivo (ad esempio in navigazione privata, o se lo spazio e' esaurito). Apri l'app in una finestra normale e riprova.")));
    return;
  }
  // Chiede al browser di non cancellare i dati quando lo spazio scarseggia.
  if (!appNativa()) navigator.storage?.persist?.().catch(() => {});

  window.addEventListener("hashchange", naviga);
  await naviga();
  registraServiceWorker();
}

function registraServiceWorker() {
  if (appNativa() || !("serviceWorker" in navigator) || location.protocol === "file:") return;
  navigator.serviceWorker.register("sw.js").then((registrazione) => {
    registrazione.addEventListener("updatefound", () => {
      const nuovo = registrazione.installing;
      nuovo?.addEventListener("statechange", () => {
        if (nuovo.state === "installed" && navigator.serviceWorker.controller) mostraAggiornamento(nuovo);
      });
    });
  }).catch((e) => db.registraErrore("Registrazione service worker non riuscita", e?.stack || String(e)));
  // Ricarica solo quando una nuova versione sostituisce quella in uso (non
  // alla prima installazione, che non cambia nulla per l'utente).
  const avevaVersione = Boolean(navigator.serviceWorker.controller);
  let ricaricato = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!avevaVersione || ricaricato || ciSonoModifiche()) return;
    ricaricato = true;
    location.reload();
  });
}

function mostraAggiornamento(worker) {
  const barra = h("div", { class: "barra-aggiornamento", role: "status" },
    h("span", {}, "E' disponibile una nuova versione dell'app."),
    h("button", { type: "button", class: "bottone bottone-primario bottone-piccolo", onclick: () => worker.postMessage("attiva") }, "Aggiorna ora"));
  document.body.append(barra);
}

avvia();
