# spiel-kit

Der F2-Chat zu NoteTree für jedes Spiel, ein Stück für alle (Kage no Sekai, AlienBlob, jedes weitere).

- **Kern** (`src/*.ts`, ohne Framework): Verbindung (`hub.ts`, Vertrag `docs/chat/spiel-tickets-schnittstelle.md`), Gespräche (`talks/store.ts`), Hinweise (`notice.ts`), Einstellungen (`prefs.ts`), Klänge (`sound.ts`), Sprache (`voice.ts`), Bild vom Spiel (`moment.ts`)
- **Fertiges Panel ohne Framework** (`src/dom/`): `mountPanel(host, { theme, words, sounds })`; Look je Spiel über CSS-Variablen `--sk-*` unter `.sk-root.<theme>` (Vorbild AlienBlob `src/ui/chat.css`), beschrifteter Knopf „KI-Chat“, F2 öffnet und schließt (auch beim Tippen), Esc zurück, Gamepad; Gespräche, Bilder vom Spiel und eigene, Diktieren, Plan und Anhalten, Hinweise, Einstellungen, Anmeldung, „Problem melden“ (NoteTree-Ticket mit Liste der eigenen Meldungen, Vertrag `docs/chat/spiel-tickets-melden.md`); Spiel hält solange an. Teile: `compose.ts` (Schreiben), `thread.ts` (Gespräch), `now.ts` (Stand), `views.ts` (Anmeldung, Liste, Einstellungen), `report.ts` (Problem melden), `sparks.ts`, `pad.ts`, `words.ts` (Deutsch/Englisch)
- **React-Spiele** bauen ihre Oberfläche selbst auf dem Kern (Vorbild Kage no Sekai `src/menu/kit/`)

## Ein Spiel einschalten

1. Im Spielordner: `pnpm add "spiel-kit@file:<relativer Pfad zu diesem Ordner>"` → echte Kopie in `node_modules` (kein Link, sonst scheitert der Bau im Käfig der Brücke)
2. Ein `GameHost` (`src/host.ts`): Kennung, Bühne, Ton, Anhalten, Bild, Ort
3. Klänge aus dem Sound Studio (Vorlage `ui/menu`), mit `klangpruefung` gemessen: Vorgabe `public/menu-sfx/<name>.ogg` (Namen in `src/sound.ts`), sonst `sounds: { base: './audio/chat-', ext: 'mp3' }`; Prüfungen erkennen „fertig“ und „Problem“ an ihrer Länge, also deutlich verschieden lang
4. In NoteTree eintragen: `node scripts/spiel-bruecke/einrichten.mjs --spiel <kennung> --name "<Name>" --ordner <ordner> --adresse https://<kennung>-dev.pages.dev`; jede weitere Adresse des Spiels (öffentliche Seite) dazu unter Teamanfragen → Spiele, sonst weist NoteTree sie ab (`einrichten.mjs` ändert nichts an einem vorhandenen Spiel)
5. Prüfen wie Kage: `scripts/spiel-bruecke/ablauf-bilder.mjs` und `hinweis-bilder.mjs` mit `PANEL=dom` (Kopf der Dateien), am Handy `GROESSE=handy`

## Ändern

- Nur hier ändern, nie in einem Spiel; Spiele importieren `spiel-kit/<datei>.ts`
- Die Kopie im Spiel besteht aus harten Links: Änderungen in derselben Datei kommen sofort an, ersetzte Dateien (`sed -i`, Git-Wechsel, manche Editoren) nicht → im Spiel `node_modules/spiel-kit` löschen, dann `pnpm install` (`--force` reicht nicht); die Brücke gibt neue Pakete von selbst an die Kollegen-Kopien weiter (in der Ruhe)
- Das Panel nutzt neutrale Behälter (`div`), weil Spiele `footer`, `header` & Co. oft selbst gestalten; Vite im Spiel: `optimizeDeps.exclude: ['spiel-kit']`, sonst bleibt beim Entwickeln die alte Fassung stehen
- Läuft in jedem Spiel mit dessen `tsconfig` (strict, `allowImportingTsExtensions`, ES2022)
