/** Planet profiles (src/game/planetprofile.ts) and what they do in the fight (src/game/sim.ts), without a picture:
 *  1. broken input of every kind never throws and always comes out valid (limits, colours, every planet, one kind on) – and stays the same
 *     when cleaned again; test profiles (snapshot / apply / diff) and the test run too,
 *  2. Moosmond's factory profile is neutral: the level, the counts, the meteors and the factors are today's, and changing the OTHER planets
 *     does not move a single event of a Moosmond run,
 *  3. every planet plays a whole run without hanging and without NaN,
 *  4. the same seed gives the same run (event by event), another seed another one,
 *  5. drop chance 0 → no artefact; a kind that is off never comes; a fixed number comes exactly that often; waves come one after the other;
 *     radiation burns, night shortens the enemies' sight. */
import { mapOf, stageSize } from '../src/game/encounters.ts';
import { METEORS } from '../src/game/layout.ts';
import { BASE_SPECIES, type Species } from '../src/game/data.ts';
import {
  ARTEFACT_IDS, FACTORY_PLANETS, LIMITS, PLANET_IDS, SELTENHEITEN, TAGNACHT, TEILCHEN,
  applySnapshot, cleanSeed, currentPlanets, diffSnapshots, dropChance, factoryPlanets, isFactoryPlanets, loadPlanets, planMeteors, profileOf,
  rarityFactor, resetPlanets, sanitizePlanets, sanitizeSnapshot, savePlanets, setTestRun, snapshotAll, takeTestRun, testRunFromUrl,
  type PlanetProfile, type PlanetSet,
} from '../src/game/planetprofile.ts';
import { Sim, type Ev } from '../src/game/sim.ts';
import { applyGmTest } from '../src/game/gmtest.ts';

let failed = 0;
const out: string[] = [];
const fail = (msg: string) => { failed++; out.push(`  ✗ ${msg}`); };
const ok = (cond: boolean, msg: string) => { if (!cond) fail(msg); return cond; };
const SPECIES = Object.keys(BASE_SPECIES) as Species[];

