/** Test profiles of the GM test bar (Gespräch 6, step 5): what the GM set in the middle of a fight, saved under a name on this device and put
 * on again with one tap. Only the test bar (src/ui/gmtest.ts) uses this, and only on an unlocked device – for players nothing here runs.
 * (Not the GM room's page "Testprofile & Seed", src/ui/gmprofile.ts with `ab.testprofile.v1`: that one keeps planets, workshop and encounters;
 * this one keeps the test bar's state of a fight.)
 *
 * A profile holds: name, unverwundbar, Tempo (Pause / 1× / 2×), the seed (or none = "zufällig": the run that plays), the blob's parts with their
 * levels, the GM's changes per kind of enemy (`SpeciesRules`, src/game/gmtest.ts), the planet's boss (call it at once, its phase to start
 * with), the artefacts (step 6: given on loading, as if found; a profile saved before has none and loads as ever), the tab of the bar, and
 * whether it is put on at the start of every GM run ("Beim Start laden", at most one profile).
 *
 * Kept in localStorage under `ab.gmtest.v1` as `{ v: 1, profiles: [...] }`, at most `PROFILE_MAX`. Everything read (the storage, a text the GM
 * pastes) goes through `sanitizeGmTest` / `sanitizeProfile`: limits as in the enemy window, unknown kinds / parts / changes drop out, names are
 * cleaned and never twice, ids are unique, at most one "Beim Start". It never throws, and cleaning twice gives what cleaning once gave.
 * A storage that cannot be read or written: the profiles go on in this tab's memory, with a note. */
import { clamp } from '../core/math.ts';
import { ARTEFACTS, BASE_SPECIES, PARTS, type ArtefactId, type PartId, type Species } from './data.ts';
import { BEHAVIOURS, FIELDS, MODS, clampField, type Behaviour, type ModId } from './aliens.ts';
import { BOSS_LIMITS } from './boss.ts';
import type { Sim } from './sim.ts';
import {
  ARTEFACT_IDS, GMTEST_KEY, PART_IDS, PART_MAX, SEED_MAX, RULE_STATS, applyGmTest, giveArtefact, applySpeciesRules, bossFoe, bossPhaseBlock, bossPhaseTo, callBoss, canCallBoss,
  LIFE_K_MAX, LIFE_K_MIN, clampLifeK, grantPart, partLevel, type GmTestState, type SpeciesRule, type SpeciesRules,
} from './gmtest.ts';

export { GMTEST_KEY };
/** the version of what is stored */
export const GMTEST_VERSION = 1;
/** so many profiles at most */
export const PROFILE_MAX = 30;
/** a name is at most so long */
export const NAME_MAX = 40;
/** the highest start phase (the bosseditor's most phases) */
export const BOSS_PHASE_MAX = BOSS_LIMITS.phasen[1];

export type Tempo = 'pause' | 1 | 2;
export const TEMPOS: readonly Tempo[] = ['pause', 1, 2];
export type ProfileTab = 'steuern' | 'messung';

export interface GmProfile {
  id: string;
  name: string;
  god: boolean;
  tempo: Tempo;
  /** null = "zufällig": loading leaves the run that plays */
  seed: number | null;
  /** part → level 1 … PART_MAX (missing = not grown) */
  parts: Partial<Record<PartId, number>>;
  species: SpeciesRules;
  /** the planet's boss: call it at once; the phase to start with (1 = its first; later ones are jumped to once it is in the fight) */
  boss: { call: boolean; phase: number };
  /** step 6: the artefacts given on loading (known ones, each once, in the order of the data table; missing in an old profile = none) */
  artefacts: ArtefactId[];
  tab: ProfileTab;
  /** put on at the start of every GM run (at most one profile) */
  auto: boolean;
}
export interface GmTestSave { v: typeof GMTEST_VERSION; profiles: GmProfile[] }

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const SPECIES_IDS = Object.keys(BASE_SPECIES) as Species[];
const PROFILE_KEYS = ['name', 'god', 'tempo', 'seed', 'parts', 'species', 'boss', 'artefacts', 'tab', 'auto'];

