/** The start lobby without a browser (what can be checked without seeing it):
 *  - the data: nine tiles (no alien workshop: that is the game master's now) with their own colour, name, line and symbol; the planets; the two
 *    currencies; where the tiles stand on a wide screen and on the phone; the stamp of the build
 *  - the symbols and the placeholder planet are well-formed pictures (no duplicate ids, nothing empty)
 *  - lobby.css: braces balance, every animation and every variable it uses exists, and what moves in a loop moves by transform / opacity only
 *    (that is the promise for the phone: nothing in the lobby makes the browser lay out or repaint 60 times a second)
 *  - lobby.ts / hud.ts / gm.ts: the hooks the tools and scenes rely on are there (`data-go`, `data-gm-hold`, `data-werk` in the game master's area),
 *    the lobby asks nobody for `data-x`, the HUD of a run has no way to the workshop any more
 * How it looks is judged on the screen by the owner. */
import { readFileSync } from 'node:fs';
import type { Portraits } from '../src/ui/icons.ts';
import { CURRENCIES, PLANETS, READY_TILES, START_STATE, TERMINAL, TILES, planetTitle, standStempel, tileAlone, tileSlot, type TileId } from '../src/ui/lobbydata.ts';
import { CURRENCY_ICON, TILE_ICON, chevron, speaker } from '../src/ui/lobbyicons.ts';
import { planetMarkup } from '../src/ui/lobbyplanet.ts';

let bad = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (!cond) bad++; };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

// ---------------------------------------------------------------- data
const HEX = /^#[0-9a-f]{6}$/i;
const hue = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (!d) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
};
const ids = TILES.map((t) => t.id);
const EXPECT: TileId[] = ['blobs', 'uma', 'freunde', 'rangliste', 'erfolge', 'talente', 'punkteshop', 'skinshop', 'hilfe'];
ok(ids.length === 9 && new Set(ids).size === 9 && EXPECT.every((id) => ids.includes(id)), 'neun Kacheln, jede Kennung einmal: ' + ids.join(', '));
ok(!(ids as string[]).includes('werkstatt') && !TILES.some((t) => /werkstatt/i.test(t.name)), 'keine Kachel „Alien-Werkstatt“ mehr (die Monster-Regler gehören dem Game Master)');
ok(TILES.every((t) => t.name.trim().length > 0 && HEX.test(t.colour)), 'jede Kachel hat Namen und Farbe');
ok(new Set(TILES.map((t) => t.colour.toLowerCase())).size === TILES.length, 'jede Kachel hat ihre eigene Farbe');
const close = TILES.flatMap((a, i) => TILES.slice(i + 1).map((b) => [a, b] as const)).filter(([a, b]) => Math.abs(((hue(a.colour) - hue(b.colour) + 540) % 360) - 180) < 12 && a.id !== 'hilfe' && b.id !== 'hilfe');
ok(close.length === 0, 'keine zwei Kachelfarben liegen im Farbton dicht beieinander' + (close.length ? `: ${close.map(([a, b]) => `${a.id}/${b.id}`).join(', ')}` : ''));
const lines = TILES.map((t) => (typeof t.sub === 'function' ? t.sub(START_STATE) : t.sub));
ok(lines.every((l) => l.length > 0 && l.length <= 20), `eine kurze Zeile je Kachel (höchstens 20 Zeichen; längste ${Math.max(...lines.map((l) => l.length))})`);
ok(TILES.every((t) => t.name.length <= 15), 'Kachelnamen passen in die Zeile des Handys (höchstens 15 Zeichen)');
ok(TILES.every((t) => READY_TILES.includes(t.id)) && READY_TILES.length === TILES.length, `jede der ${TILES.length} Kacheln hat eine Seite (kein „bald“ mehr)`);
ok(TILES.filter((t) => t.id !== 'hilfe').every((t) => !!t.soon), 'die acht Vorschau-Kacheln behalten ihren „bald“-Text für den Fall, dass eine Seite wegfällt');
const notices = TILES.filter((t) => t.soon).map((t) => TERMINAL.soon(t));
ok(notices.every((n) => n.length <= 76), `jeder Hinweis passt in zwei Terminal-Zeilen des Handys (längster ${Math.max(...notices.map((n) => n.length))} Zeichen)`);
ok(TILES.find((t) => t.id === 'skinshop')!.soon!.includes('Ansehen'), 'Skin-Shop: nur Ansicht, keine Bezahlung im Hinweis');

