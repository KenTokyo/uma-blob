# Gespräch 6 (Lowkey): Nach der Mutationswahl direkt weiterkämpfen

Lowkeys Worte: „ich möchte dass nach dem man eine mutatiojn ausgewählt hat das spiel direkt weiter geht und nicht die zeti verlangsamt ist“

Dauer: etwa 5 Minuten

## Improved prompt

After choosing a mutation card the run must continue at once at the speed the player has set: no forced showcase round, no slowed time, no lingering pause. The chosen mutation applies immediately to the blob, a short growth flourish plays over the running fight, and the player has control again right away; keep the existing level-up/card look and all other flows unchanged.

## Schritte

- [x] Nach einer Mutationswahl läuft der Kampf sofort im eingestellten Tempo weiter, ohne Vorführrunde und ohne Zeitlupe — game.ts pick: wählt direkt, setzt Phase auf play und Slow/Hit-Stop auf 0, setzt Mutation sofort am Blob; Update-Schleife hat keinen Encore-Bremszweig mehr

## Hinweise

- **Geprüft:** Typprüfung, Bau, ablauf-check.mts (131), kampf-hud-check.mts (161). Andere Gespräche ändern parallel Dateien; fremde Änderungen nicht zurückgenommen.
- Der Karten-Ausblendmoment (rund 0,4 s) bleibt als Abschluss der Auswahl, danach geht der Kampf ohne weitere Pause direkt im gewählten Tempo weiter.

## Früher

# Gespräch 6 (Lowkey): Overnight 2/3 + 3/3 – Erfolge, Mutationsmeisterschaft und Sternenshop

Lowkeys Worte: „UMA BLOB – V0.3 OVERNIGHT DEVELOPMENT 2/3: Erweitere das bestehende Erfolgssystem zu einer zentralen langfristigen Progressionsmechanik … jeder Erfolg mit ID, Name, Beschreibung, Symbol, Kategorie, Seltenheit, Fortschritt, Ziel, Sternen- und optionalen DNA-/Kristall-/Freischaltungsbelohnungen … neun Kategorien … Mutationsmeisterschaft …“ und „OVERNIGHT DEVELOPMENT 3/3: Erweitere den bestehenden Punkteshop zu einem permanenten Sternenshop … zehn permanente Grundwerte mit je zehn Rängen … universelle Basisfähigkeit HEAL …“ sowie „mach es ordentlich, sinnvoll, spielbar, prüfe es“.

Dauer: etwa 120 Minuten

## Improved prompt

Make the achievement system the long-term progression engine and turn the old points shop into a permanent star shop. Every achievement is data-driven with a unique id, name, description, symbol, one of nine categories (Allgemein, Kampf, Überleben, Evolution, Mutationsmeisterschaft, Charaktermeisterschaft, Planeten, Herausforderungen, Geheimnisse), rarity (Gewöhnlich 1, Ungewöhnlich 3, Selten 5, Episch 10, Legendär 20 stars), live progress and goal, star reward and optional DNA, crystal and permanent-unlock rewards. Rewards are configurable per achievement and can be claimed exactly once. Show progress bars plus earned and still-available rewards, with filters by category and progress. Every one of the 13 mutations gets its own long-term mastery with three tiers (offensive by damage dealt with it, passive by runs using it), and each hero and planet gets its own milestones. Stars earned from achievements are the only currency of the permanent star shop, which offers ten additively stacking base stats with ten ranks each: max HP +5, physical damage +0.5, intelligence +0.5, agility +0.5, movement speed +1, mana +3, crit chance +0.5 percentage points, crit damage +1 percentage point, armour +0.5, mana regeneration +0.1 per second per rank. Apply them in the fixed order base stats → permanent shop bonuses → permanent skill-tree modifiers → temporary run upgrades → situational effects; keep all numbers in one config, never apply a bonus twice on load, and keep existing wallet balances and save data. Keep the universal Heal ability available to every playable blob from the start and make it visible in the help. Feel: clear, rewarding, readable on a phone, with crisp feedback when claiming and buying; keep existing tests green and add checks for progress, saving, one-time claiming, shop costs, caps, ordering and actual stat effects.

