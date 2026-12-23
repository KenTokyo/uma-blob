#!/bin/sh
# frame time of a full fight at phone shape: sh tools/messen.sh  (needs the server on port 5930)
SETUP="window.__ab.manual(true); const g = window.__ab.game; g.hud.close(false); g.start(false); for (let i = 0; i < 96; i++) window.__ab.frame(1/30, false); for (const p of ['schere','fluegel','panzer','sporen','fuehler']) g.sim.parts.set(p, 2); g.sim.level = 8; g.sim.main.max = g.sim.main.hp = 1e6; for (let i = 0; i < 240; i++) window.__ab.frame(1/30, false)"
node "$HOME/Documents/React Projects/notetree-tanstack/scripts/pruefbrowser/bildraten.mjs" neu=http://127.0.0.1:5930/ \
  --bereit "window.__ready === true" --vorher "(() => { $SETUP })()" --bild "window.__ab.frame(1/60)" --groesse 640x1386 "$@"