ok(CURRENCIES.map((c) => c.id).join() === 'punkte,kristalle' && START_STATE.punkte === 0 && START_STATE.kristalle === 0, 'zwei Währungen, Punkte und Kristalle, beide 0');
ok(CURRENCIES.every((c) => HEX.test(c.colour) && TERMINAL.currency(c).length <= 76), 'Währungen: Farbe und Hinweis');
ok(START_STATE.name === 'Blob' && START_STATE.level === 1 && START_STATE.blobs === 1, 'Profil: „Blob“, Stufe 1, ein Blob freigeschaltet');

ok(PLANETS.length >= 1 && PLANETS[0].open && planetTitle(PLANETS[0]) === 'Planet 1 · Moosmond', `Planet 1 ist offen: „${planetTitle(PLANETS[0])}“`);
ok(new Set(PLANETS.map((p) => p.id)).size === PLANETS.length && PLANETS.every((p) => [p.look.light, p.look.mid, p.look.dark, p.look.patch, p.look.crater, p.look.rim, p.look.spot, p.look.glow].every((c) => HEX.test(c))), 'Planeten: Kennungen und Farben');

for (const n of [1, 2, 9, 10, 11]) {
  const slots = Array.from({ length: n }, (_, i) => tileSlot(i, n));
  // every tile covers two grid rows (row and row + 1); no two tiles of a column share one
  const cells = slots.flatMap((s) => [`${s.col}/${s.row}`, `${s.col}/${s.row + 1}`]);
  const rows = Math.ceil(n / 2) * 2;
  const left = slots.filter((s) => s.col === 1), right = slots.filter((s) => s.col === 3);
  const top = (l: typeof slots) => (l.length ? Math.min(...l.map((s) => s.row)) - 1 : 0), foot = (l: typeof slots) => (l.length ? rows - Math.max(...l.map((s) => s.row + 1)) : 0);
  const centred = !right.length || Math.abs(top(right) - foot(right)) <= 0 && top(left) === 0 && foot(left) === 0;
  ok(new Set(cells).size === n * 2 && slots.every((s) => s.row >= 1 && s.row + 1 <= rows && s.rows === rows && (s.col === 1 || s.col === 3)) && left.length - right.length <= 1 && centred,
    `breiter Bildschirm: ${n} Kacheln, ${left.length} links und ${right.length} rechts, keine Lücke am Rand (die kürzere Spalte steht mittig)`);
}
ok(TILES.filter((_, i) => tileAlone(i, TILES.length)).map((t) => t.id).join() === 'hilfe' && !tileAlone(0, 10) && !tileAlone(9, 10), 'Handy: bei neun Kacheln nimmt die letzte („So spielst du“) die ganze Reihe, bei gerader Zahl keine');
ok(standStempel('2026-12-13T15:40:00.000Z') === 'Stand 13.12. 16:40' && standStempel('2026-07-01T05:07:00Z') === 'Stand 01.07. 07:07' && standStempel(undefined) === 'Stand: Entwicklung' && standStempel('kaputt') === 'Stand: Entwicklung', 'Stand-Stempel: Bauzeit in deutscher Zeit („Stand 13.12. 16:40“, auch Sommerzeit), ohne Bauzeit „Stand: Entwicklung“');

