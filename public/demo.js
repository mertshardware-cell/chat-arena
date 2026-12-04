"use strict";

// Demo fuer Videos (demo.html): erfundene Chats, kein Server-Abruf.
// Stellt die kleinen Helfer bereit, die sonst app.js liefert, und schaltet den All-out-Fight ein.

const $ = (id) => document.getElementById(id);
function el(tag, klasse, text) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
}
const lies = (key, ersatz) => ersatz;
const schreib = () => {};

for (const b of document.querySelectorAll("[data-anteil]")) b.style.setProperty("--anteil", b.dataset.anteil);

// Acht zufaellige Kaempfer (aus zehn), schon verwandlungsfaehig, viele Duelle, Seite wackelt bei grossen Treffern
window.KAEMPFER_OPTIONEN = {
  anzahl: 8, duell: 0.7, rache: 0.9, immer: true, speichern: false,
  startLevel: [2, 6], beben: true, pause: [500, 1600],
};

// Fuers Video per Adresse waehlbar: demo.html?anzahl=12 oder demo.html?typen=goku,vegeta,ichigo (Namen siehe TYPEN in kaempfer.js)
const frage = new URLSearchParams(location.search);
if (frage.has("anzahl")) window.KAEMPFER_OPTIONEN.anzahl = Math.max(1, +frage.get("anzahl") || 8);
if (frage.has("typen")) window.KAEMPFER_OPTIONEN.typen = frage.get("typen").split(",").map((t) => t.trim()).filter(Boolean);
if (frage.has("attacke")) window.KAEMPFER_OPTIONEN.attacken = frage.get("attacke").split(",").map((t) => t.trim()).filter(Boolean);
if (frage.has("level")) window.KAEMPFER_OPTIONEN.startLevel = Math.max(1, +frage.get("level") || 1);
