# Gespräch 7 (Lowkey): Ergebnisblatt: Weiter, Nochmal spielen (mit Rückfrage), Zurück zur Lobby

Lowkeys Worte: „das stimmt nicht nach abschluss kann man nur nochmal spielen held wechseln oder zur lobby. nimm das held wechsel raus. stattdessen soll als haupt knopf Weiter. Darunter nochmal spielen und darunter zurück zur lobby. bei nochmal spielen soll er auch nachfragen ob man sich sicher ist“ (Planet 1 · Stufe 1/7 · Level 4 · Ende · Fassung 62)

Dauer: etwa 20 Minuten

Vorgaben: Einfach – per Du, ein bis zwei kurze Sätze zum Ausprobieren, keine Technik. Sprache: Deutsch.

## Improved prompt

**Ergebnis-/Endblatt neu ordnen und „Held wechseln“ dort entfernen.**
- In `Hud.results` (`src/ui/hud.ts`) stehen heute unter dem Ergebnis: großer Knopf „Nochmal spielen“/„Neuer Versuch“, `soft` „Held wechseln“ und „Zur Lobby“ (mit Rückfrage `askLobby`). Neu:
  1. **Hauptknopf „Weiter“** (groß, `.big`, prominent zuerst/oben): führt sinnvoll weiter. Regeln: Wenn der Planet abgeschlossen wurde / Expeditionssieg und ein nächster offener Planet existiert → wie bisher zum nächsten Planeten („Weiter zu <Name>“ bzw. Knopftext „Weiter“ mit Zielname/Hinweis; bisherige `naechsterPlanet`-Logik nutzen). Sonst bei einer gewonnenen Station, deren nächste Station freigeschaltet ist → weiter zur nächsten Station (z. B. Heldwahl/Station starten oder Lobby mit nächster Station; sauber deterministisch, `Weiter` führt nicht zurück auf dasselbe Ergebnis). Wenn es keinen sinnvollen nächsten Schritt gibt (Niederlage, letzte Station ohne nächsten Planeten): Hauptknopf trotzdem als „Weiter“ zur Lobby? Wunsch sagt Hauptknopf Weiter, darunter Nochmal spielen, darunter Zurück zur Lobby – also im Zweifel „Weiter“ = Lobby mit sinnvoller Vorauswahl/naechster Station/Planet; Näheres im Code kurz festhalten. Kein Held wechseln mehr im Ergebnis.
  2. **Darunter `Nochmal spielen`** (bzw. Niederlage „Neuer Versuch“): öffnet **zuerst eine Sicherheitsabfrage** im vorhandenen Glas-/Karten-Stil („Nochmal spielen?“ mit Hinweis, dass der Lauf neu startet; Buttons „Abbrechen“/„Ja, nochmal spielen“). Abbrechen/Esc/Tipp daneben lässt das Ergebnis unverändert; erst Bestätigen schließt das Ergebnis und startet den Lauf neu (wie bisher `this.close(false); this.h.restart()`), genau einmal, keine hängenden Listener.
  3. **Darunter „Zurück zur Lobby“** (Text gern „Zurück zur Lobby“): behält die bestehende Rückfrage (`askLobby`) mit Ja/Abbrechen.
- „Held wechseln“ im Ergebnisblatt komplett entfernen (Buttons/DOM/Listener/Tests); `Held wechseln` im Pause-Menü und seine Funktion `heldWechseln` bleiben, falls von woanders genutzt. Reihenfolge, Abstände, Hauptknopf klar hervorgehoben, `big`/`soft`/`to-lobby`-Klassen im vorhandenen Stil; Handy + Rechner, nichts doppelt/überlappend.
- Tests: `tools/beenden-check.mts`, `endbild-check.mts`, `lobby-run.mts` u. a. anpassen: Ergebnis hat keinen „Held wechseln“-Knopf mehr; Hauptknopf „Weiter“ vorhanden und testet die Weiter-Ziele (nächster Planet / nächste Station / Lobby-Fallback), „Nochmal spielen“ öffnet Rückfrage, Abbrechen bleibt, Bestätigen startet genau einmal, „Zurück zur Lobby“ weiter mit askLobby. Keine Tests abschwächen; Typprüfung + Build grün. Nur nötige Dateien (`hud.ts`, ggf. CSS, Tests), fremde Änderungen nicht zurücknehmen/reparieren, keine Git-Befehle, nichts committen.

