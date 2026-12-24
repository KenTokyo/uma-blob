# Testdurchlauf mit Zeitmessungen (Auftrag 001)

Stand 15.12.2026 · kopflos, ohne Browser · an `src/` wurde nichts geändert.

**Wiederholen:** `node tools/analyse-lauf.mts` (Tabellen) · `node tools/analyse-lauf.mts --json` (zusätzlich alle Einzelwerte). Das Skript läuft in etwa 13 s, ist absichtlich **nicht** in `pnpm check` eingetragen und ist deterministisch: gleicher Stand ergibt gleiche Zahlen.

## Methode

- **Echte Spiellogik:** `Sim` aus `src/game/sim.ts`, so wie `tools/sim-check.mts` sie benutzt. Die Bildschleife aus `src/game/game.ts` ist im Skript **nachgebaut**. Sie liest nur und ändert nichts am Spiel:
  - feste Schritte von 1/60 s (`game.ts:30`)
  - Sammeltopf `acc`, gedeckelt auf 8 Schritte (`game.ts:865-873`)
  - Zeitlupe 0,7 s nach jedem Level-up (`game.ts:688`)
  - Trefferstopps: Tackle 0,055, Flügel 0,03, Krit 0,07, Besiegt 0,05, Panzer-Schlag 0,08, Meteor 0,09 s (`game.ts:368-416, 498, 609`)
  - Kamerafahrten (Teich 2,2 s, Raupe 2 s, Schwarm 2,2 s) mit dem Teich-Geschenk +40 LP (`game.ts:801-820, 679-681`)
  - Vorführung nach jeder Wahl: 3,4 s, Sim-Uhr steht (`sim.ts:1205-1219`)
- **12 Seeds:** 1, 2, 3, 5, 7, 11, 13, 21, 42, 77, 101, 2026. Tempo 1×, 60 Bilder/s, Abbruch nach 600 s Spielzeit.
- **Zwei Uhren:**
  - **Spielzeit** = `sim.time`. Sie läuft nur im Kampf, nicht während Vorführung, Kamerafahrt oder Level-up-Wahl.
  - **Bildschirm** = Zeit ab „Kampf beginnt“, mit Zeitlupe, Trefferstopps, Kamerafahrten, Vorführungen und der Mindest-Wahlzeit. Intro und Denkzeit des Spielers sind nicht dabei.
- **Definitionen:**
  - *Gegnerkontakt*: erster Augenblick, in dem ein lebender Gegner höchstens 0,8 vom Blob entfernt ist (Rand zu Rand; ab da läuft der Blob nicht mehr, `sim.ts:860`) oder ein Gegner zum Schlag ausholt (`state === 'windup'`).
  - *Erfolgreicher Angriff*: erstes Ereignis `hit` mit Schaden > 0 an einem echten Gegner, keine Vorführ-Puppe.
  - *Relevante Entscheidung*: erstes `levelup`.
  - *Sichtbare Mutation*: erste Wahl einer Karte „neu“. Im Spiel wächst das Teil mit `setParts` sofort beim Tipp (`game.ts:831-838`).

## Annahmen („Spieler ohne Eingriff“)

1. **Level-up:** Das Spiel wählt **nie** von selbst. `hud.ts:782-831` wartet auf einen Tipp, solange steht die Sim (`game.ts:875-880`). Ein Spieler, der nie tippt, kommt also nach etwa 13 s nicht weiter. Für die Messung nimmt das Skript wie `sim-check` immer **die erste Karte** (`offers()[0]`), sobald sie tippbar ist. Am Bildschirm kostet eine Wahl mindestens **1,18 s**: Karten erst nach 750 ms tippbar, dann 430 ms Abflug (`hud.ts:809, 830`). Diese Zeit ist getrennt ausgewiesen, Denkzeit zählt nicht.
2. Kein Heilen, kein Teilen, Befehl bleibt „nah“, kein Antippen eines Ziels.
3. **Teich-Geschenk:** Im Spiel löst es die Kamera aus, wenn sie nahe am Teich ist, sonst spätestens nach 16 s. Ohne Kamera nimmt das Skript den Abstand des Blobs (< 8,5) als Ersatz. Raupe ebenso.
4. **Werkseinstellungen** für Begegnungen und Aliens (kein `localStorage`). Was der Game Master in der Werkstatt ändert, verändert diese Zahlen.
5. **Intro** ist nicht gemessen, sondern aus dem Code: erster Start 2,7 + 1,15 + 1,35 = **5,2 s** (`game.ts:32, 1117, 1164`), „Nochmal spielen“ ohne Rundflug **2,5 s** (`game.ts:238`).

