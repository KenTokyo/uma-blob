/** Stationsauswahl und Übergabe bis zum Start-Hook mit echtem Lobby-Controller. */
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { FakeEl, installDom } from './minidom.mts';
import type { StartWahl } from '../src/game/spielmodi.ts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    return next(url, ctx);
  },
});

const dom = installDom({ storage: true });
const { MODI, planetStationen, ladeStationen, schliesseStationAb, aktuelleStartWahl, nimmStart } = await import('../src/game/spielmodi.ts');
const { PLANETS, canStart } = await import('../src/ui/lobbydata.ts');
const { openStartwahl } = await import('../src/ui/startwahl.ts');
const { Lobby } = await import('../src/ui/lobby.ts');
const { currentHero } = await import('../src/game/helden.ts');
const { usePreviewEnv } = await import('../src/ui/heldenwahl3d.ts');
const stand = ladeStationen();
assert.equal(Object.keys(stand.planeten).length, 15);
const host = new FakeEl('div');
dom.body.appendChild(host);
const q = (selector: string) => {
  const el = host.querySelector(selector);
  assert.ok(el, selector);
  return el;
};
const tap = (selector: string) => q(selector).click();
const station = (nr: number) => q(`[data-station="${nr}"]`);
const startNr = () => Number(q('.sw-start').dataset.station);
const pressed = (el: FakeEl) => el.getAttribute('aria-pressed') === 'true';
const keys = () => dom.windowListeners('keydown');
const initial = keys();
const audio = { play() {}, unlock() {} };

for (const planet of PLANETS) {
  if (!Object.hasOwn(stand.planeten, planet.id)) {
    assert.equal(canStart(planet), false, planet.name);
    continue;
  }
  const sheet = openStartwahl(host as never, {
    audio, planet, from: host as never, weiter: () => assert.fail('unerwartetes Weiter'), closed: () => assert.fail('unerwartetes Zurück'),
  });
  assert.ok(q('[role="dialog"]').textContent.includes(planet.name));
  assert.equal(host.querySelectorAll('[data-station]').length, planetStationen(planet.id).length);
  for (const { nr, name } of planetStationen(planet.id)) {
    assert.equal(station(nr).querySelector('b')?.textContent, name);
    assert.equal(station(nr).querySelector('.sw-nr')?.textContent, String(nr));
    assert.equal(station(nr).dataset.zustand, nr === 1 ? 'offen' : 'gesperrt');
    assert.ok(station(nr).querySelector(nr === 1 ? 'small i' : 'small svg'));
  }
  sheet.stop();
  assert.equal(keys(), initial);
}
console.log('✓ Je Planet seine nummerierten Stationen mit Namen, Licht und Schlössern');

const runs: (StartWahl | null)[] = [];
const lobby = new Lobby({
  audio: audio as never, fx: new Proxy({}, { get: () => () => {} }) as never, art: { hero: 'hero.png', species: { falter: 'falter.png' } } as never,
  hooks: { start: () => runs.push(nimmStart()), gm() {}, settings() {}, help() {}, page() {} },
});
const stop = lobby.mount(host as never, true);
const lobbyKeys = keys();
assert.equal(host.querySelector('[data-go]'), null);
assert.equal(host.querySelector('.lob-route'), null);
host.querySelector('.lob-planet')!.click();
assert.equal(host.querySelector('.lob-screen')!.getAttribute('data-view'), 'planet');
assert.equal(host.querySelectorAll('.lob-orbit [data-lob="station"]').length, 7);
assert.equal(host.querySelectorAll('[data-go]').length, 1);
const expedition = '[data-modus="expedition"]';
const einzel = '[data-modus="einzelmission"]';
const planet = 'moosmond';
const open = () => {
  tap('[data-go]');
  assert.equal(host.querySelectorAll('.sw-sheet').length, 1);
  assert.equal(host.querySelectorAll('.hw-sheet').filter(el => !el.classList.contains('leave')).length, 0);
  assert.equal(keys(), lobbyKeys + 1);
  assert.ok(q('.lob-body').hasAttribute('inert'));
  assert.ok(pressed(q(expedition)) && host.querySelectorAll('[data-station]').every(pressed));
  assert.equal(startNr(), 1);
  assert.equal(q('.sw-text').textContent, MODI.expedition.text);
  assert.equal(aktuelleStartWahl(), null);
};
const checkBack = () => {
  assert.ok(!host.querySelector('.sw-sheet') && !host.querySelector('.hw-sheet'));
  assert.ok(!q('.lob-body').hasAttribute('inert'));
  assert.equal(aktuelleStartWahl(), null);
  assert.equal(keys(), lobbyKeys);
  assert.equal(runs.length, 0);
};
open();
assert.ok(q(expedition).textContent.includes(MODI.expedition.name));
assert.ok(q(einzel).textContent.includes(MODI.einzelmission.name));
tap(einzel);
assert.equal(q('.sw-text').textContent, MODI.einzelmission.text);
assert.equal(station(2).getAttribute('aria-disabled'), 'true');
tap('[data-station="2"] small');
assert.match(q('.sw-hint').textContent, /Station 1/);
assert.ok(pressed(station(1)) && !pressed(station(2)));
dom.press('ArrowRight');
assert.equal(startNr(), 1);
assert.equal(lobby.planet.id, planet);
dom.press('Escape', new FakeEl('input'));
const stale = q('[data-sw-go]');
dom.press('Escape');
stale.click();
checkBack();
open();
tap('[data-sw-back]');
checkBack();
console.log('✓ Modi, Sperrhinweis, fremdes Eingabefeld, Esc und Zurück ohne Start');

