/** The alien workshop without a browser: changes reach new enemies, reset brings the factory values back, saving and loading are safe;
 * step 2: all numbers and behaviours work in the simulation (a switched shooter shoots, a healer heals, a flier flies, size counts) and the whole level
 * can still be played with the extreme values;
 * step 3: the five slots – every change has a probe that shows its effect in the simulation, slots are saved / loaded / reset,
 * and the whole level is played with every change on every species and with every slot filled;
 * step 4: the parts are on the beetles – every beetle with every change and with all six slots can be built, moved, changed while it lives and
 * removed again; without slots it is the same picture as before step 4; every part sits near its beetle; draw calls are counted;
 * the Nippelzwicker (gespraech-4): its traits are its factory slots (reset brings them back, only differences are saved, old saves stay
 * valid), its traits work on another species, its stare dazes but never into a lock, and its own body is built, changed and counted;
 * its step 3: variant and colour are saved / loaded / reset (old saves stay valid), every variant works in the fight (Blutung bleeds and
 * never stacks without end, Hypnose dazes several but never into a lock, Elite is tougher and sees further, Gemischt mixes in a fair
 * share), every variant x colour is built, and the Blutzwicker sits on all six species. */
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { BASE_SPECIES, GROUPS, SPECIES, type Species } from '../src/game/data.ts';
import { FARBE_IDS, GEBIET_FARBE, VARIANT_IDS, farbeChoiceOf, farbeFor, paintOf, setFarbe, setGebiet, setVariant, variantOf, type FarbeChoice, type VariantChoice, type VariantId } from '../src/game/aliens.ts';
import { BEHAVIOUR_RANGE, FACTORY_SLOTS, FIELDS, FIELD_IDS, MODS, MODS_BY_SLOT, SLOT_IDS, clampField, STORAGE_KEY, anyChanged, baseBehaviour, behaviourOf, factorySlot, flagOf, isBehaviourChanged, isSlotChanged, loadAliens, modsOf, patchOf, resetAlien, resetAll, setBehaviour, setField, setFlag, setSlot, slotOf, type FieldId, type ModId, type SlotId } from '../src/game/aliens.ts';
import { HALF_X, HALF_Z, OBSTACLES, groundHeight } from '../src/game/layout.ts';
import { HYPNO, POI_WAVE, Sim, type Enemy, type Ev, type Fighter } from '../src/game/sim.ts';
import { flatSet } from '../src/game/encounters.ts';
import { helpBlob } from '../src/game/blobprofile.ts';
import { Beetle } from '../src/creatures/beetles.ts';
import { spiralGeo, warmUp } from '../src/creatures/modparts.ts';
import type { NipRig } from '../src/creatures/nippel.ts';

const mem = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };
/** the level as before stages: every group at once, no guardians (src/game/encounters.ts `flatSet`) – these checks want every species at hand */
const ALL = { set: flatSet() };
/** Gespräch 10: Heilen und Teilen sind im Werk aus – Prüfungen, die sie benutzen, bauen ihren Lauf mit helpBlob() (das Werk mit beiden an) */
const HELP = () => ({ ...ALL, blob: helpBlob() });
let bad = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (!cond) bad++; };
const alive = (sim: Sim, sp: Species) => sim.enemies.filter((e) => e.sp === sp && e.alive && !e.dummy);
/** ein lebendes Exemplar einer Art (Gespräch 2: schimmerfalter/-kriecher stehen nicht mehr im Werk-Level – dann frisch beschworen) */
const firstOf = (sp: Species) => {
  const s0 = new Sim(7, ALL);
  return alive(s0, sp)[0] ?? (s0 as unknown as { spawn: (sp: Species, x: number, z: number, level: number, group: number) => Enemy }).spawn(sp, 0, 0, 1, 0);
};

const store = mem();
loadAliens(store);
ok(SPECIES.zwick.hp === BASE_SPECIES.zwick.hp && SPECIES.zwick.dmg === BASE_SPECIES.zwick.dmg, 'ohne Speicher: Grundwerte');

// the same fight twice with factory values must not differ (what pnpm check relies on)
const before = new Sim(7, ALL).enemies.map((e) => `${e.sp}:${e.max}`).join();
ok(before === new Sim(7, ALL).enemies.map((e) => `${e.sp}:${e.max}`).join(), 'gleiche Seed → gleiche Gegner');

const base = BASE_SPECIES.zwick;
const a = alive(new Sim(7, ALL), 'zwick')[0];
ok(setField('zwick', 'hp', 100) === 100 && setField('zwick', 'dmg', 20) === 20, 'Leben 100 / Schaden 20 gesetzt');
const fresh = alive(new Sim(7, ALL), 'zwick')[0];
ok(fresh.max === Math.round(100 * (fresh.level === 1 ? 1.5 : fresh.level === 2 ? 1.5 : fresh.level === 3 ? 2.7 : 3.4)) && fresh.def.dmg === 20, `neuer Gegner: Leben ${fresh.max}, Schaden ${fresh.def.dmg}`);
ok(alive(new Sim(7, ALL), 'panzer')[0].def.hp === BASE_SPECIES.panzer.hp, 'andere Arten unverändert');
ok(a.def.dmg === 20, 'schon lebender Gegner sieht den neuen Schaden (gemeinsame Tabelle)');
const sim = new Sim(7, ALL); const e = alive(sim, 'zwick')[0]; e.hp = Math.round(e.max / 2);
setField('zwick', 'hp', 50); sim.refitEnemies();
ok(e.max === Math.round(50 * [1.5, 1.5, 2.7, 3.4][e.level]) && Math.abs(e.hp / e.max - 0.5) < 0.02, `lebender Gegner passt sich an (${e.hp}/${e.max}, halber Rest bleibt)`);

// limits and the factory value
ok(setField('zwick', 'hp', 99999) === FIELDS.hp.max && setField('zwick', 'hp', -5) === FIELDS.hp.min && setField('zwick', 'dmg', -1) === 0, 'Grenzen: Leben 1–999, Schaden 0–99');
ok(setField('zwick', 'hp', NaN) === FIELDS.hp.min, 'ungültige Zahl ändert nichts');
setField('zwick', 'hp', base.hp); setField('zwick', 'dmg', base.dmg);
ok(!store.m.has(STORAGE_KEY), 'Grundwert eintippen = keine Änderung gespeichert');

// saving and loading
setField('falter', 'hp', 77); setField('heiler', 'dmg', 9);
const saved = store.m.get(STORAGE_KEY)!;
loadAliens(mem()); // a different browser
ok(SPECIES.falter.hp === BASE_SPECIES.falter.hp, 'leerer Speicher: Grundwerte kommen zurück');
const s2 = mem(); s2.m.set(STORAGE_KEY, saved); loadAliens(s2);
ok(SPECIES.falter.hp === 77 && SPECIES.heiler.dmg === 9, 'Speicher wird beim Start geladen');

// reset
resetAlien('falter');
ok(SPECIES.falter.hp === BASE_SPECIES.falter.hp && SPECIES.heiler.dmg === 9, 'Zurücksetzen je Art bringt den Grundwert');
resetAll();
ok(SPECIES.heiler.dmg === BASE_SPECIES.heiler.dmg && !s2.m.has(STORAGE_KEY), 'Alle zurücksetzen räumt auch den Speicher');
ok(alive(new Sim(7, ALL), 'falter')[0].def.hp === BASE_SPECIES.falter.hp, 'neue Gegner danach wieder mit Grundwert');

// broken data
for (const junk of ['{kaputt', 'null', '[]', '{"v":2,"aliens":{"zwick":{"hp":5}}}', '{"v":1,"aliens":{"zwick":{"hp":"viel","dmg":null},"drache":{"hp":5},"panzer":{"hp":1e9,"foo":1}}}']) {
  const j = mem(); j.m.set(STORAGE_KEY, junk); loadAliens(j);
  const fine = SPECIES.zwick.hp === BASE_SPECIES.zwick.hp && SPECIES.zwick.dmg === BASE_SPECIES.zwick.dmg && !('drache' in SPECIES);
  ok(fine && (junk.includes('1e9') ? SPECIES.panzer.hp === FIELDS.hp.max : SPECIES.panzer.hp === BASE_SPECIES.panzer.hp), `kaputte Daten still ignoriert: ${junk.slice(0, 40)}`);
}

// slots (step 3 uses them; the data layer already keeps them)
const t = mem(); loadAliens(t); setSlot('zwick', 'kopf', 'helm'); setSlot('zwick', 'hand', null);
ok(slotOf('zwick', 'kopf') === 'helm' && slotOf('zwick', 'hand') === null, 'Slots werden gehalten');
loadAliens(t);
ok(slotOf('zwick', 'kopf') === 'helm', 'Slots werden gespeichert und geladen');
resetAll();

//////////////////////////////////////////////////////////////// step 2
const quiet = () => { loadAliens(mem()); resetAll(); };
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

// ---- the new numbers: limits, steps, saving
quiet();
ok(FIELD_IDS.join() === 'hp,dmg,speed,range,cd,r,xp', `Felder: ${FIELD_IDS.join(', ')}`);
ok(setField('zwick', 'speed', 99) === 6 && setField('zwick', 'speed', 0) === 0.3, 'Tempo 0,3 – 6');
ok(setField('zwick', 'range', 99) === 8 && setField('zwick', 'range', -1) === 0.3, 'Reichweite 0,3 – 8');
ok(setField('zwick', 'cd', 99) === 10 && setField('zwick', 'cd', 0) === 0.3, 'Angriffspause 0,3 – 10 s');
ok(setField('zwick', 'r', 99) === 1.2 && setField('zwick', 'r', 0) === 0.3, 'Größe 0,3 – 1,2');
ok(setField('zwick', 'xp', 999) === 50 && setField('zwick', 'xp', 0) === 1, 'Erfahrung 1 – 50');
ok(near(setField('zwick', 'speed', 2.123), 2.12) && near(setField('zwick', 'cd', 1.26), 1.3), 'Nachkommastellen werden gerundet (Tempo 2 / Pause 1)');
ok(Number.isNaN(NaN) && setField('zwick', 'speed', NaN) === 2.12, 'ungültige Zahl ändert nichts');
quiet();
// stepping from the factory value never lands next to it: 1.25 → 1.30 → 1.25 must be the factory value again
const st = mem(); loadAliens(st);
let v = setField('panzer', 'speed', BASE_SPECIES.panzer.speed + FIELDS.speed.step);
ok(near(v, 1.3) && st.m.has(STORAGE_KEY), 'Panzer-Tempo 1,25 → 1,3 gespeichert');
v = setField('panzer', 'speed', v - FIELDS.speed.step);
ok(near(v, 1.25) && !st.m.has(STORAGE_KEY), 'Schritt zurück = Grundwert, nichts mehr gespeichert');
{ // every factory value lies inside its limits, and one step up and down comes back to it (so − / + from the start work)
  let fine = true;
  for (const f of FIELD_IDS) {
    for (const sp of Object.keys(BASE_SPECIES) as Species[]) {
      const b = BASE_SPECIES[sp][f], d = FIELDS[f];
      if (!(b >= d.min && b <= d.max)) { fine = false; ok(false, `Grundwert ${sp}.${f}=${b} liegt in den Grenzen`); }
      if (b + d.step <= d.max && clampField(f, clampField(f, b + d.step) - d.step) !== b) { fine = false; ok(false, `Grundwert ${sp}.${f}=${b}: Schritt rauf und runter kommt nicht zurück`); }
    }
  }
  ok(fine, 'alle Grundwerte liegen in den Grenzen, + und − führen zu ihnen zurück');
}

// ---- the numbers reach the fight
quiet();
setField('zwick', 'speed', 4); setField('zwick', 'range', 1.5); setField('zwick', 'cd', 0.8); setField('zwick', 'r', 1); setField('zwick', 'xp', 30);
const z = alive(new Sim(7, ALL), 'zwick')[0];
ok(z.def.speed === 4 && z.def.range === 1.5 && z.def.cd === 0.8 && z.r === 1 && z.def.xp === 30, 'neuer Gegner: Tempo 4, Reichweite 1,5, Pause 0,8, Größe 1, Erfahrung 30');
{
  const sim = new Sim(7, ALL); const e = alive(sim, 'zwick')[0];
  setField('zwick', 'r', 0.6); sim.refitEnemies();
  ok(e.r === 0.6, 'lebender Gegner übernimmt die Größe (Kollisionsradius)');
  e.hp = 1;
  (sim as unknown as { hurtEnemy(e: Enemy, d: number, c: boolean, s: string, x: number, z: number, k: number): void }).hurtEnemy(e, 99, false, 'tackle', e.x - 1, e.z, 1);
  const kill = sim.events.find((x) => x.e === 'kill');
  ok(!!kill && kill.e === 'kill' && kill.xp === Math.round(30 * (1 + 0.1 * (e.level - 1))), `Besiegen gibt die eingestellte Erfahrung (${kill && kill.e === 'kill' ? kill.xp : '?'})`);
}
{ // a faster enemy covers more ground in the same time (same start, same prey)
  const run = (speed: number) => {
    quiet(); setField('zwick', 'speed', speed);
    const sim = new Sim(7, ALL); const e = alive(sim, 'zwick')[0];
    e.aggro = true; e.hp = e.max = 1e6;
    const b = sim.main; b.x = e.x + 9; b.z = e.z; b.hp = b.max = 1e6; const x0 = e.x;
    for (let i = 0; i < 60; i++) sim.step(1 / 60);
    return Math.hypot(e.x - x0, 0);
  };
  const slow = run(0.5), fast = run(5);
  ok(fast > slow * 3, `Tempo wirkt: 1 s Weg ${slow.toFixed(2)} (0,5) gegen ${fast.toFixed(2)} (5)`);
}

// ---- behaviour: the choice sets the flags together; the range follows when it does not fit
quiet();
ok(baseBehaviour('zwick') === 'nah' && baseBehaviour('spucker') === 'fern' && baseBehaviour('heiler') === 'heiler', 'Grund-Verhalten der Arten: Nah / Fern / Heiler');
{
  const m = mem(); loadAliens(m);
  const r1 = setBehaviour('zwick', 'fern');
  ok(behaviourOf('zwick') === 'fern' && SPECIES.zwick.ranged === true && !SPECIES.zwick.healer && r1 === BEHAVIOUR_RANGE.fern && isBehaviourChanged('zwick'), `Nahkämpfer → Fernkampf: schießt, Reichweite ${r1}`);
  setBehaviour('zwick', 'heiler');
  ok(SPECIES.zwick.healer === true && SPECIES.zwick.ranged === true, 'Heiler ist immer auch Fernkampf');
  const saved = m.m.get(STORAGE_KEY)!;
  loadAliens(mem()); ok(!SPECIES.zwick.ranged && !SPECIES.zwick.healer, 'anderer Browser: Nahkampf wie ab Werk');
  const m2 = mem(); m2.m.set(STORAGE_KEY, saved); loadAliens(m2);
  ok(behaviourOf('zwick') === 'heiler' && SPECIES.zwick.range === BEHAVIOUR_RANGE.fern, 'Verhalten und Reichweite werden gespeichert und geladen');
  setBehaviour('zwick', 'nah');
  ok(SPECIES.zwick.range === BASE_SPECIES.zwick.range && !isBehaviourChanged('zwick') && !anyChanged() && !m2.m.has(STORAGE_KEY), 'zurück auf Nahkampf: Grundreichweite, nichts mehr gespeichert');
  setBehaviour('spucker', 'nah');
  ok(SPECIES.spucker.range === BEHAVIOUR_RANGE.nah && !SPECIES.spucker.ranged, `Fernkämpfer → Nahkampf: Reichweite ${SPECIES.spucker.range} statt ins Leere`);
  setBehaviour('spucker', 'fern');
  ok(SPECIES.spucker.range === BASE_SPECIES.spucker.range && !anyChanged(), 'Spucker zurück auf Fernkampf = Grundwerte');
  setBehaviour('heiler', 'fern');
  ok(SPECIES.heiler.ranged === true && !SPECIES.heiler.healer && SPECIES.heiler.range === BASE_SPECIES.heiler.range, 'Heiler → Fernkampf: bleibt Schütze, heilt nicht mehr, Reichweite bleibt');
  resetAlien('heiler'); ok(!!SPECIES.heiler.healer, 'Zurücksetzen bringt den Heiler zurück');
  // hand-made storage: healer without ranged is repaired, ranged flag on a melee species stays honest
  const h = mem(); h.m.set(STORAGE_KEY, JSON.stringify({ v: 1, aliens: { zwick: { healer: true, ranged: false }, falter: { flies: 'ja', ranged: 1 } } })); loadAliens(h);
  ok(SPECIES.zwick.healer === true && SPECIES.zwick.ranged === true && SPECIES.falter.flies === true && !SPECIES.falter.ranged, 'Heiler ohne Fernkampf wird ergänzt, falsche Typen ignoriert');
}

