/** Auftrag 007 (Gespräch 9): zweistufige Lobby – Planetenübersicht nur mit Planeten, Stationen erst nach Auswahl.
 *  Geprüft ohne Browser: Übersicht ohne Stationskette/-namen/Status/Starten; offener Planet öffnet die Planetenansicht
 *  mit Planet im Zentrum, räumlich getrennten Stationspunkten auf dem Ring, Statuszeile, Rückweg, Starten; gesperrter
 *  Planet nur mit Sperr-Hinweis; Wechsel dreht Ring/Planet zur gewählten Station; offene/abgeschlossene Stationen,
 *  reine NPC-Station, Tastatur (Pfeile, Enter, Esc, Tabs), GM-Änderungen, wenige/viele Stationen, CSS/Design. */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FakeEl, FakeEvent, installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.includes('/node_modules/') && url.endsWith('.ts')) return { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true };
    return next(url, ctx);
  },
});

let bad = 0, good = 0;
const ok = (c: boolean, msg: string) => { if (c) good++; else bad++; console.log(`${c ? '✓' : '✗'} ${msg}`); };
const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const dom = installDom({ fine: true, storage: true });
const { clock } = dom;
const warn = console.warn;
console.warn = () => {};

const ST = await import('../src/game/stationen.ts');
const M = await import('../src/game/spielmodi.ts');
const { Lobby } = await import('../src/ui/lobby.ts');
const { PLANETS, TERMINAL, planetTitle, setzePlanetOffenOverride, unlockHint } = await import('../src/ui/lobbydata.ts');
const { usePreviewEnv } = await import('../src/ui/heldenwahl3d.ts');
usePreviewEnv({ gl() { throw new Error('kein WebGL im Test'); }, blob() { throw new Error('unerwartet'); }, copy: () => false });

const audio = {
  sfxOn: true, musicOn: false, volume: 0.8, context: null as null | { state: string },
  played: [] as (string | number)[][],
  play(name: string, ...r: number[]) { this.played.push([name, ...r]); },
  setSfx(v: boolean) { this.sfxOn = v; }, setMusic(v: boolean) { this.musicOn = v; }, setVolume(v: number) { this.volume = v; },
  unlock() { this.context = { state: 'running' }; },
};
const fxCalls: unknown[][] = [];
const fx = new Proxy({}, { get: (_t, name: string) => (...args: unknown[]) => { fxCalls.push([name, ...args]); } });
const art = { hero: 'hero.png', species: { zwick: 'z.png', falter: 'f.png', panzer: 'p.png', spucker: 's.png', heiler: 'h.png', nippel: 'n.png' } };
const q = (root: FakeEl, sel: string) => { const e = root.querySelector(sel); if (!e) throw new Error(`nichts für ${sel}`); return e; };
const txt = (root: FakeEl, sel: string) => q(root, sel).textContent;
const tap = (root: FakeEl, sel: string) => q(root, sel).click();
const stationBtn = (root: FakeEl, nr: number) => q(root, `[data-lob="station"][data-nr="${nr}"]`);
const stationMarkers = (root: FakeEl) => [...root.querySelectorAll('.lob-orbit [data-lob="station"]')];
const turnRad = (root: FakeEl) => Number((q(root, '[data-stage]').style.getPropertyValue('--orbit-turn') || '0deg').replace('deg', ''));

function fresh() {
  for (const p of PLANETS) setzePlanetOffenOverride(p.id, undefined);
  localStorage.removeItem(ST.STATIONEN_KEY);
  localStorage.removeItem(ST.STATIONEN_GM_KEY);
  localStorage.setItem('ab.dna.v1', '{"dna":9}');
  ST.ladeStationen(localStorage as unknown as Storage);
  ST.ladeStationenGm(localStorage as unknown as Storage);
  ST.stationenZurueck();
  ST.stationenGmZurueck();
  M.nimmStart();
  localStorage.removeItem(ST.STATIONEN_GM_KEY);
  audio.played.length = 0;
  fxCalls.length = 0;
}
const runs: ReturnType<typeof M.aktuelleStartWahl>[] = [];
function lobbyWith(plugin?: Parameters<Lobby['plug']>[0]) {
  const lobby = new Lobby({
    audio: audio as never, fx: fx as never, art: art as never,
    hooks: { start: () => runs.push(M.aktuelleStartWahl()), gm() {}, settings() {}, help() {}, page() {} },
  });
  if (plugin) lobby.plug(plugin);
  const root = new FakeEl('div');
  root.className = 'overlay lobby';
  dom.body.appendChild(root);
  const stop = lobby.mount(root as never, true);
  return { lobby, root, stop };
}
const selectedMarker = (root: FakeEl) => q(root, '[data-lob="station"].sel');
const angleOf = (el: FakeEl) => Number((el.style.getPropertyValue('--a') || '0deg').replace('deg', ''));
const norm = (n: number) => ((n % 360) + 360) % 360;
const atFocus = (root: FakeEl) => Math.abs(((norm(angleOf(selectedMarker(root)) + turnRad(root)) + 180) % 360) - 180) < 0.01;

