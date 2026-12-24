/** Fortschritt über die GM-Kachel im echten HUD, mit echter Sim und isoliertem Speicher. */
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

const F = await import('../src/game/fortschritt.ts');
const T = await import('../src/game/testkampf.ts');
const { de } = await import('../src/ui/gmseite.ts');
const { dnaStand } = await import('../src/game/dna.ts');
const { evoStand } = await import('../src/game/evolution.ts');
const { sternshopStand } = await import('../src/game/sternshop.ts');
const { freischalt } = await import('../src/game/freischalt.ts');
const { stationenGm } = await import('../src/game/stationen.ts');
const { currentBlob } = await import('../src/game/blobprofile.ts');
const { currentPlanets } = await import('../src/game/planetprofile.ts');
dom.store.set('ab.sternshop.v1','{"version":1,"raenge":{"schaden":4}}');
dom.store.set('ab.freischalt.v1','{"punkte":27}');
dom.store.set('ab.dna.v1','{"konto":731}');
dom.store.set('ab.evolution.v1','{"version":2,"punkte":2,"verbraucht":{"membran":1}}');
const job = new T.TestkampfLauf({ ...T.testkampfOptionen().standard, seed: 713, anzahlSeeds: 2, profil: 'D', blob: 'pip' });
assert.ok(job.schritt(Infinity));
assert.ok(T.speichereTestkampf(job.ergebnis()));
const snapshot = () => structuredClone([dnaStand(),evoStand(),sternshopStand(),freischalt(),currentBlob(),currentPlanets(),stationenGm(),
  [...dom.store].filter(([k]) => k !== F.OVERNIGHT02_KEY)]);
const vorher = snapshot();
const writes: string[] = [];
for (const fn of ['setItem', 'removeItem'] as const) {
  const write = localStorage[fn].bind(localStorage);
  localStorage[fn] = (k: string, v: string) => { writes.push(k); write(k,v); };
}
const enter = () => {
  assert.match(q('.gm-tile[data-gm="fortschritt"]').textContent,/Fortschritt.*Balancing/);
  tap('[data-gm="fortschritt"]');
  assert.equal(overlay().dataset.fromLobby,'gm');
  assert.equal(q('h1').textContent,'Fortschritt');
  assert.match(q('.gm-type').textContent,/Game Master · Balancing · Fortschritt/);
};
const tab = (v: string) => tap(`[data-act="tab"][data-v="${v}"]`);
const pane = () => q('[data-pane]').textContent;
const rows = (sel: string) => q(sel).querySelectorAll('tbody tr').map(r => r.children.map(c => c.textContent));
const back = (weg: string) => {
  const old = overlay();
  if (weg === 'Escape') dom.press(weg);
  else {
    if (weg === '.gm-bg') q(weg).dispatchEvent(new FakeEvent('pointerdown'));
    tap(weg);
  }
  assert.ok(overlay().classList.contains('gm-area'));
  for (const event of ['click','keydown','pointerdown','input','change','focusin']) assert.equal(old.listenerCount(event),0,event);
  assert.deepEqual(snapshot(),vorher);
};

hud.gm();
enter();
assert.match(pane(),/UMA · Rüstung Rang 10 · ×2,5/);
assert.match(pane(),/28 → 70/);
assert.match(pane(),/250 Skillpunkte/);
const i = F.inventur();
for (const s of i.shop) assert.ok(pane().includes(s.wirkung));
for (const b of i.blobs) assert.ok(pane().includes(b.name));
for (const k of i.knoten) assert.ok(pane().includes(k.name));
tab('sterne');
const b = F.sternbudget();
for (const t of ['135 dauerhafte Planetensterne',b.erreichbar+' erreichbar',b.kosten+' Shopkosten',
  b.fehlbetrag ? b.fehlbetrag+' Fehlbetrag' : b.rest+' Rest','Ungeprüft','Gegenseitige Ausschlüsse']) assert.ok(pane().includes(t),t);
