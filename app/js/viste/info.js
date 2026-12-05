import { h, intestazionePagina } from "../ui.js";
import { URL_APK } from "./home.js";

const sezione = (titolo, ...paragrafi) => h("section", { class: "riquadro testo-lungo" }, h("h2", {}, titolo), paragrafi.map((p) => (typeof p === "string" ? h("p", {}, p) : p)));
const elenco = (...voci) => h("ul", {}, voci.map((v) => h("li", {}, v)));

const PAGINE = {
  privacy: () => [
    intestazionePagina("Privacy", "Come vengono trattati i dati inseriti nell'app."),
    sezione("In breve",
      "L'app funziona interamente sul tuo dispositivo. Non ci sono account, server o database online: i dati che inserisci (i tuoi dati, i clienti, i preventivi e le fatture) vengono salvati solo nella memoria del browser o dell'app su questo dispositivo.",
      "Non vengono usati cookie di profilazione, strumenti di statistica, pubblicita' o servizi di terze parti. L'app non invia i tuoi dati a nessuno."),
    sezione("Quando i dati escono dal dispositivo",
      "Solo quando lo decidi tu: scaricando o condividendo un PDF, un'esportazione Excel/CSV o un backup. Da quel momento il file e' sotto il tuo controllo (ad esempio su Drive, nella posta o su WhatsApp) e segue le regole del servizio che hai scelto.",
      "Il registro di diagnostica resta sul dispositivo; lo copi tu, se vuoi, per segnalare un problema.",
      "Nell'app Android, se sul telefono e' attivo il backup automatico di Google, Android puo' includere i dati dell'app nel backup del tuo account Google (come per le altre app)."),
    sezione("Dati dei tuoi clienti",
      "Nella rubrica inserisci dati personali dei tuoi clienti (nome, indirizzo, codice fiscale, email). Ne sei tu il titolare del trattamento: usali solo per preventivi e fatture, non tenere dati che non servono ed elimina i clienti quando non ti servono piu'.",
      "Per cancellare tutto: Impostazioni › Cancella tutti i dati, oppure disinstalla l'app o cancella i dati del sito dal browser."),
    sezione("Pubblicazione",
      "Il sito e' ospitato gratuitamente su GitHub Pages, che come ogni server web registra in modo tecnico indirizzo IP e richieste per sicurezza; l'app non aggiunge altro."),
  ],
  termini: () => [
    intestazionePagina("Condizioni d'uso", "Leggi prima di usare i documenti con i clienti."),
    sezione("Uno strumento di supporto",
      "L'app e' fornita gratuitamente, “cosi' com'e'”, senza garanzie. Aiuta a preparare preventivi e copie di cortesia delle fatture; non e' un gestionale fiscale certificato.",
      "Controlla sempre importi, aliquote IVA, cassa, ritenuta, bollo e diciture prima di inviare un documento. Le impostazioni fiscali vanno verificate con il tuo commercialista: la responsabilita' dei documenti emessi resta tua."),
    sezione("Fatture",
      "In Italia la fattura valida ai fini fiscali e' quella elettronica in formato XML trasmessa al Sistema di Interscambio (SdI). Il PDF prodotto da questa app e' solo una copia di cortesia e lo riporta in fondo alla pagina.",
      "Numera le fatture qui solo se usi la stessa numerazione anche per le fatture elettroniche, oppure usa il numero come riferimento interno."),
    sezione("I tuoi dati",
      "Sei responsabile di fare backup regolari: senza un backup, la perdita o il ripristino del dispositivo comporta la perdita dei dati."),
  ],
  guida: () => [
    intestazionePagina("Guida e installazione", "Usa l'app su telefono, tablet e computer."),
    sezione("Android",
      elenco(
        h("span", {}, "App: ", h("a", { href: URL_APK }, "scarica l'APK"), ", aprilo e consenti l'installazione da questa origine quando Android lo chiede (l'app non e' sul Play Store)."),
        "In alternativa apri questo sito con Chrome e scegli “Installa app” (o “Aggiungi a schermata Home”) dal menu ⋮.")),
    sezione("iPhone e iPad",
      "Apple non permette di installare file APK. Su iPhone/iPad l'app si installa gratuitamente dal sito:",
      elenco("Apri il sito con Safari.", "Tocca il pulsante Condividi (il quadrato con la freccia).", "Scegli “Aggiungi alla schermata Home” e conferma.",
        "Apri l'app dall'icona: funziona a schermo intero e anche senza connessione.")),
    sezione("Computer (Windows, Mac, Linux)",
      "Apri il sito con Chrome, Edge, Firefox o Safari. Con Chrome ed Edge puoi installarlo come app dall'icona nella barra degli indirizzi."),
    sezione("Spostare i dati da un dispositivo all'altro",
      "I dati non si sincronizzano da soli. Sul vecchio dispositivo: Impostazioni › Scarica (o Invia) backup. Sul nuovo: Impostazioni › Ripristina da backup."),
    sezione("Come funziona",
      elenco(
        "Inserisci i tuoi dati in Impostazioni (una volta sola).",
        "Crea un preventivo, salvalo e invialo in PDF.",
        "Quando il cliente accetta, segnalo come accettato; poi emetti la fattura (con eventuale sconto) e, al pagamento, segnala la fattura come pagata.",
        "Una fattura emessa blocca le modifiche al preventivo: per correggere annulla la fattura (il numero non viene riutilizzato) oppure duplica il preventivo.")),
  ],
};

export function vistaInfo(pagina) {
  return h("section", { class: "pagina-info" }, PAGINE[pagina](), h("p", {}, h("a", { href: "#/impostazioni" }, "← Torna alle impostazioni")));
}
