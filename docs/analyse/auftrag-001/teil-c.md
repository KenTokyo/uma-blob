# Auftrag 001 – Teil C: Bereiche 11–15

Stand der Analyse: 15.12.2026, Zweig `kollegen` (mit nicht gespeicherten Änderungen). Nur gelesen und gebaut, nichts am Spiel verändert.
**[geprüft]** = im Code gelesen oder gemessen (`pnpm build`, `afinfo`, Dateigrößen). **[Vermutung]** = abgeleitet, nur im Browser oder am Gerät zu bestätigen.
Messungen dieses Teils: `pnpm typecheck` grün, `pnpm build` grün (491 ms, 93 Module).

## 11. Speicherung und permanente Progression

| Kriterium | Befund | Beleg | Status |
|---|---|---|---|
| Aktueller Implementierungsstand | Nur **Einstellungen** und **Game-Master-Daten** überstehen ein Neuladen: Ton/Musik/Lautstärke (`ab.sfx`, `ab.music`, `ab.vol`), Effekt-Automatik (`ab.auto`), FPS-Anzeige (`ab.fps`), Alien-Werkstatt (`ab.aliens.v1`), Begegnungen (`ab.encounters.v1`), GM-Zugang (`ab.gm.v1`). **Keine** Spielerprogression: Stufe, Punkte, Kristalle sind feste Startwerte; ein Run (Level, Teile, DNA) lebt nur im Speicher. | src/audio/audio.ts:21-23, src/game/game.ts:52, src/game/aliens.ts:173, src/game/encounters.ts:486, src/ui/gm.ts:19, src/ui/lobbydata.ts:13 | [geprüft] |
| Bereits funktionierende Bestandteile | Robuster Speicherzugriff: `gameStore` fällt von localStorage auf sessionStorage, dann auf eine Map zurück; Werkstatt und Begegnungen speichern versioniert (`v: 1`), nur Abweichungen vom Werkszustand, und verwerfen kaputte Daten beim Laden (`sanitize`). | node_modules/spiel-kit/src/storage.ts:2-21, src/game/aliens.ts:268-289, src/game/encounters.ts:497-515 | [geprüft] |
| Fehlende Funktionen | Kein Spielstand: keine Bestzeit, kein Run-Verlauf, keine Meta-Währung, keine freigeschalteten Planeten, keine Erfolge; die Lobby-Kacheln Punkte-Shop, Rangliste, Freunde, Erfolge, Skin-Shop sind ausdrücklich Vorschau mit Beispielwerten. Keine Konten, kein Server-Sync, kein Export für Spieler. | src/ui/seiten/punkteshop.ts:1, src/ui/seiten/freunde.ts:11, src/ui/seiten/rangliste.ts:10, src/ui/lobbydata.ts:35 | [geprüft] |
| Technische Schwachstellen | (a) Alles hängt an einem Gerät/Browser; iOS-Safari kann Skriptdaten von Websites nach 7 Tagen ohne Besuch löschen (ITP), außer als Home-Bildschirm-App. (b) GM-Schutz ist nur clientseitig: Standard-Code als Hash im Bundle, Freischaltung als `open: true` in localStorage – im Code selbst als „no real lock“ benannt. (c) Zwei Zugriffswege nebeneinander (`gameStore` vs. direktes `localStorage`). | src/ui/gm.ts:9-12, src/ui/gm.ts:21, src/game/aliens.ts:277, src/main.ts:15 | (a) [Vermutung], (b)(c) [geprüft] |
| Abhängigkeiten | spiel-kit (lokales Paket außerhalb des Ordners, `file:`-Pfad) für `gameStore`; künftige Konten brauchen Server (Cloudflare-Worker vorhanden, nur Auslieferung) und eine Entscheidung des Besitzers. | package.json:15, wrangler.jsonc:5 | [geprüft] |
| Empfohlene Verbesserungen | 1) Lokaler, versionierter Spielstand `ab.save.v1` über `gameStore` (Stufe, Punkte, Bestzeit, Runs, Freischaltungen) mit Migration. 2) `navigator.storage.persist()` anfragen. 3) Danach Konto-Sync (z. B. Worker + D1) mit serverseitiger Prüfung, GM-Freischaltung serverseitig. | src/ui/lobbydata.ts:12-13 | [Vermutung] |
| Geschätzter Entwicklungsaufwand (Personentage, Spanne) | Lokaler Spielstand inkl. Lobby-Anbindung 2–4 PT; Konten + Server-Sync + echter GM-Schutz 10–20 PT. | src/ui/lobbydata.ts:12-13, src/ui/lobby.ts:450 (Schätzung) | [Vermutung] |
| Priorität (1 = höchste … 5 = niedrigste) | **2** – ohne bleibenden Fortschritt fehlt der Grund für den nächsten Run; die Lobby verspricht ihn bereits sichtbar. | src/ui/lobbydata.ts:65-66 | [Vermutung] |

