#!/usr/bin/env python3
"""
Converte il database della vecchia versione Python (preventivi.db) in un
file di backup da importare nella nuova app (Impostazioni > Ripristina da
backup). Usa solo la libreria standard di Python.

    python strumenti/migra_da_sqlite.py preventivi.db backup_migrato.json

Il database originale viene aperto in sola lettura e non viene modificato.
"""
import json
import sqlite3
import sys
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP

STATI_VALIDI = {"emesso", "accettato", "fatturato", "pagato"}


def centesimi(valore):
    """Importo in euro (REAL) -> centesimi interi, arrotondamento commerciale."""
    return int((Decimal(str(valore or 0)) * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def testo(valore):
    return str(valore or "").strip()


def colonna(riga, nome, predefinito=None):
    return riga[nome] if nome in riga.keys() else predefinito


def data_iso(valore):
    """Accetta AAAA-MM-GG oppure GG/MM/AAAA; restituisce AAAA-MM-GG."""
    v = testo(valore)[:10]
    for formato in ("%Y-%m-%d", "%d/%m/%Y"):
        try:
            return datetime.strptime(v, formato).strftime("%Y-%m-%d")
        except ValueError:
            pass
    return None


def migra(percorso_db):
    connessione = sqlite3.connect(f"file:{percorso_db}?mode=ro", uri=True)
    connessione.row_factory = sqlite3.Row
    tabelle = {r[0] for r in connessione.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    avvisi = []

    profilo = None
    if "profilo_mittente" in tabelle:
        r = connessione.execute("SELECT * FROM profilo_mittente WHERE id = 1").fetchone()
        if r:
            profilo = {k: testo(colonna(r, k)) for k in ("nome", "piva", "indirizzo", "contatti", "iban")}

    clienti = []
    if "clienti" in tabelle:
        for r in connessione.execute("SELECT * FROM clienti ORDER BY id"):
            clienti.append({
                "id": r["id"], "nome": testo(r["nome"]), "indirizzo": testo(colonna(r, "indirizzo")),
                "piva": testo(colonna(r, "piva")).replace(" ", "").upper(), "email": testo(colonna(r, "email")),
                "sostitutoImposta": False,
            })
    id_clienti = {c["id"] for c in clienti}

    preventivi = []
    adesso = datetime.now(timezone.utc).isoformat()
    for r in connessione.execute("SELECT * FROM preventivi ORDER BY id"):
        data = data_iso(r["data"])
        if not data:
            avvisi.append(f"Preventivo {r['numero']}: data non leggibile ({r['data']!r}), sostituita con oggi.")
            data = datetime.now().strftime("%Y-%m-%d")
        stato = testo(r["stato"]) or "emesso"
        if stato == "preventivo":
            stato = "emesso"
        if stato not in STATI_VALIDI:
            avvisi.append(f"Preventivo {r['numero']}: stato sconosciuto {stato!r}, impostato a 'emesso'.")
            stato = "emesso"
        voci = []
        for v in connessione.execute("SELECT * FROM preventivo_voci WHERE preventivo_id = ? ORDER BY id", (r["id"],)):
            aliquota = float(v["aliquota_iva"] or 0)
            voci.append({
                "descrizione": testo(v["descrizione"]),
                "quantita": round(float(v["quantita"] or 0), 3),
                "prezzoCent": centesimi(v["prezzo_unitario"]),
                "aliquota": int(aliquota) if aliquota.is_integer() else aliquota,
            })
        numero_fattura = testo(colonna(r, "numero_fattura"))
        fattura = None
        if numero_fattura:
            sconto = None
            tipo = testo(colonna(r, "sconto_tipo"))
            valore = colonna(r, "sconto_valore")
            if tipo in ("percentuale", "importo") and valore:
                sconto = {"tipo": tipo, "valore": float(valore) if tipo == "percentuale" else centesimi(valore)}
            fattura = {"numero": numero_fattura, "data": data_iso(colonna(r, "data_fattura")) or data, "sconto": sconto}
        elif stato in ("fatturato", "pagato"):
            avvisi.append(f"Preventivo {r['numero']}: risultava fatturato ma senza numero di fattura, riportato ad 'accettato'.")
            stato = "accettato"
        cliente_id = colonna(r, "cliente_id")
        preventivi.append({
            "id": r["id"],
            "numero": testo(r["numero"]),
            "data": data,
            "validitaGiorni": int(colonna(r, "validita_giorni") or 30),
            "note": testo(colonna(r, "note")),
            "stato": stato,
            "dataAccettazione": data_iso(colonna(r, "data_accettazione")),
            "dataPagamento": data_iso(colonna(r, "data_pagamento")),
            "mittente": {
                "nome": testo(colonna(r, "mittente_nome")), "piva": testo(colonna(r, "mittente_piva")),
                "indirizzo": testo(colonna(r, "mittente_indirizzo")), "contatti": testo(colonna(r, "mittente_contatti")),
                "email": "", "iban": testo(colonna(r, "mittente_iban")), "regime": "ordinario", "cassaTipo": "nessuna",
                "cassaPercentuale": 4, "ritenutaPercentuale": 20, "bolloAutomatico": False,
            },
            "cliente": {
                "id": cliente_id if cliente_id in id_clienti else None,
                "nome": testo(colonna(r, "cliente_nome")), "indirizzo": testo(colonna(r, "cliente_indirizzo")),
                "piva": testo(colonna(r, "cliente_piva")).upper(), "email": testo(colonna(r, "cliente_email")),
                "sostitutoImposta": False,
            },
            "applicaRitenuta": False,
            "voci": voci,
            "fattura": fattura,
            "fattureAnnullate": [],
            "creatoIl": testo(colonna(r, "creato_il")) or adesso,
            "aggiornatoIl": adesso,
        })

    contatori = []
    if "contatori_fattura" in tabelle:
        contatori = [{"anno": r["anno"], "ultimo": r["ultimo_progressivo"]} for r in connessione.execute("SELECT * FROM contatori_fattura")]
    connessione.close()

    backup = {
        "formato": "generatore-preventivi-backup",
        "versione": 1,
        "esportatoIl": adesso,
        "migratoDa": "preventivi.db (versione Python)",
        "dati": {"profilo": profilo, "clienti": clienti, "preventivi": preventivi, "contatori": contatori},
    }
    return backup, avvisi


def main():
    if len(sys.argv) != 3:
        print(__doc__)
        sys.exit(2)
    backup, avvisi = migra(sys.argv[1])
    with open(sys.argv[2], "w", encoding="utf-8") as f:
        json.dump(backup, f, ensure_ascii=False, indent=1)
    d = backup["dati"]
    print(f"Creato {sys.argv[2]}: {len(d['preventivi'])} preventivi, {len(d['clienti'])} clienti.")
    for a in avvisi:
        print("ATTENZIONE:", a)
    print("Ora apri l'app > Impostazioni > Ripristina da backup e scegli questo file.")


if __name__ == "__main__":
    main()
