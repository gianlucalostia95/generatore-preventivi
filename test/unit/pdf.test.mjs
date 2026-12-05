import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { creaPdf, nomeFilePdf, testoPdf, NOTA_FATTURA_DI_CORTESIA } from "../../app/js/pdf.js";
import { PROFILO_VUOTO } from "../../app/js/modello.js";

const lib = { jsPDF, autoTable };
// Con PDF_ESEMPI=cartella i PDF generati vengono salvati per il controllo visivo.
const cartellaEsempi = process.env.PDF_ESEMPI || mkdtempSync(join(tmpdir(), "pdf-"));
mkdirSync(cartellaEsempi, { recursive: true });

let pdftotextDisponibile = true;
function testoDelPdf(buffer, nome) {
  const percorso = join(cartellaEsempi, nome);
  writeFileSync(percorso, Buffer.from(buffer));
  try {
    return execFileSync("pdftotext", ["-layout", percorso, "-"], { encoding: "utf8" });
  } catch {
    pdftotextDisponibile = false;
    return null;
  }
}

const mittente = {
  ...PROFILO_VUOTO,
  nome: "Impianti Sole S.r.l. – Energia rinnovabile",
  piva: "00743110157",
  indirizzo: "Via Roma 12, 20121 Milano (MI)",
  contatti: "Tel. 02 1234567",
  email: "info@impiantisole.example",
  iban: "IT60 X054 2811 1010 0000 0123 456",
};
const base = {
  numero: "2026-014",
  data: "2026-12-05",
  validitaGiorni: 30,
  stato: "emesso",
  mittente,
  cliente: { nome: "Condominio “Il Glicine” – Amministrazione", indirizzo: "Corso Italia 45, 10121 Torino (TO)", piva: "RSSMRA85T10A562S", email: "amm@bianchi.example" },
  note: "Pagamento: 50% all’accettazione, saldo alla consegna. Tempi: 3–4 settimane.",
  voci: [
    {
      descrizione:
        "L’installazione “chiavi in mano” dell’impianto fotovoltaico da 6 kW comprensiva di inverter ibrido, staffe in alluminio, cablaggi, quadro elettrico e pratica GSE (dichiarazione di conformità inclusa)",
      quantita: 1,
      prezzoCent: 980000,
      aliquota: 10,
    },
    { descrizione: "Manodopera – 2 tecnici", quantita: 16, prezzoCent: 3500, aliquota: 22 },
    { descrizione: "Batteria d’accumulo 5 kWh ő ł 😀", quantita: 1, prezzoCent: 320050, aliquota: 22 },
  ],
};

test("testoPdf: conserva i caratteri tipografici, semplifica o sostituisce gli altri", () => {
  assert.equal(testoPdf("L’“prova” – € à"), "L’“prova” – € à");
  assert.equal(testoPdf("ő ł → 😀"), "o l -> ?");
});

test("preventivo: descrizioni lunghe a capo, caratteri corretti, importi italiani", (t) => {
  const testo = testoDelPdf(creaPdf(lib, base, "preventivo"), "preventivo.pdf");
  if (testo === null) return t.skip("pdftotext non disponibile");
  assert.match(testo, /PREVENTIVO/);
  assert.match(testo, /L’installazione “chiavi in mano”/);
  assert.match(testo, /conformità inclusa\)/); // ultima riga della stessa cella
  assert.match(testo, /9\.800,00 €/);
  assert.match(testo, /Valido fino al:\s+04\/01\/2027/);
  assert.match(testo, /Batteria d’accumulo 5 kWh o l \?/);
  assert.match(testo, /Per accettazione/);
  assert.doesNotMatch(testo, /di cortesia/);
});

test("documento lungo: piu' pagine con intestazione ripetuta e numeri di pagina", (t) => {
  const voci = Array.from({ length: 45 }, (_, i) => ({
    descrizione: `Voce ${i + 1}: ${"materiale di consumo e accessori vari ".repeat((i % 4) + 1)}`,
    quantita: (i % 3) + 0.5,
    prezzoCent: 1999 + i * 137,
    aliquota: [22, 10, 4][i % 3],
  }));
  const testo = testoDelPdf(creaPdf(lib, { ...base, voci }, "preventivo"), "lungo.pdf");
  if (testo === null) return t.skip("pdftotext non disponibile");
  assert.match(testo, /Pagina 1 di [2-9]/);
  assert.ok((testo.match(/Descrizione/g) || []).length >= 2, "intestazione della tabella ripetuta");
  assert.match(testo, /Voce 45:/);
});

test("fattura con sconto, rivalsa INPS, ritenuta e nota di cortesia su ogni pagina", (t) => {
  const fattura = {
    ...base,
    mittente: { ...mittente, cassaTipo: "rivalsa_inps", cassaPercentuale: 4 },
    applicaRitenuta: true,
    stato: "fatturato",
    fattura: { numero: "FT-2026-009", data: "2026-12-06", sconto: { tipo: "percentuale", valore: 5 } },
  };
  const testo = testoDelPdf(creaPdf(lib, fattura, "fattura"), "fattura.pdf");
  if (testo === null) return t.skip("pdftotext non disponibile");
  assert.match(testo, /FATTURA/);
  assert.match(testo, /FT-2026-009/);
  assert.match(testo, /Rif\. preventivo:\s+2026-014 del 05\/12\/2026/);
  assert.match(testo, /Sconto 5%/);
  assert.match(testo, /Rivalsa INPS/);
  assert.match(testo, /Ritenuta d’acconto 20%|Ritenuta d'acconto 20%/);
  assert.match(testo, /Netto a pagare/);
  assert.match(testo, /Documento di cortesia privo di valore fiscale/);
});

test("fattura in regime forfettario: niente IVA, dicitura di legge e bollo", (t) => {
  const forf = {
    ...base,
    mittente: { ...mittente, regime: "forfettario" },
    voci: [{ descrizione: "Consulenza grafica", quantita: 1, prezzoCent: 90000, aliquota: 0 }],
    fattura: { numero: "FT-2026-010", data: "2026-12-06", sconto: null },
  };
  const testo = testoDelPdf(creaPdf(lib, forf, "fattura"), "forfettario.pdf");
  if (testo === null) return t.skip("pdftotext non disponibile");
  assert.match(testo, /non soggette a IVA/);
  assert.match(testo, /Legge n\. 190\/2014/);
  assert.match(testo, /Imposta di bollo\s+2,00 €/);
  assert.match(testo, /Totale documento\s+902,00 €/);
  assert.doesNotMatch(testo, /IVA 22%/);
});

test("non si puo' creare il PDF di una fattura non emessa", () => {
  assert.throws(() => creaPdf(lib, base, "fattura"), /non ha una fattura/);
});

test("nome file sicuro anche con caratteri speciali nel numero", () => {
  assert.equal(nomeFilePdf({ numero: '2026/€"1' }, "preventivo"), "preventivo_2026_1.pdf");
  assert.equal(nomeFilePdf({ fattura: { numero: "FT-2026-001" } }, "fattura"), "fattura_FT-2026-001.pdf");
  assert.ok(NOTA_FATTURA_DI_CORTESIA.length > 20);
});

test.after(() => {
  if (!pdftotextDisponibile) console.log("# pdftotext non trovato: controlli sul testo dei PDF saltati");
});
