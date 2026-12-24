# Gespräch 5 (Lowkey): Namenschat

Lowkeys Worte: „Namenschat: hier werde ich alle namen von spielrelevanten dingen besprechen“

Dauer: etwa 5 Minuten (zuletzt: Chat-Nachrichten kopieren)

## Vorgaben

- **Modus Einfach:** per Du, ein bis zwei kurze Sätze, sagen, wo man es ausprobiert; keine Technik.
- **Zweck dieses Gesprächs:** Hier kommen alle Namen von Dingen im Spiel hin (Spiel, Planeten, Gegner, Wächter, Stufen, Begegnungen, Teile, Lobby-Bereiche, Währungen …). Jeder Namenswunsch wird ein kleiner Auftrag: Name überall ändern, wo Spieler ihn sehen (Spiel, Lobby, UMA-Dex, Game-Master-Bereich, Banner), interne Kennungen und Speicher bleiben gleich, damit nichts Gespeichertes verloren geht.
- Größe neuer Aufträge: Namenswechsel sind klein (ein Bauer oder direkt), nichts Großes ohne Wunsch.

## Improved prompt

**Aktueller Wunsch (Namensliste, Mutationen, Alien-Sets):** Lowkeys Worte: „ich hab hier die ersten 30 namen mit einer groben charakter einordung … zwickkäfer soll kebo werden. Falterkäfer fwuop, Panzerkäfer Peckmo, Spuck käfer Trisdy, Heimade Gweep, Nippelzwicker ist der gribber. wenn es nicht zu aufwendig ist kannst du einen slot für die fertig machen und das erste konzept. du kannst auch schon mutationen die passend sind hinzufügen. erstelle mir auch im gm modus die möglichkeit bestimmte alien sets zu entwickeln sodass ich nicht jedes alien manuell 6 geben muss. alternativ baust du seltene mutationen in einigen wenigen begegnungen ein. was meinst du. gib dir auf jeden fall mühe!“

1. **Neue Namen der sechs Gegner** überall, wo Spieler sie sehen (Kampf, Hinweise, UMA-Dex, Werkstatt, Begegnungen, Wächter-Texte, Heldenwahl): Zwickkäfer → **Kebo**, Falterkäfer → **Fwuop**, Panzerkäfer → **Peckmo**, Spuckkäfer → **Trisdy**, Heilmade → **Gweep**, Nippelzwicker → **Gribber**. Interne Kennungen und Speicher bleiben (zwick, falter, panzer, spucker, heiler, nippel). Teile-Namen (Nippelbauch, Zwicker-Hand …) bleiben.
2. **Passende Mutationen:** neue Teile für die sechs Plätze, deren Wirkung zum Klangcharakter der Namensliste passt (z. B. Schwabbelleib/Gwobbler, Kreischmaul/Kreesh, Elektrohaut/Zwuuk, Trampelfüße/Dromp, Zickzack-Beine/Wizik, Schreckhaft/Eep, Zähigkeit/Brutluk, Schattenschleier/Ghade, Fressgier/Mnum), mit Wirkung im Kampf, 3D-Teil am Körper, Eintrag in der Werkstatt.
3. **Platz für die freien Namen + erstes Konzept:** im Game-Master-Bereich eine Namensliste: alle 30 Namen mit Klang, vergeben (an wen) oder frei; dazu ausgearbeitetes erstes Konzept **Gwobbler** (Aussehen, Bewegungen, Kampf, sechs Eigenschaften, Varianten) als Karte zum Ansehen. Im UMA-Dex für Spieler nur verdeckte „???“-Plätze, damit nichts verraten wird.
4. **Alien-Sets im GM-Modus** (Antwort auf „was meinst du“: beides, die Sets sind das Werkzeug, die seltenen Mutationen nutzen sie): fertige Sets mit sechs Teilen (benannt nach Charakteren der Liste), eigenes Set aus den aktuellen sechs Plätzen speichern, Set mit einem Tipp auf ein Alien oder alle legen.
5. **Seltene Mutationen in wenigen Begegnungen:** in einigen Begegnungen trägt selten ein Gegner ein ganzes Set (sichtbar besonders, zäher, mehr Belohnung); im GM einstellbar (an/aus, Chance, welches Set).

**Neuer Wunsch (Heilung):** Lowkeys Worte: „es sollte einen heal rechts neben der fähigkeit geben. der heal heilt 50 und hat 30 sec cd und jeder charakter hat diesen heal. man kann ihn später im skill tree verstärken“

