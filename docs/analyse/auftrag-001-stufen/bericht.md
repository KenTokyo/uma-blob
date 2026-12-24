# UMA Blob – Auftrag 001 (Gespräch 9): Ablauf vom Laufstart bis zur zweiten Stufe

**Stand:** Fassung 33, Arbeitskopie `alienblob-kollegen`, 16.12.2026. Nur gelesen, am Spiel nichts geändert.
**Begriffe im Code:** *Lauf* (Run) = ein Einsatz auf einem Planeten von der Landung bis Sieg/Niederlage. *Stufe* (Stage) = eine Gegnerwelle **innerhalb** eines Laufs auf derselben Karte. *Level* = Erfahrungsstufe des Blobs (1–8), nicht die Karte. „Gebiet 1“ in Lobby und Chat-Zeile ist fester Text.

## Ablauf in einem Satz
Lobby „Starten“ → neue `Sim` für den gewählten Planeten → Absturz-Intro → Stufe 1 steht schon auf dem Feld → alle Gegner der Stufe besiegt → (optional) Zufalls-Begegnung → Stufe 2 bricht aus dem Boden (Banner „Stufe 2 · Pilzfeld“) → … Stufe 3 → Schlussschwarm (Wellen je Planet) → Boss → „Gebiet erobert!“ → Nochmal / Lobby.

## Antworten auf die 10 Fragen

