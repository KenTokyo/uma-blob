# UMA Blob – Auftrag 001: Bestandsaufnahme und Gameplay-Analyse

**Datum:** 15.12.2026
**Stand:** Fassung 28 · Arbeitsordner `alienblob-kollegen`, Zweig `kollegen` mit den noch nicht committeten Änderungen der Kollegen. Am Spiel (`src/`) wurde nichts geändert.
**Für:** Lowkey und seinen Game Designer

**Methode:** Der Code aller 15 Bereiche wurde gelesen, jede Aussage hat einen Beleg (Datei:Zeile) in den Teilberichten. Gemessen wurde kopflos mit der echten Spiellogik (`Sim` aus `src/game/sim.ts`, Schritt 1/60 s, mehrere Seeds), teils mit nachgebauter Bildschleife aus `game.ts` (Zeitlupe, Trefferstopps, Kamerafahrten, Vorführungen). Einen Browser gab es nicht: Aussehen, Gefühl, Lesbarkeit und Ladezeit sind **nicht** geprüft.

**Legende**

| Marke | Bedeutung |
| --- | --- |
| **[geprüft]** | im Code gelesen oder selbst ausgeführt (Typprüfung, Build) |
| **[gemessen]** | Zahl aus einem kopflosen Sim-Lauf |
| **[Vermutung]** | aus dem Code abgeleitet oder eine Empfehlung/Schätzung, nicht gemessen |
| **[nur im Browser prüfbar]** | Aussehen, Gefühl, Klang, Ladezeit – muss der Besitzer am Gerät ansehen |

> **Hinweis zu `pnpm check`:** Im aktuellen Arbeitsstand ist `pnpm check` rot im Lobby-Lauf. Ursache ist eine Einbindung des gemeinsamen Chat-Bausteins `spiel-kit` aus `node_modules` (z. B. `import { gameStore } from 'spiel-kit/storage.ts'` in `src/ui/hud.ts:1`): node entfernt Typen in `node_modules` nicht und lädt die Datei deshalb nicht. Das stammt aus einer anderen, laufenden Arbeit und ist **nicht Teil dieser Analyse** (Angabe aus der Arbeitsnotiz `docs/aufgaben/gespraech-6.md`, für diesen Bericht nicht erneut ausgeführt). `pnpm typecheck` und `pnpm build` waren bei der Analyse grün (teil-a, teil-c).

---

## 1. Kurzfassung

