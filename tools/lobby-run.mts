/** The start lobby run for real in Node, on the small stand-in for the browser (tools/minidom.mts): no picture, but every line of the logic.
 *  Part 1, the lobby alone: it builds, the terminal types, every button does its job, the hooks for step 2 and 3 work, and `stop` leaves nothing running.
 *  Part 2, the HUD around it: the lobby opens as the title did, "Starten" starts the run, the sheets opened from the lobby (help, settings, the game
 *  master's area with the workshop) bring it back, and the sheets of the game itself still behave as before. The game master's way in is checked in
 *  depth in tools/gm-run.mts. */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { FakeEl, FakeEvent, installDom } from './minidom.mts';

// the CSS files are the browser's business: here they load as empty modules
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
const dom = installDom({ fine: true, storage: true });
const { clock } = dom;

const { Lobby } = await import('../src/ui/lobby.ts');
const { Hud, hudHtml } = await import('../src/ui/hud.ts');
const { PLANETS, TERMINAL, TILES, START_STATE, CURRENCIES, canStart, planetTitle, unlockHint, stepsTo } = await import('../src/ui/lobbydata.ts');
const { GM_HOLD_MS } = await import('../src/ui/lobby.ts');
const D = await import('../src/game/dna.ts');
/** the hash of the code is worked out off the main line (crypto.subtle): let it come back */
const settleAsync = async (cond: () => boolean) => { for (let i = 0; i < 400 && !cond(); i++) await new Promise((r) => setImmediate(r)); return cond(); };
// the first checks are about one planet (the arrows only answer); the others come back for the planet choice below
const ALL = (PLANETS as unknown as unknown[]).splice(1) as typeof PLANETS[number][];

// ---------------------------------------------------------------- stand-ins for sound, sparks and pictures
const audio = {
  sfxOn: true, musicOn: false, volume: 0.8, context: null as null | { state: string }, unlocked: 0,
  played: [] as (string | number)[][],
  play(name: string, ...r: number[]) { this.played.push([name, ...r]); },
  setSfx(v: boolean) { this.sfxOn = v; }, setMusic(v: boolean) { this.musicOn = v; }, setVolume(v: number) { this.volume = v; },
  unlock() { this.unlocked++; this.context = { state: 'running' }; },
};
const fxCalls: { name: string; args: unknown[] }[] = [];
const fx = new Proxy({}, { get: (_t, name: string) => (...args: unknown[]) => { fxCalls.push({ name, args }); } });
const art = {
  hero: 'hero.png', heroWith: () => 'hero2.png', speciesWith: () => 'sp.png',
  species: { zwick: 'z.png', falter: 'f.png', panzer: 'p.png', spucker: 's.png', heiler: 'h.png', nippel: 'n.png' },
};
const fired = (name: string) => fxCalls.filter((c) => c.name === name);
const said = (root: FakeEl) => root.querySelector('[data-said]')!.textContent;
const typed = (root: FakeEl) => root.querySelector('[data-type]')!.textContent;
const hooks = { start: 0, gm: 0, settings: 0, help: 0, page: [] as string[] };
const mk = () => new Lobby({
  audio: audio as never, fx: fx as never, art: art as never,
  hooks: { start: () => { hooks.start++; }, gm: () => { hooks.gm++; }, settings: () => { hooks.settings++; }, help: () => { hooks.help++; }, page: (id) => { hooks.page.push(id); } },
});
const q = (root: FakeEl, sel: string) => { const e = root.querySelector(sel); if (!e) throw new Error(`nothing for ${sel}`); return e; };
const tap = (root: FakeEl, sel: string) => q(root, sel).click();
/** Starten → Stationsauswahl → Weiter → Heldenwahl. Erst „Los“ startet. */
const wahlNow = (root: FakeEl) => root.querySelectorAll('.hw-sheet').find((w) => !w.classList.contains('leave'));
const openWahl = (root: FakeEl, how: () => void = () => tap(root, '[data-go]')) => {
  const warn = console.warn; console.warn = () => {};
  try {
    const before = hooks.start;
    how();
    ok(!!root.querySelector('.sw-sheet') && !wahlNow(root) && hooks.start === before, 'Starten öffnet nur die Stationsauswahl');
    tap(root, '[data-sw-go]');
  } finally { console.warn = warn; }
  return !root.querySelector('.sw-sheet') && !!wahlNow(root);
};
/** „Los“ in der offenen Heldenwahl */
const los = (root: FakeEl) => q(wahlNow(root)!, '[data-hw-go]').click();

// ================================================================ part 1: the lobby alone
const lobby = mk();
const root = new FakeEl('div');
root.className = 'overlay lobby';
dom.body.appendChild(root);
let stop = lobby.mount(root);

ok(lobby.isOpen && root.dataset.leave === '620' && !root.classList.contains('quick'), 'Lobby baut sich auf (offen, Abgang dauert 620 ms, volle Einblendung)');
ok(root.querySelectorAll('.lob-tile').length === TILES.length && root.querySelectorAll('[data-tile]').length === 9, 'neun Kacheln');
ok(root.querySelectorAll('.lob-cur').length === 3 && q(root, '[data-name]').textContent === 'Blob' && q(root, '[data-level]').textContent === 'Stufe 1', 'Kopfleiste: Profil, zwei Währungen und DNA-Chip');
ok(['punkte', 'kristalle'].every((c) => q(root, `[data-cur="${c}"] [data-n]`).textContent === '0'), 'Punkte und Kristalle zeigen 0');
ok(!!root.querySelector('[data-dna] [data-n]') && q(root, '[data-dna] [data-n]').textContent === String(D.dnaKonto()) && q(root, '[data-dna]').getAttribute('aria-label') === `DNA: ${D.dnaKonto().toLocaleString('de-DE')}`, 'DNA steht neben den Kristallen (Konto, mit Vorlesetext)');
ok(q(root, '[data-pname]').textContent === 'Moosmond' && q(root, '.lob-open').textContent.includes('offen'), 'Übersicht: nur Planet „Moosmond“, offen');
ok(!!root.querySelector('.lob-planet') && !!root.querySelector('[data-stage] .lob-ball'), 'Platzhalter-Planet steht auf der Bühne');
ok(root.dataset.view === 'planets' && q(root, '.lob-screen').dataset.view === 'planets' && !root.querySelector('[data-go]') && !root.querySelector('.lob-route') && !root.querySelector('[data-lob="station"]') && !root.querySelector('[data-orbit]'), 'Übersicht: keine Stationskette, keine Stationsnamen, keine Statuszeile, kein „Starten“');
ok(!root.querySelector('[data-tile="werkstatt"]') && !root.querySelector('[data-werk]') && !root.textContent.includes('Werkstatt'), 'keine Kachel „Alien-Werkstatt“ in der Lobby der Spieler');
ok(root.querySelectorAll('.lob-alone').length === 1 && q(root, '.lob-alone').dataset.tile === 'hilfe', 'Handy: die neunte Kachel („So spielst du“) nimmt die ganze Reihe');
ok(q(root, '.lob-main').style.getPropertyValue('--rows') === '10' && q(root, '[data-tile="blobs"]').style.getPropertyValue('--row') === '1' && q(root, '[data-tile="punkteshop"]').style.getPropertyValue('--row') === '4' && q(root, '[data-tile="hilfe"]').style.getPropertyValue('--row') === '8', 'breit: zehn halbe Reihen, fünf Kacheln links, vier rechts mittig daneben');
ok(root.querySelectorAll('[data-gm-hold]').length === 2 && !!root.querySelector('.lob-brand[data-gm-hold]') && !!root.querySelector('.lob-foot .lob-mark[data-gm-hold]') && root.querySelectorAll('.lob-hold').length === 2, 'Marke oben (Rechner) und unten (Handy) tragen den versteckten Zugang mit Ring, kein sichtbarer Knopf');
ok(/^Stand( \d\d\.\d\d\. \d\d:\d\d|: Entwicklung)$/.test(q(root, '[data-stamp]').textContent), `Stand-Stempel unten in der Lobby: „${q(root, '[data-stamp]').textContent}“`);
ok(TILES.every((t) => !q(root, `[data-tile="${t.id}"]`).classList.contains('soon')) && root.querySelectorAll('.soon').length === 0, 'keine der neun Kacheln trägt „bald“: jede hat ihre Seite');
ok(!root.querySelector('[data-x]'), 'die Lobby benutzt kein data-x (das gehört den Blättern)');
ok(q(root, '[data-lob="sound"]').getAttribute('aria-pressed') === 'true' && !q(root, '[data-lob="sound"]').classList.contains('off'), 'Ton-Knopf: Ton ist an');

