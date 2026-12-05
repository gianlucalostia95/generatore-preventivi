/**
 * Generazione dei PDF (preventivo e fattura di cortesia) con jsPDF e il
 * plugin AutoTable.
 *
 * Le librerie vengono passate dall'esterno ({ jsPDF, autoTable }), cosi' lo
 * stesso codice gira nel browser (librerie caricate come script) e nei test
 * con Node.
 *
 * - Le descrizioni lunghe vanno a capo e la tabella continua sulle pagine
 *   successive ripetendo l'intestazione.
 * - I caratteri sono quelli della codifica WinAnsi dei font standard PDF:
 *   lettere accentate, "€", apostrofi e virgolette tipografiche, trattini.
 *   Gli altri caratteri vengono semplificati (es. lettere accentate rare) o
 *   sostituiti, mai lasciati come simboli illeggibili.
 */
import {
  TIPI_CASSA,
  aggiungiGiorni,
  calcolaDocumento,
  calcolaFattura,
  formattaData,
  formattaEuro,
  formattaPercentuale,
  formattaQuantita,
} from "./modello.js";

export const NOTA_FATTURA_DI_CORTESIA =
  "Documento di cortesia privo di valore fiscale: non sostituisce la fattura elettronica trasmessa tramite il Sistema di Interscambio (SdI).";

// Caratteri della codifica Windows-1252 oltre a Latin-1 (supportati dai font standard).
const EXTRA_WINANSI = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
const SOSTITUZIONI = {
  "‐": "-", "‑": "-", "‒": "-", "−": "-",
  "′": "'", "″": '"', "­": "",
  "→": "->", "←": "<-", "≤": "<=", "≥": ">=", "≠": "!=",
  "•": "•", "●": "•", "✓": "v", "✔": "v",
  "ł": "l", "Ł": "L", "đ": "d", "Đ": "D", "ħ": "h", "ı": "i", "ŧ": "t",
  "\t": " ",
};

/** Rende un testo stampabile con i font standard PDF. */
export function testoPdf(valore) {
  let s = String(valore ?? "").replace(/\r\n?/g, "\n");
  let risultato = "";
  for (const carattere of s) {
    const codice = carattere.codePointAt(0);
    if (carattere === "\n" || (codice >= 0x20 && codice <= 0x7e) || (codice >= 0xa0 && codice <= 0xff) || EXTRA_WINANSI.has(carattere)) {
      risultato += carattere;
    } else if (carattere in SOSTITUZIONI) {
      risultato += SOSTITUZIONI[carattere];
    } else {
      // Lettere con segni diacritici non disponibili (es. "ő", "ł"): lettera base.
      const base = carattere.normalize("NFKD").replace(/[̀-ͯ]/g, "");
      risultato += base && [...base].every((c) => c.codePointAt(0) <= 0xff) ? base : "?";
    }
  }
  return risultato;
}

const COLORE_TESTO = [33, 37, 41];
const COLORE_TENUE = [110, 117, 124];
const COLORE_LINEA = [205, 210, 214];
const COLORE_ACCENTO = [15, 107, 76];
const MARGINE = 16;

function dettagliMittente(m) {
  const righe = [];
  if (m.piva) righe.push(/^\d{11}$|^IT/i.test(m.piva) ? `P.IVA ${m.piva}` : `C.F./P.IVA ${m.piva}`);
  if (m.indirizzo) righe.push(m.indirizzo);
  if (m.contatti) righe.push(m.contatti);
  if (m.email) righe.push(m.email);
  return righe;
}

/**
 * Crea il PDF e lo restituisce come ArrayBuffer.
 * @param {{jsPDF: Function, autoTable: Function}} lib
 * @param {object} documento il preventivo salvato
 * @param {"preventivo"|"fattura"} tipo
 */