- **Keine Niederlage, keine Spannung.** Alle gemessenen Läufe ohne Eingriff wurden gewonnen: 8/8 (Teil A), 60/60 (Teil B, mit und ohne Heilen/Teilen), 12/12 (Testlauf). Der Blob fällt im Testlauf nie unter 54 % LP, im Median ist der Tiefpunkt 69 %. Heilen und Teilen braucht man in Gebiet 1 nicht. [gemessen]
- **Ursache sind wenige Zahlen.** Gegner-Schaden auf Level 1 ist nur ×0,55, ein Zwickkäfer trifft nach Verteidigung mit 2 LP, die Regeneration heilt 2 LP/s. Gegnerlevel reicht nur bis 3 und skaliert nicht mit dem Spielerlevel (Spieler Level 8 gegen Gegner Level 3). [geprüft] (`sim.ts:42-44`, `sim.ts:428`, `sim.ts:883`)
- **Ein Artefakt dominiert.** Der Sternenkranz ist in 7 von 8 Läufen die stärkste Schadensquelle (671–970 Schaden je Lauf) und überragt die Körperteile. [gemessen]
- **Die Level-up-Wahl ist flach.** Solange Teile fehlen, ist ein neues Teil immer im Angebot, die erste Wahl zeigt immer 3 neue Teile. Wer stets die erste Karte nimmt, hat nach 5 Wahlen alle 6 Teile; Teil-Stufe 3 entstand in 60 Läufen nur 10-mal, Perks 0-mal. Die Wahl verändert Ausgang und Dauer des Laufs kaum. [gemessen] + [geprüft]
- **Die wichtigste Entscheidung sieht vermutlich falsch aus.** Die Werkstatt-Regeln `.pick`/`.picks` in `style.css:407-418` überschreiben die Level-up-Karten (`style.css:257-258`): Flex statt Raster, Mindesthöhe 52 statt 124 px. [geprüft], Aussehen [nur im Browser prüfbar]
- **Erste Entscheidung spät, letzte wirkungslos.** Kontakt nach 0,7 s, erster Treffer nach 0,9 s – die erste Wahl aber erst nach ≈ 13,5 s Spielzeit (≈ 21,5 s ab „Starten“). Das letzte Level-up kommt 0,1–5,3 s vor Laufende, die XP-Kurve ist genau auf diesen einen Lauf zugeschnitten. [gemessen]
- **Im Kampf hat der Spieler fast nichts zu tun.** Der Blob läuft und kämpft automatisch; Eingriffe sind Fokus-Tipp, 4 Befehle, Heilen, Teilen und Tempo – alle optional, die Läufe gewinnen auch ohne. Kein Ausweichen, kein Rückzug. [geprüft]
- **Ein Lauf ist kurz.** ≈ 138 s Spielzeit, ≈ 182 s am Bildschirm (ohne Intro und Denkzeit), also gut 3 Minuten. 22 % davon sind Zwischenspiele (Vorführungen, Kamerafahrten, Mindest-Wahlzeit), die auch bei 2× nicht schneller werden. [gemessen]
- **Nichts bleibt über den Lauf hinaus.** Kein Spielstand, keine Bestzeit, keine Meta-Währung; Planeten 2–5 sind fest gesperrt, die Freischaltung ist nur Text, die Planetenwahl erreicht die Sim nicht. Die Lobby verspricht Fortschritt (Punkte, Shop, Talentbaum), alles ist Vorschau. [geprüft]
- **Technik ist solide, aber an einer Stelle zerbrechlich.** Deterministische, kopflose Sim mit Seeds; sauberer Neustart (12/12 identische Fingerabdrücke). Aber `spiel-kit` ist eine `file:`-Abhängigkeit außerhalb des Repos – auf jedem anderen Rechner und in jeder CI scheitern Install und Build. [geprüft] + [gemessen]
- **Handy-Risiken liegen in der Grafik.** Volle Pixeldichte (iPhone DPR 3 ≈ 2,96 MPixel mit HalfFloat + MSAA + Bloom), Haupt-Chunk 1.044 kB, kein Umgang mit WebGL-Kontextverlust, kein Manifest/Service Worker. [geprüft] (Code), Kosten [Vermutung]
- **Daten für Balancing liegen bereit, werden aber nicht erfasst.** Die Sim hat einen vollständigen Ereignisstrom; es gibt kein RunLog, keine Erfassung der Wahlen, keine Telemetrie. Das neue Mess-Skript `tools/analyse-lauf.mts` ist der erste Maßstab. [geprüft]

---

## 2. Übersicht der 15 Bereiche

Aufwand in Personentagen (PT), Priorität 1 = höchste … 5 = niedrigste. Alle Aufwände und Prioritäten sind Schätzungen der Teilberichte [Vermutung].

