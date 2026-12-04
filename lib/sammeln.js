"use strict";

// Sammelt den Zustand aller laufenden Claude-Code-Sitzungen aus lokalen Dateien. Liest nur, schreibt nie.
//
// Quellen:
//   ~/.claude/sessions/<pid>.json        Register der laufenden Prozesse: Titel, "busy"/"idle", Desktop-ID
//   <Claude-Data>/claude-code-sessions/<org>/<user>/local_*.json
//                                        Desktop-App: Titel, archiviert, Modell, Zusammenfassung nach dem Turn
//                                        (postTurnSummary.status_category "blocked" / needs_action = Rueckfrage)
//   <Claude-Data>/.../waiting-input/     Eintraege, solange eine Sitzung auf eine Eingabe wartet
//   ~/.claude/projects/<projekt>/<id>.jsonl                 Transkript (offene Frage, letztes Tool, Aufgabenliste)
//   ~/.claude/projects/<projekt>/<id>/subagents/            Agenten, darunter workflows/<runId>/ fuer Workflows

const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFile } = require("child_process");

const HOME = os.homedir();
const REGISTER = path.join(HOME, ".claude", "sessions");
const PROJEKTE = path.join(HOME, ".claude", "projects");
const DESKTOP_WURZELN = [
  path.join(process.env.LOCALAPPDATA || path.join(HOME, "AppData", "Local"), "Claude-Data"),
  path.join(process.env.APPDATA || path.join(HOME, "AppData", "Roaming"), "Claude"),
];

const AGENT_STILL_MS = 20 * 60 * 1000; // Agent ohne Schreibzugriff so lange gilt als beendet/abgebrochen
const WORKFLOW_ALT_MS = 6 * 60 * 60 * 1000;
const TAIL_AGENT = 128 * 1024;
const FRAGE_TOOLS = new Set(["AskUserQuestion", "ExitPlanMode"]);
const ENDE_TOOLS = new Set(["SubagentHandback", "StructuredOutput"]);
const LOCAL_ID = /^local_[0-9a-f-]{36}$/;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

// --- Dateien mit Cache nach Aenderungszeit ----------------------------------------------------------------

const cache = new Map();

function stat(datei) {
  try { return fs.statSync(datei); } catch { return null; }
}

function gecacht(datei, st, rechne) {
  const alt = cache.get(datei);
  if (alt && alt.mtimeMs === st.mtimeMs && alt.size === st.size) return alt.wert;
  const wert = rechne();
  cache.set(datei, { mtimeMs: st.mtimeMs, size: st.size, wert });
  return wert;
}

function leseJson(datei) {
  const st = stat(datei);
  if (!st) return null;
  return gecacht(datei, st, () => {
    try { return JSON.parse(fs.readFileSync(datei, "utf8")); } catch { return null; }
  });
}

// Letzte Zeilen einer JSONL-Datei; die erste (meist angeschnittene) Zeile faellt weg, wenn nicht ab Anfang gelesen.
function leseEnde(datei, st, bytes) {
  const start = Math.max(0, st.size - bytes);
  const laenge = st.size - start;
  const puffer = Buffer.alloc(laenge);
  const fd = fs.openSync(datei, "r");
  try { fs.readSync(fd, puffer, 0, laenge, start); } finally { fs.closeSync(fd); }
  const zeilen = puffer.toString("utf8").split("\n");
  if (start > 0) zeilen.shift();
  const saetze = [];
  for (const z of zeilen) {
    if (!z.trim()) continue;
    try { saetze.push(JSON.parse(z)); } catch { /* angeschnitten oder kaputt */ }
  }
  return saetze;
}

// --- Laufende Prozesse ---------------------------------------------------------------------------------

let prozesse = { zeit: 0, pids: null };
let prozessAbfrage = null;

function aktualisiereProzesse() {
  if (prozessAbfrage) return prozessAbfrage;
  prozessAbfrage = new Promise((resolve) => {
    execFile("tasklist", ["/FO", "CSV", "/NH"], { windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (err, out) => {
      if (!err) {
        const pids = new Map();
        for (const zeile of out.split(/\r?\n/)) {
          const m = /^"([^"]+)","(\d+)"/.exec(zeile);
          if (m) pids.set(Number(m[2]), m[1].toLowerCase());
        }
        prozesse = { zeit: Date.now(), pids };
      }
      prozessAbfrage = null;
      resolve();
    });
  });
  return prozessAbfrage;
}

