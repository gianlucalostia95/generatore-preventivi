/**
 * Logica di dominio del Generatore di Preventivi.
 *
 * Modulo "puro": nessun accesso a DOM, archivio o rete, cosi' e' testabile
 * con `node --test` ed e' l'unica fonte di verita' per calcoli, validazioni,
 * stati e numerazione (usato sia dall'interfaccia sia dal PDF).
 *
 * Regole sugli importi:
 * - tutti gli importi sono interi in CENTESIMI (mai float per il denaro);
 * - le quantita' hanno al massimo 3 decimali e vengono trattate in millesimi;
 * - gli arrotondamenti sono "commerciali" (meta' per eccesso), fatti con
 *   BigInt per non perdere precisione;
 * - l'IVA si calcola sull'imponibile complessivo di ciascuna aliquota, non
 *   riga per riga.
 */

// ---------------------------------------------------------------------------
// Costanti
// ---------------------------------------------------------------------------
export const ALIQUOTE_IVA = [22, 10, 5, 4, 0];

export const REGIMI = {
  ordinario: "Regime ordinario",
  forfettario: "Regime forfettario",
};

export const TIPI_CASSA = {
  nessuna: "Nessuna",
  rivalsa_inps: "Rivalsa INPS (gestione separata)",
  cassa_professionale: "Contributo cassa professionale",
};

export const STATI = {
  emesso: "Preventivo emesso",
  accettato: "Preventivo accettato",
  fatturato: "Fattura emessa",
  pagato: "Fattura pagata",
};

export const DICITURA_FORFETTARIO_PREDEFINITA =
  "Operazione effettuata ai sensi dell'art. 1, commi da 54 a 89, della Legge n. 190/2014 " +
  "(regime forfettario): operazione senza applicazione dell'IVA e non soggetta a ritenuta d'acconto.";

export const SOGLIA_BOLLO_CENT = 7747; // 77,47 EUR
export const IMPORTO_BOLLO_CENT = 200; // 2,00 EUR

export const LIMITI = {
  voci: 200,
  descrizione: 500,
  note: 2000,
  testoBreve: 200,
  numero: 30,
  quantitaMax: 1_000_000,
  prezzoMaxCent: 1_000_000_000, // 10 milioni di euro
  validitaMax: 365,
};

export const PROFILO_VUOTO = Object.freeze({
  nome: "",
  piva: "",
  indirizzo: "",
  contatti: "",
  email: "",
  iban: "",
  regime: "ordinario",
  cassaTipo: "nessuna",
  cassaPercentuale: 4,
  ritenutaPercentuale: 20,
  bolloAutomatico: true,
  dicituraForfettario: DICITURA_FORFETTARIO_PREDEFINITA,
  validitaPredefinita: 30,
  notePredefinite: "",
});

// ---------------------------------------------------------------------------
// Aritmetica sui centesimi
// ---------------------------------------------------------------------------
/** Divisione intera con arrotondamento commerciale (meta' per eccesso). */
export function dividiArrotonda(numeratore, denominatore) {
  const n = BigInt(numeratore);
  const d = BigInt(denominatore);
  if (d <= 0n) throw new RangeError("Denominatore non valido");
  const negativo = n < 0n;
  const assoluto = negativo ? -n : n;
  const risultato = (2n * assoluto + d) / (2n * d);
  return Number(negativo ? -risultato : risultato);
}

/** Quantita' (anche decimale) in millesimi interi. */
export function inMillesimi(quantita) {
  return Math.round(Number(quantita) * 1000);
}

/** Percentuale (fino a 2 decimali) in centesimi di punto: 4 -> 400, 22 -> 2200. */
function inCentesimiDiPunto(percentuale) {
  return Math.round(Number(percentuale) * 100);
}

export function totaleRigaCent(voce) {
  return dividiArrotonda(BigInt(inMillesimi(voce.quantita)) * BigInt(voce.prezzoCent), 1000);
}

