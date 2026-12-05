import * as db from "../db.js";
import { STATI, formattaEuro, formattaData, importoDocumento } from "../modello.js";
import { h, etichettaStato } from "../ui.js";
import { appNativa } from "../file.js";

const GIORNI_PROMEMORIA_BACKUP = 30;
export const URL_APK = "https://github.com/gianlucalostia95/generatore-preventivi/releases/download/apk-latest/generatore-preventivi.apk";

function giorniDa(isoDataOra) {
  return Math.floor((Date.now() - new Date(isoDataOra).getTime()) / 86_400_000);
}

function suggerimentoInstallazione() {
  if (appNativa() || window.matchMedia("(display-mode: standalone)").matches || navigator.standalone) return null;
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (ios) {
    return h("div", { class: "avviso avviso-info" },
      h("strong", {}, "Installa l'app su iPhone/iPad: "),
      "in Safari tocca il pulsante Condividi e poi “Aggiungi alla schermata Home”. Cosi' l'app funziona anche offline e i dati restano al sicuro.");
  }
  if (/Android/.test(ua)) {
    return h("div", { class: "avviso avviso-info" },
      h("strong", {}, "Su Android: "),
      "puoi ", h("a", { href: URL_APK }, "scaricare l'app (APK)"),
      " oppure installare questa pagina dal menu del browser (“Installa app”).");
  }
  return null;
}

export async function vistaHome() {
  const [profilo, documenti, ultimoBackup] = await Promise.all([
    db.leggiProfilo(),
    db.elencoPreventivi(),
    db.leggiImpostazione("ultimoBackup"),
  ]);
  const conteggi = Object.fromEntries(Object.keys(STATI).map((s) => [s, 0]));
  let daIncassare = 0;
  for (const d of documenti) {
    conteggi[d.stato] = (conteggi[d.stato] || 0) + 1;
    if (d.stato === "fatturato") daIncassare += importoDocumento(d);
  }

  const avvisi = [];
  if (!profilo.nome) {
    avvisi.push(h("div", { class: "avviso avviso-azione" },
      h("div", {}, h("strong", {}, "Primo passo: inserisci i tuoi dati"),
        h("p", {}, "Nome o ragione sociale, P.IVA, IBAN e regime fiscale compariranno su preventivi e fatture.")),
      h("a", { href: "#/impostazioni", class: "bottone bottone-primario" }, "Inserisci i miei dati")));
  }
  if (documenti.length && (!ultimoBackup || giorniDa(ultimoBackup) >= GIORNI_PROMEMORIA_BACKUP)) {
    avvisi.push(h("div", { class: "avviso avviso-attenzione" },
      h("div", {}, h("strong", {}, ultimoBackup ? `Ultimo backup ${giorniDa(ultimoBackup)} giorni fa` : "Non hai ancora fatto un backup"),
        h("p", {}, "I dati sono salvati solo su questo dispositivo: se lo perdi o disinstalli l'app, li perdi. Salva una copia (ad esempio su Drive o via email).")),
      h("a", { href: "#/impostazioni", class: "bottone bottone-secondario" }, "Fai il backup")));
  }
  const installa = suggerimentoInstallazione();
  if (installa) avvisi.push(installa);

  const recenti = documenti.slice(0, 5);
  return h("section", { class: "pagina-home" },
    h("div", { class: "home-testata" },
      h("div", {},
        h("h1", { tabindex: "-1" }, profilo.nome ? `Ciao, ${profilo.nome}` : "Generatore di Preventivi"),
        h("p", {}, "Crea preventivi, trasformali in fatture di cortesia e tieni traccia dei pagamenti.")),
      h("a", { href: "#/nuovo", class: "bottone bottone-primario bottone-grande" }, "+ Nuovo preventivo")),
    avvisi,
    h("div", { class: "griglia-contatori" },
      Object.entries(STATI).map(([stato, testo]) =>
        h("a", { class: `contatore contatore-${stato}`, href: `#/storico?stato=${stato}` },
          h("span", { class: "contatore-numero cifra" }, String(conteggi[stato])),
          h("span", { class: "contatore-testo" }, testo))),
      h("div", { class: "contatore contatore-incasso" },
        h("span", { class: "contatore-numero cifra" }, formattaEuro(daIncassare)),
        h("span", { class: "contatore-testo" }, "Da incassare (fatture non pagate)"))),
    h("div", { class: "riquadro" },
      h("div", { class: "riquadro-testata" }, h("h2", {}, "Ultimi documenti"), documenti.length ? h("a", { href: "#/storico" }, "Vedi tutto lo storico") : null),
      recenti.length
        ? h("ul", { class: "elenco-documenti" }, recenti.map(rigaDocumento))
        : h("p", { class: "testo-tenue" }, "Nessun preventivo ancora. Inizia da “Nuovo preventivo”.")),
  );
}

export function rigaDocumento(d) {
  return h("li", {},
    h("a", { class: "riga-documento", href: `#/documento/${d.id}` },
      h("span", { class: "riga-documento-principale" },
        h("span", { class: "riga-documento-numero" }, d.fattura ? `${d.numero} · ${d.fattura.numero}` : d.numero),
        h("span", { class: "riga-documento-cliente" }, d.cliente?.nome || "—")),
      h("span", { class: "riga-documento-dettagli" },
        h("span", { class: "riga-documento-data" }, formattaData(d.data)),
        h("span", { class: "riga-documento-importo cifra" }, formattaEuro(importoDocumento(d))),
        etichettaStato(d.stato, STATI))));
}
