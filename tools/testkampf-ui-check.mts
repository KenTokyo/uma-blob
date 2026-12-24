/** Testkampf über die GM-Kachel im echten HUD, mit echter Sim und isoliertem Speicher. */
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
const T = await import('../src/game/testkampf.ts');
const { profilTitel } = await import('../src/ui/gmtestkampf.ts');
const { ladeStationenGm, stationenGm } = await import('../src/game/stationen.ts');
const { dnaStand } = await import('../src/game/dna.ts');
const { evoStand } = await import('../src/game/evolution.ts');
const { sternshopStand } = await import('../src/game/sternshop.ts');
const { freischalt } = await import('../src/game/freischalt.ts');
for (const k of ['dna','evolution','sternshop','freischalt','erfolge']) dom.store.set('ab.' + k + '.v1', '{"probe":13}');
const snapshot = () => structuredClone([dnaStand(), evoStand(), sternshopStand(), freischalt(),
  [...dom.store].filter(([k]) => k !== T.TESTKAMPF_KEY)]);
const vorher = snapshot();
const writes: string[] = [];
for (const fn of ['setItem', 'removeItem'] as const) {
  const write = localStorage[fn].bind(localStorage);
  localStorage[fn] = (k: string, v: string) => { writes.push(k); write(k,v); };
}
const enter = () => {
  assert.match(q('.gm-tile[data-gm="testkampf"]').textContent, /Testkampf.*Balancing/);
  tap('[data-gm="testkampf"]');
  assert.equal(overlay().dataset.fromLobby, 'gm');
  assert.equal(q('h1').textContent, 'Testkampf');
  assert.match(q('.gm-type').textContent, /Game Master · Balancing · Testkampf/);
};
const option = (key: string) => q(`[data-al-knopf="pick|${key}"]`).textContent;
const list = (key: string) => {
  openList(key);
  const values = overlay().querySelectorAll('.al-lage .al-ein').map(el => el.dataset.v);
  tap('.al-schleier');
  return values;
};
const feld = (key: string) => q(`[data-rg-feld="${key}"]`);
const finish = () => {
  for (let i = 0; i < 4000 && overlay().querySelector('[data-progress]'); i++) dom.clock.tick(16);
  assert.ok(!overlay().querySelector('[data-progress]'), 'Job hängt');
  const e = T.ladeTestkampf();
  assert.ok(e);
  return e;
};
const back = (weg: string) => {
  const old = overlay();
  if (weg === 'Escape') dom.press(weg);
  else {
    if (weg === '.gm-bg') q(weg).dispatchEvent(new FakeEvent('pointerdown'));
    tap(weg);
  }
  assert.ok(overlay().classList.contains('gm-area'));
  for (const event of ['click','keydown','pointerdown','input','change','focusin']) assert.equal(old.listenerCount(event), 0, event);
};
enter();
const o = T.testkampfOptionen();
assert.equal(option('planet'), 'Moosmond');
assert.ok(option('station').includes(o.stationen[0].name));
assert.match(option('schwierigkeit'), /Leicht.*0,85.*0,95/);
assert.equal(option('blob'), 'Alle verfügbaren (UMA, PIP, BORK)');
assert.equal(option('profil'), 'Alle vier (A–D)');
assert.equal(feld('anzahlSeeds').getAttribute('value'), '10');
assert.equal(q('[role="switch"]').getAttribute('aria-checked'), 'true');
assert.equal(o.planeten.length, 15);
assert.deepEqual(list('planet'), o.planeten.map(p => p.id));
assert.deepEqual(list('station'), o.stationen.map(s => s.id));
assert.deepEqual(list('schwierigkeit'), ['leicht','normal','schwer']);
assert.deepEqual(list('blob'), ['alle', ...o.blobs]);
assert.deepEqual(list('profil'), ['alle','A','B','C','D']);
for (const p of o.profile) {
  assert.ok(q('.tk-profile').textContent.includes(p.name));
  assert.equal(!!q(`[data-t="profil"] [data-v="${p.id}"]`).querySelector('.tk-theorie'), p.theoretisch);
}
for (const p of T.testprofile(0)) assert.equal(profilTitel(p).includes('Theoretischer Belastungstest'), ['C','D'].includes(p.id));
const welt = stationenGm();
for (const s of o.stationen) welt.stationen[s.id].aktiv = false;
ladeStationenGm({ ...localStorage, getItem: () => JSON.stringify(welt) });
choose('planet', o.planeten[1].id);
assert.deepEqual(list('station'), T.testkampfOptionen(o.planeten[1].id).stationen.map(s => s.id));
choose('planet', 'moosmond');
assert.match(q('.gb-warn').textContent, /Keine aktive Station.*Planetenlauf/);
assert.ok(!overlay().querySelector('[data-t="station"]'));
ladeStationenGm(localStorage);
back('.gm-back');
enter();
num('seed','0');
assert.equal(feld('seed').getAttribute('value'), '1');
num('seed','1000000000');
assert.equal(feld('seed').getAttribute('value'), '999999999');
act('zufall');
assert.ok(Number(feld('seed').getAttribute('value')) > 0);
choose('blob','uma');
choose('profil','A');
num('anzahlSeeds','2');
const seed = feld('seed');
seed.value = '130';
seed.dispatchEvent(new FakeEvent('keydown', { key: 'Enter' }));
assert.match(q('[data-progress]').textContent, /0\/3.*Probelauf.*130.*UMA.*Profil A.*0 s/);
dom.clock.tick(16);
act('stop');
assert.match(q('.tk-ausgabe').textContent, /Abgebrochen/);
num('seed','8');
act('wiederholen');
assert.match(q('[data-progress]').textContent,/Seed 130/);
const serie = finish();
assert.deepEqual(serie.konfig, { ...o.standard, seed: 130, anzahlSeeds: 2, blob: 'uma', profil: 'A' });
assert.deepEqual(serie.laeufe.map(l => l.seed), [130,130,131]);
assert.equal(overlay().querySelectorAll('.tk-proben .tk-lauf').length, 1);
assert.match(q('.tk-proben').textContent, /ohne Wertung/);
const [g] = T.fasseTestkampfZusammen(serie.laeufe);
assert.equal(g.versuche, 2);
assert.equal(q('.tk-gruppe dd').textContent, g.siege + ' / 2');
assert.equal(overlay().querySelectorAll('.tk-gruppe .tk-lauf').length, 2);
for (const text of ['UMA · A · Frisch','Rest-HP','Siegzeit','Todeszeit','Schaden je Quelle','Heilknopf','Leuchtfühler',
  'Schild','Stillstände','Abbrüche','Zeitlimits','Technische Fehler','Entscheidungen']) assert.ok(q('.tk-gruppe').textContent.includes(text), text);
