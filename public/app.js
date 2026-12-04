"use strict";

// Chat-Uebersicht: fragt alle 2 s /api/status ab und zeichnet drei Bereiche (Braucht dich / Arbeiten / Ruhig).
// Ausgeblendete Rueckfragen und Einstellungen liegen nur im localStorage dieses Fensters.
// Bestehende Karten werden nur angepasst (abgleichen), nicht neu gebaut: so laufen CSS-Animationen durch,
// verschobene Karten gleiten an ihren neuen Platz (FLIP) und neue blenden per @starting-style ein.

const INTERVALL = 2000;
const BEWEGUNG_AUS = matchMedia("(prefers-reduced-motion: reduce)");
const SPEICHER_AUS = "chat-arena-ausgeblendet";
const SPEICHER_HINWEIS = "chat-arena-hinweise";
const SPEICHER_OFFEN = "chat-arena-offen";

function lies(key, ersatz) {
  try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? ersatz : v; } catch { return ersatz; }
}
function schreib(key, wert) {
  try { localStorage.setItem(key, JSON.stringify(wert)); } catch { /* privates Fenster o. Ae. */ }
}

const ausgeblendet = new Set(lies(SPEICHER_AUS, []));
const offen = lies(SPEICHER_OFFEN, {}); // data-key -> true/false, vom Nutzer umgeschaltet
let bekannteFragen = null;
let zeigerUnten = false;
let letzteDaten = null;

const $ = (id) => document.getElementById(id);

function el(tag, klasse, text) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
}

function dauer(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return s + " s";
  const m = Math.round(s / 60);
  if (m < 60) return m + " Min";
  const h = Math.round(m / 60);
  if (h < 48) return h + " Std";
  return Math.round(h / 24) + " Tagen";
}
const vor = (ts) => (ts ? "vor " + dauer(Date.now() - ts) : "");
const seit = (ts) => (ts ? "seit " + dauer(Date.now() - ts) : "");

function frageSchluessel(s) {
  return s.rueckfrage ? s.id + "|" + s.rueckfrage.schluessel : "";
}
function istAusgeblendet(s) {
  return !!s.rueckfrage && ausgeblendet.has(frageSchluessel(s));
}

function details(key, standardOffen) {
  const d = el("details");
  d.dataset.key = key;
  d.open = key in offen ? offen[key] : standardOffen;
  return d;
}

// --- Karten ---------------------------------------------------------------------------------------------

function titelKnopf(s) {
  const b = el("button", "titel", s.titel);
  b.type = "button";
  if (s.desktopId) {
    b.dataset.aktion = "oeffnen";
    b.dataset.id = s.desktopId;
    b.title = "Chat in der Claude-App öffnen";
  } else {
    b.disabled = true;
    b.title = "Terminal-Sitzung – nicht aus der App zu öffnen";
  }
  return b;
}

function statusZeile(s, wartet) {
  const z = el("div", "zeile");
  if (wartet) {
    const hart = s.rueckfrage.stufe === "hart";
    z.append(el("span", "status " + (hart ? "rot" : "gelb"), hart ? "Wartet auf dich" : "Rückfrage"), el("span", null, seit(s.rueckfrage.seit)));
  } else if (s.zustand === "arbeitet") {
    z.append(el("span", "status gruen", "Arbeitet"), el("span", null, seit(s.seit)));
  } else if (s.zustand === "agenten") {
    z.append(el("span", "status violett", "Agenten laufen"), el("span", null, "Chat selbst ruht"));
  } else if (s.zustand === "hintergrund") {
    z.append(el("span", "status violett", "Arbeitet im Hintergrund"), el("span", null, "Chat selbst ruht"));
  } else {
    z.append(el("span", "status", "Bereit"), el("span", null, vor(s.zuletzt)));
  }
  if (s.pruefen) z.append(el("span", "marke blau", "Zum Prüfen"));
  if (istAusgeblendet(s)) z.append(el("span", "marke grau", "Rückfrage ausgeblendet"));
  if (s.ordner) z.append(el("span", "marke grau", s.ordner));
  if (s.eltern) z.append(el("span", null, "· aus „" + s.eltern.titel + "“"));
  if (s.modell) z.append(el("span", null, "· " + s.modell.replace(/^claude-/, "") + (s.effort ? " " + s.effort : "")));
  return z;
}

