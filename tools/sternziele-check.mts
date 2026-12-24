/** Grenzfall-Fixtures, keine gespielten Siege. Echte Sim-Zähler, Buchung, Stores und Ergebnisansicht. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { FakeEl, installDom } from './minidom.mts';
import type { Sim as Lauf } from '../src/game/sim.ts';
import type { DnaAbrechnung } from '../src/game/dna.ts';
import type { StartWahl } from '../src/game/spielmodi.ts';
import type { ZusatzWerte } from '../src/game/galaxien.ts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.endsWith('.ts')) return {
      format: 'module', source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'transform' }), shortCircuit: true,
    };
    return next(url, ctx);
  },
});
const { body, clock, store } = installDom({ storage: true });
const G = await import('../src/game/galaxien.ts');
const D = await import('../src/game/dna.ts');
const F = await import('../src/game/freischalt.ts');
const S = await import('../src/game/stationen.ts');
const Shop = await import('../src/game/sternshop.ts');
const { Sim } = await import('../src/game/sim.ts');
const { factoryBlob } = await import('../src/game/blobprofile.ts');
const { Hud } = await import('../src/ui/hud.ts');

function laden() {
  S.ladeStationenGm(); S.ladeStationen(); F.ladeFreischalt();
  G.ladeGalaxien(); G.ladeVersuche(); D.ladeDna(); Shop.ladeSternshop();
}
laden();
const planet = 'moosmond', grad = 'leicht';
const wahl: StartWahl = { planet, grad, modus: 'expedition', station: 1 };
const limit = G.zeitlimitFuer(planet);
const neu = 'Neu verdient', alt = 'Bereits erreicht', fehlt = 'Verfehlt', aus = 'In diesem Modus nicht verfügbar';
const root = new FakeEl('div');
body.appendChild(root);
const stub = new Proxy({}, { get: () => () => {} });
const hud = Object.assign(Object.create(Hud.prototype), {
  root, fx: stub, audio: stub, refs: {}, art: { part: {}, heroWith: () => 'blob.png' }, nums: stub, herald: stub, h: stub,
});
function zeige(sim: Lauf, a: DnaAbrechnung | null, status: string[], breit = false) {
  Object.assign(window, breit ? { innerWidth: 1440, innerHeight: 900 } : { innerWidth: 320, innerHeight: 568 });
  hud.results(sim, sim.over === 'win', a);
  const card = hud.overlay.querySelector('.result') as FakeEl;
  const feld = card.querySelector('.r-inhalt .r-sternziele')!;
  assert.equal(feld.tag, 'details');
  assert.equal(feld.hasAttribute('open'), !!a?.planetenSterne);
  assert.equal(feld.querySelectorAll('[data-sternziel]').length, 3);
  assert.deepEqual(G.ZIEL_IDS.map(id => feld.querySelector('[data-sternziel="' + id + '"] strong')!.textContent), status);
  assert.ok(feld.querySelector('summary')!.textContent.includes(S.planetName(sim.planet.id)));
  assert.equal(card.querySelectorAll('[data-bericht]').length, sim.messung ? 2 : 0);
  assert.equal(!!card.querySelector('.r-sterne'), !!a?.planetenSterne);
  if (a?.planetenSterne) {
    assert.match(card.querySelector('.r-sterne')!.textContent, /Nächste Galaxie/);
    assert.ok(card.querySelector('.r-sterne b')!.textContent.startsWith('+' + a.planetenSterne.neueSterne + ' Planetenstern'));
  }
  assert.equal(card.querySelectorAll('.r-aktionen button').length, 3);
  for (const id of ['weiter', 'restart', 'lobby']) assert.ok(card.querySelector('.r-aktionen [data-' + id + ']'));
  assert.equal(card.querySelector('.r-aktionen [data-held]'), null);
  assert.equal(card.querySelector('.r-inhalt .r-aktionen'), null);
  hud.close(false); clock.tick(400);
  return feld.textContent;
}
function sieg(sim: Lauf, sekunden: number) {
  sim.time = sekunden;
  sim.stufe = sim.stufen.gesamt;
  sim.dnaQuellen.endboss = { n: 1, dna: D.DNA_BELOHNUNG.endboss };
  sim.over = 'win';
  const lauf = new D.DnaLauf(sim.startWahl!.planet);
  const a = lauf.ende(sim)!;
  assert.equal(lauf.ende(sim), a);
  return a;
}
function konto(n: number) {
  assert.equal(F.sterneKonto(), n);
  assert.equal(G.planetSterne(planet), n);
  assert.equal(G.galaxieSterne('genesis'), n);
}
konto(0);
assert.equal(sieg(new Sim(13, { startWahl: wahl }), 50).planetenSterne, undefined);
konto(0);
const erster = new Sim(13, { startWahl: wahl });
G.versuchStarten(planet, grad);
erster['bossIntro'](true); erster['bossSpawn']();
erster.main.hp -= 20;
assert.ok(erster.heal());
assert.equal(erster.zielDaten.bossHeilungen, 1);
const a = sieg(erster, limit);
assert.deepEqual(a.planetenSterne?.ziele, ['sieg', 'zeit']);
assert.equal(a.planetenSterne?.neueSterne, 2);
konto(2);
assert.deepEqual(G.versuchAktuell(planet, grad)?.erledigt, G.pflichtStationen(planet));
const dna = D.dnaKonto();
laden();
assert.equal(G.versuchAbschliessen(planet, grad).neueSterne, 0);
new D.DnaLauf(planet, a.id).ende(erster);
assert.equal(D.dnaKonto(), dna);
konto(2);

const blob = factoryBlob(); blob.mods.push('leucht');
const zweiter = new Sim(14, { startWahl: wahl, blob });
G.versuchStarten(planet, grad);
zweiter.main.hp -= 20;
assert.ok(zweiter.heal());
zweiter['bossIntro'](true); zweiter['bossSpawn']();
zweiter.main.hp -= 20;
const hp = zweiter.main.hp;
zweiter.step(1 / 60);
assert.ok(zweiter.main.hp > hp);
assert.equal(zweiter.zielDaten.heilungen, 1);
assert.equal(zweiter.zielDaten.bossHeilungen, 0);
const b = sieg(zweiter, limit + 1);
assert.equal(G.versuchAktuell(planet, grad)?.ergebnis?.zeit, false);
assert.deepEqual(b.planetenSterne?.ziele, ['zusatz']);
assert.equal(b.planetenSterne?.neueSterne, 1);
konto(3);
assert.match(zeige(zweiter, b, [alt, alt, neu], true), /Kampfzeit 601 s · Zielzeit 600 s/);
G.versuchStarten(planet, grad);
const dritter = new Sim(15, { startWahl: wahl });
const c = sieg(dritter, 40);
assert.equal(c.planetenSterne?.neueSterne, 0);
assert.deepEqual(c.planetenSterne?.ziele, []);
zeige(dritter, c, [alt, alt, alt]);
konto(3);

// Die erste Abrechnung bleibt auch nach weiteren Siegen und veränderter Sim dieselbe.
erster.zielDaten.bossHeilungen = 0; erster.time = 1;
const text = zeige(erster, a, [neu, neu, fehlt]);
assert.match(text, /Moosmond · Leicht/);
assert.match(text, /Kampfzeit 600 s · Zielzeit 600 s/);
assert.match(text, /Aktive Heilungen im Bosskampf · 1/);
assert.match(text, /Passive Regeneration und Heilung in früheren Stationen sind erlaubt/);
Reflect.deleteProperty(erster, 'messung');
zeige(erster, a, [neu, neu, fehlt], true);
zeige(erster, null, [aus, aus, aus]);

G.versuchStarten(planet, 'schwer');
G.versuchStationErledigt(planet, 'schwer', 'moosmond-7');
const boss = new Sim(16, { startWahl: { modus: 'einzelmission', planet, grad: 'schwer', station: 7 } });
assert.ok(boss.station?.boss);
const farm = sieg(boss, 10);
assert.equal(farm.planetenSterne, undefined);
zeige(boss, farm, [aus, aus, aus]);
assert.equal(G.versuchAbschliessen(planet, 'schwer').grund, 'pflicht-offen');
const ohne = new Sim(17, { startWahl: { ...wahl, grad: undefined } });
zeige(ohne, sieg(ohne, 30), [aus, aus, aus]);
const gm = new Sim(18); gm.over = 'lose';
zeige(gm, null, [aus, aus, aus], true);
konto(3);

const vorher = structuredClone(F.freischalt());
const kauf = Shop.kaufeRang('maxHp');
assert.ok(kauf.ok && kauf.kosten > 0);
laden();
assert.equal(Shop.shopRanks().maxHp, 1);
assert.deepEqual(F.freischalt(), { ...vorher, punkte: 3 - kauf.kosten });
assert.equal(G.galaxieSterne('genesis'), 3);
assert.equal(G.planetSterne(planet), 3);
assert.equal(S.planetAbgeschlossen(planet), true);
assert.equal(G.bucheVersuchsergebnis(planet, grad, { sieg: true, zeit: true, zusatz: true }).neueSterne, 0);
assert.equal(F.sterneKonto(), 3 - kauf.kosten);
console.log('Fixtures grün · aktive/passive Heilung mit Sim, 2/1/0, Reload, Einzelboss und Kauf');

for (const [id, werte, grund] of [
  ['zuckerfrost', { bossHpPct: 49.9 }, '49,9 %'],
  ['glutklumpen', { bossKampfzeit: 60.1 }, '60,1 s'],
  ['sturmriese', { mutationenBoss: 4 }, 'Mutationen beim Boss · 4'],
  ['kristallgarten', { artefakteBoss: 1 }, 'Artefakte beim Boss · 1'],
  ['methanmond', { heilungen: 2 }, 'Heilungen im Versuch · 2'],
  ['glaswind', { markierteKills: 1, bossHpPct: 45 }, '45 %'],
] as const satisfies readonly [string, ZusatzWerte, string][]) {
  const start = { ...wahl, planet: id, grad: 'mittel' as const };
  const sim = new Sim(19, { startWahl: start });
  Object.assign(sim.zielDaten, werte);
  G.versuchStarten(id, start.grad);
  const txt = zeige(sim, sieg(sim, G.zeitlimitFuer(id) + 1), [neu, fehlt, fehlt]);
  assert.ok(txt.includes('Mittel') && txt.includes(G.ZUSATZ_ZIELE[id].text) && txt.includes(grund), txt);
  if (G.ZUSATZ_ZIELE[id].ersatz) assert.ok(txt.includes(G.ZUSATZ_ZIELE[id].ersatz!));
}
assert.ok(store.has(G.VERSUCH_KEY));
const css = ['ablauf', 'style'].map(name => readFileSync(new URL('../src/ui/' + name + '.css', import.meta.url), 'utf8')).join('\n');
assert.match(css, /\.r-sternziele summary \{[^}]*min-height: 46px/);
assert.match(css, /\.r-sternziele \{[^}]*max-width: 100%[^}]*overflow-wrap: anywhere/);
assert.match(css, /\.sz-kopf \{[^}]*flex-wrap: wrap/);
assert.match(css, /\.result \.r-aktionen button \{[^}]*min-height: 44px/);
assert.match(css, /\.result \.r-inhalt \{[^}]*overflow-y: auto/);
console.log('Ergebnis grün · Regeln, Ersatz, Zeit, Status, mit/ohne Messung · minidom 320×568 und 1440×900, CSS-Struktur ohne Pixelmessung');

// Zwei weitere perfekte Grade als Fixture für die echte Freischaltschwelle.
for (const id of ['glutklumpen', 'zuckerfrost']) {
  assert.equal(G.bucheVersuchsergebnis(id, grad, { sieg: true, zeit: true, zusatz: true }).neueSterne, 3);
}
// Bereits freigeschaltete Galaxie nach Kauf und Reload weiterhin offen.
assert.ok(G.galaxieOffen('extremis'));
const offen = structuredClone(F.freischalt().galaxienOffen);
assert.ok(offen?.extremis);
const sterne = G.galaxieSterne('genesis');
assert.ok(Shop.kaufeRang('schaden').ok);
laden();
assert.deepEqual(F.freischalt().galaxienOffen, offen);
assert.equal(G.galaxieSterne('genesis'), sterne);
assert.ok(G.galaxieOffen('extremis'));

// GM ändert die aktive Stationsliste. Die Auswertung des alten Laufs bleibt unverändert.
const gmWelt = S.ladeStationenGm();
gmWelt.stationen['moosmond-1'].aktiv = false;
S.speichereStationenGm(gmWelt);
assert.equal(G.zeitlimitFuer(planet), limit - G.ZEIT_PRO_KAMPF);
assert.match(zeige(erster, a, [neu, neu, fehlt]), /Zielzeit 600 s/);

// Separater Sim-Lauf im frischen Speicher, ohne Lebensverlust, keine vorgegebenen Kills oder Zeiten.
store.clear();
laden();
konto(0);
G.versuchStarten(planet, grad);
const run = new Sim(12, { startWahl: wahl, hero: 'pip' });
run.gm = { god: true };
for (let i = 0; i < 600 * 60 && !run.over; i++) {
  if (run.pending) run.choose(run.offers()[0]);
  if (run.specialReady) run.useSpecial();
  run.step(1 / 60);
  run.events.length = 0;
}
assert.equal(run.over, 'win');
assert.equal(run.dnaQuellen.endboss?.n, 1);
const real = new D.DnaLauf(planet).ende(run)!;
assert.equal(real.planetenSterne?.versuch?.kampfzeit, run.time);
assert.equal(real.planetenSterne?.versuch?.zeitlimit, limit);
zeige(run, real, [neu, neu, neu]);
konto(3);
console.log('Sim grün · Moosmond Leicht · PIP · Seed 12 · ohne Lebensverlust · ' + run.time.toFixed(2) + ' s');
