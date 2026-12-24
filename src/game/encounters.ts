/** Stages, guardians and encounters: who stands where in a level, as data the Game Master can edit. Pure data and logic – no DOM, no three.
 *
 * ## The model (one `EncounterSet`, saved as a whole)
 * - `maps[planetId]` → `MapDef`: the level of one area (today only planet 1, 'moosmond'; the ground is the same everywhere, layout.ts).
 *   - `stages`: in fixed order. Stage 1 stands at the start; when it is empty the next one breaks out of the ground at its places.
 *     - `groups`: a centre and a list of species (members stand round the centre), one level for the group.
 *     - `guardians` ("Wächter", unique aliens): named single aliens that wait at the same place in the same stage every run – own species,
 *       level, changes in the six slots (one per slot, on top of the species' own), variant, factors for life / blow / size / experience.
 *     - `after`: `on` = after this stage a random encounter from the pool comes (step 2 spawns it; see `pickEncounter`); `pool` = the
 *       encounter ids that may come (empty = every one that is on).
 *   - `finale`: the last swarm around the blob after the last stage, then the run is won.
 * - `encounters`: the pool. Each: on/off, weight, enemies (species, count, level), the changes it may hand out (`mutations`), how many
 *   random ones each enemy gets (`perEnemy`, at most one per slot), optionally a leader (a guardian without a place).
 *
 * ## API (what sim.ts, step 2 and the GM page use)
 * - `FACTORY` (read only) / `factorySet()` (a fresh copy) – the factory setting.
 * - `sanitize(raw: unknown): EncounterSet` – ANY input (broken, old, foreign, a JSON string) → always a valid set; never throws.
 * - `loadEncounters(storage?)` – read the saved set (once at start, src/main.ts); `currentSet()` – the set that counts now.
 * - `saveEncounters(set)` – clean and save a whole set; `updateEncounters(fn)` – change a copy in `fn`, then clean and save;
 *   `resetEncounters()` – back to the factory; `onEncounters(fn)` – called after every change (returns the way to stop);
 *   `isFactorySet(set?)`, `exportEncounters()` / `importEncounters(text)` (JSON text, cleaned on the way in).
 * - `mapOf(set, mapId)` – the map to play (unknown ids fall back to 'moosmond'); `stageSize(stage)` – how many enemies stand in a stage.
 * - `pickEncounter(set, mapId, stageIndex, rnd)` – the weighted draw after a stage (null when the stage has none or nothing can come).
 * - `rollMutations(enc, rnd)` – the random changes for ONE enemy of an encounter (at most one per slot).
 * - `rollSetMutant(enc, n, rnd)` – Gespräch 5: which one of its `n` enemies wears a whole alien set (-1 = none; `setMutant` of the encounter).
 * - `mergeMods(speciesMods, extra)` – the changes an enemy wears: the species' own, a slot taken by `extra` replaced (slot order).
 * - `freeSpot(x, z, r?)` – the nearest walkable place (inside the level, off obstacles and meteors, not on the landing).
 * - `blankGuardian()`, `blankEncounter()`, `blankStage()`, `freshId(taken, prefix)` – new entries for the GM page.
 *
 * Storage: localStorage key `ab.encounters.v1`, the set as JSON; nothing is stored while it equals the factory. */
import { clamp, TAU } from '../core/math.ts';
import { BASE_SPECIES, GROUPS, SWARM, type Species } from './data.ts';
import { MODS, SLOT_IDS, hasVariants, modDef, type ModId, type SlotId, type VariantId } from './aliens.ts';
import { HALF_X, HALF_Z, isWater, LANDING, METEORS, OBSTACLES, weit } from './layout.ts';
import { modFrei } from './freischalt.ts';

export type Lvl = number;

/** a group of enemies: members stand on a small circle round (x, z), all of the same level */
export interface GroupDef { x: number; z: number; list: Species[]; level: Lvl }

/** what makes a single alien special (a guardian, an encounter's leader, in step 2 also a mutated enemy) */
export interface LeaderDef {
  /** unique within the set */
  id: string;
  /** shown over its life bar and in the banners */
  name: string;
  /** one short line under the name when the blob meets it ('' = none) */
  text: string;
  sp: Species;
  level: Lvl;
  /** changes in the six slots, at most one per slot, each only in its own slot (aliens.ts `MODS`); they replace the species' own in that slot */
  mods: ModId[];
  /** fixed variant (only for species with variants, today the Nippelzwicker); null = standard */
  variant: VariantId | null;
  /** factors on the species' values at spawn time (0.25 – 4) */
  hpMul: number; dmgMul: number; sizeMul: number; xpMul: number;
}
/** a guardian ("Wächter"): a unique alien waiting at a fixed place of its stage */
export interface GuardianDef extends LeaderDef { x: number; z: number }

