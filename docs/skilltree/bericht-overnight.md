# Overnight 2/3 + 3/3 – Erfolge, Mutationsmeisterschaft und Sternenshop (Gespräch 6)

Stand: **Erfolgssystem als langfristige Progression** (130 Erfolge in 9 Kategorien, einmaliges Einlösen) und **permanenter Sternenshop** (10 Werte × 10 Ränge). Alle Zahlen zentral konfigurierbar, Speicherung versioniert und migriert.

## 1. Erfolgssystem

- **130 Erfolge**, jede mit eindeutiger ID, Name, Beschreibung, Symbol, Kategorie, Seltenheit, Ziel, Fortschrittsfunktion, Fehlt-Text, Sternenbelohnung und optionalen DNA-, Kristall- und Freischaltungs-Belohnungen.
- **Kategorien (9):** Allgemein (13), Kampf (12), Überleben (9), Evolution (8), Mutationsmeisterschaft (43), Charaktermeisterschaft (10), Planeten (17), Herausforderungen (8), Geheimnisse (10).
- **Seltenheiten und Sterne:** Gewöhnlich = 1, Ungewöhnlich = 3, Selten = 5, Episch = 10, Legendär = 20. Einzelne Erfolge können abweichende Sterne tragen (z. B. „Großer Gegner“ = 4). Optionale Belohnungen sind einzeln gesetzt: DNA (z. B. 20–150), Kristalle (5–20), Freischaltung (z. B. „Geheimnisjäger“ öffnet Kristallgarten dauerhaft).
- **Fortschritt und Filter:** Die Erfolgsseite zeigt Überblick (geschafft / eingelöst / wartend / offen), Sternenkonto, Filter nach allen neun Kategorien und nach Fortschritt (Alle, In Arbeit, Geschafft, Eingelöst), je Erfolg Fortschrittsbalken, Zahl, Seltenheit, Belohnungen und einen „Einlösen“-Knopf (plus „Alle einlösen“). Die Lobby-Kachel „Erfolge“ zeigt wartende Erfolge als Punkt.
- **Einmaliges Einlösen:** `claimErfolg(id)` prüft frisch, schreibt `claimed[id]`, dann werden Sterne (`gibSterne`), DNA (`gibDna`), Kristalle (`bucheKristalle`) und Freischaltung ausgegeben. Zweiter Aufruf und Neuladen geben nichts mehr.
- **Langzeit-Zähler** (idempotent je Sim über einen WeakMap-Schnappschuss): Kills, DNA, Kristalle, Stufen, Spezialgegner, Heils, knappe Heils, Geheimnisse (einzeln), Artefakte, Planeten-Siege, Helden-Läufe/-Siege, Mutationsschaden, Mutations-Einsätze, schnellster Sieg, stärkster Treffer, Siege ohne Heilung/Spezial, Siege unter 12 % Leben, Expeditionen, Einzelmissionen, geprüfte Fallen.
- **Migrationssicher:** alter v1-Stand (`runs`, `wins`, `unlocked`, …) wird beim Laden übernommen; kaputte Speicher werden bereinigt. `erfolgeNaechste` und die Pause-Karte funktionieren weiter.
- **Mutationsmeisterschaft:** alle 13 Mutationen (ohne Grund-Tackle) mit je drei Stufen I/II/III (Gewöhnlich/Selten/Episch). Offensive Mutationen (Schaden > 0) meistern über Schaden mit genau dieser Mutation (400 / 3.000 / 12.000), passive über Einsätze in Läufen (3 / 15 / 50). Dazu „Drei Mutationen gemeistert“, „Herrin aller Mutationen“ und „Lebende Legende“ (Stufe III).
- **Charakter, Planeten, Herausforderungen, Geheimnisse:** je Held drei Stufen + „Drei Gesichter“; Sieg auf jedem der 15 Planeten + „Herrin der Welten“; Siege ohne Heilung/Spezial, unter 60 s / 40 s, Expeditionen, Einzelmissionen; Geheimnisse, Artefakte, Kristalle.

## 2. Sternenshop

- **Zehn dauerhafte Grundwerte**, je 10 Ränge, zentral in `src/game/sternshopWerte.ts`:
  Maximale HP +5 · Physischer Schaden +0,5 · Intelligenz +0,5 · Beweglichkeit +0,5 · Bewegungstempo +1 · Mana +3 · Kritische Trefferchance +0,5 %-Punkte · Kritischer Schaden +1 %-Punkt · Rüstung +0,5 · Manaregeneration +0,1/s.
