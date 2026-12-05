/**
 * Scheda di un preventivo: dettagli, PDF, cambi di stato e fattura.
 */
import * as db from "../db.js";
import {
  STATI, calcolaDocumento, calcolaFattura, formattaData, formattaEuro, formattaQuantita, aggiungiGiorni,
  leggiImporto, eModificabile, eEliminabile, oggiISO,
} from "../modello.js";
import { h, svuota, finestra, conferma, conAttesa, notifica, etichettaStato, intestazionePagina, campo, input, selezione, mostraErrori } from "../ui.js";
import { pdfDocumento, caricaLibreriePdf, condivisionePossibile, appNativa } from "../file.js";
import { vai } from "../navigazione.js";
import { pannelloRiepilogo } from "./riepilogo.js";

export async function vistaDocumento(id) {
  const contenitore = h("section", { class: "pagina-documento" });
  const doc = await db.ottieniPreventivo(id);
  if (!doc) {
    return h("div", { class: "vuoto" }, h("p", {}, "Documento non trovato (forse e' stato eliminato)."), h("a", { href: "#/storico", class: "bottone bottone-secondario" }, "Vai allo storico"));
  }
  // Le librerie PDF si caricano in anticipo: cosi' il click apre subito il file.
  caricaLibreriePdf().catch(() => {});
  disegna(contenitore, doc);
  return contenitore;
}

