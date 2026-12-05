import "fake-indexeddb/auto";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as db from "../../app/js/db.js";
import { PROFILO_VUOTO } from "../../app/js/modello.js";

async function svuota() {
  db.chiudi();
  await new Promise((ok, ko) => {
    const r = indexedDB.deleteDatabase(db.NOME_DB);
    r.onsuccess = ok;
    r.onerror = ko;
  });
}

const nuovoDoc = (numero = "2026-001", extra = {}) => ({
  numero,
  data: "2026-12-05",
  validitaGiorni: 30,
  note: "",
  mittente: { ...PROFILO_VUOTO, nome: "Studio Prova" },
  cliente: { nome: "Cliente Srl" },
  voci: [{ descrizione: "Consulenza", quantita: 2, prezzoCent: 5000, aliquota: 22 }],
  ...extra,
});

beforeEach(svuota);

test("salva e rilegge un preventivo; numero duplicato rifiutato (anche con maiuscole diverse)", async () => {
  const p = await db.salvaPreventivo(nuovoDoc("2026-A1"));
  assert.equal(p.stato, "emesso");
  assert.equal((await db.ottieniPreventivo(p.id)).cliente.nome, "Cliente Srl");
  await assert.rejects(db.salvaPreventivo(nuovoDoc("2026-a1")), (e) => e instanceof db.ErroreValidazione && /gia'/.test(e.errori.numero));
});

test("dati non validi non vengono salvati", async () => {
  await assert.rejects(db.salvaPreventivo(nuovoDoc("X", { data: "05/12/2026" })), db.ErroreValidazione);
  assert.equal((await db.elencoPreventivi()).length, 0);
});

test("8 emissioni simultanee della stessa fattura: un solo numero, contatore a 1", async () => {
  const p = await db.salvaPreventivo(nuovoDoc());
  const risultati = await Promise.all(Array.from({ length: 8 }, () => db.emettiFattura(p.id, null, "2026-12-05")));
  assert.deepEqual([...new Set(risultati.map((r) => r.fattura.numero))], ["FT-2026-001"]);
  const altro = await db.salvaPreventivo(nuovoDoc("2026-002"));
  assert.equal((await db.emettiFattura(altro.id, null, "2026-12-05")).fattura.numero, "FT-2026-002");
});

test("la fattura blocca modifica ed eliminazione; l'annullamento conserva il numero", async () => {
  const p = await db.salvaPreventivo(nuovoDoc());
  const f = await db.emettiFattura(p.id, { tipo: "percentuale", valore: 10 }, "2026-12-05");
  assert.equal(f.stato, "fatturato");
  assert.equal(f.dataAccettazione, "2026-12-05");
  assert.deepEqual(f.fattura.sconto, { tipo: "percentuale", valore: 10 });
  await assert.rejects(db.salvaPreventivo({ ...f, voci: [{ descrizione: "Altro", quantita: 1, prezzoCent: 1, aliquota: 22 }] }), /fatturato/);
  await assert.rejects(db.eliminaPreventivo(p.id), /eliminare/);

  const pagato = await db.cambiaStato(p.id, "paga");
  assert.equal(pagato.stato, "pagato");
  await assert.rejects(db.annullaFattura(p.id), /pagata/);
  await db.cambiaStato(p.id, "annullaPagamento");

  const annullato = await db.annullaFattura(p.id, "2026-12-06");
  assert.equal(annullato.stato, "accettato");
  assert.equal(annullato.fattureAnnullate[0].numero, "FT-2026-001");
  await assert.rejects(db.eliminaPreventivo(p.id), /eliminare/);
  const nuova = await db.emettiFattura(p.id, null, "2026-12-07");
  assert.equal(nuova.fattura.numero, "FT-2026-002");
});

test("la numerazione delle fatture riparte da 1 ogni anno", async () => {
  const a = await db.salvaPreventivo(nuovoDoc("A"));
  const b = await db.salvaPreventivo(nuovoDoc("B"));
  assert.equal((await db.emettiFattura(a.id, null, "2026-12-31")).fattura.numero, "FT-2026-001");
  assert.equal((await db.emettiFattura(b.id, null, "2027-01-01")).fattura.numero, "FT-2027-001");
});

test("transizioni di stato non ammesse vengono rifiutate", async () => {
  const p = await db.salvaPreventivo(nuovoDoc());
  await assert.rejects(db.cambiaStato(p.id, "paga"));
  assert.equal((await db.cambiaStato(p.id, "accetta")).stato, "accettato");
});

test("clienti: validazione, ricerca, eliminazione senza toccare i documenti", async () => {
  await assert.rejects(db.salvaCliente({ nome: "Rossi", piva: "123" }), db.ErroreValidazione);
  const c = await db.salvaCliente({ nome: "Mario Rossi", piva: "RSSMRA85T10A562S", email: "mario@example.com" });
  assert.equal((await db.elencoClienti("mario")).length, 1);
  const p = await db.salvaPreventivo(nuovoDoc("2026-001", { cliente: { id: c.id, nome: "Mario Rossi" } }));
  await db.eliminaCliente(c.id);
  assert.equal((await db.ottieniPreventivo(p.id)).cliente.nome, "Mario Rossi");
});

test("profilo: validazione IBAN e salvataggio", async () => {
  await assert.rejects(db.salvaProfilo({ nome: "X", iban: "IT00 1234" }), db.ErroreValidazione);
  const p = await db.salvaProfilo({ nome: "Studio", iban: "it60x0542811101000000123456" });
  assert.equal(p.iban, "IT60 X054 2811 1010 0000 0123 456");
  assert.equal((await db.leggiProfilo()).nome, "Studio");
});

test("backup: esporta, cancella tutto, reimporta identico; rifiuta file non validi", async () => {
  await db.salvaProfilo({ nome: "Studio" });
  await db.salvaCliente({ nome: "Cliente" });
  const p = await db.salvaPreventivo(nuovoDoc());
  await db.emettiFattura(p.id, null, "2026-12-05");
  const backup = await db.esportaBackup();
  await db.cancellaTutto();
  assert.equal((await db.elencoPreventivi()).length, 0);

  assert.deepEqual(await db.importaBackup(JSON.parse(JSON.stringify(backup))), { clienti: 1, preventivi: 1 });
  const ripristinato = (await db.elencoPreventivi())[0];
  assert.equal(ripristinato.fattura.numero, "FT-2026-001");
  const altro = await db.salvaPreventivo(nuovoDoc("2026-002"));
  assert.equal((await db.emettiFattura(altro.id, null, "2026-12-05")).fattura.numero, "FT-2026-002");

  await assert.rejects(db.importaBackup({ formato: "altro" }), /non e' un backup/);
  const doppio = JSON.parse(JSON.stringify(backup));
  doppio.dati.preventivi.push({ ...doppio.dati.preventivi[0], id: 99 });
  await assert.rejects(db.importaBackup(doppio), /stesso numero/);
});

test("diagnostica: registro limitato e svuotabile", async () => {
  for (let i = 0; i < 205; i++) await db.registraErrore(`errore ${i}`);
  const errori = await db.elencoErrori();
  assert.equal(errori.length, 200);
  assert.equal(errori[0].messaggio, "errore 204");
  await db.svuotaErrori();
  assert.equal((await db.elencoErrori()).length, 0);
});