export interface EncounterEnemy { sp: Species; n: number; level: Lvl }
export interface EncounterDef {
  id: string; name: string; text: string;
  /** off = never drawn */
  on: boolean;
  /** 0 – 100; 0 = never drawn */
  weight: number;
  enemies: EncounterEnemy[];
  /** the changes this encounter may hand out */
  mutations: ModId[];
  /** how many random changes from `mutations` each enemy gets (0 – 3, at most one per slot) */
  perEnemy: number;
  /** an optional leader */
  guardian: LeaderDef | null;
  /** Gespräch 5: rare set mutants – when `on`, with `chance` % (0 – 100) ONE of its enemies wears a whole alien set instead of single
   * mutations (src/game/alienSets.ts; tougher, more reward, named "<Set>-<Art>"). `sets`: the set ids that may come (empty = every set). */
  setMutant: SetMutantDef;
}
export interface SetMutantDef { on: boolean; chance: number; sets: string[] }

export interface StageDef {
  id: string; name: string;
  groups: GroupDef[];
  guardians: GuardianDef[];
  /** after this stage: a random encounter from the pool (empty pool = every encounter that is on) */
  after: { on: boolean; pool: string[] };
}

export interface MapDef {
  /** the planet id of the lobby ('moosmond' = area 1) */
  id: string; name: string;
  stages: StageDef[];
  /** the last swarm round the blob after the last stage */
  finale: { swarm: Species[]; level: Lvl };
}

export interface EncounterSet { version: 1; maps: Record<string, MapDef>; encounters: EncounterDef[] }

// ---------------------------------------------------------------- limits
export const LIMITS = {
  level: [1, 10], n: [1, 8], weight: [0, 100], perEnemy: [0, 3], mul: [0.25, 4],
  maps: 8, stages: 8, groups: 12, groupSize: 8, guardians: 6, encounters: 24, encounterEnemies: 6, swarm: 16,
  name: 32, text: 120, id: 32,
  /** Gespräch 5: a set mutant's chance in %, how many set ids an encounter may name */
  setChance: [0, 100], setIds: 40,
} as const;
/** spots keep this far from the edge of the level, from the landing, and this much room round them */
export const EDGE = 1.5;
export const LANDING_GAP = 4;
export const SPOT_R = 0.6;
const METEOR_R = 0.85;

export const SPECIES_LIST = Object.keys(BASE_SPECIES) as Species[];
const isSpecies = (v: unknown): v is Species => typeof v === 'string' && Object.hasOwn(BASE_SPECIES, v);
const VARIANT_LIST: readonly VariantId[] = ['hypnose', 'blutung', 'elite'];

// ---------------------------------------------------------------- the factory setting
const lv = (n: number) => n as Lvl;
const group = (i: number, level: Lvl): GroupDef => ({ x: GROUPS[i].x, z: GROUPS[i].z, list: [...GROUPS[i].list], level });