// the terminal types its greeting and then settles on the quiet line
ok(said(root) === TERMINAL.greeting && typed(root) === '', 'Terminal: Begrüßung steht für Leser fest, getippt wird noch nichts');
clock.tick(24 * 6);
ok(typed(root) === TERMINAL.greeting.slice(0, 6), 'Terminal: tippt Buchstabe für Buchstabe');
clock.tick(24 * TERMINAL.greeting.length);
ok(typed(root) === TERMINAL.greeting, 'Terminal: Begrüßung fertig getippt');
clock.tick(2300);
ok(said(root) === TERMINAL.idle(PLANETS[0]), 'Terminal: nach der Begrüßung die ruhige Zeile');
clock.tick(24 * 60);
ok(typed(root) === TERMINAL.idle(PLANETS[0]), 'Terminal: ruhige Zeile fertig getippt');
ok(clock.pending === 0, 'in Ruhe läuft nichts mehr: keine Zeitgeber offen (wartet nichts im Hintergrund)');

// the build-up sparks ran only once, from timers (all fired by now)
ok(fired('trace').length === 1 && fired('flare').length === 1 && fired('burst').length >= TILES.length && fired('halo').length === 0, `Aufbau der Übersicht: ein Lichtring, ein Aufleuchten, ${fired('burst').length} Funken, noch kein Leuchten am Starten-Knopf`);

// the first tap unlocks the sound
ok(audio.unlocked === 0, 'vor dem ersten Tipp ist der Ton noch gesperrt');
// a tile with a preview page asks the HUD for it: no notice, no shake
tap(root, '[data-tile="skinshop"]');
ok(audio.unlocked === 1, 'der erste Tipp schaltet den Ton frei');
ok(hooks.page.join() === 'skinshop' && said(root) === TERMINAL.idle(PLANETS[0]) && !q(root, '[data-tile="skinshop"]').classList.contains('nope'), 'Skin-Shop: öffnet seine Seite (hooks.page), kein „bald“-Hinweis, kein Wackeln');
ok(hooks.gm + hooks.help + hooks.settings + hooks.start === 0, 'eine Kachel mit Vorschau-Seite ruft weder Game Master noch Hilfe noch Start auf');
ok(audio.played.some((p) => p[0] === 'tap'), 'der Tipp macht den vorhandenen Klang „tap“');
tap(root, '[data-tile="blobs"]'); tap(root, '[data-tile="uma"]');
ok(hooks.page.join() === 'skinshop,blobs,uma', 'jede Kachel öffnet ihre eigene Seite');
clock.tick(5000);

// the tile with a sheet, the gear
tap(root, '[data-tile="hilfe"]'); ok(hooks.help === 1, '„So spielst du“ öffnet die Hilfe');
ok(hooks.gm === 0, 'kein Tipp in der Lobby führt zum Game Master');

// the hidden way: hold the brand about 1.2 s; letting go, moving away, the right mouse button stop it
{
  const brand = q(root, '.lob-brand'), mark = q(root, '.lob-mark');
  const down = (el: FakeEl, init: Record<string, unknown> = {}) => el.dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0, clientX: 100, clientY: 100, pointerType: 'touch', ...init }));
  const played = audio.played.length;
  down(brand);
  ok(brand.classList.contains('holding'), 'langes Drücken: der Ring um die Marke beginnt sich zu füllen (holding)');
  clock.tick(GM_HOLD_MS - 5);
  ok(hooks.gm === 0, 'langes Drücken: kurz vor 1,2 s passiert noch nichts');
  clock.tick(10);
  ok(hooks.gm === 1 && !brand.classList.contains('holding') && audio.played.slice(played).some((p) => p[0] === 'reveal'), 'langes Drücken: nach 1,2 s fragt die Lobby den Game Master (hooks.gm), der Ring geht weg, ein vorhandener Klang');
  down(brand); clock.tick(600); brand.dispatchEvent(new FakeEvent('pointerup', { pointerId: 1 })); clock.tick(2000);
  ok(hooks.gm === 1 && !brand.classList.contains('holding'), 'losgelassen nach 0,6 s: abgebrochen, Ring weg');
  down(brand); clock.tick(300); brand.dispatchEvent(new FakeEvent('pointermove', { pointerId: 1, clientX: 140, clientY: 100 })); clock.tick(2000);
  ok(hooks.gm === 1, 'weggezogen: abgebrochen');
  down(brand); clock.tick(300); brand.dispatchEvent(new FakeEvent('pointermove', { pointerId: 1, clientX: 104, clientY: 103 })); clock.tick(GM_HOLD_MS);
  ok(hooks.gm === 2, 'ein kleines Zittern des Fingers bricht nicht ab');
  down(brand); clock.tick(300); brand.dispatchEvent(new FakeEvent('pointerout', { relatedTarget: root })); clock.tick(2000);
  ok(hooks.gm === 2, 'Maus oder Finger verlassen die Marke: abgebrochen');
  down(brand); clock.tick(300); brand.dispatchEvent(new FakeEvent('pointercancel', { pointerId: 1 })); clock.tick(2000);
  ok(hooks.gm === 2, 'Abbruch durch den Browser (pointercancel): abgebrochen');
  down(brand, { button: 2, pointerType: 'mouse' }); clock.tick(2000);
  ok(hooks.gm === 2 && !brand.classList.contains('holding'), 'rechte Maustaste: nichts');
  down(q(root, '[data-tile="talente"]')); clock.tick(2000);
  ok(hooks.gm === 2 && hooks.page.length === 3, 'langes Drücken auf eine Kachel: kein Zugang');
  down(mark); clock.tick(GM_HOLD_MS);
  ok(hooks.gm === 3, 'die Marke unten (Handy) öffnet genauso');
  const menu = new FakeEvent('contextmenu'); let stopped = false; menu.preventDefault = () => { stopped = true; };
  mark.dispatchEvent(menu);
  ok(stopped, 'das Menü eines langen Fingers (Kopieren, Teilen) bleibt auf der Marke zu');
  // the keys on a desk
  dom.press('G', dom.body, { ctrlKey: true, shiftKey: true });
  ok(hooks.gm === 4, 'Strg+Umschalt+G öffnet den Zugang');
  dom.press('G', dom.body, { metaKey: true, shiftKey: true });
  ok(hooks.gm === 5, 'Cmd+Umschalt+G öffnet den Zugang');
  dom.press('G', new FakeEl('input'), { ctrlKey: true, shiftKey: true });
  dom.press('g', dom.body, { shiftKey: true }); dom.press('g', dom.body, { ctrlKey: true });
  ok(hooks.gm === 5, 'nicht im fremden Feld (KI-Chat), nicht ohne Strg/Cmd oder Umschalt');
  clock.tick(5000);
}
tap(root, '[data-lob="settings"]'); ok(hooks.settings === 1, 'Zahnrad öffnet die Einstellungen');