/** Applica una percentuale a un importo in centesimi, arrotondando. */
export function percentualeDi(importoCent, percentuale) {
  return dividiArrotonda(BigInt(importoCent) * BigInt(inCentesimiDiPunto(percentuale)), 10000);
}

/**
 * Ripartisce `totale` tra le chiavi di `pesi` in proporzione ai pesi, con il
 * metodo dei resti maggiori: la somma delle quote e' sempre esattamente
 * `totale` (niente centesimi persi o creati dagli arrotondamenti).
 */
export function ripartisci(totale, pesi) {
  const chiavi = Object.keys(pesi);
  const sommaPesi = chiavi.reduce((s, k) => s + pesi[k], 0);
  const quote = {};
  if (sommaPesi <= 0 || totale === 0) {
    for (const k of chiavi) quote[k] = 0;
    return quote;
  }
  let assegnato = 0;
  const resti = [];
  for (const k of chiavi) {
    const esatto = BigInt(totale) * BigInt(pesi[k]);
    const base = Number(esatto / BigInt(sommaPesi));
    const resto = Number(esatto % BigInt(sommaPesi));
    quote[k] = base;
    assegnato += base;
    resti.push([k, resto]);
  }
  resti.sort((a, b) => b[1] - a[1]);
  for (let i = 0; assegnato < totale && i < resti.length; i++, assegnato++) quote[resti[i][0]] += 1;
  return quote;
}

