# Chat-Arena

Ein kleines lokales Dashboard für **Claude Code**: Es zeigt alle laufenden Chats auf deinem PC, wer gerade
arbeitet, wie viele Agenten laufen und welche Chats auf eine Antwort von dir warten. Und weil das allein zu
vernünftig wäre, laufen Strichmännchen im Anime-Stil über die Chat-Karten und prügeln sich mit Getsuga Tenshō,
Rasengan, Kamehameha und Co. – bis du auf **☠ Kill** drückst.

*English summary below.*

> Inoffizielles Hobby-Projekt. Keine Verbindung zu Anthropic. Die Kämpfer sind eine Fan-Hommage an Bleach,
> Naruto, Dragon Ball Z, Attack on Titan und Solo Leveling – eigene Strichzeichnungen, keine Verbindung zu den
> Rechteinhabern.

## Schnellstart

Voraussetzungen: Windows 10/11, [Node.js](https://nodejs.org) ab Version 18, Claude Code (CLI oder Desktop-App).
Keine npm-Pakete nötig.

```powershell
git clone https://github.com/<dein-name>/chat-arena.git
cd chat-arena
node server.js
```

Dann http://127.0.0.1:8797/ öffnen. Bequemer: Doppelklick auf **`Chat-Arena.cmd`** – startet den Server
unsichtbar im Hintergrund und öffnet ein schmales Edge-App-Fenster. Ein zweiter Doppelklick öffnet nur ein
neues Fenster. Beenden über „Beenden“ oben rechts.

- Autostart mit Windows: `powershell -ExecutionPolicy Bypass -File autostart-einrichten.ps1`
- Verknüpfung auf dem Desktop: `... autostart-einrichten.ps1 -Desktop`
- Wieder entfernen: `... -Entfernen` (mit `-Desktop` für die Desktop-Verknüpfung)
- Anderer Port: Umgebungsvariable `CHAT_ARENA_PORT` bzw. `start.ps1 -Port 9000`

**Nur ansehen, ohne Claude Code:** http://127.0.0.1:8797/demo.html zeigt erfundene Chats mit einem
All-out-Fight (gut für Screenshots und Videos).

## Was angezeigt wird

| Bereich | Bedeutung |
|---|---|
| **Braucht dich** (rot) | Chat wartet auf dich: offene Frage, Plan-Freigabe, Freigabe/Eingabe, oder der Turn endete blockiert mit Frage |
| **Braucht dich** (gelb) | Chat hat am Ende eine Frage gestellt, ist aber nicht blockiert |
| **Arbeiten** (grün) | Chat arbeitet gerade – mit aktuellem Schritt der Aufgabenliste und letztem Werkzeug |
| **Arbeiten** (violett) | Chat selbst ruht, aber seine Agenten/Workflows oder ein Hintergrundbefehl laufen noch |
| **Ruhig** | Offene Chats ohne Arbeit und ohne Frage, mit der letzten Kurzfassung |

- ◆ Zahl = laufende Agenten des Chats (Subagenten und Workflow-Agenten), aufklappbar.
- Klick auf den Titel oder ↗ öffnet den Chat in der Claude-Desktop-App. × blendet eine Rückfrage aus, bis der
  Chat eine neue stellt.
- Fenstertitel zeigt die Zahl der Rückfragen; optional Windows-Benachrichtigung bei neuer Rückfrage.
- **Mind-Map:** Umschalter „Liste / Mind-Map“ – Ordner → Chats → Unter-Chats → Workflows → Agenten als Baum.
  Ziehen/Mausrad = verschieben/zoomen, Doppelklick = Chat öffnen.
- Aktualisiert sich alle 2 Sekunden. Bei „weniger Bewegung“ in Windows bleiben Animationen aus.

## Die Kämpfer

Schalter **⚔ Kämpfer** oben rechts oder Taste **K**.

- **31 Figuren** mit eigenen Outfits aus SVG-Teilen (Haare, Mäntel, Uniformen, Schwerter, Masken), rund
  **75 Attacken** – von Senbonzakura über Amaterasu und Shinra Tensei bis Final Flash, 3D-Manöver und Arise.
- **Verwandlungen** ab Level 2 (Bankai, Bijū-Modus, Susanoo, Super-Saiyajin, Titan, …) und **Beschwörungen**
  (Kröte, Schattensoldaten, Ritter).
- **Aufstellung:** im Kopf „N Kämpfer“ (1–15) wählen, oder über „＋ Kämpfer wählen …“ gezielt eine Figur (nach
  Serie sortiert) dazuholen bzw. eine laufende entfernen. Wirkt sofort und wird gemerkt.
- **Fesseln und Duelle:** Bakudō-Lichtstäbe, Eisblock, Schattenfesseln, Totsuka-Siegel, Heranziehen, Urschrei und
  Mordlust (alle erstarren vor Angst). Beim **Strahlenduell** drücken zwei Strahlen gegeneinander, der Verlierer wird
  überrollt. Dazu Ultimates wie Finale Explosion, Supernova, Gran Rey Cero und Levis Drehangriff.
- **Passive Fähigkeiten:** Regeneration (Piccolo, Tsunade, Titanen), Konter nach einem Block (Byakuya, Aizen, Kenpachi,
  Levi, …), Gaaras Sandschild.
- Lebensbalken, Ausweichen, Blocken, K.O., **Level** (bleiben im localStorage).
- **Ton:** jede Attacke hat ihren eigenen Klang, dazu Einschläge, Klingen, Strahlen, Glas, Verwandlungen und Endgegner. Alles
  wird live im Browser erzeugt (Web Audio) – keine Tondateien, keine Aufnahmen aus den Serien. 🔊 im Kopf oder Taste **M**,
  daneben die Lautstärke. Der Browser gibt Ton erst nach einem Klick ins Fenster frei, bis dahin blinkt 🔊.
- Zwei Ebenen: vor und hinter den Karten.
- Das Fenster darf leiden: Beben, Blitze, Glasrisse, Brandflecken auf den Chats, Chats zerspringen in Scherben
  (und bauen sich wieder auf – an den echten Daten ändert sich nie etwas).
- **Mit der Maus:** Klick auf freie Fläche = Faustschlag ins Fenster, **Umschalt+Klick auf einen Chat** =
  Chat zerschmettern, Klick auf eine Figur = Schlag.
- **☠ Kill:** ruft einen übermächtigen Endgegner, der alle Kämpfer in unter einer Minute auslöscht und die Seite
  zerlegt. Danach sind die Kämpfer aus, bis du sie wieder einschaltest.

Demo per Adresse steuern: `demo.html?anzahl=12`, `demo.html?typen=goku,vegeta,ichigo`, `demo.html?level=5`,
nur bestimmte Attacken: `demo.html?typen=goku,vegeta&attacke=strahlDuell` (Namen siehe `TYPEN` in `public/kaempfer.js`).

**Leistung:** ein einziger `requestAnimationFrame`-Takt für alles; steht komplett, wenn das Fenster minimiert
oder verdeckt ist. Bewegung nur über translate/scale/rotate/opacity (Grafikkarte). Bei sehr vielen gleichzeitigen Effekten werden
Kleinteile automatisch ausgedünnt.

## Woher die Daten kommen (nur lesen)

- `~\.claude\sessions\<pid>.json` – laufende Claude-Prozesse (Titel, busy/idle)
- `%LOCALAPPDATA%\Claude-Data\…\claude-code-sessions\…\local_*.json` – Desktop-App: Titel, archiviert, Modell,
  Kurzfassung nach dem Turn
- `~\.claude\projects\<projekt>\<id>.jsonl` – Transkript (inkrementell gelesen): offene Fragen, Aufgabenliste,
  letztes Werkzeug
- `…\<id>\subagents\` – Agenten und Workflow-Journale

Das sind interne, nicht dokumentierte Dateien von Claude Code. Ändert ein Update deren Aufbau, zeigt das
Dashboard ggf. weniger an – dann `lib/sammeln.js` anpassen.

## Sicherheit und Datenschutz

- Läuft nur lokal: Der Server hört ausschließlich auf `127.0.0.1`, prüft den Host-Header (gegen DNS-Rebinding)
  und sendet nichts ins Internet.
- Liest nur, schreibt nichts in Claude-Dateien. Einzige Aktion: einen Chat per `claude://`-Link in der
  Desktop-App öffnen (ID wird streng geprüft, POST nur mit JSON und Header `X-Chat-Arena: 1`).
- Strenge Content-Security-Policy (`script-src 'self'`, `style-src 'self'`), Chat-Texte werden nur als Text
  eingesetzt.

## Dateien

- `server.js` – HTTP-Server (Node, keine Abhängigkeiten)
- `lib/sammeln.js` – liest und bewertet alle Quellen
- `public/` – Oberfläche: `index.html`, `app.js`, `app.css`, `mindmap.js`, Kämpfer in `kaempfer.js`/`kaempfer.css`,
  Klänge in `kaempfer-ton.js`,
  Demo in `demo.html`/`demo.js`
- `start.ps1`, `Chat-Arena.cmd` – Start (Server versteckt + Edge-App-Fenster)
- `autostart-einrichten.ps1` – Autostart- bzw. Desktop-Verknüpfung

---

## English summary

**Chat-Arena** is a small local dashboard for Claude Code on Windows. It lists all running chats, shows which
ones are working, how many agents they run and which ones are waiting for your answer (list or mind-map view).
On top, 31 anime-style stick figures (75 attacks, beam clashes, binding spells, passives) fight across the chat cards with over-the-top effects – screen shake,
cracked glass, shattering cards, synthesised sound effects (no samples) – and a **☠ Kill** button summons an overpowered final boss that wipes them all
out within a minute.

Run `node server.js` (Node 18+, no dependencies) and open http://127.0.0.1:8797/, or double-click
`Chat-Arena.cmd`. A demo with made-up chats is at `/demo.html`. Everything runs locally on 127.0.0.1 and only
reads Claude Code's local files. The UI is in German.

Unofficial fan project, not affiliated with Anthropic or the rights holders of the referenced anime series.
MIT licensed.
