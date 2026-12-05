import { test } from "node:test";
import assert from "node:assert/strict";
import * as M from "../../app/js/modello.js";

const mittente = (extra = {}) => ({ ...M.PROFILO_VUOTO, nome: "Studio Prova", ...extra });
const voce = (prezzoEuro, quantita = 1, aliquota = 22, descrizione = "Voce") => ({
  descrizione,
  quantita,
  prezzoCent: Math.round(prezzoEuro * 100),
  aliquota,
});
const doc = (voci, extra = {}) => ({
  numero: "2026-001",
  data: "2026-12-05",
  validitaGiorni: 30,
  note: "",
  mittente: mittente(extra.mittente),
  cliente: { nome: "Cliente", piva: "", email: "", indirizzo: "", ...extra.cliente },
  voci,
  applicaRitenuta: extra.applicaRitenuta ?? false,
});

test("arrotondamento commerciale: 0,5 x 2,25 = 1,13 (non 1,12)", () => {
  assert.equal(M.totaleRigaCent({ quantita: 0.5, prezzoCent: 225 }), 113);
});

test("dividiArrotonda gestisce numeri enormi senza perdere precisione", () => {
  assert.equal(M.dividiArrotonda(10n ** 18n + 500n, 1000), 10 ** 15 + 1);
  assert.equal(M.dividiArrotonda(-5, 10), -1);
});

test("IVA calcolata sull'imponibile per aliquota, non riga per riga", () => {
  const r = M.calcolaDocumento(doc(Array.from({ length: 5 }, () => voce(1.02))));
  assert.equal(r.imponibileCent, 510);
  assert.equal(r.ivaCent, 112); // 5,10 x 22% = 1,122 -> 1,12 (riga per riga sarebbe 1,10)
  assert.equal(r.totaleDocumentoCent, 622);
});

test("aliquote multiple separate e ordinate", () => {
  const r = M.calcolaDocumento(doc([voce(100, 1, 22), voce(50, 2, 10), voce(400, 1, 4)]));
  assert.deepEqual(
    r.riepilogoIva.map((x) => [x.aliquota, x.imponibileCent, x.impostaCent]),
    [[22, 10000, 2200], [10, 10000, 1000], [4, 40000, 1600]],
  );
  assert.equal(r.totaleDocumentoCent, 60000 + 4800);
});

test("sconto percentuale ripartito sulle aliquote senza perdere centesimi", () => {
  const r = M.calcolaDocumento(doc([voce(33.33, 1, 22), voce(33.33, 1, 10), voce(33.34, 1, 4)]), {
    sconto: { tipo: "percentuale", valore: 10 },
  });
  assert.equal(r.scontoCent, 1000);
  assert.equal(r.imponibileCent, 9000);
  assert.equal(r.riepilogoIva.reduce((s, x) => s + x.imponibileCent, 0), 9000);
});

test("sconto a importo non supera mai il lordo", () => {
  const r = M.calcolaDocumento(doc([voce(10)]), { sconto: { tipo: "importo", valore: 999999 } });
  assert.equal(r.scontoCent, 1000);
  assert.equal(r.totaleDocumentoCent, 0);
});

test("rivalsa INPS 4% soggetta a IVA e a ritenuta", () => {
  const d = doc([voce(1000)], { mittente: { cassaTipo: "rivalsa_inps", cassaPercentuale: 4 }, applicaRitenuta: true });
  const r = M.calcolaDocumento(d);
  assert.equal(r.cassa.importoCent, 4000);
  assert.equal(r.imponibileCent, 104000);
  assert.equal(r.ivaCent, 22880);
  assert.equal(r.totaleDocumentoCent, 126880);
  assert.equal(r.ritenuta.importoCent, 20800); // 20% di (1000 + 40)
  assert.equal(r.nettoAPagareCent, 106080);
});

test("cassa professionale: non entra nella base della ritenuta", () => {
  const d = doc([voce(1000)], { mittente: { cassaTipo: "cassa_professionale", cassaPercentuale: 4 }, applicaRitenuta: true });
  const r = M.calcolaDocumento(d);
  assert.equal(r.ritenuta.importoCent, 20000);
});

test("regime forfettario: niente IVA, niente ritenuta, bollo sopra 77,47", () => {
  const d = doc([voce(500, 1, 22)], { mittente: { regime: "forfettario", cassaTipo: "rivalsa_inps", cassaPercentuale: 4 }, applicaRitenuta: true });
  const r = M.calcolaDocumento(d);
  assert.equal(r.forfettario, true);
  assert.equal(r.ivaCent, 0);
  assert.equal(r.riepilogoIva[0].aliquota, 0);
  assert.equal(r.ritenuta, null);
  assert.equal(r.bolloCent, 200);
  assert.equal(r.totaleDocumentoCent, 50000 + 2000 + 200);
});

test("bollo: non applicato sotto soglia o se disattivato", () => {
  assert.equal(M.calcolaDocumento(doc([voce(77.47, 1, 0)])).bolloCent, 0);
  assert.equal(M.calcolaDocumento(doc([voce(77.48, 1, 0)])).bolloCent, 200);
  assert.equal(M.calcolaDocumento(doc([voce(500, 1, 0)], { mittente: { bolloAutomatico: false } })).bolloCent, 0);
  assert.equal(M.calcolaDocumento(doc([voce(500, 1, 22)])).bolloCent, 0);
});

