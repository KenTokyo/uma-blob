/** The game master's area run for real in Node, on the small stand-in for the browser (tools/minidom.mts), with a storage that keeps what is written.
 *  - the code: SHA-256 (the browser's and the small one give the same), only the hash is kept, 2580 by default, five wrong codes → 30 s wait
 *  - the way in: the lobby has no workshop tile, the HUD of a run no "Arten"; holding the brand opens the code sheet; a wrong code opens nothing,
 *    2580 opens the area; an unlocked device goes straight in; "Monster-Regler" opens the workshop and its "Zurück" comes back
 *  - "Code ändern" (the old code fails afterwards, the new one works), "Abmelden" locks again, every way leads back to the lobby
 *  - a lobby that cannot be built leaves a plain "Starten"; a plug-in that fails does not take the lobby with it
 *  - gm.css: braces, animations, loops only over transform/opacity, every class styled and used
 *  - at the end nothing listens and nothing runs. */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { FakeEl, FakeEvent, installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    // das geteilte spiel-kit (TypeScript in node_modules): Node entfernt dort die Typen nicht von selbst
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (!cond) bad++; };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: true, storage: true });
const { clock, store } = dom;
/** the hash is worked out off the main line: let it come back */
const settle = async (cond: () => boolean) => { for (let i = 0; i < 400 && !cond(); i++) await new Promise((r) => setImmediate(r)); return cond(); };

const gm = await import('../src/ui/gm.ts');
const { Lobby, GM_HOLD_MS } = await import('../src/ui/lobby.ts');
const { Hud } = await import('../src/ui/hud.ts');
const { TILES } = await import('../src/ui/lobbydata.ts');
let fakeNow = 1_000_000;
gm.gmClock(() => fakeNow);

// ---------------------------------------------------------------- the hash
const sha = (t: string) => createHash('sha256').update(t).digest('hex');
ok(gm.GM_DEFAULT_HASH === sha('2580'), 'der Standard-Code 2580 steht nur als SHA-256 im Code');
ok(!read('src/ui/gm.ts').includes("'2580'") && !read('src/ui/gm.ts').includes('"2580"'), 'gm.ts enthält den Code nicht im Klartext');
const samples = ['', '2580', '0000', '12345678', 'abc', 'ä€😀', 'x'.repeat(55), 'y'.repeat(56), 'z'.repeat(64), 'q'.repeat(200)];
const small = await Promise.all(samples.map((t) => gm.sha256Hex(t, false)));
const browser = await Promise.all(samples.map((t) => gm.sha256Hex(t)));
ok(samples.every((t, i) => small[i] === sha(t) && browser[i] === sha(t)), `SHA-256: der eigene Rückfall und crypto.subtle rechnen wie Node (${samples.length} Proben, auch über mehrere Blöcke)`);

// ---------------------------------------------------------------- the code alone
store.clear();
ok(!gm.gmUnlocked() && gm.gmTriesLeft() === 5 && gm.gmWait() === 0, 'neues Gerät: gesperrt, fünf Versuche');
ok(await gm.gmTry('1111') === 'wrong' && gm.gmTriesLeft() === 4 && !gm.gmUnlocked(), 'falscher Code: nicht offen, noch vier Versuche');
ok(await gm.gmTry('abc') === 'wrong' && await gm.gmTry('') === 'wrong' && gm.gmTriesLeft() === 2, 'Buchstaben oder leer zählen als falsch');
ok(await gm.gmTry('2580') === 'ok' && gm.gmUnlocked() && gm.gmTriesLeft() === 5, '2580 öffnet und setzt die Fehlversuche zurück');
const saved = store.get(gm.GM_KEY) ?? '';
ok(/"open":true/.test(saved) && !saved.includes('2580'), `gespeichert in ${gm.GM_KEY}: offen, ohne Code im Klartext (${saved})`);
gm.gmLogout();
ok(!gm.gmUnlocked(), 'Abmelden sperrt wieder');
for (let i = 0; i < 4; i++) await gm.gmTry('9999');
ok(gm.gmTriesLeft() === 1, 'vier falsche: noch ein Versuch');
ok(await gm.gmTry('9999') === 'locked' && gm.gmWait() === 30_000, 'der fünfte falsche: 30 s Sperre');
ok(await gm.gmTry('2580') === 'locked' && !gm.gmUnlocked(), 'während der Sperre hilft auch der richtige Code nicht');
fakeNow += 29_000;
ok(gm.gmWait() === 1000 && await gm.gmTry('2580') === 'locked', 'nach 29 s: noch eine Sekunde');
fakeNow += 1000;
ok(gm.gmWait() === 0 && gm.gmTriesLeft() === 5 && await gm.gmTry('2580') === 'ok', 'nach 30 s: wieder fünf Versuche, der Code geht');
store.set(gm.GM_KEY, '{kaputt');
ok(!gm.gmUnlocked() && gm.gmTriesLeft() === 5 && await gm.gmTry('2580') === 'ok', 'kaputter Speicher: wie ein neues Gerät, 2580 gilt');
store.set(gm.GM_KEY, JSON.stringify({ v: 1, open: 'ja', hash: 'nicht-hex', fails: -3, until: 'bald' }));
ok(!gm.gmUnlocked() && gm.gmWait() === 0 && gm.gmTriesLeft() === 5 && await gm.gmTry('2580') === 'ok', 'unsinnige Werte im Speicher werden verworfen');
store.clear();
{
  // a browser that refuses storage (private mode): it holds for this visit
  const real = (globalThis as Record<string, unknown>).localStorage;
  (globalThis as Record<string, unknown>).localStorage = { getItem() { throw new Error('nein'); }, setItem() { throw new Error('nein'); } };
  ok(await gm.gmTry('2580') === 'ok' && gm.gmUnlocked(), 'Speicher verweigert: der Code öffnet trotzdem, für diesen Besuch');
  gm.gmLogout();
  ok(!gm.gmUnlocked(), '… und Abmelden sperrt wieder');
  (globalThis as Record<string, unknown>).localStorage = real;
}
store.clear();