function agentenBlock(s) {
  const d = details(s.id + "|agenten", s.agenten.length <= 4);
  d.className = "agenten-liste";
  d.append(el("summary", null, s.agenten.length === 1 ? "1 Agent" : s.agenten.length + " Agenten"));
  const gruppen = new Map();
  for (const a of s.agenten) {
    const g = a.workflow ? "Workflow " + a.workflow : "";
    if (!gruppen.has(g)) gruppen.set(g, []);
    gruppen.get(g).push(a);
  }
  for (const [g, liste] of gruppen) {
    if (g) d.append(el("div", "wf-titel", g + " · " + liste.length));
    liste.sort((a, b) => (a.seit || 0) - (b.seit || 0));
    for (const a of liste) {
      const z = el("div", "agent");
      z.dataset.k = a.id;
      z.title = [a.beschreibung, a.tool ? a.tool.name + (a.tool.info ? ": " + a.tool.info : "") : "", a.seit ? "läuft " + seit(a.seit) : ""].filter(Boolean).join("\n");
      const typ = a.typ === "workflow" ? "wf" : a.typ === "general-purpose" ? "agent" : a.typ.toLowerCase();
      z.append(
        el("span", "typ", typ),
        el("span", "beschr", (a.beschreibung || a.id) + (a.tool ? " — " + a.tool.name : "")),
        el("span", "wann", a.zuletzt ? vor(a.zuletzt) : "")
      );
      d.append(z);
    }
  }
  return d;
}

function karte(s, wartet) {
  const k = el("article", "karte");
  k.dataset.k = s.id;
  k.dataset.sid = s.id;
  if (wartet) k.classList.add(s.rueckfrage.stufe === "hart" ? "wartet" : "weich");
  else if (s.zustand === "agenten" || s.zustand === "hintergrund") k.classList.add("agenten");
  else if (s.zustand === "arbeitet") k.classList.add("arbeitet");

  const kopf = el("div", "karte-kopf");
  kopf.append(titelKnopf(s));
  if (s.agenten.length) {
    const z = el("span", "agentenzahl");
    z.append(el("span", "raute an", "◆"), el("span", null, String(s.agenten.length)));
    z.dataset.wechsel = s.agenten.length;
    z.dataset.art = "pop";
    z.title = s.agenten.length === 1 ? "1 Agent läuft" : s.agenten.length + " Agenten laufen";
    kopf.append(z);
  }
  if (wartet) {
    if (s.desktopId) {
      const o = el("button", "ikon auf", "↗");
      o.type = "button"; o.dataset.aktion = "oeffnen"; o.dataset.id = s.desktopId;
      o.title = "Im Chat antworten"; o.setAttribute("aria-label", "Im Chat antworten");
      kopf.append(o);
    }
    const x = el("button", "ikon zu", "×");
    x.type = "button"; x.dataset.aktion = "ausblenden"; x.dataset.key = frageSchluessel(s);
    x.title = "Ausblenden bis zur nächsten Rückfrage dieses Chats"; x.setAttribute("aria-label", "Rückfrage ausblenden");
    kopf.append(x);
  }
  k.append(kopf, statusZeile(s, wartet));

  if (wartet) {
    const f = el("div", "frage");
    const text = el("div", "frage-text");
    text.append(el("strong", null, s.rueckfrage.stufe === "hart" ? "Rückfrage:" : "Frage:"), document.createTextNode(s.rueckfrage.text));
    text.title = s.rueckfrage.text;
    f.append(text);
    if (s.rueckfrage.hinweis) f.append(el("span", "hinweis", s.rueckfrage.hinweis));
    k.append(f);
  }

  if (s.plan) {
    const p = el("div", "plan");
    const schritt = el("span", null, "Schritt " + Math.max(1, s.plan.nummer) + "/" + s.plan.gesamt + (s.plan.aktuell ? " · " + s.plan.aktuell : ""));
    schritt.dataset.wechsel = s.plan.nummer + "|" + s.plan.aktuell;
    p.append(schritt);
    const b = el("div", "plan-balken");
    const fuell = el("span");
    // CSP erlaubt keine style-Attribute im Markup, CSSOM schon; Breite per Variable, damit @starting-style greift
    fuell.style.setProperty("--anteil", Math.round((s.plan.fertig / s.plan.gesamt) * 100) + "%");
    b.append(fuell);
    p.append(b);
    k.append(p);
  }

  if (s.aktivitaet) {
    const a = el("div", "aktiv" + (s.aktivitaet.laeuft ? " laeuft" : ""));
    a.dataset.wechsel = s.aktivitaet.tool + "|" + (s.aktivitaet.info || "");
    a.append(el("span", "tool", s.aktivitaet.tool), document.createTextNode((s.aktivitaet.info || "") + (s.aktivitaet.ts ? " · " + vor(s.aktivitaet.ts) : "")));
    k.append(a);
  } else if (s.zusammenfassung && !wartet) {
    k.append(el("div", "aktiv", s.zusammenfassung));
  }

  if (s.agenten.length) k.append(agentenBlock(s));
  return k;
}