## Schritte

- [x] Erfolge als datengetriebenes System mit neun Kategorien, Seltenheiten, Sternen/DNA/Kristallen/Freischaltungen, Fortschrittsbalken und Filtern — src/game/erfolge.ts, src/ui/seiten/erfolge.ts + erfolge.css
- [x] Mutationsmeisterschaft für alle 13 Mutationen (drei Stufen), Charakter-, Planeten-, Herausforderungs- und Geheimnis-Erfolge mit Langzeit-Zählern — 130 Erfolge, idempotentes Sichern je Lauf
- [x] Einmaliges Einlösen mit echten Belohnungen: Sterne, DNA, Kristalle und optionale permanente Freischaltung — claimErfolg/claimAlle, Erfolgs-Kachel zeigt wartende Erfolge
- [x] Permanenter Sternenshop mit zehn Grundwerten und je zehn Rängen, steigenden Sternenpreisen, zentralen Werten und additiver Wirkung in fester Reihenfolge — src/game/sternshop.ts, sternshopWerte.ts, src/ui/seiten/punkteshop.ts + punkteshop.css, heldenkampf.ts/sim.ts
- [x] Vorhandenes Guthaben bleibt erhalten (Punkte-Konto wird zum Sternenkonto), Lobby zeigt „Sterne“, Kachel heißt „Sternenshop“; keine doppelte Anwendung beim Laden — freischalt.ts, lobbydata.ts
- [x] Universelle Heilung für alle drei Helden von Beginn an geprüft und in der Hilfe sichtbar gemacht — sim.ts/hud.ts
- [x] Prüfungen grün: Typprüfung, Bau, overnight-check (56), erfolge-check (17), seiten-check, lobby-check, evolution-check (105), skilltree-check (90), ablauf-check, stationen-check — Bericht docs/skilltree/bericht-overnight.md

## Hinweise

- **Volltext:** Die Nachrichten 2/3 und 3/3 kamen nur gekürzt an. Umgesetzt ist der gesamte sichtbare Teil; die genaue Ausgestaltung von Mutationsmeisterschaft (offensiv = Schaden, passiv = Einsätze), die Preiskurve des Sternenshops (1/2/3/5/7/10/13/17/22/30 Sterne) und die Heilkraft-Details sind sinnvoll ergänzt; Werte stehen zentral in `src/game/sternshopWerte.ts` bzw. `src/game/skilltree/werte.ts`.
- **Sternenkonto:** `freischalt.punkte` ist das Sternenkonto; alte Guthaben bleiben erhalten, die Lobby zeigt „Sterne“. Eine dauerhafte Freischaltung aus Erfolgen gibt es z. B. bei „Geheimnisjäger“ (öffnet Kristallgarten).
- **Leistung:** Erfolgsseite baut 130 kompakte Einträge; Filter/Einlösen zeichnen nur die Seite neu. Spiel/Canvas unberührt. Nicht im Browser gemessen/angesehen (keine Bildschirm-Sicht in dieser Umgebung).
- **Geprüft:** `pnpm typecheck`, `pnpm build`, `node tools/overnight-check.mts` (56 gut), `node tools/erfolge-check.mts` (17), `node tools/seiten-check.mts`, `node tools/lobby-check.mts`, `node tools/evolution-check.mts`, `node tools/skilltree-check.mts`, `node tools/ablauf-check.mts`, `node tools/stationen-check.mts`. `seiten-check` braucht jetzt `installDom({storage:true})`, damit Sternenkonto und Einlösen echt gespeichert werden.
- Andere Gespräche bauen weiter parallel; fremde Änderungen nicht zurückgenommen.
- **Vorherige Aufgabe** (Skilltree-Ausbau) steht unten unter „Früher“.

## Früher

# Gespräch 6 (Lowkey): Skilltree-Ausbau – fünf Pfade, 110 Skills, 250 Punkte

