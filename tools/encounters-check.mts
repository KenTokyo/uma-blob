/** Stages, guardians, encounters (src/game/encounters.ts) – the structure must hold whatever the Game Master saves:
 * (a) the factory survives cleaning unchanged; (b) 500 broken inputs: cleaning never throws and always gives a valid set;
 * (c) whole runs with the factory and with random valid sets: every run ends, no NaN, every stage is reached, guardians stand where they
 *     belong; (d) the draw of an encounter and the random changes; plus storage, guardians in the fight and in 3D, and the safety. */
import { rng } from '../src/core/math.ts';
import { BASE_SPECIES, SPECIES, type Species } from '../src/game/data.ts';
import { MODS, VARIANT_SPECIES, loadAliens, modDef, setField, setSlot, resetAll, type ModId } from '../src/game/aliens.ts';
import {
  ENCOUNTER_KEY, FACTORY, LIMITS, currentSet, factorySet, isFactorySet, loadEncounters, mapOf, mergeMods, onEncounters, pickEncounter,
  importEncounters, resetEncounters, rollMutations, sameSet, sanitize, saveEncounters, stageSize, updateEncounters,
  type EncounterDef, type EncounterSet,
} from '../src/game/encounters.ts';
import { HALF_X, HALF_Z, LANDING, METEORS, OBSTACLES, weit } from '../src/game/layout.ts';
import { SAFETY, Sim, type Enemy } from '../src/game/sim.ts';
import { helpBlob } from '../src/game/blobprofile.ts';
import { Beetle } from '../src/creatures/beetles.ts';
import { allSets, mutantName, setById } from '../src/game/alienSets.ts';

let bad = 0;
const ok = (cond: boolean, text: string) => { console.log(`${cond ? '✓' : '✗'} ${text}`); if (!cond) bad++; };
const mem = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };
loadAliens(mem());

