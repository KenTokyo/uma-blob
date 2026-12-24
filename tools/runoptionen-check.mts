import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { FakeEl, FakeEvent, installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    return next(url, ctx);
  },
});
const dom = installDom({ storage: true });
window.innerHeight = 667;
const R = await import('../src/game/runoptionen.ts');
const { RUNOPTIONEN_KEY: key, STANDARD_RUNOPTIONEN: defaults } = R;
assert.equal(key, 'ab.runoptionen.v1');
assert.equal(defaults.autoSpeichern, true);
dom.store.set(key, '{kaputt');
assert.deepEqual(R.ladeRunOptionen(), defaults);
assert.deepEqual(R.sanitizeRunOptionen({
  heilungZwischenStationen: 103, manaRegenZwischenStationen: -2, autoSpeichern: 'false',
  testStartLevel: 42, cooldownsBehalten: 0, buffsUeberStationen: null, fremd: true,
  testStartTeile: { tackle: 2, schere: 5, panzer: 0, fehlt: 1, constructor: 2, toString: 1 },
  testStartArtefakte: ['zeit', 'zeit', 1, 'fehlt', 'constructor', 'sterne'],
}), { ...defaults, heilungZwischenStationen: 100, manaRegenZwischenStationen: 0, testStartLevel: 10,
  testStartTeile: { schere: 3 }, testStartArtefakte: ['zeit', 'sterne'] });
assert.deepEqual(R.sanitizeRunOptionen({ testStartLevel: -3, testStartTeile: { schere: '3' }, heilungZwischenStationen: Infinity }), defaults);
const kaputt = () => { throw Error('gesperrt'); };
R.ladeRunOptionen({ getItem: kaputt, setItem: kaputt, removeItem: kaputt });
let meldungen = 0;
const ab = R.onRunOptionen(() => { meldungen++; });
R.setzeRunOptionen({ testStartLevel: 5 });
assert.equal(R.runOptionen().testStartLevel, 5);
assert.equal(R.runOptionenGespeichert(), false);
ab();
R.resetRunOptionen();
assert.equal(meldungen, 1);
R.ladeRunOptionen();
R.resetRunOptionen();
assert(!dom.store.has(key));

const { mountGmArea } = await import('../src/ui/gm.ts');
const root = new FakeEl('div');
root.className = 'overlay gm';
dom.body.appendChild(root);
const stop = mountGmArea(root as unknown as HTMLElement, {
  audio: { play() {} }, fx: new Proxy({}, { get: () => () => {} }), back: () => assert.fail('Lobby'),
} as unknown as import('../src/ui/gm.ts').GmAreaDeps);
function q(sel: string) {
  const el = root.querySelector(sel);
  assert(el, sel);
  return el;
}
const open = () => q('[data-gm="run"]').click();
const taste = (sel: string, key: string) => q(sel).dispatchEvent(new FakeEvent('keydown', { key }));
open();
assert.equal(root.querySelectorAll('[role="slider"]').length, 3);
assert.equal(root.querySelectorAll('[role="switch"]').length, 3);
taste('[data-rg-bahn="heilungZwischenStationen"]', 'End');
taste('[data-rg-bahn="manaRegenZwischenStationen"]', 'ArrowUp');
taste('[data-rg-bahn="testStartLevel"]', 'ArrowRight');
for (const k of ['cooldownsBehalten', 'buffsUeberStationen', 'autoSpeichern']) q('[data-t="' + k + '"]').click();
q('[data-al-knopf="teil|"]').click();
assert(!root.querySelector('[data-v="tackle"]'));
assert(q('.al-lage').classList.contains('blatt'));
taste('.al-lage [data-v="schere"]', 'Enter');
q('[data-act="stufe"][data-v="3"]').click();
q('[data-al-knopf="artefakt|"]').click();
q('.al-lage [data-v="zeit"]').click();
const soll = { heilungZwischenStationen: 100, manaRegenZwischenStationen: 1, testStartLevel: 2,
  cooldownsBehalten: !defaults.cooldownsBehalten, buffsUeberStationen: !defaults.buffsUeberStationen,
  autoSpeichern: false, testStartTeile: { schere: 3 }, testStartArtefakte: ['zeit'] };
assert.deepEqual(JSON.parse(dom.store.get(key)!), soll);
R.runOptionen().testStartArtefakte.pop();
assert.deepEqual(R.runOptionen(), soll);
assert.deepEqual(R.ladeRunOptionen(), soll);
dom.press('Escape');
window.innerWidth = 1280;
window.matchMedia = () => ({ matches: true } as MediaQueryList);
open();
assert.equal(q('[data-act="stufe"][data-v="3"]').getAttribute('aria-pressed'), 'true');
q('[data-al-knopf="teil|"]').click();
assert(q('.al-lage').classList.contains('klapp'));
assert(!root.querySelector('.al-lage [data-v="schere"]'));
taste('.al-lage .al-ein', 'Escape');
q('[data-act="ohneTeil"]').click();
q('[data-act="ohneArt"]').click();
assert.deepEqual(R.runOptionen().testStartTeile, {});
assert.deepEqual(R.runOptionen().testStartArtefakte, []);
q('[data-act="ask"]').click();
q('[data-act="yes"]').click();
assert.deepEqual(R.runOptionen(), defaults);
assert(!dom.store.has(key));
q('[data-back]').click();
open();
q('.gm-bg').dispatchEvent(new FakeEvent('pointerdown'));
q('.gm-bg').click();
q('[data-gm="run"]');
stop();
assert.equal(dom.windowListeners('keydown'), 0);
console.log('Run-Optionen ✓ Bereinigung, Speicher, alle acht Einstellungen, Zurückstellen und Rückwege');