// ---------------------------------------------------------------- 1. broken input
let seed = 12345;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const pick = <T,>(l: readonly T[]): T => l[Math.floor(rnd() * l.length)];
const junk = (depth = 0): unknown => {
  const k = rnd();
  if (k < 0.12) return pick([NaN, Infinity, -Infinity, -1e9, 1e9, 0, -0, 0.5, 3.7, -42, 2 ** 40]);
  if (k < 0.22) return pick(['', 'abc', '#fff', '#12345g', 'nacht', 'wechsel', 'schnee', '<b>x</b>', '42', '  7  ', 'legendaer', 'moosmond', '{']);
  if (k < 0.3) return pick([null, undefined, true, false]);
  if (k < 0.4 && depth < 4) return Array.from({ length: Math.floor(rnd() * 5) }, () => junk(depth + 1));
  if (k < 0.75 && depth < 4) {
    const keys = ['planets', 'artefacts', 'seed', 'klima', 'welt', 'wind', 'staerke', 'richtung', 'schwerkraft', 'strahlung', 'zonen', 'dps', 'ueberall',
      'eis', 'tagNacht', 'modus', 'dauer', 'schwierigkeit', 'leben', 'schaden', 'tempo', 'gegner', 'an', 'faktor', 'zahl', 'wellen', 'anzahl', 'abstand',
      'spawnrate', 'gegnerJeWelle', 'chance', 'seltenheit', 'planeten', 'boden', 'bodenK', 'x', 'z', 'r', '__proto__', 'constructor',
      ...PLANET_IDS, ...ARTEFACT_IDS, ...SPECIES];
    const o: Record<string, unknown> = {};
    for (let i = Math.floor(rnd() * 6); i > 0; i--) o[pick(keys)] = junk(depth + 1);
    return o;
  }
  return rnd() * 200 - 100;
};
/** the factory set with a few random spots replaced by junk */
const mutate = (): unknown => {
  const s = JSON.parse(JSON.stringify(FACTORY_PLANETS)) as Record<string, unknown>;
  for (let n = 1 + Math.floor(rnd() * 6); n > 0; n--) {
    let o: Record<string, unknown> = s;
    for (let d = 0; d < 5; d++) {
      const keys = Object.keys(o);
      if (!keys.length) break;
      const k = pick(keys), v = o[k];
      if (v && typeof v === 'object' && rnd() < 0.7) { o = v as Record<string, unknown>; continue; }
      o[k] = junk(2);
      break;
    }
  }
  return s;
};
const within = (v: unknown, [lo, hi]: readonly [number, number]) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const colour = (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{6}$/.test(v);
function valid(set: PlanetSet): string | null {
  if (set.version !== 1) return 'version';
  if (!(set.seed === null || (Number.isInteger(set.seed) && within(set.seed, LIMITS.seed)))) return `seed ${set.seed}`;
  for (const id of PLANET_IDS) {
    const p = set.planets[id];
    if (!p || p.id !== id) return `Planet ${id} fehlt`;
    const k = p.klima, w = p.welt;
    if (![k.boden, k.licht, k.nebel, k.himmel].every(colour)) return `${id}: Farbe`;
    if (!within(k.bodenK, LIMITS.bodenK) || !within(k.nebelK, LIMITS.nebelK) || !TEILCHEN.includes(k.teilchen) || typeof k.text !== 'string') return `${id}: Klima`;
    if (!within(w.wind.staerke, LIMITS.wind) || !within(w.wind.richtung, LIMITS.richtung) || !within(w.wind.boeen, LIMITS.boeen)) return `${id}: Wind`;
    if (!within(w.schwerkraft, LIMITS.schwerkraft) || !within(w.eis, LIMITS.eis) || !within(w.strahlung.dps, LIMITS.dps)) return `${id}: Welt`;
    if (w.strahlung.zonen.length > LIMITS.zonen || !w.strahlung.zonen.every((z) => within(z.x, LIMITS.zoneX) && within(z.z, LIMITS.zoneZ) && within(z.r, LIMITS.zoneR))) return `${id}: Zonen`;
    if (!TAGNACHT.includes(w.tagNacht.modus) || !within(w.tagNacht.dauer, LIMITS.dauer)) return `${id}: Tag/Nacht`;
    const s = p.schwierigkeit;
    if (!within(s.leben, LIMITS.leben) || !within(s.schaden, LIMITS.schaden) || !within(s.tempo, LIMITS.tempo)) return `${id}: Schwierigkeit`;
    if (!SPECIES.every((sp) => { const g = p.gegner[sp]; return g && typeof g.an === 'boolean' && (g.modus === 'faktor' || g.modus === 'fest') && within(g.faktor, LIMITS.faktor) && Number.isInteger(g.zahl) && within(g.zahl, LIMITS.zahl); })) return `${id}: Gegner`;
    if (!SPECIES.some((sp) => p.gegner[sp].an)) return `${id}: keine Art an`;
    const wl = p.wellen;
    if (!within(wl.anzahl, LIMITS.anzahl) || !Number.isInteger(wl.anzahl) || !within(wl.abstand, LIMITS.abstand) || !within(wl.spawnrate, LIMITS.spawnrate) || !within(wl.gegnerJeWelle, LIMITS.gegnerJeWelle)) return `${id}: Wellen`;
  }
  for (const a of ARTEFACT_IDS) {
    const x = set.artefacts[a];
    if (!x || !within(x.staerke, LIMITS.staerke) || !within(x.chance, LIMITS.chance) || !SELTENHEITEN.includes(x.seltenheit) || !x.planeten.every((p) => PLANET_IDS.includes(p))) return `Artefakt ${a}`;
  }
  if (Object.keys(set.planets).length !== PLANET_IDS.length) return 'fremde Planeten';
  return null;
}

const N = 1500;
let broken = 0, unstable = 0, thrown = 0;
for (let i = 0; i < N; i++) {
  const raw = i % 3 === 0 ? junk() : i % 3 === 1 ? mutate() : String(JSON.stringify(i % 2 ? mutate() : junk())).slice(0, Math.floor(rnd() * 400));
  try {
    const s = sanitizePlanets(raw);
    const why = valid(s);
    if (why) { broken++; if (broken < 4) fail(`ungültig nach sanitize: ${why}`); }
    if (JSON.stringify(sanitizePlanets(s)) !== JSON.stringify(s)) unstable++;
    sanitizeSnapshot(raw); cleanSeed(raw); setTestRun(raw as { planet: unknown }); takeTestRun(); testRunFromUrl(String(raw));
  } catch (e) { thrown++; if (thrown < 4) fail(`Absturz: ${(e as Error).message}`); }
}
ok(unstable === 0, `${unstable}× ändert ein zweites sanitize das Ergebnis`);
ok(JSON.stringify(sanitizePlanets(FACTORY_PLANETS)) === JSON.stringify(FACTORY_PLANETS), 'das Werk übersteht sanitize nicht unverändert');
ok(valid(sanitizePlanets('{kaputt')) === null && isFactoryPlanets(sanitizePlanets('{kaputt')), 'kaputtes JSON → nicht das Werk');
ok(cleanSeed('42') === 42 && cleanSeed(-7) === 7 && cleanSeed(0) === null && cleanSeed('x') === null && cleanSeed(1e12) === LIMITS.seed[1], 'cleanSeed');
ok(!setTestRun({ planet: 'pluto' }) && takeTestRun() === null, 'Testlauf mit unbekanntem Planeten');
ok(setTestRun({ planet: 'glutklumpen', seed: '42' }) && JSON.stringify(takeTestRun()) === '{"planet":"glutklumpen","seed":42}' && takeTestRun() === null, 'Testlauf nur einmal');
ok(testRunFromUrl('?planet=sturmriese&seed=9') && takeTestRun()?.seed === 9 && !testRunFromUrl('?seed=9'), 'Testlauf aus der Adresse');
out.push(`1. ${N} kaputte Eingaben: ${broken} ungültig, ${unstable} instabil, ${thrown} Abstürze`);

// test profiles through a memory store
const mem = new Map<string, string>();
const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } };
loadPlanets(store);
const before = snapshotAll('vorher');
savePlanets({ ...factoryPlanets(), seed: 77, planets: { ...factoryPlanets().planets, glutklumpen: { ...factoryPlanets().planets.glutklumpen, schwierigkeit: { leben: 3, schaden: 2, tempo: 1.5 } } } });
ok(mem.has('ab.planets.v1') && currentPlanets().seed === 77, 'speichern');
const after = snapshotAll('nachher');
const diff = diffSnapshots(before, after);
ok(diff.some((d) => d.path === 'planets.seed') && diff.some((d) => d.path === 'planets.planets.glutklumpen.schwierigkeit.leben') && diff.length === 4, `Vergleich findet ${diff.length} Unterschiede: ${diff.map((d) => d.path).join(', ')}`);
applySnapshot(JSON.parse(JSON.stringify(before)));
ok(isFactoryPlanets() && !mem.has('ab.planets.v1'), 'Testprofil zurückspielen → Werk, nichts gespeichert');
ok(diffSnapshots(snapshotAll(), before).length === 0, 'Testprofil nach dem Zurückspielen anders');
loadPlanets(store); ok(isFactoryPlanets(), 'laden'); resetPlanets(); loadPlanets(null);
out.push(`   Testprofile: speichern, ${diff.length} Unterschiede erkannt, zurückspielen = Werk`);

