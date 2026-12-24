/** Gespräch 13 – Orte über den echten HUD-Weg mit Speicher und Browser-Ersatz. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { FakeEl, FakeEvent, installDom } from './minidom.mts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.endsWith('.ts')) return {
      format: 'module', source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'transform' }), shortCircuit: true,
    };
    return next(url, ctx);
  },
});
const dom = installDom({ storage: true });
const { Hud } = await import('../src/ui/hud.ts');
const { GM_KEY } = await import('../src/ui/gm.ts');
const { FACTORY_POIS, POI_LIMIT, POI_KEY, currentPois, ladePois, poisFuer } = await import('../src/game/pois.ts');
const { isFree, freeSpot } = await import('../src/game/encounters.ts');
const { WERK_LAYOUT } = await import('../src/game/layout.ts');
const { SPECIES_IDS, SLOT_IDS } = await import('../src/game/aliens.ts');
const { BASE_SPECIES } = await import('../src/game/data.ts');
const { Sim } = await import('../src/game/sim.ts');
ladePois();
dom.store.set(GM_KEY, JSON.stringify({ v: 1, open: true }));
const app = dom.body.appendChild(new FakeEl('div'));
const hud = Object.assign(Object.create(Hud.prototype), {
  root: app.appendChild(new FakeEl('div')), h: {}, audio: { play() {} }, fx: new Proxy({}, { get: () => () => {} }),
});
hud.gmArea();
const overlay = () => hud.overlay as FakeEl;
const q = (sel: string) => {
  const el = overlay().querySelector(sel);
  assert.ok(el, `Fehlt: ${sel}`);
  return el;
};
const tap = (sel: string) => q(sel).click();
const act = (action: string) => tap(`[data-act="${action}"]`);
const type = (sel: string, val: string) => {
  const el = q(sel);
  el.value = val;
  el.dispatchEvent(new FakeEvent('input'));
  el.dispatchEvent(new FakeEvent('change'));
};
const num = (key: string, val: string) => type(`[data-rg-feld="${key}"]`, val);
const openList = (k: string) => tap(`[data-al-knopf="pick|${k}"]`);
const choose = (k: string, v: string) => {
  openList(k);
  tap(`.al-lage .al-ein[data-v="${v}"]`);
  assert.ok(!overlay().querySelector('.al-lage'));
};
const first = () => currentPois()[0];
const enter = () => {
  assert.match(q('.gm-tile[data-gm="pois"]').textContent, /Orte/);
  tap('[data-gm="pois"]');
  assert.equal(overlay().dataset.fromLobby, 'gm');
  assert.equal(q('h1').textContent, 'Orte');
  assert.match(overlay().textContent, /gilt ab dem nächsten Lauf/);
};
enter();
const page = overlay();
const summary = q('.poi-card').textContent;
for (const term of ['Leuchtteich', 'Moosmond', 'Schimmerläufer', 'Level 2', '1 ×', 'An']) assert.ok(summary.includes(term), term);
act('enabled');
assert.ok(!first().enabled && !poisFuer('moosmond').length);
act('open');
act('enabled');
assert.equal(poisFuer('moosmond').length, 1);
type('[data-text="name"]', ' <Ufer> & ');
type('[data-text="displayName"]', ' ');
assert.equal(first().name, 'Ufer');
assert.equal(first().displayName, undefined);
assert.equal(new Sim(13).enemies.find(e => e.poi)?.unique?.name, BASE_SPECIES[first().species].name);
type('[data-text="displayName"]', 'Wache');
assert.equal(first().displayName, 'Wache');
openList('planet');
assert.equal(page.querySelectorAll('.al-lage .al-ein').length, 16);
q('.al-lage').dispatchEvent(new FakeEvent('keydown', { key: 'Escape' }));
assert.ok(!page.querySelector('.al-lage') && overlay() === page);
choose('planet', 'glutklumpen');
assert.ok(!poisFuer('moosmond').length && poisFuer('glutklumpen').length === 1);
choose('planet', '*');
assert.ok(poisFuer('moosmond').length && poisFuer('glutklumpen').length);
assert.ok(!page.querySelector('[data-t="variant"]'));
openList('species');
assert.equal(page.querySelectorAll('.al-lage .al-ein').length, SPECIES_IDS.length);
tap('.al-schleier');
choose('species', 'nippel');
choose('variant', 'elite');
assert.equal(first().variant, 'elite');
for (const slot of SLOT_IDS) q(`[data-al-knopf="pick|${slot}"]`);
choose('kopf', 'helm');
choose('kopf', 'hoerner');
choose('hand', 'gift');
assert.deepEqual(first().mods, ['hoerner', 'gift']);
choose('hand', '');
choose('species', 'heiler');
assert.equal(first().species, 'heiler');
assert.equal(first().variant, null);
assert.deepEqual(first().mods, ['hoerner']);
assert.ok(!page.querySelector('[data-t="variant"]'));
console.log('✓ Kachel, Teich, Namen, Planeten, An/Aus, Arten, Varianten und Plätze');

num('level', '7');
q('[data-rg-pm="level"][data-rg-d="1"]').dispatchEvent(new FakeEvent('click', { detail: 0 }));
assert.equal(first().level, 8);
num('level', 'falsch');
assert.equal(first().level, 8);
num('level', '99');
num('count', '9');
num('hpMul', '0');
num('dmgMul', '9');
num('sizeMul', '1,3');
num('xpMul', '2');
const p = first();
assert.deepEqual([p.level,p.count,p.hpMul,p.dmgMul,p.sizeMul,p.xpMul], [10,3,0.25,4,1.3,2]);
num('aggroRadius', '12');
num('leashRadius', '1');
assert.deepEqual([first().aggroRadius, first().leashRadius], [10,10]);
num('leashRadius', '20');
assert.equal(q('.poi-aggro').getAttribute('r'), '10');
assert.equal(q('.poi-leash').getAttribute('r'), '15');
for (const cls of ['edge','pond','cat','plant','stalk','rock','met','land']) q('.gb-m-' + cls);
const move = (x: number, z: number) => {
  const map = q('[data-map]'), r = map.getBoundingClientRect();
  const scale = r.height / (2 * WERK_LAYOUT.halfZ);
  map.dispatchEvent(new FakeEvent('click', { detail: 1, clientX: r.left+r.width/2+x*scale, clientY: r.top+r.height/2+z*scale }));
  const o = first();
  assert.deepEqual({ x: o.x, z: o.z }, freeSpot(x,z));
  assert.ok(isFree(o.x,o.z));
  assert.equal(Number(q('.poi-point').getAttribute('cx')), o.x);
  assert.equal(Number(q('.poi-point').getAttribute('cy')), o.z);
};
move(10, 12);
move(WERK_LAYOUT.landing.x, WERK_LAYOUT.landing.z);
const saved = currentPois();
assert.deepEqual(JSON.parse(dom.store.get(POI_KEY)!), saved);
assert.deepEqual(ladePois(), saved);
console.log('✓ Regler, Grenzen, Karte, freier Boden und Speicher');

act('list');
const del = () => tap('[data-v="delete-leuchtteich"]');
del();
assert.match(q('.gb-ask').textContent, /letzte Ort/);
act('no');
assert.deepEqual(currentPois(), saved);
del();
act('yes');
assert.deepEqual(currentPois(), []);
for (let i = 1; i <= POI_LIMIT; i++) {
  act('new');
  assert.equal(currentPois().length, i);
  assert.ok(currentPois().every(o => isFree(o.x, o.z)));
  act('list');
}
assert.equal(new Set(currentPois().map(o => o.id)).size, POI_LIMIT);
assert.ok(!page.querySelector('[data-act="new"]'));
assert.match(q('.gb-warn').textContent, /20 Plätze/);
tap('[data-v="reset"]');
act('no');
assert.equal(currentPois().length, POI_LIMIT);
tap('[data-v="reset"]');
act('yes');
assert.deepEqual(currentPois(), FACTORY_POIS);
assert.ok(!dom.store.has(POI_KEY));
assert.match(q('[data-toast]').textContent, /Werk/);
console.log('✓ Letzter Ort, Löschen, Neu bis zum Limit und Werk mit Rückfragen');

for (const back of ['.gm-back', '.gm-down', 'Escape', '.gm-bg']) {
  if (back !== '.gm-back') enter();
  const old = overlay();
  if (back === 'Escape') dom.press(back);
  else {
    if (back === '.gm-bg') q(back).dispatchEvent(new FakeEvent('pointerdown'));
    tap(back);
  }
  assert.ok(overlay().classList.contains('gm-area'));
  for (const event of ['click','keydown','pointerdown','input','change','focusin']) assert.equal(old.listenerCount(event), 0, event);
}
hud.close(false, false);
dom.clock.tick(500);
assert.equal(dom.clock.pending, 0);
for (const event of ['pointerup','pointermove','pointercancel','keydown','resize','blur']) assert.equal(dom.windowListeners(event), 0, event);
assert.ok(!dom.body.querySelector('.al-lage'));
let depth = 0;
for (const c of readFileSync(new URL('../src/ui/gmpois.css', import.meta.url), 'utf8')) {
  if (c === '{') depth++;
  if (c === '}') assert.ok(--depth >= 0);
}
assert.equal(depth, 0);
console.log('✓ Zurück oben und unten, Esc, Tipp daneben, keine offenen Timer oder Listener, CSS');
