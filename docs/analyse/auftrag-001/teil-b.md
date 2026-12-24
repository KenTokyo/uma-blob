# Auftrag 001 – Teil B: Bereiche 6–10

Stand: Arbeitsordner `alienblob-kollegen`, Zweig `kollegen` mit den noch nicht eingecheckten Änderungen der Kollegen, 15.12.2026.
Nur gelesen und gemessen, nichts am Spiel geändert.

**So ist gemessen:** Ein eigenes Wegwerf-Skript (nicht im Ordner) ließ die echte Spiellogik `Sim` aus `src/game/sim.ts` ohne Browser laufen: 30 Seeds × 2 Spielweisen, Werkseinstellung, Schritt 1/60 s, Level-up-Wahl immer die erste Karte.
- **„ohne Eingabe“:** kein Heilen, kein Teilen.
- **„mit Hilfe“:** heilt unter 50 % Leben und teilt sich ab 3 wachen Gegnern, wie `tools/sim-check.mts`.

Alle Zeiten sind **Sim-Sekunden**. Darin fehlen: Landeflug, die 7 Vorführungen nach dem Level-up (je 3,4 s, `sim.ts:1212`), die Bedenkzeit bei der Wahl, Zeitlupe und Kamerafahrten (Teich, Raupe).

**Status:**
- **[geprüft]**: im Code gelesen oder mit der Sim gemessen.
- **[Vermutung]**: abgeleitet oder nur im Browser prüfbar.

---

## 6. Erfahrungspunkte und Levelsystem

| Kriterium | Befund | Beleg | Status |
| --- | --- | --- | --- |
| Aktueller Implementierungsstand | Feste XP-Tabelle mit 7 Schritten (18, 40, 62, 82, 100, 130, 160 = 592 XP). Höchstes Level ist 8. XP gibt es nur fürs Besiegen: Art-XP × (1 + 0,1 × (Gegnerstufe − 1)), × Elite-Faktor und Wächter-`xpMul`. Jeder Level-up erhöht `pending` und öffnet eine Wahl aus 3 Karten. Der Grundschaden steigt je Level um 0,6. | `src/game/data.ts:79`, `src/game/sim.ts:418`, `src/game/sim.ts:631`, `src/game/sim.ts:637-640`, `src/game/sim.ts:426` | [geprüft] |
| Bereits funktionierende Bestandteile | Die Sim erreicht in 60/60 Läufen Level 8. Mehrere Level-ups auf einmal werden nacheinander abgearbeitet. Die Wahl kommt erst, wenn nichts dagegen spricht: keine Zeitlupe, kein Teilen, kein offenes Fenster. Es gibt Effekte, Klang und Zeitlupe (`slow = 0.7`). Helfer-Käfer (Teilen/Ruft Hilfe) geben 0 XP, also kein XP-Farmen. | `src/game/game.ts:875-878`, `src/game/game.ts:687-696`, `src/game/sim.ts:629-631` | [geprüft] |
| Fehlende Funktionen | Kein Level über 8: Danach verfallen die restlichen XP. Gemessen gibt ein Lauf 610–660 XP, also 18–68 XP zu viel. Kein Level und keine XP über den Lauf hinaus: Profil „Stufe 1“ ist fest, DNA wird nur gezählt und nie ausgegeben. Es gibt keine XP-Quelle außer Kills, also keine Boni für Tempo, Treffer ohne Schaden oder Wächter-Serien. | `src/game/sim.ts:637`, `src/ui/hud.ts:863`, `src/ui/hud.ts:97` | [geprüft] |
| Technische Schwachstellen | Die Kurve ist an genau einen Lauf mit rund 38 Gegnern angepasst. Mehr Stufen über den GM-Editor ändern das Tempo stark, die Tabelle wächst aber nicht mit. `xpNeed` nimmt über Level 8 den letzten Wert, das wird nie erreicht und ist toter Code. Der letzte Level-up kommt gemessen nur 1–6 s vor dem Sieg (z. B. 147 s bei 150 s Laufzeit), die letzte Wahl ist damit fast wirkungslos. | `src/game/sim.ts:418`, `src/game/encounters.ts:95-99` | [geprüft] |
| Abhängigkeiten | Hängt an der Gegnerzahl je Stufe (Bereich 8), den Art-XP in `BASE_SPECIES`, den Mutations-Boni (+25 % XP je Mutation bei Begegnungen), der Level-up-Oberfläche (`hud.levelUp`) und der Vorführung (`startEncore`). | `src/game/data.ts:21-33`, `src/game/sim.ts:23`, `src/ui/hud.ts:782` | [geprüft] |
| Empfohlene Verbesserungen | (1) Die Kurve so legen, dass Level 8 bei etwa 75 % des Laufs kommt und nicht in den letzten Sekunden. (2) XP-Überschuss nach Level 8 in DNA oder Punkte umwandeln. (3) Die XP-Kurve aus der Gegnerzahl der Karte ableiten (oder je Karte speichern). (4) Meta-Level und DNA dauerhaft speichern (Profil, Talentbaum). | `src/game/data.ts:79`, `src/game/sim.ts:637-640`, `src/ui/hud.ts:863` | [Vermutung] |
| Geschätzter Entwicklungsaufwand | Kurve und Überschuss: 0,5–1 PT. Kurve je Karte: 1–2 PT. Meta-Level mit Speicher: 3–5 PT (mit Bereich 11). | `src/game/data.ts:79`, `src/game/sim.ts:418` | [Vermutung] |
| Priorität | **2**: Die Kurve funktioniert, aber die letzte Wahl verpufft und nichts bleibt über den Lauf hinaus. | `src/game/sim.ts:637` (Kappe bei Level 8), Messung 60 Läufe | [Vermutung] |

