/**
 * Esportazione dello storico in CSV (Excel italiano) ed Excel (.xlsx).
 *
 * Funzioni pure: ricevono i documenti (e, per l'xlsx, la funzione zipSync
 * di fflate) e restituiscono i byte del file. Ogni testo e' neutralizzato
 * contro le "formule" (=, +, -, @) che Excel eseguirebbe.
 */
import { calcolaDocumento, calcolaFattura, rigaCsv, testoSicuroPerFoglio, STATI } from "./modello.js";

const COLONNE = [
  ["Numero preventivo", "testo"],
  ["Data", "data"],
  ["Cliente", "testo"],
  ["P.IVA / C.F. cliente", "testo"],
  ["Stato", "testo"],
  ["Imponibile", "euro"],
  ["IVA", "euro"],
  ["Totale documento", "euro"],
  ["Ritenuta", "euro"],
  ["Netto a pagare", "euro"],
  ["Numero fattura", "testo"],
  ["Data fattura", "data"],
  ["Data pagamento", "data"],
];

/** Righe dello storico: [valore per colonna], importi in euro (numeri). */
export function righeStorico(documenti) {
  return documenti.map((d) => {
    const c = d.fattura ? calcolaFattura(d) : calcolaDocumento(d);
    return [
      d.numero,
      d.data,
      d.cliente?.nome || "",
      d.cliente?.piva || "",
      STATI[d.stato] || d.stato,
      c.imponibileCent / 100,
      c.ivaCent / 100,
      c.totaleDocumentoCent / 100,
      (c.ritenuta?.importoCent || 0) / 100,
      c.nettoAPagareCent / 100,
      d.fattura?.numero || "",
      d.fattura?.data || "",
      d.dataPagamento || "",
    ];
  });
}

const dataItaliana = (iso) => (iso ? iso.split("-").reverse().join("/") : "");

export function creaCsv(documenti) {
  const righe = righeStorico(documenti).map((r) =>
    r.map((v, i) => (COLONNE[i][1] === "data" ? dataItaliana(v) : COLONNE[i][1] === "euro" ? Number(v.toFixed(2)) : v)));
  // BOM iniziale: Excel riconosce l'UTF-8 (accenti e simbolo dell'euro).
  return "﻿" + [rigaCsv(COLONNE.map((c) => c[0])), ...righe.map(rigaCsv)].join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------------------
// XLSX minimale (un foglio, intestazione in grassetto, formati euro/data)
// ---------------------------------------------------------------------------
const xml = (s) =>
  String(s)
    // Caratteri di controllo non ammessi in XML 1.0
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function nomeColonna(indice) {
  let nome = "";
  for (let n = indice + 1; n > 0; n = Math.floor((n - 1) / 26)) nome = String.fromCharCode(65 + ((n - 1) % 26)) + nome;
  return nome;
}

/** Numero seriale di Excel per una data ISO (giorni dal 30/12/1899). */
function serialeExcel(iso) {
  const [a, m, g] = iso.split("-").map(Number);
  return Math.round((Date.UTC(a, m - 1, g) - Date.UTC(1899, 11, 30)) / 86_400_000);
}

function cella(riferimento, valore, tipo) {
  if (tipo === "euro" && typeof valore === "number") return `<c r="${riferimento}" s="2"><v>${valore.toFixed(2)}</v></c>`;
  if (tipo === "data" && valore) return `<c r="${riferimento}" s="3"><v>${serialeExcel(valore)}</v></c>`;
  if (valore === "" || valore === null || valore === undefined) return "";
  return `<c r="${riferimento}" t="inlineStr"><is><t xml:space="preserve">${xml(testoSicuroPerFoglio(valore))}</t></is></c>`;
}

export function creaXlsx(documenti, zipSync) {
  const righe = righeStorico(documenti);
  const intestazione = `<row r="1">${COLONNE.map((c, i) =>
    `<c r="${nomeColonna(i)}1" t="inlineStr" s="1"><is><t>${xml(c[0])}</t></is></c>`).join("")}</row>`;
  const corpo = righe
    .map((r, n) => `<row r="${n + 2}">${r.map((v, i) => cella(`${nomeColonna(i)}${n + 2}`, v, COLONNE[i][1])).join("")}</row>`)
    .join("");
  const larghezze = COLONNE.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c[1] === "testo" ? 22 : 14}" customWidth="1"/>`).join("");
  const ultima = `${nomeColonna(COLONNE.length - 1)}${Math.max(righe.length + 1, 1)}`;

  const testa = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const file = {
    "[Content_Types].xml": testa +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      "</Types>",
    "_rels/.rels": testa +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      "</Relationships>",
    "xl/workbook.xml": testa +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="Storico" sheetId="1" r:id="rId1"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": testa +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      "</Relationships>",
    "xl/styles.xml": testa +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;€&quot;"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>' +
      '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
      '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
      '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      "</styleSheet>",
    "xl/worksheets/sheet1.xml": testa +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      `<dimension ref="A1:${ultima}"/>` +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      `<cols>${larghezze}</cols><sheetData>${intestazione}${corpo}</sheetData></worksheet>`,
  };
  const codifica = new TextEncoder();
  return zipSync(Object.fromEntries(Object.entries(file).map(([nome, testo]) => [nome, codifica.encode(testo)])));
}

export function nomeFileEsportazione(estensione, oggi) {
  return `storico_preventivi_${oggi}.${estensione}`;
}
