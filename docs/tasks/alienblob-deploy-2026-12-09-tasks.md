# AlienBlob online stellen (Cloudflare)

## Improved prompt
Put the finished AlienBlob level 1 online so the owner can open it by one public link, on phone and desktop.

- **Goal:** one working public https link of the built game (`pnpm build` → `dist/`), loading fast, sound and touch controls working like on the local server (port 5930).
- **Host:** Cloudflare (owner's choice), Pages or Workers static assets, whichever deploys cleanly with wrangler. Static hosting is enough (no server code). Log in to the owner's existing Cloudflare account, do not create a new one.
- **Do it all yourself:** log in with the credentials from KeePass (`node ~/Documents/React\ Projects/notetree-tanstack/scripts/tresor.mjs liste [wort]`, only folder "KI", never print values), own background browser profile, 2FA codes via IMAP. Only ask the owner if money would flow or a code arrives only on their phone.
- **Keep project, no secrets in git:** do not delete anything; no tokens in files, logs or commits. Fixed project name `alienblob`, so every update keeps the same address.
- **Done when:** you opened the live link in the test browser (Chrome for Testing, 1280×720, loop paused), the game starts, a level plays, no console errors, assets and fonts load from the live host. Also check the phone size once.
- **Report (max 5 lines):** the link, how to update it next time (one command), what is open. Write the update command into `README.md`.

## Rules that apply
- Sparsam: one test browser, close it after the check. Clean up own temp files.
- Commit your own paths only.

## Ergebnis
- **Link:** https://alienblob.dreiblatt.workers.dev/
  - Cloudflare-Konto aus KeePass („Cloudflare Pages Spiele“), Unterdomain des Kontos `dreiblatt`
  - Cloudflare leitet neue Pages-Projekte inzwischen auf Workers mit statischen Dateien um → Projekt `alienblob` dort, kein Server-Code
- **Update:** `pnpm run deploy` (nicht `pnpm deploy`, das ist ein pnpm-Befehl) → `pnpm build` + `wrangler@4 deploy` per `pnpm dlx`; Token nur als Umgebung über `tresor.mjs ausfuehren`
  - Dateien: `tools/deploy.mjs`, `wrangler.jsonc` (Assets aus `dist/`), `public/_headers` (Assets ein Jahr im Cache, Klänge ein Tag, Seite immer frisch)
- **Zurückgenommen:** Wrangler-Autokonfiguration baute ungefragt `@cloudflare/vite-plugin`, `pnpm-workspace.yaml`, Lockfile-Änderungen ein → zurückgesetzt, lokaler Server bleibt schlank
- **Geprüft:**
  - curl: Seite, JS, CSS, Klänge 200; `_headers`/`wrangler.json` nicht öffentlich (404)
  - Prüfbrowser gegen Live-Link, 1280×720 und Handy 390×844 (Touch): Start → Spiel → Level-up → weiter, keine Konsolenfehler, alle vier Schriften geladen, Bild wie lokal
- **Offen:** keine eigene Domain (nur `*.workers.dev`)
