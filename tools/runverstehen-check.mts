/** Isolierter Game-Lauf mit echten Sim-Schritten. Getrennte Fixtures für seltene Trefferfolgen. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { FakeEl, installDom } from './minidom.mts';
import type { Sim as Lauf, Ev } from '../src/game/sim.ts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.endsWith('.ts')) return {
      format: 'module', source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'transform' }), shortCircuit: true,
    };
    return next(url, ctx);
  },
});
const { body, clock } = installDom({ fine: true, storage: true });
const { Game } = await import('../src/game/game.ts');
const { Sim } = await import('../src/game/sim.ts');
const { Hud } = await import('../src/ui/hud.ts');
const { naechsteWahl } = await import('../src/game/ablauf.ts');
const { RING_GROESSE, topDrei } = await import('../src/game/runverstehen.ts');
const { FACTORY_BLOB } = await import('../src/game/blobprofile.ts');
const dt = 1 / 60;
const noop = () => {};
const fx = new Proxy({}, { get: () => noop });
const host = new FakeEl('div'), root = new FakeEl('div');
body.appendChild(host);
host.appendChild(root);
let restarts = 0;
const audio = { clock: 0, play: noop, resume: noop, suspend: noop };
const hud = Object.assign(Object.create(Hud.prototype), {
  root, fx, audio, refs: {}, art: { part: new Proxy({}, { get: () => 'teil.png' }), heroWith: () => 'blob.png' },
  nums: fx, herald: fx, h: { restart: () => restarts++, pause: noop },
  update: noop, step: noop, stepNumbers: noop, keepLabels: noop, zeitlupeZeigen: noop,
});
const bericht = (sim: Lauf) => sim.messung.snapshot(sim);
function summe(sim: Lauf) {
  const r = bericht(sim);
  const gleich = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' ≠ ' + b);
  gleich(r.gesamt, Object.values(sim.damage).reduce((a, b) => a + b, 0));
  gleich(r.gesamt, [...r.quellen.values()].reduce((a, b) => a + b, 0));
  gleich(r.gesamt, r.zeilen.reduce((a, b) => a + b.wert, 0));
  assert.equal(r.zeilen.reduce((a, b) => a + b.zehntel, 0), r.gesamt ? 1000 : 0);
  assert.ok(r.verlauf.every(e => e.zeit >= sim.time - 10 && e.zeit <= sim.time));
  assert.ok(!r.begrenzt);
}
function ergebnis(sim: Lauf, breite: number) {
  assert.equal(window.innerWidth, breite);
  const karte = () => hud.overlay.querySelector('.result') as FakeEl;
  const r = bericht(sim);
  assert.equal(sim.messung.belegt, 0);
  for (const [id, titel] of [['ende', 'Letzte 10 Sekunden'], ['build', 'Was hat mein Build gebracht?']]) {
    const knopf = karte().querySelector('[data-bericht="' + id + '"]')!;
    const feld = karte().querySelector('#rv-' + id)!;
    assert.equal(knopf.textContent, titel);
    assert.equal(knopf.tag, 'button');
    assert.equal(knopf.getAttribute('type'), 'button');
    assert.equal(knopf.getAttribute('aria-controls'), feld.id);
    for (const offen of [false, true, false]) {
      assert.equal(knopf.getAttribute('aria-expanded'), String(offen));
      assert.equal(feld.hasAttribute('hidden'), !offen);
      knopf.click();
    }
  }
  const build = karte().querySelector('#rv-build')!;
  assert.equal(build.querySelectorAll('.rv-quelle').length, r.zeilen.length);
  for (const q of r.zeilen) assert.ok(build.textContent.includes(q.name) && build.textContent.includes((q.zehntel / 10).toLocaleString('de-DE') + ' %'));
  assert.equal(karte().querySelectorAll('#rv-ende li').length, r.verlauf.length);
  assert.equal(!!karte().querySelector('.rv-tod'), sim.over === 'lose');
  assert.equal(karte().querySelectorAll('.r-aktionen button').length, 3);
  assert.equal(karte().querySelector('[data-held]'), null);
  assert.equal(karte().querySelectorAll('.rv [data-restart]').length, 0);
  assert.ok(karte().querySelector('[data-lobby]') && karte().querySelector('[data-weiter]') && karte().querySelector('[data-restart]'));
  const vorher = restarts;
  karte().querySelector('[data-restart]')!.click();
  host.querySelector('[data-restart-yes]')!.click();
  assert.equal(restarts, vorher + 1);
  clock.tick(400);
}

// Game.update, Sim, Endereignis, Kamera-Wartezeit und Hud.results. Ton und 3D-Ausgabe ersetzt.
{
  window.innerWidth = 1280;
  const sim = new Sim(1, { hero: 'pip', ablauf: true });
  const b = sim.main;
  const blob = { group: { position: { x: b.x, y: 0, z: b.z } }, radius: 1, update: noop, bounce: noop, setParts: noop };
  const uniforms = { uHurt: {}, uHeal: {}, uFlash: {}, uDim: {}, uNight: { value: 0 }, uFocus: { value: { set: noop } } };
  const game = Object.assign(Object.create(Game.prototype), {
    phase: 'play', phaseT: 1, acc: 0, speed: 1, slow: 0, hitStop: 0, zeitlupe: false, tutT: -1,
    sim, hud, audio, fx, kg: fx, kfx: fx, zeichen: fx, hint: noop,
    blobs: new Map([[b.id, blob]]), beetles: new Map(), shots: new Map(),
    dying: [], fallen: [], stars: [], artefactGems: [], meteors: [], setRings: [], guardRings: [],
    pond: fx, caterpillar: fx, bossFrame: noop, camera: noop, place: noop, weather: noop, sights: noop, gmMark: noop,
    screen: { last: { uniforms } }, rig: { target: b, project: () => [0, 0], update: noop },
    marker: { position: fx, scale: fx, material: { uniforms: { uHot: {} } } },
    hurtK: 0, healK: 0, flashK: 0, dimK: 0, ambient: 0, lastLeap: 0,
    onEvent(ev: Ev) { if (ev.e === 'win' || ev.e === 'lose') Game.prototype['onEvent'].call(this, ev); },
    wahlZeigen() { if (naechsteWahl(sim)) this.phase = 'levelup'; },
  });
  let wahlen = 0;
  for (let i = 0; i < 54000 && !sim.over; i++) {
    if (game.phase === 'levelup') {
      const stand = bericht(sim);
      clock.tick(12000);
      game.update(dt);
      assert.deepEqual(bericht(sim), stand);
      sim.choose((naechsteWahl(sim) === 'level' ? sim.offers() : sim.wahlOffers())[0]);
      game.phase = 'play';
      wahlen++;
    }
    if (sim.specialReady) sim.useSpecial();
    if (sim.main.hp < sim.main.max * 0.4) sim.heal();
    game.update(dt);
    if (i === 120) {
      const stand = bericht(sim);
      game.setPaused(true);
      clock.tick(15000);
      if (!game.paused) game.update(dt);
      assert.deepEqual(bericht(sim), stand);
      game.setPaused(false);
    }
  }
  assert.ok(wahlen > 0 && sim.time > 10);
  assert.equal(sim.over, 'win');
  assert.equal(game.phase, 'over');
  assert.ok(!hud.overlay);
  const ende = bericht(sim);
  game.update(1.8);
  assert.equal(bericht(sim), ende);
  summe(sim);
  ergebnis(sim, 1280);
  console.log('Simulierter Game-Lauf · PIP · Seed 1 · Sieg ·', sim.time.toFixed(2), 's');
}

// Fixtures, keine gespielten Runs. Echte Schadens-, Heil- und Rettungswege.
function fixture(skills: Record<string, number> = {}) {
  const sim = new Sim(13, { hero: 'uma', ablauf: true, skills });
  const b = sim.main;
  const e = sim['spawn']('zwick', b.x + 1, b.z, 1, -1, { variant: null });
  e.def = { ...e.def, mods: [], dmg: 40 };
  return { sim, b, e };
}
for (const art of ['Schlag', 'Schuss', 'Trampelfüße', 'Gift', 'Blutung', 'Strahlung']) {
  const { sim, b, e } = fixture();
  b.hp = 1;
  if (art === 'Schuss') {
    e.def.ranged = true;
    sim['schlagen'](e, b, 1, 0, 4);
    sim.enemies.length = 0;
    for (let i = 0; !sim.over && i < 20; i++) sim['shotStep'](sim.shots[0], dt);
  } else if (art === 'Schlag') sim['schlagen'](e, b, 1, 0, 1);
  else if (art === 'Trampelfüße') sim['stampfen'](e);
  else if (art === 'Strahlung') sim['radiationHit'](b, 5, true);
  else {
    sim['afflict'](b, 100, art === 'Gift', false, art === 'Blutung', e.def.name);
    sim.enemies.length = 0;
    sim['fighterStep'](b, 0.5);
  }
  assert.equal(sim.over, 'lose', art);
  sim.healCd = 123;
  const t = bericht(sim).verlauf.at(-1)!.treffer!;
  assert.equal(t.angriff, art);
  assert.equal(t.gegner, art === 'Strahlung' ? 'Strahlstein' : e.def.name);
  assert.ok(t.bereit && !t.cooldown && t.schild === 0 && t.vorher === 1 && t.verloren === 1);
  assert.equal(t.ausgang, 'Tödlich');
}
{
  const { sim, b, e } = fixture({ lazarus: 1 });
  b.hp -= 3;
  assert.ok(sim.heal());
  const menge = sim.held.values().heal;
  assert.equal(bericht(sim).heilung, 3);
  assert.equal(bericht(sim).ueberheilung, menge - 3);
  b.hp = 2;
  sim['hurtBlob'](b, 100, e.x, e.z, e.id, 'nah');
  assert.ok(b.alive && !sim.over);
  assert.equal(bericht(sim).heilung, 3 + b.hp);
  sim.ovStartSchild(5, 2);
  const schild = sim.shield;
  sim.healCd = 4.25;
  b.hp = 2.5;
  sim['hurtBlob'](b, 100, e.x, e.z, e.id, 'fern');
  sim.healCd = 0;
  const r = bericht(sim), treffer = r.verlauf.flatMap(e => e.treffer ?? []);
  assert.deepEqual(treffer.map(t => t.ausgang), ['Lazarus', 'Tödlich']);
  assert.equal(treffer[1].verloren, 2.5);
  assert.equal(treffer[1].schild, schild);
  assert.equal(r.schild, schild);
  assert.equal(treffer[1].cooldown, 4.25);
  assert.equal(treffer[1].bereit, false);
  window.innerWidth = 320;
  const ende = Object.assign(Object.create(Game.prototype), { sim, hud, audio, fx, kg: fx, kfx: fx, zeichen: fx, phase: 'play' });
  ende.onEvent(sim.events.find(e => e.e === 'lose'));
  assert.equal(ende.phase, 'over');
  ende.ending(1.8);
  assert.match(hud.overlay.querySelector('.rv-tod').textContent, /2,5 HP davor · 2,5 HP verloren.*Schild fing .*Heilung in 4,25 s/s);
  assert.match(hud.overlay.querySelector('#rv-ende').textContent, /Lazarus hat dich gerettet/);
  assert.ok(hud.overlay.querySelector('#rv-build').textContent.includes('Überheilung · ' + (menge - 3) + ' HP'));
  ergebnis(sim, 320);
}
{
  const { sim, b, e } = fixture({ biomasse: 1 });
  sim.gift(100);
  assert.ok(sim.skill!.schildVon(b.id) > 0);
  sim['poisonBlob'](b, 1);
  assert.equal(bericht(sim).schild, 1);
  assert.equal(bericht(sim).verlauf.at(-1)?.treffer?.verloren, 0);
  assert.equal(bericht(sim).ueberheilung, 100);
  e.hp = 5;
  sim['hurtEnemy'](e, 300, false, 'schere', b.x, b.z, 0);
  assert.equal(bericht(sim).overkill, 295);
  assert.equal(bericht(sim).gesamt, 5);
  summe(sim);
}
{
  const { sim, b, e } = fixture();
  e.max = e.hp = 5000;
  sim.parts.set('klettfuesse', 1);
  sim.parts.set('spiegelhaut', 1);
  sim.parts.set('fuehler', 1);
  sim['hurtBlob'](b, 10, e.x, e.z, e.id, 'nah');
  sim['enemyStep'](e, 0.25);
  sim['hurtBlob'](b, 20, e.x, e.z, e.id, 'fern');
  const vor = b.hp;
  sim['overlayStep'](b, sim['startAction'](b, 'fuehler', e, 0.46), 0.25);
  const r = bericht(sim), klett = r.teile.find(w => w.id === 'klettfuesse')!;
  assert.equal(klett.langsam, 0.25);
  assert.equal(klett.kontakte, 1);
  assert.ok(klett.schutz > 0 && r.quellen.get('spiegelhaut')! > 0);
  assert.equal(r.teile.find(w => w.id === 'fuehler')!.heilung, b.hp - vor);
  assert.ok(b.hp > vor);
  summe(sim);
  hud.results(sim, true);
  const text = hud.overlay.querySelector('#rv-build').textContent;
  assert.match(text, /Klettfüße · 1× verlangsamt · insgesamt 0,25 s/);
  assert.doesNotMatch(text, /Klettfüße · 0 Schaden/);
  hud.close(false);
  clock.tick(400);
}
{
  const sim = new Sim(10, { ablauf: true, hero: 'uma', blob: { ...FACTORY_BLOB, abilities: { ...FACTORY_BLOB.abilities, split: true } } });
  assert.ok(sim.split());
  const b = sim.blobs[1];
  for (const teil of sim.blobs) {
    teil.hp -= 2;
    sim['fighterStep'](teil, dt);
  }
  const regen = bericht(sim).verlauf.filter(e => e.name === 'Regeneration');
  assert.equal(regen.length, 1);
  assert.ok(regen[0].gemeinsam && regen[0].menge === bericht(sim).heilung);
  const e = sim['spawn']('zwick', b.x + 1, b.z, 1, -1, { variant: null });
  e.hp = e.max = 5000;
  sim.held['impact'](b, e, []);
  const teil = 5000 - e.hp;
  assert.ok(teil > 0);
  assert.equal(bericht(sim).quellen.get('Teilstücke'), teil);
  assert.ok(!bericht(sim).quellen.has('tackle'));
  sim.parts.set('schimmerbeine', 1);
  sim.parts.set('spiegelhaut', 1);
  sim['hurtBlob'](sim.main, 14, e.x, e.z, e.id, 'fern');
  sim['schimmerT'] = 0;
  sim.step(dt);
  const r = bericht(sim);
  for (const id of ['schimmerbeine', 'spiegelhaut'] as const) {
    assert.ok(r.quellen.get(id)! > 0);
    assert.equal(r.quellen.get(id), sim.damage[id]);
  }
  assert.equal(r.quellen.get('Teilstücke'), teil);
  assert.equal(r.gesamt, 5000 - e.hp);
  summe(sim);
}
{
  const top = topDrei(new Map([['schere', 8], ['tackle', 50], ['slam', 30], ['sporen', 2], ['sterne', 10]]));
  assert.deepEqual(top.zeilen.map(q => [q.name, q.zehntel]), [['Tackle', 500], ['Body Slam', 300], ['Sterne', 100], ['Übrige', 100]]);
  const { sim } = fixture();
  const ring = sim.messung;
  for (let i = 0; i <= RING_GROESSE; i++) ring.status('Test ' + i);
  assert.equal(ring.belegt, RING_GROESSE);
  assert.ok(bericht(sim).begrenzt);
  ring.tick(sim.time = 10);
  assert.equal(ring.belegt, RING_GROESSE);
  ring.tick(sim.time = 10.001);
  assert.equal(ring.belegt, 0);
  ring.status('Neu');
  assert.equal(bericht(sim).verlauf.length, 1);
}
{
  const sim = new Sim(5, { hero: 'pip', boss: false, ohnePois: true });
  sim.live = { god: true, rate: 0 };
  sim.gmRemoveAll();
  assert.ok(sim.enemies.every(e => !e.alive));
  for (const m of sim.meteors) m.burst = true;
  sim.step(dt);
  assert.ok(!sim.useSpecial() && sim.mana === sim.manaMax);
}
{
  const sim = new Sim(17, { hero: 'bork', ablauf: true });
  assert.ok(sim.useSpecial());
  const schild = sim.shield;
  assert.ok(schild > 0);
  sim.main.hp = 1;
  sim['radiationHit'](sim.main, 200);
  const r = bericht(sim);
  assert.equal(r.schild, schild);
  assert.equal(r.panzerhaut, 200 - sim.held.tally.reduced);
  assert.equal(r.verlauf.at(-1)!.treffer?.verloren, 1);
}
{
  const { sim, b, e } = fixture();
  sim.parts.set('fluegel', 3);
  sim.rnd = () => 0; // Fixture für den realen Ausweichzweig
  sim['hurtBlob'](b, 13, e.x, e.z, e.id, 'nah');
  const r = bericht(sim);
  assert.equal(r.ausgewichen, 1);
  assert.equal(r.rohAusgewichen, 13);
  assert.equal(r.teile.find(w => w.id === 'fluegel')!.ausgewichen, 1);
  assert.equal(b.hp, b.max);
}
{
  const { sim, b, e } = fixture();
  e.max = e.hp = 500;
  sim.parts.set('dornenpanzer', 1);
  sim.artefacts.add('rostpanzer');
  sim['hurtBlob'](b, 3, e.x, e.z, e.id, 'nah');
  const r = bericht(sim);
  assert.ok(r.quellen.get('Artefakt-Dornen')! > 0);
  assert.equal(r.teile.find(w => w.id === 'dornenpanzer')!.schaden, r.quellen.get('dornenpanzer'));
  assert.equal(r.gesamt, 500 - e.hp);
  summe(sim);
}
{
  const { sim, b, e } = fixture();
  sim['hurtBlob'](b, 3, e.x, e.z, e.id, 'nah');
  sim.live = { rate: 0, god: true };
  sim.enemies.length = 0;
  for (let i = 0; i < 599; i++) sim.step(dt);
  assert.ok(bericht(sim).verlauf.some(e => e.treffer));
  sim.step(dt); sim.step(dt);
  assert.ok(!bericht(sim).verlauf.some(e => e.treffer));
}
{
  const sim = new Sim(13, { hero: 'uma', station: 'moosmond-7' });
  sim['bossIntro'](true);
  sim['bossSpawn']();
  const e = sim.enemies.find(e => e.boss)!;
  const b = sim.main;
  b.hp = 1;
  e.x = b.x + 1;
  e.z = b.z;
  sim['bossStart'](e, b, 'stampf', 100, 3, 1);
  const a = sim.boss!.act!;
  sim['bossActStep'](e, a, b, a.hitAt);
  assert.equal(sim.over, 'lose');
  const tod = bericht(sim).verlauf.find(e => e.treffer?.ausgang === 'Tödlich')!.treffer!;
  assert.equal(tod.gegner, sim.boss!.name);
  assert.equal(tod.angriff, 'Stampfwelle');
}
{
  const { sim, b } = fixture({ manamembran: 1 });
  b.hp -= 4;
  sim.skill!.heile(b, 11);
  assert.equal(bericht(sim).heilung, 4);
  assert.equal(bericht(sim).ueberheilung, 7);
  b.hp = 2;
  const mana = sim.mana;
  sim['bleedBlob'](b, 30);
  assert.ok(mana > sim.mana);
  assert.equal(bericht(sim).mana, mana - sim.mana);
}
{
  const { sim, b, e } = fixture({ doppelschaltung: 1, apex: 1 });
  e.hp = e.max = 5000;
  sim['spawn']('zwick', e.x + 1, e.z, 1, -1, { variant: null }).hp = 5000;
  for (let i = 0; i < 10; i++) sim['hurtEnemy'](e, 10, false, 'tackle', b.x, b.z, 0);
  const r = bericht(sim);
  assert.ok(r.quellen.get('Doppelschaltung')! > 0 && r.quellen.get('Apex')! > 0);
  assert.equal(r.quellen.get('tackle'), 100);
  summe(sim);
}
const css = readFileSync(new URL('../src/ui/style.css', import.meta.url), 'utf8');
assert.match(css, /\.rv button \{[^}]*min-height: 46px/);
assert.match(css, /\.result \.r-aktionen button \{[^}]*min-height: 44px/);
assert.match(css, /\.result \.r-inhalt \{[^}]*overflow-y: auto/);
console.log('Fixtures grün · Treffer, Rettung, Schild, Heilung, Kontrolle, Quellen, Ring, Ergebnisaktionen (minidom)');
