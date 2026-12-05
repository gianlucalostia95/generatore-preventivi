# Generatore di Preventivi

App gratuita per creare **preventivi** e **fatture di cortesia** in PDF, con
rubrica clienti, storico con gli stati (emesso, accettato, fatturato, pagato)
ed esportazione in Excel. Funziona su **Android** (APK), **iPhone/iPad** (app
dalla schermata Home), **computer** (browser) e anche **senza connessione**.

Non ci sono server, account o costi: i dati restano sul dispositivo
(IndexedDB) e si spostano da un dispositivo all'altro con il backup.

## Dove si usa

| Dispositivo | Come |
|---|---|
| Computer | Apri il sito: `https://gianlucalostia95.github.io/generatore-preventivi/` |
| Android | Scarica l'APK dalla [release `apk-latest`](https://github.com/gianlucalostia95/generatore-preventivi/releases/tag/apk-latest) e installalo (consenti "origini sconosciute") |
| iPhone / iPad | Apri il sito con Safari › Condividi › **Aggiungi alla schermata Home** |

Apple non permette di installare APK né app fuori dall'App Store senza un
account sviluppatore a pagamento: su iOS l'app è la stessa del sito,
installata come PWA (a schermo intero, offline).

## Funzionalità

- Profilo del mittente con regime **ordinario** o **forfettario** (dicitura di
  legge, niente IVA, bollo automatico da 2 € sopra 77,47 €), **rivalsa INPS** o
  contributo cassa, **ritenuta d'acconto** per clienti sostituti d'imposta.
- Voci con quantità decimali e IVA per riga; IVA calcolata sull'imponibile di
  ogni aliquota; importi in centesimi interi (nessun errore di arrotondamento).
- Controlli su P.IVA, codice fiscale, IBAN ed email, con errori sul campo.
- Ciclo di vita: preventivo emesso → accettato → fattura emessa (con sconto
  facoltativo) → pagata, con annullamenti. Numerazione delle fatture
  progressiva per anno, assegnata in modo atomico e mai riutilizzata.
- PDF con testo a capo, più pagine, caratteri accentati e tipografici, nota
  "documento di cortesia" sulle fatture.
- Storico con ricerca e filtri, esportazione Excel (.xlsx) e CSV protetti
  dalle formule malevole.
- Backup e ripristino in un file JSON, promemoria di backup, cancellazione di
  tutti i dati, registro errori locale.

## Sviluppo

Requisiti: Node.js 22 o superiore (24 per i comandi di Capacitor).

```bash
npm ci
```

```bash
npm run dev        # build e server locale su http://localhost:8080
```

```bash
npm test           # test unitari (calcoli, archivio, PDF, export)
```

```bash
npm run e2e        # test end-to-end con Playwright
```

Struttura:

- `app/` – sorgenti dell'app (HTML, CSS, moduli JavaScript senza bundler)
  - `js/modello.js` calcoli fiscali e validazioni (logica pura)
  - `js/db.js` archivio IndexedDB, numerazione, backup
  - `js/pdf.js` generazione dei PDF (jsPDF)
  - `js/viste/` le pagine dell'interfaccia
- `scripts/build.mjs` – crea `www/` (sito e contenuto dell'APK)
- `android/` – progetto Android generato da Capacitor
- `test/` – test unitari (`node --test`) ed end-to-end (Playwright)
- `strumenti/migra_da_sqlite.py` – importa i dati della vecchia versione Python

## Pubblicazione (GitHub Actions, gratuito)

Il workflow `.github/workflows/ci.yml` a ogni push esegue i test e compila
l'APK; sul branch `main` pubblica anche il sito su GitHub Pages e aggiorna
l'APK nella release `apk-latest`.

Da fare **una sola volta**: *Settings › Pages › Build and deployment ›
Source: GitHub Actions*.

### Firma dell'APK

Senza configurazione l'APK è firmato con la chiave di **test** inclusa nel
repository (`android/app/chiave-test.jks`): va bene per provare e far provare
l'app, ma chiunque può firmare APK con la stessa chiave. Per usare una chiave
personale, crea un keystore e aggiungi questi segreti del repository
(*Settings › Secrets and variables › Actions*): `ANDROID_KEYSTORE_BASE64`
(il file `.jks` in base64), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`,
`ANDROID_KEY_PASSWORD`. Cambiando chiave, l'app già installata va
disinstallata prima di installare la nuova: **fai prima un backup**.

## Dati della vecchia versione (Python)

```bash
python strumenti/migra_da_sqlite.py preventivi.db backup_migrato.json
```

Poi nell'app: *Impostazioni › Ripristina da backup*.

## Avvertenze

Le fatture prodotte sono **copie di cortesia**: la fattura valida ai fini
fiscali è quella elettronica trasmessa allo SdI. Le impostazioni fiscali vanno
verificate con il proprio commercialista. Licenza: MIT.