Lowkeys Worte (gekürzt): „Überarbeite und erweitere den bestehenden Skilltree zu einem komplexen, langfristig interessanten permanenten Entwicklungssystem. … 10 passive Skills mit 5 Rängen, 5 Spezialisierungen mit 3 Rängen, 3 besondere Synergien, 2 ultimative Evolutionen je Pfad … zehn Hybrid-Synergien … 110 Skills, 360 Investitionen, maximal 250 Punkte … DNA kauft Punkte mit steigenden Kosten … Neuverteilung … situationsabhängige Fähigkeiten … Werte konfigurierbar … Bericht über fertige und fehlende Skills.“

Dauer: etwa 90 Minuten

## Improved prompt

Goal: rebuild the existing Evolution screen and its DNA-purchased skill tree into a deep, permanent, long-term progression system for UMA Blob, keeping the organic cell-network look with UMA as the pulsing central cell core and the five biological paths. Every invested rank is permanent for all heroes and every run/expedition/mission; players earn DNA in runs, spend it on permanent skill points with a rising cost curve, and distribute points across five paths (Leben, Muskeln, Nerven, Geist, Erbgut). Each path holds 10 passive stat skills with 5 ranks, 5 specializations with 3 ranks, 3 situational synergy skills and 2 ultimate evolutions; ten hybrid synergies bridge pairs of paths (available after 15 invested points in both paths). Full scope: 110 distinct skills, 360 investable ranks, max 250 permanent points so at least three paths can be maxed. Keep old skill ids and saved progress compatible; allow a full respectful respec that never loses earned points and respects prerequisites; prevent unpurchasable/unimplemented skills from being bought and report finished vs missing effects. Make the special skills actually work in combat (thresholds that update live during a run, shields, overheal shield, status cleanse, revive, stacking damage, consecutive-hit escalation, distance-powered tackles, execute bonus, tackle shockwave, projectile speed from movement speed, crit-triggered speed/cooldown, repeated attacks, stacking attack speed, mana absorption, mana-on-crit, stronger specials at full mana or after waiting, repeated specials, mutation boosts, hybrid effects), with all numbers in one config module and no infinite chains or recursive healing. The tree must look organic and alive: small circles for passives, larger circles for specializations, hexagons for synergies, big pulsing cores for ultimates, biological cross-connections for hybrids; rich tooltip/sheet with name, icon, description, current rank/max rank, current effect, next improvement, prerequisites, activation conditions and live threshold progress; no overlapping labels or nodes; smooth zoom, pan and touch. Where something cannot work yet, mark it locked/not purchasable and list it in the report. Feel: Awwwards-grade living cell network, readable on a phone first.

## Schritte

- [x] Fünf Pfade mit 110 Skills und 360 Rängen stehen als Datentabelle, alte Skill-IDs und Spielstände bleiben gültig — src/game/skilltree/daten.ts, werte.ts, src/game/evolution.ts
- [x] DNA kauft dauerhafte Skillpunkte mit steigenden Kosten, Ränge kosten je einen Punkt, Neuverteilung erstattet alle Punkte und beachtet Voraussetzungen — Punkte-Konto und Speicher-Migration
- [x] Situationsabhängige Fähigkeiten und zehn Hybrid-Synergien wirken im echten Kampf, Schwellen aktualisieren sich live, keine Endlos-Ketten — src/game/skilltree/lauf.ts, schmale Haken in sim.ts/heldenkampf.ts
- [x] Der Skilltree sieht organisch aus: kleine Kreise, größere Kreise, Sechsecke, pulsierende Zellkerne, Querverbindungen; Zoom, Verschieben, Antippen auf dem Handy — src/ui/evolution.ts + evolution.css
- [x] Detailblatt und Tooltip zeigen Name, Symbol, Beschreibung, Rang, aktuelle Wirkung, nächste Verbesserung, Voraussetzungen, Aktivierungsbedingung und Fortschritt bis zur nächsten Schwelle; Punkte kaufen und Neuverteilen sind bedienbar
- [x] Prüfungen (Typprüfung, Bau, Skilltree-Prüfung, Evolution-Prüfung) sind grün, und der Bericht listet fertige und fehlende Skills mit Grund — docs/skilltree/bericht.md

## Hinweise