/** Area 1 in three stages (the eight groups of before), three guardians, four encounters. */
const FACTORY_SET: EncounterSet = {
  version: 1,
  maps: {
    moosmond: {
      id: 'moosmond',
      name: 'Moosmond',
      stages: [
        {
          id: 'landung', name: 'Landung',
          groups: [group(0, 1), group(1, 1), group(2, 1)],
          guardians: [{
            // a first taste: a quick, horned pincer beetle guarding the time meteor
            id: 'hoernchen-horst', name: 'Hörnchen-Horst', text: 'Bewacht den Zeitmeteor und rennt dir entgegen',
            sp: 'zwick', x: weit(10.2), z: weit(2.6), level: 1, mods: ['hoerner', 'flink'], variant: null,
            hpMul: 1.8, dmgMul: 1.1, sizeMul: 1.2, xpMul: 2.5,
          }],
          after: { on: true, pool: [] },
        },
        {
          id: 'pilzfeld', name: 'Pilzfeld',
          groups: [group(3, 2), group(4, 2), group(5, 2)],
          guardians: [{
            // big, tough, stands like a rock at the pond: hit him from the side, and mind the spikes
            id: 'plattfuss-paule', name: 'Plattfuß-Paule', text: 'Steht am Teich wie ein Fels – greif ihn von der Seite an',
            sp: 'panzer', x: weit(-4.6), z: weit(-5.3), level: 2, mods: ['helm', 'stacheln', 'saugfuesse'], variant: null,
            hpMul: 1.8, dmgMul: 1.2, sizeMul: 1.3, xpMul: 3,
          }],
          after: { on: true, pool: [] },
        },
        {
          id: 'herz', name: 'Herz des Feldes',
          groups: [group(6, 3), group(7, 3)],
          guardians: [{
            // the crowned Nippelzwicker in front of the giant caterpillar: hypnotic eyes and stare, little wings that make blows go wide
            id: 'kaiser-kringelblick', name: 'Kaiser Kringelblick', text: 'Thront vor der Riesenraupe – schau ihm nicht zu lange in die Augen',
            sp: 'nippel', x: weit(3.6), z: weit(-6.2), level: 3, mods: ['hypnoaugen', 'nippelbauch', 'zwickhand', 'fluegelchen', 'minifuesse', 'hypnoblick'], variant: 'elite',
            hpMul: 1.5, dmgMul: 1.1, sizeMul: 1.25, xpMul: 2.5,
          }],
          after: { on: false, pool: [] },
        },
      ],
      finale: { swarm: [...SWARM], level: 3 },
    },
  },
  encounters: [
    {
      id: 'mutierte-jaeger', name: 'Mutierte Jäger', text: 'Flinke Käfer mit frischen Mutationen springen aus dem Moos',
      on: true, weight: 30,
      enemies: [{ sp: 'zwick', n: 3, level: lv(2) }, { sp: 'falter', n: 2, level: lv(2) }],
      mutations: ['hoerner', 'sprung', 'flink'], perEnemy: 1, guardian: null,
      setMutant: { on: true, chance: 10, sets: ['vroktok', 'zwuuk', 'kreesh'] },
    },
    {
      id: 'giftnest', name: 'Giftnest', text: 'Trisdys und Gweeps – ihre Treffer vergiften',
      on: true, weight: 25,
      enemies: [{ sp: 'spucker', n: 2, level: lv(2) }, { sp: 'heiler', n: 1, level: lv(2) }],
      mutations: ['leucht', 'gift', 'saugnapf'], perEnemy: 1, guardian: null,
      setMutant: { on: false, chance: 10, sets: ['mnum', 'gwobbler'] },
    },
    {
      id: 'hypno-zirkel', name: 'Hypno-Zirkel', text: 'Selbst die Kebos starren dich hier an',
      on: true, weight: 20,
      enemies: [{ sp: 'nippel', n: 1, level: lv(2) }, { sp: 'zwick', n: 2, level: lv(2) }],
      mutations: ['hypnoaugen', 'hypnoblick'], perEnemy: 1,
      guardian: {
        id: 'spirella', name: 'Zirkelmeisterin Spirella', text: 'Ihre Wellen blenden alle Blobs in der Nähe',
        sp: 'nippel', level: 2, mods: [], variant: 'hypnose', hpMul: 1.4, dmgMul: 1, sizeMul: 1.1, xpMul: 2,
      },
      setMutant: { on: true, chance: 12, sets: ['uizuzu', 'ghade'] },
    },
    {
      id: 'panzerkolonne', name: 'Panzerkolonne', text: 'Dick gepanzert und kaum zu schieben',
      on: true, weight: 20,
      enemies: [{ sp: 'panzer', n: 2, level: lv(2) }, { sp: 'zwick', n: 2, level: lv(2) }],
      mutations: ['helm', 'dickhaut', 'platten'], perEnemy: 1, guardian: null,
      setMutant: { on: true, chance: 10, sets: ['brutluk', 'dromp'] },
    },
  ],
};

const deepFreeze = <T>(o: T): T => { if (o && typeof o === 'object') { for (const v of Object.values(o)) deepFreeze(v); Object.freeze(o); } return o; };
const copy = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

/** the factory setting (frozen: never change it; `factorySet()` gives a copy to work on) */
export const FACTORY: Readonly<EncounterSet> = deepFreeze(copy(FACTORY_SET));
export const factorySet = (): EncounterSet => copy(FACTORY_SET);
export const DEFAULT_MAP = 'moosmond';

