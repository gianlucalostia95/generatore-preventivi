import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

// Ogni test parte da un archivio vuoto (contesto del browser nuovo) e
// fallisce se la pagina registra errori in console.
test.beforeEach(async ({ page }, info) => {
  const errori = [];
  page.on("pageerror", (e) => errori.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errori.push(m.text()); });
  info.errori = errori;
});
test.afterEach(async ({}, info) => {
  expect(info.errori, "errori nella console del browser").toEqual([]);
});

async function impostaProfilo(page, extra = async () => {}) {
  await page.goto("#/impostazioni");
  await page.getByLabel("Nome o ragione sociale").fill("Studio Rossi");
  await page.getByLabel("P.IVA o codice fiscale").fill("00743110157");
  await page.getByLabel("IBAN").fill("IT60X0542811101000000123456");
  await extra();
  await page.getByRole("button", { name: "Salva i miei dati" }).click();
  await expect(page.getByText("Dati salvati.")).toBeVisible();
}

async function creaPreventivo(page, { cliente = "Bianchi Srl", voci = [["Sito web", "1", "1.500"]] } = {}) {
  await page.goto("#/nuovo");
  await page.getByLabel("Nome o ragione sociale").fill(cliente);
  for (let i = 0; i < voci.length; i++) {
    if (i > 0) await page.getByRole("button", { name: "+ Aggiungi voce" }).click();
    const voce = page.locator("fieldset.voce").nth(i);
    await voce.getByLabel("Descrizione").fill(voci[i][0]);
    await voce.getByLabel("Quantita'").fill(voci[i][1]);
    await voce.getByLabel("Prezzo unitario (€)").fill(voci[i][2]);
  }
  await page.getByRole("button", { name: "Salva preventivo" }).click();
  await expect(page.getByRole("button", { name: "Segna come accettato" })).toBeVisible();
}

test("primo avvio: invito a inserire i dati, IBAN errato segnalato sul campo", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByText("Primo passo: inserisci i tuoi dati")).toBeVisible();
  await page.getByRole("link", { name: "Inserisci i miei dati" }).click();
  await page.getByLabel("Nome o ragione sociale").fill("Studio Rossi");
  await page.getByLabel("IBAN").fill("IT00 1234");
  await page.getByRole("button", { name: "Salva i miei dati" }).click();
  await expect(page.getByText("IBAN non valido")).toBeVisible();
  await expect(page.getByLabel("IBAN")).toBeFocused();
  await page.getByLabel("IBAN").fill("IT60X0542811101000000123456");
  await page.getByRole("button", { name: "Salva i miei dati" }).click();
  await expect(page.getByText("Dati salvati.")).toBeVisible();
  await expect(page.getByLabel("IBAN")).toHaveValue("IT60 X054 2811 1010 0000 0123 456");
});

test("ciclo completo: preventivo, accettazione, fattura con sconto, pagamento, PDF", async ({ page }) => {
  await impostaProfilo(page);
  await page.goto("#/nuovo");
  await page.getByRole("button", { name: "Salva preventivo" }).click();
  await expect(page.getByText("Inserisci almeno una voce di spesa.").first()).toBeVisible();
  await expect(page.getByText("Il nome del cliente e' obbligatorio.").first()).toBeVisible();

  await creaPreventivo(page, { voci: [["Sito web", "1", "1.000"], ["Hosting annuale", "2", "50,50"]] });
  await expect(page.getByText("Preventivo emesso")).toBeVisible();
  await expect(page.locator(".riga-riepilogo-totale").first()).toContainText("1.343,22 €"); // 1101 + 22%

  await page.getByRole("button", { name: "Segna come accettato" }).click();
  await expect(page.locator(".testata-pagina .etichetta-stato")).toHaveText("Preventivo accettato");

  await page.getByRole("button", { name: "Emetti fattura" }).click();
  const dialogo = page.getByRole("dialog");
  await dialogo.getByLabel("Sconto").selectOption("percentuale");
  await dialogo.getByLabel("Valore").fill("10");
  await expect(dialogo.locator(".riga-riepilogo-totale")).toContainText("1.208,90 €");
  await dialogo.getByRole("button", { name: "Emetti fattura" }).click();
  await expect(page.getByText("Fattura FT-2026-001 emessa.").or(page.getByText(/Fattura FT-\d{4}-001 emessa\./))).toBeVisible();
  await expect(page.getByRole("link", { name: "Modifica" })).toHaveCount(0);

  const [scaricato] = await Promise.all([
    page.waitForEvent("download"),
    page.locator(".gruppo-pdf").nth(1).getByRole("button", { name: /Scarica|Salva/ }).click(),
  ]);
  expect(scaricato.suggestedFilename()).toMatch(/^fattura_FT-\d{4}-001\.pdf$/);
  const pdf = readFileSync(await scaricato.path());
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");

  await page.getByRole("button", { name: "Segna come pagata" }).click();
  await expect(page.locator(".testata-pagina .etichetta-stato")).toHaveText("Fattura pagata");

  await page.goto("#/storico");
  await page.getByLabel("Stato").selectOption("pagato");
  await expect(page.locator(".riga-documento")).toHaveCount(1);
  await expect(page.locator(".sintesi-filtri")).toContainText("1.208,90 €");
});