console.log('✓ GM, aktive Listen, Ersatz, Profile, Enter, Abbruch, Wiederholen und Vergleich');

const csv = T.testkampfCsv(serie);
let copied = '', selected = '', blob: Blob | undefined, name = '', revoked = '';
Object.assign(FakeEl.prototype, { select(this: FakeEl) { if (this.tag === 'textarea') selected = this.value; } });
const create = dom.doc.createElement;
dom.doc.createElement = tag => {
  const el = create(tag);
  if (tag === 'a') Object.assign(el, { download: '', click() { name = this.download; } });
  return el;
};
URL.createObjectURL = b => { blob = b; return 'blob:test'; };
URL.revokeObjectURL = url => { revoked = url; };
Object.defineProperty(navigator, 'clipboard', { value: { async writeText(s: string) { copied = s; } } });
act('export');
assert.equal(name,'testkampf.csv');
assert.equal(await blob?.text(), csv);
assert.equal(revoked,'blob:test');
act('kopieren');
await Promise.resolve();
assert.equal(copied,csv);
navigator.clipboard.writeText = async () => { throw new Error('gesperrt'); };
act('kopieren');
await Promise.resolve();
assert.equal(selected,csv);
selected = '';
URL.createObjectURL = () => { throw new Error('gesperrt'); };
act('export');
assert.equal(selected,csv);
assert.equal(q('[data-csv] textarea').value,csv);
console.log('✓ Download, Zwischenablage und beide Textfeld-Fallbacks');

back('Escape');
enter();
assert.equal(feld('seed').getAttribute('value'),'130');
assert.equal(option('blob'),'UMA');
assert.match(option('profil'), /Frisch/);
choose('blob','pip');
choose('profil','D');
act('automatik');
assert.equal(q('[role="switch"]').getAttribute('aria-checked'),'false');
tap('[data-act="gleich"][data-v="2"]');
assert.match(q('[data-progress]').textContent, /0\/1.*Seed 131.*UMA.*Profil A/);
const einzel = finish();
assert.deepEqual(einzel, { konfig: serie.konfig, einzeln: true, laeufe: [serie.laeufe[2]] });
back('.gm-down');
enter();
act('wiederholen');
assert.deepEqual(finish(), einzel);
act('automatik');
num('anzahlSeeds','1');
act('start');
const aus = finish();
assert.ok(!aus.konfig.automatik && aus.laeufe.length === 2 && aus.laeufe.every(l => !l.entscheidungen.length));
tap('.tk-proben [data-act="gleich"]');
assert.deepEqual(finish().laeufe,[aus.laeufe[0]]);
assert.match(q('.tk-ausgabe').textContent,/Keine Läufe in der Wertung/);
console.log('✓ Gespeicherte Serie, Einzelkampf mit zweitem Seed, Automatik aus und Probe');

const gespeichert = dom.store.get(T.TESTKAMPF_KEY);
for (const weg of ['.gm-back','Escape','.gm-bg']) {
  act('start');
  q('[data-progress]');
  back(weg);
  dom.clock.tick(2000);
  assert.equal(dom.store.get(T.TESTKAMPF_KEY),gespeichert);
  enter();
}
act('start');
hud.close(false,false);
dom.clock.tick(500);
assert.equal(dom.clock.pending,0);
for (const event of ['pointerup','pointermove','pointercancel','keydown','resize','blur']) assert.equal(dom.windowListeners(event),0,event);
assert.deepEqual(snapshot(),vorher);
assert.deepEqual([...new Set(writes)],[T.TESTKAMPF_KEY]);
console.log('✓ Zurück, Esc, Tipp daneben, HUD zu, Timer und Listener weg, Profilstores unverändert');
