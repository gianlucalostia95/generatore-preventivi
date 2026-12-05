# Manuale d'uso – Generatore di Preventivi

## 1. Installazione

- **Computer**: apri `https://gianlucalostia95.github.io/generatore-preventivi/`
  con Chrome, Edge, Firefox o Safari. Con Chrome/Edge puoi installarla come
  app dall'icona nella barra degli indirizzi.
- **Android**: scarica `generatore-preventivi.apk` dalla release
  [`apk-latest`](https://github.com/gianlucalostia95/generatore-preventivi/releases/tag/apk-latest),
  aprilo e consenti l'installazione da questa origine. Gli aggiornamenti si
  installano sopra la versione esistente senza perdere i dati.
- **iPhone/iPad**: apri il sito con **Safari**, tocca Condividi e poi
  "Aggiungi alla schermata Home". Usa sempre l'icona sulla Home: i dati del
  sito aperto in Safari e quelli dell'app sulla Home sono separati.

## 2. Primo avvio: i tuoi dati

*Impostazioni › I tuoi dati*: nome o ragione sociale (obbligatorio), P.IVA o
codice fiscale, indirizzo, contatti, email, IBAN.

Fisco:

- **Regime ordinario**: IVA per voce (22, 10, 5, 4 o 0%). La ritenuta
  d'acconto (20% predefinito) si attiva nel singolo preventivo, per i clienti
  sostituti d'imposta.
- **Regime forfettario**: nessuna IVA e nessuna ritenuta; sul documento viene
  stampata la dicitura di legge (modificabile). Con "bollo automatico" attivo
  si aggiungono 2 € quando l'importo supera 77,47 €.
- **Cassa**: rivalsa INPS 4% (gestione separata) o contributo della cassa
  professionale, calcolati sul totale delle prestazioni.

Puoi anche impostare validità e note predefinite dei nuovi preventivi.

## 3. Creare un preventivo

*Nuovo*: il numero è proposto in automatico (`ANNO-NNN`), modificabile.
Scegli un cliente dalla rubrica o scrivi i suoi dati (con "Salva il cliente in
rubrica" lo ritrovi la volta dopo). Aggiungi le voci: descrizione, quantità
(fino a 3 decimali, es. `2,5`), prezzo (es. `1.250,00` o `1250`), IVA. Il
riepilogo si aggiorna mentre scrivi. Se un dato non è valido, il messaggio
compare sotto il campo e in cima al modulo.

Se esci dalla pagina con modifiche non salvate, l'app chiede conferma.

## 4. Dal preventivo alla fattura

Nella scheda del documento:

1. **Segna come accettato** quando il cliente accetta.
2. **Emetti fattura**: puoi applicare uno sconto in percentuale o in euro. Il
   numero (`FT-ANNO-NNN`) è progressivo per anno e non viene mai riutilizzato.
3. **Segna come pagata** quando incassi.

Ogni passaggio si può annullare. Una fattura emessa blocca modifiche ed
eliminazione del preventivo: per correggere, annulla la fattura (il numero
resta registrato tra le fatture annullate) oppure **duplica** il preventivo.

PDF: *Apri* (computer), *Scarica*/*Salva*, *Condividi* (WhatsApp, email,
Drive...). La fattura in PDF riporta in fondo "documento di cortesia": la
fattura fiscale è quella elettronica inviata allo SdI con il tuo gestionale o
con il portale "Fatture e Corrispettivi".

## 5. Storico ed esportazioni

*Storico*: ricerca per numero, cliente o P.IVA; filtri per stato e anno; il
totale si aggiorna con i filtri. *Esporta Excel* / *Esporta CSV* salvano
l'elenco filtrato con imponibile, IVA, totale, ritenuta, netto, numero e
date di fattura e pagamento.

## 6. Backup (importante)

I dati sono **solo** sul dispositivo. In *Impostazioni › Backup*:

- *Scarica backup* / *Invia backup* crea un file `.json` con tutto (profilo,
  clienti, documenti, numerazione). Conservalo su Drive, email o chiavetta.
- *Ripristina da backup* sostituisce tutti i dati del dispositivo con quelli
  del file (chiede conferma).

La home ricorda di fare il backup se non lo fai da 30 giorni. Con il backup
sposti i dati su un altro telefono o computer.

## 7. Problemi

- **Un errore imprevisto**: *Impostazioni › Diagnostica › Copia per la
  segnalazione* e incolla il testo nella segnalazione (resta sul dispositivo
  finché non lo copi tu).
- **Nuova versione disponibile** (sito/PWA): compare una barra "Aggiorna ora".
- **Android blocca l'installazione**: consenti l'installazione di app dal
  browser o dal gestore file usato per aprire l'APK.
- **iPhone**: se non usi il sito per molte settimane, Safari può cancellarne i
  dati; l'app sulla schermata Home non ha questo limite, ma fai comunque
  backup regolari.
