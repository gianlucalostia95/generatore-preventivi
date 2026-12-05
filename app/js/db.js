/**
 * Archivio locale (IndexedDB) del Generatore di Preventivi.
 *
 * Tutti i dati restano sul dispositivo: niente server, niente account. Le
 * operazioni che toccano piu' record (es. emissione di una fattura, che
 * aggiorna il documento E il contatore) avvengono in UNA sola transazione,
 * cosi' sono atomiche: o vanno a buon fine del tutto o non cambiano nulla.
 * IndexedDB serializza le transazioni in scrittura sugli stessi archivi,
 * quindi due richieste contemporanee (doppio click, due schede aperte) non
 * possono assegnare due numeri di fattura allo stesso documento.
 */
import {
  PROFILO_VUOTO,
  cambiaStato as transizione,
  eEliminabile,
  eModificabile,
  formattaNumeroFattura,
  normalizzaPreventivo,
  normalizzaProfilo,
  oggiISO,
  validaCliente,
  validaPreventivo,
  validaProfilo,
} from "./modello.js";

export const NOME_DB = "generatore-preventivi";
const VERSIONE_DB = 1;
export const FORMATO_BACKUP = "generatore-preventivi-backup";
export const VERSIONE_BACKUP = 1;
const MAX_ERRORI_REGISTRATI = 200;

export class ErroreValidazione extends Error {
  constructor(errori, messaggio = "Alcuni dati non sono validi.") {
    super(messaggio);
    this.name = "ErroreValidazione";
    this.errori = errori;
  }
}

export class ErroreOperazione extends Error {
  constructor(messaggio) {
    super(messaggio);
    this.name = "ErroreOperazione";
  }
}

let connessione = null;

function richiesta(req) {
  return new Promise((risolvi, rifiuta) => {
    req.onsuccess = () => risolvi(req.result);
    req.onerror = () => rifiuta(req.error);
  });
}

export function apri(fabbrica = globalThis.indexedDB) {
  if (connessione) return Promise.resolve(connessione);
  if (!fabbrica) return Promise.reject(new ErroreOperazione("Questo browser non supporta l'archiviazione locale (IndexedDB)."));
  return new Promise((risolvi, rifiuta) => {
    const req = fabbrica.open(NOME_DB, VERSIONE_DB);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore("impostazioni");
      const clienti = db.createObjectStore("clienti", { keyPath: "id", autoIncrement: true });
      clienti.createIndex("nome", "nomeChiave");
      const preventivi = db.createObjectStore("preventivi", { keyPath: "id", autoIncrement: true });
      preventivi.createIndex("numero", "numeroChiave", { unique: true });
      db.createObjectStore("contatori", { keyPath: "anno" });
      db.createObjectStore("diagnostica", { keyPath: "id", autoIncrement: true });
    };
    req.onsuccess = () => {
      connessione = req.result;
      connessione.onversionchange = () => {
        connessione.close();
        connessione = null;
      };
      risolvi(connessione);
    };
    req.onerror = () => rifiuta(req.error);
    req.onblocked = () => rifiuta(new ErroreOperazione("L'archivio e' bloccato da un'altra scheda aperta: chiudila e riprova."));
  });
}

/** Chiude la connessione (usato dai test). */
export function chiudi() {
  if (connessione) connessione.close();
  connessione = null;
}

/**
 * Esegue `lavoro(archivi)` in una transazione sugli archivi indicati e
 * restituisce il suo risultato quando la transazione e' confermata.
 */
async function transazione(nomi, modo, lavoro) {
  const db = await apri();
  return new Promise((risolvi, rifiuta) => {
    const tx = db.transaction(nomi, modo);
    const archivi = Object.fromEntries(nomi.map((n) => [n, tx.objectStore(n)]));
    let risultato;
    let erroreLavoro = null;
    tx.oncomplete = () => risolvi(risultato);
    tx.onerror = () => rifiuta(erroreLavoro || tx.error);
    tx.onabort = () => rifiuta(erroreLavoro || tx.error || new ErroreOperazione("Operazione annullata."));
    Promise.resolve()
      .then(() => lavoro(archivi, tx))
      .then((r) => {
        risultato = r;
      })
      .catch((e) => {
        erroreLavoro = e;
        try {
          tx.abort();
        } catch {
          /* transazione gia' chiusa */
        }
      });
  });
}

const chiaveTesto = (s) => String(s ?? "").trim().toLowerCase();

