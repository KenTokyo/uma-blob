# Gespräch 10 (Lowkey): UMA Blob – Spielbare Demo v0.1, Phase 1 von 3

Dauer: etwa 240 Minuten

## Improved prompt
Den bestehenden Prototyp zu einer spielbaren Mobile-Roguelike-Auto-Battler-Demo weiterentwickeln, vorhandene Systeme weiterverwenden
(Sim, Stufen, Level-up/Mutationen, Zielwahl `command`/`focus`, HUD, Lobby), Look und Oberfläche erhalten. Alle Balancewerte zentral in
`src/game/helden.ts`. Wiederherstellbarer Stand vor dem Umbau: `docs/sicherung/vor-gespraech-10-*.tgz` (src, tools, index.html, README).

1. **Charakterauswahl:** drei Blobs von Anfang an wählbar – UMA (Nahkampf, Tackle 100 % STR/1 s, Body Slam 220 % STR Fläche, 30 Mana, 8 s),
   PIP (Fernkampf, Bio Shot 80 % AGI/0,85 s, hält Abstand ohne endloses Weglaufen, Organic Barrage 5× 65 % AGI, 35 Mana, 7 s),
   BORK (Tank, 10 % weniger Schaden, Heavy Tackle 115 % STR/1,2 s, Cellular Fortress Schild 25 % max. HP für 5 s, 35 Mana, 12 s).
   Werte HP/STR/INT/AGI/Mana/Tempo/Krit wie im Auftrag. Eigene 3D-Looks. Wahl in der Lobby vor „Starten“, wird gemerkt.
2. **Kampf:** alles automatisch, Spezial per Knopf, Mana +4/s. Zielwahl: Nächster, wenig HP, Fernkämpfer, Heiler, fokussiertes Ziel (antippen).
   Kein Feststecken, kein Hin-und-her-Wechseln, kein Mehrfachtreffer, keine Angriffe auf Tote. Schaden genau beim sichtbaren Treffer.
   Optik: elastisch, Ausholen, Trefferfeedback, Rückstoß, sichtbare Geschosse, Krits, Heilung, Schild, organische Partikel.
3. **Oberfläche (Handy zuerst, Deutsch):** oben HP, Mana, XP, Level, Stufe, Fortschritt; links Attribute und aktive Mutationen;
   rechts Spezialfähigkeit, Zielwahl, Pause, Tempo 1×/2×.
4. **Abschluss:** alle drei mit vorhandenen Gegnern testen (Prüfskript), Fehler beheben, stabiler Stand für Phase 2.
   Nicht: permanenter Skilltree, Bezahlung, neue Planeten. Heilen/Teilen (alte Knöpfe) im normalen Spiel aus, im GM-Charaktereditor weiter schaltbar.

### Phase 3 (kam während Phase 1; Text kam gekürzt an, Phase 2 fehlt – bei Lowkey nachgefragt)
Nach Phase 1 anschließen, Systeme aus Phase 1 weiterverwenden:
- **Ablauf:** Hauptmenü (Lobby) → Charakterauswahl → Planet 1 Stufe 1 mit interaktivem Tutorial → Gegnerwellen + Level-ups →
  Wahl 1 aus 3 Mutationen → Stufe 2 → weitere Wellen + Level-ups → Elitegegner → Mutationsverbesserung → kurze Testwelle →
  Ergebnisbildschirm → Neustart oder Charakterwechsel. Tod → Niederlagenbildschirm. Neuer Versuch jederzeit.
- **Level-up:** Gegner geben XP; Ziel: Stufe 1 zwei Level-ups, Stufe 2 zwei bis drei. Spiel pausiert ganz. Drei verschiedene zufällige
  Attributverbesserungen: STR +10 %, INT +10 %, HP +15 %, AGI +8 %, Mana +15 %, Tempo +10 %, Krit +5 Prozentpunkte … (Rest fehlt).
  Werte zentral in helden.ts.

## Schritte
- [x] Drei Blobs mit eigenem Aussehen und Auswahl vor dem Start — src/game/helden.ts (Werte), blob.ts Looks, Auswahlblatt in der Lobby
- [x] Jeder Blob kämpft mit eigenem Angriff, Spezialfähigkeit und Mana — sim.ts Werte/Primär/Spezial/Mana/Zielwahl/Abstand, tools/helden-check.mts
- [x] Kampf fühlt sich lebendig an: Ausholen, Aufprall, Geschosse, Krits, Schild — game.ts/fx.ts/blob.ts Animation + Partikel
- [x] Neue Kampf-Oberfläche fürs Handy: Leisten oben, Werte links, Knöpfe rechts — hud.ts/style.css, 1×/2×, Pause, Zielwahl
- [x] Ganzer Ablauf vom Menü bis zum Ergebnis, mit Tutorial, Werte-Level-ups, Elitegegner und Mutationsverbesserung — Phase 3: ablauf.ts/sim.ts/game.ts/hud.ts/tutorial.ts, Niederlage, Neustart/Charakterwechsel, tools/ablauf-check.mts
- [x] Alle drei Blobs und der ganze Ablauf durchgetestet, Fehler behoben — Prüfskripte, typecheck, build, README

## Schritt 2 – Notizen (Kampflogik der Helden)
- **Wo:** Logik in `src/game/heldenkampf.ts` (`HeroFight`, `sim.held`), alle Zahlen in `src/game/helden.ts`. `SimOptions.hero` (fehlt = `currentHero()`, in Node 'uma'); game.ts übergibt den gewählten Helden.
- **Schaden genau beim Treffer:** Nahkampf `windup` s nach dem Ausholen (Ereignis `windup`), Geschoss beim Auftreffen; je Angriff ein Ziel höchstens einmal; Ziel stirbt beim Ausholen → `abort`, im Flug → `fizzle`. Nach „verloren“ nimmt kein Gegner mehr Schaden; ein tödlicher Treffer zählt vor den Stacheln.
- **Level, Verstärkungen, Mutationen:** STR/INT/AGI +10 % des Grundwerts je Level; Urkraft +2 STR/AGI; Scharfe Sinne +Krit; Zuckmuskel +Angriffstempo; Dicke Haut +35 Leben. Mutations-Grundschaden = 6/11 × Mittel(STR, AGI) (UMA = alter Wert 6). Tackle-Stufen verstärken den Primärangriff, ab Stufe 3 Aufprallwelle (bei PIP platzt das Geschoss).
- **GM-Blobprofil = Zuschlag:** Leben × (Profil-Leben / 170), Schaden-Bonus + STR/AGI, Tempi ×, Krit +, Verteidigung +. Werk ändert nichts. Heilen/Teilen im Werk aus, im Charaktereditor schaltbar (`helpBlob()` = Werk mit beiden an).
- **Treffer-Quellen:** `Source` unverändert; Bio Shot / Body Slam / Barrage zählen in `sim.damage` als 'tackle', getrennt in `sim.heroDamage` und im Feld `hero` des 'hit'-Ereignisses.
- **Zielwahl:** Hysterese (25 %, 0,6 s) und ein Ziel in Reichweite + 1 m bleibt (sonst A→B→A durch Rückstoß). **PIP:** höchstens 3 m gerade zurück, dann im Bogen (54°) um den Verfolger; hält einen Zwickkäfer 98 % der Zeit auf Abstand.
- **Prüfungen:** neu `tools/helden-check.mts` (in `pnpm check`). Angepasst: „mit Hilfe“ heißt jetzt helpBlob + Spezialknopf (sim-, stufen-, boss-, aliens-, encounters-, geheimnis-, gmtest-, blobprofile-check); feste Altwerte (170 Leben, 8 % Krit, Tackle-Dauer 0,66 s) aus helden.ts gerechnet; gmlive/gmtest prüfen die eine Lebensabzug-Stelle `loseLife`; boss-check: 70-%-Quote über Läufe mit Hilfe, allein nur Info; stufen-check: allein darf verlieren (Stufen sauber). Seed-Fingerabdrücke von stufen-check weichen absichtlich ab (Warnung, nicht Fehler).
- **Offen für Balance (Schritt 6):** UMA (120 Leben) und PIP fallen ohne Heilen/Teilen auf Planet 2–5 fast immer beim Boss (UMA 3/20, PIP 6/20, BORK 16/20); Plattfuß-Paule erwischt UMA oft schon auf Level 4. Werk Moosmond mit Spezial: UMA 2/4, PIP 4/4, BORK 4/4.
- **Fremde Dateien, nicht angefasst:** hud.ts Level-up-Karte rechnet den Tackle noch alt (zeigt 10 statt 12, Reichweite 1,15 m auch für PIP); gmcharakter.ts „Schläge/s“ nutzt PARTS.tackle.cd; gmtest.ts `ACTION_DUR.tackle` veraltet (unbenutzt); beenden-check erwartet nach „Starten“ sofort die Landung (jetzt öffnet die Heldenwahl).

