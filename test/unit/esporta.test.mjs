import { test } from "node:test";
import assert from "node:assert/strict";
import { zipSync, unzipSync, strFromU8 } from "fflate";
import { creaCsv, creaXlsx } from "../../app/js/esporta.js";
import { PROFILO_VUOTO } from "../../app/js/modello.js";

const documenti = [
  {
    numero: "2026-001",
    data: "2026-12-05",
    stato: "fatturato",
    mittente: { ...PROFILO_VUOTO, nome: "Studio" },
    cliente: { nome: '=HYPERLINK("http://x","clic") & <script>', piva: "+39 123" },
    applicaRitenuta: false,
    voci: [{ descrizione: "A", quantita: 1, prezzoCent: 100050, aliquota: 22 }],
    fattura: { numero: "FT-2026-001", data: "2026-12-06", sconto: null },
    dataPagamento: null,
  },
];

test("CSV: separatore ;, BOM, importi italiani, formule neutralizzate", () => {
  const csv = creaCsv(documenti);
  assert.ok(csv.startsWith("﻿Numero preventivo;Data;"));
  const riga = csv.split("\r\n")[1];
  assert.match(riga, /^2026-001;05\/12\/2026;"'=HYPERLINK/);
  assert.match(riga, /;'\+39 123;/);
  assert.match(riga, /;1000,5;220,11;1220,61;0;1220,61;FT-2026-001;06\/12\/2026;$/);
});

test("XLSX: struttura valida, numeri come numeri, testo con formule disinnescato e XML escapato", () => {
  const file = unzipSync(creaXlsx(documenti, zipSync));
  for (const nome of ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml"]) {
    assert.ok(file[nome], `manca ${nome}`);
  }
  const foglio = strFromU8(file["xl/worksheets/sheet1.xml"]);
  assert.match(foglio, /<c r="F2" s="2"><v>1000\.50<\/v><\/c>/);
  assert.match(foglio, /<c r="B2" s="3"><v>46361<\/v><\/c>/); // 05/12/2026 come data Excel
  assert.match(foglio, /'=HYPERLINK\(&quot;http:\/\/x&quot;,&quot;clic&quot;\) &amp; &lt;script&gt;/);
  assert.doesNotMatch(foglio, /<script>/);
});

test("XLSX con storico vuoto: solo intestazione", () => {
  const foglio = strFromU8(unzipSync(creaXlsx([], zipSync))["xl/worksheets/sheet1.xml"]);
  assert.match(foglio, /<dimension ref="A1:M1"\/>/);
});
