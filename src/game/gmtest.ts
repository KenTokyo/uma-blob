/** The Game Master's test tools in the middle of a fight (Gespräch 6). Only the GM test bar (src/ui/gmtest.ts) uses this, and only on an unlocked device
 * (`gmUnlocked()`, src/ui/gm.ts): for players nothing here ever runs, so their runs stay exactly as they were.
 *
 * What it does is plain functions on a `Sim` plus one small state that outlives a run (a restart builds a new Sim, `applyGmTest` puts the state on it):
 *  - step 1 (built): unverwundbar (`sim.gm.god`), a part at once through the real choice (`grantPart` → `sim.choose`), the seed of a run.
 *  - step 2 (built): one enemy's own values (life, blow, pace, reach, pause, way of fighting, changes – on that one enemy only, never on the
 *    workshop's species table), the boss phase by life thirds, an attack on demand (the enemy's own blow / shot / heal and its changes' moves,
 *    a blob part on the nearest target) – each through the Sim's own ways, so effects, sounds and events come as in the fight.
 *  - step 3 (built): Messung – damage and healing read live from the Sim's events (`GmMeter`, fed by game.ts `gmFeed` once per step; it only
 *    reads, the Sim's sums stay untouched): time in Sim seconds, dealt per source, taken per enemy kind / guardian and per way, healing, kills,
 *    the chosen enemies' lives. Reset by hand and by every new run.
 *  - step 4 (built): the real boss of the planet (src/game/boss.ts) – call it now, jump into a phase (only forward), set off its blow or an
 *    ability of the phase, all through the Sim's own ways; the Messung gives it its own row (Grundangriff vs. Fähigkeit, per phase, its brood
 *    as its helpers).
 *  - step 5 (built): Art-Änderungen – an enemy's changes taken over for every plain enemy of its kind in the test run (`SpeciesRules` in
 *    `GmTestState.species`, put on by `applySpeciesRules` after every step; the workshop's table stays untouched). The test profiles that keep
 *    all of it under a name (localStorage `GMTEST_KEY`, cleaned on load) live in src/game/gmtestprofile.ts.
 *  - step 6 (built, Gespräch 6 „Game Master hat alle Rechte“): Artefakte – each one given or taken at once, as if found (`giveArtefact` /
 *    `takeArtefact`); Lauf – jump forward to stage N, skip a section / a wave, a level-up now, life full, win now (`jumpToStufe`,
 *    `skipSection`, `levelUpNow`, `healNow`, `winNow`), all through the Sim's own ways. See the section at the end of this file. */
import { clamp } from '../core/math.ts';
import { ARTEFACTS, BASE_SPECIES, PARTS, SOURCE_NAMES, type ArtefactId, type PartId, type Source, type Species, type SpeciesDef } from './data.ts';
import { BEHAVIOUR_NAMES, BEHAVIOUR_RANGE, FIELDS, MODS, SHOOTER_MIN_RANGE, clampField, modDef, type Behaviour, type ModId } from './aliens.ts';
import { regenPerSecond } from './blobprofile.ts';
import { BOSS_MOVES, GROUND_BY, HYPNO, MOD_NUMBERS, VARIANT_NUMBERS, type BossMove, type Enemy, type Ev, type Fighter, type Offer, type Sim } from './sim.ts';
import { BOSS_TIMES, FAEHIGKEITEN, type BossSet } from './boss.ts';

/** where the test profiles are kept (step 5, src/game/gmtestprofile.ts) */
export const GMTEST_KEY = 'ab.gmtest.v1';
/** the highest level a part can reach (the level-up choice offers "Stufe" up to this, `Sim.offers`) */
export const PART_MAX = 3;
/** a seed the bar accepts: what `rng` can tell apart (32 bits), never 0 */
export const SEED_MAX = 0xffffffff;
/** every part of the blob in the order of the data table */
export const PART_IDS = Object.keys(PARTS) as PartId[];

/** what the test bar keeps between runs (in memory; step 5 saves it with the rest as a test profile) */
export interface GmTestState {
  /** UMA unverwundbar: the blob and its split ones take no damage */
  god: boolean;
  /** step 5: the GM's changes per kind of enemy, for every plain one of the kind in the test run (missing = none) */
  species?: SpeciesRules;
}

export const createGmTest = (): GmTestState => ({ god: false, species: {} });

// ---------------------------------------------------------------- the state on a run
/** put the test state on a run. `unlocked` false (logged out, a player's device): every trace goes, the Sim is a player's again */
export function applyGmTest(sim: Sim, state: GmTestState, unlocked: boolean) {
  if (!unlocked || !state.god) { clearGmTest(sim); return; }
  if (sim.gm?.god !== true) sim.gm = { god: true };
}

/** take everything of the test bar off a run (the field is gone, as if it never was) */
export function clearGmTest(sim: Sim) {
  if (sim.gm !== undefined) delete sim.gm;
}

export const isGod = (sim: Sim) => sim.gm?.god === true;

// ---------------------------------------------------------------- Mutation sofort
/** the part's level now (0 = not grown) */
export const partLevel = (sim: Sim, part: PartId) => sim.parts.get(part) ?? 0;

/** the offer the real level-up would make for this part: new, one level up, or null at the top */
export function offerFor(sim: Sim, part: PartId): Offer | null {
  const lv = partLevel(sim, part);
  if (lv >= PART_MAX) return null;
  return lv <= 0 ? { kind: 'neu', part } : { kind: 'stufe', part, to: lv + 1 };
}

/** Give a part at once, without a level-up: the same way as the real choice (`sim.choose`), so whatever a choice does to the parts happens here too.
 * What a choice does besides (one waiting level-up used up, +15 % life) is put back: a test should not hand out life or eat a level-up.
 * Returns the offer that was taken, or null when the part is already at the top. */
export function grantPart(sim: Sim, part: PartId): Offer | null {
  const o = offerFor(sim, part);
  if (!o) return null;
  const pending = sim.pending;
  const life = sim.blobs.map((b) => [b, b.hp, b.max] as const);
  sim.choose(o);
  sim.pending = pending;
  for (const [b, hp, max] of life) if (b.max === max) b.hp = Math.min(hp, b.max);
  return o;
}

