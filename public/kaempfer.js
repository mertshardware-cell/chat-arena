"use strict";

// Kaempfer: Strichmaennchen im Anime-Stil (Bleach, Naruto, Dragon Ball Z, Attack on Titan, Solo Leveling) laufen
// ueber die Chat-Karten (Liste und Mind-Map), greifen Karten und einander an, verwandeln sich und beschwoeren.
// Lebensbalken, Ausweichen, Blocken, K.O., Level; zwei Ebenen (vor und hinter den Karten).
// Reine Spielerei: liest nichts, aendert keine Karte dauerhaft (Treffer sind nur Web-Animationen auf dem
// Element, damit abgleichen/morph in app.js ungestoert bleibt). Effekte duerfen das ganze Fenster nutzen
// (Beben, Blitze, Abdunkeln), fangen aber nie Klicks ab.
// Schalter "Kaempfer" im Kopf oder Taste K; Zustand und Level im localStorage.
// Einstellbar ueber window.KAEMPFER_OPTIONEN vor dem Laden (siehe demo.js).
//
// Sparsam: ein einziger Takt (requestAnimationFrame) treibt alles und steht ganz, solange das Fenster
// minimiert oder verdeckt ist. Bewegung und Effekte laufen ueber translate/scale/rotate/opacity (Grafikkarte).
// Gegen Ruckeln: Posen werden nicht hart gesetzt, die gezeichnete Pose gleitet der Ziel-Pose nach.

