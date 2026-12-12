"use strict";

// Klaenge der Kaempfer: alles wird live mit Web Audio erzeugt, es gibt keine Tondateien und keine
// Aufnahmen aus den Serien. kaempfer.js ruft nur attacke(name), effekt(name) und schalte() auf.
//
// Ein Klang ist eine Liste von Schichten. Schicht:
//   w     "sine" | "square" | "sawtooth" | "triangle" | "rausch"
//   f     Tonhoehe in Hz als Verlauf [von, (ueber,) bis]; bei "rausch" die Mitte des Filters
//   d     Dauer in s, l Lautstaerke 0..1, t Start in s, a Einschwingzeit, h Anteil, der voll gehalten wird
//   filt  Filterart (Rauschen: bandpass), ff Filterverlauf bei Toenen, q Filterguete
//   vib   [Hz, Cent] Tonhoehe wackelt, zit [Hz, Tiefe 0..1] Lautstaerke zittert, zerr true = verzerrt
//
// Browser geben Ton erst nach einer Bedienung der Seite frei (Klick/Taste); bis dahin bleibt es still.

(function () {
  const z = (a, b) => a + Math.random() * (b - a);
  const reihe = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).flat();

  // ---------- Bausteine ----------

  const ton = (w, f, d, l, mehr) => ({ w, f: [].concat(f), d, l, ...mehr });
  const rausch = (f, d, l, mehr) => ({ w: "rausch", f: [].concat(f), d, l, ...mehr });

  // Einschlag: tiefer Absturz plus dumpfes Rauschen
  const wumms = (f, d, l, t = 0) => [
    ton("sine", [f, f * 0.28], d, l, { t, a: 0.003 }),
    rausch([f * 9, f * 1.5], d * 0.8, l * 0.6, { t, a: 0.002, filt: "lowpass" }),
  ];
  // Luftzug
  const zisch = (f0, f1, d, l, t = 0) => [rausch([f0, f1], d, l, { t, a: d * 0.35, q: 1.6 })];
  // Stahl auf Stahl / Klinge
  const klinge = (f, d, l, t = 0) => [
    ...[1, 1.48, 2.13, 2.9].map((m, i) => ton("triangle", f * m, d * (1 - i * 0.17), (l * 0.5) / (i + 1), { t, a: 0.002 })),
    rausch([7500, 3500], 0.09, l * 0.6, { t, a: 0.002, filt: "highpass" }),
  ];
  // Aufladen: Ton und Rauschen steigen an
  const laden = (f0, f1, d, l, w = "sawtooth", t = 0) => [
    ton(w, [f0, f1], d, l * 0.55, { t, a: d * 0.7, h: 0.8, ff: [f0 * 3, f1 * 5], zit: [17, 0.5] }),
    ton("sine", [f0 / 2, f1 / 2], d, l * 0.6, { t, a: d * 0.6, h: 0.8 }),
    rausch([f0 * 4, f1 * 6], d, l * 0.3, { t, a: d * 0.8, h: 0.9, q: 2 }),
  ];
  // Energiestrahl
  const strahlen = (f, d, l, t = 0) => [
    ton("sawtooth", [f * 1.6, f, f * 0.8], d, l * 0.5, { t, a: 0.02, h: 0.6, ff: [f * 16, f * 5], vib: [23, 45] }),
    ton("sine", [f, f * 0.5], d, l * 0.8, { t, a: 0.01, h: 0.6 }),
    rausch([2600, 900], d, l * 0.5, { t, a: 0.02, h: 0.5, q: 0.8 }),
  ];
  // Elektrisches Knistern
  const knistern = (d, l, f = 3200, t = 0) => [
    ton("sawtooth", [92, 70], d, l * 0.35, { t, a: 0.01, h: 0.7, ff: [2400, 1300], zit: [47, 0.9] }),
    ...reihe(Math.max(3, Math.round(d * 22)), () => rausch(f * z(0.6, 1.7), z(0.015, 0.05), l * z(0.5, 1), { t: t + z(0, d * 0.9), a: 0.001, q: 1.2 })),
  ];
  // Vogelgezwitscher aus Strom
  const zwitschern = (d, l, f = 2600) => reihe(Math.round(d * 26), (i) => ton("square", [f * z(0.8, 1.5), f * z(1.1, 1.9)], 0.035, l * z(0.15, 0.4), { t: i / 26, a: 0.003, ff: [6000, 6000] }));
  // Feuer
  const feuer = (d, l, t = 0) => [
    rausch([300, 900, 350], d, l, { t, a: d * 0.2, h: 0.4, filt: "lowpass", zit: [11, 0.5] }),
    ...reihe(Math.round(d * 14), () => rausch(z(1500, 4200), 0.02, l * z(0.2, 0.6), { t: t + z(0, d), a: 0.001, q: 3 })),
  ];
  // Eis: glitzernde hohe Toene
  const eis = (n, d, l, t = 0) => [
    ...reihe(n, (i) => ton("sine", z(2100, 5200), z(0.18, 0.5), l * z(0.15, 0.4), { t: t + (i / n) * d, a: 0.002 })),
    rausch([6000, 9500], d, l * 0.25, { t, a: d * 0.4, filt: "highpass" }),
  ];
  // Glas
  const glas = (n, l, streu = 0.25) => [
    rausch([5200, 2800], 0.12, l, { a: 0.001, filt: "highpass" }),
    ...reihe(n, () => ton("triangle", z(1700, 6200), z(0.06, 0.28), l * z(0.15, 0.45), { t: z(0, streu), a: 0.001 })),
  ];
  // Glocke / Gong
  const glocke = (f, d, l, t = 0) => [1, 2.01, 2.76, 5.4].map((m, i) => ton("sine", f * m, d / (1 + i * 0.5), l / (1 + i * 1.3), { t, a: 0.004 }));
  // Klangflaeche aus mehreren Toenen
  const flaeche = (toene, d, l, t = 0, hell = 1400) => toene.flatMap((f) => [-7, 7].map((v) =>
    ton("sawtooth", f, d, (l * 0.6) / toene.length, { t, a: d * 0.35, h: 0.6, ff: [hell * 0.4, hell], verst: v })));
  // Grollen
  const grollen = (d, l, f = 90, t = 0) => [
    rausch([f, f * 2.2, f], d, l * 1.6, { t, a: d * 0.3, h: 0.6, filt: "lowpass", zit: [9, 0.5] }),
    ton("sine", [f * 0.6, f * 0.45], d, l * 0.8, { t, a: d * 0.3, h: 0.6 }),
  ];
  // Gebruell: verzerrter Saegezahn mit wackelnder Tonhoehe
  const gebruell = (f, d, l, t = 0) => [
    ton("sawtooth", [f * 0.8, f * 1.35, f * 0.7], d, l * 0.5, { t, a: 0.06, h: 0.6, ff: [700, 1300, 500], vib: [27, 90], zerr: true }),
    ton("sawtooth", [f * 1.21, f * 1.9, f], d, l * 0.25, { t, a: 0.08, h: 0.6, ff: [1100, 2100, 700], vib: [19, 120], zerr: true }),
    rausch([700, 1200, 500], d, l * 0.35, { t, a: 0.05, h: 0.5, q: 1.5 }),
  ];
  // Sand / Koerner
  const sand = (d, l, t = 0) => [rausch([2600, 4200, 1800], d, l, { t, a: d * 0.3, h: 0.5, q: 0.7, zit: [31, 0.7] }), ...grollen(d, l * 0.4, 110, t)];
  // Schlagserie
  const serie = (n, abstand, fn) => reihe(n, (i) => fn(i * abstand, i));
  const tonfolge = (noten, abstand, d, l, w = "triangle") => noten.map((f, i) => ton(w, f, d, l, { t: i * abstand, a: 0.005 }));
  // Rueckwaerts-Sog (Dimension, Anziehen)
  const ansaugen = (f0, f1, d, l, t = 0) => [
    rausch([f0, f1], d, l, { t, a: d * 0.92, q: 1.2 }),
    ton("sine", [f1 * 0.25, f0 * 0.12], d, l * 0.7, { t, a: d * 0.9 }),
  ];

  // ---------- Auftakt je Attacke (der Einschlag kommt ueber die Effekte dazu) ----------

  const ATTACKEN = {
    // Bleach
    hieb: () => [...klinge(1500, 0.25, 0.4), ...zisch(900, 3200, 0.22, 0.5, 0.12)],
    wirbelHieb: () => serie(4, 0.11, (t, i) => zisch(700 + i * 200, 2600 + i * 300, 0.16, 0.5, t)),
    getsuga: () => [...laden(110, 300, 0.55, 0.5), ...klinge(950, 0.5, 0.35), ...zisch(400, 2600, 0.5, 0.6, 0.45)],
    hollowCero: () => [...gebruell(120, 0.5, 0.4), ...laden(70, 420, 0.95, 0.6, "square")],
    senbonzakura: () => [...glocke(1320, 1.2, 0.18), ...eis(16, 1.1, 0.28, 0.2), ...zisch(1800, 5200, 1.2, 0.35, 0.3)],
    senkei: () => [...flaeche([220, 277, 330], 1.8, 0.4, 0, 1800), ...serie(7, 0.12, (t) => klinge(z(1100, 1900), 0.35, 0.22, t + 0.3))],
    hyorinmaru: () => [...eis(12, 0.8, 0.35), ...gebruell(170, 0.9, 0.3, 0.25), ...zisch(900, 5000, 0.9, 0.4, 0.2)],
    ryusenka: () => [...klinge(1700, 0.4, 0.35), ...eis(14, 0.6, 0.45, 0.15)],
    zabimaru: () => serie(6, 0.075, (t, i) => klinge(620 + i * 90, 0.14, 0.4, t)),
    hikotsu: () => [...serie(5, 0.08, (t) => klinge(480, 0.16, 0.35, t)), ...laden(130, 520, 0.6, 0.5, "sawtooth", 0.2)],
    byakurai: () => [ton("sine", [700, 2600], 0.28, 0.35, { a: 0.1 }), ...knistern(0.3, 0.35, 4200, 0.15)],
    sokatsui: () => [...laden(260, 700, 0.4, 0.45, "triangle"), ...feuer(0.6, 0.5, 0.2)],
    kurohitsugi: () => [...flaeche([55, 58, 82], 1.6, 0.8, 0, 500), ...grollen(1.5, 0.45, 60), ...glocke(98, 1.6, 0.35, 0.2)],
    kenpachiSchlag: () => [...gebruell(95, 0.45, 0.45), ...klinge(420, 0.6, 0.5, 0.2)],
    sodeNoShirayuki: () => [...glocke(1760, 1.6, 0.2), ...glocke(2349, 1.4, 0.13, 0.15), ...eis(14, 1, 0.3, 0.2)],
    benihime: () => [...klinge(1250, 0.35, 0.35), ton("sawtooth", [900, 240], 0.45, 0.35, { t: 0.1, a: 0.02, ff: [4000, 900], vib: [14, 60] })],
    kyokaSuigetsu: () => [...tonfolge([1568, 1480, 1245, 1175, 988], 0.11, 0.8, 0.16, "sine"), ...glas(8, 0.35, 0.8)],
    desgarron: () => serie(5, 0.06, (t, i) => [...zisch(3800 - i * 350, 800, 0.2, 0.5, t), ton("sawtooth", [600 - i * 50, 150], 0.18, 0.2, { t, ff: [2500, 600] })]),
    lanzaRelampago: () => [...knistern(0.8, 0.45, 2600), ton("sawtooth", [140, 880], 0.75, 0.3, { a: 0.5, ff: [600, 3600] })],
    bakudoRikujo: () => serie(6, 0.06, (t, i) => glocke(880 * Math.pow(1.122, i), 0.6, 0.2, t)),
    hyotenHyakkaso: () => [...glocke(1175, 2, 0.16), ...eis(22, 1.6, 0.35, 0.2), ...zisch(3000, 7000, 1.5, 0.2, 0.2)],
    granReyCero: () => [...grollen(1.1, 0.5, 70), ...laden(55, 620, 1.1, 0.8, "square"), ...knistern(0.9, 0.2, 1800, 0.2)],
    // Naruto
    rasengan: () => [rausch([900, 2600], 0.9, 0.5, { a: 0.4, h: 0.8, q: 2.5, zit: [24, 0.8] }), ton("sine", [320, 640], 0.9, 0.3, { a: 0.4, h: 0.8, vib: [24, 80] })],
    rasenshuriken: () => [rausch([1800, 5200], 1.2, 0.45, { a: 0.5, h: 0.8, q: 3, zit: [33, 0.9] }), ton("sawtooth", [880, 1760], 1.2, 0.14, { a: 0.6, h: 0.8, vib: [33, 70], ff: [3000, 6000] })],
    kageBunshin: () => serie(4, 0.09, (t) => [rausch([1300, 350], 0.2, 0.55, { t, a: 0.004, q: 0.7 }), ton("sine", [420, 130], 0.12, 0.3, { t })]),
    kuchiyose: () => [rausch([1200, 250], 0.4, 0.6, { a: 0.005, q: 0.6 }), ...grollen(0.8, 0.5, 70, 0.1), ton("square", [95, 70, 120], 0.5, 0.35, { t: 0.45, a: 0.02, ff: [500, 900, 400], zit: [34, 0.8] })],
    chidori: () => [...zwitschern(0.9, 0.5), ...knistern(0.9, 0.35, 4600)],
    kirin: () => [...grollen(1.6, 0.6, 55), ...knistern(1.2, 0.3, 2200, 0.4), ...gebruell(80, 0.8, 0.4, 0.8)],
    amaterasu: () => [...glocke(146, 1.3, 0.3), ton("sine", [1900, 1250], 0.3, 0.2, { a: 0.02 }), ...feuer(1.1, 0.6, 0.25)],
    tsukuyomi: () => [...flaeche([110, 116.5, 164.8], 1.7, 0.6, 0, 900), ...tonfolge([1245, 1175, 932], 0.35, 0.9, 0.12, "sine")],
    katon: () => [rausch([500, 2400], 0.35, 0.4, { a: 0.28 }), ...feuer(1, 0.85, 0.25)],
    susanooPfeil: () => [...flaeche([73, 110, 147], 1, 0.55, 0, 1100), ton("sawtooth", [160, 520], 0.6, 0.3, { t: 0.1, a: 0.5, ff: [500, 2500] }), ...zisch(1200, 4200, 0.25, 0.6, 0.7)],
    kamui: () => [...ansaugen(3600, 300, 0.95, 0.55), ton("sine", [880, 110], 0.95, 0.35, { vib: [7, 250], a: 0.2 })],
    sabaku: () => [...sand(1.1, 0.5)],
    sandTsunami: () => [...sand(1.7, 0.65), ...grollen(1.7, 0.5, 60)],
    chakraFaust: () => [...laden(160, 420, 0.4, 0.45, "triangle"), ...wumms(150, 0.3, 0.5, 0.38)],
    shinraTensei: () => [...ansaugen(2600, 180, 0.5, 0.45), ...wumms(70, 1, 0.9, 0.48), ...glocke(82, 1.5, 0.3, 0.48)],
    chibakuTensei: () => [...grollen(1.9, 0.6, 50), ...ansaugen(1800, 120, 1.7, 0.4), ...flaeche([65, 98], 1.8, 0.4, 0, 500)],
    totsuka: () => [...flaeche([147, 220, 294], 1.1, 0.4, 0, 1600), ...klinge(560, 1.1, 0.45, 0.25), ...feuer(0.7, 0.35, 0.3)],
    banshoTenin: () => [...ansaugen(3000, 250, 0.6, 0.6), ton("sine", [90, 260], 0.6, 0.5, { a: 0.5 })],
    // Dragon Ball
    kamehameha: () => [...laden(130, 620, 1.15, 0.7, "triangle"), ton("sine", [520, 1040], 1.15, 0.2, { a: 0.9, vib: [9, 60] })],
    kaioken: () => [...gebruell(150, 0.4, 0.3), ...laden(90, 260, 0.5, 0.7), ...feuer(0.6, 0.35)],
    momentan: () => [ton("square", [1400, 2800], 0.07, 0.2, { ff: [5000, 5000] }), ton("sine", [2800, 350], 0.2, 0.35, { t: 0.06 }), ...zisch(5000, 1200, 0.18, 0.5, 0.05)],
    genkiDama: () => [...flaeche([196, 247, 294, 392], 1.9, 0.5, 0, 2200), ton("sine", [196, 588], 1.9, 0.3, { a: 1.5, vib: [6, 40] })],
    galickGun: () => [...laden(170, 740, 0.9, 0.7), ...knistern(0.8, 0.18, 2400, 0.1)],
    finalFlash: () => [...laden(98, 780, 1.3, 0.8), ...knistern(1.1, 0.3, 3600, 0.2), ...grollen(1.2, 0.4, 80)],
    bigBang: () => [ton("sine", [240, 960], 0.55, 0.5, { a: 0.45 }), ton("square", [960, 960], 0.1, 0.16, { t: 0.5, ff: [2600, 2600] }), ...zisch(600, 3000, 0.5, 0.3)],
    masenko: () => [...laden(240, 880, 0.7, 0.6, "square"), ...glocke(660, 0.6, 0.12, 0.1)],
    makankosappo: () => [...knistern(0.9, 0.3, 5000), ton("sawtooth", [220, 1320], 0.95, 0.3, { a: 0.7, vib: [16, 160], ff: [1200, 5000] })],
    todesStrahl: () => [ton("sine", [1600, 3100], 0.16, 0.35, { a: 0.1 }), ton("square", [3100, 700], 0.2, 0.22, { t: 0.16, ff: [6000, 1800] })],
    todesBall: () => [...grollen(1.4, 0.45, 60), ton("sine", [70, 200], 1.4, 0.6, { a: 1.1, vib: [5, 90] }), ...knistern(1.1, 0.16, 1700, 0.2)],
    kienzan: () => [ton("sawtooth", [700, 1500], 0.85, 0.24, { a: 0.4, h: 0.8, vib: [38, 90], ff: [2500, 6000] }), rausch([3200, 6500], 0.85, 0.3, { a: 0.4, h: 0.8, q: 4, zit: [38, 0.8] })],
    strahlDuell: () => [...strahlen(120, 2.9, 0.55, 0.2), ...strahlen(171, 2.9, 0.4, 0.2), ...knistern(2.7, 0.22, 3000, 0.3), ton("sine", [80, 190], 2.9, 0.45, { t: 0.2, a: 2.3 })],
    instantKamehameha: () => [...laden(160, 700, 0.6, 0.65, "triangle"), ton("sine", [2800, 350], 0.2, 0.4, { t: 0.75 }), ...zisch(5000, 1200, 0.18, 0.5, 0.75)],
    finaleExplosion: () => [...laden(60, 900, 1.5, 0.9), ...grollen(1.5, 0.6, 55), ...knistern(1.3, 0.35, 2800, 0.2), ...gebruell(130, 1, 0.3, 0.5)],
    supernova: () => [...grollen(1.9, 0.6, 50), ...feuer(1.6, 0.45, 0.2), ton("sawtooth", [49, 147], 1.8, 0.5, { a: 1.4, ff: [200, 1400] })],
    shiningSword: () => [...glocke(1480, 0.7, 0.2), ...serie(6, 0.09, (t, i) => klinge(1200 + i * 130, 0.16, 0.35, t + 0.2))],
    // Attack on Titan
    odm: () => [rausch([4200, 2600], 0.35, 0.5, { a: 0.01, h: 0.6, q: 0.8 }), ton("sawtooth", [300, 1250], 0.5, 0.14, { t: 0.1, a: 0.1, vib: [45, 60], ff: [2200, 4200] }), ...klinge(1900, 0.2, 0.35)],
    donnerspeer: () => [rausch([900, 3200], 0.6, 0.55, { a: 0.05, h: 0.6, q: 0.7 }), ton("sawtooth", [220, 520], 0.55, 0.25, { ff: [1200, 2600], vib: [50, 40] })],
    titanFaust: () => [...gebruell(75, 0.5, 0.55), ...zisch(200, 900, 0.5, 0.7, 0.1)],
    titanStampf: () => [...grollen(0.6, 0.6, 60), ...zisch(150, 500, 0.5, 0.6)],
    ruestungsSturm: () => [...serie(5, 0.13, (t) => wumms(95, 0.14, 0.55, t)), ...klinge(260, 0.5, 0.35)],
    dampfExplosion: () => [rausch([1400, 5500], 1.1, 0.7, { a: 0.7, h: 0.8, q: 0.6 }), ...grollen(1.1, 0.45, 75)],
    urschrei: () => [...gebruell(115, 1.5, 0.95), ...gebruell(172, 1.3, 0.45, 0.06)],
    drehAngriff: () => serie(7, 0.085, (t, i) => [...zisch(1400 + i * 260, 4200, 0.12, 0.45, t), ...(i % 2 ? klinge(2100, 0.1, 0.25, t) : [])]),
    // Solo Leveling
    arise: () => [...flaeche([55, 82.4, 110], 1.8, 0.75, 0, 650), ...gebruell(62, 0.9, 0.35, 0.2), ...glocke(73, 1.9, 0.35, 0.5)],
    igris: () => [...glocke(110, 1, 0.3), ...klinge(700, 0.8, 0.45, 0.2), ...flaeche([73, 110], 1, 0.35, 0, 700)],
    herrscher: () => [...flaeche([49, 73.5, 98, 147], 1.7, 0.8, 0, 900), ...ansaugen(1600, 120, 1, 0.35)],
    dolchSturm: () => serie(8, 0.055, (t) => [...zisch(2400, 5200, 0.09, 0.4, t), ...klinge(z(1900, 2700), 0.09, 0.24, t)]),
    schattenTausch: () => [...ansaugen(2400, 300, 0.3, 0.5), ton("sine", [420, 70], 0.4, 0.6, { t: 0.28 }), rausch([900, 200], 0.35, 0.35, { t: 0.28 })],
    schwertTanz: () => serie(6, 0.1, (t, i) => [...klinge([1175, 1319, 1480, 1760, 1976, 2349][i], 0.35, 0.28, t), ...zisch(1500, 4000, 0.1, 0.25, t)]),
    schattenFesseln: () => [...ansaugen(900, 150, 0.6, 0.45), ...serie(4, 0.09, (t) => [ton("sawtooth", [90, 190], 0.2, 0.35, { t: t + 0.2, ff: [400, 900] })])],
    mordlust: () => [...serie(3, 0.5, (t) => [...wumms(62, 0.2, 0.8, t), ...wumms(52, 0.24, 0.6, t + 0.17)]), ...flaeche([58, 61.5], 1.7, 0.5, 0, 400)],
    ameisenSchwarm: () => [ton("sawtooth", [190, 260, 170], 1.2, 0.3, { a: 0.25, h: 0.7, vib: [28, 160], ff: [1300, 2300, 1100], zit: [52, 0.7] }), ton("sawtooth", [283, 350, 250], 1.2, 0.2, { a: 0.3, h: 0.7, vib: [35, 190], ff: [1800, 2800, 1500], zit: [61, 0.7] })],
  };

  // ---------- Klaenge der einzelnen Effekte ----------
  // o = Angaben des Effekts, z. B. { gr } Groesse, { ms } Dauer, { dick } Strahlbreite

  const EFFEKTE = {
    knall: (o) => { const g = Math.min((o.gr || 100) / 100, 3); return [...wumms(150 / Math.sqrt(g + 0.2), 0.18 + g * 0.22, 0.3 + g * 0.2), ...(g > 1.6 ? grollen(0.5 + g * 0.3, 0.3, 60, 0.05) : [])]; },
    rauch: () => [rausch([1400, 320], 0.26, 0.4, { a: 0.006, q: 0.7 })],
    strahl: (o) => strahlen(Math.max(70, 260 - (o.dick || 10) * 4), Math.min((o.ms || 400) / 1000, 1.3), 0.3 + Math.min((o.dick || 10) / 60, 0.5)),
    schnitt: () => [...zisch(5200, 1500, 0.13, 0.4), ...klinge(z(1500, 2300), 0.14, 0.2)],
    bogen: () => zisch(700, 2800, 0.2, 0.4),
    geschoss: (o) => zisch(o.gr > 60 ? 220 : 900, o.gr > 60 ? 700 : 2600, Math.min((o.ms || 300) / 1000, 0.9), 0.35),
    schwarm: (o) => (o.ameise ? [ton("sawtooth", [210, 290], 0.7, 0.25, { a: 0.2, vib: [31, 170], ff: [1500, 2400], zit: [55, 0.7] })] : [...zisch(2600, 5600, Math.min((o.ms || 800) / 1000, 1.2), 0.22), ...eis(5, 0.6, 0.14)]),
    schlange: (o) => (o.kette ? serie(5, 0.06, (t) => klinge(z(560, 760), 0.1, 0.3, t)) : zisch(500, 2600, 0.6, 0.4)),
    flammen: (o) => feuer(Math.min((o.ms || 700) / 1000, 1.2), 0.45),
    blitz: (o) => knistern(Math.min((o.ms || 300) / 1000, 0.9), 0.5),
    sog: () => ansaugen(700, 2600, 0.5, 0.2),
    riss: () => glas(4, 0.22, 0.1),
    zerbrechen: () => [...wumms(120, 0.2, 0.35), ...glas(16, 0.5, 0.5)],
    karte: (o) => (o.stark ? [...wumms(130, 0.22, 0.45), rausch([2200, 700], 0.1, 0.3, { a: 0.001 })] : [ton("triangle", [320, 140], 0.08, 0.3), rausch(1400, 0.05, 0.2, { a: 0.001 })]),
    treffer: (o) => (o.stark ? [...wumms(170, 0.24, 0.6), rausch([2600, 600], 0.12, 0.45, { a: 0.001 })] : [...wumms(230, 0.1, 0.4), rausch(1800, 0.05, 0.25, { a: 0.001 })]),
    block: () => [...klinge(980, 0.4, 0.5), ...wumms(200, 0.1, 0.3)],
    sandschild: () => [...sand(0.35, 0.45), ...wumms(130, 0.15, 0.4)],
    ausweichen: () => [...zisch(4200, 900, 0.14, 0.45), ton("sine", [1500, 500], 0.1, 0.12)],
    ko: () => [ton("square", [440, 60], 0.7, 0.22, { ff: [1800, 300], vib: [8, 50] }), ...wumms(90, 0.35, 0.55, 0.45)],
    stufe: () => tonfolge([523, 659, 784, 1047], 0.08, 0.35, 0.2),
    verwandeln: () => [...laden(65, 520, 1.05, 0.8), ...grollen(1.2, 0.5, 60)],
    verwandelt: (o) => [...wumms(75, 1, 0.9), ...flaeche([147, 220, 294, 440], 1.4, 0.5, 0, 2600), ...(o.blitz ? knistern(0.7, 0.4) : []), ...(o.titan ? gebruell(78, 1.2, 0.6, 0.35) : [])],
    "fessel-eis": () => [...eis(10, 0.35, 0.4), ...glas(5, 0.25, 0.15)],
    "fessel-licht": () => glocke(1320, 0.8, 0.25),
    "fessel-schatten": () => [ton("sawtooth", [70, 170], 0.5, 0.4, { ff: [300, 800], a: 0.1 })],
    "fessel-siegel": () => [...glocke(330, 0.9, 0.3), ...feuer(0.3, 0.2)],
    "fessel-angst": () => [...wumms(60, 0.2, 0.6), ...wumms(50, 0.22, 0.45, 0.18)],
    // Endgegner
    bossAuftritt: () => [...flaeche([41, 43.6, 61.7], 2.4, 1, 0, 700), ...serie(3, 0.5, (t) => glocke(55, 1.6, 0.4, t)), ...grollen(2.2, 0.5, 45)],
    bossRuf: () => gebruell(58, 1.3, 0.9),
    bossKlinge: () => [...klinge(340, 0.9, 0.5), ...zisch(300, 2400, 0.35, 0.7)],
    bossStampf: () => [...wumms(60, 0.9, 1), ...grollen(1, 0.5, 45)],
    bossHand: () => [...ansaugen(900, 110, 0.5, 0.5), ...flaeche([49, 52], 0.8, 0.5, 0, 400)],
    meteor: () => [...zisch(2600, 300, 0.45, 0.5), ...feuer(0.4, 0.3)],
    vernichten: () => [...wumms(110, 0.45, 0.8), rausch([900, 180], 0.4, 0.5, { a: 0.002, q: 0.8, zit: [26, 0.8] })],
    weltenende: () => [...wumms(45, 2.6, 1), ...grollen(3, 0.9, 40), ...glas(26, 0.5, 1.4), ...flaeche([32.7, 49, 65.4], 3, 0.8, 0, 600)],
  };
  // Mindestabstand gleicher Effekte in ms, damit Trefferserien nicht zu Brei werden
  const ABSTAND = { karte: 60, treffer: 45, knall: 55, riss: 90, sog: 260, rauch: 90, schnitt: 45, bogen: 60, flammen: 250, schwarm: 200, geschoss: 50, zerbrechen: 80, strahl: 40, blitz: 70, ausweichen: 60, meteor: 100 };
  // Feinabgleich: kurze, helle Klaenge anheben, lange tiefe zuruecknehmen (Standard 1)
  const PEGEL = {
    hieb: 2.2, wirbelHieb: 1.9, senbonzakura: 1.5, ryusenka: 1.6, zabimaru: 1.7, hyotenHyakkaso: 1.5, chidori: 1.9, momentan: 1.6, dolchSturm: 1.8,
    schwertTanz: 1.9, drehAngriff: 1.6, shiningSword: 1.9, kyokaSuigetsu: 1.5, desgarron: 1.4, sodeNoShirayuki: 1.5, benihime: 1.4, katon: 1.4,
    byakurai: 1.5, todesStrahl: 1.5, rasenshuriken: 1.3, senkei: 1.3, bakudoRikujo: 1.3, totsuka: 1.3, kageBunshin: 1.3,
    strahlDuell: 0.7, finaleExplosion: 0.75, urschrei: 0.75, granReyCero: 0.8, shinraTensei: 0.9, sandTsunami: 0.7,
    knall: 1.6, treffer: 1.8, karte: 1.1, block: 2, schnitt: 1.6, bogen: 1.5, zerbrechen: 2, riss: 1.4, rauch: 1.2, schlange: 1.5, ausweichen: 1.6,
    stufe: 1.6, vernichten: 1.6, bossKlinge: 1.8, strahl: 0.6, verwandeln: 0.75, sog: 0.8, "fessel-licht": 1.3, "fessel-eis": 1.3,
  };
  const pegelVon = (name) => PEGEL[name] || 1;
  const WICHTIG = new Set(["verwandeln", "verwandelt", "ko", "bossAuftritt", "bossRuf", "bossStampf", "bossKlinge", "bossHand", "vernichten", "weltenende"]);

  // ---------- Ausgabe ----------

  const MAX_STIMMEN = 22, MAX_WICHTIG = 34, MAX_QUELLEN = 260; // gleichzeitig klingende Klaenge / Tonquellen
  let ctx = null, ausgang = null; // ausgang = { ein, hall, laut, rauschen, kurve }
  let an = false, laut = 0.5, stimmen = 0, quellen = 0;
  const offen = new Set(), zuletzt = new Map();

  function baueAusgang(c) {
    const ein = c.createGain(), presse = c.createDynamicsCompressor(), stark = c.createGain(), hall = c.createGain(), raum = c.createConvolver();
    presse.threshold.value = -16; presse.ratio.value = 9; presse.attack.value = 0.003; presse.release.value = 0.2;
    ein.gain.value = 0.55;
    hall.gain.value = 0.22;
    // Nachhall: ausklingendes Rauschen
    const n = Math.round(c.sampleRate * 1.6), echo = c.createBuffer(2, n, c.sampleRate);
    for (let s = 0; s < 2; s++) { const d = echo.getChannelData(s); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2); }
    raum.buffer = echo;
    const rauschen = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), r = rauschen.getChannelData(0);
    for (let i = 0; i < r.length; i++) r[i] = Math.random() * 2 - 1;
    const kurve = new Float32Array(257);
    for (let i = 0; i < 257; i++) kurve[i] = Math.tanh(((i - 128) / 128) * 4);
    ein.connect(presse); ein.connect(hall); hall.connect(raum); raum.connect(presse); presse.connect(stark); stark.connect(c.destination);
    return { ein, laut: stark, rauschen, kurve };
  }

  function verlauf(param, werte, t, d) {
    param.setValueAtTime(Math.max(werte[0], 1), t);
    for (let i = 1; i < werte.length; i++) param.exponentialRampToValueAtTime(Math.max(werte[i], 1), t + (d * i) / (werte.length - 1));
  }

  // Baut eine Schicht und gibt ihre Hauptquelle zurueck (Nebenquellen enden mit ihr)
  function schicht(c, aus, s, t0, ziel) {
    const t = t0 + (s.t || 0), d = Math.max(s.d, 0.02), a = Math.min(s.a ?? 0.01, d * 0.95);
    const halt = Math.max(a, d * (s.h || 0)), ende = t + d;
    const neben = [];
    let pegel = s.l;
    const welle = (hz) => { const o = c.createOscillator(); o.frequency.value = hz; neben.push(o); return o; };
    let quelle, letzter;
    if (s.w === "rausch") {
      quelle = c.createBufferSource();
      quelle.buffer = aus.rauschen; quelle.loop = true;
      const f = c.createBiquadFilter();
      f.type = s.filt || "bandpass"; f.Q.value = s.q ?? 0.9;
      verlauf(f.frequency, s.f, t, d);
      quelle.connect(f); letzter = f;
      // Ein schmales Band laesst nur wenig vom Rauschen durch: passend verstaerken, damit l ueberall gleich laut wirkt
      const mitte = Math.sqrt(Math.max(...s.f) * Math.min(...s.f));
      const band = f.type === "highpass" ? c.sampleRate / 2 - mitte : f.type === "lowpass" ? mitte : mitte / f.Q.value;
      pegel *= Math.min(0.55 * Math.sqrt(c.sampleRate / 2 / Math.max(band, 40)), 5);
    } else {
      quelle = c.createOscillator();
      quelle.type = s.w;
      if (s.verst) quelle.detune.value = s.verst;
      verlauf(quelle.frequency, s.f, t, d);
      if (s.vib) { const v = welle(s.vib[0]), g = c.createGain(); g.gain.value = s.vib[1]; v.connect(g).connect(quelle.detune); }
      letzter = quelle;
      if (s.zerr) { const v = c.createWaveShaper(); v.curve = aus.kurve; letzter.connect(v); letzter = v; }
      if (s.ff) { const f = c.createBiquadFilter(); f.type = "lowpass"; f.Q.value = s.q ?? 1; verlauf(f.frequency, s.ff, t, d); letzter.connect(f); letzter = f; }
    }
    if (s.zit) {
      const g = c.createGain(), v = welle(s.zit[0]), tiefe = c.createGain();
      g.gain.value = 1 - s.zit[1] / 2; tiefe.gain.value = s.zit[1] / 2;
      v.connect(tiefe).connect(g.gain); letzter.connect(g); letzter = g;
    }
    const huelle = c.createGain(), g = huelle.gain;
    g.setValueAtTime(0.0001, t);
    g.linearRampToValueAtTime(pegel, t + a);
    if (halt > a) g.setValueAtTime(pegel, t + halt);
    g.exponentialRampToValueAtTime(0.0001, ende);
    letzter.connect(huelle).connect(ziel);
    if (s.w === "rausch") quelle.start(t, Math.random() * 1.5); else quelle.start(t);
    for (const n of neben) { n.start(t); n.stop(ende + 0.02); }
    quelle.stop(ende + 0.02);
    return { quelle, neben, ende };
  }

  const bereit = () => an && ctx && ctx.state === "running" && !document.hidden;

  // Spielt Schichten ab; gibt { aus(ms) } zum vorzeitigen Ausblenden zurueck
  function spiele(teile, staerke, x, wichtig) {
    if (stimmen >= (wichtig ? MAX_WICHTIG : MAX_STIMMEN) || quellen + teile.length > MAX_QUELLEN) return null;
    const g = ctx.createGain(), seite = ctx.createStereoPanner();
    g.gain.value = staerke;
    seite.pan.value = x == null ? 0 : Math.max(-0.8, Math.min(0.8, (x / innerWidth) * 1.6 - 0.8));
    g.connect(seite).connect(ausgang.ein);
    const t0 = ctx.currentTime + 0.005;
    const alle = teile.map((s) => schicht(ctx, ausgang, s, t0, g));
    stimmen++; quellen += alle.length;
    const stimme = {
      aus(ms) {
        if (!offen.has(stimme)) return;
        const t = ctx.currentTime, d = (ms ?? 120) / 1000;
        g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t);
        g.gain.linearRampToValueAtTime(0, t + d);
        for (const s of alle) for (const q of [s.quelle, ...s.neben]) q.stop(t + d + 0.02);
        setTimeout(fertig, d * 1000 + 60); // auch Schichten, die noch gar nicht begonnen haben
      },
    };
    const fertig = () => {
      if (!offen.delete(stimme)) return;
      stimmen--; quellen -= alle.length;
      seite.disconnect();
    };
    offen.add(stimme);
    let rest = alle.length;
    for (const s of alle) s.quelle.onended = () => { if (!--rest) fertig(); };
    return stimme;
  }

  // ---------- nach aussen ----------

  // Kontext anlegen/wecken bzw. schlafen legen (aus, oder Fenster verdeckt: kein Stromverbrauch)
  let schlafZeit = 0;
  const schlafen = () => { if (ctx && ctx.state === "running") ctx.suspend().catch(() => {}); };
  function wecken() {
    clearTimeout(schlafZeit);
    if (document.hidden) return schlafen();
    if (!an) { schlafZeit = setTimeout(schlafen, 2000); return; } // erst Ausblenden und Nachhall zu Ende klingen lassen
    if (!ctx) {
      const Kontext = window.AudioContext;
      if (!Kontext) return;
      ctx = new Kontext({ latencyHint: "interactive" });
      ausgang = baueAusgang(ctx);
      ausgang.laut.gain.value = laut;
      ctx.addEventListener("statechange", () => { if (T.beiWechsel) T.beiWechsel(); });
    }
    if (ctx.state !== "running") ctx.resume().catch(() => {});
  }
  document.addEventListener("visibilitychange", wecken);
  // Erste Bedienung der Seite gibt den Ton frei
  for (const art of ["pointerdown", "click", "keydown"]) addEventListener(art, () => { if (an && (!ctx || ctx.state !== "running")) wecken(); }, true);

  const T = (window.KaempferTon = {
    beiWechsel: null,
    get wartet() { return an && !(ctx && ctx.state === "running"); }, // an, aber vom Browser noch nicht freigegeben
    schalte(ein) { an = !!ein; if (!an) T.stille(); wecken(); },
    lautstaerke(v) {
      laut = Math.max(0, Math.min(1, v));
      if (ausgang) ausgang.laut.gain.setTargetAtTime(laut, ctx.currentTime, 0.03);
    },
    attacke(name, x, staerke) {
      if (!bereit() || !ATTACKEN[name]) return null;
      return spiele(ATTACKEN[name](), (staerke ?? 1) * pegelVon(name), x, true);
    },
    effekt(name, x, o) {
      if (!bereit() || !EFFEKTE[name]) return null;
      const jetzt = performance.now();
      if (jetzt - (zuletzt.get(name) ?? -1e9) < (ABSTAND[name] || 30)) return null;
      const s = spiele(EFFEKTE[name](o || {}), pegelVon(name), x, WICHTIG.has(name));
      if (s) zuletzt.set(name, jetzt);
      return s;
    },
    stille() { for (const s of [...offen]) s.aus(80); },
    // Zum Pruefen: Namen und ein Klang als fertig gerechneter Puffer (ohne Lautsprecher)
    namen: () => ({ attacken: Object.keys(ATTACKEN), effekte: Object.keys(EFFEKTE) }),
    zustand: () => ({ an, laut, stimmen, quellen, kontext: ctx ? ctx.state : "keiner" }),
    async rechne(name, o) {
      const teile = (ATTACKEN[name] || EFFEKTE[name])(o || {});
      const lang = Math.max(...teile.map((s) => (s.t || 0) + s.d));
      const c = new OfflineAudioContext(2, Math.ceil(44100 * (lang + 0.5)), 44100);
      const aus = baueAusgang(c);
      const g = c.createGain();
      g.gain.value = pegelVon(name);
      g.connect(aus.ein);
      for (const s of teile) schicht(c, aus, s, 0.005, g);
      return c.startRendering();
    },
  });
})();