// ---------------------------------------------------------------------------
// Profilo del mittente e impostazioni
// ---------------------------------------------------------------------------
export async function leggiProfilo() {
  const p = await transazione(["impostazioni"], "readonly", (a) => richiesta(a.impostazioni.get("profilo")));
  return { ...PROFILO_VUOTO, ...(p || {}) };
}

export async function salvaProfilo(profilo) {
  const p = normalizzaProfilo(profilo);
  const errori = validaProfilo(p);
  if (Object.keys(errori).length) throw new ErroreValidazione(errori);
  await transazione(["impostazioni"], "readwrite", (a) => richiesta(a.impostazioni.put(p, "profilo")));
  return p;
}

export async function leggiImpostazione(chiave, predefinito = null) {
  const v = await transazione(["impostazioni"], "readonly", (a) => richiesta(a.impostazioni.get(chiave)));
  return v === undefined ? predefinito : v;
}

export async function salvaImpostazione(chiave, valore) {
  await transazione(["impostazioni"], "readwrite", (a) => richiesta(a.impostazioni.put(valore, chiave)));
}

// ---------------------------------------------------------------------------
// Clienti
// ---------------------------------------------------------------------------
function normalizzaCliente(c) {
  const t = (v) => String(v ?? "").trim();
  return {
    ...(c.id ? { id: c.id } : {}),
    nome: t(c.nome),
    nomeChiave: chiaveTesto(c.nome),
    indirizzo: t(c.indirizzo),
    piva: t(c.piva).replace(/\s/g, "").toUpperCase(),
    email: t(c.email),
    sostitutoImposta: Boolean(c.sostitutoImposta),
  };
}

export async function elencoClienti(ricerca = "") {
  const tutti = await transazione(["clienti"], "readonly", (a) => richiesta(a.clienti.index("nome").getAll()));
  const r = chiaveTesto(ricerca);
  return r ? tutti.filter((c) => c.nomeChiave.includes(r) || chiaveTesto(c.piva).includes(r)) : tutti;
}

export async function ottieniCliente(id) {
  return transazione(["clienti"], "readonly", (a) => richiesta(a.clienti.get(Number(id))));
}

export async function salvaCliente(cliente) {
  const c = normalizzaCliente(cliente);
  const errori = validaCliente(c);
  if (Object.keys(errori).length) throw new ErroreValidazione(errori);
  const id = await transazione(["clienti"], "readwrite", (a) => richiesta(a.clienti.put(c)));
  return { ...c, id };
}

/** Elimina un cliente: i documenti gia' emessi conservano la propria copia dei dati. */
export async function eliminaCliente(id) {
  await transazione(["clienti"], "readwrite", (a) => richiesta(a.clienti.delete(Number(id))));
}

// ---------------------------------------------------------------------------
// Preventivi e fatture
// ---------------------------------------------------------------------------
export async function elencoPreventivi() {
  const tutti = await transazione(["preventivi"], "readonly", (a) => richiesta(a.preventivi.getAll()));
  return tutti.sort((x, y) => (y.data || "").localeCompare(x.data || "") || (y.numero || "").localeCompare(x.numero || "", "it", { numeric: true }));
}

export async function ottieniPreventivo(id) {
  return transazione(["preventivi"], "readonly", (a) => richiesta(a.preventivi.get(Number(id))));
}

export async function numeriPreventivo() {
  return (await elencoPreventivi()).map((p) => p.numero);
}

/**
 * Crea (senza id) o aggiorna (con id) un preventivo, dopo averlo
 * normalizzato e validato. Rifiuta l'aggiornamento di un documento gia'
 * fatturato. Restituisce il documento salvato.
 */
