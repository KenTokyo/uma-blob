/** The preview pages of the start lobby without a browser (src/ui/lobbyseiten.ts, src/ui/seiten/*.ts, src/ui/lobbyseiten.css):
 *  - every tile has an action and none carries the "bald" sign any more (the eight preview tiles ask `hooks.page`, the help keeps its sheet; the alien
 *    workshop is no tile any more, it lives in the game master's area)
 *  - every page builds as clean markup: name, sentence, "Das kommt hier hin", the "Vorschau" tag and the "kommt bald" sign, the way back on top and at the foot,
 *    and no button in the sketch (it must not pretend that something works)
 *  - what each page promises: the own blob and locked places, the six real species with dashes, example names, six locked badges, a tree of locked knots,
 *    example values with prices in points, look cards with prices in crystals and no money, no payment words anywhere
 *  - lobbyseiten.css: braces, animations, variables, classes (all styled, none dead), loops only over transform / opacity, buttons stand still
 *  - run for real on the small browser stand-in (tools/minidom.mts): the HUD opens each page over the lobby (lobby stopped, nothing paused), every way back
 *    (button on top, button at the foot, tap beside the page, Esc) brings the lobby back, a dimmed part only ticks and shakes, nothing stays open or listening
 * How it looks is judged on the screen by the owner. */
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { FakeEl, FakeEvent, installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (!cond) bad++; };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: true });
const { clock } = dom;

const { Lobby } = await import('../src/ui/lobby.ts');
const { Hud } = await import('../src/ui/hud.ts');
const { TILES, READY_TILES, PLANETS } = await import('../src/ui/lobbydata.ts');
const { SEITEN, SEITEN_IDS, isSeite, seitenHtml } = await import('../src/ui/lobbyseiten.ts');
const { BASE_SPECIES, PARTS } = await import('../src/game/data.ts');
const { BLOB_PLACES } = await import('../src/ui/seiten/blobs.ts');
const { UMA_COLUMNS, UMA_SPECIES } = await import('../src/ui/seiten/uma.ts');
const { BADGES } = await import('../src/ui/seiten/erfolge.ts');
const { BRANCHES } = await import('../src/ui/seiten/talente.ts');
const { PUNKTE_ITEMS } = await import('../src/ui/seiten/punkteshop.ts');
const { SKINS } = await import('../src/ui/seiten/skinshop.ts');
const { FRIEND_ROWS } = await import('../src/ui/seiten/freunde.ts');
const { RANK_ROWS } = await import('../src/ui/seiten/rangliste.ts');

const art = {
  hero: 'hero.png', heroWith: () => 'hero2.png', speciesWith: () => 'sp.png',
  species: { zwick: 'z.png', falter: 'f.png', panzer: 'p.png', spucker: 's.png', heiler: 'h.png', nippel: 'n.png' },
};
const state = { name: 'Zora <b>', level: 4, blobs: 1, punkte: 12345, kristalle: 8 };
const EIGHT = ['blobs', 'uma', 'freunde', 'rangliste', 'erfolge', 'talente', 'punkteshop', 'skinshop'] as const;
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;
const stageOf = (html: string) => html.match(/<div class="pg-stage"[^>]*>([\s\S]*?)<\/div>\s*<b class="pg-sign"/)?.[1] ?? '';
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ');

// ---------------------------------------------------------------- the list
ok(SEITEN_IDS.length === 8 && EIGHT.every((id) => isSeite(id) && SEITEN[id].id === id), 'acht Vorschau-Seiten, jede unter ihrer Kennung: ' + SEITEN_IDS.join(', '));
ok(!isSeite('werkstatt') && !isSeite('hilfe') && !isSeite('toString'), 'Hilfe hat keine Vorschau-Seite (sie öffnet ihr echtes Blatt), eine Werkstatt-Seite gibt es nicht');
ok(TILES.every((t) => READY_TILES.includes(t.id)) && TILES.filter((t) => isSeite(t.id)).length === 8, 'jede Kachel steht in READY_TILES, acht davon führen auf eine Vorschau-Seite');
ok(SEITEN_IDS.every((id) => SEITEN[id].lead.length > 20 && SEITEN[id].lead.length <= 90), 'jede Seite hat einen Satz (20 bis 90 Zeichen)');
ok(SEITEN_IDS.every((id) => SEITEN[id].coming.length >= 3 && SEITEN[id].coming.length <= 4 && SEITEN[id].coming.every((c) => c.length > 8 && c.length <= 70)), 'jede Seite sagt in drei bis vier kurzen Punkten, was hier hinkommt');