(function () {
  const OPT = Object.assign({
    anzahl: 3,          // wie viele Kaempfer (zufaellig aus TYPEN, ausser typen ist gesetzt)
    typen: null,        // z. B. ["ichigo", "goku"]
    duell: 0.35,        // Anteil der Aktionen gegen andere Kaempfer
    rache: 0.6,         // ... direkt nachdem man getroffen wurde
    immer: false,       // ohne Schalter/Speicher sofort starten
    speichern: true,    // Level im localStorage merken
    ton: true,          // Klaenge, solange nichts anderes gemerkt ist
    startLevel: null,   // Zahl oder [von, bis] fuer die Demo
    beben: true,        // Seite wackelt bei grossen Treffern
    pause: [1400, 4200],
    attacken: null,     // nur diese Attacken (zum Ausprobieren, z. B. ["strahlDuell"])
  }, window.KAEMPFER_OPTIONEN || {});

  const SPEICHER = "chat-arena-kaempfer";
  const SPEICHER_LV = "chat-arena-kaempfer-level";
  const SPEICHER_AUSWAHL = "chat-arena-kaempfer-auswahl"; // selbst gewaehlte Aufstellung (Liste von Figuren-IDs)
  const SPEICHER_TON = "chat-arena-kaempfer-ton";          // { an, laut }
  const MAX_KAEMPFER = 15;
  const STOPP = Symbol("stopp");     // Kaempfer wurden ausgeschaltet
  const WEG = Symbol("weg");         // Ziel ist waehrenddessen verschwunden
  const TREFFER = Symbol("treffer"); // Figur wurde selbst getroffen, laufende Aktion bricht ab
  const ARM = 17, SCHULTER = 37, HUEFTE = 20;
  const POSE = ["av", "ah", "bv", "bh", "neig", "hock"];
  const STEHEN = { av: 8, ah: -8, bv: 6, bh: -6, neig: 0, hock: 0 };
  const BREIT = { bv: 35, bh: -35, hock: 4 };
  const KAMPF = { av: 55, ah: -35, bv: 30, bh: -28, neig: 6, hock: 3 };
  const HINTEN = 0.74; // Groesse auf der hinteren Ebene
  const FORM_AB = 2;   // Verwandlung ab diesem Level
  const SIEG = ["Yatta!", "Sieg!", "Zu schwach.", "Mada mada dane.", "Nächster!"];

  // ---------- Aussehen ----------
  // Alles im Koerper-Koordinatensystem: Fuesse bei (0,0), Kopf bei (0,-48), vorne = +x.

  const HAARE = {
    stachel: "M-7 -49L-13 -53L-7 -55L-10 -61L-3 -57L0 -64L3 -57L9 -61L7 -54L12 -52L7 -49Q0 -57 -7 -49Z",
    goku: "M-7 -49L-16 -54L-9 -56L-14 -63L-5 -60L-2 -69L3 -60L10 -66L8 -57L14 -56L8 -50L10 -45L5 -49Q0 -57 -7 -49Z",
    vegeta: "M-7 -49L-9 -60L-5 -57L-3 -70L1 -60L4 -68L5 -58L9 -63L7 -49Q0 -56 -7 -49Z",
    lang: "M-7 -48Q-8 -57 0 -57Q8 -57 7 -49L5 -52Q0 -54 -5 -51L-10 -33L-12 -34Z",
    zopf: "M-7 -49Q-6 -57 0 -57Q7 -57 7 -50Q0 -55 -6 -50ZM-5 -55L-14 -61L-19 -52L-12 -55Z",
    kurz: "M-7 -48Q-8 -57 0 -57Q8 -57 7 -49Q2 -53 -2 -51Q-5 -53 -7 -48Z",
    wild: "M-7 -49L-14 -56L-9 -57L-13 -66L-6 -60L-3 -71L1 -61L6 -70L6 -60L12 -64L8 -55L13 -52L7 -49Q0 -57 -7 -49Z",
    zurueck: "M-7 -48Q-8 -57 0 -57Q8 -57 8 -50Q2 -55 -4 -53Q-6 -51 -7 -48ZM4 -54Q7 -52 6 -46L5 -46Q5 -51 3 -53Z",
    hut: "M-10 -50L10 -50L7 -53Q6 -60 0 -60Q-6 -60 -7 -53Z",
    glatze: "M0 0",
    turban: "M-2 -55L-4 -62L-3 -62L-1 -56ZM2 -55L4 -62L5 -62L3 -56Z",
    horn: "M-7 -50Q-7 -57 0 -57Q7 -57 7 -50Q3 -53 0 -53Q-3 -53 -7 -50ZM-6 -53L-11 -59L-8 -53ZM6 -53L11 -59L8 -53Z",
    fuehler: "M-2 -55Q-8 -64 -12 -63L-12 -62Q-8 -62 -3 -54ZM2 -55Q6 -64 11 -64L11 -63Q6 -62 3 -54Z",
  };
  const MAENTEL = {
    haori: '<path class="kf-mantelstoff" d="M-2 -41L3 -41L7 -21L-1 -19L-11 -21Z"/>',
    lang: '<path class="kf-mantelstoff" d="M-2 -41L3 -41L8 -5L-2 -2L-15 -6Z"/>',
    umhang: '<path class="kf-mantelstoff" d="M-4 -42L3 -42L4 -23L-4 -20L-15 -25Z"/><path class="kf-mantelstoff" d="M-4 -43Q-12 -45 -10 -38L-4 -39Z"/>' +
      '<path class="kf-wappen" d="M-9 -33l2 -3l2 3l-2 3Z"/>',
    wolke: '<path class="kf-mantelstoff" d="M-2 -41L3 -41L8 -4L-2 -1L-15 -5Z"/>' +
      '<path class="kf-wolke" d="M-8 -28q1 -3 3 -1q1 -3 3 0q2 0 1 2q-1 2 -3 1q-2 1 -3 -1q-2 0 -1 -1Z"/>' +
      '<path class="kf-wolke" d="M-11 -14q1 -3 3 -1q1 -3 3 0q2 0 1 2q-1 2 -3 1q-2 1 -3 -1q-2 0 -1 -1Z"/>',
  };
  const KLEIDUNG = {
    shihakusho: '<path class="kf-torso" d="M-4 -41H4L3.5 -21H-3.5Z"/><path class="kf-kragen" d="M-2.5 -41L0 -35L2.5 -41"/>',
    gi: '<path class="kf-torso" d="M-4 -41H4L3.5 -22H-3.5Z"/><path class="kf-gurt" d="M-4 -24H4"/><path class="kf-kragen" d="M-2 -41L1 -35"/>',
    anzug: '<path class="kf-torso" d="M-4 -41H4L3.5 -21H-3.5Z"/><path class="kf-ruestung" d="M-5.5 -42H5.5L4.5 -32H-4.5Z"/>',
    jacke: '<path class="kf-torso" d="M-4 -41H4L3.5 -22H-3.5Z"/><path class="kf-schulter" d="M-4.5 -41H4.5L4 -37H-4Z"/>',
    uniform: '<path class="kf-torso" d="M-4 -41H4L3.5 -28H-3.5Z"/><path class="kf-gurt" d="M-3 -40L3 -24M3 -40L-3 -24M-4 -22H4"/>',
    kapuze: '<path class="kf-torso" d="M-4 -41H4L3.5 -21H-3.5Z"/>',
    weste: '<path class="kf-torso" d="M-4 -41H4L3.5 -21H-3.5Z"/><path class="kf-tasche" d="M-3.5 -33h3v3h-3ZM0.5 -33h3v3h-3Z"/>',
  };
  const WAFFEN = {
    gross: {
      hand: '<path class="kf-heft" d="M0 -6V2"/><path class="kf-klinge" d="M-1.5 2L5 4V25L0 33L-1.5 30Z"/>',
      ruecken: '<path class="kf-heft" d="M-11 -47l3 4"/><path class="kf-klinge kf-dick" d="M-8 -43L8 -20"/>',
    },
    katana: {
      hand: '<path class="kf-heft" d="M0 -6V2M-3 2H3"/><path class="kf-klinge kf-duenn" d="M0 2Q2.5 17 0 31"/>',
      ruecken: '<path class="kf-heft" d="M-10 -46l3 4M-9 -40l4 -4"/><path class="kf-klinge kf-duenn" d="M-7 -42L7 -21"/>',
    },
    eis: {
      hand: '<path class="kf-heft" d="M0 -6V2M-3 2H3M0 -1V5"/><path class="kf-klinge kf-duenn kf-eisig" d="M0 2Q2.5 17 0 31"/>',
      ruecken: '<path class="kf-heft" d="M-10 -46l3 4M-9 -40l4 -4"/><path class="kf-klinge kf-duenn kf-eisig" d="M-7 -42L7 -21"/>',
    },
    kette: {
      hand: '<path class="kf-heft" d="M0 -6V2M-3 2H3"/><path class="kf-klinge kf-duenn kf-zahn" d="M0 2L2 7L-1 10L2 15L-1 19L2 24L0 31"/>',
      ruecken: '<path class="kf-heft" d="M-10 -46l3 4M-9 -40l4 -4"/><path class="kf-klinge kf-duenn kf-zahn" d="M-7 -42L-3 -39L-2 -35L2 -32L3 -28L7 -21"/>',
    },
    doppel: {
      hand: '<path class="kf-heft" d="M0 -4V2M-3 2H3"/><path class="kf-klinge kf-duenn" d="M0 2L1 20L-1 22Z"/>',
      hand2: '<path class="kf-heft" d="M0 -4V2M-3 2H3"/><path class="kf-klinge kf-duenn" d="M0 2L1 20L-1 22Z"/>',
      ruecken: '<path class="kf-geraet" d="M-6 -24h9v5h-9Z"/><path class="kf-klinge kf-duenn" d="M-5 -22L-14 -16M3 -22L-6 -15"/>',
    },
    dolche: {
      hand: '<path class="kf-heft" d="M0 -5V2M-2.5 2H2.5"/><path class="kf-klinge kf-duenn kf-schattig" d="M0 2L1.5 12L0 18"/>',
      hand2: '<path class="kf-heft" d="M0 -5V2M-2.5 2H2.5"/><path class="kf-klinge kf-duenn kf-schattig" d="M0 2L1.5 12L0 18"/>',
      ruecken: '<path class="kf-heft" d="M-4 -26l3 3M3 -26l-3 3"/><path class="kf-klinge kf-duenn kf-schattig" d="M-1 -23L-6 -15M0 -23L5 -15"/>',
    },
  };
  WAFFEN.kuerbis = { hand: "", ruecken: '<path class="kf-kuerbis" d="M-6 -42Q-14 -40 -12 -32Q-16 -26 -10 -20Q-4 -18 -3 -24Q0 -30 -4 -34Q-2 -40 -6 -42Z"/>' };

  // Teile, die erst mit der Verwandlung sichtbar werden (Klasse kf-form auf der Figur)
  const FORMTEILE = {
    fluegel: '<path class="kf-formteil kf-fluegel" d="M-2 -40Q-22 -64 -30 -42Q-20 -46 -19 -35Q-14 -42 -9 -31Q-6 -38 -2 -33Z"/>',
    susanoo: '<g class="kf-formteil kf-susanoo"><path d="M-26 -74Q0 -98 26 -74L24 -24Q0 -12 -24 -24Z"/>' +
      '<path class="kf-rippe" d="M-18 -58Q0 -50 18 -58M-19 -48Q0 -40 19 -48M-19 -38Q0 -30 19 -38"/>' +
      '<path class="kf-rippe" d="M-10 -84Q0 -90 10 -84M-6 -76h3M4 -76h3"/></g>',
    fuchsmantel: '<path class="kf-formteil kf-fuchs" d="M-3 -42L4 -42L9 -6L0 -2L-16 -6L-12 -12L-19 -14L-12 -20Z"/>',
    tensa: '<path class="kf-formteil kf-tensa" d="M-2 -41L3 -41L9 -2L3 0L0 -4L-5 0L-11 -2L-16 -4Z"/>',
  };
  const MASKE = '<path class="kf-maske" d="M-1 -55Q8 -56 8.5 -48Q8 -40 1 -40Q-3 -48 -1 -55Z"/><path class="kf-maskenstreif" d="M3 -54L4 -43M6 -53L7 -45"/>';

  // Figuren: Aussehen, eigene Attacken, Verwandlung. Namen sind nur Anspielungen, keine Kopien.
  const TYPEN = [
    { id: "ichigo", farbe: "#ff8a1f", waffe: "gross", haar: "stachel", mantel: "lang", torso: "shihakusho",
      vars: { haar: "#ff8a1f", mantel: "#16141b", torso: "#16141b" }, maske: true, formteil: "tensa",
      attacken: ["getsuga", "getsuga", "hieb", "wirbelHieb", "hollowCero", "kurohitsugi"],
      form: { vor: "BAN …", ruf: "KAI! Tensa Zangetsu!", farbe: "#ff3b5c" } },
    { id: "byakuya", passiv: ["konter"], farbe: "#ff6fae", waffe: "katana", haar: "lang", mantel: "haori", torso: "shihakusho", schal: true,
      vars: { haar: "#1d1b22", mantel: "#f4f4f8", torso: "#16141b" },
      attacken: ["senbonzakura", "senbonzakura", "byakurai", "sokatsui", "hieb", "senkei", "bakudoRikujo"],
      form: { vor: "Bankai.", ruf: "Senbonzakura Kageyoshi.", farbe: "#ff9ecb", leise: true } },
    { id: "toshiro", farbe: "#35c6e8", waffe: "eis", haar: "stachel", mantel: "haori", torso: "shihakusho", formteil: "fluegel",
      vars: { haar: "#eef4ff", mantel: "#f4f4f8", torso: "#16141b" },
      attacken: ["hyorinmaru", "hyorinmaru", "ryusenka", "sokatsui", "hieb", "wirbelHieb", "hyotenHyakkaso"],
      form: { vor: "Bankai!", ruf: "Daiguren Hyōrinmaru!", farbe: "#9fe3ff" } },
    { id: "renji", farbe: "#e33b3b", waffe: "kette", haar: "zopf", torso: "shihakusho",
      vars: { haar: "#d62d2d", torso: "#16141b" },
      attacken: ["zabimaru", "zabimaru", "hikotsu", "byakurai", "wirbelHieb"],
      form: { vor: "Bankai!", ruf: "Hihiō Zabimaru!", farbe: "#ff3b5c" } },
    { id: "naruto", farbe: "#ff8a1f", haar: "stachel", torso: "jacke", band: true, formteil: "fuchsmantel",
      vars: { haar: "#ffd23f", torso: "#ff8a1f", band: "#23355e" },
      attacken: ["rasengan", "rasengan", "rasenshuriken", "kageBunshin", "kuchiyose"],
      formAttacken: ["rasenshuriken", "kageBunshin"],
      form: { vor: "Kurama …", ruf: "Bijū-Modus!", farbe: "#ffb020" } },
    { id: "uchiha", farbe: "#e0262b", haar: "lang", mantel: "wolke", auge: true, formteil: "susanoo",
      vars: { haar: "#1d1b22", mantel: "#121016", auge: "#ff2d2d" },
      attacken: ["chidori", "amaterasu", "tsukuyomi", "katon", "katon"],
      formAttacken: ["susanooPfeil", "susanooPfeil", "amaterasu", "totsuka"],
      form: { vor: "Mangekyō …", ruf: "SUSANOO!", farbe: "#9b4dff" } },
    { id: "goku", strahl: "#4db8ff", farbe: "#ff8a1f", haar: "goku", torso: "gi",
      vars: { haar: "#1d1b22", torso: "#ff8a1f", gurt: "#2a5bd7" },
      attacken: ["kamehameha", "kamehameha", "kaioken", "momentan", "genkiDama", "strahlDuell"],
      formAttacken: ["kamehameha", "momentan", "instantKamehameha"],
      form: { vor: "Haaaaa …", ruf: "SUPER SAIYAJIN!", farbe: "#ffd23f", blitz: true, haar: "#ffd23f" } },
    { id: "vegeta", strahl: "#b46cff", farbe: "#2a5bd7", haar: "vegeta", torso: "anzug",
      vars: { haar: "#1d1b22", torso: "#2a4bbf" },
      attacken: ["galickGun", "galickGun", "finalFlash", "bigBang", "kaioken", "strahlDuell", "finaleExplosion"],
      formAttacken: ["finalFlash", "bigBang"],
      form: { vor: "Ich bin der Prinz …", ruf: "SUPER SAIYAJIN!", farbe: "#ffd23f", blitz: true, haar: "#ffd23f" } },
    { id: "spaeher", passiv: ["regen"], farbe: "#3f8f4f", waffe: "doppel", haar: "kurz", mantel: "umhang", torso: "uniform",
      vars: { haar: "#6b4a2b", mantel: "#2f6b3a", torso: "#8a5a3b", gurt: "#2b2118" },
      attacken: ["odm", "odm", "donnerspeer", "wirbelHieb", "hieb"],
      formAttacken: ["titanFaust", "titanStampf", "titanFaust", "urschrei"], formImmer: true,
      form: { vor: "…", ruf: "TITAN-VERWANDLUNG!", farbe: "#ffd23f", blitz: true, titan: true } },
    { id: "jaeger", farbe: "#6b4dff", waffe: "dolche", haar: "kurz", mantel: "lang", torso: "kapuze", auge: true,
      vars: { haar: "#1d1b22", mantel: "#191826", torso: "#191826", auge: "#4db8ff" },
      attacken: ["arise", "igris", "herrscher", "dolchSturm", "schattenTausch", "schattenFesseln", "mordlust"],
      formAttacken: ["arise", "herrscher", "schattenFesseln"],
      form: { vor: "…", ruf: "Herrscher der Schatten.", farbe: "#8a3cff", leise: true } },
    // ----- Bleach -----
    { id: "kenpachi", passiv: ["konter"], farbe: "#ffd23f", waffe: "katana", haar: "wild", mantel: "haori", torso: "shihakusho",
      vars: { haar: "#1d1b22", mantel: "#f4f4f8", torso: "#16141b" },
      attacken: ["kenpachiSchlag", "kenpachiSchlag", "wirbelHieb", "hieb"],
      form: { vor: "Augenklappe ab …", ruf: "Nozarashi!", farbe: "#ffd23f", blitz: true } },
    { id: "rukia", farbe: "#bfefff", waffe: "eis", haar: "kurz", torso: "shihakusho", formteil: "fluegel",
      vars: { haar: "#1d1b22", torso: "#16141b", fluegel: "#f4fbff" },
      attacken: ["sodeNoShirayuki", "sodeNoShirayuki", "sokatsui", "byakurai", "hieb", "bakudoRikujo"],
      form: { vor: "Bankai.", ruf: "Hakka no Togame.", farbe: "#e8f8ff", leise: true } },
    { id: "urahara", farbe: "#ff3b5c", waffe: "katana", haar: "hut", mantel: "lang", torso: "shihakusho",
      vars: { haar: "#2f6b3a", mantel: "#1d1b22", torso: "#16141b" },
      attacken: ["benihime", "benihime", "kurohitsugi", "byakurai", "sokatsui", "bakudoRikujo"],
      form: { vor: "Bankai …", ruf: "Kannonbiraki Benihime Aratame.", farbe: "#ff3b5c", leise: true } },
    { id: "aizen", passiv: ["konter"], farbe: "#8a3cff", waffe: "katana", haar: "zurueck", mantel: "lang", torso: "shihakusho",
      vars: { haar: "#6b4a2b", mantel: "#f4f4f8", torso: "#f4f4f8" },
      attacken: ["kyokaSuigetsu", "kyokaSuigetsu", "kurohitsugi", "byakurai", "hieb", "bakudoRikujo"],
      formAttacken: ["kurohitsugi", "kyokaSuigetsu"],
      form: { vor: "Hōgyoku …", ruf: "Ich stehe über dem Himmel.", farbe: "#8a3cff", leise: true } },
    { id: "grimmjow", farbe: "#35c6e8", waffe: "katana", haar: "stachel", torso: "jacke", cero: "#35c6e8",
      vars: { haar: "#35c6e8", torso: "#f4f4f8" },
      attacken: ["desgarron", "desgarron", "hollowCero", "wirbelHieb"],
      formAttacken: ["desgarron", "hollowCero", "granReyCero"],
      form: { vor: "Kishire …", ruf: "PANTERA!", farbe: "#35c6e8" } },
    { id: "ulquiorra", farbe: "#3fdc7f", waffe: "katana", haar: "kurz", mantel: "lang", torso: "jacke", auge: true, formteil: "fluegel", cero: "#3fdc7f",
      vars: { haar: "#1d1b22", mantel: "#f4f4f8", torso: "#f4f4f8", auge: "#3fdc7f", fluegel: "#16141b" },
      attacken: ["hollowCero", "lanzaRelampago", "byakurai", "hieb"],
      formAttacken: ["lanzaRelampago", "hollowCero", "granReyCero"],
      form: { vor: "Resurrección …", ruf: "Segunda Etapa.", farbe: "#3fdc7f", leise: true } },
    // ----- Naruto -----
    { id: "sasuke", farbe: "#4d6bff", waffe: "katana", haar: "stachel", torso: "jacke", auge: true, formteil: "susanoo",
      vars: { haar: "#1d1b22", torso: "#f4f4f8", auge: "#ff2d2d", susanoo: "#4d6bff" },
      attacken: ["chidori", "kirin", "katon", "amaterasu"],
      formAttacken: ["susanooPfeil", "kirin"],
      form: { vor: "…", ruf: "SUSANOO!", farbe: "#4d6bff" } },
    { id: "kakashi", farbe: "#d8dce6", haar: "stachel", torso: "weste", band: true, auge: true,
      vars: { haar: "#d8dce6", torso: "#3f6b3a", band: "#23355e", auge: "#ff2d2d" },
      attacken: ["chidori", "kamui", "kageBunshin", "katon"],
      formAttacken: ["kamui", "chidori"],
      form: { vor: "…", ruf: "Mangekyō Sharingan.", farbe: "#ff2d2d", leise: true } },
    { id: "gaara", passiv: ["schild"], farbe: "#d9b13b", waffe: "kuerbis", haar: "kurz", torso: "jacke",
      vars: { haar: "#c62828", torso: "#7a2a1a" },
      attacken: ["sabaku", "sabaku", "sandTsunami"],
      formAttacken: ["titanStampf", "sandTsunami"],
      form: { vor: "Shukaku …", ruf: "SHUKAKU!", farbe: "#d9b13b", titan: 1.8 } },
    { id: "tsunade", passiv: ["regen"], farbe: "#3fdc7f", haar: "zopf", mantel: "haori", torso: "jacke",
      vars: { haar: "#ffd23f", mantel: "#3f8f4f", torso: "#8d94a8" },
      attacken: ["chakraFaust", "chakraFaust", "titanStampf", "kuchiyose"],
      form: { vor: "Byakugō …", ruf: "Byakugō no In!", farbe: "#8a3cff" } },
    { id: "jiraiya", farbe: "#e33b3b", haar: "lang", mantel: "haori", torso: "jacke",
      vars: { haar: "#eef4ff", mantel: "#c62828", torso: "#3f6b3a" },
      attacken: ["rasengan", "katon", "kuchiyose", "kuchiyose"],
      formAttacken: ["rasengan", "katon"],
      form: { vor: "Sennin-Modus …", ruf: "SENNIN-MODUS!", farbe: "#ff8a1f" } },
    { id: "pain", farbe: "#b46cff", haar: "stachel", mantel: "wolke", auge: true,
      vars: { haar: "#ff8a1f", mantel: "#121016", auge: "#b46cff" },
      attacken: ["shinraTensei", "shinraTensei", "chibakuTensei", "kuchiyose", "banshoTenin", "banshoTenin"] },
    // ----- Dragon Ball Z -----
    { id: "gohan", strahl: "#ffd23f", farbe: "#ffd23f", haar: "stachel", torso: "gi",
      vars: { haar: "#1d1b22", torso: "#6b4dff", gurt: "#c62828" },
      attacken: ["masenko", "masenko", "kamehameha", "kamehameha", "strahlDuell"],
      formAttacken: ["kamehameha", "masenko"],
      form: { vor: "HÖR AUF!", ruf: "SUPER SAIYAJIN 2!", farbe: "#ffd23f", blitz: true, haar: "#ffd23f" } },
    { id: "piccolo", passiv: ["regen"], strahl: "#ffe27a", farbe: "#3fdc7f", haar: "turban", mantel: "umhang", torso: "gi",
      vars: { haar: "#3fdc7f", haut: "#3fdc7f", mantel: "#f4f4f8", torso: "#6b4dff", gurt: "#35c6e8" },
      attacken: ["makankosappo", "makankosappo", "masenko", "kageBunshin", "strahlDuell"],
      formAttacken: ["titanFaust", "titanStampf"],
      form: { vor: "…", ruf: "RIESEN-FORM!", farbe: "#3fdc7f", titan: 1.9 } },
    { id: "frieza", strahl: "#ff6fae", farbe: "#d64dff", haar: "horn", torso: "anzug",
      vars: { haar: "#8a3cff", haut: "#f4f4f8", torso: "#f4f4f8" },
      attacken: ["todesStrahl", "todesStrahl", "todesBall", "kienzan", "strahlDuell"],
      formAttacken: ["todesBall", "todesStrahl", "supernova"],
      form: { vor: "Ohohoho …", ruf: "GOLDENE FORM!", farbe: "#ffd23f", blitz: true, haar: "#ffd23f" } },
    { id: "trunks", strahl: "#ffd23f", farbe: "#b46cff", waffe: "katana", haar: "lang", torso: "jacke",
      vars: { haar: "#b9a3e3", torso: "#3a5bd7" },
      attacken: ["wirbelHieb", "hieb", "bigBang", "kienzan", "shiningSword"],
      formAttacken: ["wirbelHieb", "bigBang", "shiningSword"],
      form: { vor: "…", ruf: "SUPER SAIYAJIN!", farbe: "#ffd23f", blitz: true, haar: "#ffd23f" } },
    // ----- Attack on Titan -----
    { id: "hauptmann", passiv: ["konter"], farbe: "#d8dce6", waffe: "doppel", haar: "kurz", mantel: "umhang", torso: "uniform",
      vars: { haar: "#1d1b22", mantel: "#2f6b3a", torso: "#8a5a3b", gurt: "#2b2118" },
      attacken: ["odm", "odm", "schwertTanz", "wirbelHieb", "drehAngriff"] },
    { id: "gepanzert", passiv: ["regen"], farbe: "#d9b13b", waffe: "doppel", haar: "kurz", mantel: "umhang", torso: "uniform",
      vars: { haar: "#d9b13b", mantel: "#2f6b3a", torso: "#8a5a3b", gurt: "#2b2118" },
      attacken: ["odm", "hieb", "wirbelHieb"],
      formAttacken: ["ruestungsSturm", "titanFaust", "ruestungsSturm"], formImmer: true,
      form: { vor: "…", ruf: "GEPANZERTER TITAN!", farbe: "#d9b13b", blitz: true, titan: 2 } },
    { id: "kolossal", passiv: ["regen"], farbe: "#ff5a1f", waffe: "doppel", haar: "kurz", mantel: "umhang", torso: "uniform",
      vars: { haar: "#1d1b22", mantel: "#2f6b3a", torso: "#8a5a3b", gurt: "#2b2118" },
      attacken: ["odm", "donnerspeer", "hieb"],
      formAttacken: ["dampfExplosion", "titanStampf", "dampfExplosion"], formImmer: true,
      form: { vor: "…", ruf: "KOLOSSALER TITAN!", farbe: "#ff5a1f", blitz: true, titan: 2.8 } },
    // ----- Solo Leveling -----
    { id: "schwertjaegerin", passiv: ["konter"], farbe: "#ffd23f", waffe: "katana", haar: "zopf", torso: "jacke",
      vars: { haar: "#ffd23f", torso: "#f4f4f8" },
      attacken: ["schwertTanz", "schwertTanz", "hieb", "wirbelHieb"] },
    { id: "ameisenkoenig", farbe: "#b46cff", haar: "fuehler", torso: "kapuze", auge: true,
      vars: { haar: "#3b1f6b", haut: "#2a1a44", torso: "#191826", auge: "#ff2d2d" },
      attacken: ["desgarron", "desgarron", "schattenTausch", "titanStampf", "ameisenSchwarm", "mordlust"],
      form: { vor: "…", ruf: "Für den König!", farbe: "#8a3cff" } },
  ];

  let gen = 0, vorn = null, hinten = null, alle = [];
  let boss = null, endzeit = false;   // Endgegner (Kill-Knopf): solange endzeit, steht niemand wieder auf
  const male = [];                    // Brandflecken/Krater, die an Karten kleben
  const zerbrochen = new Set();       // Karten, die gerade in Scherben liegen
  const SPIELER = { spieler: true, pos: { x: 0, y: 0 }, kraft: () => 1.6 }; // der Mensch mit der Maus

  const zufall = (a, b) => a + Math.random() * (b - a);
  const klemme = (v, a, b) => Math.max(a, Math.min(b, v));
  const einer = (liste) => liste[Math.floor(Math.random() * liste.length)];
  // Klaenge kommen aus kaempfer-ton.js; fehlt die Datei, bleibt es einfach still
  const TON = window.KaempferTon || { attacke() {}, effekt() {}, schalte() {}, lautstaerke() {}, wartet: false };
  const raus = (t) => 1 - (1 - t) * (1 - t);
  const rein = (t) => t * t;
  const weich = (t) => t * t * (3 - 2 * t);
  const breite = () => vorn.clientWidth;
  const boden = () => innerHeight - 6;
  const mindmapAn = () => document.body.classList.contains("ansicht-map");

  // ---------- Takt ----------

  const schritte = new Set();
  let rafId = 0;

  function anfordern() {
    if (!rafId && vorn && !document.hidden) rafId = requestAnimationFrame(takt);
  }
  function takt(t) {
    rafId = 0;
    if (!vorn) return;
    anfordern();
    for (const s of [...schritte]) s(t);
    for (const k of alle) k.bild(t);
    if (boss) boss.bild(t);
    if (male.length) maleNachfuehren(t);
  }
  document.addEventListener("visibilitychange", anfordern); // minimiert/verdeckt: Takt steht, danach weiter

  // "wer": Figur, deren Aktion das ist; wird sie getroffen (lauf zaehlt hoch), bricht der Tween ab.
  function tween(ms, fn, kurve, wer) {
    const g = gen, l = wer ? wer.lauf : 0;
    return new Promise((ok, fehler) => {
      let vergangen = 0, letzter = null;
      const ende = (f, v) => { schritte.delete(schritt); f(v); };
      function schritt(t) {
        if (g !== gen) return ende(fehler, STOPP);
        if (wer && (wer.lauf !== l || wer.tot)) return ende(fehler, TREFFER);
        if (letzter != null) vergangen += Math.min(t - letzter, 50); // nach einer Pause kein Sprung
        letzter = t;
        const f = ms <= 0 ? 1 : Math.min(vergangen / ms, 1);
        try { fn(kurve ? kurve(f) : f); } catch (e) { return ende(fehler, e); }
        if (f >= 1) ende(ok);
      }
      schritte.add(schritt);
      anfordern();
    });
  }

  // ---------- Effekte (gemeinsam, immer auf der vorderen Ebene) ----------

  function ding(klasse, x, y) {
    const d = el("div", "kf-fx " + klasse);
    d.style.left = x + "px"; d.style.top = y + "px";
    vorn.append(d);
    return d;
  }
  function danachWeg(d, anim) { const w = () => d.remove(); anim.finished.then(w, w); return anim; }
  function groesse(d, b, h) {
    d.style.width = b + "px"; d.style.height = (h ?? b) + "px";
    d.style.margin = `${-(h ?? b) / 2}px 0 0 ${-b / 2}px`;
  }

  // Effekt-Budget: bei sehr vielen gleichzeitigen Effekten werden Kleinteile ausgeduennt
  const BUDGET = 220;
  const last = () => (vorn ? vorn.childElementCount : 0);
  const ausduennen = (n) => { const l = last(); return l > BUDGET ? 0 : l > BUDGET * 0.6 ? Math.ceil(n / 3) : n; };

  function funken(x, y, farbe, n, weit) {
    n = ausduennen(n);
    for (let i = 0; i < n; i++) {
      const d = ding("kf-funke", x, y);
      d.style.setProperty("--f", farbe);
      const w = zufall(0, Math.PI * 2), s = weit * zufall(0.4, 1);
      danachWeg(d, d.animate(
        [{ translate: "0 0", opacity: 1, scale: 1 }, { translate: `${Math.cos(w) * s}px ${Math.sin(w) * s}px`, opacity: 0, scale: 0.2 }],
        { duration: zufall(350, 650), easing: "cubic-bezier(.1,.7,.3,1)" }));
    }
  }

  // ----- das ganze Fenster -----

  function beben(staerke, ms) {
    if (!OPT.beben || !vorn) return;
    const s = Math.min(staerke, 14), d = ms || 260;
    const bilder = [];
    for (let i = 0; i <= 6; i++) {
      const f = 1 - i / 6;
      bilder.push({ translate: i === 6 ? "0 0" : `${(zufall(-s, s) * f).toFixed(1)}px ${(zufall(-s, s) * f).toFixed(1)}px` });
    }
    for (const e of [document.querySelector("main"), document.querySelector(".mindmap"), hinten]) {
      if (e && (e === hinten || e.offsetParent !== null)) e.animate(bilder, { duration: d, composite: "add" });
    }
  }
  function blende(farbe, ms, staerke) {
    const d = ding("kf-blende", 0, 0);
    d.style.background = farbe;
    return danachWeg(d, d.animate([{ opacity: staerke ?? 0.8 }, { opacity: 0 }], { duration: ms, easing: "ease-out" }));
  }
  // Fenster abdunkeln, solange etwas Grosses aufgeladen wird; gibt eine Funktion zum Aufhellen zurueck
  function dunkel(farbe, staerke) {
    const d = ding("kf-blende kf-dunkel", 0, 0);
    d.style.background = farbe || "#05040a";
    d.animate([{ opacity: 0 }, { opacity: staerke ?? 0.45 }], { duration: 300, fill: "forwards" });
    let weg = false;
    const hell = () => { if (weg) return; weg = true; danachWeg(d, d.animate([{ opacity: staerke ?? 0.45 }, { opacity: 0 }], { duration: 400, fill: "forwards" })); };
    setTimeout(hell, 6000); // falls die Attacke abbricht
    return hell;
  }
  function speedlines(x, y, farbe) {
    const d = ding("kf-speed", x, y);
    d.style.setProperty("--f", farbe || "currentColor");
    danachWeg(d, d.animate([{ opacity: 0, scale: 1.4, rotate: "0deg" }, { opacity: 0.9, offset: 0.2 }, { opacity: 0, scale: 0.9, rotate: "8deg" }], { duration: 650 }));
  }
  // Sprung im Fensterglas; lange Dauer = bleibt eine Weile (hoechstens 16 gleichzeitig)
  function riss(x, y, dauer, gr) {
    TON.effekt("riss", x);
    const alteRisse = vorn.querySelectorAll(".kf-riss");
    if (alteRisse.length > 15) alteRisse[0].remove();
    const d = ding("kf-riss", x, y), ms = dauer || 1800, s = gr || 1;
    d.style.rotate = zufall(0, 360) + "deg";
    d.innerHTML = '<svg viewBox="-40 -40 80 80" width="80" height="80"><path d="M0 0L-14 -9L-22 -6L-34 -16M0 0L9 -16L7 -25L15 -36M0 0L16 5L27 2L36 9M0 0L-4 15L-12 22L-10 34M-14 -9L-12 -20M16 5L18 16"/></svg>';
    danachWeg(d, d.animate([{ opacity: 0, scale: 0.6 * s }, { opacity: 1, scale: s, offset: Math.min(0.08, 150 / ms) }, { opacity: 1, scale: s, offset: 0.85 }, { opacity: 0, scale: s }], { duration: ms }));
  }

  function knall(x, y, farbe, gr, klang) {
    TON.effekt(klang || "knall", x, { gr });
    const d = ding("kf-knall", x, y);
    d.style.setProperty("--f", farbe);
    groesse(d, gr);
    danachWeg(d, d.animate([{ scale: 0.1, opacity: 1 }, { scale: 1, opacity: 0 }], { duration: 420, easing: "ease-out" }));
    const ring = ding("kf-ring", x, y);
    ring.style.setProperty("--f", farbe);
    groesse(ring, gr * 1.3);
    danachWeg(ring, ring.animate([{ scale: 0.2, opacity: 0.9 }, { scale: 1, opacity: 0 }], { duration: 480, easing: "cubic-bezier(.1,.7,.3,1)" }));
    funken(x, y, farbe, gr >= 100 ? 12 : 7, gr * 0.9);
    if (gr >= 100) { beben(gr / 25); blende(farbe, 220, 0.18); }
    if (gr >= 140) riss(x, y);
  }
  function rauch(x, y, gr) { knall(x, y, "#b9b5c4", gr || 56, "rauch"); }

  function staub(x, y, richtung) {
    if (last() > BUDGET * 0.6) return;
    for (let i = 0; i < 2; i++) {
      const d = ding("kf-staub", x + zufall(-4, 4), y - 2);
      danachWeg(d, d.animate(
        [{ translate: "0 0", scale: 0.4, opacity: 0.6 }, { translate: `${-richtung * zufall(8, 18)}px ${-zufall(4, 10)}px`, scale: 1.3, opacity: 0 }],
        { duration: zufall(380, 560), easing: "ease-out" }));
    }
  }
  function dampf(x, y) {
    if (last() > BUDGET * 0.6) return;
    const d = ding("kf-dampf", x + zufall(-14, 14), y);
    danachWeg(d, d.animate([{ translate: "0 0", scale: 0.5, opacity: 0.55 }, { translate: `${zufall(-10, 10)}px -46px`, scale: 2, opacity: 0 }], { duration: 1300, easing: "ease-out" }));
  }

  function strahl(a, b, farbe, dick, ms) {
    TON.effekt("strahl", (a.x + b.x) / 2, { dick, ms });
    const d = ding("kf-strahl", a.x, a.y);
    d.style.setProperty("--f", farbe);
    d.style.width = Math.hypot(b.x - a.x, b.y - a.y) + "px";
    d.style.height = dick + "px"; d.style.marginTop = -dick / 2 + "px";
    d.style.rotate = Math.atan2(b.y - a.y, b.x - a.x) + "rad";
    danachWeg(d, d.animate(
      [{ scale: "0 1" }, { scale: "1 1", offset: 0.15 }, { scale: "1 1.25", opacity: 1, offset: 0.7 }, { scale: "1 0", opacity: 0 }],
      { duration: ms, easing: "ease-out" }));
  }

  // Strahl, dessen Enden jedes Bild neu gesetzt werden (Strahlenduell)
  function liveStrahl(farbe, dick) {
    const d = ding("kf-strahl", 0, 0);
    d.style.setProperty("--f", farbe);
    d.style.height = dick + "px"; d.style.marginTop = -dick / 2 + "px";
    return {
      d,
      setze(a, b) {
        d.style.left = a.x + "px"; d.style.top = a.y + "px";
        d.style.width = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)).toFixed(1) + "px";
        d.style.rotate = Math.atan2(b.y - a.y, b.x - a.x) + "rad";
      },
    };
  }

  // Geschoss von a nach b; Promise, sobald es ankommt
  function geschoss(klasse, farbe, a, b, ms, gr) {
    TON.effekt(klasse === "kf-meteor" ? "meteor" : "geschoss", (a.x + b.x) / 2, { gr, ms });
    const d = ding(klasse, a.x, a.y);
    d.style.setProperty("--f", farbe);
    if (gr) groesse(d, gr);
    d.style.rotate = Math.atan2(b.y - a.y, b.x - a.x) + "rad";
    return danachWeg(d, d.animate([{ translate: "0 0" }, { translate: `${b.x - a.x}px ${b.y - a.y}px` }], { duration: ms, easing: "ease-in" })).finished.catch(() => {});
  }

  // Schwert-Schwung als Bogen um den Punkt
  function bogen(x, y, farbe, richtung, gr) {
    TON.effekt("bogen", x);
    const d = ding("kf-bogen", x, y);
    d.style.setProperty("--f", farbe);
    groesse(d, gr);
    d.style.scale = richtung + " 1";
    danachWeg(d, d.animate([{ rotate: "-120deg", opacity: 1 }, { rotate: "70deg", opacity: 0 }], { duration: 260, easing: "ease-out" }));
  }

  function schnitt(x, y, winkel, laenge, farbe) {
    TON.effekt("schnitt", x);
    const d = ding("kf-schnitt", x, y);
    d.style.rotate = winkel + "deg";
    if (farbe) d.style.setProperty("--f", farbe);
    if (laenge) { d.style.width = laenge + "px"; d.style.marginLeft = -laenge / 2 + "px"; }
    danachWeg(d, d.animate([{ scale: "0 1", opacity: 1 }, { scale: "1 1", opacity: 1, offset: 0.2 }, { scale: "1.2 0", opacity: 0 }], { duration: 600 }));
  }

  // Viele kleine Teile fliegen im Bogen von a nach b (Bluetenblaetter)
  function schwarm(a, b, n, klasse, dauer) {
    TON.effekt("schwarm", b.x, { ms: dauer, ameise: klasse === "kf-ameise" });
    n = Math.max(6, ausduennen(n));
    for (let i = 0; i < n; i++) {
      const d = ding(klasse, a.x + zufall(-6, 6), a.y + zufall(-12, 12));
      const ex = b.x - a.x + zufall(-20, 20), ey = b.y - a.y + zufall(-20, 20);
      const mx = ex * 0.5 + zufall(-60, 60), my = ey * 0.5 + zufall(-70, 30);
      danachWeg(d, d.animate(
        [{ translate: "0 0", rotate: "0turn", opacity: 0 }, { opacity: 1, offset: 0.1 },
          { translate: `${mx}px ${my}px`, rotate: "1turn", offset: 0.5 },
          { translate: `${ex}px ${ey}px`, rotate: "2turn", opacity: 1, offset: 0.92 },
          { translate: `${ex}px ${ey}px`, rotate: "2turn", opacity: 0 }],
        { duration: dauer, delay: i * (dauer / n) * 0.6, fill: "backwards", easing: "ease-in-out" }));
    }
  }

  // Kette aus Teilen, die sich von a nach b schlaengelt (Eisdrache, Gliederschwert)
  function schlange(a, b, n, klasse, farbe, dauer, zurueck) {
    TON.effekt("schlange", (a.x + b.x) / 2, { kette: klasse.includes("kf-glied") });
    const lang = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / lang, ny = (b.x - a.x) / lang;
    const bilder = [];
    for (let s = 0; s <= 8; s++) {
      const t = s / 8, w = Math.sin(t * Math.PI * 2.5) * 24 * (1 - t);
      bilder.push({ translate: `${(b.x - a.x) * t + nx * w}px ${(b.y - a.y) * t + ny * w}px` });
    }
    if (zurueck) bilder.push(...bilder.slice(0, -1).reverse());
    const winkel = Math.atan2(b.y - a.y, b.x - a.x) + "rad";
    for (let i = 0; i < n; i++) {
      const d = ding(klasse, a.x, a.y);
      d.style.setProperty("--f", farbe);
      d.style.rotate = winkel;
      d.style.scale = 1.4 - i * (0.9 / n);
      danachWeg(d, d.animate(bilder, { duration: dauer, delay: i * 40, fill: "backwards", easing: "ease-in-out" }));
    }
  }

  function flammen(x, y, farbe, n, ms) {
    TON.effekt("flammen", x, { ms });
    for (let i = 0; i < n; i++) {
      const d = ding("kf-flamme", x + zufall(-24, 24), y + zufall(-6, 14));
      d.style.setProperty("--f", farbe);
      danachWeg(d, d.animate(
        [{ scale: "0.4 0.2", opacity: 0 }, { scale: "1 1", opacity: 1, offset: 0.15 }, { scale: "0.8 1.3", offset: 0.4 },
          { scale: "1.1 0.9", offset: 0.65 }, { scale: "0.6 1.4", opacity: 0, translate: "0 -18px" }],
        { duration: ms * zufall(0.7, 1), delay: i * 50, fill: "backwards" }));
    }
  }

  // Comic-Blut, Koerperteile und Asche fuer die Endgegner-Tode
  function blut(x, y, n, kraft) {
    const f0 = kraft || 1;
    n = ausduennen(n);
    for (let i = 0; i < n; i++) {
      const d = ding("kf-blut", x, y);
      const vx = zufall(-90, 90) * f0, hoch = zufall(30, 120) * f0, fall = zufall(20, 80);
      danachWeg(d, d.animate([{ translate: "0 0", opacity: 1 }, { translate: `${vx * 0.5}px ${-hoch}px`, offset: 0.4 }, { translate: `${vx}px ${fall}px`, opacity: 0 }],
        { duration: zufall(600, 1100), easing: "cubic-bezier(.3,.6,.6,1)" }));
    }
    const f = ding("kf-fleck", x, y + 6);
    f.style.scale = f0;
    danachWeg(f, f.animate([{ opacity: 0 }, { opacity: 0.9, offset: 0.06 }, { opacity: 0.9, offset: 0.85 }, { opacity: 0 }], { duration: 10000 }));
  }
  function stuecke(x, y, n) {
    n = Math.max(2, ausduennen(n));
    for (let i = 0; i < n; i++) {
      const d = ding("kf-stueck", x, y);
      const vx = zufall(-130, 130), hoch = zufall(60, 170), fall = zufall(40, 120);
      danachWeg(d, d.animate([{ translate: "0 0", rotate: "0turn" }, { translate: `${vx * 0.5}px ${-hoch}px`, offset: 0.4 },
        { translate: `${vx}px ${fall}px`, rotate: zufall(-3, 3) + "turn", opacity: 0 }], { duration: zufall(1000, 1500), easing: "cubic-bezier(.3,.6,.6,1)" }));
    }
  }
  function asche(x, y, n) {
    n = ausduennen(n);
    for (let i = 0; i < n; i++) {
      const d = ding("kf-asche", x + zufall(-10, 10), y + zufall(-26, 26));
      danachWeg(d, d.animate([{ translate: "0 0", opacity: 0.9 }, { translate: `${zufall(20, 70)}px ${zufall(-90, -30)}px`, rotate: "1turn", opacity: 0 }],
        { duration: zufall(900, 1600), delay: i * 30, fill: "backwards", easing: "ease-out" }));
    }
  }

  function schrift(klasse, text, x, y, dauer) {
    const d = el("div", klasse, text);
    vorn.append(d);
    const halb = d.offsetWidth / 2 + 6;
    d.style.left = klemme(x, halb, Math.max(halb, breite() - halb)) + "px";
    d.style.top = Math.max(y, 6) + "px";
    danachWeg(d, d.animate(
      [{ scale: 0.3, opacity: 0 }, { scale: 1.18, opacity: 1, offset: 0.1 }, { scale: 1, offset: 0.18 },
        { translate: "0 0", opacity: 1, offset: 0.8 }, { translate: "0 -16px", opacity: 0 }],
      { duration: dauer }));
    return d;
  }
  // Grosser Schriftzug quer uebers Fenster (Verwandlungen, Ultimates)
  function banner(text, farbe) {
    const d = el("div", "kf-banner", text);
    d.style.setProperty("--f", farbe);
    vorn.append(d);
    danachWeg(d, d.animate(
      [{ translate: "-60% 0", opacity: 0, scale: "1.4 1" }, { translate: "0 0", opacity: 1, scale: "1 1", offset: 0.15 },
        { translate: "4% 0", opacity: 1, offset: 0.8 }, { translate: "40% 0", opacity: 0 }],
      { duration: 1500, easing: "cubic-bezier(.2,.8,.2,1)" }));
  }

  function svgTeil(eltern, tag, klasse) {
    const t = document.createElementNS("http://www.w3.org/2000/svg", tag);
    if (klasse) t.setAttribute("class", klasse);
    eltern.append(t);
    return t;
  }

  // ---------- Ziele ----------

  function karten() {
    return [...document.querySelectorAll(".karte, .ruhig-zeile, .mm-knoten")].filter((e) => {
      if (e.classList.contains("geist") || e.classList.contains("mm-weg") || zerbrochen.has(e)) return false;
      const r = e.getBoundingClientRect();
      return r.width > 70 && r.height > 14 && r.top > 74 && r.top < innerHeight - 24 &&
        r.left > -4 && r.right < innerWidth + 4;
    });
  }

  function rechteck(e) {
    const r = e.isConnected ? e.getBoundingClientRect() : null;
    if (!r || !r.width) throw WEG;
    return r;
  }

  function kartenTreffer(e, stark, text) {
    if (!e.isConnected) return;
    const w = stark ? 2.6 : 1;
    // nur additive Bewegung: die Mind-Map setzt ihre Knoten selbst ueber translate
    const s = stark ? 26 : 6, rs = Math.random() < 0.5 ? -1 : 1;
    e.animate(
      [{ translate: "0 0", rotate: "0deg" }, { translate: `${rs * s}px ${-s * 0.6}px`, rotate: rs * w + "deg", offset: 0.12 },
        { translate: `${-rs * s * 0.6}px ${s * 0.3}px`, rotate: -rs * w * 0.6 + "deg", offset: 0.35 },
        { translate: `${rs * s * 0.25}px 0px`, rotate: rs * w * 0.3 + "deg", offset: 0.6 }, { translate: "0 0", rotate: "0deg" }],
      { duration: stark ? 620 : 320, easing: "ease-out", composite: "add" });
    const voll = last() > BUDGET * 0.6;
    if (!voll) e.animate([{ filter: "brightness(2) saturate(1.4)" }, { filter: "brightness(1)" }], { duration: stark ? 380 : 200 });
    const r = e.getBoundingClientRect();
    TON.effekt("karte", r.left + r.width / 2, { stark });
    if (voll && !stark && !text) return; // bei Ueberlast keine kleinen Schadenszahlen
    const zahl = text || "-" + Math.round(stark ? zufall(4000, 9999) : zufall(80, 900));
    schrift("kf-schaden" + (stark ? " gross" : ""), zahl, zufall(r.left + r.width * 0.3, r.left + r.width * 0.7), r.top + zufall(0, 14), 1100);
    if (stark && Math.random() < 0.35) riss(zufall(r.left + 30, r.right - 30), r.top + Math.min(r.height / 2, 50), 6000);
    if (stark && Math.random() < 0.4) brandmal(e, zufall(r.left + 20, r.right - 20), r.top + zufall(10, Math.min(r.height, 60)), Math.random() < 0.5 ? "kf-brand" : "");
    if (stark && Math.random() < 0.07) zerbrechen(e);
  }

  // Brandfleck/Krater, der an der Karte klebt und mit ihr scrollt
  function brandmal(e, x, y, art) {
    if (!vorn || !e.isConnected) return;
    const r = e.getBoundingClientRect();
    const d = el("div", "kf-fx kf-mal " + (art || ""));
    d.style.rotate = zufall(0, 360) + "deg";
    vorn.prepend(d);
    const m = { d, e, dx: x - r.left, dy: y - r.top, bis: performance.now() + 15000 };
    male.push(m);
    if (male.length > 24) { const alt = male.shift(); alt.d.remove(); }
    d.style.translate = `${x}px ${y}px`;
    d.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
  }
  function maleNachfuehren(t) {
    const jetzt = performance.now();
    const lagen = male.map((m) => (m.e.isConnected && jetzt < m.bis ? m.e.getBoundingClientRect() : null)); // erst lesen, dann schreiben
    for (let i = male.length - 1; i >= 0; i--) {
      const m = male[i], r = lagen[i];
      if (!r || !r.width) { male.splice(i, 1); danachWeg(m.d, m.d.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 600 })); continue; }
      m.d.style.translate = `${(r.left + m.dx).toFixed(1)}px ${(r.top + m.dy).toFixed(1)}px`;
    }
  }

  // Karte zerspringt in Scherben (Kopien), das Original ist kurz weg und baut sich wieder auf
  function zerbrechen(e, x, y, wenige) {
    if (!vorn || !e.isConnected || zerbrochen.has(e)) return;
    const r = e.getBoundingClientRect();
    if (!r.width || r.width > 1000 || r.height > 600) return;
    zerbrochen.add(e);
    TON.effekt("zerbrechen", r.left + r.width / 2);
    const W = r.width, H = r.height;
    const cx = klemme((x ?? r.left + W / 2) - r.left, 4, W - 4), cy = klemme((y ?? r.top + H / 2) - r.top, 4, H - 4);
    const rand = wenige
      ? [[0, 0], [W * 0.5, 0], [W, 0], [W, H], [W * 0.5, H], [0, H]]
      : [[0, 0], [W * 0.3, 0], [W * 0.65, 0], [W, 0], [W, H * 0.5], [W, H], [W * 0.62, H], [W * 0.28, H], [0, H], [0, H * 0.45]];
    for (let i = 0; i < rand.length; i++) {
      const a = rand[i], b = rand[(i + 1) % rand.length];
      const c = e.cloneNode(true);
      c.removeAttribute("id");
      for (const n of c.querySelectorAll("[id]")) n.removeAttribute("id");
      c.classList.add("kf-scherbe");
      c.style.left = r.left + "px"; c.style.top = r.top + "px"; c.style.width = W + "px"; c.style.height = H + "px";
      c.style.clipPath = `polygon(${cx}px ${cy}px, ${a[0]}px ${a[1]}px, ${b[0]}px ${b[1]}px)`;
      vorn.append(c);
      const mx = (a[0] + b[0]) / 2 - cx, my = (a[1] + b[1]) / 2 - cy, l = Math.hypot(mx, my) || 1;
      const vx = (mx / l) * zufall(60, 200), vy = (my / l) * zufall(30, 110) - zufall(40, 110);
      danachWeg(c, c.animate([{ translate: "0 0", rotate: "0deg" }, { translate: `${vx}px ${vy}px`, rotate: zufall(-30, 30) + "deg", offset: 0.3 },
        { translate: `${vx * 1.5}px ${vy + innerHeight}px`, rotate: zufall(-200, 200) + "deg", opacity: 0.8 }],
        { duration: zufall(1500, 2200), easing: "cubic-bezier(.25,.5,.6,1)" }));
    }
    funken(r.left + cx, r.top + cy, "#fff", 10, 80);
    const a = e.animate([{ opacity: 0 }, { opacity: 0, offset: 0.72 }, { opacity: 1, filter: "brightness(2) blur(3px)", offset: 0.86 }, { opacity: 1, filter: "none" }], { duration: 4500 });
    const fertig = () => zerbrochen.delete(e);
    a.finished.then(fertig, fertig);
  }

  // Ein Ziel hat immer: punkt() Einschlagstelle, rect() Flaeche fuer Mehrfachtreffer,
  // kante() Linie, auf der Doppelgaenger stehen, treffer(stark, text) -> true bei K.O., heben(h, ms).
  function kartenZiel(e, k) {
    return {
      el: e,
      rect: () => rechteck(e),
      punkt() { // auf der Karte, auf der Seite gegenueber der Figur
        const r = rechteck(e), links = k.pos.x - r.left < r.width / 2;
        return { x: r.left + r.width * (links ? zufall(0.55, 0.85) : zufall(0.15, 0.45)), y: r.top + Math.min(r.height * 0.55, 70) };
      },
      kante() { const r = rechteck(e); return { l: r.left, r: r.right, y: r.top + 1 }; },
      treffer(stark, text) { kartenTreffer(e, stark, text); return false; },
      zerbrich(pt) { zerbrechen(e, pt && pt.x, pt && pt.y); },
      heben(h, ms) { e.animate([{ translate: "0 0" }, { translate: `0px ${-h}px`, offset: 0.7 }, { translate: "0 0" }], { duration: ms, composite: "add", easing: "ease-in" }); },
    };
  }
  function figurZiel(g, k) {
    return {
      figur: g,
      rect: () => ({ left: g.pos.x - 16 * g.skala, right: g.pos.x + 16 * g.skala, top: g.pos.y - 58 * g.skala, width: 32 * g.skala, height: 56 * g.skala }),
      punkt: () => ({ x: g.pos.x, y: g.pos.y - 34 * g.skala - g.hoch }),
      kante: () => ({ l: g.pos.x - 75, r: g.pos.x + 75, y: g.pos.y }),
      treffer: (stark, text) => g.getroffen(stark, k, text),
      zerbrich: () => {},
      heben: (h, ms) => g.heben(h, ms),
    };
  }
  function irgendwoIn(r) {
    const rand = Math.min(16, r.width / 3);
    return { x: zufall(r.left + rand, r.right - rand), y: r.top + zufall(6, Math.min(r.height, 70)) };
  }

  function gemerkt() {
    const v = lies(SPEICHER_LV, {});
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  }
  function merkeLevel() {
    if (!OPT.speichern) return;
    const v = gemerkt();
    for (const k of alle) v[k.typ.id] = { lv: k.lv, xp: Math.round(k.xp) };
    schreib(SPEICHER_LV, v);
  }

  // ---------- Eine Figur ----------

  function figurSvg(typ) {
    const w = WAFFEN[typ.waffe] || { hand: "", ruecken: "" };
    const griff = (inhalt) => '<g class="kf-griff" transform="translate(0 17) rotate(-75)">' + inhalt + "</g>";
    return '<svg viewBox="-24 -62 48 64" width="48" height="64" aria-hidden="true"><g class="kf-koerper">' +
      (typ.formteil === "susanoo" || typ.formteil === "fluegel" ? FORMTEILE[typ.formteil] : "") +
      '<g class="kf-mantel">' + (MAENTEL[typ.mantel] || "") +
      (typ.formteil === "fuchsmantel" || typ.formteil === "tensa" ? FORMTEILE[typ.formteil] : "") + "</g>" +
      '<g class="kf-ruecken">' + w.ruecken + "</g>" +
      '<g class="kf-bh"><line x1="0" y1="0" x2="0" y2="20"/></g>' +
      '<g class="kf-ah"><line x1="0" y1="0" x2="0" y2="17"/>' + griff(w.hand2 || "") + "</g>" +
      '<line x1="0" y1="-41" x2="0" y2="-20"/>' +
      (KLEIDUNG[typ.torso] || "") +
      '<circle class="kf-kopfkreis" cx="0" cy="-48" r="7"/>' +
      (typ.auge ? '<circle class="kf-auge" cx="3.6" cy="-49" r="1.5"/>' : "") +
      (typ.maske ? MASKE : "") +
      '<path class="kf-haar" d="' + HAARE[typ.haar] + '"/>' +
      (typ.band ? '<path class="kf-band" d="M-7 -51H7"/><rect class="kf-platte" x="1.5" y="-53.5" width="5" height="4" rx="1"/>' : "") +
      '<g class="kf-baender">' + (typ.band ? '<path class="kf-band" d="M-7 -51l-9 -3M-7 -51l-8 4"/>' : "") + "</g>" +
      '<g class="kf-schalende">' + (typ.schal ? '<path class="kf-schal" d="M-4 -42Q-12 -43 -20 -38"/>' : "") + "</g>" +
      (typ.schal ? '<path class="kf-schal" d="M-4 -42H4"/>' : "") +
      '<g class="kf-bv"><line x1="0" y1="0" x2="0" y2="20"/></g>' +
      '<g class="kf-av"><line x1="0" y1="0" x2="0" y2="17"/>' + griff(w.hand) + "</g>" +
      "</g></svg>";
  }

  function erschaffe(typ, nr) {
    const pos = { x: -30, y: 0 };
    const p = { ...STEHEN, sichtbar: 1 }; // Ziel-Pose
    const q = { ...STEHEN };              // gezeichnete Pose, gleitet p nach
    const haengend = new Set();           // Effekte, die bei Abbruch weg muessen
    let anHand = null;                    // Effekt, der der vorderen Hand folgt
    let letzteKarte = null, beutel = [], formBeutel = [], schlag = null, erste = true;

    const figur = el("div", "kf-figur kf-" + typ.id);
    figur.style.setProperty("--band", typ.farbe);
    for (const [n, v] of Object.entries(typ.vars || {})) figur.style.setProperty("--" + n, v);
    figur.innerHTML = '<div class="kf-kopf"><span class="kf-lv"></span><div class="kf-hp"><span></span></div></div>' + figurSvg(typ);
    const teile = {};
    for (const n of ["koerper", "av", "ah", "bv", "bh", "hp", "lv", "baender", "schalende", "mantel"]) teile[n] = figur.querySelector(".kf-" + n);
    const bildchen = figur.querySelector("svg");

    const lvStart = Array.isArray(OPT.startLevel) ? Math.round(zufall(OPT.startLevel[0], OPT.startLevel[1])) : OPT.startLevel;
    const alt0 = lvStart ? { lv: lvStart } : (OPT.speichern && gemerkt()[typ.id]) || {};
    // anker: { el, dx } = Figur steht auf der Oberkante dieses Elements
    const k = {
      typ, nr, pos, p, dir: 1, anker: null, lauf: 0, ko: false, rache: null, figur, form: 0, formSkala: 1, formAura: null,
      lv: Math.max(1, alt0.lv | 0), xp: Math.max(0, +alt0.xp || 0), hp: 0,
      tiefe: 1, skala: 1, hoch: 0, sperre: 0,
    };
    const basisSkala = () => (k.tiefe ? 1 : HINTEN) * k.formSkala;
    const gross = () => k.form > 0;

    const tw = (ms, fn, kurve) => tween(ms, fn, kurve, k);
    const warte = (ms) => tw(ms, () => {});
    function haltung(ziel, ms) {
      const von = { ...p };
      return tw(ms, (t) => { for (const n in ziel) p[n] = von[n] + (ziel[n] - von[n]) * t; }, raus);
    }
    const kopfY = () => pos.y - k.hoch - 98 * k.skala;
    const ruf = (text, art) => schrift("kf-ruf" + (art ? " " + art : ""), text, pos.x, kopfY(), art === "leise" ? 1700 : 1400);
    // Anklicken = der Mensch schlaegt zu
    figur.addEventListener("click", (e) => {
      if (k.ko) return;
      SPIELER.pos.x = e.clientX; SPIELER.pos.y = e.clientY;
      knall(e.clientX, e.clientY, "#ffd23f", 70);
      if (!k.getroffen(true, SPIELER, "")) ruf(einer(["Nani?!", "Wer war das?!", "Autsch!", "Feigling!", "Zeig dich!"]), "leise");
    });

    function hand() {
      const a = (q.av * Math.PI) / 180, s = k.skala;
      return { x: pos.x + k.dir * Math.sin(a) * ARM * s, y: pos.y - k.hoch + (q.hock - SCHULTER + Math.cos(a) * ARM) * s };
    }
    const brust = () => ({ x: pos.x + k.dir * 6 * k.skala, y: pos.y - k.hoch - 36 * k.skala });
    k.hand = hand;
    const hat = (n) => (typ.passiv || []).includes(n);

    function setzeTiefe(t) {
      if (mindmapAn()) t = 1; // die Mind-Map hat eine eigene Flaeche, dahinter waere man unsichtbar
      k.tiefe = t;
      (t ? vorn : hinten).append(figur);
      figur.classList.toggle("kf-tief", !t);
    }

    // Jedes Bild: Anker nachfuehren (Karten rutschen, Seite scrollt), Pose weich nachziehen, zeichnen.
    const alt = {};
    let letzt = 0, altX = 0, tempo = 0, staubWeg = 0, dampfZeit = 0, regenZeit = 0;
    const setze = (name, wert, schreibe) => { if (alt[name] !== wert) { alt[name] = wert; schreibe(wert); } };
    k.bild = function (t) {
      const dt = letzt ? Math.min(t - letzt, 60) : 16;
      letzt = t;
      if (k.anker) {
        const r = k.anker.el.isConnected ? k.anker.el.getBoundingClientRect() : null;
        if (!r || !r.width) k.anker = null;
        else { pos.x = r.left + klemme(k.anker.dx, 8, r.width - 8); pos.y = r.top + 1; }
      }
      const a = 1 - Math.exp(-dt / 38);
      for (const n of POSE) q[n] += (p[n] - q[n]) * a;
      const v = Math.abs(pos.x - altX) / Math.max(dt, 1);
      altX = pos.x;
      tempo += (v - tempo) * 0.2;
      if (tempo > 0.08 && q.hock > -2 && k.hoch < 1) {
        staubWeg += v * dt;
        if (staubWeg > 34) { staubWeg = 0; staub(pos.x, pos.y, k.dir); }
      }
      if (k.formSkala > 1.2 && p.sichtbar && (dampfZeit += dt) > 260) { dampfZeit = 0; dampf(pos.x, pos.y - k.hoch - 60 * k.skala); }
      // Passiv "regen": heilt langsam (Titanen doppelt so schnell)
      if (hat("regen") && !k.ko && k.hp > 0 && k.hp < maxLeben()) {
        k.hp = Math.min(maxLeben(), k.hp + maxLeben() * 0.012 * (dt / 1000) * (k.formSkala > 1.2 ? 2 : 1));
        if ((regenZeit += dt) > 1600) {
          regenZeit = 0; zeigeLeben();
          if (p.sichtbar) schrift("kf-schaden heil", "+", pos.x + zufall(-8, 8), pos.y - k.hoch - 70 * k.skala, 700);
        }
      }
      const atem = Math.sin(t / 520 + nr * 1.7);
      const flattern = Math.sin(t / (tempo > 0.08 ? 55 : 160) + nr) * (4 + Math.min(tempo, 0.6) * 22);
      const wehen = Math.min(tempo, 0.5) * 90 + Math.sin(t / 210 + nr) * (2 + Math.min(tempo, 0.5) * 8);

      setze("ort", `${(pos.x - 24).toFixed(1)}px ${(pos.y - 62 + q.hock * k.skala - k.hoch).toFixed(1)}px`, (w) => { figur.style.translate = w; });
      setze("skala", k.skala.toFixed(3), (w) => { figur.style.scale = w; });
      setze("dir", k.dir, (w) => { bildchen.style.scale = w + " 1"; });
      setze("sicht", p.sichtbar, (w) => { figur.style.opacity = w; });
      teile.koerper.setAttribute("transform", `translate(0 ${(atem * 0.6).toFixed(2)}) rotate(${q.neig.toFixed(1)})`);
      teile.av.setAttribute("transform", `translate(0 ${-SCHULTER}) rotate(${(-q.av - atem * 2).toFixed(1)})`);
      teile.ah.setAttribute("transform", `translate(0 ${-SCHULTER}) rotate(${(-q.ah + atem * 2).toFixed(1)})`);
      teile.bv.setAttribute("transform", `translate(0 ${-HUEFTE}) rotate(${(-q.bv).toFixed(1)})`);
      teile.bh.setAttribute("transform", `translate(0 ${-HUEFTE}) rotate(${(-q.bh).toFixed(1)})`);
      teile.baender.setAttribute("transform", `rotate(${flattern.toFixed(1)} -7 -51)`);
      teile.schalende.setAttribute("transform", `rotate(${(flattern * 0.8).toFixed(1)} -4 -42)`);
      teile.mantel.setAttribute("transform", `rotate(${Math.min(wehen, 50).toFixed(1)} 0 -41)`);
      if (anHand) { const h = hand(); anHand.style.left = h.x + "px"; anHand.style.top = h.y + "px"; }
    };

    // ----- Level -----

    const maxLeben = () => 100 + (k.lv - 1) * 15;
    const naechstes = () => 40 + k.lv * 30;
    k.kraft = () => (1 + (k.lv - 1) * 0.12) * (k.form > 0 ? 1.6 : 1);

    function zeigeLeben() {
      teile.hp.firstChild.style.width = klemme((k.hp / maxLeben()) * 100, 0, 100) + "%";
      teile.hp.classList.toggle("zeigen", k.hp < maxLeben());
      teile.lv.textContent = "Lv " + k.lv;
    }

    function erfahrung(n) {
      k.xp += n;
      while (k.xp >= naechstes()) {
        k.xp -= naechstes();
        k.lv++;
        k.hp = maxLeben();
        zeigeLeben();
        schrift("kf-ruf gold", "LEVEL UP!  Lv " + k.lv, pos.x, kopfY() - 18, 1700);
        TON.effekt("stufe", pos.x);
        knall(pos.x, pos.y - 30, "#ffd23f", 96);
        aura("#ffd23f", 900, true);
        // Systemfenster wie in einem Level-Spiel
        const f = el("div", "kf-system", "[SYSTEM]  Level " + k.lv + " erreicht.");
        vorn.append(f);
        f.style.left = klemme(pos.x, 110, breite() - 110) + "px"; f.style.top = Math.max(kopfY() - 60, 8) + "px";
        danachWeg(f, f.animate([{ opacity: 0, scale: "1 0" }, { opacity: 1, scale: "1 1", offset: 0.1 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], { duration: 2000 }));
        merkeLevel();
      }
    }

    // Treffer austeilen und Erfahrung dafuer bekommen
    function triff(z, stark, text) {
      const ko = z.treffer(stark, text);
      erfahrung(z.figur ? (stark ? 10 : 4) + (ko ? 30 : 0) : (stark ? 5 : 2));
      if (ko) merkeLevel();
    }

    // Einschlagstelle holen und dorthin schauen
    function einschlag(z) {
      const pt = z.punkt();
      k.dir = pt.x >= pos.x ? 1 : -1;
      return pt;
    }

    const zieh = (an) => figur.classList.toggle("kf-gezogen", !!an && !!typ.waffe); // Schwert in der Hand

    // ----- eigene Effekte -----

    function zeichnung() {
      const s = svgTeil(vorn, "svg", "kf-fx kf-zeichnung");
      haengend.add(s);
      return s;
    }
    function loese(d) { if (!d) return; haengend.delete(d); d.remove(); if (anHand === d) anHand = null; }

    function kugel(farbe, wirbel, klasse) {
      const h = hand();
      const d = ding((klasse || "kf-kugel") + (wirbel ? " kf-wirbel" : ""), h.x, h.y);
      d.style.setProperty("--f", farbe);
      if (wirbel) d.animate([{ rotate: "0turn" }, { rotate: "1turn" }], { duration: 260, iterations: Infinity });
      haengend.add(d); anHand = d;
      return d;
    }

    // Leuchtender Schein um die Figur (Aufladen); einmalig, bis loese() oder dauerhaft (Verwandlung)
    function aura(farbe, ms, einmal, dauerhaft) {
      const d = el("div", "kf-aura");
      d.style.setProperty("--f", farbe);
      figur.prepend(d);
      const anim = d.animate(
        [{ scale: "0.7 0.8", opacity: 0 }, { scale: "1 1", opacity: 0.85, offset: 0.35 }, { scale: "1.25 1.12", opacity: 0 }],
        { duration: einmal ? ms : 520, iterations: einmal ? 1 : Infinity, easing: "ease-out" });
      if (einmal) danachWeg(d, anim); else if (!dauerhaft) haengend.add(d);
      return d;
    }
    // Teilchen, die zur Figur hin gesogen werden (Aufladen)
    function sog(farbe, n, ziel) {
      const z = ziel || hand();
      TON.effekt("sog", z.x);
      for (let i = 0; i < n; i++) {
        const w = zufall(0, Math.PI * 2), r = zufall(60, 130);
        const d = ding("kf-funke", z.x + Math.cos(w) * r, z.y + Math.sin(w) * r);
        d.style.setProperty("--f", farbe);
        danachWeg(d, d.animate([{ translate: "0 0", opacity: 0 }, { opacity: 1, offset: 0.3 }, { translate: `${-Math.cos(w) * r}px ${-Math.sin(w) * r}px`, opacity: 0.2 }],
          { duration: zufall(400, 700), delay: i * 35, fill: "backwards", easing: "ease-in" }));
      }
    }

    // Halb durchsichtige Kopien, die stehen bleiben und verblassen
    function nachbild(n) {
      for (let i = 0; i < n; i++) {
        const c = figur.cloneNode(true);
        c.classList.add("kf-klon");
        figur.parentNode.append(c);
        danachWeg(c, c.animate([{ opacity: 0.55 }, { opacity: 0, transform: `translateX(${-k.dir * 10 * (i + 1)}px)` }], { duration: 260 + i * 80 }));
      }
    }

    // Zackenlinie von a nach b, wird jedes dritte Bild neu gewuerfelt
    async function blitz(holA, holB, ms, klasse) {
      TON.effekt("blitz", pos.x, { ms });
      const s = zeichnung();
      if (klasse) s.classList.add(klasse);
      const linien = [svgTeil(s, "polyline"), svgTeil(s, "polyline")];
      let n = 0;
      try {
        await tw(ms, () => {
          if (n++ % 3) return;
          const a = holA(), b = holB();
          const lang = Math.hypot(b.x - a.x, b.y - a.y), zack = klemme(lang * 0.09, 5, 16);
          const nx = -(b.y - a.y) / (lang || 1), ny = (b.x - a.x) / (lang || 1);
          for (const l of linien) {
            const pkt = [], stuecke = Math.max(3, Math.round(lang / 22));
            for (let i = 0; i <= stuecke; i++) {
              const t = i / stuecke, v = i && i < stuecke ? zufall(-zack, zack) : 0;
              pkt.push((a.x + (b.x - a.x) * t + nx * v).toFixed(1) + "," + (a.y + (b.y - a.y) * t + ny * v).toFixed(1));
            }
            l.setAttribute("points", pkt.join(" "));
          }
        });
      } finally { loese(s); }
    }

    // Eine schlichte Strichfigur (Schattensoldat, Ritter) an Fusspunkt x,y
    function helfer(klasse, x, y, richtung, extra) {
      const d = el("div", "kf-figur kf-helfer " + klasse);
      d.innerHTML = '<svg viewBox="-24 -62 48 64" width="48" height="64"><g>' + (extra || "") +
        '<line x1="0" y1="-41" x2="0" y2="-20"/><circle class="kf-kopfkreis" cx="0" cy="-48" r="7"/><circle class="kf-auge" cx="3.6" cy="-49" r="1.5"/>' +
        '<line x1="0" y1="-20" x2="6" y2="0"/><line x1="0" y1="-20" x2="-6" y2="0"/><line x1="0" y1="-37" x2="13" y2="-29"/><line x1="0" y1="-37" x2="-9" y2="-24"/></g></svg>';
      d.style.translate = `${x - 24}px ${y - 62}px`;
      d.querySelector("svg").style.scale = richtung + " 1";
      vorn.append(d); haengend.add(d);
      return d;
    }

    function aufraeumen() {
      for (const d of haengend) d.remove();
      haengend.clear();
      if (k.klang) { k.klang.aus(150); k.klang = null; } // abgebrochene Attacke verstummt
      anHand = null;
      teile.av.style.visibility = "";
      figur.classList.remove("kf-gezogen", "kf-ohne-klinge", "kf-maske-auf", "kf-auge-glueht", "kf-rot");
      k.hoch = 0;
      k.skala = basisSkala();
    }

    // Bewegung auf der Kante/Boden, egal ob mit Anker
    function verschiebe(dx) {
      if (k.anker) k.anker.dx = klemme(k.anker.dx + dx, 8, rechteck(k.anker.el).width - 8);
      else pos.x = klemme(pos.x + dx, 15, breite() - 15);
    }

    // ----- Verwandlung -----

    async function verwandeln(z) {
      const f = typ.form;
      k.klang = TON.effekt("verwandeln", pos.x);
      zieh(true);
      einschlag(z);
      ruf(f.vor, "leise");
      const hell = dunkel("#05040a", 0.35);
      const au = aura(f.farbe);
      await haltung({ ...BREIT, av: 120, ah: 120, neig: 0, hock: 8 }, 260);
      sog(f.farbe, 16, brust());
      await warte(800);
      if (f.blitz) {
        blitz(() => ({ x: pos.x + zufall(-30, 30), y: -20 }), () => ({ x: pos.x, y: pos.y - 30 }), 260, "kf-goldblitz").catch(() => {});
        await warte(120);
        blende("#fff", 260, 0.7);
      }
      loese(au);
      hell();
      banner(f.ruf, f.farbe);
      ruf(f.ruf, f.leise ? "leise" : "gold");
      TON.effekt("verwandelt", pos.x, { blitz: !!f.blitz, titan: !!f.titan });
      k.form = typ.formImmer ? 3 : 4;
      figur.classList.add("kf-form");
      if (f.haar) figur.style.setProperty("--haar", f.haar);
      if (k.formAura) k.formAura.remove();
      k.formAura = aura(f.farbe, 0, false, true);
      for (let i = 0; i < 3; i++) { knall(pos.x, pos.y - 30 * k.skala, f.farbe, 110 + i * 45); await warte(130); }
      if (f.titan) {
        figur.classList.add("kf-titan");
        const gr = f.titan === true ? 2.3 : f.titan;
        await tw(520, (t) => { k.formSkala = 1 + (gr - 1) * weich(t); k.skala = basisSkala(); });
        beben(14, 500);
      }
      await haltung({ ...STEHEN, hock: 2 }, 200);
      await warte(300);
    }

    function endeForm() {
      k.form = 0;
      figur.classList.remove("kf-form", "kf-titan");
      if (typ.vars && typ.vars.haar) figur.style.setProperty("--haar", typ.vars.haar);
      if (k.formAura) { k.formAura.remove(); k.formAura = null; }
      if (k.formSkala !== 1) { rauch(pos.x, pos.y - 40, 120); k.formSkala = 1; k.skala = basisSkala(); }
    }

    // ----- Bewegung -----

    async function bewegeZu(holPunkt) {
      k.anker = null;
      const start = { ...pos };
      let z = holPunkt();
      const dx = z.x - start.x, dy = z.y - start.y, weit = Math.hypot(dx, dy);
      if (Math.abs(dx) > 2) k.dir = dx > 0 ? 1 : -1;
      const lage = (t, hoch) => {
        z = holPunkt();
        pos.x = start.x + (z.x - start.x) * t;
        pos.y = start.y + (z.y - start.y) * t - hoch;
      };
      if (Math.abs(dy) < 8) {
        // laufen: sanft anlaufen und abbremsen, Beine im Takt der Strecke
        const ms = Math.max(200, weit / (0.17 * Math.sqrt(k.formSkala)));
        let weg = 0, altT = 0;
        await tw(ms, (t) => {
          const e = weich(t);
          lage(e, 0);
          weg += Math.abs(e - altT) * weit / k.formSkala; altT = e;
          const s = Math.sin(weg / 9), amp = Math.min(1, t * 5, (1 - t) * 5);
          p.bv = s * 32 * amp; p.bh = -s * 32 * amp; p.av = 8 - s * 28 * amp; p.ah = s * 28 * amp - 8;
          p.neig = 7 * amp; p.hock = Math.abs(Math.cos(weg / 9)) * -2 * amp;
        });
      } else if (weit > 360 && Math.random() < 0.45 && k.formSkala === 1) {
        // Shunpo / Teleport: verschwinden, Nachbilder, auftauchen
        nachbild(3);
        p.sichtbar = 0;
        try { await warte(170); } finally { p.sichtbar = 1; }
        lage(1, 0);
        funken(pos.x, pos.y - 30, typ.farbe, 6, 34);
      } else {
        // Sprung im Bogen: ausholen, fliegen, landen mit Federn
        await haltung({ ...BREIT, hock: 8, av: -30, ah: -40, neig: 12 }, 140);
        const hoch = 36 + weit * 0.18;
        const ms = klemme(weit * 1.5, 380, 780);
        const salto = weit > 160 && Math.random() < 0.5;
        await tw(ms, (t) => {
          lage(t, Math.sin(Math.PI * t) * hoch);
          p.bv = 55; p.bh = -15; p.av = 150; p.ah = -60; p.hock = -2;
          p.neig = salto ? 14 + 360 * weich(t) : 14 - 20 * t;
        });
        if (salto) { p.neig = q.neig = 0; }
        staub(pos.x, pos.y, 1); staub(pos.x, pos.y, -1);
        if (k.formSkala > 1.2) { beben(8); rauch(pos.x, pos.y - 6, 70); }
        p.hock = 9; p.bv = 40; p.bh = -40; p.av = -40; p.ah = 40; // Landung federn
        await warte(90);
      }
      await haltung(STEHEN, 160);
    }

    async function schlendern() {
      const x = zufall(30, Math.max(40, breite() - 30));
      await bewegeZu(() => ({ x, y: boden() }));
      await warte(zufall(600, 1400));
    }

    // Ebene wechseln: hoher Sprung mit Salto, dabei groesser/kleiner werden
    async function wechsle(nach) {
      if (nach === k.tiefe) return;
      if (nach === 0 && mindmapAn()) return;
      await haltung({ ...BREIT, hock: 9, av: -35, ah: -35, neig: 8 }, 130);
      const von = k.skala, zu = (nach ? 1 : HINTEN) * k.formSkala;
      let gewechselt = false;
      await tw(560, (t) => {
        k.hoch = Math.sin(Math.PI * t) * 70;
        k.skala = von + (zu - von) * weich(t);
        if (t > 0.5 && !gewechselt) { gewechselt = true; setzeTiefe(nach); }
        p.bv = 60; p.bh = -10; p.av = 160; p.ah = 150; p.neig = 360 * weich(t); p.hock = -2;
      });
      p.neig = q.neig = 0;
      k.hoch = 0; k.skala = zu;
      p.hock = 8; await warte(80);
      staub(pos.x, pos.y, 1); staub(pos.x, pos.y, -1);
      await haltung(STEHEN, 150);
    }

    // Neben den Gegner stellen (gleiche Karte bzw. gleicher Boden), dann Kampfhaltung
    async function stelleZu(g) {
      const seite = Math.random() < 0.5 ? -1 : 1, abstand = zufall(70, 120) * Math.max(k.formSkala, g.formSkala) ** 0.7;
      const e = g.anker && g.anker.el;
      if (e) {
        const b = rechteck(e).width;
        let dx = g.anker.dx + seite * abstand;
        if (dx < 10 || dx > b - 10) dx = g.anker.dx - seite * abstand;
        dx = klemme(dx, 10, b - 10);
        await bewegeZu(() => { const r = rechteck(e); return { x: r.left + klemme(dx, 8, r.width - 8), y: r.top + 1 }; });
        k.anker = { el: e, dx };
      } else {
        const x = klemme(g.pos.x + seite * abstand, 20, breite() - 20);
        await bewegeZu(() => ({ x, y: boden() }));
      }
      k.dir = g.pos.x >= pos.x ? 1 : -1;
      zieh(true);
      await haltung(KAMPF, 200);
      await warte(zufall(150, 400));
    }

    // Sprint an der Kante entlang bis kurz vor die Stelle pt, mit Tempolinien
    async function sprintZu(pt, armwinkel) {
      const start = k.anker ? k.anker.dx : pos.x, weg = pt.x - k.dir * 16 * k.skala - pos.x;
      for (let i = 0; i < 3; i++) {
        const l = ding("kf-tempo", pos.x - k.dir * 10, pos.y - 20 - i * 12);
        danachWeg(l, l.animate([{ translate: "0 0", opacity: 0.8 }, { translate: `${-k.dir * 50}px 0px`, opacity: 0 }], { duration: 300, delay: i * 40 }));
      }
      await tw(240, (t) => {
        const v = start + weg * t;
        if (k.anker) k.anker.dx = v; else pos.x = v;
        p.neig = 26; p.bv = 55; p.bh = -45; p.hock = 0; p.av = armwinkel;
      }, rein);
      if (k.anker) k.anker.dx = klemme(k.anker.dx, 8, rechteck(k.anker.el).width - 8);
    }

    // Sofort hinter/neben das Ziel versetzen (Teleport), auf dieselbe Kante
    function versetzeZu(z, seite) {
      const pt = z.punkt();
      if (z.figur) {
        const g = z.figur;
        if (g.anker) {
          const b = rechteck(g.anker.el).width;
          k.anker = { el: g.anker.el, dx: klemme(g.anker.dx + seite * 34, 8, b - 8) };
        } else { k.anker = null; pos.x = klemme(g.pos.x + seite * 34, 15, breite() - 15); pos.y = g.pos.y; }
      } else {
        const r = rechteck(z.el);
        k.anker = { el: z.el, dx: klemme(pt.x - r.left + seite * 26, 8, r.width - 8) };
      }
      k.bild(performance.now());
      k.dir = pt.x >= pos.x ? 1 : -1;
    }

    // ----- getroffen werden -----

    k.getroffen = function (stark, von, text) {
      if (k.ko) return false;
      const richtung = von.pos.x <= pos.x ? 1 : -1;
      const jetzt = performance.now();
      if (jetzt > k.sperre && k.formSkala === 1 && !(k.gefesselt > jetzt)) { // gefesselt: kein Ausweichen
        const w = Math.random();
        if (w < 0.13) { // ausweichen
          k.sperre = jetzt + 1800;
          TON.effekt("ausweichen", pos.x);
          schrift("kf-ruf leise", "Shunpo!", pos.x, kopfY(), 900);
          schlag = { art: "weich", richtung };
          k.lauf++;
          return false;
        }
        const schild = hat("schild");
        if (w < (schild ? 0.5 : 0.27)) { // abblocken (Sandschild: viel oefter)
          k.sperre = jetzt + (schild ? 1200 : 1800);
          zieh(true);
          p.av = 120; p.neig = -8;
          funken(pos.x - richtung * 10, pos.y - 36, schild ? "#d9b13b" : "#fff", 9, 32);
          funken(pos.x - richtung * 10, pos.y - 36, "#ffd23f", 5, 24);
          TON.effekt(schild ? "sandschild" : "block", pos.x);
          schrift("kf-schaden", schild ? "SANDSCHILD" : "BLOCK", pos.x, pos.y - 84, 800);
          schlag = { art: "block", richtung, von };
          k.lauf++;
          return false;
        }
      }
      const schaden = Math.round((stark ? zufall(18, 30) : zufall(5, 10)) * von.kraft() / (k.formSkala > 1.2 ? 1.6 : 1));
      k.hp -= schaden;
      TON.effekt("treffer", pos.x, { stark });
      zeigeLeben();
      schrift("kf-schaden" + (stark ? " gross" : ""), text || "-" + schaden, pos.x + zufall(-10, 10), pos.y - 84 * k.skala, 1000);
      figur.animate([{ opacity: 0.25, filter: "brightness(3)" }, { opacity: 1, filter: "brightness(1)" }], { duration: 240 });
      schlag = { art: stark ? "stark" : "leicht", richtung };
      k.rache = alle.includes(von) ? von : null;
      k.lauf++; // bricht die laufende eigene Aktion ab
      return k.hp <= 0;
    };

    // Von aussen hochheben (Herrscher-Autoritaet); laeuft neben der eigenen Aktion
    k.heben = function (h, ms) {
      tween(ms, (t) => { k.hoch = t < 0.7 ? Math.sin((t / 0.7) * Math.PI / 2) * h : h * (1 - rein((t - 0.7) / 0.3)); })
        .catch(() => {}).then(() => { k.hoch = 0; });
    };

    async function rueckstoss(s) {
      k.dir = -s.richtung; // schaut zum Angreifer
      if (k.hp <= 0) return sterben();
      if (s.art === "weich") {
        nachbild(2);
        p.sichtbar = 0;
        await warte(140);
        verschiebe(s.richtung * zufall(70, 110));
        p.sichtbar = 1;
        funken(pos.x, pos.y - 30, typ.farbe, 5, 26);
        await haltung(KAMPF, 140);
        await warte(120);
        return;
      }
      const stark = s.art === "stark";
      const weit = (stark ? zufall(50, 90) : s.art === "block" ? 14 : 10) / k.formSkala, start = k.anker ? k.anker.dx : pos.x;
      const hoehe = pos.y, fall = k.anker ? 0 : Math.max(0, boden() - pos.y); // in der Luft getroffen: stuerzt ab
      await tw((stark ? 380 : 170) + fall * 0.8, (t) => {
        const v = start + s.richtung * weit * t;
        if (k.anker) k.anker.dx = v; else { pos.x = klemme(v, 10, breite() - 10); pos.y = hoehe + (boden() - hoehe) * t * t; }
        if (s.art === "block") { p.av = 120; p.neig = -10; p.bv = 35; p.bh = -35; return; }
        p.hock = -Math.sin(Math.PI * t) * (stark ? 20 : 4);
        p.neig = -25 * (1 - t); p.av = 140; p.ah = 120; p.bv = 30; p.bh = -30;
      }, raus);
      if (k.anker) k.anker.dx = klemme(k.anker.dx, 8, rechteck(k.anker.el).width - 8);
      if (stark) { staub(pos.x, pos.y, s.richtung); p.hock = 7; }
      // Passiv "konter": nach einem Block sofort zurueckschlagen
      if (s.art === "block" && hat("konter") && s.von && s.von.getroffen && !s.von.ko && !s.von.spieler) {
        ruf("Zu langsam.", "leise");
        await haltung({ av: 15, neig: 22 }, 70);
        const w = { x: s.von.pos.x, y: s.von.pos.y - 34 * (s.von.skala || 1) };
        bogen(pos.x + k.dir * 10, pos.y - 34 * k.skala, typ.farbe, k.dir, 60);
        schnitt(w.x, w.y, -30 * k.dir, 90, typ.farbe);
        s.von.getroffen(false, k, "KONTER");
      }
      await haltung(s.art === "block" ? KAMPF : STEHEN, 160);
      await warte(160);
    }

    // Gefesselt/betaeubt: steht still (eis, licht, schatten, siegel), zittert (angst), feuert mit (duell)
    // oder wird gezogen (zug). Treffer brechen nur das Warten ab, die Fessel bleibt bis zum Ablauf.
    k.fesseln = function (ms, art, von) {
      if (k.ko || k.tot) return;
      k.gefesselt = performance.now() + ms;
      k.fesselArt = art; k.fesselVon = von;
      TON.effekt("fessel-" + art, pos.x); // "duell" und "zug" klingen schon ueber die Attacke
      if (art === "angst") schrift("kf-ruf leise", "!!", pos.x, kopfY(), 800);
      k.lauf++;
    };
    k.loesen = function () { k.gefesselt = 0; };
    async function gebunden() {
      const art = k.fesselArt, rest = k.gefesselt - performance.now();
      const teile = [];
      const mach = (klasse, dx, dy, rot) => {
        const d = ding(klasse, pos.x, pos.y);
        if (rot != null) d.style.rotate = rot + "deg";
        haengend.add(d);
        teile.push({ d, dx, dy });
      };
      if (art === "licht") for (let i = 0; i < 6; i++) { const w = (i / 6) * 360; mach("kf-lichtstab", Math.cos(w * Math.PI / 180) * 16, -30 + Math.sin(w * Math.PI / 180) * 5, w + 90); }
      else if (art === "eis") mach("kf-eisblock", 0, -30);
      else if (art === "schatten") for (let i = 0; i < 4; i++) mach("kf-ranke", -10 + i * 7, 0, zufall(-25, 25));
      else if (art === "siegel") mach("kf-siegel", 0, -30);
      zieh(art === "duell" ? false : undefined);
      try {
        await tw(Math.max(rest, 0), (t) => {
          if (!k.gefesselt) throw TREFFER; // vorzeitig geloest
          for (const x of teile) { x.d.style.left = pos.x + x.dx * k.skala + "px"; x.d.style.top = pos.y - k.hoch + x.dy * k.skala + "px"; }
          if (art === "duell") {
            const v = k.fesselVon;
            if (v) k.dir = v.pos.x >= pos.x ? 1 : -1;
            Object.assign(p, BREIT, { av: 92, ah: 80, neig: -4 + Math.sin(t * 70) * 2 });
          } else if (art === "angst") {
            Object.assign(p, { av: 150, ah: 140, bv: 10, bh: -20, hock: 4, neig: -12 + Math.sin(t * 90) * 7 });
          } else if (art === "zug") {
            Object.assign(p, { av: 160, ah: 150, bv: 40, bh: -40, neig: 20 });
          } else if (art !== "eis") {
            Object.assign(p, { av: 25 + Math.sin(t * 50) * 10, ah: -25, bv: 6, bh: -6, neig: Math.sin(t * 40) * 5, hock: 0 });
          }
        });
      } finally { for (const x of teile) loese(x.d); }
      if (k.gefesselt && performance.now() >= k.gefesselt) k.gefesselt = 0;
      if (art !== "duell" && art !== "zug") ruf(einer(["Ngh!", "Los!", "Frei!"]), "leise");
    }

    async function sterben() {
      k.ko = true; // ab hier keine Treffer und keine Abbrueche mehr
      schlag = null;
      endeForm();
      zieh(false);
      TON.effekt("ko", pos.x);
      schrift("kf-ruf rot", "K.O.!", pos.x, kopfY(), 1300);
      blende("#ff2d2d", 300, 0.2);
      await haltung({ neig: -50, av: 160, ah: 150, bv: 25, bh: -25, hock: 6 }, 160);
      await haltung({ neig: -90, av: 175, ah: 165, bv: 10, bh: -10, hock: -2 }, 280);
      staub(pos.x, pos.y, 1); staub(pos.x, pos.y, -1);
      await warte(1600);
      rauch(pos.x, pos.y - 8);
      p.sichtbar = 0; k.anker = null;
      if (endzeit) { k.tot = true; return; } // waehrend des Endgegners steht niemand wieder auf
      await warte(zufall(2000, 4000));
      betritt();
    }

    // Vom Endgegner ausgeloescht: laeuft neben der eigenen Schleife (die bricht dadurch ab und schlaeft)
    k.vernichten = async function (wie) {
      if (k.tot) return;
      k.tot = true; k.ko = true; k.rache = null; schlag = null;
      k.hp = 0; zeigeLeben();
      endeForm();
      await tween(40, () => {}); // eigene Aktion abbrechen lassen
      for (const d of haengend) d.remove();
      haengend.clear(); anHand = null;
      if (k.klang) { k.klang.aus(80); k.klang = null; }
      TON.effekt("vernichten", pos.x);
      figur.classList.remove("kf-gezogen", "kf-ohne-klinge", "kf-rot");
      const s = k.skala, mx = pos.x, my = pos.y - k.hoch - 30 * s;
      schrift("kf-ruf rot", einer(["AAARGH!", "Nein …!", "Unmöglich …", "GAAAH!", "So stark …?!"]), pos.x, kopfY(), 1200);
      if (wie === "zermalmen") {
        figur.animate([{ transform: "scale(1,1)" }, { transform: "scale(2,0.07)" }], { duration: 110, fill: "forwards", easing: "ease-in" });
        blut(mx, pos.y - 4, 18, 1.4);
        await tween(1500, () => {});
      } else if (wie === "zerteilen") {
        const haelften = ["inset(0 0 50% 0)", "inset(50% 0 0 0)"].map((clip) => {
          const c = figur.cloneNode(true);
          c.classList.add("kf-klon", "kf-haelfte");
          c.style.clipPath = clip; c.style.opacity = 1;
          figur.parentNode.append(c);
          return c;
        });
        p.sichtbar = 0; figur.style.opacity = 0;
        const r = -k.dir;
        haelften[0].animate([{ transform: "translate(0,0) rotate(0deg)" }, { transform: `translate(${r * 30}px,-34px) rotate(${r * 80}deg)`, offset: 0.35 },
          { transform: `translate(${r * 64}px,30px) rotate(${r * 160}deg)`, opacity: 0 }], { duration: 1700, fill: "forwards", easing: "ease-out" });
        haelften[1].animate([{ transform: "rotate(0deg)" }, { transform: `rotate(${-r * 12}deg)`, offset: 0.4 }, { transform: `translate(${-r * 6}px,4px) rotate(${-r * 90}deg)`, opacity: 0 }],
          { duration: 1700, fill: "forwards", easing: "ease-in" });
        blut(mx, my, 24, 1.1);
        await tween(1700, () => {});
        for (const c of haelften) c.remove();
      } else if (wie === "verdampfen") {
        figur.animate([{ filter: "brightness(5)" }, { filter: "brightness(0)", offset: 0.3 }, { filter: "brightness(0)", opacity: 0, transform: "scale(1.15,1.25) translateY(-8px)" }],
          { duration: 1400, fill: "forwards" });
        asche(mx, my, 26);
        await tween(1400, () => {});
      } else { // explodieren
        p.sichtbar = 0; figur.style.opacity = 0;
        knall(mx, my, "#8b0000", 130);
        stuecke(mx, my, 7);
        blut(mx, my, 28, 1.4);
        await tween(1500, () => {});
      }
      for (const a of figur.getAnimations()) a.cancel();
      p.sichtbar = 0; figur.style.opacity = 0;
      k.anker = null; k.hoch = 0;
    };

    function betritt() {
      Object.assign(p, STEHEN, { sichtbar: 1 });
      Object.assign(q, STEHEN);
      pos.x = Math.random() < 0.5 ? -30 : breite() + 30; pos.y = boden();
      k.hp = maxLeben(); k.ko = false; k.rache = null; k.anker = null; k.gefesselt = 0;
      setzeTiefe(k.tiefe);
      k.skala = basisSkala();
      zeigeLeben();
    }

    // ===================== Attacken (z = Ziel: Karte oder anderer Kaempfer) =====================

    const A = {};

    // --- allgemein: Schwert ---

    A.hieb = async (z) => {
      zieh(true);
      await haltung({ av: 165, ah: -30, neig: -6 }, 200);
      const pt = einschlag(z);
      await sprintZu(pt, 150);
      haltung({ av: 15, neig: 22 }, 90).catch(() => {});
      const h = { x: pos.x + k.dir * 10, y: pos.y - 36 };
      bogen(h.x, h.y, "#fff", k.dir, 64);
      const w = z.figur ? pt : { x: pos.x + k.dir * 22, y: pos.y + 14 };
      schnitt(w.x, w.y, k.dir * 40);
      funken(w.x, w.y, "#fff", 6, 36);
      triff(z, true);
      await warte(450);
    };

    A.wirbelHieb = async (z) => {
      zieh(true);
      ruf("Hah!", "leise");
      await sprintZu(einschlag(z), 140);
      for (let i = 0; i < 4; i++) {
        const oben = i % 2 === 0;
        await haltung({ av: oben ? 160 : 10, neig: oben ? -8 : 18 }, 80);
        bogen(pos.x + k.dir * 10, pos.y - 34, typ.farbe, oben ? k.dir : -k.dir, 58);
        const w = z.figur ? z.punkt() : { x: pos.x + k.dir * 24, y: pos.y + 12 };
        schnitt(w.x, w.y, (oben ? 35 : -35) * k.dir, 90);
        triff(z, i === 3);
        await warte(60);
      }
      await warte(380);
    };

    // --- Bleach ---

    A.getsuga = async (z) => {
      const g = gross();
      zieh(true);
      einschlag(z);
      ruf(g ? "GETSUGA … TENSHŌ!!" : "GETSUGA … TENSHŌ!");
      const au = aura(g ? "#ff3b5c" : "#6fd3ff");
      const hell = g ? dunkel("#120008", 0.4) : null;
      await haltung({ ...BREIT, av: 170, ah: 20, neig: -10 }, 300);
      sog(g ? "#ff3b5c" : "#6fd3ff", 10, brust());
      await warte(320);
      loese(au);
      const pt = einschlag(z);
      const a = { x: pos.x + k.dir * 12, y: pos.y - 40 };
      haltung({ av: 20, neig: 20 }, 90).catch(() => {});
      bogen(a.x, a.y, "#ff3b5c", k.dir, 80);
      speedlines(a.x, a.y, g ? "#ff3b5c" : "#9fdcff");
      const flug = geschoss("kf-sichel" + (g ? " kf-schwarz" : ""), "#ff3b5c", a, pt, 300);
      if (hell) hell();
      await flug;
      knall(pt.x, pt.y, "#ff3b5c", g ? 170 : 110);
      schnitt(pt.x, pt.y, k.dir * -32, g ? 220 : 140);
      triff(z, true);
      await warte(550);
    };

    A.hollowCero = async (z) => {
      const cf = typ.cero || "#ff2d2d";
      einschlag(z);
      figur.classList.add("kf-maske-auf");
      blende("#000", 200, 0.35);
      knall(pos.x, pos.y - 48 * k.skala, "#fff", 60);
      ruf("…", "leise");
      await haltung({ av: 90, ah: -15, neig: -3 }, 260);
      const d = kugel(cf), au = aura(cf);
      sog(cf, 14);
      await tw(800, (t) => { d.style.scale = 0.2 + t * 1.6; });
      ruf("CERO!", "rot");
      const h = hand(), pt = einschlag(z);
      loese(d); loese(au);
      strahl(h, pt, cf, 26, 650);
      blende(cf, 300, 0.25);
      await warte(100);
      knall(pt.x, pt.y, cf, 140);
      triff(z, true);
      await warte(500);
      knall(pos.x, pos.y - 48 * k.skala, "#fff", 40);
      figur.classList.remove("kf-maske-auf");
      await warte(200);
    };

    A.senbonzakura = async (z) => {
      const g = gross();
      zieh(true);
      einschlag(z);
      ruf(g ? "Senbonzakura Kageyoshi." : "Chire … Senbonzakura.", "leise");
      await haltung({ av: 150, ah: -10, neig: -3 }, 350);
      await warte(500);
      figur.classList.add("kf-ohne-klinge"); // die Klinge zerfaellt in Blueten
      const pt = einschlag(z), h = hand();
      const dauer = g ? 1400 : 1000;
      schwarm({ x: h.x, y: h.y - 18 }, pt, g ? 70 : 30, "kf-bluete", dauer);
      if (g) schwarm({ x: zufall(0, breite()), y: -10 }, pt, 40, "kf-bluete", dauer);
      await warte(dauer * 0.55);
      for (let i = 0; i < (g ? 8 : 4); i++) {
        const w = irgendwoIn(z.rect());
        funken(w.x, w.y, "#ff9ecb", 4, 26);
        triff(z, false);
        await warte(110);
      }
      knall(pt.x, pt.y, "#ff9ecb", g ? 140 : 80);
      triff(z, true);
      await warte(450);
      figur.classList.remove("kf-ohne-klinge");
      await warte(250);
    };

    // Senkei: Klingenwand rings um das Ziel, dann Stoss
    A.senkei = async (z) => {
      zieh(true);
      const pt = einschlag(z);
      ruf("Senkei: Senbonzakura Kageyoshi.", "leise");
      await haltung({ av: 30, ah: -30, neig: 0 }, 200);
      const n = 10;
      for (let i = 0; i < n; i++) {
        const w = (i / n) * Math.PI * 2;
        const d = ding("kf-wandklinge", pt.x + Math.cos(w) * 70, pt.y + Math.sin(w) * 45);
        d.style.rotate = w + Math.PI / 2 + "rad";
        danachWeg(d, d.animate([{ opacity: 0, scale: "1 0" }, { opacity: 1, scale: "1 1", offset: 0.2 }, { opacity: 1, offset: 0.75 },
          { opacity: 0, translate: `${-Math.cos(w) * 60}px ${-Math.sin(w) * 40}px` }], { duration: 1500, delay: i * 30, fill: "backwards" }));
      }
      const hell = dunkel("#1a0010", 0.3);
      await warte(1100);
      hell();
      knall(pt.x, pt.y, "#ff9ecb", 150);
      triff(z, true); triff(z, true);
      await warte(450);
    };

    A.hyorinmaru = async (z) => {
      const g = gross();
      zieh(true);
      einschlag(z);
      ruf(g ? "Daiguren Hyōrinmaru!" : "Sōten ni zase … Hyōrinmaru!");
      await haltung({ ...BREIT, av: 165, ah: 10, neig: -8 }, 300);
      await warte(350);
      const pt = einschlag(z), h = hand();
      haltung({ av: 60, neig: 14 }, 120).catch(() => {});
      schlange({ x: h.x, y: h.y - 20 }, pt, g ? 16 : 10, "kf-kugel", "#9fe3ff", 620);
      await warte(700);
      blende("#bfefff", 300, 0.3);
      for (let i = 0; i < (g ? 10 : 6); i++) {
        const eis = ding("kf-eis", pt.x + zufall(-30, 30), pt.y + zufall(4, 18));
        eis.style.rotate = zufall(-50, 50) + "deg";
        danachWeg(eis, eis.animate(
          [{ scale: "1 0", opacity: 1 }, { scale: "1 1", opacity: 1, offset: 0.14 }, { scale: "1 1", opacity: 1, offset: 0.82 }, { scale: "1 1.1", opacity: 0 }],
          { duration: zufall(1000, 1300), easing: "ease-out" }));
      }
      triff(z, true);
      await warte(950);
      funken(pt.x, pt.y, "#e8f8ff", 14, 70);
      if (g) triff(z, true);
      await warte(300);
    };

    // Ryusenka: Eissaeule schiesst unter dem Ziel hoch
    A.ryusenka = async (z) => {
      zieh(true);
      einschlag(z);
      ruf("Ryūsenka!");
      await sprintZu(einschlag(z), 20);
      await haltung({ av: 100, neig: 20 }, 80);
      const pt = z.punkt();
      const s = ding("kf-eissaeule", pt.x, pt.y + 34);
      danachWeg(s, s.animate([{ scale: "0.6 0" }, { scale: "1 1", offset: 0.12 }, { scale: "1 1", opacity: 1, offset: 0.8 }, { scale: "1.2 1", opacity: 0 }], { duration: 1500, easing: "ease-out" }));
      blende("#bfefff", 250, 0.3);
      triff(z, true);
      await warte(1100);
      funken(pt.x, pt.y - 20, "#e8f8ff", 16, 70);
      triff(z, false, "SPLITTER");
      await warte(300);
    };

    A.zabimaru = async (z) => {
      const g = gross();
      zieh(true);
      einschlag(z);
      ruf(g ? "Hihiō Zabimaru!" : "Hoero, Zabimaru!");
      await haltung({ ...BREIT, av: 170, ah: -20, neig: -10 }, 280);
      await warte(220);
      const pt = einschlag(z), h = hand();
      figur.classList.add("kf-ohne-klinge");
      haltung({ av: 75, neig: 16 }, 100).catch(() => {});
      schlange({ x: h.x, y: h.y }, pt, g ? 14 : 9, g ? "kf-glied kf-knochen" : "kf-glied", "#4cc27f", 900, true);
      await warte(430);
      knall(pt.x, pt.y, g ? "#ff3b5c" : "#4cc27f", g ? 120 : 80);
      triff(z, true);
      if (g) { await warte(120); triff(z, true); }
      await warte(520);
      figur.classList.remove("kf-ohne-klinge");
      await warte(200);
    };

    // Hikotsu Taiho: Knochenschlange, aus deren Maul ein roter Strahl kommt
    A.hikotsu = async (z) => {
      zieh(true);
      const pt = einschlag(z), h = hand();
      ruf("Hikotsu Taihō!");
      figur.classList.add("kf-ohne-klinge");
      const kopf = { x: h.x + k.dir * 60, y: h.y - 50 };
      schlange(h, kopf, 10, "kf-glied kf-knochen", "#fff", 700);
      await warte(700);
      const d = ding("kf-kugel", kopf.x, kopf.y);
      d.style.setProperty("--f", "#ff2d2d"); haengend.add(d);
      await tw(500, (t) => { d.style.scale = 0.3 + t * 1.5; });
      loese(d);
      strahl(kopf, pt, "#ff2d2d", 24, 600);
      await warte(100);
      knall(pt.x, pt.y, "#ff2d2d", 140);
      triff(z, true);
      await warte(500);
      figur.classList.remove("kf-ohne-klinge");
    };

    A.byakurai = async (z) => {
      einschlag(z);
      ruf("Hadō #4: Byakurai!");
      await haltung({ av: 92, ah: -20, neig: 4 }, 220);
      await warte(260);
      const h = hand(), pt = einschlag(z);
      strahl(h, pt, "#e8f4ff", 6, 380);
      blende("#fff", 120, 0.2);
      await warte(70);
      knall(pt.x, pt.y, "#e8f4ff", 60);
      triff(z, true);
      await warte(450);
    };

    A.sokatsui = async (z) => {
      einschlag(z);
      ruf("Hadō #33: Sōkatsui!");
      await haltung({ ...BREIT, av: 95, ah: 85, neig: 6 }, 260);
      const d = kugel("#3a7bff"), au = aura("#3a7bff");
      await tw(420, (t) => { d.style.scale = 0.4 + t * 1.1; });
      const h = hand(), pt = einschlag(z);
      loese(d); loese(au);
      strahl(h, pt, "#3a7bff", 30, 520);
      for (let i = 1; i <= 4; i++) {
        const t = i / 4;
        knall(h.x + (pt.x - h.x) * t + zufall(-8, 8), h.y + (pt.y - h.y) * t + zufall(-8, 8), i % 2 ? "#3a7bff" : "#8fd0ff", 46 + i * 18);
        await warte(60);
      }
      triff(z, true);
      await warte(550);
    };

    A.kurohitsugi = async (z) => {
      einschlag(z);
      ruf("Hadō #90 …", "leise");
      const au = aura("#8a3cff");
      const hell = dunkel("#05000c", 0.5);
      await haltung({ av: 150, ah: -30, neig: -4 }, 300);
      await warte(700);
      ruf("KUROHITSUGI!");
      loese(au);
      const pt = einschlag(z);
      const sarg = ding("kf-sarg", pt.x, pt.y);
      danachWeg(sarg, sarg.animate(
        [{ scale: "1 0", opacity: 0.95 }, { scale: "1 1", opacity: 0.95, offset: 0.22 }, { scale: "1 1", opacity: 0.95, offset: 0.8 }, { scale: "1.25 1.25", opacity: 0 }],
        { duration: 1350, easing: "ease-out" }));
      await haltung({ av: 30 }, 250);
      await warte(450);
      for (let i = 0; i < 6; i++) {
        const dorn = ding("kf-dorn", pt.x, pt.y - 48 + zufall(-34, 34));
        dorn.style.rotate = zufall(-35, 35) + (i % 2 ? 180 : 0) + "deg";
        danachWeg(dorn, dorn.animate([{ scale: "0 1", opacity: 1 }, { scale: "1 1", opacity: 1, offset: 0.3 }, { scale: "1 1", opacity: 0 }], { duration: 520 }));
        triff(z, false);
        await warte(70);
      }
      await warte(200);
      hell();
      knall(pt.x, pt.y - 48, "#8a3cff", 140);
      triff(z, true);
      await warte(600);
    };

    // --- Naruto ---

    A.rasengan = async (z) => {
      const g = gross();
      einschlag(z);
      ruf(g ? "ŌDAMA RASENGAN!" : "RASENGAN!");
      await haltung({ ...BREIT, av: 70, ah: -30 }, 200);
      const d = kugel("#7fd4ff", true);
      sog("#7fd4ff", 10);
      await tw(650, (t) => { d.style.scale = 0.4 + t * (g ? 2 : 0.9); });
      await sprintZu(einschlag(z), 80);
      const h = hand();
      loese(d);
      knall(h.x, h.y + (z.figur ? 0 : 12), "#7fd4ff", g ? 160 : 100);
      triff(z, true);
      await warte(450);
    };

    A.rasenshuriken = async (z) => {
      einschlag(z);
      ruf("Fūton …", "leise");
      await haltung({ av: 175, ah: -20, neig: -6 }, 260);
      const d = kugel("#e8f8ff", true, "kf-kugel kf-shuriken");
      d.style.scale = 0.3;
      const hell = dunkel("#020a12", 0.3);
      await tw(900, (t) => { d.style.scale = 0.3 + t * 1.5; });
      ruf("RASENSHURIKEN!");
      const pt = einschlag(z), a = hand();
      loese(d);
      haltung({ av: 60, neig: 18 }, 100).catch(() => {});
      await geschoss("kf-kugel kf-wirbel kf-shuriken", "#9fdcff", a, pt, 420, 52);
      hell();
      const kuppel = ding("kf-kuppel", pt.x, pt.y);
      groesse(kuppel, 220);
      danachWeg(kuppel, kuppel.animate([{ scale: 0.1, opacity: 1 }, { scale: 1, opacity: 0.85, offset: 0.25 }, { scale: 1.05, opacity: 0.6, offset: 0.8 }, { scale: 1.2, opacity: 0 }], { duration: 1300 }));
      beben(12, 900);
      for (let i = 0; i < 5; i++) { triff(z, i === 4); await warte(160); }
      z.zerbrich(pt);
      await warte(300);
    };

    A.kageBunshin = async (z) => {
      const g = gross();
      einschlag(z);
      ruf(g ? "TAJŪ KAGE BUNSHIN!" : "KAGE BUNSHIN NO JUTSU!");
      await haltung({ av: 125, ah: 115, hock: 2 }, 250);
      await warte(450);
      const b = z.kante();
      const anteile = g ? [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95] : [0.2, 0.5, 0.8];
      const klone = anteile.map((f) => {
        const x = b.l + (b.r - b.l) * f + zufall(-10, 10);
        rauch(x, b.y - 28);
        const n = figur.cloneNode(true);
        n.classList.add("kf-klon");
        n.style.translate = `${x - 24}px ${b.y - 62}px`;
        n.style.scale = "1";
        n.querySelector("svg").style.scale = `${Math.random() < 0.5 ? 1 : -1} 1`;
        vorn.append(n); haengend.add(n);
        return { n, x };
      });
      await warte(380);
      for (let i = 0; i < 5; i++) {
        for (const c of klone) c.n.animate([{ transform: "translateY(0)" }, { transform: "translateY(-14px) rotate(8deg)" }, { transform: "translateY(0)" }], { duration: 160, delay: zufall(0, 60) });
        haltung({ hock: -8 }, 70).then(() => haltung({ hock: 2 }, 70)).catch(() => {});
        const r = irgendwoIn(z.rect());
        knall(r.x, r.y, "#ffb347", 54);
        triff(z, i === 4);
        await warte(150);
      }
      await warte(250);
      for (const c of klone) { rauch(c.x, b.y - 28); loese(c.n); }
      await warte(350);
    };

    // Beschwoerung: riesige Kroete faellt auf das Ziel
    A.kuchiyose = async (z) => {
      einschlag(z);
      ruf("KUCHIYOSE NO JUTSU!");
      await haltung({ ...BREIT, av: -20, ah: -20, hock: 10, neig: 20 }, 260);
      rauch(pos.x + k.dir * 20, pos.y - 6, 90);
      knall(pos.x + k.dir * 20, pos.y - 6, "#ffb347", 70);
      await warte(350);
      const pt = z.punkt();
      const d = ding("kf-kroete", pt.x, pt.y);
      d.innerHTML = '<svg viewBox="-60 -70 120 74" width="150" height="92"><ellipse class="kr-koerper" cx="0" cy="-26" rx="54" ry="30"/>' +
        '<ellipse class="kr-bauch" cx="0" cy="-16" rx="34" ry="16"/><circle class="kr-auge" cx="-24" cy="-54" r="12"/><circle class="kr-auge" cx="24" cy="-54" r="12"/>' +
        '<rect class="kr-pupille" x="-30" y="-56" width="12" height="4" rx="2"/><rect class="kr-pupille" x="18" y="-56" width="12" height="4" rx="2"/>' +
        '<path class="kr-mund" d="M-30 -30Q0 -18 30 -30"/><path class="kr-umhang" d="M-50 -38Q0 -60 50 -38L46 -30Q0 -48 -46 -30Z"/></svg>';
      haengend.add(d);
      rauch(pt.x, pt.y - 140, 120);
      await tw(380, (t) => { d.style.translate = `0px ${-180 * (1 - rein(t))}px`; });
      knall(pt.x, pt.y, "#ffb347", 160);
      beben(14, 600);
      triff(z, true, z.figur ? "" : "PLATT!");
      z.zerbrich(pt);
      d.animate([{ scale: "1.2 0.75" }, { scale: "0.95 1.08" }, { scale: "1 1" }], { duration: 400, easing: "ease-out" });
      await warte(900);
      rauch(pt.x, pt.y - 40, 140);
      loese(d);
      await warte(250);
    };

    // --- Uchiha ---

    A.chidori = async (z) => {
      einschlag(z);
      ruf(gross() ? "CHIDORI NAGASHI!" : "CHIDORI!");
      await haltung({ bv: 40, bh: -30, hock: 5, av: 40, ah: -60, neig: 18 }, 220);
      await blitz(hand, () => { const h = hand(); return { x: h.x + zufall(-24, 24), y: h.y + zufall(-24, 24) }; }, 650);
      const pt = einschlag(z);
      blende("#cfe9ff", 120, 0.3);
      haltung({ av: 80, neig: 24 }, 80).catch(() => {});
      triff(z, false);
      knall(pt.x, pt.y, "#bfe6ff", 80);
      await blitz(hand, () => { const p2 = z.punkt(); return { x: p2.x + zufall(-8, 8), y: p2.y + zufall(-8, 8) }; }, 600);
      triff(z, true);
      await warte(350);
    };

    A.amaterasu = async (z) => {
      const pt = einschlag(z);
      ruf("Amaterasu.", "leise");
      await haltung({ av: 40, ah: -10, neig: -4 }, 200);
      figur.classList.add("kf-auge-glueht");
      await warte(500);
      blende("#000", 260, 0.5);
      for (let i = 0; i < 6; i++) {
        const w = z.punkt();
        flammen(w.x, w.y, "#ff2d2d", 4, 900);
        triff(z, i === 5, i === 5 ? "BRENNT" : "");
        await warte(220);
      }
      figur.classList.remove("kf-auge-glueht");
      knall(pt.x, pt.y, "#5a0010", 90);
      await warte(300);
    };

    A.tsukuyomi = async (z) => {
      einschlag(z);
      figur.classList.add("kf-auge-glueht");
      ruf("Tsukuyomi.", "leise");
      await warte(400);
      const welt = ding("kf-tsukuyomi", 0, 0);
      welt.innerHTML = '<div class="kf-mond"></div>';
      danachWeg(welt, welt.animate([{ opacity: 0 }, { opacity: 0.92, offset: 0.12 }, { opacity: 0.92, offset: 0.85 }, { opacity: 0 }], { duration: 2000 }));
      await warte(500);
      for (let i = 0; i < 5; i++) {
        const w = z.punkt();
        schnitt(w.x + zufall(-20, 20), w.y + zufall(-20, 20), zufall(0, 180), 70, "#ff2d2d");
        triff(z, i === 4);
        await warte(180);
      }
      figur.classList.remove("kf-auge-glueht");
      await warte(500);
    };

    A.katon = async (z) => {
      einschlag(z);
      ruf("Katon: Gōkakyū no Jutsu!");
      await haltung({ av: 125, ah: 115, neig: -10, hock: 4 }, 240);
      await warte(350);
      const a = { x: pos.x + k.dir * 10 * k.skala, y: pos.y - 46 * k.skala }, pt = einschlag(z);
      haltung({ neig: 10 }, 120).catch(() => {});
      blende("#ff8a1f", 300, 0.2);
      await geschoss("kf-feuerball", "#ff8a1f", a, pt, 480, 80);
      knall(pt.x, pt.y, "#ff8a1f", 150);
      flammen(pt.x, pt.y, "#ff8a1f", 8, 900);
      triff(z, true);
      await warte(500);
    };

    A.susanooPfeil = async (z) => {
      einschlag(z);
      ruf("Susanoo: Yasaka no Magatama!");
      await haltung({ av: 92, ah: 70, neig: -6 }, 260);
      const a = { x: pos.x + k.dir * 22 * k.skala, y: pos.y - 60 * k.skala };
      const d = ding("kf-kugel", a.x, a.y);
      d.style.setProperty("--f", "#9b4dff"); haengend.add(d);
      await tw(500, (t) => { d.style.scale = 0.5 + t * 1.5; });
      loese(d);
      const pt = einschlag(z);
      strahl(a, pt, "#9b4dff", 16, 450);
      blende("#9b4dff", 260, 0.25);
      await warte(80);
      knall(pt.x, pt.y, "#9b4dff", 150);
      triff(z, true);
      await warte(500);
    };

    // --- Dragon Ball Z ---

    A.kamehameha = async (z) => {
      const g = gross();
      einschlag(z);
      ruf(g ? "Kaaa … meee … haaa … meee …" : "Ka… me… ha… me…", "leise");
      await haltung({ ...BREIT, av: -45, ah: -55, neig: -8 }, 250);
      const d = kugel("#4db8ff"), au = aura("#4db8ff");
      const hell = dunkel("#020812", g ? 0.5 : 0.3);
      sog("#4db8ff", g ? 26 : 14);
      await tw(g ? 1300 : 950, (t) => { d.style.scale = 0.3 + t * (g ? 2.2 : 1.2); });
      ruf("HAAAAA!!!", "gold");
      einschlag(z);
      await haltung({ av: 92, ah: 80, neig: 8 }, 90);
      const h = hand(), pt = einschlag(z);
      loese(d); loese(au); hell();
      strahl(h, pt, "#4db8ff", g ? 46 : 22, g ? 1100 : 750);
      blende("#dff3ff", 300, g ? 0.6 : 0.35);
      beben(g ? 14 : 8, g ? 900 : 400);
      await warte(110);
      knall(pt.x, pt.y, "#4db8ff", g ? 200 : 130);
      triff(z, true, z.figur ? "" : "-9001");
      if (g) { await warte(200); triff(z, true); }
      await warte(650);
    };

    A.kaioken = async (z) => {
      ruf("KAIŌKEN!");
      const au = aura("#ff2d2d");
      figur.classList.add("kf-rot");
      knall(pos.x, pos.y - 30, "#ff2d2d", 90);
      await warte(250);
      await sprintZu(einschlag(z), 90);
      for (let i = 0; i < 8; i++) {
        const vorne = i % 2 === 0;
        p.av = vorne ? 92 : 20; p.ah = vorne ? -20 : 92; p.neig = 18; p.bv = i % 3 === 2 ? 95 : 30;
        const w = z.figur ? z.punkt() : { x: pos.x + k.dir * 26, y: pos.y + 10 };
        knall(w.x + zufall(-10, 10), w.y + zufall(-10, 10), i === 7 ? "#ff2d2d" : "#ffd23f", i === 7 ? 110 : 40);
        triff(z, i === 7);
        await warte(75);
      }
      loese(au);
      figur.classList.remove("kf-rot");
      await warte(400);
    };

    // Momentane Teleportation: zwei Finger an die Stirn, weg, hinter dem Ziel wieder da
    A.momentan = async (z) => {
      await haltung({ av: 160, ah: -10, neig: 0 }, 220);
      ruf("Shunkan Idō.", "leise");
      await warte(400);
      nachbild(2);
      p.sichtbar = 0;
      await warte(140);
      const seite = einschlag(z).x >= pos.x ? 1 : -1;
      versetzeZu(z, seite);
      p.sichtbar = 1;
      funken(pos.x, pos.y - 30, "#ffd23f", 8, 30);
      ruf("Hinter dir!", "leise");
      await warte(180);
      await haltung({ bv: 110, bh: -20, neig: -20, av: 40, ah: -40 }, 90);
      const w = z.punkt();
      knall(w.x, w.y, "#ffd23f", 100);
      triff(z, true);
      await warte(500);
    };

    A.genkiDama = async (z) => {
      ruf("Genki Dama!");
      await haltung({ av: 178, ah: 178, neig: 0, hock: 3 }, 300);
      const oben = { x: pos.x, y: Math.max(40, pos.y - 150 * k.skala) };
      const d = ding("kf-kugel kf-genki", oben.x, oben.y);
      d.style.setProperty("--f", "#7fd4ff"); haengend.add(d);
      const hell = dunkel("#00030a", 0.55);
      for (let i = 0; i < 4; i++) sog("#bfe6ff", 10, oben);
      await tw(1700, (t) => { d.style.scale = 0.2 + t * 4.2; });
      hell();
      const pt = einschlag(z);
      ruf("HAAAA!", "gold");
      await haltung({ av: 100, ah: 100, neig: 14 }, 120);
      loese(d);
      await geschoss("kf-kugel kf-genki", "#7fd4ff", oben, pt, 650, 110);
      blende("#fff", 500, 0.75);
      knall(pt.x, pt.y, "#7fd4ff", 240);
      z.zerbrich(pt);
      beben(14, 1000);
      triff(z, true); triff(z, true);
      await warte(700);
    };

    A.galickGun = async (z) => {
      einschlag(z);
      ruf("GALICK-HO!");
      await haltung({ ...BREIT, av: -60, ah: -70, neig: -10 }, 250);
      const d = kugel("#b46cff"), au = aura("#b46cff");
      sog("#b46cff", 12);
      await tw(800, (t) => { d.style.scale = 0.3 + t * 1.3; });
      await haltung({ av: 92, ah: 85, neig: 8 }, 90);
      const h = hand(), pt = einschlag(z);
      loese(d); loese(au);
      strahl(h, pt, "#b46cff", 26, 700);
      blende("#b46cff", 260, 0.3);
      beben(8, 400);
      await warte(110);
      knall(pt.x, pt.y, "#b46cff", 140);
      triff(z, true);
      await warte(600);
    };

    A.finalFlash = async (z) => {
      einschlag(z);
      ruf("FINAL …", "leise");
      await haltung({ ...BREIT, av: 100, ah: 100, neig: -14 }, 300);
      const au = aura("#ffd23f");
      const hell = dunkel("#0a0800", 0.55);
      sog("#ffd23f", 30, brust());
      await warte(1200);
      ruf("FLASH!!!", "gold");
      await haltung({ av: 92, ah: 88, neig: 10 }, 80);
      const h = hand(), pt = einschlag(z);
      const weit = { x: h.x + (pt.x - h.x) * 3, y: h.y + (pt.y - h.y) * 3 };
      loese(au); hell();
      strahl(h, weit, "#ffe27a", 70, 1300);
      blende("#fff", 900, 0.9);
      beben(14, 1200);
      await warte(150);
      knall(pt.x, pt.y, "#ffd23f", 220);
      z.zerbrich(pt);
      for (let i = 0; i < 3; i++) { triff(z, true); await warte(200); }
      await warte(500);
    };

    A.bigBang = async (z) => {
      einschlag(z);
      ruf("Big Bang Attack!");
      await haltung({ av: 92, ah: -20, neig: 4 }, 220);
      const d = kugel("#6fd3ff");
      await tw(450, (t) => { d.style.scale = 0.3 + t * 1.4; });
      const a = hand(), pt = einschlag(z);
      loese(d);
      await geschoss("kf-kugel", "#6fd3ff", a, pt, 300, 40);
      blende("#dff3ff", 300, 0.5);
      knall(pt.x, pt.y, "#6fd3ff", 190);
      beben(12, 600);
      triff(z, true);
      await warte(600);
    };

    // --- Attack on Titan ---

    // 3D-Manoever-Ausruestung: Haken ziehen die Figur im Bogen zum Ziel, Drehschnitt, zurueck
    A.odm = async (z) => {
      zieh(true);
      const start = { ...pos }, startAnker = k.anker;
      const pt = einschlag(z);
      ruf("Shinzō o sasageyo!", "leise");
      const s = zeichnung();
      const seile = [svgTeil(s, "line", "kf-seil"), svgTeil(s, "line", "kf-seil")];
      const haken = [{ x: pt.x - 40, y: pt.y - 130 }, { x: pt.x + 40, y: pt.y - 120 }];
      const zeichne = () => seile.forEach((l, i) => {
        l.setAttribute("x1", pos.x); l.setAttribute("y1", pos.y - k.hoch - 24);
        l.setAttribute("x2", haken[i].x); l.setAttribute("y2", Math.max(4, haken[i].y));
      });
      k.anker = null;
      await tw(160, zeichne);
      await tw(520, (t) => {
        pos.x = start.x + (pt.x - k.dir * 20 - start.x) * t;
        pos.y = start.y + (pt.y + 20 - start.y) * t - Math.sin(Math.PI * t) * 90;
        p.neig = 720 * weich(t); p.av = 120; p.ah = -120; p.bv = 60; p.bh = 20;
        zeichne();
        if (Math.random() < 0.3) funken(pos.x, pos.y - 20, "#fff", 1, 10);
      });
      p.neig = q.neig = 0;
      for (let i = 0; i < 3; i++) {
        const r = ding("kf-drehring", pos.x, pos.y - 26);
        groesse(r, 90);
        danachWeg(r, r.animate([{ rotate: "0turn", opacity: 1 }, { rotate: "1turn", opacity: 0 }], { duration: 260 }));
        triff(z, i === 2);
        await warte(90);
      }
      speedlines(pos.x, pos.y - 30, "#fff");
      const mitte = { ...pos };
      await tw(420, (t) => {
        pos.x = mitte.x + (start.x - mitte.x) * t;
        pos.y = mitte.y + (start.y - mitte.y) * t - Math.sin(Math.PI * t) * 70;
        p.neig = -360 * weich(t);
        zeichne();
      });
      p.neig = q.neig = 0;
      loese(s);
      if (startAnker && startAnker.el.isConnected) k.anker = startAnker;
      await haltung(STEHEN, 150);
    };

    A.donnerspeer = async (z) => {
      einschlag(z);
      ruf("Donnerspeere!");
      await haltung({ av: 170, ah: 120, neig: -12 }, 250);
      await warte(200);
      haltung({ av: 70, ah: 60, neig: 16 }, 100).catch(() => {});
      const a = { x: pos.x, y: pos.y - 50 };
      for (let i = 0; i < 2; i++) {
        const pt = z.punkt();
        geschoss("kf-speer", "#ffb020", a, { x: pt.x + zufall(-14, 14), y: pt.y + zufall(-10, 10) }, 260);
        await warte(90);
      }
      await warte(220);
      const pt = z.punkt();
      blende("#ffb020", 300, 0.3);
      knall(pt.x - 12, pt.y, "#ff8a1f", 150);
      knall(pt.x + 12, pt.y + 6, "#ffb020", 120);
      for (let i = 0; i < 6; i++) dampf(pt.x, pt.y);
      triff(z, true); triff(z, true);
      await warte(600);
    };

    A.titanFaust = async (z) => {
      einschlag(z);
      ruf("RAAAAH!", "rot");
      await haltung({ ...BREIT, av: -60, ah: 40, neig: -12 }, 300);
      const pt = einschlag(z);
      await sprintZu(pt, 80);
      await haltung({ av: 95, neig: 22 }, 80);
      knall(pt.x, pt.y, "#ff8a1f", 180);
      z.zerbrich(pt);
      beben(14, 700);
      triff(z, true); triff(z, true);
      await warte(600);
    };

    A.titanStampf = async (z) => {
      einschlag(z);
      await haltung({ bv: 95, bh: -10, neig: -10, av: 60, ah: -60 }, 350);
      await warte(200);
      await haltung({ bv: 10, bh: -10, hock: 8, neig: 8 }, 90);
      const w = ding("kf-welle", pos.x, pos.y);
      danachWeg(w, w.animate([{ scale: "0.1 1", opacity: 1 }, { scale: "6 1", opacity: 0 }], { duration: 700, easing: "ease-out" }));
      rauch(pos.x + 30, pos.y - 6, 100); rauch(pos.x - 30, pos.y - 6, 100);
      beben(14, 900);
      blende("#ffb020", 200, 0.2);
      triff(z, true);
      for (const g of alle) {
        if (g !== k && !g.ko && g !== z.figur && Math.abs(g.pos.y - pos.y) < 10 && Math.abs(g.pos.x - pos.x) < 200) g.getroffen(false, k, "BEBEN");
      }
      await warte(600);
    };

    // --- Solo Leveling ---

    A.arise = async (z) => {
      ruf("ARISE.", "leise");
      const hell = dunkel("#05000c", 0.45);
      await haltung({ av: 100, ah: -20, neig: 0 }, 250);
      const b = z.kante();
      const n = gross() ? 6 : 3;
      const krieger = [];
      for (let i = 0; i < n; i++) {
        const x = b.l + (b.r - b.l) * ((i + 0.5) / n) + zufall(-8, 8);
        const kreis = ding("kf-schattenkreis", x, b.y);
        danachWeg(kreis, kreis.animate([{ scale: "0 0.3", opacity: 1 }, { scale: "1 0.3", opacity: 1, offset: 0.3 }, { opacity: 0 }], { duration: 1600 }));
        const h = helfer("kf-schatten", x, b.y, Math.random() < 0.5 ? 1 : -1);
        h.animate([{ clipPath: "inset(100% 0 0 0)", translate: `${x - 24}px ${b.y - 30}px` }, { clipPath: "inset(0 0 0 0)", translate: `${x - 24}px ${b.y - 62}px` }],
          { duration: 600, delay: i * 120, fill: "backwards", easing: "ease-out" });
        krieger.push({ h, x });
      }
      await warte(700 + n * 120);
      for (let i = 0; i < n; i++) {
        const { h } = krieger[i];
        h.animate([{ transform: "translateY(0)" }, { transform: "translateY(-18px) rotate(12deg)" }, { transform: "translateY(0)" }], { duration: 220 });
        const w = irgendwoIn(z.rect());
        knall(w.x, w.y, "#8a3cff", 60);
        triff(z, i === n - 1);
        await warte(130);
      }
      hell();
      await warte(300);
      for (const { h, x } of krieger) { rauch(x, b.y - 28, 50); loese(h); }
      await warte(250);
    };

    // Beschwoerung: Schattenritter mit Federbusch und Schwert erscheint hinter dem Ziel
    A.igris = async (z) => {
      ruf("Igris.", "leise");
      await haltung({ av: 100, ah: -20 }, 220);
      const pt = z.punkt(), seite = pt.x >= pos.x ? 1 : -1;
      const x = pt.x + seite * 30, y = z.figur ? z.figur.pos.y : z.kante().y;
      const kreis = ding("kf-schattenkreis", x, y);
      danachWeg(kreis, kreis.animate([{ scale: "0 0.3" }, { scale: "1 0.3", offset: 0.3 }, { opacity: 0 }], { duration: 1600 }));
      const r = helfer("kf-schatten kf-ritter", x, y, -seite,
        '<path class="kf-busch" d="M0 -55Q-14 -66 -20 -50Q-12 -58 -2 -53Z"/><path class="kf-ritterschwert" d="M13 -29L30 -58"/>');
      r.animate([{ opacity: 0, translate: `${x - 24}px ${y - 40}px` }, { opacity: 1, translate: `${x - 24}px ${y - 62}px` }], { duration: 400, fill: "backwards" });
      await warte(600);
      r.animate([{ rotate: "0deg" }, { rotate: `${-seite * 25}deg`, offset: 0.4 }, { rotate: "0deg" }], { duration: 300 });
      bogen(x - seite * 12, y - 40, "#ff2d2d", -seite, 90);
      schnitt(pt.x, pt.y, -seite * 40, 150, "#ff2d2d");
      blende("#ff2d2d", 200, 0.2);
      triff(z, true);
      await warte(500);
      rauch(x, y - 28, 70);
      loese(r);
      await warte(200);
    };

    // Herrscher-Autoritaet: Ziel unsichtbar packen, hochheben, hinschmettern
    A.herrscher = async (z) => {
      const pt = einschlag(z);
      ruf("Herrscher-Autorität.", "leise");
      await haltung({ av: 92, ah: -20, neig: 0 }, 220);
      const ring = ding("kf-verzerrung", pt.x, pt.y);
      groesse(ring, 120);
      danachWeg(ring, ring.animate([{ scale: 0.2, opacity: 0 }, { scale: 1, opacity: 1, offset: 0.3 }, { scale: 0.6, opacity: 0 }], { duration: 1300 }));
      z.heben(70, 1100);
      await haltung({ av: 170 }, 700);
      await haltung({ av: 30, neig: 14 }, 120);
      await warte(250);
      const w = z.punkt();
      knall(w.x, w.y + 20, "#8a3cff", 150);
      beben(12, 600);
      triff(z, true);
      await warte(500);
    };

    A.dolchSturm = async (z) => {
      zieh(true);
      ruf("…", "leise");
      await sprintZu(einschlag(z), 140);
      for (let i = 0; i < 7; i++) {
        const vorne = i % 2 === 0;
        p.av = vorne ? 150 : 20; p.ah = vorne ? 20 : 150; p.neig = vorne ? 14 : -6;
        bogen(pos.x + k.dir * 8, pos.y - 34, "#8a3cff", vorne ? k.dir : -k.dir, 54);
        const w = z.figur ? z.punkt() : irgendwoIn(z.rect());
        schnitt(w.x, w.y, zufall(-60, 60), 70, "#8a3cff");
        triff(z, i === 6);
        await warte(70);
      }
      await warte(400);
    };

    // Schattentausch: in den eigenen Schatten sinken und beim Ziel auftauchen
    A.schattenTausch = async (z) => {
      zieh(true);
      const kreis = ding("kf-schattenkreis", pos.x, pos.y);
      danachWeg(kreis, kreis.animate([{ scale: "0 0.3" }, { scale: "1 0.3", offset: 0.4 }, { opacity: 0 }], { duration: 900 }));
      try {
        await tw(300, (t) => { k.hoch = -40 * t; p.sichtbar = 1 - t; });
        const seite = einschlag(z).x >= pos.x ? 1 : -1;
        versetzeZu(z, seite);
        const kreis2 = ding("kf-schattenkreis", pos.x, pos.y);
        danachWeg(kreis2, kreis2.animate([{ scale: "0 0.3" }, { scale: "1 0.3", offset: 0.4 }, { opacity: 0 }], { duration: 900 }));
        await tw(250, (t) => { k.hoch = -40 * (1 - t); p.sichtbar = t; });
      } finally { k.hoch = 0; p.sichtbar = 1; }
      await haltung({ av: 95, neig: 18 }, 80);
      const w = z.punkt();
      schnitt(w.x, w.y, -30, 90, "#8a3cff");
      knall(w.x, w.y, "#8a3cff", 80);
      triff(z, true);
      await warte(500);
    };

    // ===================== weitere Attacken (Figuren 11–31) =====================

    // --- Bleach ---

    A.kenpachiSchlag = async (z) => {
      zieh(true);
      einschlag(z);
      ruf("Kendō …", "leise");
      const au = aura("#ffd23f"), hell = dunkel("#0a0800", 0.4);
      await haltung({ ...BREIT, av: 178, ah: 178, neig: -12 }, 320);
      sog("#ffd23f", 18, brust());
      await warte(650);
      loese(au); hell();
      const pt = einschlag(z);
      await sprintZu(pt, 178);
      ruf("HAAA!", "gold");
      await haltung({ av: 15, ah: 15, neig: 26 }, 90);
      schnitt(pt.x, pt.y, 80 + zufall(-10, 10), 260, "#ffd23f");
      knall(pt.x, pt.y, "#ffd23f", 210);
      z.zerbrich(pt);
      triff(z, true); triff(z, true);
      await warte(600);
    };

    A.sodeNoShirayuki = async (z) => {
      zieh(true);
      const pt = einschlag(z);
      ruf("Some no mai: Tsukishiro.", "leise");
      await haltung({ av: 120, ah: -20, neig: 4 }, 260);
      const kreis = ding("kf-eiskreis", pt.x, pt.y + 30);
      danachWeg(kreis, kreis.animate([{ scale: "0 0.3", opacity: 0 }, { scale: "1 0.3", opacity: 1, offset: 0.3 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: 1600 }));
      await warte(600);
      const sa = ding("kf-eissaeule", pt.x, pt.y + 34);
      danachWeg(sa, sa.animate([{ scale: "0.6 0" }, { scale: "1.3 1.2", offset: 0.12 }, { scale: "1.3 1.2", opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 1400 }));
      blende("#e8f8ff", 300, 0.45);
      triff(z, true);
      await warte(900);
      funken(pt.x, pt.y - 20, "#fff", 18, 80);
      await warte(300);
    };

    A.benihime = async (z) => {
      zieh(true);
      einschlag(z);
      ruf("Nake, Benihime!");
      await haltung({ av: 170, ah: -20, neig: -8 }, 240);
      await warte(200);
      const pt = einschlag(z), a = hand();
      haltung({ av: 20, neig: 18 }, 90).catch(() => {});
      bogen(a.x, a.y, "#ff3b5c", k.dir, 80);
      await geschoss("kf-sichel", "#ff3b5c", a, pt, 280);
      knall(pt.x, pt.y, "#ff3b5c", 150);
      triff(z, true);
      ruf("Kamisori.", "leise");
      for (let i = 0; i < 3; i++) {
        await warte(140);
        const w = z.punkt();
        schnitt(w.x, w.y, zufall(-60, 60), 90, "#ff3b5c");
        triff(z, false);
      }
      await warte(400);
    };

    // Illusion: getroffen wird nur ein Trugbild, der Echte steht hinter dem Ziel
    A.kyokaSuigetsu = async (z) => {
      zieh(true);
      ruf("Kyōka Suigetsu.", "leise");
      await haltung(KAMPF, 200);
      await warte(400);
      const c = figur.cloneNode(true);
      c.classList.add("kf-klon");
      figur.parentNode.append(c);
      p.sichtbar = 0;
      danachWeg(c, c.animate([{ opacity: 1 }, { opacity: 1, offset: 0.5, filter: "brightness(2)" }, { opacity: 0, transform: "scale(1.3)" }], { duration: 700 }));
      funken(pos.x, pos.y - 30, "#e8f4ff", 12, 50);
      await warte(300);
      versetzeZu(z, z.punkt().x >= pos.x ? 1 : -1); // auf die andere Seite des Ziels
      p.sichtbar = 1;
      ruf("Seit wann hast du das geglaubt?", "leise");
      await warte(500);
      await haltung({ av: 100, neig: 18 }, 80);
      const w = z.punkt();
      schnitt(w.x, w.y, -35, 140, "#8a3cff");
      knall(w.x, w.y, "#8a3cff", 110);
      triff(z, true);
      await warte(500);
    };

    // Fuenf Klauenlinien in der eigenen Farbe
    A.desgarron = async (z) => {
      einschlag(z);
      ruf("Desgarrón!");
      await haltung({ av: 165, ah: -20, neig: -8 }, 260);
      const au = aura(typ.farbe);
      await warte(350);
      loese(au);
      await haltung({ av: 30, neig: 22 }, 90);
      const pt = einschlag(z);
      for (let i = 0; i < 5; i++) {
        schnitt(pt.x + (i - 2) * 14, pt.y + (i - 2) * 4, 70 * k.dir, 170, typ.farbe);
        if (i % 2 === 0) triff(z, false);
        await warte(50);
      }
      knall(pt.x, pt.y, typ.farbe, 150);
      triff(z, true);
      await warte(500);
    };

    A.lanzaRelampago = async (z) => {
      einschlag(z);
      ruf("Lanza del Relámpago.", "leise");
      await haltung({ av: 178, ah: -20, neig: -10 }, 300);
      const d = kugel(typ.farbe, false, "kf-lanze");
      await tw(700, (t) => { d.style.scale = (0.3 + t * 0.9) + " 1"; });
      const pt = einschlag(z), a = hand();
      loese(d);
      haltung({ av: 60, neig: 20 }, 100).catch(() => {});
      await geschoss("kf-lanze", typ.farbe, a, pt, 260);
      blende(typ.farbe, 400, 0.4);
      knall(pt.x, pt.y, typ.farbe, 230);
      beben(14, 900);
      z.zerbrich(pt);
      triff(z, true); triff(z, true);
      await warte(600);
    };

    // --- Naruto ---

    A.kirin = async (z) => {
      einschlag(z);
      ruf("Kirin.", "leise");
      const hell = dunkel("#02040c", 0.6);
      await haltung({ av: 178, ah: -10 }, 300);
      await warte(800);
      const pt = einschlag(z);
      blitz(() => ({ x: pt.x + zufall(-20, 20), y: -20 }), () => z.punkt(), 450).catch(() => {});
      await warte(120);
      blende("#e8f4ff", 450, 0.9);
      hell();
      knall(pt.x, pt.y, "#9fdcff", 230);
      beben(14, 1000);
      z.zerbrich(pt);
      triff(z, true); triff(z, true);
      await warte(600);
    };

    A.kamui = async (z) => {
      const pt = einschlag(z);
      figur.classList.add("kf-auge-glueht");
      ruf("Kamui.", "leise");
      await haltung({ av: 40, ah: -10 }, 200);
      await warte(300);
      const w = ding("kf-kamui", pt.x, pt.y);
      haengend.add(w);
      w.animate([{ rotate: "0turn" }, { rotate: "-1turn" }], { duration: 500, iterations: Infinity });
      await tw(900, (t) => { w.style.scale = 0.2 + t * 1.8; });
      for (let i = 0; i < 3; i++) { triff(z, false); await warte(150); }
      triff(z, true, z.figur ? "" : "VERSCHLUNGEN");
      await tw(300, (t) => { w.style.scale = 2 * (1 - t); });
      loese(w);
      figur.classList.remove("kf-auge-glueht");
      await warte(300);
    };

    A.sabaku = async (z) => {
      const pt = einschlag(z);
      ruf("Sabaku Kyū!");
      await haltung({ av: 92, ah: -20, neig: 4 }, 220);
      sog("#d9b13b", 22, pt);
      const sarg = ding("kf-sandsarg", pt.x, pt.y + 26);
      haengend.add(sarg);
      await tw(700, (t) => { sarg.style.scale = "1 " + t.toFixed(3); });
      await haltung({ av: 92, ah: -20, neig: 4, hock: 4 }, 200);
      ruf("Sabaku Sōsō!", "rot");
      await warte(200);
      sarg.animate([{ scale: "1 1" }, { scale: "0.6 0.9" }], { duration: 120, fill: "forwards" });
      knall(pt.x, pt.y, "#d9b13b", 170);
      beben(10, 500);
      triff(z, true); triff(z, true);
      await warte(300);
      loese(sarg);
      funken(pt.x, pt.y, "#d9b13b", 18, 70);
      await warte(300);
    };

    A.sandTsunami = async (z) => {
      const pt = einschlag(z);
      ruf("Ryūsa Bakuryū!");
      await haltung({ ...BREIT, av: 120, ah: 120, hock: 6 }, 260);
      for (let i = 1; i <= 6; i++) {
        const t = i / 6, x = pos.x + (pt.x - pos.x) * t, y = pos.y + (pt.y + 24 - pos.y) * t;
        knall(x, y, "#d9b13b", 50 + i * 14);
        flammen(x, y, "#d9b13b", 2, 600);
        await warte(70);
      }
      beben(12, 700);
      for (const e of karten()) { const r = e.getBoundingClientRect(); if (Math.abs(r.top + r.height / 2 - pt.y) < 120) kartenTreffer(e, false, ""); }
      triff(z, true);
      await warte(500);
    };

    A.chakraFaust = async (z) => {
      ruf(einer(["Ōkashō!", "SHANNAROOO!"]));
      await haltung({ ...BREIT, av: -40, ah: 60, neig: -10 }, 240);
      const au = aura("#3fdc7f");
      const pt = einschlag(z);
      await sprintZu(pt, 30);
      loese(au);
      await haltung({ av: 95, neig: 24 }, 70);
      knall(pt.x, pt.y, "#3fdc7f", 190);
      const welle = ding("kf-welle", pos.x, pos.y);
      danachWeg(welle, welle.animate([{ scale: "0.2 1", opacity: 1 }, { scale: "7 1.3", opacity: 0 }], { duration: 700 }));
      riss(pt.x, pt.y, 9000, 1.5);
      beben(14, 800);
      z.zerbrich(pt);
      triff(z, true); triff(z, true);
      await warte(500);
    };

    // Abstossung: alles rund um die Figur fliegt weg
    A.shinraTensei = async (z) => {
      ruf("Shinra Tensei.", "leise");
      await haltung({ ...BREIT, av: 95, ah: 95, neig: 0 }, 300);
      await warte(500);
      const m = brust();
      const ring = ding("kf-ring kf-shinra", m.x, m.y);
      groesse(ring, 700);
      danachWeg(ring, ring.animate([{ scale: 0.02, opacity: 1 }, { scale: 1, opacity: 0 }], { duration: 700, easing: "cubic-bezier(.1,.7,.3,1)" }));
      blende("#fff", 300, 0.5);
      beben(14, 900);
      for (const e of karten()) {
        const r = e.getBoundingClientRect(), d = Math.hypot(r.left + r.width / 2 - m.x, r.top + r.height / 2 - m.y);
        if (d < 380) kartenTreffer(e, d < 200, "");
      }
      for (const g of alle) if (g !== k && !g.ko && g !== z.figur && Math.hypot(g.pos.x - m.x, g.pos.y - m.y) < 230) g.getroffen(true, k, "");
      triff(z, true);
      await warte(600);
    };

    A.chibakuTensei = async (z) => {
      const pt = einschlag(z);
      ruf("Chibaku Tensei.", "leise");
      await haltung({ av: 178, ah: -10 }, 300);
      const hell = dunkel("#000", 0.55);
      const oben = { x: pt.x, y: Math.max(40, pt.y - 140) };
      const d = ding("kf-schwarzkugel", oben.x, oben.y);
      haengend.add(d);
      for (let i = 0; i < 3; i++) sog("#8d94a8", 12, oben);
      await tw(1200, (t) => { d.style.scale = 0.2 + t * 2.2; });
      await tw(350, (t) => { d.style.translate = `0px ${((pt.y - oben.y) * rein(t)).toFixed(1)}px`; });
      loese(d); hell();
      knall(pt.x, pt.y, "#3a3540", 240);
      blende("#000", 300, 0.5);
      beben(14, 1000);
      z.zerbrich(pt);
      triff(z, true); triff(z, true);
      await warte(600);
    };

    // --- Dragon Ball Z ---

    A.masenko = async (z) => {
      einschlag(z);
      ruf("MASENKO …", "leise");
      await haltung({ av: 178, ah: 178, neig: -6 }, 260);
      const d = kugel("#ffd23f"), au = aura("#ffd23f");
      await tw(700, (t) => { d.style.scale = 0.3 + t * 1.4; });
      ruf("HA!", "gold");
      await haltung({ av: 130, ah: 130, neig: 10 }, 80);
      const h = hand(), pt = einschlag(z);
      loese(d); loese(au);
      strahl(h, pt, "#ffd23f", 30, 750);
      blende("#fff3b0", 300, 0.4);
      beben(9, 500);
      await warte(100);
      knall(pt.x, pt.y, "#ffd23f", 160);
      triff(z, true);
      await warte(550);
    };

    A.makankosappo = async (z) => {
      einschlag(z);
      ruf("Makankōsappō …", "leise");
      await haltung({ av: 165, ah: -20 }, 250);
      const au = aura("#ffd23f");
      sog("#ffd23f", 16, { x: pos.x + k.dir * 6, y: pos.y - 52 });
      await warte(1100);
      loese(au);
      await haltung({ av: 92, neig: 8 }, 80);
      const h = hand(), pt = einschlag(z);
      strahl(h, pt, "#ffe27a", 7, 700);
      for (let i = 1; i <= 7; i++) {
        const t = i / 8, r = ding("kf-ring", h.x + (pt.x - h.x) * t, h.y + (pt.y - h.y) * t);
        r.style.setProperty("--f", "#b46cff");
        groesse(r, 22, 34);
        r.style.rotate = Math.atan2(pt.y - h.y, pt.x - h.x) + "rad";
        danachWeg(r, r.animate([{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }], { duration: 650, delay: i * 25, fill: "backwards" }));
      }
      await warte(120);
      knall(pt.x, pt.y, "#ffd23f", 120);
      triff(z, true, z.figur ? "" : "DURCHBOHRT");
      await warte(500);
    };

    A.todesStrahl = async (z) => {
      einschlag(z);
      ruf("Hmhm.", "leise");
      await haltung({ av: 92, ah: -20, neig: 0 }, 200);
      for (let i = 0; i < 4; i++) {
        const h = hand(), pt = z.punkt();
        strahl(h, { x: pt.x + zufall(-10, 10), y: pt.y + zufall(-10, 10) }, "#ff6fae", 4, 220);
        knall(pt.x, pt.y, "#ff6fae", 40);
        triff(z, i === 3);
        await warte(160);
      }
      await warte(400);
    };

    A.todesBall = async (z) => {
      ruf("Death Ball!");
      await haltung({ av: 178, ah: -10 }, 280);
      const oben = { x: pos.x, y: Math.max(40, pos.y - 130 * k.skala) };
      const d = ding("kf-kugel kf-genki kf-todesball", oben.x, oben.y);
      haengend.add(d);
      const hell = dunkel("#0a0004", 0.5);
      sog("#ff8a1f", 20, oben);
      await tw(1300, (t) => { d.style.scale = 0.2 + t * 3.5; });
      hell();
      const pt = einschlag(z);
      await haltung({ av: 110, neig: 12 }, 120);
      loese(d);
      await geschoss("kf-kugel kf-genki kf-todesball", "#ff8a1f", oben, pt, 750, 100);
      blende("#ff8a1f", 500, 0.6);
      knall(pt.x, pt.y, "#ff5a1f", 250);
      beben(14, 1100);
      z.zerbrich(pt);
      triff(z, true); triff(z, true);
      await warte(700);
    };

    A.kienzan = async (z) => {
      ruf("Kienzan!");
      await haltung({ av: 178, ah: -10 }, 260);
      const oben = { x: pos.x + k.dir * 4, y: pos.y - 70 * k.skala };
      const d = ding("kf-scheibe", oben.x, oben.y);
      haengend.add(d);
      await tw(600, (t) => { d.style.scale = 0.2 + t; });
      const pt = einschlag(z);
      await haltung({ av: 80, neig: 18 }, 90);
      loese(d);
      await geschoss("kf-scheibe", "#ffd23f", oben, pt, 330);
      schnitt(pt.x, pt.y, 0, 220, "#ffe27a");
      funken(pt.x, pt.y, "#ffe27a", 12, 60);
      z.zerbrich(pt);
      triff(z, true, z.figur ? "" : "ZERSCHNITTEN");
      await warte(500);
    };

    // --- Attack on Titan ---

    A.ruestungsSturm = async (z) => {
      einschlag(z);
      ruf("RAAAH!", "rot");
      await haltung({ ...BREIT, neig: 24, av: -30, ah: -40, hock: 6 }, 300);
      const pt = einschlag(z);
      await sprintZu(pt, -20);
      for (let i = 0; i < 4; i++) staub(pos.x, pos.y, k.dir);
      knall(pt.x, pt.y, "#d9b13b", 200);
      beben(14, 900);
      z.zerbrich(pt);
      triff(z, true); triff(z, true);
      await warte(600);
    };

    A.dampfExplosion = async (z) => {
      ruf("…", "leise");
      await haltung({ ...BREIT, av: 120, ah: 120, hock: 6 }, 300);
      const m = brust();
      for (let i = 0; i < 18; i++) { dampf(m.x, m.y + zufall(-30, 30)); if (i % 3 === 0) await warte(60); }
      await warte(300);
      blende("#fff", 600, 0.75);
      knall(m.x, m.y, "#fff", 300);
      knall(m.x, m.y, "#ff5a1f", 220);
      beben(14, 1400);
      for (const e of karten()) { const r = e.getBoundingClientRect(); if (Math.hypot(r.left + r.width / 2 - m.x, r.top + r.height / 2 - m.y) < 360) kartenTreffer(e, true, ""); }
      for (const g of alle) if (g !== k && !g.ko && g !== z.figur && Math.hypot(g.pos.x - m.x, g.pos.y - m.y) < 260) g.getroffen(true, k, "");
      triff(z, true); triff(z, true);
      await warte(700);
    };

    // --- Solo Leveling / Schwert ---

    A.schwertTanz = async (z) => {
      zieh(true);
      ruf("Schwerttanz.", "leise");
      await haltung(KAMPF, 160);
      for (let i = 0; i < 5; i++) {
        nachbild(2);
        p.sichtbar = 0;
        await warte(70);
        versetzeZu(z, i % 2 ? 1 : -1);
        p.sichtbar = 1;
        await haltung({ av: i % 2 ? 160 : 15, neig: 16 }, 70);
        const w = z.punkt();
        bogen(pos.x + k.dir * 10, pos.y - 34 * k.skala, typ.farbe, k.dir, 60);
        schnitt(w.x, w.y, zufall(-70, 70), 110, typ.farbe);
        triff(z, i === 4);
        await warte(90);
      }
      await warte(400);
    };

    // ===================== Faehigkeiten-Paket 3: Fesseln, Duelle, Ultimates =====================

    // Strahlenduell: beide Strahlen treffen sich in der Mitte und druecken hin und her
    A.strahlDuell = async (z) => {
      const g = z.figur;
      if (!g || !g.fesseln || g.ko || g.formSkala > 1.2 || g.gefesselt > performance.now()) return A.kamehameha(z);
      const meine = typ.strahl || "#4db8ff", seine = g.typ.strahl || g.typ.farbe;
      einschlag(z);
      k.klang = TON.attacke("strahlDuell", (pos.x + g.pos.x) / 2);
      ruf("Strahlenduell!", "gold");
      g.fesseln(3400, "duell", k);
      await haltung({ ...BREIT, av: 92, ah: 80, neig: 6 }, 260);
      const s1 = liveStrahl(meine, 22), s2 = liveStrahl(seine, 22), mitte = ding("kf-clash", 0, 0);
      haengend.add(s1.d); haengend.add(s2.d); haengend.add(mitte);
      const hell = dunkel("#05040a", 0.45);
      const sieg = Math.random() < 0.55 + (k.lv - g.lv) * 0.05;
      try {
        await tw(2700, (t) => {
          const h1 = hand(), h2 = g.hand();
          let f = 0.5 + Math.sin(t * 38) * 0.04 + Math.sin(t * 11) * 0.08;
          if (t > 0.72) f += (sieg ? 1 : -1) * (t - 0.72) * 1.7;
          f = klemme(f, 0.04, 0.96);
          const m = { x: h1.x + (h2.x - h1.x) * f, y: h1.y + (h2.y - h1.y) * f };
          s1.setze(h1, m); s2.setze(h2, m);
          mitte.style.left = m.x + "px"; mitte.style.top = m.y + "px";
          mitte.style.scale = (1.2 + Math.sin(t * 60) * 0.25).toFixed(2);
          if (Math.random() < 0.2) funken(m.x, m.y, "#fff", 2, 50);
          if (Math.random() < 0.05) beben(3, 120);
        });
      } finally { loese(s1.d); loese(s2.d); loese(mitte); hell(); g.loesen(); }
      blende("#fff", 320, 0.7);
      beben(14, 800);
      if (sieg) {
        const w = z.punkt();
        knall(w.x, w.y, meine, 210);
        triff(z, true); triff(z, true);
        await warte(600);
      } else {
        const w = brust();
        knall(w.x, w.y, seine, 210);
        k.getroffen(true, g, "ÜBERROLLT");
        await warte(100);
      }
    };

    A.instantKamehameha = async (z) => {
      ruf("Momentane Kamehameha!");
      await haltung({ ...BREIT, av: -45, ah: -55, neig: -8 }, 220);
      const d = kugel("#4db8ff");
      await tw(600, (t) => { d.style.scale = 0.3 + t * 1.3; });
      loese(d);
      nachbild(3);
      p.sichtbar = 0;
      await warte(130);
      versetzeZu(z, z.punkt().x >= pos.x ? -1 : 1);
      p.sichtbar = 1;
      ruf("HA!", "gold");
      await haltung({ av: 92, ah: 85, neig: 10 }, 60);
      const h = hand(), pt = einschlag(z);
      strahl(h, { x: h.x + (pt.x - h.x) * 4, y: h.y + (pt.y - h.y) * 4 }, "#4db8ff", 40, 800);
      blende("#dff3ff", 300, 0.55);
      beben(12, 600);
      knall(pt.x, pt.y, "#4db8ff", 190);
      z.zerbrich(pt);
      triff(z, true); triff(z, true);
      await warte(600);
    };

    // Selbstzerstoerung: riesige Explosion, danach selbst K.O.
    A.finaleExplosion = async (z) => {
      ruf("Lebt wohl …", "leise");
      const au = aura("#ffd23f"), hell = dunkel("#0a0800", 0.6);
      await haltung({ ...BREIT, av: 120, ah: 120, neig: -10, hock: 8 }, 400);
      for (let i = 0; i < 3; i++) { sog("#ffd23f", 16, brust()); await warte(350); }
      loese(au); hell();
      const m = brust();
      banner("FINALE EXPLOSION", "#ffd23f");
      blende("#fff", 1100, 1);
      for (let i = 0; i < 3; i++) { knall(m.x, m.y, i ? "#ffd23f" : "#fff", 220 + i * 70); await warte(90); }
      beben(14, 1600);
      for (let i = 0; i < 5; i++) riss(m.x + zufall(-200, 200), m.y + zufall(-200, 100), 12000, zufall(1, 2));
      for (const e of karten()) {
        const r = e.getBoundingClientRect(), d = Math.hypot(r.left + r.width / 2 - m.x, r.top + r.height / 2 - m.y);
        if (d < 420) { kartenTreffer(e, true, ""); if (d < 220) zerbrechen(e, m.x, m.y); }
      }
      for (const g of alle) if (g !== k && !g.ko && Math.hypot(g.pos.x - m.x, g.pos.y - m.y) < 320) g.getroffen(true, k, "");
      triff(z, true);
      k.hp = 0; zeigeLeben();
      await sterben();
      throw TREFFER; // Rest der Runde auslassen
    };

    A.supernova = async (z) => {
      ruf("Supernova!");
      await haltung({ av: 178, ah: -10 }, 280);
      const oben = { x: pos.x, y: Math.max(50, pos.y - 150 * k.skala) };
      const d = ding("kf-kugel kf-genki kf-supernova", oben.x, oben.y);
      haengend.add(d);
      const hell = dunkel("#120200", 0.6);
      for (let i = 0; i < 3; i++) sog("#ff5a1f", 14, oben);
      await tw(1500, (t) => { d.style.scale = 0.2 + t * 5; });
      hell();
      const pt = einschlag(z);
      await haltung({ av: 110, neig: 14 }, 120);
      loese(d);
      await geschoss("kf-kugel kf-genki kf-supernova", "#ff5a1f", oben, pt, 900, 140);
      blende("#ff8a1f", 700, 0.8);
      knall(pt.x, pt.y, "#ff5a1f", 280);
      beben(14, 1400);
      z.zerbrich(pt);
      triff(z, true); triff(z, true); triff(z, true);
      await warte(700);
    };

    A.shiningSword = async (z) => {
      zieh(true);
      ruf("Shining Sword Attack!");
      await sprintZu(einschlag(z), 150);
      for (let i = 0; i < 6; i++) {
        await haltung({ av: i % 2 ? 160 : 10, neig: i % 2 ? -6 : 18 }, 60);
        const w = z.figur ? z.punkt() : { x: pos.x + k.dir * 24, y: pos.y + 12 };
        schnitt(w.x, w.y, zufall(-70, 70), 100, "#6fd3ff");
        triff(z, false);
      }
      await tw(260, (t) => { k.hoch = Math.sin(Math.PI * t) * 40; verschiebe(-k.dir * 4); });
      k.hoch = 0;
      const d = kugel("#ffd23f");
      await tw(380, (t) => { d.style.scale = 0.3 + t; });
      const h = hand(), pt = einschlag(z);
      loese(d);
      strahl(h, pt, "#ffd23f", 20, 600);
      knall(pt.x, pt.y, "#ffd23f", 160);
      triff(z, true);
      await warte(500);
    };

    // --- Bleach ---

    A.bakudoRikujo = async (z) => {
      const pt = einschlag(z);
      ruf("Bakudō #61: Rikujōkōrō!");
      await haltung({ av: 100, ah: -20, neig: 4 }, 220);
      for (let i = 0; i < 6; i++) {
        const w = (i / 6) * Math.PI * 2, dx = Math.cos(w) * 90, dy = Math.sin(w) * 40 - 50;
        const st = ding("kf-lichtstab", pt.x + dx, pt.y + dy);
        st.style.rotate = w + Math.PI / 2 + "rad";
        danachWeg(st, st.animate([{ opacity: 0 }, { opacity: 1, translate: `${-dx * 0.8}px ${-dy * 0.8}px` }], { duration: 300, delay: i * 40, fill: "backwards", easing: "ease-in" }));
      }
      await warte(500);
      const g = z.figur;
      if (g && g.fesseln) g.fesseln(2000, "licht", k);
      else triff(z, false, "GEFESSELT");
      blende("#fff7c2", 200, 0.3);
      await warte(700);
      ruf("Hadō #4: Byakurai.", "leise");
      await haltung({ av: 92, neig: 4 }, 120);
      const h = hand(), w = z.punkt();
      strahl(h, w, "#e8f4ff", 7, 380);
      knall(w.x, w.y, "#e8f4ff", 90);
      triff(z, true);
      await warte(500);
    };

    A.hyotenHyakkaso = async (z) => {
      zieh(true);
      const pt = einschlag(z);
      ruf("Hyōten Hyakkasō.", "leise");
      await haltung({ av: 178, ah: -10 }, 300);
      const hell = dunkel("#020812", 0.3);
      for (let i = 0; i < 12; i++) {
        geschoss("kf-eisbluete", "#e8f8ff", { x: pt.x + zufall(-90, 90), y: -20 }, { x: pt.x + zufall(-20, 20), y: pt.y + zufall(-20, 20) }, zufall(600, 900));
        await warte(50);
      }
      await warte(700);
      hell();
      const g = z.figur;
      if (g && g.fesseln) g.fesseln(2200, "eis", k);
      else if (z.el) brandmal(z.el, pt.x, pt.y, "kf-frost");
      blende("#e8f8ff", 350, 0.45);
      triff(z, true);
      await warte(900);
    };

    A.granReyCero = async (z) => {
      const cf = typ.cero || "#ff2d2d";
      einschlag(z);
      ruf("Gran Rey Cero!", "rot");
      await haltung({ ...BREIT, av: 92, ah: -20, neig: -6 }, 260);
      const d = kugel(cf), au = aura(cf), hell = dunkel("#000", 0.5);
      sog(cf, 24);
      await tw(1100, (t) => { d.style.scale = 0.3 + t * 2.6; });
      const h = hand(), pt = einschlag(z);
      loese(d); loese(au); hell();
      strahl(h, { x: h.x + (pt.x - h.x) * 3, y: h.y + (pt.y - h.y) * 3 }, cf, 56, 1100);
      blende(cf, 600, 0.6);
      beben(14, 1200);
      await warte(120);
      knall(pt.x, pt.y, cf, 240);
      z.zerbrich(pt);
      triff(z, true); triff(z, true);
      await warte(700);
    };

    // --- Naruto ---

    A.totsuka = async (z) => {
      const pt = einschlag(z);
      ruf("Totsuka no Tsurugi.", "leise");
      await haltung({ av: 150, ah: -20 }, 260);
      const sw = ding("kf-totsuka", pt.x, pt.y);
      haengend.add(sw);
      await tw(320, (t) => { sw.style.translate = `0px ${(-260 * (1 - rein(t))).toFixed(1)}px`; sw.style.opacity = t; });
      const g = z.figur;
      if (g && g.fesseln) g.fesseln(1600, "siegel", k);
      blende("#fff", 200, 0.5);
      beben(12, 600);
      triff(z, true, z.figur ? "" : "VERSIEGELT");
      await warte(900);
      knall(pt.x, pt.y, "#ff5a1f", 170);
      z.zerbrich(pt);
      triff(z, true);
      loese(sw);
      await warte(400);
    };

    A.banshoTenin = async (z) => {
      einschlag(z);
      ruf("Banshō Ten'in!");
      await haltung({ av: 92, ah: -20, neig: -4 }, 220);
      const g = z.figur;
      if (g && g.fesseln && g.formSkala < 1.2) {
        g.fesseln(1200, "zug", k);
        g.anker = null;
        const start = { ...g.pos }, ziel = { x: pos.x + k.dir * 30, y: pos.y };
        await tw(420, (t) => { g.pos.x = start.x + (ziel.x - start.x) * raus(t); g.pos.y = start.y + (ziel.y - start.y) * raus(t); });
      } else if (z.el) {
        const r = z.rect(), dx = klemme(pos.x - (r.left + r.width / 2), -60, 60);
        z.el.animate([{ translate: "0 0" }, { translate: `${dx}px 10px`, offset: 0.5 }, { translate: "0 0" }], { duration: 700, composite: "add", easing: "ease-in-out" });
        await warte(300);
      }
      await haltung({ av: 95, neig: 22 }, 70);
      const w = z.punkt();
      knall(w.x, w.y, "#b46cff", 150);
      beben(10, 400);
      triff(z, true); triff(z, true);
      await warte(500);
    };

    // --- Attack on Titan ---

    A.urschrei = async (z) => {
      ruf("AAAAAAAAAAH!!!", "rot");
      await haltung({ ...BREIT, neig: -22, av: 60, ah: 60, hock: 4 }, 300);
      const m = { x: pos.x, y: pos.y - 60 * k.skala };
      speedlines(m.x, m.y, "#ffd23f");
      const welle = ding("kf-ring kf-shinra", m.x, m.y);
      groesse(welle, 800);
      danachWeg(welle, welle.animate([{ scale: 0.02, opacity: 1 }, { scale: 1, opacity: 0 }], { duration: 900 }));
      beben(14, 1600);
      for (const g of alle) if (g !== k && !g.ko && Math.hypot(g.pos.x - pos.x, g.pos.y - pos.y) < 420) g.fesseln(1600, "angst", k);
      for (const e of karten()) kartenTreffer(e, false, "");
      triff(z, true);
      await warte(1000);
    };

    A.drehAngriff = async (z) => {
      zieh(true);
      ruf("…", "leise");
      const pt = einschlag(z);
      await sprintZu(pt, 140);
      await tw(700, (t) => { k.hoch = Math.sin(Math.PI * t) * 30; p.neig = 1440 * t; p.av = 160; p.ah = -160; });
      p.neig = q.neig = 0; k.hoch = 0;
      for (let i = 0; i < 8; i++) {
        const w = z.punkt();
        const r = ding("kf-drehring", w.x, w.y);
        groesse(r, 70);
        danachWeg(r, r.animate([{ rotate: "0turn", opacity: 1 }, { rotate: "1turn", opacity: 0 }], { duration: 200 }));
        schnitt(w.x, w.y, i * 45, 80, "#d8dce6");
        triff(z, i === 7);
        await warte(55);
      }
      await haltung(STEHEN, 150);
      await warte(300);
    };

    // --- Solo Leveling ---

    A.schattenFesseln = async (z) => {
      const pt = einschlag(z);
      ruf("Schattenfesseln.", "leise");
      await haltung({ av: 100, ah: -20 }, 220);
      const kreis = ding("kf-schattenkreis", pt.x, z.figur ? z.figur.pos.y : pt.y + 30);
      danachWeg(kreis, kreis.animate([{ scale: "0 0.3" }, { scale: "1.4 0.4", offset: 0.3 }, { opacity: 0 }], { duration: 1800 }));
      const g = z.figur;
      if (g && g.fesseln) g.fesseln(2200, "schatten", k);
      else triff(z, false, "GEBUNDEN");
      await warte(350);
      await A.dolchSturm(z);
    };

    // Mordlust: alle in der Naehe erstarren vor Angst
    A.mordlust = async (z) => {
      ruf("…", "leise");
      const au = aura("#8b0000");
      const hell = dunkel("#1a0000", 0.5);
      await haltung({ av: 20, ah: -20, neig: -4 }, 300);
      await warte(500);
      blende("#8b0000", 400, 0.35);
      beben(8, 900);
      for (const g of alle) if (g !== k && !g.ko && Math.hypot(g.pos.x - pos.x, g.pos.y - pos.y) < 300) g.fesseln(1800, "angst", k);
      triff(z, false, z.figur ? "" : "ANGST");
      await warte(800);
      loese(au); hell();
    };

    A.ameisenSchwarm = async (z) => {
      const pt = einschlag(z);
      ruf("Für den König!");
      await haltung({ ...BREIT, av: 120, ah: 120 }, 240);
      schwarm({ x: pos.x, y: pos.y - 6 }, pt, 18, "kf-ameise", 900);
      await warte(700);
      for (let i = 0; i < 6; i++) {
        const w = z.figur ? z.punkt() : irgendwoIn(z.rect());
        funken(w.x, w.y, "#b46cff", 3, 24);
        triff(z, i === 5);
        await warte(90);
      }
      await warte(400);
    };

    // Jede Attacke beginnt mit ihrem eigenen Klang (hintere Ebene leiser). Das Strahlenduell meldet sich
    // selbst, weil es ohne passenden Gegner zur Kamehameha wird.
    for (const n of Object.keys(A)) {
      if (n === "strahlDuell") continue;
      const machen = A[n];
      A[n] = (z) => { k.klang = TON.attacke(n, pos.x, k.tiefe === 0 ? 0.6 : 1); return machen(z); };
    }

    // ----- Auswahl -----

    function naechsteAttacke() {
      if (OPT.attacken) { // Testmodus: nur gewuenschte Attacken, sofern die Figur sie kann
        const eigene = [...typ.attacken, ...(typ.formAttacken || [])].filter((n) => OPT.attacken.includes(n));
        if (eigene.length) return A[einer(eigene)];
      }
      if (k.form > 0 && typ.formAttacken && (typ.formImmer || Math.random() < 0.65)) {
        if (!formBeutel.length) formBeutel = typ.formAttacken.slice().sort(() => Math.random() - 0.5);
        return A[formBeutel.pop()];
      }
      if (!beutel.length) {
        beutel = typ.attacken.slice();
        if (k.lv >= FORM_AB && typ.form) beutel.push("FORM");
        beutel.sort(() => Math.random() - 0.5);
      }
      const n = beutel.pop();
      if (n === "FORM") return k.form > 0 ? naechsteAttacke() : verwandeln;
      return A[n];
    }

    // ----- Ablauf -----

    // Gegen den Endgegner: alle zusammen, keiner kaempft mehr gegeneinander
    async function gegenBoss() {
      if (k.tiefe === 0) return wechsle(1);
      if (Math.random() < 0.2) {
        ruf(einer(["Lauft!", "Was ist DAS?!", "Unmöglich …", "Gemeinsam!", "Gib nicht auf!", "Wir sind erledigt …"]), "leise");
        return schlendern();
      }
      await stelleZu(boss);
      const z = figurZiel(boss, k);
      await warte(zufall(100, 300));
      const att = naechsteAttacke();
      await att(z);
      if (att !== verwandeln && k.form > 0 && --k.form === 0) endeForm();
      zieh(false);
      await haltung(STEHEN, 200);
      await warte(zufall(300, 900));
    }

    async function runde() {
      if (k.weg) throw STOPP; // aus der Aufstellung genommen
      if (k.tot) { p.sichtbar = 0; return tween(36e5, () => {}); } // schlaeft bis zum Ausschalten
      if (schlag) { const s = schlag; schlag = null; return rueckstoss(s); }
      if (k.gefesselt > performance.now()) return gebunden();
      if (boss && boss.da) return gegenBoss();
      if (k.tiefe === 0 && mindmapAn()) return wechsle(1);
      if (!erste && Math.random() < 0.08 && !mindmapAn() && k.formSkala === 1) return wechsle(1 - k.tiefe);

      const gegner = alle.filter((g) => g !== k && !g.ko);
      const rache = k.rache && !k.rache.ko ? k.rache : null;
      k.rache = null;
      let z;
      if (!erste && gegner.length && Math.random() < (rache ? OPT.rache : OPT.duell)) {
        const g = rache || einer(gegner);
        if (g.tiefe !== k.tiefe) await wechsle(g.tiefe);
        await stelleZu(g);
        z = figurZiel(g, k);
      } else {
        const sichtbar = karten();
        const andere = sichtbar.filter((e) => e !== letzteKarte);
        const liste = andere.length ? andere : sichtbar;
        if (!liste.length) return schlendern();
        const e = einer(liste);
        letzteKarte = e;
        const dx = Math.random() < 0.5 ? 16 : rechteck(e).width - 16;
        await bewegeZu(() => { const r = rechteck(e); return { x: r.left + klemme(dx, 8, r.width - 8), y: r.top + 1 }; });
        k.anker = { el: e, dx };
        z = kartenZiel(e, k);
      }
      erste = false; // der erste Auftritt gilt immer einer Karte
      await warte(zufall(150, 500));
      const att = naechsteAttacke();
      await att(z);
      if (att !== verwandeln && k.form > 0 && --k.form === 0) endeForm();
      if (z.figur && z.figur.ko) {
        ruf(einer(SIEG));
        await haltung({ av: 172, ah: 165, hock: 6 }, 140);
        await tw(320, (t) => { k.hoch = Math.sin(Math.PI * t) * 24; });
        k.hoch = 0;
        await warte(400);
      }
      zieh(false);
      await haltung(STEHEN, 220);
      await warte(zufall(OPT.pause[0], OPT.pause[1]));
    }

    k.leben = async function () {
      k.tiefe = k.verz == null && nr % 3 === 2 ? 0 : 1;
      betritt();
      p.sichtbar = 0;
      try {
        await tween(k.verz ?? nr * 1300, () => {}); // nacheinander auftreten (spaeter hinzugefuegte sofort)
        p.sichtbar = 1;
        for (;;) {
          try { await runde(); } catch (e) {
            if (e !== WEG && e !== TREFFER) throw e;
            aufraeumen();
            p.sichtbar = k.tot ? 0 : 1;
            if (e === WEG) await haltung(STEHEN, 150).catch((f) => { if (f !== TREFFER) throw f; });
          }
        }
      } catch (e) {
        if (e !== STOPP) console.error("Kaempfer:", e);
      }
    };

    return k;
  }

  // ---------- Endgegner (Kill-Knopf) ----------
  // Ein uebermaechtiger Gegner faellt vom Himmel, loescht innerhalb einer Minute alle Kaempfer aus und
  // zerlegt dabei die Seite. Danach sind die Kaempfer aus, bis man sie wieder einschaltet.

  const BOSS_S = 2.8;
  const TOD = ["zermalmen", "zerteilen", "laser", "packen", "meteor"];
  const ruhe = (ms) => tween(ms, () => {});

  function bossSvg() {
    return '<svg viewBox="-30 -76 60 78" width="60" height="78" aria-hidden="true"><g>' +
      '<path class="kb-umhang" d="M-6 -46L6 -46L15 -2L2 1L-6 -3L-19 -1Z"/>' +
      '<g class="kb-arm-h"><path class="kb-glied" d="M0 0L0 18"/><circle class="kb-faust" cx="0" cy="19" r="3"/></g>' +
      '<path class="kb-glied" d="M-2 -21L-8 0M2 -21L8 0"/>' +
      '<path class="kb-torso" d="M-7 -46H7L5 -20H-5Z"/>' +
      '<path class="kb-kern" d="M0 -38l3 4l-3 4l-3 -4Z"/>' +
      '<path class="kb-schulter" d="M-11 -46L-7 -51H7L11 -46L8 -41H-8Z"/>' +
      '<circle class="kb-kopf" cx="0" cy="-56" r="7"/>' +
      '<path class="kb-horn" d="M-5 -61Q-13 -66 -10 -76Q-7 -67 -2 -63ZM5 -61Q13 -66 10 -76Q7 -67 2 -63Z"/>' +
      '<path class="kb-auge" d="M1 -58l5 1.2l-5 1.4ZM-4 -58l3.5 1l-3.5 1.3Z"/>' +
      '<g class="kb-arm"><path class="kb-glied" d="M0 0L0 18"/>' +
      '<g transform="translate(0 18) rotate(-80)"><path class="kb-griff" d="M0 -4V3M-4 3H4"/><path class="kb-klinge" d="M-2.5 3L3 5L4 38L0 50L-3.5 38Z"/></g></g>' +
      "</g></svg>";
  }

  function macheBoss() {
    const d = el("div", "kf-boss");
    d.innerHTML = bossSvg();
    d.style.scale = BOSS_S;
    vorn.append(d);
    const arm = d.querySelector(".kb-arm"), armH = d.querySelector(".kb-arm-h"), bild = d.querySelector("svg");
    const b = {
      el: d, da: false, pos: { x: breite() / 2, y: boden() }, anker: null, tiefe: 1, skala: BOSS_S, formSkala: 2.2, hoch: 0, ko: false,
      dir: -1, arm: 15, armH: 20, kraft: () => 3,
      kopf: () => ({ x: b.pos.x + b.dir * 3 * BOSS_S, y: b.pos.y - b.hoch - 57 * BOSS_S }),
      hand: () => {
        const w = (b.arm * Math.PI) / 180;
        return { x: b.pos.x + b.dir * (4 + Math.sin(w) * 18) * BOSS_S, y: b.pos.y - b.hoch + (-44 + Math.cos(w) * 18) * BOSS_S };
      },
      getroffen(stark) {
        if (Math.random() < 0.6) schrift("kf-schaden" + (stark ? " gross" : ""), einer(["0", "IMMUN", "0", "KEIN SCHADEN", "…"]), b.pos.x + zufall(-40, 40), b.pos.y - b.hoch - zufall(120, 190), 900);
        d.animate([{ filter: "brightness(2)" }, { filter: "none" }], { duration: 140 });
        return false;
      },
      heben() { bossRuf("Lächerlich.", "leise"); },
      bild() {
        d.style.translate = `${(b.pos.x - 30).toFixed(1)}px ${(b.pos.y - 76 - b.hoch).toFixed(1)}px`;
        bild.style.scale = b.dir + " 1";
        arm.setAttribute("transform", `translate(4 -44) rotate(${(-b.arm).toFixed(1)})`);
        armH.setAttribute("transform", `translate(-4 -44) rotate(${(-b.armH).toFixed(1)})`);
      },
    };
    return b;
  }

  function bossRuf(text, art) {
    if (art === "rot") TON.effekt("bossRuf", boss.pos.x);
    schrift("kf-ruf boss" + (art ? " " + art : ""), text, boss.pos.x, boss.pos.y - boss.hoch - 64 * BOSS_S - 14, 1700);
  }
  function bossArm(a, ms, hinten) {
    const n = hinten ? "armH" : "arm", von = boss[n];
    return tween(ms, (t) => { boss[n] = von + (a - von) * t; }, raus);
  }
  async function bossTeleport(x) {
    knall(boss.pos.x, boss.pos.y - 100, "#1a0006", 170);
    boss.el.style.opacity = 0;
    await ruhe(240);
    boss.pos.x = klemme(x, 60, breite() - 60); boss.pos.y = boden();
    boss.el.style.opacity = 1;
    knall(boss.pos.x, boss.pos.y - 100, "#1a0006", 170);
    speedlines(boss.pos.x, boss.pos.y - 100, "#ff2d2d");
    beben(5, 300);
  }
  function kartenNahe(x, y, weit) {
    return karten().filter((e) => {
      const r = e.getBoundingClientRect();
      return Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)) < weit;
    });
  }
  function kartenAufHoehe(y) {
    return karten().filter((e) => { const r = e.getBoundingClientRect(); return y >= r.top - 24 && y <= r.bottom + 24; });
  }
  function einschlagBoss(x, y, gr) {
    knall(x, y, "#ff2d2d", gr);
    riss(x, y, 15000, gr / 130);
    for (const e of kartenNahe(x, y, gr * 0.7)) { kartenTreffer(e, true); brandmal(e, x, y, "kf-krater"); }
  }

  // Ein Kaempfer stirbt auf eine von fuenf Arten
  async function toete(k) {
    const art = einer(TOD);
    const ziel = () => ({ x: k.pos.x, y: k.pos.y - k.hoch - 30 * k.skala });
    boss.dir = k.pos.x >= boss.pos.x ? 1 : -1;
    if (art === "zermalmen") {
      bossRuf(einer(["Zerquetscht.", "Staub."]), "leise");
      await bossArm(175, 420);
      const z = ziel();
      const f = ding("kf-riesenfaust", z.x, z.y);
      await tween(380, (t) => { f.style.translate = `0px ${(-innerHeight * (1 - rein(t))).toFixed(1)}px`; });
      bossArm(-10, 120).catch(() => {});
      TON.effekt("bossStampf", z.x);
      blende("#ff0000", 220, 0.3);
      beben(14, 1000);
      einschlagBoss(z.x, z.y, 200);
      if (k.anker) zerbrechen(k.anker.el, z.x, z.y);
      const tod = k.vernichten("zermalmen");
      await ruhe(600);
      danachWeg(f, f.animate([{ opacity: 1 }, { opacity: 0, translate: "0px -60px" }], { duration: 500 }));
      await tod;
    } else if (art === "zerteilen") {
      await bossTeleport(k.pos.x - boss.dir * 110);
      boss.dir = k.pos.x >= boss.pos.x ? 1 : -1;
      bossRuf("…", "leise");
      await bossArm(178, 380);
      await ruhe(250);
      const z = ziel();
      bossArm(-30, 110).catch(() => {});
      TON.effekt("bossKlinge", z.x);
      const d = ding("kf-schnitt kf-riesig", breite() / 2, z.y);
      d.style.width = breite() * 1.4 + "px"; d.style.marginLeft = -breite() * 0.7 + "px";
      d.style.rotate = zufall(-7, 7) + "deg";
      danachWeg(d, d.animate([{ scale: "0 1" }, { scale: "1 1", offset: 0.15 }, { scale: "1 0.4", opacity: 0 }], { duration: 800 }));
      blende("#fff", 180, 0.7);
      beben(12, 700);
      for (const e of kartenAufHoehe(z.y)) { kartenTreffer(e, true, "ZERTEILT"); if (Math.random() < 0.6) zerbrechen(e, z.x, z.y); }
      await k.vernichten("zerteilen");
    } else if (art === "laser") {
      bossRuf(einer(["Verschwinde.", "Brenn."]), "leise");
      boss.el.classList.add("kb-glueht");
      await ruhe(700);
      const z = ziel();
      strahl(boss.kopf(), z, "#ff2d2d", 20, 900);
      blende("#ff2d2d", 300, 0.3);
      beben(9, 700);
      const tod = k.vernichten("verdampfen");
      for (let i = 0; i < 5; i++) {
        await ruhe(140);
        const ks = karten();
        if (!ks.length) break;
        const e = einer(ks), p2 = irgendwoIn(e.getBoundingClientRect());
        strahl(boss.kopf(), p2, "#ff2d2d", 9, 380);
        knall(p2.x, p2.y, "#ff2d2d", 80);
        kartenTreffer(e, true, "VERBRANNT");
        brandmal(e, p2.x, p2.y, "kf-brand");
      }
      boss.el.classList.remove("kb-glueht");
      await tod;
    } else if (art === "packen") {
      bossRuf("Komm her.", "leise");
      TON.effekt("bossHand", k.pos.x);
      await bossArm(95, 300);
      const z = ziel();
      const h = ding("kf-schattenhand", z.x, z.y + 34 * k.skala);
      h.innerHTML = '<svg viewBox="-30 -64 60 66" width="90" height="99"><path d="M-14 0L-16 -30L-26 -44L-22 -48L-12 -38L-12 -58L-7 -60L-5 -40L-3 -64L3 -64L4 -40L7 -60L12 -58L11 -38L18 -52L23 -49L16 -28L14 0Z"/></svg>';
      await tween(420, (t) => { h.style.translate = `0px ${(70 * (1 - raus(t))).toFixed(1)}px`; h.style.opacity = t; });
      await ruhe(250);
      h.animate([{ scale: "1 1" }, { scale: "0.55 0.7" }], { duration: 160, fill: "forwards" });
      await ruhe(150);
      beben(10, 500);
      bossRuf("Zu leicht.", "leise");
      const tod = k.vernichten("explodieren");
      await ruhe(500);
      danachWeg(h, h.animate([{ opacity: 1 }, { opacity: 0, translate: "0px 60px" }], { duration: 500 }));
      await tod;
    } else { // meteor
      bossRuf("FALLT.", "rot");
      bossArm(178, 400, true).catch(() => {});
      await bossArm(178, 400);
      const hell = dunkel("#140000", 0.5);
      let letzter = null;
      for (let i = 0; i < 9; i++) {
        const kz = karten();
        const t = i === 8 ? ziel() : kz.length && Math.random() < 0.7 ? irgendwoIn(einer(kz).getBoundingClientRect()) : { x: zufall(20, breite() - 20), y: boden() - 4 };
        const start = { x: t.x + zufall(120, 220), y: -40 };
        letzter = geschoss("kf-meteor", "#ff5a1f", start, t, 460).then(() => { if (vorn) einschlagBoss(t.x, t.y, i === 8 ? 180 : 110); });
        await ruhe(170);
      }
      await letzter;
      hell();
      await k.vernichten("explodieren");
    }
    boss.arm = 15; boss.armH = 20;
  }

  // Zwischen den Toden: Seite kaputtmachen
  async function zwischenspiel(ms) {
    const ende = performance.now() + ms;
    while (performance.now() < ende - 700) {
      const w = Math.random(), ks = karten();
      if (w < 0.28) { // Stampfen
        await tween(380, (t) => { boss.hoch = Math.sin(Math.PI * t) * 40; });
        boss.hoch = 0;
        TON.effekt("bossStampf", boss.pos.x);
        beben(13, 800);
        const welle = ding("kf-welle", boss.pos.x, boss.pos.y);
        danachWeg(welle, welle.animate([{ scale: "0.2 1", opacity: 1 }, { scale: "9 1.4", opacity: 0 }], { duration: 800, easing: "ease-out" }));
        rauch(boss.pos.x - 50, boss.pos.y - 8, 110); rauch(boss.pos.x + 50, boss.pos.y - 8, 110);
        for (const e of ks) kartenTreffer(e, false, "");
        for (const k of alle) if (!k.ko && !k.anker) k.getroffen(false, boss, "BEBEN");
      } else if (w < 0.5) { // Bruellen
        bossRuf(einer(["GRRAAAAH!", "IHR SEID NICHTS.", "Ist das alles?", "Mehr habt ihr nicht?", "KNIET."]), "rot");
        speedlines(boss.kopf().x, boss.kopf().y, "#ff2d2d");
        blende("#ff2d2d", 400, 0.15);
        beben(10, 1200);
        for (const e of ks.slice(0, 8)) kartenTreffer(e, false, "");
      } else if (w < 0.82 && ks.length) { // Klingenwelle auf eine Karte
        const e = einer(ks), pt = irgendwoIn(e.getBoundingClientRect());
        boss.dir = pt.x >= boss.pos.x ? 1 : -1;
        await bossArm(170, 260);
        bossArm(-20, 100).catch(() => {});
        TON.effekt("bossKlinge", boss.hand().x);
        bogen(boss.hand().x, boss.hand().y, "#ff2d2d", boss.dir, 160);
        await geschoss("kf-sichel kf-schwarz", "#ff2d2d", boss.hand(), pt, 260);
        einschlagBoss(pt.x, pt.y, 150);
        kartenTreffer(e, true, "ZERSTÖRT");
        zerbrechen(e, pt.x, pt.y);
        boss.arm = 15;
      } else { // woandershin
        await bossTeleport(zufall(60, breite() - 60));
      }
      await ruhe(zufall(600, 1300));
    }
    const rest = ende - performance.now();
    if (rest > 0) await ruhe(rest);
  }

  async function weltenende() {
    boss.arm = 15;
    bossRuf("Zu schwach. Alle.", "leise");
    await ruhe(1600);
    bossArm(178, 500, true).catch(() => {});
    await bossArm(178, 500);
    const hell = dunkel("#000", 0.7);
    for (let i = 0; i < 4; i++) sog_auf(boss.kopf(), 14);
    await ruhe(1300);
    banner("WELTENENDE", "#ff2d2d");
    TON.effekt("weltenende");
    blende("#fff", 1000, 1);
    beben(14, 2000);
    hell();
    for (const e of karten()) zerbrechen(e, boss.pos.x, boss.pos.y - 150, true);
    for (let i = 0; i < 10; i++) riss(zufall(20, breite() - 20), zufall(60, innerHeight - 20), 20000, zufall(1, 2.4));
    for (const e of [document.querySelector("header"), document.querySelector("main"), document.querySelector(".mindmap")]) {
      if (e && e.offsetParent !== null) {
        e.animate([{ translate: "0 0", rotate: "0deg" }, { translate: "0px 40px", rotate: zufall(-4, 4) + "deg", offset: 0.25 },
          { translate: "0px 26px", rotate: zufall(-3, 3) + "deg", offset: 0.75 }, { translate: "0 0", rotate: "0deg" }], { duration: 4200, composite: "add", easing: "ease-in-out" });
      }
    }
    await ruhe(1800);
    const s = ding("kf-blende kf-ende", 0, 0);
    s.innerHTML = "<div>Alle Kämpfer wurden ausgelöscht.</div><small>Neu starten: Schalter „Kämpfer“ oder Taste K</small>";
    s.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, fill: "forwards" });
    await ruhe(3400);
    await s.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 700, fill: "forwards" }).finished;
  }
  // Teilchen in einen Punkt saugen (ohne Figur)
  function sog_auf(z, n) {
    for (let i = 0; i < n; i++) {
      const w = zufall(0, Math.PI * 2), r = zufall(120, 260);
      const d = ding("kf-funke", z.x + Math.cos(w) * r, z.y + Math.sin(w) * r);
      d.style.setProperty("--f", "#ff2d2d");
      danachWeg(d, d.animate([{ translate: "0 0", opacity: 0 }, { opacity: 1, offset: 0.3 }, { translate: `${-Math.cos(w) * r}px ${-Math.sin(w) * r}px`, opacity: 0.2 }],
        { duration: zufall(500, 900), delay: i * 40, fill: "backwards", easing: "ease-in" }));
    }
  }

  async function endgegner(vorlauf) {
    if (boss || !vorn) return;
    endzeit = true;
    zeigeSteuerung();
    try {
      await ruhe(vorlauf);
      const b = (boss = macheBoss());
      b.hoch = innerHeight + 300;
      const hell = dunkel("#0a0000", 0.6);
      blende("#ff0000", 500, 0.3);
      banner("☠ ENDGEGNER ☠", "#ff2d2d");
      TON.effekt("bossAuftritt");
      for (const k of alle) if (!k.ko && Math.random() < 0.6) schrift("kf-ruf leise", einer(["Was …?!", "Diese Aura …", "Weg hier!", "Nein …"]), k.pos.x, k.pos.y - 98 * k.skala, 1400);
      await ruhe(1000);
      await tween(520, (t) => { b.hoch = (innerHeight + 300) * (1 - rein(t)); });
      b.hoch = 0; b.da = true;
      knall(b.pos.x, b.pos.y - 20, "#ff2d2d", 300);
      knall(b.pos.x, b.pos.y - 20, "#000", 200);
      blende("#fff", 350, 0.8);
      beben(14, 1500);
      for (let i = 0; i < 4; i++) riss(b.pos.x + zufall(-220, 220), b.pos.y - zufall(0, 360), 20000, zufall(1, 2));
      const ks = karten();
      for (const e of ks) kartenTreffer(e, true, "");
      for (let i = 0; i < 2 && ks.length; i++) zerbrechen(ks.splice(Math.floor(Math.random() * ks.length), 1)[0]);
      for (const k of alle) if (!k.ko && !k.anker) k.getroffen(true, b, "");
      hell();
      await ruhe(700);
      bossRuf("IHR SEID NICHTS.", "rot");
      await ruhe(1500);
      // Feste Frist: alle sind ~45 s nach der Landung weg (mit Auftritt und Finale unter einer Minute)
      const schluss = performance.now() + 42000;
      for (;;) {
        const uebrig = alle.filter((k) => !k.tot).length;
        if (!uebrig) break;
        if (!alle.some((k) => !k.tot && !k.ko)) { await ruhe(300); continue; }
        const frei = (schluss - performance.now()) / uebrig - 3500; // ein Tod dauert etwa 3,5 s
        if (frei > 900) await zwischenspiel(Math.min(frei, 9000));
        const lebend = alle.filter((k) => !k.tot && !k.ko);
        if (lebend.length) await toete(einer(lebend));
      }
      await weltenende();
      stopp();
      const s = $("kaempfer");
      if (s) { s.checked = false; schreib(SPEICHER, false); }
    } catch (e) {
      if (e !== STOPP) console.error("Endgegner:", e);
    }
  }

  // ---------- Mit der Maus zerstoeren ----------
  // Klick auf freie Flaeche = Faustschlag ins Fenster, Umschalt+Klick auf einen Chat = Chat zerschmettern.
  function faust(x, y) {
    SPIELER.pos.x = x; SPIELER.pos.y = y;
    knall(x, y, "#ffd23f", 120);
    riss(x, y, 12000, zufall(0.8, 1.4));
    for (const e of kartenNahe(x, y, 90)) {
      const r = e.getBoundingClientRect(), drin = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
      kartenTreffer(e, drin, "");
      if (drin) brandmal(e, x, y, "kf-krater");
    }
    for (const k of alle) if (!k.ko && Math.hypot(k.pos.x - x, k.pos.y - k.hoch - 30 * k.skala - y) < 90) k.getroffen(true, SPIELER, "");
    if (boss && boss.da && Math.abs(boss.pos.x - x) < 90 && y > boss.pos.y - 220) boss.getroffen(true);
  }
  document.addEventListener("click", (e) => {
    if (!vorn || e.button !== 0) return;
    const t = e.target;
    if (!t.closest || t.closest(".kf-figur, .kf-kill, .kf-schalter")) return;
    const karte = t.closest(".karte, .ruhig-zeile, .mm-knoten");
    if (e.shiftKey && karte) {
      e.preventDefault(); e.stopPropagation();
      faust(e.clientX, e.clientY);
      kartenTreffer(karte, true, "ZERSCHMETTERT");
      zerbrechen(karte, e.clientX, e.clientY);
      return;
    }
    if (karte || mindmapAn() || t.closest("a, button, input, textarea, select, summary, label, details > summary, header, .kopf")) return;
    faust(e.clientX, e.clientY);
  }, true);

  // ---------- Ein/Aus und Aufstellung ----------

  // Fuer die Auswahl im Kopf: Anzeigename je Figur, gruppiert nach Serie
  const SERIEN = [
    ["Bleach", { ichigo: "Ichigo", byakuya: "Byakuya", toshiro: "Tōshirō", renji: "Renji", kenpachi: "Kenpachi", rukia: "Rukia",
      urahara: "Urahara", aizen: "Aizen", grimmjow: "Grimmjow", ulquiorra: "Ulquiorra" }],
    ["Naruto", { naruto: "Naruto", uchiha: "Itachi", sasuke: "Sasuke", kakashi: "Kakashi", gaara: "Gaara", tsunade: "Tsunade",
      jiraiya: "Jiraiya", pain: "Pain" }],
    ["Dragon Ball Z", { goku: "Goku", vegeta: "Vegeta", gohan: "Gohan", piccolo: "Piccolo", frieza: "Freezer", trunks: "Trunks" }],
    ["Attack on Titan", { spaeher: "Eren", hauptmann: "Levi", gepanzert: "Gepanzerter Titan", kolossal: "Kolossaler Titan" }],
    ["Solo Leveling", { jaeger: "Jinwoo", schwertjaegerin: "Hae-in", ameisenkoenig: "Ameisenkönig" }],
  ];
  const NAME = Object.assign({}, ...SERIEN.map(([, n]) => n));
  const typVon = (id) => TYPEN.find((t) => t.id === id);
  let naechsteNr = 0;

  function gemerkteAuswahl() {
    if (!OPT.speichern) return null;
    const g = lies(SPEICHER_AUSWAHL, null);
    return Array.isArray(g) ? g.map(typVon).filter(Boolean).slice(0, MAX_KAEMPFER) : null;
  }
  function merkeAuswahl() {
    if (OPT.speichern && vorn) schreib(SPEICHER_AUSWAHL, alle.map((k) => k.typ.id));
  }
  function zufallsTypen(n, ohne) {
    const frei = TYPEN.filter((t) => !ohne.includes(t));
    const liste = (frei.length >= n ? frei : TYPEN).slice().sort(() => Math.random() - 0.5);
    return liste.slice(0, n);
  }
  function waehleTypen() {
    if (OPT.typen) return OPT.typen.map(typVon).filter(Boolean);
    const g = gemerkteAuswahl();
    if (g && g.length) return g;
    return zufallsTypen(klemme(OPT.anzahl, 1, TYPEN.length), []);
  }

  function start() {
    if (vorn) return;
    gen++;
    vorn = el("div", "kf-ebene");
    hinten = el("div", "kf-ebene kf-hinten");
    for (const e of [hinten, vorn]) { e.setAttribute("aria-hidden", "true"); document.body.append(e); }
    document.body.classList.add("kf-an");
    alle = waehleTypen().map((typ, nr) => erschaffe(typ, nr));
    naechsteNr = alle.length;
    for (const k of alle) k.leben();
    anfordern();
    zeigeTon();
    zeigeSteuerung();
  }

  function stopp() {
    if (!vorn) return;
    merkeLevel();
    gen++;
    for (const s of [...schritte]) s(0); // laufende Aktionen sauber beenden
    schritte.clear();
    vorn.remove(); hinten.remove();
    document.body.classList.remove("kf-an");
    vorn = hinten = null; alle = [];
    boss = null; endzeit = false;
    zeigeTon();
    male.length = 0;
    const kb = $("kaempfer-kill");
    if (kb) kb.disabled = false;
    zeigeSteuerung();
  }

  // Waehrend des Endgegners ist die Aufstellung gesperrt
  const gesperrt = () => !!(boss || endzeit);

  function einschalten() {
    if (vorn) return;
    start();
    const s = $("kaempfer");
    if (s) { s.checked = true; schreib(SPEICHER, true); }
  }

  // Eine Figur kommt sofort dazu (laeuft vom Rand herein)
  function fuegeHinzu(typ) {
    if (!vorn || gesperrt() || alle.length >= MAX_KAEMPFER) return;
    const k = erschaffe(typ, naechsteNr++);
    k.verz = 0;
    alle.push(k);
    k.leben();
    schrift("kf-ruf gold", (NAME[typ.id] || typ.id) + " betritt die Arena!", breite() / 2, 90, 1600);
  }
  // Eine Figur verlaesst die Arena (Rauchwolke)
  function entferne(k) {
    if (!k || gesperrt()) return;
    k.weg = true; k.tot = true; k.ko = true; k.lauf++;
    alle = alle.filter((g) => g !== k);
    for (const g of alle) if (g.rache === k) g.rache = null;
    if (k.figur.isConnected && k.figur.style.opacity !== "0") rauch(k.pos.x, k.pos.y - 30 * k.skala, 70);
    k.figur.remove();
  }
  function setzeAnzahl(n) {
    n = klemme(n | 0, 1, MAX_KAEMPFER);
    if (gesperrt()) return;
    einschalten();
    while (alle.length > n) entferne(alle[alle.length - 1]);
    const neu = zufallsTypen(n - alle.length, alle.map((k) => k.typ));
    for (const t of neu) fuegeHinzu(t);
    merkeAuswahl();
    zeigeSteuerung();
  }

  // Kopfleiste: Anzahl und Auswahl einzelner Figuren
  const anzahlFeld = $("kaempfer-anzahl"), plusFeld = $("kaempfer-plus");
  function option(wert, text) { const o = el("option", null, text); o.value = wert; return o; }
  function zeigeSteuerung() {
    const n = vorn ? alle.length : (gemerkteAuswahl() || []).length || OPT.anzahl;
    if (anzahlFeld) {
      if (!anzahlFeld.options.length) for (let i = 1; i <= MAX_KAEMPFER; i++) anzahlFeld.append(option(String(i), i + " Kämpfer"));
      anzahlFeld.value = String(klemme(n, 1, MAX_KAEMPFER));
      anzahlFeld.disabled = gesperrt();
    }
    if (plusFeld) {
      const kopf = option("", "＋ Kämpfer wählen …");
      const gruppen = [kopf];
      if (vorn && alle.length) {
        const g = el("optgroup"); g.label = "Im Kampf – wählen zum Entfernen";
        alle.forEach((k, i) => g.append(option("weg:" + i, "✕ " + (NAME[k.typ.id] || k.typ.id) + " (Lv " + k.lv + ")")));
        gruppen.push(g);
      }
      for (const [serie, namen] of SERIEN) {
        const g = el("optgroup"); g.label = serie;
        for (const [id, name] of Object.entries(namen)) if (typVon(id)) g.append(option("neu:" + id, name));
        gruppen.push(g);
      }
      plusFeld.replaceChildren(...gruppen);
      plusFeld.value = "";
      plusFeld.disabled = gesperrt();
    }
  }
  if (anzahlFeld) anzahlFeld.addEventListener("change", () => setzeAnzahl(+anzahlFeld.value));
  if (plusFeld) {
    // Liste beim Aufklappen auffrischen (Level aendern sich laufend)
    plusFeld.addEventListener("pointerdown", () => { if (plusFeld.value === "") zeigeSteuerung(); });
    plusFeld.addEventListener("change", () => {
      const [art, wert] = plusFeld.value.split(":");
      if (art === "neu") {
        einschalten();
        if (alle.length >= MAX_KAEMPFER) entferne(alle[0]); // voll: der Dienstaelteste geht
        fuegeHinzu(typVon(wert));
      } else if (art === "weg") {
        entferne(alle[+wert]);
        if (!alle.length) { const s = $("kaempfer"); if (s && s.checked) s.click(); }
      }
      merkeAuswahl();
      zeigeSteuerung();
    });
  }

  // Ton: Lautsprecher-Knopf (Taste M) und Lautstaerke, beides wird gemerkt
  const tonKnopf = $("kaempfer-ton"), lautFeld = $("kaempfer-laut");
  const gemerkterTon = (OPT.speichern && lies(SPEICHER_TON, null)) || {};
  const tonStand = {
    an: typeof gemerkterTon.an === "boolean" ? gemerkterTon.an : OPT.ton,
    laut: Number.isFinite(gemerkterTon.laut) ? klemme(gemerkterTon.laut, 0, 100) : 65,
  };
  function zeigeTon() {
    TON.lautstaerke((tonStand.laut / 100) ** 2); // quadratisch: fuehlt sich gleichmaessig an
    TON.schalte(tonStand.an && !!vorn);
    if (lautFeld) { lautFeld.value = String(tonStand.laut); lautFeld.disabled = !tonStand.an; }
    if (!tonKnopf) return;
    tonKnopf.textContent = tonStand.an ? "🔊" : "🔇";
    tonKnopf.setAttribute("aria-pressed", String(tonStand.an));
    tonKnopf.classList.toggle("kf-wartet", TON.wartet);
    tonKnopf.title = TON.wartet ? "Ton ist an – einmal irgendwo ins Fenster klicken, dann gibt der Browser ihn frei" : `Ton ${tonStand.an ? "aus" : "an"}schalten (Taste M)`;
  }
  function setzeTon(neu) {
    Object.assign(tonStand, neu);
    if (OPT.speichern) schreib(SPEICHER_TON, tonStand);
    zeigeTon();
  }
  TON.beiWechsel = zeigeTon;
  if (tonKnopf) {
    // Blinkt der Knopf noch (Browser hat den Ton nicht freigegeben), gibt die erste Bedienung ihn nur frei
    let warWartend = false;
    for (const art of ["pointerdown", "keydown"]) addEventListener(art, () => { warWartend = TON.wartet; }, true);
    tonKnopf.addEventListener("click", () => {
      if (warWartend && tonStand.an) { warWartend = false; return; }
      setzeTon({ an: !tonStand.an });
    });
    addEventListener("keydown", (e) => {
      if (e.key.toLowerCase() !== "m" || e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
      if (e.target.closest && e.target.closest("input:not([type=range], [type=checkbox]), textarea, select, [contenteditable]")) return;
      tonKnopf.click();
    });
  }
  if (lautFeld) lautFeld.addEventListener("input", () => setzeTon({ laut: +lautFeld.value }));

  addEventListener("pagehide", () => { if (vorn) merkeLevel(); });

  const schalter = $("kaempfer");
  const an = OPT.immer || lies(SPEICHER, !matchMedia("(prefers-reduced-motion: reduce)").matches);
  if (schalter) {
    schalter.checked = an;
    schalter.addEventListener("change", () => {
      schreib(SPEICHER, schalter.checked);
      if (schalter.checked) start(); else stopp();
    });
    // Taste K schaltet um (nicht beim Tippen in Feldern)
    addEventListener("keydown", (e) => {
      if (e.key.toLowerCase() !== "k" || e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
      if (e.target.closest && e.target.closest("input:not([type=range], [type=checkbox]), textarea, select, [contenteditable]")) return;
      schalter.click();
    });
  }
  // Kill: Endgegner rufen (schaltet die Kaempfer dafuer notfalls erst ein)
  const kill = $("kaempfer-kill");
  if (kill) {
    kill.addEventListener("click", () => {
      if (boss || endzeit) return;
      const warAus = !vorn;
      if (warAus) { start(); if (schalter) schalter.checked = true; }
      kill.disabled = true;
      endzeit = true; // sperrt sofort die Aufstellung
      zeigeSteuerung();
      endgegner(warAus ? alle.length * 1300 + 1200 : 300);
    });
  }
  if (an) start(); else { zeigeTon(); zeigeSteuerung(); }
})();