- **XP-Bedarf je Level:** L1→2: 18 · L2→3: 40 · L3→4: 62 · L4→5: 82 · L5→6: 100 · L6→7: 130 · L7→8: 160. Zusammen 592 XP für Level 8.
- **XP je Art (Stufe 1):** Zwick 10 · Falter 10 · Panzer 16 · Spucker 12 · Heilmade 13 · Nippelzwicker 15. Gegnerstufe 2 gibt +10 %, Stufe 3 +20 %. Wächter geben ×2,5 bis ×3.
- **Level-up-Zeitpunkte, Median ohne Eingabe (Sim-Sekunden):** L2 ≈ 14 s · L3 ≈ 37 s · L4 ≈ 52 s · L5 ≈ 79 s · L6 ≈ 98 s · L7 ≈ 123 s · L8 ≈ 141 s. Der Lauf endet nach ≈ 147 s.
- **Ablauf je Lauf:** 7 Level-ups, also 7 Wahlen, gefolgt von 7 × 3,4 s Vorführung (≈ 24 s Spielzeit, die nicht in der Sim-Zeit steckt).
- **Erste Wahl:** gemessen bei 11–14 s Sim-Zeit in allen 60 Läufen.

---

## 7. Mutationen und kombinierbare Fähigkeiten (Teile, modparts, Zugaben beim Level-up)