function ruhigZeile(s) {
  const z = el("div", "ruhig-zeile");
  z.dataset.k = "r:" + s.id;
  z.dataset.sid = s.id;
  let rest = s.zusammenfassung || "";
  if (istAusgeblendet(s)) rest = "Rückfrage ausgeblendet: " + s.rueckfrage.text;
  else if (s.pruefen) rest = "Zum Prüfen · " + rest;
  z.append(titelKnopf(s), el("span", "rest", rest), el("span", "wann", vor(s.zuletzt)));
  if (rest) z.title = rest;
  if (istAusgeblendet(s)) {
    const b = el("button", "ikon zurueck", "↺");
    b.type = "button"; b.dataset.aktion = "einblenden"; b.dataset.key = frageSchluessel(s);
    b.title = "Rückfrage wieder anzeigen"; b.setAttribute("aria-label", "Rückfrage wieder anzeigen");
    z.append(b);
  }
  return z;
}

// --- Abgleich -------------------------------------------------------------------------------------------

function verschiebe(eltern, knoten, vor) {
  // moveBefore behaelt laufende Animationen und Hover; nur zwischen eingehaengten Knoten erlaubt
  if (knoten.isConnected && eltern.isConnected && "moveBefore" in eltern) {
    try { eltern.moveBefore(knoten, vor); return; } catch { /* unten normal einfuegen */ }
  }
  eltern.insertBefore(knoten, vor);
}

function platziere(eltern, ziel) {
  let cursor = eltern.firstChild;
  for (const n of ziel) {
    if (n === cursor) cursor = cursor.nextSibling;
    else verschiebe(eltern, n, cursor);
  }
}

// Schluessel je Kind: data-k, sonst Tag + erste Klasse + laufende Nummer
function schluessel(knoten) {
  const zaehl = new Map();
  return knoten.map((n) => {
    if (n.nodeType === 1 && n.dataset.k) return "k:" + n.dataset.k;
    const basis = n.nodeType === 1 ? n.tagName + "." + (n.classList[0] || "") : "#" + n.nodeType;
    const i = zaehl.get(basis) || 0;
    zaehl.set(basis, i + 1);
    return basis + "#" + i;
  });
}

function morph(alt, neu) {
  if (alt.nodeType !== neu.nodeType || alt.nodeName !== neu.nodeName) { alt.replaceWith(neu); return neu; }
  if (alt.nodeType !== 1) {
    if (alt.nodeValue !== neu.nodeValue) alt.nodeValue = neu.nodeValue;
    return alt;
  }
  const gewechselt = alt.dataset.wechsel !== undefined && alt.dataset.wechsel !== neu.dataset.wechsel;
  const behalten = (name) => name === "open" && alt.tagName === "DETAILS"; // auf/zu bestimmt der Nutzer
  for (const a of [...alt.attributes]) if (!neu.hasAttribute(a.name) && !behalten(a.name)) alt.removeAttribute(a.name);
  for (const a of neu.attributes) {
    if (behalten(a.name) || alt.getAttribute(a.name) === a.value) continue;
    if (a.name === "style") alt.style.cssText = neu.style.cssText; // CSP: nur ueber CSSOM
    else alt.setAttribute(a.name, a.value);
  }
  morphKinder(alt, neu);
  if (gewechselt) zucke(alt, alt.dataset.art);
  return alt;
}

