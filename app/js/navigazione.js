/** Stato condiviso della navigazione (evita dipendenze circolari con main.js). */
let protezioneUscita = null;

/** Una vista con modifiche non salvate registra qui il proprio controllo. */
export function proteggiUscita(controllo) {
  protezioneUscita = controllo;
}

export function ciSonoModifiche() {
  return Boolean(protezioneUscita?.());
}

export function vai(percorso) {
  location.hash = `#${percorso}`;
}