// ---------------------------------------------------------------- runs
type Run = { sim: Sim; log: string[]; over: string; time: number; nan: boolean; spawned: Map<Species, number>; events: Ev[] };
function play(planet: string, s: number, planets?: PlanetSet, helps = true, keep = false, god = false): Run {
  const sim = new Sim(s, { planet, planets });
  // `god`: the blob cannot fall (the GM test switch) – for checks of the waves' mechanics, not of the balance
  if (god) applyGmTest(sim, { god: true }, true);
  const log: string[] = [], events: Ev[] = [];
  const spawned = new Map<Species, number>();
  const count = (id: number) => { const e = sim.enemies.find((q) => q.id === id); if (e && !e.dummy) spawned.set(e.sp, (spawned.get(e.sp) ?? 0) + 1); };
  for (const e of sim.enemies) if (!e.dummy) spawned.set(e.sp, (spawned.get(e.sp) ?? 0) + 1);
  let t = 0, nan = false;
  while (!sim.over && t < 900) {
    sim.step(1 / 60); t += 1 / 60;
    for (const ev of sim.events.splice(0)) {
      log.push(JSON.stringify(ev));
      if (keep) events.push(ev);
      if (ev.e === 'spawn') count(ev.id);
    }
    if (sim.pending > 0 && !sim.encore) { const o = sim.offers()[0]; sim.choose(o); sim.startEncore(o.kind === 'wert' ? 'tackle' : o.part); }
    if (helps && sim.main.hp / sim.main.max < 0.5) sim.heal();
    if (helps && sim.enemies.filter((e) => e.alive && e.aggro).length >= 3) sim.split();
    for (const b of sim.blobs) if (!Number.isFinite(b.x + b.z + b.hp + b.kx + b.vx)) nan = true;
    for (const e of sim.enemies) if (!Number.isFinite(e.x + e.z + e.hp + e.kx + e.max)) nan = true;
    for (const q of sim.shots) if (!Number.isFinite(q.x + q.z)) nan = true;
  }
  return { sim, log, over: sim.over ?? 'HÄNGT', time: sim.time, nan, spawned, events };
}
const withPlanet = (id: string, fn: (p: PlanetProfile, set: PlanetSet) => void): PlanetSet => { const set = factoryPlanets(); fn(set.planets[id], set); return sanitizePlanets(set); };

