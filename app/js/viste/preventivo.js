/**
 * Creazione, modifica e duplicazione di un preventivo.
 */
import * as db from "../db.js";
import {
  ALIQUOTE_IVA, LIMITI, calcolaDocumento, formattaEuro, leggiImporto, leggiQuantita, oggiISO,
  suggerisciNumeroPreventivo, totaleRigaCent, validaPreventivo, validaProfilo, eModificabile,
} from "../modello.js";
import { h, campo, input, selezione, mostraErrori, notifica, conAttesa, intestazionePagina, svuota, nuovoId } from "../ui.js";
import { proteggiUscita, vai } from "../navigazione.js";
import { pannelloRiepilogo } from "./riepilogo.js";

const ALIQUOTE = Object.fromEntries(ALIQUOTE_IVA.map((a) => [a, a === 0 ? "0% (esente/non imponibile)" : `${a}%`]));

const importoPerCampo = (cent) => (Number.isInteger(cent) ? (cent / 100).toFixed(2).replace(".", ",") : "");
const quantitaPerCampo = (q) => (q === undefined || q === null ? "1" : String(q).replace(".", ","));

function voceVuota(aliquota) {
  return { chiave: nuovoId("voce"), descrizione: "", quantita: "1", prezzo: "", aliquota };
}

/** Converte lo stato del form nel documento da salvare (valori illeggibili -> NaN). */
function documentoDaStato(s, profilo) {
  return {
    id: s.id,
    numero: s.numero,
    data: s.data,
    validitaGiorni: s.validitaGiorni === "" ? NaN : Number(s.validitaGiorni),
    note: s.note,
    mittente: profilo,
    cliente: { ...s.cliente },
    applicaRitenuta: s.applicaRitenuta,
    voci: s.voci.map((v) => ({
      descrizione: v.descrizione,
      quantita: v.quantita.trim() === "" ? NaN : leggiQuantita(v.quantita) ?? NaN,
      prezzoCent: v.prezzo.trim() === "" ? 0 : leggiImporto(v.prezzo) ?? NaN,
      aliquota: Number(v.aliquota),
    })),
  };
}