// ================================================================ 1. Übersicht: nur Planeten
console.log('\n— Planetenübersicht');
fresh();
{
  const { root, stop } = lobbyWith();
  ok(!root.querySelector('[data-lob="expedition"]'), 'Übersicht ohne Expeditionsknopf');
  ok(root.dataset.view === 'planets' && q(root, '.lob-screen').dataset.view === 'planets' && q(root, '[data-stage]').dataset.view === 'planets', 'Einstieg ist die Planetenübersicht (data-view planets)');
  ok(txt(root, '[data-pname]') === 'Moosmond' && txt(root, '[data-psub]').length > 0 && q(root, '.lob-open').textContent.includes('offen') && !q(root, '.lob-open').classList.contains('done'),
    'Übersicht zeigt den Planetnamen „Moosmond“, Zeile und Zustand „offen“');
  ok(!root.querySelector('[data-go]') && !root.querySelector('.lob-route') && !root.querySelector('[data-route]') && !root.querySelector('[data-station-status]')
    && !root.querySelector('[data-lob="station"]') && !root.querySelector('[data-orbit]') && q(root, '[data-route-slot]').children.length === 0 && q(root, '[data-orbit-slot]').children.length === 0 && q(root, '[data-action-slot]').children.length === 0,
    'Übersicht: keine Stationskette, keine Stationsnamen, keine Statuszeile, keine Stationen, kein „Starten“');
  ok(!root.textContent.includes('Einschlagstelle') && !root.textContent.includes('Station 1/') && !/Starten/.test(root.textContent), 'Übersichtstext enthält weder Stationsnamen noch Station x/n noch „Starten“');
  const arrows = root.querySelectorAll('.lob-arrow').filter((b) => !b.hasAttribute('hidden'));
  ok(arrows.length === 2 && root.querySelectorAll('.lob-dot').length === PLANETS.length && root.querySelectorAll('.lob-dot').filter((d) => !d.hasAttribute('hidden')).length === PLANETS.length
    && root.querySelector('[data-lob="prev"]')!.getAttribute('aria-label') === 'Voriger Planet' && root.querySelector('[data-lob="next"]')!.getAttribute('aria-label') === 'Nächster Planet',
    'vorhandene Planetenauswahl: zwei Pfeile und ein Punkt je Planet');
  const stage = q(root, '[data-stage]');
  ok(stage.dataset.lob === 'planet' && stage.getAttribute('tabindex') === '0' && !stage.hasAttribute('hidden') && q(root, '.lob-name').dataset.lob === 'planet' && root.querySelectorAll('.lob-ball').length === 1,
    'Planet selbst ist der Tipp-/Klick-/Enter-Zielpunkt der Übersicht');
  ok(fxCalls.filter((c) => c[0] === 'halo').length === 0, 'in der Übersicht leuchtet noch kein Starten-Knopf');
  clock.tick(5000);

  // gesperrter Planet über Pfeil, Tipp, Enter: nur Sperr-Hinweis
  tap(root, '[data-lob="next"]');
  const p2 = PLANETS[1];
  ok(q(root, '[data-pname]').textContent === p2.name && q(root, '.lob-open').textContent.includes('gesperrt') && q(root, '.lob-open').classList.contains('shut') && q(root, '[data-lock]').classList.contains('on')
    && q(root, '[data-lockhint]').textContent === unlockHint(p2) && !root.querySelector('[data-go]') && stationMarkers(root).length === 0 && !root.querySelector('.lob-route'),
    `${p2.name}: gesperrt, Sperrplakette, keine Stationen, kein „Starten“`);
  ok(q(root, '[data-stage]').dataset.open === 'false' && root.querySelectorAll('.lob-dot.on').length === 1 && q(root, '.lob-dot.on').getAttribute('data-i') === '1', 'Bühne und Auswahlpunkt folgen dem gesperrten Planeten');
  const lockHint = txt(root, '[data-said]');
  ok(lockHint === TERMINAL.arrive(p2) && lockHint.includes('gesperrt'), 'Terminal nennt den Sperr-Hinweis');
  clock.tick(5000);
  fxCalls.length = 0; audio.played.length = 0;
  tap(root, '.lob-planet');
  ok(root.dataset.view === 'planets' && q(root, '[data-stage]').dataset.planet === p2.id && !root.querySelector('.lob-route') && stationMarkers(root).length === 0 && !root.querySelector('[data-go]') && runs.length === 0,
    'Tipp auf gesperrten Planeten: bleibt Übersicht, keine Stationen, kein Start');
  ok(!root.querySelector('[data-lob="expedition"]'), 'Gesperrter Planet ohne Expeditionsknopf');
  ok(txt(root, '[data-said]') === TERMINAL.arrive(p2) && q(root, '.lob-planet').classList.contains('bump') && audio.played.some((p) => p[0] === 'crack') && fxCalls.some((c) => c[0] === 'burst' && c[3] === '#ff7a9a'),
    'gesperrter Planet antwortet im Terminal mit Sperr-Hinweis, Wackeln, dumpfem Klang und roten Funken');
  dom.press('Enter');
  ok(root.dataset.view === 'planets' && !root.querySelector('.lob-route') && !root.querySelector('[data-go]') && txt(root, '[data-said]') === TERMINAL.arrive(p2), 'Enter auf gesperrtem Planeten: wieder nur der Sperr-Hinweis');
  dom.press('ArrowLeft');
  ok(q(root, '[data-pname]').textContent === 'Moosmond' && q(root, '.lob-open').textContent.includes('offen') && root.dataset.view === 'planets', 'Pfeil links: zurück zu Moosmond in der Übersicht');
  clock.tick(5000);
  stop();
}