// ---------------------------------------------------------------- 2. Moosmond = today
{
  const p = profileOf('moosmond');
  const neutral = p.schwierigkeit.leben === 1 && p.schwierigkeit.schaden === 1 && p.schwierigkeit.tempo === 1 && p.welt.wind.staerke === 0 && p.welt.schwerkraft === 1
    && p.welt.eis === 0 && p.welt.strahlung.dps === 0 && p.welt.tagNacht.modus === 'aus' && p.wellen.anzahl === 1 && p.wellen.spawnrate === 0.28 && p.wellen.gegnerJeWelle === 0
    && SPECIES.every((sp) => p.gegner[sp].an && p.gegner[sp].modus === 'faktor' && p.gegner[sp].faktor === 1) && p.klima.bodenK === 0 && p.klima.nebelK === 0 && p.klima.licht === '#ffffff'
    && p.klima.teilchen === 'keine' && ARTEFACT_IDS.every((a) => FACTORY_PLANETS.artefacts[a].chance === 100 && FACTORY_PLANETS.artefacts[a].staerke === 1 && rarityFactor[FACTORY_PLANETS.artefacts[a].seltenheit] === 1 && FACTORY_PLANETS.artefacts[a].planeten.includes('moosmond'));
  ok(neutral, 'Moosmond-Werk ist nicht neutral');
  const sim = new Sim(7);
  const fac = mapOf(sim.set, 'moosmond');
  ok(JSON.stringify(sim.mapDef) === JSON.stringify(fac), 'Moosmond: Stufen/Gruppen/Schwarm weichen vom Werk ab');
  const today = fac.stages.reduce((n, s) => n + stageSize(s), 0) + fac.finale.swarm.length;
  ok(sim.total === today && sim.swarmWaves === 1, `Moosmond: ${sim.total} Gegner statt ${today}`);
  ok(sim.meteors.every((m, i) => m.artefact === METEORS[i].artefact && m.loot === 1), 'Moosmond: Meteore tragen nicht mehr ihr Artefakt sicher');
  ok(sim.night === 0 && sim.windX === 0 && sim.windZ === 0 && sim.zeitK === 1, 'Moosmond: Nacht/Wind/Zeit nicht neutral');
  // the other planets wildly changed: not one event of a Moosmond run moves
  const wild = sanitizePlanets({
    ...factoryPlanets(),
    planets: Object.fromEntries(PLANET_IDS.map((id) => [id, id === 'moosmond' ? FACTORY_PLANETS.planets.moosmond : { ...FACTORY_PLANETS.planets[id], schwierigkeit: { leben: 4, schaden: 4, tempo: 2 }, welt: { ...FACTORY_PLANETS.planets[id].welt, eis: 1, schwerkraft: 0.3 } }])),
    artefacts: Object.fromEntries(ARTEFACT_IDS.map((a) => [a, { ...FACTORY_PLANETS.artefacts[a], planeten: [...FACTORY_PLANETS.artefacts[a].planeten.filter((q) => q === 'moosmond')] }])),
  });
  let same = 0;
  for (const s of [7, 21, 42]) { const a = play('moosmond', s), b = play('moosmond', s, wild); if (a.log.length === b.log.length && a.log.every((l, i) => l === b.log[i])) same++; }
  ok(same === 3, `Moosmond hängt an den anderen Planeten (${same}/3 gleich)`);
  out.push(`2. Moosmond-Werk: ${today} Gegner wie heute, Faktoren 1, Meteore sicher; andere Planeten verändert → ${same}/3 Läufe Ereignis für Ereignis gleich`);
}

