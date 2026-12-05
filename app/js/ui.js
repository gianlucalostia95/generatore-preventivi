/**
 * Piccoli strumenti per costruire l'interfaccia senza librerie.
 *
 * Tutto il testo inserito dall'utente passa da textContent (mai da
 * innerHTML), quindi non puo' iniettare codice nella pagina.
 */

const PROPRIETA = new Set(["value", "checked", "disabled", "selected", "hidden", "multiple", "required", "readOnly", "open"]);

/**
 * Crea un elemento: h("button", {class: "bottone", onclick: fn}, "Testo").
 * I figli possono essere stringhe, nodi, array o valori nulli (ignorati).
 */
export function h(tag, attributi = {}, ...figli) {
  const el = document.createElement(tag);
  for (const [nome, valore] of Object.entries(attributi || {})) {
    if (valore === null || valore === undefined || valore === false) continue;
    if (nome.startsWith("on") && typeof valore === "function") el.addEventListener(nome.slice(2), valore);
    else if (nome === "class") el.className = Array.isArray(valore) ? valore.filter(Boolean).join(" ") : valore;
    else if (nome === "dataset") Object.assign(el.dataset, valore);
    else if (PROPRIETA.has(nome)) el[nome] = valore;
    else el.setAttribute(nome, valore === true ? "" : String(valore));
  }
  aggiungi(el, figli);
  return el;
}

function aggiungi(el, figli) {
  for (const figlio of figli.flat(Infinity)) {
    if (figlio === null || figlio === undefined || figlio === false) continue;
    el.append(figlio instanceof Node ? figlio : document.createTextNode(String(figlio)));
  }
}

export function svuota(el, ...figli) {
  el.replaceChildren();
  aggiungi(el, figli);
  return el;
}

let contatoreId = 0;
export const nuovoId = (prefisso = "c") => `${prefisso}-${++contatoreId}`;

/**
 * Campo di form con etichetta, eventuale aiuto e messaggio di errore.
 * `controllo` e' l'input/select/textarea gia' creato.
 */
export function campo(etichetta, controllo, { aiuto = "", chiave = "", classe = "" } = {}) {
  const id = controllo.id || nuovoId("campo");
  controllo.id = id;
  const errore = h("p", { class: "errore-campo", id: `${id}-errore`, hidden: true });
  const descritto = [];
  let nodoAiuto = null;
  if (aiuto) {
    nodoAiuto = h("p", { class: "aiuto-campo", id: `${id}-aiuto` }, aiuto);
    descritto.push(nodoAiuto.id);
  }
  descritto.push(errore.id);
  controllo.setAttribute("aria-describedby", descritto.join(" "));
  const contenitore = h("div", { class: ["campo", classe], dataset: chiave ? { chiave } : undefined },
    h("label", { for: id }, etichetta), controllo, nodoAiuto, errore);
  return contenitore;
}

export function input(attributi = {}) {
  return h("input", { type: "text", autocomplete: "off", ...attributi });
}

export function selezione(opzioni, valore, attributi = {}) {
  return h("select", attributi,
    Object.entries(opzioni).map(([v, testo]) => h("option", { value: v, selected: String(v) === String(valore) }, testo)));
}

/** Mostra gli errori {chiave: messaggio} nei campi con data-chiave corrispondente. */
export function mostraErrori(radice, errori) {
  for (const c of radice.querySelectorAll("[data-chiave]")) {
    const msg = errori[c.dataset.chiave];
    const nodo = c.querySelector(".errore-campo");
    const controllo = c.querySelector("input, select, textarea");
    if (nodo) {
      nodo.textContent = msg || "";
      nodo.hidden = !msg;
    }
    if (controllo) controllo.toggleAttribute("aria-invalid", Boolean(msg));
    c.classList.toggle("con-errore", Boolean(msg));
  }
  const primo = radice.querySelector(".con-errore input, .con-errore select, .con-errore textarea");
  if (primo) primo.focus({ preventScroll: false });
  return Boolean(primo);
}

