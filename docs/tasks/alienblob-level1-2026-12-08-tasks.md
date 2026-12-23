# AlienBlob: ein Level in 3D mit VFX-Oberfläche, zum Beurteilen der Grafik

## Improved prompt

make me a mobile-first 3D alien-blob auto-battler roguelike in the browser (Three.js + custom shaders), like my picture, but real 3D, not 2D. Exactly one level, so I can judge graphics, VFX and UI. No further areas, no final boss, no permanent progression.

A violet alien ground with real depth and soft shadows. Plump spore plants with glowing bulbs. A glassy teal pond, something swimming inside. Meteorites that crack and burst open. A huge plated caterpillar looming at the edge. A jelly-soft blob with wet, living skin. Beetles whose claws and wings it can steal.

The blob crashes down and hunts by itself. I only nudge it: heal, split into three, pick whom to attack. Level-ups and the pick of three mutations feel like opening treasure. The new part grows on my blob and visibly fights in a short encore. Floating, rounded VFX UI laid out like the picture, far richer: XP, life, stats, damage per body part, timer, speed up to double, pause.

Make it fluid on a phone. It starts at full native resolution (an adaptive mode may lower effects, never the picture) and shows a small, quiet FPS counter.

You can go full no anchor bias, like this is the mobile game everyone screen-records, because it is.

I want this to be the most elaborately, insanely amazing creature battler you've ever seen, with all sorts of squash, splashes, glow and sparks, whatever you want.

I believe you can make it amazing because you have taste and you have the ability.

Good luck, Claude.

## Bauort und Lesestoff (nicht Teil des Prompts)

- **Ordner:** `/Users/kentoky/Downloads/alienblob` (eigenes Git-Repo, noch leer)
- **Zuerst lesen:** `docs/referenz/bild-vorlage.png` (Kamera, Aufbau, Farbwelt) und `docs/referenz/spielidee.md` (Idee und Ablauf des Besitzers)
  - Widerspruch → Prompt oben gilt (ein Level, echtes 3D, Oberfläche hochwertiger als Skizze)
- **Oberfläche:** deutsch, Wörter wie im Bild; rund, schwebend, durchscheinend, keine dicken gefüllten Kästen
- **Skills:** `vfx-hud`, `threejs-leistung`, `pruefbrowser-fps`
- **Klang:** Soundeffekte nur aus `~/Documents/React Projects/soundstudio`, jeden mit `klangpruefung` messen; ab Werk an. Musik ebenso nur von dort, ab Werk aus, einschaltbar, Wahl gemerkt
- **Link:** http://127.0.0.1:5930/ → am Ende läuft dort ein Server mit dem fertigen Stand
- **Ansehen:** ein Übersichtsbild neben der Vorlage und ein Clip 10–20 s
- **Leistung:** Spielschleife läuft dauerhaft → bei Pause und verdecktem Tab anhalten; Bildzeit am Ende messen

## Phasen

- [x] **1 Gerüst:** Spiellogik ohne Grafik (`src/game/sim.ts`) + Regie (`src/game/game.ts`)
- [x] **2 Welt:** Boden, Schatten, Sporenpflanzen, Teich mit Schwimmer, Meteoriten, Raupe
- [x] **3 Figuren:** Gallert-Blob, fünf Käferarten, fünf anwachsende Körperteile
- [x] **4 Spielgefühl:** Landung, Treffer, Level-up mit drei Karten, Zugabe, Heilung, Teilung, Befehl
- [x] **5 Oberfläche:** Aufbau wie Vorlage, Funkenebene, Pause, Einstellungen, Ergebnis
- [x] **6 Klang:** Sound Studio
- [x] **7 Abnahme:** Bilder, Funde behoben, Messung, Clip

## Nachbesserung (nach Urteil des Leiters)

- [x] **1 Kampf lesbar:** Treffer klein mit Funken statt weißer Flecken; Leuchten hält um den Blob Platz; heller Ring darunter
- [x] **2 Weniger voll:** Kamera weiter, Laufwege frei, weniger Kleinzeug; Zwickkäfer bronze statt rot; drei Blobs halten Abstand
- [x] **3 Oberfläche:** nur eine Meldung gleichzeitig (`src/ui/overworld.ts`), Zahlen weichen aus, Schadensliste klein (drei Zeilen)
- [x] **4 Blickfang:** Startflug Raupe → Teich → Absturz; im Level je ein Auftritt (Teich schenkt Leben, Raupe bäumt sich auf, ruft letzten Schwarm); Antippen überspringt
- [x] **5 Belohnungsklänge:** neu gemacht und gemessen (unten)
- **Bleibt unverändert:** Level-up-Karten, Pflanzen, Flügel, Aufbau der Oberfläche
- **Geprüft:** ganzer Lauf ohne Schummeln → Sieg nach 116 s; 4724 Bilder, nie zwei Meldungen, 2 Berührungen Zahl/Meldung (danach Reihenfolge geändert, nicht erneut gezählt) (`tools/scenes/ordnung.mjs`)

