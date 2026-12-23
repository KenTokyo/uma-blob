# Gespräch 1: Gegner-Strukturen im Level (Stufen, Wächter, Zufalls-Begegnungen)

Lowkeys Worte: „setze geziel unterschiedliche gegner strukturen ein wie Gegner in lvln auftauchen. damit meine ich das bestimmte uniqe aliens immer wieder auf der gleich karte in der selben stage an einem ort warten oder das nach abschluss einer bestimmten stage immer ein zufälliger encounter kommt mit neuen gegner und mutationen. Welche mutationen konkret und auch welche encounter sollte man als game master noch bearbeiten können. wichtig ist das die struktur des spiels sicher funktioniert. dann können wir immer neue ideen in das bestehende system implementieren.“

Dauer: etwa 0 Minuten (fertig)

## Improved prompt

Baue ein **datengetriebenes Begegnungs-System** für AlienBlob, auf das später beliebig neue Ideen gesetzt werden können.

1. **Stufen im Level.** Ein Lauf auf einer Karte (heute nur Gebiet 1, Planet „moosmond“) besteht aus **Stufen** in fester Reihenfolge. Stufe 1 steht beim Start da; ist sie leer, erscheinen die Gegner der nächsten Stufe an ihren festen Orten (brechen aus dem Boden, wie heute der Schwarm). Die letzte Stufe endet mit dem vorhandenen Schwarm, dann Sieg. Die heutigen acht Gruppen werden auf drei Stufen verteilt (Landung · Pilzfeld · Herz des Feldes), Gesamtzahl und Erfahrung bleiben ähnlich. Beim Wechsel: kurzes Banner „Stufe 2: Pilzfeld“.
2. **Wächter (Unique-Aliens).** Benannte Einzel-Aliens, die **immer auf derselben Karte, in derselben Stufe, am selben Ort** warten: eigene Art, Stufe, Mutationen in den sechs Plätzen, Variante, Leben-/Schaden-/Größen-Faktor. Gut erkennbar (Name über dem Kopf, eigener Leuchtring). Ab Werk mindestens zwei (Stufe 2 und Stufe 3).
3. **Zufalls-Begegnung nach einer Stufe.** Eine Stufe kann „danach eine Begegnung“ haben: aus einem **Begegnungs-Pool** wird gewichtet eine gezogen (z. B. „Mutierte Jäger“, „Giftnest“, „Hypno-Zirkel“); sie bringt eigene Gegner, die je eine oder mehrere **zufällige Mutationen aus einer festgelegten Mutations-Liste** tragen (Mutationen gelten pro Gegner, nicht für die ganze Art). Banner mit Name. Erst wenn sie besiegt ist, beginnt die nächste Stufe.
4. **Game Master bearbeitet alles.** Im GM-Bereich der Lobby eine Seite **„Begegnungen“**: je Stufe die Wächter (Art, Ort auf einer kleinen Kartenansicht antippen, Stufe, Mutationen, Variante, Faktoren; hinzufügen/entfernen), je Stufe an/aus „danach Begegnung“ und welcher Pool; je Begegnung: an/aus, Gewicht, Gegnerliste (Art, Anzahl, Stufe), erlaubte Mutationen (Häkchen), Mutationen pro Gegner; neue Begegnung anlegen, löschen, Zurücksetzen. Gespeichert im Browser.
5. **Sicher.** Gespeicherte GM-Daten werden beim Laden geprüft und bereinigt (unbekannte Arten/Mutationen fallen weg, Zahlen begrenzt, Orte auf begehbaren Boden geschoben, leere Pools fallen auf Werk zurück, kaputte Daten = Werkseinstellung). Keine Stufe kann hängen bleiben (Gegner, die nicht erreichbar sind, kommen selbst; Sicherheits-Zeit). Ein Prüfskript spielt viele Läufe mit Werk- und Zufalls-GM-Daten durch: jeder Lauf endet, keine NaN, jede Stufe wird erreicht.

Grenzen: Handy zuerst und flüssig; Klänge nur aus vorhandenen Dateien; F2-KI-Chat bleibt; andere Gespräche arbeiten gleichzeitig (GM-Bereich, HUD, Lobby): nur Nötiges anfassen. `pnpm typecheck`, `pnpm build`, `pnpm check` müssen durchlaufen. Nichts committen.

## Schritte

- [x] Das Level läuft in Stufen, und Wächter warten immer am selben Ort — src/game/encounters.ts (Karte → Stufen → Gruppen/Wächter, Pool, Speicher `ab.encounters.v1`, sanitize), sim.ts statt GROUPS/SWARM, Banner, Wächter-Name + gold-lila Ring; Wächter Hörnchen-Horst (Stufe 1), Plattfuß-Paule (Stufe 2), Kaiser Kringelblick (Stufe 3); tools/encounters-check.mts (500 kaputte Eingaben, 60 Läufe)
- [x] Nach einer Stufe kommt eine zufällige Begegnung mit mutierten Gegnern — Sim.startBetween gefüllt, Pool-Ziehung, Mutationen pro Gegner (Enemy.tune), Banner, Prüfung
- [x] Du bearbeitest Wächter, Begegnungen und Mutationen im Game-Master-Bereich — Kachel „Begegnungen“ im GM-Bereich, src/ui/gmbegegnungen.ts + .css, Reiter Stufen+Wächter (Karte zum Antippen) und Begegnungen (Pool, Gewicht, Gegner, erlaubte Mutationen, Anführer), Zurücksetzen, Export/Import; tools/gm-begegnungen-check.mts

## Früher

### Alien-Werkstatt (fertig)
Übersicht aller Aliens mit Leben und Schaden, „Genauer“ (Tempo, Reichweite, Angriffspause, Größe, Erfahrung, Verhalten), sechs Plätze Kopf/Körper/Hand/Rücken/Füße/Spezial mit Veränderungen, die im Kampf wirken und am Käfer zu sehen sind. Alle vier Schritte fertig.
