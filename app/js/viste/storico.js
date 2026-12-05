import * as db from "../db.js";
import { STATI, formattaEuro, importoDocumento, oggiISO } from "../modello.js";
import { h, svuota, input, selezione, campo, conAttesa, notifica, intestazionePagina, vuoto } from "../ui.js";
import { salvaFile, libreriaZip, MIME } from "../file.js";
import { creaCsv, creaXlsx, nomeFileEsportazione } from "../esporta.js";
import { rigaDocumento } from "./home.js";

const normalizza = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export async function vistaStorico({ stato = null } = {}) {
  const documenti = await db.elencoPreventivi();
  if (!documenti.length) {
    return h("section", {},
      intestazionePagina("Storico", "Tutti i preventivi e le fatture."),
      vuoto("Non hai ancora creato preventivi.", h("a", { href: "#/nuovo", class: "bottone bottone-primario" }, "Crea il primo preventivo")));
  }
  const anni = [...new Set(documenti.map((d) => d.data.slice(0, 4)))].sort().reverse();
  const filtri = { testo: "", stato: stato && STATI[stato] ? stato : "", anno: "" };

  const cerca = input({ type: "search", placeholder: "Numero, cliente, P.IVA...", "aria-label": "Cerca" });
  const sceltaStato = selezione({ "": "Tutti gli stati", ...STATI }, filtri.stato);
  const sceltaAnno = selezione({ "": "Tutti gli anni", ...Object.fromEntries(anni.map((a) => [a, a])) }, "");
  const elenco = h("ul", { class: "elenco-documenti" });
  const sintesi = h("p", { class: "sintesi-filtri", "aria-live": "polite" });

  const filtrati = () => {
    const t = normalizza(filtri.testo.trim());
    return documenti.filter((d) =>
      (!filtri.stato || d.stato === filtri.stato) &&
      (!filtri.anno || d.data.startsWith(filtri.anno)) &&
      (!t || [d.numero, d.fattura?.numero, d.cliente?.nome, d.cliente?.piva].some((v) => normalizza(v).includes(t))));
  };
  const aggiorna = () => {
    const risultato = filtrati();
    const totale = risultato.reduce((s, d) => s + importoDocumento(d), 0);
    sintesi.textContent = `${risultato.length} ${risultato.length === 1 ? "documento" : "documenti"} · totale ${formattaEuro(totale)}`;
    svuota(elenco, risultato.length ? risultato.map(rigaDocumento) : h("li", { class: "vuoto" }, "Nessun documento corrisponde ai filtri."));
  };
  cerca.addEventListener("input", () => { filtri.testo = cerca.value; aggiorna(); });
  sceltaStato.addEventListener("change", () => { filtri.stato = sceltaStato.value; aggiorna(); });
  sceltaAnno.addEventListener("change", () => { filtri.anno = sceltaAnno.value; aggiorna(); });

  const esporta = (formato) => (ev) => conAttesa(ev.currentTarget, async () => {
    const elencoDoc = filtrati();
    const oggi = oggiISO();
    const esito = formato === "csv"
      ? await salvaFile(nomeFileEsportazione("csv", oggi), creaCsv(elencoDoc), MIME.csv)
      : await salvaFile(nomeFileEsportazione("xlsx", oggi), creaXlsx(elencoDoc, (await libreriaZip()).zipSync), MIME.xlsx);
    if (esito?.messaggio) notifica(esito.messaggio);
  });

  aggiorna();
  return h("section", {},
    intestazionePagina("Storico", "Tutti i preventivi e le fatture, dal piu' recente.",
      h("button", { type: "button", class: "bottone bottone-secondario bottone-piccolo", onclick: esporta("xlsx") }, "Esporta Excel"),
      h("button", { type: "button", class: "bottone bottone-secondario bottone-piccolo", onclick: esporta("csv") }, "Esporta CSV")),
    h("div", { class: "barra-filtri" },
      campo("Cerca", cerca, { classe: "filtro-cerca" }),
      campo("Stato", sceltaStato),
      campo("Anno", sceltaAnno)),
    sintesi,
    elenco);
}