- 7 Speicherschlüssel, davon 0 für Spielerfortschritt.
- Lobby-Startwerte fest: Stufe 1, Punkte 0, Kristalle 0, 1 Blob (`START_STATE`).
- Werkstatt/Begegnungen speichern nur Abweichungen; im Werkszustand wird der Schlüssel gelöscht (encounters.ts:503).
- Ergebnisbildschirm zeigt Zeit, Besiegte, Level, DNA – wird nirgends behalten (hud.ts:863).

## 12. Performance und Skalierbarkeit

| Kriterium | Befund | Beleg | Status |
|---|---|---|---|
| Aktueller Implementierungsstand | Eigene Bildkette: Szene in HalfFloat-Ziel mit MSAA (2 Samples bei DPR ≥ 2, sonst 4), Bloom über 4 Mip-Stufen, Abschluss-Pass; statischer Schatten nur bei Änderung, dynamischer Schatten jedes (Stufe 0) bzw. jedes 2. Bild. Adaptive Stufen 0–2 dünnen Effekte (Dichte 1 / 0,62 / 0,4) und schalten Bloom ab Stufe 2 aus – **nie die Auflösung**. | src/gfx/screen.ts:70-88, src/gfx/screen.ts:96-124, src/game/game.ts:1190-1203, src/game/game.ts:274-277, src/main.ts:60-66 | [geprüft] |
| Bereits funktionierende Bestandteile | Effekte gepoolt und instanziert (2 Pools: 1100 additive + 700 feste Partikel); Shader vorab kompiliert (`compileAsync`) hinter dem Ladebild; Lobby rendert nur jedes 2. Bild; Schleife stoppt bei verstecktem Tab; Lobby-Planeten als eigener Chunk; Messwerkzeuge vorhanden (tools/messen.sh, tools/scenes/kosten.mjs: Zeichenaufrufe, Dreiecke, CPU-ms). | src/gfx/fx.ts:271-274, src/main.ts:122, src/main.ts:54, src/main.ts:71-86, src/main.ts:110, tools/scenes/kosten.mjs:1-22, tools/messen.sh:3-5 | [geprüft] |
| Fehlende Funktionen | Keine Begrenzung/Skalierung der Pixeldichte; kein Instancing für Käfer (jeder Käfer eigene Meshes); keine Obergrenze gleichzeitig aktiver Gegner in der Sim (nur GM-Grenzen); kein `webglcontextlost`-Handler für das Hauptspiel; Messwerkzeuge brauchen Browser + Skript außerhalb des Ordners. | src/gfx/screen.ts:79-81, src/game/encounters.ts:95-98, src/ui/uivfx/layer.ts:115, src/ui/lobby3d.ts:120, tools/messen.sh:4 | [geprüft] |
| Technische Schwachstellen | (a) Volle DPR: iPhone mit DPR 3 (390×844) rendert ~1170×2532 = 2,96 MPixel in HalfFloat+MSAA plus Bloom – größter Kostentreiber auf dem Handy. (b) Haupt-Chunk 1.043,91 kB (gzip 310,71 kB), über der eigenen Warngrenze 950 kB. (c) Bis zu 3 WebGL-Kontexte (Spiel, Lobby-Planet, UI-Funken). (d) Zeichenaufrufe wachsen linear: Nippelzwicker 18, Zwickkäfer 22 je Tier. | src/gfx/screen.ts:73-86, vite.config.ts:10, src/gfx/screen.ts:70, src/ui/lobby3d.ts:42, src/ui/uivfx/layer.ts:111, README.md:23 | (a) Kosten [Vermutung], Code [geprüft]; (b)(c)(d) [geprüft] |
| Abhängigkeiten | three 0.187 (Hauptteil des Bundles), Vite 8 / Rolldown, Fonts (Fredoka 3 Schnitte, Lilita One); Messung braucht Browser beim Besitzer. | package.json:13-23, vite.config.ts:9-10 | [geprüft] |
| Empfohlene Verbesserungen | 1) DPR auf ≤ 2 (Handy evtl. 1,5) begrenzen und als 4. adaptive Stufe die Auflösung senken. 2) Kontextverlust im Hauptspiel abfangen (neu aufbauen oder Hinweis). 3) GM-Bereich, Werkstatt und Chat per `import()` abspalten. 4) Käfer-Grundformen instanzieren, sobald > ~15 Gegner gleichzeitig vorgesehen sind. 5) kosten.mjs-Werte als Sollwerte in die README. | src/gfx/screen.ts:80, src/main.ts:60, src/main.ts:10 | [Vermutung] |
| Geschätzter Entwicklungsaufwand (Personentage, Spanne) | DPR-Grenze + Auflösungsstufe 0,5–1 PT; Context-Loss 1–2 PT; Code-Splitting 1–2 PT; Käfer-Instancing 5–10 PT. | src/gfx/screen.ts:78-88, src/main.ts:8-10, src/creatures/nippel.ts:9 | [Vermutung] |
| Priorität (1 = höchste … 5 = niedrigste) | **2** – Handy zuerst; Wärme/Akku und Ruckler bei DPR 3 treffen gerade die Zielgeräte. | src/gfx/screen.ts:79 | [Vermutung] |

