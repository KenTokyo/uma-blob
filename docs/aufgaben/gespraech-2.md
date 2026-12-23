# Gespräch 2: Start-Lobby und Game-Master-Bereich

Lowkeys neuer Wunsch: „Es gibt keine start lobby. Aktuell beginnt das spiel instant. ich habe auch keine möglichkeit in die lobby zurück zukehren. bevor das eigentliche spiel startet soll dort eine lobby sein in der ich als game master das spiel bearbeiten und balancen kann. du hast jetzt eine ingame übersicht für den spieler erstellt. der spieler muss während des spielens keinen überblick darüber in diesem format haben entferne das bitte. ich wollte eine übersicht der moster in einer seperaten regler haben um die einzelnen monster du verändern. aber nur ich sollte die möglichkeit haben das zu tun“

Dauer: etwa 0 Minuten (fertig)

## Improved prompt

1. **Die Lobby kommt sicher vor dem Spiel.** Im Code öffnet das Spiel schon mit der Start-Lobby, ins Spiel kommt man nur über „Starten“. Lowkey sieht sie trotzdem nicht. Prüfen, dass nichts die Lobby überspringt. Einen kleinen **Stand-Stempel** (Bauzeit) unten in die Lobby setzen, damit Lowkey erkennt, welchen Stand die Seite zeigt. Zurück in die Lobby: am Ende eines Laufs und im Pause-Menü (gibt es schon).
2. **Im Spiel keine Monster-Übersicht mehr:** Den Knopf „Arten“ (Alien-Werkstatt während des Kampfs) aus dem HUD entfernen. Spieler sehen die Werte der Monster nicht mehr.
3. **Game-Master-Bereich nur für Lowkey:** Die Alien-Werkstatt (Regler je Monster: Leben, Schaden, Genauer, sechs Plätze, Varianten) wandert aus den Spieler-Kacheln in einen **Game-Master-Bereich** in der Lobby. Der Zugang ist für Spieler unsichtbar (langes Drücken auf das Lobby-Logo) und mit einem Code gesichert. Einmal entsperrt, bleibt er auf diesem Gerät offen, bis man sich abmeldet. Im GM-Bereich lässt sich der Code ändern. Platz für späteres Balancing (weitere Regler kommen später).

Ehrlich dazu: Ohne Server gelten Änderungen nur auf dem eigenen Gerät. Ein echter Schutz für alle Spieler braucht Anmeldung und Server, das entscheidet der Besitzer.

Grenzen: Klänge nur aus vorhandenen Dateien, F2-KI-Chat bleibt, Handy zuerst. `pnpm typecheck`, `pnpm build`, `pnpm check` müssen durchlaufen.

## Schritte

- [x] Monster-Regler nur noch für dich: versteckter Game-Master-Zugang mit Code in der Lobby — Werkstatt-Kachel raus (neun Kacheln: Handy paarweise, „So spielst du“ über die ganze Reihe; Rechner fünf links, vier rechts mittig versetzt), Marke „AlienBlob“ 1,2 s halten (Ring füllt sich; Handy: Marke unten) oder Strg/Cmd+Umschalt+G → Code-Blatt (Standard 2580, nur als SHA-256 im Code, 5 Fehlversuche → 30 s Sperre) → Game-Master-Bereich mit „Monster-Regler“ (die Werkstatt), Platzhalter „Weitere Balance-Regler kommen bald“, „Code ändern“, „Abmelden“; bleibt auf dem Gerät entsperrt (`ab.gm.v1`). Neu: `src/ui/gm.ts`, `src/ui/gm.css`, Prüfung `tools/gm-run.mts`
- [x] Im Spiel keine Monster-Übersicht mehr — „Arten“-Knopf im HUD samt seinem Weg entfernt (hud.ts), kein anderer Weg (Tasten) im Spiel öffnet die Werkstatt; Pause mit „Zur Lobby“ bleibt
- [x] Lobby kommt sicher vor jedem Spiel, mit Stand-Anzeige — Startweg geprüft (nur „Starten“ führt ins Spiel; die Lobby stand bisher nur im Arbeitsordner, nicht im letzten Commit, dort noch das alte Titelbild), abgesichert (Grafik-Vorbau, scheiterndes Plug-in, Notfall-Blatt mit „Starten“), Stand-Stempel unten in der Lobby („Stand 13.12. 16:45“, `__BUILD_TIME__` per vite define)

## Früher

### Frage „Wo finde ich die lobby?“
- [x] Im Pause-Menü gibt es jetzt „Zur Lobby“

### Start-Lobby (fertig)

