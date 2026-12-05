# Production Readiness Review — Generatore di Preventivi

Data dell'analisi: 5 dicembre 2026
Codice analizzato: branch `claude/cool-johnson-whhgpi`, commit `8576b26` (= `main` + il commit PWA non ancora unito).
Metodo: lettura integrale del codice Python, dei template, del JavaScript e della documentazione; esecuzione di audit delle dipendenze, linter, analisi di sicurezza statica e di uno script di collaudo con casi limite contro l'app FastAPI su un database usa-e-getta. Nessun file del progetto è stato modificato (l'unico file creato è questo report).

**Legenda delle evidenze**
- **[V]** = VERIFICATO: letto nel codice oppure eseguito, con risultato riportato.
- **[S]** = SUPPOSTO: deduzione ragionevole non verificata direttamente (es. comportamento di un servizio esterno che non ho potuto raggiungere).

**Contesto.** Il modello che mi hai mandato aveva i campi di contesto non compilati (descrizione, utenti target, modello di business, test previsto, vincoli). Li ho ricostruiti da `next-steps/piano-preventivi-cloud.md`: liberi professionisti e piccole imprese italiane, freemium con piano a pagamento, validazione a costo quasi zero. Sono ipotesi **[S]**: vanno confermate (vedi Domande aperte).

---

## 1. Verdetto

**NON PRONTA per un test con utenti reali. Punteggio di maturità: 3/10.**