| Kriterium | Befund | Beleg | Status |
| --- | --- | --- | --- |
| Aktueller Implementierungsstand | Zwei getrennte Systeme. **Spieler:** 6 Körperteile, jedes in 3 Stufen (je Stufe +45 % Wucht/Schaden). Dazu 4 Werte-Boni („Perks“, beliebig stapelbar) und 3 Artefakte aus Meteoriten. Die Wahl nach jedem Level-up zeigt 3 Karten: neues Teil, Teil-Stufe oder Perk. Danach folgt eine 3,4-s-Vorführung („Zugabe“) an 3 Attrappen. **Gegner:** 26 „Mutationen“ in 6 Plätzen (Kopf, Körper, Hand, Rücken, Füße, Spezial), höchstens eine je Platz, jede mit eigenem 3D-Teil (`modparts.ts`). Dazu 4 Varianten (nur Nippelzwicker) und 5 Farben. | `src/game/data.ts:44-64`, `src/game/sim.ts:503-535`, `src/game/sim.ts:538-555`, `src/game/aliens.ts:19-66`, `src/game/aliens.ts:86-95`, `src/creatures/modparts.ts:1-13` | [geprüft] |
| Bereits funktionierende Bestandteile | Alle 6 Spieler-Teile wirken in der Sim, jedes mit eigenem Schaden (Schadensliste im Ergebnis). Neue Teile bevorzugen Arten, die schon besiegt wurden (`killedKinds`). Gegner-Mutationen wirken in der Sim (Werte in `MOD`) und sind als 3D-Teile sichtbar. Begegnungen würfeln je Gegner Mutationen aus ihrer Liste (`rollMutations`), gleicher Seed ergibt dasselbe Ergebnis. Workshop und GM-Seite setzen Mutationen je Art oder Wächter. `pnpm check` prüft jedes Teil an jeder Art. | `src/game/sim.ts:505-507`, `src/game/encounters.ts:452`, `src/ui/hud.ts:853-858`, README „Prüfen“ (`aliens-check.mts`) | [geprüft] |
| Fehlende Funktionen | Der Spieler kann **keine** der 26 Gegner-Mutationen selbst bekommen; „Mutation“ meint für den Spieler nur die 6 Teile. Es gibt keine echten **Kombinationen**: Teile wirken nebeneinander, Synergien (etwa Flügel + Sporen) gibt es nicht. Kein Neu-Würfeln, kein Ablehnen, kein Bann. Die Artefakte sind keine Wahl, sie kommen nur aus Meteoriten. Die Lobby-Kachel „UMA-Dex“ verspricht „Mutationen“, ist aber nur eine Vorschau. | `src/game/sim.ts:503-524`, `src/ui/lobbydata.ts:30` | [geprüft] |
| Technische Schwachstellen | Die Angebots-Logik schiebt neue Teile vor: Solange welche fehlen, ist die erste Karte immer ein neues Teil. Wer stets die erste Karte nimmt, hat nach 5 Wahlen alle 6 Teile und kommt erst danach auf Stufe 2; Stufe 3 ist in 60 Läufen nur 10-mal entstanden. Bei 7 Wahlen gegen 5 neue Teile + 12 Teil-Stufen sind Builds wenig verschieden. Die erste Wahl zeigt immer 3 neue Teile. Danach füllt ein Perk höchstens den letzten freien Platz (60 % Teil-Stufe gegen 40 % Perk), daher sind Perks selten. Möglicher Darstellungsfehler: Die späteren Werkstatt-Regeln `.pick`/`.picks` in `style.css` überschreiben bei gleicher Gewichtung die Level-up-Karten (grid → flex, Mindesthöhe 124 → 52 px, eigener Hintergrund). | `src/game/sim.ts:510-521`, `src/ui/style.css:257-258`, `src/ui/style.css:407-418` | [geprüft] (Code), Aussehen [Vermutung] |
| Abhängigkeiten | Hängt an der XP-Kurve (Bereich 6; bestimmt die Zahl der Wahlen), der Kampf-Sim (Schaden je Teil), den 3D-Teilen des Blobs (`parts.ts`, `setParts`) und der Käfer (`modparts.ts`, `beetles.ts`), der Werkstatt (`aliens.ts`) und den Begegnungen (`encounters.ts`). | `src/game/game.ts:831-848`, `src/creatures/parts.ts:1`, `src/creatures/modparts.ts:18-21` | [geprüft] |
| Empfohlene Verbesserungen | (1) Die Angebote mischen: höchstens 1 neues Teil je Wahl, dazu Stufe und Perk, damit früh Tiefe entsteht. (2) 3–5 sichtbare Synergien zwischen Teilen (z. B. Sporen + Fühler: Blitz springt auf Sporen). (3) Besiegten Mutanten eine Mutation abnehmen (DNA ausgeben) – das passt zum Spiel-Thema. (4) 1 × Neu-Würfeln je Lauf. (5) Den CSS-Konflikt der Karten beheben (Werkstatt-Klassen umbenennen). | `src/game/sim.ts:510-521`, `src/ui/style.css:407-418` | [Vermutung] |
| Geschätzter Entwicklungsaufwand | Angebots-Logik und Gewichte: 0,5–1 PT. CSS-Konflikt: 0,25 PT. Synergien: 3–6 PT. Spieler-Mutationen aus Gegnern (Sim, 3D am Blob, Oberfläche): 6–10 PT. | `src/game/sim.ts:503-535`, `src/creatures/modparts.ts:1-13` | [Vermutung] |
| Priorität | **2**: Viel Inhalt ist schon da (26 Gegner-Mutationen, 6 Teile), aber die Wahl des Spielers bleibt flach und fast festgelegt. | `src/game/sim.ts:510-521` | [Vermutung] |