// the currencies explain themselves
tap(root, '[data-cur="kristalle"]');
ok(said(root) === TERMINAL.currency(CURRENCIES.find((c) => c.id === 'kristalle')!), 'Kristalle antippen: Erklärung im Terminal');
clock.tick(5000);
tap(root, '[data-dna]');
ok(said(root) === TERMINAL.dna && said(root).includes('Evolution'), 'DNA antippen: Erklärung im Terminal');
clock.tick(5000);

// the arrows with one planet: they answer but do not move on
tap(root, '[data-lob="next"]');
ok(said(root) === TERMINAL.onlyOne && q(root, '.lob-planet').classList.contains('bump') && q(root, '[data-pname]').textContent === 'Moosmond', 'Pfeil rechts: nur Planet 1, Planet wackelt, bleibt Planet 1');
clock.tick(5000);
tap(root, '[data-lob="prev"]');
ok(q(root, '.lob-planet').style.getPropertyValue('--dir') === '-1' && q(root, '.lob-planet').classList.contains('bump'), 'Pfeil links: Planet wackelt in die andere Richtung');
clock.tick(5000);

// sound button
tap(root, '[data-lob="sound"]');
ok(!audio.sfxOn && !audio.musicOn && q(root, '[data-lob="sound"]').classList.contains('off') && q(root, '[data-lob="sound"]').getAttribute('aria-pressed') === 'false', 'Ton aus: Geräusche und Musik aus, Knopf zeigt „aus“');
tap(root, '[data-lob="sound"]');
ok(audio.sfxOn && !audio.musicOn && !q(root, '[data-lob="sound"]').classList.contains('off') && audio.played.some((p) => p[0] === 'xp'), 'Ton an: Geräusche wieder an (Musik wie vorher aus), kleiner Klang');
audio.musicOn = true; tap(root, '[data-lob="sound"]'); tap(root, '[data-lob="sound"]');
ok(audio.musicOn && audio.sfxOn, 'Ton an/aus merkt sich die Musik von vorher');

// hover (a mouse): a light tick and a soft glow, once per element
const before = audio.played.length;
const tile = q(root, '[data-tile="talente"]');
tile.dispatchEvent(new FakeEvent('pointerover', { pointerType: 'mouse' }));
tile.dispatchEvent(new FakeEvent('pointerover', { pointerType: 'mouse' }));
ok(audio.played.length === before + 1 && audio.played[before][0] === 'tap' && audio.played[before][1] === 0.16, 'Maus über Kachel: ein leises Ticken, nicht doppelt');
tile.dispatchEvent(new FakeEvent('pointerout', { relatedTarget: dom.body }));
tile.dispatchEvent(new FakeEvent('pointerover', { pointerType: 'mouse' }));
ok(audio.played.length === before + 2, 'Maus weg und wieder drauf: wieder ein Ticken');
tile.dispatchEvent(new FakeEvent('pointerover', { pointerType: 'touch' }));
const other = q(root, '[data-tile="rangliste"]');
other.dispatchEvent(new FakeEvent('pointerover', { pointerType: 'touch' }));
ok(audio.played.length === before + 2, 'Finger („touch“) löst kein Hover aus');
ok(fxCalls.some((c) => c.name === 'flash' && c.args[7] === 'overlay'), 'Hover-Leuchten hängt am Etikett „overlay“ (verschwindet mit der Lobby)');

// keyboard
tap(root, '[data-tile="blobs"]'); clock.tick(5000);
dom.press('ArrowRight');
ok(q(root, '.lob-planet').style.getPropertyValue('--dir') === '1', 'Pfeiltaste rechts dreht den Planeten');
dom.press('ArrowLeft', new FakeEl('input'));
ok(q(root, '.lob-planet').style.getPropertyValue('--dir') === '1', 'Pfeiltaste in einem fremden Feld wird ignoriert');
clock.tick(5000);

// Planet wählen: erst die zweite Stufe zeigt Stationen und „Starten“
fxCalls.length = 0;
tap(root, '.lob-planet');
ok(root.dataset.view === 'planet' && q(root, '.lob-screen').dataset.view === 'planet' && !!root.querySelector('.lob-route') && !!root.querySelector('[data-lob="back"]')
  && root.querySelectorAll('[data-lob="station"]').length === 7 && root.querySelectorAll('.lob-stage [data-orbit] [data-lob="station"]').length === 7
  && !!q(root, '[data-go]') && q(root, '[data-go]').textContent.includes('Starten'), 'Planet geöffnet: Planet im Zentrum, sieben Stationen als Punkte um ihn, Statuskarte, Zurück und Starten');
ok(fired('halo').length === 1 && fired('halo')[0].args[3] === 'lobby-go', 'Starten-Knopf der Planetenansicht bekommt sein Leuchten');

// "Starten": sparks, a flash, the hook, once
ok(openWahl(root) && hooks.start === 0, 'Weiter öffnet die Heldenwahl, das Spiel startet noch nicht');
fxCalls.length = 0;
los(root);
ok(hooks.start === 1 && fired('forget').length === 1 && fired('forget')[0].args[0] === 'overlay', 'Heldenwahl „Los“: ruft start() auf und räumt die Lobby-Funken weg');
const burst = fired('burst')[0], flash = fired('flash')[0];
ok(burst.args[3] === 70 && burst.args[4] === 600 && flash.args[2] === 220 && flash.args[3] === 90, 'Los: dieselben Funken und derselbe Blitz wie bei „Landen“ (70 Funken, Blitz 220 × 90)');
ok(openWahl(root, () => dom.press('Enter')) && hooks.start === 1, 'Eingabetaste und Weiter öffnen die Heldenwahl ebenfalls');
dom.press('Enter');
ok(hooks.start === 2, 'Eingabetaste in der Heldenwahl startet');
tap(root, '[data-lob="back"]');
ok(root.dataset.view === 'planets' && !root.querySelector('[data-go]') && !root.querySelector('.lob-route') && !root.querySelector('[data-lob="station"]') && q(root, '[data-stage]').getAttribute('data-lob') === 'planet', '„Zurück“ bringt wieder die reine Planetenübersicht');