1. **Neuer Lauf:** `game.start()` (`src/game/game.ts:349`) holt einen GM-Testlauf oder den Lobby-Planeten und baut `newSim(planet, seed, true)` (`game.ts:265-272`) → `new Sim(seed, { planet, map: planet, karte })`. Der Sim-Konstruktor (`src/game/sim.ts:403-447`) lädt Stufen-Set, Planetenprofil, Karte, Meteore, Blob-Startwerte (GM-Blobprofil), Boss und stellt Stufe 1 sofort aufs Feld. Danach Intro/Absturz, Spielphase `play` (`game.ts:1750`). „Nochmal“ = `restart()` (`game.ts:328`), gleicher Planet, neuer Seed.
2. **Planeten:** Fünf Planeten in der Lobby (`src/ui/lobbydata.ts:143-195`), ab Werk nur Moosmond offen. Offen/gesperrt nur über GM-Freischaltungen (`src/game/freischalt.ts`, `ab.freischalt.v1`). Je Planet ein Profil (`src/game/planetprofile.ts`: Gegnerarten/-anzahl, Schwierigkeit Leben/Schaden/Tempo, Wetter, Schwerkraft, Strahlung, Schwarm-Wellen, Artefakt-Tabelle), eigener Boss (`src/game/boss.ts`), eigene Karte aus dem Karten-Editor (`src/game/karte.ts`). Die **Stufen** gibt es ab Werk aber nur für Moosmond; andere Planeten spielen Moosmonds Stufen, umgeformt durch ihr Profil (`mapOf`, `encounters.ts:429`).
3. **Stufen:** Daten in `src/game/encounters.ts` (`MapDef.stages`, Werk: Landung, Pilzfeld, Herz des Feldes; je Stufe Gruppen + Wächter + „danach Begegnung“). GM-editierbar, gespeichert `ab.encounters.v1`. Grenzen: bis 8 Stufen, 12 Gruppen je Stufe, Gegnerlevel 1–3 (`LIMITS`, `encounters.ts:96`). Eine eigene Karte mit Spawnpunkten ersetzt die Gruppen (Spawn-`stufe` 1–3 → Stufe 1–3, `sim.ts:76-93`). Im Lauf: `sim.stage`, `sim.phase` (`stage` / `between` / `finale`), jede Stufe = eigene `wave`-Nummer.
4. **Stufe beenden:** Automatisch, sobald kein lebender Gegner der laufenden Welle und nichts mehr in der Warteschlange ist (`sim.ts:2120` → `advance()`, `sim.ts:525`). Sicherung gegen Hänger: Nach Ruhezeit kommen Gegner von selbst, weit entfernte werden nah gesetzt (`safety`). Kein eigener „Stufe geschafft“-Moment; nur nach einer Begegnung ein kurzer Hinweis „Begegnung geschafft!“ (`game.ts:805`).
5. **Siegbedingungen:** Genau eine: alle Stufen + Begegnungen + alle Schwarmwellen leer **und** Boss besiegt (oder keiner da) → `over = 'win'` (`sim.ts:2133-2140`). Niederlage: alle Blobs tot (`sim.ts:1030`). Keine Zeit-, Überlebens-, Sammel- oder Stufenziele; Geheimnisse und Meteore zählen nicht zum Sieg.
6. **Gegner-Spawn:** Stufe 1 sofort an festen Plätzen (`startStage(0, true)`); spätere Stufen über die Warteschlange, nacheinander alle 0,22 s aus dem Boden an ihren Plätzen (`sim.ts:454-480`). Begegnungen: gewichtete Zufallswahl, Gegner mit Zufallsmutationen erscheinen rund um den Blob (`startBetween`, `sim.ts:489`). Schlussschwarm: Wellen um den Blob (`launchWave`, `sim.ts:547`), Anzahl/Abstand aus dem Planetenprofil. Boss danach mit Auftritt. GM-Live-Leiste kann Tempo halten/ändern und Gegner setzen.
7. **Belohnungen:** Erfahrung je Besiegtem (Wächter/Mutanten mit Faktor) → Level-up mit Wahl; DNA je Besiegtem (nur angezeigt, nicht ausgebbar); Meteore zerschlagen → Artefakt (Sternenkranz/Glut, Chance je Planet); Leuchtteich schenkt einmal +40 LP (`game.ts:1266`); Geheimnisse → Erfahrung, Heilung, Artefakt oder Kristalle. Nur Kristalle bleiben über den Lauf hinaus (Lobby-Geldbörse, `game.ts:764`). Für eine geschaffte Stufe gibt es **keine** eigene Belohnung.
8. **Mutationsauswahl:** Teilweise. Beim Level-up drei Karten (`sim.offers()`, `sim.ts:806`): neues Körperteil (6 Stück: Schere, Flügel, Panzer …), Teil-Stufe bis 3 oder Wert (Leben, Kraft, Krit, Tempo). Das Spiel wartet auf die Wahl (`game.ts:1404`). Die 26 Gegner-Mutationen (`src/game/aliens.ts`) gibt es nur für Gegner, der Spieler kann sie nicht wählen. Keine Wahl beim Stufenwechsel.
9. **Übergang zur nächsten Stufe:** Nahtlos im selben Lauf und auf derselben Karte: Banner „Stufe N · Name – noch X Stufen bis zum Schwarm“, Klang, Leuchtring (`game.ts:788-794`), Gegner brechen aus dem Boden. Kein Ladebild, kein Kartenwechsel, keine Pause, keine Heilung, kein Zwischenbildschirm.
10. **Was beim Stufenwechsel bleibt:** Alles, weil es dieselbe `Sim` ist: aktuelle und maximale LP, Level und XP, Körperteile und ihre Stufen, Werte-Perks, Artefakte, DNA, Besiegte, Schadensstatistik, Position, geteilte Blobs, gefundene Geheimnisse. Zwischen zwei **Läufen** bleibt nichts davon (neue `Sim`), nur Kristalle, Bestiarium-Zähler und GM-Einstellungen.

## Übersicht

