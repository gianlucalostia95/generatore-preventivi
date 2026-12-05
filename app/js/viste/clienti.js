import * as db from "../db.js";
import { LIMITI, validaCliente } from "../modello.js";
import { h, svuota, input, campo, finestra, conferma, conAttesa, notifica, mostraErrori, intestazionePagina, vuoto } from "../ui.js";

export async function vistaClienti() {
  const contenitore = h("section", {});
  const elenco = h("ul", { class: "elenco-clienti" });
  const cerca = input({ type: "search", placeholder: "Nome o P.IVA" });
  let giro = 0;

  async function carica() {
    const questo = ++giro;
    const clienti = await db.elencoClienti(cerca.value);
    if (questo !== giro) return; // nel frattempo e' partita una ricerca piu' recente
    svuota(elenco, clienti.length
      ? clienti.map((c) => h("li", { class: "scheda-cliente" },
        h("div", { class: "scheda-cliente-dati" },
          h("strong", {}, c.nome),
          h("span", { class: "testo-tenue" }, [c.piva, c.email, c.indirizzo].filter(Boolean).join(" · ") || "Nessun altro dato"),
          c.sostitutoImposta ? h("span", { class: "etichetta-tenue" }, "Sostituto d'imposta") : null),
        h("div", { class: "azioni-riga" },
          h("a", { href: `#/nuovo?cliente=${c.id}`, class: "bottone bottone-secondario bottone-piccolo" }, "Nuovo preventivo"),
          h("button", { type: "button", class: "bottone bottone-secondario bottone-piccolo", onclick: () => modifica(c) }, "Modifica"),
          h("button", { type: "button", class: "bottone bottone-pericolo bottone-piccolo", onclick: async (ev) => {
            const ok = await conferma("Eliminare il cliente?", `${c.nome} verra' tolto dalla rubrica. I preventivi gia' creati conservano i suoi dati.`, { conferma: "Elimina", pericolo: true });
            if (!ok) return;
            await conAttesa(ev.target, async () => {
              await db.eliminaCliente(c.id);
              notifica("Cliente eliminato.");
              await carica();
            });
          } }, "Elimina"))))
      : h("li", {}, vuoto(cerca.value ? "Nessun cliente trovato." : "La rubrica e' vuota. I clienti si aggiungono anche direttamente dal preventivo.")));
  }

  async function modifica(cliente = {}) {
    const salvato = await finestra(cliente.id ? "Modifica cliente" : "Nuovo cliente", (chiudi) => {
      const dati = { nome: "", indirizzo: "", piva: "", email: "", sostitutoImposta: false, ...cliente };
      const campi = {
        nome: input({ value: dati.nome, maxlength: LIMITI.testoBreve }),
        piva: input({ value: dati.piva, maxlength: 20, autocapitalize: "characters" }),
        indirizzo: input({ value: dati.indirizzo, maxlength: LIMITI.testoBreve }),
        email: input({ type: "email", value: dati.email, maxlength: LIMITI.testoBreve }),
      };
      const sostituto = h("input", { type: "checkbox", checked: dati.sostitutoImposta });
      const form = h("form", { novalidate: true },
        campo("Nome o ragione sociale", campi.nome, { chiave: "nome" }),
        campo("P.IVA o codice fiscale", campi.piva, { chiave: "piva" }),
        campo("Indirizzo", campi.indirizzo, { chiave: "indirizzo" }),
        campo("Email", campi.email, { chiave: "email" }),
        h("label", { class: "campo-check" }, sostituto, "Sostituto d'imposta (azienda o professionista: applica la ritenuta d'acconto)"),
        h("div", { class: "azioni-finestra" },
          h("button", { type: "button", class: "bottone bottone-secondario", onclick: () => chiudi(false) }, "Annulla"),
          h("button", { type: "submit", class: "bottone bottone-primario" }, "Salva")));
      form.addEventListener("submit", (ev) => {
        ev.preventDefault();
        const nuovo = { ...dati, ...Object.fromEntries(Object.entries(campi).map(([k, c]) => [k, c.value])), sostitutoImposta: sostituto.checked };
        if (mostraErrori(form, validaCliente(nuovo))) return;
        conAttesa(ev.submitter, async () => {
          await db.salvaCliente(nuovo);
          chiudi(true);
        });
      });
      setTimeout(() => campi.nome.focus(), 0);
      return form;
    });
    if (salvato) {
      notifica("Cliente salvato.");
      await carica();
    }
  }

  cerca.addEventListener("input", () => carica());
  await carica();
  svuota(contenitore,
    intestazionePagina("Clienti", "La tua rubrica: i dati vengono copiati nei preventivi.",
      h("button", { type: "button", class: "bottone bottone-primario", onclick: () => modifica() }, "+ Nuovo cliente")),
    h("div", { class: "barra-filtri" }, campo("Cerca", cerca)),
    elenco);
  return contenitore;
}