- Andere Gespräche bauen gleichzeitig im selben Ordner: nur anfassen, was dieser Wunsch braucht; fremde Änderungen nicht zurücknehmen.
- Frühere Aufgaben aus Gespräch 6 stehen unten unter „Früher“ und sind fertig.
- **Leistung:** Das Canvas zeichnet nur sichtbare Knoten/Bahnen; die Zeichenschleife pausiert bei verborgenem Tab (`visibilitychange`). Punkt- und Rangansicht sind ohne Rerender des Netzes. Nicht gemessen (kein Browser).
- **Geprüft:** `pnpm typecheck`, `pnpm build`, `node tools/skilltree-check.mts` (90 gut), `node tools/evolution-check.mts` (105 gut), `sim-check`, `dna-check`, `spielmodi-check`, `lobby-check`. Die Optik im echten Browser (Canvas-Formen, Sheet auf dem Handy) konnte hier niemand ansehen.
- **Offen (fremd):** `tools/gmtest-check.mts` erwartet `loseLife` einzeilig; eine parallele Unterhaltung hat dort `bilanz.erlitten` ergänzt. Nicht von dieser Arbeit verursacht und nicht angefasst.
- **Bericht:** `docs/skilltree/bericht.md` (110 fertig, 0 fehlend, Grenzen/Auslegungen).





### Game Master hat alle Rechte (fertig)

Lowkeys Worte: „ich sollte im game master modus zugriff auf alle artefakte und planeten haben, sowie sonstige rechte im spiel“

#### Auftrag

Ist das Gerät als Game Master entsperrt (`gmUnlocked()`, src/ui/gm.ts), gilt **Vollzugriff**: der GM kommt überall hin, ohne erst zu spielen. Für Spieler ändert sich nichts (gleiche Läufe, gleiche Lobby, `pnpm check` und `tools/analyse-lauf.mts` unverändert).

1. **Alle Planeten offen** – in der Lobby lassen sich alle Planeten wählen und starten (kein Schloss, „Starten“ geht), solange der GM angemeldet ist und „Vollzugriff“ an ist. Der Freischalt-Stand (was ein Spieler hätte, Seite „Freischaltungen“) bleibt gespeichert und unberührt; Vollzugriff legt sich nur darüber. Schalter „Vollzugriff“ im GM-Bereich (Standard: an), damit der GM zum Prüfen auch die Spieler-Sicht sehen kann; die Seite „Freischaltungen“ sagt, wenn Vollzugriff gerade alles öffnet. Abmelden → sofort wieder Spieler-Stand.
2. **Alle Artefakte im Kampf** – in der Test-Leiste (Gespräch 6) ein Abschnitt „Artefakte“: jedes Artefakt (Sternenkranz, Glutkern, Zeitperle) sofort geben oder wieder nehmen, „Alle geben“; im Testprofil speicherbar.
3. **Sonstige Rechte im Lauf** – in der Test-Leiste: zur Stufe N springen (nur vorwärts, über die echten Abschnitte der Sim), Welle/Abschnitt überspringen, sofort ein Level-up (Wahl erscheint), Leben voll, Lauf sofort gewinnen. Alles nur GM, alles über vorhandene Wege der Sim.

Grenzen: andere Gespräche bauen gleichzeitig in denselben Dateien – nur schmale Haken in fremden Dateien (freischalt.ts, gm.ts, gmfreischalt.ts, sim.ts, game.ts), neue Logik in eigenen Dateien. Prüfung ohne Browser je Schritt. Nichts committen.

#### Schritte

- [x] Als Game Master alle Planeten in der Lobby starten, mit Schalter „Vollzugriff“ im GM-Bereich — neue Datei src/game/gmrechte.ts, Haken in freischalt.ts (`wendePlanetenAn`), gm.ts (Schalter, An-/Abmelden), Hinweis in gmfreischalt.ts, Prüfung tools/gmrechte-check.mts
- [x] Im Kampf jedes Artefakt geben oder nehmen, zur Stufe springen, überspringen, Level-up, Leben voll, sofort gewinnen — Test-Leiste (src/game/gmtest.ts, src/ui/gmtest.ts/css), Profil-Feld in gmtestprofile.ts, Prüfung in tools/gmtest-check.mts. Abschnitte „Lauf“ und „Artefakte“ im Reiter „Steuern“; Artefakte kommen wie gefunden (Ereignis 'artefact'), Profil-Feld `artefacts` (alte Profile laden weiter); Sprung/Überspringen über `gmRemoveAll` + `advance` / `gmSkip` / `startBossPhase`, im Ablauf-Modus über den Schritt-Zeiger; Sieg über das echte 'win'. Kein Haken in sim.ts/game.ts/hud.ts nötig. Der Endboss wird nicht übersprungen (dafür „Lauf gewinnen“).


