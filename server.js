"use strict";

// Chat-Arena -- lokaler Server: zeigt alle laufenden Claude-Code-Chats, ihre Agenten und offene Rueckfragen.
//
// Liest nur lokale Dateien (siehe lib/sammeln.js) und schreibt nichts. Hoert nur auf 127.0.0.1, prueft den
// Host-Header (gegen DNS-Rebinding) und verlangt fuer POST JSON plus den Header "X-Chat-Arena: 1".
// Einzige Aktion: einen Chat in der Claude-App oeffnen (claude://-Link, nur geprueftes local_<uuid>).

const http = require("http");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { sammle, LOCAL_ID } = require("./lib/sammeln");

const PORT = Number(process.env.CHAT_ARENA_PORT) || 8797;
const HOST = "127.0.0.1";
const PUBLIC = path.join(__dirname, "public");
const ERLAUBTE_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
const VERSION = require("./package.json").version;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
};

function sende(res, status, daten, typ = "application/json; charset=utf-8") {
  res.writeHead(status, {
    "Content-Type": typ,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'",
  });
  res.end(typeof daten === "string" || Buffer.isBuffer(daten) ? daten : JSON.stringify(daten));
}

function leseKoerper(req) {
  return new Promise((resolve, reject) => {
    let daten = "";
    req.setEncoding("utf8");
    req.on("data", (c) => {
      daten += c;
      if (daten.length > 4096) { reject(new Error("zu gross")); req.destroy(); }
    });
    req.on("end", () => {
      try { resolve(daten ? JSON.parse(daten) : {}); } catch { reject(new Error("kein JSON")); }
    });
    req.on("error", reject);
  });
}

let laufend = null; // gleichzeitige Abfragen teilen sich eine Sammlung
function status() {
  if (!laufend) laufend = sammle().finally(() => { laufend = null; });
  return laufend;
}

const server = http.createServer(async (req, res) => {
  if (!ERLAUBTE_HOSTS.has(String(req.headers.host || ""))) return sende(res, 403, { fehler: "Host nicht erlaubt" });
  const url = new URL(req.url, `http://${req.headers.host}`);

  try {
    if (req.method === "GET" && url.pathname === "/api/ping") return sende(res, 200, { ok: true, version: VERSION });
    if (req.method === "GET" && url.pathname === "/api/status") return sende(res, 200, await status());

    if (req.method === "POST") {
      if (req.headers["x-chat-arena"] !== "1" || !String(req.headers["content-type"] || "").startsWith("application/json")) {
        return sende(res, 403, { fehler: "Anfrage nicht erlaubt" });
      }
      const body = await leseKoerper(req);
      if (url.pathname === "/api/oeffnen") {
        const id = String(body.id || "");
        if (!LOCAL_ID.test(id)) return sende(res, 400, { fehler: "Ungueltige Sitzung" });
        spawn("rundll32.exe", ["url.dll,FileProtocolHandler", "claude://claude.ai/epitaxy/" + id], { detached: true, stdio: "ignore", windowsHide: true }).unref();
        return sende(res, 200, { ok: true });
      }
      if (url.pathname === "/api/beenden") {
        sende(res, 200, { ok: true });
        setTimeout(() => process.exit(0), 100);
        return;
      }
      return sende(res, 404, { fehler: "Unbekannt" });
    }

    if (req.method === "GET") {
      const rel = url.pathname === "/" ? "index.html" : url.pathname.replace(/^\/+/, "");
      const datei = path.resolve(PUBLIC, rel);
      if (!datei.startsWith(PUBLIC + path.sep) || !MIME[path.extname(datei)]) return sende(res, 404, "Nicht gefunden", "text/plain; charset=utf-8");
      fs.readFile(datei, (err, inhalt) => {
        if (err) return sende(res, 404, "Nicht gefunden", "text/plain; charset=utf-8");
        sende(res, 200, inhalt, MIME[path.extname(datei)]);
      });
      return;
    }
    sende(res, 405, { fehler: "Methode nicht erlaubt" });
  } catch (e) {
    sende(res, 500, { fehler: String(e && e.message || e) });
  }
});

server.on("error", (e) => {
  if (e.code === "EADDRINUSE") console.error(`Port ${PORT} ist belegt - laeuft die Chat-Uebersicht schon?`);
  else console.error(e);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`Chat-Arena ${VERSION} auf http://${HOST}:${PORT}/`);
});