| Nr | Bereich | Stand in einem Satz | Aufwand (PT) | Priorität |
| --- | --- | --- | --- | --- |
| 1 | Architektur / Technik | Vite 8, TypeScript 7, three.js 0.187; Regeln sauber getrennt in deterministischer `Sim`, aber `spiel-kit` liegt außerhalb des Repos und `sim.ts`/`game.ts` sind je > 1.200 Zeilen. | 3–6 | 3 |
| 2 | Steuerung / automatische Bewegung | Der Blob wählt Ziel und Weg selbst und gewinnt ohne Eingriff; der Spieler hat im Kampf kaum echte Entscheidungen, Ausweichen oder Rückzug gibt es nicht. | 2–5 | 2 |
| 3 | Gegner-KI / Zielwahl | Einfacher Zustandsautomat, Ziel ist immer der nächste Blob; keine Gruppentaktik, keine Bedrohungsliste, der Blob wählt nur nach Entfernung. | 3–6 | 2 |
| 4 | Kampf / Schaden | Reiche Schadensformel mit Krit, Gift, Blutung und Artefakten, aber keine Niederlagegefahr (0 von 8 verloren) und der Sternenkranz dominiert. | 2–4 | **1** |
| 5 | Tackle-Animation / Treffer | Bild und Regel laufen synchron mit guter Rückmeldung; 3–10 % Fehlschläge durch einen einzigen Punkt-Abstandstest, Zeitmarken doppelt in `sim.ts` und `blob.ts`. | 1–3 | 3 |
| 6 | XP / Level | Feste Kurve (592 XP bis Level 8) passt genau auf einen Lauf; das letzte Level-up verpufft kurz vor dem Sieg, nichts bleibt über den Lauf hinaus. | 0,5–1 (Kurve) · 1–2 (je Karte) · 3–5 (Meta-Level) | 2 |
| 7 | Mutationen / Kombinationen | 6 Spieler-Teile und 26 Gegner-Mutationen sind da, aber die Wahl ist durch die Angebots-Logik fast festgelegt, Synergien fehlen, Spieler können keine Gegner-Mutation bekommen. | 0,5–1 (Angebote) · 0,25 (CSS) · 3–6 (Synergien) · 6–10 (Spieler-Mutationen) | 2 |
| 8 | Gegner-Erstellung / Spawn | Datengetriebene Stufen, Begegnungen und Schwarm mit GM-Editor und Sicherung gegen Hänger; der Schwierigkeitsgrad ist sehr niedrig (60/60 Siege), Gegnerlevel nur 1–3. | 1–2 (Faktoren) · 1–2 (Skalierung) · 4–8 (Endgegner) | **1** |
| 9 | Stage- / Run-Verwaltung | Lobby → Lauf → Ergebnis → Neustart läuft stabil, aber nur ein Gebiet, Planetenwahl erreicht die Sim nicht, kein Lohn über den Lauf hinaus. | 1–2 (Speichern/Freischalten) · 2–4 (zweites Gebiet) · 8–15 (mit Grafik) · 1–2 (Lauf-Lohn) | 2 |
| 10 | UI / mobile Bedienung | Handy-tauglich angelegt (Safe Areas, ≥ 44-px-Flächen, Querformat-Regel), aber CSS-Konflikt bei den Level-up-Karten, keine Tasten im Spiel, `phone.css` hängt am Chat. | 0,5 (Karten + phone.css) · 1–2 (Rest) · 1–2 (UI-Test) | **1** (Karten-Konflikt), 3 (Rest) |
| 11 | Speichern / Progression | Nur Einstellungen und GM-Daten werden gespeichert (robust über `gameStore`); kein Spielstand, keine Meta-Progression. | 2–4 (lokal) · 10–20 (Konten + Server) | 2 |
| 12 | Performance / Skalierung | Effekte gepoolt, adaptive Qualitätsstufen, Shader vorab kompiliert; volle DPR auf dem Handy, 1.044-kB-Chunk und fehlender Kontextverlust-Handler sind die Risiken. | 0,5–1 (DPR) · 1–2 (Kontextverlust) · 1–2 (Code-Splitting) · 5–10 (Käfer-Instancing) | 2 |
| 13 | Audio / Animation / Effekte | Reich ausgebaut (30 Klangnamen, 43 Dateien, 10 Partikelarten, Verformung); Feinschliff bei Laden, Musik-Streaming, iOS-Zuständen und getrennten Reglern. | 1–2 · 0,5 · 1–2 | 4 |
| 14 | Gameplay-Datenerfassung | Vollständiger Ereignisstrom und Seeds vorhanden, aber kein RunLog, keine Erfassung der Wahlen, keine Telemetrie; einzige Datenweitergabe ist der KI-Chat. | 1–2 (RunLog) · 1 (Seed-Bericht) · 5–8 (online) | 3 |
| 15 | Android / iOS | Reine Web-App mit Handy-Meta-Angaben; kein Manifest, kein Service Worker, keine WebGL-Prüfung, keine Store-Hülle. | 1–2 (PWA) · 1–2 (WebGL/Kontext) · 5–10 (Capacitor) | 3 |

---

## 3. Testdurchlauf kompakt

Grundlage: [testlauf.md](testlauf.md) – 12 Seeds (1, 2, 3, 5, 7, 11, 13, 21, 42, 77, 101, 2026), Tempo 1×, 60 Bilder/s, nachgebaute Bildschleife, „Spieler ohne Eingriff“ (immer erste Karte, kein Heilen/Teilen). **Spielzeit** = `sim.time` (läuft nur im Kampf), **Bildschirm** = ab Landung mit Zeitlupe, Trefferstopps, Kamerafahrten, Vorführungen und Mindest-Wahlzeit, ohne Intro und Denkzeit.

Wiederholen: `node tools/analyse-lauf.mts` (Tabellen) bzw. `node tools/analyse-lauf.mts --json` (alle Einzelwerte). Läuft ≈ 13 s, deterministisch, absichtlich nicht in `pnpm check`.