## Ergebnistabelle (12 Seeds, Tempo 1×)

| Messgröße | Min | Median | Max | Status |
|---|---|---|---|---|
| Erster Gegnerkontakt – Spielzeit | 0,7 s | 0,7 s | 0,7 s | [gemessen] |
| Erster Gegnerkontakt – Bildschirm ab Landung | 0,7 s | 0,7 s | 0,7 s | [gemessen] |
| Erste Angriffsbewegung des Blobs (`attack`) | 0,5 s | 0,5 s | 0,5 s | [gemessen] |
| Erster erfolgreicher Angriff (Treffer mit Schaden) – Spielzeit | 0,9 s | 0,9 s | 0,9 s | [gemessen] |
| Erster Schaden am Blob | 1,9 s | 2,0 s | 2,3 s | [gemessen] |
| Erste Spielerentscheidung (1. Level-up) – Spielzeit | 11,0 s | 13,5 s | 14,4 s | [gemessen] |
| Erste Spielerentscheidung – Bildschirm ab Landung | 13,7 s | 16,3 s | 17,1 s | [gemessen] |
| Erste Spielerentscheidung – ab Tipp auf „Starten“ (+ Intro 5,2 s) | ≈ 18,9 s | ≈ 21,5 s | ≈ 22,3 s | [aus Code abgeleitet, game.ts:32/1117/1164] + gemessen |
| Erste sichtbare Mutation – Spielzeit | 11,2 s | 13,7 s | 14,5 s | [gemessen] (immer ein neues Teil: Schere oder Flügel) |
| Erste sichtbare Mutation – Bildschirm ab Landung (mit 1,18 s Mindest-Wahl) | 15,5 s | 18,1 s | 19,0 s | [gemessen] + Denkzeit [nur im Browser prüfbar] |
| Abstand 1. → 2. Level-up | 17,6 s | 21,7 s | 31,1 s | [gemessen] |
| Längster Abstand zwischen zwei Level-ups | 24,9 s | 29,2 s | 37,0 s | [gemessen] |
| Letztes Level-up bis Run-Ende | 0,1 s | 4,1 s | 5,3 s | [gemessen] |
| Längste Strecke ohne Treffer/Schaden (Leerlauf) | 5,6 s | 6,4 s | 9,2 s | [gemessen] |
| Stufe 2 beginnt | 43,5 s | 51,7 s | 92,2 s | [gemessen] |
| Stufe 3 beginnt | 84,0 s | 97,9 s | 153,9 s | [gemessen] |
| **Vollständiger Run – Spielzeit** | **127,4 s** | **138,0 s** | **195,2 s** | [gemessen], 12× Sieg, 0× Tod, 0× Abbruch |
| **Vollständiger Run – Bildschirm** (ohne Intro/Denkzeit) | **169,9 s** | **182,2 s** | **242,6 s** | [gemessen] |
| davon Vorführungen nach der Wahl (7 × 3,4 s) | 25,0 s | 25,1 s | 25,2 s | [gemessen] |
| davon Kamerafahrten | 6,4 s | 6,4 s | 6,4 s | [gemessen] |
| davon Mindest-Wahlzeit (7 × 1,18 s) | 8,3 s | 8,3 s | 8,3 s | [aus Code abgeleitet, hud.ts:809/830] |
| Level-ups je Run | 7 | 7 | 7 | [gemessen], Höchstlevel 8 (`data.ts:79`) |
| Niedrigste LP im Run | 54 % | 69 % | 82 % | [gemessen] |
| Tod ohne Eingriff | – | – | – | [gemessen]: kommt in 12 Seeds nicht vor |
| Tod → Neustart sauber | – | – | – | [gemessen] + [aus Code abgeleitet, game.ts:209-239] |
| Pause hält die Welt an | – | – | – | [aus Code abgeleitet, main.ts:46-50]; Ton und Gefühl [nur im Browser prüfbar] |
| 2× deterministisch | – | – | – | [gemessen]: gleicher Seed + gleiches Tempo = gleicher Lauf |
| Wie es sich bei 2× anfühlt, Lesbarkeit | – | – | – | [nur im Browser prüfbar] |

Einzelne Läufe (Spielzeit in s):

