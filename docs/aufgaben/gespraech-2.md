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

## Erweiterung: 15 Planeten, Stationen und Game-Master (Gespräch 2)

Dauer: etwa 180 Minuten (Grundversion; Feinschliff und neue UMA-/Mutationsmechaniken offen)

Lowkeys Wunsch: „UMA BLOB – ERWEITERUNG DER PLANETEN UND DES GAME-MASTER-MODUS“ (alle 15 Planeten im GM bearbeitbar, zehn neue Planeten mit eigenen Stationen und spielbaren Karten, neue UMAs/Mutationen/Artefakte/NPCs).

### Schritte

- [x] Game-Master-Grenzen lösen: Level-Auswahl in Begegnungen, Stationen, Boss und Karten auf 1–10 erweitert; Stationseditor zeigt alle 15 Planeten mit ihren unterschiedlich vielen Stationen (105 Stationen gesamt); neue Planeten/Stationen bleiben über die gemeinsame GM-Welt bearbeitbar, duplizierbar, deaktivierbar, verschiebbar und entfernbar; Planeten lassen sich weiterhin einzeln für den Spielbetrieb deaktivieren (GM behält Zugriff) — `src/game/encounters.ts`, `src/game/boss.ts`, `src/game/stationen.ts`, `src/game/karte.ts`, `src/ui/gmbegegnungen.ts`, `src/ui/gmboss.ts`, `src/ui/gmstationen.ts`, `src/ui/gmkarte.ts`, Prüfungen `stationen-check`, `auftrag006-check`, `spielmodi-check`, `startwahl-check`, `stationen-ui-check`, `auftrag006-ui-check`
- [x] Zehn neue Planeten mit ihren Stationen in der gemeinsamen GM-Welt: Ewigschein (8), Eis-VII-Mond (6), Quasarnarbe (8), Pulsartakt (6), Eisenregen (7), Glaswind (6), Methanmond (7), Diamantschauer (6), Eisfontänen (7), Sturmzonen (9); alte fünf Planeten und ihre 35 Stationen unverändert; alte GM-Spielstände bekommen die neuen Planeten beim Laden dazu, ohne Bestehendes zu überschreiben — `src/game/stationen.ts` (`ERWEITERUNG_PLANETEN`, `WERK_STATIONEN`, `sanitizeGm`), `src/game/spielmodi.ts`, `src/game/stufen.ts`, `src/game/dna.ts`, Prüfung `neue-planeten-check`
- [x] Erste spielbare Kartenversion für jede Station: erzeugte Stationskarten mit Planetenthema (Boden, Pflanzen, Felsen, Wasser/Lava, sechs Gegnergruppen, freier Landeplatz); Einzelmission und Expedition starten auf der Stationskarte; eigene Karten unter `planet::station` im Karten-Set möglich; GM-Karten-Editor bleibt zusätzlich für die Planetenkarte da — `src/game/stationkarten.ts`, `src/game/kartenspiel.ts`, `src/game/game.ts`, `src/game/karte.ts`
- [x] Besondere NPC-Begegnung je neuem Planeten: zehn eigene Händler-NPCs mit eigenem Namen, Text und Andenken, je eine Station auf jedem neuen Planeten; GM-NPC-Seite liest sie aus der gemeinsamen Welt — `src/game/npcs.ts`
- [x] Eigene neue UMA-Arten je Planet (5 normal + 1 Elite + 1 Boss) mit eigenem Körperbau/Verhalten und eigenen Bossen — Grundversion: 70 neue Arten in `src/game/erweiterungDaten.ts` (je Planet 5 normale Rollen Läufer/Flieger/Schütze/Heiler/Panzer, 1 Elite, 1 Boss), eingemischt in `src/game/data.ts` (`BASE_SPECIES`, `Species`); 60 neue Gegnertypen (5 + Elite je Planet) in `src/game/gegnertypen.ts`, die zehn neuen Planeten spielen sie in ihren Stationswellen (`src/game/stationen.ts`, `src/game/stationkarten.ts`); Modelle leihen sich die sechs Grundformen mit eigenem Farbton und Merkmalen (`src/creatures/beetles.ts`, `src/creatures/modparts.ts`); zehn eigene Bosse (einer je neuem Planeten) in `src/game/boss.ts`; Bestiarium-Einträge (`src/game/archiv.ts`). Offen: je Art eigene 3D-Modelle/Spezialangriffe
- [x] 5 neue spielbare Mutationen je Planet (50 insgesamt) mit Synergien und GM-Reglern — Grundversion: 50 neue Mutationen (14 aktive leihen sich Verhalten von Grundmutationen wie Sporenschuss, Salve, Kettenblitz, Sprung, Rammfaust; 36 passive auf Schaden, Tempo, Krit, Krit-Schaden, Verteidigung, Regeneration, Ausweichen, Rückstoß) in `src/game/erweiterungDaten.ts` + `src/game/data.ts` (`PARTS`), jede mit eigener Synergie (Partner-Teil daneben: +25 %), Karten, Bilder, Quellen und Blob-Anzeige (`src/game/sim.ts`, `src/game/heldenkampf.ts`, `src/game/monsterMutations.ts`, `src/ui/icons.ts`, `src/creatures/blob.ts`, `src/game/gmtest.ts`). Offen: eigene GM-Regler für die Mutationswerte (neue UMA-Werte stehen automatisch im Monster-Regler)
- [x] 2 neue Artefakte je Planet (20 insgesamt) — 20 neue Artefakte in `src/game/erweiterungDaten.ts` + `src/game/data.ts` (`ARTEFACTS`), je Planet zwei in `src/game/planetprofile.ts` verankert; Wirkung in `src/game/sim.ts` (Schaden, Tempo, Krit, Krit-Schaden, Verteidigung, Regeneration, Dornen, Zusatzschaden je Treffer, Explosion im Tod, Rückstoß, Heilung im Tod), Holo-Zeichen (`src/ui/icons.ts`), GM-Stationseditor erlaubt die neuen (`src/ui/gmstationen.ts`)
- [x] Karten-Editor auch je Station auswählbar und neue UMA-Werte im GM regelbar — Karten-Editor hat eine Stationsauswahl je Planet mit „Ganze Planetenkarte“/Stationen (`src/ui/gmkarte.ts`, `.gk2-stationen` in `gmkarte.css`), eigene Stationskarten werden unter `planet::station` gespeichert/geprüft (`src/game/karte.ts`), „Aus Werkskarte übernehmen“ nimmt die erzeugte Stationskarte; die 70 neuen UMA-Werte erscheinen automatisch im Monster-Regler
- [ ] Eigene GM-Regler für die 50 neuen Mutationswerte (Wirkung/Angriffspause je Mutation) — offen; neue Mutationen sind in `PARTS` und im Stationseditor als verfügbare Mutationen wählbar