// ---------------------------------------------------------------- cleaning
/** control signs, zero-width signs, line / paragraph separators, direction marks (they would hide or turn a name) */
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g;
/** a name as people see it: no control signs, one space between words, at most NAME_MAX signs (empty = '') */
export function cleanName(x: unknown): string {
  if (typeof x !== 'string') return '';
  const s = x.replace(INVISIBLE, ' ').replace(/\s+/g, ' ').trim();
  return [...s].slice(0, NAME_MAX).join('').trim();
}
/** `name`, or "name (2)", "name (3)" … – the first that is not taken (case does not count); always at most NAME_MAX signs */
export function freeName(name: string, taken: Iterable<string>): string {
  const have = new Set([...taken].map((n) => n.toLowerCase()));
  if (!have.has(name.toLowerCase())) return name;
  for (let k = 2; ; k++) {
    const tail = ` (${k})`, n = `${[...name].slice(0, NAME_MAX - tail.length).join('').trim()}${tail}`;
    if (!have.has(n.toLowerCase())) return n;
  }
}

/** a seed as stored: a whole number 1 … SEED_MAX (also as digits), else null (= zufällig) */
export function cleanSeed(x: unknown): number | null {
  const n = typeof x === 'number' ? x : typeof x === 'string' && /^\s*\d{1,10}\s*$/.test(x) ? Number(x) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= SEED_MAX ? n : null;
}

/** one kind's rule: known values inside the enemy window's limits, a known way of fighting, known changes; null when nothing is left */
export function cleanRule(x: unknown): SpeciesRule | null {
  if (!isObj(x)) return null;
  const r: SpeciesRule = {};
  const life = x.life;
  if (typeof life === 'number' && Number.isFinite(life)) r.life = clampLifeK(life);
  for (const id of RULE_STATS) {
    const v = x[id];
    if (typeof v === 'number' && Number.isFinite(v)) r[id] = clampField(id, v);
  }
  if (typeof x.kind === 'string' && (BEHAVIOURS as readonly string[]).includes(x.kind)) r.kind = x.kind as Behaviour;
  if (isObj(x.mods)) {
    const mods: Partial<Record<ModId, boolean>> = {};
    for (const m of MODS) { const on = x.mods[m.id]; if (typeof on === 'boolean') mods[m.id] = on; }
    // one change per place on: the first one counts, the others of the place go (like the window, where on takes the place)
    const placed = new Set<string>();
    for (const m of MODS) if (mods[m.id] === true) { if (placed.has(m.slot)) delete mods[m.id]; else placed.add(m.slot); }
    if (Object.keys(mods).length) r.mods = mods;
  }
  return Object.keys(r).length ? r : null;
}

export function cleanRules(x: unknown): SpeciesRules {
  const out: SpeciesRules = {};
  if (!isObj(x)) return out;
  for (const sp of SPECIES_IDS) { const r = cleanRule(x[sp]); if (r) out[sp] = r; }
  return out;
}

export function cleanParts(x: unknown): Partial<Record<PartId, number>> {
  const out: Partial<Record<PartId, number>> = {};
  if (!isObj(x)) return out;
  for (const p of PART_IDS) {
    const v = x[p];
    if (typeof v === 'number' && Number.isFinite(v)) { const lv = clamp(Math.round(v), 0, PART_MAX); if (lv > 0) out[p] = lv; }
  }
  return out;
}

/** the artefacts of a profile: a list of known ids, each once, in the order of the data table (anything else: none) */
export function cleanArtefacts(x: unknown): ArtefactId[] {
  if (!Array.isArray(x)) return [];
  return ARTEFACT_IDS.filter((a) => x.includes(a));
}

const ID_RE = /^[a-z0-9]{1,16}$/;

/** One profile, cleaned (its id and name are made unique by `sanitizeGmTest`). null: not a profile at all (not an object, or nothing of one in it). */
export function sanitizeProfile(x: unknown, i = 0): GmProfile | null {
  if (!isObj(x) || !PROFILE_KEYS.some((k) => k in x)) return null;
  const tempo: Tempo = x.tempo === 'pause' || x.tempo === 2 || x.tempo === 1 ? x.tempo : 1;
  const b = isObj(x.boss) ? x.boss : {};
  const phase = typeof b.phase === 'number' && Number.isFinite(b.phase) ? clamp(Math.round(b.phase), 1, BOSS_PHASE_MAX) : 1;
  return {
    id: typeof x.id === 'string' && ID_RE.test(x.id) ? x.id : '',
    name: cleanName(x.name) || `Profil ${i + 1}`,
    god: x.god === true,
    tempo,
    seed: cleanSeed(x.seed),
    parts: cleanParts(x.parts),
    species: cleanRules(x.species),
    boss: { call: b.call === true, phase },
    artefacts: cleanArtefacts(x.artefacts),
    tab: x.tab === 'messung' ? 'messung' : 'steuern',
    auto: x.auto === true,
  };
}