// ---------------------------------------------------------------------------
// Formattazione e lettura di importi, date e numeri
// ---------------------------------------------------------------------------
function separaMigliaia(intero) {
  return intero.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** 123456 -> "1.234,56 €" (formato italiano). */
export function formattaEuro(cent, { simbolo = true } = {}) {
  const negativo = cent < 0;
  const assoluto = Math.abs(Math.round(cent));
  const intero = separaMigliaia(String(Math.floor(assoluto / 100)));
  const decimali = String(assoluto % 100).padStart(2, "0");
  return `${negativo ? "-" : ""}${intero},${decimali}${simbolo ? " €" : ""}`;
}

/** Quantita' in formato italiano senza zeri inutili: 1.5 -> "1,5", 1000 -> "1.000". */
export function formattaQuantita(quantita) {
  const millesimi = inMillesimi(quantita);
  const intero = separaMigliaia(String(Math.trunc(millesimi / 1000)));
  const decimali = String(Math.abs(millesimi % 1000)).padStart(3, "0").replace(/0+$/, "");
  return decimali ? `${intero},${decimali}` : intero;
}

export function formattaPercentuale(valore) {
  return `${String(Number(valore)).replace(".", ",")}%`;
}

/**
 * Legge un importo scritto dall'utente ("1.234,56", "1234.56", "12") e lo
 * restituisce in centesimi; null se non valido.
 */
export function leggiImporto(testo) {
  if (typeof testo === "number") {
    return Number.isFinite(testo) ? Math.round(testo * 100) : null;
  }
  let s = String(testo ?? "").trim().replace(/\s|€/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null;
  const [intero, decimali = ""] = s.replace("-", "").split(".");
  const cent = Number(intero) * 100 + Number(decimali.padEnd(2, "0"));
  return s.startsWith("-") ? -cent : cent;
}

/** Legge una quantita' ("1,5", "2") con al massimo 3 decimali; null se non valida. */
export function leggiQuantita(testo) {
  if (typeof testo === "number") return Number.isFinite(testo) ? Math.round(testo * 1000) / 1000 : null;
  const s = String(testo ?? "").trim().replace(",", ".");
  if (!/^\d+(\.\d{1,3})?$/.test(s)) return null;
  return Number(s);
}

/** Data locale del dispositivo in formato ISO (AAAA-MM-GG). */
export function oggiISO(adesso = new Date()) {
  const a = adesso.getFullYear();
  const m = String(adesso.getMonth() + 1).padStart(2, "0");
  const g = String(adesso.getDate()).padStart(2, "0");
  return `${a}-${m}-${g}`;
}

export function dataValida(iso) {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [a, m, g] = iso.split("-").map(Number);
  const d = new Date(a, m - 1, g);
  return d.getFullYear() === a && d.getMonth() === m - 1 && d.getDate() === g && a >= 2000 && a <= 2100;
}

export function formattaData(iso) {
  if (!dataValida(iso)) return "";
  const [a, m, g] = iso.split("-");
  return `${g}/${m}/${a}`;
}

export function aggiungiGiorni(iso, giorni) {
  const [a, m, g] = iso.split("-").map(Number);
  return oggiISO(new Date(a, m - 1, g + Number(giorni)));
}

// ---------------------------------------------------------------------------
// Validazioni di dati anagrafici
// ---------------------------------------------------------------------------
export function partitaIvaItalianaValida(piva) {
  if (!/^\d{11}$/.test(piva)) return false;
  let somma = 0;
  for (let i = 0; i < 11; i++) {
    let c = Number(piva[i]);
    if (i % 2 === 1) {
      c *= 2;
      if (c > 9) c -= 9;
    }
    somma += c;
  }
  return somma % 10 === 0;
}

const CF_DISPARI = {
  0: 1, 1: 0, 2: 5, 3: 7, 4: 9, 5: 13, 6: 15, 7: 17, 8: 19, 9: 21,
  A: 1, B: 0, C: 5, D: 7, E: 9, F: 13, G: 15, H: 17, I: 19, J: 21, K: 2, L: 4, M: 18,
  N: 20, O: 11, P: 3, Q: 6, R: 8, S: 12, T: 14, U: 16, V: 10, W: 22, X: 25, Y: 24, Z: 23,
};

export function codiceFiscaleValido(cf) {
  const s = String(cf).toUpperCase();
  if (!/^[A-Z]{6}[0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]$/.test(s)) return false;
  let somma = 0;
  for (let i = 0; i < 15; i++) {
    const c = s[i];
    if (i % 2 === 0) somma += CF_DISPARI[c];
    else somma += /\d/.test(c) ? Number(c) : c.charCodeAt(0) - 65;
  }
  return String.fromCharCode(65 + (somma % 26)) === s[15];
}

/**
 * Campo "P.IVA / Codice Fiscale": accetta una P.IVA italiana (anche con
 * prefisso IT), un codice fiscale di persona fisica o una partita IVA estera
 * (prefisso di 2 lettere diverso da IT). Restituisce un messaggio d'errore o
 * null se il valore e' accettabile (anche vuoto).
 */
export function erroreIdentificativoFiscale(valore) {
  const v = String(valore ?? "").replace(/\s/g, "").toUpperCase();
  if (!v) return null;
  if (/^IT\d{11}$/.test(v)) return partitaIvaItalianaValida(v.slice(2)) ? null : "Partita IVA non valida (cifra di controllo errata).";
  if (/^\d{11}$/.test(v)) return partitaIvaItalianaValida(v) ? null : "Partita IVA non valida (cifra di controllo errata).";
  if (v.length === 16 && /^[A-Z]/.test(v)) return codiceFiscaleValido(v) ? null : "Codice fiscale non valido.";
  if (/^[A-Z]{2}[A-Z0-9]{2,13}$/.test(v) && !v.startsWith("IT")) return null; // P.IVA estera
  return "Inserisci una P.IVA (11 cifre), un codice fiscale (16 caratteri) o una P.IVA estera con prefisso del paese.";
}

export function ibanValido(iban) {
  const s = String(iban ?? "").replace(/\s/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s)) return false;
  if (s.startsWith("IT") && s.length !== 27) return false;
  const riordinato = s.slice(4) + s.slice(0, 4);
  let resto = 0;
  for (const c of riordinato) {
    const valore = /\d/.test(c) ? c : String(c.charCodeAt(0) - 55);
    for (const cifra of valore) resto = (resto * 10 + Number(cifra)) % 97;
  }
  return resto === 1;
}

export function emailValida(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email ?? "").trim());
}

/** Formatta un IBAN in gruppi da 4 caratteri. */
export function formattaIban(iban) {
  return String(iban ?? "").replace(/\s/g, "").toUpperCase().replace(/(.{4})/g, "$1 ").trim();
}