| Messgröße | Wert (Median, Spanne) | Status |
| --- | --- | --- |
| Erster Gegnerkontakt | 0,7 s in allen 12 Seeds (Spielzeit = Bildschirm) | [gemessen] |
| Erster erfolgreicher Angriff | 0,9 s Spielzeit (erste Angriffsbewegung 0,5 s); erster Schaden am Blob 2,0 s (1,9–2,3) | [gemessen] |
| Erste relevante Entscheidung (1. Level-up) | 13,5 s Spielzeit (11,0–14,4) · 16,3 s Bildschirm ab Landung · ≈ 21,5 s ab Tipp auf „Starten“ (+ Intro 5,2 s) | [gemessen]; Intro [geprüft] aus `game.ts:32/1117/1164` |
| Erste sichtbare Mutation | 13,7 s Spielzeit (11,2–14,5) · 18,1 s Bildschirm (15,5–19,0, inkl. 1,18 s Mindest-Wahl); immer Schere oder Flügel | [gemessen]; Denkzeit [nur im Browser prüfbar] |
| Dauer eines vollständigen Runs | 138,0 s Spielzeit (127,4–195,2) · 182,2 s Bildschirm (169,9–242,6); davon ≈ 39 s Zwischenspiele (Vorführungen 25,1 s, Kamerafahrten 6,4 s, Mindest-Wahl 8,3 s) | [gemessen] |
| Tod / Neustart | 0 Tode in 12 Seeds. Erzwungener Tod → `lose` nach 2,1 s, Endblatt nach 1,7 s; „Nochmal spielen“ baut neue Sim, 12/12 Fingerabdrücke gleich (kein Zustand sickert durch), Tempo bleibt erhalten | [gemessen] + [geprüft] (`game.ts:209-239`); leeres HUD/Bild [nur im Browser prüfbar] |
| Pause / 2× | Pause hält Sim und Ton an (`main.ts:46-50`), kein Tastenkürzel. 2× ist deterministisch, aber ab dem 1. Level-up ein **anderer** Lauf als 1×; spart ≈ 39 % Bildschirmzeit (182 → 112 s), weil Vorführungen und Kamerafahrten in Echtzeit laufen | Pause [geprüft], 2× [gemessen]; Gefühl/Lesbarkeit [nur im Browser prüfbar] |

### Abweichungen zwischen den Teilen – aufgelöst

Die Teile haben mit **verschiedenen Methoden** gemessen. Die Zahlen widersprechen sich deshalb nur scheinbar:

| Thema | Teil A | Teil B | Testlauf | Auflösung |
| --- | --- | --- | --- | --- |
| Seeds | 8 (1, 7, 11, 21, 42, 99, 123, 500) | 30 × 2 Spielweisen | 12 (siehe oben) | Eigene Wegwerf-Skripte (A, B) bzw. `tools/analyse-lauf.mts`; `sim-check` nutzt 5 weitere Seeds. Alle Läufe gewonnen – zusammen 80 Läufe (50 ohne Eingriff, 30 mit Heilen/Teilen), 0 Niederlagen. |
| Run-Dauer (Spielzeit) | 133–160 s | 121–193 s, Median 147 s (ohne Eingabe) | 127,4–195,2 s, Median 138,0 s | A und B lassen die Sim **ohne Bildschleife** laufen. Im Testlauf ergibt dieselbe Methode (Schritt 1/60, ohne Bildschleife) Median 146,9 s – deckt sich mit B. Mit Bildschleife zählen Zeitlupe und Trefferstopps in Bildern, die Karten erscheinen in einem anderen Schritt, die Zufallsfolge verschiebt sich, und die Läufe trennen sich nach dem 1. Level-up. Für diesen Bericht gilt der Testlauf (näher am echten Spiel). |
| Echte Spielzeit | – | geschätzt 3–3,5 min | 182 s Bildschirm + 5,2 s Intro + Denkzeit | Passt zusammen: gut 3 Minuten je Lauf bei 1×. |
| Niedrigste LP | – | Median 70 %, schlechtester Lauf 6 % | 54–82 %, Median 69 % | Mediane gleich. Den Tiefstwert 6 % gibt es nur in B: größere Stichprobe (30 Seeds) und reine Sim **ohne** das Teich-Geschenk (+40 LP), das im Spiel von der Kamera in `game.ts:679-681` ausgelöst wird und im Testlauf nachgebaut ist [Vermutung zur Ursache]. Knappe Läufe sind also selten möglich, Niederlagen wurden nie gemessen. |
| Letztes Level-up vor Ende | – | 1–6 s | 0,1–5,3 s | Gleicher Befund, andere Stichprobe. |
| Vorführungen | – | 7 × 3,4 s ≈ 24 s (gerechnet) | 25,0–25,2 s (gemessen) | Kleine Abweichung zwischen Rechnung und Messung, Ursache nicht untersucht. |
| Beleg `spiel-kit` | `package.json:16` | – | Teil C: `package.json:15` | Nachgelesen: richtig ist Zeile 16. |