- **Spieler-Optionen:** 6 Teile (Tackle immer dabei, 5 zu gewinnen) × 3 Stufen = 5 Neu- und 12 Stufen-Karten. Dazu 4 Perks (+35 Leben · +2 Schaden · +10 % Krit · +15 % Angriffstempo) und 3 Artefakte (Sterne, Glut, Zeit −25 % Abklingzeit).
- **Gegner-Mutationen:** 26 in 6 Plätzen.
  - Kopf 4 · Körper 5 · Hand 5 · Rücken 3 · Füße 4 · Spezial 5.
  - Davon 5 Nippelzwicker-Merkmale und der Blutzwicker.
- **Varianten:** 4 Varianten. „Gemischt“ macht ≈ 28 % zu einer Variante (Elite am seltensten, Gewicht 1 : 2 : 2).
- **Pro Wahl:** 3 Karten. Nach der Wahl heilt der Blob 15 % seines Maximallebens, dann folgt die 3,4 s lange Vorführung.
- **Gemessene Teil-Stufen (Bot mit erster Karte, 60 Läufe):** am Ende alle 6 Teile auf Stufe 1, 1–2 davon auf Stufe 2, Stufe 3 nur 10-mal. Perks: 0-mal (der Bot nimmt die erste Karte, die immer ein neues Teil oder eine Stufe ist).

---

## 8. Gegnererstellung und Spawn-System

| Kriterium | Befund | Beleg | Status |
| --- | --- | --- | --- |
| Aktueller Implementierungsstand | Daten-getrieben über ein `EncounterSet`. Je Karte gibt es feste Stufen aus Gruppen (Mitte, Artenliste, Level 1–3) und Wächtern (feste Orte). Zwischen den Stufen kommen gewichtete Zufalls-Begegnungen mit Mutationen, am Ende ein Schwarm (8 Gegner, Level 3) rund um den Blob. Stufe 1 steht beim Start da. Spätere Stufen „brechen aus dem Boden“: in Schlange, alle 0,22 s einer. Begegnungen: erster nach 0,9 s, dann alle 0,3 s, Anführer +0,5 s. Schwarm alle 0,28 s, 4–5,6 Einheiten um den Blob. | `src/game/encounters.ts:1-29`, `src/game/sim.ts:242-268`, `src/game/sim.ts:277-303`, `src/game/sim.ts:325-330`, `src/game/sim.ts:1251-1266`, `src/game/sim.ts:23` | [geprüft] |
| Bereits funktionierende Bestandteile | `sanitize` macht aus jeder Eingabe ein gültiges Set: Grenzen, freie Orte, nie im Teich. Eine Sicherung verhindert hängende Stufen: nach 25 s ohne Kampf kommen die Gegner selbst, nach 40 s werden sie zum Blob gesetzt. Gruppen wachen gemeinsam auf (Sichtweite 5,4). Ein GM-Editor ohne Code ist vorhanden. Alles hängt am Seed und ist wiederholbar. Gemessen: 60/60 Läufe enden, 0 Notversetzungen (`warp`). | `src/game/encounters.ts:394`, `src/game/sim.ts:14`, `src/game/sim.ts:1176-1199`, `src/game/sim.ts:1024-1028` | [geprüft] |
| Fehlende Funktionen | Kein zeitgesteuerter Spawn, keine Endloswellen, keine Spawnrate pro Minute: Jede Welle ist eine fest gezählte Liste. Gegnerlevel nur 1–3; nichts skaliert mit dem Spielerlevel (Spieler-Level 8 gegen Gegner-Level 3). Keine Ränder, keine Spawn-Ankündigung vor Ort (nur das Banner). Kein Boss mit Phasen, die Riesenraupe ist Kulisse. Nur Karte 1 hat Daten. | `src/game/encounters.ts:35`, `src/game/encounters.ts:95-99`, `src/game/sim.ts:42-44` | [geprüft] |
| Technische Schwachstellen | **Der Schwierigkeitsgrad ist sehr niedrig:** 60/60 Siege, auch ganz ohne Eingabe. Niedrigstes Leben im Lauf: Median 70 %, schlechtester Lauf 6 % (30 Seeds). Leben je Level `[1.5, 1.5, 2.7, 3.4]`, der Index ist direkt das Level, Eintrag 0 wird nie genutzt. `SWARM_AT = 7` in `data.ts` wird nirgends gelesen und ist toter Code. Gegner-Schaden auf Level 1 nur 0,55 × Art-Wert. | `src/game/sim.ts:42-44`, `src/game/data.ts:99` | [geprüft] |
| Abhängigkeiten | Hängt an der Karte (`layout.ts`: Hindernisse, Teich, Meteoriten), der Werkstatt (`aliens.ts`: Arten-Werte, Plätze, Varianten), dem Speicher (`ab.encounters.v1`), der Sim-Schleife und der Darstellung (`game.ts`: Banner, Ring, Effekte bei `spawn`, `stage`, `encounter`). | `src/game/encounters.ts:37-40`, `src/game/game.ts:647-678` | [geprüft] |
| Empfohlene Verbesserungen | (1) Gegnerlevel bzw. Leben und Schaden an Stufe oder Spielerlevel koppeln, Ziel 70–85 % Siegquote bei sinnvoller Bedienung statt 100 % ohne Eingabe. (2) Begegnungen auch nach Stufe 3 und im Schwarm. (3) Je Stufe einen Druck-Faktor in den Daten (HP/DMG ×), im GM-Editor sichtbar. (4) Toten Code entfernen. (5) Einen Endgegner mit Phasen statt reinem Schwarm. | `src/game/sim.ts:42-44`, `src/game/encounters.ts:112-158`, `src/game/data.ts:99` | [Vermutung] |
| Geschätzter Entwicklungsaufwand | Balance-Faktoren je Stufe plus Mess-Skript: 1–2 PT. Skalierung mit dem Spieler: 1–2 PT. Endgegner mit Phasen: 4–8 PT. | `src/game/sim.ts:42-44`, `src/game/encounters.ts:95-99` | [Vermutung] |
| Priorität | **1**: Ohne Niederlage-Risiko tragen weder Wahlen noch Heilen und Teilen Gewicht. | `src/game/sim.ts:712` (Niederlage), Messung 60/60 Siege | [Vermutung] |