### Stand (Übergabe)
- **Grundversion fertig:** 15 Planeten mit 105 Stationen in der GM-Welt, Level 1–10, Stationskarten und NPC-Begegnungen; dazu 70 neue UMA-Arten mit 60 Gegnertypen und 10 eigenen Bossen, 50 neue spielbare Mutationen mit Synergien, 20 neue Artefakte (2 je Planet) und die Stationsauswahl im Karten-Editor; `pnpm typecheck` und `pnpm build` grün; gezielte Prüfläufe siehe Log (karte-check, mutationen-check, stationen-check, gmregler-check u. a.).
- **Offen:** eigene 3D-Modelle/Spezialangriffe je neuer Art; eigene GM-Regler für die 50 Mutationswerte (UMA-Werte laufen über den Monster-Regler).
- **Nächster Schritt:** GM-Seite für Mutationswerte (Wirkung/Angriffspause je neuer Mutation) und Feinschliff der neuen Arten (eigene Modelle, Spezialangriffe).
- **Prüfungen:** `pnpm typecheck` und `pnpm build` grün; `karte-check`, `mutationen-check`, `stationen-check`, `auftrag006-check`, `gmregler-check`, `stationen-ui-check` grün; `neue-planeten-check` grün. Ältere Prüfungen mit festen Zahlen sind noch nicht nachgezogen: `archiv-check` (erwartet 10 Gegnertypen/5 Teile/11 Spezies), `gmseiten-check` (9 Arten, 3 Artefakte), `aliens-check` (Schimmer-Arten/Look-Fingerabdrücke), `gm-begegnungen-check` (alte Art-Listen-Fehler).
- **Falle:** `pnpm check` blieb zuletzt an der fremden Prüfung `helden-check` hängen (PIP-Test, nicht von dieser Erweiterung); `gm-begegnungen-check` meldet zwei alte Art-Listen-Fehler.

## Erweiterung: Maps aus GM-Bausteinen reich und interaktiv bauen (Gespräch 2)

Dauer: etwa 90 Minuten

Lowkeys Wunsch: „Und zusätzlich möchte ich dass die maps abwechslungsreich aus den GM Set benutzbaren dingen gebaut wird. wenn dir dinge fehlen um die vision perfekt zu verwirklichen adde einfach neue dinge im GM modus mit denen du die maps noch detailreicher und besser und abwechslungsreicher und interaktiver gestalten kannst. radioaktive steine, pflanzen die einen festhalten. boden der die bewegungsgeschwindigkeit erhöht. und verlangsamt etc“