function disegna(contenitore, doc) {
  const ricarica = async () => {
    const aggiornato = await db.ottieniPreventivo(doc.id);
    if (aggiornato) disegna(contenitore, aggiornato);
  };
  const calcoloPreventivo = calcolaDocumento(doc);
  const azioneStato = (azione, messaggio) => (ev) =>
    conAttesa(ev.currentTarget, async () => {
      await db.cambiaStato(doc.id, azione);
      notifica(messaggio);
      await ricarica();
    });

  // --- Pulsanti di stato --------------------------------------------------
  const azioni = [];
  if (doc.stato === "emesso") {
    azioni.push(h("button", { type: "button", class: "bottone bottone-primario", onclick: azioneStato("accetta", "Preventivo segnato come accettato.") }, "Segna come accettato"));
  }
  if (doc.stato === "emesso" || doc.stato === "accettato") {
    azioni.push(h("button", { type: "button", class: ["bottone", doc.stato === "accettato" ? "bottone-primario" : "bottone-secondario"], onclick: () => apriFinestraFattura(doc, ricarica) }, "Emetti fattura"));
  }
  if (doc.stato === "accettato") {
    azioni.push(h("button", { type: "button", class: "bottone bottone-secondario", onclick: azioneStato("annullaAccettazione", "Accettazione annullata.") }, "Annulla accettazione"));
  }
  if (doc.stato === "fatturato") {
    azioni.push(h("button", { type: "button", class: "bottone bottone-primario", onclick: azioneStato("paga", "Fattura segnata come pagata.") }, "Segna come pagata"));
    azioni.push(h("button", { type: "button", class: "bottone bottone-pericolo", onclick: async (ev) => {
      const ok = await conferma("Annullare la fattura?",
        `La fattura ${doc.fattura.numero} verra' annullata. Il numero resta registrato e non verra' riutilizzato; il preventivo torna "accettato". Se la fattura elettronica e' gia' stata trasmessa allo SdI, dovrai emettere una nota di credito dal tuo gestionale.`,
        { conferma: "Annulla fattura", pericolo: true });
      if (!ok) return;
      await conAttesa(ev.target, async () => {
        await db.annullaFattura(doc.id);
        notifica("Fattura annullata.");
        await ricarica();
      });
    } }, "Annulla fattura"));
  }
  if (doc.stato === "pagato") {
    azioni.push(h("button", { type: "button", class: "bottone bottone-secondario", onclick: azioneStato("annullaPagamento", "Pagamento annullato.") }, "Segna come non pagata"));
  }

  // --- PDF -----------------------------------------------------------------
  const condividi = condivisionePossibile();
  const pulsantiPdf = (tipo, etichetta) => h("div", { class: "gruppo-pdf" },
    h("span", { class: "gruppo-pdf-titolo" }, etichetta),
    h("div", { class: "azioni-riga" },
      appNativa() ? null : h("button", { type: "button", class: "bottone bottone-secondario", onclick: (ev) => conAttesa(ev.currentTarget, () => pdfDocumento(doc, tipo, "apri")) }, "Apri"),
      h("button", { type: "button", class: "bottone bottone-secondario", onclick: (ev) => conAttesa(ev.currentTarget, async () => {
        const esito = await pdfDocumento(doc, tipo, "salva");
        if (esito?.messaggio) notifica(esito.messaggio);
      }) }, appNativa() ? "Salva" : "Scarica"),
      condividi ? h("button", { type: "button", class: "bottone bottone-secondario", onclick: (ev) => conAttesa(ev.currentTarget, () => pdfDocumento(doc, tipo, "condividi")) }, "Condividi") : null));

  // --- Altre azioni ---------------------------------------------------------
  const altre = [
    eModificabile(doc) ? h("a", { href: `#/modifica/${doc.id}`, class: "bottone bottone-secondario" }, "Modifica") : null,
    h("a", { href: `#/duplica/${doc.id}`, class: "bottone bottone-secondario" }, "Duplica"),
    eEliminabile(doc)
      ? h("button", { type: "button", class: "bottone bottone-pericolo", onclick: async (ev) => {
        const ok = await conferma("Eliminare il preventivo?", `Il preventivo ${doc.numero} verra' eliminato definitivamente.`, { conferma: "Elimina", pericolo: true });
        if (!ok) return;
        await conAttesa(ev.target, async () => {
          await db.eliminaPreventivo(doc.id);
          notifica("Preventivo eliminato.");
          vai("/storico");
        });
      } }, "Elimina")
      : null,
  ];

  // --- Contenuto ------------------------------------------------------------
  const date = [
    ["Data preventivo", formattaData(doc.data)],
    ["Valido fino al", formattaData(aggiungiGiorni(doc.data, doc.validitaGiorni))],
    doc.dataAccettazione ? ["Accettato il", formattaData(doc.dataAccettazione)] : null,
    doc.fattura ? ["Fattura", `${doc.fattura.numero} del ${formattaData(doc.fattura.data)}`] : null,
    doc.dataPagamento ? ["Pagata il", formattaData(doc.dataPagamento)] : null,
  ].filter(Boolean);

  svuota(contenitore,
    intestazionePagina(`Preventivo ${doc.numero}`, doc.cliente?.nome || "", etichettaStato(doc.stato, STATI)),
    h("div", { class: "griglia-documento" },
      h("div", {},
        h("section", { class: "riquadro" },
          h("h2", {}, "Azioni"),
          azioni.length ? h("div", { class: "azioni-riga" }, azioni) : null,
          h("div", { class: "pdf-documento" },
            pulsantiPdf("preventivo", "PDF del preventivo"),
            doc.fattura ? pulsantiPdf("fattura", `PDF della fattura ${doc.fattura.numero}`) : null),
          doc.fattura ? h("p", { class: "nota-cortesia" }, "La fattura in PDF e' una copia di cortesia: la fattura valida ai fini fiscali e' quella elettronica inviata allo SdI con il tuo gestionale o il portale “Fatture e Corrispettivi”.") : null,
          h("div", { class: "azioni-riga azioni-secondarie" }, altre)),
        h("section", { class: "riquadro" },
          h("h2", {}, "Voci"),
          h("ul", { class: "elenco-voci-lettura" }, doc.voci.map((v) =>
            h("li", {},
              h("span", { class: "voce-lettura-descrizione" }, v.descrizione),
              h("span", { class: "voce-lettura-dettagli cifra" },
                `${formattaQuantita(v.quantita)} × ${formattaEuro(v.prezzoCent)}${doc.mittente?.regime === "forfettario" ? "" : ` · IVA ${v.aliquota}%`}`)))),
          doc.note ? h("div", { class: "note-documento" }, h("h3", {}, "Note"), h("p", {}, doc.note)) : null)),
      h("div", {},
        h("section", { class: "riquadro" },
          h("h2", {}, "Importi del preventivo"),
          pannelloRiepilogo(calcoloPreventivo, doc.mittente)),
        doc.fattura
          ? h("section", { class: "riquadro" },
            h("h2", {}, `Importi della fattura ${doc.fattura.numero}`),
            pannelloRiepilogo(calcolaFattura(doc), doc.mittente))
          : null,
        h("section", { class: "riquadro" },
          h("h2", {}, "Cliente e date"),
          h("dl", { class: "elenco-dati" },
            [["Cliente", doc.cliente?.nome], ["P.IVA / C.F.", doc.cliente?.piva], ["Indirizzo", doc.cliente?.indirizzo], ["Email", doc.cliente?.email], ...date]
              .filter(([, v]) => v)
              .map(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])),
          doc.fattureAnnullate?.length
            ? h("div", {}, h("h3", {}, "Fatture annullate"),
              h("ul", { class: "elenco-semplice" }, doc.fattureAnnullate.map((f) => h("li", {}, `${f.numero} del ${formattaData(f.data)} (annullata il ${formattaData(f.annullataIl)})`))))
            : null))),
  );
}