// ================================================================ 2. Offener Planet: Stationen, Drehung, Rückweg
console.log('\n— Planetenansicht mit Stationspunkten');
fresh();
{
  const events: string[] = [];
  const { lobby, root, stop } = lobbyWith((view) => {
    view.onView((open) => events.push(`view:${open}`));
    view.onTurn((deg) => events.push(`turn:${deg.toFixed(2)}`));
    view.onPlanet((p) => events.push(`planet:${p.id}`));
  });
  tap(root, '.lob-name');
  ok(root.dataset.view === 'planet' && q(root, '.lob-screen').dataset.view === 'planet' && q(root, '[data-stage]').dataset.view === 'planet' && events.includes('view:true'),
    'Klick auf den offenen Planeten öffnet seine Planetenansicht (data-view planet, Plug-in erfährt es)');
  ok(txt(root, '[data-pname]') === planetTitle(PLANETS[0]) && txt(root, '[data-psub]') === PLANETS[0].sub && q(root, '.lob-open').textContent.includes('offen'),
    'Planetenansicht zeigt Planet 1 · Moosmond samt Zeile und Zustand');
  const back = q(root, '[data-lob="back"]');
  ok(back.tag === 'button' && back.textContent.includes('Zurück') && back.getAttribute('aria-label') === 'Zurück zur Planetenübersicht', 'klarer „Zurück“-Knopf zur Planetenübersicht');
  ok(!!root.querySelector('.lob-route') && txt(root, '.lob-route-lab').includes('7') && txt(root, '[data-station-status]') === 'Station 1/7 · Einschlagstelle · verfügbar · Kampf',
    'Statuszeile „Station 1/7 · Einschlagstelle · verfügbar · Kampf“ und Anzahl 7');
  const markers = stationMarkers(root);
  const orbit = q(root, '[data-orbit]');
  ok(markers.length === 7 && orbit.dataset.count === '7' && orbit.dataset.rings === '1' && root.querySelectorAll('.lob-orbit-ring').length === 1 && root.querySelectorAll('.lob-route-track').length === 0,
    'sieben Stationen als Punkte auf einem Ring, keine gerade Kette/Liste');
  ok(markers.every((b, i) => b.tag === 'button' && b.getAttribute('type') === 'button' && b.dataset.nr === String(i + 1) && b.dataset.id === `moosmond-${i + 1}`
    && b.closest('[data-stage]') === q(root, '[data-stage]') && b.closest('.lob-orbit-ring') === q(root, '.lob-orbit-ring') && b.getAttribute('tabindex') === null && !b.hasAttribute('disabled')
    && !!b.querySelector('.lob-st-nr') && !!b.querySelector('.lob-st-ico svg') && !!b.querySelector('.lob-st-state') && b.textContent.includes('moosmond') === false),
    'jeder Punkt ist ein normaler Tab-Knopf mit Nummer, Typ-Symbol und Zustandszeichen, im Zentrum um den Planeten');
  const angles = markers.map(angleOf);
  ok(new Set(angles.map((a) => a.toFixed(2))).size === 7 && angles.every((a, i) => Math.abs(a - [0, 35, 100, 145, -155, -80, 10][i]) < 0.01), 'die Punkte liegen geografisch verteilt (Längen 0°, 35°, 100°, 145°, −155°, −80°, 10°)');
  ok(q(root, '[data-lob="station"][data-nr="1"]').classList.contains('sel') && q(root, '[data-lob="station"][data-nr="1"]').getAttribute('aria-pressed') === 'true'
    && [2, 3, 4, 5, 6, 7].every((n) => stationBtn(root, n).dataset.zustand === 'gesperrt' && !stationBtn(root, n).classList.contains('sel')),
    'frisch: Station 1 (erste spielbare) vorausgewählt, 2–7 gesperrt');
  ok(atFocus(root) && turnRad(root) === 0, 'gewählter Punkt steht im Fokus (Winkel + Ringdrehung = 0°)');
  ok(markers.every((b) => b.style.getPropertyValue('--a').endsWith('deg')), 'jeder Punkt trägt seinen Winkel für die räumliche Anordnung');
  ok(root.querySelector('[data-go]') !== null && root.querySelector('[data-go]')!.textContent.includes('Starten') && root.querySelectorAll('[data-go]').length === 1
    && q(root, '[data-go]').getAttribute('aria-disabled') === 'false', 'genau ein aktiver „Starten“-Knopf in der Planetenansicht');
  const stage = q(root, '[data-stage]');
  ok(!stage.hasAttribute('data-lob') && !stage.hasAttribute('tabindex') && !q(root, '.lob-name').hasAttribute('data-lob') && q(root, '[data-lob="prev"]').hasAttribute('hidden') && q(root, '[data-lob="next"]').hasAttribute('hidden') && q(root, '.lob-dots').hasAttribute('hidden'),
    'in der Planetenansicht sind Planetenpfeile/-punkte verborgen; der Planet ist kein Öffnen-Ziel mehr');
  ok(fxCalls.some((c) => c[0] === 'halo' && c[4] === 'lobby-go'), '„Starten“ bekommt sein Leuchten (Tag lobby-go)');
  clock.tick(5000);

  // Fortschritt live: Station 1 abschließen → 2 wird verfügbar; Auswahl bleibt an stabiler Kennung
  ST.stationAbschliessen('moosmond', 1);
  ok(stationBtn(root, 1).dataset.zustand === 'abgeschlossen' && !!stationBtn(root, 1).querySelector('.lob-st-check') && stationBtn(root, 2).dataset.zustand === 'verfuegbar'
    && stationBtn(root, 2).getAttribute('aria-disabled') === 'false' && stationBtn(root, 1).classList.contains('sel'), 'Fortschritt kommt live an den Punkten an (1 Haken, 2 frei, Auswahl bleibt)');

  // Station 2 wählen: Ring und Planet drehen sich, Punkt 2 rückt in den Fokus
  events.length = 0;
  const beforeTurn = turnRad(root);
  stationBtn(root, 2).click();
  const afterTurn = turnRad(root);
  ok(stationBtn(root, 2).classList.contains('sel') && stationBtn(root, 1).getAttribute('aria-pressed') === 'false' && txt(root, '[data-station-status]') === 'Station 2/7 · Farnwald · verfügbar · Kampf',
    'Punkt 2 gewählt: Auswahl wechselt, Statuszeile nennt Station 2/7, Namen, Zustand, Typ');
  ok(afterTurn !== beforeTurn && Math.abs(afterTurn - (-35)) < 0.01 && atFocus(root), 'Planet dreht sich zur gewählten Station (Punkt 2 bei 0° im Fokus)');
  ok(events.filter((e) => e.startsWith('turn:')).length === 1 && events.some((e) => e.startsWith('turn:-')) && !events.some((e) => e.startsWith('planet:')),
    'Plug-in erfährt die Drehung, aber keinen Planetenwechsel');
  stationBtn(root, 1).click();
  ok(stationBtn(root, 1).classList.contains('sel') && turnRad(root) === 0 && atFocus(root) && events.filter((e) => e.startsWith('turn:')).length === 2,
    'Punkt 1 gewählt: zurück auf 0°, Punkt 1 im Fokus, zweite Drehung gemeldet');
  ST.stationAbschliessen('moosmond', 2);
  ok(stationBtn(root, 2).dataset.zustand === 'abgeschlossen' && stationBtn(root, 2).querySelector('.lob-st-check') !== null && stationBtn(root, 3).dataset.zustand === 'verfuegbar',
    'Station 2 abschließen: Haken an 2, Station 3 frei, live neu gezeichnet');

  // Zurück und erneut öffnen: Auswahl bleibt an der stabilen Kennung
  tap(root, '[data-lob="back"]');
  ok(root.dataset.view === 'planets' && events.includes('view:false') && !root.querySelector('.lob-route') && !root.querySelector('[data-orbit]') && stationMarkers(root).length === 0
    && !root.querySelector('[data-go]') && q(root, '[data-stage]').dataset.lob === 'planet' && q(root, '.lob-dots').hasAttribute('hidden') === false,
    '„Zurück“: wieder reine Planetenübersicht, keine Stationen, kein „Starten“, Planetenauswahl wieder da');
  ok(txt(root, '[data-pname]') === 'Moosmond' && txt(root, '[data-psub]') === PLANETS[0].sub && q(root, '.lob-open').textContent.includes('offen'), 'Übersicht zeigt wieder Planetname und Zustand');
  dom.press('Enter');
  ok(root.dataset.view === 'planet' && stationBtn(root, 1).classList.contains('sel') && atFocus(root) && txt(root, '[data-station-status]').includes('Station 1/7'),
    'erneut geöffnet: gewählte Station 1 bleibt erhalten, Punkt im Fokus');
  dom.press('Escape');
  ok(root.dataset.view === 'planets' && stationMarkers(root).length === 0 && !root.querySelector('.lob-route') && !root.querySelector('[data-go]'), 'Escape führt aus der Planetenansicht zurück in die Übersicht');
  ok(lobby.planet.id === 'moosmond', 'der gewählte Planet bleibt erhalten');
  stop();
  ok(dom.windowListeners('keydown') === 0 && clock.pending === 0, 'Lobby geschlossen: keine Zuhörer oder Zeitgeber übrig');
}