// ---------------------------------------------------------------- places
const round2 = (n: number) => Math.round(n * 100) / 100;
/** is this a place where something of radius `r` may stand? */
export function isFree(x: number, z: number, r = SPOT_R): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (Math.abs(x) > HALF_X - EDGE || Math.abs(z) > HALF_Z - EDGE) return false;
  if (Math.hypot(x - LANDING.x, z - LANDING.z) < LANDING_GAP) return false;
  for (const o of OBSTACLES) if (Math.hypot(x - o.x, z - o.z) < o.r + r) return false;
  for (const m of METEORS) if (Math.hypot(x - m.x, z - m.z) < METEOR_R + r) return false;
  // Gespräch 8: a map's water cells (none on the factory level)
  if (isWater(x, z) || isWater(x + r, z) || isWater(x - r, z) || isWater(x, z + r) || isWater(x, z - r)) return false;
  return true;
}
/** the nearest free place: inside the level, off obstacles (the pond too), meteors and the landing. A free place is kept as it is. */
export function freeSpot(x: number, z: number, r = SPOT_R): { x: number; z: number } {
  const cx = round2(clamp(Number.isFinite(x) ? x : 0, -(HALF_X - EDGE), HALF_X - EDGE));
  const cz = round2(clamp(Number.isFinite(z) ? z : -6, -(HALF_Z - EDGE), HALF_Z - EDGE));
  if (isFree(cx, cz, r)) return { x: cx, z: cz };
  for (let ring = 1; ring <= 80; ring++) {
    const d = ring * 0.3, n = Math.min(48, 8 + ring * 2);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU, px = round2(cx + Math.cos(a) * d), pz = round2(cz + Math.sin(a) * d);
      if (isFree(px, pz, r)) return { x: px, z: pz };
    }
  }
  return { x: 0, z: -6 };
}

// ---------------------------------------------------------------- cleaning
type Raw = Record<string, unknown>;
const obj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const arr = (v: unknown): unknown[] | null => (Array.isArray(v) ? v : null);
const num = (v: unknown, lo: number, hi: number, def: number, int = false): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return def;
  const n = int ? Math.round(v) : round2(v);
  return Math.min(hi, Math.max(lo, n));
};
const level = (v: unknown, def: number): Lvl => num(v, LIMITS.level[0], LIMITS.level[1], def, true) as Lvl;
const mul = (v: unknown, def: number) => num(v, LIMITS.mul[0], LIMITS.mul[1], def);
/** shown text: no markup characters, no control characters, trimmed and short; `empty` allows '' (else the default comes back) */
export const cleanText = (v: unknown, max: number, def: string, empty = false): string => {
  if (typeof v !== 'string') return def;
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u001f\u007f<>&"`]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
  return s || (empty ? '' : def);
};
const cleanId = (v: unknown): string => (typeof v === 'string' ? v.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, LIMITS.id) : '');

/** a new id from `prefix` that is not in `taken` */
export function freshId(taken: Iterable<string>, prefix: string): string {
  const t = new Set(taken), p = cleanId(prefix) || 'id';
  if (!t.has(p)) return p;
  for (let i = 2; ; i++) if (!t.has(`${p}-${i}`)) return `${p}-${i}`;
}
const claim = (raw: unknown, taken: Set<string>, prefix: string): string => {
  let id = cleanId(raw);
  if (!id || taken.has(id)) id = freshId(taken, id || prefix);
  taken.add(id);
  return id;
};

/** the changes as a clean list: known ids only, each in its own slot, at most one per slot (the first wins), in slot order */
export function cleanMods(v: unknown): ModId[] {
  const list = arr(v);
  if (!list) return [];
  const bySlot = new Map<SlotId, ModId>();
  for (const id of list) { const m = typeof id === 'string' ? modDef(id) : undefined; if (m && !bySlot.has(m.slot)) bySlot.set(m.slot, m.id); }
  return SLOT_IDS.map((s) => bySlot.get(s)).filter((id): id is ModId => !!id);
}
/** a list of allowed changes: known ids, no doubles (several in one slot are fine: the roll takes at most one per slot) */
const cleanMutations = (v: unknown, def: readonly ModId[]): ModId[] => {
  const list = arr(v);
  if (!list) return [...def];
  return MODS.filter((m) => list.includes(m.id)).map((m) => m.id);
};
const cleanVariant = (v: unknown, sp: Species, def: VariantId | null): VariantId | null => {
  if (!hasVariants(sp)) return null;
  if (v === null) return null;
  return typeof v === 'string' && (VARIANT_LIST as readonly string[]).includes(v) ? v as VariantId : def;
};
const speciesList = (v: unknown, max: number): Species[] | null => {
  const list = arr(v);
  return list ? list.filter(isSpecies).slice(0, max) : null;
};