---

## 4. Top 3 Verbesserungen für den Spielspaß

**Warum diese drei:** Fehlende Gefahr ist der Befund, der alle anderen entwertet – solange 100 % der Läufe ohne Eingriff gewinnen, haben weder Level-up-Wahl noch Heilen, Teilen oder Befehle Gewicht (zwei Teile vergeben unabhängig Priorität 1). Die Level-up-Wahl ist danach die einzige echte Entscheidung im Spiel und mit wenig Aufwand deutlich tiefer zu machen; die bleibende Progression gibt dem gewonnenen Lauf einen Sinn und löst ein, was die Lobby schon zeigt. Nicht gewählt: eine aktive Kampfeingabe (Ausweichsprung, Bereich 2) lohnt erst, wenn es Gefahr gibt, und kostet mehr; Pacing-Kürzungen (Vorführung 3,4 s, Bereich 9) und Handy-Leistung (DPR, Bereich 12) sind wichtig, verbessern aber das Erlebnis eher, als dass sie Spaß erzeugen – sie sind gute Kandidaten für den nächsten Schritt.

### 1. Gefahr ins Spiel bringen: Gegner-Druck balancieren und mitwachsen lassen

| | |
| --- | --- |
| **Problem** | 12/12 Siege im Testlauf ohne Heilen und Teilen, über alle Teile 80/80 (davon 30 mit Heilen/Teilen); Tiefpunkt im Median 69 % LP, nie unter 54 %. Ein Zwickkäfer Level 1 trifft mit 2 LP gegen 2 LP/s Regeneration. Gegner bleiben bei Level 1–3 (Schaden ×0,55/0,55/0,75), der Spieler erreicht Level 8. Sternenkranz bringt 671–970 Schaden je Lauf und überragt die Teile. [gemessen] + [geprüft] (`sim.ts:42-44`, `sim.ts:428`, `sim.ts:883`) |
| **Vorschlag** | (a) Je Stufe einen Druck-Faktor (Leben × / Schaden ×) in die Begegnungsdaten, im GM-Editor sichtbar. (b) Gegner-Stärke an Stufe oder Spielerlevel koppeln; Level-Tabellen für Level 0 und > 3 absichern. (c) Gegnerschaden Level 1 anheben oder Grundverteidigung/Regeneration senken. (d) Sternenkranz abschwächen (Schaden 6 → 3–4 oder längere Sperre). (Teil A Bereich 4, Teil B Bereich 8) |
| **Erwarteter Effekt** | Heilen, Teilen, Befehle und die Level-up-Wahl bekommen Gewicht; ein Sieg wird zum echten Moment; der Schwarm am Ende wird zum Höhepunkt. [Vermutung] |
| **Aufwand** | 2–4 PT (Faktoren + Mess-Ziel 1–2, Skalierung 1–2, Absicherung 0,5) [Vermutung] |
| **Risiko** | Zu hart wirkt auf dem Handy schnell unfair, zumal der Spieler kaum ausweichen kann (Bereich 2). Bildrate und Tempo erzeugen andere Läufe (30 Bilder/s ≠ 60), Balancing muss das abdecken. Werkstatt-/GM-Änderungen verschieben die Zahlen. Wechselwirkung mit Vorschlag 3: bleibende Stärkung macht spätere Läufe wieder leichter. |
| **Erfolg messen** | `node tools/analyse-lauf.mts`: Spalten Sieg/Tod und „Niedrigste LP im Run“. Zielvorschläge aus den Teilen (vom Game Designer festzulegen): ohne Heilen/Teilen verliert man 30–50 % der Läufe (Teil A); mit sinnvoller Bedienung 70–85 % Siege (Teil B). Für den zweiten Wert braucht das Skript eine Spielweise „mit Hilfe“ wie in `tools/sim-check.mts` (heilen unter 50 %, teilen ab 3 wachen Gegnern). Zusätzlich die Zeilen mit 30 Bildern/s und 2× prüfen. |