// ================================================================ 3. Starten, Heldenwahl, reine NPC-Station, Tastatur
console.log('\n— Starten und Tastatur');
fresh();
{
  ST.stationAbschliessen('moosmond', 1);
  const { root, stop } = lobbyWith();
  dom.press('Enter');
  ok(root.dataset.view === 'planet' && stationBtn(root, 2).classList.contains('sel') && stationBtn(root, 2).dataset.zustand === 'verfuegbar', 'Enter in der Übersicht öffnet Moosmond mit Station 2 vorausgewählt');
  // gewählte Station auswählen → Starten öffnet die Heldenwahl direkt für genau diese Station
  stationBtn(root, 1).click();
  q(root, '[data-go]').click();
  ok(!root.querySelector('.sw-sheet') && !!root.querySelector('.hw-sheet') && M.aktuelleStartWahl()?.modus === 'einzelmission' && M.aktuelleStartWahl()?.planet === 'moosmond' && M.aktuelleStartWahl()?.station === 1,
    '„Starten“ mit gewählter Station 1 öffnet die Heldenwahl direkt für Station 1');
  dom.press('Escape');
  clock.tick(400);
  ok(!root.querySelector('.hw-sheet') && M.aktuelleStartWahl() === null && root.dataset.view === 'planet' && !!root.querySelector('.lob-route'), 'Heldenwahl mit Esc: zurück zur Planetenansicht, Planetenansicht bleibt');
  // Tastatur in der Planetenansicht
  stationBtn(root, 2).click();
  ok(stationBtn(root, 2).classList.contains('sel') && stationBtn(root, 2).dataset.zustand === 'verfuegbar', 'Station 2 gewählt');
  dom.press('ArrowRight');
  ok(stationBtn(root, 1).classList.contains('sel') && root.dataset.view === 'planet' && q(root, '[data-stage]').dataset.planet === 'moosmond', 'Pfeil rechts: nächste freie Station (2 → 1), Planet bleibt');
  dom.press('ArrowLeft');
  ok(stationBtn(root, 2).classList.contains('sel'), 'Pfeil links: zurück zu Station 2');
  dom.press('ArrowUp');
  ok(stationBtn(root, 1).classList.contains('sel'), 'Pfeil hoch: vorige freie Station');
  dom.press('ArrowDown');
  ok(stationBtn(root, 2).classList.contains('sel'), 'Pfeil runter: nächste freie Station');
  dom.press('Home');
  ok(stationBtn(root, 1).classList.contains('sel'), 'Pos1: erste freie Station');
  dom.press('End');
  ok(stationBtn(root, 2).classList.contains('sel'), 'Ende: letzte freie Station');
  ok(stationMarkers(root).every((b) => b.tag === 'button' && b.getAttribute('tabindex') === null && !b.hasAttribute('disabled')) && q(root, '[data-lob="back"]').tag === 'button' && q(root, '[data-go]').tag === 'button',
    'Tabs: Zurück, Stationspunkte und Starten sind normale Schaltflächen');
  dom.press('Escape');
  ok(root.dataset.view === 'planets', 'Esc aus der Planetenansicht: zurück zur Übersicht');
  const stage = q(root, '[data-stage]');
  dom.press('Enter', stage);
  ok(root.dataset.view === 'planet', 'Enter auf dem fokussierten Planeten öffnet ihn ebenfalls');
  // Enter am Körper startet die gewählte Station (Station 2 bleibt gewählt)
  const beforeWahl = runs.length;
  dom.press('Enter');
  ok(!!root.querySelector('.hw-sheet') && !root.querySelector('.sw-sheet') && runs.length === beforeWahl && M.aktuelleStartWahl()?.station === 2,
    'Enter am Körper in der Planetenansicht startet die gewählte Station 2 (Heldenwahl)');
  dom.press('Escape');
  clock.tick(400);
  ok(!root.querySelector('.hw-sheet') && M.aktuelleStartWahl() === null && root.dataset.view === 'planet', 'Esc schließt die Heldenwahl, Planetenansicht bleibt');
  stop();
}