function cleanLeader(raw: unknown, fac: LeaderDef | undefined, taken: Set<string>): LeaderDef | null {
  if (!obj(raw)) return null;
  const sp = isSpecies(raw.sp) ? raw.sp : fac?.sp;
  if (!sp) return null;
  const same = fac && fac.sp === sp ? fac : undefined;
  return {
    id: claim(raw.id ?? fac?.id, taken, 'waechter'),
    name: cleanText(raw.name, LIMITS.name, fac?.name ?? 'Wächter'),
    text: cleanText(raw.text, LIMITS.text, fac?.text ?? '', true),
    sp,
    level: level(raw.level, fac?.level ?? 2),
    mods: raw.mods === undefined && same ? [...same.mods] : cleanMods(raw.mods),
    variant: cleanVariant(raw.variant, sp, same?.variant ?? null),
    hpMul: mul(raw.hpMul, fac?.hpMul ?? 1), dmgMul: mul(raw.dmgMul, fac?.dmgMul ?? 1),
    sizeMul: mul(raw.sizeMul, fac?.sizeMul ?? 1), xpMul: mul(raw.xpMul, fac?.xpMul ?? 1),
  };
}

function cleanGuardian(raw: unknown, fac: GuardianDef | undefined, taken: Set<string>): GuardianDef | null {
  const l = cleanLeader(raw, fac, taken);
  if (!l || !obj(raw)) return null;
  const x = num(raw.x, -HALF_X * 2, HALF_X * 2, fac?.x ?? 0), z = num(raw.z, -HALF_Z * 2, HALF_Z * 2, fac?.z ?? -6);
  // its body may be bigger than a beetle: keep a little more room
  const at = freeSpot(x, z, Math.min(1.6, BASE_SPECIES[l.sp].r * l.sizeMul * 0.8));
  return { ...l, x: at.x, z: at.z };
}

function cleanGroup(raw: unknown, fac: GroupDef | undefined): GroupDef | null {
  if (!obj(raw)) return null;
  const list = speciesList(raw.list, LIMITS.groupSize) ?? (fac ? [...fac.list] : []);
  if (!list.length) return null;
  const at = freeSpot(num(raw.x, -HALF_X * 2, HALF_X * 2, fac?.x ?? 0), num(raw.z, -HALF_Z * 2, HALF_Z * 2, fac?.z ?? -6));
  return { x: at.x, z: at.z, list, level: level(raw.level, fac?.level ?? 1) };
}

/** how many enemies stand in a stage (groups and guardians) */
export const stageSize = (s: StageDef): number => s.groups.reduce((n, g) => n + g.list.length, 0) + s.guardians.length;

function cleanStage(raw: unknown, fac: StageDef | undefined, ids: Set<string>, guards: Set<string>, index: number): StageDef | null {
  if (!obj(raw)) return null;
  const rawGroups = arr(raw.groups), rawGuards = arr(raw.guardians);
  const groups = rawGroups
    ? rawGroups.slice(0, LIMITS.groups).map((g, i) => cleanGroup(g, fac?.groups[i])).filter((g): g is GroupDef => !!g)
    : fac ? copy(fac.groups) : [];
  const guardians = (rawGuards ?? (fac ? fac.guardians : []))
    .slice(0, LIMITS.guardians)
    .map((g) => cleanGuardian(g, fac?.guardians.find((f) => obj(g) && f.id === cleanId(g.id)), guards))
    .filter((g): g is GuardianDef => !!g);
  const after = obj(raw.after) ? raw.after : {};
  const pool = arr(after.pool);
  return {
    id: claim(raw.id ?? fac?.id, ids, `stufe-${index + 1}`),
    name: cleanText(raw.name, LIMITS.name, fac?.name ?? `Stufe ${index + 1}`),
    groups, guardians,
    after: {
      on: typeof after.on === 'boolean' ? after.on : fac?.after.on ?? false,
      pool: pool ? pool.map(cleanId).filter(Boolean) : fac ? [...fac.after.pool] : [],
    },
  };
}