- Build: `index-*.js` 1.043,91 kB (gzip 310,71), `lobby3d-*.js` 29,40 kB (gzip 10,96), CSS 188,66 kB (gzip 53,55), 14 Font-Dateien (woff2 zusammen ~74,6 kB), index.html 1,02 kB.
- Erstes Laden grob: ~311 kB JS + ~54 kB CSS + ~75 kB Fonts + ~0,5 MB Klänge ≈ 0,94 MB komprimiert [Vermutung: Fonts nur benötigte Schnitte].
- Gegner im Werkszustand pro Run: 19 in Gruppen + 3 Wächter + 8 im Schwarm + 2 Zwischenbegegnungen à 3–5 → ~36–40 (data.ts:86-98, encounters.ts:115-190).
- GM-Grenzen erlauben 12 Gruppen × 8 = 96 Gegner je Stufe; bei ~20 Zeichenaufrufen je Käfer wären das ~1.900 Aufrufe [Vermutung] (encounters.ts:97).
- Effekt-Pools fest: 1.100 + 700 Instanzen, älteste fallen bei Überlauf raus (fx.ts:159).

## 13. Audio, Animationen und visuelle Effekte

| Kriterium | Befund | Beleg | Status |
|---|---|---|---|
| Aktueller Implementierungsstand | Web-Audio-Klasse mit 30 Klangnamen, davon 8 mit 2–3 Varianten (43 Dateien), Mindestabständen je Klang, zufälliger Tonhöhe ±4 %, optionalem Stereo-Pan, Kompressor auf der Summe, Musik-Schleife (60 s). Effekte: instanzierte Partikel in 10 Arten (Glühen, Funken, Tropfen, Ringe, Staub, Sterne, Pfützen, Herzen, Schockwellen, Spiralen), Freihalten um die Blobs per Shader; zusätzlich UI-Funken im eigenen WebGL2-Layer. | src/audio/audio.ts:3-11, src/audio/audio.ts:94-115, src/audio/audio.ts:44-47, src/gfx/fx.ts:8-19, src/ui/uivfx/layer.ts:111 | [geprüft] |
| Bereits funktionierende Bestandteile | Ton an/aus, Musik an/aus (Standard aus), Lautstärke – gespeichert; Ton pausiert bei verstecktem Tab; Chat-Klänge laufen über denselben Effekt-Regler; Musik duckt bei Mikrofon; Klang-Log für Aufnahmen; Effektdichte folgt der Leistungsstufe; Körperverformung der Kreaturen (deform.ts), Welt-Animationen (Raupe, Teich, Meteor). | src/audio/audio.ts:61-68, src/main.ts:76-82, src/audio/audio.ts:86-90, src/audio/audio.ts:25, src/game/game.ts:276, src/creatures/deform.ts:1, src/world/caterpillar.ts:1 | [geprüft] |
| Fehlende Funktionen | Kein getrennter Regler Musik/Effekte (eine Lautstärke, Musik = 50 %); nur ein Musikstück (kein Wechsel Lobby/Kampf/Boss); keine Haptik (`navigator.vibrate` nirgends); keine Option „weniger Bewegung“/Bildschirmwackeln aus. | src/audio/audio.ts:57-58, src/audio/audio.ts:73 | [geprüft] |
| Technische Schwachstellen | (a) Alle 43 Klänge werden beim Start geladen, auch wenn der Ton nie entsperrt wird. (b) Musik wird komplett dekodiert (60 s Stereo ≈ 23 MB PCM im Speicher) statt gestreamt. (c) Entsperrung prüft nur `suspended`, nicht den iOS-Zustand `interrupted` (Anruf, Siri). (d) Jeder Klang erzeugt neue Knoten (Source, Gain, ggf. Panner) – bei Treffer-Spitzen viele Knoten, durch `GAP` gedämpft. | src/audio/audio.ts:28-33, src/audio/audio.ts:70-83, src/ui/lobby.ts:304, src/audio/audio.ts:104-114 | (a)(c)(d) [geprüft], (b) Speichergröße [Vermutung], Dauer [geprüft] |
| Abhängigkeiten | Web Audio API, MP3 (überall unterstützt); Dateien im Ordner public/audio (Cache 1 Tag laut _headers); three.js für Partikel-Shader. | public/_headers:4-5, src/gfx/fx.ts:2 | [geprüft] |
| Empfohlene Verbesserungen | 1) Klänge erst nach dem ersten Tippen laden/dekodieren (oder nur die 10 häufigsten vorab). 2) Musik über `<audio>` + `MediaElementSource` streamen. 3) `interrupted` wie `suspended` behandeln. 4) Getrennte Regler Musik/Effekte; zweites Musikstück für Schwarm/Boss. 5) Kurze Vibration bei Level-up/Treffer (Android). | src/audio/audio.ts:28-53, src/ui/lobby.ts:304 | [Vermutung] |
| Geschätzter Entwicklungsaufwand (Personentage, Spanne) | Lade-/Streaming-Umbau 1–2 PT; iOS-Zustände 0,5 PT; Regler + Musikwechsel 1–2 PT (ohne neue Musik). | src/audio/audio.ts:28-84, src/ui/lobby.ts:304 | [Vermutung] |
| Priorität (1 = höchste … 5 = niedrigste) | **4** – solide und bereits reich ausgebaut; Verbesserungen sind Feinschliff und Speicher auf älteren Handys. | src/audio/audio.ts:8-11, src/gfx/fx.ts:271-274 | [Vermutung] |