/** the profiles of a stored value or a pasted text: `{ v, profiles }`, a list, or one profile */
function rawList(x: unknown): unknown[] {
  if (Array.isArray(x)) return x;
  if (isObj(x) && Array.isArray(x.profiles)) return x.profiles;
  if (isObj(x)) return [x];
  return [];
}

/** Clean a whole store: every profile cleaned (what is no profile drops out), at most PROFILE_MAX, names and ids unique, at most one
 * "Beim Start". Never throws; sanitizeGmTest(sanitizeGmTest(x)) equals sanitizeGmTest(x). */
export function sanitizeGmTest(x: unknown): GmTestSave {
  const list: GmProfile[] = [];
  for (const raw of rawList(x)) {
    if (list.length >= PROFILE_MAX) break;
    const p = sanitizeProfile(raw, list.length);
    if (p) list.push(p);
  }
  return { v: GMTEST_VERSION, profiles: settle(list) };
}

/** names and ids unique (the first one keeps its own), at most one "Beim Start" (the first) */
function settle(list: GmProfile[]): GmProfile[] {
  const names: string[] = [], ids = new Set<string>();
  for (const p of list) { if (p.id && !ids.has(p.id)) ids.add(p.id); else p.id = ''; }
  let k = 1, auto = false;
  for (const p of list) {
    p.name = freeName(p.name, names);
    names.push(p.name);
    if (!p.id) { while (ids.has(`p${k}`)) k++; p.id = `p${k}`; ids.add(p.id); }
    if (p.auto) { if (auto) p.auto = false; else auto = true; }
  }
  return list;
}

// ---------------------------------------------------------------- what a profile takes from the bar, and puts on again
/** what the bar knows when a profile is saved (src/ui/gmtest.ts) */
export interface ProfileSource {
  sim: Sim;
  state: GmTestState;
  paused: boolean;
  speed: number;
  tab: ProfileTab;
  /** keep the run's seed (else "zufällig") */
  keepSeed: boolean;
  boss: { call: boolean; phase: number };
}
/** the profile of what is set now (cleaned; its id is given by the store) */
export function captureProfile(name: string, src: ProfileSource): GmProfile {
  const parts: Partial<Record<PartId, number>> = {};
  for (const p of PART_IDS) { const lv = partLevel(src.sim, p); if (lv > 0) parts[p] = lv; }
  return sanitizeProfile({
    name, god: src.state.god, tempo: src.paused ? 'pause' : src.speed >= 2 ? 2 : 1, seed: src.keepSeed ? src.sim.seed : null, parts,
    species: src.state.species ?? {}, boss: src.boss, artefacts: ARTEFACT_IDS.filter((a) => src.sim.artefacts.has(a)), tab: src.tab, auto: false,
  })!;
}

/** a deep copy of the rules (the state gets its own objects: a rule changed later never changes the stored profile) */
export const copyRules = (r: SpeciesRules): SpeciesRules => cleanRules(JSON.parse(JSON.stringify(r)));

/** what loading did, for the bar's message */
export interface Applied { grown: PartId[]; ruled: number; called: boolean; phase: number | null; /** step 6: the artefacts given now */ arts: ArtefactId[] }

/** Put a profile on a run (after its restart with the profile's seed, when it has one): unverwundbar, the parts up to their levels (through the
 * real choice, `grantPart`; a part above the profile's level stays – a run cannot lose a part), the artefacts (given as if found; one the run
 * has already stays, like a part), the rules per kind (they replace the state's; every plain enemy of a ruled kind gets them now), the boss called. The start phase is returned: the bar jumps there once the boss is in the
 * fight (`bossStartPhase` after every step). Tempo and tab are the bar's. */