function cleanMap(raw: unknown, id: string, guards: Set<string>): MapDef | null {
  if (!obj(raw)) return null;
  const fac = FACTORY.maps[id] as MapDef | undefined;
  const ids = new Set<string>();
  const rawStages = arr(raw.stages);
  let stages = rawStages
    ? rawStages.slice(0, LIMITS.stages).map((s, i) => cleanStage(s, fac?.stages.find((f) => obj(s) && f.id === cleanId(s.id)), ids, guards, i)).filter((s): s is StageDef => !!s)
    : null;
  // never a level without anyone in it: the factory stages (or, for a map without one, those of area 1)
  if (!stages || !stages.some((s) => stageSize(s) > 0)) {
    const from = (fac ?? FACTORY.maps[DEFAULT_MAP]) as MapDef;
    const fresh = new Set<string>();
    stages = from.stages.map((s, i) => cleanStage(s, s, fresh, guards, i)!);
  }
  const fin = obj(raw.finale) ? raw.finale : {};
  return {
    id,
    name: cleanText(raw.name, LIMITS.name, fac?.name ?? id),
    stages,
    finale: {
      swarm: speciesList(fin.swarm, LIMITS.swarm) ?? (fac ? [...fac.finale.swarm] : []),
      level: level(fin.level, fac?.finale.level ?? 3),
    },
  };
}

/** what a new encounter (or an old save without it) has: off, 10 %, every set */
export const SET_MUTANT_OFF: Readonly<SetMutantDef> = Object.freeze({ on: false, chance: 10, sets: Object.freeze([]) as unknown as string[] });
/** set ids as ids (a–z, 0–9, - and _), each once, at most `LIMITS.setIds`; whether such a set exists is asked when one spawns (own sets come
 * from the workshop's storage) */
function cleanSetMutant(v: unknown, def: Readonly<SetMutantDef> = SET_MUTANT_OFF): SetMutantDef {
  const o = obj(v) ? v : {};
  const list = arr(o.sets);
  return {
    on: typeof o.on === 'boolean' ? o.on : def.on,
    chance: num(o.chance, LIMITS.setChance[0], LIMITS.setChance[1], def.chance, true),
    sets: list ? [...new Set(list.map(cleanId).filter(Boolean))].slice(0, LIMITS.setIds) : [...def.sets],
  };
}

function cleanEncounter(raw: unknown, ids: Set<string>, leaders: Set<string>): EncounterDef | null {
  if (!obj(raw)) return null;
  const fac = FACTORY.encounters.find((e) => e.id === cleanId(raw.id)) as EncounterDef | undefined;
  const rawEnemies = arr(raw.enemies);
  const enemies = rawEnemies
    ? rawEnemies.slice(0, LIMITS.encounterEnemies).flatMap((e): EncounterEnemy[] => obj(e) && isSpecies(e.sp)
      ? [{ sp: e.sp, n: num(e.n, LIMITS.n[0], LIMITS.n[1], 1, true), level: level(e.level, 2) }] : [])
    : fac ? copy(fac.enemies) : [];
  const leaderRaw = raw.guardian === undefined ? fac?.guardian ?? null : raw.guardian;
  return {
    id: claim(raw.id, ids, 'begegnung'),
    name: cleanText(raw.name, LIMITS.name, fac?.name ?? 'Begegnung'),
    text: cleanText(raw.text, LIMITS.text, fac?.text ?? '', true),
    on: typeof raw.on === 'boolean' ? raw.on : fac?.on ?? true,
    weight: num(raw.weight, LIMITS.weight[0], LIMITS.weight[1], fac?.weight ?? 10),
    enemies,
    mutations: cleanMutations(raw.mutations, fac?.mutations ?? []),
    perEnemy: num(raw.perEnemy, LIMITS.perEnemy[0], LIMITS.perEnemy[1], fac?.perEnemy ?? 1, true),
    guardian: cleanLeader(leaderRaw, fac?.guardian ?? undefined, leaders),
    setMutant: cleanSetMutant(raw.setMutant, fac?.setMutant),
  };
}

/** THE safety net: any data → a valid set. Unknown species / changes / variants fall away, a change only in its own slot (one per slot),
 * numbers inside their limits, places inside the level and off obstacles, at least one stage with at least one enemy per map, pools
 * without unknown ids, no double ids, missing parts from the factory; text that is no JSON → the factory. Never throws. */