## Schritte

- [x] Ergebnis: Hauptknopf Weiter, Nochmal spielen mit Rückfrage, Zurück zur Lobby; Held wechseln entfernt — `hud.ts`, Tests

## Früher

- [x] „Alle 7 am Stück“ in der Stationsansicht
- [x] Nach Planetensieg „Weiter zu <nächster Planet>“
- [x] „Zur Lobby“ in Pause und Ergebnis fragt vorher nach
- [x] Starten öffnet die Stationsauswahl mit Expedition und Einzelmission
- [x] Alle Blob-Anzeigen sind mittig
- [x] Gleiche Mutationen ergeben denselben Speziesnamen
- [x] UMA-Dex führt Gribber und Elite-Gribber als eine Spezies

## Umsetzung (Geprüft)

- **Ergebnisblatt:** `Hud.results` in `src/ui/hud.ts`: Held-wechseln-Knopf entfernt; Reihenfolge Hauptknopf `.big` „Weiter“ (nächster offener Planet bei Planetabschluss/Expedition, sonst nächste freigeschaltete Station, sonst Lobby), darunter „Nochmal spielen“/„Neuer Versuch“ mit Sicherheitsabfrage (Abbrechen/Esc bleibt im Ergebnis, Bestätigen startet genau einmal), darunter „Zurück zur Lobby“ mit bestehender `askLobby`-Rückfrage. „Held wechseln“ bleibt im Pause-Menü.
- **Prüfungen:** `pnpm typecheck`, `pnpm build`, `beenden-check` (93), `endbild-check` (40), `lobby-run`, `startwahl-check`, `ablauf-check` grün. Laut Bauer vier fachfremde Fehler in `dna-check`/`lobby-check` unverändert.
- **Gebaut von:** Bauer-Thread `agent-465b0f73d9b387cbaf36e3dcdf1eea25`, hier nachgeprüft.

## Nachtrag (Geprüft)

- **Blob/Held wechseln endgültig entfernt:** `Hud.results` in `src/ui/hud.ts` hatte noch einen `data-held`-Knopf „Blob wechseln“ samt Listener (ein zwischenzeitlicher Stand hatte ihn wieder eingebracht). Jetzt entfernt; Ergebnis hat genau drei Aktionen.
- **Stapel statt Raster:** `.r-aktionen` in `src/ui/style.css` von 2-Spalten-Raster (mit überlappender `.to-lobby`-Zelle) auf `flex-direction: column` umgestellt: Hauptknopf „Weiter“ oben, „Nochmal spielen“/„Neuer Versuch“ darunter, „Zurück zur Lobby“ unten; volle Breite, nichts überlappt.
- **Tests angepasst:** `endbild-check` (40), `beenden-check` (93), `ablauf-check` (133), `sternziele-check`, `runverstehen-check` prüfen jetzt 3 Aktionen ohne `data-held`; Typprüfung und Build grün.

## Weitere Runde: Im Planeten direkt ins nächste Level

Lowkeys Worte: „Ich möchte dass du es einbaust dass man innerhalb des planeten bei bestehen des lvls zum nächsten lvl kann ohne in die lobby zu müssen“

- [x] „Weiter“ nach bestandener Station startet direkt die nächste Station im selben Planeten — `hud.ts` (setzeStart + `h.start()` statt Lobby/Lobby-Vorauswahl), Test `beenden-check` angepasst. Bei Planetabschluss (nächster Planet) und Niederlage bleibt der bisherige Weg (Lobby mit nächstem Planeten bzw. normale Lobby). Typprüfung, Build, `beenden-check` (92), `endbild-check` (40), `ablauf-check` (133), `spielmodi-check` grün.