export async function salvaPreventivo(documento) {
  const doc = normalizzaPreventivo(documento);
  return transazione(["preventivi"], "readwrite", async (a) => {
    const tutti = await richiesta(a.preventivi.getAll());
    const altri = tutti.filter((p) => p.id !== documento.id).map((p) => p.numero);
    const errori = validaPreventivo(doc, { numeriEsistenti: altri });
    if (Object.keys(errori).length) throw new ErroreValidazione(errori);

    const adesso = new Date().toISOString();
    let daSalvare;
    if (documento.id) {
      const esistente = tutti.find((p) => p.id === Number(documento.id));
      if (!esistente) throw new ErroreOperazione("Il preventivo da modificare non esiste piu'.");
      if (!eModificabile(esistente)) {
        throw new ErroreOperazione("Questo preventivo e' gia' stato fatturato: non si puo' modificare. Annulla prima la fattura oppure duplicalo.");
      }
      daSalvare = {
        ...esistente,
        ...doc,
        id: esistente.id,
        stato: esistente.stato,
        dataAccettazione: esistente.dataAccettazione,
        fattura: null,
        fattureAnnullate: esistente.fattureAnnullate || [],
        creatoIl: esistente.creatoIl,
        aggiornatoIl: adesso,
      };
    } else {
      daSalvare = {
        ...doc,
        stato: "emesso",
        dataAccettazione: null,
        dataPagamento: null,
        fattura: null,
        fattureAnnullate: [],
        creatoIl: adesso,
        aggiornatoIl: adesso,
      };
      delete daSalvare.id;
    }
    daSalvare.numeroChiave = chiaveTesto(daSalvare.numero);
    const id = await richiesta(a.preventivi.put(daSalvare));
    return { ...daSalvare, id };
  });
}

export async function eliminaPreventivo(id) {
  await transazione(["preventivi"], "readwrite", async (a) => {
    const doc = await richiesta(a.preventivi.get(Number(id)));
    if (!doc) return;
    if (!eEliminabile(doc)) {
      throw new ErroreOperazione("Un preventivo che ha (o ha avuto) una fattura non si puo' eliminare, per non creare buchi nella numerazione.");
    }
    await richiesta(a.preventivi.delete(Number(id)));
  });
}

export async function cambiaStato(id, azione) {
  return transazione(["preventivi"], "readwrite", async (a) => {
    const doc = await richiesta(a.preventivi.get(Number(id)));
    if (!doc) throw new ErroreOperazione("Preventivo non trovato.");
    const aggiornato = { ...transizione(doc, azione), aggiornatoIl: new Date().toISOString() };
    await richiesta(a.preventivi.put(aggiornato));
    return aggiornato;
  });
}

/**
 * Emette la fattura di un preventivo in modo atomico. Se il preventivo e'
 * gia' fatturato restituisce la fattura esistente senza consumare numeri.
 * `sconto`: {tipo: "percentuale"|"importo", valore} (importo in centesimi).
 */
export async function emettiFattura(id, sconto = null, oggi = oggiISO()) {
  return transazione(["preventivi", "contatori"], "readwrite", async (a) => {
    const doc = await richiesta(a.preventivi.get(Number(id)));
    if (!doc) throw new ErroreOperazione("Preventivo non trovato.");
    if (doc.fattura) return doc;

    const anno = Number(oggi.slice(0, 4));
    const contatore = (await richiesta(a.contatori.get(anno))) || { anno, ultimo: 0 };
    contatore.ultimo += 1;
    await richiesta(a.contatori.put(contatore));

    const scontoValido = sconto && sconto.tipo && Number(sconto.valore) > 0 ? { tipo: sconto.tipo, valore: Number(sconto.valore) } : null;
    const aggiornato = {
      ...doc,
      stato: "fatturato",
      dataAccettazione: doc.dataAccettazione || oggi,
      dataPagamento: null,
      fattura: { numero: formattaNumeroFattura(anno, contatore.ultimo), data: oggi, sconto: scontoValido },
      aggiornatoIl: new Date().toISOString(),
    };
    await richiesta(a.preventivi.put(aggiornato));
    return aggiornato;
  });
}

/**
 * Annulla la fattura: il numero resta registrato tra le fatture annullate
 * (non viene mai riutilizzato) e il preventivo torna "accettato". Non e'
 * permesso su una fattura gia' pagata.
 */
export async function annullaFattura(id, oggi = oggiISO()) {
  return transazione(["preventivi"], "readwrite", async (a) => {
    const doc = await richiesta(a.preventivi.get(Number(id)));
    if (!doc || !doc.fattura) throw new ErroreOperazione("Il preventivo non ha una fattura da annullare.");
    if (doc.stato === "pagato") throw new ErroreOperazione("La fattura risulta pagata: segnala prima come non pagata.");
    const aggiornato = {
      ...doc,
      stato: "accettato",
      dataPagamento: null,
      fattureAnnullate: [...(doc.fattureAnnullate || []), { ...doc.fattura, annullataIl: oggi }],
      fattura: null,
      aggiornatoIl: new Date().toISOString(),
    };
    await richiesta(a.preventivi.put(aggiornato));
    return aggiornato;
  });
}