export function sanitize(raw: unknown): EncounterSet {
  try {
    let data = raw;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch { return factorySet(); } }
    if (!obj(data)) return factorySet();
    // guardians and leaders share one id space (the HUD and the checks find them by id)
    const guards = new Set<string>();
    const maps: Record<string, MapDef> = {};
    const rawMaps = obj(data.maps) ? data.maps : null;
    if (rawMaps) {
      for (const [key, m] of Object.entries(rawMaps)) {
        const id = cleanId(key);
        if (!id || maps[id] || Object.keys(maps).length >= LIMITS.maps) continue;
        const clean = cleanMap(m, id, guards);
        if (clean) maps[id] = clean;
      }
    }
    if (!maps[DEFAULT_MAP]) maps[DEFAULT_MAP] = cleanMap(FACTORY.maps[DEFAULT_MAP], DEFAULT_MAP, guards)!;
    const ids = new Set<string>();
    const rawEnc = arr(data.encounters);
    const encounters = (rawEnc ?? FACTORY.encounters).slice(0, LIMITS.encounters)
      .map((e) => cleanEncounter(e, ids, guards)).filter((e): e is EncounterDef => !!e);
    // pools name only encounters that exist, each once
    for (const m of Object.values(maps)) for (const s of m.stages) s.after.pool = [...new Set(s.after.pool)].filter((id) => ids.has(id));
    return { version: 1, maps, encounters };
  } catch {
    return factorySet();
  }
}

// ---------------------------------------------------------------- reading the set
/** the map to play: unknown ids play area 1 (there is only its ground today) */
export function mapOf(set: EncounterSet, mapId = DEFAULT_MAP): MapDef {
  return set.maps[mapId] ?? set.maps[DEFAULT_MAP] ?? (FACTORY.maps[DEFAULT_MAP] as MapDef);
}

/** the changes an enemy wears: the species' own, a slot that `extra` fills replaced by it; slot order, one per slot */
export function mergeMods(own: readonly string[] | undefined, extra: readonly string[]): ModId[] {
  const mine = cleanMods(own ?? []), more = cleanMods(extra);
  const slotOf = (id: ModId) => modDef(id)!.slot;
  return SLOT_IDS.map((s) => more.find((id) => slotOf(id) === s) ?? mine.find((id) => slotOf(id) === s)).filter((id): id is ModId => !!id);
}

/** the encounter that comes after stage `stageIndex`: weighted from the stage's pool (empty pool = all), only those that are on, have a
 * weight and enemies. null when the stage has no encounter after it or nothing can come. `rnd` returns 0 ≤ x < 1. */
export function pickEncounter(set: EncounterSet, mapId: string, stageIndex: number, rnd: () => number): EncounterDef | null {
  const stage = mapOf(set, mapId).stages[stageIndex];
  if (!stage || !stage.after.on) return null;
  const pool = stage.after.pool.length ? new Set(stage.after.pool) : null;
  const list = set.encounters.filter((e) => e.on && e.weight > 0 && e.enemies.length > 0 && (!pool || pool.has(e.id)));
  const sum = list.reduce((n, e) => n + e.weight, 0);
  if (!list.length || !(sum > 0)) return null;
  let k = clamp(rnd(), 0, 0.999999) * sum;
  for (const e of list) { k -= e.weight; if (k < 0) return e; }
  return list[list.length - 1];
}