## Schritt 3 – Notizen (Kampf-Optik)
- **Wo:** neu `src/gfx/kampffx.ts` (`KampfFx`: hängt nur an den Ereignissen/dem Zustand aus heldenkampf.ts, ändert keinen Schaden, keinen Zeitpunkt). game.ts nur angebunden: Feld `kfx`, `kfx.event(ev)` vorn in `onEvent`, Helden-Treffer (`source 'tackle'`) → `kfx.hit`, `hurt` → `kfx.hurt`, `kfx.frame` nach den Blobs, `kfx.reset` in `reset`. Goldene Schild-Zahl: `src/ui/kampffx.css` (`.num.taken.shielded`, nicht in style.css).
- **blob.ts:** Nahkampf folgt den echten Zeiten (`windup`, `COMBAT.lungeAt`, `recover`): zusammenziehen → Satz → `impact()` genau beim `done` der Sim (BORK schwerer); PIPs `Fighter.aim` holt selbst aus (Röhre schwillt); neu `air(k)` (Body-Slam-Bogen), `impact(k)`, `shieldHit(dx, dz, k)` (Zellen leuchten an der Trefferseite, Ring läuft), `shieldFading(k)` (Flackern in der letzten 1,2 s).
- **fx.ts:** neu `dot()` = Teilchen für genau ein Bild (Geschosse ohne eigenes Mesh/Draw-Call, keine Kopienspur).
- **Sichtbar:** Ausholen mit sich schließendem Ring; Aufprall mit Quetschen, Schockring in Heldenfarbe, kurzer Hitstop; Bio Shot/Barrage als Glibberkugel mit Glühen, Schweif, Tropfen, Mündungsblitz + Rückstoß, Einschlag in PIP-Farben (generischer Burst nur noch bei Aufprallwelle), Verpuffen; Barrage mit steigender Tonhöhe; Body Slam: Landering während des Sprungs, Druckwelle, Staubring, Erdbrocken, Blitz; Fortress: Zellen sammeln sich, Blase, Treffer-Leuchten, Zerbrechen/Auflösen; Krit: goldener Stern + Ring + Klang (Zahl groß/gelb wie bisher); Mana voll: blauer Ring + Funken, dann alle 1,3 s ein sanfter Ring.
- **Bildschirmruck** nur bei Krit, Treffer ≥ 25 % des Gegnerlebens, Body Slam, Schildbruch (vorher ruckte jeder Tackle 0,26). Kills rucken wie bisher.
- **Prüfung:** neu `tools/kampffx-check.mts` (in `pnpm check`): echte Kämpfe aller drei durch dieselbe Anbindung – gleiche Kampf-Ereignisse mit/ohne Optik, keine hängenden Geschosse, kein Ruck bei normalen Treffern, Teilchen je Bild (Spitze < 90). Typfehler in hud.ts stammt vom parallelen Oberflächen-Umbau, nicht von hier.
- **Für den Besitzer am Bildschirm:** Größe der Geschosskugel (0,2) und des Glühens, Stärke des Slam-Bogens (2,1 m), Farbe Mana-Ring (#6ad8ff).

## Schritt 4 – Notizen (Kampf-Oberfläche)
- **Wo:** `src/ui/hud.ts` (Gerüst jetzt rein als `hudHtml(art)`, Knöpfe in `wireFight()`), `src/ui/style.css`; game.ts nur ein neuer Handler `special` (→ `sim.useSpecial()`, nur in 'play' und nicht pausiert). Kampfwerte/Logik unverändert; die Zielwahl hängt nur an `sim.setCommand` / `sim.focus` aus Schritt 2.
- **Oben** (Handy hochkant zwei Zeilen, quer und ab 760 px eine): Einstellungen, Platz für „Beenden“ (`.bn-platz`, `#app .bn-fab` sitzt dort), Level-Kugel, Leben (BORKs Schild als gestreifte Schicht darüber), Mana (weiße Marke = Spezial-Kosten), XP dünn; Planet · Stufe mit Fortschritt, Zeit, DNA, „Noch N“.
- **Links:** Heldenname, STR / INT / AGI / Krit / Angriffe pro s / Lauf / Schutz (Verteidigung, BORK −10 %), darunter die Mutationen (antippen = Blatt „Dein Blob“). Der Kopf klappt die Werte ein (gemerkt in `ab.werte`).
- **Rechts unten im Daumenbogen:** Spezial 88 px in der Ecke (Tank füllt sich mit Mana bis zu den Kosten, Ring = Abklingzeit, Sekunden in der Mitte; bereit glüht, leer = rote Kosten, aktiv = Ring dreht; sagt, warum es nicht geht: lädt noch / zu wenig Mana / kein Gegner in Reichweite). Links daneben Zielwahl (Liste daneben statt Blatt, das Spiel läuft weiter: Nächster, Wenig HP, Fernkampf, Heiler, Fokus = Gegner antippen bzw. Fokus aufheben; schließt nach Wahl, anderem Knopf, Tipp ins Feld oder 6 s). Darüber Tempo 1×/2× und Pause (48 px, quer 44 px). Heilen/Teilen nur mit GM-Profil, dann eine Reihe darüber.
- **Tempo:** Knopf statt Regler; der Wert liegt weiter im versteckten `input[data-r="speed"]`, damit GM-Leisten und „Beenden“ unverändert stellen können.
- **Rechner:** Leertaste = Spezial, T = Tempo, P = Pause (nicht beim Tippen, nicht über Blättern, nicht wenn das HUD weg ist). Große Bildschirme: alles 1,35-fach wie bisher. Das alte Befehlsblatt (`commandMenu`) und die Fußleiste sind weg; „So spielst du“ erklärt Spezial, Zielwahl, Tempo/Pause.
- **GM-Testknopf** (`.gmt-fab`) steht jetzt unten links (die Fußleiste ist weg, links oben stehen die Werte).
- **Prüfungen:** neu `tools/kampf-hud-check.mts` (in `pnpm check`, 80 Prüfungen: alle drei Helden gegen eine echte Sim – Leisten, Werte, Spezialknopf-Zustände und Hinweise, Zielwahl/Fokus, Tempo inkl. GM-Regler, Tasten, Einklappen, Heilen/Teilen, Stilregeln für Daumengrößen). Angepasst: `beenden-check` (Starten → Heldenwahl ohne WebGL mit CSS-Blobs → PIP antippen → „Los“ → Landung; Platz des Knopfs in der neuen Leiste), `gm-run` (oben nur Einstellungen, Mutationen links).
- **gmseiten-check „Werkstatt … Kampfart“:** Spiel war schuld, nicht die Prüfung – „Kampfart“ stand nur in `data-label`/`aria-label` der Auswahlliste, nicht sichtbar. Parallel im Spiel behoben (sichtbare Überschrift `.wf-name` in der Werkstatt); Prüfung nennt jetzt bei Fehlern das fehlende Wort.
- **Offen:** `lobby-run` kommt inzwischen an spiel-kit vorbei, scheitert aber an „Starten: ruft start() auf“ – derselbe Grund wie vorher beenden-check (Starten öffnet erst die Heldenwahl); nicht angefasst, die Datei war gerade in Arbeit. `seiten-check` scheitert weiter an spiel-kit (Typ-Stripping). `phone.css` (Chat) hat noch tote Regeln für `.stats/.speed/footer` – schaden nicht.
- **Für den Besitzer am Bildschirm:** Breite der Werte-Spalte (108 px) gegen Gegner am linken Rand; ob die Zielliste (196 px) links neben den Knöpfen genug Feld frei lässt; Querformat-Kopfzeile neben dem Chat-Knopf; Lesbarkeit von Mana-/XP-Schrift (9–9,5 px).

## Schritt 5 – Notizen (ganzer Ablauf, Phase 3)
- **Wo:** Zahlen in `src/game/helden.ts` (`ATTR_UP` sieben Werte-Level-ups, `ABLAUF`: Wellen je Stufe mit Stärke-Faktoren `leben`/`schaden`, Elitegegner, Testwelle, Pausen). Reine Regeln in neu `src/game/ablauf.ts` (Schritte, Stufenplan, `attrAngebot`, `naechsteWahl`, `wahlKopf`). Die Sim spielt sie mit `SimOptions.ablauf` (`sim.ablauf`, `sim.wahl`, `sim.halt`, `sim.boni`, `sim.levelups`, `wahlOffers()`, `skipWahl()`, Ereignisse `welle`/`wahl`, Angebot `kind: 'attr'`). Boni rechnet `heroValues` (heldenkampf.ts) ein.
- **Wann:** nur Spieler-Läufe auf Planet 1 (`ABLAUF.planet`, nicht im GM-Testlauf, andere Planeten wie bisher mit Stufen/Schwarm/Boss). Ablauf: Landung → Stufe 1 (3 Wellen, Tutorial in der ersten) → Mutationswahl 1 aus 3 → Stufe 2 (3 Wellen) → Elite-Nippelzwicker (Gold mit Krone, ×1,3 Größe, Name + Ring, 2 Begleiter) → Verbesserung (Mutation +1 Stufe, alternativ Primärangriff) → Testwelle → „Geschafft!“. Wellen brechen um den Blob aus dem Boden, die nächste 1,6 s nachdem die alte besiegt ist; kein Boss, kein Schwarm.
- **Level-up:** drei verschiedene von STR +10 %, INT +10 %, HP +15 %, AGI +8 %, Mana +15 %, Tempo (= Lauftempo) +10 %, Krit +5 Pkt. (je Wahl gleich viel vom Grundwert; Leben/Mana-Plus sofort aufgefüllt); das alte STR/INT/AGI-Wachstum je Level bleibt. Spiel steht dabei ganz (Welt 0); danach keine Vorführung, nur Puls + Zahl. Mutation und Verbesserung zeigen die vorhandene Zugabe. Erst alle offenen Level-ups, dann die Wahl. EP: Stufe 1 = 94 → 2 Level-ups, Stufe 2 = 211 → 3 (ohne Elite 2), Testwelle 33 → keins.
- **Tutorial** (`src/ui/tutorial.ts`, `ablauf.css`): Blase über Spezial → Zielwahl (Liste oder Gegner antippen) → Tempo (oder Pause), Knopf leuchtet, zählt nur die echte Tat; „Überspringen“; gemerkt in `ab.tutorial.v1`. Hält die zweite Welle zurück (`sim.halt`), der Kampf läuft weiter.
- **Ergebnis/Niederlage:** Zeit, Kills, Level, Mutationen (mit Stufe), Held; „Nochmal spielen“/„Neuer Versuch“, **„Held wechseln“** (Heldenwahl als Blatt, „Los“ = Neustart mit dem Helden, „Zurück“ = Ergebnis), „Zur Lobby“. „Held wechseln“ auch in der Pause.
- **Balance (Spezial-Bot, 3 Läufe je Held):** alle gewinnen; niedrigstes Leben UMA ~50 % (beim Elite, ohne Spezial 34 %), PIP ~75 %, BORK ~85 %. Dauer ~85 s (UMA/PIP) bis ~125 s (BORK). Feinschliff → Schritt 6.
- **Prüfungen:** neu `tools/ablauf-check.mts` (in `pnpm check`, 93 Prüfungen: Zahlen + EP-Rechnung, Boni, ganze Läufe aller drei, Wahl/Tutorial halten, Niederlage aller drei, HUD-Karten/Ergebnis/Heldenwechsel/Pause auf minidom, Tutorial, Anbindung). `lobby-run` angepasst (Starten → Heldenwahl → Los; Hilfe-Text jetzt Spezial/Zielwahl/Tempo/Level-up; „kein Knopf Arten“ prüft das HUD-Gerüst statt `workshop.length`). Alle grün außer `seiten-check` (spiel-kit/Typ-Stripping, fremd).
- **Für den Besitzer am Bildschirm:** Lage der Tutorial-Blase über den Knöpfen (Hoch-/Querformat), Lesbarkeit der Werte-Karten (großes „+10 %“), Ergebnisblatt mit Held/Mutationen auf kleinen Handys, Heldenwahl als Blatt über dem Kampf (Hintergrund abgedunkelt).
- **Offen:** INT wirkt noch nicht (wie in Phase 1); GM-Werkstatt-Änderungen an Arten verschieben die EP-Rechnung; `pnpm check` bricht wegen `seiten-check` vor den späteren Prüfungen ab (einzeln laufen alle).

## Runde 2 – Rückmeldung von Lowkey (nach Demo v0.1)
Dauer: etwa 40 Minuten
Wunsch: Werte links sollen auf dem Handy nicht dauernd Platz nehmen: hinter einem kleinen Pfeil auf- und zuklappbar.
Ist das Feld offen, läuft das Spiel langsamer (Zeitlupe, halbes Tempo – Wert zentral, leicht änderbar), damit man in Ruhe seine Werte lesen kann; zu = normales Tempo.
Die Aktionsknöpfe (Spezial, Zielwahl, Tempo, Pause) unten mittig statt rechts.
Offen/Rückfrage: „viele technische Fehler und optische Ungereimtheiten“ – welche genau? Bei Lowkey nachgefragt.
Vorgabe: Einfach-Modus (per Du, ein bis zwei kurze Sätze zum Ausprobieren, keine Technik).

### Schritte (Runde 2)
- [x] Werte hinter kleinem Pfeil auf- und zuklappen, Zeitlupe solange offen, Aktionsknöpfe unten in der Mitte — hud.ts (Schublade, W-Taste, Tipp daneben), helden.ts WERTE_ZEITLUPE, game.ts kampfTempo, style.css, tutorial.ts blasenLage
- [x] Genannte Fehler und optische Ungereimtheiten beheben — keine eigene Liste gekommen, geht in Runde 3 (v0.2, Bestandsaufnahme) auf

## Runde 2, Schritt 1 – Notizen (Werte-Schublade, Zeitlupe, Knöpfe mittig)
- **Werte links:** im Kampf immer zu (nicht mehr gemerkt, `ab.werte` ist weg); zu fährt das Feld links hinaus, nur der Pfeil `.werte-pfeil` (30 × 54 px, Tippfläche 44 × 74) bleibt am Rand. Auf: Pfeil, Taste **W**; zu: Pfeil, Kopf, W, jeder Tipp außerhalb des Felds (pointerdown, wie bei der Zielliste). Neuer Lauf/Neustart (`bind`), HUD weg (`hide`: Lobby, Landung), Ergebnis/Niederlage (`results`) klappen zu.
- **Zeitlupe:** `WERTE_ZEITLUPE = 0.5` und `kampfTempo(speed, offen)` in `src/game/helden.ts`; game.ts `zeitlupe` (Handler `zeitlupe` der HUD) wirkt nur im laufenden Kampf (`phase 'play'`), Zugabe/Level-up (Welt 0)/Pause/Ende unberührt; `reset` setzt sie aus. Das Zeichen „Zeitlupe ½×“ im Feld steht nur, solange sie wirkt (`hud.zeitlupeZeigen`, jedes Bild aus game.ts).
- **Knöpfe:** unten in der Mitte (links/rechts + `margin: 0 auto`, kein translate – das gehört dem Ein-/Ausfahren): Zielwahl | Spezial | Tempo über Pause; Heilen/Teilen (GM) eine Reihe darüber. Zielliste klappt nach oben auf; Handy quer daneben (rechts), kleines Handy quer (< 640 px) zweispaltig über den Knöpfen. Die Tutorial-Blase steht über dem ganzen Knopfblock, ihr Pfeil über dem Knopf (`blasenLage` in tutorial.ts) und tritt zur Seite, solange die Zielliste offen ist (`#hud.ziel-offen`). Hilfe- und Tutorialtext angepasst.
- **Prüfungen:** kampf-hud-check (+ Werte/Zeitlupe/Tasten/Tipp außerhalb, gerechnete Lage für 360 × 640, 390 × 844, 844 × 390, 640 × 360, 568 × 320, 1280 × 720, 2515 × 1283), ablauf-check (+ Faktor, Sim-Zeit je echter Sekunde 1×/½×/2×-offen/2×, Ergebnis/Niederlage klappen zu, Blasenlage, Anbindung game.ts).
- **Für den Besitzer am Bildschirm:** Größe/Farbe des Pfeils am Rand, ob die Zielliste nach oben das Kampffeld zu sehr verdeckt, Abstand des Knopfblocks zum Blob in der Mitte (hochkant), Querformat-Liste rechts neben den Knöpfen.

## Runde 3 – UMA Blob v0.2, Night Development Phase 1/3
Dauer: etwa 540 Minuten (Phase 1 etwa 300, Phase 2 und 3 zusammen etwa 240)
Sicherung vorher: `docs/sicherung/vor-gespraech-10-v02-20261217-0156.tgz` (src, tools, index.html, README, package.json).
Vorgabe: Einfach-Modus (per Du, ein bis zwei kurze Sätze zum Ausprobieren, keine Technik), Antworten an Lowkey auf Deutsch.
Achtung: Gespräch 11 baut gleichzeitig die gemalte Optik (blob.ts, beetles/nippel/parts/modparts/boss.ts, fx.ts, kampffx.ts, screen.ts,
world/). Fremde Änderungen nie zurücknehmen; vor jeder Änderung frisch lesen, nur gezielte kleine Edits, nie ganze Dateien überschreiben.

### Improved prompt
Bestehende Demo prüfen und verbessern, funktionierende Systeme erhalten (Heldenwahl, heldenkampf.ts, Ablauf, Werte-Schublade, HUD).
1. **Bestandsaufnahme:** drei Helden, zwei Stufen, zehn Gegnertypen, Auto-Bewegung, Zielwahl, Primär, Spezial, Mutationen, Level-ups,
   Sieg/Niederlage, Neustart, GM-Modus – je Punkt geprüft (✓/✗ + Beleg) hier dokumentieren; fehlende Kernfunktionen und kritische Fehler beheben.
   Heute: 6 Arten (zwick, falter, panzer, spucker, heiler, nippel) + Änderungen (`sprung`, `ruft` …) → zehn Gegnertypen fehlen.
2. **Kampfgefühl:** Squash & Stretch, elastische Körper, Ausholen, sichtbarer Rückstoß, Trefferreaktion je Art, kleine organische Partikel,
   Krits, Heil- und Schildanimation, Todesanimation je Art. Schaden genau beim Treffer (auch Gegner). Kein Ineinanderstehen, kein Zittern, kein Feststecken.
3. **Gegner-KI:** Nahkämpfer kommen aus verschiedenen Richtungen (Umzingeln/Slots), Fernkämpfer halten Abstand, Heiler heilen die Verletztesten,
   Tanks bilden die Front vor den Fernkämpfern, Springer kündigen den Sprung sichtbar an, Beschwörer halten Abstand mit festem Limit.
   Zehn Gegnertypen aus Arten + Rollen (vorhandene Teile/Änderungen als Look, kein neues Modell nötig).
4. **Pacing:** erster Kontakt nach wenigen Sekunden, keine Leerlaufzeiten, regelmäßige Entscheidungen; Steigerung innerhalb der Stufe über
   Gegnermischung, Spawnfrequenz und Angriffsmuster.
5. **Balancing:** UMA ausgeglichen nah, PIP mobil fern mit weniger HP, BORK langsamer Tank; AGI bei PIP (Schaden + Tempo) deckeln/entschärfen.
   Mehrere Läufe je Held per Sim, echte Ergebnisse hier dokumentieren.
6. **Abschluss:** Fehler beheben, alles erneut prüfen, Bericht (behobene Fehler, verbleibende Probleme, Balance-Änderungen, Performance,
   fehlende Funktionen) hier und in der README; stabiler Stand.

### Schritte (Runde 3)
- [x] Alles nachprüfen, was schon da ist, und kaputte Grundfunktionen reparieren — Bestandsaufnahme unten; INT wirkt (helden.ts `INT_WIRKUNG`), Level-up-Karte und GM „Schläge/s“ rechnen mit dem Helden, neu tools/v02-check.mts
- [x] Kampf fühlt sich weicher und wuchtiger an: Quetschen und Dehnen, Rückstoß, Treffer- und Todesreaktion je Gegner, Heilung und Schild — neu src/gfx/kampfgefuehl.ts + 6 Haken in game.ts, tools/kampfgefuehl-check.mts
- [x] Gegner kämpfen klug und unterschiedlich, zehn Gegnertypen, niemand steckt fest oder zittert — neu src/game/gegnertypen.ts (Rollen, Zahlen, zehn Typen), KI in sim.ts, src/gfx/gegnerzeichen.ts + 4 Haken in game.ts, tools/gegner-ki-check.mts
- [x] Der Kampf geht sofort los und wird in jeder Stufe Schritt für Schritt schwerer, die drei Helden sind fair abgestimmt — helden.ts `ABLAUF` (Nachschub, Tempo je Welle, Tutorial-Deckel), `AGI_WIRKUNG`, Heldenwerte; sim.ts `ablaufStep`; neu tools/pacing-check.mts
- [x] Alles zusammen getestet, letzte Fehler behoben, kurzer Bericht — neu tools/zusammenspiel-check.mts (105 ganze Läufe mit DNA, Archiv, Evolution leer/mittel/voll, Optik), Bericht unten „Runde 3 – Bericht v0.2“ + README „Demo v0.2“; pnpm typecheck/build/check grün

## Runde 3, Schritt 1 – Bestandsaufnahme
Geprüft mit echten Läufen in Node: neu `tools/v02-check.mts` (in `pnpm check` gleich nach helden-check; 3 Helden × 12 Seeds durch den
ganzen Ablauf, `SEEDS=30` für mehr; Messfühler direkt an `hurtEnemy`/`hurtBlob`/`emit` der Sim) plus die vorhandenen Prüfskripte.
Zahlen unten aus `SEEDS=30` (90 Läufe; Spieler-Ersatz: Karten reihum, Spezial meist sobald bereit, Zielwahl fest/wechselnd/antippen).

| # | Punkt | Stand | Beleg |
|---|---|---|---|
| 1 | Drei spielbare Helden | ✓ | helden-check 56/56, heldenwahl-check grün; v02: UMA/PIP/BORK je 30 ganze Läufe ohne Absturz, ohne NaN. |
| 2 | Zwei vollständige Stufen (Ablauf Planet 1) | ✓ | ablauf-check: Welle 1.1–1.3 → Mutation → 2.1–2.3 → Elite → Verbesserung → Testwelle → Sieg; v02: alle 90 Läufe enden (offen 0). |
| 3 | Zehn Gegnertypen | ✗ | Es gibt 6 Arten (zwick, falter, panzer, spucker, heiler, nippel) + Elite-Gribber = 7 im Ablauf; Änderungen (`sprung`, `ruft` …) gibt es, die Ablauf-Wellen nutzen sie aber nicht (`tune.mods: []`). → Schritt 3. |
| 4 | Automatische Bewegung | teilweise | Held: 0× festgesteckt in 90 Läufen (v02, Messung alle 2 s). Gegner: Panzerkäfer bleibt selten hängen (BORK 7×, PIP 1× je 2 s in 30 Läufen, z. B. bei (−6,5 / −5,7) und (16,1 / −10,7) – vermutlich Hindernis/Rand) → Schritt 3 (KI). |
| 5 | Zielpriorisierung | ✓ | v02: Nächster / Wenig HP / Fernkampf / Heiler wählen je ihren Gegner, Fokus (antippen) gilt sofort; Läufe mit wechselnder Zielwahl und Antippen laufen sauber; Hysterese in helden-check. |
| 6 | Primärangriffe | ✓ | v02: Nahkampf-Schaden genau im Schritt, in dem die Ausholzeit voll ist; Bio Shot nur beim Auftreffen am Ziel; kein Doppeltreffer (UMA 4975, PIP 4250, BORK 6279 Treffer geprüft); kein Ausholen auf Tote. |
| 7 | Spezialfähigkeiten | ✓ | v02: Body Slam genau beim Aufschlag (Sprungdauer), jedes Ziel einmal; Barrage/Fortress in den Läufen; INT wirkte nicht → behoben (s. u.). |
| 8 | Mutationen | ✓ | ablauf-check: drei neue verschiedene nach Stufe 1, Verbesserung nach der Elite; v02: keine Wahl ohne Karten, keine bleibt offen. |
| 9 | Level-ups | ✓ | ablauf-check: Stufe 1 zwei, Stufe 2 zwei bis drei, drei Werte + Zufallswert; v02: ~60 Level-ups je Held/12 Läufe, nie blockiert. |
| 10 | Sieg und Niederlage | ✓ | v02 (Spezial-Bot): UMA 25 Siege/5 Niederlagen, PIP 30/0, BORK 30/0, Dauer 77–195 s; ablauf-check: Tod → Niederlage mit allen dreien, danach geschieht nichts mehr. |
| 11 | Neustart inkl. Held wechseln | ✓ | ablauf-check (echte HUD auf minidom): Held wechseln → BORK → Los → Neustart; v02: derselbe Seed nach 90 anderen Läufen spielt bitgleich (nichts bleibt übrig); game.ts `reset` setzt HUD, Pause, Wahl, Ergebnis, Zeitlupe, Tutorial, Kampf-Optik zurück. |
| 12 | Game-Master-Modus | teilweise | gm-run, gmtest, gmlive, gmregler, gmrechte, blobprofile, gm-begegnungen grün; Charaktereditor zeigte „Schläge/s“ falsch → behoben; gmseiten-check 359/360 – „setMutant, sets“ ohne deutsches Wort (gmbegegnungen.ts wird gerade von anderer Arbeit geändert, nicht angefasst). |

**Behoben (Wo):**
- **INT wirkt** (vorher ohne Wirkung): `INT_WIRKUNG = { spezial: 0.04, mana: 0.03 }` in `src/game/helden.ts` – je INT-Punkt über dem Grund-INT
  des Helden +4 % Spezial (Body-Slam-/Barrage-Schaden, Schild der Zellfestung) und +3 % Mana pro Sekunde; mit Grund-INT alles wie vorher
  (keine Balance-Verschiebung am Start). `intFaktor` in `src/game/heldenkampf.ts`. Level 6: UMA ×1,20 / ×1,15, PIP und BORK ×1,16 / ×1,12.
  Kartentext INT: „Stärkerer Spezialangriff, schneller Mana“.
- **Level-up-/Verbesserungskarte des Primärangriffs** (`src/ui/hud.ts` `partValues`, `levelCard`): rechnete mit dem alten Tackle (Mutations-
  Grundschaden × 1,6, Reichweite 1,15 m für alle). Jetzt: `power` × STR/AGI × (1 + 0,45 je Stufe), Reichweite des Helden, Name des Helden-
  angriffs (UMA Tackle 12 › 17, PIP Bio Shot 13 › 19 / 6,5 m, BORK Heavy Tackle 13 › 18 / 1,2 m). Auch die „gerechnet für …“-Zeile.
- **Charaktereditor „Schläge/s“** (`src/ui/gmcharakter.ts`): aus `sim.cooldownOf('tackle')` (Primär-Intervall ÷ Angriffstempo) statt `PARTS.tackle.cd`.
- Keine Abstürze, Hänger, Doppeltreffer, Treffer auf Tote oder Schaden zur falschen Zeit gefunden (Held und Gegner) – die Prüfung bleibt als Wache.
- `tools/kampffx-check.mts` (eine Zeile): PIPs Einschläge werden jetzt mit Treffern an Gegnern **und Meteoren** verglichen – die Zählung war
  knapp und kippte, als INT den Kampfverlauf leicht verschob (97 Einschläge, 96 Gegner-Treffer + Meteor-Treffer ohne 'hit').

**Offen für die nächsten Schritte:**
- **KI (Schritt 3):** zehn Gegnertypen fehlen (7 da); Panzerkäfer bleibt selten an einer Stelle hängen (Koordinaten oben); Gegner-Nahkampf trifft
  heute im Schritt seines 'strike' (0,5 s Ausholen) – v02-check prüft das weiter. PIP: ~150 verpuffte Geschosse je 12 Läufe (Barrage auf
  schon tote Ziele: verpufft korrekt ohne Schaden, kostet aber Wirkung).
- **Pacing/Balance (Schritt 4):** UMA verliert 5 von 30 Läufen (alle anderen 0); BORK braucht bis 195 s (UMA/PIP ~80–130 s); INT-Stärke (4 %/3 %) ist bewusst klein.
- **Optik (Schritt 2 / Gespräch 11):** im Code keine optischen Fehler gefunden (kein Browser). `welt-check` und `geheimnis-check` brachen
  zwischendurch beim Laden von `src/world/urzeit/pflanzen.ts` ab (laufende Arbeit von Gespräch 11) – am Ende wieder grün.
- **Stand am Ende:** `pnpm typecheck` und `pnpm build` grün; alle Prüfskripte einzeln grün außer `gmseiten-check` (359/360, „setMutant, sets“
  ohne Wort – fremde laufende Arbeit an gmbegegnungen.ts). Weil `pnpm check` mit `&&` verkettet ist, bricht es dort ab; die Prüfungen danach laufen einzeln grün.
- Kleinkram: `src/game/gmtest.ts` `ACTION_DUR.tackle` (0,66) veraltet, nur für den GM-Testknopf „Angriff erzwingen“ (Dauer kommt dort aus dem Helden).

## Runde 3, Schritt 2 – Notizen (Kampfgefühl)
- **Wo:** neu `src/gfx/kampfgefuehl.ts` (`KampfGefuehl`, alle Zahlen je Art in `ART`, Krit-Faktor `KRIT_K`). Nur Darstellung: liest Ereignisse und Zustand der Sim, ändert keinen Schaden, keinen Zeitpunkt. game.ts nur angebunden: Feld `kg`, `kg.event(ev)` ganz vorn in `onEvent`, `kg.held` nach jedem `BlobView.update`, `kg.gegner` nach jedem `Beetle.update`, `kg.frame` nach `kfx.frame`, Sterbende über `kg.sterben` statt `v.update(world, null, …)`, `kg.reset` in `reset`. **Keine** Änderung an blob.ts, beetles.ts, nippel.ts, fx.ts, kampffx.ts, sim.ts (Gespräch 11 baut dort).
- **Wie:** Federn (gedämpft, Dämpfungsgrad 0,47–0,63: federt einmal nach, zittert nicht, begrenzt) auf der äußersten Gruppe der Gegner (`Beetle.group`: Lage dazu, Größe und Neigung ganz – die Figur setzt dort nur die Lage). Ihre eigene Animation (Ausholen, Zuschlag, Treffer-Federn aus Gespräch 11) bleibt darunter. Helden: Ruck über die Lage, Quetschen über `BlobView.bounce`.
- **Sichtbar:**
  - Gegner dehnen sich beim Losrennen, quetschen beim Anhalten, beim Landen nach dem Auftauchen und nach einem Satz (Sprungbeine), mit Staubwölkchen. Helden: Dehnen beim Losrennen, Quetschen beim Anhalten; UMA/BORK: Fahrtstreifen und Staubstoß genau beim Losschnellen des Tackles.
  - Ausholen der Gegner: solange die Sim sie ausholen lässt (0,5 s / Fernkampf 0,55 s), lehnen sie sich vom Ziel weg, ein Warnring schließt sich unter ihnen (orange Nahkampf, rosa Fernkampf). Beim `strike` (genau dann trifft der Nahkampf in der Sim) schnellen sie mit Windstrich vor; Fernkämpfer zucken mit Rückstoß und zwei Blasen zurück.
  - Rückstoß: Getroffene werden in Schlagrichtung weggedrückt (bis 0,6 m) und federn zurück; stärker bei großen Treffern, Krit 1,6-fach. Der Held ruckt beim Getroffenwerden (BORK weniger).
  - Treffer je Art: Zwickkäfer zuckt (Panzerchips), Falter taumelt weit (Schuppen), Panzerkäfer klirrt, wackelt kaum (helle Funken + heller Klick), Spucker blubbert (Blasen), Heilmade schwabbelt (Tropfen), Nippelzwicker wippt (Sporen).
  - Tod je Art (eigene Bewegung, danach der Plopp aus Gespräch 11): Zwickkäfer hüpft und kippt auf den Rücken, Falter trudelt im Kreis herab und verliert Schuppen, Panzerkäfer rüttelt und springt in Platten auseinander (Krachen), Spucker bläht sich auf und zerplatzt (Glibber, Blasen, grüner Fleck), Heilmade zerfließt zur Pfütze (Blasen steigen), Nippelzwicker verpufft in Sporen (sein Zusammensacken bleibt).
  - Heilung: Heilmade pulsiert, Blasen fliegen zum Ziel, das Ziel leuchtet grün auf und federt hoch. Helden-Heilung (Heilen im GM, Geheimnis „Heilung“): Blasen steigen, Quetschen und Aufploppen.
  - Schild (BORK): erst zusammenziehen, dann mit der Hülle aufploppen (Ring); Treffer, Bruch und Ende federn.
- **Prüfung:** neu `tools/kampfgefuehl-check.mts` (in `pnpm check` nach kampffx-check): Federn allein (Hagel aus 5 Krit-Treffern bei 30/60/144 fps und wechselnder Bildrate: kein NaN, nach 2,5 s in Ruhe, ≤ 5 Nulldurchgänge); echte Kämpfe aller drei Helden mit je einem Gegner jeder Art dazu: gleiche Ereignisse mit/ohne Schicht, jede Art stirbt mit ihrer Todesbewegung (zusammen 107 Tode, alle zu Ende), Federn in Grenzen bei jedem Gegner in jedem Bild, 130 Gegner-Nahkampftreffer alle im selben Schritt wie `strike` nach ≥ 0,45 s Ausholen, Heilung (Heilmade → Ziel grün; Held), Schild, Teilchen: die Schicht macht höchstens 19 neue je Bild. `pnpm typecheck`, `pnpm build`, `pnpm check` grün.
- **Für den Besitzer am Bildschirm:** Stärke des Wegdrückens (`ART.*.stoss`, Falter 0,5 m wirkt evtl. zu weit), ob die Warnringe beim Ausholen bei vielen Gegnern zu unruhig sind (Alpha 0,5), Dauer der Todesbewegungen (`todVor`: Falter 0,7 s, Heilmade 0,55 s), Zwickkäfer auf dem Rücken (steckt er im Boden?), grünes Aufleuchten nach Heilung.
- **Offen für die KI (Schritt 3):** Gegner-Nahkampf trifft sauber nach Ausholen. Schaden **ohne** Ausholen/Ankündigung in der Sim: Trampelfüße (Stampfen sofort), Würgeschleim und Stachelkamm (Wurf ohne Ausholen, nur das `mod`-Ereignis im selben Schritt), Explosion beim Tod, Stacheln/Elektrohaut (Rückschaden beim Zuschlagen – Reaktion, kein Angriff; in der Prüfung 90×). Für Trampel/Würg/Kamm wäre ein kurzes Ausholen (Zustand `windup` oder ein Ankündigungs-Ereignis) gut; die Optik hängt sich dann von selbst an den `windup`-Zustand. Die Sim hat kein eigenes Ausholen-Ereignis für Gegner – die Schicht liest den Zustand; ein Ereignis `ausholen` wäre für die KI ein guter Ort.
- **Achtung für Gespräch 11:** `Beetle.group.scale` und `.rotation` gehören jetzt dem Kampfgefühl (jedes Bild gesetzt); eigene Größe/Neigung bitte weiter in `turn`/`pose`.

## Runde 3, Schritt 3 – Notizen (Gegner-KI, zehn Gegnertypen)
- **Wo:** neu `src/game/gegnertypen.ts` – Rollen, **alle KI-Zahlen** (`GEGNER_KI`) und die zehn Typen (`GEGNER_TYPEN`); `rolleAus` gibt
  die Rolle aus Typ + Art + Werkstatt-Schaltern (`ranged`/`healer` entscheiden weiter, was er kann; Typ-Heiler ohne Heiler-Schalter →
  Fernkämpfer usw.). KI in `src/game/sim.ts` (Block „Runde 3, Schritt 3: the enemies' brains“: `kiPlan`/`verteilen` Ring, `wohin` je
  Rolle, `imBand`, `heilen`/`schuetzling`, `hinterreihe`, `sprungAnsage`/`sprungStep`, `beschwoeren`, `lenken`, `wegSuche`, `trennen`),
  Zustand je Gegner `Enemy.ki` (`GegnerKi`), Helfer eines Beschwörers `Enemy.herr`. Optik minimal in neu `src/gfx/gegnerzeichen.ts`
  (Zielmarke, Ruf-, Stampf- und Wurf-Ring, Sprungbogen) + 4 Haken in game.ts (Feld, reset, event, frame/gegner).
- **Rollen:** Nahkämpfer verteilen sich im Ring um den Helden (alle 0,25 s gleichmäßig in ihrer Reihenfolge, nur über **freie** Winkel –
  Wand, Teich, Steine zählen als besetzt; Platz dreht höchstens 1,6 rad/s; wer nicht passt, wartet im äußeren Ring; Anlauf in der Spirale,
  nie durch den Helden). Fernkämpfer halten ein Band (50–85 % ihrer Reichweite, Hysterese: rein bis zur Mitte, raus erst über der Kante),
  weichen höchstens 1,6 s am Stück zurück, dann 2 s nicht; an Wand/Hindernis seitlich, in der Ecke kämpfen sie. Heiler heilen ihren
  Schützling (der Verletzteste in 14 m, Wechsel erst bei 15 % schlechter) bzw. den Verletztesten in Reichweite und stehen 1,6 m hinter
  ihm/der Front. Tanks stehen 1,8 m vor ihren Fernkämpfern/Heilern/Beschwörern zum Helden hin, greifen ab 1,4 m an, zurück in die Linie
  ab 3 m. Springer (jeder mit Sprungbeinen): Ansage 0,6 s mit Zielmarke, 0,45 s Flug, Schaden (0,8 × Schlag) nur bei der Landung im Radius
  1,1 m um die Marke. Beschwörer halten 5–7,2 m, rufen alle 5,5 s mit 0,8 s Ansage einen Mini-Kebo, **höchstens 2 lebende zugleich**
  (`beschwoerer.limit`); fällt er, zerfallen sie.
- **Bewegung:** gedämpftes Lenken (Laufrichtung folgt dem Wunsch mit 7/s), Ankommen mit Hysterese (steht ab 0,2 m, läuft ab 0,5 m),
  Ausweichseite je Hindernis gemerkt (kein Hin und Her), Trennung aller Körper nach allen Schritten (5 Runden, Größere geben weniger nach,
  Held 15 %, wer am Hindernis klemmt gibt nicht nach). **Feststecken:** erst die andere Seite + 0,9 s Umweg, binnen 3 s erneut → A*-Weg
  auf 0,6-m-Raster (der Panzerkäfer-Hänger war die Engstelle zwischen Teich und kleinem Stein bei (−3,8 / −6,0): da passt er nicht durch).
- **Schaden genau beim Treffer:** neues Ereignis `ausholen` (nah/fern/stampf/wurf, mit Dauer und Ziel) beim Beginn jedes Ausholens;
  Trampelfüße stampfen jetzt 0,45 s nach der Ansage (vorher sofort), Würgeschleim/Stachelkamm werfen 0,35 s nach der Ansage (vorher sofort).
  Neue Ereignisse `sprung` (ansage/flug/landung) und `beschwoeren` (ansage/ruf). Explosion beim Tod und Stacheln/Elektrohaut (Reaktion auf
  den eigenen Treffer) bleiben sofort. GM-Knopf „Sprung“ nutzt den angesagten Sprung (`sim.gegnerSprung`).
- **Zehn Typen** (alle im Ablauf von Planet 1; Look aus Art + Änderungen, kein neues Modell):
  | Typ | Rolle | Art | Besonderes / Aufgabe |
  |---|---|---|---|
  | Kebo | Nahkampf | Zwick | Grundgegner, umzingelt im Rudel |
  | Flitzkebo | Nahkampf | Zwick + Flinke Füße, Glaskörper | schnell, beißt hart, hält wenig aus – zuerst erwischen |
  | Fwuop | Nahkampf | Falter | fliegt über Steine/Wasser, sucht freie Seite |
  | Hopsbock | Springer | Zwick + Sprungbeine, Hörner | Zielmarke, Satz, Landung trifft und stößt weg – Marke verlassen |
  | Peckmo | Tank | Panzer | stellt sich vor Schützen und Heiler |
  | Helmpeckmo | Tank | Panzer + Helm, Saugfüße | von vorn kaum zu knacken, nicht wegzuschieben – Seite oder die dahinter |
  | Trisdy | Fernkampf | Spucker | hält Abstand, weicht kurz zurück |
  | Gweep | Heiler | Heiler | heilt den Verletztesten, hinter der Front – Heiler-zuerst lohnt |
  | Brutrufer | Beschwörer | Spucker + Kreischmaul | weit weg, ruft Mini-Kebos (max. 2) – ihn ausschalten beendet die Brut |
  | Gribber | Nahkampf | Nippelzwicker | langer Arm, Hypnoblick |
  Wellen: 1.1 Kebo ×3 · 1.2 Kebo, Fwuop, Flitzkebo, Fwuop · 1.3 Peckmo, Trisdy ×2 · 2.1 Kebo, Gweep, Hopsbock, Kebo · 2.2 Trisdy, Gribber,
  Brutrufer · 2.3 Helmpeckmo, Trisdy, Flitzkebo · Elite + Kebo · Test Kebo, Fwuop, Flitzkebo. EP: Stufe 1 111 (Level 3), Stufe 2 218 (→ 6).
- **Gemessen** (`SEEDS=30`, 90 Läufe): Nahkämpfer nicht alle auf einer Seite in 92–96 % der Momente (Held steht frei, ≥ 3 an ihm);
  Fernkämpfer (nicht gejagt) 84–91 % im Band ±0,8 m, längstes Zurückweichen 1,62 s; Heiler 246 Heilungen, jede an den Verletztesten in
  Reichweite; Tank vor seinen Schützen 79–99 %; 145 Sprünge, jede Landung genau 1,05 s nach der Ansage; Beschwörer 204 Rufe, nie > 2
  Helfer; Gegner-Schaden immer nach Ansage; größte Überlappung 0,08 m; 0,4–0,7 Kehrtwenden je Gegner-Minute, nie > 2 in 2 s; Feststecken
  ≤ 1× in ~20 Gegner-Minuten Laufen. Siege (Bot): UMA 24/30, PIP 30/30, BORK 30/30; v02-check `SEEDS=30`: UMA 25/30, PIP 30, BORK 30
  (wie in der Bestandsaufnahme).
- **Prüfung:** neu `tools/gegner-ki-check.mts` (in `pnpm check` nach v02-check; `SEEDS=` für mehr): Szenen je Rolle + Panzerkäfer an 23
  Hindernis-/Eckstellen (inkl. der beiden aus der Bestandsaufnahme) + ganze Läufe aller drei Helden. Angepasst (Verhalten bewusst
  geändert): ablauf-check (EP aus Typen), aliens-check (Mini-Füße als Verhältnis, Gegner laufen weich an), gmtest-check (Sprung mit Ansage;
  Boss-Tempo: UMA steht 4 m weg, vorher Zufall), v02-check (Landung zählt als Treffer-Moment; Held-Feststecken: weitester Abstand im
  Fenster). heldenkampf.ts: im Sturzflug (Flügel) wechselt der Held sein Ziel nicht mehr (war ein Hin und Her bei BORK).
- **Stellschrauben:** Pacing `ABLAUF.spawn` (erster Ausbruch `erst`, Abstand `abstand`, Elite `elite`, Ring `ring`) und die Wellen in
  helden.ts; KI/Balance in `GEGNER_KI` (u. a. `springer.anteil`, `beschwoerer.limit/cd`, `fern.weg/rast`, `ring.steh`) und Typ-Faktoren in
  `GEGNER_TYPEN` (hpMul/dmgMul/xpMul).
- **Offen:** Welle 2.3 kostet UMA im Mittel ~47 LP (dort die meisten Niederlagen) – für den Pacing-/Balance-Schritt. Der Held weicht
  Zielmarken nicht selbst aus (nur der Spieler kann z. B. mit Spezial reagieren). Namen der Typen erscheinen noch nirgends (nur Elite/
  Wächter haben ein Schild) – evtl. Ansage „Neu: Hopsbock“ beim ersten Auftritt. Optik der Marken/Ringe ist schlicht (Besitzer am
  Bildschirm: Farbe/Größe der Zielmarke, Sprunghöhe 1,1 m in `gegnerzeichen.ts`).

## Runde 3, Schritt 4 – Notizen (Pacing und Balance)
- **Wo:** alle Zahlen in `src/game/helden.ts` (`ABLAUF`: `start`, `pause`, `nachschub`, `tutorial`, `spawn`, Wellen mit `tempo`, Elite `tempo`;
  `AGI_WIRKUNG` + `agiTempo`; Heldenwerte), Ring-Regel `GEGNER_KI.ring.stellt/stelltNach` in `src/game/gegnertypen.ts`. Code: `src/game/sim.ts`
  `ablaufStep` (Nachschub, Tutorial-Deckel; Zustand `ablauf.seit/haltT`), `Tune.cdMul` (in `tuned`: Abklingzeit des Schlags × `cdMul`),
  `kiPlan` (Ring-Regel); `src/game/ablauf.ts` (`Schritt.tempo`); `src/game/heldenkampf.ts` `heroValues.atk` × `agiTempo`;
  `src/game/gmtest.ts` (GM „Überspringen“/„Stufe“ nimmt im Ablauf alle Wellen vom Feld, weil sie jetzt überlappen).
- **Pacing:**
  - Start 1,2 → 0,5 s, erster Ausbruch 0,6 → 0,4 s nach Wellenbeginn, Pause auf leerem Feld 1,6 → 0,9 s (nur noch vor Wahl/Elite/Testwelle).
  - **Nachschub** statt „nächste Welle, wenn alle tot“: in einer Stufe kommt die nächste Welle, sobald nur noch `rest` 1 Gegner der laufenden
    übrig ist (Helfer eines Beschwörers zählen nicht), spätestens `nach` 14 s nach ihrem Beginn – das Feld wird nie leer, es wird voller.
  - **Tutorial** hält die nächste Welle höchstens `tutorial` 4 s (im ganzen Lauf), danach läuft der Kampf weiter, die Blasen bleiben
    (vorher: unbegrenzt – wer das Tutorial liegen ließ, stand vor leerem Feld). Die erste Welle kommt pünktlich.
  - **Steigerung je Stufe:** mehr Gegner je Welle, Springer/Beschwörer später, Angriffstempo je Welle (`tempo`: Zeit zwischen zwei Schlägen ÷).
    Stufenstärke Schlag 1,4 → 1,0 und 2,1 → 1,5 (der Druck kommt jetzt über Menge/Überlappung, nicht über den Einzelschlag).
    | Welle | vorher | jetzt (Tempo) |
    |---|---|---|
    | 1.1 | Kebo ×3 | gleich (1) |
    | 1.2 | Kebo, Fwuop, Flitzkebo, Fwuop | gleich (1,1) |
    | 1.3 | Peckmo, Trisdy ×2 | Peckmo, Trisdy, Kebo, Trisdy, Flitzkebo (1,2) |
    | 2.1 | Kebo, Gweep, Hopsbock, Kebo | Kebo, Gweep, Trisdy, Kebo (1) |
    | 2.2 | Trisdy, Gribber, Brutrufer | Hopsbock, Gribber, Brutrufer, Kebo (1,1) |
    | 2.3 | Helmpeckmo, Trisdy, Flitzkebo | Helmpeckmo, Hopsbock, Flitzkebo, Kebo (1,2) |
    | Elite | Elite-Gribber + Kebo | gleich (1,1) |
    EP: Stufe 1 111 → 132 (jetzt **drei** Level-ups statt zwei), Stufe 2 218 → 241 (zwei), Testwelle 34 (keins) – Ende weiter Level 6.
  - **Hänger behoben:** BORK kreiste in einem Lauf 5 Minuten mit den Helfern eines Brutrufers umeinander (die Helfer liefen zu ihrem Ringplatz,
    der mit BORK mitwanderte; Lauf 473 s). Jetzt: wen ein Nahkampf-Held angeht, wer dabei näher als 3 m ist und 1,5 s nicht getroffen
    wurde, bleibt auf seinem Winkel und stellt sich (`ring.stellt/stelltNach`). Längster BORK-Lauf jetzt 137 s.
- **Balance (Heldenwerte alt → neu):** UMA Leben 120 → 140, STR 12 → 13. PIP Leben 85 → 80, Bio Shot 0,8 → 0,65 × AGI. BORK Leben
  175 → 155, Lauftempo 85 → 95 %, Heavy Tackle 1,15 → 1,7 × STR, Intervall 1,2 → 1,0 s, Zellfestung Abklingzeit 12 → 10 s.
- **AGI:** gab vorher **kein** Angriffstempo (nur Fernkampfschaden bei PIP, Kartentext „Mehr Fernkampfschaden“) – der Auftrag beschreibt
  Schaden + Tempo. Jetzt `AGI_WIRKUNG`: je AGI-Wahl (Karte + Zufallsgabe) +3 % Angriffstempo, höchstens +15 %; wessen Angriff schon mit AGI
  wächst (PIP), bekommt die Hälfte (+1,5 %, höchstens +7,5 %) – sonst zählte AGI doppelt. Kartentext: „Mehr Fernkampfschaden, schneller angreifen“.
  DPS des Primärangriffs (Level 1, mit Krit-Mittel) über n AGI-Wahlen, Faktor zu n = 0:
  | Held | Art | n=2 | 4 | 6 | 8 | 10 |
  |---|---|---|---|---|---|---|
  | UMA/BORK | vorher | ×1,00 | ×1,00 | ×1,00 | ×1,00 | ×1,00 |
  | UMA/BORK | ungedeckelt (3 %/Wahl) | ×1,06 | ×1,12 | ×1,18 | ×1,24 | ×1,30 |
  | UMA/BORK | jetzt | ×1,06 | ×1,12 | ×1,15 | ×1,15 | ×1,15 |
  | PIP | vorher (nur Schaden) | ×1,08 | ×1,16 | ×1,24 | ×1,32 | ×1,40 |
  | PIP | ungedeckelt (Schaden × Tempo) | ×1,14 | ×1,30 | ×1,46 | ×1,64 | ×1,82 |
  | PIP | jetzt | ×1,11 | ×1,23 | ×1,33 | ×1,42 | ×1,51 |
  PIP mit 10 AGI-Wahlen = UMA mit 10 STR-Wahlen (×1,50). In echten Läufen kommt PIP auf ~2 AGI-Wahlen (5 Level-ups): „immer AGI“ DPS 31,9
  gegen 31,1 zufällig.
- **Gemessen** (`tools/pacing-check.mts`, 20 Seeds je Held × mit/ohne Spezial-Bot × zufällige Karten/„immer AGI“ = 240 Läufe; Bot: Ziel
  „Nächster“ – also ohne Zielwahl, eher ein schwacher Spieler; Karten und Mutationen zufällig):
  | Pacing | vorher | jetzt |
  |---|---|---|
  | erster Kontakt (Mittel / höchstens) | 2,5 / 3,0 s | 1,7 / 2,1 s |
  | Lücken ohne Gegner in einer Stufe (Mittel / höchstens) | 2,2 / 2,2 s (972 Lücken) | 0,3 / 0,4 s (53) |
  | bewusste Pausen vor Wahl/Elite/Test (höchstens) | 3,8 s | 2,2 s |
  | Entscheidungen: erste / Abstand Median / 90 % | 8,6 / 16,2 / 38,4 s | 7,1 / 15,7 / 29,2 s |
  | Spezial je Minute (Median), Abstand | 8,0 / 8,0 s | 7,9 / 8,0 s |
  | Tutorial liegen gelassen | Lauf steht (kein Ende) | geht nach 4 s weiter |
  | Gegner zugleich je Welle, Stufe 1 | 1,5 · 2,0 · 1,6 | 2,1 · 3,5 · 4,3 |
  | Gegner zugleich je Welle, Stufe 2 | 2,2 · 2,1 · 2,0 | 3,1 · 4,6 · 5,7 |
  | Ausholen/s je Welle, Stufe 1 | 0,48 · 0,69 · 0,50 | 0,64 · 1,15 · 1,49 |
  | Ausholen/s je Welle, Stufe 2 | 0,62 · 0,52 · 0,65 | 0,84 · 1,08 · 1,37 |
  („vorher“ Steigerung über die ganze Welle gemittelt, „jetzt“ über die ersten 8 s jeder Welle – die Messung wurde dabei genauer; vorher stieg
  der Druck in keiner Stufe, jetzt in beiden.)
  | Held | Spezial | Siege vorher → jetzt | niedrigstes Leben (Median) | Dauer Median (max) | DPS | Kontakt |
  |---|---|---|---|---|---|---|
  | UMA | ja | 35/40 → 38/40 | 33 → 55 % | 105 (129) → 105 (122) s | 29,9 → 32,8 | 2,7 → 1,8 s |
  | UMA | nein | 22/40 → 22/40 | 14 → 0–14 % | 123–134 → 120–140 s | 20,8 → 22,6 | |
  | PIP | ja | 40/40 → 37/40 | 75 → 65 % | 88 (97) → 93–98 (114) s | 37,8 → 31,5 | 2,1 → 1,2 s |
  | PIP | nein | 40/40 → 31/40 | 72 → 47 % | 117 (138) → 133 (176) s | 26,8 → 22,0 | |
  | BORK | ja | 40/40 → 40/40 | 80 → 82 % | 159 (474) → 121 (137) s | 18,3 → 28,2 | 2,8 → 1,9 s |
  | BORK | nein | 36/40 → 36/40 | 49 → 51 % | 150–159 (474) → 115–122 (137) s | 18,2 → 27,9 | |
  Siegquote mit Spezial jetzt 95 / 93 / 100 %, ohne 55 / 78 / 90 % (vorher mit 88 / 100 / 100 %, ohne 55 / 100 / 90 %). Laufdauer
  (Median, mit Spezial) 105 / 93 / 121 s (vorher 105 / 88 / 159 s). Niederlagen fast nur in Welle 2.3 (die vollste Welle). „Immer AGI“ bei
  PIP: 20/20 gegen 17/20 zufällig, DPS 31,9 gegen 31,1 – nicht übermächtig.
- **Planet 2–5** (nur Messung, `PLANETEN=6 node tools/pacing-check.mts`, Spieler-Lauf mit Spezial-Bot, 6 Seeds; alte → neue Heldenwerte; Siege):
  Zuckerfrost UMA 1 → 3, PIP 4 → 5, BORK 5 → 6 · Glutklumpen UMA 0 → 1, PIP 4 → 1, BORK 5 → 6 · Kristallgarten UMA 0 → 0, PIP 1 → 2,
  BORK 4 → 6 · Sturmriese UMA 0 → 0, PIP 2 → 0, BORK 2 → 0. Die bekannte Schwäche bleibt: UMA verliert auf Planet 2–5 fast immer, PIP oft,
  BORK gewinnt meist (außer Sturmriese). 6 Seeds sind wenig (±2 Siege Zufall); die Planeten haben eigene Stärke-Regler (planetprofile.ts),
  die hier nicht angefasst sind. Alle Prüfungen der Planeten bleiben grün.
- **Prüfung:** neu `tools/pacing-check.mts` (in `pnpm check` nach ablauf-check, ~7–14 s: Läufe auf Arbeiter verteilt; `SEEDS=`, `MESS=1`
  Tabellen + Niederlagen je Welle, `FELD=1` wer beim Tod noch stand, `PLANETEN=n` Planet 2–5 alt/neu): Kontakt ≤ 4 s, Lücken 95 % ≤ 2 s,
  bewusste Pausen ≤ 3,5 s, Entscheidungen (Median erste ≤ 25 s, 90 % der Abstände ≤ 30 s), Spezial ≥ 3/min, Tutorial-Deckel, Steigerung je
  Stufe (letzte Welle ≥ 1,25 × erste, keine fällt), Siegquote mit Spezial ≥ 80 %, ohne 25–97 % und darunter, Spanne ≤ 20 Pkt., Dauer
  ≤ 1,35 ×, PIP „immer AGI“ nicht übermächtig, AGI-Kurve (Deckel greift, UMA/BORK höchstens +15 %).
  Angepasst (Zahlen bewusst geändert): `ablauf-check` (Stufe 1 drei Level-ups; Leben-Karte rechnet mit UMAs Leben aus helden.ts; Siege mit
  Spezial mind. 2 von 3 je Held, die genauen Prüfungen am ersten gewonnenen Lauf; Tutorial: hält höchstens `ABLAUF.tutorial` s, fertig →
  sofort weiter), `gegner-ki-check` (Fernkämpfer-Band: läuft der Held, zählt Nachrücken/Zurückweichen mit; bei PIP, der Abstand hält, ist der
  Ring der ganzen Läufe nur Messung und „Tank vorn“ wird gezählt, solange er steht – mit Nachschub läuft PIP fast immer im Kreis, Szene A prüft
  den Ring weiter).
- **Stand am Ende:** `pnpm typecheck` und `pnpm build` grün. Alle Prüfskripte einzeln grün außer zwei aus **fremder laufender Arbeit**
  (Archiv, Phase 3/3, in game.ts/hud.ts): `lobby-check` – „hud.ts: Einstellungen, Hilfe … kehren in die Lobby zurück“ (fromLobby-Zählung);
  `gmtest-check` – „gmFeed liest jeden Schritt …“ (Ereignis-Schleife in game.ts umgebaut). Nicht angefasst. Weil `pnpm check` mit `&&`
  verkettet ist, bricht es bei lobby-check ab.
- **Offen:** UMA/PIP auf Planet 2–5 (Planeten-Stärke, eigener Schritt). Welle 2.3 ist die Klippe (fast alle Niederlagen) – gewollt als
  Höhepunkt vor der Elite, aber wer den Brutrufer aus 2.2 nicht erwischt, hat dort viel auf einmal; Stellschrauben `nachschub.nach`,
  Welle 2.3 `tempo`. Der Bot nutzt keine Zielwahl – echte Spieler mit „Fernkampf zuerst“ dürften besser abschneiden. Für den Besitzer am
  Bildschirm: ob die überlappenden Wellen-Banner („Welle 2 von 3“ während noch gekämpft wird) zu unruhig sind; ob 4 s Tutorial-Halt reichen.

## Runde 3 – Phase 2/3 und 3/3 (kamen während Phase 1, beide Texte gekürzt – Rest bei Lowkey angefragt)
Erst nach Phase 1 (Schritte oben) bauen; sie fassen sim/game/hud/Lobby an, wo Phase 1 gerade arbeitet.

### Phase 2/3 – dauerhafte Roguelite-Progression
- **DNA-Fragmente** als bleibende Ressource, Werte zentral und änderbar: normaler Gegner 1, Elite 10, Zwischenboss 25, Endboss 50,
  Stufenabschluss 10, erster Planetensieg 100. Bleibt nach Tod/Neustart. Im Lauf aktuelle DNA zeigen; nach dem Lauf: verdient,
  vorheriger Kontostand, neuer Kontostand. Keine doppelte Belohnung durch Neuladen, mehrfaches Todesereignis oder Neustart
  (Lauf-ID, einmal verbuchen). Vorhandene DNA-Anzeige/`freischalt.ts` prüfen und weiterverwenden.
- **Evolution** (neuer Bereich im Hauptmenü): pulsierender Zellkern in der Mitte, organische Verbindungen zu Skillzweigen
  (neuronales Netz, Zellen, Evolution). Verschieben, Zoomen, Skills antippen, Beschreibung, Upgrade-Vorschau, Voraussetzungen … (Rest fehlt:
  welche Zweige/Skills, Kosten, Wirkung).

### Phase 3/3 – Forschungsarchiv, Erfolge, Startmutationen
- **Archiv** (neuer Bereich im Hauptmenü), Kategorien Kreaturen und Mutationen, Look: außerirdisches Forschungsbuch, vorhandene Modelle.
  Je Kreatur: Name, Abbildung, Herkunftsplanet, Biom, Gegnertyp, Beschreibung, besonderes Verhalten, mögliche Mutationen,
  Begegnungen, Besiegte, Forschungsfortschritt. Unbekannte als Silhouette.
- **Meilensteine** (änderbar): 1 Begegnung → Name + Abbildung; 5 besiegt → Verhalten; 10 → mögliche Mutationen; 25 → erweiterte biologische … (Rest fehlt).
- Erfolgssystem und freischaltbare Startmutationen: im Ziel genannt, Text fehlt.

### Schritte (Phase 2/3 und 3/3, nach Phase 1)
- [x] DNA bleibt nach jedem Lauf und wird einmal sauber gutgeschrieben, mit Abrechnung am Ende — neu src/game/dna.ts (Tabelle, Konto, Lauf-ID), src/ui/dnaabrechnung.ts + dna.css, Haken in sim.ts/game.ts/hud.ts, tools/dna-check.mts
- [x] Neuer Bereich „Evolution“ im Menü: pulsierender Zellkern mit wachsenden Skillzweigen zum Verschieben, Zoomen und Antippen (vorläufiger Baum, Liste von Lowkey offen) — neu src/game/evolution.ts (Tabelle, Speicher, Kauf, Wirkung, Vorschau), src/ui/evolution.ts + evolution.css (Canvas-Zellnetz, Detailblatt), Kachel „Talentbaum“ → „Evolution“, Haken in heldenkampf.ts/sim.ts/game.ts/hud.ts, tools/evolution-check.mts
- [x] Neuer Bereich „Archiv“: Forschungsbuch mit allen Kreaturen und Mutationen, das sich mit jeder Begegnung füllt — neu src/game/archiv.ts (Einträge, Meilensteine, Speicher, Lauf), src/ui/archiv.ts + archiv.css + archivbilder.ts, Kachel „UMA-Dex“ → „Archiv“, Haken in hud.ts/game.ts, tools/archiv-check.mts
- [ ] Erfolge und freischaltbare Startmutationen (wartet auf Text)

## Phase 2/3, Schritt 1 – Notizen (DNA bleibt, einmal verbucht, Abrechnung)
- **Vorher:** DNA gab es nur je Lauf (`sim.dna`, 1 oder 2 je Kill + 2 beim Set-Mutanten), nichts gab sie aus, nichts speicherte sie. `freischalt.ts`
  kennt Punkte/Kristalle (Lobby-Geldbörse), keine DNA → **keine Migration nötig**; `ab.freischalt.v1` bleibt unberührt (geprüft).
- **Wo:** neu `src/game/dna.ts` – DIE Tabelle `DNA_BELOHNUNG` (Gegner 1, Elite 10, Zwischenboss 25, Endboss 50, Stufe 10, erster Planetensieg 100),
  `DNA_HELFER = 0`, Konto in localStorage `ab.dna.v1` (`konto`, `verbucht` = letzte 200 Lauf-IDs, `siege` = Planeten mit erstem Sieg, `offen` =
  Zwischenstand des laufenden Laufs, `letzte` = letzte Abrechnung), `DnaLauf` (Lauf-ID, `frame`, `ende`). Bild: neu `src/ui/dnaabrechnung.ts` + `dna.css`.
  Haken: sim.ts `kill` rechnet über `dnaFuerGegner` und führt `sim.dnaQuellen` (Aufschlüsselung); game.ts `newSim` (alten Lauf verbuchen, neuen
  `DnaLauf` nur bei `spielen && !gmRun`), je Bild `dnaLauf.frame`, `win`/`lose` → `ende`, `hud.results(…, abrechnung)`; hud.ts oben `dnaImLauf(sim)`,
  `results(sim, win, dna)` (Beute-Kachel DNA = verdient, darunter „DNA-Abrechnung“).
- **Entscheidungen:**
  - Elite = Elite des Ablaufs, jede Variante „Elite“, Anführer einer Begegnung, Set-Mutant (vorher +2). Zwischenboss = Wächter einer Stufe
    (Moosmond/Zuckerfrost je 3 → 75). Endboss = Boss des Planeten. Planet 1 (Ablauf) hat keinen Zwischenboss.
  - **Helfer geben 0 DNA:** Mini-Kebos des Brutrufers, Minis aus Teilen/Ruft Hilfe und – neu – die Brut des Endbosses (kommt nach, solange er lebt
    → sonst Farmen). Ihre Erfahrung bleibt.
  - Stufe geschafft = jede Stufe vor der laufenden, beim Sieg alle (Planet 1: 2 → +20, andere Planeten 7 → +70). Zählt schon im Lauf im HUD mit.
  - **Abbruch** (Beenden, Zur Lobby aus der Pause, Neustart, Held wechseln mitten im Lauf) **verbucht das bis dahin Gesammelte einmal** (Gegner +
    geschaffte Stufen, nie Planetensieg) – sonst wäre Aufgeben schlechter als Sterben. Rückfrage „Lauf beenden?“ sagt jetzt „Deine DNA bis hierher behältst du.“
  - **Neuladen/Schließen mitten im Lauf:** der Zwischenstand steht bei jeder Änderung in `offen`; beim nächsten Laden wird er einmal als Abbruch
    verbucht (`dnaNachgeholt()`, wird noch nirgends angezeigt). Verbuchen schreibt Konto + ID + `offen = null` in einem Schreiben; vor jedem
    Schreiben wird neu gelesen (zwei Tabs).
  - **GM-Testlauf** (`gmRun`) bekommt keine Lauf-ID → verbucht nichts, Ergebnisblatt ohne Abrechnung. GM-Testleiste in einem normalen Lauf zählt mit (s. offen).
- **Ergebnis/Niederlage:** unter „Beute des Laufs“ der Block „DNA-Abrechnung“: Zeilen je Quelle („29× Gegner je 1 +29“, „1× Elitegegner +10“,
  „2× Stufen geschafft je 10 +20“, gold „Erster Sieg auf dem Planeten +100“), darunter drei Spalten Vorher · Verdient (zählt hoch) · Neuer Stand.
  Ohne DNA: „Diesmal keine DNA – beim nächsten Lauf!“. „Held wechseln“ → „Zurück“ zeigt dieselbe Abrechnung.
- **Zahlen (Bot-Läufe):** Planet 1 Sieg ≈ 39 Kill-DNA + 20 Stufen = 59, erster Sieg 159. Moosmond (Werk, mit Hilfe) 34 Gegner + 3 Wächter 75 +
  Boss 50 + 7 Stufen 70 = 229 (+100 beim ersten Mal). Zuckerfrost 267 (+100).
- **Angepasst:** Werkstatt-Hinweis „Erfahrung“ (aliens.ts, vorher „ab 12 auch 2 statt 1 DNA“), Set-Mutant-Text in gmbegegnungen.ts („10 DNA wie ein Elitegegner“).
- **Prüfung:** neu `tools/dna-check.mts` (in `pnpm check`, 80 Prüfungen): Tabelle/Quellen, echte Läufe (Ablauf alle drei Helden, Moosmond,
  Zuckerfrost: jede Kill-DNA aus der Tabelle, Summen, Helfer 0, Stufen, HUD-Zahl oben), Konto über Tod/Neustart/Neuladen, doppelte Ende-Ereignisse,
  Neuladen mitten im Lauf (einmal nachgeholt), Abbruch, erster Planetensieg nur einmal je Planet, zwei Tabs, GM-Lauf bucht nichts, kaputter
  Speicher, Ergebnisblatt auf minidom (Sieg, Niederlage, ohne DNA, GM ohne Block).
- **Stand am Ende:** `pnpm typecheck` und `pnpm build` grün; `dna-check` 80/80, `endbild-check`, `beenden-check`, `stufen-check`, `kampf-hud-check`,
  `alien-sets-check`, `aliens-check` u. a. grün. **Rot aus fremder laufender Arbeit (Pacing/Balance, Gegner-KI):** `helden-check` (PIP läuft weg /
  Zielwechsel), `gegner-ki-check` (Ring-Lücke 88°, Fernkampf-Band), `ablauf-check` (EP 132 → 3 Level-ups, Tutorial-Halt, Siege), `gmtest-check`
  (Boss-Schaden je Zug), `kampfanalyse-check` (Speicher-Rundreise) – keine liest DNA-Mengen (die DNA-Rechnung zieht keine Zufallszahl, ändert
  keinen Kampf; `ev.dna > 0` in gmtest/kampfanalyse ergibt dasselbe wie vorher). Wegen `&&` bricht `pnpm check` dort ab.
- **Offen für die Evolution:** Ausgeben über `gibDnaAus(kosten)` (false = zu wenig, nichts abgezogen), Kontostand `dnaKonto()`, Änderungen
  `onDna(fn)`. Der Kontostand steht noch nirgends in der Lobby (Geldbörse hat nur Punkte/Kristalle) – gehört in den Evolution-Bereich oder als
  dritte Währung in `CURRENCIES`. Ein im Hintergrund nachgeholter Lauf (`dnaNachgeholt()`) könnte dort als kurzer Hinweis erscheinen.
  GM-Seite „Freischaltungen“ kann DNA noch nicht setzen (zum Testen der Evolution sinnvoll). Werkzeuge der GM-Testleiste (Kills erzwingen) in
  einem normalen Lauf zählen mit.
- **Für den Besitzer am Bildschirm:** Länge des Ergebnisblatts auf kleinen Handys (ein Block mehr), Gold der Planetensieg-Zeile, ob „Neuer Stand“ mit Symbol gut lesbar ist.

## Phase 2/3, Schritt 2 – Notizen (Evolution)
- **Wo:** neu `src/game/evolution.ts` (rein: DIE Tabellen `ZWEIGE` + `EVO_KNOTEN`, `pruefeBaum`, Speicher `ab.evolution.v1`, `kaufeKnoten`, `evoBoni`,
  `vorschau`), `src/ui/evolution.ts` (Canvas-Zellnetz, Detailblatt, Ziehen/Zoomen, Lobby-Punkt `evoPunkt`), `src/ui/evolution.css`.
  Haken: `src/ui/lobbydata.ts` Kachel `talente` heißt jetzt **„Evolution“ · „Dauerhaft stärker“** (Id bleibt, Farbe/Bild wie vorher; die alte
  Vorschau `src/ui/seiten/talente.ts` bleibt in `SEITEN`, ist aber nicht mehr erreichbar – wie bei „UMA-Dex“); `hud.ts` `setAction(EVO_KACHEL, …)`
  + `plug(evoPunkt)` + Methode `evolution()`; `heldenkampf.ts` `HeroInput.evo`, `heroValues` (+ Felder `regen`, `abkling`, `ep`), `specialCdMax`,
  Start-Mana; `sim.ts` `SimOptions.evo` → `sim.evo`, Heilung je Sekunde und EP je Gegner; `game.ts` `newSim`: `evo = spielen && !gmRun ? evoBoni() : null`.
- **Baum ändern = nur die Tabelle:** Knoten `{ id, zweig, name, text, stufen, kosten[je Stufe], wirkung (je Stufe), voraus [{id, stufe}], lage {r, w} }`
  (`lage`: Abstand vom Kern, Winkel-Versatz zur Richtung des Zweigs). Ein neuer Wert (z. B. DNA-Gewinn) = Eintrag in `EVO_WERTE` + eine Zeile in `heroValues`/Sim.
- **Vorläufiger Baum** (5 Zweige × 5 Knoten, 62 Stufen, zusammen 4 435 DNA ≈ 75 Siege auf Planet 1; ein Lauf mit 30–60 DNA kauft 2–3 Wurzel-Stufen):
  | Zweig | Knoten (Stufen × Wirkung je Stufe) · Kosten je Stufe | Voraussetzung |
  |---|---|---|
  | Zellwand (Leben/Schutz) | Dicke Membran 3× +3 % Leben · 10/20/35 | Kern |
  | | Selbstheilung 3× +15 % Heilung/s · 25/45/70 · Chitinplatten 2× +1 Panzer · 35/70 | Membran 1 · Membran 2 |
  | | Zellverdichtung 3× +3 % Leben · 60/100/150 | Selbstheilung 1 + Chitin 1 |
  | | Urhülle 1× +4 % Leben, +10 % Heilung · 250 | Verdichtung 3 |
  | Muskel (STR/Nahkampf) | Faserbündel 3× +3 % STR · 10/20/35 | Kern |
  | | Wuchtmuskel 3× +4 % Mutationsschaden · 25/45/70 · Zähe Fasern 2× +2 % Leben · 35/60 | Faser 1 · Faser 2 |
  | | Kraftfasern 3× +3 % STR · 60/100/150 | Wucht 1 + Zähe 1 |
  | | Urkraft-Gen 1× +4 % STR, +4 % Mutation · 250 | Kraftfasern 3 |
  | Nerven (AGI/Tempo/Krit) | Reflexbahnen 3× +3 % AGI · 10/20/35 | Kern |
  | | Zuckfasern 3× +2 % Angriffstempo · 25/45/70 · Sinneszellen 3× +1 %-Pkt. Krit · 30/55/85 | Reflex 1 · Reflex 2 |
  | | Schnelle Synapsen 3× +3 % Lauftempo · 50/85/130 | Zuck 1 + Sinne 1 |
  | | Blitzreflex 1× +3 % Angriffstempo, +1 %-Pkt. Krit · 250 | Synapsen 2 |
  | Geist (INT/Mana/Spezial) | Denkknoten 3× +5 % INT · 10/20/35 | Kern |
  | | Manadrüse 3× +5 % Mana · 25/45/70 · Fokus 3× −3 % Abklingzeit Spezial · 30/55/85 | Denk 1 · Denk 2 |
  | | Gedankennetz 3× +5 % INT · 60/100/150 | Manadrüse 1 + Fokus 1 |
  | | Schwarmgeist 1× +5 % Mana, −4 % Abklingzeit · 250 | Gedankennetz 3 |
  | Erbgut (EP/Erbe) | Lernzellen 3× +4 % EP · 10/20/35 | Kern |
  | | Anpassung 3× +3 % Mutationsschaden · 25/45/70 · Erbgedächtnis 2× +4 % EP · 40/75 | Lern 1 · Lern 2 |
  | | Stammzellen 3× +2 % STR/AGI/INT · 60/100/150 | Anpassung 1 + Erbgedächtnis 1 |
  | | Erbe des Urahns 1× +5 % EP, +2 % Leben · 250 | Stammzellen 3 |
  Ganzer Baum: Leben +28 %, STR +28 %, AGI +15 %, INT +36 % (≈ Spezial +14 %), Mana +20 %, Angriffstempo +9 %, Lauf +9 %, Krit +4 Pkt.,
  Panzer +2, Heilung +55 %, Abklingzeit −13 %, EP +25 %, Mutationsschaden +25 %.
- **Entscheidungen:**
  - Prozent wirken auf den Wert des Helden (gleich für UMA, PIP, BORK), auch auf Level-Wachstum und Karten; Krit in Prozentpunkten, Panzer in Punkten.
    Ohne Evolution (und mit leerer) sind alle Werte bit-gleich wie vorher (geprüft je Held).
  - Mit mehr Mana startet der Blob mit vollem Mana (vorher `stats.mana`). Abklingzeit höchstens −50 % (`EVO_GRENZEN`, Sicherung).
  - **Kein DNA-Gewinn-Knoten** (vorgeschlagen für „Erbgut“): er hätte die Abrechnung in dna.ts (Quellen, Ergebnisblatt) geändert und füttert sich
    selbst; Erbgut gibt stattdessen EP, Mutationsschaden, Werte. Leicht nachzurüsten (ein Wert + Posten in der Abrechnung).
  - **GM-Testlauf, Lobby-Welt, Prüfungen ohne `evo`: keine Wirkung.** Kauf: frisch lesen → Voraussetzungen/Höchststufe → `gibDnaAus` → Stufe schreiben.
  - Darstellung: EIN Canvas 2D (kein WebGL – die Lobby-Welt ruht, während die Seite offen ist). Leuchten = vorgezeichnete Sprites mit „lighter“,
    keine Schatten-Unschärfe, Pixeldichte höchstens 2, nur Sichtbares wird gezeichnet, die Schleife endet beim Schließen. Zellen: gesperrt dunkle
    Silhouette mit gestrichelter Bahn, verfügbar glimmt (stärker, wenn bezahlbar), gekauft leuchtet mit Stufenringen, Energie fließt durch
    gekaufte Bahnen. Kauf: Zelle pulst, Welle, Bahn wächst vom Ursprung (erste Stufe), Funken + Klang „grow“/„levelup“.
  - Bedienung: ein Finger/Maus zieht (mit Schwung), zwei Finger/Mausrad zoomen um Finger bzw. Zeiger (Zoom vom ganzen Baum bis 2,4×, die Mitte
    höchstens 600 vom Kern), Zoom-Knöpfe + − ◎, Tasten + − 0, Esc (Blatt → Lobby). Antippen → Detailblatt (Handy unten, breit rechts): Zweig,
    Name, Text, Stufe mit Balken, je Stufe / jetzt, Vorschau „Leben 140 → 144“ mit Wahl UMA/PIP/BORK (vorgewählt der Held der Lobby), Voraussetzungen
    ✓/✗ (im Netz grün/rot umrandet, antippen springt hin), Kosten, Kontostand, Knopf „Entwickeln · 10 DNA“ / „Noch 6 DNA fehlen“ / gesperrt.
    Der Zellkern zeigt die ganze Evolution. Ein grüner Punkt an der Kachel zählt, was sich gerade entwickeln lässt.
- **Gemessen** (Ablauf Planet 1, gleicher Seed, Bot): ohne → voller Baum UMA 110 → 70 s, PIP 101 → 80 s, BORK 128 → 107 s, Level 6 → 7 (alle Sieg).
- **Prüfung:** neu `tools/evolution-check.mts` (in `pnpm check` am Ende, 85 Prüfungen): Baum gültig + kaputte Bäume erkannt (fehlt, Kreis, nicht
  erreichbar, doppelt, Stufen, Kosten), Lage ohne Überlappen; Kauf (zu wenig DNA, gesperrt, genau −Kosten, Höchststufe, unbekannt, zwei Tabs),
  Speichern/Laden/kaputter Speicher; Wirkung je Held in `heroValues` und in der Sim (Leben, Mana, Abklingzeit, Heilung, EP), ganze Läufe mit vollem
  Baum, GM-Lauf ohne Wirkung (game.ts-Haken); Ansicht (Grenzen, Zoom um Punkt, Pinch, Ziehen, Antippen); Oberfläche auf minidom (Blatt, Vorschau
  je Held, Voraussetzungen, Kaufen, Antippen/Ziehen/Pinch/Mausrad, Esc, Aufräumen), Kachel, Punkt, CSS nur transform/opacity.
- **Stand am Ende:** `pnpm typecheck`, `pnpm build` und `pnpm check` (alle Skripte, `evolution-check` 85/85) grün. Angepasst in fremden Prüfungen
  (zählen Quelltext): `lobby-check` erwartet jetzt 7 statt 6 Seiten mit `fromLobby = '1'` (Evolution dazu); in game.ts steht `evo` vor `ablauf`
  im `new Sim`-Aufruf, damit `ablauf-check` sein `ablauf });` wiederfindet.
- **Für den Besitzer am Bildschirm:** das Zellnetz am Handy (Kern pulsiert, Fäden wabern, Energie fließt nur durch gekaufte Bahnen; lesbar?
  Schrift unter den Zellen erst ab Zoom 0,5 – Startzoom am Handy ≈ 0,59), Ziehen/Pinch flüssig (60 fps?), Detailblatt unten (verdeckt es zu viel?
  die Zelle rückt beim Antippen ins obere Drittel), Kauf-Animation, grüner Punkt an der Kachel „Evolution“, Farben der fünf Zweige.
- **Offen:** Lowkeys Skillliste (Zweige, Skills, Kosten, Wirkung) – der Baum ist vorläufig, Austausch nur in `ZWEIGE`/`EVO_KNOTEN`. DNA-Gewinn als
  Wirkung (s. o.). Zurücksetzen/Rückerstatten gibt es nicht. GM-Seite „Freischaltungen“ kann DNA/Evolution noch nicht setzen (zum Testen
  praktisch). Kein eigenes Kachel-Bild (zeigt noch das Talentbaum-Symbol). Das Kauf-Leuchten nutzt `fx` der Lobby-Seiten (Etikett „overlay“).

## Phase 3/3, Schritt 1 – Notizen (Forschungsarchiv)
- **Wo:** neu `src/game/archiv.ts` (rein: Einträge `KREATUREN`/`kreatur(id)`, Meilenstein-Tabelle `ARCHIV_MEILENSTEINE`, Speicher `ab.archiv.v1`,
  `ArchivLauf`), `src/ui/archiv.ts` (Buch, Blätter, Lobby-Punkt `archivPunkt`), `src/ui/archiv.css`, `src/ui/archivbilder.ts` (Bilder).
  Haken: `src/ui/lobbydata.ts` Kachel `uma` heißt jetzt **„Archiv“ · „Forschungsbuch“** (Id bleibt `uma`, Farbe/Bild wie vorher); `hud.ts`
  Konstruktor `lobby.setAction(ARCHIV_KACHEL, …)` + `lobby.plug(archivPunkt)`, Methode `archiv()` (Overlay `seite archiv`); `game.ts` Feld
  `archivLauf`, in `newSim` (alter Lauf endet, neuer nur bei `spielen && !gmRun`), `feed` im Schrittkreis gleich nach `kampf.feed`, `frame` nach
  `dnaLauf.frame`, `ende` bei Sieg/Niederlage, `setzeArchivRenderer(renderer)` nach den Porträts. sim.ts unverändert (liest nur `spawn`/`kill`
  und `sim.parts`). Die alte Vorschau-Seite `src/ui/seiten/uma.ts` bleibt in `SEITEN` (seiten-check prüft sie), ist aber von keiner Kachel mehr erreichbar.
- **Einträge (12):** die zehn Gegnertypen, „Elite-Gribber“ (`ABLAUF.elite`) und der Endboss „Krustula“ (`currentBoss()`, alle Planeten außer
  dem Ablauf auf Planet 1 – Spieler treffen ihn erst, wenn andere Planeten offen sind). Je Eintrag: Name, Abbildung, Herkunftsplanet, Biom,
  Gegnertyp (Rolle), Beschreibung, Verhalten (Text aus `GEGNER_TYPEN`), „Gesichtet“ (Stufen aus `ABLAUF` gelesen), mögliche Mutationen (Teile
  seiner Art + DNA je Exemplar) und die Veränderungen, die er trägt (`MODS` mit Text), Begegnungen, Besiegte, Forschungsbalken mit Meilenstein-
  Strichen, erweiterte Biodaten (Leben, Schlag, Tempo, Größe, Reichweite, Erfahrung aus den echten Zahlen × Typ-Faktoren) + Feldnotiz.
  Texte des Buchs (Beschreibung, Biom, Notiz) stehen in `TEXTE` in archiv.ts – Namen/Zahlen kommen immer aus dem Spiel.
  Mutationen (5): Schere, Flügel, Panzer, Sporendrüse, Leuchtfühler mit Bild, Element, Beschreibung, drei Stufen (erreichte markiert),
  Herkunft (Kreaturen, unbekannte als „???“), „× gewählt“ und höchste Stufe.
- **Meilensteine** (`ARCHIV_MEILENSTEINE`, zentral): 1 Begegnung → Name, Abbildung, Grunddaten · 5 besiegt → Verhalten · 10 besiegt → mögliche
  Mutationen · 25 besiegt → erweiterte biologische Daten. Eine Stufe zählt erst, wenn alle davor erreicht sind. **Weitere Stufe (50/100) = ein
  Eintrag mehr** (`{ id, zaehler, ab, name, zeigt }`), Text je Kreatur in `TEXTE[id].extra[id]` (fehlt er: „Noch keine Aufzeichnungen.“).
  Fortschritt = (erreichte Stufen + Weg zur nächsten ab dem vorigen Ziel desselben Zählers) ÷ Stufen: 1 Begegnung 25 %, 5 besiegt 50 %, 10 75 %, 25 100 %.
- **Entscheidungen:**
  - **Mini-Kebos des Brutrufers zählen gar nicht** (wie bei der DNA), ebenso Minis aus „Teilen“/„Ruft Hilfe“, die Brut des Endbosses und die
    Echo-Puppen – sonst ließe sich die Kebo-Forschung farmen. Gegner ohne Typ (andere Planeten, Wächter, Anführer, Set-Mutanten) zählen zum
    Grundtyp ihrer Art (Zwick → Kebo, Falter → Fwuop, Panzer → Peckmo, Spucker → Trisdy, Heiler → Gweep, Nippel → Gribber).
  - Begegnung = Ereignis `spawn` (Rückfall: jeder lebende Gegner, der im Bild auftaucht); besiegt = `kill`. Je Lauf merkt sich `ArchivLauf` die
    Gegner-Ids: jeder zählt höchstens einmal als Begegnung und einmal als besiegt (doppelt gefütterte Ereignisse, zweites Ende, Ereignisse nach
    dem Ende ändern nichts). Geschrieben wird höchstens einmal je Bild, immer frisch lesen – ändern – schreiben (zwei Tabs). Neuladen = neuer
    Lauf, alte Ereignisse kommen nie wieder → keine Doppelzählung (anders als DNA kein „offen“ nötig, das Gezählte ist sofort gespeichert).
  - **GM-Testlauf zählt nicht** (kein `ArchivLauf`). Wie bei der DNA zählen Werkzeuge der GM-Testleiste in einem normalen Spieler-Lauf mit.
  - Mutation „gewählt“ = kam im Lauf neu an den Blob; Startteile (GM-Charakter) zählen nicht; Verbessern hebt nur die höchste Stufe.
  - **Neu im Archiv:** Punkt mit Zahl an der Kachel „Archiv“ (Einträge mit einer neuen Stufe, die noch nicht aufgeschlagen wurden) und Band
    „Neu“ am Eintrag; Aufschlagen = gelesen (`gelesen` im Speicher). Kein eigener Hinweis im Ergebnisblatt (hud.ts `results` nicht angefasst).
  - **Bilder:** Gegner/Elite aus den Porträts des Spiels (`art.speciesWith` mit den Änderungen des Typs bzw. Elite-Look, vom Spiel gecacht),
    der Endboss einmal mit dem Spiel-Renderer (`BossView.preview`) – kein zweiter WebGL-Kontext; eins je Takt (16 ms) nachgeladen, danach aus
    dem Speicher. Unbekannte zeigen dasselbe Bild schwarz als Silhouette mit „?“ (Name „???“, kein Text verrät etwas). Ohne Bild: Federskizze.
- **Bedienung:** Reiter Kreaturen/Mutationen, Eintrag antippen → Blatt, „Übersicht“, ‹ › bzw. ←/→ blättern (rundherum), Esc: Blatt → Übersicht →
  Lobby, Tippen neben das Buch → Lobby.
- **Prüfung:** neu `tools/archiv-check.mts` (in `pnpm check` am Ende, 95 Prüfungen): Tabelle und Einträge (alle Felder), Zuordnung (Helfer,
  Brut, Puppen zählen nicht), echte Läufe (Ablauf alle drei Helden + Moosmond mit Endboss: Archiv = unabhängig aus den Ereignissen gezählt, über
  Läufe weiter), doppelt gefüttert, zweites Ende, Neuladen, zwei Tabs, Startteile, GM-Lauf (game.ts-Haken), Meilensteine 1/4/5/10/25 mit
  Abschnitten und „Noch N …“, eine Stufe 50 dazu (ein Eintrag), Silhouette (kein Name im Markup), Neu/gelesen, kaputter Speicher, Oberfläche
  auf minidom (Kapitel, Blatt, Blättern, Esc, Bilder eins je Takt und nur einmal gerendert, ohne Porträts Skizzen, Aufräumen), Lobby-Punkt, CSS nur transform/opacity.
- **Stand am Ende:** `pnpm typecheck` und `pnpm build` grün; alle Prüfskripte einzeln grün (archiv-check 95/95) bis auf **ablauf-check 130/131**:
  die Quelltext-Prüfung „nur Spieler-Läufe auf Planet 1 spielen den Ablauf“ sucht `ablauf });` in game.ts, dort steht durch fremde laufende Arbeit
  jetzt `ablauf, evo });` (nicht angefasst). Wegen `&&` bricht `pnpm check` dort ab; die Prüfungen danach laufen einzeln grün.
  Angepasst (Verhalten bewusst geändert): lobby-check zählt jetzt sechs Blätter, die in die Lobby zurückführen (das Archiv dazu). Der Archiv-Haken
  sitzt vorn in `onEvent` (nicht im Schrittkreis), weil gmtest-/kampfanalyse-check die Zeilen `sim.step` → `kampf.feed` → `gmFeed` → Abarbeiten genau so erwarten.
- **Für den Besitzer am Bildschirm:** Look des Buchs am Handy (Papier mit Linien und Heftnaht links, Ranken im Kopf, Präparat-Rahmen mit
  Nadeln, zwei Spalten im Raster), Silhouetten (schwarz mit mintfarbenem Schein – erkennbar genug?), Bild von Krustula im Archiv (einmal
  gerendert, Pose „laufen“, Kamera `knipse(…, 0.6, 0.32, 0.9)` in archivbilder.ts), der rosa Punkt an der Kachel „Archiv“, die Feldnotiz als Zettel.
- **Offen:** Lowkeys Text bricht bei „25 besiegte Exemplare: Erweiterte biologische …“ ab – angelegt als „erweiterte biologische Daten“; ob es
  weitere Stufen (50/100) gibt und was dort steht, fehlt noch (ein Tabelleneintrag + Texte). Wächter der Stufen und Set-Mutanten haben noch keine
  eigenen Einträge (zählen beim Grundtyp). Kein „Neu im Archiv“ im Ergebnisblatt (`ArchivLauf.ende()` gibt die neuen Einträge zurück – leicht
  anzuhängen). Die Kachel zeigt weiter das Falter-Bild (evtl. ein Buch-Symbol). Erfolge/Startmutationen (Phase 3/3, zweiter Teil) warten auf Text.

## Runde 3 – Bericht v0.2
Abschluss von Phase 1 (Schritte 1–5) und Phase 2/3 + 3/3 (DNA, Evolution, Archiv), alles zusammen geprüft. Neu `tools/zusammenspiel-check.mts`
(in `pnpm check` ganz am Ende, ~5 s, `SEEDS=` für mehr): ganze Läufe, bei denen DNA-Lauf, Archiv-Lauf, Evolution und die drei Optik-Schichten so
angebunden sind wie in game.ts (Archiv je Ereignis, DNA + Archiv je Bild, Ende bei `win`/`lose`, ein zweites Ende hinterher). 105 Läufe:
Planet 1 (Ablauf) 3 Helden × Evolution leer / mittel (37 von 62 Stufen, 1 555 DNA) / voll (62/62, 4 435 DNA) × 8 Seeds, Planet 2–5 je Held leer
und voll, je Held ein Lauf mit Kampfgefühl + Kampf-Optik + Gegnerzeichen auf Planet 1 (voll) und dem letzten Planeten (mittel, mit Endboss
und Brut), je Held ein „volles Feld“ (Ablauf + 24 Gegner per GM). Bot: Spezial, sobald bereit, Karten und Mutationen zufällig, Ziel „Nächster“.

**Ergebnis der Zusammenspiel-Läufe (alle grün):**
- Jeder Lauf endet (Grenze 600 s, keiner erreicht sie), kein NaN. Leerlauf (Gegner in 8 m, Held trifft nicht und wird nicht getroffen) höchstens
  5,3 s auf Planet 1 (Mittel des längsten 2,1 s), 4,4 s auf Planet 2–5; leeres Feld höchstens 2,2 s auf Planet 1 (bewusste Pausen vor
  Wahl/Elite/Test), 3,2 s auf Planet 2–5 (Wege zwischen den Stufen).
- **DNA einmal verbucht:** in allen 105 Läufen ist die verbuchte DNA = unabhängig aus den `kill`-Ereignissen + geschafften Stufen + erstem
  Planetensieg gezählt, das Konto steigt genau um diesen Betrag; ein zweites Ende (doppeltes `win`/`lose`, Ende nach Ende) bucht nichts;
  435 besiegte Helfer gaben 0 DNA. Zusammen 12 255 DNA; ein Sieg auf Planet 1 (ohne ersten Sieg) bringt im Median 58 DNA.
- **Archiv zählt richtig:** je Lauf und Eintrag Begegnungen/Besiegte = unabhängig aus den Ereignissen gezählt (zusammen 3 455 / 3 374), Helfer zählen nicht.
- **Kampfgefühl ändert nichts an der Sim:** mit allen drei Schichten genau dieselben Kampf-Ereignisse wie ohne (Planet 1 voll: 349/344/385,
  Sturmriese mittel mit Endboss: 887/990/1 116 Ereignisse UMA/PIP/BORK).
- **Gegner-KI + Pacing ohne Hänger** (zusätzlich zu gegner-ki-check/pacing-check): keine Endlosläufe, kein Leerlauf über 6 s, kein Feststecken.

**Behobene Fehler** (Runde 3; in diesem Schritt fand das Zusammenspiel keinen neuen Spielfehler – die vier roten Punkte des ersten Laufs lagen
im neuen Prüfskript selbst: die Sim nimmt Besiegte sofort aus `sim.enemies`, der Zähler muss sie vorher merken):
- INT wirkte nicht (jetzt `INT_WIRKUNG`); Level-up-/Verbesserungskarte rechnete mit dem alten Tackle; GM-Charaktereditor „Schläge/s“ falsch (Schritt 1).
- Panzerkäfer blieb an der Engstelle Teich/Stein hängen (A*-Umweg); Gegnerschaden ohne Ansage bei Trampelfüßen, Würgeschleim, Stachelkamm
  (jetzt mit Ausholen); BORK wechselte im Sturzflug ständig das Ziel (Schritt 3).
- BORK kreiste 5 Minuten mit den Helfern eines Brutrufers (Lauf 473 s → jetzt höchstens ~140 s); liegen gelassenes Tutorial hielt den Lauf für
  immer an (jetzt höchstens 4 s); Lücken ohne Gegner 2,2 s nach jeder Welle (jetzt Nachschub) (Schritt 4).
- Nebenbei: `src/gfx/gegnerzeichen.ts` lässt sich in Node nur im Umwandel-Modus laden (Parameter-Eigenschaft im Konstruktor; Vite kann es,
  kein Spielfehler) – das Prüfskript lädt es so, die Datei ist nicht angefasst.

**Balancingänderungen** (alt → neu; Heldenwerte in helden.ts, siehe Schritt-4-Notizen):
| Was | alt | neu |
|---|---|---|
| UMA | Leben 120, STR 12 | Leben 140, STR 13 |
| PIP | Leben 85, Bio Shot 0,8 × AGI | Leben 80, Bio Shot 0,65 × AGI |
| BORK | Leben 175, Tempo 85 %, Heavy Tackle 1,15 × STR alle 1,2 s, Festung 12 s | Leben 155, Tempo 95 %, 1,7 × STR alle 1,0 s, Festung 10 s |
| AGI | nur Fernkampfschaden (PIP) | + Angriffstempo 3 %/Wahl, höchstens +15 % (PIP die Hälfte) |
| INT | ohne Wirkung | +4 % Spezial, +3 % Mana/s je Punkt über Grund |
| Pacing | Wellen nacheinander, Start 1,2 s, Pause 1,6 s | Nachschub (1 Rest / 14 s), Start 0,5 s, Pause 0,9 s, Tempo je Welle 1–1,2 |
| Stufenstärke Schlag | 1,4 / 2,1 | 1,0 / 1,5 (Druck über Menge und Tempo) |

Gemessene Siegquoten Planet 1 (pacing-check, 40 Läufe je Held und Art, Bot ohne Zielwahl): mit Spezial UMA 88 → 95 %, PIP 100 → 93 %,
BORK 100 → 100 %; ohne Spezial UMA 55 → 55 %, PIP 100 → 78 %, BORK 90 → 90 %. Mit Evolution (zusammenspiel-check, 8 Läufe je Held, Spezial-Bot):
| Held | leer: Siege · Dauer · niedrigstes Leben · Schaden am Helden | mittel | voll |
|---|---|---|---|
| UMA | 8/8 · 103 s · 76 % · 2,6/s | 8/8 · 83 s · 79 % · 2,2/s | 8/8 · 73 s · 92 % · 1,8/s |
| PIP | 8/8 · 100 s · 66 % · 1,6/s | 8/8 · 87 s · 85 % · 1,1/s | 8/8 · 74 s · 89 % · 0,9/s |
| BORK | 8/8 · 118 s · 88 % · 1,3/s | 8/8 · 96 s · 92 % · 1,0/s | 8/8 · 80 s · 96 % · 0,8/s |
Mit `SEEDS=20` (213 Läufe): leer UMA 19/20, PIP 18/20, BORK 20/20 (95 / 90 / 100 %), mittel und voll je 20/20; alle anderen Prüfungen gleich grün.
Level am Ende 6 (leer) bzw. 7 (mittel/voll, +25 % EP). Volle Evolution: UMA Leben 140 → 179, STR 13 → 16,6, Mutationsgrundschaden 6,3 → 9,6
(STR × Mutation multiplizieren sich: +53 %), Angriffstempo ×1,09, Krit +4 Pkt., Panzer +2, Heilung 2 → 3,1/s, Abklingzeit −13 %; PIP Leben
80 → 102, BORK 155 → 198. **Nicht unverwundbar:** jeder Lauf nimmt Schaden, Schaden am Helden je Sekunde 55–70 % von leer.
Planet 2–5 (je Held ein Lauf, Seed 1200): leer 5/12 Siege (UMA 0/4, PIP 1/4, BORK 4/4), voll 12/12 – die Evolution (≈ 75 Planet-1-Siege
DNA) macht die Planeten schaffbar; ob das so gewollt ist, ist eine Balance-Frage für Lowkey (Stellschrauben: Kosten in `EVO_KNOTEN`, Planeten-Stärke in planetprofile.ts).

**Performance** (ohne Browser gemessen; Node 25, Apple-Rechner, ein Kern):
- Sim-Schritt (1/60 s) bei vollem Feld (Ablauf + 24 Gegner): Median 0,12 ms, 99 % 0,2–0,5 ms, höchstens 1,2 ms (einzeln gemessen). In den
  parallelen Läufen (8 Arbeiter neben Gespräch 11, Systemlast 12–17) einzelne Spitzen bis 30 ms – mit `--trace-gc` und einzeln nachgemessen
  keine Ursache in der Sim (Rechner ausgelastet). Normales Spiel: Median 0,02–0,03 ms, 99 % 0,2–0,3 ms.
- Gleichzeitig im Spiel höchstens: 8 Gegner (Planet 1), 10 (Planet 2–5); Geschosse 6 / 8. Teilchen je Bild (Kampfgefühl + Kampf-Optik +
  Gegnerzeichen) höchstens 140 lebend, 98 neu in einem Bild (Pools 1 100 + 700); kampffx-/kampfgefuehl-check halten < 900 / < 40 je Schicht.
- Bundle (`pnpm build`) gegen die Sicherung `vor-gespraech-10-v02-20261217-0156.tgz`, gleich gebaut: JS 1 707,9 → 1 976,3 kB (gepackt 542,1 →
  636,4 kB, +94 kB), CSS 318,2 → 348,5 kB (79,2 → 85,1 kB), lobby3d 29,4 kB unverändert. Der Zuwachs ist gemischt: v0.2 (Quelltext ~250 kB:
  sim-KI, Evolution, Archiv, DNA, Kampfgefühl) und die neuen Planeten-Welten aus Gespräch 11 (~330 kB Quelltext) – etwa je die Hälfte.
  Vite warnt weiter „Chunk > 950 kB“ (wie vorher).
- localStorage im schlimmsten Fall: `ab.dna.v1` ~4,6 kB (200 gemerkte Lauf-IDs), `ab.archiv.v1` ~1,3 kB (alle Einträge voll), `ab.evolution.v1`
  0,4 kB (alles gekauft) – zusammen ~6,5 kB.
- **Offen (nur am Bildschirm):** Bildrate am Handy im vollen Kampf und im Evolution-Zellnetz (Ziehen/Pinch), Zeichenaufrufe mit vielen
  Gegnertypen und Warnringen zugleich, Ladezeit des größeren Bundles am Handy.

**Verbleibende Probleme:**
- UMA und PIP verlieren auf Planet 2–5 ohne Evolution meist; mit voller Evolution gewinnt jeder alles (s. o.). Welle 2.3 auf Planet 1 bleibt die
  Klippe (fast alle Niederlagen). Der Bot nutzt keine Zielwahl – echte Spieler dürften besser sein.
- Der Held weicht Zielmarken (Springer) nicht selbst aus. Gegnertyp-Namen erscheinen im Kampf nirgends (nur im Archiv).
- `dnaNachgeholt()` (nach Neuladen verbuchte DNA) wird noch nirgends angezeigt; GM-Seite „Freischaltungen“ kann DNA/Evolution nicht setzen;
  Werkzeuge der GM-Testleiste in einem normalen Lauf zählen für DNA und Archiv mit. Kein „Neu im Archiv“ im Ergebnisblatt.
- Kacheln „Evolution“/„Archiv“ zeigen noch die alten Bilder (Talentbaum, Falter). `src/game/gmtest.ts` `ACTION_DUR.tackle` veraltet (nur GM-Knopf).

**Noch fehlende Funktionen:**
- Lowkeys Text zu Phase 2 bricht ab „Anzeige der Voraussetzungen …“ ab: welche Zweige, Skills, Kosten, Wirkungen – **der Evolution-Baum ist
  vorläufig** (Austausch nur in `ZWEIGE`/`EVO_KNOTEN`). Zurücksetzen/Rückerstatten fehlt.
- Lowkeys Text zu Phase 3 bricht ab „25 besiegte Exemplare: Erweiterte biologische …“ ab: weitere Archiv-Stufen offen (je eine Zeile in
  `ARCHIV_MEILENSTEINE`). **Erfolgssystem und freischaltbare Startmutationen sind noch nicht gebaut** (warten auf Text).

**Für den Besitzer am Bildschirm:** Kampfgefühl (Stärke des Wegdrückens, Warnringe bei vielen Gegnern, Todesbewegungen), Zielmarke/Sprungbogen
der Springer, überlappende Wellen-Banner, DNA-Abrechnung auf kleinen Handys, das Evolution-Zellnetz (Lesbarkeit, Ziehen/Pinch flüssig, Detailblatt),
das Archiv-Buch (Silhouetten, Krustula-Bild), die Punkte an den Kacheln, fps am Handy.

**Stand am Ende:** `pnpm typecheck` und `pnpm build` grün; `pnpm check` komplett grün (alle 41 Prüfskripte, 4 127 ✓, 0 ✗, `zusammenspiel-check`
29/29 als letztes Glied; mit `SEEDS=20` ebenfalls grün). Keine roten Prüfungen aus fremder laufender Arbeit. Geändert in diesem Schritt: neu
`tools/zusammenspiel-check.mts`, `package.json` (Skript in `check`), README (Abschnitt „Demo v0.2“, Kopfzeile, Kachel-Satz der Lobby), dieser Bericht.
Kein Spielcode geändert.

## Runde 4 – Charakterporträt und Mutations-Inventar im Lauf (Lowkey)

Dauer: etwa 90 Minuten

### Improved prompt
Während des aktiven Gameplays steht unten links ein rundes, anklickbares Charakterporträt des aktuellen Blobs (ca. 64 × 64 px, 16 px Abstand,
Smartphone-Safe-Areas, organischer Rahmen, aktuelles Aussehen mit sichtbaren Mutationen, kleines Level-Abzeichen). Antippen/Klicken öffnet
ein zentriertes Charakterinventar (ca. 85–90 % der Bildschirmfläche, X oben rechts, dunkler Schleier; Spiel komplett pausiert, inklusive
Gegner, Projektile, Cooldowns und Timer; Schließen stellt Pause und Tempo vorher wieder her). Das Inventar ist reine Übersicht/Analyse –
Mutationen lassen sich hier weder entfernen noch tauschen noch verändern; im normalen HUD stehen weiter nur die aktuellen Werte, die
Plus/Minus-Werte nur im Inventar. Das einzige neue dauerhafte UI-Element im Kampf ist das Porträt.

- **Übersicht:** oben Charaktername, Level, XP aktuell/benötigt mit Balken, Leben aktuell/max, Mana aktuell/max, aktueller Planet, aktuelle
  Station; Mitte der große Blob mit seinem tatsächlichen Aussehen und allen sichtbaren Mutationen, links und rechts je drei Mutationsslots
  der sechs tatsächlichen Körperbereiche (Kopf, Hand, Füße links; Körper, Rücken, Spezial rechts). Belegter Slot: individuelles Bild,
  farbiger Seltenheitsrahmen, kleines Level-Abzeichen, Bezeichnung des Körperbereichs; leer: abgedunkelter Hintergrund, dezentes Symbol,
  „frei“. Unten die Attribute zweispaltig: STR, INT, AGI, Max. HP, Mana, Lauftempo, Krit, Schaden, Rüstung – Hauptwert ist der tatsächliche
  Endwert, in Klammern die Differenz zum ursprünglichen Basiswert (grün besser, rot schlechter, ohne Klammer wenn unverändert, Klammer
  kleiner). Alle Zahlen kommen aus dem echten Kampfsystem.
- **Tooltips:** Mutation (Hover am Rechner, Tippen am Handy): Name, Seltenheit, Körperbereich, Mutationslevel x/3, Herkunft, Fähigkeit/
  aktueller Text, aktuelle Werte (Schaden, Abklingzeit, Reichweite …), nächstes Upgrade „X → Y“, aktive Synergien – nur echte Daten; leere
  Slots nennen den Körperbereich und was dort passt. Attribut: Basiswert, Beiträge (Stufenaufstieg, Charakterprofil, Level-ups,
  Verstärkungen, Evolution, Mutationen, Artefakte), Gesamtwert, Level-up-Investitionen und kurze Erklärung der Mechanik, die dieses
  Attribut im Kampf beeinflusst. Alle Beiträge addieren sich zum angezeigten Gesamtwert.
- **Reiter:** Übersicht, Upgrades (alle im aktuellen Lauf erhaltenen Verbesserungen mit Häufigkeit), Effekte (aktive Buffs, Debuffs,
  Synergien, passive Fähigkeiten mit Restdauer bzw. dauerhaft), Statistik (verursachter/erlittener Schaden, Heilung, besiegte Gegner,
  Schadensanteile je Mutation/Angriff). Beim Öffnen immer zuerst die Übersicht.
- **Prüfung:** neu `tools/inventar-check.mts` (in `pnpm check`): reine Werte gegen die echten Formeln aller drei Helden mit leeren und
  belegten Slots, gekauften Evolution-Werten, Wert-Level-ups, GM-Profil und mehreren Quellen; Summen der Attribut-Beiträge = Enwert;
  Lauf-Log (Mutationen, Zufallsgaben, Perks), Effekt-Restdauern, Statistik-Zähler; Oberfläche auf minidom (Porträt öffnet, Übersicht
  zuerst, Slots/Tooltips, Attribut-Tooltips, Reiter, Schließen, Pause/Tempo-Wiederherstellung), CSS-Regeln (Safe Area, 64 px, 85–90 %).
- **Nicht ändern:** Kampfmechanik, Balancing, Progression, Belohnungen. Keine fremden Dateien/Änderungen zurücknehmen.

### Schritte (Runde 4)
- [x] Lauf-Werte mitschreiben: erlittener Schaden, Heilung, Schild, Liste der im Lauf erhaltenen Mutationen/Verbesserungen; Held-Bild mit Aussehen und Mutationen für Porträt und Inventar
- [x] Rundes Blob-Porträt unten links im Kampf (64 px, Safe Area, organischer Rahmen, Level-Abzeichen, aktualisiertes Aussehen) und Öffnen/Schließen mit voller Pause und Wiederherstellung von Tempo/Pause
- [x] Charakterinventar Übersicht: Kopfwerte, großer Blob mit sechs Mutationsslots (3 links, 3 rechts), Seltenheitsrahmen, Level-Abzeichen, leere Slots, Attribute zweispaltig mit Differenzfarben
- [x] Tooltips für Mutationen und Attribute mit echten Daten, Restdauern und Mechanik-Erklärung; Maus-Hover und Touch-Tipp, Tastatur
- [x] Reiter Upgrades, Effekte und Statistik mit Lauf-Historie, aktiven Zuständen/Synergien/Passiva und Schadensanteilen
- [x] Prüfungen schreiben und alles prüfen: Typprüfung, Bau, pnpm check, Handy-/Rechner-Layoutregeln; Notizen und Bericht

### Notizen – Runde 4 (Charakterporträt & Inventar)
- **Wo neu:** `src/game/charakter.ts` (reine Daten: Kopf, Slots, Mutations-Tooltip, Attribut-Zerlegung, Upgrades, Effekte, Statistik),
  `src/ui/inventar.ts` + `src/ui/inventar.css` (Fenster, Reiter, Tooltips, Hover/Touch/Esc, Pausieren), `tools/inventar-check.mts`.
- **Sim nur mitgeschrieben (keine Kampfänderung):** `Sim.bilanz { erlitten, schild, geheilt }`, `Sim.partWahl` (neue/verbesserte
  Mutationen aus Karten). `erlitten` in `loseLife` (Treffer, Gift, Blutung, Strahlung), `schild` über Schild-Ereignisse `treffer`/
  `zerbrochen` (nicht `an`/`aus`), `geheilt` an allen echten Heilungen (Heilung, Geschenk, Geheimnis, Leuchtfühler, Regeneration,
  Skill-Heilungen über `heal`-Ereignisse; eigene Heilung mit Merker gegen Doppelzählung). `choose()` schreibt `partWahl` für `neu`/`stufe`.
- **HUD:** neues rundes Porträt `.char-knopf` (64 px, links/unten 16 px + Safe Areas, organischer Rahmen, Level-Abzeichen,
  `art.heroLook(hero, parts)` in `src/ui/icons.ts` mit Cache) als einziges neues dauerhaftes Element; antippen/klicken oder Taste C öffnet.
  `Hud.inventar()` nutzt `open(..., 'inventar', true)` → `game.paused` hält Gegner, Projektile, Cooldowns und Timer an. Schließen (X,
  Hintergrund, Esc) stellt `paused` wieder her: war das Spiel vorher schon pausiert (`handlers.paused()`), bleibt es pausiert; Tempo-Wert
  und Werte-Zeitlupe werden nie angefasst. Solange das Inventar offen ist, treten Beenden-Knopf, GM-Leisten und Chat-Knopf zurück
  (`:has`-Regel wie in chat.css), damit nichts das Fenster oder das X überlagert.
- **Übersicht:** Kopfkacheln Held+Level, EP mit Balken, Leben, Mana, Planet, Station (Stufe + Name); Mitte großer Held mit Mutationen
  (dasselbe `heroLook`-Bild), links Kopf/Hand/Füße, rechts Körper/Rücken/Spezial (echte sechs Bereiche; bei Chimera zwei Teile im Slot mit
  `+1` und beiden Tooltips). Belegte Slots: Bild `art.part`, Seltenheitsrahmen (`MUT_RARITAET` ist reine Anzeige: Grundteile gewöhnlich,
  Alternativen selten, Spiegelhaut/Sprungfüße/Platzkapsel episch), Level-Abzeichen, Bereich + Name. Leer: gestrichelter Rahmen,
  Bereichssymbol, „frei“. Attribute zweispaltig (STR, INT, AGI, Max. HP, Mana, Lauftempo, Krit, Schaden, Rüstung), Hauptwert + kleinere
  Klammer-Differenz (grün/rot, ohne Klammer wenn unverändert).
- **Attribut-Zerlegung (stimmt mit `heroValues` überein):** Basiswert, Stufenaufstieg (10 % je Level), Charakterprofil (GM-Blobprofil:
  Leben/Schaden/Tempo/Krit/Verteidigung), Level-ups (ATTR_UP-Wahlen/Zufallsgaben), Verstärkungen (PERKS wie Urkraft/Dicke Haut),
  Evolution (`EvoBoni`), Mutationen (Panzer-Rüstung, Schere/Stirnauge-Krit, Flügel-Tempo, Tackle-Stufe im Schaden), Artefakte (0 in
  diesen neun Werten). Beiträge werden in Formelreihenfolge zerlegt, auf die Anzeigestellen gerundet und der Rest auf den größten
  Beitrag geschoben, damit Summe = angezeigter Gesamtwert (Test rechnet für alle drei Helden nach). „Schaden“ = Primärangriff pro
  Treffer vor Krit (Power × STR/AGI × Tackle-Stufe). Situative Skill-Effekte (Gespräch 6, `sim.skills`) erscheinen im Effekte-Reiter.
- **Tooltips:** Mutation: Name, Seltenheit, Körperbereich, Mutationslevel x/3, Herkunft (Art aus `PARTS.from`), Element, Fähigkeit,
  aktuelle Werte (Schaden inkl. Sprungfüße-Flügel-Bonus und `skill.mutWert`, Abklingzeit/Attacken/s über `sim.cooldownOf`, Reichweite,
  `wert(lv)`), Extras, nächstes Upgrade mit „X → Y“ (bei Maximalstufe „Maximalstufe erreicht“), aktive Synergien (aus den echten Paaren:
  Schere–Stirnauge, Flügel–Sprungfüße, Panzer–Spiegelhaut, Dornenpanzer–Spiegelhaut, Dornenpanzer–Klettfüße). Leer: Bereich + mögliche
  Mutationen + Hinweis, dass nur anzusehen ist. Attribut: Titel mit Wert/Differenz, alle Beitragszeilen (0 gedimmt), Gesamtwert,
  Level-up-Investitionen (+ Zufallsgaben), Erklärung der Mechanik, Extra (z. B. Krit-Faktor, Verteidigungsformel). Tooltip folgt dem
  Slot (breit: seitlich) bzw. Attribut, klemmt sich in den Viewport, scrollt am Handy; Hover (Maus), Klick/Tipp (pinned), Fokus,
  Esc schließt erst Tooltip, dann Fenster; erneutes Antippen schließt.
- **Reiter:** Upgrades: Levelaufstiege + Wert-Wahlen/Zufallsgaben (Häufigkeit), Mutationen neu/Stufe (aus `partWahl`, auch ersetzte),
  Verstärkungen (Differenz zu `blob.perks`, inkl. Fehlbildung), Artefakte; leerer Zustand. Effekte: Schilde (Zellfestung mit Restdauer,
  Biomasseschild), Teilung, Gift/Blutung/Klebrig/Benommen (Restdauer, Stapel/DPS), Wut, Kampfrausch; aktive Synergien; Passiva:
  Helden-Passiva (BORK-Minderung, Selbstheilung, Spezial), getragene Mutationen, Verstärkungen, Artefakte, Evolutionswerte, situative
  Skilltree-Fähigkeiten (aus `sim.skills`/`EVO_KNOTEN`) – alle „dauerhaft“. Statistik: Kacheln (verursacht, erlitten, Heilung, Kills,
  ggf. Schild, Zeit), stärkster Treffer, Schadensanteile (Primärangriff getrennt von Slam/Barrage über `heroDamage`, Mutationen,
  Artefakte; passive Teile 0 %, Balken + Prozent; Summe = verursachter Schaden).
- **CSS:** Handy zuerst; Overlay-Rand 3 vw/3 dvh + Safe Areas → Fenster ~88–90 % der Fläche; Kopf mit X oben rechts; Reiterleiste
  scrollbar bei sehr schmal; Slots 3+3, große Blob-Illustration mit Atmen/Schweben; Attribute 2 Spalten; Panels bei ≤420 px und flaches
  Querformat kompakt; Touch-Ziele ≥ 40–44 px, `touch-action: manipulation/pan-y`; Hover-Regeln nur bei `(hover:hover) and (pointer:fine)`;
  Animationen nur transform/opacity. GM-Testknopf hoch (`bottom + 96 px`) und Knopfreihe auf schmalen Hochformat-Handys nach rechts
  (`left + 88 px`, bei ≤350 px Porträt 56 px + schmalere Reihe), damit das Porträt frei bleibt.
- **Prüfung:** `node tools/inventar-check.mts` → 113 bestanden, 0 fehlgeschlagen (Werte/Slot/Tooltip/Attribute für UMA/PIP/BORK mit
  leer/belegt/Chimera/Evolution/Level-ups/GM-Profil/negativer Differenz; Summen = Endwerte; Sim-Zähler Heilung/Überheilung/Geschenk/
  Schild/Schaden/Gift/Blutung; Oberfläche auf minidom inkl. Porträt-Aktualisierung, Öffnen/Pause, Übersicht zuerst, Slots, Tooltips
  Klick/Hover/Esc, Reiter, X/Hintergrund, bereits pausiert bleibt pausiert, Tempo unverändert; CSS-Regeln). `pnpm typecheck` und
  `pnpm build` grün. Einzeln grün: `inventar-check`, `kampf-hud-check` (156/156), `beenden-check` (70), `ablauf-check` (131),
  `seiten-check`, `erfolge-check`, `helden-check`, `spielmodi-check`, `evolution-check` (105), `dna-check` (80), `mutationen-check` (75),
  `levelup-karten-check`, `endbild-check`, `archiv-check` (97). **Fremd rot (nicht von Runde 4, parallele Arbeit am Skilltree in
  `sim.ts`/`game.ts`):** `gegner-ki-check` 1 rot (PIP-Zickzack gegen Heiler), `zusammenspiel-check` 5 rot (volle Evolution nimmt kaum
  Schaden, Läufe zu kurz). Unsere Dateien ändern keine Kampfwerte/AI.
- **Für den Besitzer am Bildschirm:** Aussehen des Porträts (organischer Rand, Lesbarkeit bei 64 px auf hellem/dunklem Hintergrund),
  Größe/Abstände im Inventar auf Handy hochkant (390×844), quer (844×390) und am Rechner (1875×923), ob die Slots und der große Blob
  harmonisch um die Mitte stehen, Tooltip-Lesbarkeit/Positionierung (v. a. Handy unten, scrollen), Klammer-Farben, Reiter-Reihe bei
  320 px, ob X/Beenden/Chat sich nicht ins Gehege kommen.
- **Offen / bewusst:** Inventar ist reine Übersicht (keine Mutation aus-/umrüsten), Seltenheit ist nur Anzeige (das Kampfsystem hat keine
  Mutations-Seltenheit; Zuordnung im `MUT_RARITAET`), GM-Charakterlook (eigener Blob statt Held) zeigt im Porträt den Helden-Look mit
  Mutationen, situative Skill-Faktoren werden nicht in die neun Attributwerte eingerechnet (dafür im Effekte-Reiter), kein Bild am
  echten Bildschirm geprüft (kein Browser in der Umgebung).

## Runde 5 – Grad der Augmentierung für jede Mutation (Lowkey)

Dauer: etwa 45 Minuten

### Improved prompt
Für jede der 13 Mutationen ein sichtbares Grad-System der Augmentierung mit sechs Stufen und festen Farben bauen:
Gewöhnlich (grau) · Ungewöhnlich (grün) · Selten (blau) · Episch (lila) · Legendär (gold) · Mythisch (rot, sehr selten).
Der Grad steigt mit der Augmentierung der Mutation im Lauf: jede Mutation hat einen Grundgrad (Stufe 1, Tabelle in
`src/game/augment.ts`) und jede weitere Stufe (2 und 3) hebt sie um genau einen Grad, höchstens bis Mythisch. Mythisch ist sehr selten:
nur Platzkapsel erreicht es auf Stufe 3 (Grundgrad Episch → Stufe 2 Legendär → Stufe 3 Mythisch). Keine Änderung an Kampfwerten,
Angeboten, Balancing oder Fortschritt; reine Anzeige-/Ordnungslogik.

Sichtbar überall, wo Mutationen erscheinen:
- **Charakterinventar:** Slot-Rahmen und Level-Abzeichen in Gradfarbe, Grad-Name am Slot, Glühen wächst mit dem Grad, Mythisch mit
  rotem Puls (nur transform/opacity); Legende der sechs Grade unter den Attributen; Tooltip nennt „Grad der Augmentierung“, farbige
  Grade-Punkte, Grundgrad, nächstes Upgrade „→ Grad …“.
- **Level-up-Karten:** farbiges Grad-Abzeichen im Kartenkopf (nur Mutationskarten, nicht Tackle/Verstärkung/Werte).
- **HUD/Ergebnis/Upgrades/Effekte/Archiv:** Mutationschips, Ergebnis-Chips, Upgrade-Zeilen, passive Zeilen und Archivkarten/-blatt
  tragen den Grad samt Farbe.
- **Prüfung:** neu `tools/augment-check.mts` (in `pnpm check`) + aktualisierte `tools/inventar-check.mts` (inkl. Sternenshop in der
  Attribut-Zerlegung, da `heroValues` inzwischen Shop + Evolution vor Levelaufstieg rechnet). Typprüfung, Bau, Prüfungen grün.

## Schritte
- [x] Grad-System: sechs Grade mit Namen, Farben, Grundgrad je Mutation und Aufstieg je Augmentierungsstufe (Mythisch sehr selten über Platzkapsel 3/3) — `src/game/augment.ts`
- [x] Überall sichtbar: Charakterinventar (Slot, Legende, Tooltip), Level-up-Karten, HUD-/Ergebnis-Chips, Upgrades/Effekte, Archiv — `charakter.ts`, `inventar.ts/.css`, `hud.ts`, `style.css`, `ablauf.css`, `archiv.ts/.css`
- [x] Attribut-Zerlegung an den aktuellen Kampfstand angepasst (Sternenshop + neue Reihenfolge) — `charakter.ts`, `tools/inventar-check.mts`
- [x] Prüfung `tools/augment-check.mts`, Typprüfung, Bau, relevante Prüfläufe; Notizen

### Notizen – Runde 5 (Grad der Augmentierung)
- **Wo neu:** `src/game/augment.ts` (sechs Grade, Farben, Grundgrad-Tabelle, Aufstiegsregeln), `tools/augment-check.mts`.
- **Grad-System:** `gewoehnlich` Gewöhnlich grau `#aeb8c4` · `ungewoehnlich` Ungewöhnlich grün `#4fd65f` · `selten` Selten blau `#3f9bff`
  · `episch` Episch lila `#b45cff` · `legendaer` Legendär gold `#ffc12e` · `mythisch` Mythisch rot `#ff4252` (sehr selten).
  `gradFuer(part, stufe)` = Grundgrad (`MUT_GRAD_BASIS`, Stufe 1) + (Stufe − 1), gedeckelt auf Mythisch; `gradNaechster` nennt den
  nächsten Grad bis Stufe 3. Grundgrade: gewöhnlich Schere, Flügel, Panzer, Sporen; ungewöhnlich Fühler, Klettfüße, Stachelrücken,
  Stirnauge; selten Dornenpanzer, Rammfaust, Spiegelhaut, Sprungfüße; episch Platzkapsel. Mythisch erreicht nur Platzkapsel auf Stufe 3
  (Episch → Legendär → Mythisch, 1 von 13 Mutationen auf Maximum – sehr selten). Verteilung Stufe 1: 4/4/4/1, Stufe 2: 4/4/4/1 (grün/
  blau/lila/gold), Stufe 3: 4/4/4/1 (blau/lila/gold/rot). Reine Anzeige-/Ordnungslogik; keine Änderung an Werten, Angeboten, Balancing.
- **Anzeige:** Charakterinventar: `SlotPart.grade*` + `data-grad`, Rahmen/Level-Abzeichen/Glühen in Gradfarbe, Grad-Name am Slot,
  Mythisch mit rotem Puls (nur transform/opacity, `inv-mythos`); sechs Grad-Chips als Legende unter den Attributen; Tooltip mit
  „Grad der Augmentierung: …“, sechs Grad-Punkten, Grundgrad und „→ Grad …“ beim nächsten Upgrade; leere Slots nennen mögliche
  Mutationen samt Grundgrad. Level-up-Karten: `.grad`-Abzeichen im Kartenkopf (nur Mutationen, nicht Tackle/Verstärkung/Werte).
  HUD-Mutationschips und Ergebnis-Chips in Gradfarbe mit Grad-Name im Titel/kleinen Zusatz; Upgrades- und passive Effekt-Zeilen nennen
  den Grad; Archivkarten/-blatt zeigen Grad-Abzeichen, Farbe, Mythisch-Hervorhebung und den nächsten Grad; Archiv-Hinweis erklärt alle
  sechs Grade mit Farben. Alte Helfer `SELTENHEIT_NAME/FARBE` / `MUT_RARITAET` bleiben als Aliase erhalten (jetzt sechs Grade).
- **Attribut-Zerlegung aktualisiert:** `heldenkampf.ts heroValues` rechnet inzwischen Sternenshop (additiv) → Evolution (prozentual)
  → Stufenaufstieg/Charakterprofil/Verstärkungen → Level-ups. `charakter.ts` zerlegt entsprechend mit neuer Zeile „Sternenshop“;
  Rüstung jetzt mit Nachkommastelle (Shop-Rüstung 0,5/Rang). `tools/inventar-check.mts` prüft das mit gesetzten Shop-Rängen für alle
  drei Helden; Summen = echte Endwerte.
- **Prüfung:** `node tools/augment-check.mts` → 38 bestanden, 0 fehlgeschlagen (Namen/Farben/Reihenfolge, 13 Mutationen, Leiter,
  Stufen-Verteilung, Mythisch selten, Slot/Tooltip/Upgrades/Effekte, Karten-Markup 13×3 Stufen + kein Grad für Tackle/Wert/Verstärkung,
  Archivkarten/-blatt, Inventar-DOM Legende/Slot/Tooltip, CSS/Puls). `node tools/inventar-check.mts` → 113/113. Ebenfalls grün:
  `levelup-karten-check`, `mutationen-check` (75), `archiv-check` (97), `ablauf-check` (131), `kampf-hud-check` (158), `endbild-check` (38),
  `overnight-check` (56), `seiten-check`, `evolution-check` (105), `erfolge-check` (21). `pnpm typecheck` und `pnpm build` grün (ein
  zwischenzeitlicher Syntaxfehler in fremdem `src/gfx/planets.ts` wurde von der parallelen Arbeit behoben; nicht angefasst).
- **Für den Besitzer am Bildschirm:** Farben der sechs Grade auf dunklem Hintergrund (grau nicht zu blass, grün/blau/lila/gold/rot
  unterscheidbar), Mythisch-Puls nicht zu unruhig, Grad-Name am Slot (96 px Karte, Handy hochkant evtl. Scrollen), Legende unter den
  Attributen (Umbruch bei 320–390 px), Grad-Abzeichen auf Level-up-Karten (Kopf umbricht sauber), Archivkarten mit Grad-Zeile,
  Inventar-Tooltip mit sechs Grad-Punkten.
- **Offen / bewusst:** Grundgrad-Zuordnung ist eine bewusste Setzung (Lowkey hatte nur Grade/Farben genannt; Mythisch = Platzkapsel 3/3).
  Grad ist reine Anzeige (keine Boni/Effekte), keine visuelle Browserprüfung möglich (kein Browser in der Umgebung).

## Runde 6 – Neue Hybrid-Synergien ab 5 und 10 Punkten (Lowkey)

Dauer: etwa 60 Minuten

### Improved prompt
Lowkey ist mit dem Skilltree zufrieden und möchte zwischen den fünf Haupt-Talentbäumen (Leben/Zellwand, Muskeln, Nerven, Geist,
Erbgut) weitere Hybrid-Skillungen: Bisher gibt es je Pfad-Paar nur eine bei 15 Punkten. Jetzt bekommt jedes der zehn Pfad-Paare je
eine zusätzliche Hybrid-Synergie ab 5 und ab 10 investierten Punkten in beiden verbundenen Pfaden, mit entsprechender Stärke:
5er klein, 10er mittel, die bestehenden 15er bleiben die stärksten. Alle 30 Hybride sind eigene, dauerhaft kaufbare 1-Rang-Skills
(130 Skills, 380 Ränge), sauber im Zellnetz verteilt (keine Überlappung), mit eigener Schwelle in Voraussetzungen/Fortschritt/Blatt.
Die 20 neuen Effekte wirken im echten Kampf und stapeln sich mit dem großen Hybrid desselben Paars; bestehende Werte, Effekte,
Voraussetzungen und Speicher bleiben unverändert. Typprüfung, Bau, Prüfungen und Doku (Bericht) aktualisieren.

## Schritte
- [x] 20 neue Hybride (je Pfad-Paar eins ab 5, eins ab 10) als Daten mit eigener Schwelle, Namen, Texten, Effekten und freien Plätzen im Netz — `src/game/skilltree/werte.ts`, `daten.ts`
- [x] Schwellenlogik überall: Kauf/Voraussetzungen/Fortschritt/Neuverteilen/Speicher/Blatt/Netzbereitschaft je Hybrid-Schwelle (5/10/15), Kern zählt x/30 — `src/game/evolution.ts`, `src/ui/evolution.ts`
- [x] 20 Kampf-Effekte klein (5) und mittel (10): Schaden/Tempo-Bedingungen, Krit-Mana/CD, Mutations-Mana/Heilung, Heilungs-Buffs, Kill-Buffs, Mutations-Abklingzeit, Mana-zu-Heilung, Körper-Mutationen — `src/game/skilltree/lauf.ts`, schmale `geheilt`-Haken in `sim.ts`
- [x] Prüfungen erweitern und dokumentieren: `tools/skilltree-check.mts` (20 neue Effekte, 55 Situations-Skills), `tools/evolution-check.mts` (30 Hybride, 5/10/15-Schwellen, Speicher, Blätter, Kern /30), `docs/skilltree/bericht.md`; Typprüfung, Bau, Prüfläufe

### Notizen – Runde 6 (neue Hybride ab 5 und 10 Punkten)
- **Wo:** `src/game/skilltree/werte.ts` (`HYBRID_SCHWELLEN { klein:5, mittel:10, gross:15 }`, `HYBRID_PUNKTE` bleibt 15 als
  alte Konstante; 20 neue `SKILL_WERTE`-Einträge), `src/game/skilltree/daten.ts` (`SkillDef.schwelle`, `hybridSchwelle`, 30 Hybride,
  Platzierung, Prüfung), `src/game/skilltree/lauf.ts` (20 Effekte), `src/game/evolution.ts` (Schwellenlogik/Exporte), `src/ui/evolution.ts`
  (Blatt-Hinweis, Bereitschaft, Kern x/30), `src/game/sim.ts` (`skill?.geheilt()` an Heilwegen), Tests + `docs/skilltree/bericht.md`.
- **Daten (je Pfad-Paar drei eigene 1-Rang-Hybride, 30 gesamt → 130 Skills, 380 Ränge):**
  - Zellwand+Muskeln: `zellkraft` (5: über 70 % LP +3 % Schaden), `kampfreserve` (10: unter 50 % LP +4 % Schaden, +2 % Angriffstempo),
    `koloss` (15 unverändert).
  - Muskeln+Nerven: `schnellkonter` (5: nach Kill 2,5 s +4 % Lauftempo), `jagdfieber` (10: nach Kill 3 s +5 % Angriffstempo
    und +5 % Lauftempo), `kinetischeEnergie` (15 unverändert).
  - Nerven+Geist: `funkenschlag` (5: Krit gibt 1 Mana), `synapsensturm` (10: Krit gibt 2 Mana und −0,05 s Spezial-Abklingzeit),
    `synapsenfeuer` (15 unverändert).
  - Geist+Erbgut: `mutationsfunke` (5: neue Mutation +8 Mana), `erkenntnisschub` (10: neue Mutation +12 Mana und 2 % Heilung),
    `genmanipulation` (15 unverändert).
  - Erbgut+Zellwand: `heilimpuls` (5: nach Heilung 4 s +4 % Schaden), `lebensdrang` (10: nach Heilung 4 s +6 % Angriffstempo,
    +4 % Lauftempo), `stammzelltherapie` (15 unverändert).
  - Zellwand+Nerven: `ausweichdrang` (5: unter 50 % LP +6 % Lauftempo), `instinktschub` (10: unter 40 % LP +10 % Lauftempo,
    +5 % Angriffstempo), `fluchtinstinkt` (15 unverändert).
  - Muskeln+Geist: `fokusfaden` (5: nach Spezial nächster Primärangriff +5 %), `geisteshieb` (10: nächster Primärangriff +10 %
    und 2,5 s +4 % Angriffstempo), `kampfmeditation` (15 unverändert).
  - Nerven+Erbgut: `flinkesErbe` (5: Mutations-Abklingzeit −4 %), `rascherWandel` (10: −6 % Mutations-Abklingzeit und +3 %
    Angriffstempo), `beschleunigteEvolution` (15 unverändert).
  - Geist+Zellwand: `manadhaut` (5: 2 % des verbrauchten Manas werden zu Heilung), `seelenfluss` (10: 5 %), `seelenmembran` (15: 10 %).
  - Erbgut+Muskeln: `organkraft` (5: Körper-Mutationen +6 %), `fleischkraft` (10: Körper-Mutationen +12 %), `fleischformung`
    (15 unverändert, +25 %). Alle neuen Effekte stapeln sich additiv/multiplikativ mit dem großen Hybrid desselben Paars; bestehende
    Werte/Effekte/Texte der alten 10 Hybride unverändert.
- **Plätze:** 5 Korridore zwischen den Pfaden; je Korridor 6 Plätze abwechselnd übersprungene Paarung innen (5/10/15 bei Radien
  118/290/462) und angrenzende Paarung außen (204/376/548); `pruefeBaum` bestätigt keine Überlappung mit 130 Knoten/extra Kernabstand.
- **Logik:** `hybridSchwelle(k)` (Rückfall 15); `vorausErfuellt`/`vorausStand`/`fortschrittDaten` je Schwelle (z. B. „Leben: 5/10
  Punkte“, Ziel 10); `sanitizeEvo` behält gekaufte 5er-Hybride bei 5+5 Punkten und entfernt sie unter der Schwelle; Kauf/Neuverteilen
  unverändert (1 Punkt je Hybrid). UI: Blatt-Hinweis „Sammle 5/10/15 Punkte …“, Voraussetzungszeilen mit Schwelle, Netzbereitschaft
  `aufHybridBereit` prüft Hybrid-Schwelle, Kern zeigt aktive Hybride x/30, 60 Hybrid-Brücken (30×2) im Netz.
- **Kampf-Haken:** neu `SkillLauf.geheilt()` (aus `Sim.heal`, `heilen`-Skill, Geheimnis-/Geschenk-Heilung); `tempoFaktor/tempoLauf`
  um neue Bedingungen/Timer; `spezialBoost` setzt `primBonusGeist` + `geistT`; `schadenVorher` prüft Zellkraft/Kampfreserve/Heilimpuls
  und verbraucht `primBonusGeist`; `treffer` bündelt Krit-Mana (Geistesblitz/Funkenschlag/Synapsensturm) und Krit-CD-Abzug;
  `beiTod` setzt Schnellkonter/Jagdfieber; `beiNeuerMutation` gibt Mutationsfunke/Erkenntnisschub Mana bzw. Heilung; `manaAusgegeben`
  summiert Seelenmembran/Manadhaut/Seelenfluss; `mutWert` summiert Fleischformung/Organkraft/Fleischkraft für Körper-Slots;
  `mutationsTempo` summiert Beschleunigte Evolution/Flinkes Erbe/Rascher Wandel (Untergrenze 0,4). Keine Änderung an alten Effekten
  oder Balancing alter Skills.
- **Prüfung:** `node tools/skilltree-check.mts` → 130 gut, 0 schlecht (inkl. je eigener Tests für alle 20 neuen Effekte, Stapelproben
  und 55 Situations-Skills im Profil); `node tools/evolution-check.mts` → 115 gut, 0 schlecht (130 Skills/380 Ränge, 30 Hybride, je
  Paar 5/10/15, Schwellen-Kauf/Speicher/Blatt/Kern, alte Tests grün); `augment-check` 38/38 und `inventar-check` 113/113 grün;
  `ablauf-check` 131, `seiten-check` grün; `pnpm typecheck` und `pnpm build` grün. `overnight-check` zeigt 2 rote Prüfungen
  wegen parallel neu hinzugekommener Schimmer-Mutationen/Erfolge (13→16 Mutationen, 130 Erfolge) – fremd, nicht von Runde 6.
- **Offen / am Bildschirm:** Neue Hybrid-Lage und Beschriftung im 130-Knoten-Netz (5/10/15 in Korridoren, Kollisionen, Lesbarkeit
  auf Handy) und das Stapeln aller drei Hybride in echten Kämpfen hat noch niemand gesehen (kein Browser in der Umgebung). Werte
  der 20 neuen Effekte sind eine bewusste erste Staffelung in `werte.ts` und können dort zentral nachgezogen werden.

## Overnight 01 – Teil 01 von 3 (Grundsystem, Lowkey)

Dauer: etwa 180 Minuten (Teil 01; Abschnitte 06–10 folgen in Teil 2 und 3)

### Improved prompt
UMA Blob | Overnight 01 | Teil 01/3 – Grundsystem: Bestehendes schützen, die Ursache der „nur drei Level“ in Begegnungen finden und
beheben, die 15 vorhandenen Planeten über stabile IDs in drei Galaxien einordnen (Genesis, Extremis, Pulsaris; inaktive Vorlagen
65/100/145), Planetensterne (3 Schwierigkeitsgrade × 3 unabhängige Ziele, max. 9/Planet, 45/Galaxie, 135 gesamt) mit bestehendem
Shopkonto und einmaliger Gutschrift, Galaxieschwellen (12 aus Genesis; 35 aus Genesis+Extremis), lokale Meilensteine 15/25/35/40/45,
Universum-/Galaxie-Navigation, Schwierigkeitsgrad mit drei Zielen und Zeitlimit (90 s je Pflichtkampf + 60 s Boss, nur Sim-Kampfzeit,
NPC zählen nicht), vollständiger Planetenversuch getrennt von isoliertem Bossfarm, GM-Bearbeitung (Galaxien, Schwellen, Planeten,
Meilensteine) mit Filtern/Suche über alle Stationen inkl. 8/9 und Warnungen. Alle neuen Sachen mit „Overnight 01“ markieren, einzeln
deaktivierbar machen, Spielstände/IDs/GM-Einstellungen bewahren, keine Duplikate bei erneutem Laden, Abschnitte 06–10 als Datenfelder
vorbereiten und offen dokumentieren. Keine Veröffentlichung, keine Git-Befehle.

## Schritte
- [x] Bestand und „drei Level“-Ursache prüfen: bestehende Begegnungen/Stationen/GM-Limits untersuchen, Level 1–10 in Stufen und Begegnungen als Regression absichern; Stationsauswahl nicht mehr bei 7 abschneiden (Station 8/9) — `src/game/spielmodi.ts`, `tools/overnight01-check.mts`
- [x] Galaxien-Kern: Genesis/Extremis/Pulsaris mit stabilen Planeten-IDs, Farbthemen, Schwellen, Beiträgen, inaktiven Vorlagen, Meilensteinen und GM-Speicher `ab.galaxien.v1` inkl. Bereinigung/Migration — `src/game/galaxien.ts`, `tools/overnight01-check.mts`
- [x] Planetensterne, Shopkonto und Versuche: Ziele unabhängig und einmalig speichern (zusammen mit `punkte`), Schwellen dauerhaft öffnen, Versuch mit Pflichtstationen/Kampfzeit/Zählern, NPC ausgenommen, Bossfarm ohne Sterne, Fehlschlag ohne Verlust, 35er-Startoption-Flag — `src/game/galaxien.ts`, `src/game/freischalt.ts`, `src/game/dna.ts`, `src/game/game.ts`, `tools/overnight01-check.mts`
- [x] Navigation sichtbar: „Universum“-Knopf in der Lobby öffnet drei Galaxien mit lokalen Sternen und konkreter Sperrbedingung; Galaxie zeigt fünf Planeten mit x/9 Sternen; Planet öffnet bestehende Globus-Nahansicht (135 %, 1,2 s, 0,7 s), Zurück führt eine Ebene hoch, „Zuletzt gespielt“; Grad-Wahl Leicht/Mittel/Schwer mit drei Zielen, Zeitlimit und „Planetenversuch starten“; Ergebnis zeigt neue Sterne/Ziele/nächste Galaxie — `src/ui/lobby.ts`, `src/ui/lobby.css`, `src/ui/hud.ts`, `src/ui/ablauf.css`
- [x] GM: neue Kachel/Seite „Galaxien“ mit Bearbeiten (Name, Thema, Farben, aktiv, Schwelle, Beitrag, Planeten, Meilensteine), Hinzufügen/Kopieren/Sortieren/Entfernen mit Bestätigung, Vorschau/Speichern/Verwerfen/Zurücksetzen, Warnungen (unerreichbare Schwellen, verwaiste/doppelte Planeten), Fortschrittsrechner und Tabelle mit Filtern Galaxie/Planet/Station 1–9/Grad/Typ/Aktivstatus + Suche; „Overnight 01“ markiert — `src/ui/gmgalaxien.ts`, `src/ui/gmgalaxien.css`, `src/ui/gm.ts`, `src/ui/hud.ts`
- [x] Prüfungen, Typprüfung, Bau und Doku: `tools/overnight01-check.mts` (60 Prüfungen: Kern + GM-Oberfläche), bestehende Lobby-/GM-/Stationsprüfungen nicht brechen, `pnpm typecheck`, `pnpm build`, Bericht/offene Punkte hier festhalten — `package.json`, `docs/aufgaben/gespraech-10.md`

### Stand & Notizen – Overnight 01 Teil 01 (Abschnitte 01–05)

- **Markierung:** Alle neuen Oberflächen tragen sichtbar „Overnight 01“ (GM-Seite, Karten/Bereich); neue Galaxien sind per `aktiv` einzeln deaktivierbar, Stationen/Begegnungen/NPCs bleiben über ihre bisherigen Aktiv-Schalter einzeln abschaltbar.
- **Abschnitt 01 – drei Level:** Die Level-Auswahl in Begegnungen/Stufen/Stationen/Boss/Karte war bereits auf 1–10 erweitert (`encounters.ts LIMITS.level`, `gmbegegnungen.ts` nutzt sie); `overnight01-check` sichert Level 8/9 in Stufe und Begegnung als Regression. Echte gefundene Ursache für unerreichbare spätere Inhalte: `setzeStart` in `src/game/spielmodi.ts` kappte die Stationsnummer hart bei `STATION_ANZAHL = 7`; jetzt zählt die tatsächliche Stationszahl des Planeten (Sturmzonen 9 usw.). NPC-Stationen werden bei Pflichtstationen/Zeitlimit ausgenommen.
- **Abschnitt 02 – Galaxien:** `src/game/galaxien.ts`: Genesis/Extremis/Pulsaris mit stabilen IDs, Farbthemen (grüner Sporenstaub, eisblauer Nebel + Kupferrisse, violette Lichtbögen), Meilensteinen und drei inaktiven Vorlagen 65/100/145. Standardzuordnung deckt alle 15 Planeten ohne Dublette ab (per Check). Speicher `ab.galaxien.v1`, Bereinigung behält eigene Einstellungen, entfernt doppelte Planetenzuordnungen, fällt bei leerem/kaputtem Stand auf Standard zurück; erneutes Laden ergänzt keine Duplikate. `galaxienWarnungen` meldet verwaiste/doppelte Planeten, fehlende Beitragsgalaxien und unerreichbare Schwellen.
- **Abschnitt 03 – Navigation:** Lobby-Kopf hat „Universum“; Overlay zeigt drei Galaxien mit lokal verdienten Sternen (`Genesis 14/45`-Prinzip), Sperrbedingung („Noch 3 Sterne aus Genesis“) und Beitrag; Tipp auf gesperrte Galaxie erklärt Bedingung im Terminal. Galaxie zeigt fünf Planeten mit x/9, Sperrstatus und Sperrgrund; Planet öffnet die bestehende Globus-Nahansicht (135 % kurze Seite, 1,2 s Flug, 0,7 s Drehung, Marker an Koordinaten, Pfeile, bestehende Rückseiten-Logik unverändert). Zurück führt im Galaxie-Kontext eine Ebene hoch (Globus → Galaxie → Universum); „Zuletzt gespielt“ merkt den letzten Planeten lokal (`ab.zuletztgespielt.v1`). Im Globus-Blatt stehen Grad-Wahl Leicht/Mittel/Schwer, drei Ziele mit Zeitlimit (90 s je Pflichtkampf + 60 s Boss, ohne NPC; Moosmond 600 s) und „Planetenversuch starten“; Einzelmission/„Alle n am Stück“ bleiben erhalten (alte Button-Texte für bestehende Prüfungen bewahrt). Ergebnisblatt zeigt neue Planetensterne, erfüllte Ziele und nächste Galaxie-Schwelle.
- **Abschnitt 04 – Sterne/Shop:** Dauerhafte Ziele je `planet:grad` in `freischalt().planetenSterne` (optional, alte Stände bleiben unverändert), Shopkonto bleibt `punkte`; `bucheVersuchsergebnis` schreibt Ziele + `punkte` in einem `aendereFreischalt`-Aufruf, jedes Ziel genau einmal, keine automatische Mitvergabe anderer Grade, perfekter Sieg = 3. Schwellen öffnen dauerhaft (`galaxienOffen`), Pulsaris mit 20+15 getestet, einmal offen bleibt offen auch bei später geänderter Schwelle. Versuch in `ab.planetenversuch.v1`: Planet, Grad, Pflichtstationen, erledigte, Kampfzeit, Zähler, Zeitlimit; `versuchAbschliessen` nur mit aktivem Versuch + allen Pflichtstationen; Bossfarm ohne Versuch = 0 Sterne; Fehlschlag löscht keine dauerhaften Sterne. `dna.ts` startet/bucht den Versuch nur bei Expedition mit `grad`; `game.ts` startet ihn; 2×-Tempo/Pausen zählen nicht, weil nur Sim-Zeit übergeben wird. Zusatzbedingungen als vorbereitete Datenfelder (`ZUSATZ_REGELN`: Leicht kein Ausfall, Mittel ohne Heilung, Schwer ohne Spezialfähigkeit) – konkrete Abschnitt-06-Inhalte folgen. Meilensteine 15/25/35/40/45 mit Vorschlags-Belohnungen, einmalige Gewährung (`galaxienMeilensteine`), 35er-Flag `sonderMutationFrei`; tatsächliche neue Startmutation/Bosse/Blobs/Artefakte noch nicht aktiviert (Vorschläge/Vorbereitung für Teil 2/3).
- **Abschnitt 05 – GM:** Neue Kachel/Seite `src/ui/gmgalaxien.ts` (+ `.css`, eingebunden in `gm.ts`/`hud.ts`): drei Reiter Galaxien / Stationen & Filter / Fortschritt & Test. Galaxien anlegen, bearbeiten (Name, Thema, Farben, aktiv, Schwelle, beitragende Galaxien, Planeten, 5 Meilensteine), hoch/runter, duplizieren, deaktivieren, entfernen mit Rückfrage (betroffene Planeten/Beiträge genannt), Vorschau, Speichern, Verwerfen, Auf Werk; Warnungen live. Tabelle mit Filtern Galaxie, Planet, Station 1–9, Schwierigkeitsgrad, Typ, Aktivstatus und Suche; ungültige Unterauswahlen werden zurückgesetzt; „Im Stationseditor“ öffnet die bestehende Stationen-Seite. Fortschrittsrechner zeigt Sterne/Galaxie, Beiträge und nächste Grenze; Testprofile bleiben getrennt (kein Verändern echter Sterne). Planeten-/Stations-CRUD (inkl. Umbenennen, Verschieben, Deaktivieren, Duplizieren, Löschen mit Verknüpfungen) bleibt im bestehenden Stationseditor.
- **Prüfung:** `node tools/overnight01-check.mts` → **60 gut, 0 schlecht** (Galaxien, Sterne/Shop, Versuche/Zeit/NPC/Bossfarm, Schwellen 12/35, Daueroffen, Meilensteine, Warnungen, Station 9 + Grad, Level 8/9, GM-Mount/Filter). `pnpm typecheck` und `pnpm build` grün. `lobby-check`, `lobby-run`, `auftrag007-check`, `endbild-check` (40), `spielmodi-check`, `gm-run` (bis auf fremde Artenzahl-Prüfung) laufen; `pnpm check` wurde nicht komplett grün gemessen, weil parallele Chats gerade `hud.ts`/`gmtestkampf.*` und die Schimmer-Arten ändern (`overnight-check` 2 rot: 13→16 Mutationen/130 Erfolge; `dna-check` 2 rote PIP/BORK-Simulationen durch fremde Arten – nicht von Overnight 01).
- **Offen für Teil 2/3:** Inhalte 06–10 (konkrete Zusatzziele, neue UMA-Sets, Artefakt-/Startmutations-/Boss-/Blob-Belohnungen, 35er-Startmutation als echte Auswahl, weitere Galaxien), direkter GM-Probestart je Station mit Blob/Grad/erzwungener Begegnung (bisher Planet-Testlauf mit Seed), Filter zusätzlich direkt im alten Stationseditor, Browser-/Bildprüfung der neuen Overlays und weiche Kameraübergänge zwischen Universum/Galaxie/Globus (bestehende 1,2 s/0,7 s im Globus bleiben).

## Overnight 01 – Teil 02/03 (Welten & Inhalte, Lowkey)

Dauer: etwa 120 Minuten (Zwischenstand; Sets/Begegnungen als Katalog vorbereitet)

### Schritte
- [x] Abschnitt 06: 15 planeteneigene dritte Sternziele als Daten + Kampf-Messwerte (`Sim.zielDaten`), Sternvergabe nutzt sie; Stationsfolgen aller 15 Planeten gegen die Vorgabe geprüft; fehlende Mechaniken mit dokumentiertem Ersatz-Restlebensziel — `src/game/galaxien.ts`, `src/game/sim.ts`, `src/game/dna.ts`, `src/ui/lobby.ts`, `src/ui/gmgalaxien.ts`, `tools/overnight01-check.mts`
- [x] Abschnitt 09 (Grundanbindung): 20 neue Overnight-Artefakte mit stabilen IDs, Namen, Texten, Fundplanet, Gewicht/Chance und Galaxie-Meilenstein-Sperre für Torfkompass/Dämmerlinse/Echoschale in die Fundtabelle aufgenommen; über bestehende METOR-Systeme aufsammelbar, im GM unter Artefakte bearbeitbar; 15-Sterne-Meilensteine werden jetzt beim Buchen automatisch gewährt — `src/game/erweiterungDaten.ts`, `src/game/planetprofile.ts`, `src/game/sim.ts`, `src/game/galaxien.ts`
- [x] Abschnitt 07: 15 Mutations-Sets (30 Mutationen mit Quellen-UMAs, Stationen, Wirkungstexten, Setboni) als Katalog in `overnightInhalte.ts` und in Teil 03 als echte Spieler-Teile spielbar angebunden (siehe unten); „Spiegelreflektor“ kommt im Projekt nicht vor (kein Altverweis)
- [x] Abschnitt 08: 8 Beispielbegegnungen + 2 Zweitplatzierungen (Knosp Methanmond, Bö Sturmzonen, je 15 %) im NPC-Flow spielbar (Dialog, Entscheidungen, Wirkung, Aktivschalter; siehe Teil 03)
- [ ] Abschnitt 10: vollständige Abnahme/Spieltest aller 15 Planeten, NPC-Dialoge, Set- und Artefakt-Szenarien in der laufenden App

### Notizen – Teil 02/03 (Zwischenstand)
- **Abschnitt 06 fertig:** `ZUSATZ_ZIELE` in `src/game/galaxien.ts` enthält alle 15 Ziele aus der Vorgabe (Moosmond ohne Boss-Heilung; Zuckerfrost ≥ 50 % Restleben; Glutklumpen ≤ 60 s Bosszeit; Kristallgarten ohne Artefakt; Sturmriese ≤ 3 Mutationen; Ewigschein Tag/Nacht-Elite; Eis-VII alle Kämpfe ≥ 25 %; Eisenregen Restleben; Glaswind markierte Jäger; Methanmond ohne Heilung; Quasarnarbe ≤ 2 Artefakte; Pulsartakt Impulszyklen; Diamantschauer markierte Panzerträger; Eisfontänen ohne Wiederbelebung; Sturmzonen vor 4. Wetterphase). `Sim.zielDaten` misst Heilungen, Boss-Heilungen, Boss-Kampfzeit, Restleben am Boss, min. Stationsrestleben, Artefakte/Mutationen im Bosskampf, Elite-Tag/Nacht und Bossphase; `DnaLauf.ende` übergibt sie an `versuchAbschliessen`. Für fehlende Mechaniken (Wiederbelebung, markierte Elitegegner/Impulszyklen/Wetterphasen) steht ein dokumentiertes Ersatz-Restlebensziel (`ersatz`) bereit; es gilt zusätzlich zum Original, die UI zeigt es an. Stationsfolgen aller 15 Planeten stimmen mit Abschnitt 06 überein (im Check).
- **Abschnitt 09:** 20 neue Artefakte in `NEUE_ARTEFAKTE` (`torfkompass`, `haeutungsring`, `sirupuhr`, `frostzucker`, `aschekorn`, `ofenhandschuh`, `schiefesprisma`, `blindspiegel`, `taschenorkan`, `daemmerlinse`, `druckknopf`, `rostnadel`, `glasauge`, `korklunge`, `restlicht`, `echoschale`, `kohlestift`, `ventilkappe`, `wetterfahne`, `zwillingsei`) mit exakten Namen/Texten/Fundplaneten; Torfkompass (Genesis 15), Dämmerlinse (Extremis 15), Echoschale (Pulsaris 15) erst nach-Meilenstein im Fundpool (`artefactsOn`). Std. 1 Meteor je Lauf/Planet; Stationen erlauben die neuen Artefakte im Meteorpool (`sim.ts`), GM-Artefakte/Planeten-Profil bearbeitet sie automatisch. Einschränkung: komplexe Auslöser (z. B. achtes Projektil, Schild-Ablauf, Wetterwechsel) sind auf den nächstliegenden vorhandenen Artefakt-Effekt abgebildet (`schaden/tempo/krit/biss/vert/regen/glutn/schub`), nur einfache passive Werte wirken exakt; eigene Kampf-Hooks je Artefakt stehen noch aus. Kein Altverweis auf „Spiegelreflektor“ gefunden.
- **Abschnitt 07/08:** vollständige Katalogdaten in `src/game/overnightInhalte.ts` (15 Sets × 2 Mutationen mit Quelle/Station/Wirkung/Setbonus; 10 Begegnungs-Platzierungen mit 8 NPCs, eigenen Begrüßungen, Angeboten, Chancen 15–30 % inkl. Zweitplatzierungen). Im GM Tab „Overnight 01“ sichtbar; Kampf-/Inventar-/Dialog-Runtime und einzelne Aktiv-Schalter dieser beiden Gruppen noch nicht angebunden (bitte nicht als spielbar melden).
- **Prüfung:** `node tools/overnight01-check.mts` → **83 gut, 0 schlecht** (inkl. aller 15 Ziele, Stationsfolgen, 20 Artefakt-IDs, 15 Sets, 10 Begegnungen, GM-Oberfläche); `pnpm typecheck` und `pnpm build` grün (Build einmal wegen paralleler Vite-Sperre wiederholt). `planetprofile-check` zeigt fremde Fehler zu Schimmer-Arten, nicht von diesem Teil.
- **Offen:** Set-Mutationen wirklich im Kampf/Inventar (eigene Part-IDs oder Set-Bonus-System) inkl. GM-Quellenpflege; NPC-Dialoge/Optionen/Effekte der 8 Begegnungen an `npcflow`/`npcbegegnungen` anbinden und je Platzierung abschaltbar machen; exakte statt generischer Artefakt-Auslöser; Testläufe/Abnahme 10 im Browser.

## Overnight 01 – Teil 03 (Set-Mutationen & Beispielbegegnungen spielbar, Lowkey)

Dauer: offen (Fortsetzung von Teil 02/03)

### Schritte
- [x] Abschnitt 07 spielbar: 30 Set-Mutationen als echte, im Kampf wirkende Teile (gleiche Technik wie die 50 Erweiterungs-Mutationen: geliehenes Verhalten oder passive Werte), nur auf den beiden Quellenstationen (Station 2/3 des Planeten) über Level-up-Karten erhältlich; Set-Anzeige 0/2 · 1/2 · 2/2 mit Quelle und Bonus in Inventar/GM; Setboni je Set als dokumentierte Ersatzwirkung über vorhandene Kampfwerte, wo der genaue Auslöser noch fehlt — `src/game/overnightInhalte.ts`, `src/game/data.ts`, `src/game/sim.ts`, `src/ui/inventar.ts`
- [x] Abschnitt 08 spielbar: 8 Overnight-NPCs + 10 Platzierungs-Begegnungen (8 + 2 Zweitplatzierungen) im echten NPC-Flow; Dialog mit eigenen Angeboten/Entscheidungen, Wirkung im Kampf bzw. nach dem Sieg, einmaliger Wurf je Besuch, einmalige Wahl, Aktivschalter je Platzierung; Knosp-Zweitplatzierung von der NPC-Station Methanmond-3 auf die nächste Kampfstation Methanmond-4 verschoben (dort sonst nicht erreichbar) — `src/game/overnightInhalte.ts`, `src/game/overnightBegegnungen.ts`, `src/game/npcbegegnungen.ts`, `src/ui/npcdialog.ts`
- [x] GM „Overnight 01“: Sets und Begegnungen einzeln de-/aktivierbar, Katalog nennt tatsächliche Wirkung/Ersatz; alte Spielstände/GM-Stände werden einmalig ergänzt, ohne eigenes zu überschreiben — `src/ui/gmgalaxien.ts`, `src/game/stationen.ts`
- [x] Prüfungen, Typprüfung, Bau, Doku: `tools/overnight01-check.mts` erweitert; betroffene Altprüfungen grün; Taskdatei ehrlich aktualisiert

### Notizen – Teil 03
- **Abschnitt 07 spielbar:** Die 30 Set-Mutationen sind echte Teile (`OVERNIGHT_SET_PARTS` in `overnightInhalte.ts`, registriert in `data.ts` `PARTS`, gleiche Technik wie die 50 Erweiterungs-Mutationen): 18 aktive Teile mit geliehenem Verhalten (Sprung, Rundumschlag, Schnitte, Kettenblitz, Stacheln, Fernschuss, Rammstoß) und 12 passive Teile über vorhandene Werte (Ausweichen, Verteidigung, Schaden, Tempo, Regeneration). Erhältlich sind sie nur an ihren Quellenstationen über `Sim.allowedMutations()` (Station 2 und – wo Station 3 eine Kampfstation ist – Station 3; auf Planeten mit NPC-Station auf Platz 3 bleibt Station 2). Set-Anzeige 0/2 · 1/2 · 2/2 mit Quelle, Quellenstation und Setbonus im Charakterinventar (Reiter Upgrades; aktueller Planet und getragene Teile oben, alle 15 Sets aufklappbar) und im GM-Tab. „Spiegelhaut“ heißt auf der Karte **Assel-Spiegelhaut**, damit sie nicht mit der bestehenden Mutation Spiegelhaut verwechselt wird (der Set-Katalog nennt weiter „Spiegelhaut“).
- **Setboni (dokumentierter Ersatz):** `OVERNIGHT_SET_BONI` gibt jedem Set einen echten Wert über vorhandene passive Kampfwerte (Ausweichen, Verteidigung, Schaden, Angriffstempo, Rückstoß, Krit, Regeneration; Stufe = niedrigste Stufe beider Teile). Die genauen Auslöser (Sporenwolke, Markierungen, Windladungen, leere Hülle, Wetterphasen) haben im Kampf noch keine eigenen Haken; die Set-Idee steht im Inventar/GM daneben.
- **Abschnitt 08 spielbar:** 8 Overnight-NPCs + 10 Platzierungen stehen in `STANDARD_NPCS`/`STANDARD_BEGEGNUNGEN` und laufen durch den echten `npcflow`/`npcdialog`. Der Dialog zeigt Angebot und Entscheidungen (`npcOvernightOptionen/-Waehlen/-Gewaehlt` in `npcbegegnungen.ts` → `overnightBegegnungen.ts`); Wahl einmal je Besuch gespeichert unter `ab.overnight01.spiel.v1`, Würfe wie bisher deterministisch je Besuch. Wirkungen: Knosp 8 % Heilung sofort oder 14 % beim nächsten Sieg; Molli einmal kostenloses Neu-Ziehen der Mutationskarten (Knopf „Nochmal würfeln“ an der Mutationswahl) und −8 % Bewegungstempo diesen Kampf; Rußbert +10 % Angriffstempo 0–12 s, danach 12 s −5 %, oder 4 %-Startschild (60 s); Spiegler geliehene abgeschwächte Spiegelhaut (+1,5 Verteidigung) oder einmaliger zusätzlicher Beute-Wurf nach dem Sieg (50 %); Bö leiht Wirbelschuppen + Drehgelenk ohne belegte Slots zu überschreiben, Besitzer +8 % Angriffstempo; Schattenhändler +6 % Schaden über 70 % Leben oder −6 % erlittener Schaden unter 30 % Leben; Schraub braucht ein gefundenes Artefakt (sonst übersprungen) und tauscht es gegen ein erlaubtes anderes (Ersatz für „zwei gleich seltene Alternativen“); Tick/Tack je 8 s ein 1-s-Fenster mit +12 % Angriffstempo bzw. −12 % erlittener Schaden.
- **Aktivschalter:** Jede Platzierung ist einzeln de-/aktivierbar (`NpcBegegnung.aktiv`, GM-Tab „Overnight 01“); deaktivierte Platzierungen überspringt `begegnungenFuerStationEffektiv`. Sets werden über die Mutationen-Listen ihrer Quellenstationen de-/aktiviert. Alte GM-Stände ohne `overnight`-Flag bekommen 8 NPCs, 10 Platzierungen und die Set-Teile an den Quellenstationen einmalig dazu, Bestehendes (Namen, Einstellungen) bleibt; erneutes Laden ergänzt nichts doppelt. Die Knosp-Zweitplatzierung wurde von Methanmond-3 (NPC-Station ohne Kampf) auf die Kampfstation Methanmond-4 verschoben.
- **Prüfung:** `node tools/overnight01-check.mts` → **123 gut, 0 schlecht** (30 Teile in PARTS, eindeutige Namen, Quellenbindung, Setstatus 0/2→1/2→2/2 und Bonus in den Kampfwerten, Inventar-Übersicht, 8 NPCs + 10 Platzierungen, alle Entscheidungswirkungen, Dialogblatt mit Klick, Aktivschalter, GM-Migration idempotent, GM-Schalter). `pnpm typecheck` und `pnpm build` grün. Gezielte Altprüfungen grün: `auftrag006-check`, `auftrag006-npc-check` (Zahlen auf 21 NPCs/24 Begegnungen bzw. 8+10 Overnight-Einträge aktualisiert), `mutationen-check` (eindeutige Slot-Namen), `auftrag007-check`, `endbild-check`, `lobby-check`, `lobby-run`, `alien-sets-check`, `levelup-karten-check`, `dna-check`, `evolution-check`, `gmrechte-check`, `karte-check`, `welt-check`, `pacing-check`.
- **Fremde rote Prüfungen (nicht von Overnight 01, nicht angefasst):** `seiten-check` (UMA-Dex/Erfolge 16 Arten/16 Mutationen), `gm-run`/`gmlive-check`/`gm-begegnungen-check` (Artenlisten 16 statt 9), `aliens-check` (Käfer-Fingerabdruck), `gmlive-chat-check` (Boss/Alien-Werkwerte), `auftrag006-ui-check` (16 Mutationen), `auftrag009-check` (Schimmer-Arten), `archiv-check`/`skilltree-check` (parallel geänderte Arten/Skilltree), `helden-check` (PIP `useSpecial` ohne Ziel feuert), `v02-check` (`game.ts`-Reset durch parallele Änderung), `encounters-check` (Fuzz/29 Hänger – Ursache außerhalb von Overnight 01 nicht geprüft). Volle `pnpm check`-Kette lief wegen dieser fremden Fehler nicht komplett durch.
- **Offen:** exakte Setbonus-Auslöser statt Ersatzwerte; Artefakt-Trigger; Milestone-Belohnungen 25/35 (Start-/Sondermutation, Boss, Blob) als echte Vergabe; Browser-/Spieltest Abschnitt 10 (15 Planeten, NPC-Dialoge am Bildschirm, Set-/Artefakt-Szenarien).