// ---- a switched shooter really shoots, a healer really heals, a flier really flies
/** a lone enemy `sp` with endless life and the blob placed `dist` away, everything else out of the way */
const duel = (sp: Species, dist: number) => {
  const sim = new Sim(7, ALL);
  sim.swarmed = true; // no wave of newcomers (they would shoot, too)
  const e = alive(sim, sp)[0];
  for (const o of sim.enemies) if (o !== e) o.alive = false;
  e.aggro = true; e.hp = e.max = 1e6; e.cd = 0;
  const b = sim.main; b.hp = b.max = 1e6; b.x = e.x + dist; b.z = e.z;
  return { sim, e, b };
};
const play = (sim: Sim, e: Enemy, seconds: number) => {
  let strikes = 0, foeShots = 0, far = 0, mends = 0;
  for (let i = 0; i < seconds * 60; i++) {
    sim.step(1 / 60);
    const b = sim.main;
    for (const ev of sim.events.splice(0)) {
      if (ev.e === 'strike' && ev.id === e.id) strikes++;
      if (ev.e === 'shot' && ev.foe) { foeShots++; far = Math.max(far, Math.hypot(b.x - e.x, b.z - e.z)); }
      if (ev.e === 'mend') mends++;
    }
    b.hp = b.max; // the blob does not matter here
  }
  return { strikes, foeShots, far, mends };
};
quiet();
{
  const melee = duel('zwick', 3); const m = play(melee.sim, melee.e, 8);
  ok(m.strikes > 0 && m.foeShots === 0, `Nahkämpfer schlägt zu (${m.strikes}×) und schießt nicht (${m.foeShots} Geschosse)`);
  quiet(); setBehaviour('zwick', 'fern');
  const d = duel('zwick', 6); const f = play(d.sim, d.e, 8);
  ok(f.strikes > 0 && f.foeShots === f.strikes && f.far > 2, `umgeschaltet auf Fernkampf: ${f.foeShots} Geschosse bei ${f.strikes} Angriffen, aus bis zu ${f.far.toFixed(1)} Abstand`);
  ok(Number.isFinite(d.e.x) && Number.isFinite(d.e.z) && d.sim.shots.every((q) => Number.isFinite(q.x) && Number.isFinite(q.z)), 'Geschosse und Schütze bleiben gültig');
  // the shots must land: with the blob standing still at range, its life must drop
  quiet(); setBehaviour('zwick', 'fern'); setField('zwick', 'range', 8); setField('zwick', 'dmg', 20);
  const w = duel('zwick', 8.6); w.b.hp = w.b.max = 500; w.b.vx = w.b.vz = 0;
  let hit = false;
  for (let i = 0; i < 20 * 60 && !hit; i++) { w.sim.step(1 / 60); w.sim.events.length = 0; w.b.x = w.e.x + 8.6; w.b.z = w.e.z; if (w.b.hp < w.b.max) hit = true; }
  ok(hit, 'Fernkämpfer mit Reichweite 8 trifft auch auf größte Entfernung (Geschoss reicht)');
  // melee with a spit range stands its ground when its range is short (no backing off forever)
  quiet(); setBehaviour('zwick', 'fern'); setField('zwick', 'range', 0.5);
  const s = duel('zwick', 3); const sp = play(s.sim, s.e, 8);
  ok(sp.foeShots > 0, `Schütze mit kurzer Reichweite weicht nicht endlos aus (${sp.foeShots} Schüsse)`);
}
quiet(); setBehaviour('zwick', 'heiler');
{
  const sim = new Sim(7, ALL); sim.swarmed = true;
  const e = alive(sim, 'zwick')[0];
  const buddy = sim.enemies.find((o) => o.alive && o !== e && !o.dummy && o.group === e.group) ?? alive(sim, 'falter')[0];
  for (const o of sim.enemies) if (o !== e && o !== buddy) o.alive = false;
  e.aggro = true; e.hp = e.max = 1e6; e.healCd = 0; buddy.x = e.x + 1.5; buddy.z = e.z; buddy.hp = Math.round(buddy.max * 0.3); buddy.hp = Math.max(1, buddy.hp);
  buddy.aggro = false; const before = buddy.hp;
  const sim2 = sim; sim2.main.x = e.x + 30; sim2.main.hp = sim2.main.max = 1e6;
  let mended = 0;
  for (let i = 0; i < 5 * 60; i++) { sim.step(1 / 60); for (const ev of sim.events.splice(0)) if (ev.e === 'mend' && ev.from === e.id && ev.to === buddy.id) mended += ev.amount; }
  ok(mended > 0 && buddy.hp > before, `umgeschalteter Heiler heilt einen Verbündeten: ${before} → ${buddy.hp} (+${mended})`);
}
quiet(); setBehaviour('heiler', 'nah');
{
  const sim = new Sim(7, ALL); sim.swarmed = true;
  const e = alive(sim, 'heiler')[0];
  const buddy = sim.enemies.find((o) => o.alive && o !== e && !o.dummy && o.group === e.group)!;
  for (const o of sim.enemies) if (o !== e && o !== buddy) o.alive = false;
  buddy.x = e.x + 1.5; buddy.z = e.z; buddy.hp = 3; e.hp = e.max = 1e6; sim.main.x = e.x + 30; sim.main.hp = sim.main.max = 1e6;
  let mends = 0;
  for (let i = 0; i < 6 * 60; i++) { sim.step(1 / 60); for (const ev of sim.events.splice(0)) if (ev.e === 'mend') mends++; }
  ok(mends === 0 && buddy.hp === 3, 'Heilmade als Nahkämpfer heilt nicht mehr');
}
quiet();
{ // flying: low obstacles do not push a flier away, a walker is pushed out
  const low = OBSTACLES.find((o) => o.low && o.r > 0.5)!;
  const test = (flies: boolean) => {
    quiet(); setFlag('zwick', 'flies', flies);
    const sim = new Sim(7, ALL); const e = alive(sim, 'zwick')[0];
    for (const o of sim.enemies) if (o !== e) o.alive = false;
    e.x = low.x + 0.1; e.z = low.z; e.hx = e.x; e.hz = e.z; e.aggro = false; e.hp = e.max = 1e6; sim.main.x = e.x + 30;
    sim.step(1 / 60);
    return Math.hypot(e.x - low.x, e.z - low.z);
  };
  const walker = test(false), flier = test(true);
  ok(walker > low.r && flier < 0.3, `„Fliegt“ wirkt: Läufer wird aus dem Hindernis geschoben (${walker.toFixed(2)} > ${low.r.toFixed(2)}), Flieger schwebt darüber (${flier.toFixed(2)})`);
  quiet(); setFlag('falter', 'flies', false);
  ok(!flagOf('falter', 'flies') && isBehaviourChanged('falter') === false, 'Falter lässt sich auf „fliegt nicht“ stellen');
  resetAll();
}

// ---- the picture follows (Beetle without a browser: only geometry and groups)
quiet();
{
  const e = alive(new Sim(7, ALL), 'zwick')[0];
  const b = new Beetle(e);
  const k0 = b.turn.scale.x, h0 = b.head;
  b.update(1 / 60, e, 0);
  ok(Math.abs(b.turn.scale.x - k0) < 1e-9, 'Grundgröße: Käfer unverändert');
  setField('zwick', 'r', BASE_SPECIES.zwick.r * 2); (new Sim(7, ALL)).refitEnemies(); e.r = SPECIES.zwick.r;
  b.update(1 / 60, e, 0);
  ok(Math.abs(b.turn.scale.x - k0 * 2) < 1e-9 && Math.abs(b.head - h0 * 2) < 1e-9, `doppelte Größe → Käfer und Lebensanzeige doppelt so hoch (${b.turn.scale.x.toFixed(2)})`);
  setField('zwick', 'r', 0.3); e.r = 0.3; b.update(1 / 60, e, 0);
  ok(b.turn.scale.x > 0.4 && b.turn.scale.x < k0, `kleinste Größe bleibt sichtbar (${b.turn.scale.x.toFixed(2)})`);
  quiet();
  const wingsOf = (x: Beetle) => (x as unknown as { wings: { pivot: { visible: boolean } }[] }).wings;
  const e2 = alive(new Sim(7, ALL), 'zwick')[0]; const b2 = new Beetle(e2);
  b2.update(1 / 60, e2, 0);
  const up = (x: Beetle, q: Enemy) => x.y - groundHeight(q.x, q.z);
  ok(wingsOf(b2).length === 0 && up(b2, e2) < 0.05, 'Zwickkäfer läuft am Boden, ohne Flügel');
  setFlag('zwick', 'flies', true); b2.update(1 / 60, e2, 0);
  ok(wingsOf(b2).length === 4 && wingsOf(b2).every((w) => w.pivot.visible) && up(b2, e2) > 0.3, `als Flieger bekommt er Flügel und schwebt (Höhe ${up(b2, e2).toFixed(2)})`);
  setFlag('zwick', 'flies', false); b2.update(1 / 60, e2, 0);
  ok(wingsOf(b2).every((w) => !w.pivot.visible) && up(b2, e2) < 0.05, 'wieder am Boden: Flügel weg');
  setFlag('falter', 'flies', false);
  const e3 = alive(new Sim(7, ALL), 'falter')[0]; const b3 = new Beetle(e3); b3.update(1 / 60, e3, 0);
  ok(wingsOf(b3).every((w) => !w.pivot.visible) && up(b3, e3) < 0.05, 'Falter ohne „fliegt“ läuft ohne Flügel am Boden');
  quiet();
  for (const sp of Object.keys(BASE_SPECIES) as Species[]) { const s0 = new Sim(7, ALL); const q = alive(s0, sp)[0] ?? (s0 as unknown as { spawn: (...a: unknown[]) => typeof s0.enemies[number] }).spawn(sp, 0, 0, 1, 0); const bb = new Beetle(q); for (let i = 0; i < 10; i++) bb.update(1 / 60, q, i / 60); }
  ok(true, 'alle fünf Käfer lassen sich bauen und bewegen');
}

// ---- extremes: the whole level can still be played (no hang, no NaN) with all values at their limits and every way of fighting
const extreme = (name: string, set: (sp: Species) => void, seed = 11) => {
  quiet();
  for (const sp of Object.keys(BASE_SPECIES) as Species[]) set(sp);
  const sim = new Sim(seed, HELP());
  const dt = 1 / 60; let t = 0, nan = false;
  while (!sim.over && t < 600) {
    sim.step(dt); t += dt; sim.events.length = 0;
    if (sim.pending > 0 && !sim.encore) { const o = sim.offers()[0]; sim.choose(o); sim.startEncore(o.kind === 'wert' ? 'tackle' : o.part); }
    if (sim.main.hp / sim.main.max < 0.5) sim.heal();
    if (sim.enemies.some((e) => !Number.isFinite(e.x) || !Number.isFinite(e.z) || !Number.isFinite(e.hp))) { nan = true; break; }
    if (Math.floor(t * 60) % 600 === 0 && sim.enemies.filter((e) => e.alive && e.aggro).length >= 3) sim.split();
    if (sim.specialReady) sim.useSpecial();
  }
  const sane = [sim.xp, sim.dna, sim.kills, sim.time, ...sim.blobs.flatMap((b) => [b.hp, b.max, b.x, b.z])].every(Number.isFinite) && sim.enemies.every((e) => Number.isFinite(e.max) && Number.isFinite(e.r));
  // POI-Gegner (z. B. der Schimmerläufer am Teich) halten den Sieg nicht auf – sie zählen hier wie in der Sim nicht mit
  const clean = sim.over !== 'win' || !sim.enemies.some((e) => e.alive && (e as { wave?: number }).wave !== POI_WAVE);
  ok(!nan && !!sim.over && sane && clean, `Extremwerte „${name}“: Level endet (${sim.over ?? 'HÄNGT'} nach ${sim.time.toFixed(0)} s, Level ${sim.level}), keine ungültigen Zahlen`);
};
const all = (f: (sp: Species) => void) => f;
extreme('alles am Maximum, Fernkampf, fliegt', all((sp) => { for (const f of FIELD_IDS) if (f !== 'hp') setField(sp, f, FIELDS[f].max); setField(sp, 'hp', 60); setBehaviour(sp, 'fern'); setField(sp, 'range', 8); setFlag(sp, 'flies', true); }));
extreme('alles am Minimum, Nahkampf', all((sp) => { for (const f of FIELD_IDS) setField(sp, f, FIELDS[f].min); setField(sp, 'hp', 20); setBehaviour(sp, 'nah'); }));
extreme('alle Heiler', all((sp) => { setBehaviour(sp, 'heiler'); setField(sp, 'cd', 0.3); setField(sp, 'r', 1.2); }));
extreme('lauter Riesen am Boden', all((sp) => { setField(sp, 'r', 1.2); setField(sp, 'speed', 0.3); setFlag(sp, 'flies', false); }));
quiet();

//////////////////////////////////////////////////////////////// step 3: the five slots
// Gespräch 2: die neuen UMA-Arten (70) haben eigene Prüfläufe; dieser alte Werkstatt-Test prüft weiter die neun Grundarten
const SPECIES_ALL = (Object.keys(BASE_SPECIES) as Species[]).filter((sp) => !(BASE_SPECIES[sp] as { rig?: string }).rig);
type Hurt = (e: Enemy, d: number, c: boolean, s: string, x: number, z: number, k: number) => void;
/** a blow on an enemy as the blob would land it (from `fx`/`fz`) */
const hurtE = (sim: Sim, e: Enemy, d: number, src = 'tackle', fx = e.x - 1, fz = e.z, k = 1) => (sim as unknown as { hurtEnemy: Hurt }).hurtEnemy(e, d, false, src, fx, fz, k);
const setMods = (sp: Species, mods: Partial<Record<SlotId, ModId>>) => { for (const [s, id] of Object.entries(mods)) setSlot(sp, s as SlotId, id as string); };

