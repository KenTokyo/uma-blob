# Gespräch 8 (Lowkey): Lauf und Testlauf jederzeit beenden

Lowkeys Worte: „es wäre gut wenn man den testlauf und auch das oder den run beenden kun um wieder zu main lobby zu kommen."

Dauer: etwa 0 Minuten (fertig)

## Improved prompt

Heute geht es zurück in die Lobby nur über Pause → „Zur Lobby“ (hud.ts `pauseScreen`), am Ende des Laufs und in der GM-Live-Leiste (nur bei GM-Testläufen). Lowkey (Testseite, Rechner 2515×1283, stand gerade in der **Level-up-Wahl**) findet das nicht bzw. kommt dort nicht hin.

Neu: ein **immer sichtbarer, kleiner Knopf „Beenden“** (Tür-/Planet-Symbol + Wort) oben im Spiel-HUD, in jedem Lauf (normaler Lauf, GM-Testlauf aus „Planeten“, Testlauf mit eigener Karte, GM-Test-Leiste) und in jedem Zustand (Kampf, **Level-up-Wahl**, Zugabe/Mutation, Landung/Vorführung, Pause, Ende-Bildschirm). Tippen → kurze Rückfrage „Lauf beenden und zur Lobby?“ (Ja, beenden / Weiterspielen), im GM-Testlauf „Testlauf beenden?“. Ja → `game.toLobby()` sauber (offene Blätter zu, Pause aus, Tempo 1×, GM-Leisten weg) → Startlobby. Esc öffnet weiter Pause, dort bleibt „Zur Lobby“. Handy hochkant: der Knopf darf Heilung, Teilung, Tempo, Pause, Leisten und den KI-Chat-Knopf oben rechts nicht verdecken.

## Schritte

- [x] Lauf und Testlauf jederzeit beenden, mit kurzer Rückfrage, zurück in die Lobby — src/ui/beenden.ts + beenden.css (Ebene 40 über Blättern), in main.ts eingehängt, Rückfrage pausiert, Weiterspielen erhält Level-up-Wahl; tools/beenden-check.mts 64/64, typecheck+build+gmtest+gmlive+sim grün; lobby-run rot nur am fremden spiel-kit-Import

## Früher

Karten-Editor im Game-Master-Bereich (fertig): Editor mit Kästchen, Boden, Objekten, Spawnpunkten, Geheimnissen, Größe, Wetter (src/game/karte.ts, src/ui/gmkarte.ts, tools/karte-check.mts); Karte wird im Spiel gespielt (layout.ts live, kartenspiel.ts, world.ts, tools/karte-spiel-check.mts); Geheimnisse antippen/drüberlaufen mit Belohnung (src/game/geheimnis.ts, tools/geheimnis-check.mts). Alle drei Schritte abgehakt.