| Seed | Ende | Spielzeit | Bildschirm | besiegt | min LP | 1. Level-up | 1. Mutation | Stufe 2 / 3 | Wahl (immer erste Karte) |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Sieg | 132,2 | 176,9 | 39 | 58 % | 14,4 | 14,5 Schere | 51,6 / 90,6 | schere, sporen, fluegel, fuehler, panzer, tackle2, fluegel2 |
| 2 | Sieg | 138,1 | 182,6 | 40 | 64 % | 11,0 | 11,2 Schere | 46,5 / 96,1 | schere, fluegel, sporen, fuehler, panzer, tackle2, sporen2 |
| 3 | Sieg | 160,8 | 205,7 | 37 | 77 % | 12,7 | 12,9 Flügel | 64,8 / 118,8 | fluegel, schere, sporen, fuehler, panzer, sporen2, sporen3 |
| 5 | Sieg | 142,9 | 186,2 | 36 | 82 % | 14,4 | 14,5 Flügel | 56,5 / 103,0 | fluegel, sporen, fuehler, panzer, schere, panzer2, panzer3 |
| 7 | Sieg | 132,0 | 175,5 | 40 | 62 % | 12,7 | 12,9 Schere | 44,1 / 88,4 | schere, fluegel, sporen, fuehler, panzer, schere2, panzer2 |
| 11 | Sieg | 195,2 | 242,6 | 38 | 68 % | 14,4 | 14,5 Flügel | 92,2 / 153,9 | fluegel, sporen, panzer, schere, fuehler, tackle2, fuehler2 |
| 13 | Sieg | 137,9 | 181,9 | 39 | 70 % | 12,7 | 12,9 Schere | 51,8 / 99,7 | schere, fluegel, panzer, sporen, fuehler, schere2, panzer2 |
| 21 | Sieg | 148,2 | 193,1 | 39 | 60 % | 14,4 | 14,5 Flügel | 65,0 / 110,2 | fluegel, schere, sporen, fuehler, panzer, fuehler2, fuehler3 |
| 42 | Sieg | 129,4 | 172,8 | 37 | 79 % | 12,7 | 12,9 Schere | 50,0 / 87,6 | schere, fluegel, sporen, fuehler, panzer, sporen2, fluegel2 |
| 77 | Sieg | 131,9 | 175,3 | 37 | 80 % | 14,4 | 14,5 Schere | 51,1 / 94,6 | schere, fluegel, fuehler, sporen, panzer, sporen2, tackle2 |
| 101 | Sieg | 127,4 | 169,9 | 39 | 73 % | 12,7 | 12,9 Schere | 43,5 / 84,0 | schere, fluegel, sporen, fuehler, panzer, panzer2, panzer3 |
| 2026 | Sieg | 175,5 | 220,4 | 37 | 54 % | 14,4 | 14,5 Flügel | 75,8 / 129,7 | fluegel, schere, sporen, panzer, fuehler, tackle2, sporen2 |

## Tod und Neustart

- **Im Code** [aus Code abgeleitet]:
  - Stirbt der letzte Blob, setzt `sim.ts:712` `over = 'lose'`. Danach kehrt `step()` sofort zurück (`sim.ts:1205`).
  - `game.ts:784-788` schaltet auf `phase = 'over'`, nach 1,7 s kommt das Endblatt (`game.ts:1184`) mit „Nochmal spielen“ und „Zur Lobby“ (`hud.ts:865, 884`).
  - „Nochmal spielen“ (`game.ts:234-239`) baut eine **neue** `Sim` mit neuem Zufalls-Seed und räumt in `reset()` (`game.ts:209-232`) alle Bilder, Käfer, Schüsse, Meteore, Edelsteine, Zeitlupe, Trefferstopp, Pause, Kamerafahrt und gesehene Sehenswürdigkeiten ab.
  - Das gewählte **Tempo bleibt** über den Neustart erhalten (`speed` wird in `reset()` nicht angefasst, Regler in der Leiste bleibt stehen).
- **Gemessen:**
  - Dieselben 12 Seeds zweimal hintereinander im selben Prozess: 12/12 Fingerabdrücke gleich (Zeit, Level, Kills, LP, Position, XP, DNA, Ereigniszahlen). Es sickert kein Zustand von Lauf zu Lauf durch, auch nicht über Modul-Variablen.
  - Nach dem Ende noch 10 s `step()`: Uhr und Ereignisse bleiben stehen.
  - **Erzwungener Tod** (LP im Test von außen auf höchstens 3 gehalten): `lose` nach 2,1 s, kein Blob lebt, 6 Gegner stehen noch. Danach liefert eine neue Sim mit demselben Seed genau den normalen Siegeslauf. Der Neustart ist also sauber.
- [nur im Browser prüfbar]: ob Bilder, Klang und HUD nach dem Neustart wirklich leer sind. Der Code räumt es ab, gesehen hat es niemand.