| Funktion | Bereits vorhanden | Teilweise vorhanden | Noch nicht vorhanden | Zuständige Dateien / Systeme |
| --- | --- | --- | --- | --- |
| Neuen Lauf starten | ✔ Lobby „Starten“, Nochmal, Zur Lobby, GM-Testlauf mit Seed | | | `game.ts` (`start`, `restart`, `toLobby`, `newSim`), `sim.ts` Konstruktor, `ui/hud.ts` |
| Planetenverwaltung | ✔ 5 Planeten, Profile, eigener Boss, eigene Karte | Freischaltung nur per GM; Sieg öffnet keinen Planeten; eigene Stufen nur für Moosmond | Fortschritt „Planet geschafft“ | `ui/lobbydata.ts`, `game/planetprofile.ts`, `game/freischalt.ts`, `game/boss.ts`, `game/karte.ts` |
| Stufenverwaltung | ✔ Stufen als Daten, GM-Editor, bis 8 Stufen | Werk nur 3 Stufen; Gegnerlevel nur 1–3; Karten-Spawnpunkte nur Stufe 1–3 | | `game/encounters.ts`, `sim.ts` (`startStage`, `advance`), `game/karte.ts`, `game/kartenspiel.ts` |
| Stufe beenden | ✔ automatisch bei leerer Welle, Hänger-Sicherung | Rückmeldung nur als Banner der nächsten Stufe | „Stufe geschafft“-Moment | `sim.ts:2120`, `advance()`, `safety()`, `game.ts:788` |
| Siegbedingungen | ✔ alles besiegt + Boss → Sieg; alle Blobs tot → Niederlage | | Andere Ziele (Zeit, Überleben, Sammeln), Sieg je Stufe | `sim.ts:2133-2140`, `sim.ts:1030`, `game.ts:962`, `hud.results` |
| Gegner-Spawn | ✔ feste Gruppen, Wächter, Begegnungen, Schwarmwellen, Boss | Gegnerstärke wächst nicht mit Stufe/Spielerlevel (Level 1–3) | | `sim.ts` (`startStage`, `startBetween`, `launchWave`, Warteschlange), `encounters.ts`, `planetprofile.ts`, `data.ts` |
| Belohnungen | ✔ XP, Level-up-Wahl, Artefakte aus Meteoren, Teich-Geschenk, Geheimnisse | DNA nur Anzeige; nur Kristalle bleiben | Belohnung je Stufe; Lauf-Lohn in der Lobby | `sim.ts` (Kill, Meteor, `gift`), `game.ts:721-765`, `geheimnis.ts`, `freischalt.ts` |
| Mutationsauswahl | ✔ Level-up-Karten (Teil neu / Teil-Stufe / Wert) | Spieler wählt nur aus 6 Körperteilen | Gegner-Mutationen für den Spieler; Wahl beim Stufenwechsel | `sim.offers/choose`, `data.ts` (`PARTS`, `XP_STEPS`), `aliens.ts` (`MODS`), `hud.levelUp` |
| Übergang zur nächsten Stufe | ✔ nahtlos im Lauf mit Banner | | Zwischenbildschirm, Kartenwechsel, Pause/Heilung zwischen Stufen | `sim.advance/startStage`, `game.ts:788-794` |
| Werte beim Stufenwechsel | ✔ alles bleibt (gleiche Sim) | | Übergabe von Werten in einen neuen Lauf/eine neue Karte | `sim.ts` (Felder `blobs`, `parts`, `perks`, `artefacts`, `level`, `xp`, `dna`) |

## Was es für einen Planeten mit sieben Stufen bräuchte

**Weg A – sieben Stufen in einem Lauf auf einer Karte (klein, empfohlen als erster Schritt):**
- Die Daten erlauben schon bis 8 Stufen; der GM könnte heute 7 anlegen. Es fehlen sinnvolle Werks-Stufen 4–7 für Moosmond (und je Planet eigene Stufen statt Moosmonds Kopie).
- Gegnerlevel über 3 hinaus: `Lvl`-Typ, `LIMITS.level`, `HP_BY_LEVEL` / `DMG_BY_LEVEL` in `sim.ts:99-101`, Karten-Spawn-`stufe` 1–3 → 1–7. Sonst wird es ab Stufe 4 nicht schwerer.
- XP-Kurve (`XP_STEPS`, max. Level 8) auf etwa doppelt so viele Gegner strecken, sonst ist der Blob nach Stufe 3–4 fertig gelevelt.
- „Stufe geschafft“-Moment mit kleiner Belohnung (z. B. Heilung, Extrawahl) und eine Stufenanzeige „3/7“ im HUD.
- Finale und Boss bleiben nach Stufe 7; Messskript (`tools/analyse-lauf.mts`) für Dauer und Schwierigkeit nachziehen.

**Weg B – jede Stufe eine eigene Karte/Szene (groß):**
- Spielstand des Laufs (LP, Level/XP, Teile, Perks, Artefakte, DNA) aus der alten `Sim` in eine neue übergeben – heute baut jede `Sim` alles frisch.
- `game.ts` braucht einen Stufenwechsel ohne Lobby (neue Karte laden, Welt neu bauen, kurzer Übergang); Karten-Editor je Planet **und** Stufe.
- Fortschritt speichern (Stufe x von 7 erreicht, Planet geschafft → nächster Planet offen über `freischalt.ts`), Ergebnisbild je Stufe und für den ganzen Planeten.

Unabhängig vom Weg: Sieg sollte den nächsten Planeten öffnen, und „Gebiet 1“ müsste dem echten Planeten/der Stufe folgen.
