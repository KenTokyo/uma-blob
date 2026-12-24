/** Gespräch 13 – echte Spielschleife und Karten mit Ersatz für Browser, Ton und 3D-Ausgabe. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { FakeEl, installDom } from './minidom.mts';
import type { Offer } from '../src/game/sim.ts';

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
const dt = 1 / 60;
const noop = () => {};
const fx = new Proxy({}, { get: () => noop });
const quelle = readFileSync(new URL('../src/game/game.ts', import.meta.url), 'utf8');
assert.doesNotMatch(quelle, /\bstartEncore\s*\(|\bhud\s*\.\s*encore\s*\(/);
assert.doesNotMatch(Game.prototype['pick'].toString(), /\bencore\b|startEncore|phaseT\s*=/);

function pruefe(lauf: 'Alt' | 'GM' | 'Ablauf' | 'Station', art: 'neu' | 'stufe' | 'attr') {
  const sim = new Sim(7, lauf === 'Station' ? { station: { planet: 'moosmond', nr: 1 } } : { ablauf: lauf === 'Ablauf' });
  const b = sim.main;
  sim.events.length = 0; // Start vor der Wahl, hier nur Ereignisse ab dem Kartenfenster
  // Schon vor der ersten Welle steht ein echter Gegner am Blob.
  const gegner = sim['spawn']('zwick', b.x + 2, b.z, 1, 0, { variant: null });
  gegner.aggro = true;
  if (art === 'attr' || !sim.skript) { sim.level = 2; sim.pending = 1; }
  else sim.wahl = art === 'neu' ? 'mutation' : 'verbesserung';
  if (art === 'stufe') sim.parts.set('schere', 1);

  const host = new FakeEl('div'), root = new FakeEl('div');
  body.appendChild(host);
  host.appendChild(root);
  const klaenge: string[] = [];
  const audio = { clock: 0, play: (name: string) => klaenge.push(name) };
  const artBilder = { part: new Proxy({}, { get: () => 'teil.png' }), heroWith: () => 'blob.png' };
  let karten: Offer[] = [];
  const hud = Object.assign(Object.create(Hud.prototype), {
    root, fx, audio, art: artBilder, nums: { add: noop },
    levelUp(...args: Parameters<typeof Hud.prototype.levelUp>) {
      karten = args[0];
      return Hud.prototype.levelUp.apply(this, args);
    },
    update: noop, step: noop, stepNumbers: noop, label: noop, keepLabels: noop, zeitlupeZeigen: noop,
  });
  const blobZeit: number[] = [], gegnerZeit: number[] = [];
  let teile = new Map(), pop = 0, schritte = 0;
  const blob = {
    group: { position: { x: b.x, y: 0, z: b.z } }, radius: 1,
    update: (t: number) => blobZeit.push(t), flash: noop, bounce: noop,
    setParts: (parts: typeof sim.parts) => { teile = new Map(parts); }, pop: () => pop++,
  };
  const kaefer = { update(t: number) { gegnerZeit.push(t); return true; }, y: 0, head: 1 };
  const uniforms = { uHurt: {}, uHeal: {}, uFlash: {}, uDim: {}, uNight: { value: 0 }, uFocus: { value: { set: noop } } };
  const game = Object.assign(Object.create(Game.prototype), {
    phase: 'play', phaseT: 1, acc: 0, speed: 1, slow: 0, hitStop: 0, zeitlupe: false, tutT: -1,
    gmRun: lauf === 'GM' ? { planet: 'moosmond', seed: 7 } : null,
    sim, hud, audio, fx, kg: fx, kfx: fx, zeichen: fx, gmFeed: () => schritte++,
    blobs: new Map([[b.id, blob]]), beetles: new Map([[gegner.id, kaefer]]), shots: new Map(),
    dying: [], fallen: [], stars: [], artefactGems: [], meteors: [], setRings: [], guardRings: [],
    pond: fx, caterpillar: fx, bossFrame: noop, camera: noop, place: noop, weather: noop, sights: noop, gmMark: noop,
    screen: { last: { uniforms } }, rig: { target: b, project: () => [0, 0], update: noop },
    marker: { position: fx, scale: fx, material: { uniforms: { uHot: {} } } },
    hurtK: 0, healK: 0, flashK: 0, dimK: 0, ambient: 0, lastLeap: 0,
  });

  game.update(dt / 2); // öffnet die Karten, noch kein voller Sim-Schritt
  assert.equal(game.phase, 'levelup');
  assert.ok(hud.blocked);
  const i = karten.findIndex(o => o.kind === art);
  const karte = karten[i];
  assert.ok(karte && karte.kind === art);
  const zeit = sim.time;
  const zustand = () => JSON.stringify([sim.blobs, sim.enemies, sim.shots, sim.damage, sim.events]);
  const vorher = zustand();
  for (let bild = 0; bild < 60; bild++) {
    clock.tick(20);
    game.update(0.02);
    assert.equal(sim.time, zeit);
    assert.equal(zustand(), vorher);
  }
  // Restzeiten absichtlich setzen, damit beide Rücksetzungen nachgewiesen werden.
  game.slow = 0.3;
  game.hitStop = 0.05;
  host.querySelectorAll('.pick')[i].click();
  clock.tick(400);
  game.update(dt);
  assert.equal(game.phase, 'levelup');
  assert.equal(schritte, 0);
  assert.equal(zustand(), vorher);
  for (const zeiten of [blobZeit, gegnerZeit]) {
    assert.equal(zeiten.length, 62);
    assert.ok(zeiten.every(t => t === 0), 'Weltzeit auch für die Darstellung angehalten');
  }
  clock.tick(30); // Kartenbestätigung endet
  function imKampf() {
    assert.equal(game.phase, 'play');
    assert.equal(hud.blocked, false);
    assert.equal(sim.encore, null);
    assert.equal(host.querySelector('.encore'), null);
    assert.ok(!root.classList.contains('cinema'));
    assert.ok(!sim.enemies.some(e => e.dummy));
  }
  imKampf();
  assert.equal(game.slow, 0);
  assert.equal(game.hitStop, 0);
  assert.equal(sim.time, zeit);
  assert.equal(sim.pending, 0);
  assert.equal(sim.wahl, null);
  assert.ok(klaenge.includes('grow'));
  if (karte.kind === 'attr') {
    assert.equal(sim.gewaehlt[karte.attr], 1);
    assert.equal(sim.zufaelle.length, 1);
  } else {
    const stufe = karte.kind === 'neu' ? 1 : karte.to;
    assert.equal(sim.parts.get(karte.part), stufe);
    assert.equal(teile.get(karte.part), stufe);
    assert.equal(pop, 1);
  }
  game.update(dt);
  imKampf();
  assert.equal(schritte, 1);
  assert.equal(sim.time, zeit + dt);
  assert.equal(blobZeit.at(-1), dt);
  assert.equal(gegnerZeit.at(-1), dt);
  host.remove();
  console.log('✓', lauf, art, '– Stillstand und sofortige Fortsetzung im nächsten Bild');
}
pruefe('Alt', 'neu');
pruefe('GM', 'neu');
pruefe('Ablauf', 'neu');
pruefe('Ablauf', 'attr');
pruefe('Station', 'stufe');