// reine NPC-Station: öffnet direkt Dialog/Weiter, kein Kampf/Heldenwahl
fresh();
{
  ST.stationAbschliessen('moosmond', 1); ST.stationAbschliessen('moosmond', 2); ST.stationAbschliessen('moosmond', 3);
  const { root, stop } = lobbyWith();
  tap(root, '.lob-planet');
  ok(root.dataset.view === 'planet' && stationBtn(root, 4).classList.contains('sel') && stationBtn(root, 4).dataset.typ === 'npc' && txt(root, '[data-station-status]').includes('NPC-Begegnung'),
    'Station 4 (NPC-Begegnung) ist erste spielbare Station und vorausgewählt');
  audio.played.length = 0;
  q(root, '[data-go]').click();
  ok(!!root.querySelector('.npc-sheet[data-npc-erscheint="true"]') && !root.querySelector('.hw-sheet') && !root.querySelector('.sw-sheet') && runs.length === 0,
    'Starten auf reiner NPC-Station: kein Kampf, keine Heldenwahl, Dialog öffnet direkt');
  if (root.querySelector('[data-npc="weiter"]')) tap(root, '[data-npc="weiter"]');
  ok(!root.querySelector('.npc-flow-backdrop') && root.dataset.view === 'planet' && stationBtn(root, 4).dataset.zustand === 'abgeschlossen'
    && stationBtn(root, 5).dataset.zustand === 'verfuegbar' && !!root.querySelector('.lob-route') && runs.length === 0,
    'Dialog „Weiter“ schließt: zurück zur Kartenansicht, Station 4 geschafft, Station 5 frei, kein Lauf gestartet');
  stop();
}