### Improved prompt

Die Karten sollen wie echte, erlebte Welten wirken, nicht wie eine leere Wiese mit ein paar Felsen: Jede Station bekommt eine eigene, thematisch gebaute Landschaft mit Wahrzeichen, Wegen, Wasser oder Lava, Pflanzen, Felsen, Geheimnissen und Gegnergruppen, die zueinander passen – und alles, was dort steht, ist ein Baustein, den du im Game-Master-Bereich selbst setzen, verschieben und weiterbauen kannst.

Damit die Karten wirklich interaktiv werden, erweiterst du den GM-Baukasten um Dinge, die den Kampf spürbar verändern: radioaktive Steine, die in ihrer Nähe Schaden zufügen und sichtbar warnen; Fangpflanzen, die dich festhalten oder ausbremsen, wenn du durch ihre Ranken läufst; Boden, der schneller macht (federnder Moos- oder Windboden), und Boden, der deutlich ausbremst. Alles davon ist im Karten-Editor wählbar, mit verständlichen Namen und Farben, wird gespeichert und bereinigt wie die anderen Bausteine und wirkt im Kampf wirklich auf Blob oder Gegner.

Die zehn neuen und die fünf alten Planeten sollen sich in ihren Karten klar unterscheiden: Eis mit Rutschflächen und Gletscherzungen, Glut mit Lavakanälen, Kristall mit Splitterfeldern, Sturm mit Windungen, Moor mit Schleimlöchern, Methan mit Gasblasen, Diamant mit funkelnden Adern. Jede Karte bleibt fair: ein freier Landeplatz, erreichbare Gegner und Geheimnisse, keine Sackgassen, und flüssig spielbar. Die Karten werden weiterhin stabil aus Planet und Station erzeugt, eigene GM-Karten können sie überschreiben. Handy zuerst, `pnpm typecheck`, `pnpm build` und die betroffenen Prüfungen bleiben grün.

### Schritte

- [x] Neue interaktive GM-Bausteine: radioaktive Steine, Fangpflanzen, Schnellboden und Zähboden — Datenmodell und Bereinigung in `src/game/karte.ts`, echte Wirkung im Kampf in `src/game/kartenspiel.ts`/`src/game/sim.ts`, Auswahl und Anzeige im Karten-Editor `src/ui/gmkarte.ts`, Prüfungen `karte-check`/`karte-spiel-check`
- [x] Detailreiche, thematische Stationskarten für alle 105 Stationen: Wahrzeichen, Wege, Wasser/Lava, Pflanzen, Felsen, Geheimnisse und Gegnergruppen aus den GM-Bausteinen — `src/game/stationkarten.ts`, Prüfungen `stationen-check`/`karte-spiel-check`/`neue-planeten-check`
- [x] Neue interaktive Bausteine in die erzeugten Stationskarten einstreuen und GM-Regler dafür prüfen — nach Abnahme der ersten beiden Schritte; alle 105 Stationskarten enthalten Strahlstein, Fangpflanze, Schnell- und Zähboden (`src/game/stationkarten.ts` `interaktiveFelder`, `stationen-check` 157, `karte-spiel-check` 225 beim Abschluss grün)

## Korrektur des Run-Systems (Gespräch 2)

Dauer: etwa 180 Minuten

Lowkeys Wunsch: „UMA BLOB – KORREKTUR DES RUN-SYSTEMS“ — Charakterfortschritt geht beim Wechsel zwischen Stationen eines Planeten verloren; ein vollständiger Planeten-Run über alle aufeinanderfolgenden Stationen soll ihn behalten, gespeichert und über „Run fortsetzen“ weiterspielbar sein.

### Improved prompt