export function applyProfile(sim: Sim, state: GmTestState, p: GmProfile): Applied {
  state.god = p.god;
  state.species = copyRules(p.species);
  applyGmTest(sim, state, true);
  const grown: PartId[] = [];
  for (const id of PART_IDS) {
    const want = p.parts[id] ?? 0;
    while (partLevel(sim, id) < want) { if (!grantPart(sim, id)) break; if (!grown.includes(id)) grown.push(id); }
  }
  const arts = p.artefacts.filter((a) => giveArtefact(sim, a));
  const ruled = applySpeciesRules(sim, state.species);
  const called = p.boss.call && canCallBoss(sim) ? callBoss(sim) : false;
  return { grown, ruled, called, arts, phase: p.boss.phase > 1 && sim.bossSet ? Math.min(p.boss.phase, sim.boss?.of ?? 1) - 1 : null };
}

/** the start phase (index from 0) once the boss is in the fight: true when it is done (or can never be: beaten, no such phase, the run over) */
export function bossStartPhase(sim: Sim, i: number): boolean {
  const B = sim.boss;
  if (!B || !sim.bossSet || sim.over || B.state === 'tot' || i >= B.of || (i <= B.phase && B.state === 'kampf')) return true;
  if (!bossFoe(sim) || B.wandel > 0) return false;
  if (bossPhaseBlock(sim, i)) return false;
  return bossPhaseTo(sim, i) !== null;
}

/** a profile in a few words for its row ("Seed 123 · unverwundbar · 2× · 3 Teile · 2 Arten · Boss Phase 3") */
export function profileText(p: GmProfile): string {
  const parts = PART_IDS.filter((id) => p.parts[id]).map((id) => `${PARTS[id].name} ${p.parts[id]}`);
  const kinds = SPECIES_IDS.filter((sp) => p.species[sp]).map((sp) => BASE_SPECIES[sp].name);
  return [
    p.seed !== null ? `Seed ${p.seed}` : 'Seed zufällig',
    p.god ? 'unverwundbar' : '',
    p.tempo === 'pause' ? 'Pause' : `${p.tempo}×`,
    parts.length ? parts.join(', ') : 'keine Teile',
    kinds.length ? `Arten: ${kinds.join(', ')}` : '',
    p.artefacts.length ? `Artefakte: ${p.artefacts.map((a) => ARTEFACTS[a].name).join(', ')}` : '',
    p.boss.call ? `Boss rufen${p.boss.phase > 1 ? `, Phase ${p.boss.phase}` : ''}` : p.boss.phase > 1 ? `Boss ab Phase ${p.boss.phase}` : '',
    p.tab === 'messung' ? 'Reiter Messung' : '',
  ].filter(Boolean).join(' · ');
}

// ---------------------------------------------------------------- the store
type Storage1 = Pick<Storage, 'getItem' | 'setItem'>;

/** The profiles of this device. `storage`: localStorage (or a stand-in); null or one that throws = only this tab's memory, with a note. */
export class GmProfiles {
  profiles: GmProfile[] = [];
  /** what the bar should say about the storage ('' = all well) */
  note = '';
  /** true: writing does not go (the profiles live in this tab only) */
  memory = false;
  private storage: Storage1 | null;
  constructor(storage: Storage1 | null) { this.storage = storage; this.load(); }

  load() {
    let raw: string | null = null;
    this.note = '';
    try {
      if (!this.storage) throw new Error('none');
      raw = this.storage.getItem(GMTEST_KEY);
    } catch {
      this.memory = true;
      this.note = 'Speicher gesperrt – Profile gelten nur in diesem Tab.';
      return;
    }
    if (raw === null) { this.profiles = []; return; }
    let data: unknown;
    try { data = JSON.parse(raw); } catch { data = undefined; }
    if (isObj(data) && typeof data.v === 'number' && data.v > GMTEST_VERSION) {
      // a newer version (another build): read what fits, never write over it
      this.memory = true;
      this.note = 'Profile aus einer neueren Version – hier nur gelesen, Änderungen gelten nur in diesem Tab.';
    } else if (data === undefined || !(Array.isArray(data) || isObj(data))) {
      this.note = 'Gespeicherte Profile waren unlesbar – neu angefangen (beim nächsten Speichern ersetzt).';
    }
    this.profiles = sanitizeGmTest(data).profiles;
  }

  private write(): boolean {
    this.profiles = sanitizeGmTest({ v: GMTEST_VERSION, profiles: this.profiles }).profiles;
    if (this.memory) return false;
    try {
      this.storage!.setItem(GMTEST_KEY, JSON.stringify({ v: GMTEST_VERSION, profiles: this.profiles } satisfies GmTestSave));
      if (this.note.startsWith('Gespeicherte Profile waren unlesbar')) this.note = '';
      return true;
    } catch {
      this.memory = true;
      this.note = 'Speichern ging nicht – Profile gelten nur in diesem Tab.';
      return false;
    }
  }