schliesseStationAb(planet, 1);
schliesseStationAb(planet, 2);
open();
tap(einzel);
assert.equal(startNr(), 3);
assert.equal(station(1).dataset.zustand, 'geschafft');
assert.match(station(2).textContent, /✓/);
assert.equal(station(3).dataset.zustand, 'offen');
assert.equal(station(4).dataset.zustand, 'gesperrt');
dom.press('ArrowRight');
assert.equal(startNr(), 1);
dom.press('ArrowLeft');
assert.equal(startNr(), 3);
tap('[data-station="2"] b');
assert.equal(startNr(), 2);
tap(expedition);
assert.equal(startNr(), 1);
assert.ok(host.querySelectorAll('[data-station]').every(pressed));

// Die Heldenwahl läuft hier wie im Browser ohne WebGL mit den CSS-Blobs.
usePreviewEnv({ gl() { throw new Error('kein WebGL im Test'); }, blob() { throw new Error('unerwartet'); }, copy: () => false });
function weiter(key: boolean, expected: StartWahl) {
  const warn = console.warn;
  console.warn = (msg, ...args) => { if (!String(msg).includes('kein WebGL')) warn(msg, ...args); };
  try {
    if (key) dom.press('Enter', q('.sw-start'));
    else tap('[data-sw-go]');
  } finally { console.warn = warn; }
  assert.deepEqual(aktuelleStartWahl(), expected);
  assert.ok(!host.querySelector('.sw-sheet') && host.querySelector('.hw-sheet'));
  assert.equal(keys(), lobbyKeys + 1);
  assert.equal(runs.length, 0);
}
weiter(false, { modus: 'expedition', planet, station: 1 });
dom.press('Escape');
checkBack();
open();
dom.press('ArrowRight');
assert.ok(pressed(q(einzel)));
dom.press('ArrowLeft');
const choice = { modus: 'einzelmission', planet, station: 2 } as const;
weiter(true, choice);
tap('[data-hero="pip"]');
tap('[data-hw-go]');
tap('[data-hw-go]');
assert.equal(currentHero(), 'pip');
assert.deepEqual(runs, [choice]);
assert.equal(aktuelleStartWahl(), null);
assert.equal(keys(), lobbyKeys);
console.log('✓ Vorauswahl, Pfeile, Wiederholung, Weiter und Enter, Abbruch und einmaliger Start mit PIP');

for (let nr = 3; nr <= 6; nr++) schliesseStationAb(planet, nr);
open();
tap(einzel);
assert.equal(startNr(), 7);
assert.equal(station(7).dataset.zustand, 'offen');
tap('[data-sw-back]');
schliesseStationAb(planet, 7);
open();
assert.ok(host.querySelectorAll('[data-station]').every(el => el.dataset.zustand === 'geschafft'));
stop();
assert.equal(keys(), initial);
assert.ok(!host.querySelector('.sw-sheet'));
assert.equal(dom.clock.pending, 0);
console.log('✓ Boss offen und geschafft, Abbau ohne Listener oder Zeitgeber');