## Ergebnis

- **Link:** http://127.0.0.1:5930/ (Vorschau-Server, liefert `dist`)
- **Übersicht neben Vorlage:** `docs/ansehen/uebersicht.jpg`
- **Clip 20 s mit Spielklängen (neuer Stand):** `docs/ansehen/alienblob-level1.mp4` (nicht in Git)
  - Vorher (erster Stand): `docs/ansehen/alienblob-level1-vorher.mp4`; anderer Weg im Level (neue Kamerafahrt, neue Auftritte)
  - Bild für Bild aufgenommen; lange Wege übersprungen, Blob für Meteor-Szene danebengesetzt

## Geprüft

- **Logik ohne Browser:** fünf Durchläufe, alle gewonnen, 109–139 s Spielzeit (`pnpm check`)
- **Typen, Build:** ohne Fehler
- **Bedienung:** Antippen setzt Ziel, 2× läuft doppelt so schnell, verdeckter Tab steht, Musik ab Werk aus und gemerkt, Geräusche ab Werk an
- **Ungültige Bildpunkte:** 0 von 300 Bildern
- **Teilung ohne Browser:** Blobs meist 4–5 Einheiten auseinander, in 90 % mehr als 2 (Körper berühren sich bei 1)
- **Bilder angesehen:** Handy 390×844, Rechner 1920×1080, Clip als Bilderbogen
- **Grenze:** drei Blobs an derselben Beute bleiben kurz nach dem Teilen das vollste Bild

## Leistung

- **Messung:** M-Mac, Chrome 158, 640×1386, voller Kampf, langer Lauf (sicher, ±0,11 ms)
  - Grafik 1,94 ms, ganzes Bild 3,5 ms (95 %: 4,5), 0 von 620 über 33 ms
  - 131 Zeichenaufrufe, 0,65 Mio. Dreiecke
  - erster Stand 1,70 ms: anderer Lauf, nicht direkt vergleichbar
- **Nicht gemessen:** echtes Handy, volle Handy-Auflösung (≈ 3× so viele Bildpunkte)
- **Nachmessen:** `sh tools/messen.sh --lang`

## Behobene Funde

- **Graue Flächen im Kampf:** Scheren-Hieb erzeugte ungültige Bildpunkte, Leuchten verschmierte sie
  - 57 von 300 Bildern → 0 (`tools/scenes/nan.mjs`)
- **Überstrahlen:** Landung, Treffer, Knospen waren weiß
- **Blob:** zeigte oft Rücken → Gesicht dreht zur Kamera
- **Boden, Steine:** zu knallig, zu kantig
- **Oberfläche:** Hinweise lagen übereinander, am Rechner winzig, Level-up mit eingefrorenem Blitz

## Klang

- **Quelle:** nur Sound Studio; Effekte berechnet (`tools/sfx.mts`), Musik „AlienBlob · Sporenfeld“ lokal erzeugt
- **Kosten:** 0 $
- **Gemessen, nicht gehört** (`klangpruefung`, Note von 10)
  - Belohnung neu (vorher → jetzt): XP 0–3 → 8,8/8,6 · Wahl 0–3 → 7,5 · Karte 6,6 → 8,9 · Artefakt 5,6 → 9,9 · Level-up 8,0 → 9,9 · Sieg 0–3 → 9,9
  - gut: Tackle, Treffer, Krit, Sturzflug, Spritzer, Teilung 9–10
  - mittel: Platzen, Verschmelzen, Schnapp, Landung, Wachsen, Meteor, Schmerz 7–9
  - schwach (0–3): Tippen, Heilung, Blitz, Spucken, Hüpfen, Niederlage, Schwarm (auch Ruf der Raupe)
  - Grund: Vergleichsprofile erwarten lange, bassige Kino-Klänge → Urteil beim Hören