- public/audio: 64 Dateien, 1,62 MB; davon Spiel 1,46 MB (Musik 0,96 MB, 43 Effekte ~0,50 MB), Chat 0,16 MB (20 Dateien).
- Musik: 60,0 s, 128 kbit/s (afinfo).
- Effekt-Mindestabstände 0,06–0,18 s (audio.ts:11), sonst 0,03 s.
- Partikel-Pools 1.100 + 700; Dichte nach Stufe 100 % / 62 % / 40 %.

## 14. Möglichkeiten zur Gameplay-Datenerfassung

| Kriterium | Befund | Beleg | Status |
|---|---|---|---|
| Aktueller Implementierungsstand | Kein Telemetrie- oder Balancing-Logging, kein Versand von Spieldaten (keine `sendBeacon`, keine Analytics). Die Sim führt aber einen vollständigen **Ereignisstrom** (`Ev`: attack, hit, hurt, kill, levelup, spawn, stage, encounter, swarm, die, lose …) und Zähler (`time`, `kills`, `level`, `dna`). | src/game/sim.ts:131-152, src/game/sim.ts:188-194, src/game/sim.ts:436, src/game/sim.ts:1215 | [geprüft] |
| Bereits funktionierende Bestandteile | Deterministische Sim mit Seed, kopflos lauffähig: tools/sim-check.mts spielt 5 Seeds bis zum Ende (max. 600 s) und protokolliert Level-ups, Meteor, Schwarm; 9 Prüfskripte in `pnpm check`. Ergebnisbildschirm mit Zeit, Besiegten, Level, DNA und Schaden je Körperteil. Bauzeit-Stempel als Versionskennung. | tools/sim-check.mts:12-25, package.json:10, src/ui/hud.ts:860-864, vite.config.ts:6 | [geprüft] |
| Fehlende Funktionen | Keine Run-ID/Sitzung, keine Speicherung abgeschlossener Runs, kein Erfassen der Level-up-Wahl (`offers`/`choose`) mit Alternativen, kein Zeitpunkt erster Kontakt/Tod, kein Endpunkt, keine Auswertung (z. B. Gewinnquote je Stufe). | src/game/sim.ts:503-525 | [geprüft] |
| Technische Schwachstellen | (a) Die einzige Datenweitergabe nach außen ist der KI-Chat: er schickt Stufe, Phase, Leistungsstufe, Gegnerzahl, FPS und auf Wunsch ein Bildschirmfoto an NoteTree – ohne eigenen Hinweis im Spiel. (b) Sim-Zufall ist deterministisch, Ansicht nutzt `Math.random` – Replays aus Seeds bilden nur die Logik ab. | src/ui/chat.ts:35-47, src/audio/audio.ts:96, src/game/sim.ts:387 | [geprüft] |
| Abhängigkeiten | Für Online-Erfassung: Endpunkt (z. B. Cloudflare Worker + D1 oder Analytics Engine), Entscheidung des Besitzers, Datenschutzerklärung; lokal reicht `gameStore`. | wrangler.jsonc:5, node_modules/spiel-kit/src/storage.ts:21 | [Vermutung] |
| Empfohlene Verbesserungen | 1) Kleiner `RunLog`, der `sim.events` je Run zu Kennzahlen verdichtet (Zeit bis erster Kontakt/Treffer/Level-up, Wahlen + Angebote, Schaden je Teil, Todesursache, Dauer, Ausgang, Stufe, Bauzeit). 2) Zuerst nur lokal speichern + im GM-Bereich als JSON exportieren. 3) Sim-Läufe mit vielen Seeds als Balancing-Bericht (z. B. Gewinnquote, Median-Dauer). 4) Online nur pseudonym, ohne IP/Geräte-ID, mit Einwilligung (Opt-in) und Löschfrist. | src/game/sim.ts:188, src/ui/gm.ts:1-8 | [Vermutung] |
| Geschätzter Entwicklungsaufwand (Personentage, Spanne) | Lokales RunLog + GM-Export 1–2 PT; Seed-Balancing-Bericht 1 PT; Online-Erfassung mit Einwilligung und Auswertung 5–8 PT. | src/game/sim.ts:131-152, tools/sim-check.mts:12-25 | [Vermutung] |
| Priorität (1 = höchste … 5 = niedrigste) | **3** – Balancing-Entscheidungen des Game Designers brauchen Zahlen; die Grundlage (Ereignisse, Seeds) liegt schon bereit. | src/game/sim.ts:131 | [Vermutung] |