function morphKinder(alt, neu) {
  const alte = [...alt.childNodes];
  const neue = [...neu.childNodes];
  const pool = new Map(schluessel(alte).map((k, i) => [k, alte[i]]));
  const ziel = schluessel(neue).map((k, i) => {
    const a = pool.get(k);
    if (!a) return neue[i];
    pool.delete(k);
    return morph(a, neue[i]);
  });
  for (const rest of pool.values()) rest.remove();
  platziere(alt, ziel);
}

function zucke(e, art) {
  if (BEWEGUNG_AUS.matches || !e.animate) return;
  if (art === "pop") e.animate([{ scale: 1 }, { scale: 1.22 }, { scale: 1 }], { duration: 420, easing: "cubic-bezier(.3,1.6,.5,1)" });
  else e.animate([{ opacity: 0.3, translate: "3px 0" }, { opacity: 1, translate: "0 0" }], { duration: 380, easing: "ease-out" });
}

function zahlSetzen(e, n) {
  const t = String(n);
  if (e.textContent === t) return;
  const vorher = e.textContent;
  e.textContent = t;
  if (vorher !== "") zucke(e, "pop");
}

// Entfernte Karte liegt kurz fest an ihrem alten Platz und blendet aus
function geist(e, r) {
  e.remove();
  if (BEWEGUNG_AUS.matches || document.hidden || !r || !r.width) return;
  e.classList.add("geist");
  delete e.dataset.k;
  delete e.dataset.sid;
  Object.assign(e.style, { position: "fixed", left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px", margin: "0" });
  document.body.append(e);
  const weg = () => e.remove();
  e.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: 0.96 }], { duration: 260, easing: "ease-in", fill: "forwards" }).finished.then(weg, weg);
  setTimeout(weg, 500); // falls das Fenster minimiert ist und keine Bilder rendert
}

// Zugeklapptes „Ruhig“ liefert per content-visibility trotzdem Masse – solche Knoten nicht animieren
const sichtbar = (e) => !e.checkVisibility || e.checkVisibility();

// listen: [[Container, neue Knoten mit data-k], ...]; Knoten duerfen zwischen den Containern wandern
function abgleichen(listen) {
  const vorher = new Map();
  const vorherSid = new Map();
  const pool = new Map();
  const weg = [];
  for (const [liste] of listen) {
    for (const c of liste.children) {
      const r = sichtbar(c) ? c.getBoundingClientRect() : null;
      vorher.set(c, r);
      if (c.dataset.sid && r && r.width) vorherSid.set(c.dataset.sid, r);
      if (c.dataset.k) pool.set(c.dataset.k, c);
      else weg.push(c);
    }
  }
  const ziele = listen.map(([, knoten]) => knoten.map((n) => {
    const a = pool.get(n.dataset.k);
    if (!a) return n;
    pool.delete(n.dataset.k);
    return morph(a, n);
  }));
  weg.push(...pool.values());
  for (const e of weg) geist(e, vorher.get(e));
  listen.forEach(([liste], i) => platziere(liste, ziele[i]));
  return () => flip(ziele.flat(), vorher, vorherSid);
}

function flip(knoten, vorher, vorherSid) {
  if (BEWEGUNG_AUS.matches || document.hidden) return;
  for (const e of knoten) {
    const alt = vorher.get(e) || vorherSid.get(e.dataset.sid);
    if (!alt || !alt.width || !sichtbar(e)) continue;
    const neu = e.getBoundingClientRect();
    if (!neu.width) continue;
    const dx = alt.left - neu.left;
    const dy = alt.top - neu.top;
    if (Math.abs(dx) < 1.5 && Math.abs(dy) < 1.5) continue;
    e.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.2,.8,.2,1)" });
  }
}

// --- Zeichnen -------------------------------------------------------------------------------------------

function chip(k, zeichen, zahl, text) {
  const c = el("span", "zahl " + k);
  c.dataset.k = k;
  c.dataset.wechsel = zahl;
  c.dataset.art = "pop";
  c.append(zeichen, el("b", null, String(zahl)), document.createTextNode(" " + text));
  return c;
}

