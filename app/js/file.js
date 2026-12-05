/**
 * Salvataggio, condivisione e apertura dei file generati (PDF, backup,
 * esportazioni), sul web e nell'app Android (Capacitor).
 */
import { creaPdf, nomeFilePdf } from "./pdf.js";

export const MIME = {
  pdf: "application/pdf",
  json: "application/json",
  csv: "text/csv;charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export function appNativa() {
  return Boolean(globalThis.Capacitor?.isNativePlatform?.());
}

const plugins = new Map();
function plugin(nome) {
  const cap = globalThis.Capacitor;
  if (!plugins.has(nome)) {
    const p = cap?.registerPlugin ? cap.registerPlugin(nome) : cap?.Plugins?.[nome];
    if (!p) throw new Error(`Funzione del telefono non disponibile (${nome}).`);
    plugins.set(nome, p);
  }
  return plugins.get(nome);
}

// ---------------------------------------------------------------------------
// Librerie caricate solo quando servono (PDF ed Excel)
// ---------------------------------------------------------------------------
const scriptCaricati = new Map();
function caricaScript(percorso) {
  if (!scriptCaricati.has(percorso)) {
    scriptCaricati.set(percorso, new Promise((risolvi, rifiuta) => {
      const s = document.createElement("script");
      s.src = percorso;
      s.onload = risolvi;
      s.onerror = () => {
        scriptCaricati.delete(percorso);
        rifiuta(new Error(`Impossibile caricare ${percorso}. Controlla la connessione e riprova.`));
      };
      document.head.append(s);
    }));
  }
  return scriptCaricati.get(percorso);
}

let librerieGlobali = null;
export async function caricaLibreriePdf() {
  if (!librerieGlobali) {
    await caricaScript("vendor/jspdf.umd.min.js");
    await caricaScript("vendor/jspdf.plugin.autotable.min.js");
    librerieGlobali = { jsPDF: globalThis.jspdf.jsPDF, autoTable: globalThis.autoTable };
  }
  return librerieGlobali;
}

/** Restituisce le librerie se gia' caricate (per restare nel gesto dell'utente). */
export function librerieSePronte() {
  return librerieGlobali;
}

export async function libreriaZip() {
  await caricaScript("vendor/fflate.js");
  return globalThis.fflate;
}

// ---------------------------------------------------------------------------
// Conversioni
// ---------------------------------------------------------------------------
function inByte(dati) {
  if (typeof dati === "string") return new TextEncoder().encode(dati);
  if (dati instanceof ArrayBuffer) return new Uint8Array(dati);
  return dati;
}

function inBase64(byte) {
  let binario = "";
  const passo = 0x8000;
  for (let i = 0; i < byte.length; i += passo) binario += String.fromCharCode(...byte.subarray(i, i + passo));
  return btoa(binario);
}

// ---------------------------------------------------------------------------
// Azioni sui file
// ---------------------------------------------------------------------------
/** Scarica il file (web) o lo salva nella cartella Documenti (Android). */
export async function salvaFile(nome, dati, mime) {
  const byte = inByte(dati);
  if (appNativa()) {
    const fs = plugin("Filesystem");
    try {
      await fs.writeFile({ path: nome, data: inBase64(byte), directory: "DOCUMENTS", recursive: true });
      return { messaggio: `Salvato in Documenti: ${nome}` };
    } catch {
      // Alcune versioni di Android non permettono di scrivere in Documenti:
      // in quel caso si apre la condivisione (Salva su Drive, File, email...).
      await condividiFile(nome, byte, mime);
      return { messaggio: null };
    }
  }
  const url = URL.createObjectURL(new Blob([byte], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return { messaggio: `Scaricato: ${nome}` };
}

/** True se il dispositivo puo' condividere file (WhatsApp, email, Drive...). */
export function condivisionePossibile() {
  if (appNativa()) return true;
  try {
    return Boolean(navigator.canShare?.({ files: [new File(["x"], "prova.pdf", { type: MIME.pdf })] }));
  } catch {
    return false;
  }
}

/** Apre il pannello di condivisione del sistema con il file. */
export async function condividiFile(nome, dati, mime, titolo = nome) {
  const byte = inByte(dati);
  if (appNativa()) {
    const fs = plugin("Filesystem");
    const share = plugin("Share");
    const scritto = await fs.writeFile({ path: nome, data: inBase64(byte), directory: "CACHE", recursive: true });
    try {
      await share.share({ title: titolo, files: [scritto.uri], dialogTitle: "Condividi" });
    } catch (e) {
      if (!/cancel/i.test(String(e?.message || e))) throw e;
    }
    return;
  }
  const file = new File([byte], nome, { type: mime });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: titolo });
    } catch (e) {
      if (e?.name !== "AbortError") throw e;
    }
    return;
  }
  await salvaFile(nome, byte, mime);
}

/**
 * Apre il PDF in una nuova scheda (desktop/web). Se il browser blocca la
 * finestra o siamo nell'app Android, ripiega sulla condivisione/download.
 */
export async function apriPdf(nome, dati) {
  const byte = inByte(dati);
  if (appNativa()) return condividiFile(nome, byte, MIME.pdf);
  const url = URL.createObjectURL(new Blob([byte], { type: MIME.pdf }));
  // Nota: con "noopener" window.open restituisce sempre null, quindi non si
  // puo' sapere se il browser ha bloccato la scheda: resta il tasto "Scarica".
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000);
}

/** Genera il PDF di un documento ed esegue l'azione scelta. */
export async function pdfDocumento(documento, tipo, azione) {
  const lib = librerieSePronte() || (await caricaLibreriePdf());
  const byte = creaPdf(lib, documento, tipo);
  const nome = nomeFilePdf(documento, tipo);
  if (azione === "apri") return apriPdf(nome, byte);
  if (azione === "condividi") return condividiFile(nome, byte, MIME.pdf, nome);
  return salvaFile(nome, byte, MIME.pdf);
}

/** Legge un file scelto dall'utente come testo. */
export function leggiFileTesto(file) {
  return new Promise((risolvi, rifiuta) => {
    const lettore = new FileReader();
    lettore.onload = () => risolvi(String(lettore.result));
    lettore.onerror = () => rifiuta(new Error("Impossibile leggere il file."));
    lettore.readAsText(file);
  });
}