### 2. Die Level-up-Wahl zur echten Entscheidung machen

| | |
| --- | --- |
| **Problem** | Solange Teile fehlen, kommt immer ein neues Teil, die erste Wahl zeigt immer 3 neue Teile. Mit „erste Karte“ sind nach 5 Wahlen alle 6 Teile da; Teil-Stufe 3 nur 10-mal in 60 Läufen, Perks 0-mal; alle Läufe siegen bei ähnlicher Dauer. Die letzte Wahl kommt 0,1–5,3 s vor dem Ende, der längste Abstand zwischen zwei Wahlen ist im Median 29 s (bis 37 s). Dazu überschreiben Werkstatt-Regeln das Aussehen der Karten (`style.css:257-258` vs. `407-418`). [gemessen] + [geprüft] |
| **Vorschlag** | (a) Angebote mischen: höchstens 1 neues Teil je Wahl, dazu Stufe und Perk (`sim.ts:510-521`). (b) XP-Kurve so legen, dass Level 8 bei ≈ 75 % des Laufs kommt; XP-Überschuss nach Level 8 in DNA umwandeln (`data.ts:79`). (c) CSS-Konflikt beheben (Werkstatt-Klassen umbenennen, z. B. `.wpick`) und die Karten auf 360×640, 390×844 und quer ansehen. (d) Optional: 1 × Neu-Würfeln je Lauf. Synergien zwischen Teilen (3–6 PT) als späterer Schritt. (Teil B Bereiche 6, 7, 10) |
| **Erwarteter Effekt** | Früh echte Abwägung (Breite gegen Tiefe), unterschiedliche Builds pro Lauf, jede Wahl wirkt noch im Lauf; der wichtigste Moment sieht so aus, wie er gestaltet wurde. [Vermutung] |
| **Aufwand** | ≈ 1,5–2,5 PT (Angebote 0,5–1, Kurve und Überschuss 0,5–1, CSS 0,25–0,5) [Vermutung] |
| **Risiko** | Weniger neue Teile früh heißt weniger sichtbare Veränderung am Blob in den ersten Minuten. Die XP-Kurve hängt an der Gegnerzahl; ändert Vorschlag 1 oder der GM die Stufen, muss sie nachziehen. Das Umbenennen der CSS-Klassen berührt die Werkstatt. Aussehen nur im Browser prüfbar. |
| **Erfolg messen** | `node tools/analyse-lauf.mts`: Zeilen „Letztes Level-up bis Run-Ende“ (Ziel: ≈ 25 % der Laufzeit), „Längster Abstand zwischen zwei Level-ups“ und die Wahl-Spalte der Einzelläufe (wie viele verschiedene Builds, wie oft Stufe 3 und Perks). Zum Vergleich die Kartenwahl im Skript von „erste Karte“ auf eine andere Regel umstellen: Unterscheiden sich Siegquote und Dauer danach, hat die Wahl Gewicht. Die Karten selbst prüft der Besitzer im Browser. |

### 3. Bleibender Fortschritt: Lauf-Lohn, Sieg speichern, Planet 2 öffnen