// the player and the wallet change while the lobby stands
lobby.setProfile({ name: 'Zora <b>', level: 7 });
lobby.setWallet({ punkte: 12345, kristalle: 8 });
ok(q(root, '[data-name]').textContent === 'Zora <b>' && q(root, '[data-level]').textContent === 'Stufe 7', 'Profil lässt sich ändern (Name als Text, nicht als Markup)');
ok(q(root, '[data-cur="punkte"] [data-n]').textContent === '12.345' && q(root, '[data-cur="kristalle"] [data-n]').textContent === '8', 'Punkte mit Tausenderpunkt, Kristalle');
// Gespräch 11 (Fassung 66): der DNA-Chip folgt dem DNA-Konto sofort, ohne Neuladen der Lobby
{
  const dnaMem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, String(v)); }, removeItem: (k: string) => { m.delete(k); } }; };
  const dnaStore = dnaMem();
  D.ladeDna(dnaStore as never);
  lobby.setWallet({ punkte: 12345 }); // zeichnet neu (DNA jetzt 0)
  const vor = D.dnaKonto();
  D.gibDna(25);
  ok(q(root, '[data-dna] [data-n]').textContent === '25' && q(root, '[data-dna]').getAttribute('aria-label') === 'DNA: 25', 'DNA-Chip aktualisiert sich live, sobald DNA dazukommt');
  D.gibDna(10015);
  ok(q(root, '[data-dna] [data-n]').textContent === '10.040' && D.dnaKonto() === vor + 10040, 'DNA mit Tausenderpunkt (10.040) folgt dem Konto');
  D.gibDnaAus(40);
  ok(q(root, '[data-dna] [data-n]').textContent === '10.000', 'DNA-Chip sinkt mit, wenn DNA ausgegeben wird (Evolution)');
}
lobby.setAction('talente', () => { hooks.help += 100; });
ok(!q(root, '[data-tile="talente"]').classList.contains('soon'), 'setAction: die Kachel verliert ihr „bald“');
tap(root, '[data-tile="talente"]');
ok(hooks.help === 101, 'setAction: Tipp öffnet die neue Seite statt des Hinweises');
lobby.setAction('talente', null);
ok(q(root, '[data-tile="talente"]').classList.contains('soon'), 'setAction(null): „bald“ kommt zurück');
tap(root, '[data-tile="talente"]');
ok(said(root) === TERMINAL.soon(TILES.find((t) => t.id === 'talente')!) && q(root, '[data-tile="talente"]').classList.contains('nope'), 'ohne Seite: Hinweis im Terminal und Wackeln, wie früher');
clock.tick(5000);
lobby.setAction('talente', () => { hooks.page.push('talente'); });
ok(!q(root, '[data-tile="talente"]').classList.contains('soon'), 'die Kachel hat wieder eine Seite');

// ================================================================ five planets: the choice, the lock, the start button
(PLANETS as unknown as unknown[]).push(...ALL);
ok(PLANETS.length >= 5 && PLANETS[0].open && PLANETS.slice(1).every((p) => !p.open), `${PLANETS.length} Planeten, nur Planet 1 ist offen`);

// a plug-in gets the stage, the index and the arrows' news, and can send the arrows from its side (a swipe on the planet does)
let plugged = 0, unplugged = 0;
const heard: string[] = [];
let seen: import('../src/ui/lobby.ts').LobbyView | null = null;
const un = lobby.plug((view) => {
  plugged++;
  seen = view;
  if (plugged === 1) ok(view.stage === q(root, '[data-stage]') && view.planet.id === 'moosmond' && view.index === 0, 'Einhängepunkt: das Plug-in bekommt die Bühne, den gewählten Planeten und seinen Platz');
  view.hidePlaceholder();
  view.onPlanet((p, i, dir) => heard.push(`${p.id}:${i}:${dir}`));
  view.say('Hallo vom Plug-in');
  return () => { unplugged++; };
});
stop();
ok(!lobby.isOpen && clock.pending === 0 && dom.windowListeners('keydown') === 0, 'stop(): Lobby zu, keine Zeitgeber, keine Tastenlauscher übrig');
// nach stop() hört die Lobby nicht mehr auf das DNA-Konto und lässt nichts zurück
q(root, '[data-dna] [data-n]').textContent = 'X';
D.gibDna(5);
ok(q(root, '[data-dna] [data-n]').textContent === 'X', 'stop(): DNA-Lauscher ist abgemeldet');
{ const m = new Map<string, string>(); D.ladeDna({ getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, String(v)); }, removeItem: (k: string) => { m.delete(k); } } as never); }
stop = lobby.mount(root);
ok(plugged === 1 && root.querySelector('[data-stage]')!.classList.contains('taken'), 'Plug-in läuft bei jedem Aufbau; der Platzhalter-Planet tritt zur Seite');
ok(said(root) === 'Hallo vom Plug-in', 'Plug-in: view.say schreibt ins Terminal');
clock.tick(5000);

const dots = () => root.querySelectorAll('.lob-dot');
const goBtn = () => root.querySelector('[data-go]');
const shown = () => q(root, '[data-pname]').textContent;
const markers = () => [...root.querySelectorAll('.lob-stage [data-lob="station"]')];
ok(dots().length === PLANETS.length && dots()[0].classList.contains('on') && dots()[0].getAttribute('aria-current') === 'true' && dots().filter((d) => d.classList.contains('shut')).length === PLANETS.length - 1, 'Punkte: einer je Planet, der erste leuchtet, die gesperrten sind gedämpft');
ok(!q(root, '[data-lock]').classList.contains('on') && q(root, '[data-lockhint]').textContent === '' && !goBtn() && !root.querySelector('.lob-route') && markers().length === 0, 'Planet 1 in der Übersicht: keine Sperrplakette, keine Stationen, kein „Starten“');
ok(q(root, '[data-stage]').dataset.planet === 'moosmond' && q(root, '[data-stage]').dataset.open === 'true' && q(root, '[data-stage]').dataset.lob === 'planet', 'die Bühne weiß, welcher Planet steht, ob er offen ist und dass sie ihn öffnet');

