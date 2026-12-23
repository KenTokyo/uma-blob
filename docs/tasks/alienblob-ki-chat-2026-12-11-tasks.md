# AlienBlob: KI-Chat wie in Kage sichtbar im Spiel, auch online

## Improved prompt

Owner's words: "der ki chat ist nicht drin, warum? bau das bitte ein!!!! von dem /Users/kentoky/Downloads/nachtglut-japan/stilprobe-tusche-kollegen projekt"

Put the AI chat from Kage no Sekai (`/Users/kentoky/Downloads/nachtglut-japan/stilprobe-tusche-kollegen`) into AlienBlob, so the owner opens AlienBlob, sees it at once and can really use it, on phone and desktop, on the public link as much as locally.

Why he does not see it (leader's check, verify): the local code already mounts a shared chat panel (`src/ui/chat.ts`, package `spiel-kit`, see its README), but it was committed after the last public deploy, so https://alienblob.dreiblatt.workers.dev/ has none. The local server on port 5930 was not running either.

The bar: everything Kage's chat can do, AlienBlob's chat can do. Open Kage's chat and use it first, then compare side by side: conversations, plan with steps and progress, stop, pictures from the game, voice and dictation, notices, settings, sign-in, and whatever else you find. AlienBlob's panel is the framework-free one and may lag behind, also behind Kage's newest changes. Close those gaps in the shared `spiel-kit` (not as a copy inside AlienBlob), without breaking Kage.

It must feel like part of AlienBlob: its own round, soft, translucent look, nothing like a black box over the game; the button is easy to find on a phone and on desktop without knowing about F2; opening and closing move nicely; the game holds while it is open and continues cleanly.

Done means a wish typed into the chat really arrives at NoteTree from the public link, not only a panel that opens. Check how the connection treats the public address (so far the chat was set up for the protected colleague copy https://alienblob-dev.pages.dev). Use the existing setup path of the game bridge. Strangers must never be able to send wishes without approval. If it needs a change to NoteTree's server or to access rights beyond registering this game address, do not make it; report what and why. Never restart or reload NoteTree.

Then deploy to the same public link (`pnpm run deploy`), bring the colleague copy up to date, and leave the local server on http://127.0.0.1:5930/ running detached.

**Schärfung (Bauer, belegt):**
- Public origin `https://alienblob.dreiblatt.workers.dev` is not registered at NoteTree (only the colleague copy is) → register exactly this address for `alienblob`, nothing else.
- Local server served a stale, pre-bundled `spiel-kit` → exclude it from the dev pre-bundling.
- Gaps against Kage (seen by using both): button hard to find; speaking and dictation; attach, paste, drop and enlarge pictures; retake from inside the game; "goes along" line; listen / screenshot on open; new-version notice; read from start, "new" mark, "new below"; pictures and times in the list; drafts with pictures; pad control.
- Deliberately not taken over: Kage's local ticket folder (a fallback of its dev server, no AI behind it, not possible on the public link).
- Proof of "arrives": one clearly marked test wish from the public link, stopped before the lead starts (no model run).
- Leistung: nothing new runs while the chat is closed; lights and voice wave only draw while they move.

## Hinweise

- Gebiet 2 ist vom Besitzer gestoppt: nicht bauen, `docs/tasks/alienblob-gebiet2-2026-12-10-tasks.md` liegen lassen.
- Level 1 ist abgenommen, Spiel selbst nicht ändern.
- Klänge nur aus dem Sound Studio (Chat-Klänge liegen schon in `public/audio/chat-*`); Musik bleibt ab Werk aus.
- `spiel-kit` liegt in `~/Documents/React Projects/notetree-tanstack/packages/spiel-kit`; dort nur eigene Pfade committen.
- Keine Helfer (Agent/Task, Subagents).

## Phasen

- [x] **Vergleich** (Frontend): Lücken stehen oben unter „Schärfung“
- [x] **Chat angleichen** (Frontend): Lücken in `spiel-kit` geschlossen, Look AlienBlob, F2 öffnet und schließt
  - Ursache Überlagerung: Spiel-Regel für `footer` traf die Fußzeile → Panel nutzt nur `div`
  - Prüfung mit Ersatz-NoteTree, Handy und PC: alle Punkte ja, Typprüfung und Bau sauber
  - Klänge: `chat-tab`, `chat-hover-1..3`, `chat-micOn`, `chat-micOff`, `chat-zoom` aus dem Sound Studio; kurze UI-Töne liegen bei der Klangprüfung (Art `klinge`) niedrig, wie die vorhandenen Klicks → gemessen, nicht gehört
- [x] **Verbindung online** (Backend): Testwunsch vom öffentlichen Link kam bei NoteTree an
  - Besitzer hat im Leiter-Chat zugestimmt → nur „Tekken“ (Verwalter-Konto) per Einmal-Einladung zu AlienBlob, „direkt“ wie bei Kage; „Lowkey“ unverändert
  - Angemeldet im persönlichen Browser (Hintergrund-Tab, Ton stumm); bleibt angemeldet bis 10.04.2027 oder bis „Abmelden“
  - Testwunsch 00:45, gleich nach Nachfrage der Brücke gesendet und angehalten → „angehalten, bevor es losging“, kein Leiter-Chat
  - Gegenprobe: ohne Anmeldung 401, fremde Seite 403
- [x] **Fehler beim Spielbild** (Frontend, gefunden beim Test): Schriften 404, Anzeigentext im Bild dunkel und falsch → `spiel-kit` `moment.ts` zählt Adressen ab Stil-Datei und gibt Schrift und Farbe mit; öffentlich geprüft: keine fehlende Datei, Bild stimmt
- [x] **Online + lokal** (Betrieb): deployt, Knopf und Anmeldung auf dem öffentlichen Link gesehen, Kollegen-Kopie „Fassung 4“, Server 5930 läuft
  - Bild: `docs/ansehen/ki-chat-offen.png`, Clip: `docs/ansehen/ki-chat-nachher.mp4` (ohne Vorher-Clip)
