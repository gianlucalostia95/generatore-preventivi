/**
 * Prepara la cartella www/ (sito per GitHub Pages e contenuto dell'app Android).
 *
 *   node scripts/build.mjs            -> build web (CSP rigorosa, service worker)
 *   node scripts/build.mjs --android  -> build per Capacitor
 *
 * Nessun bundler: copia i sorgenti di app/, aggiunge le librerie e i font da
 * node_modules e genera l'elenco dei file per il funzionamento offline.
 */
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync, readdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const radice = join(dirname(fileURLToPath(import.meta.url)), "..");
const sorgente = join(radice, "app");
const uscita = join(radice, "www");
const android = process.argv.includes("--android");
const pacchetto = JSON.parse(readFileSync(join(radice, "package.json"), "utf8"));

rmSync(uscita, { recursive: true, force: true });
cpSync(sorgente, uscita, { recursive: true });

const copia = (da, a) => {
  mkdirSync(dirname(join(uscita, a)), { recursive: true });
  cpSync(join(radice, "node_modules", da), join(uscita, a));
};
copia("jspdf/dist/jspdf.umd.min.js", "vendor/jspdf.umd.min.js");
copia("jspdf-autotable/dist/jspdf.plugin.autotable.min.js", "vendor/jspdf.plugin.autotable.min.js");
copia("fflate/umd/index.js", "vendor/fflate.js");
for (const [pacchettoFont, file] of [
  ["figtree", "figtree-latin-400-normal.woff2"],
  ["figtree", "figtree-latin-600-normal.woff2"],
  ["figtree", "figtree-latin-400-italic.woff2"],
  ["archivo", "archivo-latin-700-normal.woff2"],
  ["ibm-plex-mono", "ibm-plex-mono-latin-400-normal.woff2"],
  ["ibm-plex-mono", "ibm-plex-mono-latin-600-normal.woff2"],
]) copia(`@fontsource/${pacchettoFont}/files/${file}`, `fonts/${file}`);

// Content Security Policy: nessuno script esterno o in linea. Nell'app
// Android, Capacitor inserisce un proprio script in linea nella pagina.
const csp = [
  "default-src 'self'",
  android ? "script-src 'self' 'unsafe-inline'" : "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'self' blob:",
  "frame-src 'self' blob:",
  "base-uri 'self'",
  "form-action 'none'",
].join("; ");
const indice = join(uscita, "index.html");
let html = readFileSync(indice, "utf8").replace("<!--CSP-->", `<meta http-equiv="Content-Security-Policy" content="${csp}">`);
if (android) {
  // Runtime di Capacitor: collega l'app ai plugin nativi (file, condivisione).
  copia("@capacitor/core/dist/capacitor.js", "vendor/capacitor.js");
  html = html.replace('<script type="module" src="js/main.js"></script>', '<script src="vendor/capacitor.js"></script>\n  <script type="module" src="js/main.js"></script>');
}
writeFileSync(indice, html);

// Elenco dei file e impronta del contenuto (versione della cache offline)
function tutti(cartella) {
  return readdirSync(cartella).flatMap((n) => {
    const p = join(cartella, n);
    return statSync(p).isDirectory() ? tutti(p) : [p];
  });
}
const impronta = createHash("sha256");
const elenco = tutti(uscita)
  .map((p) => relative(uscita, p).split("\\").join("/"))
  .filter((p) => p !== "sw.js")
  .sort();
for (const p of elenco) impronta.update(p).update(readFileSync(join(uscita, p)));
const hash = impronta.digest("hex").slice(0, 8);
const versione = `${pacchetto.version}+${hash}`;

writeFileSync(join(uscita, "js/versione.js"), `export const VERSIONE = ${JSON.stringify(versione)};\n`);
const sw = join(uscita, "sw.js");
writeFileSync(sw, readFileSync(sw, "utf8").replace("__VERSIONE__", versione).replace("__FILE__", JSON.stringify(["./", ...elenco], null, 1)));
if (android) rmSync(sw); // nell'app i file sono gia' sul telefono

console.log(`www/ pronta (${android ? "android" : "web"}) - versione ${versione}, ${elenco.length} file`);