- 0 Analytics-/Netzwerkaufrufe für Spieldaten im Code; einzige `fetch`-Aufrufe laden Klänge (audio.ts:36, 73).
- sim-check: 5 Seeds (7, 11, 3, 21, 42), Abbruch nach 600 s Simzeit, Schritt 1/60 s.
- Ergebnisbildschirm: 4 Kennzahlen + Schaden je Körperteil – passt 1:1 als RunLog-Kern.
- Datenschutz: Spieldaten mit Konto-/Geräte-Bezug sind personenbezogen (DSGVO); Einwilligung, Zweckbindung, Hinweis im Spiel und beim Chat nötig [Vermutung, rechtlich prüfen lassen].

## 15. Technische Voraussetzungen für Android und iOS

| Kriterium | Befund | Beleg | Status |
|---|---|---|---|
| Aktueller Implementierungsstand | Reine Web-App (Vite-Build, ausgeliefert über Cloudflare). Handy-tauglich angelegt: `viewport-fit=cover`, kein Zoom, `theme-color`, `apple-mobile-web-app-capable`, Safe Areas als CSS-Variablen, `100dvh`, `touch-action: none` auf dem Körper, Pointer-Ereignisse. **Kein Web-Manifest, kein Service Worker, kein Apple-Touch-Icon** (nur SVG-Favicon als Data-URL); kein Capacitor o. ä. | index.html:5-8, src/ui/style.css:9-15, src/ui/hud.ts:684, wrangler.jsonc:5 | [geprüft] |
| Bereits funktionierende Bestandteile | Safe Areas in Lobby/Seiten berücksichtigt; Tippen ohne Verzögerung (`touch-action: manipulation`); Audio-Entsperrung beim ersten Tippen in Lobby/Seiten/Chat; Pause von Bild und Ton im Hintergrund; Fallback auf CSS-Planet ohne WebGL-Kontext; lange Assets unveränderlich gecacht. | src/ui/lobby.css:47, src/ui/lobby.css:19, src/ui/lobby.ts:304, src/ui/lobbyseiten.ts:94, src/ui/chat.ts:19, src/main.ts:75-82, src/ui/lobby3d.ts:112, public/_headers:1-2 | [geprüft] |
| Fehlende Funktionen | Installierbarkeit (Manifest, Icons 192/512, Maskable), Offline-Start (Service Worker), Querformat-/Ausrichtungsregel, Vollbild auf dem Handy (nur F4 auf Tastatur; iPhone-Safari hat ohnehin kein Element-Vollbild), Store-Hülle (Capacitor/TWA), Haptik. | src/main.ts:92-97 | [geprüft] |
| Technische Schwachstellen | (a) three 0.187 setzt WebGL2 voraus; Bildkette nutzt HalfFloat-Ziele mit MSAA → braucht `EXT_color_buffer_half_float`/`float` (iOS ab 15, ältere Android-GPUs unsicher). Kein Prüfen/Hinweis, falls das Hauptspiel keinen Kontext bekommt. (b) Kontextverlust (häufig nach App-Wechsel auf iOS) wird im Hauptspiel nicht behandelt. (c) iOS-Stummschalter dämpft Web Audio [Vermutung]; `interrupted` nicht behandelt. (d) Ohne Home-Bildschirm-Installation kann iOS gespeicherte Daten löschen (siehe 11). | package.json:16, src/gfx/screen.ts:74-75, src/main.ts:119-130, src/ui/lobby.ts:304 | (a) Anforderung [Vermutung], Code [geprüft]; (b) [geprüft]; (c)(d) [Vermutung] |
| Abhängigkeiten | Für PWA: nur eigene Dateien (Manifest, Worker-Skript) bzw. vite-plugin-pwa; für Stores: Capacitor (iOS braucht macOS + Xcode + Apple-Entwicklerkonto, Android ein Play-Konto) – Konten/Geld beim Besitzer. spiel-kit als `file:`-Abhängigkeit muss im Store-Build mitkommen. | package.json:15 | [Vermutung] |
| Empfohlene Verbesserungen | 1) Manifest + Icons + Apple-Touch-Icon (sofort installierbar, schützt Speicher auf iOS). 2) Service Worker mit Vorab-Cache von JS/CSS/Fonts/Klängen (~2 MB). 3) WebGL2-/Erweiterungs-Prüfung mit Hinweisbildschirm und Context-Loss-Wiederaufbau. 4) Erst danach Capacitor-Hülle für Stores evaluieren. 5) Testmatrix: iPhone SE/ältere Android-GPU (Mali/Adreno 5xx). | index.html:1-19, src/gfx/screen.ts:70 | [Vermutung] |
| Geschätzter Entwicklungsaufwand (Personentage, Spanne) | PWA (Manifest, Icons, SW) 1–2 PT; WebGL-Prüfung + Context-Loss 1–2 PT; Capacitor-Hülle beider Plattformen inkl. Audio/Safe-Area-Tests 5–10 PT (ohne Store-Freigabe). | index.html:1-19, src/gfx/screen.ts:70-76 | [Vermutung] |
| Priorität (1 = höchste … 5 = niedrigste) | **3** – Web läuft bereits auf dem Handy; PWA ist billig und hilft sofort, native Hüllen erst nach Spielspaß und Progression. | src/ui/style.css:9-15, src/ui/lobby.css:47 | [Vermutung] |

- 0 Manifest-, 0 Service-Worker-Dateien im Projekt; index.html hat 19 Zeilen, 4 Handy-Meta-Angaben.
- Bis zu 3 WebGL-Kontexte gleichzeitig (Spiel, Lobby-Planet, UI-Funken); iOS-Safari begrenzt aktive Kontexte und Speicher [Vermutung].
- Asset-Cache: `/assets/*` 1 Jahr unveränderlich, `/audio/*` 1 Tag.
- Offline-Paket für einen SW: ~1,0 MB JS/CSS/Fonts (unkomprimiert ~1,3 MB) + 1,46 MB Spielklänge.