export function creaPdf(lib, documento, tipo = "preventivo") {
  const { jsPDF, autoTable } = lib;
  const fattura = tipo === "fattura";
  if (fattura && !documento.fattura) throw new Error("Il preventivo non ha una fattura emessa.");
  const calcolo = fattura ? calcolaFattura(documento) : calcolaDocumento(documento);
  const m = documento.mittente;
  const c = documento.cliente;

  const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const larghezza = pdf.internal.pageSize.getWidth();
  const altezza = pdf.internal.pageSize.getHeight();
  const destra = larghezza - MARGINE;
  const fondoUtile = altezza - (fattura ? 24 : 18);
  pdf.setProperties({
    title: `${fattura ? "Fattura" : "Preventivo"} ${fattura ? documento.fattura.numero : documento.numero}`,
    subject: testoPdf(c.nome),
    author: testoPdf(m.nome),
    creator: "Generatore di Preventivi",
  });
  pdf.setTextColor(...COLORE_TESTO);
  pdf.setLineHeightFactor(1.25);

  const scrivi = (testo, x, y, opzioni = {}) => pdf.text(testoPdf(testo), x, y, opzioni);
  const aCapo = (testo, larghezzaMax) => pdf.splitTextToSize(testoPdf(testo), larghezzaMax);
  const altezzaRighe = (n, dimensione) => n * dimensione * 0.3528 * 1.25;
  let y = MARGINE + 4;

  const assicuraSpazio = (necessario) => {
    if (y + necessario > fondoUtile) {
      pdf.addPage();
      y = MARGINE + 4;
    }
  };

  // --- Intestazione: mittente a sinistra, estremi del documento a destra ---
  const larghezzaSinistra = (larghezza - 2 * MARGINE) * 0.56;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(15);
  const nomeRighe = aCapo(m.nome, larghezzaSinistra);
  pdf.text(nomeRighe, MARGINE, y);
  let ySinistra = y + altezzaRighe(nomeRighe.length, 15);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.setTextColor(...COLORE_TENUE);
  for (const riga of dettagliMittente(m)) {
    const righe = aCapo(riga, larghezzaSinistra);
    pdf.text(righe, MARGINE, ySinistra);
    ySinistra += altezzaRighe(righe.length, 9);
  }
  pdf.setTextColor(...COLORE_TESTO);

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(17);
  pdf.setTextColor(...COLORE_ACCENTO);
  scrivi(fattura ? "FATTURA" : "PREVENTIVO", destra, y, { align: "right" });
  pdf.setTextColor(...COLORE_TESTO);
  let yDestra = y + 6;
  pdf.setFontSize(9.5);
  const estremi = fattura
    ? [
        ["Numero", documento.fattura.numero],
        ["Data", formattaData(documento.fattura.data)],
        ["Rif. preventivo", `${documento.numero} del ${formattaData(documento.data)}`],
      ]
    : [
        ["Numero", documento.numero],
        ["Data", formattaData(documento.data)],
        ...(documento.validitaGiorni > 0 ? [["Valido fino al", formattaData(aggiungiGiorni(documento.data, documento.validitaGiorni))]] : []),
      ];
  for (const [etichetta, valore] of estremi) {
    pdf.setFont("helvetica", "normal");
    pdf.setTextColor(...COLORE_TENUE);
    scrivi(`${etichetta}:`, destra - 42, yDestra, { align: "right" });
    pdf.setFont("helvetica", "bold");
    pdf.setTextColor(...COLORE_TESTO);
    const righe = aCapo(valore, 40);
    pdf.text(righe, destra, yDestra, { align: "right" });
    yDestra += altezzaRighe(righe.length, 9.5) + 0.6;
  }
  y = Math.max(ySinistra, yDestra) + 6;

  // --- Destinatario ---
  pdf.setDrawColor(...COLORE_LINEA);
  pdf.setLineWidth(0.3);
  pdf.line(MARGINE, y - 3, destra, y - 3);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8.5);
  pdf.setTextColor(...COLORE_TENUE);
  scrivi("DESTINATARIO", MARGINE, y + 2);
  pdf.setTextColor(...COLORE_TESTO);
  y += 7;
  pdf.setFontSize(10.5);
  const righeNome = aCapo(c.nome, larghezza - 2 * MARGINE);
  pdf.text(righeNome, MARGINE, y);
  y += altezzaRighe(righeNome.length, 10.5);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9.5);
  const datiCliente = [c.indirizzo, c.piva ? (/^\d{11}$|^IT/i.test(c.piva) ? `P.IVA ${c.piva}` : `C.F./P.IVA ${c.piva}`) : "", c.email].filter(Boolean);
  for (const riga of datiCliente) {
    const righe = aCapo(riga, larghezza - 2 * MARGINE);
    pdf.text(righe, MARGINE, y);
    y += altezzaRighe(righe.length, 9.5);
  }
  y += 4;

  // --- Tabella delle voci (con a capo automatico e salto pagina) ---
  const forfettario = calcolo.forfettario;
  autoTable(pdf, {
    startY: y,
    margin: { left: MARGINE, right: MARGINE, bottom: fattura ? 26 : 20 },
    head: [["Descrizione", "Q.tà", "Prezzo unitario", "IVA", "Importo"]],
    body: calcolo.righe.map((r) => [
      testoPdf(r.descrizione),
      formattaQuantita(r.quantita),
      formattaEuro(r.prezzoCent),
      forfettario ? "—" : formattaPercentuale(r.aliquota),
      formattaEuro(r.totaleCent),
    ]),
    theme: "grid",
    showHead: "everyPage",
    rowPageBreak: "avoid",
    styles: { font: "helvetica", fontSize: 9, cellPadding: { top: 2, bottom: 2, left: 2.2, right: 2.2 }, textColor: COLORE_TESTO, lineColor: COLORE_LINEA, lineWidth: 0.2, overflow: "linebreak", valign: "top" },
    headStyles: { fillColor: [236, 240, 238], textColor: COLORE_TESTO, fontStyle: "bold" },
    columnStyles: {
      0: { cellWidth: "auto" },
      1: { cellWidth: 16, halign: "right" },
      2: { cellWidth: 30, halign: "right" },
      3: { cellWidth: 14, halign: "center" },
      4: { cellWidth: 30, halign: "right" },
    },
    didParseCell: (dati) => {
      if (dati.section === "head" && dati.column.index > 0) dati.cell.styles.halign = dati.column.index === 3 ? "center" : "right";
    },
  });
  y = pdf.lastAutoTable.finalY + 6;

  // --- Riepilogo degli importi ---
  const righeRiepilogo = [];
  const aggiungi = (etichetta, valore, opzioni = {}) => righeRiepilogo.push({ etichetta, valore, ...opzioni });
  if (calcolo.scontoCent > 0) {
    aggiungi("Totale voci", formattaEuro(calcolo.lordoCent));
    const s = documento.fattura?.sconto;
    aggiungi(s?.tipo === "percentuale" ? `Sconto ${formattaPercentuale(s.valore)}` : "Sconto", `-${formattaEuro(calcolo.scontoCent)}`);
  }
  if (calcolo.cassa) {
    aggiungi(forfettario ? "Totale prestazioni" : "Imponibile prestazioni", formattaEuro(calcolo.imponibileServiziCent));
    aggiungi(`${TIPI_CASSA[calcolo.cassa.tipo]} ${formattaPercentuale(calcolo.cassa.percentuale)}`, formattaEuro(calcolo.cassa.importoCent));
  }
  if (forfettario) {
    aggiungi("Totale operazioni non soggette a IVA", formattaEuro(calcolo.imponibileCent));
  } else {
    aggiungi("Imponibile", formattaEuro(calcolo.imponibileCent));
    for (const r of calcolo.riepilogoIva) {
      aggiungi(r.aliquota === 0 ? `IVA 0% su ${formattaEuro(r.imponibileCent)}` : `IVA ${formattaPercentuale(r.aliquota)} su ${formattaEuro(r.imponibileCent)}`, formattaEuro(r.impostaCent));
    }
  }
  if (calcolo.bolloCent) aggiungi("Imposta di bollo", formattaEuro(calcolo.bolloCent));
  aggiungi("Totale documento", formattaEuro(calcolo.totaleDocumentoCent), { grassetto: true, linea: true });
  if (calcolo.ritenuta) {
    aggiungi(`Ritenuta d'acconto ${formattaPercentuale(calcolo.ritenuta.percentuale)}`, `-${formattaEuro(calcolo.ritenuta.importoCent)}`);
    aggiungi("Netto a pagare", formattaEuro(calcolo.nettoAPagareCent), { grassetto: true, grande: true, linea: true });
  }

  const larghezzaRiepilogo = 92;
  const xEtichette = destra - larghezzaRiepilogo;
  assicuraSpazio(righeRiepilogo.length * 6 + 6);
  for (const r of righeRiepilogo) {
    if (r.linea) {
      pdf.setDrawColor(...COLORE_TESTO);
      pdf.setLineWidth(0.35);
      pdf.line(xEtichette, y - 4, destra, y - 4);
      y += 1;
    }
    pdf.setFont("helvetica", r.grassetto ? "bold" : "normal");
    pdf.setFontSize(r.grande ? 12 : r.grassetto ? 11 : 9.5);
    scrivi(r.etichetta, xEtichette, y);
    scrivi(r.valore, destra, y, { align: "right" });
    y += r.grande ? 7 : 5.6;
  }
  y += 4;

  // --- Testi finali: diciture, note, pagamento, accettazione ---
  const blocco = (titolo, testo, opzioni = {}) => {
    if (!testo) return;
    pdf.setFontSize(opzioni.dimensione || 9);
    const righe = aCapo(testo, larghezza - 2 * MARGINE);
    assicuraSpazio((titolo ? 5 : 0) + altezzaRighe(Math.min(righe.length, 3), opzioni.dimensione || 9) + 2);
    if (titolo) {
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(9);
      scrivi(titolo, MARGINE, y);
      y += 4.6;
    }
    pdf.setFont("helvetica", opzioni.corsivo ? "italic" : "normal");
    pdf.setFontSize(opzioni.dimensione || 9);
    if (opzioni.tenue) pdf.setTextColor(...COLORE_TENUE);
    for (const riga of righe) {
      assicuraSpazio(altezzaRighe(1, opzioni.dimensione || 9));
      pdf.text(riga, MARGINE, y);
      y += altezzaRighe(1, opzioni.dimensione || 9);
    }
    pdf.setTextColor(...COLORE_TESTO);
    y += 4;
  };

  if (forfettario) blocco("", m.dicituraForfettario, { dimensione: 8.5, corsivo: true, tenue: true });
  blocco("Note", documento.note);
  if (m.iban) {
    blocco("Modalità di pagamento", `Bonifico bancario intestato a ${m.nome}\nIBAN: ${m.iban}`);
  }
  if (!fattura) {
    assicuraSpazio(22);
    y += 6;
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(9);
    scrivi("Per accettazione (data, timbro e firma del cliente)", destra - 80, y);
    pdf.setDrawColor(...COLORE_TESTO);
    pdf.setLineWidth(0.25);
    pdf.line(destra - 80, y + 12, destra, y + 12);
  }

  // --- Piè di pagina su ogni pagina ---
  const pagine = pdf.getNumberOfPages();
  for (let i = 1; i <= pagine; i++) {
    pdf.setPage(i);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.5);
    pdf.setTextColor(...COLORE_TENUE);
    if (pagine > 1) scrivi(`Pagina ${i} di ${pagine}`, destra, altezza - 8, { align: "right" });
    if (fattura) {
      pdf.setDrawColor(...COLORE_LINEA);
      pdf.setLineWidth(0.2);
      pdf.line(MARGINE, altezza - 19, destra, altezza - 19);
      pdf.setFont("helvetica", "italic");
      pdf.setFontSize(7.5);
      pdf.setTextColor(130, 130, 130);
      pdf.text(aCapo(NOTA_FATTURA_DI_CORTESIA, larghezza - 2 * MARGINE - 30), larghezza / 2, altezza - 14.5, { align: "center" });
    }
    pdf.setTextColor(...COLORE_TESTO);
  }

  return pdf.output("arraybuffer");
}

export function nomeFilePdf(documento, tipo) {
  const numero = tipo === "fattura" ? documento.fattura.numero : documento.numero;
  const pulito = String(numero).replace(/[^\p{L}\p{N}\-_.]+/gu, "_");
  return `${tipo}_${pulito}.pdf`;
}