function testo(v) {
  return String(v ?? "").trim();
}

function controllaLunghezza(errori, campo, valore, max, etichetta) {
  if (testo(valore).length > max) errori[campo] = `${etichetta}: massimo ${max} caratteri.`;
}

export function validaProfilo(p) {
  const errori = {};
  if (!testo(p.nome)) errori.nome = "Il nome o la ragione sociale e' obbligatorio.";
  for (const [campo, etichetta] of [["nome", "Nome"], ["indirizzo", "Indirizzo"], ["contatti", "Contatti"]]) {
    controllaLunghezza(errori, campo, p[campo], LIMITI.testoBreve, etichetta);
  }
  const errPiva = erroreIdentificativoFiscale(p.piva);
  if (errPiva) errori.piva = errPiva;
  if (testo(p.email) && !emailValida(p.email)) errori.email = "Indirizzo email non valido.";
  if (testo(p.iban) && !ibanValido(p.iban)) errori.iban = "IBAN non valido (controlla le cifre).";
  if (!(p.regime in REGIMI)) errori.regime = "Regime fiscale non valido.";
  if (!(p.cassaTipo in TIPI_CASSA)) errori.cassaTipo = "Tipo di cassa non valido.";
  const cassa = Number(p.cassaPercentuale);
  if (!(cassa >= 0 && cassa <= 10)) errori.cassaPercentuale = "La percentuale della cassa deve essere tra 0 e 10.";
  const ritenuta = Number(p.ritenutaPercentuale);
  if (!(ritenuta >= 0 && ritenuta <= 50)) errori.ritenutaPercentuale = "La ritenuta deve essere tra 0 e 50%.";
  const validita = Number(p.validitaPredefinita);
  if (!(Number.isInteger(validita) && validita >= 0 && validita <= LIMITI.validitaMax)) {
    errori.validitaPredefinita = `La validita' deve essere un numero intero tra 0 e ${LIMITI.validitaMax}.`;
  }
  controllaLunghezza(errori, "dicituraForfettario", p.dicituraForfettario, 600, "Dicitura");
  controllaLunghezza(errori, "notePredefinite", p.notePredefinite, LIMITI.note, "Note");
  return errori;
}

export function validaCliente(c) {
  const errori = {};
  if (!testo(c.nome)) errori.nome = "Il nome del cliente e' obbligatorio.";
  controllaLunghezza(errori, "nome", c.nome, LIMITI.testoBreve, "Nome");
  controllaLunghezza(errori, "indirizzo", c.indirizzo, LIMITI.testoBreve, "Indirizzo");
  const errPiva = erroreIdentificativoFiscale(c.piva);
  if (errPiva) errori.piva = errPiva;
  if (testo(c.email) && !emailValida(c.email)) errori.email = "Indirizzo email non valido.";
  return errori;
}

/** Una voce e' "compilata" se ha almeno una descrizione o un prezzo. */
export function voceCompilata(v) {
  return testo(v.descrizione) !== "" || (Number(v.prezzoCent) || 0) !== 0;
}

/**
 * Valida un preventivo completo (testata, mittente, cliente, voci).
 * Restituisce un oggetto {campo: messaggio}; vuoto se e' tutto corretto.
 * Le chiavi delle voci sono "voci.<indice>.<campo>".
 */