// ---------------------------------------------------------------- 3. + 4. every planet to the end, same seed = same run
out.push('3./4. Jeder Planet kopflos (mit Heilen/Teilen), gleicher Seed zweimal:');
for (const id of PLANET_IDS) {
  const p = profileOf(id), lines: string[] = [];
  for (const s of [7, 21, 42]) {
    const r = play(id, s, undefined, true, true);
    const waves = r.events.filter((e) => e.e === 'wave').length + (r.events.some((e) => e.e === 'swarm') ? 1 : 0);
    const rad = r.events.reduce((n, e) => n + (e.e === 'radiate' ? e.amount : 0), 0);
    const arts = r.events.filter((e) => e.e === 'artefact').length;
    lines.push(`seed ${s}: ${r.over} nach ${r.time.toFixed(0)} s, ${r.sim.total} Gegner, ${waves}/${r.sim.swarmWaves} Wellen, ${arts} Artefakte${rad ? `, Strahlung ${rad} LP` : ''}`);
    ok(r.over === 'win' || r.over === 'lose', `${id} seed ${s} hängt`);
    ok(!r.nan, `${id} seed ${s}: NaN`);
    if (r.over === 'win') ok(waves === r.sim.swarmWaves && r.sim.remaining === 0, `${id} seed ${s}: ${waves} von ${r.sim.swarmWaves} Wellen, Rest ${r.sim.remaining}`);
    if (s === 7) {
      const again = play(id, s);
      ok(again.log.length === r.log.length && again.log.every((l, i) => l === r.log[i]), `${id}: gleicher Seed, anderer Kampf`);
      const other = play(id, 8);
      ok(other.log.join() !== r.log.join(), `${id}: anderer Seed, gleicher Kampf`);
    }
  }
  out.push(`   ${p.name.padEnd(14)} ${lines.join(' · ')}`);
}