| | |
| --- | --- |
| **Problem** | Ergebnis (Zeit, Besiegte, Level, DNA) wird nirgends behalten (`hud.ts:863`); 7 Speicherschlüssel, 0 für Spielerfortschritt; Profil fest „Stufe 1“, Punkte und Kristalle 0. Planeten 2–5 fest gesperrt, Freischaltung nur Text, `new Sim(seed)` immer ohne Karte (`game.ts:48`, `game.ts:235`). XP über Level 8 verfallen (gemessen 18–68 XP je Lauf). Die Lobby zeigt Shop, Talentbaum und Erfolge – alles Vorschau. [geprüft] + [gemessen] |
| **Vorschlag** | (a) Lokaler, versionierter Spielstand `ab.save.v1` über `gameStore` (Stufe, Punkte/DNA, Bestzeit, Läufe, Freischaltungen). (b) Lauf-Lohn im Ergebnis, der in der Lobby ankommt. (c) Sieg je Planet speichern, Planet 2 damit öffnen und die Planeten-ID an `new Sim(seed, { map })` geben – zuerst mit eigenen Stufen-Daten, ohne neue Grafik. (d) `navigator.storage.persist()` anfragen. (Teil B Bereiche 6, 9; Teil C Bereich 11) |
| **Erwarteter Effekt** | Ein Grund für den zweiten und dritten Lauf; die Lobby löst ein, was sie zeigt; ein neues Ziel nach dem ersten Sieg. [Vermutung] |
| **Aufwand** | 3–6 PT (Spielstand mit Lobby-Anbindung 2–4, Freischalten + Karten-ID 1–2, Lauf-Lohn teils darin enthalten); ein zweites Gebiet mit eigenen Stufen-Daten zusätzlich 2–4 PT [Vermutung] |
| **Risiko** | Speicherformat braucht von Anfang an Version und Migration. iOS-Safari kann Daten nach 7 Tagen ohne Besuch löschen, solange das Spiel nicht als Home-Bildschirm-App installiert ist (Manifest, Bereich 15) [Vermutung]. Dauerhafte Stärkung arbeitet gegen Vorschlag 1 – Belohnungen zuerst als Freischaltung und Kosmetik, nicht als Kraft. Konten und Server-Sync bleiben Entscheidung des Besitzers (10–20 PT). |
| **Erfolg messen** | Kopflos nur die Höhe des Lohns: `node tools/analyse-lauf.mts --json` liefert DNA, Level und Besiegte je Lauf – daran lässt sich ein Lohn pro Lauf festlegen (z. B. wie viele Läufe bis Planet 2). Ob Spieler wirklich öfter starten, zeigt erst ein RunLog (Bereich 14: Läufe je Sitzung, Zeit bis zum zweiten Lauf), zuerst lokal und im GM-Bereich exportierbar. Die Lobby-Anzeige prüft der Besitzer im Browser. |

---

## 5. Offene Fragen an den Game Designer

1. **Run-Länge:** Ein Lauf dauert heute gut 3 Minuten am Bildschirm. Ist das gewollt (kurze Handy-Runde), oder soll er Richtung 5–8 Minuten gehen, wie Teil B vorschlägt? Davon hängen XP-Kurve und Zahl der Wahlen ab.
2. **Ziel-Niederlagenquote:** Welche Quote ist gewünscht – Teil A schlägt „ohne Heilen/Teilen 30–50 % Niederlagen“ vor, Teil B „70–85 % Siege bei sinnvoller Bedienung“. Und soll das schon für Planet 1 gelten oder erst ab Planet 2?
3. **Level-up ohne Tipp:** Die Karten warten unbegrenzt, das Spiel steht. Soll das so bleiben, oder soll es einen Zeitablauf bzw. eine Auto-Wahl geben, damit es sich mehr nach Auto-Battler anfühlt? Und soll die 3,4-s-Vorführung nach jeder Wahl überspringbar oder bei 2× schneller sein?
4. **Mutationen für den Spieler:** Sollen Spieler den besiegten Mutanten Mutationen abnehmen können (26 vorhanden, heute nur für Gegner), oder bleibt „Mutation“ für den Spieler bei den 6 Körperteilen?
5. **Art der Progression:** Was soll bleiben – Kraft (Talentbaum, Werte) oder nur Freischaltungen und Kosmetik? Das entscheidet, ob Balancing über viele Läufe hinweg nachgezogen werden muss.
6. **Aktive Eingabe im Kampf:** Soll der Spieler mehr tun können (z. B. Ausweichsprung per Wischen, Rückzug per Halten), oder bleiben Befehle und Fähigkeiten die einzigen Eingriffe?

---

## 6. Anhang: Teilberichte

Die vollständigen Tabellen mit Belegen (Datei:Zeile) und Status je Aussage stehen in den Teilberichten:

- [teil-a.md](teil-a.md) – Bereiche 1–5: Architektur, Steuerung, Gegner-KI, Kampf, Tackle
- [teil-b.md](teil-b.md) – Bereiche 6–10: XP/Level, Mutationen, Spawn, Run-Verwaltung, UI/mobil
- [teil-c.md](teil-c.md) – Bereiche 11–15: Speichern, Performance, Audio/Effekte, Datenerfassung, Android/iOS
- [testlauf.md](testlauf.md) – Testdurchlauf mit allen Messungen, Einzelläufen, Tod/Neustart, Pause und Tempo

Mess-Skript: `tools/analyse-lauf.mts` (Start mit `node tools/analyse-lauf.mts`, nicht in `pnpm check`).