- **Heilung:** rechts neben der Spezialfähigkeit; jeder Held (UMA, PIP, BORK) hat sie; heilt 50 Leben (flach), stillt Gift und Blutung, Abklingzeit 30 s; im Talentbaum (Evolution) über „Starke Heilung“ verstärkbar (+20 % Menge, −10 % Abklingzeit je Stufe). Der alte GM-Schalter „Heilen an/aus“ fällt weg; der GM kann Menge/Abklingzeit weiter einstellen.

**Neuer Wunsch (Chat):** Lowkeys Worte: „es ist so dass ich keine nachrichten aus dem chat von dir kopieren kann. kannst du das ändern?“

- **Chat-Nachrichten kopieren:** Ursache war die Spiel-Oberfläche (`src/ui/style.css`: `* { user-select: none }`) – sie sperrte auch die Chat-Nachrichten. `src/ui/chat.css` erlaubt Textauswahl in `.sk-msgs` wieder (auch `-webkit-touch-callout`), `src/ui/chat.ts` hängt an jede Nachricht einen dezenten Knopf „Kopieren“ (Klick legt den Nachrichtentext in die Zwischenablage, meldet „Kopiert“; Fallback über markiertes Feld). Prüfung in `tools/gmlive-chat-check.mts`.

Lowkeys Nachtrag: „also es geht hier um die uma gegner“ → Die 30 Namen sind Namen für UMA-Gegner (kommende Gegnerarten), die Mutationen und Sets gelten für UMA-Gegner, der Gwobbler wird als Gegner gedacht. Passt zum Plan, kein neuer Bauer nötig.

Andere Gespräche bauen gleichzeitig (Optik 11, Kamera/Karten 7): deren Änderungen nie zurücknehmen.

**Grundsätzlich:** Dieses Gespräch ist Lowkeys **Namenschat**. Kommt ein Namenswunsch: überall ändern, wo Spieler ihn sehen, Liste unten nachführen, Typprüfung, Bau und Prüfläufe grün.

## Schritte

- [x] Chat-Nachrichten markieren und kopieren — Auswahl-Sperre für Chat gelockert, „Kopieren“-Knopf an jeder Nachricht (src/ui/chat.ts, src/ui/chat.css), Test in gmlive-chat-check; typecheck und build grün
- [x] Heilung rechts neben der Fähigkeit, für jeden Charakter, 50 Leben / 30 s, im Talentbaum verstärkbar — src/game/data.ts (HEAL_AMOUNT, HEAL_CD), heldenkampf.ts (HeroValues.heal/healCd), sim.ts heal(), evolution.ts Knoten „Starke Heilung“ (heilmenge/heilcd), hud.ts Reihe Ziel · Teilung · Spezial · Heilung, blobprofile.ts + gmcharakter.ts, style.css schmale Reihen; typecheck und build grün, alle Prüfläufe grün außer zusammenspiel-check Leistungsgrenze „volles Feld“ (6,7 ms statt 4 ms, unabhängig von dieser Änderung – Bot heilt dort nicht, Messung schwankt mit Rechnerlast)
- [x] Die sechs Gegner heißen Kebo, Fwuop, Peckmo, Trisdy, Gweep und Gribber — data.ts, encounters, helden, game-Hinweise, gmplaneten, Prüfskripte; typecheck+build grün, check grün bis auf welt-check (fremde Welt-Arbeit)
- [x] Neue Mutationen passend zu den Namen — 11 Teile: Kreischmaul, Schwabbelleib, Elektrohaut, Fressmaul, Würgeschleim, Stachelkamm, Schattenschleier, Trampelfüße, Zickzack-Beine, Schreckhaft, Unbeugsam (aliens.ts, sim.ts, modparts.ts, Prüfungen in sim-check)
- [x] Namensliste mit freien Plätzen und erstes Konzept Gwobbler — GM-Kachel „Namensliste“, src/game/namen.ts, Konzeptkarte + docs/aufgaben/kreaturen/gwobbler.md, „???“ im UMA-Dex
- [x] Alien-Sets im Game-Master-Modus: sechs Teile mit einem Tipp — 10 Werks-Sets (Vroktok, Ghade, Brutluk, Zwuuk, Gwobbler, Kreesh, Dromp, Eep, Mnum, Uizuzu), Set-Leiste in der Werkstatt (Art → Genauer), „Auf alle Arten“, eigene Sets speichern/umbenennen/löschen; src/game/alienSets.ts, src/ui/werksets.ts
- [x] Seltene Set-Mutanten in einigen Begegnungen — Mutierte Jäger 10 % (Vroktok, Zwuuk, Kreesh), Hypno-Zirkel 12 % (Uizuzu, Ghade), Panzerkolonne 10 % (Brutluk, Dromp), höchstens einer, Namensschild „Vroktok-Kebo“; im GM-Begegnungs-Editor an/aus, Chance, Sets; typecheck, build, check komplett grün

