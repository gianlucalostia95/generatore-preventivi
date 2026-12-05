/**
 * Impostazioni: dati del mittente e regime fiscale, backup, dati sul
 * dispositivo, diagnostica e informazioni.
 */
import * as db from "../db.js";
import { REGIMI, TIPI_CASSA, LIMITI, DICITURA_FORFETTARIO_PREDEFINITA, validaProfilo, oggiISO } from "../modello.js";
import { h, svuota, input, selezione, campo, conAttesa, conferma, finestra, notifica, mostraErrori, intestazionePagina, segnalaErrore } from "../ui.js";
import { salvaFile, condividiFile, condivisionePossibile, leggiFileTesto, MIME, appNativa } from "../file.js";
import { proteggiUscita } from "../navigazione.js";
import { VERSIONE } from "../versione.js";

export async function vistaImpostazioni() {
  const profilo = await db.leggiProfilo();
  return h("section", {},
    intestazionePagina("Impostazioni", "I tuoi dati, il backup e le informazioni sull'app."),
    sezioneProfilo(profilo),
    await sezioneBackup(),
    await sezioneDati(),
    await sezioneDiagnostica(),
    h("section", { class: "riquadro" },
      h("h2", {}, "Informazioni"),
      h("p", {}, `Versione ${VERSIONE}. Gratuita, senza pubblicita', senza account: i dati restano sul tuo dispositivo.`),
      h("div", { class: "azioni-riga" },
        h("a", { href: "#/info/guida", class: "bottone bottone-secondario bottone-piccolo" }, "Guida e installazione"),
        h("a", { href: "#/info/privacy", class: "bottone bottone-secondario bottone-piccolo" }, "Privacy"),
        h("a", { href: "#/info/termini", class: "bottone bottone-secondario bottone-piccolo" }, "Condizioni d'uso"))));
}

// ---------------------------------------------------------------------------
function sezioneProfilo(profilo) {
  const p = { ...profilo };
  const testo = (k, attributi = {}) => input({ value: p[k] ?? "", maxlength: LIMITI.testoBreve, ...attributi });
  const c = {
    nome: testo("nome", { autocomplete: "organization" }),
    piva: testo("piva", { maxlength: 20, autocapitalize: "characters" }),
    indirizzo: testo("indirizzo", { autocomplete: "street-address" }),
    contatti: testo("contatti", { autocomplete: "tel" }),
    email: testo("email", { type: "email", autocomplete: "email" }),
    iban: testo("iban", { maxlength: 42, autocapitalize: "characters" }),
    regime: selezione(REGIMI, p.regime),
    cassaTipo: selezione(TIPI_CASSA, p.cassaTipo),
    cassaPercentuale: input({ type: "number", inputmode: "decimal", min: 0, max: 10, step: "0.5", value: p.cassaPercentuale }),
    ritenutaPercentuale: input({ type: "number", inputmode: "decimal", min: 0, max: 50, step: "0.5", value: p.ritenutaPercentuale }),
    bolloAutomatico: h("input", { type: "checkbox", checked: p.bolloAutomatico }),
    dicituraForfettario: h("textarea", { rows: 3, maxlength: 600, value: p.dicituraForfettario }),
    validitaPredefinita: input({ type: "number", inputmode: "numeric", min: 0, max: LIMITI.validitaMax, step: 1, value: p.validitaPredefinita }),
    notePredefinite: h("textarea", { rows: 3, maxlength: LIMITI.note, value: p.notePredefinite }),
  };
  const leggi = () => ({
    ...p,
    ...Object.fromEntries(Object.entries(c).map(([k, el]) => [k, el.type === "checkbox" ? el.checked : el.value])),
    validitaPredefinita: c.validitaPredefinita.value === "" ? NaN : Number(c.validitaPredefinita.value),
    cassaPercentuale: c.cassaPercentuale.value === "" ? 0 : Number(c.cassaPercentuale.value),
    ritenutaPercentuale: c.ritenutaPercentuale.value === "" ? 0 : Number(c.ritenutaPercentuale.value),
  });
  let salvato = JSON.stringify(leggi());
  proteggiUscita(() => JSON.stringify(leggi()) !== salvato);

  const bloccoForfettario = h("div", {},
    campo("Dicitura sul documento", c.dicituraForfettario, { chiave: "dicituraForfettario", aiuto: "Stampata su preventivi e fatture. Verifica il testo con il tuo commercialista." }),
    h("button", { type: "button", class: "bottone bottone-secondario bottone-piccolo", onclick: () => { c.dicituraForfettario.value = DICITURA_FORFETTARIO_PREDEFINITA; } }, "Ripristina il testo predefinito"));
  const bloccoOrdinario = h("div", {},
    campo("Ritenuta d'acconto (%)", c.ritenutaPercentuale, { chiave: "ritenutaPercentuale", aiuto: "Si applica solo ai preventivi in cui la attivi (clienti sostituti d'imposta). 0 per non usarla mai." }));
  const aggiornaRegime = () => {
    const forf = c.regime.value === "forfettario";
    bloccoForfettario.hidden = !forf;
    bloccoOrdinario.hidden = forf;
  };
  c.regime.addEventListener("change", aggiornaRegime);
  aggiornaRegime();

  const form = h("form", { class: "riquadro", novalidate: true },
    h("h2", {}, "I tuoi dati (mittente)"),
    h("p", {}, "Compaiono in alto su ogni preventivo e fattura. Le modifiche valgono per i nuovi documenti e per quelli non ancora fatturati quando li salvi."),
    h("div", { class: "riga-campi" },
      campo("Nome o ragione sociale", c.nome, { chiave: "nome" }),
      campo("P.IVA o codice fiscale", c.piva, { chiave: "piva" })),
    h("div", { class: "riga-campi" },
      campo("Indirizzo", c.indirizzo, { chiave: "indirizzo" }),
      campo("Telefono / altri contatti", c.contatti, { chiave: "contatti" })),
    h("div", { class: "riga-campi" },
      campo("Email", c.email, { chiave: "email" }),
      campo("IBAN", c.iban, { chiave: "iban", aiuto: "Stampato nelle modalita' di pagamento." })),
    h("h3", {}, "Fisco"),
    h("div", { class: "riga-campi" },
      campo("Regime fiscale", c.regime, { chiave: "regime" }),
      campo("Cassa / contributo previdenziale", c.cassaTipo, { chiave: "cassaTipo", aiuto: "Rivalsa INPS 4% per la gestione separata; per le casse professionali usa la percentuale della tua cassa." }),
      campo("Percentuale cassa (%)", c.cassaPercentuale, { chiave: "cassaPercentuale" })),
    bloccoOrdinario,
    bloccoForfettario,
    h("label", { class: "campo-check" }, c.bolloAutomatico, "Aggiungi in automatico il bollo da 2 € sugli importi esenti da IVA sopra 77,47 €"),
    h("h3", {}, "Valori predefiniti dei nuovi preventivi"),
    h("div", { class: "riga-campi" },
      campo("Validita' (giorni)", c.validitaPredefinita, { chiave: "validitaPredefinita" })),
    campo("Note predefinite", c.notePredefinite, { chiave: "notePredefinite" }),
    h("p", { class: "nota-cortesia" }, "I calcoli fiscali seguono le regole piu' comuni ma non sostituiscono il parere del tuo commercialista."),
    h("div", { class: "azioni-riga" }, h("button", { type: "submit", class: "bottone bottone-primario" }, "Salva i miei dati")));

  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const dati = leggi();
    if (mostraErrori(form, validaProfilo(dati))) return;
    conAttesa(ev.submitter, async () => {
      const salvatoProfilo = await db.salvaProfilo(dati);
      c.iban.value = salvatoProfilo.iban;
      c.piva.value = salvatoProfilo.piva;
      salvato = JSON.stringify(leggi());
      notifica("Dati salvati.");
    });
  });
  return form;
}