export async function vistaPreventivo({ id = null, duplicaDa = null, clienteId = null } = {}) {
  const [profilo, clienti, numeri] = await Promise.all([db.leggiProfilo(), db.elencoClienti(), db.numeriPreventivo()]);
  const forfettario = profilo.regime === "forfettario";
  const aliquotaPredefinita = forfettario ? 0 : 22;
  const oggi = oggiISO();

  let origine = null;
  if (id || duplicaDa) {
    origine = await db.ottieniPreventivo(id || duplicaDa);
    if (!origine) return h("div", { class: "vuoto" }, h("p", {}, "Preventivo non trovato."), h("a", { href: "#/storico", class: "bottone bottone-secondario" }, "Vai allo storico"));
  }
  if (id && !eModificabile(origine)) {
    return h("div", {},
      intestazionePagina(`Preventivo ${origine.numero}`),
      h("div", { class: "avviso avviso-info" },
        h("p", {}, "Questo preventivo e' gia' stato fatturato e non si puo' modificare. Puoi annullare la fattura oppure duplicarlo per crearne uno nuovo."),
        h("div", { class: "azioni-riga" },
          h("a", { href: `#/documento/${id}`, class: "bottone bottone-secondario" }, "Apri il documento"),
          h("a", { href: `#/duplica/${id}`, class: "bottone bottone-primario" }, "Duplica"))));
  }

  const clienteIniziale = clienteId ? clienti.find((c) => c.id === Number(clienteId)) : null;
  const s = {
    id: id || undefined,
    numero: id ? origine.numero : suggerisciNumeroPreventivo(Number(oggi.slice(0, 4)), numeri),
    data: id ? origine.data : oggi,
    validitaGiorni: String(origine ? origine.validitaGiorni : profilo.validitaPredefinita),
    note: origine ? origine.note : profilo.notePredefinite,
    cliente: origine
      ? { id: null, nome: "", indirizzo: "", piva: "", email: "", sostitutoImposta: false, ...origine.cliente }
      : { id: clienteIniziale?.id ?? null, nome: clienteIniziale?.nome || "", indirizzo: clienteIniziale?.indirizzo || "", piva: clienteIniziale?.piva || "", email: clienteIniziale?.email || "", sostitutoImposta: Boolean(clienteIniziale?.sostitutoImposta) },
    applicaRitenuta: origine ? Boolean(origine.applicaRitenuta) : Boolean(clienteIniziale?.sostitutoImposta),
    salvaInRubrica: !(origine?.cliente?.id || clienteIniziale),
    voci: origine
      ? origine.voci.map((v) => ({ chiave: nuovoId("voce"), descrizione: v.descrizione, quantita: quantitaPerCampo(v.quantita), prezzo: importoPerCampo(v.prezzoCent), aliquota: forfettario ? 0 : v.aliquota }))
      : [voceVuota(aliquotaPredefinita)],
  };
  // Se il cliente collegato non esiste piu' in rubrica, il documento ne conserva solo i dati.
  if (s.cliente.id && !clienti.some((c) => c.id === s.cliente.id)) s.cliente.id = null;
  const istantanea = () => JSON.stringify({ ...s, voci: s.voci.map(({ chiave, ...v }) => v) });
  let salvato = istantanea();
  proteggiUscita(() => istantanea() !== salvato);

  const titolo = id ? `Modifica preventivo ${origine.numero}` : duplicaDa ? `Duplica preventivo ${origine.numero}` : "Nuovo preventivo";
  const form = h("form", { class: "form-preventivo", novalidate: true });
  const riepilogo = h("div", { class: "riepilogo-vivo", "aria-live": "polite" });
  const contenitoreVoci = h("div", { class: "elenco-voci" });
  const riassuntoErrori = h("div", { class: "avviso avviso-errore", role: "alert", hidden: true });

  // --- Mittente ---------------------------------------------------------
  const erroriProfilo = validaProfilo(profilo);
  const bloccoMittente = Object.keys(erroriProfilo).length
    ? h("div", { class: "avviso avviso-attenzione" },
      h("p", {}, "Prima di salvare completa i tuoi dati di mittente (", Object.values(erroriProfilo)[0], ")."),
      h("a", { href: "#/impostazioni", class: "bottone bottone-secondario bottone-piccolo" }, "Vai alle impostazioni"))
    : h("p", { class: "testo-tenue mittente-sintesi" },
      "Mittente: ", h("strong", {}, profilo.nome), profilo.piva ? ` · P.IVA ${profilo.piva}` : "",
      ` · ${forfettario ? "regime forfettario" : "regime ordinario"} · `, h("a", { href: "#/impostazioni" }, "modifica"));

  // --- Dati del documento ----------------------------------------------
  const lega = (controllo, proprieta, oggetto = s, dopo = null) => {
    controllo.addEventListener("input", () => {
      oggetto[proprieta] = controllo.type === "checkbox" ? controllo.checked : controllo.value;
      dopo?.();
    });
    return controllo;
  };

  const campoNumero = lega(input({ value: s.numero, maxlength: LIMITI.numero, required: true }), "numero");
  const campoData = lega(input({ type: "date", value: s.data, required: true }), "data");
  const campoValidita = lega(input({ type: "number", inputmode: "numeric", min: 0, max: LIMITI.validitaMax, step: 1, value: s.validitaGiorni }), "validitaGiorni");

  // --- Cliente -----------------------------------------------------------
  const campiCliente = {
    nome: lega(input({ value: s.cliente.nome, maxlength: LIMITI.testoBreve, autocomplete: "off" }), "nome", s.cliente),
    indirizzo: lega(input({ value: s.cliente.indirizzo, maxlength: LIMITI.testoBreve }), "indirizzo", s.cliente),
    piva: lega(input({ value: s.cliente.piva, maxlength: 20, autocapitalize: "characters" }), "piva", s.cliente),
    email: lega(input({ type: "email", value: s.cliente.email, maxlength: LIMITI.testoBreve }), "email", s.cliente),
  };
  const opzioniClienti = { "": clienti.length ? "— Scegli dalla rubrica —" : "Rubrica vuota", ...Object.fromEntries(clienti.map((c) => [c.id, c.nome])) };
  const sceltaCliente = selezione(opzioniClienti, s.cliente.id ?? "", { disabled: !clienti.length });
  const spuntaRubrica = h("input", { type: "checkbox", checked: s.salvaInRubrica });
  const testoRubrica = h("span", {}, "");
  const aggiornaTestoRubrica = () => {
    testoRubrica.textContent = s.cliente.id ? "Aggiorna anche la scheda in rubrica" : "Salva il cliente in rubrica";
  };
  aggiornaTestoRubrica();
  lega(spuntaRubrica, "salvaInRubrica");
  const spuntaRitenuta = h("input", { type: "checkbox", checked: s.applicaRitenuta });
  lega(spuntaRitenuta, "applicaRitenuta", s, () => aggiornaRiepilogo());
  sceltaCliente.addEventListener("change", () => {
    const c = clienti.find((x) => x.id === Number(sceltaCliente.value));
    if (!c) {
      s.cliente.id = null;
    } else {
      Object.assign(s.cliente, { id: c.id, nome: c.nome, indirizzo: c.indirizzo, piva: c.piva, email: c.email, sostitutoImposta: c.sostitutoImposta });
      for (const k of Object.keys(campiCliente)) campiCliente[k].value = s.cliente[k] || "";
      s.applicaRitenuta = Boolean(c.sostitutoImposta) && !forfettario && profilo.ritenutaPercentuale > 0;
      spuntaRitenuta.checked = s.applicaRitenuta;
      s.salvaInRubrica = false;
      spuntaRubrica.checked = false;
    }
    aggiornaTestoRubrica();
    aggiornaRiepilogo();
  });
  const mostraRitenuta = !forfettario && profilo.ritenutaPercentuale > 0;

  // --- Voci --------------------------------------------------------------
  function disegnaVoci() {
    svuota(contenitoreVoci, s.voci.map((v, i) => {
      const totale = h("span", { class: "voce-totale cifra" }, "");
      const aggiornaTotaleRiga = () => {
        const q = leggiQuantita(v.quantita);
        const p = v.prezzo.trim() === "" ? 0 : leggiImporto(v.prezzo);
        totale.textContent = q !== null && p !== null ? formattaEuro(totaleRigaCent({ quantita: q, prezzoCent: p })) : "—";
      };
      const dopo = () => {
        aggiornaTotaleRiga();
        aggiornaRiepilogo();
      };
      const descrizione = lega(h("textarea", { rows: 2, maxlength: LIMITI.descrizione, value: v.descrizione, placeholder: "Es. Installazione impianto" }), "descrizione", v);
      const quantita = lega(input({ inputmode: "decimal", value: v.quantita }), "quantita", v, dopo);
      const prezzo = lega(input({ inputmode: "decimal", value: v.prezzo, placeholder: "0,00" }), "prezzo", v, dopo);
      const aliquota = selezione(ALIQUOTE, v.aliquota, { disabled: forfettario });
      aliquota.addEventListener("change", () => {
        v.aliquota = Number(aliquota.value);
        aggiornaRiepilogo();
      });
      aggiornaTotaleRiga();
      return h("fieldset", { class: "voce" },
        h("legend", {}, `Voce ${i + 1}`),
        campo("Descrizione", descrizione, { chiave: `voci.${i}.descrizione`, classe: "voce-descrizione" }),
        h("div", { class: "voce-numeri" },
          campo("Quantita'", quantita, { chiave: `voci.${i}.quantita`, classe: "voce-quantita" }),
          campo("Prezzo unitario (€)", prezzo, { chiave: `voci.${i}.prezzo`, classe: "voce-prezzo" }),
          forfettario ? null : campo("IVA", aliquota, { chiave: `voci.${i}.aliquota`, classe: "voce-iva" }),
          h("div", { class: "campo voce-importo" }, h("span", { class: "etichetta-finta" }, "Importo"), totale)),
        h("div", { class: "voce-azioni" },
          h("button", { type: "button", class: "bottone-icona", "aria-label": `Sposta su la voce ${i + 1}`, disabled: i === 0, onclick: () => sposta(i, -1) }, "↑"),
          h("button", { type: "button", class: "bottone-icona", "aria-label": `Sposta giu' la voce ${i + 1}`, disabled: i === s.voci.length - 1, onclick: () => sposta(i, 1) }, "↓"),
          h("button", { type: "button", class: "bottone-icona bottone-icona-pericolo", "aria-label": `Elimina la voce ${i + 1}`, disabled: s.voci.length === 1, onclick: () => rimuovi(i) }, "✕")));
    }));
    bottoneAggiungi.disabled = s.voci.length >= LIMITI.voci;
  }
  function sposta(i, direzione) {
    const [voce] = s.voci.splice(i, 1);
    s.voci.splice(i + direzione, 0, voce);
    disegnaVoci();
    contenitoreVoci.querySelectorAll(".voce")[i + direzione]?.querySelector("textarea")?.focus();
  }
  function rimuovi(i) {
    s.voci.splice(i, 1);
    disegnaVoci();
    aggiornaRiepilogo();
  }
  const bottoneAggiungi = h("button", { type: "button", class: "bottone bottone-secondario", onclick: () => {
    const ultima = s.voci[s.voci.length - 1];
    s.voci.push(voceVuota(ultima ? ultima.aliquota : aliquotaPredefinita));
    disegnaVoci();
    aggiornaRiepilogo();
    const tutte = contenitoreVoci.querySelectorAll(".voce textarea");
    tutte[tutte.length - 1]?.focus();
  } }, "+ Aggiungi voce");

  function aggiornaRiepilogo() {
    const doc = documentoDaStato(s, profilo);
    doc.voci = doc.voci.map((v) => ({ ...v, quantita: Number.isFinite(v.quantita) ? v.quantita : 0, prezzoCent: Number.isFinite(v.prezzoCent) ? v.prezzoCent : 0 }));
    svuota(riepilogo, pannelloRiepilogo(calcolaDocumento(doc), profilo));
  }

  // --- Salvataggio -------------------------------------------------------
  const campoNote = lega(h("textarea", { rows: 3, maxlength: LIMITI.note, value: s.note, placeholder: "Condizioni di pagamento, tempi di consegna..." }), "note");
  const bottoneSalva = h("button", { type: "submit", class: "bottone bottone-primario bottone-grande" }, id ? "Salva modifiche" : "Salva preventivo");

  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    conAttesa(bottoneSalva, async () => {
      const doc = documentoDaStato(s, profilo);
      const altriNumeri = (await db.elencoPreventivi()).filter((p) => p.id !== s.id).map((p) => p.numero);
      const errori = validaPreventivo(doc, { numeriEsistenti: altriNumeri });
      s.voci.forEach((v, i) => {
        if (v.quantita.trim() !== "" && leggiQuantita(v.quantita) === null) errori[`voci.${i}.quantita`] = "Quantita' non valida (es. 1 oppure 2,5).";
        if (v.prezzo.trim() !== "" && leggiImporto(v.prezzo) === null) errori[`voci.${i}.prezzo`] = "Prezzo non valido (es. 1.250,00).";
      });
      if (mostraEsitoValidazione(errori)) return;

      if (s.salvaInRubrica && s.cliente.nome.trim()) {
        const c = await db.salvaCliente({ ...s.cliente, id: s.cliente.id || undefined });
        s.cliente.id = c.id;
      }
      const salvatoDoc = await db.salvaPreventivo(documentoDaStato(s, profilo));
      salvato = istantanea();
      proteggiUscita(null);
      notifica(id ? "Modifiche salvate." : `Preventivo ${salvatoDoc.numero} salvato.`);
      vai(`/documento/${salvatoDoc.id}`);
    }).catch(() => {});
  });

  function mostraEsitoValidazione(errori) {
    const messaggi = Object.entries(errori);
    riassuntoErrori.hidden = !messaggi.length;
    if (!messaggi.length) {
      mostraErrori(form, {});
      return false;
    }
    const etichette = { numero: "Numero", data: "Data", validitaGiorni: "Validita'", note: "Note", voci: "Voci" };
    svuota(riassuntoErrori,
      h("strong", {}, messaggi.length === 1 ? "C'e' un dato da correggere:" : `Ci sono ${messaggi.length} dati da correggere:`),
      h("ul", {}, messaggi.slice(0, 8).map(([k, m]) => {
        const voce = k.match(/^voci\.(\d+)\./);
        const dove = voce ? `Voce ${Number(voce[1]) + 1}` : k.startsWith("mittente.") ? "I tuoi dati (Impostazioni)" : k.startsWith("cliente.") ? "Cliente" : etichette[k] || k;
        return h("li", {}, `${dove}: ${m}`);
      })));
    const conCampo = mostraErrori(form, errori);
    if (!conCampo) riassuntoErrori.scrollIntoView({ block: "center" });
    return true;
  }

  form.append(
    riassuntoErrori,
    h("section", { class: "riquadro" },
      h("h2", {}, "Documento"),
      bloccoMittente,
      h("div", { class: "riga-campi" },
        campo("Numero preventivo", campoNumero, { chiave: "numero", aiuto: "Proposto in automatico, puoi cambiarlo." }),
        campo("Data", campoData, { chiave: "data" }),
        campo("Validita' (giorni)", campoValidita, { chiave: "validitaGiorni" }))),
    h("section", { class: "riquadro" },
      h("h2", {}, "Cliente"),
      campo("Rubrica clienti", sceltaCliente),
      h("div", { class: "riga-campi" },
        campo("Nome o ragione sociale", campiCliente.nome, { chiave: "cliente.nome" }),
        campo("P.IVA o codice fiscale", campiCliente.piva, { chiave: "cliente.piva", aiuto: "Facoltativo. Per clienti esteri: codice paese + numero (es. DE123456789)." })),
      h("div", { class: "riga-campi" },
        campo("Indirizzo", campiCliente.indirizzo, { chiave: "cliente.indirizzo" }),
        campo("Email", campiCliente.email, { chiave: "cliente.email" })),
      h("label", { class: "campo-check" }, spuntaRubrica, testoRubrica),
      mostraRitenuta
        ? h("label", { class: "campo-check" }, spuntaRitenuta, `Applica la ritenuta d'acconto del ${profilo.ritenutaPercentuale}% (cliente sostituto d'imposta: azienda o professionista)`)
        : null),
    h("section", { class: "riquadro" },
      h("h2", {}, "Voci"),
      forfettario ? h("p", { class: "testo-tenue" }, "Regime forfettario: le voci sono senza IVA.") : null,
      h("div", { class: "campo-voci", dataset: { chiave: "voci" } }, h("p", { class: "errore-campo", hidden: true })),
      contenitoreVoci,
      bottoneAggiungi),
    h("section", { class: "riquadro" },
      h("h2", {}, "Note e riepilogo"),
      campo("Note (compaiono sul PDF)", campoNote, { chiave: "note" }),
      riepilogo),
    h("div", { class: "barra-salvataggio" },
      h("a", { href: id ? `#/documento/${id}` : "#/storico", class: "bottone bottone-secondario" }, "Annulla"),
      bottoneSalva),
  );
  disegnaVoci();
  aggiornaRiepilogo();
  return h("section", {}, intestazionePagina(titolo, null), form);
}