// ---------------------------------------------------------------------------
// Notifiche brevi
// ---------------------------------------------------------------------------
export function notifica(testo, tipo = "ok") {
  const area = document.getElementById("notifiche");
  if (!area) return;
  const nodo = h("div", { class: `notifica notifica-${tipo}`, role: tipo === "errore" ? "alert" : "status" }, testo);
  area.append(nodo);
  setTimeout(() => nodo.classList.add("in-uscita"), tipo === "errore" ? 7000 : 3500);
  setTimeout(() => nodo.remove(), tipo === "errore" ? 7600 : 4100);
}

// ---------------------------------------------------------------------------
// Finestre di dialogo
// ---------------------------------------------------------------------------
/**
 * Apre una finestra modale. `contenuto` riceve la funzione chiudi(valore).
 * Restituisce una Promise con il valore passato a chiudi (undefined se
 * chiusa con Esc o con la X).
 */
export function finestra(titolo, contenuto, { larga = false } = {}) {
  return new Promise((risolvi) => {
    const dialogo = h("dialog", { class: ["finestra", larga && "finestra-larga"], "aria-labelledby": "titolo-finestra" });
    let valore;
    const chiudi = (v) => {
      valore = v;
      dialogo.close();
    };
    dialogo.append(
      h("div", { class: "finestra-testata" },
        h("h2", { id: "titolo-finestra" }, titolo),
        h("button", { type: "button", class: "bottone-chiudi", "aria-label": "Chiudi", onclick: () => chiudi(undefined) }, "×")),
      h("div", { class: "finestra-corpo" }, contenuto(chiudi)),
    );
    dialogo.addEventListener("close", () => {
      dialogo.remove();
      risolvi(valore);
    });
    document.body.append(dialogo);
    dialogo.showModal();
  });
}

export function conferma(titolo, messaggio, { conferma: testoConferma = "Conferma", pericolo = false } = {}) {
  return finestra(titolo, (chiudi) => [
    h("p", {}, messaggio),
    h("div", { class: "azioni-finestra" },
      h("button", { type: "button", class: "bottone bottone-secondario", onclick: () => chiudi(false) }, "Annulla"),
      h("button", { type: "button", class: ["bottone", pericolo ? "bottone-pericolo-pieno" : "bottone-primario"], onclick: () => chiudi(true) }, testoConferma)),
  ]).then(Boolean);
}

/** Esegue un'azione asincrona disabilitando il pulsante, con errori mostrati all'utente. */
export async function conAttesa(bottone, azione) {
  if (bottone?.disabled) return undefined;
  const testoOriginale = bottone?.textContent;
  if (bottone) {
    bottone.disabled = true;
    bottone.setAttribute("aria-busy", "true");
  }
  try {
    return await azione();
  } catch (e) {
    segnalaErrore(e);
    return undefined;
  } finally {
    if (bottone) {
      bottone.disabled = false;
      bottone.removeAttribute("aria-busy");
      if (testoOriginale !== undefined && bottone.textContent !== testoOriginale) bottone.textContent = testoOriginale;
    }
  }
}

/** Gestore errori impostato da main.js (registra nella diagnostica). */
let gestoreErrori = (e) => console.error(e);
export function impostaGestoreErrori(fn) {
  gestoreErrori = fn;
}
export function segnalaErrore(e) {
  gestoreErrori(e);
}

export function etichettaStato(stato, testi) {
  return h("span", { class: `etichetta-stato stato-${stato}` }, testi[stato] || stato);
}

export function intestazionePagina(titolo, sottotitolo, ...azioni) {
  return h("div", { class: "testata-pagina" },
    h("div", {}, h("h1", { tabindex: "-1" }, titolo), sottotitolo ? h("p", {}, sottotitolo) : null),
    azioni.length ? h("div", { class: "azioni-testata" }, azioni) : null);
}

export function vuoto(testo, ...azioni) {
  return h("div", { class: "vuoto" }, h("p", {}, testo), azioni.length ? h("div", { class: "azioni-vuoto" }, azioni) : null);
}