  byId(id: string) { return this.profiles.find((p) => p.id === id) ?? null; }
  /** the profile marked "Beim Start laden" */
  get auto() { return this.profiles.find((p) => p.auto) ?? null; }
  get full() { return this.profiles.length >= PROFILE_MAX; }

  /** a new profile (its name made free); null when the list is full */
  add(p: GmProfile): GmProfile | null {
    if (this.full) return null;
    const np: GmProfile = { ...p, id: '', auto: false, name: freeName(cleanName(p.name) || `Profil ${this.profiles.length + 1}`, this.profiles.map((q) => q.name)) };
    this.profiles.push(np);
    this.write();
    return this.profiles[this.profiles.length - 1];
  }
  /** what is set now over a profile: its name, id and "Beim Start" stay */
  overwrite(id: string, p: GmProfile): GmProfile | null {
    const i = this.profiles.findIndex((q) => q.id === id);
    if (i < 0) return null;
    const old = this.profiles[i];
    this.profiles[i] = { ...p, id: old.id, name: old.name, auto: old.auto };
    this.write();
    return this.profiles[i];
  }
  /** a new name (cleaned, made free among the others); null when the name is empty or the profile is gone */
  rename(id: string, name: string): GmProfile | null {
    const p = this.byId(id), n = cleanName(name);
    if (!p || !n) return null;
    p.name = freeName(n, this.profiles.filter((q) => q !== p).map((q) => q.name));
    this.write();
    return this.byId(id);
  }
  remove(id: string): boolean {
    const n = this.profiles.length;
    this.profiles = this.profiles.filter((p) => p.id !== id);
    if (this.profiles.length === n) return false;
    this.write();
    return true;
  }
  /** mark one profile "Beim Start laden" (null / the marked one again: none) */
  setAuto(id: string | null): GmProfile | null {
    const p = id ? this.byId(id) : null;
    const on = !!p && !p.auto;
    for (const q of this.profiles) q.auto = false;
    if (p && on) p.auto = true;
    this.write();
    return on && id ? this.byId(id) : null;
  }

  /** one profile as text (JSON, without its id and "Beim Start") */
  exportText(id: string): string | null {
    const p = this.byId(id);
    if (!p) return null;
    const rest: Partial<GmProfile> = { ...p };
    delete rest.id; delete rest.auto;
    return JSON.stringify({ v: GMTEST_VERSION, profiles: [rest] }, null, 1);
  }
  /** Take profiles from a text (one profile, a list, or a whole store): each cleaned, added with a free name (never "Beim Start"). Garbage
   * changes nothing and says so. */
  importText(text: string): { added: GmProfile[]; skipped: number; error?: string } {
    let data: unknown;
    try { data = JSON.parse(text); } catch { return { added: [], skipped: 0, error: 'Kein lesbarer Text (JSON) – nichts geändert.' }; }
    const found = rawList(data).map((x, i) => sanitizeProfile(x, this.profiles.length + i)).filter((p): p is GmProfile => !!p);
    if (!found.length) return { added: [], skipped: 0, error: 'Darin steht kein Testprofil – nichts geändert.' };
    const room = Math.max(0, PROFILE_MAX - this.profiles.length);
    if (!room) return { added: [], skipped: found.length, error: `Schon ${PROFILE_MAX} Profile – erst eins löschen.` };
    const from = this.profiles.length, take = found.slice(0, room);
    for (const p of take) this.profiles.push({ ...p, id: '', auto: false, name: freeName(p.name, this.profiles.map((q) => q.name)) });
    this.write();
    return { added: this.profiles.slice(from, from + take.length), skipped: found.length - take.length };
  }
}

/** the GM's limits of a value (the same as the enemy window), for the check */
export const RULE_LIMITS: Readonly<Record<'life' | (typeof RULE_STATS)[number], readonly [number, number]>> = {
  life: [LIFE_K_MIN, LIFE_K_MAX], dmg: [FIELDS.dmg.min, FIELDS.dmg.max], speed: [FIELDS.speed.min, FIELDS.speed.max], range: [FIELDS.range.min, FIELDS.range.max], cd: [FIELDS.cd.min, FIELDS.cd.max],
};