// ---------------------------------------------------------------- stand-ins for sound, sparks and pictures; the HUD around the lobby
const audio = {
  sfxOn: true, musicOn: false, volume: 0.8, context: null as null | { state: string },
  played: [] as (string | number)[][],
  play(name: string, ...r: number[]) { this.played.push([name, ...r]); },
  setSfx(v: boolean) { this.sfxOn = v; }, setMusic(v: boolean) { this.musicOn = v; }, setVolume(v: number) { this.volume = v; },
  unlock() { this.context = { state: 'running' }; },
};
const fx = new Proxy({}, { get: () => () => {} });
const art = {
  hero: 'hero.png', heroWith: () => 'hero2.png', speciesWith: () => 'sp.png',
  species: { zwick: 'z.png', falter: 'f.png', panzer: 'p.png', spucker: 's.png', heiler: 'h.png', nippel: 'n.png' },
};
const q = (root: FakeEl, sel: string) => { const e = root.querySelector(sel); if (!e) throw new Error(`nothing for ${sel}`); return e; };
const app = new FakeEl('div'); dom.body.appendChild(app);
const hudRoot = new FakeEl('div'); app.appendChild(hudRoot);
const events: string[] = [];
const handlers = {
  start: () => events.push('start'), heal() {}, split() {}, command() {}, pause: (on: boolean) => events.push(`pause:${on}`), speed() {},
  restart() {}, quality() {}, lobby() {},
};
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
const live = () => app.children.filter((c) => c.classList.contains('overlay') && !c.classList.contains('leave'));
const lobbyOverlay = () => live().find((c) => c.classList.contains('lobby'));
const codeSheet = () => live().find((c) => c.classList.contains('gm-code'));
const area = () => live().find((c) => c.classList.contains('gm-area'));
const workshop = () => live().find((c) => c.classList.contains('sheet') && c.textContent.includes('Alien-Werkstatt'));
const wait = () => clock.tick(4500);
const hold = () => { q(lobbyOverlay()!, '.lob-brand').dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0, clientX: 50, clientY: 20 })); clock.tick(GM_HOLD_MS + 10); };
const backInLobby = () => !!lobbyOverlay() && hud.lobby.isOpen && lobbyOverlay()!.classList.contains('quick') && live().length === 1;
const type = (root: FakeEl, sel: string, v: string) => { const i = q(root, sel) as unknown as { value: string }; i.value = v; q(root, sel).dispatchEvent(new FakeEvent('input')); };
const enter = async (code: string) => {
  const s = codeSheet()!;
  type(s, '[data-code]', code);
  const n = audio.played.length;
  q(s, '[data-ok]').click();
  await settle(() => audio.played.length > n && (codeSheet() !== s || audio.played.slice(n).some((p) => p[0] === 'crack' || p[0] === 'reveal')));
};