// ================================================================ 4. Fertiger Planet, GM-Änderung, wenige/viele Stationen
console.log('\n— Fertiger Planet, GM-Änderung, wenige/viele Stationen');
fresh();
{
  for (let n = 1; n <= 7; n++) ST.stationAbschliessen('moosmond', n);
  const { root, stop } = lobbyWith();
  ok(q(root, '.lob-open').textContent.includes('abgeschlossen') && q(root, '.lob-open').classList.contains('done') && !root.querySelector('[data-go]') && !root.querySelector('.lob-route'),
    'fertiger Planet: Übersicht zeigt „abgeschlossen“, weiterhin ohne Stationen/„Starten“');
  dom.press('Enter');
  ok(root.dataset.view === 'planet' && stationMarkers(root).length === 7 && stationMarkers(root).every((b) => b.dataset.zustand === 'abgeschlossen' && !!b.querySelector('.lob-st-check'))
    && stationBtn(root, 1).classList.contains('sel') && !!q(root, '[data-go]'), 'fertiger Planet geöffnet: alle sieben Punkte mit Haken, alle wählbar, Starten da');
  stationBtn(root, 7).click();
  ok(stationBtn(root, 7).classList.contains('sel') && atFocus(root) && txt(root, '[data-station-status]').includes('Station 7/7'), 'auch Station 7 auf dem fertigen Planeten wählbar und im Fokus');
  stop();
}
fresh();
{
  ST.stationAbschliessen('moosmond', 1);
  const { root, stop } = lobbyWith();
  tap(root, '.lob-planet');
  stationBtn(root, 2).click();
  ok(stationBtn(root, 2).classList.contains('sel'), 'Station 2 vor der GM-Änderung gewählt');
  ST.stationAendernById('moosmond-1', (c) => { c.name = 'Neue Einschlagstelle'; c.typ = 'npc'; });
  const m1 = stationBtn(root, 1);
  ok(m1.dataset.typ === 'npc' && m1.dataset.id === 'moosmond-1' && m1.textContent.includes('Neue Einschlagstelle') && stationBtn(root, 2).classList.contains('sel') && root.dataset.view === 'planet',
    'GM-Änderung (Name/Typ) kommt live an der Karte an, Auswahl bleibt an Station 2');
  stationBtn(root, 1).click();
  ok(txt(root, '[data-station-status]').includes('Station 1/7') && txt(root, '[data-station-status]').includes('Neue Einschlagstelle') && txt(root, '[data-station-status]').includes('NPC-Begegnung')
    && atFocus(root), 'GM-Name und -Typ erscheinen in der Statuszeile, gewählter Punkt im Fokus');
  // viele Stationen: über 12 hinaus → zwei Ringe, alle Punkte bleiben da
  for (let i = 0; i < 6; i++) ST.stationHinzufuegen('moosmond', { name: `Zusatz ${i + 1}` });
  const orbit = q(root, '[data-orbit]');
  const markers = stationMarkers(root);
  ok(markers.length >= 13 && orbit.dataset.rings === '2' && root.querySelectorAll('.lob-orbit-ring').length === 2 && q(root, '[data-stage]').dataset.rings === '2'
    && root.querySelectorAll('.lob-orbit-ring').every((r) => r.querySelectorAll('[data-lob="station"]').length >= 6),
    `viele Stationen (${markers.length}): zwei Ringe statt Überlappung, alle Punkte im DOM`);
  ok([...root.querySelectorAll('.lob-orbit-ring')].every((r) => { const as = [...r.querySelectorAll<FakeEl>('[data-lob="station"]')].map(angleOf); return new Set(as.map((a) => a.toFixed(2))).size === as.length; }),
    'auf jedem Ring hat jeder Punkt seinen eigenen Winkel');
  stop();
}
fresh();
{
  for (let n = 2; n <= 7; n++) ST.stationDeaktivieren(`moosmond-${n}`, true);
  const { root, stop } = lobbyWith();
  tap(root, '.lob-planet');
  ok(stationMarkers(root).length === 1 && q(root, '[data-orbit]').dataset.count === '1' && root.querySelectorAll('.lob-orbit-ring').length === 1
    && stationBtn(root, 1).classList.contains('sel') && atFocus(root) && txt(root, '[data-station-status]') === 'Station 1/1 · Einschlagstelle · verfügbar · Kampf',
    'wenige Stationen (1): ein Punkt, Status Station 1/1, im Fokus');
  ok(!!root.querySelector('[data-lob="expedition"]'), 'Auch mit einer Station ist die Expedition verfügbar');
  ST.stationDeaktivieren('moosmond-1', true);
  ok(q(root, '.lob-route').dataset.count === '0' && !root.querySelector('[data-lob="expedition"]'), 'Leere Stationskarte ohne Expeditionsknopf');
  stop();
}