export function validaPreventivo(doc, { numeriEsistenti = [] } = {}) {
  const errori = {};
  const numero = testo(doc.numero);
  if (!numero) errori.numero = "Il numero del preventivo e' obbligatorio.";
  else if (numero.length > LIMITI.numero) errori.numero = `Numero: massimo ${LIMITI.numero} caratteri.`;
  else if (!/^[\p{L}\p{N}][\p{L}\p{N}\-/_. ]*$/u.test(numero)) errori.numero = "Il numero puo' contenere lettere, cifre e i caratteri - / _ .";
  else if (numeriEsistenti.map((n) => n.toLowerCase()).includes(numero.toLowerCase())) {
    errori.numero = `Esiste gia' un preventivo con il numero "${numero}".`;
  }
  if (!dataValida(doc.data)) errori.data = "Data non valida.";
  const validita = Number(doc.validitaGiorni);
  if (!(Number.isInteger(validita) && validita >= 0 && validita <= LIMITI.validitaMax)) {
    errori.validitaGiorni = `La validita' deve essere un numero intero di giorni tra 0 e ${LIMITI.validitaMax}.`;
  }
  controllaLunghezza(errori, "note", doc.note, LIMITI.note, "Note");

  for (const [campo, messaggio] of Object.entries(validaProfilo({ ...PROFILO_VUOTO, ...doc.mittente }))) {
    if (["nome", "piva", "iban", "email", "indirizzo", "contatti", "regime", "cassaTipo", "cassaPercentuale", "ritenutaPercentuale"].includes(campo)) {
      errori[`mittente.${campo}`] = messaggio;
    }
  }
  for (const [campo, messaggio] of Object.entries(validaCliente(doc.cliente || {}))) {
    errori[`cliente.${campo}`] = messaggio;
  }

  const voci = (doc.voci || []).filter(voceCompilata);
  if (voci.length === 0) errori.voci = "Inserisci almeno una voce di spesa.";
  if ((doc.voci || []).length > LIMITI.voci) errori.voci = `Massimo ${LIMITI.voci} voci per documento.`;
  (doc.voci || []).forEach((v, i) => {
    if (!voceCompilata(v)) return;
    if (!testo(v.descrizione)) errori[`voci.${i}.descrizione`] = "Descrizione obbligatoria.";
    controllaLunghezza(errori, `voci.${i}.descrizione`, v.descrizione, LIMITI.descrizione, "Descrizione");
    const q = Number(v.quantita);
    if (!(q > 0 && q <= LIMITI.quantitaMax) || Math.round(q * 1000) !== q * 1000) {
      errori[`voci.${i}.quantita`] = "Quantita' maggiore di zero, al massimo 3 decimali.";
    }
    const p = v.prezzoCent;
    if (!Number.isInteger(p) || p < 0 || p > LIMITI.prezzoMaxCent) {
      errori[`voci.${i}.prezzo`] = "Prezzo non valido (non puo' essere negativo).";
    }
    if (!ALIQUOTE_IVA.includes(Number(v.aliquota))) errori[`voci.${i}.aliquota`] = "Aliquota IVA non valida.";
  });
  return errori;
}

/** Normalizza un preventivo prima del salvataggio (spazi, voci vuote, tipi). */
export function normalizzaPreventivo(doc) {
  const forfettario = doc.mittente?.regime === "forfettario";
  return {
    ...doc,
    numero: testo(doc.numero),
    note: testo(doc.note),
    validitaGiorni: Number(doc.validitaGiorni),
    mittente: normalizzaProfilo(doc.mittente || {}),
    cliente: {
      id: doc.cliente?.id ?? null,
      nome: testo(doc.cliente?.nome),
      indirizzo: testo(doc.cliente?.indirizzo),
      piva: testo(doc.cliente?.piva).toUpperCase(),
      email: testo(doc.cliente?.email),
      sostitutoImposta: Boolean(doc.cliente?.sostitutoImposta),
    },
    applicaRitenuta: !forfettario && Boolean(doc.applicaRitenuta),
    voci: (doc.voci || []).filter(voceCompilata).map((v) => ({
      descrizione: testo(v.descrizione),
      quantita: Number(v.quantita),
      prezzoCent: Number(v.prezzoCent),
      aliquota: forfettario ? 0 : Number(v.aliquota),
    })),
  };
}

export function normalizzaProfilo(p) {
  const base = { ...PROFILO_VUOTO, ...p };
  return {
    ...base,
    nome: testo(base.nome),
    piva: testo(base.piva).toUpperCase(),
    indirizzo: testo(base.indirizzo),
    contatti: testo(base.contatti),
    email: testo(base.email),
    iban: formattaIban(base.iban),
    cassaPercentuale: Number(base.cassaPercentuale),
    ritenutaPercentuale: Number(base.ritenutaPercentuale),
    validitaPredefinita: Number(base.validitaPredefinita),
    bolloAutomatico: Boolean(base.bolloAutomatico),
    dicituraForfettario: testo(base.dicituraForfettario),
    notePredefinite: testo(base.notePredefinite),
  };
}