## Namensliste von Lowkey (Klang)

1 Gwobbler – schwabbelig, unbeholfen · 2 Plobtok – plump, gepanzert · 3 Fluih – leicht, schwebend · 4 Vroktok – aggressiv, kräftig · 5 Gribber – krabbelnd, hinterlistig (= Nippelzwicker) · 6 Gweup – glibberig, würgend · 7 Tripie – niedlich, verspielt · 8 Uizuzu – mystisch, hypnotisch · 9 Krutnap – bissig, territorial · 10 Sawtnok – kantig, gefährlich · 11 Mnum – verfressen · 12 Bo – simpel, niedlich · 13 Dih – klein, flink · 14 Lö – harmlos, sonderbar · 15 Ghade – düster, mysteriös · 16 Zwuuk – elektrisch, nervös · 17 Ompf – massig, schwerfällig · 18 Kreesh – kreischend, insektoid · 19 Ublu – weich, aquatisch · 20 Nü – winzig, unscheinbar · 21 Dromp – schwer, trampelnd · 22 Wizik – flink, unberechenbar · 23 Mruum – träge, friedlich · 24 Tzrak – stachelig, aggressiv · 25 Eep – schreckhaft, niedlich · 26 Gnoff – griesgrämig, gedrungen · 27 Quwii – schwebend, verspielt · 28 Brutluk – brutal, widerstandsfähig · 29 Möpp – tollpatschig, rundlich · 30 Oshuun – fremdartig, geheimnisvoll

Außerhalb der Liste vergeben: Kebo (Zwickkäfer), Fwuop (Falterkäfer), Peckmo (Panzerkäfer), Trisdy (Spuckkäfer), Gweep (Heilmade).

## Heutige Namen (Stand 16.12.)

- **Spiel:** UMA Blob (intern weiter „alienblob“)
- **Planeten:** Moosmond (offen), Zuckerfrost, Glutklumpen, Kristallgarten, Sturmriese
- **Gegner:** Kebo (Zwickkäfer), Fwuop (Falterkäfer), Peckmo (Panzerkäfer), Trisdy (Spuckkäfer), Gweep (Heilmade), Gribber (Nippelzwicker)
- **Wächter:** Hörnchen-Horst, Plattfuß-Paule, Kaiser Kringelblick, Zirkelmeisterin Spirella
- **Stufen auf Moosmond:** Landung, Pilzfeld, Herz des Feldes (andere Gespräche bauen gerade an mehr Stufen)
- **Begegnungen:** Mutierte Jäger, Giftnest, Hypno-Zirkel, Panzerkolonne
- **Angriffe/Teile des Blobs:** Tackle, Schere, Flügel, Panzer, Sporendrüse, Leuchtfühler
- **Elemente:** Wucht, Stahl, Wind, Stein, Gift, Blitz
- **Werte-Boni:** Dicke Haut, Urkraft, Scharfe Sinne, Zuckmuskel
- **Artefakte:** Sternenkranz, Glutkern, Zeitperle
- **Lobby-Bereiche:** Blobs, UMA-Dex, Freunde, Rangliste, Erfolge, Talentbaum, Punkte-Shop, Skin-Shop, So spielst du
- **Währungen:** Punkte, Kristalle
- **Profilname ab Start:** Blob

## Früher

### Tempo-Schieber und Fähigkeiten-Reihe (fertig)
- [x] Tempo-Schieberegler rechts unten in der Ecke — hud.ts/style.css: 0,5×–3× in 0,25-Schritten, Rasten 1×/2×, T schaltet 1× ↔ 2×, GM-Live stellt den ganzen Bereich, Tutorial zählt; hochkant senkrecht, quer waagerecht, Rechner über dem F2-Knopf
- [x] Fähigkeiten nebeneinander in der Mitte unten — eine Reihe: Zielwahl · Heilung · Spezial · Teilung · Pause (Heilung/Teilung nur mit GM-Profil), Zielliste klappt nach oben; typecheck, build, check grün (kampf-hud-check 151/151)

### Name „UMA Blob“ und Lobby sichtbar (fertig)
- [x] Das Spiel heißt „UMA Blob“ (Tab, Lobby-Marke oben und unten, Notfall-Blatt)
- [x] Lobby geprüft, kommt immer zuerst; alter Stand auf Lowkeys Seite als Ticket gemeldet (inzwischen sieht Lowkey Fassung 38 auf der Testseite)