- **Gegner ab Werk** (Leben: Art-Leben × Faktor; Schaden: Art-Schaden × Faktor):

  | Teil | Gegner | Level | Leben | Schaden |
  | --- | --- | --- | --- | --- |
  | Stufe 1 „Landung“ | 5 + Wächter Hörnchen-Horst | 1 | ×1,5 | ×0,55 |
  | Stufe 2 „Pilzfeld“ | 8 + Wächter Plattfuß-Paule | 2 | ×1,5 | ×0,55 |
  | Stufe 3 „Herz des Feldes“ | 6 + Wächter Kaiser Kringelblick | 3 | ×2,7 | ×0,75 |
  | Schwarm | 8 | 3 | ×2,7 | ×0,75 |

  Der Faktor ×3,4 / ×0,9 aus der Tabelle (Index 3) wird bei Level 1–3 nie benutzt.
- **Begegnungen:** 2 je Lauf (nach Stufe 1 und 2). Pool mit 4 Begegnungen, Gewichte 30 / 25 / 20 / 20, je 3–5 Gegner auf Level 2 mit 1 Mutation. Gemessen 6–10 Begegnungs-Gegner je Lauf.
- **Gegner je Lauf:** 36–40 (gemessen), davon 30 fest.
- **Sicherung:** wach machen nach 25 s, zum Blob setzen nach 40 s (in Abstand 4).
- **Grenzen im Editor:** 8 Stufen · 12 Gruppen · je Gruppe 8 Gegner · 6 Wächter · 24 Begegnungen · Schwarm 16.

---

## 9. Stage- und Run-Verwaltung (Gebiete, Level, Lobby → Run → Ende)