// ---------------------------------------------------------------------------
// Calcolo del documento
// ---------------------------------------------------------------------------
export function calcolaSconto(lordoCent, sconto) {
  if (!sconto || !sconto.tipo || !(Number(sconto.valore) > 0) || lordoCent <= 0) return 0;
  let importo;
  if (sconto.tipo === "percentuale") importo = percentualeDi(lordoCent, Math.min(Number(sconto.valore), 100));
  else if (sconto.tipo === "importo") importo = Math.round(Number(sconto.valore));
  else return 0;
  return Math.min(Math.max(importo, 0), lordoCent);
}

/**
 * Calcola tutti gli importi di un documento.
 *
 * @param {object} doc preventivo (con `mittente`, `voci`, `applicaRitenuta`)
 * @param {object} [opzioni]
 * @param {object} [opzioni.sconto] {tipo: "percentuale"|"importo", valore} -
 *   per "importo" il valore e' in centesimi. Usato solo per la fattura.
 */
export function calcolaDocumento(doc, { sconto = null } = {}) {
  const mittente = { ...PROFILO_VUOTO, ...doc.mittente };
  const forfettario = mittente.regime === "forfettario";

  const righe = (doc.voci || []).map((v) => ({
    ...v,
    aliquota: forfettario ? 0 : Number(v.aliquota),
    totaleCent: totaleRigaCent(v),
  }));

  const lordoPerAliquota = {};
  for (const r of righe) lordoPerAliquota[r.aliquota] = (lordoPerAliquota[r.aliquota] || 0) + r.totaleCent;
  const lordoCent = righe.reduce((s, r) => s + r.totaleCent, 0);

  const scontoCent = calcolaSconto(lordoCent, sconto);
  const scontoPerAliquota = ripartisci(scontoCent, lordoPerAliquota);
  const nettoPerAliquota = {};
  for (const a of Object.keys(lordoPerAliquota)) nettoPerAliquota[a] = lordoPerAliquota[a] - scontoPerAliquota[a];
  const imponibileServiziCent = lordoCent - scontoCent;

  const haCassa = mittente.cassaTipo !== "nessuna" && Number(mittente.cassaPercentuale) > 0;
  const cassaCent = haCassa ? percentualeDi(imponibileServiziCent, mittente.cassaPercentuale) : 0;
  const cassaPerAliquota = ripartisci(cassaCent, nettoPerAliquota);

  const riepilogoIva = Object.keys(nettoPerAliquota)
    .map(Number)
    .sort((a, b) => b - a)
    .map((aliquota) => {
      const imponibile = nettoPerAliquota[aliquota] + cassaPerAliquota[aliquota];
      const imposta = forfettario ? 0 : dividiArrotonda(BigInt(imponibile) * BigInt(Math.round(aliquota * 10)), 1000);
      return { aliquota, imponibileCent: imponibile, impostaCent: imposta };
    });
  const imponibileCent = riepilogoIva.reduce((s, r) => s + r.imponibileCent, 0);
  const ivaCent = riepilogoIva.reduce((s, r) => s + r.impostaCent, 0);

  const esenteCent = forfettario ? imponibileCent : riepilogoIva.filter((r) => r.aliquota === 0).reduce((s, r) => s + r.imponibileCent, 0);
  const bolloCent = mittente.bolloAutomatico && esenteCent > SOGLIA_BOLLO_CENT ? IMPORTO_BOLLO_CENT : 0;

  const totaleDocumentoCent = imponibileCent + ivaCent + bolloCent;

  let ritenutaCent = 0;
  if (!forfettario && doc.applicaRitenuta && Number(mittente.ritenutaPercentuale) > 0) {
    const base = imponibileServiziCent + (mittente.cassaTipo === "rivalsa_inps" ? cassaCent : 0);
    ritenutaCent = percentualeDi(base, mittente.ritenutaPercentuale);
  }

  return {
    forfettario,
    righe,
    lordoCent,
    scontoCent,
    imponibileServiziCent,
    cassa: haCassa
      ? { tipo: mittente.cassaTipo, percentuale: Number(mittente.cassaPercentuale), importoCent: cassaCent }
      : null,
    riepilogoIva,
    imponibileCent,
    ivaCent,
    bolloCent,
    totaleDocumentoCent,
    ritenuta: ritenutaCent ? { percentuale: Number(mittente.ritenutaPercentuale), importoCent: ritenutaCent } : null,
    nettoAPagareCent: totaleDocumentoCent - ritenutaCent,
  };
}