- **Preise je Rang (Sterne):** 1, 2, 3, 5, 7, 10, 13, 17, 22, 30 (110 pro Wert, 1.100 für alles).
- **Additive Wirkung in fester Reihenfolge** in `heldenkampf.ts` `heroValues`: Charakterbasiswerte → Shopboni → Skilltree (Evolution) → temporäre Lauf-Boni (Level, Karten, Verstärkungen, Mutationen, GM-Profil) → situationsabhängige Skill-Effekte. Keine doppelte Anwendung beim Laden (Ränge werden roh gespeichert und bei jedem Werteaufruf frisch gerechnet).
- **Sternenkonto:** Das vorhandene Punkte-Guthaben (`freischalt.punkte`) ist das Sternenkonto; alte Guthaben bleiben erhalten, die Lobby zeigt „Sterne“, die Kachel heißt „Sternenshop“. Erfolge zahlen Sterne direkt darauf ein. Kauf prüft frisch (zwei Tabs), zieht Sterne ab und schreibt den Rang (`ab.sternshop.v1`, bereinigt auf 0…10, unbekannte Werte weg).
- **Wirkung in der Sim:** Shop-Ränge werden nur in echten Spieler-Läufen übergeben (nicht im GM-Testlauf), gelten für alle drei Helden und jeden Modus.

## 3. Universelle Basisfähigkeit HEAL

Jeder der drei Helden (UMA, PIP, BORK) besitzt von Beginn an die Heilfähigkeit (`Sim.heal()`, Heil-Knopf im HUD, `healAmount`/`healCd` in den Heldenwerten). Die Hilfe „So spielst du“ erklärt sie jetzt ausdrücklich. Die Prüfung belegt sie für alle drei Helden im neuen Lauf.

## 4. Prüfungen

- `pnpm typecheck`, `pnpm build` – grün.
- `node tools/overnight-check.mts` – **56 gut, 0 schlecht** (Erfolge, Filter, Einlösen genau einmal, DNA/Kristalle/Freischaltung, Mutationsmeisterschaft, Langzeit-Zähler, Idempotenz, Shop-Werte, Reihenfolge, Maximalrang, Neuladen ohne Doppelwirkung, zwei Tabs, Sim-Wirkung, Heilung, Live-Bedienung beider Seiten).
- `node tools/erfolge-check.mts` – 17 ✓ (alte Erfolgs- und Pause-Prüfungen unverändert grün).
- `node tools/seiten-check.mts`, `node tools/lobby-check.mts` – grün (Erfolgs- und Sternenshop-Seite als echte Seiten geprüft, Kacheln/Währungen).
- `node tools/evolution-check.mts` (105), `node tools/skilltree-check.mts` (90), `node tools/ablauf-check.mts` (131), `node tools/stationen-check.mts` (157), `sim-check`, `blobprofile-check`, `dna-check` – grün.

## 5. Ehrliche Grenzen

- Die Volltexte von Overnight 2/3 und 3/3 lagen in der Nachricht gekürzt vor. Alle sichtbaren Anforderungen sind umgesetzt; die Feingestaltung von Mutationsmeisterschaft (offensiv = Schaden, passiv = Läufe) und die Sternenpreiskurve sind eigene, zentral änderbare Festlegungen.
- Die Optik der neuen Seiten und die Lobby-Anzeige wurden ohne echten Browser geprüft (Aufbau, Inhalte, Interaktionen über die DOM-Prüfumgebung); ein Blick auf einem echten Bildschirm steht aus.
- Andere Gespräche ändern parallel Dateien wie `sim.ts`, `lobby.ts` und `gmstationen.ts`; fremde Änderungen wurden nicht zurückgenommen.

## 6. Offener Fremd-/Altbefund

`node tools/zusammenspiel-check.mts` hat 5 rote Balance-Prüfungen, die den **kompletten alten Skilltree jenseits des 250-Punkte-Limits** (alle 360 Ränge) gegen einen leeren Baum vergleichen. Dieser Voll-Baum macht durch die vielen Heil- und Lebenswerte aus dem vorherigen Skilltree-Umbau nahezu unverwundbar (Schaden am Helden je Sekunde 0,3 statt 3,5 usw.). Erfolge und Sternenshop sind daran nicht beteiligt (im Test werden weder Sterne noch Erfolge in den Lauf gegeben); die Prüfung ist unverändert gelassen und nicht abgeschwächt. Eine Neubalancierung des Evolutionsbaums ist eine eigene Aufgabe.