function zeichne(daten) {
  const alle = daten.sitzungen;
  const warten = alle.filter((s) => s.rueckfrage && !istAusgeblendet(s));
  const rest = alle.filter((s) => !warten.includes(s));
  const arbeit = rest.filter((s) => s.zustand !== "bereit");
  const ruhig = rest.filter((s) => !arbeit.includes(s));

  warten.sort((a, b) => (a.rueckfrage.stufe === b.rueckfrage.stufe ? 0 : a.rueckfrage.stufe === "hart" ? -1 : 1) || (a.rueckfrage.seit || 0) - (b.rueckfrage.seit || 0));
  arbeit.sort((a, b) => (a.seit || 0) - (b.seit || 0));
  ruhig.sort((a, b) => (b.zuletzt || 0) - (a.zuletzt || 0));

  const nachher = abgleichen([
    [$("liste-warten"), warten.map((s) => karte(s, true))],
    [$("liste-arbeit"), arbeit.map((s) => karte(s, false))],
    [$("liste-ruhig"), ruhig.map(ruhigZeile)],
  ]);
  $("bereich-warten").hidden = warten.length === 0;
  $("leer-arbeit").hidden = arbeit.length > 0;
  zahlSetzen($("anz-warten"), warten.length);
  zahlSetzen($("anz-arbeit"), arbeit.length);
  zahlSetzen($("anz-ruhig"), ruhig.length);
  $("punkt-arbeit").classList.toggle("an", arbeit.length > 0);
  $("logo").classList.toggle("an", arbeit.length > 0);

  const agenten = alle.reduce((n, s) => n + s.agenten.length, 0);
  const aktiv = alle.filter((s) => s.zustand !== "bereit").length;
  const chips = el("div");
  if (warten.length) chips.append(chip("rot", el("span", "ausruf", "!"), warten.length, warten.length === 1 ? "Rückfrage" : "Rückfragen"));
  chips.append(
    chip("gruen", el("span", "dot" + (aktiv ? " an" : "")), aktiv, "arbeiten"),
    chip("violett", el("span", "raute" + (agenten ? " an" : ""), "◆"), agenten, agenten === 1 ? "Agent" : "Agenten")
  );
  morphKinder($("zaehler"), chips);
  $("stand").textContent = alle.length + " Chats offen · Stand " + new Date(daten.zeit).toLocaleTimeString("de-DE");
  nachher(); // erst messen, wenn auch der Kopf fertig ist

  document.title = (warten.length ? "(" + warten.length + ") " : "") + "Chats – Chat-Arena";
  setzeFavicon(warten.length ? "#c62828" : arbeit.length ? "#1f8a4c" : "#8a8a8a", warten.length || arbeit.length || "");
  melde(warten, alle);
  if (typeof zeichneMindmap === "function") zeichneMindmap(daten); // zweite Ansicht, siehe mindmap.js

  if (document.body.classList.contains("erststart")) setTimeout(() => document.body.classList.remove("erststart"), 1500);
}