// the right arrow: planet 2 is locked
heard.length = 0; fxCalls.length = 0; audio.played.length = 0;
tap(root, '[data-lob="next"]');
const p2 = PLANETS[1];
ok(lobby.planet.id === p2.id && shown() === p2.name && q(root, '[data-psub]').textContent === p2.sub, `Pfeil rechts: ${p2.name} mit eigener Zeile „${p2.sub}“`);
ok(heard.join() === `${p2.id}:1:1`, 'das Plug-in erfährt Planet, Platz und Richtung (rechts = 1)');
ok(q(root, '.lob-open').classList.contains('shut') && q(root, '.lob-open').textContent.includes('gesperrt') && root.querySelectorAll('.lob-planet').length === 1 && q(root, '.lob-planet').classList.contains('shut'), 'gesperrt: Schild „gesperrt“, nur ein Planet auf der Bühne, der Platzhalter ist abgedunkelt');
ok(q(root, '[data-lock]').classList.contains('on') && q(root, '[data-lockhint]').textContent === 'Schließe Planet 1 ab' && q(root, '[data-lockhint]').textContent === unlockHint(p2), 'Sperrplakette erscheint mit „Schließe Planet 1 ab“');
ok(!goBtn() && !root.querySelector('.lob-route') && markers().length === 0 && !root.querySelector('.lob-route-status'), 'gesperrter Planet: keine Stationen, keine Statuszeile, kein „Starten“');
ok(dots()[1].classList.contains('on') && !dots()[0].classList.contains('on') && dots()[1].getAttribute('aria-current') === 'true' && !dots()[0].hasAttribute('aria-current'), 'Punkte folgen: der zweite leuchtet');
ok(said(root) === TERMINAL.arrive(p2) && !canStart(p2), 'Terminal sagt, dass der Planet gesperrt ist und was fehlt');
ok(audio.played.some((a) => a[0] === 'tap' && a[2] === 0.62) && !audio.played.some((a) => a[0] === 'reveal'), 'gesperrter Planet: tiefes, leises Ticken (vorhandener Klang „tap“), kein Glöckchen');
ok(q(root, '.lob-name').classList.contains('swap') && q(root, '.lob-name').style.getPropertyValue('--dir') === '1', 'Name und Zeile rutschen von rechts herein (swap, --dir 1)');
ok(q(root, '[data-stage]').dataset.planet === p2.id && q(root, '[data-stage]').dataset.open === 'false', 'die Bühne weiß vom neuen Planeten');
clock.tick(5000);

// tapping a locked planet: only the lock hint, no stations, no „Starten“
const startsBefore = hooks.start;
fxCalls.length = 0; audio.played.length = 0;
tap(root, '.lob-planet');
ok(lobby.planet.id === p2.id && root.dataset.view === 'planets' && !goBtn() && !root.querySelector('.lob-route') && markers().length === 0
  && hooks.start === startsBefore && !root.querySelector('.sw-sheet') && !wahlNow(root), 'gesperrter Planet: Antippen öffnet keine Stationen und keinen Start');
ok(said(root) === TERMINAL.arrive(p2) && said(root).includes('Schließe Planet 1 ab') && q(root, '.lob-planet').classList.contains('bump'), 'gesperrter Planet: Sperr-Hinweis im Terminal, Planet wackelt');
ok(audio.played.some((a) => a[0] === 'crack') && fired('burst').length === 1 && fired('burst')[0].args[2] === '#ff7a9a', 'gesperrt: dumpfer Klang (vorhandenes „crack“), ein paar rote Funken');
dom.press('Enter');
ok(root.dataset.view === 'planets' && !goBtn() && markers().length === 0 && hooks.start === startsBefore && said(root) === TERMINAL.arrive(p2), 'Enter auf gesperrtem Planeten: wieder nur der Hinweis, kein Start');
clock.tick(5000);
ok(said(root) === TERMINAL.idle(p2), 'danach geht das Terminal zur ruhigen Zeile des gesperrten Planeten');

// every other planet through the arrows, the plaque follows each one
let walked = 1;
for (let i = 2; i < PLANETS.length; i++) {
  tap(root, '[data-lob="next"]'); walked++;
  const p = PLANETS[i];
  ok(lobby.planet.id === p.id && shown() === p.name && q(root, '[data-lockhint]').textContent === `Schließe Planet ${i} ab` && !goBtn() && markers().length === 0, `${p.name}: gesperrt, „Schließe Planet ${i} ab“, keine Stationen`);
  clock.tick(300);
}
ok(new Set(PLANETS.map((p) => p.name)).size === PLANETS.length && new Set(PLANETS.map((p) => p.sub)).size === PLANETS.length, 'jeder Planet hat einen eigenen Namen und eine eigene Zeile');
// past the last one the arrow runs round to planet 1, which is open again
tap(root, '[data-lob="next"]');
ok(lobby.planet.id === 'moosmond' && heard[heard.length - 1] === 'moosmond:0:1' && !goBtn() && !q(root, '[data-lock]').classList.contains('on') && !q(root, '.lob-planet').classList.contains('shut') && markers().length === 0, 'nach dem letzten Planeten kommt wieder Planet 1: offen, Plakette weg, Übersicht ohne Stationen');
ok(q(root, '[data-lockhint]').textContent === '' && dots()[0].classList.contains('on') && dots().filter((d) => d.classList.contains('on')).length === 1, 'Plakettentext leer, genau ein Punkt leuchtet');
clock.tick(5000);

// the left arrow runs round the other way
tap(root, '[data-lob="prev"]');
ok(lobby.planet.id === PLANETS[PLANETS.length - 1].id && heard[heard.length - 1] === `${PLANETS[PLANETS.length - 1].id}:${PLANETS.length - 1}:-1` && q(root, '.lob-name').style.getPropertyValue('--dir') === '-1', 'Pfeil links von Planet 1 führt zum letzten Planeten (Richtung -1)');
clock.tick(300);

// the dots jump, by the short way
tap(root, '[data-i="0"]');
ok(lobby.planet.id === 'moosmond' && heard[heard.length - 1] === 'moosmond:0:1', 'Punkt 1 antippen: zurück zu Planet 1 (kurzer Weg über den Rand, Richtung 1)');
tap(root, `[data-i="${PLANETS.length - 2}"]`);
ok(lobby.planet.id === PLANETS[PLANETS.length - 2].id && heard[heard.length - 1].endsWith(':-1'), 'Punkt des vorletzten Planeten: Flug rückwärts, der kurze Weg');
tap(root, `[data-i="${PLANETS.length - 2}"]`);
const countNow = heard.length;
tap(root, `[data-i="${PLANETS.length - 2}"]`);
ok(heard.length === countNow, 'derselbe Punkt noch einmal: nichts passiert');
ok(stepsTo(0, 1, 5) === 1 && stepsTo(0, 4, 5) === -1 && stepsTo(1, 4, 5) === -2 && stepsTo(4, 0, 5) === 1 && stepsTo(2, 2, 5) === 0, 'kürzester Weg zwischen Planeten (auch über den Rand)');
// a bogus dot is ignored
q(root, '[data-i="0"]').setAttribute('data-i', '99');
const before2 = lobby.planet.id;
tap(root, '[data-i="99"]');
ok(lobby.planet.id === before2, 'ein Punkt mit unmöglicher Nummer wird ignoriert');
q(root, '[data-i="99"]').setAttribute('data-i', '0');

