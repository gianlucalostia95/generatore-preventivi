/** Server statico minimo per provare www/ in locale: node scripts/serve.mjs [porta] */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const radice = join(fileURLToPath(new URL("..", import.meta.url)), "www");
const porta = Number(process.argv[2] || process.env.PORT || 8080);
const TIPI = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml",
  ".png": "image/png", ".woff2": "font/woff2",
};

createServer(async (req, res) => {
  let percorso = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (percorso.endsWith("/")) percorso += "index.html";
  const file = normalize(join(radice, percorso));
  if (!file.startsWith(radice)) return res.writeHead(403).end();
  try {
    const dati = await readFile(file);
    res.writeHead(200, { "Content-Type": TIPI[extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(dati);
  } catch {
    res.writeHead(404).end("Non trovato");
  }
}).listen(porta, () => console.log(`http://localhost:${porta}/`));