| Kriterium | Befund | Beleg | Status |
| --- | --- | --- | --- |
| Aktueller Implementierungsstand | Ablauf: Lobby → „Starten“ → Landeflug (Intro) → Spiel → Wahl → Zugabe → Spiel … → Sieg oder Niederlage → Ergebnis („Nochmal spielen“ / „Zur Lobby“). Im Lauf gilt die Reihenfolge Stufe → Begegnung → nächste Stufe … → Schwarm → Sieg. Niederlage: alle Blobs tot. Jeder Lauf bekommt einen Zufalls-Seed. | `src/game/game.ts:29`, `src/game/sim.ts:311-322`, `src/game/sim.ts:712`, `src/game/sim.ts:1272-1276`, `src/game/game.ts:48`, `src/game/game.ts:234-250`, `src/ui/hud.ts:852-886` | [geprüft] |
| Bereits funktionierende Bestandteile | Stufen-Banner zeigen, wie viel noch fehlt („noch N Stufen bis zum Schwarm“). Die HUD-Anzeige „Noch N Gegner“ zählt kommende Stufen mit. Neustart und Rückkehr zur Lobby bauen die Welt sauber neu (`reset`). Pause hält Spiel und Ton an. Tempo stufenlos 1×–2×. Ändert der GM die Stufen, während die Lobby offen ist, wird der wartende Lauf neu gebaut. | `src/game/game.ts:647-653`, `src/game/sim.ts:411-417`, `src/game/game.ts:209-232`, `src/game/game.ts:201`, `src/ui/hud.ts:120` | [geprüft] |
| Fehlende Funktionen | **Nur ein Gebiet:** Planeten 2–5 sind fest `open: false`. Die Freischaltung („Schließe Planet 1 ab“) ist nur Text, weil ein Sieg nirgends gespeichert wird. Die Planetenwahl gibt keine Karte an die Sim weiter (`new Sim(seed)` immer ohne `map`, also Moosmond). Keine Folge von Gebieten in einem Lauf, kein Fortschritt oder Lohn über den Lauf hinaus (Punkte und Kristalle bleiben 0). Kein Fortsetzen eines abgebrochenen Laufs. | `src/ui/lobbydata.ts:143`, `src/ui/lobbydata.ts:154`, `src/ui/lobbydata.ts:219-223`, `src/game/game.ts:48`, `src/game/game.ts:235`, `src/game/encounters.ts:4` | [geprüft] |
| Technische Schwachstellen | **Ein Lauf ist kurz:** 121–193 s Sim-Zeit ohne Eingabe (Median 147 s), mit Hilfe 108–160 s (Median 129 s). Echte Spielzeit bei 1× schätzungsweise 3–3,5 min, bei 2× kürzer. Kein Lauf ging verloren, also gibt es keinen echten Sieg-Moment. `game.ts` steuert die Phasen über Text-Werte und Bedingungen in `update`; ein eigener Zustandsautomat fehlt. Die Sim-Zeit läuft während der Zugabe nicht weiter, Zeitangaben im Ergebnis sind daher kürzer als die echte Zeit. | `src/game/game.ts:860-881`, `src/game/sim.ts:1204-1214`, `src/ui/hud.ts:863` | [geprüft] (Messung), Echtzeit [Vermutung] |
| Abhängigkeiten | Hängt an Lobby (`lobby.ts`, `lobbydata.ts`), `encounters.ts` (Karten und Stufen), Speichern und Progression (Bereich 11, fehlt), HUD-Ergebnisbild und den Gebiets-Farben der Werkstatt (`setGebiet`). | `src/ui/lobby.ts:311-318`, `src/game/aliens.ts:116-120` | [geprüft] |
| Empfohlene Verbesserungen | (1) Sieg je Planet speichern und Planet 2 damit öffnen (die Daten tragen schon `maps[planetId]`). (2) Die gewählte Planeten-ID an `new Sim(seed, { map })` geben. (3) Ein Lauf-Lohn (Punkte/DNA) im Ergebnis, der in der Lobby ankommt. (4) Mehr Druck oder Länge: Ziel 5–8 min je Lauf. (5) Die Phasen in einen kleinen Zustandsautomaten auslagern. | `src/ui/lobbydata.ts:219-223`, `src/game/game.ts:48`, `src/game/game.ts:235` | [Vermutung] |
| Geschätzter Entwicklungsaufwand | Speichern, Freischalten und Karten-ID: 1–2 PT. Zweites Gebiet mit eigenen Stufen-Daten (ohne neue Grafik): 2–4 PT. Mit eigener Welt-Grafik: 8–15 PT. Lauf-Lohn mit Lobby-Anzeige: 1–2 PT. | `src/ui/lobbydata.ts:143-195`, `src/game/encounters.ts:116-158` | [Vermutung] |
| Priorität | **2**: Der Lauf selbst ist stabil. Es fehlt der Grund, einen zweiten Lauf zu spielen. | `src/game/sim.ts:1272-1276`, `src/ui/lobbydata.ts:154` | [Vermutung] |