// ---------------------------------------------------------------- 5. rules
{
  // drop chance 0 → no artefact (every planet)
  const none = sanitizePlanets({ ...factoryPlanets(), artefacts: Object.fromEntries(ARTEFACT_IDS.map((a) => [a, { ...FACTORY_PLANETS.artefacts[a], chance: 0 }])) });
  let arts = 0, empty = 0;
  for (const id of PLANET_IDS) { const r = play(id, 11, none, true, true); arts += r.events.filter((e) => e.e === 'artefact').length + r.sim.artefacts.size; empty += r.events.filter((e) => e.e === 'meteor' && e.none).length; }
  ok(arts === 0 && empty > 0, `Dropchance 0: ${arts} Artefakte, ${empty} leere Meteore`);
  // chance and rarity in numbers; availability
  ok(dropChance({ staerke: 1, chance: 100, seltenheit: 'legendaer', planeten: [] }) === 0.25 && dropChance({ staerke: 1, chance: 50, seltenheit: 'selten', planeten: [] }) === 0.35, 'Dropchance × Seltenheit');
  const only = sanitizePlanets({ ...factoryPlanets(), artefacts: { sterne: { ...FACTORY_PLANETS.artefacts.sterne, planeten: [] }, glut: { ...FACTORY_PLANETS.artefacts.glut, planeten: [] }, zeit: { ...FACTORY_PLANETS.artefacts.zeit, planeten: ['glutklumpen'] } } });
  const plan = planMeteors(['sterne', 'glut', 'zeit'], 'glutklumpen', only);
  ok(plan.filter((p) => p.loot > 0).length === 1 && plan.find((p) => p.loot > 0)?.artefact === 'zeit', `Verfügbarkeit: ${JSON.stringify(plan)}`);
  // strength: Zeitperle at strength 2 halves the waits
  const strong = sanitizePlanets({ ...factoryPlanets(), artefacts: { ...factoryPlanets().artefacts, zeit: { ...FACTORY_PLANETS.artefacts.zeit, staerke: 2 } } });
  const zs = new Sim(3, { planets: strong }); zs.artefacts.add('zeit');
  ok(zs.zeitK === 0.5, `Zeitperle Stärke 2 → Faktor ${zs.zeitK}`);
  out.push(`5. Dropchance 0: ${arts} Artefakte auf 5 Planeten (${empty} leere Meteore) · Seltenheit/Verfügbarkeit/Stärke stimmen`);

  // a kind that is off never comes – also as a guardian, a leader, in an encounter or the swarm (several seeds, Moosmond with all its guardians)
  const offs: string[] = [];
  for (const sp of SPECIES) {
    const set = withPlanet('moosmond', (p) => { p.gegner[sp].an = false; });
    let seen = 0;
    for (const s of [3, 21]) { const r = play('moosmond', s, set); seen += r.spawned.get(sp) ?? 0; ok(r.over !== 'HÄNGT' && !r.nan, `${sp} aus: Lauf hängt`); }
    ok(seen === 0, `${sp} ist aus und kam ${seen}×`);
    offs.push(`${sp} ${seen}`);
  }
  // only one kind on: every stage may be empty but one, the run still ends
  const lonely = withPlanet('sturmriese', (p) => { for (const sp of SPECIES) p.gegner[sp].an = sp === 'falter'; });
  const lr = play('sturmriese', 5, lonely);
  ok(lr.over !== 'HÄNGT' && [...lr.spawned.keys()].every((sp) => sp === 'falter'), `nur Falter: ${lr.over}, ${[...lr.spawned.keys()]}`);
  // a fixed number: exactly that many in the stages and the swarm
  const fixed = withPlanet('glutklumpen', (p) => { p.gegner.spucker = { an: true, modus: 'fest', faktor: 1, zahl: 6 }; p.wellen.anzahl = 1; });
  const fs = new Sim(4, { planet: 'glutklumpen', planets: fixed });
  const inLevel = fs.mapDef.stages.reduce((n, st) => n + st.groups.reduce((k, g) => k + g.list.filter((q) => q === 'spucker').length, 0), 0) + fs.mapDef.finale.swarm.filter((q) => q === 'spucker').length;
  ok(inLevel === 6, `fest 6 Spucker → ${inLevel}`);
  // a factor: twice as many zwick in the level (no fraction: exact)
  const dbl = withPlanet('moosmond', (p) => { p.gegner.zwick.faktor = 2; });
  const zc = (m: Sim['mapDef']) => m.stages.reduce((n, st) => n + st.groups.reduce((k, g) => k + g.list.filter((q) => q === 'zwick').length, 0), 0) + m.finale.swarm.filter((q) => q === 'zwick').length;
  ok(zc(new Sim(1, { planets: dbl }).mapDef) === 2 * zc(new Sim(1).mapDef), 'Faktor 2 verdoppelt nicht');
  // waves: three waves of 5 each
  const wv = withPlanet('moosmond', (p) => { p.wellen = { anzahl: 3, abstand: 6, spawnrate: 0.2, gegnerJeWelle: 5 }; });
  // Gespräch 7: on the wider field this one run (seed 9) may be lost before the last wave; the waves are checked here, not the balance
  const wr = play('moosmond', 9, wv, true, true, true);
  const wn = wr.events.filter((e) => e.e === 'wave').length;
  ok(wr.over === 'win' && wn === 2 && wr.sim.total - wr.sim.extra === new Sim(9).total - 8 + 15, `Wellen: ${wr.over}, ${wn + 1} Wellen, ${wr.sim.total} Gegner`);
  // radiation everywhere burns; night shortens sight; wind and ice do not break anything
  const hot = withPlanet('moosmond', (p) => { p.welt.strahlung = { dps: 6, ueberall: true, zonen: [] }; p.welt.tagNacht = { modus: 'nacht', dauer: 120 }; p.welt.wind = { staerke: 1, richtung: 90, boeen: 1 }; p.welt.eis = 1; p.welt.schwerkraft = 0.3; });
  const hr = play('moosmond', 2, hot, true, true);
  const burnt = hr.events.reduce((n, e) => n + (e.e === 'radiate' ? e.amount : 0), 0);
  ok(burnt > 0 && hr.sim.night === 1 && !hr.nan && hr.over !== 'HÄNGT', `Strahlung/Nacht/Wind/Eis: ${burnt} LP, Nacht ${hr.sim.night}, ${hr.over}`);
  out.push(`   Art aus (2 Seeds je Art): ${offs.join(', ')} · nur Falter: ${lr.over} · fest 6 Spucker: ${inLevel} · Faktor 2 Zwick: doppelt · 3 Wellen à 5: ${wr.over} · Strahlung überall: ${burnt} LP (${hr.over})`);
}

console.log(out.join('\n'));
console.log(failed ? `\n${failed} Fehler` : '\nalles gut');
process.exit(failed ? 1 : 0);