function setzeFavicon(farbe, zahl) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="15" fill="${farbe}"/>` +
    (zahl !== "" ? `<text x="16" y="22" font-family="Segoe UI,Arial" font-size="${String(zahl).length > 1 ? 15 : 18}" font-weight="700" text-anchor="middle" fill="#fff">${zahl}</text>` : "") + `</svg>`;
  $("favicon").href = "data:image/svg+xml," + encodeURIComponent(svg);
}

function melde(warten, alle) {
  // Ausgeblendete zaehlen als bekannt, sonst gilt Wieder-Einblenden als neue Rueckfrage
  const jetzt = new Set(alle.filter((s) => s.rueckfrage).map(frageSchluessel));
  const neu = bekannteFragen ? warten.filter((s) => !bekannteFragen.has(frageSchluessel(s))) : [];
  bekannteFragen = jetzt;
  if (!neu.length) return;
  hervorheben(neu);
  if (!$("hinweise").checked || !("Notification" in window) || Notification.permission !== "granted") return;
  for (const s of neu) {
    const key = frageSchluessel(s);
    const n = new Notification("Rückfrage: " + s.titel, { body: s.rueckfrage.text, tag: key });
    n.onclick = () => { window.focus(); if (s.desktopId) oeffne(s.desktopId); n.close(); };
  }
}

// Neue Rueckfrage: Karte leuchtet kurz auf, der rote Zaehler wackelt
function hervorheben(neu) {
  if (BEWEGUNG_AUS.matches) return;
  for (const s of neu) {
    const k = $("liste-warten").querySelector(`[data-k="${CSS.escape(s.id)}"]`);
    k?.animate(
      [{ boxShadow: "0 0 0 0 rgb(198 40 40 / .5)" }, { boxShadow: "0 0 0 12px rgb(198 40 40 / 0)" }],
      { duration: 900, iterations: 2, easing: "ease-out" }
    );
  }
  $("zaehler").querySelector(".zahl.rot")?.animate(
    [{ rotate: "0deg" }, { rotate: "-9deg" }, { rotate: "8deg" }, { rotate: "-5deg" }, { rotate: "3deg" }, { rotate: "0deg" }],
    { duration: 600, easing: "ease-in-out" }
  );
}

// --- Aktionen -------------------------------------------------------------------------------------------

async function post(pfad, daten) {
  const r = await fetch(pfad, { method: "POST", headers: { "Content-Type": "application/json", "X-Chat-Arena": "1" }, body: JSON.stringify(daten || {}) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).fehler || "HTTP " + r.status);
  return r.json();
}

function oeffne(id) {
  post("/api/oeffnen", { id }).catch((e) => alert("Konnte den Chat nicht öffnen: " + e.message));
}

document.addEventListener("click", (ev) => {
  const z = ev.target.closest("[data-aktion]");
  if (!z) return;
  if (z.dataset.aktion === "oeffnen") oeffne(z.dataset.id);
  if (z.dataset.aktion === "ausblenden" || z.dataset.aktion === "einblenden") {
    if (z.dataset.aktion === "ausblenden") ausgeblendet.add(z.dataset.key);
    else ausgeblendet.delete(z.dataset.key);
    schreib(SPEICHER_AUS, [...ausgeblendet].slice(-300));
    if (letzteDaten) zeichne(letzteDaten);
  }
});

document.addEventListener("toggle", (ev) => {
  const d = ev.target;
  if (d.tagName !== "DETAILS" || !d.dataset.key || !d.isConnected) return;
  offen[d.dataset.key] = d.open;
  schreib(SPEICHER_OFFEN, offen);
}, true);

// Waehrend gedrueckt wird nicht neu zeichnen, sonst geht der Klick verloren
document.addEventListener("pointerdown", () => { zeigerUnten = true; });
document.addEventListener("pointerup", () => { setTimeout(() => { zeigerUnten = false; }, 50); });

$("bereich-ruhig").open = !!offen.ruhig;
$("hinweise").checked = !!lies(SPEICHER_HINWEIS, false);
$("hinweise").addEventListener("change", async (ev) => {
  if (ev.target.checked && "Notification" in window && Notification.permission === "default") {
    await Notification.requestPermission();
  }
  if (ev.target.checked && (!("Notification" in window) || Notification.permission !== "granted")) {
    ev.target.checked = false;
    alert("Benachrichtigungen sind für dieses Fenster gesperrt.");
  }
  schreib(SPEICHER_HINWEIS, ev.target.checked);
});

$("beenden").addEventListener("click", async () => {
  if (!confirm("Chat-Übersicht beenden? Die Chats selbst laufen weiter.")) return;
  try { await post("/api/beenden"); } catch { /* Server schon weg */ }
  document.body.replaceChildren(el("p", "leer", "Chat-Übersicht beendet. Neu starten mit „Chat-Arena.cmd“."));
  clearTimeout(timer);
});

// --- Abfrage --------------------------------------------------------------------------------------------

let timer = null;

// Punkt vor „Stand“ pocht bei jeder erfolgreichen Abfrage
function herzschlag(ok) {
  const h = $("herz");
  h.classList.toggle("fehler", !ok);
  if (ok && !BEWEGUNG_AUS.matches) h.animate([{ scale: 1.9, opacity: 1 }, { scale: 1, opacity: 0.6 }], { duration: 700, easing: "ease-out" });
}

async function abfrage() {
  try {
    const r = await fetch("/api/status", { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    letzteDaten = await r.json();
    $("stoerung").hidden = true;
    herzschlag(true);
    if (!zeigerUnten) zeichne(letzteDaten);
  } catch {
    $("stoerung").hidden = false;
    herzschlag(false);
  }
  timer = setTimeout(abfrage, INTERVALL);
}
abfrage();