function lebt(pid) {
  if (prozesse.pids) {
    const name = prozesse.pids.get(pid);
    return !!name && /claude|node/.test(name);
  }
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
}

// --- Desktop-App ---------------------------------------------------------------------------------------

let desktopOrdner = { zeit: 0, liste: [] };

function unterordner(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(dir, d.name)); }
  catch { return []; }
}

function findeDesktopOrdner() {
  if (Date.now() - desktopOrdner.zeit < 60 * 1000) return desktopOrdner.liste;
  const liste = [];
  for (const wurzel of DESKTOP_WURZELN) {
    for (const basis of [wurzel, ...unterordner(wurzel)]) {
      const ccs = path.join(basis, "claude-code-sessions");
      for (const org of unterordner(ccs)) for (const user of unterordner(org)) liste.push(user);
    }
  }
  desktopOrdner = { zeit: Date.now(), liste };
  return liste;
}

function desktopMeta(hostId) {
  if (!hostId || !LOCAL_ID.test(hostId)) return null;
  for (const dir of findeDesktopOrdner()) {
    const m = leseJson(path.join(dir, hostId + ".json"));
    if (m) return m;
  }
  return null;
}

// Alle UUIDs aus Namen und Inhalt der waiting-input-Eintraege (Format nicht dokumentiert, daher tolerant)
function wartendeIds() {
  const ids = new Set();
  for (const dir of findeDesktopOrdner()) {
    const w = path.join(dir, "waiting-input");
    let eintraege = [];
    try { eintraege = fs.readdirSync(w, { withFileTypes: true }); } catch { continue; }
    for (const e of eintraege) {
      for (const u of e.name.match(UUID) || []) ids.add(u);
      if (!e.isFile()) continue;
      try {
        const text = fs.readFileSync(path.join(w, e.name), "utf8").slice(0, 8192);
        for (const u of text.match(UUID) || []) ids.add(u);
      } catch { /* gerade geloescht */ }
    }
  }
  return ids;
}

// --- Transkripte ---------------------------------------------------------------------------------------

const projektVon = new Map();

function transkriptPfad(sessionId, cwd) {
  const name = sessionId + ".jsonl";
  const bekannt = projektVon.get(sessionId);
  if (bekannt && stat(path.join(bekannt, name))) return path.join(bekannt, name);
  const kandidat = path.join(PROJEKTE, String(cwd || "").replace(/[^a-zA-Z0-9]/g, "-"));
  const liste = [kandidat, ...unterordner(PROJEKTE).filter((d) => d !== kandidat)];
  for (const dir of liste) {
    if (stat(path.join(dir, name))) { projektVon.set(sessionId, dir); return path.join(dir, name); }
  }
  return null;
}

function kurzName(tool) {
  return String(tool || "").split("__").pop();
}