/** Finestra di emissione della fattura, con sconto facoltativo. */
function apriFinestraFattura(doc, ricarica) {
  return finestra("Emetti fattura", (chiudi) => {
    const tipo = selezione({ nessuno: "Nessuno sconto", percentuale: "Sconto in percentuale", importo: "Sconto in euro" }, "nessuno");
    const valore = input({ inputmode: "decimal", placeholder: "0", disabled: true });
    const riepilogo = h("div", {});
    const corpo = h("div", {});

    const leggiSconto = () => {
      if (tipo.value === "nessuno") return { sconto: null };
      const testo = valore.value.trim();
      if (!testo) return { sconto: null };
      if (tipo.value === "percentuale") {
        const p = Number(testo.replace(",", "."));
        if (!(p > 0 && p <= 100)) return { errore: "Percentuale tra 0 e 100." };
        return { sconto: { tipo: "percentuale", valore: p } };
      }
      const cent = leggiImporto(testo);
      if (cent === null || cent <= 0) return { errore: "Importo non valido (es. 50 oppure 50,00)." };
      return { sconto: { tipo: "importo", valore: cent } };
    };
    const aggiorna = () => {
      valore.disabled = tipo.value === "nessuno";
      const { sconto, errore } = leggiSconto();
      mostraErrori(corpo, errore ? { sconto: errore } : {});
      if (errore) valore.focus();
      svuota(riepilogo, pannelloRiepilogo(calcolaDocumento(doc, { sconto }), doc.mittente));
    };
    tipo.addEventListener("change", aggiorna);
    valore.addEventListener("input", () => {
      const { sconto } = leggiSconto();
      svuota(riepilogo, pannelloRiepilogo(calcolaDocumento(doc, { sconto }), doc.mittente));
    });
    const bottone = h("button", { type: "button", class: "bottone bottone-primario" }, "Emetti fattura");
    bottone.addEventListener("click", () => conAttesa(bottone, async () => {
      const { sconto, errore } = leggiSconto();
      if (errore) return mostraErrori(corpo, { sconto: errore });
      const aggiornato = await db.emettiFattura(doc.id, sconto, oggiISO());
      notifica(`Fattura ${aggiornato.fattura.numero} emessa.`);
      chiudi(true);
      await ricarica();
    }));
    aggiorna();
    svuota(corpo,
      h("p", {}, "Il numero della fattura viene assegnato in automatico (progressivo dell'anno) e la data e' quella di oggi."),
      h("div", { class: "riga-campi" }, campo("Sconto", tipo), campo("Valore", valore, { chiave: "sconto" })),
      riepilogo,
      h("div", { class: "azioni-finestra" },
        h("button", { type: "button", class: "bottone bottone-secondario", onclick: () => chiudi(false) }, "Annulla"),
        bottone));
    return corpo;
  });
}
