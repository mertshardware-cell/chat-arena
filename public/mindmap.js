"use strict";

// Mind-Map der Chat-Uebersicht: zeigt dieselben Daten wie die Liste als Baum
//   Mitte (Ordner) -> Chats -> daraus gestartete Chats -> Workflows -> Agenten
// Laedt nach app.js und nutzt dessen Helfer (el, karte, morphKinder, istAusgeblendet, lies, schreib, oeffne ...).
// Knoten sind HTML-Elemente auf einer verschieb- und zoombaren Buehne, die Verbindungen ein SVG darunter.
// Bestehende Knoten bleiben erhalten und gleiten an ihren neuen Platz; nichts wird je Abfrage neu gebaut.

(() => {
  const SP_ANSICHT = "chat-arena-ansicht";
  const SP_ZU = "chat-arena-map-zu";
  const SP_RUHIG = "chat-arena-map-ruhig";
  const SVGNS = "http://www.w3.org/2000/svg";
  const MASS = {
    wurzel: { b: 190, h: 50 },
    ordner: { b: 180, h: 46 },
    chat: { b: 260, h: 46 },
    workflow: { b: 200, h: 30 },
    agent: { b: 250, h: 28 },
  };
  const SPALTE = 64; // waagerechter Abstand zwischen den Ebenen
  const LUECKE = 8; // senkrechter Abstand zwischen Geschwistern
  const AST = 14; // zusaetzlicher Abstand zwischen den Hauptaesten
  const RANG = { wartet: 0, weich: 1, arbeitet: 2, agenten: 3, ruhig: 4 };

  const feld = $("mindmap");
  const buehne = $("mm-buehne");
  const linien = $("mm-linien");
  const panel = $("mm-panel");

  const zu = new Set(lies(SP_ZU, []));
  const seiten = new Map(); // Hauptast -> +1 (rechts) / -1 (links); bleibt, solange das Fenster offen ist
  const knotenEl = new Map();
  const linienEl = new Map();
  let altPos = new Map();
  let aktiv = lies(SP_ANSICHT, "liste") === "map";
  let ruhigZeigen = lies(SP_RUHIG, true) !== false;
  let auswahl = null;
  let sicht = { x: 0, y: 0, k: 1 };
  let auto = true; // Ansicht passt sich selbst ein, bis der Nutzer verschiebt oder zoomt
  let grenzen = null;

  // --- Baum aus den Daten ---------------------------------------------------------------------------------

  function mk(key, typ, label, extra) {
    return { key, typ, label, sub: "", zustand: "ruhig", zahl: "", kinder: [], eltern: null, ...MASS[typ], ...extra };
  }

  function zustandVon(s) {
    if (s.rueckfrage && !istAusgeblendet(s)) return s.rueckfrage.stufe === "hart" ? "wartet" : "weich";
    if (s.zustand === "arbeitet") return "arbeitet";
    if (s.zustand === "agenten" || s.zustand === "hintergrund") return "agenten";
    return "ruhig";
  }

  function unterzeile(s, z) {
    if (z === "wartet" || z === "weich") return s.rueckfrage.text;
    if (z === "arbeitet") {
      if (s.plan) return "Schritt " + Math.max(1, s.plan.nummer) + "/" + s.plan.gesamt + (s.plan.aktuell ? " · " + s.plan.aktuell : "");
      if (s.aktivitaet) return s.aktivitaet.tool + (s.aktivitaet.info ? " · " + s.aktivitaet.info : "");
      return "Arbeitet " + seit(s.seit);
    }
    if (z === "agenten") return s.agenten.length ? "Chat ruht · Agenten laufen" : "Arbeitet im Hintergrund";
    return s.zusammenfassung || "Bereit · " + vor(s.zuletzt);
  }

  function haenge(eltern, kind) {
    kind.eltern = eltern;
    eltern.kinder.push(kind);
  }

  function baue(daten) {
    const alle = daten.sitzungen;
    const chats = new Map();
    for (const s of alle) {
      const z = zustandVon(s);
      const n = mk("c:" + s.id, "chat", s.titel, { s, zustand: z, sub: unterzeile(s, z) });
      n.zahl = s.agenten.length ? "◆ " + s.agenten.length : "";
      chats.set(s.id, n);

      const gruppen = new Map();
      for (const a of [...s.agenten].sort((x, y) => (x.seit || 0) - (y.seit || 0))) {
        const an = mk("a:" + s.id + "|" + a.id, "agent", (a.beschreibung || a.id) + (a.tool ? " — " + a.tool.name : ""), { a, s, zustand: "agenten" });
        if (!a.workflow) { haenge(n, an); continue; }
        if (!gruppen.has(a.workflow)) {
          const w = mk("w:" + s.id + "|" + a.workflow, "workflow", "Workflow " + a.workflow, { s, zustand: "agenten" });
          gruppen.set(a.workflow, w);
          haenge(n, w);
        }
        haenge(gruppen.get(a.workflow), an);
      }
      for (const w of gruppen.values()) w.zahl = String(w.kinder.length);
    }

    // Chats haengen am Chat, aus dem sie gestartet wurden, sonst an ihrem Ordner
    const ordner = new Map();
    for (const s of [...alle].sort((a, b) => a.titel.localeCompare(b.titel, "de"))) {
      const n = chats.get(s.id);
      const e = s.eltern && s.eltern.id !== s.id ? chats.get(s.eltern.id) : null;
      if (e) { haenge(e, n); continue; }
      const name = s.ordner || "(ohne Ordner)";
      if (!ordner.has(name)) ordner.set(name, mk("o:" + name, "ordner", name));
      haenge(ordner.get(name), n);
    }
    // Agenten zuerst, gestartete Chats danach
    for (const n of chats.values()) n.kinder.sort((a, b) => (a.typ === "chat") - (b.typ === "chat"));

    const agenten = alle.reduce((n, s) => n + s.agenten.length, 0);
    const wurzel = mk("wurzel", "wurzel", "Claude Code", { zustand: "wurzel" });
    wurzel.sub = alle.length + " Chats · " + agenten + (agenten === 1 ? " Agent" : " Agenten");
    const liste = [...ordner.values()].sort((a, b) => a.label.localeCompare(b.label, "de"));
    if (liste.length === 1) {
      // nur ein Ordner: er wird selbst zur Mitte, die Chats sind die Hauptaeste
      wurzel.label = liste[0].label;
      for (const k of liste[0].kinder) haenge(wurzel, k);
    } else {
      for (const o of liste) haenge(wurzel, o);
    }

    if (!ruhigZeigen) filtere(wurzel);
    for (const o of wurzel.kinder) if (o.typ === "ordner") fasseZusammen(o);
    klappe(wurzel);
    return wurzel;
  }

  function filtere(n) {
    n.kinder = n.kinder.filter((k) => {
      filtere(k);
      return !((k.typ === "chat" && k.zustand === "ruhig") || k.typ === "ordner") || k.kinder.length > 0;
    });
  }

  function nachfahren(n, liste = []) {
    for (const k of n.kinder) { liste.push(k); nachfahren(k, liste); }
    return liste;
  }

  function fasseZusammen(o) {
    const unten = nachfahren(o);
    const chats = unten.filter((k) => k.typ === "chat");
    const aktivN = chats.filter((k) => k.zustand !== "ruhig").length;
    o.zustand = chats.reduce((z, k) => (RANG[k.zustand] < RANG[z] ? k.zustand : z), "ruhig");
    o.sub = chats.length + (chats.length === 1 ? " Chat" : " Chats") + (aktivN ? " · " + aktivN + " aktiv" : "");
  }

  function klappe(n) {
    n.klappbar = n.typ !== "wurzel" && n.kinder.length > 0;
    if (n.klappbar && zu.has(n.key)) {
      n.zuZahl = nachfahren(n).length;
      n.kinder = [];
      return;
    }
    for (const k of n.kinder) klappe(k);
  }

  // --- Anordnung ------------------------------------------------------------------------------------------

  function spanne(n) {
    n.ksp = n.kinder.reduce((a, k) => a + spanne(k), 0);
    n.sp = Math.max(n.h + LUECKE, n.ksp);
    return n.sp;
  }

  function setze(n, oben, ax, seite, liste) {
    n.seite = seite;
    n.ax = ax; // Abstand der inneren Kante von der Mitte
    n.y = oben + n.sp / 2;
    liste.push(n);
    let t = oben + (n.sp - n.ksp) / 2;
    for (const k of n.kinder) { setze(k, t, ax + n.b + SPALTE, seite, liste); t += k.sp; }
  }

  function ordne(wurzel) {
    for (const k of wurzel.kinder) k.sp = spanne(k) + AST;
    // Hauptaeste behalten ihre Seite; neue kommen auf die leichtere
    const da = new Set(wurzel.kinder.map((k) => k.key));
    for (const key of seiten.keys()) if (!da.has(key)) seiten.delete(key);
    const last = { 1: 0, "-1": 0 };
    for (const k of wurzel.kinder) if (seiten.has(k.key)) last[seiten.get(k.key)] += k.sp;
    for (const k of wurzel.kinder.filter((x) => !seiten.has(x.key)).sort((a, b) => b.sp - a.sp)) {
      const s = last[1] <= last[-1] ? 1 : -1;
      seiten.set(k.key, s);
      last[s] += k.sp;
    }
    const liste = [wurzel];
    Object.assign(wurzel, { seite: 1, ax: -wurzel.b / 2, y: 0 });
    for (const s of [1, -1]) {
      let t = -last[s] / 2;
      for (const k of wurzel.kinder) {
        if (seiten.get(k.key) !== s) continue;
        setze(k, t, wurzel.b / 2 + SPALTE, s, liste);
        t += k.sp;
      }
    }
    for (const n of liste) {
      n.l = n.typ === "wurzel" ? -n.b / 2 : n.seite > 0 ? n.ax : -(n.ax + n.b);
      n.t = n.y - n.h / 2;
    }
    return liste;
  }

  function pfad(e, n) {
    // von der aeusseren Kante des Elternknotens zur inneren Kante des Kindes
    const s = n.seite;
    const x0 = e.typ === "wurzel" ? (s * e.b) / 2 : s * (e.ax + e.b);
    const x1 = s * n.ax;
    const m = (x0 + x1) / 2;
    return `path("M ${x0} ${e.y} C ${m} ${e.y}, ${m} ${n.y}, ${x1} ${n.y}")`;
  }

  // --- Zeichnen -------------------------------------------------------------------------------------------

  function text(e, t) {
    if (e.textContent !== t) e.textContent = t;
  }

  function neuerKnoten(n) {
    const k = el("div", "mm-knoten");
    k.dataset.key = n.key;
    const h = el("button", "mm-haupt");
    h.type = "button";
    const t = el("span", "mm-text");
    t.append(el("span", "mm-titel"), el("span", "mm-sub"));
    h.append(el("span", "mm-punkt"), t, el("span", "mm-zahl"));
    const knopf = el("button", "mm-knopf");
    knopf.type = "button";
    k.append(h, knopf);
    return k;
  }

  function fuelle(k, n, imPfad, extra) {
    k.className = "mm-knoten t-" + n.typ + " z-" + n.zustand + (n.seite < 0 ? " mm-links" : "") +
      (imPfad ? " pfad" : "") + (n.key === auswahl ? " gewaehlt" : "") + (extra || "");
    const [h, knopf] = k.children;
    text(h.querySelector(".mm-titel"), n.label);
    text(h.querySelector(".mm-sub"), n.sub);
    text(h.querySelector(".mm-zahl"), n.zahl);
    h.title = n.label + (n.sub ? "\n" + n.sub : "") + (n.typ === "chat" && n.s.desktopId ? "\nDoppelklick: Chat öffnen" : "");
    h.setAttribute("aria-pressed", String(n.key === auswahl));
    knopf.hidden = !n.klappbar;
    text(knopf, n.zuZahl ? "+" + n.zuZahl : "−");
    knopf.title = n.zuZahl ? "Ast aufklappen" : "Ast zuklappen";
    knopf.setAttribute("aria-label", knopf.title);
    k.style.width = n.b + "px";
    k.style.height = n.h + "px";
  }

  function auswahlPfad(liste) {
    const n = liste.find((x) => x.key === auswahl);
    if (!n) { auswahl = null; return null; }
    const keys = new Set([n.key]);
    for (let e = n.eltern; e; e = e.eltern) keys.add(e.key);
    for (const k of nachfahren(n)) keys.add(k.key);
    return keys;
  }

  function zeichneMindmap(daten) {
    if (!aktiv || !daten) return;
    const liste = ordne(baue(daten));
    const imPfad = auswahlPfad(liste);
    feld.classList.toggle("hat-auswahl", !!imPfad);

    const gesehen = new Set();
    const neuPos = new Map();
    for (const n of liste) {
      gesehen.add(n.key);
      neuPos.set(n.key, { l: n.l, t: n.t, y: n.y });
      const ziel = n.l + "px " + n.t + "px";
      let k = knotenEl.get(n.key);
      if (!k) {
        // neuer Knoten waechst aus seinem Elternknoten heraus
        k = neuerKnoten(n);
        const von = (n.eltern && altPos.get(n.eltern.key)) || n;
        fuelle(k, n, imPfad && imPfad.has(n.key), " mm-neu");
        k.style.translate = von.l + "px " + von.t + "px";
        buehne.append(k);
        knotenEl.set(n.key, k);
        void k.offsetWidth;
      }
      fuelle(k, n, imPfad && imPfad.has(n.key));
      k.style.translate = ziel;

      if (!n.eltern) continue;
      let p = linienEl.get(n.key);
      if (!p) {
        p = document.createElementNS(SVGNS, "path");
        const von = altPos.get(n.eltern.key);
        const x = von ? n.seite * (n.eltern.typ === "wurzel" ? n.eltern.b / 2 : n.eltern.ax + n.eltern.b) : null;
        p.style.setProperty("d", von ? `path("M ${x} ${von.y} C ${x} ${von.y}, ${x} ${von.y}, ${x} ${von.y}")` : pfad(n.eltern, n));
        linien.append(p);
        linienEl.set(n.key, p);
        void p.getBoundingClientRect();
      }
      p.setAttribute("class", "mm-linie z-" + n.zustand + (imPfad && imPfad.has(n.key) && imPfad.has(n.eltern.key) ? " pfad" : ""));
      p.style.setProperty("d", pfad(n.eltern, n));
    }
    altPos = neuPos;

    for (const [key, k] of knotenEl) {
      if (gesehen.has(key)) continue;
      knotenEl.delete(key);
      k.classList.add("mm-weg");
      setTimeout(() => k.remove(), 320);
    }
    for (const [key, p] of linienEl) {
      if (gesehen.has(key)) continue;
      linienEl.delete(key);
      p.remove();
    }

    grenzen = liste.reduce((g, n) => ({
      x0: Math.min(g.x0, n.l), x1: Math.max(g.x1, n.l + n.b), y0: Math.min(g.y0, n.t), y1: Math.max(g.y1, n.t + n.h),
    }), { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity });
    if (auto) einpassen(true);

    zeichnePanel(liste.find((n) => n.key === auswahl));
    $("mm-leer").hidden = liste.length > 1;
  }

  // --- Detailkasten zum gewaehlten Knoten ------------------------------------------------------------------

  function zeile(name, wert) {
    const z = el("div", "mm-zeile");
    z.append(el("span", "mm-name", name), el("span", null, wert));
    return z;
  }

  function zeichnePanel(n) {
    panel.hidden = !n;
    if (!n) return;
    const box = el("div");
    const kopf = el("div", "mm-panel-kopf");
    const art = { chat: "Chat", agent: "Agent", workflow: "Workflow", ordner: "Ordner", wurzel: "Übersicht" }[n.typ];
    const x = el("button", "ikon zu", "×");
    x.type = "button"; x.dataset.mm = "abwahl"; x.title = "Auswahl aufheben"; x.setAttribute("aria-label", x.title);
    kopf.append(el("span", "mm-art", art), x);
    box.append(kopf);

    if (n.typ === "chat") {
      box.append(karte(n.s, n.zustand === "wartet" || n.zustand === "weich"));
      const kinder = n.s && nachfahren(n).filter((k) => k.typ === "chat");
      if (n.eltern && n.eltern.typ === "chat") box.append(zeile("Gestartet aus", n.eltern.label));
      if (kinder.length) box.append(zeile("Gestartete Chats", kinder.map((k) => k.label).join(" · ")));
    } else if (n.typ === "agent") {
      const a = n.a;
      box.append(el("div", "mm-panel-titel", a.beschreibung || a.id));
      box.append(zeile("Gehört zu", n.s.titel));
      box.append(zeile("Art", a.typ === "workflow" ? "Workflow-Agent" + (a.phase ? " · Phase " + a.phase : "") : a.typ + (a.hintergrund ? " · im Hintergrund" : "")));
      if (a.workflow) box.append(zeile("Workflow", a.workflow));
      if (a.tool) box.append(zeile("Gerade", a.tool.name + (a.tool.info ? " · " + a.tool.info : "")));
      if (a.seit) box.append(zeile("Läuft", seit(a.seit)));
      if (a.zuletzt) box.append(zeile("Zuletzt aktiv", vor(a.zuletzt)));
    } else {
      box.append(el("div", "mm-panel-titel", n.label));
      const unten = nachfahren(n);
      const chats = unten.filter((k) => k.typ === "chat");
      if (n.typ === "workflow") box.append(zeile("Gehört zu", n.s.titel));
      if (chats.length) {
        box.append(zeile("Chats", String(chats.length)));
        for (const [z, name] of [["wartet", "Warten auf dich"], ["weich", "Rückfrage"], ["arbeitet", "Arbeiten"], ["agenten", "Agenten laufen"], ["ruhig", "Ruhig"]]) {
          const m = chats.filter((k) => k.zustand === z).length;
          if (m) box.append(zeile(name, String(m)));
        }
      }
      const ag = unten.filter((k) => k.typ === "agent").length;
      if (ag || n.typ === "workflow") box.append(zeile("Agenten", String(ag)));
      if (n.zuZahl) box.append(zeile("Zugeklappt", n.zuZahl + " Knoten"));
    }
    morphKinder(panel, box);
  }

  // --- Ansicht: einpassen, verschieben, zoomen -------------------------------------------------------------

  function setzeSicht(gleiten) {
    buehne.classList.toggle("mm-gleiten", !!gleiten);
    buehne.style.transform = `translate(${sicht.x}px, ${sicht.y}px) scale(${sicht.k})`;
    $("mm-passen").classList.toggle("an", !auto);
  }

  function einpassen(gleiten) {
    const W = feld.clientWidth;
    const H = feld.clientHeight;
    if (!W || !H || !grenzen || !Number.isFinite(grenzen.x0)) return;
    const rand = 40;
    const k = Math.max(0.3, Math.min(1.1, (W - 2 * rand) / (grenzen.x1 - grenzen.x0), (H - 2 * rand - 30) / (grenzen.y1 - grenzen.y0)));
    sicht = { k, x: W / 2 - (k * (grenzen.x0 + grenzen.x1)) / 2, y: H / 2 + 15 - (k * (grenzen.y0 + grenzen.y1)) / 2 };
    setzeSicht(gleiten);
  }

  function zoome(faktor, mx, my) {
    const k = Math.max(0.25, Math.min(2.5, sicht.k * faktor));
    sicht.x = mx - ((mx - sicht.x) * k) / sicht.k;
    sicht.y = my - ((my - sicht.y) * k) / sicht.k;
    sicht.k = k;
    auto = false;
  }

  feld.addEventListener("wheel", (ev) => {
    if (ev.target.closest(".mm-panel")) return;
    ev.preventDefault();
    const r = feld.getBoundingClientRect();
    zoome(Math.exp(-ev.deltaY * 0.0015), ev.clientX - r.left, ev.clientY - r.top);
    setzeSicht(false);
  }, { passive: false });

  let zug = null;
  feld.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || ev.target.closest(".mm-knoten, .mm-panel, .mm-leiste")) return;
    zug = { x: ev.clientX, y: ev.clientY, sx: sicht.x, sy: sicht.y, bewegt: false };
    feld.setPointerCapture(ev.pointerId);
  });
  feld.addEventListener("pointermove", (ev) => {
    if (!zug) return;
    const dx = ev.clientX - zug.x;
    const dy = ev.clientY - zug.y;
    if (!zug.bewegt && Math.hypot(dx, dy) < 4) return;
    zug.bewegt = true;
    auto = false;
    feld.classList.add("zieht");
    sicht.x = zug.sx + dx;
    sicht.y = zug.sy + dy;
    setzeSicht(false);
  });
  const zugEnde = () => {
    if (!zug) return;
    const bewegt = zug.bewegt;
    zug = null;
    feld.classList.remove("zieht");
    if (!bewegt && auswahl) { auswahl = null; neu(); } // Klick ins Leere hebt die Auswahl auf
  };
  feld.addEventListener("pointerup", zugEnde);
  feld.addEventListener("pointercancel", zugEnde);

  new ResizeObserver(() => { if (aktiv && auto) einpassen(false); }).observe(feld);

  // --- Bedienung ------------------------------------------------------------------------------------------

  function neu() {
    if (letzteDaten) zeichneMindmap(letzteDaten);
  }

  feld.addEventListener("click", (ev) => {
    const mm = ev.target.closest("[data-mm]");
    if (mm) {
      const r = feld.getBoundingClientRect();
      if (mm.dataset.mm === "abwahl") { auswahl = null; neu(); }
      if (mm.dataset.mm === "passen") { auto = true; einpassen(true); }
      if (mm.dataset.mm === "rein") { zoome(1.25, r.width / 2, r.height / 2); setzeSicht(true); }
      if (mm.dataset.mm === "raus") { zoome(0.8, r.width / 2, r.height / 2); setzeSicht(true); }
      return;
    }
    const k = ev.target.closest(".mm-knoten");
    if (!k) return;
    const key = k.dataset.key;
    if (ev.target.closest(".mm-knopf")) {
      if (zu.has(key)) zu.delete(key); else zu.add(key);
      schreib(SP_ZU, [...zu].slice(-200));
    } else {
      auswahl = auswahl === key ? null : key;
    }
    neu();
  });

  feld.addEventListener("dblclick", (ev) => {
    const k = ev.target.closest(".mm-knoten.t-chat");
    if (!k || ev.target.closest(".mm-knopf")) return;
    const s = letzteDaten && letzteDaten.sitzungen.find((x) => "c:" + x.id === k.dataset.key);
    if (s && s.desktopId) oeffne(s.desktopId);
  });

  $("mm-ruhig").checked = ruhigZeigen;
  $("mm-ruhig").addEventListener("change", (ev) => {
    ruhigZeigen = ev.target.checked;
    schreib(SP_RUHIG, ruhigZeigen);
    neu();
  });

  // Das Fenster der Chat-Uebersicht ist schmal (560 px); fuer die Mind-Map wird es breiter und danach wieder schmal.
  // Klappt nur im eigenen App-Fenster, in einem normalen Browser-Tab passiert nichts.
  let fensterVorher = null;
  function passeFenster(map) {
    try {
      if (map && window.outerWidth < 1100) {
        fensterVorher = [window.outerWidth, window.outerHeight, window.screenX, window.screenY];
        const b = Math.min(screen.availWidth, 1500);
        const links = screen.availLeft || 0;
        window.resizeTo(b, window.outerHeight);
        if (window.screenX + b > links + screen.availWidth) window.moveTo(links + screen.availWidth - b, window.screenY);
      } else if (!map && fensterVorher) {
        window.resizeTo(fensterVorher[0], fensterVorher[1]);
        window.moveTo(fensterVorher[2], fensterVorher[3]);
        fensterVorher = null;
      }
    } catch { /* Fenster laesst sich nicht aendern */ }
  }

  function setzeAnsicht(map) {
    aktiv = map;
    passeFenster(map);
    document.body.classList.toggle("ansicht-map", map);
    feld.hidden = !map;
    $("ansicht-liste").setAttribute("aria-pressed", String(!map));
    $("ansicht-map").setAttribute("aria-pressed", String(map));
    schreib(SP_ANSICHT, map ? "map" : "liste");
    if (map) { neu(); if (auto) einpassen(false); }
  }
  $("ansicht-liste").addEventListener("click", () => setzeAnsicht(false));
  $("ansicht-map").addEventListener("click", () => setzeAnsicht(true));
  setzeAnsicht(aktiv);

  window.zeichneMindmap = zeichneMindmap;
})();