// ---------------------------------------------------------------------------
// Backup completo (esportazione / importazione)
// ---------------------------------------------------------------------------
export async function esportaBackup() {
  const dati = await transazione(["impostazioni", "clienti", "preventivi", "contatori"], "readonly", async (a) => ({
    profilo: (await richiesta(a.impostazioni.get("profilo"))) || null,
    clienti: await richiesta(a.clienti.getAll()),
    preventivi: await richiesta(a.preventivi.getAll()),
    contatori: await richiesta(a.contatori.getAll()),
  }));
  return { formato: FORMATO_BACKUP, versione: VERSIONE_BACKUP, esportatoIl: new Date().toISOString(), dati };
}

/** Controlla la struttura di un backup; restituisce un messaggio d'errore o null. */
export function erroreBackup(backup) {
  if (!backup || typeof backup !== "object") return "Il file non contiene un backup valido.";
  if (backup.formato !== FORMATO_BACKUP) return "Il file non e' un backup del Generatore di Preventivi.";
  if (backup.versione > VERSIONE_BACKUP) return "Il backup e' stato creato da una versione piu' recente dell'app: aggiorna l'app.";
  const d = backup.dati;
  if (!d || !Array.isArray(d.clienti) || !Array.isArray(d.preventivi) || !Array.isArray(d.contatori)) return "Il backup e' incompleto o danneggiato.";
  for (const p of d.preventivi) {
    if (!p || typeof p.numero !== "string" || !Array.isArray(p.voci) || !p.mittente || !p.cliente) {
      return "Il backup contiene preventivi danneggiati.";
    }
  }
  const numeri = d.preventivi.map((p) => chiaveTesto(p.numero));
  if (new Set(numeri).size !== numeri.length) return "Il backup contiene due preventivi con lo stesso numero.";
  return null;
}

/** Sostituisce TUTTI i dati con quelli del backup (in un'unica transazione). */
export async function importaBackup(backup) {
  const errore = erroreBackup(backup);
  if (errore) throw new ErroreOperazione(errore);
  const { profilo, clienti, preventivi, contatori } = backup.dati;
  await transazione(["impostazioni", "clienti", "preventivi", "contatori"], "readwrite", async (a) => {
    await richiesta(a.clienti.clear());
    await richiesta(a.preventivi.clear());
    await richiesta(a.contatori.clear());
    if (profilo) await richiesta(a.impostazioni.put(normalizzaProfilo(profilo), "profilo"));
    else await richiesta(a.impostazioni.delete("profilo"));
    for (const c of clienti) await richiesta(a.clienti.put(normalizzaCliente(c)));
    for (const p of preventivi) await richiesta(a.preventivi.put({ ...p, numeroChiave: chiaveTesto(p.numero) }));
    for (const c of contatori) await richiesta(a.contatori.put({ anno: Number(c.anno), ultimo: Number(c.ultimo) }));
  });
  return { clienti: clienti.length, preventivi: preventivi.length };
}

/** Cancella tutti i dati dell'app da questo dispositivo. */
export async function cancellaTutto() {
  await transazione(["impostazioni", "clienti", "preventivi", "contatori", "diagnostica"], "readwrite", async (a) => {
    for (const nome of ["impostazioni", "clienti", "preventivi", "contatori", "diagnostica"]) await richiesta(a[nome].clear());
  });
}

// ---------------------------------------------------------------------------
// Diagnostica: registro locale degli errori (nessun invio esterno)
// ---------------------------------------------------------------------------
export async function registraErrore(messaggio, dettagli = "") {
  try {
    await transazione(["diagnostica"], "readwrite", async (a) => {
      await richiesta(a.diagnostica.add({ quando: new Date().toISOString(), messaggio: String(messaggio).slice(0, 500), dettagli: String(dettagli).slice(0, 4000) }));
      const chiavi = await richiesta(a.diagnostica.getAllKeys());
      for (const k of chiavi.slice(0, Math.max(0, chiavi.length - MAX_ERRORI_REGISTRATI))) await richiesta(a.diagnostica.delete(k));
    });
  } catch {
    /* la diagnostica non deve mai bloccare l'app */
  }
}

export async function elencoErrori() {
  return (await transazione(["diagnostica"], "readonly", (a) => richiesta(a.diagnostica.getAll()))).reverse();
}

export async function svuotaErrori() {
  await transazione(["diagnostica"], "readwrite", (a) => richiesta(a.diagnostica.clear()));
}