// ---------------------------------------------------------------------------
async function sezioneBackup() {
  const ultimo = await db.leggiImpostazione("ultimoBackup");
  const stato = h("p", {}, ultimo ? `Ultimo backup: ${new Date(ultimo).toLocaleString("it-IT")}.` : "Non hai ancora fatto un backup.");
  const nomeBackup = () => `backup_preventivi_${oggiISO()}.json`;

  const esporta = (modo) => (ev) => conAttesa(ev.currentTarget, async () => {
    const testo = JSON.stringify(await db.esportaBackup(), null, 1);
    if (modo === "condividi") await condividiFile(nomeBackup(), testo, MIME.json, "Backup Generatore di Preventivi");
    else {
      const esito = await salvaFile(nomeBackup(), testo, MIME.json);
      if (esito?.messaggio) notifica(esito.messaggio);
    }
    const adesso = new Date().toISOString();
    await db.salvaImpostazione("ultimoBackup", adesso);
    stato.textContent = `Ultimo backup: ${new Date(adesso).toLocaleString("it-IT")}.`;
  });

  const scegliFile = h("input", { type: "file", accept: ".json,application/json", class: "sr-only", id: "file-backup" });
  scegliFile.addEventListener("change", async () => {
    const file = scegliFile.files?.[0];
    scegliFile.value = "";
    if (!file) return;
    try {
      if (file.size > 50 * 1024 * 1024) throw new db.ErroreOperazione("Il file e' troppo grande per essere un backup.");
      let backup;
      try {
        backup = JSON.parse(await leggiFileTesto(file));
      } catch {
        throw new db.ErroreOperazione("Il file non e' un backup valido (JSON illeggibile).");
      }
      const errore = db.erroreBackup(backup);
      if (errore) throw new db.ErroreOperazione(errore);
      const n = backup.dati.preventivi.length;
      const ok = await conferma("Ripristinare il backup?",
        `Il backup del ${backup.esportatoIl ? new Date(backup.esportatoIl).toLocaleString("it-IT") : "?"} contiene ${n} ${n === 1 ? "preventivo" : "preventivi"} e ${backup.dati.clienti.length} clienti. TUTTI i dati attuali su questo dispositivo verranno sostituiti.`,
        { conferma: "Sostituisci i dati", pericolo: true });
      if (!ok) return;
      const esito = await db.importaBackup(backup);
      notifica(`Backup ripristinato: ${esito.preventivi} preventivi, ${esito.clienti} clienti.`);
      location.hash = "#/";
    } catch (e) {
      segnalaErrore(e);
    }
  });

  return h("section", { class: "riquadro" },
    h("h2", {}, "Backup"),
    h("p", {}, "I dati sono salvati solo su questo dispositivo. Fai un backup regolarmente e conservalo altrove (Drive, email, chiavetta): ti serve anche per spostare i dati su un altro telefono o computer."),
    stato,
    h("div", { class: "azioni-riga" },
      h("button", { type: "button", class: "bottone bottone-primario", onclick: esporta("salva") }, appNativa() ? "Salva backup" : "Scarica backup"),
      condivisionePossibile() ? h("button", { type: "button", class: "bottone bottone-secondario", onclick: esporta("condividi") }, "Invia backup (Drive, email...)") : null,
      h("label", { for: "file-backup", class: "bottone bottone-secondario", tabindex: "0", role: "button",
        onkeydown: (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); scegliFile.click(); } } }, "Ripristina da backup"),
      scegliFile));
}