// ---------------------------------------------------------------- every page as markup
const pages = Object.fromEntries(SEITEN_IDS.map((id) => [id, seitenHtml(id, { art: art as never, state })])) as Record<(typeof EIGHT)[number], string>;
for (const id of SEITEN_IDS) {
  const h = pages[id], tile = TILES.find((t) => t.id === id)!, t = text(h);
  ok(h.includes(`<h1 id="pg-title">${tile.name}</h1>`) && h.includes(`--c:${tile.colour}`) && t.includes(SEITEN[id].lead), `${tile.name}: Name im Kopf, Farbe der Kachel als Akzent, Satz`);
  ok(h.includes('Das kommt hier hin') && SEITEN[id].coming.every((c) => t.includes(c)), `${tile.name}: „Das kommt hier hin“ mit allen Punkten`);
  ok(h.includes('Vorschau</span>') && h.includes('>kommt bald</b>') && h.includes('class="pg-stage"') && h.includes('aria-label="Vorschau: '), `${tile.name}: Ausblick klar als Vorschau markiert (Etikett und Schild „kommt bald“)`);
  ok(count(h, /<button[^>]*data-back/g) === 2 && /class="pg-back"/.test(h) && /class="pg-down"/.test(h) && h.indexOf('pg-back') < h.indexOf('pg-card') && h.indexOf('pg-down') > h.indexOf('pg-view'), `${tile.name}: „Zurück in die Lobby“ oben und unten`);
  ok(!/<(button|a|input|select|textarea|form)\b/.test(stageOf(h)) && !/\bon[a-z]+=|data-x\b|href=/.test(h), `${tile.name}: im Ausblick kein Knopf, Link oder Feld, nichts, das so tut, als ginge etwas`);
  ok(!/undefined|NaN|\[object|null/.test(h) && !/<b>\s*<\/b>/.test(h), `${tile.name}: keine ungültigen Werte im Markup`);
  const ids = [...h.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  ok(new Set(ids).size === ids.length, `${tile.name}: keine Kennung doppelt (${ids.length})`);
  ok(!/€|\bEuro|\bEUR\b|\bUSD\b|\$|kauf|bezahl|zahlung|echtgeld|\babo\b|\bkosten/i.test(t), `${tile.name}: kein Geld, keine Bezahl- oder Kauf-Wörter`);
  ok(count(h, /<svg\b/g) === count(h, /<\/svg>/g), `${tile.name}: jede Zeichnung ist geschlossen`);
}
ok(new Set(SEITEN_IDS.map((id) => pages[id])).size === 8, 'jede Seite sieht anders aus (acht verschiedene Seiten)');

// ---------------------------------------------------------------- what each page promises
{
  const h = pages.blobs, s = stageOf(h);
  ok(s.includes('src="hero.png"') && text(s).includes('Zora <b>') && text(s).includes('freigeschaltet') && !s.includes('<b>Zora <b></b>'), 'Blobs: der eigene Blob (Bild des Spiels, Name als Text) steht als „freigeschaltet“ da');
  ok(count(s, /class="pg-blob shut"/g) === BLOB_PLACES && BLOB_PLACES >= 3 && BLOB_PLACES <= 4 && count(s, /class="pg-pic sil"/g) === BLOB_PLACES && count(s, /pg-lockbadge/g) === BLOB_PLACES, `Blobs: ${BLOB_PLACES} gesperrte Silhouetten-Plätze mit Schloss`);
  ok(count(s, /data-ghost/g) === BLOB_PLACES, 'Blobs: nur die leeren Plätze sind abgeblendet, der eigene Blob nicht');
}
{
  const s = stageOf(pages.uma), t = text(s);
  ok(UMA_SPECIES.length === 6 && UMA_SPECIES.includes('nippel') && UMA_COLUMNS.join(' · ') === 'Getroffen · Besiegt · Fundort · Mutationen', 'UMA-Dex: Spaltenköpfe „Getroffen · Besiegt · Fundort · Mutationen“, sechs Arten (mit dem Nippelzwicker)');
  ok(UMA_SPECIES.every((sp) => s.includes(`src="${(art.species as Record<string, string>)[sp]}"`) && t.includes(BASE_SPECIES[sp].name)), 'UMA-Dex: jede der sechs echten Arten mit Bild und Namen aus dem Spiel');
  ok(count(s, /class="pg-alien"/g) === 6 && count(s, new RegExp(`<b>${PLANETS[0].name}</b>`, 'g')) === 6, 'UMA-Dex: Fundort „Moosmond“ bei allen sechs (wahr: dort leben sie)');
  ok(UMA_SPECIES.every((sp) => t.includes(PARTS[BASE_SPECIES[sp].gives].name)) && count(s, /class="pg-chip"/g) === 6, 'UMA-Dex: Mutation = das Beute-Teil der Art aus data.ts');
  const counters = [...s.matchAll(/<small>(Getroffen|Besiegt)<\/small><b>(.*?)<\/b>/g)];
  ok(counters.length === 12 && counters.every((m) => !/\d/.test(text(m[2])) && m[2].includes('–')), 'UMA-Dex: „Getroffen“ und „Besiegt“ zeigen Striche statt Zahlen');
  ok(count(pages.uma, /class="pg-uma-head" aria-hidden/g) === 1 && UMA_COLUMNS.every((c) => count(s, new RegExp(`<small>${c}</small>`, 'g')) === 6), 'UMA-Dex: Spaltenköpfe oben (breit) und an jedem Feld (Handy)');
}
{
  const s = stageOf(pages.freunde), t = text(s), n = text(pages.freunde);
  ok(count(s, /class="pg-person"/g) === FRIEND_ROWS && t.includes('Freund 1') && t.includes('Freund 3') && count(s, /Beispiel/g) === FRIEND_ROWS, `Freunde: ${FRIEND_ROWS} Beispielzeilen („Freund 1 …“), jede als Beispiel gekennzeichnet`);
  ok(n.includes('Anmeldung'), 'Freunde: Hinweis, dass später eine Anmeldung kommt');
}
{
  const s = stageOf(pages.rangliste), t = text(s), n = text(pages.rangliste);
  ok(count(s, /class="pg-rank place\d"/g) === RANK_ROWS && t.includes('Spieler 1') && count(s, /Beispiel/g) === RANK_ROWS && t.includes('Zora <b> (du)'), `Rangliste: ${RANK_ROWS} Beispielplätze mit erfundenen Namen und die eigene Zeile`);
  ok(n.includes('Anmeldung') && s.startsWith('<ol class="pg-ranks">'), 'Rangliste: Hinweis auf die spätere Anmeldung, eine geordnete Liste');
}
{
  const s = stageOf(pages.erfolge), t = text(s);
  ok(BADGES.length === 6 && count(s, /class="pg-badge"/g) === 6 && count(s, /pg-lockbadge/g) === 6, 'Erfolge: sechs gesperrte Abzeichen mit Schloss');
  ok(['Erste Landung', 'Fünf Käfer besiegt', 'Geteilt und gewonnen'].every((n) => t.includes(n)) && new Set(BADGES.map((b) => b.name)).size === 6 && BADGES.every((b) => b.text.endsWith('.')), 'Erfolge: Namen, die zum Spiel passen (Erste Landung, Fünf Käfer besiegt, Geteilt und gewonnen …), je ein Satz');
}
{
  const s = stageOf(pages.talente);
  const knots = count(s, /class="pg-knot/g), paths = count(s, /<path d="M[\d. L]+" style="--b:/g);
  ok(knots === 1 + BRANCHES.reduce((n, b) => n + b.knots.length, 0) && count(s, /pg-lockbadge/g) === knots && paths === BRANCHES.length, `Talentbaum: ${knots} gesperrte Knoten (Wurzel und drei Äste) mit ${paths} Linien`);
  const pts = [{ x: 50, y: 87 }, ...BRANCHES.flatMap((b) => b.knots.map(([x, y]) => ({ x, y })))];
  const near = pts.flatMap((a, i) => pts.slice(i + 1).map((b) => Math.hypot(a.x - b.x, (a.y - b.y) * 1.05))).filter((d) => d < 16);
  ok(pts.every((p) => p.x > 8 && p.x < 92 && p.y > 8 && p.y < 92) && near.length === 0, 'Talentbaum: alle Knoten liegen im Bild und keiner berührt den anderen');
  ok(/viewBox="0 0 100 100" preserveAspectRatio="none"/.test(s) && count(s, /<li style="--b:/g) === 3, 'Talentbaum: Linien in einem Bild von 100 × 100, drei Äste in der Zeile darunter erklärt');
}
{
  const s = stageOf(pages.punkteshop), t = text(s);
  ok(PUNKTE_ITEMS.length >= 3 && PUNKTE_ITEMS.length <= 4 && ['Leben', 'Schaden', 'Tempo'].every((n) => PUNKTE_ITEMS.some((i) => i.name === n)) && count(s, /class="pg-item"/g) === PUNKTE_ITEMS.length, `Punkte-Shop: ${PUNKTE_ITEMS.length} Beispielwerte (Leben, Schaden, Tempo …)`);
  ok(PUNKTE_ITEMS.every((i) => Number.isInteger(i.price) && i.price > 0) && count(s, /<small>Punkte<\/small>/g) === PUNKTE_ITEMS.length && count(s, /data-ghost/g) === PUNKTE_ITEMS.length, 'Punkte-Shop: jeder Preis in Punkten, jede Zeile abgeblendet');
  ok(t.includes('Dein Stand: 12.345 Punkte') && count(s, /Beispiel/g) === PUNKTE_ITEMS.length, 'Punkte-Shop: der echte Punktestand (mit Tausenderpunkt), die Werte als Beispiel gekennzeichnet');
}
{
  const s = stageOf(pages.skinshop), t = text(s), n = text(pages.skinshop);
  ok(SKINS.length >= 3 && SKINS.length <= 4 && count(s, /class="pg-skin"/g) === SKINS.length && count(s, /src="hero\.png"/g) === SKINS.length && new Set(SKINS.map((k) => k.turn)).size === SKINS.length, `Skin-Shop: ${SKINS.length} Look-Karten, das Blob-Bild jeweils in anderer Farbe getönt`);
  ok(count(s, /<small>Kristalle<\/small>/g) === SKINS.length && SKINS.every((k) => Number.isInteger(k.crystals) && k.crystals > 0) && t.includes('Dein Stand: 8 Kristalle'), 'Skin-Shop: Preise in Kristallen, der echte Stand');
  ok(n.includes('Nur zum Ansehen') && !/<(button|a|input|form)\b/.test(pages.skinshop.replace(/<button[^>]*data-back[\s\S]*?<\/button>/g, '')), 'Skin-Shop: „Nur zum Ansehen“, keinerlei Knopf oder Feld außer dem Weg zurück');
}
{
  // a name from the player never becomes markup
  ok(SEITEN_IDS.every((id) => !pages[id].includes('<b>Zora <b>')) && pages.blobs.includes('Zora &lt;b&gt;') && pages.rangliste.includes('Zora &lt;b&gt; (du)'), 'Namen des Spielers kommen nur als Text auf die Seite');
}

// ---------------------------------------------------------------- lobbyseiten.css
const css = read('src/ui/lobbyseiten.css'), lobbyCss = read('src/ui/lobby.css'), style = read('src/ui/style.css');
const strip = (c: string) => c.replace(/\/\*[\s\S]*?\*\//g, '');
const stripped = strip(css);
ok([...stripped].reduce((n, c) => n + (c === '{' ? 1 : c === '}' ? -1 : 0), 0) === 0 && count(stripped, /\(/g) === count(stripped, /\)/g), 'lobbyseiten.css: Klammern gehen auf');
const defined = new Set([...(stripped + strip(lobbyCss) + strip(style)).matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]));
const KEYWORDS = /^(infinite|alternate|alternate-reverse|reverse|normal|forwards|backwards|both|none|ease|ease-in|ease-out|ease-in-out|linear|steps|paused|running)$/;
const usedAnim = new Set<string>();
for (const m of stripped.matchAll(/(?:^|[;{\s])animation(?:-name)?\s*:\s*([^;}]+)/g)) {
  for (const part of m[1].split(/,(?![^(]*\))/)) {
    const name = part.trim().split(/\s+/).find((w) => /^[a-z][\w-]*$/i.test(w) && !KEYWORDS.test(w) && !/^[\d.]+m?s$/.test(w));
    if (name) usedAnim.add(name);
  }
}
const missingAnim = [...usedAnim].filter((a) => !defined.has(a));
ok(usedAnim.size >= 8 && missingAnim.length === 0, `lobbyseiten.css: alle ${usedAnim.size} benutzten Animationen sind definiert (die der Lobby)` + (missingAnim.length ? ` – fehlt: ${missingAnim.join(', ')}` : ''));
const setVars = new Set([...(stripped + strip(lobbyCss) + strip(style)).matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
for (const v of ['--c', '--i', '--b', '--t', '--p', '--l']) setVars.add(v); // set by the pages through style attributes
const missingVars = [...new Set([...stripped.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]))].filter((v) => !setVars.has(v));
ok(missingVars.length === 0, 'lobbyseiten.css: alle benutzten Variablen sind irgendwo gesetzt' + (missingVars.length ? ` – fehlt: ${missingVars.join(', ')}` : ''));
const looped = [...stripped.matchAll(/animation\s*:[^;}]*\binfinite\b[^;}]*/g)];
const MOVES = new Set(['transform', 'translate', 'scale', 'opacity']);
const loopNames = new Set(looped.flatMap((m) => [...m[0].matchAll(/\b(lob-[\w-]+)/g)].map((x) => x[1])));
const loopFrames = [...strip(lobbyCss).matchAll(/@keyframes\s+(lob-[\w-]+)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)].filter((m) => loopNames.has(m[1]));
ok(looped.length > 0 && looped.length <= 8 && loopFrames.length === loopNames.size && loopFrames.every((m) => [...m[2].matchAll(/([\w-]+)\s*:/g)].every((p) => MOVES.has(p[1]))), `lobbyseiten.css: ${looped.length} Dauerschleifen (höchstens 8), alle nur über transform / translate / scale / opacity (${[...loopNames].join(', ')})`);
const rules = [...stripped.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
const aimed = ['.pg-back', '.pg-down', '.pg-pill', '.pg-badge', '.pg-blob', '.pg-alien', '[data-ghost]'];
const restless = rules.filter((r) => /\binfinite\b/.test(r.body) && r.sel.split(',').some((x) => aimed.includes(x.trim().replace(/^\.overlay\.seite\s+/, ''))));
ok(rules.length > 100 && restless.length === 0, 'lobbyseiten.css: Knöpfe und tippbare Teile stehen still (nur Kopf-Symbol, LEDs, Strich und Lichtstreifen bewegen sich endlos)');
ok(/prefers-reduced-motion/.test(css) && /\.overlay\.seite\.leave \{[^}]*lob-fade-out/.test(stripped), 'lobbyseiten.css: wenig Bewegung wird respektiert, die Seite blendet beim Gehen aus');
ok(/@media \(hover: hover\) and \(pointer: fine\)\s*\{\s*\.pg-bg \{[^}]*backdrop-filter/.test(stripped) && !/\.pg-(?!bg)[\w-]*\s*\{[^}]*backdrop-filter/.test(stripped), 'lobbyseiten.css: Unschärfe nur hinter der Seite und nur für Maus und Schreibtisch');
const sources = ['src/ui/lobbyseiten.ts', ...EIGHT.map((id) => `src/ui/seiten/${id === 'talente' ? 'talente' : id}.ts`), 'src/ui/seiten/rahmen.ts'].map(read).join('\n');
const usedClasses = new Set([...sources.matchAll(/\bpg-[a-z][\w-]*/g)].map((m) => m[0]));
const styledClasses = new Set([...stripped.matchAll(/\.(pg-[a-z][\w-]*)/g)].map((m) => m[1]));
const unstyled = [...usedClasses].filter((c) => !styledClasses.has(c));
const dead = [...styledClasses].filter((c) => !usedClasses.has(c));
ok(unstyled.length === 0 && dead.length === 0, `lobbyseiten.css: ${usedClasses.size} Klassen im Code, alle gestaltet, keine tote Gestaltung` + (unstyled.length ? ` – ohne Stil: ${unstyled.join(', ')}` : '') + (dead.length ? ` – ohne Verwendung: ${dead.join(', ')}` : ''));
ok(/\.pg-top \{[^}]*position: sticky/.test(stripped) && /\.pg-body \{[^}]*overflow-y: auto/.test(stripped) && /@media \(min-width: 880px\) and \(min-height: 560px\)/.test(stripped) && /clamp\(9\.5px, min\(2\.67vw/.test(stripped), 'lobbyseiten.css: Handy-Hochformat scrollt, der Weg zurück bleibt oben haften, breite Bildschirme eine eigene Anordnung, Grundgröße wie die Lobby');

// ---------------------------------------------------------------- run for real: the lobby asks for the pages
const audio = {
  sfxOn: true, musicOn: false, context: null as null | { state: string }, unlocked: 0,
  played: [] as (string | number)[][],
  play(name: string, ...r: number[]) { this.played.push([name, ...r]); },
  setSfx() {}, setMusic() {}, unlock() { this.unlocked++; this.context = { state: 'running' }; },
};
const fxCalls: { name: string; args: unknown[] }[] = [];
const fx = new Proxy({}, { get: (_t, name: string) => (...args: unknown[]) => { fxCalls.push({ name, args }); } });
const asked: string[] = [];
const lobby = new Lobby({ audio: audio as never, fx: fx as never, art: art as never, hooks: { start() {}, gm: () => asked.push('gm'), settings() {}, help: () => asked.push('help'), page: (id) => asked.push(id) } });
const root = new FakeEl('div'); root.className = 'overlay lobby'; dom.body.appendChild(root);
const stopLobby = lobby.mount(root, true);
ok(TILES.every((t) => !root.querySelector(`[data-tile="${t.id}"]`)!.classList.contains('soon')) && root.querySelectorAll('.soon').length === 0, 'Lobby: keine Kachel trägt mehr „bald“');
for (const t of TILES) root.querySelector(`[data-tile="${t.id}"]`)!.click();
ok(TILES.length === 9 && asked.join() === [...TILES.map((t) => (t.id === 'hilfe' ? 'help' : t.id))].join(), 'Lobby: jede der neun Kacheln hat eine Aktion (acht Seiten, Hilfe), jede ruft ihre eigene, keine den Game Master');
ok(lobby.player.name === 'Blob' && lobby.player === (lobby as unknown as { state: unknown }).state, 'Lobby: die Seiten lesen Name und Stand aus dem Spieler der Lobby');
stopLobby(); clock.tick(100000);

// ---------------------------------------------------------------- run for real: the HUD around it
const app = new FakeEl('div'); dom.body.appendChild(app);
const hudRoot = new FakeEl('div'); app.appendChild(hudRoot);
const events: string[] = [];
const handlers = { start: () => events.push('start'), heal() {}, split() {}, command() {}, pause: (on: boolean) => events.push(`pause:${on}`), speed() {}, restart() {}, quality() {}, lobby() {} };
const hud = Object.create(Hud.prototype) as Record<string, unknown> & InstanceType<typeof Hud>;
const priv = hud as unknown as Record<string, unknown>;
Object.assign(priv, { root: hudRoot, fx, audio, art, h: handlers, overlay: null, unmount: null, sim: undefined, refs: {}, buildKey: '' });
priv.lobby = new Lobby({
  audio: audio as never, fx: fx as never, art: art as never,
  hooks: {
    start: () => { (hud as unknown as { close(r: boolean): void }).close(false); handlers.start(); },
    gm: () => (priv.gm as () => void).call(hud),
    settings: () => (priv.settings as (b: boolean) => void).call(hud, true),
    help: () => (priv.help as () => void).call(hud),
    page: (id) => (priv.page as (id: string) => void).call(hud, id),
  },
});
hud.lobby.setProfile({ name: 'Zora', level: 3 });
hud.lobby.setWallet({ punkte: 70, kristalle: 5 });
const live = () => app.children.filter((c) => c.classList.contains('overlay') && !c.classList.contains('leave'));
const lobbyOverlay = () => live().find((c) => c.classList.contains('lobby'));
const pageOverlay = () => live().find((c) => c.classList.contains('seite'));
const settle = () => clock.tick(4500);
const quiet = () => dom.windowListeners('keydown') === 1;

hud.title(); settle();
ok(!!lobbyOverlay() && hud.lobby.isOpen && quiet(), 'HUD: die Lobby steht (eine Tastenbelegung)');
hud.lobby.setProfile({ name: 'Zora', level: 3 });

/** the ways back; each one starts a fresh visit */
const WAYS: [string, (p: FakeEl) => void][] = [
  ['Knopf oben', (p) => p.querySelector('.pg-back')!.click()],
  ['Knopf unten', (p) => p.querySelector('.pg-down')!.click()],
  ['Esc', () => dom.press('Escape')],
  ['Tippen daneben', (p) => p.querySelector('[data-body]')!.click()],
  ['Tippen auf den Rand der Seite', (p) => p.click()],
];
let visit = 0;
for (const id of SEITEN_IDS) {
  const tile = TILES.find((t) => t.id === id)!;
  const [way, go] = WAYS[visit++ % WAYS.length];
  events.length = 0; audio.played.length = 0;
  const from = lobbyOverlay()!;
  from.querySelector(`[data-tile="${id}"]`)!.click();
  const page = pageOverlay();
  ok(!!page && page.dataset.fromLobby === '1' && page.dataset.seite === id && page.classList.contains('overlay') && page.querySelector('h1')!.textContent === tile.name, `${tile.name}: Kachel öffnet ihre Seite über der Lobby (fromLobby)`);
  ok(!hud.lobby.isOpen && from.classList.contains('leave') && from.classList.contains('swap') && !events.includes('pause:true') && hud.blocked, `${tile.name}: die Lobby ist beendet (der 3D-Planet wird dort geparkt), das Spiel dahinter wird nicht angehalten`);
  ok(dom.windowListeners('keydown') === 1 && audio.played.some((p) => p[0] === 'reveal') && audio.played.some((p) => p[0] === 'tap'), `${tile.name}: nur die Seite lauscht auf Tasten, sie klingt mit vorhandenen Klängen (tap, reveal)`);
  ok(page!.querySelectorAll('[data-back]').length === 2 && page!.querySelectorAll('.pg-stage button').length === 0, `${tile.name}: zwei Wege zurück, im Ausblick kein Knopf`);
  clock.tick(400);
  ok(fxCalls.some((c) => c.name === 'trace' && c.args[5] === 'overlay') && fxCalls.some((c) => c.name === 'flare' && c.args[5] === 'overlay'), `${tile.name}: Lichtring und Aufleuchten hängen am Etikett „overlay“ (gehen mit der Seite)`);

  // a tap on a dimmed part only ticks and shakes; a tap on the head does nothing
  const ghostEl = page!.querySelector('[data-ghost]');
  if (ghostEl) {
    const n = audio.played.length;
    ghostEl.click();
    ok(audio.played.length === n + 1 && audio.played[n][0] === 'tap' && audio.played[n][2] === 0.62 && ghostEl.classList.contains('nope') && pageOverlay() === page, `${tile.name}: ein abgeblendeter Teil antwortet nur mit einem dumpfen Ticken und Wackeln, die Seite bleibt`);
  }
  page!.querySelector('h1')!.click(); page!.querySelector('.pg-head')!.click();
  ok(pageOverlay() === page && !lobbyOverlay(), `${tile.name}: ein Tipp auf den Kopf lässt die Seite stehen`);
  dom.press('Escape', new FakeEl('input'));
  dom.press('Enter');
  ok(pageOverlay() === page, `${tile.name}: Esc in einem fremden Feld (KI-Chat) und andere Tasten tun nichts`);

  go(page!);
  const back = lobbyOverlay();
  ok(!!back && back.classList.contains('quick') && hud.lobby.isOpen && !pageOverlay() && page!.classList.contains('leave') && !events.includes('start'), `${tile.name}: Weg zurück „${way}“ bringt die Lobby wieder (kurzer Aufbau), die Seite blendet aus`);
  ok(hud.lobby.planet.id === PLANETS[0].id, `${tile.name}: die Lobby steht wieder auf dem Planeten von vorher`);
  const n2 = audio.played.length;
  go(page!); dom.press('Escape');
  ok(audio.played.length === n2 && live().length === 1 && quiet(), `${tile.name}: ein zweites Zurück auf die schon abtretende Seite tut nichts (kein Doppelklang, nur eine Lobby)`);
  clock.tick(300);
  ok(!app.children.includes(page!), `${tile.name}: die Seite ist nach 260 ms aus dem Baum`);
  settle();
  ok(quiet() && clock.pending === 0, `${tile.name}: danach lauscht nur die Lobby, kein Zeitgeber offen`);
}

// the wallet and the name on the pages are the player's own
hud.lobby.setProfile({ name: 'Zora', level: 3 });
lobbyOverlay()!.querySelector('[data-tile="punkteshop"]')!.click();
ok(text(pageOverlay()!.querySelector('.pg-stage')!.innerHTML ?? '').includes('Dein Stand: 70 Punkte'), 'Punkte-Shop über das HUD: der Stand der Lobby (70 Punkte)');
pageOverlay()!.querySelector('.pg-back')!.click(); settle();
lobbyOverlay()!.querySelector('[data-tile="skinshop"]')!.click();
ok(text(pageOverlay()!.querySelector('.pg-stage')!.innerHTML ?? '').includes('Dein Stand: 5 Kristalle'), 'Skin-Shop über das HUD: der Stand der Lobby (5 Kristalle)');

// the lobby's own tiles still do what they did; "Starten" from a page is not possible (no such button)
ok(!pageOverlay()!.querySelector('[data-go]'), 'auf den Seiten gibt es kein „Starten“');
pageOverlay()!.querySelector('.pg-down')!.click(); settle();
lobbyOverlay()!.querySelector('[data-tile="hilfe"]')!.click();
ok(!!live().find((c) => c.classList.contains('sheet')) && !pageOverlay(), 'Hilfe öffnet weiter ihr Blatt, nicht eine Vorschau-Seite');
live().find((c) => c.classList.contains('sheet'))!.querySelector('[data-x]')!.click(); settle();
ok(!lobbyOverlay()!.querySelector('[data-tile="werkstatt"]') && !lobbyOverlay()!.querySelector('[data-werk]'), 'die Lobby hat keine Werkstatt-Kachel mehr (nur der Game Master kommt hin)');

// a page replaced by something else (not the way back) ends cleanly; the lobby does not come back by itself
lobbyOverlay()!.querySelector('[data-tile="talente"]')!.click();
const pg = pageOverlay()!;
(priv.settings as (b: boolean) => void).call(hud, false);
ok(pg.classList.contains('swap') && pg.classList.contains('leave') && dom.windowListeners('keydown') === 0, 'eine Seite, die ein anderes Blatt verdrängt, wird sauber beendet (keine Tastenbelegung bleibt)');
live().find((c) => c.classList.contains('sheet'))!.querySelector('[data-x]')!.click();
clock.tick(1000);
ok(live().length === 0 && dom.windowListeners('keydown') === 0 && clock.pending === 0, 'am Ende ist nichts offen, nichts lauscht, nichts läuft');

// the page on its own: the way back runs once, however it is asked
{
  let backs = 0;
  const box = new FakeEl('div'); dom.body.appendChild(box);
  const { mountSeite } = await import('../src/ui/lobbyseiten.ts');
  const stop = mountSeite(box, 'erfolge', { audio: audio as never, fx: fx as never, art: art as never, state, back: () => { backs++; } });
  box.querySelector('.pg-back')!.click(); box.querySelector('.pg-down')!.click(); dom.press('Escape');
  ok(backs === 1, 'mountSeite: das Zurück läuft nur einmal, auch bei mehreren Wegen kurz nacheinander');
  box.querySelector('.pg-badge')!.dispatchEvent(new FakeEvent('pointerover', { pointerType: 'mouse' }));
  stop();
  ok(dom.windowListeners('keydown') === 0 && clock.pending === 0, 'mountSeite: stop() räumt Tastenbelegung und Zeitgeber weg');
}

console.log(bad ? `\n${bad} Prüfung(en) nicht bestanden` : '\nSeiten: alles in Ordnung');
process.exit(bad ? 1 : 0);