## Pause und doppelte Geschwindigkeit

- **Pause** [aus Code abgeleitet]:
  - Knopf in der Leiste (`hud.ts:121`), öffnet das Pause-Blatt mit „Weiter / Neu beginnen / Zur Lobby“ (`hud.ts:478-491`, `open(..., pauses=true)`).
  - `main.ts:46-50` ruft dann `update()` nicht mehr auf. Die Sim steht, nur Funken der Oberfläche laufen aus, der Ton wird angehalten (`game.ts:267-272`).
  - Ein verstecktes Tab hält die Schleife ebenfalls an (`main.ts:75-87`).
  - Auch die **Level-up-Wahl** hält die Sim an (Phase `levelup`, `game.ts:880`).
  - In hud.ts, main.ts und game.ts habe ich kein Tastenkürzel für die Pause gefunden.
  - Die Sim selbst kennt keine Pause, das Stillstehen kommt ganz aus der Bildschleife.
- **Tempo** [aus Code abgeleitet]:
  - Regler 1× bis 2× in Schritten von 0,05 (`hud.ts:120, 159-163`) setzt `game.speed`.
  - **Der Sim-Schritt bleibt immer 1/60 s.** Bei 2× laufen je Bild doppelt so viele Schritte (`game.ts:865-873`).
  - Die Vorführung nach der Wahl läuft immer mit 1× (`k = 1` in `encore`), Kamerafahrten und Zeitlupe nach dem Level-up laufen in Echtzeit. Die Zeitlupe lässt bei 2× aber doppelt so viel Spielzeit durch, bevor die Karten kommen.
  - Unter 20 Bildern/s ist `dt` auf 0,05 gedeckelt (`main.ts:44`). Die Welt läuft dann langsamer als die echte Zeit.
- **Gemessen** (12 Seeds je Variante):

| Variante | Lauf identisch mit 1×/60 Bilder | Median Spielzeit | Median Bildschirm | Sieg/Tod | Median 1. Level-up |
|---|---|---|---|---|---|
| 1×, 60 Bilder/s (Bezug) | 12/12 | 138,0 s | 182,2 s | 12/0 | 13,5 s |
| 1×, 30 Bilder/s | 0/12 | 150,5 s | 195,8 s | 12/0 | 13,5 s |
| 1×, 20 Bilder/s | 0/12 | 140,6 s | 186,1 s | 12/0 | 13,5 s |
| **2×, 60 Bilder/s** | 0/12 | 136,1 s | **111,5 s** | 12/0 | 13,5 s |
| 2×, 30 Bilder/s | 0/12 | 139,3 s | 114,0 s | 12/0 | 13,5 s |
| 1,5×, 60 Bilder/s | 0/12 | 140,6 s | 137,3 s | 12/0 | 13,5 s |
| ohne Bildschleife, Schritt 1/60 (wie sim-check) | 0/12 | 146,9 s | – | 12/0 | 13,5 s |
| ohne Bildschleife, Schritt 1/30 | 0/12 | 141,4 s | – | 12/0 | 14,5 s |
| ohne Bildschleife, Schritt 1/120 | 0/12 | 144,4 s | – | 12/0 | 14,4 s |

- **2× ist deterministisch:** derselbe 2×-Lauf zweimal ergibt 12/12 identische Läufe. Er ist aber **ein anderer Lauf** als bei 1×. Bis zum ersten Level-up sind die Läufe gleich (13,5 s in allen Varianten). Danach verschiebt sich, in welchem Schritt die Karten erscheinen, Zeitlupe und Trefferstopps zählen ja in Bildern. Damit verschiebt sich die Reihenfolge der Zufallszahlen, und von da an trennen sich die Läufe.
- Das Gleiche gilt für **Bildrate**: Ein Handy mit 30 Bildern/s spielt mit demselben Seed einen anderen Lauf als der Rechner mit 60. Am Ergebnis (alle siegen, Spielzeit 136-151 s) ändert das nichts Grundsätzliches.
- **2× spart rund 39 % Bildschirmzeit** (182 → 112 s), nicht 50 %. Die Vorführungen (25 s) und Kamerafahrten (6 s) laufen immer in Echtzeit.
- Größere Sim-Schritte (1/30) verändern die Zahlen nur leicht (1. Level-up 14,5 statt 13,5 s, alle siegen). Die Spiellogik hängt also nicht empfindlich an `dt`.

## Auffälligkeiten für den Game Designer