// ---------------------------------------------------------------------------
async function sezioneDati() {
  let spazio = "";
  try {
    const stima = await navigator.storage?.estimate?.();
    if (stima?.usage !== undefined) spazio = `Spazio usato: ${(stima.usage / 1024 / 1024).toFixed(1)} MB.`;
  } catch { /* non disponibile */ }
  let persistente = null;
  try {
    persistente = await navigator.storage?.persisted?.();
  } catch { /* non disponibile */ }
  const nota = appNativa()
    ? "Nell'app i dati restano finche' non la disinstalli o non cancelli i suoi dati dalle impostazioni di Android."
    : persistente
      ? "Il browser ha concesso l'archiviazione permanente: non cancellera' i dati da solo."
      : "Il browser potrebbe cancellare i dati se lo spazio scarseggia o (su iPhone) se non usi il sito per diverse settimane: installa l'app sulla schermata Home e fai backup regolari.";

  return h("section", { class: "riquadro" },
    h("h2", {}, "Dati su questo dispositivo"),
    h("p", {}, nota, " ", spazio),
    h("button", { type: "button", class: "bottone bottone-pericolo", onclick: () => cancellaTutto() }, "Cancella tutti i dati"));
}

async function cancellaTutto() {
  const deciso = await finestra("Cancellare tutti i dati?", (chiudi) => {
    const parola = input({ autocomplete: "off", autocapitalize: "characters" });
    const bottone = h("button", { type: "button", class: "bottone bottone-pericolo-pieno", disabled: true, onclick: () => chiudi(true) }, "Cancella tutto");
    parola.addEventListener("input", () => { bottone.disabled = parola.value.trim().toUpperCase() !== "CANCELLA"; });
    return [
      h("p", {}, "Verranno eliminati definitivamente profilo, clienti, preventivi, fatture e numerazione da questo dispositivo. Fai prima un backup se ti serve."),
      campo("Per confermare scrivi CANCELLA", parola),
      h("div", { class: "azioni-finestra" }, h("button", { type: "button", class: "bottone bottone-secondario", onclick: () => chiudi(false) }, "Annulla"), bottone),
    ];
  });
  if (!deciso) return;
  await db.cancellaTutto();
  notifica("Tutti i dati sono stati cancellati.");
  location.hash = "#/";
}

// ---------------------------------------------------------------------------
async function sezioneDiagnostica() {
  const errori = await db.elencoErrori();
  const contenuto = h("div", {});
  const disegna = (lista) => svuota(contenuto,
    lista.length
      ? [
        h("p", {}, `${lista.length} errori registrati (solo su questo dispositivo, non vengono inviati a nessuno).`),
        h("details", {}, h("summary", {}, "Mostra dettagli"),
          h("pre", { class: "registro-errori" }, lista.slice(0, 30).map((e) => `[${e.quando}] ${e.messaggio}\n${e.dettagli}\n`).join("\n"))),
        h("div", { class: "azioni-riga" },
          h("button", { type: "button", class: "bottone bottone-secondario bottone-piccolo", onclick: (ev) => conAttesa(ev.currentTarget, async () => {
            const testo = `Generatore di Preventivi ${VERSIONE}\n${navigator.userAgent}\n\n` + lista.map((e) => `[${e.quando}] ${e.messaggio}\n${e.dettagli}`).join("\n\n");
            await navigator.clipboard.writeText(testo);
            notifica("Dettagli copiati: incollali nella segnalazione.");
          }) }, "Copia per la segnalazione"),
          h("button", { type: "button", class: "bottone bottone-secondario bottone-piccolo", onclick: async () => { await db.svuotaErrori(); disegna([]); } }, "Svuota registro")),
      ]
      : h("p", {}, "Nessun errore registrato."));
  disegna(errori);
  return h("section", { class: "riquadro" }, h("h2", {}, "Diagnostica"), contenuto);
}