// ---------------------------------------------------------------- pictures
const art = { hero: 'data:image/png;base64,AAAA', species: { zwick: 'z', falter: 'data:image/png;base64,BBBB', panzer: 'p', spucker: 's', heiler: 'h' } } as unknown as Portraits;
const all = [...EXPECT.map((id) => TILE_ICON[id](art)), ...CURRENCIES.map((c) => CURRENCY_ICON[c.id]()), speaker(true), speaker(false), chevron('left'), chevron('right')];
ok(all.every((h) => (/^<svg\b/.test(h) && h.length > 60) || /^<img src="[^"]+" alt="">$/.test(h)), `alle ${all.length} Bilder und Zeichen sind da (Zeichnung oder Bild des Spiels)`);
const svgs = all.filter((h) => h.startsWith('<svg'));
ok(svgs.every((h) => (h.match(/<svg\b/g) ?? []).length === 1 && (h.match(/<\/svg>/g) ?? []).length === 1), 'jede Zeichnung ist ein geschlossenes Ganzes');
const gradientIds = svgs.flatMap((h) => [...h.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
ok(new Set(gradientIds).size === gradientIds.length, `keine Kennung doppelt in den Zeichnungen (${gradientIds.length})`);
ok(speaker(true) !== speaker(false), 'Ton an und Ton aus sehen verschieden aus');

const worlds = PLANETS.map((p) => planetMarkup(p));
ok(worlds.every((h) => h.includes('lob-planet') && h.includes('lob-ball') && h.includes('lob-surface') && h.includes('lob-shade')), 'Platzhalter-Planet: Kugel, Oberfläche, Licht');
ok(worlds.every((h) => !h.includes('NaN') && !h.includes('undefined') && h.length > 1500), 'Platzhalter-Planet: keine ungültigen Zahlen');
const planetIds = worlds.flatMap((h) => [...h.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
ok(new Set(planetIds).size === planetIds.length && planetMarkup(PLANETS[0]) !== planetMarkup(PLANETS[0]), 'Platzhalter-Planet: jede Kennung einmalig, auch bei erneutem Aufbau');
ok(planetMarkup({ ...PLANETS[0], look: { ...PLANETS[0].look, ring: null } }).includes('lob-ring') === false, 'Planet ohne Ring bekommt keinen');
// the surface is made of two equal squares that must join: nothing may touch the edge of a square
const surface = worlds[0].match(/<g>(.*?)<\/g><g transform="translate\(200 0\)">/s)?.[1] ?? '';
const xs = [...surface.matchAll(/\bcx="([\d.]+)"/g)].map((m) => Number(m[1]));
ok(xs.length > 20 && xs.every((x) => x > 1 && x < 199), `Oberfläche: ${xs.length} Flecken, keiner am Rand des Quadrats (Naht bleibt unsichtbar)`);

// ---------------------------------------------------------------- lobby.css
const css = read('src/ui/lobby.css');
const style = read('src/ui/style.css');
const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
const depth = [...stripped].reduce((n, c) => n + (c === '{' ? 1 : c === '}' ? -1 : 0), 0);
ok(depth === 0 && (stripped.match(/\(/g) ?? []).length === (stripped.match(/\)/g) ?? []).length, 'lobby.css: Klammern gehen auf');

const defined = new Set([...(stripped + style).matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]));
const usedAnim = new Set<string>();
for (const m of stripped.matchAll(/(?:^|[;{\s])animation(?:-name)?\s*:\s*([^;}]+)/g)) {
  for (const part of m[1].split(/,(?![^(]*\))/)) {
    const name = part.trim().split(/\s+/).find((w) => /^[a-z][\w-]*$/i.test(w) && !/^(infinite|alternate|alternate-reverse|reverse|normal|forwards|backwards|both|none|ease|ease-in|ease-out|ease-in-out|linear|steps|paused|running)$/.test(w) && !/^[\d.]+m?s$/.test(w));
    if (name) usedAnim.add(name);
  }
}
const missingAnim = [...usedAnim].filter((n) => !defined.has(n));
ok(usedAnim.size >= 15 && missingAnim.length === 0, `lobby.css: alle ${usedAnim.size} benutzten Animationen sind definiert` + (missingAnim.length ? ` – fehlt: ${missingAnim.join(', ')}` : ''));

const setVars = new Set([...(stripped + style).matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
// set by the code in lobby.ts / lobbyplanet.ts through style attributes
for (const v of ['--c', '--i', '--col', '--row', '--rows', '--tone', '--dir', '--p-light', '--p-mid', '--p-dark', '--p-glow']) setVars.add(v);
const usedVars = new Set([...stripped.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]));
const missingVars = [...usedVars].filter((v) => !setVars.has(v));
ok(missingVars.length === 0, `lobby.css: alle ${usedVars.size} benutzten Variablen sind irgendwo gesetzt` + (missingVars.length ? ` – fehlt: ${missingVars.join(', ')}` : ''));

// what runs in a loop (infinite) may only change transform, translate, scale, opacity; the same goes for every keyframe of the lobby
const MOVES = new Set(['transform', 'translate', 'scale', 'opacity']);
const frames = [...stripped.matchAll(/@keyframes\s+(lob-[\w-]+)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)].map((m) => ({ name: m[1], props: new Set([...m[2].matchAll(/([\w-]+)\s*:/g)].map((p) => p[1])) }));
const heavy = frames.filter((f) => [...f.props].some((p) => !MOVES.has(p)));
ok(frames.length >= 20 && heavy.length === 0, `lobby.css: alle ${frames.length} Bewegungen ändern nur transform / translate / scale / opacity` + (heavy.length ? ` – anders: ${heavy.map((f) => `${f.name} (${[...f.props].filter((p) => !MOVES.has(p)).join(', ')})`).join('; ')}` : ''));
const looped = [...stripped.matchAll(/animation\s*:[^;}]*\binfinite\b[^;}]*/g)].length;
ok(looped > 0 && looped <= 16, `lobby.css: ${looped} Dauerschleifen (sparsam: höchstens 16 Stellen)`);
ok(!/animation[^;}]*\b(width|height|top|left|box-shadow|filter)\b/.test(stripped.replace(/translate[XY]?\([^)]*\)/g, '')), 'lobby.css: keine Schleife über Größe, Ort, Schatten oder Filter');
// what a click tool (tools/shot.mjs waits until its target holds still) or a finger aims at must not move forever by itself: only the faces and pictures inside may
const rules = [...stripped.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
const aimed = ['.lob-go', '.lob-tile', '.lob-orb', '.lob-arrow', '.lob-cur'];
const restless = rules.filter((r) => /\binfinite\b/.test(r.body) && r.sel.split(',').some((x) => aimed.includes(x.trim().replace(/^\.overlay\.lobby(\.quick)?\s+/, ''))));
ok(rules.length > 100 && restless.length === 0, 'lobby.css: Knöpfe und Kacheln selbst stehen still (nur ihr Inneres bewegt sich endlos), damit Werkzeug-Szenen sie anklicken können' + (restless.length ? ` – unruhig: ${restless.map((r) => r.sel).join('; ')}` : ''));
ok(/\.lob-go-face \{[^}]*animation: lob-breathe/.test(stripped), 'lobby.css: das Atmen des Starten-Knopfs liegt auf seiner Fläche');
ok(/prefers-reduced-motion/.test(css), 'lobby.css: wer wenig Bewegung wünscht, bekommt keine Schleifen');
ok(/backdrop-filter/.test(css) && /@media \(hover: hover\) and \(pointer: fine\)\s*\{\s*\.lob-bg \{[^}]*backdrop-filter/.test(stripped), 'lobby.css: die Unschärfe hinter der Lobby nur für Maus und Schreibtisch (nicht auf dem Handy)');

// every class the code writes has a style, and every style belongs to something the code writes
const sources = ['src/ui/lobby.ts', 'src/ui/lobby3d.ts', 'src/ui/lobbyplanet.ts', 'src/ui/lobbyicons.ts', 'src/ui/lobbydata.ts'].map(read).join('\n');
const usedClasses = new Set([...sources.matchAll(/\blob-[a-z][\w-]*/g)].map((m) => m[0]));
const styledClasses = new Set([...stripped.matchAll(/\.(lob-[a-z][\w-]*)/g)].map((m) => m[1]));
const unstyled = [...usedClasses].filter((c) => !styledClasses.has(c) && !defined.has(c));
const dead = [...styledClasses].filter((c) => !usedClasses.has(c));
ok(unstyled.length === 0 && dead.length === 0, `lobby.css: ${usedClasses.size} Klassen im Code, alle gestaltet, keine tote Gestaltung` + (unstyled.length ? ` – ohne Stil: ${unstyled.join(', ')}` : '') + (dead.length ? ` – ohne Verwendung: ${dead.join(', ')}` : ''));

// ---------------------------------------------------------------- the code around it
const lobby = read('src/ui/lobby.ts');
const hud = read('src/ui/hud.ts');
const gm = read('src/ui/gm.ts');
ok(/if \(!canStart\(this\.planet\)\)[\s\S]*?openStartwahl\(root,[\s\S]*?weiter: [\s\S]*?openHeldenwahl\(root,[\s\S]*?d\.hooks\.start\(\)/.test(lobby),
  'lobby.ts: Planet prüfen → Stationsauswahl → Weiter → Heldenwahl → Start');
ok((lobby.match(/\bdata-go\b/g) ?? []).length >= 2 && !lobby.includes('data-werk') && !/werkstatt/.test(lobby) && (lobby.match(/data-gm-hold/g) ?? []).length >= 3 && !/data-x\b/.test(lobby.replace(/\/\/.*$/gm, '')), 'lobby.ts: Starten trägt data-go, die Marke data-gm-hold (verstecktes langes Drücken), keine Werkstatt, kein data-x');
ok(/data-werk\b/.test(gm) && /data-gm="werkstatt"/.test(gm), 'gm.ts: der Knopf „Monster-Regler“ trägt data-werk (Szenen der Werkzeuge kommen so in die Werkstatt)');
ok(/__BUILD_TIME__/.test(read('vite.config.ts')) && /declare const __BUILD_TIME__: string/.test(read('src/env.d.ts')) && /data-stamp/.test(lobby), 'Stand-Stempel: vite schreibt die Bauzeit ein (define), TypeScript kennt sie, die Lobby zeigt sie unten');
ok(/title\(back = false\)/.test(hud) && /this\.lobby\.mount\(/.test(hud) && /Lobby\b/.test(hud), 'hud.ts: title() öffnet die Lobby');
ok(/data-lobby/.test(hud) && /Zurück zur Lobby/.test(hud) && /this\.h\.lobby\(\)/.test(hud), 'hud.ts: Endblatt hat „Zurück zur Lobby“');
ok(/dataset\.fromLobby/.test(hud) && (hud.match(/o\.dataset\.fromLobby = '1'/g) ?? []).length === 7 && (hud.match(/o\.dataset\.fromLobby = 'gm'/g) ?? []).length >= 2 && [...hud.matchAll(/private (gm[A-Z]\w*)\(\) \{\s*\n\s*const o = this\.open\([^\n]*\n\s*o\.dataset\.fromLobby = '(\w+)'/g)].every((m) => (m[1] === 'gmCode' || m[1] === 'gmArea') === (m[2] === '1')), 'hud.ts: Einstellungen, Hilfe, Vorschau-Seiten, Archiv, Evolution, Code-Blatt und Game-Master-Bereich kehren in die Lobby zurück, die Werkstatt und jede GM-Seite (Begegnungen, Kampfanalyse …) in den Game-Master-Bereich');
ok(!/data-a="species"/.test(hud) && !/'species'/.test(hud) && !/workshop\(false\)|workshop\(true\)/.test(hud) && (hud.match(/this\.workshop\(\)/g) ?? []).length === 1, 'hud.ts: kein Knopf „Arten“ im Spiel, die Werkstatt öffnet nur noch der Game-Master-Bereich');
ok(/try \{\s*this\.unmount = this\.lobby\.mount\(o, back\);\s*\} catch/.test(hud) && /lobbyFallback/.test(hud), 'hud.ts: title() fängt Fehler der Lobby ab (ein schlichtes „Starten“ steht dann da)');
ok(/lobby: \(planet\) => this\.toLobby\(planet\)/.test(read('src/game/game.ts')), 'game.ts: Lobby-Aufruf reicht die optionale Planetenauswahl weiter');

console.log(bad ? `\n${bad} Prüfung(en) nicht bestanden` : '\nLobby: alles in Ordnung');
process.exit(bad ? 1 : 0);