// the plug-in sends the arrows itself (a swipe on the planet) and the placeholder can come back
tap(root, '[data-i="0"]');
heard.length = 0;
seen!.go(1);
ok(lobby.planet.id === PLANETS[1].id && seen!.index === 1 && seen!.planet.id === PLANETS[1].id && heard.join() === `${PLANETS[1].id}:1:1`, 'view.go(1): wie ein Pfeil, das Plug-in kennt den neuen Platz');
seen!.go(-1);
ok(lobby.planet.id === 'moosmond' && seen!.index === 0 && heard.length === 2, 'view.go(-1): zurück zu Planet 1');
ok(q(root, '[data-stage]').classList.contains('taken'), 'das Plug-in hat den Platzhalter beiseite gestellt');
seen!.showPlaceholder();
ok(!q(root, '[data-stage]').classList.contains('taken'), 'view.showPlaceholder(): der Platzhalter-Planet ist wieder da');
seen!.hidePlaceholder();
clock.tick(5000);

// the keys in the overview: arrows choose the planet, Enter opens it, Esc returns
dom.press('ArrowRight');
ok(lobby.planet.id === PLANETS[1].id && root.dataset.view === 'planets' && !goBtn(), 'Pfeiltaste rechts: nächster Planet (Übersicht)');
dom.press('ArrowLeft');
ok(lobby.planet.id === 'moosmond', 'Pfeiltaste links: zurück');
dom.press('Enter');
ok(lobby.planet.id === 'moosmond' && root.dataset.view === 'planet' && !!goBtn() && markers().length === 7 && markers().every((b) => b.closest('[data-stage]') === q(root, '[data-stage]')),
  'Enter öffnet Planet 1: Stationen erscheinen als Punkte um den Planeten, „Starten“ ist da');
ok(shown() === planetTitle(PLANETS[0]) && q(root, '.lob-screen').dataset.view === 'planet' && !!q(root, '[data-lob="back"]') && !!q(root, '[data-route]'), 'Planetenansicht: Name, Statuskarte und „Zurück“');
// while the planet is open, a swipe/plugin arrow does not jump to another planet; Esc goes back
const beforeSwipe = lobby.planet.id;
seen!.go(1);
ok(lobby.planet.id === beforeSwipe && root.dataset.view === 'planet', 'in der Planetenansicht wechselt view.go nicht den Planeten');
dom.press('Escape');
ok(root.dataset.view === 'planets' && lobby.planet.id === 'moosmond' && !goBtn() && markers().length === 0 && q(root, '[data-stage]').dataset.lob === 'planet', 'Escape führt zurück in die Planetenübersicht');
clock.tick(5000);

// Planet 1 starts as ever: open, selected first station, Start → hero choice
const startsNow = hooks.start;
dom.press('Enter');
fxCalls.length = 0;
ok(openWahl(root) && hooks.start === startsNow, 'Planet 1: Weiter öffnet die Heldenwahl');
los(root);
ok(hooks.start === startsNow + 1 && fired('forget').length === 1, 'Starten auf Planet 1: nach „Los“ startet es wie bisher');
clock.tick(5000);
ok(openWahl(root, () => dom.press('Enter')) && hooks.start === startsNow + 1, 'Eingabetaste öffnet die Heldenwahl ebenfalls');
dom.press('Enter');
ok(hooks.start === startsNow + 2, 'Eingabetaste in der Heldenwahl startet');
// back to the overview before the planet choice test
{
  const back = root.querySelector('[data-lob="back"]') as FakeEl | null;
  if (back) back.click();
  else dom.press('Escape');
}
ok(root.dataset.view === 'planets', 'zurück in der Planetenübersicht');

// the lobby remembers the planet when it is built again (back from a sheet)
seen!.go(1);
stop();
stop = lobby.mount(root);
ok(lobby.planet.id === PLANETS[1].id && shown() === PLANETS[1].name && !goBtn() && q(root, '[data-lock]').classList.contains('on') && dots()[1].classList.contains('on'),
  'neu aufgebaut: die Lobby zeigt den Planeten, auf dem sie stand (gesperrt, Plakette, Punkt, ohne Stationen)');
ok(seen!.index === 1, 'das Plug-in bekommt beim Neuaufbau den Platz des gewählten Planeten');
tap(root, '[data-i="0"]');
clock.tick(5000);
un();
stop();
ok(unplugged === 2, 'das Plug-in wird bei jedem Schließen zurückgerufen');
stop = lobby.mount(root);
ok(plugged === 2 && unplugged === 2, 'ausgehängtes Plug-in läuft nicht mehr');
ok(lobby.planet.id === 'moosmond', 'Lobby steht wieder auf Planet 1');

// "quick" (back from a sheet): no typing, short build-up, no sparks on the tiles
stop(); clock.tick(100000);
fxCalls.length = 0;
const quick = new FakeEl('div'); quick.className = 'overlay lobby'; dom.body.appendChild(quick);
const stopQuick = lobby.mount(quick, true);
ok(quick.classList.contains('quick') && typed(quick) === TERMINAL.idle(PLANETS[0]) && said(quick) === TERMINAL.idle(PLANETS[0]), 'kurzer Aufbau: kein Tippen, ruhige Zeile steht gleich da');
clock.tick(20000);
ok(fired('trace').length === 0 && fired('burst').length === 0 && fired('halo').length === 0 && !goBtn(), 'kurzer Aufbau der Übersicht: keine Funkenreihe, kein Starten-Knopf');
ok(clock.pending === 0, 'kurzer Aufbau: danach nichts Offenes');

// mounting again without stopping first never leaves a second set of listeners
const twice = mk();
const a = new FakeEl('div'), b = new FakeEl('div');
const stopA = twice.mount(a); const stopB = twice.mount(b);
ok(dom.windowListeners('keydown') === 2, 'zweimal aufgebaut ohne zu schließen: die erste wird beendet (nur eine Tastenbelegung pro Lobby)');
stopA(); stopB(); stopQuick();
ok(dom.windowListeners('keydown') === 0 && clock.pending === 0, 'alles beendet: keine Tastenbelegung und kein Zeitgeber bleiben');
ok(lobby.isOpen === false && twice.isOpen === false, 'nach stop() sind alle Lobbys zu');