/** Calcolo per la fattura di un preventivo (con l'eventuale sconto salvato). */
export function calcolaFattura(doc) {
  return calcolaDocumento(doc, { sconto: doc.fattura?.sconto || null });
}

/** Importo "di riferimento" del documento (quanto deve pagare il cliente). */
export function importoDocumento(doc) {
  return (doc.fattura ? calcolaFattura(doc) : calcolaDocumento(doc)).nettoAPagareCent;
}

// ---------------------------------------------------------------------------
// Stati e regole sul ciclo di vita
// ---------------------------------------------------------------------------
export function eModificabile(doc) {
  return !doc.fattura;
}

export function eEliminabile(doc) {
  return !doc.fattura && !(doc.fattureAnnullate && doc.fattureAnnullate.length);
}

/** Restituisce un nuovo documento con lo stato aggiornato, o lancia un errore. */
export function cambiaStato(doc, azione, oggi = oggiISO()) {
  switch (azione) {
    case "accetta":
      if (doc.stato !== "emesso") throw new Error("Solo un preventivo emesso puo' essere segnato come accettato.");
      return { ...doc, stato: "accettato", dataAccettazione: oggi };
    case "annullaAccettazione":
      if (doc.stato !== "accettato") throw new Error("Il preventivo non e' nello stato 'accettato'.");
      return { ...doc, stato: "emesso", dataAccettazione: null };
    case "paga":
      if (doc.stato !== "fatturato") throw new Error("Solo una fattura emessa puo' essere segnata come pagata.");
      return { ...doc, stato: "pagato", dataPagamento: oggi };
    case "annullaPagamento":
      if (doc.stato !== "pagato") throw new Error("La fattura non risulta pagata.");
      return { ...doc, stato: "fatturato", dataPagamento: null };
    default:
      throw new Error(`Azione sconosciuta: ${azione}`);
  }
}

// ---------------------------------------------------------------------------
// Numerazione
// ---------------------------------------------------------------------------
/** Primo numero libero "ANNO-NNN" per l'anno indicato. */
export function suggerisciNumeroPreventivo(anno, numeriEsistenti) {
  const usati = new Set(numeriEsistenti.map((n) => String(n).toLowerCase()));
  let progressivo = 1;
  while (usati.has(`${anno}-${String(progressivo).padStart(3, "0")}`)) progressivo++;
  return `${anno}-${String(progressivo).padStart(3, "0")}`;
}

export function formattaNumeroFattura(anno, progressivo) {
  return `FT-${anno}-${String(progressivo).padStart(3, "0")}`;
}

// ---------------------------------------------------------------------------
// Esportazioni
// ---------------------------------------------------------------------------
/**
 * Neutralizza le "formule" in un testo destinato a Excel/CSV: un valore che
 * inizia con = + - @ (o tab/a capo) verrebbe eseguito come formula.
 */
export function testoSicuroPerFoglio(valore) {
  const s = String(valore ?? "");
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

/** Riga CSV con separatore ";" (Excel italiano) e campi tra virgolette. */
export function rigaCsv(valori) {
  return valori
    .map((v) => {
      const s = typeof v === "number" ? String(v).replace(".", ",") : testoSicuroPerFoglio(v);
      return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    })
    .join(";");
}