function kurzInfo(name, eingabe) {
  const e = eingabe || {};
  const t = kurzName(name);
  if (typeof e.description === "string" && e.description) return e.description;
  if (e.file_path) return path.basename(String(e.file_path));
  if (e.pattern) return String(e.pattern);
  if (e.query) return String(e.query);
  if (e.url) return String(e.url).replace(/^https?:\/\//, "").split("/")[0];
  if (t === "update_plan" || t === "wrap_up") return "";
  if (e.command) return String(e.command).split("\n")[0];
  return "";
}

function zeit(satz) {
  const t = Date.parse(satz && satz.timestamp);
  return Number.isFinite(t) ? t : null;
}

function planFortschreiben(plan, eingabe) {
  const e = eingabe || {};
  if (Array.isArray(e.items)) return e.items.map((x) => ({ text: String(x.content || ""), status: x.status }));
  if (!plan) return plan;
  const neu = plan.map((x) => ({ ...x }));
  if (e.advance) {
    const k = neu.findIndex((x) => x.status === "in_progress");
    if (k >= 0) neu[k].status = "completed";
    const n = neu.findIndex((x) => x.status === "pending");
    if (n >= 0) neu[n].status = "in_progress";
  }
  for (const d of Array.isArray(e.done) ? e.done : []) if (neu[d - 1]) neu[d - 1].status = "completed";
  if (e.start && neu[e.start - 1]) neu[e.start - 1].status = "in_progress";
  return neu;
}

// Haupt-Transkripte werden inkrementell gelesen: beim ersten Mal die letzten START_HAUPT Bytes, danach nur
// das Angehaengte. Geteilt wird nur an "\n" (kommt in UTF-8-Mehrbytezeichen nicht vor).
const START_HAUPT = 8 * 1024 * 1024;
const BLOCK = 4 * 1024 * 1024;
const leser = new Map();

function neuerZustand() {
  return {
    offen: new Map(),
    letztesTool: null,
    plan: null,
    wrapUp: null, // letzter Turn-Abschluss (wrap_up) mit Frage
    letzteAktivitaet: null,
    turnOffen: null, // false, sobald der Chat seinen Turn mit end_turn abgeschlossen hat
    letzterText: "",
  };
}

function verarbeite(z, s) {
  if (s.isSidechain) return;
  const m = s.message;
  if (!m) return;
  const ts = zeit(s);
  if (ts) z.letzteAktivitaet = ts;
  if (s.type === "user" && typeof m.content === "string" && !s.isMeta) {
    // neue Nachricht (vom User oder automatisch): vorige Frage gilt als beantwortet
    z.wrapUp = null;
    z.letzterText = "";
    z.turnOffen = true;
    return;
  }
  if (!Array.isArray(m.content)) return;
  if (s.type === "assistant") {
    if (m.content.some((b) => b.type === "tool_use")) z.turnOffen = true;
    else if (m.stop_reason === "end_turn") z.turnOffen = false;
  }
  for (const b of m.content) {
    if (s.type === "assistant" && b.type === "text" && b.text) z.letzterText = b.text;
    if (s.type === "assistant" && b.type === "tool_use") {
      const name = kurzName(b.name);
      z.offen.set(b.id, { name, eingabe: b.input, ts });
      if (z.offen.size > 200) z.offen.delete(z.offen.keys().next().value);
      z.letztesTool = { name, info: kurzInfo(b.name, b.input), ts, id: b.id };
      if (name === "update_plan") z.plan = planFortschreiben(z.plan, b.input);
      if (name === "wrap_up") {
        z.plan = null;
        const e = b.input || {};
        z.wrapUp = { frage: typeof e.ask === "string" ? e.ask : "", blockiert: e.blocked === true, ts, id: b.id };
      }
    } else if (s.type === "user" && b.type === "tool_result") {
      z.offen.delete(b.tool_use_id);
      z.turnOffen = true;
    } else if (s.type === "user" && b.type === "text" && !s.isMeta && !/^<(system-reminder|task-notification)/.test(b.text || "")) {
      z.wrapUp = null;
      z.letzterText = "";
      z.turnOffen = true;
    }
  }
}

function werteHauptTranskript(datei) {
  const st = stat(datei);
  if (!st) return null;
  let l = leser.get(datei);
  if (!l || st.size < l.offset) {
    const start = Math.max(0, st.size - START_HAUPT);
    l = { offset: start, rest: Buffer.alloc(0), mitten: start > 0, z: neuerZustand() };
    leser.set(datei, l);
  }
  if (st.size > l.offset) {
    const fd = fs.openSync(datei, "r");
    try {
      while (l.offset < st.size) {
        const laenge = Math.min(BLOCK, st.size - l.offset);
        const puffer = Buffer.alloc(laenge);
        const n = fs.readSync(fd, puffer, 0, laenge, l.offset);
        if (n <= 0) break;
        l.offset += n;
        const daten = Buffer.concat([l.rest, puffer.subarray(0, n)]);
        const ende = daten.lastIndexOf(0x0a);
        if (ende < 0) { l.rest = daten; continue; }
        l.rest = Buffer.from(daten.subarray(ende + 1));
        const zeilen = daten.subarray(0, ende).toString("utf8").split("\n");
        if (l.mitten) { zeilen.shift(); l.mitten = false; }
        for (const zeile of zeilen) {
          if (!zeile.trim()) continue;
          let s;
          try { s = JSON.parse(zeile); } catch { continue; }
          verarbeite(l.z, s);
        }
      }
    } finally { fs.closeSync(fd); }
  }

  const z = l.z;
  const t = z.letztesTool;
  // Nur eine Frage, nach der nichts mehr kam, wartet wirklich
  let frage = null;
  if (t && z.offen.has(t.id) && FRAGE_TOOLS.has(t.name)) {
    const e = z.offen.get(t.id).eingabe || {};
    const q = Array.isArray(e.questions) && e.questions[0] ? e.questions[0].question : "";
    frage = { text: t.name === "ExitPlanMode" ? "Plan zur Freigabe" : String(q || "Frage offen"), ts: t.ts, id: t.id };
  }
  return {
    letztesTool: t,
    laufend: t && z.offen.has(t.id) && !FRAGE_TOOLS.has(t.name) ? t : null,
    frage,
    plan: z.plan,
    wrapUp: z.wrapUp,
    letzteAktivitaet: z.letzteAktivitaet,
    turnOffen: z.turnOffen,
    textFrage: frageAusText(z.letzterText),
  };
}

// Letzte Zeile mit "?" aus der Schlussnachricht, ohne Markdown -- Ersatz, wenn die Kurzfassung der App zu knapp ist
function frageAusText(text) {
  const zeilen = String(text || "").split("\n").map((z) => z.trim()).filter(Boolean);
  for (let i = zeilen.length - 1; i >= 0; i--) {
    if (!zeilen[i].includes("?")) continue;
    let z = zeilen[i]
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/\*\*|__|`/g, "")
      .replace(/^([-*>]|\d+[.)])\s+/, "");
    if (z.length > 320) z = "… " + z.slice(z.length - 320).replace(/^\S*\s/, "");
    return z;
  }
  return "";
}

// Agent fertig? end_turn ohne offenes Tool oder Uebergabe (SubagentHandback/StructuredOutput) mit Ergebnis
function agentZustand(datei, st) {
  return gecacht(datei, st, () => {
    let fertig = false;
    let letztesTool = null;
    const offen = new Set();
    for (const s of leseEnde(datei, st, TAIL_AGENT)) {
      const m = s.message;
      if (!m || !Array.isArray(m.content)) continue;
      if (s.type === "assistant") {
        let werkzeug = false;
        for (const b of m.content) {
          if (b.type !== "tool_use") continue;
          werkzeug = true;
          offen.add(b.id);
          letztesTool = { name: kurzName(b.name), info: kurzInfo(b.name, b.input), ts: zeit(s), id: b.id };
        }
        fertig = !werkzeug && m.stop_reason === "end_turn";
      } else if (s.type === "user") {
        for (const b of m.content) if (b.type === "tool_result") offen.delete(b.tool_use_id);
        fertig = !!(letztesTool && ENDE_TOOLS.has(letztesTool.name) && !offen.has(letztesTool.id));
      }
    }
    return { fertig, letztesTool };
  });
}

function agentenVon(transkript, sessionId, jetzt) {
  const basis = path.join(path.dirname(transkript), sessionId);
  const sub = path.join(basis, "subagents");
  const agenten = [];
  let namen = [];
  try { namen = fs.readdirSync(sub); } catch { return agenten; }

  for (const n of namen) {
    if (!n.endsWith(".meta.json")) continue;
    const id = n.slice(0, -".meta.json".length);
    const jsonl = path.join(sub, id + ".jsonl");
    const st = stat(jsonl);
    if (!st || jetzt - st.mtimeMs > AGENT_STILL_MS) continue;
    const meta = leseJson(path.join(sub, n)) || {};
    if (meta.finished === true) continue;
    const z = agentZustand(jsonl, st);
    if (z.fertig) continue;
    const mst = stat(path.join(sub, n));
    agenten.push({
      id: id.replace(/^agent-/, ""),
      typ: meta.agentType || "agent",
      beschreibung: meta.description || "",
      hintergrund: meta.requestShape === "background",
      tiefe: meta.spawnDepth || 1,
      seit: mst ? Math.min(mst.birthtimeMs || mst.mtimeMs, mst.mtimeMs) : null,
      zuletzt: st.mtimeMs,
      tool: z.letztesTool ? { name: z.letztesTool.name, info: z.letztesTool.info } : null,
    });
  }

  // Workflows: journal.jsonl zaehlt "started" gegen "result"/Fehler je agentId
  for (const wf of unterordner(path.join(sub, "workflows"))) {
    const runId = path.basename(wf);
    const journal = path.join(wf, "journal.jsonl");
    const jst = stat(journal);
    if (!jst || jetzt - jst.mtimeMs > WORKFLOW_ALT_MS) continue;
    const lauf = leseJson(path.join(basis, "workflows", runId + ".json"));
    if (lauf && lauf.status && lauf.status !== "running") continue;
    const offen = gecacht(journal, jst, () => {
      const o = new Map();
      for (const z of fs.readFileSync(journal, "utf8").split("\n")) {
        if (!z.trim()) continue;
        let r; try { r = JSON.parse(z); } catch { continue; }
        if (!r.agentId) continue;
        if (r.type === "started") o.set(r.agentId, { label: r.label || "", phase: r.phase || "" });
        else o.delete(r.agentId);
      }
      return o;
    });
    const wfName = workflowName(basis, runId);
    for (const [agentId, info] of offen) {
      const jsonl = path.join(wf, "agent-" + agentId + ".jsonl");
      const st = stat(jsonl);
      if (!st || jetzt - st.mtimeMs > AGENT_STILL_MS) continue;
      const z = agentZustand(jsonl, st);
      if (z.fertig) continue;
      agenten.push({
        id: agentId,
        typ: "workflow",
        beschreibung: info.label,
        workflow: wfName,
        phase: info.phase,
        hintergrund: true,
        tiefe: 1,
        seit: st.birthtimeMs || null,
        zuletzt: st.mtimeMs,
        tool: z.letztesTool ? { name: z.letztesTool.name, info: z.letztesTool.info } : null,
      });
    }
  }
  return agenten;
}

function workflowName(basis, runId) {
  try {
    const skript = fs.readdirSync(path.join(basis, "workflows", "scripts")).find((n) => n.endsWith("-" + runId + ".js"));
    if (skript) return skript.slice(0, -("-" + runId + ".js").length);
  } catch { /* kein Skriptordner */ }
  return runId;
}

// --- Zusammenbau ---------------------------------------------------------------------------------------

// turnLaeuft: der Chat selbst arbeitet gerade (ein "busy" nur wegen Hintergrund-Agenten zaehlt nicht)
function rueckfrageAus(reg, meta, t, wartend, turnLaeuft) {
  if (t && t.frage) return { stufe: "hart", text: t.frage.text, seit: t.frage.ts, schluessel: t.frage.id };
  const uuid = String(reg.hostSessionId || "").replace(/^local_/, "");
  if (wartend.has(uuid) || wartend.has(reg.sessionId)) {
    return { stufe: "hart", text: "Wartet auf Eingabe oder Freigabe", seit: reg.statusUpdatedAt, schluessel: "warten:" + reg.statusUpdatedAt };
  }
  if (turnLaeuft) return null;
  const pts = (meta && meta.postTurnSummary) || {};
  const seit = (meta && meta.lastTurnEdgeAt) || reg.statusUpdatedAt;
  if (meta && meta.interruptedAwaitingPerson) {
    return { stufe: "hart", text: String(meta.interruptedAwaitingPerson.reason || "Unterbrochen, wartet auf dich"), seit, schluessel: "unterbrochen:" + seit };
  }
  if (pts.status_category === "blocked" || (pts.needs_action && pts.needs_action.trim())) {
    // Die Frage aus dem Turn-Abschluss (oder der Schlussnachricht) ist vollstaendiger als die Kurzfassung der App
    const kurz = pts.needs_action || pts.status_detail || "";
    let frage = t && t.wrapUp && t.wrapUp.frage ? t.wrapUp.frage : "";
    if (!frage && kurz.length < 40 && t && t.textFrage) frage = t.textFrage;
    return {
      stufe: pts.status_category === "blocked" ? "hart" : "weich",
      text: frage || kurz || "Wartet auf dich",
      hinweis: frage && kurz.length >= 40 && kurz !== frage ? kurz : "",
      seit,
      schluessel: pts.summarizes_uuid || "pts:" + seit,
    };
  }
  if (t && t.wrapUp && (t.wrapUp.frage || t.wrapUp.blockiert)) {
    return { stufe: t.wrapUp.blockiert ? "hart" : "weich", text: t.wrapUp.frage || "Wartet auf dich", seit: t.wrapUp.ts || seit, schluessel: t.wrapUp.id };
  }
  // Ohne Einschaetzung der App: Frage am Ende der Schlussnachricht gilt als weiche Rueckfrage
  if (!pts.status_category && t && t.turnOffen === false && t.textFrage) {
    return { stufe: "weich", text: t.textFrage, seit, schluessel: "text:" + (t.letzteAktivitaet || seit) };
  }
  return null;
}

async function sammle() {
  const jetzt = Date.now();
  if (!prozesse.pids || jetzt - prozesse.zeit > 10 * 1000) await aktualisiereProzesse();
  const wartend = wartendeIds();

  let dateien = [];
  try { dateien = fs.readdirSync(REGISTER).filter((n) => /^\d+\.json$/.test(n)); } catch { /* noch keine Sitzung */ }

  const sitzungen = [];
  const gesehen = new Set();
  for (const n of dateien) {
    const reg = leseJson(path.join(REGISTER, n));
    if (!reg || !reg.sessionId || !lebt(reg.pid)) continue;
    const meta = desktopMeta(reg.hostSessionId);
    if (meta && meta.isArchived) continue;

    const transkript = transkriptPfad(reg.sessionId, reg.cwd);
    if (transkript) gesehen.add(transkript);
    const t = transkript ? werteHauptTranskript(transkript) : null;
    const agenten = transkript ? agentenVon(transkript, reg.sessionId, jetzt) : [];
    const busy = reg.status === "busy";
    const turnLaeuft = busy && !(t && t.turnOffen === false);
    const rueckfrage = rueckfrageAus(reg, meta, t, wartend, turnLaeuft);
    const pts = (meta && meta.postTurnSummary) || {};

    let plan = null;
    if (turnLaeuft && t && t.plan && t.plan.length) {
      const k = t.plan.findIndex((x) => x.status === "in_progress");
      plan = { gesamt: t.plan.length, fertig: t.plan.filter((x) => x.status === "completed").length, aktuell: k >= 0 ? t.plan[k].text : "", nummer: k + 1 };
    }

    const id = reg.hostSessionId && LOCAL_ID.test(reg.hostSessionId) ? reg.hostSessionId : null;
    sitzungen.push({
      id: id || reg.sessionId,
      desktopId: id,
      titel: (meta && meta.title) || reg.name || "Ohne Titel",
      // hintergrund: Prozess "busy", Turn aber beendet und kein Agent sichtbar (z. B. Hintergrund-Befehl)
      zustand: turnLaeuft ? "arbeitet" : agenten.length ? "agenten" : busy ? "hintergrund" : "bereit",
      seit: reg.statusUpdatedAt || reg.startedAt,
      rueckfrage,
      pruefen: !turnLaeuft && pts.status_category === "review_ready",
      agenten,
      plan,
      aktivitaet: t && t.letztesTool && turnLaeuft
        ? { tool: t.letztesTool.name, info: t.letztesTool.info, ts: t.letztesTool.ts, laeuft: !!t.laufend }
        : null,
      zusammenfassung: !turnLaeuft ? (pts.status_detail || (meta && meta.turnWrapUp && meta.turnWrapUp.description) || "") : "",
      zuletzt: Math.max((meta && meta.lastActivityAt) || 0, (t && t.letzteAktivitaet) || 0, reg.updatedAt || 0) || null,
      modell: (meta && meta.model) || "",
      effort: (meta && meta.effort) || "",
      ordner: path.basename(String(reg.cwd || "")),
      quelle: reg.entrypoint === "claude-desktop" ? "desktop" : reg.entrypoint || "cli",
      elternId: meta && meta.spawnedFrom && meta.spawnedFrom.sessionId ? meta.spawnedFrom.sessionId : null,
      pid: reg.pid,
    });
  }

  for (const datei of leser.keys()) if (!gesehen.has(datei)) leser.delete(datei);

  // Eltern-Titel nachtragen (nur wenn die Eltern-Sitzung noch laeuft)
  const titelVon = new Map(sitzungen.map((s) => [s.id, s.titel]));
  for (const s of sitzungen) {
    s.eltern = s.elternId && titelVon.has(s.elternId) ? { id: s.elternId, titel: titelVon.get(s.elternId) } : null;
    delete s.elternId;
  }

  return { zeit: jetzt, sitzungen };
}

module.exports = { sammle, LOCAL_ID };