// ================================================================ part 2: the HUD around the lobby
const app = new FakeEl('div');
dom.body.appendChild(app);
const hudRoot = new FakeEl('div'); app.appendChild(hudRoot);
const events: string[] = [];
const handlers = {
  start: () => events.push('start'), heal() {}, split() {}, command() {}, pause: (on: boolean) => events.push(`pause:${on}`), speed() {},
  restart: () => events.push('restart'), quality() {}, lobby: () => events.push('lobby'),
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
const overlays = () => app.children.filter((c) => c.classList.contains('overlay'));
const live = () => overlays().filter((c) => !c.classList.contains('leave'));
const lobbyOverlay = () => live().find((c) => c.classList.contains('lobby'));
const settle = () => clock.tick(4500);

hud.title();
ok(live().length === 1 && !!lobbyOverlay() && hud.blocked && hud.lobby.isOpen, 'HUD: title() öffnet die Lobby, das Spiel dahinter ist gesperrt');
ok(!lobbyOverlay()!.classList.contains('quick') && lobbyOverlay()!.classList.contains('lobby'), 'HUD: erster Aufbau ist der volle');
settle();
ok(clock.pending === 0, 'HUD: bei offener Lobby läuft nach der Begrüßung nichts im Hintergrund');

// Starten
const first = lobbyOverlay()!;
ok(!first.querySelector('[data-go]') && !!first.querySelector('[data-lob="planet"]'), 'HUD: die Lobby startet in der Planetenübersicht ohne „Starten“');
tap(first, '.lob-planet');
ok(first.dataset.view === 'planet' && !!first.querySelector('.lob-route') && !!first.querySelector('[data-go]'), 'HUD: Klick auf den Planeten öffnet seine Stationen samt „Starten“');
ok(openWahl(first) && events.length === 0, 'HUD: Weiter öffnet die Heldenwahl, die Lobby bleibt');
los(first);
ok(events.join() === 'start' && first.classList.contains('leave') && !hud.blocked && !hud.lobby.isOpen, 'HUD: Starten schließt die Lobby und startet das Spiel (nicht mehr gesperrt, Lobby beendet)');
ok(app.children.includes(first), 'HUD: die Lobby blendet noch aus, sie ist nicht sofort weg');
clock.tick(610);
ok(app.children.includes(first), 'HUD: nach 610 ms ist die Ausblendung noch im Gange');
clock.tick(20);
ok(!app.children.includes(first) && clock.pending === 0, 'HUD: nach 620 ms ist die Lobby fort, nichts läuft weiter');
ok(!first.classList.contains('swap'), 'HUD: beim Starten blendet sie Stück für Stück aus (nicht die schnelle Tauschblende)');
ok(dom.windowListeners('keydown') === 0, 'HUD: keine Tastenbelegung der Lobby übrig');

// help, and back
events.length = 0;
hud.title();
const lobbyA = lobbyOverlay()!;
tap(lobbyA, '[data-tile="hilfe"]');
const help = live().find((c) => c.classList.contains('sheet'))!;
ok(!!help && help.dataset.fromLobby === '1' && !hud.lobby.isOpen && !events.includes('pause:true') && lobbyA.classList.contains('leave') && lobbyA.classList.contains('swap'), 'HUD: „So spielst du“ öffnet das Blatt über der Lobby (kein Pausieren, Lobby tritt schnell ab)');
// Gespräch 10, Schritt 4: Heilen/Teilen sind im normalen Spiel aus – die Hilfe erklärt Spezial, Zielwahl, Tempo/Pause und Level-up
ok(help.textContent.includes('So spielst du') && ['Spezial', 'Zielwahl', 'Tempo', 'Level-up'].every((w) => help.textContent.includes(w)), 'HUD: Hilfe erklärt Spezial, Zielwahl, Tempo und Level-up');
clock.tick(270);
ok(!app.children.includes(lobbyA), 'HUD: die abgetretene Lobby ist nach 260 ms weg');
tap(help, '[data-x]');
const back1 = lobbyOverlay();
ok(!!back1 && back1.classList.contains('quick') && hud.lobby.isOpen && !events.includes('start'), 'HUD: „Alles klar“ bringt die Lobby zurück (kurzer Aufbau), ohne das Spiel zu starten');
settle();
ok(live().length === 1, 'HUD: danach liegt genau ein Blatt (die Lobby) auf dem Spiel');

// settings, and back
tap(back1!, '[data-lob="settings"]');
const sheet = live().find((c) => c.classList.contains('sheet'))!;
ok(!!sheet && sheet.dataset.fromLobby === '1' && !events.includes('pause:true') && sheet.textContent.includes('Einstellungen'), 'HUD: Zahnrad öffnet die Einstellungen, ohne das Spiel anzuhalten');
tap(sheet, '[data-x]');
ok(!!lobbyOverlay() && lobbyOverlay()!.classList.contains('quick') && !events.includes('pause:false'), 'HUD: „Fertig“ bringt die Lobby zurück');
settle();

// the game master's area (code 2580), the workshop in it, and back
dom.store.clear();
lobbyOverlay()!.querySelector('.lob-brand')!.dispatchEvent(new FakeEvent('pointerdown', { pointerId: 1, button: 0, clientX: 0, clientY: 0 }));
clock.tick(GM_HOLD_MS);
const codeSheet = live().find((c) => c.classList.contains('gm-code'));
ok(!!codeSheet && !hud.lobby.isOpen && codeSheet.dataset.fromLobby === '1' && !!codeSheet.querySelector('input[inputmode="numeric"][data-code]'), 'HUD: langes Drücken öffnet das Blatt „Game Master“ mit Zahlenfeld');
(q(codeSheet!, '[data-code]') as unknown as { value: string }).value = '2580';
tap(codeSheet!, '[data-ok]');
ok(await settleAsync(() => !!live().find((c) => c.classList.contains('gm-area'))), 'HUD: Code 2580 öffnet den Game-Master-Bereich');
const area = live().find((c) => c.classList.contains('gm-area'))!;
tap(area, '[data-werk]');
const werk = live().find((c) => c.classList.contains('sheet'));
ok(!!werk && werk.dataset.fromLobby === 'gm' && werk.textContent.includes('Alien-Werkstatt') && !events.includes('pause:true'), 'HUD: „Monster-Regler“ öffnet die echte Alien-Werkstatt, ohne das Spiel anzuhalten');
{
  const al = await import('../src/game/aliens.ts');
  const species = werk!.querySelectorAll('.alien').map((card) => card.dataset.sp);
  ok(species.length === al.SPECIES_IDS.length && al.SPECIES_IDS.every((id) => species.includes(id)) && werk!.textContent.includes('Gribber'),
    'HUD: die Werkstatt zeigt jede Alien-Art genau einmal (mit dem Gribber)');
  // Variante und Farbe des Nippelzwickers in der Detailansicht
  const pick = (key: string, v: string) => { tap(werk!, `[data-al-knopf="${key}"]`); tap(werk!, `[data-al-lage="${key}"] .al-ein[data-v="${v}"]`); };
  const shown = (key: string) => q(werk!, `[data-al-knopf="${key}"]`).textContent;
  tap(werk!, '[data-more="nippel"]');
  tap(werk!, '[data-al-knopf="variante"]');
  ok(werk!.querySelectorAll('[data-al-lage="variante"] .al-ein').length === 5 && q(werk!, '[data-al-lage="variante"] .al-ein[data-v="standard"]').getAttribute('aria-selected') === 'true', 'Werkstatt: beim Nippelzwicker die Liste „Variante“ mit fünf Einträgen (Standard gewählt)');
  tap(werk!, '[data-al-lage="variante"] [data-al-zu]');
  tap(werk!, '[data-al-knopf="farbe"]');
  ok(werk!.querySelectorAll('[data-al-lage="farbe"] .al-ein').length === 6 && q(werk!, '[data-al-lage="farbe"] .al-ein[data-v="gebiet"]').classList.contains('sel'), 'Werkstatt: und die Liste „Farbe“ mit sechs Einträgen (nach Gebiet gewählt)');
  tap(werk!, '[data-al-lage="farbe"] [data-al-zu]');
  pick('variante', 'elite');
  ok(al.variantOf('nippel') === 'elite' && shown('variante').includes('Elite') && q(werk!, '[data-farbe-note]').textContent.includes('gold'), 'Werkstatt: Elite gewählt, die Zeile darunter sagt, dass Elite gold bleibt');
  pick('farbe', 'sumpf');
  ok(al.farbeChoiceOf('nippel') === 'sumpf' && shown('farbe').includes('Sumpf'), 'Werkstatt: Farbe Sumpf gewählt');
  pick('variante', 'blutung');
  ok(al.variantOf('nippel') === 'blutung' && q(werk!, '[data-farbe-note]').textContent.includes('Sumpf'), 'Werkstatt: Blutung trägt die gewählte Farbe (Zeile nennt sie)');
  tap(werk!, '[data-reset="nippel"]');
  ok(al.variantOf('nippel') === 'standard' && al.farbeChoiceOf('nippel') === 'gebiet' && shown('variante').includes('Standard') && shown('farbe').includes('Nach Gebiet'), 'Werkstatt: „Zurücksetzen“ bringt Standard und Farbe nach Gebiet');
  tap(werk!, '[data-back]');
  tap(werk!, '[data-more="zwick"]');
  ok(!werk!.querySelector('[data-al="variante"]') && !werk!.querySelector('[data-al="farbe"]'), 'Werkstatt: der Zwickkäfer hat keine Varianten und Farben');
  tap(werk!, '[data-back]');
  al.resetAll();
}
tap(werk!, '[data-x]');
const area2 = live().find((c) => c.classList.contains('gm-area'));
ok(!!area2 && !hud.lobby.isOpen, 'HUD: „Zurück“ der Werkstatt führt in den Game-Master-Bereich');
tap(area2!, '.gm-back');
ok(!!lobbyOverlay() && lobbyOverlay()!.classList.contains('quick') && hud.lobby.isOpen, 'HUD: „Zurück“ des Game-Master-Bereichs führt in die Lobby');
settle();
dom.store.clear();

// in the game itself the sheets do what they did before: they pause, and no lobby comes back
events.length = 0;
(priv.close as (r: boolean) => void).call(hud, false);
clock.tick(1000);
(priv.settings as (b: boolean) => void).call(hud, false);
ok(events.join() === 'pause:true' && live().length === 1 && !live()[0].dataset.fromLobby, 'HUD (im Spiel): Einstellungen halten das Spiel an');
tap(live()[0], '[data-x]');
clock.tick(1000);
ok(events.join() === 'pause:true,pause:false' && live().length === 0 && !hud.lobby.isOpen, 'HUD (im Spiel): „Fertig“ lässt das Spiel weiterlaufen, keine Lobby kommt zurück');
// (die Werkstatt hat seit den GM-Planeten Parameter – Fokus-Art und Herkunftsplanet –, der Weg aus dem Kampf bleibt trotzdem zu: kein Knopf im Gerüst)
ok(!/data-a="species"/.test(String(Hud.prototype.constructor)) && !hudHtml(art as never).includes('data-a="species"') && !hudHtml(art as never).includes('data-a="build" data-what="species"'), 'HUD (im Spiel): kein Knopf „Arten“ mehr, die Werkstatt hat keinen Weg aus dem Kampf');

// Die Rückfrage über der Pause darf den Lauf auch nicht kurz fortsetzen.
const { Sim } = await import('../src/game/sim.ts');
priv.sim = new Sim(7);
events.length = 0;
(priv.pauseScreen as () => void).call(hud);
const pause = live()[0];
const askLobby = () => tap(pause, '[data-x="lobby"]');
const stillPaused = () => events.join() === 'pause:true' && hud.blocked && live().length === 1
  && live()[0] === pause && dom.windowListeners('keydown') === 0;
askLobby();
askLobby();
ok(live().length === 2 && events.join() === 'pause:true' && q(app, '[data-lobby-ask] h2').textContent === 'Zurück in die Lobby?',
  'Pause: zweimal „Zur Lobby“ öffnet nur eine Rückfrage');
tap(app, '[data-lobby-no]');
ok(stillPaused(), 'Abbrechen lässt die Pause unverändert');
askLobby();
dom.press('Escape');
ok(stillPaused(), 'Esc schließt nur die Rückfrage über der Pause');
askLobby();
tap(app, '[data-lobby-ask]');
ok(stillPaused(), 'Tipp daneben lässt dieselbe Pause offen');
askLobby();
const yes = q(app, '[data-lobby-yes] span');
yes.click();
yes.click();
ok(events.join() === 'pause:true,lobby' && !hud.blocked && !live().length && dom.windowListeners('keydown') === 0,
  'Pause: Bestätigen wechselt genau einmal zur Lobby, ohne den Lauf fortzusetzen');
clock.tick(300);

events.length = 0;
(priv.pauseScreen as () => void).call(hud);
tap(live()[0], '[data-x="lobby"]');
const stale = q(app, '[data-lobby-yes]');
hud.close();
stale.click();
ok(events.join() === 'pause:true,pause:false' && !live().length && dom.windowListeners('keydown') === 0,
  'Schließen der Pause von außen entfernt die Rückfrage und alle ihre Listener');

// Auswertung: Alle Abbruchwege lassen das Blatt und den Lauf unangetastet.
events.length = 0;
Object.assign(priv, { herald: { clear() {} }, nums: { clear() {} } });
hud.results(new Sim(7), true);
const result = live()[0];
const retry = () => tap(result, '[data-restart]');
const stillOver = () => !events.length && hud.blocked && live().length === 1 && live()[0] === result
  && !dom.windowListeners('keydown') && !app.querySelector('.bn-ask');
retry();
retry();
ok(live().length === 2 && !events.length && q(app, '[data-restart-ask] h2').textContent === 'Nochmal spielen?'
  && q(app, '[data-restart-yes]').textContent === 'Ja, nochmal spielen', 'Doppeltipp öffnet eine einzige Neustartfrage');
tap(app, '[data-restart-no]');
ok(stillOver(), 'Abbrechen lässt das Ergebnis offen');
retry();
dom.press('Escape');
ok(stillOver(), 'Esc lässt das Ergebnis offen');
retry();
tap(app, '[data-restart-ask]');
ok(stillOver(), 'Tipp daneben lässt das Ergebnis offen');
retry();
const restart = q(app, '[data-restart-yes] span');
restart.click();
restart.click();
ok(events.join() === 'restart' && !hud.blocked && !live().length && !dom.windowListeners('keydown'),
  'Bestätigen startet genau einmal und entfernt Ergebnis, Dialog und Tastatur-Listener');
clock.tick(400);

// a sheet replaces the lobby for good when it was not opened from it
hud.title(); settle();
const l2 = lobbyOverlay()!;
(priv.settings as (b: boolean) => void).call(hud, false);
ok(l2.classList.contains('swap') && !hud.lobby.isOpen, 'HUD: ein anderes Blatt nimmt der Lobby den Platz (sie wird sauber beendet)');
tap(live()[0], '[data-x]'); clock.tick(1000);
ok(live().length === 0 && dom.windowListeners('keydown') === 0 && clock.pending === 0, 'HUD: am Ende ist nichts offen, nichts läuft, nichts lauscht');

console.log(bad ? `\n${bad} Prüfung(en) nicht bestanden` : '\nLobby-Lauf: alles in Ordnung');
process.exit(bad ? 1 : 0);