- **Lauf-Länge (Sim-Sekunden, 30 Seeds je Spielweise):**

  | Spielweise | min | Median | max |
  | --- | --- | --- | --- |
  | ohne Eingabe | 121 | 147 | 193 |
  | mit Hilfe | 108 | 129 | 160 |

- **Stufen-Start (Median ohne Eingabe):** Stufe 2 bei ≈ 54 s · Stufe 3 bei ≈ 102 s · Schwarm bei ≈ 133 s.
- **Siegquote:** 60/60 (100 %). Kein einziger Neustart nach Niederlage war im Test nötig.
- **Pro Lauf:** 1 Gebiet, 3 Stufen, 2 Begegnungen, 1 Schwarm, 3 Wächter. 7 Wahlen.
- **Zusätzliche Echtzeit (aus dem Code abgeleitet):**
  - Intro 2,7 s + Flug
  - 7 × 3,4 s Zugabe
  - je Wahl ≥ 0,75 s Sperre
  - 2 Kamerafahrten à 2–2,2 s

---

## 10. Benutzeroberfläche und mobile Bedienbarkeit

| Kriterium | Befund | Beleg | Status |
| --- | --- | --- | --- |
| Aktueller Implementierungsstand | HTML-HUD über dem 3D-Bild. Oben links Einstellungen und Teile, oben rechts Gebiets-Balken, DNA und „Noch N Gegner“, rechts die Schadensliste. Unten Heilen, Teilen, Befehl, XP- und Leben-Balken, Werte, Zeit, Tempo-Regler (1×–2×) und Pause. Dazu Fenster für Level-up, Pause, Einstellungen, Befehle und Ergebnis. Die Lobby hat Planeten-Karussell, „Starten“ und 9 Kacheln. Im Spiel gibt es nur eine Berührungsart: Tippen nahe einem Gegner (62 px) setzt den Fokus. | `src/ui/hud.ts:87-125`, `src/ui/hud.ts:782-832`, `src/game/game.ts:199`, `src/game/game.ts:316-317`, `src/ui/lobby.ts:118-155` | [geprüft] |
| Bereits funktionierende Bestandteile | Viewport mit `viewport-fit=cover`. Ränder über `safe-area` oben und unten, seitlich in `phone.css` und der Lobby. `touch-action` ist gesetzt. Tipp-Flächen meist ≥ 44 px (Knöpfe 62 px, ab einer Höhe ≤ 720 px 54 px). Es gibt eine eigene Querformat-Regel für Handys. Die Kamera passt sich an (13,2 Einheiten Breite oder 19,5 Tiefe). Meldungen kommen einzeln, nie gestapelt. „Weniger Bewegung“ wird in Lobby, Vorschau-Seiten, GM und 3D-Planet beachtet. Lobby-Abläufe sind durch `pnpm check` auf einem Browser-Ersatz geprüft. | `index.html:5`, `src/ui/style.css:9-14`, `src/ui/phone.css:10-31`, `src/ui/phone.css:48-99`, `src/game/camera.ts:28`, `src/ui/overworld.ts:10-39`, `src/ui/lobby.css:426` | [geprüft] |
| Fehlende Funktionen | Im Spiel gibt es keine Tasten: keine Leertaste oder Esc für Pause, keine Tasten für Heilen und Teilen. Vollbild nur per F4, ohne Knopf. Kein „Weniger Bewegung“ im Spiel-HUD (`style.css`), obwohl es dort Wackeln, Sonnenstrahl und Banner gibt. Kein `aria-live` für Meldungen. Zoomen mit zwei Fingern ist gesperrt (`user-scalable=no`). Keine Hochformat-Regel; alles unter 560 px Höhe im Querformat gilt nur bei `pointer: coarse`. | `src/main.ts:93`, `src/ui/hud.ts:318-340`, `index.html:5`, `src/ui/phone.css:48` | [geprüft] |
| Technische Schwachstellen | **(a) Level-up-Karten:** Die Werkstatt-Regeln `.pick`/`.picks` (`style.css:407-418`) stehen später als die Kartenregeln (`style.css:257-258`), bei gleicher Gewichtung. Damit gelten für die Level-up-Karten `display:flex`, `min-height:52px`, ein schlichter Hintergrund, 14 px Namen und ab 560 px zwei Spalten. Die zentrale Entscheidung sieht dann vermutlich falsch aus. **(b)** `phone.css` wird nur über `chat.ts` geladen; fällt der Chat weg, fehlt das Handy-Layout. **(c)** Kleinste Schriften im HUD 9,5–10 px (am Handy auf 11–12 px angehoben), Lobby-Stempel ≈ 9 px. **(d)** Ab 1200 px Breite wird per `zoom: 1.35` vergrößert. | `src/ui/style.css:257-258`, `src/ui/style.css:407-418`, `src/ui/chat.ts:7`, `src/ui/style.css:79`, `src/ui/style.css:144`, `src/ui/style.css:320`, `src/ui/lobby.css:281` | [geprüft] (Code), Aussehen [Vermutung] |
| Abhängigkeiten | Hängt an `hud.ts` (fast 900 Zeilen, alle Fenster in einer Klasse), `style.css` und `phone.css`, dem Chat-Modul (lädt `phone.css`), der Kamera (`camera.ts`), den Lobby-Modulen und dem Prüf-Browser (`tools/shot.mjs`, außerhalb von `pnpm check`). | `src/ui/hud.ts:1`, `src/ui/chat.ts:7`, `tools/scenes/voll.mjs` | [geprüft] |
| Empfohlene Verbesserungen | (1) Die Werkstatt-Klassen umbenennen (z. B. `.wpick`) und die Level-up-Karten auf 360×640, 390×844 und im Querformat ansehen. (2) `phone.css` direkt in `main.ts` laden. (3) `prefers-reduced-motion` auch in `style.css`. (4) Leertaste/Esc = Pause, Q/E = Heilen/Teilen, ein Vollbild-Knopf. (5) Schriften unter 11 px anheben. | `src/ui/style.css:407-418`, `src/ui/chat.ts:7`, `src/main.ts:93` | [Vermutung] |
| Geschätzter Entwicklungsaufwand | (1)–(2): 0,5 PT. (3)–(5): 1–2 PT. Ein eigener UI-Test für Level-up und Querformat: 1–2 PT. | `src/ui/style.css:257-258`, `src/ui/style.css:407-418` | [Vermutung] |
| Priorität | **1** für den Karten-Konflikt (klein, trifft aber den wichtigsten Moment), **3** für den Rest. | `src/ui/style.css:257-258`, `src/ui/hud.ts:782-832` | [Vermutung] |