test("modifiche non salvate: chiede conferma prima di uscire", async ({ page }) => {
  await impostaProfilo(page);
  await page.goto("#/nuovo");
  await page.getByLabel("Nome o ragione sociale").fill("Cliente in sospeso");
  await page.locator("nav.menu").getByRole("link", { name: "Storico" }).click();
  const dialogo = page.getByRole("dialog");
  await expect(dialogo).toContainText("modifiche non salvate");
  await dialogo.getByRole("button", { name: "Annulla" }).click();
  await expect(page.getByLabel("Nome o ragione sociale")).toHaveValue("Cliente in sospeso");
  await page.locator("nav.menu").getByRole("link", { name: "Storico" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Esci senza salvare" }).click();
  await expect(page.getByRole("heading", { name: "Storico" })).toBeVisible();
});

test("rubrica: il cliente salvato si sceglie nel nuovo preventivo", async ({ page }) => {
  await impostaProfilo(page);
  await page.goto("#/clienti");
  await page.getByRole("button", { name: "+ Nuovo cliente" }).click();
  const dialogo = page.getByRole("dialog");
  await dialogo.getByLabel("Nome o ragione sociale").fill("Verdi Architetti");
  await dialogo.getByLabel("P.IVA o codice fiscale").fill("123");
  await dialogo.getByRole("button", { name: "Salva" }).click();
  await expect(dialogo.getByText(/Codice fiscale|P\.IVA/).last()).toBeVisible();
  await dialogo.getByLabel("P.IVA o codice fiscale").fill("00743110157");
  await dialogo.getByRole("button", { name: "Salva" }).click();
  await expect(page.getByText("Verdi Architetti")).toBeVisible();
  await page.getByRole("link", { name: "Nuovo preventivo" }).click();
  await expect(page.getByLabel("Nome o ragione sociale")).toHaveValue("Verdi Architetti");
});

test("backup: esporta, cancella tutto, ripristina", async ({ page }) => {
  await impostaProfilo(page);
  await creaPreventivo(page, { cliente: "Cliente da salvare" });
  await page.goto("#/impostazioni");
  const [backup] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Scarica backup|Salva backup/ }).click()]);
  const percorso = await backup.path();
  expect(JSON.parse(readFileSync(percorso, "utf8")).formato).toBe("generatore-preventivi-backup");

  await page.getByRole("button", { name: "Cancella tutti i dati" }).click();
  const dialogo = page.getByRole("dialog");
  await dialogo.getByLabel("Per confermare scrivi CANCELLA").fill("cancella");
  await dialogo.getByRole("button", { name: "Cancella tutto" }).click();
  await expect(page.getByText("Primo passo: inserisci i tuoi dati")).toBeVisible();

  await page.goto("#/impostazioni");
  await page.locator("#file-backup").setInputFiles(percorso);
  await page.getByRole("dialog").getByRole("button", { name: "Sostituisci i dati" }).click();
  await expect(page.getByText(/Backup ripristinato: 1 preventivi/)).toBeVisible();
  await page.goto("#/storico");
  await expect(page.getByText("Cliente da salvare")).toBeVisible();
});

test("nessuno scorrimento orizzontale nelle pagine principali", async ({ page }) => {
  await impostaProfilo(page);
  await creaPreventivo(page, { voci: [["Una descrizione molto lunga ".repeat(8), "1", "999.999,99"]] });
  for (const percorso of ["#/", "#/nuovo", "#/storico", "#/clienti", "#/impostazioni", "#/info/guida", page.url().split("/").pop()]) {
    await page.goto(percorso.startsWith("#") ? percorso : `#/${percorso.split("#/")[1] || ""}`);
    await page.waitForSelector("h1");
    const eccesso = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(eccesso, `scorrimento orizzontale in ${percorso}`).toBeLessThanOrEqual(0);
  }
});

test("funziona offline dopo il primo caricamento", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "service worker verificato su Chromium");
  await page.goto("./");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.goto("#/impostazioni");
  await expect(page.getByRole("heading", { name: "Impostazioni" })).toBeVisible();
  await context.setOffline(false);
});