// ---------------------------------------------------------------- the seed
/** a seed as typed: whole digits only, 1 … SEED_MAX; anything else is null */
export function parseSeed(text: string): number | null {
  const t = text.trim();
  if (!/^\d{1,10}$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= SEED_MAX ? n : null;
}

// ---------------------------------------------------------------- Gegner: wählen (step 2)
/** the enemies the bar can choose: alive, no echo of the encore show; the planet's boss first, then guardians, then in the order they came (a stable list for taps) */
export function livingFoes(sim: Sim): Enemy[] {
  return sim.enemies.filter((e) => e.alive && !e.dummy).sort((a, b) => Number(!!b.boss) - Number(!!a.boss) || Number(!!b.unique) - Number(!!a.unique) || a.id - b.id);
}
/** the living enemy with this id (an echo never), or null when it is gone */
export const foeById = (sim: Sim, id: number): Enemy | null => sim.enemies.find((e) => e.id === id && e.alive && !e.dummy) ?? null;
/** guardians (unique aliens, also an encounter's leader) count as bosses */
export const isBoss = (e: Enemy) => !!e.unique;
/** the nearest living blob (what the enemy goes for in the fight) */
function preyOf(sim: Sim, e: Enemy): Fighter | null {
  let best: Fighter | null = null, bd = Infinity;
  for (const b of sim.blobs) { if (!b.alive) continue; const d = Math.hypot(b.x - e.x, b.z - e.z); if (d < bd) { bd = d; best = b; } }
  return best;
}

// ---------------------------------------------------------------- Gegner: Werte (step 2)
/** the most life the bar lets one enemy have */
export const LIFE_MAX = 9999;
export type StatId = 'hp' | 'max' | 'dmg' | 'speed' | 'range' | 'cd';
type DefStat = 'dmg' | 'speed' | 'range' | 'cd';
export const STAT_IDS: readonly StatId[] = ['hp', 'max', 'dmg', 'speed', 'range', 'cd'];
/** label, decimals and the step of a plus/minus (life: a tenth of the most life, so it fits a small beetle and a fat guardian) */
export const STATS: Record<StatId, { label: string; digits: number; step: (e: Enemy) => number }> = {
  hp: { label: 'Leben', digits: 0, step: (e) => Math.max(1, Math.round(e.max / 10)) },
  max: { label: 'Leben max', digits: 0, step: (e) => Math.max(1, Math.round(e.max / 10)) },
  dmg: { label: 'Schaden', digits: FIELDS.dmg.digits, step: () => FIELDS.dmg.step },
  speed: { label: 'Tempo', digits: FIELDS.speed.digits, step: () => FIELDS.speed.step },
  range: { label: 'Reichweite', digits: FIELDS.range.digits, step: () => FIELDS.range.step },
  cd: { label: 'Angriffspause', digits: FIELDS.cd.digits, step: () => FIELDS.cd.step },
};
/** limits of a value for this enemy (life: 1 … its most life; the rest: the workshop's limits) */
export function statLimits(e: Enemy, id: StatId): [number, number] {
  if (id === 'hp') return [1, Math.max(1, e.max)];
  if (id === 'max') return [1, LIFE_MAX];
  return [FIELDS[id].min, FIELDS[id].max];
}
export function statOf(e: Enemy, id: StatId): number {
  return id === 'hp' ? e.hp : id === 'max' ? e.max : e.def[id];
}

/** what the GM changed on one enemy: its own copy of the species values (`def`, the one on the enemy now) and the changes, so they can be put
 * on again when the workshop builds the enemy's values anew (`refitEnemies` after a workshop change; see `keepEdits`). Kept per enemy object:
 * nothing on the Sim, gone with the enemy. */
interface Edit { def: SpeciesDef; vals: Partial<Record<DefStat, number>>; mods?: ModId[]; kind?: Behaviour; /** step 5: its changes before the GM's first one */ orig: ModId[] }
const edits = new WeakMap<Enemy, Edit>();

/** the Sim's own measure of an enemy's life and size (private in sim.ts; the same numbers the workshop uses on living enemies) */
const maxOf = (sim: Sim, e: Enemy) => sim['maxOf'](e);
const radiusOf = (sim: Sim, e: Enemy) => sim['radiusOf'](e);

/** the enemy's own values: the first change copies what counts now (the live species table is shared by every plain enemy of the kind and
 * must never change here); after the workshop rebuilt them, the GM's changes go on again */
function own(sim: Sim, e: Enemy): Edit {
  const ed = edits.get(e);
  if (ed && ed.def === e.def) return ed;
  // the mods list is kept by reference: the beetle's 3D parts are only rebuilt when it really changes (src/creatures/beetles.ts)
  const def: SpeciesDef = { ...e.def };
  const next: Edit = { def, vals: { ...ed?.vals }, kind: ed?.kind, orig: ed?.orig ?? foeMods(e) };
  for (const [k, v] of Object.entries(next.vals) as [DefStat, number][]) def[k] = v;
  if (next.kind) { def.ranged = next.kind !== 'nah'; def.healer = next.kind === 'heiler'; }
  e.def = def;
  edits.set(e, next);
  if (ed?.mods) putMods(sim, e, next, ed.mods);
  return next;
}

/** the workshop rebuilt the values of living enemies (src/ui/hud.ts → `sim.refitEnemies`): the GM's changes go on again (life as the workshop scaled it) */
export function keepEdits(sim: Sim) {
  for (const e of sim.enemies) { const ed = e.alive ? edits.get(e) : undefined; if (ed && ed.def !== e.def) own(sim, e); }
}
/** has the GM changed this enemy? */
export const isEdited = (e: Enemy) => edits.has(e);

/** set one value of this one enemy, inside its limits; returns the value that counts now */
export function setStat(sim: Sim, e: Enemy, id: StatId, v: number): number {
  if (!Number.isFinite(v)) return statOf(e, id);
  const [lo, hi] = statLimits(e, id);
  if (id === 'hp') { e.hp = clamp(Math.round(v), lo, hi); return e.hp; }
  if (id === 'max') { e.max = clamp(Math.round(v), lo, hi); e.hp = Math.min(e.hp, e.max); return e.max; }
  const ed = own(sim, e);
  const n = clampField(id, v);
  ed.vals[id] = n; ed.def[id] = n;
  return n;
}
/** one step up (+1) or down (−1) */
export const nudgeStat = (sim: Sim, e: Enemy, id: StatId, dir: 1 | -1) => setStat(sim, e, id, statOf(e, id) + dir * STATS[id].step(e));

/** the way of fighting of this enemy (a healer also shoots) */
export const kindOf = (e: Enemy): Behaviour => e.def.healer ? 'heiler' : e.def.ranged ? 'fern' : 'nah';
export const KIND_NAMES = BEHAVIOUR_NAMES;
/** change it (like the workshop: a range that does not fit the new way – a fist with a spit range, a shooter on its target – gets a fitting one) */
export function setKind(sim: Sim, e: Enemy, b: Behaviour) {
  const ed = own(sim, e);
  ed.kind = b;
  ed.def.ranged = b !== 'nah'; ed.def.healer = b === 'heiler';
  const shooter = b !== 'nah', r = ed.def.range;
  if (shooter ? r < SHOOTER_MIN_RANGE : r >= SHOOTER_MIN_RANGE) setStat(sim, e, 'range', BEHAVIOUR_RANGE[b]);
}

// ---------------------------------------------------------------- Gegner: Mutationen (step 2)
/** the changes this enemy wears now (known ids only, in the order of `MODS`) */
export const foeMods = (e: Enemy): ModId[] => MODS.filter((m) => e.def.mods?.includes(m.id)).map((m) => m.id);

/** put a list of changes on the enemy: its life and size follow the way the workshop's do on living enemies (the share of life stays, a
 * life the GM set by hand keeps its proportion), a Wut that is gone stops glowing; a new list = the 3D parts are built anew */
function putMods(sim: Sim, e: Enemy, ed: Edit, list: ModId[]) {
  const lifeBefore = maxOf(sim, e), sizeBefore = radiusOf(sim, e);
  if (list.length) ed.def.mods = [...list]; else delete ed.def.mods;
  ed.mods = [...list];
  const lifeAfter = maxOf(sim, e), sizeAfter = radiusOf(sim, e);
  if (lifeAfter !== lifeBefore) {
    const max = clamp(Math.round(e.max * lifeAfter / lifeBefore), 1, LIFE_MAX);
    e.hp = clamp(Math.round(e.hp / e.max * max), 1, max);
    e.max = max;
  }
  if (sizeAfter !== sizeBefore) e.r = e.r * sizeAfter / sizeBefore;
  if (!list.includes('wut')) e.rage = false;
}

/** a change on or off for this one enemy. On: it takes the change's place (one change per place, like the workshop). Returns: on afterwards */
export function toggleMod(sim: Sim, e: Enemy, id: ModId): boolean {
  const m = modDef(id);
  if (!m) return false;
  const now = foeMods(e), on = now.includes(id);
  const ed = own(sim, e);
  putMods(sim, e, ed, on ? now.filter((x) => x !== id) : [...now.filter((x) => modDef(x)?.slot !== m.slot), id]);
  return !on;
}

/** a change on (true) or off (false) for this one enemy, whatever it was (on takes the change's place) */
export function setModOn(sim: Sim, e: Enemy, id: ModId, on: boolean) {
  if (!modDef(id) || foeMods(e).includes(id) === on) return;
  toggleMod(sim, e, id);
}

// ---------------------------------------------------------------- Art-Änderungen (step 5)
/* "Für alle <Art> übernehmen": what the GM changed on one enemy becomes a rule for its kind in the test run – every plain enemy of the kind on
 * the field and every one that comes (after each step: game.ts `gmFeed` → the bar → `applySpeciesRules`; the same in tools/gmtest-check.mts, so
 * the same seed gives the same run). Each enemy gets its own copy through the same ways as the enemy window (`own`), so the workshop's table
 * (`SPECIES`) never changes and a workshop change keeps the GM's values (`keepEdits`). Guardians, helpers, the boss and its brood keep their own
 * values (they are made by hand; the GM changes them one by one). */

/** the values a rule can set (the rest of the window: Leben as a factor, the way of fighting, the changes) */
export type RuleStat = DefStat;
export const RULE_STATS: readonly RuleStat[] = ['dmg', 'speed', 'range', 'cd'];
/** Leben of a rule: a factor on the life each one would have (its level, its changes, the planet stay in it), within these limits */
export const LIFE_K_MIN = 0.1;
export const LIFE_K_MAX = 20;
/** one kind's rule: only what the GM changed (missing = as it comes) */
export interface SpeciesRule {
  life?: number; dmg?: number; speed?: number; range?: number; cd?: number;
  kind?: Behaviour;
  /** a change put on (true) or taken off (false) */
  mods?: Partial<Record<ModId, boolean>>;
}
export type SpeciesRules = Partial<Record<Species, SpeciesRule>>;

/** who a rule is for: a living plain enemy (no echo, helper, guardian, boss, brood) */
export const ruledFoe = (e: Enemy) => e.alive && !e.dummy && !e.mini && !e.unique && !e.boss && !e.brood;
/** the rule last put on each enemy (a new rule object = put on again; the same = nothing to do) */
const ruled = new WeakMap<Enemy, SpeciesRule>();

const round2 = (v: number) => Math.round(v * 100) / 100;
/** a life factor inside its limits, to two decimals */
export const clampLifeK = (v: number) => clamp(round2(v), LIFE_K_MIN, LIFE_K_MAX);

/** put a rule on one enemy: way of fighting, changes, values, then its life (the factor on what it would have; its share of life stays) */
export function applyRule(sim: Sim, e: Enemy, r: SpeciesRule) {
  if (r.kind && kindOf(e) !== r.kind) setKind(sim, e, r.kind);
  if (r.mods) for (const m of MODS) { const on = r.mods[m.id]; if (on !== undefined) setModOn(sim, e, m.id, on); }
  for (const id of RULE_STATS) { const v = r[id]; if (v !== undefined) setStat(sim, e, id, v); }
  if (r.life !== undefined) {
    const max = clamp(Math.round(maxOf(sim, e) * r.life), 1, LIFE_MAX);
    if (max !== e.max) { e.hp = clamp(Math.round(e.hp / e.max * max), 1, max); e.max = max; }
  }
  ruled.set(e, r);
}

/** put the rules on every plain enemy of a ruled kind that does not wear its rule yet; returns how many got it */
export function applySpeciesRules(sim: Sim, rules: SpeciesRules | undefined): number {
  if (!rules) return 0;
  let n = 0;
  for (const e of sim.enemies) {
    if (!ruledFoe(e)) continue;
    const r = rules[e.sp];
    if (!r || ruled.get(e) === r) continue;
    applyRule(sim, e, r);
    n++;
  }
  return n;
}

/** what the GM changed on this enemy, as a rule for its kind (null: nothing changed). Leben: its most life against what it would have. */
export function ruleFromFoe(sim: Sim, e: Enemy): SpeciesRule | null {
  const r: SpeciesRule = {};
  const ed = edits.get(e);
  if (ed) {
    for (const id of RULE_STATS) if (ed.vals[id] !== undefined) r[id] = ed.vals[id];
    if (ed.kind) r.kind = ed.kind;
    if (ed.mods) {
      const now = foeMods(e), mods: Partial<Record<ModId, boolean>> = {};
      for (const m of MODS) {
        const was = ed.orig.includes(m.id), is = now.includes(m.id);
        if (was !== is) mods[m.id] = is;
      }
      if (Object.keys(mods).length) r.mods = mods;
    }
  }
  const nat = maxOf(sim, e);
  if (e.max !== nat && nat > 0) r.life = clampLifeK(e.max / nat);
  return Object.keys(r).length ? r : null;
}

/** a rule with more on top (the newer values count; changes add up) */
export function mergeRule(old: SpeciesRule | undefined, add: SpeciesRule): SpeciesRule {
  const out: SpeciesRule = { ...old, ...add };
  const mods = { ...old?.mods, ...add.mods };
  if (Object.keys(mods).length) out.mods = mods; else delete out.mods;
  return out;
}

/** "Für alle <Art> übernehmen": this enemy's changes into the rule of its kind (a new rule object: the plain ones on the field get it at once).
 * Returns the kind's rule now, or null when nothing was changed on it. */
export function takeForKind(sim: Sim, state: GmTestState, e: Enemy): SpeciesRule | null {
  const add = ruleFromFoe(sim, e);
  if (!add) return null;
  const rules = (state.species ??= {});
  const r = mergeRule(rules[e.sp], add);
  rules[e.sp] = r;
  // the one it came from gets what the rule holds from before; its own life stays exact (not rounded again through the factor)
  if (ruledFoe(e)) {
    const hp = e.hp, max = e.max;
    applyRule(sim, e, r);
    if (add.life !== undefined) { e.max = max; e.hp = Math.min(hp, max); }
  }
  applySpeciesRules(sim, rules);
  return r;
}

/** a rule in words for the bar ("Leben ×1,5 · Schaden 12 · Fernkampf · +Hypnoblick · −Riesenwuchs") */
export function ruleText(r: SpeciesRule): string {
  const out: string[] = [];
  if (r.life !== undefined) out.push(`Leben ×${num(r.life, r.life % 1 ? 2 : 0)}`);
  for (const id of RULE_STATS) { const v = r[id]; if (v !== undefined) out.push(`${STATS[id].label} ${num(v, STATS[id].digits)}`); }
  if (r.kind) out.push(KIND_NAMES[r.kind]);
  for (const m of MODS) { const on = r.mods?.[m.id]; if (on !== undefined) out.push(`${on ? '+' : '−'}${m.name}`); }
  return out.join(' · ') || 'nichts';
}

// ---------------------------------------------------------------- Boss-Phase (step 2)
/** The game has no boss phases; the bar reads them from life: phase 1 above ⅔, phase 2 from ⅓ to ⅔, phase 3 below ⅓. */
export function phaseOf(e: Enemy): 1 | 2 | 3 {
  const k = e.max > 0 ? e.hp / e.max : 0;
  return k > 2 / 3 ? 1 : k >= 1 / 3 ? 2 : 3;
}
/** the share of life a phase button sets: the middle of phases 1 and 2; phase 3 just below ⅓ – and below Wut's mark (30 %), so every effect of
 * little life (Wut below 30 %, Ruft Hilfe below 60 %) comes as it would in the fight */
export const PHASE_LIFE: Readonly<Record<1 | 2 | 3, number>> = { 1: 5 / 6, 2: 1 / 2, 3: Math.min(1 / 3, MOD_NUMBERS.rageBelow) - 0.01 };
/** put the enemy into a phase (its life); below phase 1 it is awake (it has lost life, as in the fight – that is what lets Ruft Hilfe call) */
export function setPhase(e: Enemy, p: 1 | 2 | 3): number {
  e.hp = p === 3 ? clamp(Math.floor(e.max * PHASE_LIFE[3]), 1, e.max) : clamp(Math.round(e.max * PHASE_LIFE[p]), 1, e.max);
  if (p > 1) e.aggro = true;
  return e.hp;
}
export const fillLife = (e: Enemy) => { e.hp = e.max; };
/** the real death (experience, DNA, level-up, Explodiert, Teilen, Glutkern – all as in the fight) */
export function killFoe(sim: Sim, e: Enemy) { if (e.alive && !sim.over) sim['kill'](e); }

// ---------------------------------------------------------------- Angriff auslösen (step 2)
export type FoeMove = 'angriff' | 'hypnoblick' | 'ruft' | 'sprung' | 'wut' | 'explosion' | 'teilen';
export const MOVE_NAMES: Record<FoeMove, string> = {
  angriff: 'Angriff jetzt', hypnoblick: 'Hypnoblick', ruft: 'Ruft Hilfe', sprung: 'Sprung', wut: 'Wut (Leben < 30 %)', explosion: 'Explodiert (stirbt)', teilen: 'Teilt sich (stirbt)',
};
/** what can be set off for this enemy: its own attack, and each change that does something by itself */
export function movesOf(e: Enemy): FoeMove[] {
  const out: FoeMove[] = ['angriff'];
  const has = (id: ModId) => e.def.mods?.includes(id) ?? false;
  if (has('hypnoblick') || e.variant === 'hypnose') out.push('hypnoblick');
  for (const id of ['ruft', 'sprung', 'wut'] as const) if (has(id)) out.push(id);
  // a helper dies without a bang and without splitting (sim.ts `kill`)
  if (!e.mini) for (const id of ['explosion', 'teilen'] as const) if (has(id)) out.push(id);
  return out;
}

/** Set off a move of this enemy through the Sim's own ways (its events, effects and sounds come as in the fight). Returns what happens, in
 * words for the bar, or null when nothing can (the run is over, the show plays, nobody to go for).
 *  - angriff: its pause is over and it winds up now – a blow (it lands if the blob is in reach), a shot, a healer's heal on a hurt ally
 *  - hypnoblick: the stare starts (warning, then dazed – unless the blob is still guarded from the last one, as always)
 *  - ruft: it calls its helper (once more, even if it already did) · sprung: the leap towards the blob
 *  - wut: its life drops below 30 %, the next step it rages · explodiert / teilt sich: it dies the real way, with its bang or its halves */
export function triggerFoe(sim: Sim, e: Enemy, move: FoeMove): string | null {
  if (!e.alive || e.dummy || sim.over || sim.encore) return null;
  const prey = preyOf(sim, e);
  const emit = (ev: Parameters<Sim['emit']>[0]) => sim['emit'](ev);
  switch (move) {
    case 'angriff':
      if (!prey) return null;
      e.aggro = true; e.stare = 0; e.cd = 0; e.healCd = 0; e.state = 'windup'; e.t = 0;
      return e.def.healer ? 'heilt und schießt' : e.def.ranged ? 'schießt' : 'holt aus';
    case 'hypnoblick':
      if (!prey) return null;
      e.aggro = true; e.state = 'chase'; e.sure = false;
      e.stare = HYPNO.warn; e.hypCd = e.variant === 'hypnose' ? VARIANT_NUMBERS.hypCd : HYPNO.cd;
      emit({ e: 'stare', id: e.id, who: prey.id });
      return prey.dazeLock > 0 ? 'starrt (UMA ist gerade noch geschützt)' : 'starrt';
    case 'ruft':
      e.called = true; e.aggro = true;
      emit({ e: 'mod', mod: 'ruft', id: e.id, x: e.x, z: e.z });
      sim['spawnHelpers'](e, 1, 'ruft');
      return 'ruft Hilfe';
    case 'sprung': {
      // Runde 3: the announced leap of the Sim (mark, crouch, leap, damage on landing)
      if (!prey || !sim.gegnerSprung(e)) return null;
      return 'springt (mit Ansage)';
    }
    case 'wut':
      if (e.hp / e.max >= MOD_NUMBERS.rageBelow) setPhase(e, 3);
      e.aggro = true;
      return 'wird wütend';
    case 'explosion':
    case 'teilen':
      killFoe(sim, e);
      return move === 'explosion' ? 'explodiert' : 'teilt sich';
  }
}

// ---------------------------------------------------------------- Planeten-Boss (step 4)
/* The real boss of the planet (Gespräch 1: src/game/boss.ts, played by sim.ts as `Sim.boss`). Nothing new is invented here: the bar only sets off
 * what the Sim already does, through its own ways – the call through `startBossPhase` (the GM's door of the Sim, its entrance, 'bossIntro'), a
 * phase through `bossEnterPhase` ('bossPhase', the transformation, the phase's moves, pace, blow, brood and healing), a move through `bossStart`
 * ('bossTell', then 'bossAct' and its effect). Only forward: going back is not clean in the Sim (the phase list of `stats` is read by the
 * phase index, the brood of a later phase stays on the field). */

/** the living boss on the field (null: not there – still to come, on its way, beaten, none on this planet) */
export function bossFoe(sim: Sim): Enemy | null {
  const B = sim.boss;
  if (!B || B.state !== 'kampf' || !B.id) return null;
  return sim.enemies.find((e) => e.id === B.id && e.alive && e.boss) ?? null;
}
/** is this enemy the planet's boss (not a guardian: those keep their life thirds) */
export const isPlanetBoss = (e: Enemy) => !!e.boss;
/** is this enemy brood of the boss */
export const isBrood = (e: Enemy) => !!e.brood;

/** "Boss jetzt rufen" goes: there is a boss on this planet that is still waiting (stages, swarm), the run is on */
export const canCallBoss = (sim: Sim) => sim.boss?.state === 'warten' && !sim.over && !sim.encore && !!sim.bossSet;
/** Call the boss now, the way the Sim brings it at the end: `startBossPhase` (the Sim's own door for the GM) skips what is still to come of the
 * level – the stages, encounters and swarm waves; the enemies on the field stay – and starts the entrance ('bossIntro', banner, rumble). The
 * GM live bar's call breaks out after 1.2 s; here the entrance lasts as long as in the run (`BOSS_TIMES.AUFTRITT`). false: nothing to call. */
export function callBoss(sim: Sim): boolean {
  if (!canCallBoss(sim) || !sim.startBossPhase()) return false;
  const B = sim.boss!;
  if (B.state === 'auftritt') B.t = Math.max(B.t, BOSS_TIMES.AUFTRITT);
  return true;
}

/** the life a jump into phase `i` sets: a phase that comes by life (`leben`) gets its mark (`wert` % of the most life, the moment it would
 * begin in the fight); a phase that comes by time or by its brood leaves the life as it is (null) */
export function bossPhaseLife(set: BossSet, e: Enemy, i: number): number | null {
  const P = set.phasen[i];
  if (!P || i <= 0 || P.ausloeser.art !== 'leben') return null;
  return clamp(Math.floor(e.max * P.ausloeser.wert / 100), 1, e.max);
}
/** why a phase jump does not go now (null: it goes) */
export function bossPhaseBlock(sim: Sim, i: number): string | null {
  const B = sim.boss;
  if (!B || !sim.bossSet) return 'kein Boss auf diesem Planeten';
  if (sim.over || sim.encore) return 'gerade nicht';
  if (!bossFoe(sim)) return B.state === 'tot' ? 'der Boss ist besiegt' : 'der Boss ist noch nicht da';
  if (!Number.isInteger(i) || i < 0 || i >= B.of) return 'diese Phase gibt es nicht';
  if (i === B.phase) return 'er ist schon in dieser Phase';
  if (i < B.phase) return 'nur vorwärts';
  if (B.wandel > 0) return 'die Verwandlung läuft';
  return null;
}
/** Jump the boss into phase `i` (from 0, only forward): its life as `bossPhaseLife` says, then the Sim's own change of phase – 'bossPhase', the
 * transformation (`BOSS_TIMES.WANDEL` s, no damage, blobs nearby pushed away), the phase's moves with fresh cool-downs, pace, blow, brood and
 * healing. Phases jumped over are written into the boss's phase list with 0 s, so that list stays one entry per phase (the boss bar and the
 * fight analysis read it by the phase index). Returns the life afterwards, or null when it does not go (`bossPhaseBlock`). */
export function bossPhaseTo(sim: Sim, i: number): number | null {
  if (bossPhaseBlock(sim, i)) return null;
  const B = sim.boss!, S = sim.bossSet!, e = bossFoe(sim)!;
  const hp = bossPhaseLife(S, e, i);
  if (hp !== null) e.hp = hp;
  const list = B.stats.phases, last = list[list.length - 1];
  if (i > B.phase + 1 && last) last.dauer = sim.time - last.start;
  for (let k = B.phase + 1; k < i; k++) list.push({ name: S.phasen[k].name, start: sim.time, dauer: 0 });
  sim['bossEnterPhase'](e, i, true);
  return e.hp;
}

/** what the boss can do in its running phase: its plain blow (j = −1) and each ability of the phase (j = its place in the phase's list) */
export interface BossMoveInfo { j: number; kind: BossMove; name: string; grund: boolean; cd: number }
export const BOSS_BLOW_NAME = 'Hieb (Grundangriff)';
export function bossMoves(sim: Sim): BossMoveInfo[] {
  const B = sim.boss, S = sim.bossSet;
  if (!B || !S || B.state !== 'kampf') return [];
  const P = S.phasen[B.phase];
  if (!P) return [];
  return [
    { j: -1, kind: 'hieb', name: BOSS_BLOW_NAME, grund: true, cd: 0 },
    ...P.faehigkeiten.map((f, j) => ({ j, kind: f.id, name: FAEHIGKEITEN[f.id].name, grund: false, cd: Math.max(0, B.cds[j] ?? 0) })),
  ];
}
/** Set off a move of the boss now, whatever its cool-down and the distance say: the Sim's own start of a move (`bossStart`: 'bossTell' with the
 * wind-up, then 'bossAct' and its effect in the next steps), with the strength the Sim gives it in the fight (the ability's damage × the
 * planet's strength × the phase's damage; the blow: its blow × the phase's damage). Its cool-down starts as when it picks it itself; a move on
 * its way makes room. Not during the transformation (the Sim plays no move then). Returns the move, or null when it does not go. */
export function triggerBossMove(sim: Sim, j: number): BossMove | null {
  const B = sim.boss, S = sim.bossSet, e = bossFoe(sim);
  if (!B || !S || !e || sim.over || sim.encore || B.wandel > 0) return null;
  const P = S.phasen[B.phase], prey = preyOf(sim, e);
  if (!P || !prey) return null;
  const pd = Math.hypot(prey.x - e.x, prey.z - e.z);
  if (j < 0) {
    B.act = null; e.cd = BOSS_MOVES.blowCd;
    sim['bossStart'](e, prey, 'hieb', e.def.dmg * P.schaden, BOSS_MOVES.reach, pd);
    return 'hieb';
  }
  const f = P.faehigkeiten[j];
  if (!f) return null;
  B.act = null; B.cds[j] = f.pause;
  sim['bossStart'](e, prey, f.id, f.schaden * B.strength * P.schaden, f.wert, pd);
  return f.id;
}
/** a move's name for people */
export const bossMoveName = (k: BossMove) => (k === 'hieb' ? 'Hieb' : FAEHIGKEITEN[k]?.name ?? k);

/** how long each part's attack lasts (as `fighterStep` in sim.ts starts it) and which ones move the whole body */
const ACTION_DUR_ROH: Record<string, number> = { tackle: 0.66, fluegel: 0, panzer: 0.8, schere: 0.46, sporen: 0.34, fuehler: 0.46, stirnauge: 0, dornenpanzer: 0, spiegelhaut: 0, rammfaust: 0.5, stachelruecken: 0.36, klettfuesse: 0, sprungfuesse: 0.95, platzkapsel: 0.38, schimmerfluegel: 0, schimmerbeine: 0, schimmerfuehler: 0 };
// Gespräch 2: die neuen Mutationen leihen sich die Dauer ihres Verhaltens
for (const p of Object.keys(PARTS) as PartId[]) if (!(p in ACTION_DUR_ROH)) { const art = PARTS[p].art; ACTION_DUR_ROH[p] = art && art !== 'passiv' ? ACTION_DUR_ROH[art] ?? 0 : 0; }
export const ACTION_DUR: Readonly<Record<PartId, number>> = ACTION_DUR_ROH as Record<PartId, number>;
const BODY_PARTS: readonly PartId[] = ['tackle', 'panzer', 'sprungfuesse', ...(Object.keys(PARTS) as PartId[]).filter((p) => PARTS[p].art === 'panzer' || PARTS[p].art === 'sprungfuesse')];
/** a part that attacks by itself (power > 0): the passives (Flügel, Stirnauge, Dornenpanzer, Spiegelhaut, Klettfüße) have no attack button */
const attacks = (p: PartId) => p === 'tackle' || PARTS[p].power > 0;
/** the parts of the blob that can attack now (in the order of the data table) */
export const blobMoves = (sim: Sim): PartId[] => PART_IDS.filter((p) => sim.has(p) && attacks(p));
/** the blob's target for a forced attack: the chosen enemy if it lives, else the living enemy nearest to the main blob */
export function blobTarget(sim: Sim, prefer = 0): Enemy | null {
  const chosen = prefer ? foeById(sim, prefer) : null;
  if (chosen) return chosen;
  const b = sim.main;
  let best: Enemy | null = null, bd = Infinity;
  for (const e of sim.enemies) { if (!e.alive || e.dummy) continue; const d = Math.hypot(e.x - b.x, e.z - b.z); if (d < bd) { bd = d; best = e; } }
  return best;
}
/** The main blob attacks with this part now, whatever its pause says: the same action `fighterStep` starts (its 'attack' event, the part's
 * way of hitting, a new pause afterwards). A body move (Tackle, Flügel, Panzer) takes the place of one that runs. Returns the target or null. */
export function triggerBlob(sim: Sim, part: PartId, prefer = 0): Enemy | null {
  const b = sim.main;
  if (!attacks(part) || !sim.has(part) || sim.over || sim.encore || !b?.alive) return null;
  const t = blobTarget(sim, prefer);
  if (!t) return null;
  const a = sim['startAction'](b, part, t, ACTION_DUR[part]);
  if (BODY_PARTS.includes(part)) b.body = a;
  else { b.overlays = b.overlays.filter((o) => o.part !== part); b.overlays.push(a); }
  return t;
}

// ---------------------------------------------------------------- Messung: Schaden und Heilung live (step 3)
/* The counters only READ what the Sim says anyway (its events, its fighters' life); the Sim's own reckoning stays as it is. game.ts hands them the
 * events of every step (`gmFeed`, right after the fight analysis and before the picture uses them up). Time is the Sim's (`sim.time`): a pause stops
 * it, 2× runs it twice as fast, the show after a level-up and the level-up choice do not count – every rate is per second of fight.
 *
 * Where the numbers come from:
 *  - dealt: every 'hit' on a real enemy (not the show's echoes), with its `source` (a blob part, the artefacts Sterne / Glut) – the blow as it
 *    landed, also the part beyond the enemy's life; that overshoot is told apart through `sim.damage` (which counts only what the life took).
 *  - taken: 'hurt' (`by` = the enemy), 'poison' and 'bleed' (they belong to whoever's blow opened them: the 'afflict' after its 'hurt'),
 *    'radiate' (the planet), the poison / lava ground of a map ('hurt' with `by` = GROUND_BY). Spikes and the bang are known by the 'mod' right before their 'hurt'; a blow after a Hypnoblick that dazed, and a
 *    blow of an enemy in Wut, are blows a change made stronger; what a helper ("Ruft Hilfe", "Teilen") does counts for whoever called it.
 *    The amounts are the unprotected ones: with "unverwundbar" the Sim still sends the full amount, only the life does not sink – here that
 *    amount counts as taken AND as "abgewehrt".
 *  - healing: 'heal' (the Heilen button; the GM live bar's "Heilen" sends the same), the Leuchtfühler (1.5 % of the life per jump, from 'zap',
 *    like the fight analysis), the enemy healers ('mend'). Regeneration and the rest (the level-up's +15 %, presents of the world) send no event:
 *    they are read from the life of the blobs – what it rose by beyond the events, the regeneration up to what it can give in that time. */

/** the ways UMA loses life */
export type HurtKind = 'schlag' | 'schuss' | 'hypno' | 'wut' | 'stacheln' | 'explosion' | 'gift' | 'blut' | 'helfer' | 'bossf' | 'strahlung' | 'boden' | 'unbekannt';
export const HURT_KINDS: readonly HurtKind[] = ['schlag', 'schuss', 'hypno', 'wut', 'stacheln', 'explosion', 'gift', 'blut', 'helfer', 'bossf', 'strahlung', 'boden', 'unbekannt'];
export const HURT_NAMES: Record<HurtKind, string> = {
  schlag: 'Schlag', schuss: 'Schuss', hypno: 'Schlag nach Hypnoblick', wut: 'in Wut', stacheln: 'Stacheln', explosion: 'Explosion',
  gift: 'Gift', blut: 'Blutung', helfer: 'durch Helfer', bossf: 'Boss-Fähigkeit', strahlung: 'Strahlung', boden: 'Boden', unbekannt: 'Unbekannt',
};
/** what an enemy's damage came from: its plain attack, an attack a change made stronger, or a change by itself */
export type Share = 'grund' | 'verstaerkt' | 'faehig';
export const SHARES: readonly Share[] = ['grund', 'verstaerkt', 'faehig'];
export const SHARE_NAMES: Record<Share, string> = { grund: 'Grundangriff', verstaerkt: 'verstärkt', faehig: 'Fähigkeit' };
export const SHARE_OF: Readonly<Record<HurtKind, Share | null>> = {
  schlag: 'grund', schuss: 'grund', hypno: 'verstaerkt', wut: 'verstaerkt', stacheln: 'faehig', explosion: 'faehig', gift: 'faehig', blut: 'faehig', helfer: 'faehig', bossf: 'faehig', strahlung: null, boden: null, unbekannt: null,
};
export const SOURCE_IDS = Object.keys(SOURCE_NAMES) as Source[];
/** the sources that are artefacts (the rest are the blob's parts) */
export const ARTEFACT_SOURCES: readonly Source[] = ['sterne', 'glut'];
export type HealKind = 'heilen' | 'fuehler' | 'regen' | 'sonst';
export const HEAL_KINDS: readonly HealKind[] = ['heilen', 'fuehler', 'regen', 'sonst'];
export const HEAL_NAMES: Record<HealKind, string> = {
  heilen: 'Heilen (Knopf)', fuehler: 'Leuchtfühler', regen: 'Regeneration (aus LP-Verlauf)', sonst: 'Sonstiges (aus LP-Verlauf: Level-up, Geschenke)',
};
/** the length of the damage-per-second curve that is kept (seconds; later ones go into the last) and of the "now" rate */
export const METER_SECONDS = 3600;
export const METER_NOW = 5;
/** so many chosen enemies are remembered (their life and death) */
export const WATCH_MAX = 8;

export interface DealtRow { sum: number; n: number; crit: number; critSum: number }
export interface TakenRow {
  key: string; name: string; sp: Species | null; boss: boolean; sum: number; n: number; share: Record<Share, number>; kinds: Partial<Record<HurtKind, number>>;
  /** the planet's boss (step 4): its row is its own (`key` 'boss'); what it did per phase (index from 0, its brood included) and per move
   * (Hieb, Stampfwelle, Spuck-Salve …, its brood as "Brut") */
  planetBoss?: boolean; phases?: number[]; moves?: Record<string, number>;
}
/** one enemy as the counters saw it (kept after its death: poison and its helpers act on, the chosen ones are told) */
export interface FoeLog {
  id: number; sp: Species; name: string; kind: string; boss: boolean; mini: boolean; ranged: boolean;
  /** step 4: the planet's boss (`boss` above means a guardian) / brood of the boss (its parent is the boss) */
  planetBoss: boolean; brood: boolean;
  /** who called it (a helper: "Ruft Hilfe", "Teilen", the boss's brood; 0 = nobody known) */
  parent: number;
  born: number; firstHit: number | null; died: number | null;
  /** what UMA did to it: blows (with their overshoot), crits */
  taken: number; hits: number; crits: number;
  /** what it did to UMA, by way and by share (its helpers' damage counts here as "Fähigkeit") */
  dealt: number; kinds: Partial<Record<HurtKind, number>>; share: Record<Share, number>;
  /** its changes at work: name → how often (Helm, Ausweichen, Sprung, Hypnoblick, Gift …) */
  uses: Record<string, number>;
  /** life it got back: from enemy healers, by its own glow (Leuchtkörper, from its life); life it gave other enemies */
  mended: number; glow: number; mendedOthers: number;
  /** its life the last time it was looked at (for the glow) */
  lastHp: number; lastMax: number;
}

const zeroShare = (): Record<Share, number> => ({ grund: 0, verstaerkt: 0, faehig: 0 });
const isReal = (e: Enemy | undefined): e is Enemy => !!e && !e.dummy;
const SKIP_HP: ReadonlySet<Ev['e']> = new Set(['split', 'merge', 'die']);

/** The GM's counters. `feed` after every step; a Sim that is not the one before starts them again (a new run, "Gleicher Kampf nochmal"). */
export class GmMeter {
  sim: Sim | null = null;
  /** the Sim time when the counters started (a reset sets it to now) */
  t0 = 0;
  dealt: Partial<Record<Source, DealtRow>> = {};
  dealtSum = 0; dealtN = 0; critSum = 0;
  /** what the life of the enemies really took (the Sim's own `damage`) since the start; dealtSum − this = overshoot */
  effSum = 0;
  /** damage per Sim second since the start (index 0 = the first second) */
  buckets: number[] = [];
  takenSum = 0; takenN = 0; blocked = 0;
  takenKinds: Partial<Record<HurtKind, number>> = {};
  takenShare: Record<Share, number> = zeroShare();
  takenBy = new Map<string, TakenRow>();
  heal: Record<HealKind, number> = { heilen: 0, fuehler: 0, regen: 0, sonst: 0 };
  /** what the enemy healers gave enemies */
  mendSum = 0;
  kills = 0; helpers = 0;
  /** step 4: the planet's boss beaten (0 / 1), its brood beaten – neither counts in `kills` (like `sim.kills`) */
  bossKills = 0; broodKills = 0;
  killsBy: Partial<Record<Species, { n: number; life: number; fight: number }>> = {};
  foes = new Map<number, FoeLog>();
  /** the enemies the GM chose, the last one at the end */
  watched: number[] = [];
  private prevDamage: Partial<Record<Source, number>> = {};
  private lastHp = new Map<number, number>();
  private lastTime = 0;
  /** per blob: the enemy whose blow came last (poison and bleeding are its), who poisoned it, who made it bleed */
  private lastBy = new Map<number, number>();
  private poisonBy = new Map<number, number>();
  private bleedBy = new Map<number, number>();
  /** enemies whose stare dazed the blob: their next blow is charged */
  private charged = new Set<number>();
  /** step 4: the boss's move now (from its last 'bossTell') and its phase now (from 'bossArrive' / 'bossPhase'): its damage is told apart by them */
  private bossKind = new Map<number, BossMove>();
  private bossPh = 0;

  /** Sim seconds counted (never below 0) */
  get time() { return this.sim ? Math.max(0, this.sim.time - this.t0) : 0; }
  get healSum() { return HEAL_KINDS.reduce((n, k) => n + this.heal[k], 0); }
  /** a rate per Sim second (0 before the first tenth of a second) */
  rate(sum: number) { const t = this.time; return t >= 0.1 ? sum / t : 0; }
  /** damage per second over the last `win` Sim seconds (the oldest second counted by the part of it that lies inside) */
  dpsNow(win = METER_NOW) {
    const t = this.time;
    if (t < 0.1) return 0;
    const span = Math.min(win, t), from = t - span, first = Math.floor(from), last = Math.min(Math.floor(t), this.buckets.length - 1);
    let sum = 0;
    for (let i = first; i <= last; i++) sum += (this.buckets[i] ?? 0) * (i === first && i < Math.floor(t) ? i + 1 - from : 1);
    return sum / span;
  }

  /** all to 0 (the run goes on); a Sim: start counting on that one */
  reset(sim: Sim | null = this.sim) {
    this.sim = sim;
    this.t0 = sim?.time ?? 0;
    this.lastTime = this.t0;
    this.dealt = {}; this.dealtSum = 0; this.dealtN = 0; this.critSum = 0; this.effSum = 0; this.buckets = [];
    this.takenSum = 0; this.takenN = 0; this.blocked = 0; this.takenKinds = {}; this.takenShare = zeroShare(); this.takenBy.clear();
    this.heal = { heilen: 0, fuehler: 0, regen: 0, sonst: 0 }; this.mendSum = 0;
    this.kills = 0; this.helpers = 0; this.killsBy = {}; this.bossKills = 0; this.broodKills = 0;
    this.bossPh = sim?.boss?.phase ?? 0;
    // what an enemy is and who called it stays known (a helper still counts for its caller), its sums start again; a new Sim: nothing stays
    const keep = sim && this.foes.size ? [...this.foes.values()].filter((f) => sim.enemies.some((e) => e.id === f.id)) : [];
    this.foes.clear();
    for (const f of keep) this.foes.set(f.id, { ...f, firstHit: null, taken: 0, hits: 0, crits: 0, dealt: 0, kinds: {}, share: zeroShare(), uses: {}, mended: 0, glow: 0, mendedOthers: 0 });
    this.watched = this.watched.filter((id) => this.foes.has(id));
    if (!keep.length) { this.lastBy.clear(); this.poisonBy.clear(); this.bleedBy.clear(); this.charged.clear(); this.chargedNow = 0; this.bossKind.clear(); }
    this.prevDamage = {};
    this.lastHp.clear();
    if (sim) {
      for (const q of SOURCE_IDS) this.prevDamage[q] = sim.damage[q] ?? 0;
      for (const b of sim.blobs) if (b.alive) this.lastHp.set(b.id, b.hp);
      for (const e of sim.enemies) this.know(sim, e);
    }
  }

  /** the GM chose this enemy: it is remembered (its life, its death) */
  watch(id: number) {
    if (!id || !this.sim) return;
    const e = this.sim.enemies.find((v) => v.id === id);
    if (!isReal(e)) return;
    this.know(this.sim, e);
    this.watched = [...this.watched.filter((v) => v !== id), id].slice(-WATCH_MAX);
  }

  /** what the counters know of an enemy (null: never seen and not on the field) */
  foe(id: number): FoeLog | null { return this.foes.get(id) ?? null; }

  /** the events of one step (call it after every `sim.step`, before the events are used up) */
  feed(sim: Sim, events: readonly Ev[]) {
    if (sim !== this.sim) {
      this.reset(sim);
      // a run that has just begun (its first step is this one): it counts from its start, this step's damage included
      if (sim.time < 1) { this.t0 = 0; this.lastTime = 0; this.prevDamage = {}; }
    }
    const now = Math.max(0, sim.time - this.t0), dt = Math.max(0, sim.time - this.lastTime);
    this.lastTime = sim.time;
    const god = sim.gm?.god === true || sim.live?.god === true;
    const loss = new Map<number, number>(), gain = new Map<number, number>(), hitOn = new Map<number, number>(), mendOn = new Map<number, number>();
    const add = (m: Map<number, number>, k: number, v: number) => m.set(k, (m.get(k) ?? 0) + v);
    let mod: { mod: ModId; id: number } | null = null;
    let skipHp = false;
    // a shot that hits: its 'burst' comes right before its 'hurt' (sim.ts `shotStep`) – the boss's only shots are its Spuck-Salve
    let afterShot = false;
    for (const ev of events) {
      if (SKIP_HP.has(ev.e)) skipHp = true;
      const shot = afterShot;
      afterShot = false;
      switch (ev.e) {
        case 'spawn': {
          const e = sim.enemies.find((v) => v.id === ev.id);
          if (!isReal(e)) break;
          const f = this.know(sim, e);
          // a helper comes right after its caller's 'mod' (ruft / teilen)
          if (f && e.mini && mod && (mod.mod === 'ruft' || mod.mod === 'teilen')) f.parent = mod.id;
          break;
        }
        case 'strike':
          mod = null;
          if (this.charged.delete(ev.id)) this.chargedNow = ev.id;
          break;
        case 'burst': if (ev.foe && ev.r < 1) { mod = null; afterShot = true; } break;
        // the boss (step 4): its move now, its phase now, what it does besides blows
        case 'bossTell': this.bossKind.set(ev.id, ev.kind); if (ev.kind !== 'hieb') this.use(sim, ev.id, bossMoveName(ev.kind)); break;
        case 'bossArrive': this.bossPh = 0; break;
        case 'bossPhase': this.bossPh = ev.index; this.use(sim, ev.id, 'Phasenwechsel'); break;
        case 'bossBrood': this.use(sim, ev.id, 'Brut'); break;
        case 'bossHeal': { this.use(sim, ev.id, 'Heilung'); const f = this.foes.get(ev.id) ?? this.knowId(sim, ev.id); if (f) f.mended += ev.amount; break; }
        case 'hit': {
          mod = null;
          if (ev.dummy) break;
          const r = (this.dealt[ev.source] ??= { sum: 0, n: 0, crit: 0, critSum: 0 });
          r.sum += ev.amount; r.n++;
          if (ev.crit) { r.crit++; r.critSum += ev.amount; this.critSum += ev.amount; }
          this.dealtSum += ev.amount; this.dealtN++;
          const i = Math.min(METER_SECONDS - 1, Math.floor(now));
          while (this.buckets.length <= i) this.buckets.push(0);
          this.buckets[i] += ev.amount;
          const f = this.foes.get(ev.id) ?? this.knowId(sim, ev.id);
          if (f) { f.taken += ev.amount; f.hits++; if (ev.crit) f.crits++; f.firstHit ??= sim.time; }
          add(hitOn, ev.id, ev.amount);
          break;
        }
        case 'mod': {
          mod = { mod: ev.mod, id: ev.id };
          this.use(sim, ev.id, modDef(ev.mod)?.name ?? ev.mod);
          break;
        }
        case 'stare': this.use(sim, ev.id, 'Hypnoblick'); break;
        case 'hypno': if (ev.dazed) { this.charged.add(ev.id); this.use(sim, ev.id, 'geblendet'); } break;
        case 'hurt': {
          const by = ev.by ?? 0;
          // the ground of a map (poison, lava): its own row, nobody's ability
          if (by === GROUND_BY) { this.lastBy.set(ev.who, 0); this.took(sim, 0, 'boden', ev.amount, god); add(loss, ev.who, ev.amount); break; }
          const at = this.foes.get(by) ?? (by ? this.knowId(sim, by) : null);
          let kind: HurtKind = 'unbekannt';
          let move = '';
          if (at?.planetBoss) {
            // the boss: a shot is its salvo, else the move it wound up last; its plain blow is the Grundangriff, every ability a Fähigkeit
            const k: BossMove = shot ? 'salve' : this.bossKind.get(by) ?? 'hieb';
            kind = k === 'hieb' ? 'schlag' : 'bossf';
            move = bossMoveName(k);
          } else if (at) {
            // it may be gone already (its bang, a shot still on its way): then what it was when it was seen
            const e = sim.enemies.find((v) => v.id === by && v.alive);
            const ranged = e ? !!e.def.ranged : at.ranged;
            if (mod && mod.id === by && (mod.mod === 'stacheln' || mod.mod === 'explosion')) kind = mod.mod;
            else if (this.chargedNow === by && !ranged) kind = 'hypno';
            else if (e?.rage) kind = 'wut';
            else kind = ranged ? 'schuss' : 'schlag';
          }
          if (this.chargedNow === by) this.chargedNow = 0;
          this.lastBy.set(ev.who, by);
          this.took(sim, by, kind, ev.amount, god, move);
          add(loss, ev.who, ev.amount);
          break;
        }
        case 'afflict': {
          const by = this.lastBy.get(ev.who) ?? 0;
          if (ev.kind === 'gift') this.poisonBy.set(ev.who, by);
          else if (ev.kind === 'blut') this.bleedBy.set(ev.who, by);
          this.use(sim, by, ev.kind === 'gift' ? 'Gift' : ev.kind === 'blut' ? 'Blutung' : 'Saugnapf');
          break;
        }
        case 'poison': this.took(sim, this.poisonBy.get(ev.who) ?? 0, 'gift', ev.amount, god); add(loss, ev.who, ev.amount); break;
        case 'bleed': this.took(sim, this.bleedBy.get(ev.who) ?? 0, 'blut', ev.amount, god); add(loss, ev.who, ev.amount); break;
        case 'radiate': this.took(sim, 0, 'strahlung', ev.amount, god); add(loss, ev.who, ev.amount); break;
        case 'heal': this.heal.heilen += ev.amount; add(gain, ev.who, ev.amount); break;
        case 'zap': {
          const b = sim.blobs.find((x) => x.id === ev.who);
          if (!b) break;
          const n = Math.round(b.max * 0.015) * Math.max(0, ev.pts.length - 1);
          this.heal.fuehler += n; add(gain, ev.who, n);
          break;
        }
        case 'mend': {
          this.mendSum += ev.amount;
          const from = this.foes.get(ev.from) ?? this.knowId(sim, ev.from), to = this.foes.get(ev.to) ?? this.knowId(sim, ev.to);
          if (from) from.mendedOthers += ev.amount;
          if (to) to.mended += ev.amount;
          add(mendOn, ev.to, ev.amount);
          break;
        }
        case 'kill': {
          const f = this.foes.get(ev.id) ?? this.knowId(sim, ev.id);
          if (f) f.died = sim.time;
          // the boss and its brood count by themselves (src/game/boss.ts), like in `sim.kills`
          if (ev.boss) { this.bossKills++; break; }
          if (ev.brood) { this.broodKills++; break; }
          if (ev.xp > 0 || ev.dna > 0) {
            this.kills++;
            const k = (this.killsBy[ev.sp] ??= { n: 0, life: 0, fight: 0 });
            k.n++;
            if (f) { k.life += f.died! - f.born; k.fight += f.firstHit !== null ? f.died! - f.firstHit : 0; }
          } else this.helpers++;
          break;
        }
      }
    }
    // what the life of the enemies really took (the Sim's own count, without the overshoot)
    for (const q of SOURCE_IDS) {
      const v = sim.damage[q] ?? 0, d = v - (this.prevDamage[q] ?? 0);
      if (d > 0) this.effSum += d;
      this.prevDamage[q] = v;
    }
    this.readLife(sim, god, loss, gain, dt, skipHp);
    this.readGlow(sim, hitOn, mendOn, dt);
  }

  /** a charged blow is on its way (its strike came, its hurt follows in the same step) */
  private chargedNow = 0;

  /** the blobs' life: what it rose by beyond the events is healing without an event (regeneration up to what it can give, the rest "sonstiges") */
  private readLife(sim: Sim, god: boolean, loss: Map<number, number>, gain: Map<number, number>, dt: number, skip: boolean) {
    const regen = regenPerSecond(sim.blob);
    const seen = new Set<number>();
    for (const b of sim.blobs) {
      if (!b.alive) continue;
      seen.add(b.id);
      const was = this.lastHp.get(b.id);
      this.lastHp.set(b.id, b.hp);
      if (skip || was === undefined) continue;
      const rise = b.hp - (was - (god ? 0 : loss.get(b.id) ?? 0) + (gain.get(b.id) ?? 0));
      if (!(rise > 1e-6)) continue;
      const r = Math.min(rise, regen * b.max * dt);
      this.heal.regen += Math.max(0, r);
      if (rise - r > 0.01) this.heal.sonst += rise - r;
    }
    for (const id of [...this.lastHp.keys()]) if (!seen.has(id)) this.lastHp.delete(id);
  }

  /** enemies with a Leuchtkörper heal by themselves (no event): their life beyond blows and healers, at most what the glow gives in that time */
  private readGlow(sim: Sim, hitOn: Map<number, number>, mendOn: Map<number, number>, dt: number) {
    for (const e of sim.enemies) {
      if (!e.alive || e.dummy) continue;
      const f = this.foes.get(e.id);
      if (!f) continue;
      if (f.lastMax === e.max && e.def.mods?.includes('leucht')) {
        const rise = e.hp - (f.lastHp - (hitOn.get(e.id) ?? 0) + (mendOn.get(e.id) ?? 0));
        if (rise > 1e-6) f.glow += Math.min(rise, e.max * MOD_NUMBERS.glow * dt);
      }
      f.lastHp = e.hp; f.lastMax = e.max;
    }
  }

  private know(sim: Sim, e: Enemy): FoeLog | null {
    if (e.dummy) return null;
    let f = this.foes.get(e.id);
    if (!f) {
      f = {
        id: e.id, sp: e.sp, name: e.unique?.name ?? e.def.name, kind: e.boss ? 'Planeten-Boss' : e.def.name, boss: !!e.unique, mini: e.mini, ranged: !!e.def.ranged,
        planetBoss: !!e.boss, brood: !!e.brood, parent: e.brood ? sim.boss?.id ?? 0 : 0,
        born: e.born, firstHit: null, died: e.alive ? null : sim.time, taken: 0, hits: 0, crits: 0, dealt: 0, kinds: {}, share: zeroShare(), uses: {},
        mended: 0, glow: 0, mendedOthers: 0, lastHp: e.hp, lastMax: e.max,
      };
      this.foes.set(e.id, f);
    }
    return f;
  }
  private knowId(sim: Sim, id: number): FoeLog | null {
    const e = sim.enemies.find((v) => v.id === id);
    return isReal(e) ? this.know(sim, e) : null;
  }
  private use(sim: Sim, id: number, what: string) {
    const f = id ? this.foes.get(id) ?? this.knowId(sim, id) : null;
    if (f) f.uses[what] = (f.uses[what] ?? 0) + 1;
  }

  /** UMA lost `amount` (unprotected) to enemy `by` (0: unknown / the planet) this way; a helper's counts for its caller as "Fähigkeit" too
   * (the boss's brood for the boss). `move`: the boss's move (step 4) */
  private took(sim: Sim, by: number, kind: HurtKind, amount: number, god: boolean, move = '') {
    if (!(amount > 0)) return;
    this.takenSum += amount; this.takenN++;
    if (god) this.blocked += amount;
    const f = by ? this.foes.get(by) ?? this.knowId(sim, by) : null;
    const parent = (f?.mini || f?.brood) && f.parent ? this.foes.get(f.parent) ?? null : null;
    // the row: the caller's kind (its helpers are its ability), else the enemy's own; the planet; unknown
    const who = parent ?? f;
    const k: HurtKind = parent ? 'helfer' : kind;
    this.takenKinds[kind] = (this.takenKinds[kind] ?? 0) + amount;
    const share = SHARE_OF[k];
    if (share) this.takenShare[share] += amount;
    const pb = !!who?.planetBoss && kind !== 'strahlung' && kind !== 'boden';
    const key = kind === 'strahlung' ? 'planet' : kind === 'boden' ? 'boden' : !who ? 'x' : pb ? 'boss' : who.boss ? `u:${who.name}` : `sp:${who.sp}${who.mini ? ':mini' : who.brood ? ':brut' : ''}`;
    let row = this.takenBy.get(key);
    if (!row) {
      const name = kind === 'strahlung' ? 'Planet (Strahlung)' : kind === 'boden' ? 'Boden der Karte (Gift, Lava)' : !who ? 'Unbekannt' : pb ? `${who.name} (Planeten-Boss)`
        : who.boss ? `${who.name} (${who.kind})` : `${spName(who.sp)}${who.mini ? ' (Helfer)' : who.brood ? ' (Brut)' : ''}`;
      row = { key, name, sp: who?.sp ?? null, boss: !!who?.boss || pb, sum: 0, n: 0, share: zeroShare(), kinds: {}, ...(pb ? { planetBoss: true, phases: [], moves: {} } : {}) };
      this.takenBy.set(key, row);
    }
    row.sum += amount; row.n++;
    if (pb && row.phases && row.moves) {
      const ph = Math.max(0, this.bossPh);
      while (row.phases.length <= ph) row.phases.push(0);
      row.phases[ph] += amount;
      const label = parent ? 'Brut' : move || HURT_NAMES[kind];
      row.moves[label] = (row.moves[label] ?? 0) + amount;
    }
    row.kinds[k] = (row.kinds[k] ?? 0) + amount;
    if (share) row.share[share] += amount;
    if (f) { f.dealt += amount; f.kinds[kind] = (f.kinds[kind] ?? 0) + amount; const s = SHARE_OF[kind]; if (s) f.share[s] += amount; }
    if (parent) { parent.dealt += amount; parent.kinds.helfer = (parent.kinds.helfer ?? 0) + amount; parent.share.faehig += amount; }
  }

  // ---------------------------------------------------------------- what the bar shows
  /** the sources that dealt damage, the biggest first */
  dealtRows(): [Source, DealtRow][] {
    return SOURCE_IDS.filter((q) => this.dealt[q]).map((q) => [q, this.dealt[q]!] as [Source, DealtRow]).sort((a, b) => b[1].sum - a[1].sum);
  }
  /** who hurt UMA, the most first */
  takenRows(): TakenRow[] { return [...this.takenBy.values()].sort((a, b) => b.sum - a.sum); }
  /** kills by kind with the mean life and the mean fight (first blow → death) */
  killRows(): { sp: Species; name: string; n: number; life: number; fight: number }[] {
    return (Object.entries(this.killsBy) as [Species, { n: number; life: number; fight: number }][])
      .map(([sp, k]) => ({ sp, name: spName(sp), n: k.n, life: k.life / k.n, fight: k.fight / k.n })).sort((a, b) => b.n - a.n);
  }
  /** seconds this enemy lived (until now or its death) and the fight against it (first blow of UMA → death or now; null: never hit) */
  lifeOf(f: FoeLog) {
    const end = f.died ?? this.sim?.time ?? f.born;
    return { life: Math.max(0, end - f.born), fight: f.firstHit === null ? null : Math.max(0, end - f.firstHit) };
  }

  /** a short text of everything (the bar's "Als Text kopieren") */
  summary(): string {
    const sim = this.sim, t = this.time, out: string[] = [];
    const pct = (a: number, b: number) => (b > 0 ? `${Math.round(a / b * 100)} %` : '0 %');
    out.push(`UMA Blob · GM-Messung${sim ? ` · Seed ${sim.seed} · ${sim.mapDef?.id ?? ''}` : ''}`);
    out.push(`Kampfzeit ${num(t, 1)} s (Sim-Zeit)`);
    out.push(`Ausgeteilt ${num(this.dealtSum)} · ${num(this.rate(this.dealtSum), 1)}/s (letzte ${METER_NOW} s: ${num(this.dpsNow(), 1)}/s) · ${this.dealtN} Treffer · Krits ${pct(this.critSum, this.dealtSum)} des Schadens · Überschuss ${num(Math.max(0, this.dealtSum - this.effSum))}`);
    for (const [q, r] of this.dealtRows()) out.push(`  ${SOURCE_NAMES[q]}${ARTEFACT_SOURCES.includes(q) ? ' (Artefakt)' : ''}: ${num(r.sum)} (${pct(r.sum, this.dealtSum)}) · ${r.n} Treffer · Krit ${pct(r.critSum, r.sum)}`);
    out.push(`Erlitten ${num(this.takenSum)} · ${num(this.rate(this.takenSum), 1)}/s${this.blocked ? ` · davon abgewehrt (unverwundbar) ${num(this.blocked)}` : ''}`);
    for (const r of this.takenRows()) {
      out.push(`  ${r.name}: ${num(r.sum)} · ${SHARES.map((s) => `${SHARE_NAMES[s]} ${pct(r.share[s], r.sum)}`).join(' · ')}`);
      if (r.planetBoss) out.push(`    ${bossRowDetail(r)}`);
    }
    const kinds = HURT_KINDS.filter((k) => this.takenKinds[k]).map((k) => `${HURT_NAMES[k]} ${num(this.takenKinds[k]!)}`);
    if (kinds.length) out.push(`  Arten: ${kinds.join(' · ')}`);
    out.push(`Heilung ${num(this.healSum)}: ${HEAL_KINDS.map((k) => `${HEAL_NAMES[k]} ${num(this.heal[k])}`).join(' · ')} · Gegner-Heiler ${num(this.mendSum)}`);
    out.push(`Besiegt ${this.kills}${this.helpers ? ` (+${this.helpers} Helfer)` : ''}${this.bossKills ? ' · Boss besiegt' : ''}${this.broodKills ? ` · ${this.broodKills} Brut` : ''}${this.killRows().map((k) => `\n  ${k.name}: ${k.n} · Ø lebte ${num(k.life, 1)} s · Ø ${num(k.fight, 1)} s vom ersten Treffer bis zum Tod`).join('')}`);
    for (const id of this.watched) {
      const f = this.foes.get(id);
      if (!f) continue;
      const { life, fight } = this.lifeOf(f);
      out.push(`Gewählt: ${f.name}${f.boss ? ` (${f.kind}, Wächter)` : f.planetBoss ? ' (Planeten-Boss)' : ''} – ${f.died !== null ? `lebte ${num(life, 1)} s, besiegt ${fight !== null ? `${num(fight, 1)} s nach dem ersten Treffer` : 'ohne Treffer von UMA'}` : `lebt seit ${num(life, 1)} s`} · bekam ${num(f.taken)} · teilte ${num(f.dealt)} aus (${SHARES.map((s) => `${SHARE_NAMES[s]} ${pct(f.share[s], f.dealt)}`).join(', ')}) · ${foeVerdict(f)}`);
    }
    return out.join('\n');
  }
}

/** the boss's row in words: its damage per phase and per move (its brood as "Brut") */
export function bossRowDetail(r: TakenRow): string {
  const ph = (r.phases ?? []).map((v, i) => `P${i + 1} ${num(v)}`).filter((_, i) => (r.phases ?? [])[i] > 0);
  const mv = Object.entries(r.moves ?? {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${num(v)}`);
  return [ph.length ? `je Phase: ${ph.join(' · ')}` : '', mv.length ? `je Zug: ${mv.join(' · ')}` : ''].filter(Boolean).join(' – ');
}

/** a kind's name (the base table: the workshop may rename the live one) */
export const spName = (sp: Species) => BASE_SPECIES[sp]?.name ?? sp;
/** a number for people: whole, or with `digits` decimals and a comma */
export const num = (v: number, digits = 0) => (Number.isFinite(v) ? (digits ? v.toFixed(digits).replace('.', ',') : String(Math.round(v))) : '0');

/** the share of an enemy's damage that its changes brought (stronger blows and what they did by themselves), 0 … 1 */
export const skillShare = (f: FoeLog) => (f.dealt > 0 ? (f.share.verstaerkt + f.share.faehig) / f.dealt : 0);

/** the design question in one line: does this enemy make the fight through its changes, or only through life? */
export function foeVerdict(f: FoeLog): string {
  const uses = Object.values(f.uses).reduce((n, v) => n + v, 0);
  if (f.dealt <= 0) return uses ? `Fähigkeiten ${uses}× genutzt, aber noch kein Schaden an UMA` : 'noch keine Wirkung auf UMA';
  const k = skillShare(f), p = Math.round(k * 100);
  if (k >= 0.4) return `Fähigkeiten tragen ${p} % seines Schadens`;
  if (uses || k > 0) return `Schaden v. a. aus dem Grundangriff (Fähigkeiten ${p} %)`;
  return 'nur Grundangriff';
}

// ---------------------------------------------------------------- Artefakte und Lauf (step 6, Gespräch 6 „Game Master hat alle Rechte“)
/* Only the test bar uses this (unlocked device). Nothing new is invented: an artefact goes into the Sim's own set (`sim.artefacts`, what
 * every effect reads: the Sternenkranz's three splinters, the Glutkern's bang on a kill, the Zeitperle's shorter waits) and comes with the
 * event of a found one ('artefact': game.ts plays its sparkle, flash and sound, the HUD its toast and its icon in the list); the Messung
 * and the fight analysis count its damage under its source ('sterne', 'glut') as always. Taking it takes it out of the set (the splinters
 * vanish with the next picture, the HUD's list follows; nothing else holds it), one on its way from a meteor or a secret goes too.
 *
 * Lauf: the stage the player sees (`sim.stufe`, src/game/stufen.ts) only goes forward. Skipping a section takes its enemies off (the Sim's
 * GM door `gmRemoveAll`, no experience, no DNA) and lets the Sim go on its own way (`advance`: the encounter after the stage – drawn with the
 * run's dice –, the next stage, the finale); in the finale a wave (`gmSkip`) or the whole swarm up to the boss's entrance (`startBossPhase`).
 * In a run of the script (src/game/ablauf.ts, Phase 3) a wave is one step of the script; the pointer of the script moves and the script's
 * own step (`ablaufStep`) starts the next one now (a choice of the script that was jumped over does not come). The boss is not skipped: in
 * its fight "Lauf gewinnen" or its own section. Level-up and life: the GM live bar's doors (`gmLevelUp`: the choice follows as always,
 * `gmHealFull`). Winning: the field is cleared (`gmRemoveAll`; a boss on the field goes as when the GM removes it), then exactly what the
 * Sim does when the last section is done – split blobs merge, the stage is the last one, 'win' (the game shows the normal end screen, the
 * fight analysis ends the run as "Sieg"). A boss that never came stays "warten", so the analysis does not count it beaten. */

/** every artefact in the order of the data table */
export const ARTEFACT_IDS = Object.keys(ARTEFACTS) as ArtefactId[];
export const hasArtefact = (sim: Sim, a: ArtefactId) => sim.artefacts.has(a);
/** an artefact on its way (a meteor burst, a secret): it would come a moment later – taken off; true when there was one */
function dropOnWay(sim: Sim, a: ArtefactId): boolean {
  const list = sim['pendingArtefact'];
  const n = list.length;
  for (let i = list.length - 1; i >= 0; i--) if (list[i].a === a) list.splice(i, 1);
  return list.length !== n;
}
/** Give an artefact now, the way a found one comes (the set, then 'artefact'). false: unknown, already there, or the run is over */
export function giveArtefact(sim: Sim, a: ArtefactId): boolean {
  if (!ARTEFACT_IDS.includes(a) || sim.over || sim.artefacts.has(a)) return false;
  dropOnWay(sim, a);
  sim.artefacts.add(a);
  sim['emit']({ e: 'artefact', artefact: a });
  return true;
}
/** Take an artefact away again (also one on its way). false: there was none */
export function takeArtefact(sim: Sim, a: ArtefactId): boolean {
  const way = dropOnWay(sim, a);
  if (!sim.artefacts.delete(a)) return way;
  // the splinters' pause per enemy belongs to them
  if (a === 'sterne') sim['starCd'].clear();
  return true;
}
/** give it or take it (true: there afterwards) */
export function toggleArtefact(sim: Sim, a: ArtefactId): boolean {
  if (sim.artefacts.has(a)) takeArtefact(sim, a); else giveArtefact(sim, a);
  return sim.artefacts.has(a);
}
/** "Alle geben": the ones still missing; returns those given */
export const giveAllArtefacts = (sim: Sim): ArtefactId[] => ARTEFACT_IDS.filter((a) => giveArtefact(sim, a));

/** why the run cannot be steered now (null: it can) */
export function laufBlock(sim: Sim): string | null {
  if (sim.over) return 'der Lauf ist vorbei';
  if (sim.encore) return 'gerade läuft die Vorführung';
  return null;
}
/** the boss is there (on its way, fighting, just beaten): the sections before it are behind */
const bossIsOn = (sim: Sim) => !sim.ablauf && !!sim.boss && sim.boss.state !== 'warten';

/** where the run stands, for the bar: the stage (of how many) and what plays in it now */
export interface LaufStand { nr: number; gesamt: number; text: string }
export function laufStand(sim: Sim): LaufStand {
  const nr = sim.stufe, gesamt = sim.stufen.gesamt;
  let text = '';
  const A = sim.ablauf;
  if (A) {
    const s = A.schritte[A.i];
    text = sim.wahl ? `Wahl: ${sim.wahl === 'mutation' ? 'Mutation' : 'Verbesserung'}` : !s ? 'Landung – die erste Welle kommt gleich'
      : s.art === 'wahl' ? 'nach der Wahl' : s.art === 'elite' ? 'Elitegegner' : s.art === 'test' ? 'Testwelle' : `Welle ${s.nr}/${s.von}`;
  } else {
    const B = sim.boss;
    if (B && B.state !== 'warten') text = B.state === 'tot' ? `${B.name} besiegt` : `Endboss ${B.name}`;
    else if (sim.swarmed) text = `Schlussschwarm · Welle ${Math.max(1, sim.swarmNext)}/${sim.swarmWaves}`;
    else if (sim.encounter) text = `Begegnung „${sim.encounter.name}“`;
    else text = `Stufe der Karte „${sim.stageName}“`;
  }
  return { nr, gesamt, text };
}
/** the names of stage `nr` (several sections can share one number) */
export const stufeName = (sim: Sim, nr: number) => sim.stufen.abschnitte.filter((a) => a.nr === nr).map((a) => a.name).join(' + ');

/** what a skip skips now: a wave (the script, the finale with waves to come) or a whole section */
export function skipWhat(sim: Sim): 'welle' | 'abschnitt' {
  return sim.ablauf || (sim.swarmed && sim.swarmLeft > 0) ? 'welle' : 'abschnitt';
}
/** why a skip does not go now (null: it goes) */
export function skipBlock(sim: Sim): string | null {
  const why = laufBlock(sim);
  if (why) return why;
  if (sim.ablauf && sim.wahl) return 'erst die Wahl treffen';
  if (bossIsOn(sim)) return 'der Endboss ist dran – „Lauf gewinnen“';
  return null;
}
/** what came after a skip: the next section / wave, the boss's entrance, the end (the win comes with the next step), or 'spaeter' (the
 * script waits: the tutorial or a held GM live bar) */
export type SkipResult = 'stufe' | 'begegnung' | 'schwarm' | 'welle' | 'wahl' | 'boss' | 'ende' | 'spaeter';

/** Skip what plays now. `whole`: in the finale the whole swarm (up to the boss) instead of one wave. null: it does not go (`skipBlock`). */
export function skipSection(sim: Sim, whole = false): SkipResult | null {
  if (skipBlock(sim)) return null;
  const A = sim.ablauf;
  if (A) {
    const i = A.i;
    // Runde 3, Schritt 4: waves overlap (reinforcement) – the leftovers of the one before go too
    sim.gmRemoveAll();
    A.t = 0;
    sim['ablaufStep'](0);
    return sim.over ? 'ende' : A.i === i ? 'spaeter' : sim.wahl ? 'wahl' : 'welle';
  }
  if (sim.swarmed) {
    if (sim.swarmLeft > 0 && !whole) { sim.gmSkip(); return 'welle'; }
    sim.gmRemoveAll();
    if (sim.boss?.state === 'warten' && sim.startBossPhase()) return 'boss';
    sim.swarmLeft = 0;
    return 'ende';
  }
  sim.gmRemoveAll(sim.wave);
  sim['advance']();
  return sim.encounter ? 'begegnung' : sim.swarmed ? 'schwarm' : 'stufe';
}

/** why a jump to stage `n` does not go now (null: it goes) */
export function jumpBlock(sim: Sim, n: number): string | null {
  const why = laufBlock(sim);
  if (why) return why;
  if (!Number.isInteger(n) || n < 1 || n > sim.stufen.gesamt) return 'diese Stufe gibt es nicht';
  if (n === sim.stufe) return 'da ist der Lauf schon';
  if (n < sim.stufe) return 'nur vorwärts';
  if (sim.ablauf && sim.wahl) return 'erst die Wahl treffen';
  if (bossIsOn(sim)) return 'der Endboss ist dran';
  return null;
}
/** Jump forward to stage `n`: section after section skipped (`skipSection`, the finale as a whole) until the run stands there – the stage
 * the player sees only rises. In a run of the script: its pointer goes to the first fight of the stage and the script starts it now. Returns
 * the stage reached (higher than `n` when a section fell away on the way; lower while the script waits), or null (`jumpBlock`). */
export function jumpToStufe(sim: Sim, n: number): number | null {
  if (jumpBlock(sim, n)) return null;
  const A = sim.ablauf;
  if (A) {
    const j = A.schritte.findIndex((s, i) => i > A.i && s.stufe >= n - 1 && s.art !== 'wahl');
    if (j < 0) return null;
    sim.gmRemoveAll();
    sim.wahl = null;
    A.i = j - 1; A.t = 0;
    sim['ablaufStep'](0);
    return sim.stufe;
  }
  for (let k = 0; k < 64 && sim.stufe < n && !sim.over; k++) if (!skipSection(sim, true)) break;
  return sim.stufe;
}

/** a level-up now (the Sim's GM door: the experience of the step is given, 'levelup', the choice follows as always). false: at the top / over */
export const levelUpNow = (sim: Sim): boolean => !laufBlock(sim) && sim.gmLevelUp();
/** life full for every blob (poison, bleeding, slow, daze end; comes as 'heal'); returns the life given, null when it does not go */
export const healNow = (sim: Sim): number | null => (sim.over ? null : sim.gmHealFull());

/** Win the run now: the field cleared, then what the Sim does when its last section is done (merge, last stage, 'win'). false: over / show */
export function winNow(sim: Sim): boolean {
  if (laufBlock(sim)) return false;
  sim.gmRemoveAll();
  if (sim.splitLeft > 0) sim['merge']();
  sim.stufe = sim.stufen.gesamt;
  sim.over = 'win';
  sim['emit']({ e: 'win' });
  return true;
}