// ---- the list of changes
{
  ok(SLOT_IDS.join() === 'kopf,koerper,hand,ruecken,fuesse,spezial', 'sechs Plätze: Kopf, Körper, Hand, Rücken, Füße, Spezial');
  ok(SLOT_IDS.every((s) => MODS_BY_SLOT[s].length >= 3 && MODS_BY_SLOT[s].length <= 8), `je Platz 3–8 Veränderungen (${SLOT_IDS.map((s) => MODS_BY_SLOT[s].length).join('/')}), zusammen ${MODS.length} (20 + die fünf Merkmale des Gribbers + Blutzwicker + 11 aus Lowkeys Namensliste)`);
  const G5 = ['kreisch', 'schwabbel', 'elektro', 'fress', 'wuerg', 'kamm', 'schleier', 'trampel', 'zickzack', 'schreck', 'unbeugsam'];
  ok(G5.every((id) => MODS.find((m) => m.id === id)?.pate) && SLOT_IDS.every((s) => MODS_BY_SLOT[s].some((m) => G5.includes(m.id))), `Gespräch 5: ${G5.length} neue Teile, jedes mit Paten aus der Namensliste (${MODS.filter((m) => m.pate).map((m) => `${m.name}/${m.pate}`).join(', ')}), jeder Platz hat mindestens eins`);
  ok(new Set(MODS.map((m) => m.id)).size === MODS.length && MODS.every((m) => /^[a-z]{3,12}$/.test(m.id) && m.name && m.text.length > 10 && /^#[0-9a-f]{6}$/.test(m.colour)), 'jede Veränderung: eigene kurze ID, Name, Satz, Farbe');
  quiet();
  ok(SPECIES_ALL.filter((sp) => sp !== 'nippel').every((sp) => !SPECIES[sp].mods && SLOT_IDS.every((s) => slotOf(sp, s) === null)) && !anyChanged(), 'Standard: alle Plätze der fünf Käfer leer, nichts verändert');
  ok(SLOT_IDS.map((s) => slotOf('nippel', s) ?? '–').join() === 'hypnoaugen,nippelbauch,zwickhand,–,minifuesse,hypnoblick' && JSON.stringify(SPECIES.nippel.mods) === '["hypnoaugen","nippelbauch","zwickhand","minifuesse","hypnoblick"]', 'Standard: der Nippelzwicker trägt ab Werk seine fünf Merkmale (Rücken frei)');
}

// ---- saving, loading, resetting
{
  const m = mem(); loadAliens(m);
  ok(setSlot('zwick', 'kopf', 'hoerner') && setSlot('zwick', 'spezial', 'wut') && setSlot('panzer', 'fuesse', 'saugfuesse'), 'Veränderungen gesetzt');
  ok(!setSlot('zwick', 'kopf', 'gift') && !setSlot('zwick', 'hand', 'nichtda') && slotOf('zwick', 'kopf') === 'hoerner', 'falsche oder unbekannte Veränderung für einen Platz wird abgelehnt');
  ok(JSON.stringify(SPECIES.zwick.mods) === '["hoerner","wut"]' && !('mods' in BASE_SPECIES.zwick) && SPECIES.falter.mods === undefined, 'lebende Tabelle bekommt die Liste (in Platz-Reihenfolge), Werksliste bleibt leer');
  ok(modsOf('zwick').map((x) => x.name).join() === 'Hörner,Wut' && anyChanged(), 'Slots zählen als Änderung');
  const saved = m.m.get(STORAGE_KEY)!;
  const m2 = mem(); m2.m.set(STORAGE_KEY, saved); loadAliens(m2);
  ok(slotOf('zwick', 'kopf') === 'hoerner' && slotOf('zwick', 'spezial') === 'wut' && slotOf('panzer', 'fuesse') === 'saugfuesse' && slotOf('zwick', 'hand') === null, 'Slots werden gespeichert und wieder geladen');
  ok(JSON.stringify(SPECIES.zwick.mods) === '["hoerner","wut"]' && alive(new Sim(7, ALL), 'zwick')[0].def.mods?.length === 2, 'geladene Slots stehen in neuen Gegnern');
  loadAliens(mem()); ok(!SPECIES.zwick.mods && !anyChanged(), 'anderer Browser: alles leer');
  // junk in the saved slots is dropped quietly
  const j = mem(); j.m.set(STORAGE_KEY, JSON.stringify({ v: 1, aliens: { zwick: { slots: { kopf: 'gift', hand: 7, bein: 'flink', fuesse: 'flink', ruecken: null, spezial: '<b>' } }, falter: { slots: 'kaputt' }, heiler: { slots: ['wut'] } } })); loadAliens(j);
  ok(slotOf('zwick', 'fuesse') === 'flink' && slotOf('zwick', 'kopf') === null && slotOf('zwick', 'hand') === null && slotOf('zwick', 'spezial') === null && JSON.stringify(SPECIES.zwick.mods) === '["flink"]' && !SPECIES.falter.mods && !SPECIES.heiler.mods, 'kaputte Slot-Daten: nur Gültiges bleibt');
  // a save from the time of five slots (no "Körper") still loads
  const old = mem(); old.m.set(STORAGE_KEY, JSON.stringify({ v: 1, aliens: { zwick: { hp: 44, slots: { kopf: 'helm', hand: 'gift', ruecken: 'stacheln', fuesse: 'flink', spezial: 'wut' } } } })); loadAliens(old);
  ok(SPECIES.zwick.hp === 44 && slotOf('zwick', 'koerper') === null && SLOT_IDS.filter((sl) => slotOf('zwick', sl)).length === 5 && SPECIES.zwick.mods?.length === 5, 'alter Speicher mit fünf Plätzen lädt weiter, „Körper“ ist leer');
  // empty again = nothing saved
  const e1 = mem(); loadAliens(e1); setSlot('heiler', 'hand', 'gift'); ok(e1.m.has(STORAGE_KEY), 'ein Slot allein wird gespeichert'); setSlot('heiler', 'hand', null);
  ok(!e1.m.has(STORAGE_KEY) && !anyChanged() && !SPECIES.heiler.mods, 'Slot wieder leeren: nichts mehr gespeichert, Liste weg');
  // reset one species / all
  const r = mem(); loadAliens(r);
  setSlot('zwick', 'kopf', 'helm'); setSlot('zwick', 'hand', 'gift'); setField('zwick', 'hp', 99); setSlot('falter', 'fuesse', 'flink'); setSlot('panzer', 'spezial', 'teilen');
  resetAlien('zwick');
  ok(SLOT_IDS.every((sl) => slotOf('zwick', sl) === null) && !SPECIES.zwick.mods && SPECIES.zwick.hp === BASE_SPECIES.zwick.hp && slotOf('falter', 'fuesse') === 'flink', 'Zurücksetzen je Art leert Zahlen und Slots, andere Arten bleiben');
  resetAll();
  ok(!anyChanged() && !r.m.has(STORAGE_KEY) && SPECIES_ALL.every((sp) => SLOT_IDS.every((sl) => slotOf(sp, sl) === factorySlot(sp, sl))) && SPECIES_ALL.filter((sp) => sp !== 'nippel').every((sp) => !SPECIES[sp].mods), 'Alle zurücksetzen leert auch alle Slots (Werks-Slots bleiben) und den Speicher');
  quiet();
}

// ---- probes: one lone enemy, the blob a punching bag that stands still and never strikes back
interface Bag { sim: Sim; e: Enemy; b: Fighter; pin: boolean; px: number; pz: number }
const bag = (sp: Species, dist: number, mods: Partial<Record<SlotId, ModId>> = {}, fields: Partial<Record<FieldId, number>> = {}, buddy?: Species): Bag => {
  quiet(); setMods(sp, mods);
  for (const [f, v] of Object.entries(fields)) setField(sp, f as FieldId, v as number);
  // mit helpBlob(): einige Prüfungen im Sack heilen oder teilen (sonst ändert das Profil hier nichts)
  const sim = new Sim(7, HELP()); sim.swarmed = true;
  const e = alive(sim, sp)[0];
  const pal = buddy ? alive(sim, buddy)[0] : undefined;
  for (const o of sim.enemies) if (o !== e && o !== pal) o.alive = false;
  if (pal) { pal.x = e.x + 0.9; pal.z = e.z; pal.aggro = false; }
  e.aggro = true; e.hp = e.max = 1e6; e.cd = 0;
  for (const m of sim.meteors) m.burst = true; // no rocks that the blob would rather hit (or be pushed out of)
  const b = sim.main; b.max = 1000; b.hp = 500; b.cds.tackle = 1e9;
  // a free spot at that distance (a blob standing in a bush would be pushed out every frame)
  const free = (x: number, z: number) => Math.abs(x) < HALF_X - 1 && Math.abs(z) < HALF_Z - 1 && OBSTACLES.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + b.r + 0.4);
  for (let k = 0; k < 24; k++) {
    const a = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.4, x = e.x + Math.cos(a) * dist, z = e.z + Math.sin(a) * dist;
    if (free(x, z) || k === 23) { b.x = x; b.z = z; break; }
  }
  return { sim, e, b, pin: true, px: b.x, pz: b.z };
};
/** play `secs` seconds; `on` sees every event and can stop the run by returning true */
const steps = (w: Bag, secs: number, on?: (ev: Ev) => boolean | void) => {
  for (let i = 0; i < Math.round(secs * 60); i++) {
    w.sim.step(1 / 60);
    if (w.pin) { w.b.x = w.px; w.b.z = w.pz; }
    let stop = false;
    for (const ev of w.sim.events.splice(0)) if (on?.(ev)) stop = true;
    if (stop) return;
  }
};
/** the first blow the blob takes: its size, the push it got, how many strikes and how far away the enemy stood when it struck */
const firstBlow = (sp: Species, dist: number, mods: Partial<Record<SlotId, ModId>>, fields: Partial<Record<FieldId, number>> = { dmg: 40 }, prep?: (w: Bag) => void) => {
  const w = bag(sp, dist, mods, fields); prep?.(w);
  let amount = 0, push = 0, strikes = 0, gap = -1;
  steps(w, 8, (ev) => {
    if (ev.e === 'strike') { strikes++; gap = Math.hypot(w.b.x - w.e.x, w.b.z - w.e.z) - w.b.r - w.e.r; }
    if (ev.e === 'hurt') { amount = ev.amount; push = Math.hypot(w.b.kx, w.b.kz); return true; }
  });
  return { w, amount, push, strikes, gap };
};
/** how far the enemy gets in one second towards the blob (8 away) */
const walked = (mods: Partial<Record<SlotId, ModId>>, prep?: (w: Bag) => void, sp: Species = 'zwick') => {
  const w = bag(sp, 8, mods); prep?.(w);
  const x0 = w.e.x, z0 = w.e.z;
  let leaps = 0;
  steps(w, 1, (ev) => { if (ev.e === 'mod' && ev.mod === 'sprung') leaps++; });
  return { d: Math.hypot(w.e.x - x0, w.e.z - z0), leaps, w };
};

// Kopf
{
  const a = firstBlow('zwick', 1.1, {}), h = firstBlow('zwick', 1.1, { kopf: 'hoerner' });
  ok(a.amount > 0 && h.amount >= a.amount * 1.25 && h.push > a.push + 2, `Hörner: Schlag ${a.amount} → ${h.amount} (+30 %) und der Blob wird weiter weggestoßen (${a.push.toFixed(1)} → ${h.push.toFixed(1)})`);
  const sh = firstBlow('spucker', 4, { kopf: 'hoerner' }), sc = firstBlow('spucker', 4, {});
  ok(sh.amount > 0 && sh.amount === sc.amount, 'Hörner wirken nur im Nahkampf (Spuckkäfer unverändert)');

  const wake = (mods: Partial<Record<SlotId, ModId>>) => { const w = bag('zwick', 8, mods); w.e.aggro = false; steps(w, 0.2); return w.e.aggro; };
  const sees = wake({ kopf: 'augen' }), blind = wake({});
  ok(sees && !blind, 'Stielaugen: wird auf 8 Entfernung wach, sonst schläft er noch');
  const near = firstBlow('zwick', 5, { kopf: 'augen' }, {}), far = firstBlow('zwick', 5, {}, {});
  ok(near.strikes > 0 && far.strikes > 0 && near.gap > far.gap + 0.4, `Stielaugen: greift früher an (Abstand beim Schlag ${near.gap.toFixed(2)} gegen ${far.gap.toFixed(2)})`);

  const hit = (mods: Partial<Record<SlotId, ModId>>, fx: number, fz: number) => {
    const t = bag('zwick', 12, mods); t.e.yaw = 0;
    let amount = 0; hurtE(t.sim, t.e, 100, 'tackle', t.e.x + fx, t.e.z + fz, 0);
    for (const ev of t.sim.events.splice(0)) if (ev.e === 'hit') amount = ev.amount;
    return amount;
  };
  const front = hit({ kopf: 'helm' }, 0, 2), side = hit({ kopf: 'helm' }, 2, 0), back = hit({ kopf: 'helm' }, 0, -2), none = hit({}, 0, 2);
  ok(none === 100 && front === 60 && side === 90 && back === 90, `Helm: Treffer von vorn ${front}, von der Seite ${side}, von hinten ${back} (ohne Helm ${none})`);
}

// Körper
{
  // leuchtkörper: heals by itself (3 % of the life per second), the one without does not
  const mend = (mods: Partial<Record<SlotId, ModId>>) => { const w = bag('zwick', 12, mods); w.e.max = w.e.hp = 100; w.e.hp = 40; steps(w, 2); return w.e.hp; };
  const m0 = mend({}), m1 = mend({ koerper: 'leucht' });
  ok(m0 === 40 && m1 > 45.5 && m1 < 46.5, `Leuchtkörper: heilt 3 % pro Sekunde (40 → ${m1.toFixed(1)} in 2 s, ohne: ${m0})`);
  const full = bag('zwick', 12, { koerper: 'leucht' }); full.e.max = full.e.hp = 100; steps(full, 1);
  ok(full.e.hp === 100, 'Leuchtkörper: heilt nicht über das Maximum');
  // glaskörper: less life, harder blows
  const gl = bag('zwick', 1.1, { koerper: 'glas' }, { dmg: 40 }), gm = alive(new Sim(7, ALL), 'zwick')[0].max, gn = (quiet(), alive(new Sim(7, ALL), 'zwick')[0].max);
  const gb = firstBlow('zwick', 1.1, { koerper: 'glas' }), gc = firstBlow('zwick', 1.1, {});
  ok(gl.e.alive && gm === Math.round(gn * 0.7) && gb.amount >= gc.amount * 1.4, `Glaskörper: Leben ${gn} → ${gm} (−30 %), Schlag ${gc.amount} → ${gb.amount} (+50 %)`);
  // dicke haut: three points less per blow, never below 1
  const skin = (mods: Partial<Record<SlotId, ModId>>, d: number) => { const w = bag('zwick', 12, mods); let amount = 0; hurtE(w.sim, w.e, d, 'tackle', w.e.x - 1, w.e.z, 0); for (const ev of w.sim.events.splice(0)) if (ev.e === 'hit') amount = ev.amount; return amount; };
  ok(skin({}, 10) === 10 && skin({ koerper: 'dickhaut' }, 10) === 7 && skin({ koerper: 'dickhaut' }, 2) === 1 && skin({ koerper: 'dickhaut' }, 1) === 1, `Dicke Haut: Treffer 10 → ${skin({ koerper: 'dickhaut' }, 10)}, 2 → ${skin({ koerper: 'dickhaut' }, 2)}, nie unter 1`);
  // riesenwuchs: bigger (collision, picture), harder blows, slower
  quiet(); const base = alive(new Sim(7, ALL), 'zwick')[0].r; setSlot('zwick', 'koerper', 'riese');
  const gs = new Sim(7, ALL), g = alive(gs, 'zwick')[0];
  ok(Math.abs(g.r - base * 1.3) < 1e-9, `Riesenwuchs: ${(g.r / base * 100).toFixed(0)} % so groß (Kollisionsradius ${g.r.toFixed(2)})`);
  const bt = new Beetle(g), bs = new Beetle(alive(new Sim(7, ALL), 'falter')[0]); bt.update(1 / 60, g, 0);
  quiet(); const plain = alive(new Sim(7, ALL), 'zwick')[0], bp = new Beetle(plain); bp.update(1 / 60, plain, 0);
  ok(Math.abs(bt.turn.scale.x / bp.turn.scale.x - 1.3) < 1e-9 && !!bs, 'Riesenwuchs: der Käfer ist im Bild 30 % größer');
  const rb = firstBlow('zwick', 1.4, { koerper: 'riese' }), rc = firstBlow('zwick', 1.4, {});
  ok(rb.amount >= rc.amount * 1.2 && rb.amount <= rc.amount * 1.3, `Riesenwuchs: Schlag ${rc.amount} → ${rb.amount} (+25 %)`);
  const rs = walked({ koerper: 'riese' }).d, rn = walked({}).d;
  ok(rs < rn * 0.95 && rs > rn * 0.85, `Riesenwuchs: 10 % langsamer (${rs.toFixed(2)} gegen ${rn.toFixed(2)} in 1 s)`);
  quiet(); const sizeSim = new Sim(7, ALL); const live = alive(sizeSim, 'zwick')[0]; setSlot('zwick', 'koerper', 'riese'); sizeSim.refitEnemies(); const r0 = live.r; setSlot('zwick', 'koerper', null); sizeSim.refitEnemies();
  ok(Math.abs(r0 - BASE_SPECIES.zwick.r * 1.3) < 1e-9 && Math.abs(live.r - BASE_SPECIES.zwick.r) < 1e-9, 'Riesenwuchs: wirkt auch bei lebenden Gegnern und verschwindet, wenn der Platz geleert wird');
}

// Hand
{
  const a = firstBlow('zwick', 1.1, {}), s = firstBlow('zwick', 1.1, { hand: 'scheren' });
  ok(s.amount >= a.amount * 1.35, `Große Scheren: Schlag ${a.amount} → ${s.amount} (+40 %)`);
  const sp = firstBlow('spucker', 4, { hand: 'scheren' }), sq = firstBlow('spucker', 4, {});
  ok(sp.amount >= sq.amount * 1.35, `Große Scheren wirken auch beim Schützen (${sq.amount} → ${sp.amount})`);

  // gift: damage over time, no healing meanwhile, can kill, ends after four seconds, healing cures it
  const g = firstBlow('zwick', 1.1, { hand: 'gift' });
  const w = g.w; w.e.cd = 1e9;
  ok(w.b.poison > 3 && w.b.poisonDps >= 10, `Giftstachel: Treffer vergiftet (${w.b.poison.toFixed(1)} s, ${w.b.poisonDps.toFixed(1)} pro Sekunde)`);
  const hp1 = w.b.hp; let ticks = 0, dot = 0;
  steps(w, 3, (ev) => { if (ev.e === 'poison') { ticks++; dot += ev.amount; } });
  const c = firstBlow('zwick', 1.1, {}); c.w.e.cd = 1e9; const hc = c.w.b.hp; steps(c.w, 3);
  ok(ticks >= 8 && dot >= 25 && Math.abs(hp1 - w.b.hp - dot) < 1e-6 && c.w.b.hp > hc, `Giftstachel: Schaden über Zeit (${dot} in 3 s, Leben ${hp1.toFixed(0)} → ${w.b.hp.toFixed(0)}), ohne Gift heilt der Blob (${hc.toFixed(0)} → ${c.w.b.hp.toFixed(0)})`);
  steps(w, 2); const quietHp = w.b.hp; ticks = 0; steps(w, 1, (ev) => { if (ev.e === 'poison') ticks++; });
  ok(ticks === 0 && w.b.poison <= 0 && w.b.hp > quietHp, 'Gift endet nach 4 Sekunden, danach heilt der Blob wieder');
  const k = firstBlow('zwick', 1.1, { hand: 'gift' }); k.w.e.cd = 1e9; k.w.b.hp = 5; steps(k.w, 3);
  ok(k.w.sim.over === 'lose' && k.w.b.hp === 0, 'Gift kann den Blob besiegen');
  const h = firstBlow('zwick', 1.1, { hand: 'gift' }); h.w.e.cd = 1e9; h.w.sim.healCd = 0; h.w.sim.heal();
  ok(h.w.b.poison === 0, 'Heilen nimmt das Gift weg');
  const rg = firstBlow('spucker', 4, { hand: 'gift' });
  ok(rg.w.b.poison > 3, 'Giftstachel wirkt auch mit Geschossen (Spuckkäfer)');

  // saugnapf: a blow slows the blob (walking and attack pauses)
  const sn = firstBlow('zwick', 1.1, { hand: 'saugnapf' });
  ok(sn.w.b.slow > 2 && sn.w.b.slow <= 2.5, `Saugnapf-Klauen: Treffer macht den Blob langsam (${sn.w.b.slow.toFixed(1)} s)`);
  const run = (slow: number) => { const t = bag('zwick', 9); t.pin = false; t.b.slow = slow; const x0 = t.b.x; steps(t, 1); return Math.abs(t.b.x - x0); };
  const free = run(0), crawl = run(2.5);
  ok(crawl < free * 0.65 && crawl > 0, `…der Blob läuft dann nur halb so weit (${crawl.toFixed(2)} gegen ${free.toFixed(2)} in 1 s)`);
  const rs = firstBlow('spucker', 4, { hand: 'saugnapf' });
  ok(rs.w.b.slow > 2, 'Saugnapf-Klauen wirken auch mit Geschossen');
  const t0 = bag('zwick', 9); t0.pin = false; t0.b.cds.tackle = 1; steps(t0, 0.5);
  const t1 = bag('zwick', 9); t1.pin = false; t1.b.cds.tackle = 1; t1.b.slow = 2.5; steps(t1, 0.5);
  ok(t1.b.cds.tackle! > t0.b.cds.tackle! + 0.05, 'Langsam: auch die Angriffspausen des Blobs laufen langsamer ab');
}

// Rücken
{
  quiet(); const base = new Sim(7, ALL); const ez = alive(base, 'zwick')[0]; const maxBefore = ez.max;
  setSlot('zwick', 'ruecken', 'platten'); base.refitEnemies();
  ok(ez.max === Math.round(BASE_SPECIES.zwick.hp * [1.5, 1.5, 2.7, 3.4][ez.level] * 1.5) && ez.max > maxBefore * 1.45, `Panzerplatten: Leben ${maxBefore} → ${ez.max} (+50 %), auch bei schon lebenden Gegnern`);
  ok(alive(new Sim(7, ALL), 'zwick')[0].max === ez.max, 'Panzerplatten: auch bei neuen Gegnern');
  const a = walked({}).d, p = walked({ ruecken: 'platten' }).d;
  ok(p < a * 0.85 && p > a * 0.75, `Panzerplatten: 20 % langsamer (${p.toFixed(2)} gegen ${a.toFixed(2)} in 1 s)`);

  // stacheln: a close blow throws a part back, a distant one does not
  const spike = (mods: Partial<Record<SlotId, ModId>>, dist: number, src: string) => {
    const w = bag('zwick', dist, mods); w.b.hp = 500; hurtE(w.sim, w.e, 40, src, w.b.x, w.b.z, 1);
    return 500 - w.b.hp;
  };
  const s1 = spike({ ruecken: 'stacheln' }, 1.2, 'tackle'), s0 = spike({}, 1.2, 'tackle');
  ok(s0 === 0 && s1 >= 10 && s1 <= 12, `Stacheln: Nahkampf-Treffer von 40 wirft ${s1} Schaden auf den Blob zurück (ohne: ${s0})`);
  ok(spike({ ruecken: 'stacheln' }, 1.2, 'sporen') === 0 && spike({ ruecken: 'stacheln' }, 7, 'tackle') === 0, 'Stacheln: Spucken und Treffer aus der Ferne bleiben ohne Rückschlag');

  // flügelchen: faster, and one blow in four goes wide
  const f = walked({ ruecken: 'fluegelchen' }).d;
  ok(f > a * 1.1 && f < a * 1.2, `Flügelchen: 15 % schneller (${f.toFixed(2)} gegen ${a.toFixed(2)} in 1 s)`);
  const count = (mods: Partial<Record<SlotId, ModId>>) => {
    const w = bag('zwick', 12, mods); let n = 0, dodged = 0;
    for (let i = 0; i < 400; i++) hurtE(w.sim, w.e, 1, 'tackle', w.e.x - 1, w.e.z, 0);
    for (const ev of w.sim.events.splice(0)) { if (ev.e === 'hit') n++; if (ev.e === 'mod' && ev.mod === 'fluegelchen') dodged++; }
    return { n, dodged };
  };
  const d0 = count({}), d1 = count({ ruecken: 'fluegelchen' });
  ok(d0.n === 400 && d1.n + d1.dodged === 400 && d1.dodged > 70 && d1.dodged < 130, `Flügelchen: ${d1.dodged} von 400 Treffern gehen daneben (ohne: ${400 - d0.n})`);
  ok(JSON.stringify(count({ ruecken: 'fluegelchen' })) === JSON.stringify(d1), 'Flügelchen: gleiche Seed → gleiche Ausweichfolge (nur this.rnd)');
}

// Füße
{
  const a = walked({}), j = walked({ fuesse: 'sprung' });
  ok(j.leaps === 1 && j.d > a.d + 2.4, `Sprungbeine: Satz auf den Blob zu (${j.d.toFixed(2)} gegen ${a.d.toFixed(2)} in 1 s, ${j.leaps} Sprung)`);
  let more = 0; steps(j.w, 2.2, (ev) => { if (ev.e === 'mod' && ev.mod === 'sprung') more++; });
  ok(more === 0, 'Sprungbeine: nicht ohne Pause hintereinander (3,5 s)');
  const near = walked({ fuesse: 'sprung' }, (t) => { const d = Math.hypot(t.px - t.e.x, t.pz - t.e.z); t.px = t.e.x + (t.px - t.e.x) / d * 1.6; t.pz = t.e.z + (t.pz - t.e.z) / d * 1.6; t.b.x = t.px; t.b.z = t.pz; });
  ok(near.leaps === 0, 'Sprungbeine: aus der Nähe kein Sprung');

  const knocked = (mods: Partial<Record<SlotId, ModId>>) => { const w = bag('zwick', 12, mods); hurtE(w.sim, w.e, 5, 'tackle', w.e.x - 1, w.e.z, 6); return Math.hypot(w.e.kx, w.e.kz); };
  const k0 = knocked({}), k1 = knocked({ fuesse: 'saugfuesse' });
  ok(k0 > 3 && k1 === 0, `Saugfüße: kein Rückstoß (${k1.toFixed(1)} statt ${k0.toFixed(1)})`);
  const fl = walked({ fuesse: 'flink' }).d;
  ok(fl > a.d * 1.3 && fl < a.d * 1.4, `Flinke Füße: 35 % schneller (${fl.toFixed(2)} gegen ${a.d.toFixed(2)} in 1 s)`);
}

// Spezial
{
  // wut: below 30 % life faster, harder, glowing; over again when healed
  const ragingAt = (mods: Partial<Record<SlotId, ModId>>, share: number) => walked(mods, (w) => { w.e.hp = w.e.max * share; });
  const calm = ragingAt({ spezial: 'wut' }, 1), mad = ragingAt({ spezial: 'wut' }, 0.25), plain = ragingAt({}, 0.25);
  ok(!calm.w.e.rage && mad.w.e.rage && !plain.w.e.rage, 'Wut: erst unter 30 % Leben');
  ok(Math.abs(calm.d - plain.d) < 1e-9 && mad.d > plain.d * 1.3 && mad.d < plain.d * 1.4, `Wut: 35 % schneller unter 30 % Leben (${mad.d.toFixed(2)} gegen ${plain.d.toFixed(2)})`);
  const wb = firstBlow('zwick', 1.1, { spezial: 'wut' }, { dmg: 40 }, (w) => { w.e.hp = w.e.max * 0.2; }), wc = firstBlow('zwick', 1.1, {});
  ok(wb.amount >= wc.amount * 1.4, `Wut: Schlag ${wc.amount} → ${wb.amount} (+50 %)`);
  const rw = bag('zwick', 8, { spezial: 'wut' }); let signs = 0; rw.e.hp = rw.e.max * 0.2; steps(rw, 2, (q) => { if (q.e === 'mod' && q.mod === 'wut') signs++; });
  rw.e.hp = rw.e.max; steps(rw, 0.1);
  ok(signs === 1 && !rw.e.rage, 'Wut: ein Zeichen für die Anzeige, Ende bei voller Heilung');
  const glow = (rage: boolean) => { const q = alive(new Sim(7, ALL), 'zwick')[0]; const bt = new Beetle(q); q.rage = rage; for (let i = 0; i < 90; i++) bt.update(1 / 60, q, i / 60); return (bt.mat.uniforms.uFlash.value as unknown as { w: number }).w; };
  ok(glow(true) > 0.15 && glow(false) < 0.05, `Wut: der Käfer glüht rot (${glow(true).toFixed(2)} gegen ${glow(false).toFixed(2)})`);

  // teilen: two small helpers that die like everybody else, give nothing and do not split again
  const t = bag('zwick', 12, { spezial: 'teilen' }); t.e.hp = t.e.max = 40;
  const s0 = { xp: t.sim.xp, dna: t.sim.dna, kills: t.sim.kills, level: t.sim.level };
  hurtE(t.sim, t.e, 99); t.sim.events.length = 0;
  const kids = t.sim.enemies.filter((m) => m.alive && m.mini);
  const normal = Math.round(BASE_SPECIES.zwick.hp * [1.5, 1.5, 2.7, 3.4][t.e.level]);
  ok(!t.e.alive && kids.length === 2 && kids.every((m) => m.sp === 'zwick' && m.aggro && m.max <= normal * 0.3 && m.max >= 3 && m.r < t.e.r && !m.def.mods), `Teilen: 2 Mini-Käfer mit ¼ Leben (${kids.map((m) => m.max).join('+')} statt ${normal}), kleiner, ohne eigene Veränderungen`);
  ok(t.sim.kills === s0.kills + 1 && t.sim.xp === s0.xp + 10 && t.sim.remaining === 2, 'Teilen: der Käfer selbst gibt seine Erfahrung, die Mini-Käfer zählen als Rest des Levels');
  const afterParent = { xp: t.sim.xp, dna: t.sim.dna, kills: t.sim.kills, level: t.sim.level };
  let mod = 0, kills = 0, given = 0;
  for (const k of kids) hurtE(t.sim, k, 999);
  for (const q of t.sim.events.splice(0)) { if (q.e === 'kill') { kills++; given += q.xp + q.dna; } if (q.e === 'mod') mod++; }
  ok(kills === 2 && given === 0 && mod === 0 && t.sim.xp === afterParent.xp && t.sim.dna === afterParent.dna && t.sim.kills === afterParent.kills && t.sim.level === afterParent.level && !t.sim.enemies.some((q) => q.alive && q.mini), 'Teilen: Mini-Käfer sterben normal, geben keine Erfahrung / DNA, zählen nicht und teilen sich nicht weiter');
  // and the level can be won with them around
  quiet(); setSlot('zwick', 'spezial', 'teilen'); setSlot('falter', 'spezial', 'teilen'); setSlot('spucker', 'spezial', 'ruft');
  // Lauf „mit Hilfe“ (Gespräch 10): helpBlob, Heilen unter halbem Leben, Teilen ab drei wachen Gegnern, Spezial sobald bereit
  const sim = new Sim(21, HELP()); let minis = 0, t2 = 0;
  while (!sim.over && t2 < 600) {
    sim.step(1 / 60); t2 += 1 / 60;
    for (const q of sim.events.splice(0)) if (q.e === 'spawn' && sim.enemies.find((m) => m.id === q.id)?.mini) minis++;
    if (sim.pending > 0 && !sim.encore) { const o = sim.offers()[0]; sim.choose(o); sim.startEncore(o.kind === 'wert' ? 'tackle' : o.part); }
    if (sim.main.hp / sim.main.max < 0.5) sim.heal();
    if (sim.enemies.filter((e) => e.alive && e.aggro).length >= 3) sim.split();
    if (sim.specialReady) sim.useSpecial();
  }
  ok(minis >= 4 && sim.over === 'win' && sim.remaining === 0, `Teilen / Ruft Hilfe im ganzen Level: ${minis} Helfer tauchen auf, Level wird trotzdem gewonnen (${sim.over ?? 'HÄNGT'} nach ${sim.time.toFixed(0)} s)`);

  // explosion: hurts the blob close by, nobody else
  const bang = (dist: number) => {
    const w = bag('zwick', dist, { spezial: 'explosion' }, {}, 'falter');
    const pal = w.sim.enemies.find((o) => o.alive && o !== w.e)!; const palHp = pal.hp;
    w.e.hp = 1; w.b.hp = 500; hurtE(w.sim, w.e, 99);
    let burst = false; for (const q of w.sim.events.splice(0)) if (q.e === 'burst' && q.foe && q.r >= 2) burst = true;
    return { lost: 500 - w.b.hp, burst, pal: pal.hp === palHp && pal.alive };
  };
  const b1 = bang(1.5), b2 = bang(6);
  ok(b1.burst && b1.lost >= 6 && b1.lost <= 10 && b1.pal, `Explodiert: Schaden für den Blob in der Nähe (${b1.lost}), die Fläche ist zu sehen, andere Käfer bleiben heil`);
  ok(b2.lost === 0 && b2.burst, 'Explodiert: weit weg passiert dem Blob nichts');
  const noBang = bag('zwick', 1.5); noBang.e.hp = 1; noBang.b.hp = 500; hurtE(noBang.sim, noBang.e, 99);
  ok(noBang.b.hp === 500, 'ohne die Veränderung knallt nichts');

  // ruft hilfe: once, when hurt
  const r = bag('zwick', 12, { spezial: 'ruft' }); r.e.hp = r.e.max = 100;
  const helpers = () => r.sim.enemies.filter((m) => m.alive && m.mini).length;
  steps(r, 0.2); const h0 = helpers(); r.e.hp = 50; steps(r, 0.2); const h1 = helpers();
  r.e.hp = 30; steps(r, 1); const h2 = helpers(); r.e.hp = 100; steps(r, 0.2); r.e.hp = 40; steps(r, 0.5);
  ok(h0 === 0 && h1 === 1 && h2 === 1 && helpers() === 1, `Ruft Hilfe: erst unter 60 % Leben, nur einmal (${h0} → ${h1} → ${helpers()} Begleiter)`);
  ok(r.sim.enemies.filter((m) => m.mini).every((m) => m.max < 40 && !m.def.mods && m.def.xp === 1 && m.aggro), 'Ruft Hilfe: Begleiter ist klein, schwach und ruft nicht selbst');
}

//////////////////////////////////////////////////////////////// the Nippelzwicker (gespraech-4, step 1)
// ---- factory slots: what it wears from the start, what is saved, reset, old saves
{
  const m = mem(); loadAliens(m);
  ok(FACTORY_SLOTS.nippel.kopf === 'hypnoaugen' && !FACTORY_SLOTS.nippel.ruecken && SPECIES_ALL.filter((sp) => sp !== 'nippel').every((sp) => !Object.keys(FACTORY_SLOTS[sp]).length), 'Werks-Slots: nur der Nippelzwicker hat welche, Rücken bleibt frei');
  ok(!anyChanged() && !m.m.has(STORAGE_KEY) && !isSlotChanged('nippel', 'kopf'), 'Werks-Slots zählen nicht als Änderung, nichts wird gespeichert');
  setSlot('nippel', 'fuesse', null); setSlot('nippel', 'kopf', 'helm'); setSlot('nippel', 'ruecken', 'stacheln');
  const saved = JSON.parse(m.m.get(STORAGE_KEY)!).aliens.nippel;
  ok(slotOf('nippel', 'fuesse') === null && slotOf('nippel', 'kopf') === 'helm' && JSON.stringify(SPECIES.nippel.mods) === '["helm","nippelbauch","zwickhand","stacheln","hypnoblick"]', `Werks-Slots abwählen und tauschen: ${modsOf('nippel').map((x) => x.name).join(', ')}`);
  ok(JSON.stringify(saved) === '{"slots":{"fuesse":null,"kopf":"helm","ruecken":"stacheln"}}', `gespeichert wird nur die Abweichung (${JSON.stringify(saved)})`);
  const m2 = mem(); m2.m.set(STORAGE_KEY, m.m.get(STORAGE_KEY)!); loadAliens(m2);
  ok(slotOf('nippel', 'fuesse') === null && slotOf('nippel', 'kopf') === 'helm' && slotOf('nippel', 'ruecken') === 'stacheln' && slotOf('nippel', 'hand') === 'zwickhand', 'Abweichungen werden geladen, die übrigen Werks-Slots bleiben');
  setSlot('nippel', 'fuesse', 'minifuesse'); setSlot('nippel', 'kopf', 'hypnoaugen'); setSlot('nippel', 'ruecken', null);
  ok(!anyChanged() && !m2.m.has(STORAGE_KEY), 'die Werkswahl zurück eintragen = keine Änderung mehr, nichts gespeichert');
  setSlot('nippel', 'hand', 'scheren'); setSlot('nippel', 'spezial', null); setField('nippel', 'hp', 99);
  resetAlien('nippel');
  ok(SLOT_IDS.every((sl) => slotOf('nippel', sl) === factorySlot('nippel', sl)) && SPECIES.nippel.hp === BASE_SPECIES.nippel.hp && SPECIES.nippel.mods?.length === 5 && !m2.m.has(STORAGE_KEY), 'Zurücksetzen bringt die Werks-Slots zurück');
  setSlot('nippel', 'kopf', null); resetAll();
  ok(slotOf('nippel', 'kopf') === 'hypnoaugen' && !anyChanged(), 'Alle zurücksetzen ebenso');
  // a save from before the Nippelzwicker: everything as it was, the Nippelzwicker as at the factory
  const old = mem(); old.m.set(STORAGE_KEY, JSON.stringify({ v: 1, aliens: { zwick: { hp: 44, slots: { kopf: 'helm', hand: 'gift' } }, panzer: { speed: 2 } } })); loadAliens(old);
  ok(SPECIES.zwick.hp === 44 && slotOf('zwick', 'kopf') === 'helm' && SPECIES.panzer.speed === 2 && SLOT_IDS.every((sl) => slotOf('nippel', sl) === factorySlot('nippel', sl)) && SPECIES.nippel.mods?.length === 5, 'alter Speicherstand (vor dem Nippelzwicker) lädt unverändert, der Nippelzwicker steht wie ab Werk da');
  // junk: an empty slot saved where the factory has none, the factory's own choice saved again, a trait in the wrong place
  const j = mem(); j.m.set(STORAGE_KEY, JSON.stringify({ v: 1, aliens: { nippel: { slots: { ruecken: null, kopf: 'hypnoaugen', hand: 'minifuesse', fuesse: null } }, zwick: { slots: { kopf: null } } } })); loadAliens(j);
  ok(JSON.stringify(patchOf('nippel')) === '{"slots":{"fuesse":null}}' && !patchOf('zwick').slots && slotOf('nippel', 'hand') === 'zwickhand', `Speicher mit Überflüssigem: nur echte Abweichungen bleiben (${JSON.stringify(patchOf('nippel'))})`);
  // a beetle can wear its traits
  quiet();
  ok(setSlot('zwick', 'kopf', 'hypnoaugen') && setSlot('zwick', 'hand', 'zwickhand') && setSlot('panzer', 'spezial', 'hypnoblick') && setSlot('heiler', 'fuesse', 'minifuesse') && !setSlot('zwick', 'kopf', 'minifuesse'), 'seine Merkmale sind für die anderen Arten wählbar (am richtigen Platz)');
  quiet();
}

// ---- its traits work on another species (a Zwickkäfer)
{
  // hypnoaugen: wakes alone from far; its group sleeps on until you come close
  const wake = (mods: Partial<Record<SlotId, ModId>>, dist: number) => { const w = bag('zwick', dist, mods, {}, 'falter'); w.e.aggro = false; const pal = alive(w.sim, 'falter')[0]; pal.aggro = false; steps(w, 0.2); return [w.e.aggro, pal.aggro]; };
  const [far, farPal] = wake({ kopf: 'hypnoaugen' }, 8), [none] = wake({}, 8), [tooFar] = wake({ kopf: 'hypnoaugen' }, 10);
  ok(far && !farPal && !none && !tooFar, `Hypnoaugen: wird auf 8 Entfernung wach (ohne: schläft), aber allein (die Gruppe schläft weiter); auf 10 noch nicht`);
  // nippelbauch: a quarter more life
  quiet(); const b0 = alive(new Sim(7, ALL), 'zwick')[0].max; setSlot('zwick', 'koerper', 'nippelbauch'); const b1 = alive(new Sim(7, ALL), 'zwick')[0].max;
  ok(b1 === Math.round(BASE_SPECIES.zwick.hp * 1.5 * 1.25) && b0 === BASE_SPECIES.zwick.hp * 1.5, `Nippelbauch: Leben ${b0} → ${b1} (+25 %)`);
  // zwickhand: strikes from further away, and the pinch lands even when the blob steps back a little
  const near = firstBlow('zwick', 5, { hand: 'zwickhand' }, {}), plain = firstBlow('zwick', 5, {}, {});
  ok(near.strikes > 0 && plain.strikes > 0 && near.gap > plain.gap + 0.4, `Zwicker-Hand: greift weiter (Abstand beim Schlag ${near.gap.toFixed(2)} gegen ${plain.gap.toFixed(2)})`);
  const dodge = (mods: Partial<Record<SlotId, ModId>>) => {
    const w = bag('zwick', 1.2, mods, { dmg: 40 });
    let hurt = false, moved = false, struck = false;
    for (let i = 0; i < 6 * 60 && !struck; i++) {
      w.sim.step(1 / 60); w.b.x = w.px; w.b.z = w.pz;
      for (const ev of w.sim.events.splice(0)) { if (ev.e === 'hurt') hurt = true; if (ev.e === 'strike' && moved) struck = true; }
      if (!moved && w.e.state === 'windup') {
        // the blob steps back while it winds up: 0.75 further than its reach
        moved = true;
        const reach = SPECIES.zwick.range + (mods.hand === 'zwickhand' ? 0.5 : 0), d = Math.hypot(w.b.x - w.e.x, w.b.z - w.e.z), want = w.e.r + w.b.r + reach + 0.75;
        w.px = w.e.x + ((w.b.x - w.e.x) / d) * want; w.pz = w.e.z + ((w.b.z - w.e.z) / d) * want;
        hurt = false;
      }
    }
    return struck && hurt;
  };
  const dz = dodge({ hand: 'zwickhand' }), dn = dodge({});
  ok(dz && !dn, `Zwicker-Hand: präzise – wer im Ausholen zurückweicht, wird trotzdem gezwickt (${dz}), ohne sie geht der Schlag ins Leere (${dn})`);
  // minifuesse: much slower
  const slowWalk = walked({ fuesse: 'minifuesse' }).d, normal = walked({}).d;
  // Runde 3, Schritt 3: Gegner laufen weich an (gedämpftes Lenken) – darum das Verhältnis zum normalen Gang statt Tempo × 1 s
  ok(Math.abs(slowWalk / normal - 0.62) < 0.03 && slowWalk < normal * 0.7, `Mini-Füße: 38 % langsamer (${slowWalk.toFixed(2)} statt ${normal.toFixed(2)} in 1 s, × ${(slowWalk / normal).toFixed(2)}, Soll × 0,62)`);
  quiet();
}

// ---- Hypnoblick: a warning, then dazed for a moment and a sure pinch; never a lock
{
  // on a Zwickkäfer (it works on every species)
  const w = bag('zwick', 2.2, { spezial: 'hypnoblick' }, { dmg: 30 }); w.e.hypCd = 0; w.e.cd = 0.4;
  w.b.cds = {}; // the blob may attack with its tackle: the daze must stop it
  w.b.cds.tackle = 1e9;
  let stareAt = -1, hypnoAt = -1, still = true, strikeInStare = false, sure = false, hitAfter = false;
  const x0 = w.e.x, z0 = w.e.z;
  steps(w, 4, (ev) => {
    const t = w.sim.time;
    if (ev.e === 'stare') stareAt = t;
    if (ev.e === 'strike' && stareAt >= 0 && hypnoAt < 0) strikeInStare = true;
    if (ev.e === 'hypno' && ev.dazed) { hypnoAt = t; sure = w.e.sure; still = Math.hypot(w.e.x - x0, w.e.z - z0) < 0.05; }
    if (ev.e === 'hurt' && hypnoAt >= 0) { hitAfter = true; return true; }
  });
  ok(stareAt >= 0 && Math.abs(hypnoAt - stareAt - HYPNO.warn) < 0.05 && still && !strikeInStare, `Hypnoblick: erst die Vorwarnung (${HYPNO.warn} s Starren, er steht still und schlägt nicht), dann wirkt er`);
  ok(sure && hitAfter, 'Hypnoblick: danach ist sein nächster Zwick geladen und trifft');
  // dazed: no new attack for the time, then it attacks again
  const d = bag('zwick', 2.2, { spezial: 'hypnoblick' }); d.e.hypCd = 0; d.e.cd = 1e9;
  d.b.cds = {}; let attacksDazed = 0, attacksAfter = 0, dazedFor = 0, was = false;
  for (let i = 0; i < 4 * 60; i++) {
    const dazedBefore = d.b.daze > 1 / 60 + 1e-9;
    d.sim.step(1 / 60); d.b.x = d.px; d.b.z = d.pz;
    if (d.b.daze > 0) { dazedFor += 1 / 60; was = true; }
    for (const ev of d.sim.events.splice(0)) if (ev.e === 'attack' && ev.who === d.b.id) { if (dazedBefore) attacksDazed++; else if (was && d.b.daze <= 0) attacksAfter++; }
  }
  ok(attacksDazed === 0 && attacksAfter > 0 && Math.abs(dazedFor - HYPNO.daze) < 0.05, `Hypnoblick: geblendet ${dazedFor.toFixed(2)} s ohne eigenen Angriff, danach greift der Blob wieder an`);
  // not a lock: three Nippelzwicker staring at once, half a minute
  quiet();
  const sim = new Sim(7, ALL); sim.swarmed = true;
  const three = alive(sim, 'nippel');
  for (const o of sim.enemies) if (!three.includes(o)) o.alive = false;
  for (const m of sim.meteors) m.burst = true;
  const b = sim.main; b.max = b.hp = 1e6; b.cds.tackle = 1e9;
  const px = 0, pz = 4.5;
  three.forEach((n, i) => { const a = (i / 3) * Math.PI * 2; n.x = px + Math.sin(a) * 2.6; n.z = pz + Math.cos(a) * 2.6; n.hx = n.x; n.hz = n.z; n.aggro = true; n.hp = n.max = 1e6; n.hypCd = i * 2; });
  let dazed = 0, longest = 0, run = 0, ends: number[] = [], starts: number[] = [], prev = false;
  for (let i = 0; i < 30 * 60; i++) {
    sim.step(1 / 60); b.x = px; b.z = pz; sim.events.length = 0;
    const now = b.daze > 0;
    if (now) { dazed += 1 / 60; run += 1 / 60; longest = Math.max(longest, run); } else run = 0;
    if (now && !prev) starts.push(sim.time);
    if (!now && prev) ends.push(sim.time);
    prev = now;
  }
  const gaps = starts.slice(1).map((s, i) => s - ends[i]);
  ok(three.length === 3 && starts.length >= 4 && longest <= HYPNO.daze + 0.02 && Math.min(...gaps) >= HYPNO.guard - 0.02 && dazed / 30 < 0.3, `Hypnoblick nicht stapelbar: drei Nippelzwicker zugleich, 30 s – ${starts.length}× geblendet, längstens ${longest.toFixed(2)} s, dazwischen mindestens ${Math.min(...gaps).toFixed(1)} s frei, zusammen ${(dazed / 30 * 100).toFixed(0)} % der Zeit`);
  quiet();
}

// ---- the Nippelzwicker itself: slow but it arrives, long reach, sees far
{
  quiet();
  const n = alive(new Sim(7, ALL), 'nippel')[0];
  ok(n.def.range >= 1.4 && n.def.range <= 1.8 && n.def.speed * 0.62 < BASE_SPECIES.panzer.speed && n.def.speed * 0.62 > 0.8, `Nippelzwicker: Reichweite ${n.def.range} (+0,5 Zwicker-Hand), Tempo ${n.def.speed} × 0,62 = ${(n.def.speed * 0.62).toFixed(2)} (Panzer ${BASE_SPECIES.panzer.speed})`);
  const w = bag('nippel', 6); let struck = false;
  steps(w, 8, (ev) => { if (ev.e === 'hurt') { struck = true; return true; } });
  ok(struck, 'Nippelzwicker: kommt trotz Mini-Füßen an und zwickt');
  ok(GROUPS.slice(0, 3).every((g) => !g.list.includes('nippel')) && GROUPS.filter((g) => g.list.includes('nippel')).length >= 2 && GROUPS.filter((g) => g.list.includes('nippel')).length <= 3, `Im Level: in ${GROUPS.filter((g) => g.list.includes('nippel')).length} Gruppen, nicht in den ersten`);
  quiet();
}

//////////////////////////////////////////////////////////////// gespraech-4, step 3: variants and colours of the Nippelzwicker, the Blutzwicker
// ---- choosing, saving, loading, resetting
{
  const m = mem(); loadAliens(m);
  ok(variantOf('nippel') === 'standard' && farbeChoiceOf('nippel') === 'gebiet' && SPECIES.nippel.variant === undefined && SPECIES.nippel.farbe === undefined && !m.m.has(STORAGE_KEY), 'Variante und Farbe ab Werk: Standard, nach Gebiet, nichts gespeichert');
  ok(!setVariant('zwick', 'elite') && !setFarbe('panzer', 'sumpf') && !setVariant('nippel', 'gold' as VariantChoice) && !setFarbe('nippel', 'blau' as FarbeChoice) && !anyChanged(), 'Variante und Farbe gibt es nur beim Nippelzwicker, Unbekanntes wird abgelehnt');
  setVariant('nippel', 'elite'); setFarbe('nippel', 'sumpf');
  const saved = JSON.parse(m.m.get(STORAGE_KEY) ?? '{}');
  ok(JSON.stringify(saved.aliens) === '{"nippel":{"variant":"elite","farbe":"sumpf"}}' && SPECIES.nippel.variant === 'elite' && SPECIES.nippel.farbe === 'sumpf', `gespeichert wird nur die Abweichung: ${JSON.stringify(saved.aliens)}`);
  const m2 = mem(); m2.m.set(STORAGE_KEY, m.m.get(STORAGE_KEY)!); loadAliens(m2);
  ok(variantOf('nippel') === 'elite' && farbeChoiceOf('nippel') === 'sumpf' && alive(new Sim(7, ALL), 'nippel').every((e) => e.variant === 'elite'), 'Variante und Farbe werden geladen, neue Nippelzwicker sind dann Elite');
  setVariant('nippel', 'standard'); setFarbe('nippel', 'gebiet');
  ok(!m2.m.has(STORAGE_KEY) && !anyChanged() && SPECIES.nippel.variant === undefined && SPECIES.nippel.farbe === undefined, 'Standard und „Nach Gebiet“ wieder gewählt: nichts mehr gespeichert');
  setVariant('nippel', 'hypnose'); setFarbe('nippel', 'thermal'); setSlot('nippel', 'ruecken', 'platten'); resetAlien('nippel');
  ok(variantOf('nippel') === 'standard' && farbeChoiceOf('nippel') === 'gebiet' && slotOf('nippel', 'ruecken') === null && slotOf('nippel', 'kopf') === 'hypnoaugen', 'Zurücksetzen bringt Standard, Farbe nach Gebiet und die Werks-Slots');
  setVariant('nippel', 'blutung'); setFarbe('nippel', 'salz'); resetAll();
  ok(variantOf('nippel') === 'standard' && farbeChoiceOf('nippel') === 'gebiet' && !anyChanged(), 'Alle zurücksetzen bringt auch Standard und nach Gebiet');
  const old = mem(); old.m.set(STORAGE_KEY, JSON.stringify({ v: 1, aliens: { nippel: { hp: 40, slots: { ruecken: 'platten', hand: null } }, zwick: { slots: { kopf: 'helm' } } } })); loadAliens(old);
  ok(SPECIES.nippel.hp === 40 && slotOf('nippel', 'ruecken') === 'platten' && slotOf('nippel', 'hand') === null && slotOf('zwick', 'kopf') === 'helm' && variantOf('nippel') === 'standard' && farbeChoiceOf('nippel') === 'gebiet', 'alter Speicherstand (vor den Varianten) lädt wie vorher: Standard, nach Gebiet');
  const junk = mem(); junk.m.set(STORAGE_KEY, JSON.stringify({ v: 1, aliens: { nippel: { variant: 'gold', farbe: 7 }, zwick: { variant: 'elite', farbe: 'sumpf' }, panzer: { variant: 'standard' } } })); loadAliens(junk);
  ok(variantOf('nippel') === 'standard' && farbeChoiceOf('nippel') === 'gebiet' && variantOf('zwick') === 'standard' && !SPECIES.zwick.variant && !SPECIES.zwick.farbe && !anyChanged(), 'kaputte Varianten und Farben im Speicher (oder bei Arten ohne): verworfen');
  const good = mem(); good.m.set(STORAGE_KEY, JSON.stringify({ v: 1, aliens: { nippel: { variant: 'gemischt', farbe: 'kristall' } } })); loadAliens(good);
  ok(variantOf('nippel') === 'gemischt' && farbeChoiceOf('nippel') === 'kristall' && SPECIES.nippel.variant === 'gemischt', 'gültige Werte im Speicher werden übernommen');
  // the colour rule and the areas
  ok(farbeFor(undefined) === 'pilz' && farbeFor('salz') === 'salz' && paintOf('elite', 'sumpf') === 'gold' && paintOf('hypnose', 'thermal') === 'hypnose' && paintOf('blutung', 'sumpf') === 'sumpf' && paintOf(null, 'kristall') === 'kristall', 'Farbregel: Elite bleibt gold, Hypnose lila; Standard und Blutung tragen die Farbe; heute (Moosmond) heißt „nach Gebiet“ rot');
  setGebiet('glutklumpen'); const hot = farbeFor(undefined); setGebiet('moosmond');
  ok(hot === 'thermal' && Object.values(GEBIET_FARBE).every((f) => (FARBE_IDS as readonly string[]).includes(f)) && farbeFor(undefined) === 'pilz', `Zuordnung Gebiet → Farbe angelegt (${Object.entries(GEBIET_FARBE).map(([g, f]) => `${g} → ${f}`).join(', ')})`);
  quiet();
}

// ---- the Blutzwicker: a wound that bleeds a few seconds, three at most, healing stops it
{
  const g = firstBlow('zwick', 1.1, { hand: 'blutzwicker' });
  const w = g.w;
  ok(w.b.bleed > 2.9 && w.b.bleedN === 1 && w.b.bleedDps >= 1, `Blutzwicker: ein Treffer öffnet eine Wunde (${w.b.bleed.toFixed(1)} s, ${w.b.bleedDps.toFixed(1)} Leben pro Sekunde)`);
  // keep it pinching for a while: more wounds, never more than three, never longer than three seconds
  let most = 0, longest = 0, lost = 0, hits = 1;
  for (let i = 0; i < 8 * 60; i++) {
    w.sim.step(1 / 60); w.b.x = w.px; w.b.z = w.pz; w.e.cd = Math.min(w.e.cd, 0.3);
    most = Math.max(most, w.b.bleedN); longest = Math.max(longest, w.b.bleed);
    for (const ev of w.sim.events.splice(0)) { if (ev.e === 'bleed') lost += ev.amount; if (ev.e === 'hurt') hits++; }
  }
  ok(hits >= 5 && most === 3 && longest <= 3 + 1e-9 && lost > 0, `Blutung stapelt nicht endlos: ${hits} Treffer, höchstens ${most} Wunden, nie länger als 3 s (${longest.toFixed(2)}), ${lost} Leben verblutet`);
  // it stops pinching: the bleeding ends after 3 s, no healing meanwhile, then the blob heals again
  const hp0 = w.b.hp; let rose = false, ticks = 0;
  for (let i = 0; i < 3.1 * 60; i++) { w.sim.step(1 / 60); w.b.x = w.px; w.b.z = w.pz; w.e.cd = 1e9; if (w.b.hp > hp0 + 1e-9) rose = true; for (const ev of w.sim.events.splice(0)) if (ev.e === 'bleed') ticks++; }
  const hp1 = w.b.hp; for (let i = 0; i < 60; i++) { w.sim.step(1 / 60); w.b.x = w.px; w.b.z = w.pz; w.e.cd = 1e9; }
  ok(ticks > 0 && !rose && w.b.bleed === 0 && w.b.bleedN === 0 && w.b.hp > hp1, `Blutung endet nach 3 s (${ticks}× geblutet, so lange keine Heilung), danach heilt der Blob wieder`);
  const h = firstBlow('zwick', 1.1, { hand: 'blutzwicker' }); h.w.sim.healCd = 0; h.w.sim.heal();
  ok(h.w.b.bleed === 0 && h.w.b.bleedN === 0, 'Heilen stillt die Blutung');
  const sh = firstBlow('spucker', 4, { hand: 'blutzwicker' });
  ok(sh.w.b.bleed > 0, 'Blutzwicker beim Schützen: auch der Schuss lässt bluten');
  const k = firstBlow('zwick', 1.1, { hand: 'blutzwicker' }); k.w.e.cd = 1e9; k.w.b.hp = 3; steps(k.w, 3);
  ok(k.w.sim.over === 'lose', 'Blutung kann den Blob besiegen');
  quiet();
}

// ---- the variants in the fight
{
  // Blutung: harder and bleeding, also with another hand
  const std = firstBlow('nippel', 1.6, {}, { dmg: 40 }), bl = firstBlow('nippel', 1.6, {}, { dmg: 40 }, (w) => { w.e.variant = 'blutung'; });
  ok(bl.amount >= std.amount * 1.25 && bl.w.b.bleed > 0 && std.w.b.bleed === 0, `Blutungs-Variante: zwickt härter (${std.amount} → ${bl.amount}, +30 %) und lässt bluten`);
  const bl2 = firstBlow('nippel', 1.6, { hand: 'scheren' }, { dmg: 40 }, (w) => { w.e.variant = 'blutung'; });
  ok(bl2.w.b.bleed > 0, 'Blutungs-Variante blutet auch mit einer anderen Hand');

  // Hypnose: from further, longer, every blob close by; also without the Hypnoblick slot
  const stareGap = (variant: VariantId | null, off = false) => {
    const w = bag('nippel', 5.7); if (off) setSlot('nippel', 'spezial', null);
    w.e.variant = variant; w.e.hypCd = 0; w.e.cd = 1e9; w.b.cds.tackle = 1e9;
    let gap = -1, dazed = 0;
    for (let i = 0; i < 6 * 60; i++) {
      w.sim.step(1 / 60); w.b.x = w.px; w.b.z = w.pz;
      if (w.b.daze > 0) dazed += 1 / 60;
      for (const ev of w.sim.events.splice(0)) if (ev.e === 'stare' && gap < 0) gap = Math.hypot(w.b.x - w.e.x, w.b.z - w.e.z) - w.b.r - w.e.r;
    }
    quiet();
    return { gap, dazed };
  };
  const hs = stareGap('hypnose'), ss = stareGap(null), ho = stareGap('hypnose', true), so = stareGap(null, true);
  ok(hs.gap > 4 && ss.gap >= 0 && ss.gap < 3.7 && hs.gap > ss.gap + 0.5, `Hypnose-Variante: fixiert dich schon aus ${hs.gap.toFixed(2)} Abstand (Standard erst ab 3,6: ${ss.gap.toFixed(2)})`);
  ok(Math.abs(hs.dazed - 1.5) < 0.05 && Math.abs(ss.dazed - HYPNO.daze) < 0.05, `Hypnose-Variante: blendet ${hs.dazed.toFixed(2)} s statt ${ss.dazed.toFixed(2)} s`);
  ok(ho.gap > 0 && so.gap < 0, 'Hypnose-Variante starrt auch ohne Hypnoblick im Platz (Standard ohne ihn nicht)');
  // several targets: the blob is split in three, the stare of the hypnotic one dazes every one of them, the standard one only one
  const many = (variant: VariantId | null) => {
    const w = bag('nippel', 4.2); w.e.variant = variant; w.e.hypCd = 0.4; w.e.cd = 1e9;
    w.sim.split();
    const ids = new Set<number>();
    for (let i = 0; i < 3 * 60; i++) {
      w.sim.step(1 / 60); w.b.x = w.px; w.b.z = w.pz;
      for (const b of w.sim.blobs) b.cds = { tackle: 1e9 };
      for (const ev of w.sim.events.splice(0)) if (ev.e === 'hypno' && ev.dazed) ids.add(ev.who);
    }
    quiet();
    return { dazed: ids.size, blobs: w.sim.blobs.filter((b) => b.alive).length };
  };
  const mh = many('hypnose'), ms = many(null);
  ok(mh.blobs === 3 && mh.dazed === 3 && ms.dazed === 1, `Hypnose-Variante blendet mehrere: Blob geteilt in ${mh.blobs}, ein Blick blendet ${mh.dazed} (Standard: ${ms.dazed})`);
  // never a lock: three hypnotic ones at once, half a minute
  quiet();
  const sim = new Sim(7, ALL); sim.swarmed = true;
  const three = alive(sim, 'nippel');
  for (const o of sim.enemies) if (!three.includes(o)) o.alive = false;
  for (const m of sim.meteors) m.burst = true;
  const b = sim.main; b.max = b.hp = 1e6; b.cds.tackle = 1e9;
  const px = 0, pz = 4.5;
  three.forEach((n, i) => { const a = (i / 3) * Math.PI * 2; n.x = px + Math.sin(a) * 3.4; n.z = pz + Math.cos(a) * 3.4; n.hx = n.x; n.hz = n.z; n.aggro = true; n.hp = n.max = 1e6; n.hypCd = i * 1.5; n.variant = 'hypnose'; });
  let dazed = 0, longest = 0, run = 0, prev = false;
  const ends: number[] = [], starts: number[] = [];
  for (let i = 0; i < 30 * 60; i++) {
    sim.step(1 / 60); b.x = px; b.z = pz; sim.events.length = 0;
    const now = b.daze > 0;
    if (now) { dazed += 1 / 60; run += 1 / 60; longest = Math.max(longest, run); } else run = 0;
    if (now && !prev) starts.push(sim.time);
    if (!now && prev) ends.push(sim.time);
    prev = now;
  }
  const gaps = starts.slice(1).map((s, i) => s - ends[i]);
  ok(starts.length >= 4 && longest <= 1.5 + 0.02 && Math.min(...gaps) >= HYPNO.guard - 0.02 && dazed / 30 < 0.4, `Hypnose-Variante lähmt nicht dauerhaft: drei zugleich, 30 s – ${starts.length}× geblendet, längstens ${longest.toFixed(2)} s, dazwischen mindestens ${Math.min(...gaps).toFixed(1)} s frei, zusammen ${(dazed / 30 * 100).toFixed(0)} % der Zeit`);
  quiet();

  // Elite: tougher, longer arm, sees further, more experience
  const n0 = alive(new Sim(7, ALL), 'nippel')[0]; setVariant('nippel', 'elite'); const n1 = alive(new Sim(7, ALL), 'nippel')[0];
  ok(n1.variant === 'elite' && Math.abs(n1.max - n0.max * 1.6) <= 1, `Elite: Leben ${n0.max} → ${n1.max} (+60 %)`);
  quiet();
  // (without the stare: a charged pinch reaches further anyway)
  const ra = firstBlow('nippel', 6, {}, {}, (w) => { w.e.hypCd = 1e9; }), re = firstBlow('nippel', 6, {}, {}, (w) => { w.e.variant = 'elite'; w.e.hypCd = 1e9; });
  ok(re.strikes > 0 && ra.strikes > 0 && re.gap > ra.gap + 0.4, `Elite: greift weiter (Abstand beim Zwick ${re.gap.toFixed(2)} gegen ${ra.gap.toFixed(2)})`);
  const wakes = (variant: VariantId | null, dist: number) => { const w = bag('nippel', dist); w.e.variant = variant; w.e.aggro = false; steps(w, 0.2); return w.e.aggro; };
  ok(wakes('elite', 9.8) && !wakes(null, 9.8) && wakes(null, 8) && !wakes('elite', 11.6), 'Elite: wacher – sieht dich aus 9,8 (Standard erst unter 8,5), aus 11,6 noch nicht');
  const xpOf = (variant: VariantId | null) => { const w = bag('nippel', 6); w.e.variant = variant; w.e.hp = w.e.max = 10; let xp = 0; hurtE(w.sim, w.e, 100); for (const ev of w.sim.events.splice(0)) if (ev.e === 'kill') xp = ev.xp; return xp; };
  const x0 = xpOf(null), x1 = xpOf('elite');
  ok(x1 === Math.round(x0 / 1 * 1.4) || Math.abs(x1 - x0 * 1.4) <= 1, `Elite: etwas mehr Erfahrung (${x0} → ${x1})`);
  quiet();

  // Gemischt: now and then one is a variant, the elite rarest
  setVariant('nippel', 'gemischt');
  const count: Record<string, number> = { standard: 0, hypnose: 0, blutung: 0, elite: 0 };
  for (let seed = 1; seed <= 400; seed++) for (const e of new Sim(seed, ALL).enemies) if (e.sp === 'nippel') count[e.variant ?? 'standard']++;
  const total = Object.values(count).reduce((a, c) => a + c, 0), share = (total - count.standard) / total;
  ok(share > 0.2 && share < 0.36 && count.elite > 0 && count.elite < count.hypnose && count.elite < count.blutung, `Gemischt: ${(share * 100).toFixed(0)} % der ${total} Nippelzwicker sind eine Variante (Hypnose ${count.hypnose}, Blutung ${count.blutung}, Elite ${count.elite})`);
  quiet();
  // the choice changes the ones in the level, too (life keeps its share)
  const live = new Sim(7, ALL), ln = alive(live, 'nippel')[0]; ln.hp = Math.round(ln.max / 2); const m0 = ln.max;
  setVariant('nippel', 'elite'); live.refitEnemies();
  const mid = { v: ln.variant, max: ln.max, share: ln.hp / ln.max };
  setVariant('nippel', 'standard'); live.refitEnemies();
  ok(mid.v === 'elite' && Math.abs(mid.max - m0 * 1.6) <= 1 && Math.abs(mid.share - 0.5) < 0.02 && ln.variant === null && ln.max === m0, `Variante mitten im Lauf: lebende Nippelzwicker folgen (Leben ${m0} → ${mid.max} → ${ln.max}, halb bleibt halb)`);
  // a little one from "Teilen" keeps its parent's variant
  quiet(); setVariant('nippel', 'blutung'); setSlot('nippel', 'spezial', 'teilen');
  const ts = new Sim(7, ALL); ts.swarmed = true; const parent = alive(ts, 'nippel')[0]; hurtE(ts, parent, 1e6);
  const kids = ts.enemies.filter((e) => e.mini && e.alive);
  ok(kids.length === 2 && kids.every((e) => e.variant === 'blutung' && e.sp === 'nippel'), 'Teilen: die Kleinen eines Blutungs-Nippelzwickers bluten auch');
  quiet();
}
for (const v of ['hypnose', 'blutung', 'elite', 'gemischt'] as const) extreme(`Nippelzwicker ${v}`, (sp) => { setVariant(sp, v); setFarbe(sp, 'thermal'); });
extreme('nur Blutzwicker bei allen Arten, Nippelzwicker Elite', (sp) => { setSlot(sp, 'hand', 'blutzwicker'); setVariant(sp, 'elite'); });
quiet();

// ---- Gespräch 5: the changes named after Lowkey's list (Kreesh, Gwobbler, Zwuuk, Mnum, Gweup, Tzrak, Ghade, Dromp, Wizik, Eep, Brutluk)
{
  const hitAmount = (w: Bag, d: number) => { let a = -1; hurtE(w.sim, w.e, d, 'tackle', w.e.x - 1, w.e.z, 0); for (const ev of w.sim.events.splice(0)) if (ev.e === 'hit') a = ev.amount; return a; };
  const count = (w: Bag, secs: number, mod: ModId) => { let n = 0; steps(w, secs, (ev) => { if (ev.e === 'mod' && ev.mod === mod) n++; }); return n; };
  // Kreischmaul: close by it shrieks (after 1,5 s awake), you are slow; only every 7 s; far away nothing
  {
    const w = bag('zwick', 1.5, { kopf: 'kreisch' }, { speed: 0.3 }); w.e.cd = 1e9; let slow = 0, n = 0;
    steps(w, 6, (ev) => { if (ev.e === 'mod' && ev.mod === 'kreisch') { n++; slow = w.b.slow; } });
    const far = bag('zwick', 9, { kopf: 'kreisch' }, { speed: 0.3 }); const nf = count(far, 4, 'kreisch');
    ok(n === 1 && slow > 1.4 && nf === 0, `Kreischmaul: kreischt in 6 s einmal (${n}×), du bist ${slow.toFixed(1)} s langsam; aus der Ferne nichts (${nf}×)`);
  }
  // Schwabbelleib: three cushions halve a blow, then full; a cushion grows back after 4 s; pushes sink in
  {
    const w = bag('zwick', 12, { koerper: 'schwabbel' });
    const a = [hitAmount(w, 40), hitAmount(w, 40), hitAmount(w, 40), hitAmount(w, 40)];
    steps(w, 4.1); const back = hitAmount(w, 40);
    const knock = (mods: Partial<Record<SlotId, ModId>>) => { const q = bag('zwick', 12, mods); hurtE(q.sim, q.e, 5, 'tackle', q.e.x - 1, q.e.z, 6); return Math.hypot(q.e.kx, q.e.kz); };
    const k0 = knock({}), k1 = knock({ koerper: 'schwabbel' });
    ok(a.join() === '20,20,20,40' && back === 20 && k1 < k0 * 0.35 && k1 > 0, `Schwabbelleib: Treffer von 40 → ${a.join(', ')}, nach 4 s wieder ${back}; Rückstoß ${k0.toFixed(1)} → ${k1.toFixed(1)}`);
  }
  // Elektrohaut: a close blow shocks the blob (and slows it), not again right away, not from afar, not for a shot
  {
    const zap = (dist: number, src: string, twice = false) => {
      const w = bag('zwick', dist, { koerper: 'elektro' }); w.b.hp = 500; w.b.slow = 0;
      hurtE(w.sim, w.e, 40, src, w.b.x, w.b.z, 1); const first = 500 - w.b.hp, slow = w.b.slow;
      if (twice) hurtE(w.sim, w.e, 40, src, w.b.x, w.b.z, 1);
      return { first, all: 500 - w.b.hp, slow };
    };
    const z1 = zap(1.2, 'tackle', true), z0 = (() => { const w = bag('zwick', 1.2); w.b.hp = 500; hurtE(w.sim, w.e, 40, 'tackle', w.b.x, w.b.z, 1); return 500 - w.b.hp; })();
    ok(z1.first >= 2 && z1.slow >= 0.7 && z1.all === z1.first && z0 === 0, `Elektrohaut: Nahkampf-Treffer gibt ${z1.first} Schlag zurück und macht ${z1.slow.toFixed(1)} s langsam, der zweite gleich danach nicht (ohne: ${z0})`);
    ok(zap(7, 'tackle').first === 0 && zap(1.2, 'sporen').first === 0, 'Elektrohaut: aus der Ferne und mit Sporen kein Schlag');
  }
  // Fressmaul: it gets back half of what it takes from you
  {
    const f = firstBlow('zwick', 1.1, { hand: 'fress' }, { dmg: 40 }, (w) => { w.e.hp = w.e.max / 2; }), c = firstBlow('zwick', 1.1, {}, { dmg: 40 }, (w) => { w.e.hp = w.e.max / 2; });
    const got = f.w.e.hp - f.w.e.max / 2;
    ok(f.amount > 0 && got === Math.max(1, Math.round(f.amount * 0.5)) && c.w.e.hp === c.w.e.max / 2, `Fressmaul: Biss ${f.amount} → er heilt sich um ${got} (ohne: ${c.w.e.hp - c.w.e.max / 2})`);
  }
  // Würgeschleim: from a distance a sticky glob (half its blow), you are slow; close by none
  {
    const w = bag('zwick', 5, { hand: 'wuerg' }, { speed: 0.3 }); w.e.cd = 1e9; let globs = 0, hurt = 0, slow = 0;
    steps(w, 4, (ev) => { if (ev.e === 'shot' && w.sim.shots.find((q) => q.id === ev.shot)?.via === 'wuerg') globs++; if (ev.e === 'hurt' && ev.by === w.e.id) { hurt = ev.amount; slow = w.b.slow; } });
    const near = bag('zwick', 1.0, { hand: 'wuerg' }, { speed: 0.3 }); near.e.cd = 1e9; let ng = 0;
    steps(near, 4, (ev) => { if (ev.e === 'shot') ng++; });
    ok(globs === 1 && hurt > 0 && slow > 2 && ng === 0, `Würgeschleim: ein Schleimklumpen in 4 s (${globs}), trifft mit ${hurt} und klebt (${slow.toFixed(1)} s langsam); aus der Nähe keiner (${ng})`);
  }
  // Stachelkamm: three spikes in a fan, every 5 s
  {
    const w = bag('zwick', 5, { ruecken: 'kamm' }, { speed: 0.3 }); w.e.cd = 1e9; let spikes = 0, hits = 0;
    steps(w, 6, (ev) => { if (ev.e === 'shot' && w.sim.shots.find((q) => q.id === ev.shot)?.via === 'kamm') spikes++; if (ev.e === 'hurt' && ev.by === w.e.id) hits++; });
    ok(spikes === 3 && hits >= 2, `Stachelkamm: ${spikes} Stacheln im Fächer in 6 s, ${hits} treffen`);
  }
  // Schattenschleier: veiled for a while, then about every second blow misses; afterwards none
  {
    const w = bag('zwick', 12, { ruecken: 'schleier' }); steps(w, 1.6);
    const veiled = (w.e.veil ?? 0) > 0; let miss = 0, hit = 0;
    for (let i = 0; i < 400; i++) hurtE(w.sim, w.e, 1, 'tackle', w.e.x - 1, w.e.z, 0);
    for (const ev of w.sim.events.splice(0)) { if (ev.e === 'miss') miss++; if (ev.e === 'hit') hit++; }
    steps(w, 2.4); let after = 0;
    for (let i = 0; i < 100; i++) hurtE(w.sim, w.e, 1, 'tackle', w.e.x - 1, w.e.z, 0);
    for (const ev of w.sim.events.splice(0)) if (ev.e === 'miss') after++;
    ok(veiled && miss > 160 && miss < 240 && miss + hit === 400 && after === 0, `Schattenschleier: im Schatten gehen ${miss} von 400 Treffern daneben, danach ${after}`);
    // the picture: see-through and dark while veiled, whole again afterwards
    const q = bag('zwick', 12, { ruecken: 'schleier' }), bt = new Beetle(q.e); q.e.veil = 2;
    for (let i = 0; i < 30; i++) bt.update(1 / 60, q.e, i / 60);
    const dim = bt.mat.transparent && (bt.mat.uniforms.uAlpha.value as number) < 0.6;
    q.e.veil = 0; for (let i = 30; i < 90; i++) bt.update(1 / 60, q.e, i / 60);
    ok(dim && !bt.mat.transparent && bt.mat.uniforms.uAlpha.value === 1, 'Schattenschleier: im Bild halb durchsichtig und dunkel, danach wieder fest');
  }
  // Trampelfüße: close by a stomp hurts and pushes the blob, every 4,5 s; from afar none
  {
    const w = bag('zwick', 1.0, { fuesse: 'trampel' }, { speed: 0.3 }); w.e.cd = 1e9; let n = 0, lost = 0, push = 0, last = '';
    steps(w, 5, (ev) => { if (ev.e === 'mod' && ev.mod === 'trampel') { n++; last = 'trampel'; } else if (ev.e === 'hurt' && last === 'trampel') { lost = ev.amount; push = Math.hypot(w.b.kx, w.b.kz); last = ''; } });
    const far = bag('zwick', 6, { fuesse: 'trampel' }, { speed: 0.3 });
    ok(n === 1 && lost > 0 && push > 3 && count(far, 4, 'trampel') === 0, `Trampelfüße: ein Stampfer in 5 s, ${lost} Schaden, Schub ${push.toFixed(1)}; aus der Ferne keiner`);
  }
  // Zickzack-Beine: 10 % faster, one blow every 3,5 s goes into thin air (a hop to the side)
  {
    const a = walked({}).d, z = walked({ fuesse: 'zickzack' }).d;
    const w = bag('zwick', 12, { fuesse: 'zickzack' });
    const r1 = hitAmount(w, 10); steps(w, 1.6); const r2 = hitAmount(w, 10), side = Math.hypot(w.e.kx, w.e.kz), r3 = hitAmount(w, 10);
    steps(w, 3.6); const r4 = hitAmount(w, 10);
    ok(z > a * 1.05 && z < a * 1.15, `Zickzack-Beine: 10 % schneller (${z.toFixed(2)} gegen ${a.toFixed(2)} in 1 s)`);
    ok(r1 === 10 && r2 === -1 && side > 4 && r3 === 10 && r4 === -1, `Zickzack-Beine: weicht aus (Treffer ${[r1, r2, r3, r4].map((x) => (x < 0 ? 'daneben' : x)).join(', ')}), hüpft dabei zur Seite (${side.toFixed(1)})`);
  }
  // Schreckhaft: once low it runs away, heals on the way, does not strike meanwhile, only once
  {
    const w = bag('zwick', 1.5, { spezial: 'schreck' }); w.e.hp = w.e.max * 0.3;
    const d0 = Math.hypot(w.e.x - w.b.x, w.e.z - w.b.z); let signs = 0, strikes = 0;
    steps(w, 2.5, (ev) => { if (ev.e === 'mod' && ev.mod === 'schreck') signs++; if (ev.e === 'strike') strikes++; });
    const d1 = Math.hypot(w.e.x - w.b.x, w.e.z - w.b.z), share = w.e.hp / w.e.max;
    w.e.hp = w.e.max * 0.2; steps(w, 1, (ev) => { if (ev.e === 'mod' && ev.mod === 'schreck') signs++; });
    const plain = bag('zwick', 1.5); plain.e.hp = plain.e.max * 0.3; let ps = 0; steps(plain, 2.5, (ev) => { if (ev.e === 'strike') ps++; });
    ok(signs === 1 && d1 > d0 + 2 && strikes === 0 && share > 0.55 && share < 0.65 && ps > 0, `Schreckhaft: rennt weg (${d0.toFixed(1)} → ${d1.toFixed(1)} Abstand), heilt auf ${(share * 100).toFixed(0)} %, schlägt dabei nicht, nur einmal`);
  }
  // Unbeugsam: the deadly blow leaves 1 life, a moment untouchable, then it can fall
  {
    const w = bag('zwick', 12, { spezial: 'unbeugsam' }); w.e.hp = w.e.max = 40;
    hurtE(w.sim, w.e, 99); const stood = w.e.alive && w.e.hp === 1; hurtE(w.sim, w.e, 99); const guarded = w.e.alive;
    steps(w, 0.6); hurtE(w.sim, w.e, 99);
    const c = bag('zwick', 12); c.e.hp = c.e.max = 40; hurtE(c.sim, c.e, 99);
    ok(stood && guarded && !w.e.alive && !c.e.alive, 'Unbeugsam: überlebt den tödlichen Treffer mit 1 Leben, ist kurz unverwundbar, fällt beim nächsten (ohne: sofort)');
  }
  quiet();
}

// every change is probed above: nothing left out
{
  const probed = 'hoerner augen helm leucht dickhaut glas riese scheren gift saugnapf platten stacheln fluegelchen sprung saugfuesse flink wut teilen explosion ruft hypnoaugen nippelbauch zwickhand minifuesse hypnoblick blutzwicker kreisch schwabbel elektro fress wuerg kamm schleier trampel zickzack schreck unbeugsam'.split(' ');
  ok(probed.length === MODS.length && MODS.every((m) => probed.includes(m.id)), `alle ${MODS.length} Veränderungen haben eine Sim-Probe`);
  quiet();
}

// ---- without slots nothing differs from before; with a slot set and cleared again neither
{
  const fingerprint = () => {
    const sim = new Sim(11, ALL); let t = 0;
    while (!sim.over && t < 600) { sim.step(1 / 60); t += 1 / 60; sim.events.length = 0; if (sim.pending > 0 && !sim.encore) { const o = sim.offers()[0]; sim.choose(o); sim.startEncore(o.kind === 'wert' ? 'tackle' : o.part); } if (sim.main.hp / sim.main.max < 0.5) sim.heal(); }
    return JSON.stringify([sim.over, sim.time.toFixed(3), sim.xp, sim.dna, sim.kills, sim.level, sim.damage]);
  };
  quiet(); const before = fingerprint();
  setSlot('zwick', 'spezial', 'teilen'); setSlot('panzer', 'kopf', 'helm'); setSlot('zwick', 'spezial', null); setSlot('panzer', 'kopf', null);
  ok(fingerprint() === before && !SPECIES.zwick.mods && !SPECIES.panzer.mods, 'Slots gesetzt und wieder geleert: Level läuft Schritt für Schritt wie vorher');
  setSlot('panzer', 'kopf', 'helm');
  ok(fingerprint() !== before, 'Gegenprobe: mit belegtem Slot läuft der Kampf anders');
  quiet();
}

// ---- extremes with slots: the whole level, every change on every species, and every slot filled
for (const m of MODS) extreme(`nur ${m.name} bei allen Arten`, (sp) => { setSlot(sp, m.slot, m.id); }, 11);
for (const [i, seed] of [[0, 11], [1, 7], [2, 3], [3, 42]] as const) {
  extreme(`alle sechs Plätze voll, Reihe ${i + 1}`, (sp) => { const ix = SPECIES_ALL.indexOf(sp); SLOT_IDS.forEach((slot, k) => { const list = MODS_BY_SLOT[slot]; setSlot(sp, slot, list[(i + k + (ix < 0 ? 0 : ix)) % list.length].id); }); }, seed);
}
extreme('alle Plätze voll, lauter Riesen mit Wut und Gift', (sp) => { setSlot(sp, 'kopf', 'hoerner'); setSlot(sp, 'koerper', 'riese'); setSlot(sp, 'hand', 'gift'); setSlot(sp, 'ruecken', 'platten'); setSlot(sp, 'fuesse', 'sprung'); setSlot(sp, 'spezial', 'wut'); setField(sp, 'r', 1.2); setField(sp, 'dmg', 99); setField(sp, 'hp', 999); });
extreme('alle Plätze voll, winzig und flink', (sp) => { setSlot(sp, 'kopf', 'augen'); setSlot(sp, 'koerper', 'leucht'); setSlot(sp, 'hand', 'saugnapf'); setSlot(sp, 'ruecken', 'fluegelchen'); setSlot(sp, 'fuesse', 'flink'); setSlot(sp, 'spezial', 'teilen'); setField(sp, 'r', 0.3); setField(sp, 'hp', 1); setField(sp, 'speed', 6); setField(sp, 'cd', 0.3); });
extreme('alle Plätze voll, Explosion, Fernkampf', (sp) => { setSlot(sp, 'kopf', 'helm'); setSlot(sp, 'koerper', 'dickhaut'); setSlot(sp, 'hand', 'scheren'); setSlot(sp, 'ruecken', 'stacheln'); setSlot(sp, 'fuesse', 'saugfuesse'); setSlot(sp, 'spezial', 'explosion'); setBehaviour(sp, 'fern'); });
extreme('alle Plätze voll, Hilfe, Heiler', (sp) => { setSlot(sp, 'kopf', 'augen'); setSlot(sp, 'koerper', 'riese'); setSlot(sp, 'hand', 'gift'); setSlot(sp, 'ruecken', 'platten'); setSlot(sp, 'fuesse', 'sprung'); setSlot(sp, 'spezial', 'ruft'); setBehaviour(sp, 'heiler'); });
quiet();

// ---- step 4: the 3D parts are on the beetles (no browser: geometry, groups and matrices; the picture itself is for the owner's eyes)
{
  const seeded = <T,>(f: () => T): T => { const old = Math.random; let seed = 12345; Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; try { return f(); } finally { Math.random = old; } };
  /** what the renderer would draw: visible meshes (an outline is a mesh of its own) and their triangles */
  const draw = (root: THREE.Object3D) => {
    let calls = 0, tris = 0;
    root.traverseVisible((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; calls++; const g = m.geometry; tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3; });
    return { calls, tris: Math.round(tris) };
  };
  const bytes = (a: ArrayLike<number> & { buffer: ArrayBufferLike; byteOffset: number; byteLength: number }) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
  /** a fingerprint of everything that is seen: geometry, places, layers, kind of material */
  const print = (root: THREE.Object3D) => {
    const h = createHash('sha1');
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      for (const n of ['position', 'normal', 'color', 'aProp']) { const a = m.geometry.getAttribute(n); if (a) h.update(bytes(a.array as Float32Array)); }
      const ix = m.geometry.getIndex(); if (ix) h.update(bytes(ix.array as Uint32Array));
      h.update(bytes(new Float64Array(m.matrixWorld.elements)));
      h.update(String(m.visible) + String(m.layers.mask) + (m.material as THREE.ShaderMaterial).type + String((m.material as THREE.ShaderMaterial).transparent));
    });
    return h.digest('hex').slice(0, 12);
  };
  const FRAMES = 40;
  const walk = (b: Beetle, e: Enemy, from: number, to: number) => { for (let i = from; i < to; i++) b.update(1 / 30, e, i / 30); };
  /** the first enemy of a kind, a beetle for it, moved for a while */
  const wear = (sp: Species, frames = FRAMES) => { const e = firstOf(sp); const b = new Beetle(e); walk(b, e, 0, frames); return { e, b }; };
  const finite = (root: THREE.Object3D) => { root.updateMatrixWorld(true); let good = true; root.traverse((o) => { if (o.matrixWorld.elements.some((x) => !Number.isFinite(x))) good = false; }); return good; };
  const box = (root: THREE.Object3D) => new THREE.Box3().setFromObject(root);

  // the factory look: what every beetle without a change looked like before step 4 (made with the code of that time)
  // (the Nippelzwicker came later: its print is the look of its own body with its factory slots, nippel.ts – since step 2 of
  // gespraech-4 with the bigger almond eyes; the five beetles keep theirs)
  // Gespräch 11, Schritt 8: alle Arten bewusst im gemalten Look neu gezeichnet (src/creatures/gemalt.ts) – das ist der neue Werks-Fingerabdruck
  const FACTORY: Record<Species, string> = { zwick: '34e0bb0c59f1', falter: '2470e6b07627', panzer: '5ed6211ba197', spucker: 'a2532acd72fa', heiler: 'd9fcb8689a8d', nippel: 'a48d85c5d5f2' };
  const CALLS: Record<Species, number> = { zwick: 22, falter: 6, panzer: 6, spucker: 6, heiler: 2, nippel: 18 };
  /** the Nippelzwicker's own traits are its factory look: wearing one of them in its own place changes nothing */
  const OWN = BASE_SPECIES.nippel.mods ?? [];
  const factoryOf = (sp: Species, id: string) => sp === 'nippel' && OWN.includes(id);
  /** how far a box sticks out of the plain body's box, in parts of that box's size: to the sides, up, down (0 = inside); down counts
   * from the body or the ground under it, whichever is lower (the feet of a flier or a floater hang under its body) */
  const outBy = (inner: THREE.Box3, outer: THREE.Box3, at: THREE.Vector3) => {
    const s = outer.getSize(new THREE.Vector3()), floor = Math.min(outer.min.y, groundHeight(at.x, at.z));
    return { side: Math.max((outer.min.x - inner.min.x) / s.x, (inner.max.x - outer.max.x) / s.x, (outer.min.z - inner.min.z) / s.z, (inner.max.z - outer.max.z) / s.z, 0), up: Math.max(0, (inner.max.y - outer.max.y) / s.y), down: Math.max(0, (floor - inner.min.y) / s.y) };
  };
  /** a sensible box round the body: to the sides at most 60 % of its size further, up 90 % (horns, the bomb's fuse, stalk eyes), down
   * nearly nothing (feet stand on the ground) */
  const ROOM = { side: 0.6, up: 0.9, down: 0.08 };
  const fits = (o: ReturnType<typeof outBy>) => o.side <= ROOM.side && o.up <= ROOM.up && o.down <= ROOM.down;
  const worse = (o: ReturnType<typeof outBy>) => Math.max(o.side / ROOM.side, o.up / ROOM.up, o.down / ROOM.down);
  /** Riesenwuchs makes the whole body 30 % bigger: its plain box grows about the beetle's foot point */
  const grown = (b: THREE.Box3, at: THREE.Vector3, k: number) => b.clone().translate(at.clone().negate()).applyMatrix4(new THREE.Matrix4().makeScale(k, k, k)).translate(at);
  quiet();
  const plain = {} as Record<Species, { calls: number; tris: number; print: string; box: THREE.Box3 }>;
  for (const sp of SPECIES_ALL) { const { b } = seeded(() => wear(sp)); plain[sp] = { ...draw(b.group), print: print(b.group), box: box(b.group) }; }
  /** the smallest size (Größe 0,3): the plain look at that size */
  const small = {} as Record<Species, THREE.Box3>;
  for (const sp of SPECIES_ALL) { quiet(); setField(sp, 'r', FIELDS.r.min); const { b } = seeded(() => wear(sp)); small[sp] = box(b.group); }
  quiet();
  ok(SPECIES_ALL.every((sp) => plain[sp].print === FACTORY[sp]), `ohne Veränderung sieht jeder Käfer genau aus wie vor Schritt 4 (Fingerabdruck von Form, Farbe, Ort)${SPECIES_ALL.some((sp) => plain[sp].print !== FACTORY[sp]) ? ': ' + SPECIES_ALL.map((sp) => `${sp} ${plain[sp].print}`).join(', ') : ''}`);
  ok(SPECIES_ALL.every((sp) => plain[sp].calls === CALLS[sp]), `ohne Veränderung gleich viele Zeichenaufrufe wie vorher (${SPECIES_ALL.map((sp) => `${sp} ${plain[sp].calls}`).join(', ')})`);

  // every change on every species: built, moved in every pose, different from plain, near its beetle, removable
  let built = 0, same: string[] = [], far: string[] = [], broken: string[] = [], tiny: string[] = [];
  let mostOut = { by: 0, what: '' }, mostCalls = { by: 0, what: '' }, mostTris = { by: 0, what: '' };
  const worst = {} as Record<Species, { calls: number; tris: number }>;
  for (const sp of SPECIES_ALL) for (const m of MODS) {
    quiet(); setSlot(sp, m.slot, m.id);
    const e = firstOf(sp), b = seeded(() => new Beetle(e));
    walk(b, e, 0, FRAMES);
    const mine = `${sp}/${m.id}`;
    if (!finite(b.group)) broken.push(mine);
    const d = draw(b.group), here = box(b.group), p = plain[sp];
    if ((print(b.group) === p.print) !== factoryOf(sp, m.id)) same.push(mine);
    // near the body: in a sensible box round the plain look (Riesenwuchs makes the whole body 30 % bigger)
    const grow = m.id === 'riese' ? 1.3 : 1, o = outBy(here, grown(p.box, b.group.position, grow), b.group.position);
    if (!fits(o)) far.push(`${mine} (Seite ${(o.side * 100).toFixed(0)} %, oben ${(o.up * 100).toFixed(0)} %, unten ${(o.down * 100).toFixed(0)} %)`);
    if (worse(o) > mostOut.by) mostOut = { by: worse(o), what: mine };
    if (d.calls - p.calls > mostCalls.by) mostCalls = { by: d.calls - p.calls, what: mine };
    if (d.tris - p.tris > mostTris.by) mostTris = { by: d.tris - p.tris, what: mine };
    // a few more draw calls at most (the moving parts and the glowing spirals), triangles within reason
    if (d.calls > p.calls + 6 || d.tris > p.tris + 9000) broken.push(`${mine} (zu teuer: ${d.calls} Aufrufe, ${d.tris} Dreiecke)`);
    // the smallest size: the part shrinks with the body and stays on it
    {
      quiet(); setSlot(sp, m.slot, m.id); setField(sp, 'r', FIELDS.r.min);
      const es = firstOf(sp), bs = seeded(() => new Beetle(es));
      walk(bs, es, 0, FRAMES);
      const fine = fits(outBy(box(bs.group), grown(small[sp], bs.group.position, grow), bs.group.position));
      es.state = 'recover'; es.t = 0.05; walk(bs, es, FRAMES, FRAMES + 6);
      if (!finite(bs.group) || !fine) tiny.push(mine);
    }
    // all poses: walking, winding up, striking, hurt, flying, raging, calling – nothing may turn into nonsense
    e.speedNow = 1; walk(b, e, FRAMES, FRAMES + 20);
    e.state = 'windup'; e.t = 0.3; walk(b, e, 60, 70);
    e.state = 'recover'; e.t = 0.1; walk(b, e, 70, 80);
    e.state = 'idle'; e.speedNow = 0; b.hurt(1, 0, true); b.call(); e.rage = true; walk(b, e, 80, 100);
    if (!finite(b.group)) broken.push(`${mine} (Posen)`);
    built++;
  }
  quiet();
  ok(built === SPECIES_ALL.length * MODS.length && !broken.length, `alle ${built} Teile an allen Arten (${SPECIES_ALL.length} Arten × ${MODS.length}) gebaut und in allen Posen bewegt, keine ungültigen Zahlen, höchstens 6 Zeichenaufrufe und 9000 Dreiecke mehr (am meisten: +${mostCalls.by} ${mostCalls.what}, +${mostTris.by} ${mostTris.what})${broken.length ? ': ' + broken.join(', ') : ''}`);
  ok(!same.length, `jede Veränderung ist an jeder Art zu sehen (anderes Bild als ohne; die Merkmale des Nippelzwickers an ihm selbst sind sein Werksbild)${same.length ? ': ' + same.join(', ') : ''}`);
  ok(!tiny.length, `in der kleinsten Größe (${FIELDS.r.min}) sitzt jedes Teil an jeder Art in der Box um den kleinen Körper${tiny.length ? ': ' + tiny.join(', ') : ''}`);

  // the Nippelzwicker's own body: taking a trait off shows a plain shape instead (eyes, belly, arms, feet); the stare has no shape
  {
    const nb: string[] = [];
    for (const [slot, text] of [['kopf', 'normale große Augen'], ['koerper', 'schlichter Bauch'], ['hand', 'kürzere Arme mit runder Hand'], ['fuesse', 'kurze Beine']] as [SlotId, string][]) {
      quiet(); setSlot('nippel', slot, null);
      const { b } = seeded(() => wear('nippel'));
      const d = draw(b.group);
      if (print(b.group) === plain.nippel.print || !finite(b.group) || d.calls > plain.nippel.calls || !box(b.group).intersectsBox(plain.nippel.box)) nb.push(text);
    }
    quiet(); SLOT_IDS.forEach((sl) => setSlot('nippel', sl, null));
    const bare = seeded(() => wear('nippel')).b, db = draw(bare.group);
    ok(!nb.length && db.calls === 12 && finite(bare.group), `Nippelzwicker: ein abgewähltes Merkmal verschwindet am Körper (normale Augen, schlichter Bauch, kurze Arme mit runder Hand, kurze Beine); ohne alle ${db.calls} statt ${plain.nippel.calls} Zeichenaufrufe${nb.length ? ' – nicht bei: ' + nb.join(', ') : ''}`);
    // its own shapes are shared, and changing it while it lives swaps them without building anything twice
    quiet();
    const n1 = alive(new Sim(7, ALL), 'nippel')[0], x1 = new Beetle(n1), x2 = new Beetle(n1);
    walk(x1, n1, 0, 3); walk(x2, n1, 0, 3);
    const geoOf = (b: Beetle) => { const g: THREE.BufferGeometry[] = []; b.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) g.push(m.geometry); }); return g; };
    ok(geoOf(x1).every((g, i) => g === geoOf(x2)[i]), `zwei Nippelzwicker teilen sich dieselben ${new Set(geoOf(x1)).size} Formen`);
    setSlot('nippel', 'hand', null); walk(x1, n1, 3, 10); setSlot('nippel', 'hand', 'zwickhand'); walk(x1, n1, 10, 20);
    ok(geoOf(x1).every((g, i) => g === geoOf(x2)[i]) && finite(x1.group), 'Nippelzwicker: Zwicker-Hand mitten im Leben ab- und wieder angelegt, dieselben Formen wie vorher');
    // step 2: every old part sits on the piece of its body it belongs to – head parts in its turning head, body and back parts on its
    // torso (or, the small wings, on its back), hands on its arms, feet on its legs – and nowhere else
    {
      const WHERE: Record<string, string> = {
        hoerner: 'Kopf', augen: 'Kopf', helm: 'Kopf', wut: 'Kopf', ruft: 'Kopf',
        leucht: 'Rumpf', dickhaut: 'Rumpf', glas: 'Rumpf', riese: 'Rumpf', platten: 'Rumpf', stacheln: 'Rumpf', fluegelchen: 'Rumpf', teilen: 'Rumpf', explosion: 'Rumpf',
        scheren: 'Arme', gift: 'Arme', saugnapf: 'Arme', sprung: 'Füße', saugfuesse: 'Füße', flink: 'Füße',
        // Gespräch 5
        kreisch: 'Kopf', schreck: 'Kopf', unbeugsam: 'Kopf', schwabbel: 'Rumpf', elektro: 'Rumpf', kamm: 'Rumpf', schleier: 'Rumpf',
        fress: 'Arme', wuerg: 'Arme', trampel: 'Füße', zickzack: 'Füße',
      };
      /** a print of the shapes and places only (the glass body changes every material, that is not where it sits) */
      const shape = (root: THREE.Object3D) => {
        const h = createHash('sha1');
        root.updateMatrixWorld(true);
        root.traverseVisible((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; h.update(bytes(m.geometry.getAttribute('position').array as Float32Array)); h.update(bytes(new Float64Array(m.matrixWorld.elements))); });
        return h.digest('hex').slice(0, 10);
      };
      /** the pieces of the Nippelzwicker (the children of its pose, in the order nippel.ts adds them; more children are moving parts) */
      const pieces = (b: Beetle) => {
        const nip = (b as unknown as { nip: NipRig }).nip, pose = nip.torso.parent!, kids = pose.children;
        const torso = [kids[0], ...kids.slice(6).filter((k) => !k.children.some((c) => (c as THREE.Mesh).isMesh && (c as THREE.Mesh).material instanceof THREE.ShaderMaterial && 'uFlashK' in (c as THREE.Mesh as unknown as { material: THREE.ShaderMaterial }).material.uniforms))];
        return { Kopf: shape(nip.head), Rumpf: torso.map(shape).join() + kids.length, Arme: shape(kids[2]) + shape(kids[3]), 'Füße': shape(kids[4]) + shape(kids[5]) } as Record<string, string>;
      };
      const wrong: string[] = [], moved: string[] = [];
      for (const m of MODS) {
        if (!WHERE[m.id]) continue;
        // against the Nippelzwicker with that place empty, so only the part itself differs
        quiet(); setSlot('nippel', m.slot, null);
        const base = pieces(seeded(() => wear('nippel')).b);
        quiet(); setSlot('nippel', m.slot, m.id);
        const { b, e } = seeded(() => wear('nippel'));
        const now = pieces(b), changed = Object.keys(now).filter((k) => now[k] !== base[k]);
        if (changed.join() !== WHERE[m.id]) wrong.push(`${m.name} → ${changed.join('+') || 'nirgends'}`);
        // the head's parts turn with the head: turn it and they go along
        if (WHERE[m.id] === 'Kopf') {
          const nip = (b as unknown as { nip: NipRig }).nip, before = shape(nip.head);
          nip.head.rotation.y += 0.5; if (shape(nip.head) === before) moved.push(m.name);
          walk(b, e, FRAMES, FRAMES + 2);
        }
      }
      quiet();
      ok(!wrong.length && !moved.length, `Nippelzwicker: jedes der ${Object.keys(WHERE).length} alten Teile sitzt am richtigen Stück seines Körpers (Kopf, Rumpf/Rücken, Arme, Füße) und nur dort, Kopfteile drehen mit dem Kopf${wrong.length ? ' – falsch: ' + wrong.join(', ') : ''}${moved.length ? ' – drehen nicht mit: ' + moved.join(', ') : ''}`);
      // a hand change takes the place of its own hand: the arm is the short one, the big pincers snap with their upper jaw
      quiet(); setSlot('nippel', 'hand', 'scheren');
      const sc = seeded(() => wear('nippel')).b, scKids = (sc as unknown as { nip: NipRig }).nip.torso.parent!.children;
      const finger = scKids[3].children.find((c) => !(c as THREE.Mesh).isMesh)!;
      quiet(); setSlot('nippel', 'hand', 'gift');
      const gi = seeded(() => wear('nippel')).b, giKids = (gi as unknown as { nip: NipRig }).nip.torso.parent!.children;
      ok(finger.visible && Math.abs(finger.position.x) < 0.7 && !giKids[3].children.find((c) => !(c as THREE.Mesh).isMesh)!.visible, 'Nippelzwicker: eine Werkstatt-Hand ersetzt seine Zwicker-Hand (kurzer Arm, die großen Scheren schnappen mit dem oberen Kiefer, der Giftstachel hat keinen Finger)');
      // stalk eyes take the place of its eyes; the third eye of Hypnoblick only shows without its Hypnoaugen
      quiet(); setSlot('nippel', 'kopf', 'augen');
      const st = seeded(() => wear('nippel')).b, stNip = (st as unknown as { nip: NipRig }).nip;
      /** visible spirals in its head: its own (in its eye material) and others (the third eye) */
      const spirals = (n: NipRig, own: boolean) => { let k = 0; n.head.traverseVisible((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry === spiralGeo() && (m.material === n.eyeMat) === own) k++; }); return k; };
      const glowing = (n: NipRig) => spirals(n, false);
      quiet();
      const fa = seeded(() => wear('nippel')).b, faNip = (fa as unknown as { nip: NipRig }).nip;
      ok(glowing(stNip) === 1 && spirals(stNip, true) === 0 && glowing(faNip) === 0 && spirals(faNip, true) === 2, 'Nippelzwicker: Stielaugen statt seiner Augen, das Stirnauge des Hypnoblicks nur ohne Hypnoaugen');
      // a little one born from Teilen is still a Nippelzwicker: its traits (they are its body) and the seam
      quiet(); setSlot('nippel', 'spezial', 'teilen');
      const w = bag('nippel', 12, { spezial: 'teilen' }); w.e.hp = 1; hurtE(w.sim, w.e, 99); steps(w, 0.3);
      const kid = w.sim.enemies.find((q) => q.mini && q.alive && q.sp === 'nippel');
      const kb = kid ? new Beetle(kid) : null;
      if (kb && kid) walk(kb, kid, 0, 10);
      ok(!!kb && finite(kb.group) && spirals((kb as unknown as { nip: NipRig }).nip, true) === 2 && draw(kb.group).calls >= plain.nippel.calls, 'Nippelzwicker: ein Kleiner aus Teilen hat seine Merkmale (Spiralaugen, Bauch, Zwicker, Füßchen) und die Naht');
      // two Nippelzwicker with the same parts share every shape
      quiet(); setSlot('nippel', 'kopf', 'helm'); setSlot('nippel', 'koerper', 'dickhaut'); setSlot('nippel', 'hand', 'scheren'); setSlot('nippel', 'ruecken', 'stacheln'); setSlot('nippel', 'fuesse', 'sprung'); setSlot('nippel', 'spezial', 'ruft');
      const nn = alive(new Sim(7, ALL), 'nippel')[0], y1 = new Beetle(nn), y2 = new Beetle(nn);
      walk(y1, nn, 0, 3); walk(y2, nn, 0, 3);
      const gs = (b: Beetle) => { const g: THREE.BufferGeometry[] = []; b.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) g.push(m.geometry); }); return g; };
      ok(gs(y1).every((g, i) => g === gs(y2)[i]), `Nippelzwicker mit sechs fremden Teilen: zwei teilen sich dieselben ${new Set(gs(y1)).size} Formen`);
    }
    quiet();
    console.log(`· Nippelzwicker: ${plain.nippel.calls} Zeichenaufrufe, ${plain.nippel.tris} Dreiecke (Zwickkäfer ${plain.zwick.calls} / ${plain.zwick.tris}, Panzerkäfer ${plain.panzer.calls} / ${plain.panzer.tris})`);
    ok(plain.nippel.calls <= plain.zwick.calls && plain.nippel.tris <= Math.max(...SPECIES_ALL.filter((sp) => sp !== 'nippel').map((sp) => plain[sp].tris)) * 1.05, 'Nippelzwicker: Zeichenaufrufe und Dreiecke im Rahmen der Käfer');
  }
  ok(!far.length, `jedes Teil sitzt am Körper: in der Box um die Art (zur Seite höchstens 60 % ihrer Größe weiter, nach oben 90 %, nach unten 8 %; am knappsten: ${mostOut.what} mit ${(mostOut.by * 100).toFixed(0)} % des Erlaubten)${far.length ? ': ' + far.join(', ') : ''}`);

  // taking a change away while the beetle lives: it is the factory beetle again, the glass is solid again
  const mid: string[] = [];
  for (const sp of SPECIES_ALL) {
    quiet();
    const { e, b } = seeded(() => wear(sp, 20));
    for (const slot of SLOT_IDS) setSlot(sp, slot, MODS_BY_SLOT[slot][0].id);
    setSlot(sp, 'koerper', 'glas');
    walk(b, e, 20, 50);
    const glassOn = b.mat.transparent && finite(b.group) && print(b.group) !== plain[sp].print;
    quiet();
    walk(b, e, 50, FRAMES * 2);
    const ref = seeded(() => { const e2 = firstOf(sp); const b2 = new Beetle(e2); walk(b2, e2, 0, FRAMES * 2); return b2; });
    if (!glassOn || b.mat.transparent || print(b.group) !== print(ref.group) || draw(b.group).calls !== plain[sp].calls) mid.push(sp);
  }
  ok(!mid.length, `Veränderungen mitten im Leben setzen und wieder wegnehmen: Käfer wird wieder zum Werksbild, das Glas wieder fest${mid.length ? ' – nicht bei ' + mid.join(', ') : ''}`);

  // all six places filled, in several rows and in the worst case (every part that moves is on)
  const rows: [string, (sp: Species) => void][] = [0, 1, 2, 3].map((i) => [`Reihe ${i + 1}`, (sp: Species) => SLOT_IDS.forEach((slot, k) => { const list = MODS_BY_SLOT[slot]; setSlot(sp, slot, list[(i + k + SPECIES_ALL.indexOf(sp)) % list.length].id); })]);
  rows.push(['alles was sich bewegt', (sp) => { setSlot(sp, 'kopf', 'augen'); setSlot(sp, 'koerper', 'glas'); setSlot(sp, 'hand', 'scheren'); setSlot(sp, 'ruecken', 'fluegelchen'); setSlot(sp, 'fuesse', 'sprung'); setSlot(sp, 'spezial', 'ruft'); }]);
  rows.push(['alles was fest sitzt', (sp) => { setSlot(sp, 'kopf', 'helm'); setSlot(sp, 'koerper', 'dickhaut'); setSlot(sp, 'hand', 'saugnapf'); setSlot(sp, 'ruecken', 'platten'); setSlot(sp, 'fuesse', 'flink'); setSlot(sp, 'spezial', 'explosion'); }]);
  rows.push(['die fünf Merkmale des Nippelzwickers und Platten', (sp) => { setSlot(sp, 'kopf', 'hypnoaugen'); setSlot(sp, 'koerper', 'nippelbauch'); setSlot(sp, 'hand', 'zwickhand'); setSlot(sp, 'ruecken', 'platten'); setSlot(sp, 'fuesse', 'minifuesse'); setSlot(sp, 'spezial', 'hypnoblick'); }]);
  rows.push(['Hörner, Riese, Gift, Stacheln, Saugfüße, Teilen', (sp) => { setSlot(sp, 'kopf', 'hoerner'); setSlot(sp, 'koerper', 'riese'); setSlot(sp, 'hand', 'gift'); setSlot(sp, 'ruecken', 'stacheln'); setSlot(sp, 'fuesse', 'saugfuesse'); setSlot(sp, 'spezial', 'teilen'); }]);
  const bad6: string[] = [];
  const uma = {} as Record<Species, { calls: number; tris: number }>;
  for (const [name, set] of rows) for (const sp of SPECIES_ALL) {
    quiet(); set(sp);
    const e = firstOf(sp), b = new Beetle(e);
    let d = { calls: 0, tris: 0 };
    for (const flies of [false, true]) {
      e.def = { ...e.def, flies } as typeof e.def;
      walk(b, e, 0, 30); e.speedNow = 1; walk(b, e, 30, 60); e.state = 'windup'; e.t = 0.4; walk(b, e, 60, 70); e.state = 'idle'; e.speedNow = 0;
      // what the parts cost is measured on the walking beetle (a flier brings its own big wings, with or without parts)
      if (!flies) d = draw(b.group);
    }
    if (!finite(b.group) || d.calls > plain[sp].calls + 16) bad6.push(`${name}/${sp}`);
    if (name === 'alles was sich bewegt') worst[sp] = d;
    if (name.startsWith('die fünf Merkmale')) uma[sp] = d;
    // a helper that dies in the middle of it all, and the picture that is taken after death
    b.die(1, 0); for (let i = 0; i < 20; i++) b.update(1 / 30, null, i / 30);
    if (!finite(b.group)) bad6.push(`${name}/${sp} (Tod)`);
  }
  quiet();
  ok(!bad6.length, `alle sechs Plätze voll (${rows.length} Reihen × ${SPECIES_ALL.length} Arten), schwebend und laufend, im Angriff, im Sterben: gebaut, bewegt, entfernt${bad6.length ? ': ' + bad6.join(', ') : ''}`);
  console.log('· Zeichenaufrufe ohne → mit allen beweglichen Teilen (Augen, Scheren, Flügelchen, Sprungbeine, Hupe; Zwick verliert dabei seine eigenen Klauen): ' + SPECIES_ALL.map((sp) => `${sp} ${plain[sp].calls} → ${worst[sp].calls} (+${worst[sp].calls - plain[sp].calls})`).join(', '));
  console.log('· Dreiecke ohne → mit: ' + SPECIES_ALL.map((sp) => `${sp} ${plain[sp].tris} → ${worst[sp].tris}`).join(', '));
  console.log('· mit den fünf Merkmalen des Nippelzwickers (und Platten): ' + SPECIES_ALL.map((sp) => `${sp} ${plain[sp].calls} → ${uma[sp].calls} Aufrufe, ${plain[sp].tris} → ${uma[sp].tris} Dreiecke`).join(', '));

  // the spirals of Hypnoaugen and Hypnoblick glow up and turn faster while it stares (the warning), on a beetle too
  {
    quiet(); setSlot('panzer', 'kopf', 'hypnoaugen'); setSlot('panzer', 'spezial', 'hypnoblick');
    const e = alive(new Sim(7, ALL), 'panzer')[0], b = new Beetle(e);
    walk(b, e, 0, 20);
    const glows = () => { const out: number[] = []; b.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.geometry === spiralGeo()) out.push((m.material as THREE.ShaderMaterial).uniforms.uGlow.value); }); return out; };
    const idle = glows();
    e.stare = HYPNO.warn * 0.15; walk(b, e, 20, 32);
    const stare = glows();
    ok(idle.length === 3 && stare.every((g, i) => g > idle[i] + 2), `Hypnoaugen und Hypnoblick am Panzerkäfer: drei Spiralen, sie glühen beim Starren auf (${idle.map((g) => g.toFixed(1)).join('/')} → ${stare.map((g) => g.toFixed(1)).join('/')})`);
    quiet();
  }

  // gespraech-4, step 3: every variant × every colour builds and moves, costs stay low, the colours are what they say, shapes are shared
  {
    const bad: string[] = [];
    let built = 0, most = { calls: 0, tris: 0, what: '' };
    const prints = new Map<string, string>();
    const avg = (b: Beetle) => {
      // the average colour of the Nippelzwicker's head (its paint)
      const nip = (b as unknown as { nip: NipRig }).nip, c = (nip.head.children[0] as THREE.Mesh).geometry.getAttribute('color');
      const s = [0, 0, 0]; for (let i = 0; i < c.count; i++) { s[0] += c.getX(i); s[1] += c.getY(i); s[2] += c.getZ(i); }
      return s.map((x) => x / c.count);
    };
    const tint = new Map<string, number[]>();
    for (const v of VARIANT_IDS) for (const f of ['gebiet', ...FARBE_IDS] as FarbeChoice[]) {
      quiet(); setVariant('nippel', v); setFarbe('nippel', f);
      // built and moved like the factory picture (same frames, same chance), then every pose
      const { e, b } = seeded(() => wear('nippel'));
      prints.set(`${v}/${f}`, print(b.group));
      if (v !== 'gemischt') tint.set(`${v}/${f}`, avg(b));
      e.stare = HYPNO.warn * 0.3; walk(b, e, FRAMES, FRAMES + 10); e.stare = 0;
      e.state = 'windup'; e.t = 0.3; walk(b, e, 60, 70); e.state = 'recover'; e.t = 0.1; walk(b, e, 70, 80); e.state = 'idle'; e.speedNow = 1; walk(b, e, 80, 90);
      const d = draw(b.group), mine = `${v}/${f}`;
      if (!finite(b.group) || d.calls > plain.nippel.calls + 1 || d.tris > plain.nippel.tris + 4000) bad.push(`${mine} (${d.calls} Aufrufe, ${d.tris} Dreiecke)`);
      if (d.tris - plain.nippel.tris >= most.tris) most = { calls: d.calls - plain.nippel.calls, tris: d.tris - plain.nippel.tris, what: mine };
      b.die(1, 0); for (let i = 0; i < 30; i++) b.update(1 / 30, null, i / 30);
      if (!finite(b.group)) bad.push(`${mine} (Tod)`);
      built++;
    }
    quiet();
    ok(!bad.length && built === 30, `jede Variante × jede Farbe (${built}): gebaut, bewegt, gestarrt, gezwickt, gestorben; höchstens 1 Aufruf mehr (die Wellen der Hypnose), am teuersten ${most.what} mit +${most.calls} Aufrufen und +${most.tris} Dreiecken${bad.length ? ': ' + bad.join(', ') : ''}`);
    const P = (k: string) => prints.get(k)!;
    ok(P('standard/gebiet') === plain.nippel.print && P('standard/pilz') === plain.nippel.print && new Set(FARBE_IDS.map((f) => P(`standard/${f}`))).size === 5, 'Standard nach Gebiet = Standard rot = der Nippelzwicker wie vorher; die fünf Farben sehen alle anders aus');
    ok(FARBE_IDS.every((f) => P(`elite/${f}`) === P('elite/gebiet') && P(`hypnose/${f}`) === P('hypnose/gebiet')) && new Set(FARBE_IDS.map((f) => P(`blutung/${f}`))).size === 5 && P('blutung/pilz') !== P('standard/pilz'), 'Farbregel im Bild: Elite immer gold, Hypnose immer lila, Blutung in jeder Farbe (mit Blut)');
    const T = (k: string) => tint.get(k)!;
    const [sr, sg, sb] = T('standard/sumpf'), [kr, kg, kb] = T('standard/kristall'), [gr, gg, gb] = T('elite/gebiet'), [tr, tg, tb] = T('standard/thermal'), [pr, pg, pb] = T('standard/pilz'), [hr, hg, hb] = T('hypnose/gebiet'), salz = T('standard/salz');
    ok(sg > sr && sg > sb && kb > kg && kr > kg && gr > gb && gg > 0.55 * gr && tr > tg && tg > tb && tg > pg * 1.3 && pr > 2 * pg && hb > hg && hb > 0.7 * hr && Math.min(...salz) / Math.max(...salz) > 0.6,
      `Farben stimmen: Sumpf grün, Kristall lila, Elite gold, Thermal orange, Standard rot, Hypnose lila, Salzsteppe blass (Kopf im Mittel ${[['Sumpf', T('standard/sumpf')], ['Salz', salz], ['Gold', T('elite/gebiet')]].map(([n, c]) => `${n} ${(c as number[]).map((x) => x.toFixed(2)).join('/')}`).join(', ')})`);
    // the elite wears a crown, the blood one drops, the hypnotic one waves; all of the same look share their shapes
    quiet(); setVariant('nippel', 'hypnose'); setFarbe('nippel', 'sumpf');
    const e1 = alive(new Sim(7, ALL), 'nippel')[0], y1 = new Beetle(e1), y2 = new Beetle(e1);
    walk(y1, e1, 0, 3); walk(y2, e1, 0, 3);
    const gs = (b: Beetle) => { const g: THREE.BufferGeometry[] = []; b.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) g.push(m.geometry); }); return g; };
    const sd = draw(y1.group);
    ok(gs(y1).every((g, i) => g === gs(y2)[i]) && sd.calls === plain.nippel.calls + 1, `zwei Hypnose-Nippelzwicker teilen sich dieselben ${new Set(gs(y1)).size} Formen; die Wellen kosten 1 Aufruf (${sd.calls})`);
    // changing the variant while it lives: it becomes the elite, then the standard one again (the picture of a fresh one each time)
    quiet();
    const live = new Sim(7, ALL), le = alive(live, 'nippel')[0], lb = seeded(() => new Beetle(le)); walk(lb, le, 0, FRAMES);
    setVariant('nippel', 'elite'); live.refitEnemies(); walk(lb, le, FRAMES, FRAMES + 5);
    const eliteNow = print(lb.group), fresh = seeded(() => { const f = alive(new Sim(7, ALL), 'nippel')[0]; const fb = new Beetle(f); walk(fb, f, 0, FRAMES + 5); return print(fb.group); });
    setVariant('nippel', 'standard'); live.refitEnemies(); walk(lb, le, FRAMES + 5, FRAMES * 2);
    const backNow = print(lb.group), fresh2 = seeded(() => { const f = alive(new Sim(7, ALL), 'nippel')[0]; const fb = new Beetle(f); walk(fb, f, 0, FRAMES * 2); return print(fb.group); });
    ok(eliteNow === fresh && backNow === fresh2 && eliteNow !== backNow, 'Variante mitten im Leben wechseln: der Nippelzwicker sieht aus wie ein frischer Elite, danach wieder wie der Standard');
    quiet();
    // the Blutzwicker on all six: built, in the box round the body, and a place where the blood drips
    const bz: string[] = [];
    const at = new THREE.Vector3();
    for (const sp of SPECIES_ALL) {
      quiet(); setSlot(sp, 'hand', 'blutzwicker');
      const e = firstOf(sp), b = seeded(() => new Beetle(e)); walk(b, e, 0, FRAMES);
      const o = outBy(box(b.group), plain[sp].box, b.group.position), d = draw(b.group);
      if (!finite(b.group) || !fits(o) || print(b.group) === plain[sp].print || d.calls > plain[sp].calls || !b.blood(at) || !Number.isFinite(at.x + at.y + at.z)) bz.push(`${sp} (Seite ${(o.side * 100).toFixed(0)} %, oben ${(o.up * 100).toFixed(0)} %, ${d.calls} Aufrufe)`);
    }
    quiet();
    ok(!bz.length, `Blutzwicker an allen sechs Arten: gebaut, sichtbar, in der Box um den Körper, ohne zusätzlichen Zeichenaufruf, mit einem Ort, an dem Blut tropft${bz.length ? ': ' + bz.join(', ') : ''}`);
  }

  // the beetle's own parts are shared: a second beetle with the same look builds nothing new
  quiet(); setSlot('panzer', 'kopf', 'augen'); setSlot('panzer', 'koerper', 'glas'); setSlot('panzer', 'hand', 'scheren'); setSlot('panzer', 'ruecken', 'fluegelchen'); setSlot('panzer', 'fuesse', 'sprung'); setSlot('panzer', 'spezial', 'ruft');
  const e1 = alive(new Sim(7, ALL), 'panzer')[0], b1 = new Beetle(e1), b2 = new Beetle(e1);
  walk(b1, e1, 0, 5); walk(b2, e1, 0, 5);
  const geoOf = (b: Beetle) => { const g: THREE.BufferGeometry[] = []; b.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) g.push(m.geometry); }); return g; };
  ok(geoOf(b1).length > 12 && geoOf(b1).length === geoOf(b2).length && geoOf(b1).every((g, i) => g === geoOf(b2)[i]), `zwei Käfer mit gleichem Aussehen (alle beweglichen Teile) teilen sich dieselben ${geoOf(b1).length} Formen, nichts wird doppelt gebaut`);

  // helpers: a helper born from Teilen carries the seam of its parent, one from Ruft Hilfe and the rest none
  quiet(); setSlot('zwick', 'spezial', 'teilen');
  const w = bag('zwick', 12, { spezial: 'teilen' }); w.e.hp = 1; hurtE(w.sim, w.e, 99); steps(w, 0.3);
  const minis = w.sim.enemies.filter((m) => m.mini && m.alive);
  ok(minis.length === 2 && minis.every((m) => m.via === 'teilen'), 'Teilen: die zwei Kleinen wissen, dass sie aus einer Teilung kommen');
  const mb = new Beetle(minis[0]), plainMini = (() => { const m = { ...minis[0], via: 'ruft' } as Enemy; return new Beetle(m); })();
  ok(print(mb.group) !== print(plainMini.group), 'Teilen: der Kleine trägt die Naht, ein Begleiter von Ruft Hilfe nicht');
  quiet(); setSlot('zwick', 'spezial', 'ruft');
  const r2 = bag('zwick', 12, { spezial: 'ruft' }); r2.e.hp = r2.e.max = 100; steps(r2, 0.2); r2.e.hp = 50; steps(r2, 0.2);
  const helper = r2.sim.enemies.find((m) => m.mini && m.alive)!;
  ok(!!helper && helper.via === 'ruft' && !helper.def.mods, 'Ruft Hilfe: der Begleiter ist als solcher erkennbar und hat keine eigenen Teile');

  // the see-through look of the glass body and the horn's flare: the places effects start at
  quiet(); setSlot('zwick', 'hand', 'gift'); setSlot('zwick', 'spezial', 'explosion');
  const ge = alive(new Sim(7, ALL), 'zwick')[0], gb = new Beetle(ge); walk(gb, ge, 0, 10);
  const at = new THREE.Vector3();
  ok(gb.anchor('drip', at) && Number.isFinite(at.x + at.y + at.z) && gb.anchor('fuse', at) && !gb.anchor('horn', at) && gb.anchor('crown', at), 'Orte für Wirkungen: Gift tropft, Zündschnur sprüht, Hupe gibt es hier nicht, der Kopf ist immer da');
  quiet(); setSlot('zwick', 'spezial', 'ruft');
  const he = alive(new Sim(7, ALL), 'zwick')[0], hb = new Beetle(he); walk(hb, he, 0, 10);
  ok(hb.anchor('horn', at) && at.y > plain.zwick.box.min.y, 'Ruft Hilfe: die Hupe hat einen Ort für ihre Wirkung');

  // every material a part uses is one the boot compile has already seen (plain beetles and the hidden warm-up group)
  const progs = (root: THREE.Object3D, into: Set<string>) => root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
    if (!m || !m.isShaderMaterial) return;
    into.add(`${createHash('sha1').update(m.vertexShader + m.fragmentShader).digest('hex').slice(0, 10)} ${m.transparent ? 'blend' : 'opaque'} ${m.side}`);
  });
  const known = new Set<string>(), used = new Set<string>();
  quiet();
  for (const sp of SPECIES_ALL) { const q = firstOf(sp); progs(new Beetle(q).group, known); }
  const fl = alive(new Sim(7, ALL), 'zwick')[0]; fl.def = { ...fl.def, flies: true } as typeof fl.def; const flyer = new Beetle(fl); flyer.update(1 / 30, fl, 0); progs(flyer.group, known);
  progs(warmUp(), known);
  for (const sp of SPECIES_ALL) {
    quiet(); SLOT_IDS.forEach((slot) => setSlot(sp, slot, MODS_BY_SLOT[slot][0].id)); setSlot(sp, 'ruecken', 'fluegelchen'); setSlot(sp, 'koerper', 'glas');
    const q = firstOf(sp), b = new Beetle(q); walk(b, q, 0, 5); progs(b.group, used);
    for (const m of MODS) { quiet(); setSlot(sp, m.slot, m.id); const q2 = firstOf(sp), b2 = new Beetle(q2); walk(b2, q2, 0, 3); progs(b2.group, used); }
  }
  quiet();
  const unseen = [...used].filter((k) => !known.has(k));
  ok(!unseen.length, `alle Materialien der Teile sind schon beim Start gebaut (${used.size} Arten von Material, davon ${known.size} im Start-Bild und im Vorwärmen)${unseen.length ? ': ' + unseen.join(', ') : ''}`);
}
quiet();
process.exit(bad ? 1 : 0);