console.log('\n— Expedition direkt von der Stationskarte');
for (const planet of ['moosmond', 'zuckerfrost']) {
  fresh();
  if (planet === 'zuckerfrost') {
    for (let nr = 1; nr <= 7; nr++) ST.stationAbschliessen('moosmond', nr);
  }
  ST.stationAbschliessen(planet, 1);
  const { root, stop } = lobbyWith();
  if (planet === 'zuckerfrost') tap(root, '[data-lob="next"]');
  tap(root, '[data-stage]');
  ok(root.dataset.view === 'planet' && q(root, '[data-stage]').dataset.planet === planet, `${planet}: Stationskarte geöffnet`);
  stationBtn(root, 2).click();
  const button = q(root, '.lob-route [data-lob="expedition"]');
  ok(button.tag === 'button' && button.textContent === 'Alle 7 am Stück' && !button.hasAttribute('disabled')
    && root.querySelectorAll('[data-lob="expedition"]').length === 1, `${planet}: ein eigener Expeditionsknopf`);
  const before = runs.length;
  const isExpedition = (w: ReturnType<typeof M.aktuelleStartWahl>) => w?.modus === 'expedition' && w.planet === planet && w.station === 1;
  for (const action of ['Esc', 'Zurück', 'Los']) {
    button.click();
    button.click();
    ok(isExpedition(M.aktuelleStartWahl()) && runs.length === before && !root.querySelector('.sw-sheet')
      && root.querySelectorAll('.hw-sheet').length === 1 && dom.windowListeners('keydown') === 2 && dom.windowListeners('resize') === 1,
      `${planet}: Doppelklick öffnet genau eine Heldenwahl für die Expedition ab Station 1`);
    if (action === 'Los') {
      const go = q(root, '[data-hw-go]');
      go.click();
      go.click();
      ok(runs.length === before + 1 && isExpedition(runs[before]), `${planet}: „Los“ startet die Expedition genau einmal`);
    } else {
      if (action === 'Esc') dom.press('Escape');
      else tap(root, '[data-hw-back]');
      ok(runs.length === before && M.aktuelleStartWahl() === null && !root.querySelector('.hw-sheet')
        && root.dataset.view === 'planet' && stationBtn(root, 2).classList.contains('sel'),
        `${planet}: ${action} verwirft die Expedition und lässt Station 2 ausgewählt`);
    }
    ok(dom.windowListeners('keydown') === 1 && dom.windowListeners('resize') === 0, `${action}: nur die Lobby lauscht weiter`);
  }
  stop();
}