// ---------------------------------------------------------------- the validator (written apart from sanitize on purpose)
const SPECIES_IDS = Object.keys(BASE_SPECIES);
const MOD_IDS = MODS.map((m) => m.id as string);
const BAD_TEXT = /[\u0000-\u001f\u007f<>&"`]/;
const isInt = (n: unknown, lo: number, hi: number) => typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi;
const isNum = (n: unknown, lo: number, hi: number) => typeof n === 'number' && Number.isFinite(n) && n >= lo && n <= hi;
const isText = (s: unknown, max: number, empty = false) => typeof s === 'string' && s.length <= max && (empty || s.length > 0) && !BAD_TEXT.test(s);
/** walkable: inside the level, off every obstacle (pond too) and meteor, not on the landing */
const walkable = (x: number, z: number, r: number) => Number.isFinite(x) && Number.isFinite(z) && Math.abs(x) <= HALF_X - 1 && Math.abs(z) <= HALF_Z - 1
  && OBSTACLES.every((o) => Math.hypot(x - o.x, z - o.z) >= o.r + r - 1e-6) && METEORS.every((m) => Math.hypot(x - m.x, z - m.z) >= 0.85 + r - 1e-6)
  && Math.hypot(x - LANDING.x, z - LANDING.z) >= 3.9;
function problems(set: unknown): string[] {
  const out: string[] = [];
  const say = (cond: boolean, what: string) => { if (!cond) out.push(what); };
  const s = set as EncounterSet;
  if (!s || typeof s !== 'object') return ['kein Objekt'];
  say(s.version === 1, 'version');
  say(JSON.stringify(s) === JSON.stringify(JSON.parse(JSON.stringify(s))), 'nicht als JSON speicherbar');
  say(!!s.maps && typeof s.maps === 'object' && !!s.maps.moosmond, 'moosmond fehlt');
  say(Object.keys(s.maps ?? {}).length <= LIMITS.maps, 'zu viele Karten');
  say(Array.isArray(s.encounters) && s.encounters.length <= LIMITS.encounters, 'encounters');
  const encIds = new Set<string>(), uniq = new Set<string>();
  const leader = (g: Record<string, unknown>, where: string) => {
    say(isText(g.id, LIMITS.id) && !uniq.has(g.id as string), `${where}: id ${String(g.id)}`); uniq.add(g.id as string);
    say(isText(g.name, LIMITS.name), `${where}: name`); say(isText(g.text, LIMITS.text, true), `${where}: text`);
    say(SPECIES_IDS.includes(g.sp as string), `${where}: art`); say(isInt(g.level, 1, 3), `${where}: level`);
    const mods = g.mods as string[];
    say(Array.isArray(mods) && mods.every((m) => MOD_IDS.includes(m)), `${where}: mods unbekannt`);
    const slots = (mods ?? []).map((m) => modDef(m)?.slot);
    say(new Set(slots).size === slots.length, `${where}: zwei Mutationen in einem Platz`);
    say(g.variant === null || (VARIANT_SPECIES.includes(g.sp as Species) && ['hypnose', 'blutung', 'elite'].includes(g.variant as string)), `${where}: variante`);
    for (const k of ['hpMul', 'dmgMul', 'sizeMul', 'xpMul']) say(isNum(g[k], 0.25, 4), `${where}: ${k}`);
  };
  for (const e of s.encounters ?? []) {
    const w = `Begegnung ${e.id}`;
    say(isText(e.id, LIMITS.id) && !encIds.has(e.id), `${w}: id doppelt/leer`); encIds.add(e.id);
    say(isText(e.name, LIMITS.name) && isText(e.text, LIMITS.text, true), `${w}: text`);
    say(typeof e.on === 'boolean' && isNum(e.weight, 0, 100) && isInt(e.perEnemy, 0, 3), `${w}: on/weight/perEnemy`);
    say(Array.isArray(e.enemies) && e.enemies.length <= LIMITS.encounterEnemies && e.enemies.every((q) => SPECIES_IDS.includes(q.sp) && isInt(q.n, 1, 8) && isInt(q.level, 1, 3)), `${w}: gegner`);
    say(Array.isArray(e.mutations) && e.mutations.every((m) => MOD_IDS.includes(m)) && new Set(e.mutations).size === e.mutations.length, `${w}: mutationen`);
    if (e.guardian !== null) leader(e.guardian as unknown as Record<string, unknown>, `${w} Anführer`);
  }
  for (const [key, m] of Object.entries(s.maps ?? {})) {
    say(m.id === key && isText(m.name, LIMITS.name), `Karte ${key}: id/name`);
    say(Array.isArray(m.stages) && m.stages.length >= 1 && m.stages.length <= LIMITS.stages, `Karte ${key}: stufen`);
    say((m.stages ?? []).some((st) => stageSize(st) > 0), `Karte ${key}: keine Stufe mit Gegner`);
    say(Array.isArray(m.finale?.swarm) && m.finale.swarm.length <= LIMITS.swarm && m.finale.swarm.every((sp) => SPECIES_IDS.includes(sp)) && isInt(m.finale.level, 1, 3), `Karte ${key}: finale`);
    const stIds = new Set<string>();
    for (const st of m.stages ?? []) {
      const w = `Stufe ${key}/${st.id}`;
      say(isText(st.id, LIMITS.id) && !stIds.has(st.id) && isText(st.name, LIMITS.name), `${w}: id/name`); stIds.add(st.id);
      say(st.groups.length <= LIMITS.groups && st.groups.every((g) => g.list.length >= 1 && g.list.length <= LIMITS.groupSize && g.list.every((sp) => SPECIES_IDS.includes(sp)) && isInt(g.level, 1, 3) && walkable(g.x, g.z, 0.6)), `${w}: gruppen`);
      say(st.guardians.length <= LIMITS.guardians, `${w}: zu viele Wächter`);
      for (const g of st.guardians) { leader(g as unknown as Record<string, unknown>, `${w} Wächter ${g.id}`); say(walkable(g.x, g.z, 0.4), `${w} Wächter ${g.id}: Ort (${g.x}, ${g.z}) nicht begehbar`); }
      say(typeof st.after?.on === 'boolean' && Array.isArray(st.after.pool) && new Set(st.after.pool).size === st.after.pool.length, `${w}: after`);
    }
  }
  for (const m of Object.values(s.maps ?? {})) for (const st of m.stages ?? []) say(st.after.pool.every((id) => encIds.has(id)), `Stufe ${st.id}: Pool mit unbekannter id`);
  return out;
}

// ---------------------------------------------------------------- (a) the factory
{
  const p = problems(FACTORY);
  ok(!p.length, `Werk ist gültig${p.length ? ': ' + p.join('; ') : ''}`);
  ok(sameSet(sanitize(FACTORY), FACTORY) && sameSet(sanitize(JSON.stringify(FACTORY)), FACTORY), 'sanitize(Werk) = Werk (auch als JSON-Text)');
  const moos = FACTORY.maps.moosmond;
  const sizes = moos.stages.map(stageSize);
  ok(moos.stages.length === 3 && moos.stages.map((s) => s.name).join('|') === 'Landung|Pilzfeld|Herz des Feldes' && moos.stages[0].after.on && moos.stages[1].after.on && !moos.stages[2].after.on, `Werk: drei Stufen (${moos.stages.map((s, i) => `${s.name} ${sizes[i]}`).join(', ')}), nach 1 und 2 eine Begegnung`);
  const levels = moos.stages.map((s) => [...new Set(s.groups.map((g) => g.level))].join());
  ok(levels.join('|') === '1|2|3' && moos.stages.reduce((n, s) => n + s.groups.length, 0) === 8, 'Werk: die acht Gruppen von vorher, Stufe 1 Level 1, Stufe 2 Level 2, Stufe 3 Level 3');
  const guards = moos.stages.flatMap((s, i) => s.guardians.map((g) => ({ ...g, stage: i })));
  ok(guards.length >= 2 && guards.some((g) => g.stage === 1 && g.sp === 'panzer' && g.mods.includes('helm') && g.mods.includes('stacheln') && g.mods.includes('saugfuesse')) && guards.some((g) => g.stage === 2 && g.sp === 'nippel' && g.variant === 'elite' && g.mods.includes('hypnoblick')),
    `Werk: Wächter ${guards.map((g) => `${g.name} (Stufe ${g.stage + 1}, ${BASE_SPECIES[g.sp].name})`).join(', ')}`);
  ok(guards.every((g) => Math.hypot(g.x - LANDING.x, g.z - LANDING.z) > 6), `Wächter weit genug von der Landung (${guards.map((g) => Math.hypot(g.x - LANDING.x, g.z - LANDING.z).toFixed(1)).join(', ')})`);
  ok(FACTORY.encounters.length >= 3 && FACTORY.encounters.every((e) => e.on && e.weight > 0 && e.enemies.length && e.mutations.length), `Werk: ${FACTORY.encounters.length} Begegnungen (${FACTORY.encounters.map((e) => e.name).join(', ')})`);
  let frozen = false; try { (FACTORY.maps.moosmond.stages as unknown[]).push(1); } catch { frozen = true; }
  ok(frozen && FACTORY.maps.moosmond.stages.length === 3, 'Werk ist eingefroren (niemand kann es aus Versehen ändern)');
}

// ---------------------------------------------------------------- (b) fuzz: 500 broken inputs
{
  const r = rng(1234);
  const pick = <T>(l: readonly T[]): T => l[Math.floor(r() * l.length)];
  const junk = (): unknown => pick<() => unknown>([
    () => null, () => undefined, () => NaN, () => Infinity, () => -Infinity, () => 1e12, () => -1e12, () => -1, () => 0, () => 0.5, () => 2.5, () => 7,
    () => '', () => 'drache', () => '<img src=x onerror=alert(1)>', () => 'a'.repeat(500), () => '\u0000\u0007x', () => true, () => false, () => [], () => {}, () => [1, 'x', null],
    () => ({ x: 'nope' }), () => 'zwick', () => 'nippel', () => 'helm', () => 'hypnoblick', () => 'elite', () => ['helm', 'augen', 'hoerner', 'stacheln', 'quatsch'],
    () => ['zwick', 'drache', 3, null], () => POND_SPOT.x, () => -4.7, () => -0.5, () => ({ on: 'ja', pool: ['quatsch', 'giftnest', 'giftnest'] }),
    () => Object.create(null), () => JSON.stringify(FACTORY).slice(0, 80),
  ])();
  const POND_SPOT = { x: weit(-4.7), z: weit(-0.5) };
  /** set junk at random places of a copy of the factory, delete things, double ids, move places into the pond */
  const wreck = (): unknown => {
    const s = factorySet() as unknown as Record<string, unknown>;
    const n = 1 + Math.floor(r() * 12);
    for (let i = 0; i < n; i++) {
      // walk down to a random container
      let node: unknown = s;
      for (let d = 0; d < 6 && node && typeof node === 'object'; d++) {
        const keys = Object.keys(node as object);
        if (!keys.length || r() < 0.22) break;
        const next = (node as Record<string, unknown>)[pick(keys)];
        if (!next || typeof next !== 'object') break;
        node = next;
      }
      if (!node || typeof node !== 'object') continue;
      const o = node as Record<string, unknown>, keys = Object.keys(o);
      const k = keys.length ? pick(keys) : 'x';
      const what = r();
      if (what < 0.5) o[k] = junk();
      else if (what < 0.62) delete o[k];
      else if (what < 0.74 && Array.isArray(o)) { if (o.length) o.push(JSON.parse(JSON.stringify(o[0] ?? null))); }
      else if (what < 0.84 && 'x' in o) { o.x = POND_SPOT.x + (r() - 0.5); o.z = POND_SPOT.z + (r() - 0.5); }
      else if (what < 0.9 && Array.isArray(o)) o.length = 0;
      else if (what < 0.95) o[k] = (s as Record<string, unknown>).maps;
      else o.stages = [];
    }
    return s;
  };
  const inputs: unknown[] = [null, undefined, 0, NaN, '', '{', 'null', '[]', '{"maps":5}', '"moosmond"', [], [FACTORY], true, Symbol.for('x') as unknown, () => 1,
    { maps: {} }, { maps: { moosmond: { stages: [] } } }, { maps: { moosmond: { stages: [{ groups: [], guardians: [] }] } } },
    { maps: { moosmond: { stages: [{ groups: [{ x: -4.7, z: -0.5, list: ['zwick'], level: 9 }] }] } }, encounters: 'x' },
    { maps: { moosmond: null, mars: { stages: [{ groups: [{ x: 99, z: -99, list: ['falter'] }] }] } } },
    { encounters: [{ id: 'a' }, { id: 'a' }, { id: 'A' }, { enemies: [{ sp: 'drache', n: 99 }] }] },
    JSON.stringify({ maps: { moosmond: { stages: [{ id: 's', guardians: [{ sp: 'nippel', x: 0, z: 4.5, mods: ['helm', 'augen'], variant: 'kaiser', hpMul: 1e9 }] }] } } })];
  // a wrecked copy may point to itself (a stage that holds the maps): as text it is then simply broken
  const text = (v: unknown) => { try { return JSON.stringify(v) ?? ''; } catch { return '{"maps":'; } };
  while (inputs.length < 500) {
    const k = r();
    if (k < 0.7) inputs.push(wreck());
    else if (k < 0.85) inputs.push(text(wreck()));
    else if (k < 0.92) inputs.push(text(wreck()).slice(0, Math.floor(r() * 400)));
    else inputs.push(junk());
  }
  let threw = 0, invalid = 0, unstable = 0, moved = 0;
  const firstBad: string[] = [];
  for (const raw of inputs) {
    let out: EncounterSet;
    try { out = sanitize(raw); } catch (err) { threw++; firstBad.push(`wirft: ${String(err)}`); continue; }
    const p = problems(out);
    if (p.length) { invalid++; if (firstBad.length < 4) firstBad.push(p.slice(0, 3).join('; ')); }
    if (!sameSet(sanitize(out), out)) unstable++;
    for (const st of out.maps.moosmond.stages) for (const g of [...st.groups, ...st.guardians]) if (Math.hypot(g.x - POND_SPOT.x, g.z - POND_SPOT.z) < 3.43) moved++;
  }
  ok(threw === 0, `Fuzz: ${inputs.length} kaputte Eingaben, sanitize wirft nie (${threw}×)`);
  ok(invalid === 0, `Fuzz: Ergebnis immer gültig (${invalid} ungültig)${firstBad.length ? ' – ' + firstBad.join(' | ') : ''}`);
  ok(unstable === 0, `Fuzz: zweimal bereinigt = einmal bereinigt (${unstable} Abweichungen)`);
  ok(moved === 0, 'Fuzz: kein Ort bleibt im Teich');
  const x = sanitize({ maps: { moosmond: { stages: [{ id: 'a', guardians: [{ id: 'w', sp: 'zwick', x: -4.7, z: -0.5, mods: ['augen', 'helm', 'hypnoblick', 'wut', 'nix'], variant: 'elite', hpMul: 99, dmgMul: -3, sizeMul: NaN }] }] } }, encounters: [] });
  const g = x.maps.moosmond.stages[0].guardians[0];
  ok(!!g && g.mods.join() === 'augen,hypnoblick' && g.variant === null && g.hpMul === 4 && g.dmgMul === 0.25 && g.sizeMul === 1 && walkable(g.x, g.z, 0.4),
    `Einzelfall: Mutation je Platz nur eine (${g?.mods.join(', ')}), Variante nur beim Nippelzwicker, Faktoren begrenzt, aus dem Teich nach (${g?.x}, ${g?.z})`);
  const y = sanitize({ ...factorySet(), encounters: [{ ...FACTORY.encounters[0], id: 'doppelt' }, { ...FACTORY.encounters[1], id: 'doppelt' }], maps: { moosmond: { ...factorySet().maps.moosmond, stages: factorySet().maps.moosmond.stages.map((s) => ({ ...s, after: { on: true, pool: ['doppelt', 'gibtsnicht', 'doppelt'] } })) } } });
  ok(y.encounters.length === 2 && y.encounters[0].id !== y.encounters[1].id && y.maps.moosmond.stages.every((s) => s.after.pool.join() === 'doppelt'), `doppelte ids werden umbenannt (${y.encounters.map((e) => e.id).join(', ')}), Pools ohne Unbekannte und Doppelte`);
  const z = sanitize({ maps: { moosmond: { stages: [{ groups: [] }, { groups: [{ list: ['drache'] }] }] } } });
  ok(z.maps.moosmond.stages.some((s) => stageSize(s) > 0), 'lauter leere Stufen → die Stufen aus dem Werk');
}

// ---------------------------------------------------------------- (c) whole runs
/** a random but valid set (then cleaned): 1–4 stages, groups and guardians anywhere (also in the pond), random changes and factors */
function randomSet(seed: number): EncounterSet {
  const r = rng(seed);
  const pick = <T>(l: readonly T[]): T => l[Math.floor(r() * l.length)];
  const sp = () => pick(SPECIES_IDS) as Species;
  const lvl = () => 1 + Math.floor(r() * 3);
  const stages = Array.from({ length: 1 + Math.floor(r() * 4) }, (_, i) => ({
    id: `s${i}`, name: `Zufall ${i + 1}`,
    groups: Array.from({ length: Math.floor(r() * 4) }, () => ({ x: (r() - 0.5) * 34, z: (r() - 0.5) * 42, list: Array.from({ length: 1 + Math.floor(r() * 4) }, sp), level: lvl() })),
    guardians: Array.from({ length: Math.floor(r() * 3) }, (_, k) => ({
      id: `w${i}-${k}`, name: `Wächter ${i}-${k}`, sp: sp(), x: (r() - 0.5) * 34, z: (r() - 0.5) * 42, level: lvl(),
      mods: Array.from({ length: Math.floor(r() * 5) }, () => pick(MOD_IDS)), variant: pick([null, 'hypnose', 'blutung', 'elite']),
      hpMul: 0.25 + r() * 2.75, dmgMul: 0.25 + r() * 1.75, sizeMul: 0.25 + r() * 2, xpMul: 0.25 + r() * 3.75,
    })),
    after: { on: r() < 0.6, pool: [] as string[] },
  }));
  // the pool: the factory's, or random ones (off, weight 0, without enemies, odd changes, a leader now and then), every fifth set all off
  const encounters = r() < 0.3 ? copyOf(FACTORY.encounters) : Array.from({ length: Math.floor(r() * 5) }, (_, k) => ({
    id: `b${k}`, name: `Begegnung ${k}`, text: '', on: r() < 0.8, weight: pick([0, 0, 5, 30, 100]),
    enemies: Array.from({ length: Math.floor(r() * 4) }, () => ({ sp: sp(), n: 1 + Math.floor(r() * 4), level: lvl() })),
    mutations: Array.from({ length: Math.floor(r() * 6) }, () => pick(MOD_IDS)), perEnemy: Math.floor(r() * 4),
    guardian: r() < 0.35 ? {
      id: `a${k}`, name: `Anführer ${k}`, text: '', sp: sp(), level: lvl(), mods: Array.from({ length: Math.floor(r() * 4) }, () => pick(MOD_IDS)),
      variant: pick([null, 'hypnose', 'elite']), hpMul: 0.5 + r() * 2, dmgMul: 0.5 + r(), sizeMul: 0.6 + r(), xpMul: 1 + r(),
    } : null,
  }));
  if (seed % 5 === 0) for (const e of encounters) e.on = false;
  const ids = encounters.map((e) => e.id);
  // pools: empty (= all), a few of them, or names that do not exist
  for (const s of stages) { const k = r(); s.after.pool = k < 0.5 ? [] : k < 0.85 ? ids.filter(() => r() < 0.5) : ['gibtsnicht']; }
  return sanitize({ version: 1, maps: { moosmond: { id: 'moosmond', name: 'Zufall', stages, finale: { swarm: Array.from({ length: Math.floor(r() * 9) }, sp), level: lvl() } } }, encounters });
}
const copyOf = <T,>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

/** after stage i an encounter can come (on, pool not empty of what may come) – `pickEncounter` is null only when nothing can, whatever the dice */
const canMeet = (set: EncounterSet, i: number) => pickEncounter(set, 'moosmond', i, () => 0) !== null;
/** how many random changes one enemy of `enc` gets: `perEnemy`, but never more than the slots its list covers */
const wantMods = (enc: EncounterDef) => Math.min(enc.perEnemy, new Set(enc.mutations.map((m) => modDef(m)!.slot)).size);
interface Met { after: number; id: string; n: number; wave: number; spawned: number; remaining: number; expect: number; sig: string[]; /** Gespräch 5: set mutants in it */ setN?: number }

interface Run {
  over: string; time: number; nan: boolean; reached: number[]; stageCount: number; misplaced: string[]; guardians: number; swarm: boolean; win: boolean;
  /** the encounters between stages: which came, what each enemy wore, what was wrong with it */
  met: Met[]; ended: number; encBad: string[]; kills: number; total: number; leaders: number; mutants: number;
  /** Gespräch 5: set mutants that came */
  setMutants: number;
}
function play(set: EncounterSet, seed: number): Run {
  // Gespräch 10: Lauf „mit Hilfe“ – das Werk mit Heilen und Teilen an (helpBlob), dazu die Spezialfähigkeit des Helden, sobald bereit
  const sim = new Sim(seed, { set, blob: helpBlob() });
  const map = mapOf(sim.set, 'moosmond');
  const placeOf = new Map(map.stages.flatMap((s, i) => s.guardians.map((g) => [g.id, { i, x: g.x, z: g.z }] as const)));
  const misplaced: string[] = [];
  let guardians = 0;
  const met: Met[] = [], encBad: string[] = [];
  let ended = 0, leaders = 0, mutants = 0, setMutants = 0;
  /** one of an encounter's enemies came: count it and look at what it wears */
  const mutant = (e: Enemy) => {
    const cur = met[met.length - 1];
    if (!cur || e.wave !== cur.wave || e.mini || e.dummy) return;
    cur.spawned++;
    const enc = sim.set.encounters.find((q) => q.id === cur.id)!;
    const own = SPECIES[e.sp].mods ?? [];
    const worn = e.def.mods ?? [];
    const slots = worn.map((m) => modDef(m)!.slot);
    if (new Set(slots).size !== slots.length) encBad.push(`${enc.name}: zwei Mutationen in einem Platz (${worn.join()})`);
    if (e.unique?.lead) {
      leaders++;
      if (worn.join() !== mergeMods(own, enc.guardian!.mods).join()) encBad.push(`${enc.name}: Anführer trägt ${worn.join()} statt ${mergeMods(own, enc.guardian!.mods).join()}`);
      cur.sig.push(`★${e.sp}:${worn.join('+')}`);
      return;
    }
    // Gespräch 5: a set mutant wears exactly one allowed set, the whole of it (nothing of the species underneath), at most one per encounter
    if (e.unique?.set) {
      setMutants++;
      cur.setN = (cur.setN ?? 0) + 1;
      const sm = enc.setMutant, set = setById(e.unique.set.id);
      if (!sm.on || !(sm.chance > 0)) encBad.push(`${enc.name}: Set-Mutant, obwohl aus`);
      if (!set || (sm.sets.length && !sm.sets.includes(set.id))) encBad.push(`${enc.name}: Set ${e.unique.set.id} nicht erlaubt (${sm.sets.join() || 'alle'})`);
      if (set && (worn.join() !== set.mods.join() || !e.tune?.whole)) encBad.push(`${enc.name}: Set-Mutant trägt ${worn.join()} statt ${set.mods.join()}`);
      if (set && e.unique.name !== mutantName(set, e.sp)) encBad.push(`${enc.name}: Set-Mutant heißt ${e.unique.name}`);
      if (cur.setN > 1) encBad.push(`${enc.name}: ${cur.setN} Set-Mutanten in einer Begegnung`);
      cur.sig.push(`◆${e.sp}:${worn.join('+')}`);
      return;
    }
    const rolled = e.tune?.mods ?? [];
    if (rolled.length) mutants++;
    if (!rolled.every((m) => enc.mutations.includes(m))) encBad.push(`${enc.name}: ${rolled.join()} nicht alle erlaubt (${enc.mutations.join()})`);
    if (rolled.length !== wantMods(enc)) encBad.push(`${enc.name}: ${rolled.length} Mutationen statt ${wantMods(enc)}`);
    if (worn.join() !== mergeMods(own, rolled).join() || !worn.every((m) => enc.mutations.includes(m) || own.includes(m))) encBad.push(`${enc.name}: trägt ${worn.join()} (Art ${own.join()}, gewürfelt ${rolled.join()})`);
    if (!enc.enemies.some((q) => q.sp === e.sp && q.level === e.level)) encBad.push(`${enc.name}: ${e.sp} Level ${e.level} gehört nicht dazu`);
    cur.sig.push(`${e.sp}:${rolled.join('+')}`);
  };
  const seen = (e: Enemy) => {
    if (e.poi || !e.unique || e.unique.lead || e.unique.set) return;
    guardians++;
    const at = placeOf.get(e.unique.id);
    if (!at || at.i !== sim.stage || Math.hypot(e.x - at.x, e.z - at.z) > 1.2) misplaced.push(`${e.unique.name}: Stufe ${sim.stage + 1} statt ${at ? at.i + 1 : '?'}, ${Math.hypot(e.x - (at?.x ?? 0), e.z - (at?.z ?? 0)).toFixed(2)} vom Ort`);
  };
  sim.enemies.forEach(seen);
  const reached = [0];
  let swarm = false, nan = false;
  const dt = 1 / 60;
  let t = 0;
  while (!sim.over && t < 20 * 60) {
    sim.step(dt); t += dt;
    for (const ev of sim.events.splice(0)) {
      if (ev.e === 'stage') reached.push(ev.index);
      if (ev.e === 'swarm') swarm = true;
      if (ev.e === 'spawn') { const e = sim.enemies.find((q) => q.id === ev.id); if (e) { seen(e); mutant(e); } }
      if (ev.e === 'encounter') {
        const later = map.stages.slice(ev.after + 1).reduce((n, s) => n + stageSize(s), 0) + map.finale.swarm.length;
        met.push({ after: ev.after, id: ev.id, n: ev.n, wave: sim.wave, spawned: 0, remaining: sim.remaining, expect: ev.n + later, sig: [ev.id] });
      }
      if (ev.e === 'encounterEnd') ended++;
    }
    if (sim.pending > 0 && !sim.encore) { const o = sim.offers()[0]; sim.choose(o); sim.startEncore(o.kind === 'wert' ? 'tackle' : o.part); }
    const b = sim.main;
    if (b.hp / b.max < 0.5) sim.heal();
    if (sim.enemies.filter((e) => e.alive && e.aggro).length >= 3) sim.split();
    if (sim.specialReady) sim.useSpecial();
    if (sim.enemies.some((e) => !Number.isFinite(e.hp) || !Number.isFinite(e.x) || !Number.isFinite(e.z)) || sim.blobs.some((q) => !Number.isFinite(q.hp) || !Number.isFinite(q.x) || !Number.isFinite(q.z))) { nan = true; break; }
  }
  return { over: sim.over ?? 'HÄNGT', time: sim.time, nan, reached, stageCount: map.stages.length, misplaced, guardians, swarm, win: sim.over === 'win', met, ended, encBad, kills: sim.kills - sim.poiKills, total: sim.total, leaders, mutants, setMutants };
}
{
  for (const [label, makeSet] of [['Werk', () => factorySet()], ['Zufall', (s: number) => randomSet(s * 7919)]] as const) {
    const runs: Run[] = [];
    for (let seed = 1; seed <= 30; seed++) runs.push(play(makeSet(seed), seed));
    const ended = runs.filter((q) => q.over === 'win' || q.over === 'lose').length;
    const wins = runs.filter((q) => q.win);
    const nan = runs.filter((q) => q.nan).length;
    // a won run went through every stage that has enemies, in order, and the finale (if it has a swarm)
    const missing = runs.map((q, i) => {
      if (!q.win) return '';
      const set = makeSet(i + 1), m = mapOf(set, 'moosmond');
      const want = m.stages.map((s, k) => (k === 0 || stageSize(s) > 0 ? k : -1)).filter((k) => k >= 0);
      const okOrder = JSON.stringify(q.reached) === JSON.stringify(want);
      return okOrder && (q.swarm || !m.finale.swarm.length) ? '' : `Seed ${i + 1}: ${q.reached.join(',')} statt ${want.join(',')}${q.swarm ? '' : ' ohne Schwarm'}`;
    }).filter(Boolean);
    const misplaced = runs.flatMap((q) => q.misplaced);
    const guards = runs.reduce((n, q) => n + q.guardians, 0);
    const times = wins.map((q) => q.time).sort((a, b) => a - b);
    ok(ended === runs.length, `${label}: ${ended}/${runs.length} Läufe enden (Sieg ${wins.length}, verloren ${runs.filter((q) => q.over === 'lose').length}${ended < runs.length ? ', HÄNGT: ' + runs.map((q, i) => (q.over === 'HÄNGT' ? i + 1 : 0)).filter(Boolean).join(',') : ''})`);
    ok(nan === 0, `${label}: keine NaN bei Leben und Orten`);
    ok(!missing.length, `${label}: jeder Sieg ging durch jede Stufe der Reihe nach${missing.length ? ' – ' + missing.slice(0, 3).join(' | ') : ''}`);
    ok(!misplaced.length && guards > 0, `${label}: ${guards} Wächter erschienen, jeder in seiner Stufe an seinem Ort${misplaced.length ? ' – ' + misplaced.slice(0, 3).join(' | ') : ''}`);
    if (label === 'Werk') ok(wins.length >= 27, `Werk: Siegquote ${wins.length}/30 mit Heilen, Teilen und Spezial, Dauer ${times[0]?.toFixed(0)}–${times[times.length - 1]?.toFixed(0)} s (Mitte ${times[Math.floor(times.length / 2)]?.toFixed(0)} s)`);
    else console.log(`· Zufall: Siegquote ${wins.length}/30, Dauer der Siege ${times[0]?.toFixed(0) ?? '–'}–${times[times.length - 1]?.toFixed(0) ?? '–'} s`);

    // the encounters between stages: after each stage with after.on that can draw one exactly one (in order), none elsewhere
    const wrongMeet = runs.map((q, i) => {
      const set = sanitize(makeSet(i + 1)), m = mapOf(set, 'moosmond');
      const can = m.stages.map((_, k) => k).filter((k) => canMeet(set, k));
      const got = q.met.map((x) => x.after);
      const inOrder = got.every((k, j) => can.includes(k) && (j === 0 || k > got[j - 1]));
      // a won run cleared every stage: all of them; a lost one those it got past
      const want = q.win ? can : can.filter((k) => k < Math.max(...q.reached));
      return inOrder && want.every((k) => got.includes(k)) ? '' : `Seed ${i + 1}: nach Stufe ${got.map((k) => k + 1).join(',') || '–'} statt ${want.map((k) => k + 1).join(',') || '–'}`;
    }).filter(Boolean);
    const met = runs.flatMap((q) => q.met);
    const kinds = new Map<string, number>();
    for (const x of met) kinds.set(x.id, (kinds.get(x.id) ?? 0) + 1);
    ok(!wrongMeet.length && met.length > 0, `${label}: ${met.length} Begegnungen, nach jeder Stufe mit „danach Begegnung“ genau eine, der Reihe nach (${[...kinds].map(([k, v]) => `${k} ${v}`).join(', ')})${wrongMeet.length ? ' – ' + wrongMeet.slice(0, 3).join(' | ') : ''}`);
    const encBad = runs.flatMap((q) => q.encBad);
    const mutants = runs.reduce((n, q) => n + q.mutants, 0), leaders = runs.reduce((n, q) => n + q.leaders, 0);
    const setMutants = runs.reduce((n, q) => n + q.setMutants, 0);
    ok(!encBad.length && mutants > 0, `${label}: ${mutants} mutierte Gegner (${leaders} Anführer, ${setMutants} Set-Mutanten) – nur erlaubte Mutationen plus die der Art, eine je Platz, so viele wie verlangt; Set-Mutanten tragen genau ein erlaubtes Set, höchstens einer je Begegnung${encBad.length ? ' – ' + encBad.slice(0, 3).join(' | ') : ''}`);
    const short = runs.flatMap((q, i) => q.met.filter((x, j) => (q.win || j < q.met.length - 1) && x.spawned !== x.n).map((x) => `Seed ${i + 1} ${x.id}: ${x.spawned}/${x.n}`));
    const count = runs.flatMap((q, i) => q.met.filter((x) => x.remaining !== x.expect).map((x) => `Seed ${i + 1} ${x.id}: Rest ${x.remaining} statt ${x.expect}`));
    const tally = runs.map((q, i) => (q.win && q.kills !== q.total ? `Seed ${i + 1}: ${q.kills} besiegt, ${q.total} gezählt` : '')).filter(Boolean);
    const unended = runs.map((q, i) => (q.win && q.ended !== q.met.length ? `Seed ${i + 1}: ${q.ended}/${q.met.length} beendet` : '')).filter(Boolean);
    ok(!short.length && !count.length && !tally.length && !unended.length, `${label}: Anzahl stimmt – jede Begegnung bringt alle ihre Gegner, „noch übrig“ zählt sie mit, ein Sieg hat genau „insgesamt“ besiegt, jede endet mit „encounterEnd“${[...short, ...count, ...tally, ...unended].slice(0, 3).map((s) => ' – ' + s).join('')}`);
    if (label === 'Zufall') {
      const sets = runs.map((_, i) => sanitize(makeSet(i + 1)));
      const stagesOn = sets.flatMap((s) => mapOf(s, 'moosmond').stages.map((st, k) => ({ s, st, k })).filter((x) => x.st.after.on));
      const dead = stagesOn.filter((x) => !canMeet(x.s, x.k)).length;
      const zero = sets.filter((s) => s.encounters.some((e) => e.weight === 0)).length, emptyPool = stagesOn.filter((x) => !x.st.after.pool.length).length;
      ok(dead > 0 && zero > 0 && emptyPool > 0, `Zufall deckt ab: ${dead} Stufen mit „danach Begegnung“ ohne aktive Begegnung (gehen direkt weiter), ${zero} Sets mit Gewicht 0, ${emptyPool} leere Pools (= alle)`);
    }
  }
}

// ---------------------------------------------------------------- (c2) the same seed brings the same encounter with the same changes
{
  const sigs = (seed: number) => play(factorySet(), seed).met.map((x) => x.sig.join(' '));
  const same = [1, 2, 3, 4, 5].every((s) => JSON.stringify(sigs(s)) === JSON.stringify(sigs(s)));
  const first = new Set(Array.from({ length: 12 }, (_, i) => new Sim(i + 1)).map((sim) => {
    // straight to the first encounter: beat stage 1 by hand
    for (let k = 0; k < 4000 && !sim.encounter; k++) { for (const e of sim.enemies) if (!e.dummy) e.alive = false; sim.step(1 / 60); }
    for (let k = 0; k < 300; k++) sim.step(1 / 60);
    return `${sim.encounter?.id}|${sim.enemies.map((e) => `${e.sp}:${e.tune?.mods.join('+') ?? ''}`).join(' ')}`;
  }));
  ok(same && first.size > 3, `gleicher Seed → gleiche Begegnungen mit gleichen Mutationen (5 Seeds zweimal); 12 Seeds geben ${first.size} verschiedene erste Begegnungen`);
}

// ---------------------------------------------------------------- (d) the draw
{
  const r = rng(99);
  const enc = (id: string, on: boolean, weight: number): EncounterDef => ({ id, name: id, text: '', on, weight, enemies: [{ sp: 'zwick', n: 2, level: 2 }], mutations: ['helm'], perEnemy: 1, guardian: null });
  const base = factorySet();
  base.encounters = [enc('null', true, 0), enc('aus', false, 50), enc('ja', true, 10), { ...enc('leer', true, 40), enemies: [] }];
  base.maps.moosmond.stages[0].after = { on: true, pool: [] };
  const set = sanitize(base);
  const got = new Map<string, number>();
  for (let i = 0; i < 3000; i++) { const e = pickEncounter(set, 'moosmond', 0, r); got.set(e?.id ?? 'null!', (got.get(e?.id ?? 'null!') ?? 0) + 1); }
  ok(got.size === 1 && got.get('ja') === 3000, `Gewicht 0, aus und ohne Gegner werden nie gezogen (${[...got].map(([k, v]) => `${k} ${v}`).join(', ')})`);
  const none = sanitize({ ...base, encounters: [enc('null', true, 0), enc('aus', false, 50)] });
  let threw = false, results: unknown[] = [];
  try { results = [pickEncounter(none, 'moosmond', 0, r), pickEncounter(set, 'moosmond', 2, r), pickEncounter(set, 'moosmond', 99, r), pickEncounter(set, 'moosmond', -1, r), pickEncounter(sanitize({ ...base, encounters: [] }), 'moosmond', 0, r)]; } catch { threw = true; }
  ok(!threw && results.every((q) => q === null), 'leerer Pool, Stufe ohne Begegnung, unbekannte Stufe → null ohne Fehler');
  ok(pickEncounter(set, 'mars', 0, r)?.id === 'ja' && pickEncounter(set, 'moosmond', 0, () => 0.9999999)?.id === 'ja' && pickEncounter(set, 'moosmond', 0, () => NaN) !== undefined, 'unbekannte Karte spielt Gebiet 1, Randwerte des Zufalls gehen');
  const pooled = factorySet(); pooled.maps.moosmond.stages[1].after = { on: true, pool: ['giftnest', 'panzerkolonne'] };
  const ps = sanitize(pooled), pc = new Map<string, number>();
  for (let i = 0; i < 4000; i++) { const e = pickEncounter(ps, 'moosmond', 1, r)!; pc.set(e.id, (pc.get(e.id) ?? 0) + 1); }
  ok([...pc.keys()].sort().join() === 'giftnest,panzerkolonne' && Math.abs(pc.get('giftnest')! / 4000 - 25 / 45) < 0.04, `Pool der Stufe gilt, nach Gewicht gezogen (Giftnest ${pc.get('giftnest')}, Panzerkolonne ${pc.get('panzerkolonne')}; erwartet 56 % / 44 %)`);
  const fc = new Map<string, number>();
  for (let i = 0; i < 20000; i++) { const e = pickEncounter(FACTORY as EncounterSet, 'moosmond', 0, r)!; fc.set(e.id, (fc.get(e.id) ?? 0) + 1); }
  const sum = FACTORY.encounters.reduce((n, e) => n + e.weight, 0);
  ok(FACTORY.encounters.every((e) => Math.abs((fc.get(e.id) ?? 0) / 20000 - e.weight / sum) < 0.02), `Werk-Pool nach Gewicht: ${FACTORY.encounters.map((e) => `${e.name} ${((fc.get(e.id) ?? 0) / 200).toFixed(1)} %`).join(', ')}`);
  // mutations
  let wrong = 0, most = 0;
  const all = { mutations: MODS.map((m) => m.id), perEnemy: 3 };
  for (let i = 0; i < 3000; i++) {
    const m = rollMutations(all, r);
    const slots = m.map((id) => modDef(id)!.slot);
    most = Math.max(most, m.length);
    if (m.length !== 3 || new Set(slots).size !== slots.length || !m.every((id) => all.mutations.includes(id))) wrong++;
  }
  ok(wrong === 0 && most === 3, 'Mutationen: genau so viele wie verlangt, aus der Liste, höchstens eine je Platz (3000 Würfe)');
  const head = rollMutations({ mutations: ['hoerner', 'augen', 'helm'], perEnemy: 3 }, r);
  ok(head.length === 1 && modDef(head[0])!.slot === 'kopf', `nur Kopf-Mutationen erlaubt, 3 verlangt → eine (${head.join()})`);
  ok(rollMutations({ mutations: [], perEnemy: 3 }, r).length === 0 && rollMutations({ mutations: ['helm', 'gift'], perEnemy: 0 }, r).length === 0 && rollMutations({ mutations: ['quatsch' as ModId, 'helm'], perEnemy: 2 }, r).join() === 'helm', 'leere Liste / 0 je Gegner / unbekannte id → nichts davon');
  const seenMods = new Set<string>();
  for (let i = 0; i < 400; i++) for (const id of rollMutations(FACTORY.encounters[0], r)) seenMods.add(id);
  ok(seenMods.size === FACTORY.encounters[0].mutations.length, `Mutierte Jäger: jede erlaubte Mutation kommt vor (${[...seenMods].join(', ')})`);
  ok(mergeMods(['hypnoaugen', 'nippelbauch', 'zwickhand', 'minifuesse', 'hypnoblick'], ['helm', 'flink']).join() === 'helm,nippelbauch,zwickhand,flink,hypnoblick', 'mergeMods: eigene Mutation ersetzt den Platz der Art, Reihenfolge der Plätze');
}

// ---------------------------------------------------------------- storage
{
  const st = mem();
  ok(sameSet(loadEncounters(st), FACTORY) && isFactorySet(), 'ohne Speicher: Werk');
  let calls = 0; const stop = onEncounters(() => calls++);
  updateEncounters((d) => { d.encounters[0].weight = 77; d.maps.moosmond.stages[1].guardians[0].x = -4.7; d.maps.moosmond.stages[1].guardians[0].z = -0.5; });
  const saved = st.m.get(ENCOUNTER_KEY);
  ok(!!saved && currentSet().encounters[0].weight === 77 && calls === 1 && !isFactorySet(), 'updateEncounters: ändert, bereinigt, speichert, meldet');
  ok(walkable(currentSet().maps.moosmond.stages[1].guardians[0].x, currentSet().maps.moosmond.stages[1].guardians[0].z, 0.5), 'ein Ort im Teich wird beim Speichern auf festen Boden geschoben');
  ok(sameSet(loadEncounters(st), currentSet()) && currentSet().encounters[0].weight === 77, 'gespeichert → neu geladen: gleich');
  st.m.set(ENCOUNTER_KEY, '{kaputt'); ok(sameSet(loadEncounters(st), FACTORY), 'kaputter Speicher → Werk');
  st.m.set(ENCOUNTER_KEY, JSON.stringify({ maps: { moosmond: { stages: 'x' } }, encounters: [{ id: 'eigene', enemies: [{ sp: 'falter', n: 3 }] }] }));
  const mixed = loadEncounters(st);
  ok(!problems(mixed).length && mixed.encounters.length === 1 && mixed.encounters[0].id === 'eigene' && sameSet(mixed.maps.moosmond, FACTORY.maps.moosmond), 'halb kaputter Speicher: Gültiges bleibt, Fehlendes kommt aus dem Werk');
  updateEncounters(() => { throw new Error('GM-Seite stolpert'); });
  ok(currentSet().encounters[0].id === 'eigene', 'ein Fehler in updateEncounters ändert nichts');
  ok(sameSet(importEncounters('nicht json'), FACTORY), 'importEncounters mit Unsinn → Werk');
  saveEncounters({ ...factorySet(), encounters: [] }); resetEncounters();
  ok(!st.m.has(ENCOUNTER_KEY) && isFactorySet(), 'Zurücksetzen: Werk, Speicher leer');
  const blocked = { getItem: () => { throw new Error('gesperrt'); }, setItem: () => { throw new Error('voll'); }, removeItem: () => { throw new Error('gesperrt'); } };
  let threw = false; try { loadEncounters(blocked); updateEncounters((d) => { d.encounters[0].weight = 5; }); } catch { threw = true; }
  ok(!threw && currentSet().encounters[0].weight === 5, 'gesperrter Speicher: kein Fehler, die Änderung gilt trotzdem');
  stop(); loadEncounters(mem());
}

/** beat by hand whatever stands in the running wave (and what is still to come) until stage `index` begins; returns every event on the way */
function skipTo(sim: Sim, index: number) {
  const out: Sim['events'] = [];
  for (let i = 0; i < 6000 && !sim.over && !(sim.stage === index && sim.phase === 'stage'); i++) {
    for (const e of sim.enemies) if (!e.dummy && e.wave === sim.wave) { e.hp = 0; e.alive = false; }
    sim.step(1 / 60);
    out.push(...sim.events.splice(0));
  }
  return out;
}
/** triangles of everything that is drawn (the workshop parts are built into the beetle's shapes) */
const meshes = (b: Beetle) => { let n = 0; b.group.traverse((o) => { const m = o as unknown as { isMesh?: boolean; geometry?: { index: { count: number } | null; attributes: { position?: { count: number } } } }; if (m.isMesh && m.geometry) n += (m.geometry.index?.count ?? m.geometry.attributes.position?.count ?? 0) / 3; }); return Math.round(n); };

// ---------------------------------------------------------------- guardians in the fight and in 3D
{
  const sim = new Sim(7);
  ok(sim.stage === 0 && sim.stageCount === 3 && sim.stageName === 'Landung' && sim.total === FACTORY.maps.moosmond.stages.reduce((n, s) => n + stageSize(s), 0) + FACTORY.maps.moosmond.finale.swarm.length && sim.remaining === sim.total,
    `Lauf: Stufe 1 „${sim.stageName}“ von ${sim.stageCount}, ${sim.total} Gegner insgesamt, Rest ${sim.remaining}`);
  const first = sim.enemies.filter(e => !e.poi);
  ok(first.every(e => e.wave === sim.wave && e.aggro) && first.length === stageSize(FACTORY.maps.moosmond.stages[0]) && sim.enemies.length === first.length + 1, 'beim Start steht Stufe 1 wach neben einem Ortswächter');
  const horst = sim.enemies.find((e) => e.unique)!;
  ok(!!horst && !horst.mini && horst.def !== SPECIES.zwick && horst.def.mods?.join() === 'hoerner,flink' && !SPECIES.zwick.mods && horst.r > SPECIES.zwick.r, `Wächter ${horst?.unique?.name}: eigene Werte-Kopie (Mutationen ${horst?.def.mods?.join(', ')}), kein Helfer, die Art bleibt unverändert`);
  // stage 2: the panzer guardian, its parts on the 3D beetle (stage 1 and the encounter after it beaten by hand)
  const ev = skipTo(sim, 1);
  const at = (k: string) => ev.findIndex((q) => q.e === k);
  ok(ev.some((q) => q.e === 'stage' && q.index === 1 && q.name === 'Pilzfeld') && sim.stage === 1 && at('encounter') >= 0 && at('encounter') < at('encounterEnd') && at('encounterEnd') < at('stage'),
    'Stufe 1 leer → Begegnung → geschafft → Ereignis „Stufe 2 · Pilzfeld“');
  for (let i = 0; i < 300; i++) sim.step(1 / 60);
  const spawned = sim.events.splice(0).filter((q) => q.e === 'spawn').length;
  const paule = sim.enemies.find((e) => e.unique?.id === 'plattfuss-paule')!;
  ok(spawned === stageSize(FACTORY.maps.moosmond.stages[1]) && !!paule, `Stufe 2 bricht aus dem Boden: ${spawned} Gegner mit „spawn“, darunter ${paule?.unique?.name}`);
  ok(Math.hypot(paule.hx - weit(-4.6), paule.hz - weit(-5.3)) < 1.3 && paule.aggro && Math.hypot(paule.x - paule.hx, paule.z - paule.hz) > 0.5, `${paule.unique!.name} jagt vom Teich aus sofort (${paule.x.toFixed(1)}, ${paule.z.toFixed(1)})`);
  const plainPanzer = new Sim(7, { set: (() => { const s = factorySet(); s.maps.moosmond.stages = [{ id: 'p', name: 'p', groups: [{ x: 8, z: -2, list: ['panzer'], level: 2 }], guardians: [], after: { on: false, pool: [] } }]; return s; })() }).enemies[0];
  const pb = new Beetle(paule), nb = new Beetle(plainPanzer);
  pb.update(1 / 60, paule, 0); nb.update(1 / 60, plainPanzer, 0);
  ok(meshes(pb) > meshes(nb) * 1.1, `3D: der Wächter trägt seine Teile (Helm, Stacheln, Saugfüße: ${meshes(pb)} Dreiecke statt ${meshes(nb)} beim schlichten Panzerkäfer)`);
  ok(paule.max > plainPanzer.max * 1.6 && paule.r > plainPanzer.r * 1.2, `${paule.unique!.name}: Leben ${paule.max} (schlicht ${plainPanzer.max}), Größe ${paule.r.toFixed(2)} (${plainPanzer.r.toFixed(2)})`);
  // the workshop changes the species: the guardian follows the new values, its own stay
  const share = 0.5; paule.hp = Math.round(paule.max * share); const before = paule.max;
  setField('panzer', 'hp', BASE_SPECIES.panzer.hp * 2); setSlot('panzer', 'kopf', 'hoerner'); setSlot('panzer', 'spezial', 'wut'); sim.refitEnemies();
  ok(Math.abs(paule.max / before - 2) < 0.02 && Math.abs(paule.hp / paule.max - share) < 0.02 && paule.def.mods?.join() === 'helm,stacheln,saugfuesse,wut' && paule.def !== SPECIES.panzer,
    `Werkstatt ändert die Art: Wächter folgt (Leben ${before} → ${paule.max}, halb bleibt halb), sein Helm bleibt, Wut kommt dazu (${paule.def.mods?.join(', ')})`);
  pb.update(1 / 60, paule, 0.1);
  ok(Number.isFinite(pb.group.position.x), '3D folgt der Werkstatt ohne Fehler');
  resetAll(); sim.refitEnemies();
  ok(paule.max === before && paule.def.mods?.join() === 'helm,stacheln,saugfuesse', 'Werkstatt zurück: Wächter wieder wie vorher');
  // the kill names it and pays more
  const others = sim.enemies.filter((e) => e !== paule);
  for (const e of others) e.alive = false;
  const hurt = (sim as unknown as { hurtEnemy: (e: Enemy, d: number, c: boolean, s: string, x: number, z: number, k: number) => void }).hurtEnemy.bind(sim);
  hurt(paule, 1e6, false, 'tackle', paule.x - 1, paule.z, 1);
  const kill = sim.events.splice(0).find((q) => q.e === 'kill');
  ok(!!kill && kill.e === 'kill' && kill.unique === 'Plattfuß-Paule' && kill.xp > 40, `Tod des Wächters: Ereignis mit Name (${kill && kill.e === 'kill' ? kill.unique : '?'}), ${kill && kill.e === 'kill' ? kill.xp : 0} Erfahrung`);
  // the elite Nippelzwicker guardian keeps its fixed variant even when the workshop picks another
  skipTo(sim, 2); for (let i = 0; i < 400; i++) sim.step(1 / 60); sim.events.length = 0;
  const king = sim.enemies.find((e) => e.unique?.id === 'kaiser-kringelblick');
  ok(!!king && king.variant === 'elite' && sim.stage === 2, `Stufe 3: ${king?.unique?.name} ist Elite`);
  if (king) { const v0 = king.variant; loadAliens(mem()); /* workshop back to factory */ sim.refitEnemies(); ok(king.variant === v0 && king.def.mods?.includes('fluegelchen') === true, 'feste Variante und eigene Mutationen bleiben bei refitEnemies'); }
}

// ---------------------------------------------------------------- safety: nothing hangs
{
  // one far beetle and a guardian, the blob held still and unable to fight
  const set = factorySet();
  set.maps.moosmond.stages = [{ id: 'x', name: 'x', groups: [{ x: 12, z: -17, list: ['panzer'], level: 1 }], guardians: [{ ...FACTORY.maps.moosmond.stages[1].guardians[0], x: -12, z: -17 }], after: { on: false, pool: [] } }];
  set.maps.moosmond.finale.swarm = [];
  const sim = new Sim(5, { set });
  const b = sim.main; b.hp = b.max = 1e6;
  const pan = sim.enemies.find((e) => !e.unique)!, grd = sim.enemies.find((e) => e.unique)!;
  const hold = () => { b.x = LANDING.x; b.z = LANDING.z; b.cds.tackle = 1e9; };
  let t = 0, warped = false, awakeAt = 0;
  ok(pan.aggro && grd.aggro, 'Gegner und Stufenwächter sind schon beim Start wach');
  const fx = pan.x, fz = pan.z;
  while (t < SAFETY.warp + 2) {
    hold(); grd.x = grd.hx; grd.z = grd.hz; if (!warped) { pan.x = fx; pan.z = fz; }
    sim.step(1 / 60); t += 1 / 60;
    if (pan.aggro && !awakeAt) awakeAt = t;
    for (const ev of sim.events.splice(0)) if (ev.e === 'warp' && ev.id === pan.id) warped = true;
  }
  ok(awakeAt === 1 / 60 && grd.aggro && Math.hypot(grd.x - grd.hx, grd.z - grd.hz) < 0.1, `Beide wachen sofort, nur der feststeckende normale Gegner wird zuerst versetzt`);
  ok(warped && Math.hypot(pan.x - b.x, pan.z - b.z) < SAFETY.spot + 1.5, `steckt er fest, wird er nach ${SAFETY.warp} s auf freien Boden beim Blob gesetzt (Abstand ${Math.hypot(pan.x - b.x, pan.z - b.z).toFixed(1)})`);
  pan.alive = false;
  for (let i = 0; i < 60; i++) { hold(); sim.step(1 / 60); }
  ok(grd.aggro, 'ist der Wächter der Letzte seiner Stufe, kommt er auch');
  // and the run itself ends: the blob may fight again
  b.cds.tackle = 0; let s = 0;
  while (!sim.over && s < 300) { sim.step(1 / 60); s += 1 / 60; sim.events.length = 0; if (sim.pending > 0 && !sim.encore) { const o = sim.offers()[0]; sim.choose(o); sim.startEncore(o.kind === 'wert' ? 'tackle' : o.part); } }
  ok(sim.over === 'win', `danach endet der Lauf (${sim.over ?? 'HÄNGT'}), auch ohne Schwarm`);
}

// ---------------------------------------------------------------- the encounter in the fight: 3D, safety, the run's end, split / encore / level-up
{
  /** a tiny level: one beetle in stage 1, after it the encounter (only this one), stage 2 with one beetle, no swarm */
  const tiny = (enc: Partial<EncounterDef>): EncounterSet => {
    const s = factorySet();
    s.encounters = [{ ...copyOf(FACTORY.encounters[0]), ...copyOf(enc), id: 'probe', on: true, weight: 10 } as EncounterDef];
    s.maps.moosmond.stages = [
      { id: 'a', name: 'A', groups: [{ x: 8, z: -2, list: ['zwick'], level: 1 }], guardians: [], after: { on: true, pool: [] } },
      { id: 'b', name: 'B', groups: [{ x: -8, z: -12, list: ['zwick'], level: 1 }], guardians: [], after: { on: false, pool: [] } },
    ];
    s.maps.moosmond.finale.swarm = [];
    return s;
  };
  /** stage 1 beaten by hand, then wait until every enemy of the encounter is out of the ground (the blob untouchable and not striking) */
  const toEncounter = (sim: Sim) => {
    sim.events.length = 0; // Ab jetzt nur die Begegnung messen
    for (const e of sim.enemies) e.alive = false;
    const b = sim.main; b.hp = b.max = 1e6;
    let n = -1;
    const evs: Sim['events'] = [];
    for (let i = 0; i < 900; i++) {
      b.cds.tackle = 1e9;
      sim.step(1 / 60);
      for (const q of sim.events.splice(0)) { evs.push(q); if (q.e === 'encounter') n = q.n; }
      if (n > 0 && sim.enemies.filter((e) => e.wave === sim.wave && !e.mini && !e.dummy).length >= n) break;
    }
    return { n, evs, foes: sim.enemies.filter((e) => e.wave === sim.wave && !e.mini && !e.dummy) };
  };
  const plainOf = (sp: Species) => {
    const s = factorySet();
    s.maps.moosmond.stages = [{ id: 'p', name: 'p', groups: [{ x: 8, z: -2, list: [sp], level: 2 }], guardians: [], after: { on: false, pool: [] } }];
    return new Sim(7, { set: s }).enemies[0];
  };

  // 3D: a mutated enemy of an encounter wears its parts
  {
    const sim = new Sim(3, { set: tiny({ enemies: [{ sp: 'panzer', n: 2, level: 2 }], mutations: ['helm', 'stacheln', 'saugfuesse'], perEnemy: 3, guardian: null }) });
    const { n, foes, evs } = toEncounter(sim);
    const b = sim.main;
    const clear = foes.every((e) => OBSTACLES.every((o) => Math.hypot(e.x - o.x, e.z - o.z) >= o.r) && Math.abs(e.x) < HALF_X && Math.abs(e.z) < HALF_Z);
    ok(n === 2 && foes.length === 2 && foes.every((e) => e.aggro && e.def !== SPECIES.panzer && e.def.mods?.join() === 'helm,stacheln,saugfuesse') && !SPECIES.panzer.mods && sim.phase === 'between' && sim.encounter?.id === 'probe',
      `Begegnung „probe“: ${foes.length} Panzerkäfer, wach, je eigene Kopie mit ${foes[0]?.def.mods?.join(', ')}; die Art bleibt schlicht`);
    ok(clear && foes.every((e) => Math.hypot(e.x - b.x, e.z - b.z) < 7.5) && evs.filter((q) => q.e === 'spawn').length === 2, `sie brechen rund um den Blob aus dem Boden, nicht in Hindernissen (Abstand ${foes.map((e) => Math.hypot(e.x - b.x, e.z - b.z).toFixed(1)).join(', ')})`);
    const plain = plainOf('panzer');
    const mb = new Beetle(foes[0]), nb = new Beetle(plain);
    mb.update(1 / 60, foes[0], 0); nb.update(1 / 60, plain, 0);
    ok(meshes(mb) > meshes(nb) * 1.1 && Number.isFinite(mb.group.position.x), `3D: der mutierte Begegnungs-Gegner trägt seine Teile (${meshes(mb)} Dreiecke statt ${meshes(nb)} beim schlichten Panzerkäfer)`);
    // every factory encounter: all its enemies are built in 3D, the mutated ones mostly bigger than plain
    let built = 0, bigger = 0, mutated = 0, threw = '';
    for (const fac of FACTORY.encounters) {
      try {
        const s2 = new Sim(11, { set: tiny(copyOf(fac) as EncounterDef) });
        const r2 = toEncounter(s2);
        for (const e of r2.foes) {
          const v = new Beetle(e); v.update(1 / 60, e, 0.2); built++;
          if (!Number.isFinite(v.group.position.x)) threw = `${fac.name}: ${e.sp} ohne Ort`;
          if (e.tune?.mods.length) { mutated++; const p = plainOf(e.sp), pv = new Beetle(p); pv.update(1 / 60, p, 0.2); if (meshes(v) > meshes(pv)) bigger++; }
        }
      } catch (err) { threw = `${fac.name}: ${String(err)}`; }
    }
    ok(!threw && built > 0 && bigger >= Math.ceil(mutated * 0.6), `3D: alle ${built} Gegner der ${FACTORY.encounters.length} Werk-Begegnungen gebaut, ${bigger} von ${mutated} Mutierten mit mehr Dreiecken als schlicht${threw ? ' – ' + threw : ''}`);
  }

  // safety: an encounter enemy stuck far away is brought near, the next stage follows when it is gone
  {
    const sim = new Sim(5, { set: tiny({ enemies: [{ sp: 'panzer', n: 1, level: 1 }], mutations: [], perEnemy: 0, guardian: null }) });
    const { foes } = toEncounter(sim);
    const pan = foes[0], b = sim.main;
    const hold = () => { b.x = LANDING.x; b.z = LANDING.z; b.cds.tackle = 1e9; };
    let t = 0, warped = false;
    while (t < SAFETY.warp + 2 && !warped) {
      hold(); pan.x = 12; pan.z = -17;
      sim.step(1 / 60); t += 1 / 60;
      for (const ev of sim.events.splice(0)) if (ev.e === 'warp' && ev.id === pan.id) warped = true;
    }
    ok(!!pan && warped && Math.hypot(pan.x - b.x, pan.z - b.z) < SAFETY.spot + 1.5 && sim.phase === 'between', `Sicherheits-Zeit gilt auch für Begegnungen: festgesteckter Gegner nach ${t.toFixed(0)} s zum Blob gesetzt`);
    pan.alive = false;
    const evs: Sim['events'] = [];
    for (let i = 0; i < 5; i++) { sim.step(1 / 60); evs.push(...sim.events.splice(0)); }
    const end = evs.findIndex((q) => q.e === 'encounterEnd'), next = evs.findIndex((q) => q.e === 'stage' && q.index === 1);
    ok(end >= 0 && next > end && sim.encounter === null && sim.phase === 'stage', 'besiegt → „encounterEnd“, dann Stufe 2');
  }

  // an encounter without anyone in it (cannot pass sanitize, so straight into the sim): skipped, the run goes on
  {
    const sim = new Sim(2, { set: tiny({}) });
    (sim as unknown as { set: EncounterSet }).set.encounters[0].enemies = [{ sp: 'drache' as Species, n: 3, level: 2 }, { sp: 'zwick', n: 0, level: 2 }];
    const evs = skipTo(sim, 1);
    ok(sim.stage === 1 && !evs.some((q) => q.e === 'encounter') && sim.encounter === null, 'Begegnung ohne gültige Gegner (an sanitize vorbei) wird sauber übersprungen');
  }

  // the run ends during an encounter: lost stays lost
  {
    const sim = new Sim(9, { set: tiny({ enemies: [{ sp: 'zwick', n: 4, level: 3 }], mutations: ['hoerner'], perEnemy: 1, guardian: null }) });
    toEncounter(sim);
    for (const b of sim.blobs) { b.hp = b.max = 6; }
    const evs: Sim['events'] = [];
    let t = 0, threw = false;
    try { while (t < 120) { for (const b of sim.blobs) b.cds.tackle = 1e9; sim.step(1 / 60); t += 1 / 60; evs.push(...sim.events.splice(0)); } } catch { threw = true; }
    ok(!threw && sim.over === 'lose' && !!sim.encounter && !evs.some((q) => q.e === 'win' || q.e === 'encounterEnd' || q.e === 'stage'), `verloren mitten in der Begegnung: der Lauf bleibt „lose“, keine Stufe, kein Sieg danach`);
  }

  // split, level-up and encore while the encounter comes out of the ground: all of it comes, it ends, the run is won
  {
    const leader = copyOf(FACTORY.encounters.find((e) => e.guardian)!.guardian);
    // Gespräch 10: Teilen ist im Werk aus – helpBlob() schaltet es an
    const sim = new Sim(4, { blob: helpBlob(), set: tiny({ enemies: [{ sp: 'zwick', n: 3, level: 1 }, { sp: 'falter', n: 2, level: 1 }], mutations: ['hoerner', 'flink', 'augen'], perEnemy: 2, guardian: leader }) });
    for (const e of sim.enemies) e.alive = false;
    sim.main.hp = sim.main.max = 5000;
    let n = 0, wave = -1, came = 0, ended = false, stage2 = false, lead = '', split = false, encore = false;
    const total0 = sim.total;
    for (let t = 0; t < 600 && !sim.over; t += 1 / 60) {
      sim.step(1 / 60);
      for (const q of sim.events.splice(0)) {
        if (q.e === 'encounter') {
          n = q.n; wave = sim.wave; lead = q.leader;
          // at once: split, and a level-up with its encore while the queue still waits
          split = sim.split();
          sim.pending++; const o = sim.offers()[0]; sim.choose(o); sim.startEncore(o.kind === 'wert' ? 'tackle' : o.part); encore = !!sim.encore;
        }
        if (q.e === 'spawn') { const e = sim.enemies.find((x) => x.id === q.id); if (e && e.wave === wave && !e.mini) came++; }
        if (q.e === 'encounterEnd') ended = true;
        if (q.e === 'stage' && q.index === 1) stage2 = ended;
      }
      if (sim.pending > 0 && !sim.encore) { const o = sim.offers()[0]; sim.choose(o); sim.startEncore(o.kind === 'wert' ? 'tackle' : o.part); }
    }
    ok(split && encore && n === 6 && came === n && lead === leader!.name && ended && stage2 && sim.over === 'win' && sim.total === total0 + n && sim.kills - sim.poiKills === sim.total - 1,
      `Teilung, Level-up und Zugabe mitten im Auftauchen: alle ${came}/${n} kommen (mit ${lead}), Begegnung endet, Stufe 2, Sieg (${sim.kills}/${sim.total} besiegt, einer von Hand)`);
  }
}

console.log(bad ? `\n${bad} Prüfung(en) fehlgeschlagen` : '\nalles gut');
process.exit(bad ? 1 : 0);