### Game-Master-Testwerkzeug im Kampf (fertig)

Lowkeys Worte (gekürzt): „Stell dir vor, du testest gerade einen Kampf. Du kannst währenddessen UMA unverwundbar machen, eine Mutation sofort hinzufügen, einen Gegner anklicken und seine Werte ändern, einen Boss direkt in Phase 3 versetzen, einen bestimmten Angriff auslösen, einen Kampf mit identischem Seed wiederholen, Schaden und Heilung live verfolgen, Änderungen als Testprofil speichern … im Game-Master-Modus only.“


#### Auftrag

Ein **Test-Werkzeug mitten im Kampf, nur für den Game Master** (Gerät entsperrt, `gmUnlocked()` aus `src/ui/gm.ts`). Für Spieler ändert sich nichts: kein Knopf, keine Wirkung, gleiche Läufe. Ziel: Designfragen beantworten können, z. B. ob ein Gegner durch seine Fähigkeit spannend wird oder nur durch zu viel Leben den Kampf streckt.

Im Lauf erscheint für den GM ein kleiner Knopf „GM“, der eine einklappbare Test-Leiste öffnet (Handy zuerst, Tippflächen ≥ 44 px, verdeckt nicht den KI-Chat-Knopf oben rechts; am Rechner seitlich). Darin:
1. **Tempo:** Pause, 1×, 2× (vorhandenes `paused`/`speed` des Spiels nutzen).
2. **UMA unverwundbar:** Schalter; der Blob (und seine Teilungen) nimmt keinen Schaden und stirbt nicht, Treffer werden aber weiter gezählt (für die Messung).
3. **Mutation sofort hinzufügen:** jedes Teil des Blobs (neu oder eine Stufe höher) per Antippen, ohne Level-up-Wahl; erscheint sofort am Körper.
4. **Gegner antippen → Werte ändern:** Leben (aktuell/max), Schaden, Tempo, Reichweite, Angriffspause, Mutationen des Gegners an/aus; nur dieser eine Gegner, live.
5. **Boss in Phase 3:** Wächter gelten als Bosse. Das Spiel kennt noch keine Boss-Phasen → keine neue Kampfmechanik erfinden: Phasen = Lebensdrittel (1: > ⅔, 2: ⅓–⅔, 3: < ⅓), Anzeige im Gegner-Fenster, Knopf „Phase 3“ setzt sein Leben knapp unter ⅓, vorhandene Wirkungen bei wenig Leben (z. B. Wut, Ruft Hilfe) greifen dann wie im echten Kampf.
6. **Bestimmten Angriff auslösen:** beim gewählten Gegner seine Angriffsart bzw. Mutations-Fähigkeit (Hypnoblick, Ruft Hilfe, Sprung, Explodiert …) sofort; beim Blob ein Teil-Angriff (Tackle, Schere, Flügel …) auf das nächste Ziel.
7. **Kampf mit identischem Seed wiederholen:** Seed sichtbar, „Gleicher Kampf nochmal“ startet denselben Lauf neu (ohne Intro-Flug); Seed auch eintippbar.
8. **Schaden und Heilung live:** Zähler je Quelle (Blob-Teile, Artefakte, je Gegner/Gegnerart; erlittener Schaden, Heilung, Regeneration), Schaden pro Sekunde, Kampfzeit; zurücksetzbar.
9. **Testprofile:** aktuelle Einstellungen (unverwundbar, Tempo, Seed, Blob-Teile mit Stufen, Gegner-Änderungen je Art) unter Namen speichern, laden, löschen, umbenennen; lokal auf dem Gerät (`ab.gmtest.v1`), bereinigt beim Laden.