Ein vollständiger Planeten-Run führt ohne Bruch durch alle Stationen eines Planeten, von Station 1 bis zum Planetenboss, und endet regulär mit dessen Sieg oder mit dem Tod. Beim erfolgreichen Abschluss einer Station und dem Wechsel zur nächsten bleibt der ganze Charakter erhalten: Level, gesammelte Erfahrung mit Fortschritt, alle Attributverbesserungen, ausgerüstete Mutationen mitsamt Stufen und Upgrades, aktive Setboni, gesammelte Artefakte, erworbene Fähigkeiten, aktuelles und maximales Leben, Mana und andere Ressourcen, Run-Boni aus NPC-Begegnungen, temporäre Währungen, Fortschritt der Sternenbedingungen und die gesamte bisherige Kampfzeit. Es entsteht kein neuer Spielercharakter; nur stationsgebundene Effekte, Gegner, Projektile und Umgebungsobjekte werden zurückgesetzt. Ein zentraler RunState liegt unabhängig von den einzelnen Kampfkarten und eine Verbesserung wird beim Laden niemals doppelt angewendet. Nach jeder abgeschlossenen Station, jeder bestätigten Belohnungsauswahl und jeder bestätigten Mutations- oder Upgrade-Wahl wird automatisch gespeichert; der Spieler kann das Spiel verlassen und über „Run fortsetzen“ an der nächsten Station mit demselben Charakter weitermachen, ohne dass ein erneutes Laden zusätzliche Belohnungen erzeugt. Ein vollständiger Planeten-Run, eine Einzelstation zum Farmen und ein Game-Master-Testkampf sind klar getrennt: innerhalb eines vollständigen Runs zählt jede abgeschlossene Station für diesen Versuch genau einmal, und eine schon geschaffte Station im selben Run erneut zu spielen bringt keine weiteren Level oder Mutationen; Einzelstationen zum Farmen bleiben verfügbar und berühren den gespeicherten vollständigen Run nicht. Erst bei Tod, freiwilligem Abbruch oder dem Sieg über den Planetenboss werden die temporären Charakterverbesserungen zurückgesetzt; DNA, Sterne, Killzähler, Erfolge, Freischaltungen und permanente Verbesserungen bleiben nach den bestehenden Regeln erhalten. Im Game Master lassen sich einstellen: Heilung zwischen Stationen in Prozent, Manaregeneration zwischen Stationen, Beibehaltung von Abklingzeiten, stationsübergreifende Buffs, automatische Speicherung sowie Startlevel, Startmutationen und Startartefakte für Testkämpfe. Handy zuerst; andere bestehende Spielmechaniken bleiben unverändert.

### Schritte

- [>] **Der Run-Zustand reist mit und wird sicher gespeichert** — zentraler, von der Kampfkarte unabhängiger RunState: erfasst und überträgt alle Charakterwerte (Level, XP, Attributverbesserungen, Mutationen mit Stufen, Setboni, Artefakte, Fähigkeiten, Leben/Mana, NPC-Boni, temporäre Währungen, Sternbedingungen, Kampfzeit), Laden ohne doppelte Anwendung, Speicherung mit Bereinigung und einmaliger Stationswertung, Übergaberegeln zwischen Stationen — neu `src/game/run.ts`, Anbindung `src/game/sim.ts`, Prüfung `tools/run-kern-check.mts`
  - Übergabe über `src/game/runSim.ts` mit `sim.runState()` und `new Sim(seed, { run })`. Startkarten werden automatisch vermerkt. Für weitere Wahlplätze `claimReward` verwenden, nach Sieg `completeStation(run, run.runId, stationId, runOptionen())`. Nur bei gültigem Ergebnis mit `autosaveRun(stand, optionen.autoSpeichern)` sichern. `continueRun()` liefert den fortsetzbaren Stand. `time`, DNA und Sternzähler sind kumulativ.
- [>] **Game-Master-Seite für Run- und Testoptionen** — neue GM-Seite mit Reglern für Heilung zwischen Stationen (Prozent), Manaregeneration zwischen Stationen, Abklingzeiten behalten, stationsübergreifende Buffs, automatische Speicherung, Startlevel für Testkämpfe, Startmutationen und Startartefakte für Testkämpfe; Speicherung in `ab.runoptionen.v1` — neu `src/game/runoptionen.ts`, `src/ui/gmrun.ts`, `src/ui/gmrun.css`, Kachel in `src/ui/gm.ts`. Prüfung in `tools/runoptionen-check.mts` (Speicher, acht Einstellungen und Rückwege). Übergabe über `runOptionen()`, Mutationsstufen 1–3.
- [ ] **Stationen laufen als ein Planeten-Run weiter** — vollständiger Planeten-Run über alle Stationen mit mitreisendem Charakter, automatischer Speicherung und „Run fortsetzen“ in der Lobby; Einzelstation zum Farmen und GM-Testkampf getrennt; jede Station zählt einmal je Versuch, Sternbedingungen und Kampfzeit laufen mit; Run-Ende setzt nur temporäre Verbesserungen zurück; GM-Optionen wirken (inkl. Startwerte für Testkämpfe); Funktionsprüfung nach Beispiel (Station 1 mit Level 2, 35 Rest-XP, Scherenmutation und Artefakt → Station 2 exakt so, auch nach NPC-Begegnung, Shop, Neustart und beim Boss) — `src/game/game.ts`, `spielmodi.ts`, `stationen.ts`, `dna.ts`, `galaxien.ts`, `src/ui/hud.ts`, `src/ui/lobby.ts`, `src/ui/beenden.ts`, Prüfung `tools/run-check.mts` und betroffene Bestandsprüfungen