/** the random changes for one enemy of `enc`: `perEnemy` of the allowed ones, at most one per slot (fewer if the list runs out) */
export function rollMutations(enc: Pick<EncounterDef, 'mutations' | 'perEnemy'>, rnd: () => number): ModId[] {
  // only the mutations the player has unlocked (src/game/freischalt.ts; the factory: all of them, so nothing changes)
  const bag = cleanMutations(enc.mutations, []).filter(modFrei);
  const want = num(enc.perEnemy, LIMITS.perEnemy[0], LIMITS.perEnemy[1], 0, true);
  for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(clamp(rnd(), 0, 0.999999) * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
  const out: ModId[] = [], used = new Set<SlotId>();
  for (const id of bag) {
    if (out.length >= want) break;
    const slot = modDef(id)!.slot;
    if (used.has(slot)) continue;
    used.add(slot); out.push(id);
  }
  return out;
}

/** Gespräch 5: does a set mutant come among the `n` enemies of `enc` (not the leader)? -1 = no, else which one (0 … n-1). At most one per
 * encounter. Chance 0 (or off) never draws a die; chance 100 always brings one. `rnd` returns 0 ≤ x < 1. */
export function rollSetMutant(enc: Pick<EncounterDef, 'setMutant'>, n: number, rnd: () => number): number {
  const s = enc.setMutant;
  if (!s || !s.on || !(s.chance > 0) || !(n >= 1)) return -1;
  if (s.chance < 100 && rnd() * 100 >= s.chance) return -1;
  return Math.floor(clamp(rnd(), 0, 0.999999) * Math.floor(n));
}

/** the level as it was before stages: every group of every stage in ONE stage at once, no guardians, no encounters (for checks and
 * previews that want every species at hand from the start) */
export function flatSet(set: EncounterSet = FACTORY as EncounterSet, mapId = DEFAULT_MAP): EncounterSet {
  const out = copy(set), m = mapOf(out, mapId);
  m.stages = [{ id: 'alles', name: 'Alles', groups: m.stages.flatMap((s) => s.groups), guardians: [], after: { on: false, pool: [] } }];
  out.maps = { [m.id]: m };
  out.encounters = [];
  return out;
}

// ---------------------------------------------------------------- new entries (for the GM page; `updateEncounters` cleans them anyway)
export const blankGuardian = (sp: Species = 'zwick', x = 0, z = -6): GuardianDef => ({
  id: 'waechter', name: 'Neuer Wächter', text: '', sp, x, z, level: 2, mods: [], variant: null, hpMul: 1.5, dmgMul: 1, sizeMul: 1.15, xpMul: 2,
});
export const blankEncounter = (): EncounterDef => ({
  id: 'begegnung', name: 'Neue Begegnung', text: '', on: true, weight: 10, enemies: [{ sp: 'zwick', n: 3, level: 2 }], mutations: [], perEnemy: 1, guardian: null,
  setMutant: { ...SET_MUTANT_OFF, sets: [] },
});
export const blankStage = (n = 1): StageDef => ({ id: `stufe-${n}`, name: `Stufe ${n}`, groups: [], guardians: [], after: { on: false, pool: [] } });

// ---------------------------------------------------------------- storage
export const ENCOUNTER_KEY = 'ab.encounters.v1';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
let store: Store | null = null;
let current: EncounterSet = factorySet();
const listeners = new Set<() => void>();
/** JSON with sorted keys: two sets that mean the same give the same text */
const canon = (o: unknown): string => JSON.stringify(o, (_k, v: unknown) => (obj(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v));
/** do two sets mean the same? */
export const sameSet = (a: unknown, b: unknown): boolean => canon(a) === canon(b);
const FACTORY_TEXT = canon(FACTORY);

const defaultStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

export const isFactorySet = (set: EncounterSet = current): boolean => canon(set) === FACTORY_TEXT;

function persist() {
  try {
    if (isFactorySet(current)) store?.removeItem(ENCOUNTER_KEY);
    else store?.setItem(ENCOUNTER_KEY, JSON.stringify(current));
  } catch { /* storage full or blocked: the set still counts until the page closes */ }
  listeners.forEach((fn) => { try { fn(); } catch { /* a listener must not break saving */ } });
}

/** read the saved set (cleaned) and make it the current one; call once at start. Without storage (checks) it is the factory. */
export function loadEncounters(storage: Store | null = defaultStore()): EncounterSet {
  store = storage;
  let text: string | null = null;
  try { text = store?.getItem(ENCOUNTER_KEY) ?? null; } catch { text = null; }
  current = text ? sanitize(text) : factorySet();
  return current;
}

/** the set that counts now (do not change it in place: use `updateEncounters`) */
export const currentSet = (): EncounterSet => current;

/** clean `set` and save it as the current one; returns what was saved */
export function saveEncounters(set: unknown): EncounterSet {
  current = sanitize(set);
  persist();
  return current;
}

/** change a copy of the current set in `fn` (or return a new one), then clean and save it */
export function updateEncounters(fn: (draft: EncounterSet) => EncounterSet | void): EncounterSet {
  const draft = copy(current);
  let next: unknown = draft;
  try { next = fn(draft) ?? draft; } catch { return current; }
  return saveEncounters(next);
}

export function resetEncounters(): EncounterSet {
  current = factorySet();
  persist();
  return current;
}

/** call `fn` after every change; returns the way to stop */
export function onEncounters(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** the current set as JSON text (for copying) / a set from JSON text (cleaned; broken text → factory) */
export const exportEncounters = (): string => JSON.stringify(current, null, 2);
export const importEncounters = (text: string): EncounterSet => saveEncounters(sanitize(text));