// ================================================================ 5. CSS: räumliche Punkte, Drehung, Handy/Rechner, reduzierte Bewegung
console.log('\n— CSS und Gestaltung');
{
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');
  const css = strip(read('src/ui/lobby.css'));
  ok([...css].reduce((n, c) => n + (c === '{' ? 1 : c === '}' ? -1 : 0), 0) === 0 && (css.match(/\(/g) ?? []).length === (css.match(/\)/g) ?? []).length, 'lobby.css: Klammern gehen auf');
  ok(/@property --orbit-turn \{[\s\S]*?syntax: '<angle>';[\s\S]*?inherits: true;/.test(css) && /\.lob-stage \{[^}]*transition: --orbit-turn/.test(css),
    'lobby.css: der Drehwinkel wird als Winkel sanft übergeblendet (ruhige Drehung)');
  ok(/\.lob-orbit-slot \{[^}]*position: absolute; inset: 0/.test(css) && /\.lob-orbit-ring \{[^}]*position: absolute; left: 50%; top: 50%/.test(css)
    && /\.lob-station \{[\s\S]*?position: absolute;[\s\S]*?transform: rotate\(var\(--a\)\) translateX\(var\(--lob-r\)\) rotate\(calc\(-1 \* var\(--a\) - var\(--orbit-turn\)\)\) scaleY\(var\(--lob-un-squash\)\)/.test(css),
    'lobby.css: Stationspunkte sitzen absolut auf dem Ring um den Planeten und drehen sich mit ihm zur gewählten Station');
  ok(!/\.lob-route-track/.test(css) && !/\.lob-station \+ \.lob-station::before/.test(css) && !/\.lob-route[^_]*display:\s*flex[^}]*\.lob-station/.test(css), 'lobby.css: keine gerade Stationskette/Liste, keine Verbindungslinien');
  ok(/\.lob-station \.lob-st-nr/.test(css) === false && /\.lob-st-nr \{/.test(css) && /\.lob-st-ico, \.lob-st-state \{[^}]*position: absolute/.test(css)
    && /\.lob-st-check/.test(css) && /\.lob-st-dot/.test(css) && /\.lob-station\.sel \{[\s\S]*?scale:/.test(css),
    'lobby.css: jeder Punkt trägt Nummer, Typ-Symbol und Zustand (Schloss/Licht/Haken); Auswahl rückt in den Fokus');
  ok(/\.lob-orbit\[data-rings="2"\]/.test(css) && /\.lob-orbit\[data-rings="3"\]/.test(css) && /\.lob-orbit\[data-dense="1"\]/.test(css) && /\.lob-orbit\[data-count="1"\]/.test(css),
    'lobby.css: wenige, dichte und viele Stationen (1, 10–12, zwei/drei Ringe) sind eigens gestaltet');
  ok(/\.lob-screen\[data-view="planet"\] \.lob-stage \{[^}]*min-height: 17em/.test(css) && /\.lob-screen\[data-view="planet"\] \.lob-planet \{ --pl: min\(/.test(css)
    && /@media \(max-height: 700px\) and \(max-width: 879px\)/.test(css) && /@media \(min-width: 880px\) and \(min-height: 560px\)/.test(css)
    && /\.lob-screen\[data-view="planet"\] \.lob-stage \{ min-height: 23em; \}/.test(css),
    'lobby.css: Planet im Zentrum, Handy 375×667 hochkant und Rechner haben eigene Größen/Abstände');
  const reduced = css.match(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/)?.[0] ?? '';
  ok(reduced.includes('transition-duration: 0.01ms !important') && !/\.lob-(orbit|station)[^{]*\{[^}]*display:\s*none/.test(reduced),
    'prefers-reduced-motion kürzt die Drehung, blendet aber keine Punkte aus');
  ok(/\.lob-route-head \{[^}]*display: flex[^}]*flex-wrap: wrap/.test(css) && /\.lob-back \{/.test(css) && /\.lob-open\.done \{/.test(css),
    'Rückweg, Statuszeile und „abgeschlossen“ im Glas-/Terminal-Look gestaltet');
}

console.warn = warn;
console.log(`\n${good} Prüfungen bestanden${bad ? `, ${bad} nicht bestanden` : ''}`);
if (bad) process.exit(1);