- **Tipp-Flächen:**
  - Aktionsknöpfe 62 px (54 px bei Höhe ≤ 720 px).
  - Pause, Tempo und Lobby-Kugeln mindestens 44 px.
  - Klein: Regler-Knopf 19 px, Schalter-Zeile 34 px, „Neu beginnen“ ≈ 13 px Schrift mit 8 px Rand.
- **Level-up-Fenster:** 3 Karten. Tippen ist die ersten 750 ms gesperrt (gegen Fehltipps), dann folgen 430 ms Auswahl-Effekt. Die Spiellogik steht in dieser Zeit still; nur die Bilder im Hintergrund laufen mit 0,35 × Tempo (`game.ts:880`).
- **Querformat:** nur 1 Regel (`pointer: coarse`, Höhe ≤ 559 px). Die Fußleiste wird dann ein Raster mit 138 px und 224 px breiten Spalten.
- **Kamera:** 30° Blickwinkel. Im Hochformat bleibt die Breite (13,2 Einheiten) fest, im Querformat ist mehr Boden zu sehen.
- **Eingaben im Kampf:** Heilen (Abklingzeit 15 s), Teilen (26 s Abklingzeit, 12 s Dauer), 4 Befehle zur Zielwahl, Tipp auf einen Gegner. Alles andere läuft automatisch.
