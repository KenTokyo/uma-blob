/** Gespräch 13 – Daten, Lauf und das echte Teich-Ereignis mit Browser-Ersatz. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { installDom } from './minidom.mts';
import type { Sim as Run, Enemy } from '../src/game/sim.ts';

registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.endsWith('.ts')) return {
      format: 'module', source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'transform' }), shortCircuit: true,
    };
    return next(url, ctx);
  },
});
installDom({ fine: true, storage: true });
const { Sim, POI_WAVE, SAFETY } = await import('../src/game/sim.ts');
const { Game } = await import('../src/game/game.ts');
const { FACTORY_POIS, POI_KEY, currentPois, ladePois, onPois, poisFuer, resetPois, sanitizePois, updatePois } = await import('../src/game/pois.ts');
const { cleanPick } = await import('../src/game/gmlive.ts');
assert.ok(cleanPick({}).aggro && !cleanPick({ aggro: false }).aggro);
const { isFree } = await import('../src/game/encounters.ts');
const { POND } = await import('../src/game/layout.ts');
const [pond] = FACTORY_POIS;
const storage = new Map<string, string>();
const mem = {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => { storage.set(k, v); },
  removeItem: (k: string) => { storage.delete(k); },
};
assert.equal(POI_KEY, 'ab.pois.v1');
for (const bad of ['{', 'null', '{}']) {
  storage.set(POI_KEY, bad);
  assert.deepEqual(ladePois(mem), FACTORY_POIS);
}
const dirty = { ...pond, ...POND, count: 7, level: 12, hpMul: -1, dmgMul: 9, sizeMul: NaN, xpMul: 0, variant: 'elite',
  aggroRadius: 50, leashRadius: -1, name: '<x>', mods: ['helm', 'hoerner', 'xyz', 'flink'] };
const cleaned = sanitizePois(Array(25).fill(dirty));
assert.equal(cleaned.length, 20);
assert.equal(new Set(cleaned.map(p => p.id)).size, 20);
const [p] = cleaned;
assert.ok(isFree(p.x, p.z));
assert.deepEqual([p.name, p.count, p.level, p.hpMul, p.dmgMul, p.sizeMul, p.xpMul, p.aggroRadius, p.leashRadius],
  ['x', 3, 10, 0.25, 4, 1, 0.25, 10, 10]);
assert.deepEqual(p.mods, ['helm', 'flink']);
assert.equal(p.variant, null);
assert.deepEqual(sanitizePois([{ ...pond, planet: 'xyz' }, { ...pond, species: 'xyz' }]), []);
assert.equal(sanitizePois([{ ...pond, species: 'nippel', variant: 'xyz' }])[0].variant, null);
let calls = 0;
const off = onPois(() => calls++);
const running = new Sim(1);
updatePois(d => { d[0].enabled = false; });
assert.equal(calls, 1);
assert.equal(ladePois(mem)[0].enabled, false);
assert.deepEqual(poisFuer('moosmond'), []);
assert.ok(running.pondGuarded);
assert.ok(running.events.some(ev => ev.e === 'spawn' && ev.id === running.enemies.find(o => o.poi)?.id));
const empty = new Sim(1);
assert.ok(!empty.pondGuarded && !empty.enemies.some(e => e.poi));
updatePois(() => [{ ...pond, planet: '*', species: 'nippel', variant: 'elite', count: 3, level: 10, mods: ['helm'] }]);
const high = new Sim(1, { planet: 'glutklumpen' }).enemies.filter(e => e.poi);
assert.equal(high.length, 3);
assert.ok(high.every(e => Math.hypot(e.x - e.poi!.x, e.z - e.poi!.z) <= e.poi!.leashRadius));
assert.ok(high.every(e => e.variant === 'elite' && e.def.mods?.includes('helm') && e.level === 10 && Number.isFinite(e.hp) && e.hp > 0));
resetPois();
assert.equal(calls, 3);
off();
resetPois();
assert.equal(calls, 3);
assert.ok(!storage.has(POI_KEY));
assert.deepEqual(currentPois(), FACTORY_POIS);
assert.equal(poisFuer('glutklumpen').length, 0);

const dt = 1 / 60;
const guard = (s: Run) => s.enemies.find(e => e.poi)!;
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
for (const seed of [1, 13, 3257]) {
  const s = new Sim(seed);
  const e = guard(s);
  assert.ok(e && e.alive && !e.aggro && e.wave === POI_WAVE && e.unique?.name === pond.displayName && isFree(e.x, e.z));
  assert.equal(s.remaining, empty.remaining);
  assert.equal(s.total, empty.total);
  assert.ok(s.enemies.every(o => o.poi || o.aggro));
  assert.equal(s.boss?.state, 'warten');
  assert.ok(!s.gmRemove(e.id));
  s.gmSkip();
  s.gmRemoveAll();
  assert.ok(e.alive);
}
function arena() {
  const s = new Sim(7);
  s.live = { god: false, rate: 0 };
  s.gmRemoveAll();
  s.main.cds.tackle = 1e6;
  s.meteors.length = 0;
  s.events.length = 0;
  return s;
}
function hit(s: Run, e: Enemy, damage: number) {
  s['hurtEnemy'](e, damage, false, 'tackle', s.main.x, s.main.z, 0);
}
function hold(s: Run, x: number, z: number, frames: number) {
  const e = guard(s);
  for (let i = 0; i < frames; i++) {
    Object.assign(s.main, { x, z, vx: 0, vz: 0 });
    s.step(dt);
    assert.ok(dist(e, pond) <= pond.leashRadius + 1e-6);
  }
}
const s = arena(), e = guard(s);
hold(s, 12, 15, 60 * (SAFETY.warp + 1));
assert.ok(!e.aggro && dist(e, pond) < 0.1 && !s.events.some(v => v.e === 'warp' || v.e === 'hurt'));
hold(s, pond.x + 3, pond.z, 180);
assert.ok(e.aggro && dist(e, pond) > 0.5 && s.events.some(v => v.e === 'hurt' && v.by === e.id));
e.kx = 300;
hold(s, pond.x + 7, pond.z, 60);
hold(s, 12, 15, 360);
assert.ok(!e.aggro && dist(e, pond) < 0.2);
hold(s, pond.x + 5, pond.z, 10);
assert.ok(!e.aggro);
hit(s, e, 1);
hold(s, pond.x + 5, pond.z, 20);
assert.ok(e.aggro && dist(e, pond) > 0.1);
hit(s, e, 1e6);
assert.ok(!e.alive && s.kills === 1 && s.poiKills === 1 && s.xpGained > 0 && s.dnaGained > 0 && s.pondGuarded);
assert.ok(s.events.some(v => v.e === 'kill' && v.unique === pond.displayName));

// Ein Tipp setzt nur das Ziel. Erst Nähe oder ein Treffer beginnt den Kampf.
const tap = arena();
tap.main.cds.tackle = 0;
const tapped = guard(tap);
tap.setFocus(tapped.id);
assert.ok(!tapped.aggro);
for (let frame = 0; frame < 1800 && tapped.alive; frame++) tap.step(dt);
assert.ok(!tapped.alive && tap.kills === 1 && tap.poiKills === 1 && tap.remaining === tap.total);

const chase = arena();
chase.queueFoe('zwick', 1, { x: 13, z: 7, t: 0 });
assert.ok(chase.gmPlace('panzer', 1, { x: -12, z: -17, t: 0 }));
assert.ok(chase.gmPlace('zwick', 1, { x: 12, z: -17, t: 0, aggro: false }));
chase.step(dt);
chase.step(dt);
const [runner, placed, sleeper] = chase.enemies.filter(o => !o.poi);
const before = dist(runner, chase.main);
assert.ok(before > chase.sightOf(runner)[0] * 2 && runner.aggro && placed.aggro && !sleeper.aggro);
hold(chase, 0, 5.85, 20);
assert.ok(dist(runner, chase.main) < before - 0.1 && !sleeper.aggro);

// Ein Helfer des Ortswächters ist wach, gehört aber ebenfalls zu keiner Pflichtwelle.
updatePois(d => { d[0].mods = ['teilen']; });
const family = arena();
hit(family, guard(family), 1e6);
const kids = family.enemies.filter(o => o.mini);
assert.ok(kids.length === 2 && kids.every(o => o.aggro && o.wave === POI_WAVE));
assert.equal(family.remaining, family.total);
assert.equal(family.gmRemoveAll(), 0);
resetPois();

const finish = new Sim(14, { boss: false });
const sentinel = guard(finish);
let encounter = false, stage = false, swarm = false;
for (let i = 0; i < 600 && !finish.over; i++) {
  finish.gmRemoveAll();
  finish.step(dt);
  for (const ev of finish.events.splice(0)) {
    if (ev.e === 'stage') stage = true;
    if (ev.e === 'encounter') encounter = true;
    if (ev.e === 'swarm') swarm = true;
  }
}
assert.ok(stage && encounter && swarm && sentinel.alive && finish.remaining === 0 && finish.over === 'win');
const boss = new Sim(9);
for (let i = 0; i < 600 && boss.boss?.state !== 'kampf'; i++) {
  if (boss.boss?.state === 'warten') boss.gmRemoveAll();
  boss.step(dt);
}
const chief = boss.enemies.find(o => o.boss);
assert.ok(chief && !chief.poi && !chief.ki && boss.boss?.state === 'kampf' && guard(boss).alive);

function sights(sim: Run) {
  sim.time = 17;
  sim.main.hp = sim.main.max - 60;
  let leaps = 0, gifts = 0;
  const fake = { sim, seen: new Set(), hud: { banner() { gifts++; } }, rig: { target: POND },
    present() {}, pond: { leap() { leaps++; } }, blobPos: () => ({}), fx: { gather() {} } };
  Game.prototype['sights'].call(fake);
  Game.prototype['sights'].call(fake);
  return [leaps, gifts, sim.main.max - sim.main.hp];
}
assert.deepEqual(sights(running), [0, 0, 60]);
assert.deepEqual(sights(s), [0, 0, 60]);
assert.deepEqual(sights(empty), [1, 1, 20]);

const { werkskarte } = await import('../src/game/karte.ts');
for (const opts of [{ station: { planet: 'moosmond', nr: 1 } }, { ablauf: true }, { karte: werkskarte() }]) {
  const sim = new Sim(9, opts);
  const g = guard(sim);
  assert.ok(g.alive && !g.aggro && isFree(g.x, g.z) && sim.remaining === sim.total);
  sim.gm = { god: true };
  for (let frame = 0; frame < 3600 && !sim.over; frame++) {
    if (sim.wahl) sim.skipWahl();
    sim.gmRemoveAll();
    sim.step(dt);
    sim.events.length = 0;
  }
  assert.ok(g.alive && sim.over === 'win' && sim.remaining === 0);
}
new Sim(1, { karte: null });
console.log('POIs, Gegner-Fokus, Leash, Beute, Teich, Boss, Ablauf, Station und Karte geprüft.');