Come strumento personale per una sola persona, sul proprio PC, l'app funziona ed è curata. Così com'è, però, non va messa davanti a utenti esterni:
- la versione pubblicata è aperta a chiunque su internet, senza login, e perde i dati a ogni deploy;
- il PDF, che è il prodotto stesso, diventa illeggibile appena una descrizione è un po' lunga o contiene un apostrofo digitato da telefono;
- la numerazione delle fatture si può rompere con azioni normali (doppia richiesta, modifica dopo l'emissione, eliminazione).

Per la vendita la distanza è molto maggiore: mancano account, multi-utente, pagamenti, documenti legali e le funzioni fiscali che il target italiano si aspetta.

Un test **supervisionato, in locale, con 2-3 persone di fiducia e dati fittizi** diventa ragionevole dopo la Fase 1 del piano d'azione (stima: 3-5 giorni di lavoro).

---

## 2. Bloccanti (da risolvere PRIMA di qualsiasi utente reale)

| # | Bloccante | Evidenza |
|---|---|---|
| B1 | **Nessuna autenticazione su un sito pubblico.** Chiunque conosca l'URL di Render può leggere, modificare ed eliminare tutti i preventivi, i clienti e il profilo aziendale. | [V] Nessun controllo di accesso in `webapp/routers/*.py` e `webapp/main.py`; `render.yaml:24` espone su `0.0.0.0`. Collaudo: `GET /storico` e `POST /clienti` rispondono 200 senza credenziali. |
| B2 | **Perdita dei dati garantita sul deploy e nessun backup.** Ogni deploy (e ogni riavvio del container) azzera il database. | [V] `render.yaml:11-17` (lo dichiara esplicitamente), `render.yaml:22` (`plan: free`), `database.py:28` (percorso del DB accanto al codice, non configurabile). Nessuno script di backup nel repository. |
| B3 | **PDF illeggibile con contenuti realistici.** Le descrizioni non vanno a capo e si sovrappongono alle colonne vicine; apostrofi e virgolette tipografiche (inseriti in automatico da iPhone e da Word) e il trattino lungo diventano `?`. | [V] `pdf_generator.py:183` usa `cell()` a larghezza fissa di 70 mm senza a capo; `pdf_generator.py:59` sostituisce con `?` tutto ciò che non è Latin-1. Collaudo: PDF con la descrizione "L'installazione "chiavi in mano" dell'impianto…" → testo sovrapposto a quantità, prezzo e IVA, e `L?installazione ?chiavi in mano?`. |
| B4 | **Numerazione delle fatture non affidabile.** (a) Una semplice richiesta GET emette una fattura; (b) richieste simultanee consumano più numeri; (c) un preventivo già fatturato si può modificare: la fattura cambia importo mantenendo numero e data; (d) un preventivo fatturato si può eliminare, lasciando un buco nella numerazione. | [V] (a) `webapp/routers/preventivi.py:305` è un `GET` che chiama `genera_fattura_da_preventivo`; (b) `database.py:488-489` fa prima il controllo e poi l'assegnazione, senza lock. Collaudo: 8 richieste simultanee sullo stesso preventivo hanno prodotto 8 numeri diversi (FT-002…FT-009) e restituito 8 PDF con numeri diversi; (c) `_storico_fragment.html:93` mostra "Modifica" anche per le fatture. Collaudo: fattura FT-2026-001 da 122 € a 1.220 €, stesso numero; (d) `_storico_fragment.html:96`. Collaudo: eliminazione di un preventivo fatturato → 200. |
| B5 | **Input non validati: errori 500 DOPO il salvataggio e dati corrotti che bloccano altre funzioni.** Una data non ISO, un numero di preventivo con "€" o una validità enorme vengono salvati nel DB e poi la risposta fallisce con un 500. L'utente riprova e riceve "numero già esistente". Il dato corrotto rompe per sempre il riscaricamento di quel PDF e l'export XLSX dell'intero storico. | [V] `preventivi.py:129` (`data: str`), `:130` (validità senza limiti), `:183` salva prima di `:193` (`date.fromisoformat`), `:220-222` (header con caratteri non Latin-1). Collaudo: casi 1, 2 e 4 → 500 con record salvato; dopo, `GET /storico/export.xlsx` → 500 e `GET /preventivi/{id}/preventivo.pdf` → 500. |
| B6 | **(Solo se il test usa dati reali di clienti)** Manca qualsiasi base privacy: nessuna informativa, nessun accordo con i tester, dati di persone terze su un server pubblico senza protezione. | [V] Nessun documento di privacy o termini nel repository. Il `README.md:102-108` afferma "Non viene inviato nulla a servizi esterni", in contraddizione con `render.yaml` e con il caricamento di Google Fonts (`base.html:16-17`). |

---

## 3. Punti di forza (da preservare)

- **SQL sempre parametrizzato** [V]: tutte le query in `database.py` usano segnaposto `?`/`:nome`; i filtri dinamici (`database.py:393-430`) concatenano solo frammenti fissi. Nessuna SQL injection trovata.
- **Totali ricalcolati dal server** [V]: `webapp/calcoli.py:13-45`, usato da `preventivi.py:139`. Il totale salvato non dipende dal JavaScript del browser.
- **Fotografia dei dati nel documento** [V]: mittente e cliente vengono copiati in ogni preventivo (`database.py`, schema `preventivi`). Eliminare o modificare un cliente non altera i documenti già emessi. È la scelta corretta per documenti di valore commerciale.
- **Contatore fatture monotono, mai riutilizzato** [V]: tabella `contatori_fattura` e `database.py:436-465`. L'intento è giusto; vanno chiuse le falle del punto B4.
- **Protezione XSS di base corretta** [V]: Jinja2 fa l'escape automatico (collaudo: `<script>` salvato come nome cliente viene mostrato come `&lt;script&gt;`); il JSON incluso nella pagina neutralizza `</`; il JavaScript usa `textContent` e non `innerHTML` per i dati utente.
- **Nessun segreto nella cronologia git** [V]: scansione di `git log --all -p` senza risultati; `preventivi.db` e `certs/` sono in `.gitignore` e non sono mai stati committati.
- **Codice leggibile e commentato** [V]: docstring in italiano che spiegano il *perché* delle scelte (es. `database.py:436-447`), nomi espliciti, linter pulito sugli errori veri (ruff `F`/`E9`/`B`: 0 problemi).
- **Interfaccia web curata** [V]: responsive, tema scuro, attenzione all'accessibilità (link "salta al contenuto", `aria-*`, `prefers-reduced-motion` in `home.js`), PWA installabile.
- **Dipendenze dirette con versione fissata** [V]: `requirements.txt`.
- **Licenze delle dipendenze compatibili con la vendita** [V]: MIT/BSD/Apache, più fpdf2 in LGPL-3.0 (vedi §4, aspetti commerciali).

---

## 4. Debolezze per gravità

Effort: **S** = meno di mezza giornata · **M** = 1-3 giorni · **L** = più di 3 giorni.

### Critica

**C1 — Nessuna autenticazione né autorizzazione.**
- Evidenza [V]: nessuna dipendenza di sicurezza nei router; `/docs` e `/openapi.json` sono pubblici (collaudo: 200). L'app Streamlit non imposta `server.address` (`.streamlit/config.toml`, `avvia_preventivi.vbs:9`) e il default di Streamlit 1.62 è "non impostato" (verificato nel sorgente `streamlit/config.py`).
- Rischio: su Render chiunque cancella o legge tutto. In locale, ne consegue che Streamlit ascolta anche sulla rete Wi-Fi [S: comportamento di Tornado senza indirizzo, non eseguito].
- Soluzione: per il test, HTTP Basic Auth con credenziali da variabile d'ambiente (middleware di poche righe) e `--server.address 127.0.0.1` per Streamlit. Per la vendita: account veri (Fase 1 del piano, Supabase Auth o equivalente).
- Effort: S per il test, L per la vendita.

**C2 — Persistenza e backup inesistenti in produzione.**
- Evidenza [V]: `render.yaml:11-22`, `database.py:28`; nessun meccanismo di export o import completo del database.
- Rischio: i tester perdono il lavoro a ogni deploy; nessun ripristino possibile.
- Soluzione: DB su disco persistente (Render a pagamento con disco) oppure Postgres gestito; percorso o URL del DB da variabile d'ambiente; backup automatico giornaliero e una funzione "esporta tutti i miei dati".
- Effort: M.

**C3 — Integrità della numerazione fiscale delle fatture** (vedi B4).
- Evidenza [V]: `preventivi.py:305` (GET con effetti collaterali), `database.py:488-489` (race condition dimostrata), `_storico_fragment.html:93,96` (modifica ed eliminazione permesse dopo la fattura).
- Rischio: fatture con lo stesso numero ma importi diversi; numeri saltati; numeri consumati da crawler o anteprime di link [S] sul sito pubblico. Anche per un documento "di cortesia" è un problema serio di credibilità e di coerenza con la fattura elettronica vera.
- Soluzione: emissione via `POST`; assegnazione atomica (`UPDATE … WHERE numero_fattura IS NULL` dentro una transazione `BEGIN IMMEDIATE`); blocco di modifica ed eliminazione dopo la fattura (solo "annulla fatturazione", tracciata); log delle fatture annullate.
- Effort: S-M.

**C4 — Layout PDF non adatto a contenuti reali** (vedi B3).
- Evidenza [V]: `pdf_generator.py:183` (nessun a capo), `pdf_generator.py:47-59` (solo Latin-1, font standard Helvetica).
- Rischio: il documento consegnato al cliente finale è illeggibile, e il PDF è l'output principale del prodotto.
- Soluzione: `multi_cell` con altezza della riga calcolata, oppure le tabelle di fpdf2 (`pdf.table()`); font TTF Unicode incorporato (es. DejaVu o Noto) per avere "€", apostrofi e trattini corretti; test di regressione visiva su 3-4 documenti tipo.
- Effort: M.

### Alta

**A1 — Validazione degli input assente o debole** (vedi B5).
- Evidenza [V]:
  - `preventivi.py:103-107`: prezzi negativi e IVA arbitraria accettati (collaudo: totale -610 € accettato; IVA 1000% accettata);
  - `preventivi.py:129-130`: data come stringa libera, validità senza limiti;
  - `storico.py:19-25`: filtri non validi → 500 (collaudo: `?data_da=abc` e `?importo_min=abc` → 500);
  - nessun controllo su P.IVA, codice fiscale, email o IBAN.
- Rischio: errori 500, dati corrotti, documenti con importi assurdi.
- Soluzione: tipi Pydantic stretti (`date`, `conint(ge=0, le=365)`, `confloat(ge=0)`, aliquota ammessa), controlli prima del salvataggio, lunghezze massime, filtri non validi ignorati.
- Effort: S.

**A2 — Formula injection negli export XLSX e CSV.**
- Evidenza [V]: `esportazione_xlsx.py:32` scrive i valori così come sono; collaudo: un cliente di nome `=HYPERLINK("http://evil.example","Clicca")` diventa una **formula attiva** nel file XLSX (tipo cella `f`). Il CSV (`storico.py:77-90`) non applica alcun escape.
- Rischio: un dato inserito da altri (in futuro anche il cliente finale) esegue formule o link malevoli nell'Excel del commercialista.
- Soluzione: per le celle di testo che iniziano con `= + - @ \t \r`, anteporre `'` oppure impostare esplicitamente il tipo stringa.
- Effort: S.

**A3 — Due interfacce duplicate e già divergenti (Streamlit e FastAPI).**
- Evidenza [V]: la logica di calcolo è duplicata in `Generazione_Preventivo.py:280-310` e `webapp/calcoli.py:13-45` (lo dichiara la docstring di `calcoli.py`). Bug concreto: lo Storico Streamlit rigenera la fattura **senza lo sconto** applicato dal sito web (`pages/3_Storico_Preventivi.py:194-216` usa i totali originali e non passa `info_sconto`), quindi lo stesso numero di fattura produce due PDF con totali diversi.
- Rischio: ogni modifica va fatta due volte; incoerenze sui documenti.
- Soluzione: scegliere una sola interfaccia (consiglio FastAPI) e archiviare l'altra.
- Effort: S (decisione) + S (rimozione).

**A4 — Zero test automatici e nessuna CI.**
- Evidenza [V]: nessun file di test, nessun `pytest.ini` o `pyproject.toml`, nessuna cartella `.github/`.
- Rischio: le regressioni sui calcoli (IVA, sconti, numerazione) arrivano direttamente agli utenti.
- Soluzione: test pytest per `calcoli.py` e `database.py` (stati e numerazione), test API con `TestClient`, controllo visivo del PDF su casi limite, workflow GitHub Actions con test, ruff e pip-audit.
- Effort: M.

**A5 — Dipendenze vulnerabili, con l'aggiornamento bloccato da Streamlit.**
- Evidenza [V]: `pip-audit -r requirements.txt` → **42 vulnerabilità note, tutte in Pillow 12.3.0** (risolte nella 13.0.0). Pillow arriva come dipendenza indiretta di fpdf2 e Streamlit, e `streamlit==1.62.0` impone `pillow<13` (metadati PyPI), quindi l'aggiornamento è impossibile finché Streamlit resta nello stesso `requirements.txt`. Render installa Streamlit anche se il sito non lo usa (`render.yaml:23`).
- Rischio: Pillow serve a fpdf2 solo per le immagini, che oggi l'app non usa; lo sfruttamento reale oggi è quindi improbabile [S]. Diventa concreto appena si aggiunge il logo caricato dall'utente.
- Soluzione: un `requirements` separato per il sito (senza Streamlit) e Pillow ≥ 13; vincolare anche le dipendenze indirette (lockfile).
- Effort: S.

**A6 — Calcoli monetari in virgola mobile e arrotondamenti discutibili.**
- Evidenza [V]:
  - importi `REAL` nel DB e `float` in Python;
  - `round()` di Python su float: collaudo con 0,5 × 2,25 = 1,125 → **1,12** invece di 1,13 (`calcoli.py:29`);
  - IVA arrotondata riga per riga e poi sommata (`pdf_generator.py:72`): con 5 righe da 1,02 € al 22% l'IVA risulta **1,10 €** contro **1,12 €** calcolati sull'imponibile per aliquota;
  - il calcolo "live" in JavaScript (`preventivo.js:43`) non arrotonda per riga, quindi l'anteprima e il PDF possono differire di qualche centesimo.
- Rischio: centesimi diversi da quelli del gestionale o del commercialista; perdita di fiducia. La prassi fiscale corretta (IVA sull'imponibile per aliquota) è da confermare con un commercialista [S].
- Soluzione: `decimal.Decimal` con `ROUND_HALF_UP`; IVA calcolata sull'imponibile per aliquota; importi salvati in centesimi interi.
- Effort: M.

**A7 — Funzioni fiscali attese dal target italiano assenti.**
- Evidenza [V]: nessuna occorrenza di ritenuta, bollo, forfettario, franchigia, cassa previdenziale o rivalsa nel codice.
- Rischio: buona parte dei liberi professionisti è in regime forfettario, quindi senza IVA, con dicitura obbligatoria e marca da bollo sopra 77,47 €; molti emettono ritenuta d'acconto o contributo integrativo [S, da validare con il target]. Senza queste funzioni il prodotto non è utilizzabile per una parte rilevante del mercato.
- Soluzione: profilo fiscale del mittente (ordinario o forfettario) con dicitura automatica, bollo, ritenuta e cassa.
- Effort: M-L.

**A8 — Nessuna osservabilità.**
- Evidenza [V]: nessun uso di `logging`, nessun error tracking, nessun endpoint di health check. Gli errori 500 restituiscono un testo generico e non lasciano traccia (salvo i log di default di uvicorn [S]).
- Rischio: durante il test non saprai cosa è andato storto né a chi.
- Soluzione: logging strutturato con un identificativo di richiesta, Sentry (piano gratuito) o simile, endpoint `/health`, gestore centralizzato delle eccezioni con un messaggio comprensibile per l'utente.
- Effort: S.

### Media

**M1 — Hardening HTTP assente.**
- Evidenza [V]: nessun header `Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options` o `Strict-Transport-Security` (collaudo, punto 17); documentazione API pubblica (`/docs` → 200); form POST senza token CSRF (`clienti.html`, `_storico_fragment.html`).
- Rischio: clickjacking; un sito malevolo visitato dall'utente può inviare POST al server locale `https://localhost:8443` (es. eliminare clienti) [S: attacco plausibile, non eseguito].
- Soluzione: middleware con gli header di sicurezza, `docs_url=None` in produzione, token CSRF (o cookie `SameSite` quando arriverà il login).
- Effort: S.

**M2 — Nessun limite di dimensione o di frequenza delle richieste.**
- Evidenza [V]: collaudo con 20.000 voci in una richiesta → accettata, 4,2 s di CPU, PDF da 1 MB; nessun rate limiting.
- Rischio: un singolo client saturo blocca l'istanza gratuita.
- Soluzione: massimo N voci e lunghezze massime nei modelli Pydantic; rate limit (es. slowapi) o limite al proxy.
- Effort: S.

**M3 — Date e anno calcolati sull'orologio del server.**
- Evidenza [V]: `database.py:274, 449, 490, 552, 573` usano `date.today()` e `datetime.now()` senza fuso orario.
- Rischio [S: Render usa UTC]: una fattura emessa a Capodanno dopo mezzanotte italiana riceve anno e data dell'anno precedente.
- Soluzione: `zoneinfo("Europe/Rome")` in un unico helper.
- Effort: S.

**M4 — Errori fuorvianti.**
- Evidenza [V]: `database.py:365-367` trasforma *qualsiasi* `IntegrityError` in "numero già esistente". Collaudo: `PUT /api/preventivi/9999` (preventivo inesistente) → 409 "Esiste già un preventivo con il numero…". In `fattura.js:79-99` un errore nella generazione della fattura chiude il modale senza alcun messaggio. In `fattura.js:31-33` un errore di rete all'apertura è ignorato in silenzio.
- Soluzione: distinguere i casi (404 per l'id inesistente), mostrare sempre un messaggio di errore.
- Effort: S.

**M5 — Google Fonts caricati da server esterni.**
- Evidenza [V]: `base.html:16-17`.
- Rischio: trasferimento dell'IP del visitatore a Google senza consenso; in UE esistono sentenze che lo considerano illecito [S, valutazione legale].
- Soluzione: font in locale dentro `webapp/static`.
- Effort: S.

**M6 — Documentazione incoerente e incompleta.**
- Evidenza [V]:
  - il README descrive solo Streamlit (`README.md:61-70`) e non come avviare il sito FastAPI;
  - il comando per generare `certs/`, necessario a `avvia_sito.bat:3`, non è documentato da nessuna parte, anche se `.gitignore` afferma che sta "in next-steps/ o nel README";
  - `README.md:41` contiene `cd creazione_preventivi` (nome di cartella sbagliato);
  - `README.md:8` e `:106` ("nulla a servizi esterni") sono falsi con Render e Google Fonts;
  - `MANUALE.md:78` cita Pandas, che è stato rimosso;
  - `istruzioni_preventivi.md` e il piano in `next-steps/` descrivono un'architettura che non c'è più (Streamlit come base del prodotto).
- Rischio: chi installa da zero non riesce ad avviare il sito.
- Effort: S.

**M7 — Configurazione non separata tra sviluppo e produzione; setup non riproducibile.**
- Evidenza [V]: nessuna variabile d'ambiente letta dal codice; percorso del DB fisso (`database.py:28`); versione di Python non fissata per Render (`render.yaml`); dipendenze indirette non bloccate; migrazioni dello schema fatte a mano all'avvio (`database.py:142-165`), senza versionamento.
- Soluzione: `settings` da variabili d'ambiente (pydantic-settings), `PYTHON_VERSION` su Render, lockfile, migrazioni versionate (anche solo una tabella `schema_version`).
- Effort: S-M.

**M8 — Modello dati a utente singolo.**
- Evidenza [V]: `profilo_mittente` con `CHECK (id = 1)`; nessuna colonna `utente_id`; numerazione globale.
- Rischio: impossibile ospitare più clienti paganti senza riscrivere schema e query.
- Soluzione: Fase 1 del piano (`utente_id` ovunque e isolamento dei dati).
- Effort: L.

**M9 — Formati non italiani nei documenti.**
- Evidenza [V]: il PDF mostra `1200.00 EUR` (`pdf_generator.py:185-188`), la home `"%.2f"` (`home.html`), mentre il form usa `it-IT` (`preventivo.js:13`), quindi i formati sono incoerenti tra loro.
- Soluzione: formattazione unica `1.200,00 €`.
- Effort: S.

### Bassa

- **L1** [V] `@app.on_event("startup")` è deprecato (`main.py:30`) → usare `lifespan`. S.
- **L2** [V] ruff: 29 segnalazioni stilistiche (11 `Optional` impliciti come `sconto_tipo: str = None`, 7 `noqa` inutili, import non ordinati). Nessun errore funzionale. S.
- **L3** [V] bandit B704 su `templating.py:21` (`Markup(json.dumps(...))`): oggi sicuro perché usato solo dentro `<script type="application/json">` con `</` neutralizzato; meglio usare `jinja2.utils.htmlsafe_json_dumps`. S.
- **L4** [V] Parametri delle query non codificati negli URL di export (`clienti.html:9`, `_storico_fragment.html:11,15`): una ricerca con `&` rompe il link. S.
- **L5** [V] Commenti legati alla macchina di sviluppo ("Smart App Control", `Generazione_Preventivo.py:222-224`) e file di istruzioni obsoleti. S.
- **L6** [V] La home carica tutti i preventivi a ogni visita (`main.py:68`), lo storico non ha paginazione (`database.py:425`). Irrilevante sotto qualche migliaio di record, da sistemare per la scala. S.
- **L7** [V] Il commit PWA (`8576b26`) non è ancora su `main`. S.

### Aspetti commerciali

- **Licenze delle dipendenze** [V da metadati PyPI]: FastAPI MIT, uvicorn BSD-3, Jinja2 BSD-3, python-multipart Apache-2.0, openpyxl MIT, Streamlit Apache-2.0, **fpdf2 LGPL-3.0**.
  - Come servizio web (SaaS) non c'è alcun obbligo.
  - Se un giorno distribuissi l'app installabile, la LGPL richiede di includere la licenza e di permettere la sostituzione della libreria (con Python è normalmente soddisfatto) [S, non è consulenza legale].
- **Il tuo codice** [V]: licenza MIT (`LICENSE`) e repository **pubblico** (API GitHub: `private: false`). Chiunque può copiarlo e rivenderlo legalmente. Se intendi vendere, decidi prima di andare avanti se rendere privato il repository e cambiare licenza.
- **Termini di servizio, privacy policy, cookie policy**: assenti [V]. Obbligatori prima di qualsiasi utente pagante, e anche per la verifica dell'app Google se userai il login con Google (`next-steps/piano-preventivi-cloud.md`).
- **Pagamenti e account**: assenti [V]. Nessuna gestione di abbonamenti, limiti di piano o fatturazione degli abbonati.
- **Posizionamento "fattura"**: il PDF si intitola "FATTURA" (`preventivi.py:337`) anche se ora riporta la nota di cortesia. In Italia la fattura elettronica via SdI è obbligatoria per la quasi totalità degli operatori, forfettari inclusi dal 2024 [S, da confermare]. Il valore percepito di una "fattura di cortesia" è quindi limitato e il nome può confondere. Valuta "Proforma" o "Avviso di parcella", oppure l'integrazione con SdI tramite un intermediario.

---

## 5. Piano d'azione

### Fase 1 — Prima del test con utenti reali (obbligatoria) · stima 3-5 giorni
1. Accesso protetto: Basic Auth da variabile d'ambiente sul sito; Streamlit solo su `127.0.0.1` (C1). **S**
2. Persistenza: disco persistente o DB gestito + backup giornaliero + "esporta tutti i dati" (C2). **M**
3. Numerazione fatture: POST, assegnazione atomica, blocco di modifica ed eliminazione dopo la fattura (C3). **S-M**
4. PDF: a capo nelle descrizioni + font Unicode (C4). **M**
5. Validazione degli input con tipi stretti, prima di salvare (A1, B5). **S**
6. Una sola interfaccia: archiviare Streamlit o allinearlo (A3). **S**
7. Logging + error tracking + `/health` (A8). **S**
8. Test minimi su calcoli, stati e numerazione (A4). **M**
9. Patto con i tester: dati fittizi, oppure una breve informativa se useranno dati reali (B6). **S**

### Fase 2 — Prima della commercializzazione
1. Account, multi-utente e isolamento dei dati (M8, C1). **L**
2. Calcoli in `Decimal` e IVA per aliquota, validati da un commercialista (A6). **M**
3. Regimi fiscali: forfettario, bollo, ritenuta, cassa (A7). **M-L**
4. Hardening: header di sicurezza, CSRF, rate limit, limiti di dimensione, Google Fonts in locale (M1, M2, M5). **S**
5. Dipendenze: requirements separati, Pillow ≥ 13, lockfile, CI con pip-audit (A5, M7). **S**
6. Documenti legali: Termini, Privacy, Cookie; scelta della licenza e della visibilità del repository. **M** (più un consulente)
7. Pagamenti (Stripe) e limiti dei piani. **M**
8. Fuso orario Europe/Rome; formati italiani (M3, M9). **S**
9. Documentazione aggiornata, unica, con setup riproducibile (M6). **S**

### Fase 3 — Miglioramenti successivi
- Logo aziendale nel PDF, modelli di documento personalizzabili.
- Invio del preventivo via email dal sistema e accettazione online da parte del cliente.
- Stati "Rifiutato" e "Scaduto"; promemoria per le scadenze di pagamento.
- Paginazione e ricerca full-text nello storico (L6).
- Integrazione SdI tramite un intermediario, se validata dalla domanda.
- App Android (TWA) dalla PWA, solo dopo che il backend è stabile.

---

## 6. Quick win (meno di un'ora ciascuno)

1. `Content-Disposition` con nome file "ripulito" (o RFC 5987): elimina i 500 con "€" e virgolette nel numero (`preventivi.py:220-222, 283, 365`).
2. `data: date` e validità `0-365` nel modello Pydantic: errore 422 chiaro invece di un 500 dopo il salvataggio (`preventivi.py:129-130`).
3. `quantita`, `prezzo_unitario ≥ 0` e aliquota tra `0` e `100` (`preventivi.py:103-107`).
4. Filtri dello storico tolleranti: valori non validi ignorati invece di un 500 (`storico.py:16-26`).
5. Escape delle formule negli export XLSX e CSV (`esportazione_xlsx.py:32`, `storico.py:81`).
6. Nascondere "Modifica" ed "Elimina" per i preventivi fatturati (`_storico_fragment.html:93-97`).
7. `docs_url=None, openapi_url=None` in produzione e middleware con gli header di sicurezza (`main.py:27`).
8. `--server.address 127.0.0.1` negli script Streamlit (`avvia_preventivi.bat:3`, `.vbs:9`).
9. `requirements-web.txt` senza Streamlit, con Pillow ≥ 13, usato da Render (`render.yaml:23`).
10. Correggere il README: nome della cartella, avvio del sito FastAPI, comando per i certificati, frase sulla privacy (`README.md:8, 41, 61-70, 102-108`).
11. Messaggio d'errore visibile quando la generazione della fattura fallisce (`fattura.js:79-99`).
12. Basic Auth con variabile d'ambiente per il deploy di test (circa 1 ora, riduzione del rischio enorme).

---

## 7. Domande aperte

1. **Contesto non compilato**: confermi target (liberi professionisti e piccole imprese italiane?), modello di business (freemium?), numero di tester, durata e ambiente del test (locale sul PC di ciascuno, oppure il sito su Render?), budget e tempi?
2. **Quale interfaccia è il prodotto**: FastAPI (sito/PWA) o Streamlit? Il report consiglia FastAPI.
3. **Dati reali o fittizi** nel test? Cambia il peso del bloccante B6.
4. **Regime fiscale dei tester e del target**: ordinario, forfettario, professionisti con cassa o ritenuta? Determina la priorità di A7.
5. **La "fattura" resta nel prodotto?** Oppure ti concentri sui preventivi (più proforma) e lasci la fattura vera al software SdI degli utenti?
6. **Stato reale del deploy su Render**: non ho potuto raggiungere il sito da questo ambiente (bloccato dalla rete). Qual è l'URL, è attivo il deploy automatico da `main`, è il piano gratuito?
7. **Repository pubblico e licenza MIT**: sono scelte consapevoli in vista della vendita?
8. **Chi è il titolare del trattamento** e c'è già un commercialista o legale di riferimento per validare calcoli e documenti?

---

## Appendice — Comandi eseguiti e risultati

| Controllo | Risultato |
|---|---|
| `pip-audit -r requirements.txt` | 42 vulnerabilità note, tutte in `pillow 12.3.0` (fix 13.0.0, bloccato da `streamlit 1.62.0` → `pillow<13`) |
| `ruff check` (default, ruff 0.17.6) | 29 segnalazioni stilistiche (RUF013, RUF100, I001, SIM102, UP*) |
| `ruff check --select F,E9,B` | 0 problemi |
| `bandit -r .` | 1 segnalazione Media (B704, `templating.py:21`), valutata a basso rischio |
| Scansione segreti nella cronologia git | nessun segreto, chiave, certificato o database committato |
| Collaudo API con `TestClient` su DB temporaneo | 18 casi; vedi le evidenze nei punti B3-B5, C3, A1, A2, M1, M2, M4 |
| Render PDF con contenuti realistici | sovrapposizione del testo e caratteri `?` (B3) |
| Test automatici del progetto | nessuno presente |
| Build / avvio del sito Render | non verificabile da questo ambiente (rete bloccata) |
| Test su dispositivi reali (Android/iOS) | non eseguiti |

---

## 8. Stato dopo le correzioni (5 dicembre 2026)

Vincolo richiesto: **costo zero**. Per questo l'app è stata riscritta come
applicazione **local-first**: nessun server, nessun account, dati sul
dispositivo (IndexedDB). Il sito è statico su GitHub Pages (gratuito per un
repository pubblico), l'APK Android è compilato da GitHub Actions, su iPhone si
installa come PWA. Senza server spariscono alla radice i problemi di accesso
pubblico, persistenza sul deploy e hardening HTTP.

**Nuovo verdetto: pronta per un test con utenti reali di fiducia (uso
personale, un dispositivo per persona). Maturità stimata 7/10.** Non pronta per
la vendita: vedi i limiti residui.

| Punto | Stato | Come è stato risolto (verificato) |
|---|---|---|
| B1 / C1 accesso pubblico | Risolto | Nessun server né API: i dati non escono dal dispositivo. |
| B2 / C2 perdita dati, backup | Risolto | IndexedDB persistente (`navigator.storage.persist`), backup/ripristino JSON con validazione, promemoria dopo 30 giorni. Test: `test/unit/db.test.mjs`, e2e "backup". |
| B3 / C4 PDF illeggibile | Risolto | `app/js/pdf.js` con tabella a capo su più pagine, caratteri tipografici conservati, formati italiani. Test: `test/unit/pdf.test.mjs` (testo estratto con pdftotext) e controllo visivo. |
| B4 / C3 numerazione fatture | Risolto | Emissione atomica in una sola transazione, idempotente; fatture non modificabili né eliminabili; numeri annullati registrati e mai riusati; contatore per anno. Test: 8 emissioni simultanee → un solo numero. |
| B5 / A1 validazione | Risolto | `validaPreventivo`/`validaProfilo`/`validaCliente` (P.IVA, CF, IBAN, email, date, limiti) prima di ogni salvataggio, errori sul campo. |
| B6 privacy | Risolto | Pagine Privacy, Condizioni d'uso e Guida nell'app; nessun servizio esterno (font inclusi). |
| A2 formula injection | Risolto | `testoSicuroPerFoglio` su CSV e XLSX. Test: `test/unit/esporta.test.mjs`. |
| A3 interfacce duplicate | Risolto | Rimosse Streamlit e FastAPI; un'unica app in `app/`. |
| A4 test e CI | Risolto | 41 test unitari, 7 scenari e2e su desktop, Android (Chromium) e iPhone (WebKit); CI su GitHub Actions. |
| A5 dipendenze vulnerabili | Risolto | `npm audit`: 0 vulnerabilità (controllato anche in CI). |
| A6 virgola mobile | Risolto | Importi in centesimi interi, arrotondamento commerciale con BigInt, IVA per aliquota. |
| A7 funzioni fiscali | In gran parte | Forfettario (dicitura, bollo), rivalsa INPS/cassa, ritenuta d'acconto. Manca la fattura elettronica XML/SdI. |
| A8 osservabilità | Parziale | Registro errori locale copiabile; nessuna telemetria (scelta di privacy). |
| M1, M2, M7 server | Non più applicabili | Nessun server. CSP restrittiva nella pagina. |
| M3 orologio del server | Risolto | Date dal dispositivo dell'utente. |
| M4 errori fuorvianti | Risolto | Messaggi comprensibili, nessun salvataggio parziale (transazioni). |
| M5 Google Fonts | Risolto | Font inclusi nell'app. |
| M6 documentazione | Risolto | `README.md`, `MANUALE.md` riscritti. |
| M8 utente singolo | Accettato | Un profilo per dispositivo: coerente con l'uso previsto. |
| M9 formati italiani | Risolto | Importi `1.234,56 €`, date `gg/mm/aaaa`. |
| L1–L7 | Risolti o non più applicabili | Codice Python rimosso; storico filtrato in memoria (adeguato fino a migliaia di documenti). |

### Limiti residui (da conoscere)

1. **iPhone/iPad**: nessun APK possibile; l'app si installa gratis da Safari
   (PWA). Una vera app iOS richiede l'account sviluppatore Apple (99 €/anno).
2. **Dati per dispositivo**: nessuna sincronizzazione automatica; si spostano
   con il backup. Senza backup, perdere il telefono significa perdere i dati.
3. **Chiave di firma APK di test** inclusa nel repository: adeguata per il test,
   non per la distribuzione pubblica (vedi README, "Firma dell'APK").
4. **Fattura elettronica**: il PDF resta una copia di cortesia.
5. **Vendita**: servirebbero account, sincronizzazione e pagamenti, cioè un
   server (non gratuito) o un servizio esterno.
6. **Render**: la vecchia configurazione è stata rimossa; se esiste ancora un
   servizio su Render, va eliminato dal suo pannello.