// ---- the player's side: no workshop, not in the lobby and not in a run
hud.title(); wait();
ok(!!lobbyOverlay() && lobbyOverlay()!.querySelectorAll('[data-tile]').length === TILES.length && TILES.length === 9 && !lobbyOverlay()!.querySelector('[data-tile="werkstatt"], [data-werk]'), 'Lobby: neun Kacheln, keine Werkstatt');
ok(!lobbyOverlay()!.textContent.includes('Game Master') && !lobbyOverlay()!.querySelector('[data-gm]'), 'Lobby: für Spieler kein sichtbarer Game-Master-Knopf');
const hudSrc = read('src/ui/hud.ts');
// Gespräch 10, Schritt 4: oben die Einstellungen, die Mutationen links bei den Werten (antippen zeigt sie genauer)
const top = hudSrc.match(/<div class="top-main"[^>]*>([\s\S]*?)<div class="meters">/)?.[1] ?? '';
const werte = hudSrc.match(/<aside class="werte[^>]*>([\s\S]*?)<\/aside>/)?.[1] ?? '';
ok(!!top && !!werte && !/species|Arten/.test(top + werte) && (top.match(/<button/g) ?? []).length === 1 && /data-a="settings"/.test(top) && /data-a="build"/.test(werte), 'Spiel-HUD: oben nur Einstellungen, links die Mutationen, kein Knopf „Arten“');
ok(!/'species'/.test(hudSrc) && /data-a="pause"/.test(hudSrc) && /data-x="lobby"/.test(hudSrc), 'Spiel-HUD: kein Weg „species“ mehr; Pause und ihr „Zur Lobby“ bleiben');
ok(!/data-a="species"|workshop\(/.test(read('src/game/game.ts') + read('src/main.ts')), 'game.ts / main.ts: keine Taste und kein Knopf öffnet die Werkstatt im Spiel');

// ---- holding the brand opens the code sheet
hold();
let s = codeSheet();
ok(!!s && !hud.lobby.isOpen && s.dataset.fromLobby === '1', 'langes Drücken: das Blatt „Game Master“ legt sich an die Stelle der Lobby');
const field = s ? q(s, '[data-code]') : null;
ok(!!field && field.getAttribute('inputmode') === 'numeric' && field.getAttribute('type') === 'password' && field.getAttribute('maxlength') === '8' && field.getAttribute('autocomplete') === 'off', 'Code-Feld: Ziffern-Tastatur (inputmode numeric), verdeckt, höchstens 8 Ziffern');
ok(q(s!, 'h2').textContent === 'Game Master' && !!s!.querySelector('[data-back]') && !!s!.querySelector('[data-ok]'), 'Blatt: Kopf „Game Master“, „Abbrechen“ und „Öffnen“');
type(s!, '[data-code]', '12a3-4');
ok((q(s!, '[data-code]') as unknown as { value: string }).value === '1234', 'nur Ziffern kommen ins Feld');

// the finger that held the brand lifts over the sheet: a click there without its own press does not close it
s!.click();
ok(codeSheet() === s, 'ein Klick neben das Blatt ohne eigenes Drücken (der Finger vom langen Drücken) schließt nichts');

// a wrong code opens nothing
audio.played.length = 0;
await enter('1111');
ok(codeSheet() === s && !area() && q(s!, '[data-code]').classList.contains('nope') && audio.played.some((p) => p[0] === 'crack' && p[2] === 0.62), 'falscher Code: nichts öffnet sich, das Feld wackelt, dumpfer vorhandener Klang („crack“)');
ok(q(s!, '[data-msg]').textContent.includes('noch 4 Versuche') && (q(s!, '[data-code]') as unknown as { value: string }).value === '', 'falscher Code: „noch 4 Versuche“, das Feld ist wieder leer');
q(s!, '[data-ok]').click();
ok(q(s!, '[data-msg]').textContent.includes('Bitte'), 'leeres Feld: ein Hinweis, kein Versuch verbraucht');
ok(gm.gmTriesLeft() === 4, '… es bleiben vier Versuche');
for (let i = 0; i < 4; i++) await enter('0000');
ok(codeSheet() === s && !area() && gm.gmWait() === 30_000 && (q(s!, '[data-code]') as unknown as { disabled: boolean }).disabled && q(s!, '[data-msg]').textContent.includes('30 s'), 'fünf falsche Codes: 30 s Sperre, das Feld ist zu und zählt herunter');
fakeNow += 10_000; clock.tick(1000);
ok(q(s!, '[data-msg]').textContent.includes('20 s'), 'die Sperre zählt jede Sekunde herunter');
await enter('2580');
ok(codeSheet() === s && !area(), 'während der Sperre öffnet auch 2580 nicht');
fakeNow += 20_000; clock.tick(1000);
ok(!(q(s!, '[data-code]') as unknown as { disabled: boolean }).disabled && q(s!, '[data-msg]').textContent.includes('wieder'), 'nach 30 s ist das Feld wieder frei');

// Abbrechen, Esc and a tap beside it lead back to the lobby
q(s!, '[data-back]').click();
ok(backInLobby() && !codeSheet(), '„Abbrechen“ führt in die Lobby');
wait();
hold();
dom.press('Escape', new FakeEl('input'));
ok(!!codeSheet(), 'Esc in einem fremden Feld (KI-Chat) tut nichts');
dom.press('Escape');
ok(backInLobby(), 'Esc führt in die Lobby');
wait();
hold();
s = codeSheet()!;
q(s, '[data-body]').dispatchEvent(new FakeEvent('pointerdown', {}));
q(s, '[data-body]').click();
ok(backInLobby(), 'ein Tipp neben das Blatt führt in die Lobby');
wait();

// 2580 opens the area
hold();
audio.played.length = 0;
await enter('2580');
let a = area();
ok(!!a && !codeSheet() && a.dataset.fromLobby === '1' && !hud.lobby.isOpen && gm.gmUnlocked(), '2580 öffnet den Game-Master-Bereich, das Gerät ist entsperrt');
ok(audio.played.some((p) => p[0] === 'reveal'), 'richtiger Code: vorhandener Klang „reveal“');
ok(q(a!, 'h1').textContent === 'Game Master' && q(a!, '.gm-title p').textContent.length > 20, 'Bereich: Kopf „Game Master“ mit einem Satz');
ok(!!a!.querySelector('button[data-gm="werkstatt"]') && q(a!, '[data-gm="werkstatt"]').textContent.includes('Monster-Regler'), 'Bereich: Knopf „Monster-Regler“');
// the dimmed "Weitere Balance-Regler – kommen bald" gave way to the real pages (Gespräch 1, Welle 2)
ok(!a!.querySelector('.gm-later') && ['planeten', 'artefakte', 'profile', 'freischalt'].every((k) => !!a!.querySelector(`button[data-gm="${k}"]`)), 'Bereich: Kacheln Planeten, Artefakte, Testprofile, Freischaltungen statt „kommen bald“');
ok(!!a!.querySelector('[data-gm="code"]') && !!a!.querySelector('[data-gm="logout"]') && a!.querySelectorAll('[data-back]').length === 2, 'Bereich: „Code ändern“, „Abmelden“, zwei Wege zurück');
ok(a!.textContent.includes('nur auf diesem Gerät'), 'Bereich: ehrlicher Hinweis, dass ohne Server alles nur auf diesem Gerät gilt');
ok(dom.windowListeners('keydown') === 1, 'nur der Bereich lauscht auf Tasten');

// Monster-Regler → the workshop → back to the area → back to the lobby
q(a!, '[data-gm="werkstatt"]').click();
const w = workshop();
ok(!!w && !area() && w.querySelectorAll('.alien').length === 9 && !events.includes('pause:true'), '„Monster-Regler“ öffnet die Alien-Werkstatt mit allen neun Arten');
q(w!, '[data-more="nippel"]').click();
q(w!, '[data-back]').click();
q(w!, '[data-x]').click();
a = area();
ok(!!a && !hud.lobby.isOpen, '„Zurück“ der Werkstatt führt in den Game-Master-Bereich');
dom.press('Escape');
ok(backInLobby(), 'Esc im Bereich führt in die Lobby');
wait();

// unlocked: holding the brand goes straight in, and so do the keys
hold();
ok(!!area() && !codeSheet(), 'entsperrt: langes Drücken öffnet den Bereich ohne Code-Abfrage');
q(area()!, '.gm-down').click();
ok(backInLobby(), 'unterer Knopf „Zurück in die Lobby“');
wait();
dom.press('G', dom.body, { ctrlKey: true, shiftKey: true });
ok(!!area(), 'Strg+Umschalt+G öffnet den Bereich');
q(area()!, '[data-body]').dispatchEvent(new FakeEvent('pointerdown', {}));
q(area()!, '[data-body]').click();
ok(backInLobby(), 'ein Tipp neben den Bereich führt in die Lobby');
wait();

// "Code ändern"
hold();
a = area()!;
const form = q(a, '[data-form]');
ok(form.hasAttribute('hidden') && q(a, '[data-gm="code"]').getAttribute('aria-expanded') === 'false', '„Code ändern“ ist zugeklappt');
q(a, '[data-gm="code"]').click();
ok(!form.hasAttribute('hidden') && q(a, '[data-gm="code"]').getAttribute('aria-expanded') === 'true' && a.querySelectorAll('[data-f][inputmode="numeric"]').length === 3, 'aufgeklappt: alter Code und zweimal der neue, je mit Ziffern-Tastatur');
const change = async (o: string, n: string, n2: string) => {
  type(a, '[data-f="old"]', o); type(a, '[data-f="next"]', n); type(a, '[data-f="again"]', n2);
  const before = audio.played.length;
  q(a, '[data-gm="save"]').click();
  await settle(() => audio.played.slice(before).some((p) => p[0] === 'crack' || p[0] === 'reveal'));
  return q(a, '[data-cmsg]').textContent;
};
ok((await change('1111', '4711', '4711')).includes('alte Code stimmt nicht') && form.classList.contains('nope'), 'falscher alter Code: abgelehnt, das Feld wackelt');
ok((await change('2580', '471', '471')).includes('4 bis 8'), 'neuer Code zu kurz: abgelehnt');
type(a, '[data-f="next"]', '123456789');
ok((q(a, '[data-f="next"]') as unknown as { value: string }).value === '12345678' && await gm.gmChangeCode('2580', '123456789', '123456789') === 'format' && await gm.gmChangeCode('2580', '12ab', '12ab') === 'format', 'neuer Code zu lang oder mit Buchstaben: abgelehnt (das Feld nimmt ohnehin höchstens 8 Ziffern)');
ok((await change('2580', '4711', '4712')).includes('verschieden'), 'zweimal verschieden: abgelehnt');
ok(gm.gmUnlocked() && (await gm.gmTry('2580')) === 'ok', 'bis hierhin gilt noch 2580');
ok((await change('2580', '4711', '4711')).includes('gespeichert') && a.querySelectorAll('[data-f]').every((i) => (i as unknown as { value: string }).value === ''), 'richtig: „Neuer Code gespeichert“, die Felder sind leer');
const kept = store.get(gm.GM_KEY) ?? '';
ok(kept.includes(sha('4711')) && !kept.includes('4711"') && !/"4711/.test(kept), 'nur der Hash des neuen Codes liegt im Speicher');

// "Abmelden" locks again and goes to the lobby
q(a, '[data-gm="logout"]').click();
ok(backInLobby() && !gm.gmUnlocked(), '„Abmelden“ sperrt das Gerät und führt in die Lobby');
wait();
hold();
ok(!!codeSheet() && !area(), 'nach dem Abmelden fragt das lange Drücken wieder nach dem Code');
await enter('2580');
ok(!!codeSheet() && !area() && q(codeSheet()!, '[data-msg]').textContent.includes('Falscher Code'), 'der alte Code 2580 geht nicht mehr');
await enter('4711');
ok(!!area() && gm.gmUnlocked(), 'der neue Code 4711 öffnet');
q(area()!, '[data-gm="code"]').click();
a = area()!;
ok((await change('4711', '2580', '2580')).includes('gespeichert'), 'Code zurück auf 2580');
q(a, '[data-gm="logout"]').click();
wait();

// a workshop left open when the device is locked meanwhile: its "Zurück" goes to the lobby, never into a locked area
hold(); await enter('2580');
q(area()!, '[data-gm="werkstatt"]').click();
gm.gmLogout();
q(workshop()!, '[data-x]').click();
ok(backInLobby() && !area(), 'Werkstatt offen, Gerät inzwischen gesperrt: „Zurück“ führt in die Lobby, nicht in den Bereich');
wait();

// ---- a lobby that fails is never the end of the way: a plain "Starten" stands instead
{
  const lobby = hud.lobby as unknown as { mount: (...a: unknown[]) => unknown };
  const real = lobby.mount;
  lobby.mount = () => { throw new Error('kaputt'); };
  const warn = console.error; console.error = () => {};
  (priv.close as (r: boolean) => void).call(hud, false); clock.tick(1000);
  hud.title();
  console.error = warn;
  lobby.mount = real;
  const fb = live().find((c) => c.classList.contains('lobby-fallback'));
  ok(!!fb && !!fb.querySelector('[data-x="go"]') && /Stand/.test(fb.textContent), 'Lobby kann nicht gebaut werden: ein schlichtes Blatt mit „Starten“ und Stand-Stempel steht da');
  events.length = 0;
  q(fb!, '[data-x="go"]').click();
  ok(events.join() === 'start' && live().length === 0, '… und „Starten“ startet das Spiel');
  clock.tick(1000);
}
{
  const unplug = hud.lobby.plug(() => { throw new Error('kein WebGL'); });
  const warn = console.warn; console.warn = () => {};
  hud.title();
  console.warn = warn;
  ok(!!lobbyOverlay() && hud.lobby.isOpen && !q(lobbyOverlay()!, '[data-stage]').classList.contains('taken'), 'ein Plug-in, das scheitert (3D-Planet): die Lobby steht trotzdem, der CSS-Planet bleibt');
  unplug();
  wait();
}

// ---- the end: nothing open behind, nothing listening, nothing running
(priv.close as (r: boolean) => void).call(hud, false);
clock.tick(1000);
ok(live().length === 0 && dom.windowListeners('keydown') === 0 && clock.pending === 0, 'am Ende ist nichts offen, nichts lauscht, nichts läuft');

// ---------------------------------------------------------------- gm.css
const css = read('src/ui/gm.css').replace(/\/\*[\s\S]*?\*\//g, '');
const lobbyCss = read('src/ui/lobby.css') + read('src/ui/style.css');
const depth = [...css].reduce((n, c) => n + (c === '{' ? 1 : c === '}' ? -1 : 0), 0);
ok(depth === 0 && (css.match(/\(/g) ?? []).length === (css.match(/\)/g) ?? []).length, 'gm.css: Klammern gehen auf');
const defined = new Set([...(css + lobbyCss).matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]));
const used = [...css.matchAll(/animation\s*:\s*([^;}]+)/g)].flatMap((m) => m[1].split(/,(?![^(]*\))/).map((p) => p.trim().split(/\s+/)[0])).filter((n) => n !== 'none');
ok(used.length > 5 && used.every((n) => defined.has(n)), `gm.css: alle ${new Set(used).size} benutzten Animationen sind definiert (die der Lobby)`);
const loops = [...css.matchAll(/animation\s*:([^;}]*\binfinite\b[^;}]*)/g)].map((m) => m[1].trim().split(/\s+/)[0]);
ok(loops.every((n) => ['lob-scan', 'lob-led', 'lob-blink'].includes(n)) && !/@keyframes/.test(css), `gm.css: ${loops.length} Dauerschleifen, nur über transform/opacity (Lichtstreifen, LEDs, Schreibmarke der Lobby)`);
const codeSrc = read('src/ui/gm.ts');
// (the code names its test file tools/gm-run.mts in a comment: that is no class)
const usedClasses = new Set([...codeSrc.matchAll(/\bgm-[a-z][\w-]*/g)].map((m) => m[0]).filter((c) => c !== 'gm-run'));
const styled = new Set([...css.matchAll(/\.(gm-[a-z][\w-]*)/g)].map((m) => m[1]));
const ids = new Set([...codeSrc.matchAll(/id="(gm-[\w-]+)"/g)].map((m) => m[1]));
const unstyled = [...usedClasses].filter((c) => !styled.has(c) && !ids.has(c) && !['gm-area'].includes(c));
const dead = [...styled].filter((c) => !usedClasses.has(c) && !hudSrc.includes(c));
ok(unstyled.length === 0 && dead.length === 0, `gm.css: ${usedClasses.size} Klassen im Code, alle gestaltet, keine tote Gestaltung` + (unstyled.length ? ` – ohne Stil: ${unstyled.join(', ')}` : '') + (dead.length ? ` – ohne Verwendung: ${dead.join(', ')}` : ''));
ok(/clamp\(9\.5px, min\(2\.67vw/.test(css) && /@media \(min-width: 880px\) and \(min-height: 560px\)/.test(css) && /prefers-reduced-motion/.test(css), 'gm.css: Grundgröße wie die Lobby, eigene Anordnung am Rechner, wenig Bewegung auf Wunsch');

console.log(bad ? `\n${bad} Prüfung(en) nicht bestanden` : '\nGame Master: alles in Ordnung');
process.exit(bad ? 1 : 0);