1. **Kein Tod ohne Eingriff.**
   - 12/12 Siege, der Blob fällt nie unter 54 % LP (Median-Tiefpunkt 69 %). Heilen und Teilen braucht man in Gebiet 1 nicht.
   - Bei diesem Auto-Battler heißt das: Außer den Level-up-Karten gibt es keine Entscheidung mit Gewicht.
   - Druck entsteht höchstens durch Werkstatt-Wächter oder Varianten, nicht in der Werkseinstellung.
2. **Der Start ist sehr schnell, die erste Entscheidung kommt spät.**
   - Kontakt nach 0,7 s, erster Treffer nach 0,9 s, die Gegner sind ab Bild 1 wach.
   - Die erste Wahl kommt erst nach 11-14 s Spielzeit. Am Bildschirm sind das ≈ 16 s ab Landung, mit Intro ≈ 21 s ab „Starten“.
   - Die ersten 13 s sind reines Zusehen.
3. **Die Abstände zwischen den Entscheidungen werden lang.**
   - 1. → 2. Level-up dauert im Median 22 s, der längste Abstand im Run im Median 29 s, höchstens **37 s** (Seed 11).
   - Grund: Die XP-Stufen steigen (18 → 160, `data.ts:79`).
4. **Nach Level 8 gibt es keine Entscheidung mehr.**
   - Das letzte Level-up liegt 0-5 s vor dem Ende. Alle 7 Level-ups passen also gerade in den Run.
   - Ein längeres Gebiet hätte ein Ende ohne Wahl.
5. **Die Zeit am Bildschirm geht stark an Zwischenspiele.**
   - Vorführungen (25 s), Kamerafahrten (6 s) und Mindest-Wahlzeit (8 s) sind zusammen ≈ 39 s, also **≈ 22 % des Runs**.
   - Die Vorführung nach jeder Wahl dauert fest 3,4 s und wird auch bei 2× nicht schneller.
6. **Die Seeds streuen stark bei der Run-Dauer.**
   - Spannweite 127-195 s, Median 138 s. Ursache ist vor allem Stufe 1: Stufe 2 beginnt zwischen 43 und 92 s.
   - Seed 11 braucht für Stufe 1 doppelt so lange wie der Median.
   - [Vermutung]: Ein einzelner Gegner steht weit weg oder flieht (Spucker/Heiler halten Abstand, `sim.ts:1104-1107`) und muss erst geholt werden. Die Sicherheitsregel greift erst nach 25 s ohne Kampf (`sim.ts:14`), hier kam es aber nie zu so langer Ruhe (Leerlauf ≤ 9,2 s).
7. **Leerlauf ist kurz.**
   - Die längste Strecke ohne einen Treffer in beide Richtungen ist im Median 6,4 s, höchstens 9,2 s.
   - Sie liegt meist früh (15-32 s Spielzeit: Weg zur nächsten Gruppe in Stufe 1) oder beim Weg zwischen den Stufen.
8. **Die erste Mutation ist immer Schere oder Flügel.**
   - Bei einem Teil (Tackle) bietet das Spiel drei neue Teile aus Arten, die schon besiegt sind (`sim.ts:505-516`). Die ersten Kills sind Zwicker und Falter.
   - Die Karten-Reihenfolge ist zufällig. Wer immer links tippt, bekommt bis Level 6 alle fünf Teile und danach Stufe 2/3. Die Wahl verändert den Run kaum: alle siegen bei ähnlicher Dauer.
9. **Ein Spieler, der nicht tippt, bleibt stehen.**
   - Die Level-up-Karten haben keinen Zeitablauf und keine Auto-Wahl. Das Spiel steht ab ≈ 13 s.
   - Für ein „Auto-Battler“-Gefühl ist das eine bewusste Unterbrechung, sollte aber eine Entscheidung sein.

## Grenzen

- **Kamera-Nachbau:**
  - Das Teich-Geschenk zielt im Spiel auf die Kamera, hier auf den Blob. Mit Kamera kann es früher kommen.
  - Das Skript wählt sofort nach der Zeitlupe. Im Spiel kommen die Karten erst, wenn nichts anderes offen ist (`hud.blocked`), etwa ein Hinweis-Blatt.
- **Nicht gemessen:**
  - Denkzeit des Spielers
  - Ladezeit
  - Wie lesbar 2× ist
  - Wie Hitstop und Zeitlupe sich anfühlen
  - Ob das HUD nach dem Neustart leer ist

  Alles davon ist [nur im Browser prüfbar].
- **Nachbau muss mitziehen:** Ändern sich Zahlen in `game.ts` (Trefferstopps, Zeitlupe, Kamerafahrten), muss `tools/analyse-lauf.mts` angepasst werden. Die Stellen stehen im Skript.