Grenzen: Spiellogik bleibt für Spieler gleich (`pnpm check`, `tools/analyse-lauf.mts` unverändert). Neue Logik möglichst in eigenen Dateien (`src/game/gmtest.ts`, `src/ui/gmtest.ts` + `gmtest.css`), in `sim.ts`/`game.ts`/`hud.ts` nur schmale Haken (andere Gespräche bauen dort gleichzeitig). Je Schritt eine Prüfung ohne Browser (`tools/gmtest-check.mts`). Nichts committen.

#### Schritte

- [x] Test-Leiste im Kampf mit Pause/2×, unverwundbar, Mutation sofort und gleichem Kampf nochmal — gmtest.ts (Logik) + ui/gmtest.ts/css, Haken in game.ts/sim.ts, tools/gmtest-check.mts
- [x] Gegner antippen und Werte ändern, Boss in Phase 3, Angriff gezielt auslösen — Auswahl per Tipp (Raycast), Gegner-Fenster
- [x] Schaden und Heilung live mitlesen — Zähler aus Sim-Events, je Quelle, DPS (Reiter „Messung“, `GmMeter`, Haken `gmFeed` in game.ts)
- [x] Echten Planeten-Boss direkt rufen und in Phase 3 springen — Abschnitt „Boss“: rufen (startBossPhase, Auftritt wie im Lauf), Phase N nur vorwärts (bossEnterPhase, Leben auf die Marke bei Leben-Auslöser), Hieb/Fähigkeiten auslösen (bossStart), Boss-Fenster mit echten Phasen, eigene Messungs-Zeile (Grund/Fähigkeit, je Phase, Brut als Helfer); kein Haken in fremden Dateien
- [x] Testprofile speichern und laden — ab.gmtest.v1, bereinigt (`sanitizeGmTest`, src/game/gmtestprofile.ts); Abschnitt „Profile“ in der Leiste (speichern, laden mit Seed-Neustart, umbenennen, überschreiben, löschen mit Rückfrage, Text hin und zurück, „Beim Start“), „Für alle <Art> übernehmen“ im Gegner-Fenster (Art-Änderungen nur im Test-Lauf); kein neuer Haken in fremden Dateien


- Auftrag 001 (Bestandsaufnahme und Gameplay-Analyse): fertig. Bericht `docs/analyse/auftrag-001/bericht.md` mit Teilen A–C und Testlauf, Mess-Skript `tools/analyse-lauf.mts`.

## Nachträge

- **Altbefund Balance:** `node tools/zusammenspiel-check.mts` bleibt mit 5 roten Prüfungen, weil der komplette Skilltree über dem 250-Punkte-Limit (alle 360 Ränge) aus dem vorherigen Umbau zu viel Leben/Heilung gibt. Nicht durch Erfolge/Sternenshop verursacht; Prüfung unverändert. Neubalancierung des Evolutionsbaums offen.

## Export der Masterdaten (Dez 23)

- **Ziel:** sämtliche aktuellen Werks-Spieldaten als `UMA_Blob_Masterdata.json` im Projektordner; keine Spieländerung, keine Spielerstände/Zugangsdaten.
- **Umsetzung:** Generator `tools/export-masterdata.mts` liest die Datenmodule direkt und schreibt 13 Bereiche: Skilltree (130 Knoten, Voraussetzungen, Verbindungen, Effekte), UMAs (79 Arten, Gegnertypen, Werkstatt-Module, Gegner-KI), Mutationen (97 Teile inkl. Stufe 1–3, Seltenheiten, Werte, Drops), Artefakte (43), Sets/Synergien, Planeten/Stationen/Wellen (15/105), NPCs/Begegnungen (21/24), Charaktere/Basiswerte, Erfahrung/Level, Sternenshop/Erfolge (379), Balancing.
- **Prüfung:** `node --experimental-strip-types tools/export-masterdata.mts` fehlerfrei, JSON gültig, `pnpm typecheck` grün.
- [x] Masterdaten vollständig als JSON exportieren — `tools/export-masterdata.mts`, `UMA_Blob_Masterdata.json`