Lowkeys Worte: „erstelle mir ein start bildschirm bevor man ins spiel rein kommt. Ich brauche ein Terminal / Start Lobby mit übersichtlicehr HUD auf dem man 1. aussuchen kann welchen planet man bereisen will. 2. welche blobs man freigeschalttet hat , 3. ein UMA-Dex ( welche aliens man schon getroffen hat, wie viele man gekillt hat, wo man sie findet, welche mutationen die haben), 4. eine Freundesübersicht, 5. eine rangliste, 6. Erfolge die man freischalten kann, 7. einen Talentbaum, ein Shop in du punkte für permanente stats ausgeben kannst, ein shop für echtgeld skins. Du musst die einzelnen punkt noch nicht ausarbeiten. Details und einzelheiten fügen wir sortiert nacheinander hinzu. Erstelle erstmal nur die startlobby. Baue ein was sinnvol wäre bevor man das spiel starten.“

### Improved prompt (Start-Lobby)

Ersetze das heutige Titelbild durch eine **Start-Lobby im Look eines Alien-Terminals** (Bordcomputer des Blobs: leuchtende Rahmen, weiche runde Glas-Flächen wie im Spiel, Scan-Linien/Glimmen, nicht düster). Übersichtliches HUD, Handy zuerst (Hochformat bedienbar), am Rechner breit und ruhig.

Inhalt:
- **Oben:** Profil (Blob-Bild, Name, Stufe) und Währungen als Anzeige (Punkte für den Punkte-Shop, Kristalle für Skins – vorerst 0, nur Anzeige).
- **Mitte:** **Planetenwahl** mit drehendem Planeten; Planet 1 (das heutige Gebiet) ist offen, weitere Planeten sichtbar, aber gesperrt. Großer Knopf **„Starten“** (führt ins heutige Spiel wie „Landen“).
- **Kacheln für die Bereiche:** Blobs (freigeschaltet), UMA-Dex, Freunde, Rangliste, Erfolge, Talentbaum, Punkte-Shop, Skin-Shop, dazu die vorhandene **Alien-Werkstatt** und **Einstellungen**. Jede Kachel öffnet vorerst eine eigene Seite mit kurzer Vorschau, was dort hinkommt, und Rückweg („kommt bald“), die Werkstatt öffnet die echte Werkstatt.
- Sinnvoll vor dem Start: Kurz-Hilfe „So spielst du“, Ton an/aus.

Grenzen: Die Bereiche werden noch nicht ausgearbeitet (das kommt später nacheinander). Freunde, Rangliste und Skin-Shop haben noch keinen Server und **keine echte Bezahlung** – nur Ansicht; Echtgeld bleibt beim Besitzer. Klänge nur aus vorhandenen Dateien. F2-KI-Chat bleibt. `pnpm typecheck`, `pnpm build`, `pnpm check` müssen durchlaufen.

### Schritte (Start-Lobby, alle fertig)

- [x] Neue Start-Lobby als Alien-Terminal mit Profil, großem Starten-Knopf und Kacheln für alle Bereiche — ersetzt title() in hud.ts, eigenes Modul + CSS (`src/ui/lobby.ts`, `lobby.css`, `lobbydata.ts`, `lobbyicons.ts`, `lobbyplanet.ts`; Einhängepunkte für Schritt 2 und 3 im README; „Zur Lobby“ am Ende eines Laufs; Platzhalter-Planet statt 3D)
- [x] Planetenwahl mit drehendem Planeten, Planet 1 offen, weitere gesperrt — echter 3D-Planet in der Lobby (eigene kleine Zeichenfläche auf der Bühne, `src/gfx/planetshaders.ts`, `src/gfx/planets.ts`, `src/ui/lobby3d.ts`), fünf Planeten (Moosmond offen; Zuckerfrost, Glutklumpen, Kristallgarten, Sturmriese gesperrt mit Schloss-Plakette „Schließe Planet N ab“), Pfeile, Wischen und Punkte mit Flug und Feder, „Starten“ nur auf offenen Planeten; Prüfung `tools/planeten-check.mts`, Vorschaubilder `docs/ansehen/planet-*.png`
- [x] Jede Kachel öffnet ihre eigene Vorschau-Seite mit Rückweg, die Werkstatt die echte Werkstatt — acht Vorschau-Seiten im Terminal-Look (`src/ui/lobbyseiten.ts`, `lobbyseiten.css`, eine Datei je Seite in `src/ui/seiten/`): Blobs, UMA-Dex (fünf echte Käfer, Striche statt Zahlen), Freunde, Rangliste, Erfolge, Talentbaum, Punkte-Shop, Skin-Shop (nur Ansicht, Kristalle, kein Geld); „Zurück in die Lobby“ oben und unten, Esc, Tipp daneben; der 3D-Planet pausiert und läuft danach weiter; Prüfung `tools/seiten-check.mts`