test("formattazione italiana di importi e quantita'", () => {
  assert.equal(M.formattaEuro(123456789), "1.234.567,89 €");
  assert.equal(M.formattaEuro(5), "0,05 €");
  assert.equal(M.formattaEuro(-1500), "-15,00 €");
  assert.equal(M.formattaQuantita(1.5), "1,5");
  assert.equal(M.formattaQuantita(1000), "1.000");
  assert.equal(M.formattaQuantita(0.125), "0,125");
});

test("lettura di importi scritti in vari modi", () => {
  assert.equal(M.leggiImporto("1.234,56"), 123456);
  assert.equal(M.leggiImporto("1234.56"), 123456);
  assert.equal(M.leggiImporto("1.234"), 123400);
  assert.equal(M.leggiImporto("12"), 1200);
  assert.equal(M.leggiImporto("12,5"), 1250);
  assert.equal(M.leggiImporto("€ 10"), 1000);
  assert.equal(M.leggiImporto("abc"), null);
  assert.equal(M.leggiImporto("1,234"), null);
  assert.equal(M.leggiQuantita("1,5"), 1.5);
  assert.equal(M.leggiQuantita("1,2345"), null);
});

test("date: validazione e scadenza", () => {
  assert.equal(M.dataValida("2026-02-29"), false);
  assert.equal(M.dataValida("2028-02-29"), true);
  assert.equal(M.dataValida("05/12/2026"), false);
  assert.equal(M.aggiungiGiorni("2026-12-20", 30), "2027-01-19");
  assert.equal(M.formattaData("2026-12-05"), "05/12/2026");
});

test("P.IVA, codice fiscale, IBAN", () => {
  assert.equal(M.partitaIvaItalianaValida("01234567890"), false);
  assert.equal(M.partitaIvaItalianaValida("00743110157"), true);
  assert.equal(M.erroreIdentificativoFiscale("IT00743110157"), null);
  assert.equal(M.erroreIdentificativoFiscale("DE123456789"), null);
  assert.equal(M.erroreIdentificativoFiscale("RSSMRA85T10A562S"), null);
  assert.notEqual(M.erroreIdentificativoFiscale("RSSMRA85T10A562X"), null);
  assert.notEqual(M.erroreIdentificativoFiscale("12345"), null);
  assert.equal(M.ibanValido("IT60 X054 2811 1010 0000 0123 456"), true);
  assert.equal(M.ibanValido("IT60 X054 2811 1010 0000 0123 457"), false);
});

test("validazione del preventivo: errori chiari sui campi", () => {
  const d = doc([{ descrizione: "", quantita: 0, prezzoCent: -100, aliquota: 1000 }]);
  d.data = "2026-13-01";
  d.validitaGiorni = 1e9;
  d.numero = "2026-001";
  const e = M.validaPreventivo(d, { numeriEsistenti: ["2026-001"] });
  assert.match(e.numero, /Esiste gia'/);
  assert.ok(e.data);
  assert.ok(e.validitaGiorni);
  assert.ok(e["voci.0.descrizione"]);
  assert.ok(e["voci.0.quantita"]);
  assert.ok(e["voci.0.prezzo"]);
  assert.ok(e["voci.0.aliquota"]);
});

test("validazione: documento corretto senza errori", () => {
  assert.deepEqual(M.validaPreventivo(doc([voce(100)])), {});
});

test("normalizzazione: voci vuote scartate, forfettario forza IVA 0", () => {
  const d = M.normalizzaPreventivo(doc([voce(100, 1, 22), { descrizione: " ", quantita: 1, prezzoCent: 0, aliquota: 22 }], { mittente: { regime: "forfettario" }, applicaRitenuta: true }));
  assert.equal(d.voci.length, 1);
  assert.equal(d.voci[0].aliquota, 0);
  assert.equal(d.applicaRitenuta, false);
});

test("stati: transizioni consentite e vietate", () => {
  const d = { stato: "emesso" };
  const a = M.cambiaStato(d, "accetta", "2026-12-05");
  assert.equal(a.stato, "accettato");
  assert.equal(a.dataAccettazione, "2026-12-05");
  assert.equal(M.cambiaStato(a, "annullaAccettazione").stato, "emesso");
  assert.throws(() => M.cambiaStato(d, "paga"));
  assert.throws(() => M.cambiaStato({ stato: "fatturato" }, "accetta"));
  assert.equal(M.cambiaStato({ stato: "fatturato" }, "paga", "2026-12-06").dataPagamento, "2026-12-06");
});

test("documenti fatturati non modificabili ne' eliminabili", () => {
  assert.equal(M.eModificabile({ fattura: { numero: "FT-2026-001" } }), false);
  assert.equal(M.eEliminabile({ fattura: null, fattureAnnullate: [{ numero: "FT-2026-001" }] }), false);
  assert.equal(M.eEliminabile({ fattura: null, fattureAnnullate: [] }), true);
});

test("numerazione: primo numero libero e formato fattura", () => {
  assert.equal(M.suggerisciNumeroPreventivo(2026, ["2026-001", "2026-003"]), "2026-002");
  assert.equal(M.formattaNumeroFattura(2026, 7), "FT-2026-007");
});

test("export: formule neutralizzate e CSV con separatore italiano", () => {
  assert.equal(M.testoSicuroPerFoglio('=HYPERLINK("x")'), `'=HYPERLINK("x")`);
  assert.equal(M.testoSicuroPerFoglio("Mario"), "Mario");
  assert.equal(M.rigaCsv(["a;b", 12.5, '=1+1', 'Dice "ciao"']), `"a;b";12,5;'=1+1;"Dice ""ciao"""`);
});