tab('zeit');
function pruefeZeit(m: ReturnType<typeof F.fortschrittProjektion>, aktiv = 'A') {
  for (const k of m.kurven.filter(c => c.variante === aktiv)) {
    const andere = m.kurven.find(c => c.tempo === k.tempo && c.variante !== aktiv)!;
    const sel = `[data-tempo="${k.tempo}"]`;
    assert.ok(q(sel).textContent.includes(k.tempo+'×'));
    assert.deepEqual(rows(sel),k.projektion.map((s,n) =>
      [s.stunden+' h',s.punkte,andere.projektion[n].punkte,s.shopraenge,s.guthaben].map(String)));
    assert.ok(pane().includes(de(Number(k.bisGrenze),1)+' h'));
  }
}
pruefeZeit(F.fortschrittProjektion());
const vorherZeit = rows('[data-tempo="1"]');
num('sekundenJeWahl','19,5');
pruefeZeit(F.fortschrittProjektion({ sekundenJeWahl: 19.5 }));
assert.notDeepEqual(rows('[data-tempo="1"]'),vorherZeit);
num('sekundenJeWahl','3');
console.log('✓ HUD, Inventur, Sternbudget, sieben Zeitpunkte je Tempo und neue Annahme');

tab('ab');
assert.deepEqual(rows('[data-werte]'),F.overnight02Aenderungen().map(x => [x.name,de(x.alt)+' → '+de(x.neu),x.grund]));
assert.match(pane(),/6 von 6/);
const wechsel = () => q('[data-act="variante"]');
assert.ok(wechsel().hasAttribute('disabled'));
wechsel().removeAttribute('disabled');
act('variante');
assert.deepEqual(writes,[]);
act('test');
const stand = () => q('[data-stand]').textContent;
const start = stand();
const raenge = () => q('[data-pane] details').textContent;
const gekauft = raenge();
for (const s of i.shop) assert.ok(gekauft.includes(s.name+' · 5'));
assert.match(start,/50 Shopränge.*5 ★ Guthaben/);
act('variante');
assert.equal(F.overnight02Stand(true),'B');
assert.equal(F.overnight02Stand(false),'A');
assert.equal(stand(),start);
assert.equal(raenge(),gekauft);
assert.deepEqual(snapshot(),vorher);
tab('zeit');
pruefeZeit(F.fortschrittProjektion(),'B');
back('.gm-back');
enter();
tab('ab');
assert.ok(wechsel().hasAttribute('disabled'));
assert.match(pane(),/Aktiv · A/);
act('test');
assert.equal(wechsel().textContent,'Zurück zu A');
act('variante');
assert.equal(stand(),start);
assert.equal(raenge(),gekauft);
assert.equal(F.overnight02Stand(true),'A');
act('vergleich');
dom.clock.tick(16);
act('vergleich');
dom.clock.tick(32);
assert.match(q('[data-paare]').textContent,/1\/2 Paare · Abgebrochen/);
act('vergleich');
dom.clock.tick(32);
const paare = rows('[data-paare]');
assert.deepEqual(paare.map(r => r[0]),['713 · PIP · D','714 · PIP · D']);
for (const [n,p] of F.vergleicheAB(job.konfig).entries()) {
  for (const [j,w] of [p.A,p.B].entries()) assert.ok(paare[n][j+1].includes(de(w.kampfzeit)+' s'));
}
console.log('✓ Testmodus, B gespeichert, A wiederhergestellt, Ränge und Sterne erhalten, gleiche Seeds');
for (const weg of ['Escape','.gm-bg']) {
  act('vergleich');
  back(weg);
  enter();
  tab('ab');
}
act('vergleich');
hud.close(false,false);
dom.clock.tick(500);
assert.equal(dom.clock.pending,0);
for (const event of ['pointerup','pointermove','pointercancel','keydown','resize','blur']) assert.equal(dom.windowListeners(event),0,event);
assert.deepEqual(snapshot(),vorher);
assert.deepEqual(writes,[F.OVERNIGHT02_KEY,F.OVERNIGHT02_KEY]);
console.log('✓ Zurück, Esc, Tipp daneben, Timer und Listener weg, Spielstände unverändert');
