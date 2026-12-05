import { TIPI_CASSA, formattaEuro, formattaPercentuale } from "../modello.js";
import { h } from "../ui.js";

const riga = (etichetta, valore, classe = "") =>
  h("div", { class: ["riga-riepilogo", classe] }, h("span", {}, etichetta), h("span", { class: "valore" }, valore));

/** Riepilogo degli importi di un documento (stesso ordine del PDF). */
export function pannelloRiepilogo(c, mittente = {}) {
  const righe = [];
  if (c.scontoCent) {
    righe.push(riga("Totale voci", formattaEuro(c.lordoCent)));
    righe.push(riga("Sconto", `-${formattaEuro(c.scontoCent)}`));
  }
  if (c.cassa) {
    righe.push(riga("Imponibile prestazioni", formattaEuro(c.imponibileServiziCent)));
    righe.push(riga(`${TIPI_CASSA[c.cassa.tipo] || "Cassa"} ${formattaPercentuale(c.cassa.percentuale)}`, formattaEuro(c.cassa.importoCent)));
  }
  if (c.forfettario) {
    righe.push(riga("Importo (operazione non soggetta a IVA)", formattaEuro(c.imponibileCent)));
  } else {
    righe.push(riga("Imponibile", formattaEuro(c.imponibileCent)));
    for (const r of c.riepilogoIva) {
      righe.push(riga(r.aliquota ? `IVA ${r.aliquota}% su ${formattaEuro(r.imponibileCent)}` : `Esente/non imponibile`, r.aliquota ? formattaEuro(r.impostaCent) : formattaEuro(r.imponibileCent)));
    }
  }
  if (c.bolloCent) righe.push(riga("Imposta di bollo", formattaEuro(c.bolloCent)));
  righe.push(riga("Totale documento", formattaEuro(c.totaleDocumentoCent), "riga-riepilogo-totale"));
  if (c.ritenuta) {
    righe.push(riga(`Ritenuta d'acconto ${formattaPercentuale(c.ritenuta.percentuale)}`, `-${formattaEuro(c.ritenuta.importoCent)}`));
    righe.push(riga("Netto a pagare", formattaEuro(c.nettoAPagareCent), "riga-riepilogo-totale"));
  }
  if (c.bolloCent && mittente.regime === "forfettario") {
    righe.push(h("p", { class: "nota-riepilogo" }, "Bollo da 2 € addebitato al cliente (importo esente sopra 77,47 €)."));
  }
  return h("div", { class: "riepilogo-totali" }, righe);
}
