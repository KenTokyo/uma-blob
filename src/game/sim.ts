/** The fight without any picture: the blob hunts by itself, the player only nudges. Emits events the view acts on. */
import { clamp, rng, TAU } from '../core/math.ts';
import {
  HEAL_CD, PARTS, SPECIES, SPLIT_CD, SPLIT_TIME, XP_STEPS,
  type ArtefactId, type Command, type PartId, type PerkId, type Source, type Species, type SpeciesDef,
} from './data.ts';
import { HALF_X, HALF_Z, LANDING, METEORS, OBSTACLES } from './layout.ts';
import type { ModId, VariantId } from './aliens.ts';
import { currentSet, DEFAULT_MAP, mapOf, mergeMods, pickEncounter, rollMutations, sanitize, stageSize, type EncounterSet, type LeaderDef, type MapDef } from './encounters.ts';

/** the safety against a stage that hangs: after `wake` s without any fight (no blow either way) the enemies of the running wave come by
 * themselves (a guardian only when it is the last of its wave); after `warp` s the ones still far away are put on free ground near the
 * blob, then again every `warp - wake` s */
export const SAFETY = { wake: 25, warp: 40, near: 6, spot: 4 } as const;
/** group numbers: stage groups count up from 0 (the factory's eight are 0–7 as before), guardians from `GUARD_GROUP`, the swarm is 99,
 * echo dummies -1 */
const GUARD_GROUP = 1000;
const SWARM_GROUP = 99;
/** each encounter between stages is one group (all of it wakes together), counted from here */
const ENC_GROUP = 2000;
/** an encounter between stages: its enemies break out of the ground round the blob one after the other (first after `first` s, then every
 * `gap` s, the leader `lead` s after the last); each change a mutant wears gives `xp` more experience */
export const ENCOUNTER = { first: 0.9, gap: 0.3, lead: 0.5, xp: 0.25 } as const;

/** what makes one enemy special on top of its species: changes in slots (replace the species' own in that slot), a fixed variant
 * (missing = the species' choice as usual), factors at spawn time. Its `def` is a copy built from the live species table plus this
 * (`Sim.tuned`), rebuilt when the workshop changes the species (`refitEnemies`). Guardians have one; the mutated enemies of an encounter too. */
export interface Tune { mods: readonly ModId[]; variant?: VariantId | null; hpMul: number; dmgMul: number; sizeMul: number; xpMul: number }
export const tuneOf = (g: LeaderDef): Tune => ({ mods: g.mods, variant: g.variant, hpMul: g.hpMul, dmgMul: g.dmgMul, sizeMul: g.sizeMul, xpMul: g.xpMul });

export interface SimOptions {
  /** the stages, guardians and encounters (cleaned again here); missing = what counts now (`currentSet()`, the factory without storage) */
  set?: EncounterSet;
  /** the planet id of the lobby; unknown ids play area 1 */
  map?: string;
}

/** a queued newcomer: round the blob (the swarm) or at a fixed place (a stage) */
interface Queued { sp: Species; t: number; level: number; wave: number; group: number; x?: number; z?: number; aggro?: boolean; tune?: Tune; unique?: Enemy['unique'] }

/** enemy life by level, times the species' base life */
const HP_BY_LEVEL = [1.5, 1.5, 2.7, 3.4];
/** enemy blow by level, times the species' damage */
const DMG_BY_LEVEL = [0.55, 0.55, 0.75, 0.9];

/** the numbers behind the workshop changes (the sentences in `MODS`, src/game/aliens.ts, say the same in words).
 * Nothing here is used by an alien without a change in its slots, so the factory fight stays as it was. */
const MOD = {
  hoerner: 1.3, hoernerKnock: 3.5, sight: 9, sightReach: 0.6, helmFront: 0.6, helmSide: 0.9,
  glow: 0.03, glass: 0.7, glassDmg: 1.5, skin: 3, giant: 1.3, giantDmg: 1.25, giantSpeed: 0.9,
  scheren: 1.4, poisonTime: 4, poisonMin: 1.5, poisonShare: 0.5, slowTime: 2.5, slowWalk: 0.5, slowCd: 0.7,
  platten: 1.5, plattenSpeed: 0.8, thorns: 0.3, wings: 1.15, dodge: 0.25,
  jumpCd: 3.5, jumpPush: 24, flink: 1.35, rageBelow: 0.3, rageSpeed: 1.35, rageDmg: 1.5,
  miniShare: 0.25, miniSize: 0.6, boom: 3, boomR: 2.2, callBelow: 0.6,
  // the Nippelzwicker's traits: Hypnoaugen (wakes from far), Nippelbauch (life), Zwicker-Hand (reach, a pinch that is hard to dodge),
  // Mini-Füße (the curse: slow), Hypnoblick (stare → you are dazed, its next pinch reaches further and lands for sure)
  hypSight: 8.5, belly: 1.25, zwickReach: 0.5, zwickSure: 0.9, miniFeet: 0.62,
  /** Hypnoblick: first stare after waking, pause between stares, warning (eyes glow, it stands still), how close you must be (gap) */
  hypFirst: 2, hypCd: 8, hypWarn: 0.6, hypRange: 3.6,
  /** dazed: how long; after it ends you cannot be dazed again for `hypGuard` s (several of them cannot chain it into a lock) */
  hypDaze: 1, hypGuard: 3, hypWalk: 0.5,
  /** the charged pinch after a stare: extra reach to start it, extra room to land it */
  hypReach: 1.2, hypSure: 1.2,
  /** Blutzwicker (and the blood variant): a hit opens a wound that bleeds `bleedTime` s; each wound bleeds `bleedShare` of the blow per
   * second (at least `bleedMin`); a new hit adds a wound and starts the time again, never more than `bleedMax` wounds at once */
  bleedTime: 3, bleedShare: 0.3, bleedMin: 1, bleedMax: 3,
} as const;
/** the Nippelzwicker's variants (src/game/aliens.ts `VARIANTS` says the same in words): a boost on top of its slots.
 * Hypnose: a stronger Hypnoblick (also without the slot) – longer, from further, every blob close by (the split ones too); the guard after
 * it stays, so it never locks. Blutung: harder pinch and bleeding. Elite: tougher, longer arm, sees further, more experience.
 * Gemischt: `mixShare` of the spawned ones are a variant, picked by `mixWeights` (the elite rarest). */
const VAR = {
  hypDaze: 1.5, hypRange: 5, hypCd: 7,
  bloodDmg: 1.3,
  eliteHp: 1.6, eliteReach: 0.6, eliteSight: 2, eliteXp: 1.4,
  mixShare: 0.28, mixWeights: [['hypnose', 2], ['blutung', 2], ['elite', 1]] as [VariantId, number][],
} as const;
export const VARIANT_NUMBERS = VAR;
export const HYPNO = { warn: MOD.hypWarn, daze: MOD.hypDaze, guard: MOD.hypGuard, cd: MOD.hypCd } as const;
/** only blows from close by throw spikes back */
const CONTACT: ReadonlySet<Source> = new Set<Source>(['tackle', 'schere', 'fluegel', 'panzer', 'sterne']);

export type BodyPart = 'tackle' | 'fluegel' | 'panzer';
export interface Action { part: PartId; t: number; dur: number; target: number; tx: number; tz: number; fx: number; fz: number; done: number; hit: number[] }

export interface Fighter {
  id: number; main: boolean; x: number; z: number; vx: number; vz: number; yaw: number;
  hp: number; max: number; r: number; alive: boolean;
  body: Action | null; overlays: Action[]; cds: Partial<Record<PartId, number>>;
  /** knock and launch velocity that decays */
  kx: number; kz: number;
  side: number; stuck: number; lastX: number; lastZ: number; goalId: number;
  /** poison (giftstachel): seconds left, damage per second, the part of a point not yet paid; slow (saugnapf): seconds left */
  poison: number; poisonDps: number; poisonAcc: number; slow: number;
  /** hypnoblick: seconds left dazed (no new attacks, half pace); seconds until it can be dazed again (daze + guard) */
  daze: number; dazeLock: number;
  /** blutzwicker: seconds left bleeding, open wounds (1..bleedMax), life lost per second per wound, the part of a point not yet paid */
  bleed: number; bleedN: number; bleedDps: number; bleedAcc: number;
}

export interface Enemy {
  id: number; sp: Species; def: SpeciesDef; level: number; x: number; z: number; yaw: number;
  hp: number; max: number; r: number; alive: boolean; dummy: boolean;
  state: 'idle' | 'chase' | 'windup' | 'recover'; t: number; cd: number; healCd: number; aggro: boolean; group: number;
  hx: number; hz: number; kx: number; kz: number; born: number; speedNow: number; side: number;
  /** workshop changes: a little helper (split / call, no experience, no changes of its own), glowing with rage, help already called, leap pause */
  mini: boolean; rage: boolean; called: boolean; jumpCd: number;
  /** hypnoblick: seconds left of the stare (the warning; 0 = none), pause until the next one, the next pinch is charged */
  stare: number; hypCd: number; sure: boolean;
  /** only for a helper: the change that made it (the picture gives a helper from "Teilen" the seam of its parent) */
  via?: ModId;
  /** the variant this one is (null = standard) and the workshop choice it was picked from (a new choice picks again) */
  variant: VariantId | null; vset: string;
  /** the wave it belongs to (a stage, an encounter between stages, the finale; -1 = echo dummy): a stage is over when its wave is gone */
  wave: number;
  /** a guardian (unique alien): its id in the set, its name over the life bar, its line in the banner; `lead`: the leader of an
   * encounter between stages (not a guardian of a stage) */
  unique?: { id: string; name: string; text: string; lead?: boolean };
  /** its own values on top of the species (guardians, an encounter's mutated enemies); `def` is then its own copy */
  tune?: Tune;
}

export interface Shot { id: number; x: number; z: number; vx: number; vz: number; life: number; foe: boolean; dmg: number; target: number; source: Source; crit: boolean; split: number; skip: number; venom?: boolean; sticky?: boolean; bleed?: boolean }
export interface Meteor { id: number; x: number; z: number; hp: number; burst: boolean; artefact: ArtefactId; r: number }

export type Offer =
  | { kind: 'neu'; part: PartId }
  | { kind: 'stufe'; part: PartId; to: number }
  | { kind: 'wert'; perk: PerkId };

export type Ev =
  | { e: 'attack'; who: number; part: PartId; dur: number; tx: number; tz: number }
  | { e: 'hit'; id: number; x: number; z: number; amount: number; crit: boolean; source: Source; dx: number; dz: number; dummy: boolean }
  | { e: 'hurt'; who: number; amount: number; x: number; z: number; dx: number; dz: number }
  | { e: 'miss'; x: number; z: number }
  /** `unique`: the name of a guardian or of an encounter's leader (`lead` true) */
  | { e: 'kill'; id: number; sp: Species; x: number; z: number; xp: number; dna: number; unique?: string; lead?: boolean }
  | { e: 'die'; id: number; x: number; z: number }
  | { e: 'shot'; shot: number; foe: boolean }
  | { e: 'burst'; x: number; z: number; foe: boolean; r: number }
  | { e: 'zap'; pts: [number, number][]; who: number }
  | { e: 'slam'; x: number; z: number; r: number }
  | { e: 'dive'; who: number }
  | { e: 'strike'; id: number }
  | { e: 'mend'; from: number; to: number; amount: number }
  | { e: 'heal'; who: number; amount: number }
  | { e: 'split'; ids: number[] }
  | { e: 'merge'; into: number; gone: number[] }
  | { e: 'crack'; id: number; hp: number }
  | { e: 'meteor'; id: number; artefact: ArtefactId }
  | { e: 'artefact'; artefact: ArtefactId }
  | { e: 'spawn'; id: number }
  | { e: 'swarm' }
  /** the next stage begins (`index` from 0): its enemies break out of the ground at their places round (x, z) */
  | { e: 'stage'; index: number; name: string; x: number; z: number }
  /** an encounter between stages comes after stage `after` (from 0): `n` enemies (the leader counted) break out of the ground round the
   * blob at (x, z); `leader` = its leader's name ('' = none) */
  | { e: 'encounter'; id: string; name: string; text: string; after: number; n: number; leader: string; x: number; z: number }
  /** the encounter is beaten (the next stage or the finale follows in the same step) */
  | { e: 'encounterEnd'; id: string; name: string }
  /** the safety put a stuck enemy on free ground near the blob; (x, z) is where it was */
  | { e: 'warp'; id: number; x: number; z: number }
  | { e: 'levelup'; level: number }
  | { e: 'encoreEnd' }
  | { e: 'command'; id: number }
  | { e: 'mod'; mod: ModId; id: number; x: number; z: number }
  | { e: 'afflict'; who: number; kind: 'gift' | 'saugnapf' | 'blut' }
  | { e: 'poison'; who: number; amount: number; x: number; z: number }
  /** blutzwicker: a wound bleeds (`wounds` open now) */
  | { e: 'bleed'; who: number; amount: number; x: number; z: number; wounds: number }
  /** hypnoblick: the stare starts (eyes glow, `who` is the blob it fixes) / ends: `dazed` false when the blob was still guarded */
  | { e: 'stare'; id: number; who: number }
  | { e: 'hypno'; id: number; who: number; dazed: boolean }
  | { e: 'win' }
  | { e: 'lose' };

export class Sim {
  rnd: () => number;
  blobs: Fighter[] = [];
  enemies: Enemy[] = [];
  shots: Shot[] = [];
  meteors: Meteor[] = METEORS.map((m, i) => ({ id: 9000 + i, x: m.x, z: m.z, hp: 4, burst: false, artefact: m.artefact, r: 0.85 }));
  parts = new Map<PartId, number>([['tackle', 1]]);
  perks: Record<PerkId, number> = { leben: 0, kraft: 0, krit: 0, tempo: 0 };
  artefacts = new Set<ArtefactId>();
  damage: Partial<Record<Source, number>> = {};
  killedKinds = new Set<Species>();
  events: Ev[] = [];
  time = 0;
  xp = 0;
  level = 1;
  pending = 0;
  dna = 0;
  kills = 0;
  command: Command = 'nah';
  focus = 0;
  healCd = 0;
  splitCd = 0;
  splitLeft = 0;
  swarmed = false;
  over: 'win' | 'lose' | null = null;
  encore: { part: PartId; t: number } | null = null;
  private nextId = 1;
  private pendingArtefact: { a: ArtefactId; t: number }[] = [];
  private starCd = new Map<number, number>();
  private spawnQueue: Queued[] = [];

  // ---------------------------------------------------------------- stages (src/game/encounters.ts)
  /** the cleaned set this run plays, and its map */
  readonly set: EncounterSet;
  readonly mapDef: MapDef;
  /** index of the running stage (from 0; stays at the last one during the finale) */
  stage = 0;
  /** where the run is: in a stage, between two stages (an encounter, `startBetween`), in the finale */
  phase: 'stage' | 'between' | 'finale' = 'stage';
  /** the wave on the field now: every stage, every encounter between stages and the finale get a new number */
  wave = 0;
  /** enemies that came on top of the stages and the finale (the encounters between stages, see `startBetween`; so `total` stays true) */
  extra = 0;
  /** seconds without a fight (see `SAFETY`) */
  quiet = 0;
  /** the encounter on the field now (between two stages), null otherwise */
  encounter: { id: string; name: string; after: number } | null = null;
  private groupNo = 0;
  private guardNo = 0;
  private encNo = 0;

  constructor(seed = 7, opts: SimOptions = {}) {
    this.rnd = rng(seed);
    this.set = sanitize(opts.set ?? currentSet());
    this.mapDef = mapOf(this.set, opts.map ?? DEFAULT_MAP);
    this.blobs.push(this.fighter(LANDING.x, LANDING.z, true));
    // stage 1 stands at the start (no event: the picture builds what is there)
    this.startStage(0, true);
  }

  get stageCount() { return this.mapDef.stages.length; }
  get stageName() { return this.mapDef.stages[this.stage]?.name ?? ''; }

  /** put stage `i` on the field: groups round their centres, guardians at their places. `now`: at once (the start), else they break out
   * of the ground one after the other (queued, with 'spawn' events) and a 'stage' event announces them. An empty stage says nothing. */
  private startStage(i: number, now: boolean) {
    this.stage = i; this.phase = 'stage'; this.wave++; this.quiet = 0;
    const st = this.mapDef.stages[i];
    let k = 0;
    const put = (q: Omit<Queued, 't' | 'wave'> & { x: number; z: number }) => {
      if (!now) { this.spawnQueue.push({ ...q, t: 0.5 + k++ * 0.22, wave: this.wave }); return; }
      const spot = { x: q.x, z: q.z, r: 0.7 };
      this.contain(spot, false);
      this.spawn(q.sp, spot.x, spot.z, q.level, q.group, { tune: q.tune, unique: q.unique });
    };
    for (const g of st.groups) {
      const gid = this.groupNo++;
      g.list.forEach((sp, j) => {
        const a = (j / g.list.length) * TAU + gid;
        const rad = g.list.length > 1 ? 1.25 : 0;
        put({ sp, x: g.x + Math.cos(a) * rad, z: g.z + Math.sin(a) * rad, level: g.level, group: gid });
      });
    }
    for (const gd of st.guardians) {
      put({ sp: gd.sp, x: gd.x, z: gd.z, level: gd.level, group: GUARD_GROUP + this.guardNo++, tune: tuneOf(gd), unique: { id: gd.id, name: gd.name, text: gd.text } });
    }
    if (!now && stageSize(st) > 0) {
      const spots = [...st.groups, ...st.guardians];
      const x = spots.reduce((n, s) => n + s.x, 0) / spots.length, z = spots.reduce((n, s) => n + s.z, 0) / spots.length;
      this.emit({ e: 'stage', index: i, name: st.name, x, z });
    }
  }

  /** the encounter between stages: called once when stage `after` is cleared and its `after.on` is set. Draws one from the stage's pool
   * (`pickEncounter`, weighted; only what is on, has a weight and enemies). Nothing to draw → false: the run goes on at once. Else a new
   * wave: its enemies break out of the ground round the blob one after the other, awake; each one with its own random changes from the
   * encounter's list (`rollMutations`, at most one per slot, on top of the species' own via `mergeMods` in `tuned`), the leader (if any)
   * last as a named unique. Their count goes to `extra` (so `remaining` / `total` stay true), an 'encounter' event announces them, and
   * true is returned – the run then waits until the wave is gone ('encounterEnd') and goes on with the next stage or the finale.
   * Everything random comes from `this.rnd`: the same seed brings the same encounter with the same changes. */
  protected startBetween(after: number): boolean {
    const enc = pickEncounter(this.set, this.mapDef.id, after, this.rnd);
    if (!enc) return false;
    const list = enc.enemies.filter((q) => Object.hasOwn(SPECIES, q.sp) && Number.isInteger(q.n) && q.n > 0);
    const lead = enc.guardian && Object.hasOwn(SPECIES, enc.guardian.sp) ? enc.guardian : null;
    const n = list.reduce((k, q) => k + q.n, 0) + (lead ? 1 : 0);
    // a draw without anyone to bring (cannot happen after sanitize): go on as if there were none
    if (n <= 0) return false;
    this.wave++; this.quiet = 0;
    const group = ENC_GROUP + this.encNo++;
    let k = 0;
    for (const q of list) {
      for (let i = 0; i < q.n; i++) {
        const mods = rollMutations(enc, this.rnd);
        const tune: Tune | undefined = mods.length ? { mods, hpMul: 1, dmgMul: 1, sizeMul: 1, xpMul: 1 + ENCOUNTER.xp * mods.length } : undefined;
        this.queueFoe(q.sp, q.level, { t: ENCOUNTER.first + k++ * ENCOUNTER.gap, group, aggro: true, tune });
      }
    }
    if (lead) {
      this.queueFoe(lead.sp, lead.level, { t: ENCOUNTER.first + k * ENCOUNTER.gap + ENCOUNTER.lead, group, aggro: true, tune: tuneOf(lead), unique: { id: lead.id, name: lead.name, text: lead.text, lead: true } });
    }
    this.extra += n;
    this.encounter = { id: enc.id, name: enc.name, after };
    const b = this.main;
    this.emit({ e: 'encounter', id: enc.id, name: enc.name, text: enc.text, after, n, leader: lead?.name ?? '', x: b.x, z: b.z });
    return true;
  }

  /** queue one newcomer of the running wave at (x, z) – or round the blob when x / z are missing – with optional own values */
  queueFoe(sp: Species, level: number, opts: { x?: number; z?: number; t?: number; group?: number; aggro?: boolean; tune?: Tune; unique?: Enemy['unique'] } = {}) {
    this.spawnQueue.push({ sp, level, t: opts.t ?? 0.5, wave: this.wave, group: opts.group ?? SWARM_GROUP, x: opts.x, z: opts.z, aggro: opts.aggro, tune: opts.tune, unique: opts.unique });
  }

  /** the running wave is gone: the encounter after the stage (if any), the next stage, or the finale */
  private advance() {
    if (this.phase === 'between' && this.encounter) {
      const done = this.encounter;
      this.encounter = null;
      this.emit({ e: 'encounterEnd', id: done.id, name: done.name });
    } else if (this.phase === 'stage' && this.mapDef.stages[this.stage]?.after.on) {
      this.phase = 'between';
      if (this.startBetween(this.stage)) return;
    }
    if (this.stage + 1 < this.stageCount) { this.startStage(this.stage + 1, false); return; }
    this.startFinale();
  }

  /** the last wave breaks out of the ground around the blob */
  private startFinale() {
    this.swarmed = true; this.phase = 'finale'; this.wave++; this.quiet = 0;
    const fin = this.mapDef.finale;
    fin.swarm.forEach((sp, i) => this.spawnQueue.push({ sp, t: 0.9 + i * 0.28, level: fin.level, wave: this.wave, group: SWARM_GROUP, aggro: true }));
    if (fin.swarm.length) this.emit({ e: 'swarm' });
  }

  /** a species' values with an enemy's own on top (a copy; the live table stays as it is) */
  private tuned(sp: Species, t: Tune): SpeciesDef {
    const base = SPECIES[sp];
    const def: SpeciesDef = {
      ...base,
      hp: Math.max(1, Math.round(base.hp * t.hpMul)),
      dmg: Math.max(0, Math.round(base.dmg * t.dmgMul * 100) / 100),
      r: clamp(base.r * t.sizeMul, 0.3, 2),
      xp: Math.max(1, Math.round(base.xp * t.xpMul)),
    };
    const mods = mergeMods(base.mods, t.mods);
    if (mods.length) def.mods = mods; else delete def.mods;
    // a fixed variant: the workshop's choice does not count for this one
    if (t.variant !== undefined) delete def.variant;
    return def;
  }

  private fighter(x: number, z: number, main: boolean): Fighter {
    return { id: this.nextId++, main, x, z, vx: 0, vz: 0, yaw: Math.PI, hp: 170, max: 170, r: 0.72, alive: true, body: null, overlays: [], cds: {}, kx: 0, kz: 0, side: 1, stuck: 0, lastX: x, lastZ: z, goalId: 0, poison: 0, poisonDps: 0, poisonAcc: 0, slow: 0, daze: 0, dazeLock: 0, bleed: 0, bleedN: 0, bleedDps: 0, bleedAcc: 0 };
  }

  private modOn(e: { def: SpeciesDef }, id: ModId) { return e.def.mods?.includes(id) ?? false; }
  /** life of an enemy: species life by level (platten: half as much again) */
  private maxOf(e: { def: SpeciesDef; level: number; variant?: VariantId | null }) { return Math.max(1, Math.round(e.def.hp * HP_BY_LEVEL[e.level] * (this.modOn(e, 'platten') ? MOD.platten : 1) * (this.modOn(e, 'glas') ? MOD.glass : 1) * (this.modOn(e, 'nippelbauch') ? MOD.belly : 1) * (e.variant === 'elite' ? VAR.eliteHp : 1))); }
  /** the variant of a new one from the workshop choice: fixed, none, or (gemischt) now and then a random one */
  private pickVariant(def: SpeciesDef): VariantId | null {
    const v = def.variant;
    if (v === 'hypnose' || v === 'blutung' || v === 'elite') return v;
    if (v !== 'gemischt' || this.rnd() >= VAR.mixShare) return null;
    const sum = VAR.mixWeights.reduce((n, [, w]) => n + w, 0);
    let k = this.rnd() * sum;
    for (const [id, w] of VAR.mixWeights) { k -= w; if (k < 0) return id; }
    return VAR.mixWeights[0][0];
  }
  /** does it stare (Hypnoblick in a slot, or the hypnotic variant)? */
  private stares(e: Enemy) { return this.modOn(e, 'hypnoblick') || e.variant === 'hypnose'; }
  /** does its blow open a wound (Blutzwicker in a slot, or the blood variant)? */
  private bleeds(e: Enemy) { return this.modOn(e, 'blutzwicker') || e.variant === 'blutung'; }
  /** size of an enemy: the species' size (riesenwuchs: bigger, the picture follows) */
  private radiusOf(e: { def: SpeciesDef }) { return e.def.r * (this.modOn(e, 'riese') ? MOD.giant : 1); }
  private speedOf(e: Enemy) {
    const d = e.def;
    return d.speed * (this.modOn(e, 'riese') ? MOD.giantSpeed : 1) * (this.modOn(e, 'platten') ? MOD.plattenSpeed : 1) * (this.modOn(e, 'flink') ? MOD.flink : 1) * (this.modOn(e, 'fluegelchen') ? MOD.wings : 1) * (this.modOn(e, 'minifuesse') ? MOD.miniFeet : 1) * (e.rage ? MOD.rageSpeed : 1);
  }

  /** a new enemy. `own`: a ready copy of the species (a helper from split / call: fewer life and blow, smaller, no experience, no changes);
   * `mini`: it is such a helper (gives nothing, counts for nothing); `tune`: its own values on top of the species (a guardian, a mutated
   * enemy – NOT a helper); `variant`: fixed (a helper keeps its parent's); `wave`: missing = the running one */
  private spawn(sp: Species, x: number, z: number, level: number, group: number, o: { dummy?: boolean; own?: SpeciesDef; mini?: boolean; variant?: VariantId | null; tune?: Tune; unique?: Enemy['unique']; wave?: number } = {}): Enemy {
    const dummy = !!o.dummy;
    const def = o.own ?? (o.tune ? this.tuned(sp, o.tune) : SPECIES[sp]);
    const fixed = o.variant !== undefined ? o.variant : o.tune?.variant;
    // ghosts of the encore are plain
    const vset = def.variant ?? '', v = dummy ? null : fixed !== undefined ? fixed : this.pickVariant(def);
    const hp = this.maxOf({ def, level, variant: v });
    const e: Enemy = { id: this.nextId++, sp, def, level, x, z, yaw: this.rnd() * TAU, hp, max: hp, r: this.radiusOf({ def }), alive: true, dummy, state: 'idle', t: this.rnd(), cd: 0.6 + this.rnd(), healCd: 2, aggro: false, group, hx: x, hz: z, kx: 0, kz: 0, born: this.time, speedNow: 0, side: this.rnd() < 0.5 ? -1 : 1, mini: !!o.mini, rage: false, called: false, jumpCd: 0, stare: 0, hypCd: MOD.hypFirst, sure: false, variant: v, vset, wave: dummy ? -1 : o.wave ?? this.wave };
    if (o.tune) e.tune = o.tune;
    if (o.unique) e.unique = { ...o.unique };
    this.enemies.push(e);
    return e;
  }

  /** the workshop changed a species: living enemies follow (their `def` is the live table, so damage already does) –
   * Life is rescaled to the new base and keeps its share (a half-dead beetle stays half-dead). */
  refitEnemies() {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      // one with its own values: built again from the new species values, its own on top (its changes and factors stay)
      if (e.tune && !e.mini) e.def = this.tuned(e.sp, e.tune);
      // a new variant choice: the ones in the level follow it (helpers keep their parent's, a fixed variant stays)
      if (!e.dummy && !e.mini && e.tune?.variant === undefined && (e.def.variant ?? '') !== e.vset) { e.vset = e.def.variant ?? ''; e.variant = this.pickVariant(e.def); }
      const max = this.maxOf(e);
      e.hp = Math.max(1, Math.round(e.hp / e.max * max));
      e.max = max;
      e.r = this.radiusOf(e);
    }
  }

  get main() { return this.blobs.find((b) => b.main) ?? this.blobs[0]; }
  /** enemies still to beat: on the field, on their way, in the stages to come and the finale */
  get remaining() {
    const later = this.swarmed ? 0 : this.mapDef.stages.slice(this.stage + 1).reduce((n, s) => n + stageSize(s), 0) + this.mapDef.finale.swarm.length;
    return this.enemies.filter((e) => e.alive && !e.dummy).length + this.spawnQueue.length + later;
  }
  /** all enemies of the run: every stage, the finale and what came on top (`extra`) */
  get total() { return this.mapDef.stages.reduce((n, s) => n + stageSize(s), 0) + this.mapDef.finale.swarm.length + this.extra; }
  get xpNeed() { return XP_STEPS[Math.min(this.level - 1, XP_STEPS.length - 1)]; }
  has(p: PartId) { return this.parts.has(p); }
  lvl(p: PartId) { return this.parts.get(p) ?? 0; }
  get flying() { return this.has('fluegel'); }

  stats() {
    return {
      leben: this.main.max,
      schaden: 6 + this.perks.kraft * 2 + (this.level - 1) * 0.6,
      tempo: 1 + this.perks.tempo * 0.15,
      vert: 1 + (this.has('panzer') ? 4 + (this.lvl('panzer') - 1) : 0),
      krit: 0.08 + this.perks.krit * 0.1 + (this.has('schere') ? 0.1 : 0),
      bew: 3.5 * (this.flying ? 1.2 : 1),
    };
  }

  cooldownOf(p: PartId) { return PARTS[p].cd / this.stats().tempo * (this.artefacts.has('zeit') ? 0.75 : 1); }

  private emit(ev: Ev) { this.events.push(ev); }

  // ---------------------------------------------------------------- player nudges
  /** a present from the world: some life back for the main blob */
  gift(amount: number) {
    const b = this.main;
    const got = Math.max(0, Math.min(amount, b.max - b.hp));
    b.hp += got;
    return Math.round(got);
  }

  heal() {
    if (this.healCd > 0 || this.over || this.encore) return false;
    for (const b of this.blobs) {
      if (!b.alive) continue;
      const amount = Math.round(b.max * 0.45);
      b.hp = Math.min(b.max, b.hp + amount);
      b.poison = 0; b.poisonAcc = 0;
      b.bleed = 0; b.bleedN = 0; b.bleedAcc = 0;
      this.emit({ e: 'heal', who: b.id, amount });
    }
    this.healCd = HEAL_CD * (this.artefacts.has('zeit') ? 0.75 : 1);
    return true;
  }

  split() {
    if (this.splitCd > 0 || this.splitLeft > 0 || this.over || this.encore) return false;
    const b = this.main;
    const frac = b.hp / b.max;
    const half = Math.round(b.max * 0.5);
    b.max = half; b.hp = Math.max(1, Math.round(half * frac)); b.r = 0.52;
    const ids = [b.id];
    for (const side of [-1, 1]) {
      const c = this.fighter(b.x, b.z, false);
      c.max = half; c.hp = b.hp; c.r = 0.52; c.yaw = b.yaw;
      const a = b.yaw + side * 1.7;
      c.kx = Math.sin(a) * 7; c.kz = Math.cos(a) * 7;
      this.blobs.push(c); ids.push(c.id);
    }
    b.kx = Math.sin(b.yaw) * 4; b.kz = Math.cos(b.yaw) * 4;
    b.body = null;
    this.splitLeft = SPLIT_TIME;
    this.emit({ e: 'split', ids });
    return true;
  }

  private merge() {
    const alive = this.blobs.filter((b) => b.alive);
    const keep = alive.find((b) => b.main) ?? alive[0];
    const frac = clamp(alive.reduce((s, b) => s + b.hp / b.max, 0) / alive.length + (alive.length - 1) * 0.08);
    const gone = this.blobs.filter((b) => b !== keep).map((b) => b.id);
    keep.main = true; keep.max *= 2; keep.hp = Math.max(1, Math.round(keep.max * frac)); keep.r = 0.72;
    this.blobs = [keep];
    this.splitLeft = 0;
    this.splitCd = SPLIT_CD * (this.artefacts.has('zeit') ? 0.75 : 1);
    this.emit({ e: 'merge', into: keep.id, gone });
  }

  setCommand(c: Command) { this.command = c; this.focus = 0; for (const b of this.blobs) b.goalId = 0; }
  setFocus(id: number) {
    const e = this.enemies.find((v) => v.id === id && v.alive);
    if (!e) return;
    this.focus = id; e.aggro = true;
    this.emit({ e: 'command', id });
  }

  // ---------------------------------------------------------------- choices
  offers(): Offer[] {
    const pick = <T>(list: T[]) => list.splice(Math.floor(this.rnd() * list.length), 1)[0];
    const fresh = (Object.keys(PARTS) as PartId[]).filter((p) => p !== 'tackle' && !this.has(p));
    const known = fresh.filter((p) => this.killedKinds.has(PARTS[p].from!));
    const rest = fresh.filter((p) => !known.includes(p));
    const ups: Offer[] = [...this.parts].filter(([, l]) => l < 3).map(([part, l]) => ({ kind: 'stufe', part, to: l + 1 }));
    const perks: Offer[] = (['leben', 'kraft', 'krit', 'tempo'] as PerkId[]).map((perk) => ({ kind: 'wert', perk }));
    const out: Offer[] = [];
    const newOne = () => { const l = known.length ? known : rest; if (!l.length) return false; out.push({ kind: 'neu', part: pick(l) }); return true; };
    if (this.parts.size === 1) { while (out.length < 3 && newOne()); }
    else {
      newOne();
      if (this.parts.size < 3) newOne();
      if (out.length < 3 && ups.length) out.push(pick(ups));
    }
    while (out.length < 3) {
      const l = ups.length && this.rnd() < 0.6 ? ups : perks.length ? perks : ups;
      out.push(pick(l));
    }
    return out;
  }

  choose(o: Offer) {
    this.pending = Math.max(0, this.pending - 1);
    if (o.kind === 'neu') this.parts.set(o.part, 1);
    else if (o.kind === 'stufe') this.parts.set(o.part, o.to);
    else {
      this.perks[o.perk]++;
      if (o.perk === 'leben') for (const b of this.blobs) { b.max += 35; b.hp = b.max; }
    }
    for (const b of this.blobs) b.hp = Math.min(b.max, b.hp + Math.round(b.max * 0.15));
  }

  /** a short show of what was just grown: echo dummies appear around the blob */
  startEncore(part: PartId) {
    const b = this.main;
    this.encore = { part, t: 0 };
    b.body = null; b.overlays = []; b.cds = {}; b.kx = b.kz = 0;
    for (const f of this.blobs) { f.daze = f.dazeLock = 0; f.bleed = f.bleedN = f.bleedAcc = 0; }
    // the show faces the player
    b.yaw = 0;
    const far = part === 'sporen' ? 3.8 : part === 'fluegel' ? 3.4 : part === 'fuehler' ? 3.0 : 2.4;
    const kinds: Species[] = ['zwick', 'spucker', 'falter'];
    kinds.forEach((sp, i) => {
      const a = (i - 1) * 1.3 + 0.12;
      const e = this.spawn(sp, b.x + Math.sin(a) * far, b.z + Math.cos(a) * far, 1, -1, { dummy: true });
      e.hp = e.max = 9999; e.yaw = a + Math.PI;
      this.emit({ e: 'spawn', id: e.id });
    });
  }

  private endEncore() {
    this.enemies = this.enemies.filter((e) => !e.dummy);
    this.shots = this.shots.filter((s) => s.source === 'sterne');
    this.encore = null;
    const b = this.main;
    b.body = null; b.overlays = []; b.cds = {};
    this.emit({ e: 'encoreEnd' });
  }

  // ---------------------------------------------------------------- damage
  private strikeDamage(part: PartId, b: Fighter) {
    const s = this.stats();
    const crit = this.rnd() < s.krit;
    const split = this.splitLeft > 0 && b ? 0.55 : 1;
    const dmg = s.schaden * PARTS[part].power * (1 + 0.45 * (this.lvl(part) - 1)) * split * (crit ? 1.8 : 1) * (0.9 + this.rnd() * 0.2);
    return { dmg: Math.max(1, Math.round(dmg)), crit };
  }

  private hurtEnemy(e: Enemy, dmg: number, crit: boolean, source: Source, fromX: number, fromZ: number, knock: number) {
    if (!e.alive) return;
    const d = Math.hypot(e.x - fromX, e.z - fromZ) || 1;
    const dx = (e.x - fromX) / d, dz = (e.z - fromZ) / d;
    const heavy = e.sp === 'panzer' ? 0.45 : 1;
    e.aggro = true;
    if (!e.dummy) {
      // flügelchen: every fourth blow goes wide
      if (this.modOn(e, 'fluegelchen') && this.rnd() < MOD.dodge) { this.emit({ e: 'mod', mod: 'fluegelchen', id: e.id, x: e.x, z: e.z }); return; }
      // helm: from the front (the way it looks) half-way blocked, from the side a little
      if (this.modOn(e, 'helm')) {
        const front = (Math.sin(e.yaw) * -dx + Math.cos(e.yaw) * -dz) > 0.2;
        dmg = Math.max(1, Math.round(dmg * (front ? MOD.helmFront : MOD.helmSide)));
        if (front) this.emit({ e: 'mod', mod: 'helm', id: e.id, x: e.x, z: e.z });
      }
      // dicke haut: every blow loses a little
      if (this.modOn(e, 'dickhaut')) dmg = Math.max(1, dmg - MOD.skin);
    }
    // saugfüße: stands fast
    const grip = this.modOn(e, 'saugfuesse') ? 0 : 1;
    e.kx += dx * knock * heavy * grip; e.kz += dz * knock * heavy * grip;
    if (!e.dummy) {
      this.quiet = 0;
      const real = Math.min(dmg, e.hp);
      this.damage[source] = (this.damage[source] ?? 0) + real;
      e.hp -= dmg;
      for (const o of this.enemies) if (o.group === e.group && o.group >= 0) o.aggro = true;
    }
    this.emit({ e: 'hit', id: e.id, x: e.x, z: e.z, amount: dmg, crit, source, dx, dz, dummy: e.dummy });
    // stacheln: the one who hits from close by gets a part of it back
    if (!e.dummy && CONTACT.has(source) && this.modOn(e, 'stacheln')) {
      let near: Fighter | null = null, nd = 1e9;
      for (const b of this.blobs) { const bd = Math.hypot(b.x - e.x, b.z - e.z) - b.r - e.r; if (b.alive && bd < nd) { nd = bd; near = b; } }
      if (near && nd < 1.6) {
        this.emit({ e: 'mod', mod: 'stacheln', id: e.id, x: e.x, z: e.z });
        this.hurtBlob(near, Math.max(1, dmg * MOD.thorns), e.x, e.z);
      }
    }
    if (e.hp <= 0) this.kill(e);
  }

  /** a helper next to `e` (split or call): the species again, small and weak, never with changes of its own */
  private spawnHelpers(e: Enemy, n: number, via: ModId) {
    const own: SpeciesDef = { ...e.def, hp: Math.max(3, Math.round(e.def.hp * MOD.miniShare)), dmg: Math.max(1, Math.round(e.def.dmg * 0.5)), r: Math.max(0.3, e.def.r * MOD.miniSize), xp: 1 };
    delete own.mods;
    for (let i = 0; i < n; i++) {
      const a = this.rnd() * TAU, spot = { x: e.x + Math.sin(a) * (e.r + 0.5), z: e.z + Math.cos(a) * (e.r + 0.5), r: own.r };
      this.contain(spot, !!own.flies);
      const m = this.spawn(e.sp, spot.x, spot.z, e.level, e.group, { own, mini: true, variant: e.variant, wave: e.wave });
      m.aggro = true; m.via = via;
      this.emit({ e: 'spawn', id: m.id });
    }
  }

  private kill(e: Enemy) {
    if (!e.alive) return;
    e.alive = false; e.hp = 0;
    // helpers (split / call) give nothing: no experience, no DNA, no count
    if (!e.mini) { this.kills++; this.killedKinds.add(e.sp); }
    const xp = e.mini ? 0 : Math.round(e.def.xp * (1 + 0.1 * (e.level - 1)) * (e.variant === 'elite' ? VAR.eliteXp : 1));
    const dna = e.mini ? 0 : e.def.xp >= 12 ? 2 : 1;
    this.dna += dna;
    this.xp += xp;
    if (this.focus === e.id) this.focus = 0;
    this.emit(e.unique ? { e: 'kill', id: e.id, sp: e.sp, x: e.x, z: e.z, xp, dna, unique: e.unique.name, ...(e.unique.lead ? { lead: true } : {}) } : { e: 'kill', id: e.id, sp: e.sp, x: e.x, z: e.z, xp, dna });
    while (this.level <= XP_STEPS.length && this.xp >= this.xpNeed) {
      this.xp -= this.xpNeed; this.level++; this.pending++;
      this.emit({ e: 'levelup', level: this.level });
    }
    if (this.artefacts.has('glut')) {
      this.emit({ e: 'burst', x: e.x, z: e.z, foe: false, r: 2.2 });
      for (const o of this.enemies) if (o.alive && !o.dummy && Math.hypot(o.x - e.x, o.z - e.z) < 2.2 + o.r) this.hurtEnemy(o, 14, false, 'glut', e.x, e.z, 4);
    }
    if (e.mini || e.dummy) return;
    if (this.modOn(e, 'explosion')) {
      // explodiert: the bang hurts the blobs close by (not the other beetles)
      const dmg = Math.max(3, e.def.dmg * DMG_BY_LEVEL[e.level] * MOD.boom);
      this.emit({ e: 'mod', mod: 'explosion', id: e.id, x: e.x, z: e.z });
      this.emit({ e: 'burst', x: e.x, z: e.z, foe: true, r: MOD.boomR });
      for (const b of [...this.blobs]) if (b.alive && Math.hypot(b.x - e.x, b.z - e.z) < MOD.boomR + b.r) this.hurtBlob(b, dmg, e.x, e.z);
    }
    if (this.modOn(e, 'teilen')) {
      this.emit({ e: 'mod', mod: 'teilen', id: e.id, x: e.x, z: e.z });
      this.spawnHelpers(e, 2, 'teilen');
    }
  }

  private hurtBlob(b: Fighter, raw: number, fromX: number, fromZ: number) {
    if (!b.alive || this.over) return;
    const amount = Math.max(1, Math.round(raw - this.stats().vert * 0.7));
    this.quiet = 0;
    b.hp -= amount;
    const d = Math.hypot(b.x - fromX, b.z - fromZ) || 1;
    const dx = (b.x - fromX) / d, dz = (b.z - fromZ) / d;
    b.kx += dx * 1.6; b.kz += dz * 1.6;
    this.emit({ e: 'hurt', who: b.id, amount, x: b.x, z: b.z, dx, dz });
    if (b.hp > 0) return;
    this.downBlob(b);
  }

  /** giftstachel / saugnapf: what a blow from such an enemy leaves behind */
  private afflict(b: Fighter, raw: number, venom: boolean, sticky: boolean, bleed = false) {
    if (!b.alive || this.over) return;
    if (bleed) {
      // one more wound (never more than bleedMax), the time starts again; the strongest blow sets how hard each wound bleeds
      const dps = Math.max(MOD.bleedMin, raw * MOD.bleedShare);
      b.bleedDps = b.bleed > 0 ? Math.max(b.bleedDps, dps) : dps;
      b.bleedN = b.bleed > 0 ? Math.min(MOD.bleedMax, b.bleedN + 1) : 1;
      b.bleed = MOD.bleedTime;
      this.emit({ e: 'afflict', who: b.id, kind: 'blut' });
    }
    if (venom) {
      const dps = Math.max(MOD.poisonMin, raw * MOD.poisonShare);
      b.poisonDps = b.poison > 0 ? Math.max(b.poisonDps, dps) : dps;
      b.poison = MOD.poisonTime;
      this.emit({ e: 'afflict', who: b.id, kind: 'gift' });
    }
    if (sticky) { b.slow = MOD.slowTime; this.emit({ e: 'afflict', who: b.id, kind: 'saugnapf' }); }
  }

  /** poison eats whole points of life, armour does not help, nothing is pushed */
  /** bleeding eats whole points of life like poison: armour does not help, nothing is pushed */
  private bleedBlob(b: Fighter, amount: number) {
    if (!b.alive || this.over) return;
    b.hp -= amount;
    this.emit({ e: 'bleed', who: b.id, amount, x: b.x, z: b.z, wounds: b.bleedN });
    if (b.hp <= 0) this.downBlob(b);
  }

  private poisonBlob(b: Fighter, amount: number) {
    if (!b.alive || this.over) return;
    b.hp -= amount;
    this.emit({ e: 'poison', who: b.id, amount, x: b.x, z: b.z });
    if (b.hp <= 0) this.downBlob(b);
  }

  private downBlob(b: Fighter) {
    b.hp = 0; b.alive = false;
    this.emit({ e: 'die', id: b.id, x: b.x, z: b.z });
    const left = this.blobs.filter((v) => v.alive);
    if (!left.length) { this.over = 'lose'; this.emit({ e: 'lose' }); return; }
    if (b.main) { b.main = false; left[0].main = true; }
    if (left.length === 1) this.merge();
  }

  private hitMeteor(m: Meteor) {
    if (m.burst) return;
    m.hp--;
    this.emit({ e: 'crack', id: m.id, hp: m.hp });
    if (m.hp <= 0) {
      m.burst = true;
      this.emit({ e: 'meteor', id: m.id, artefact: m.artefact });
      this.pendingArtefact.push({ a: m.artefact, t: 1.3 });
    }
  }

  // ---------------------------------------------------------------- movement
  private steer(x: number, z: number, r: number, gx: number, gz: number, side: number, low: boolean) {
    let dx = gx - x, dz = gz - z;
    const dist = Math.hypot(dx, dz) || 1;
    dx /= dist; dz /= dist;
    for (const o of OBSTACLES) {
      if (low && o.low) continue;
      const ox = o.x - x, oz = o.z - z, od = Math.hypot(ox, oz) || 1;
      const gap = od - o.r - r;
      if (gap > 1.6 || od > dist + o.r) continue;
      const ahead = (ox * dx + oz * dz) / od;
      if (ahead < 0.15) continue;
      const w = clamp(1 - gap / 1.6) * ahead * 2.4;
      dx += (-oz / od) * side * w; dz += (ox / od) * side * w;
    }
    const l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  }

  private contain(u: { x: number; z: number; r: number }, low: boolean) {
    for (const o of OBSTACLES) {
      if (low && o.low) continue;
      const ox = u.x - o.x, oz = u.z - o.z, d = Math.hypot(ox, oz), min = o.r + u.r * 0.8;
      if (d < min && d > 1e-4) { u.x = o.x + (ox / d) * min; u.z = o.z + (oz / d) * min; }
    }
    for (const m of this.meteors) {
      if (m.burst) continue;
      const ox = u.x - m.x, oz = u.z - m.z, d = Math.hypot(ox, oz), min = m.r + u.r * 0.8;
      if (d < min && d > 1e-4) { u.x = m.x + (ox / d) * min; u.z = m.z + (oz / d) * min; }
    }
    u.x = clamp(u.x, -HALF_X + 0.8, HALF_X - 0.8);
    u.z = clamp(u.z, -HALF_Z + 0.8, HALF_Z - 0.8);
  }

  // ---------------------------------------------------------------- blob brain
  private pickTarget(b: Fighter): Enemy | Meteor | null {
    if (this.encore) {
      let best: Enemy | null = null, bd = 1e9;
      for (const e of this.enemies) { if (!e.dummy) continue; const d = Math.hypot(e.x - b.x, e.z - b.z); if (d < bd) { bd = d; best = e; } }
      return best;
    }
    const foes = this.enemies.filter((e) => e.alive && !e.dummy);
    const dist = (u: { x: number; z: number }) => Math.hypot(u.x - b.x, u.z - b.z);
    if (this.focus) { const f = foes.find((e) => e.id === this.focus); if (f) return f; }
    let nearest: Enemy | null = null, nd = 1e9;
    // split up: each blob would rather take prey nobody else is after, so the three stay apart
    const cost = (e: Enemy) => dist(e) + (this.splitLeft > 0 && this.blobs.some((o) => o !== b && o.alive && o.goalId === e.id) ? 3.5 : 0);
    for (const e of foes) { const d = cost(e); if (d < nd) { nd = d; nearest = e; } }
    const meteor = this.meteors.find((m) => !m.burst && dist(m) < 7.5);
    if (meteor && (!nearest || nd > Math.max(3.2, dist(meteor)))) return meteor;
    if (this.command !== 'nah') {
      const near = foes.filter((e) => dist(e) < 13);
      let pool: Enemy[] = [];
      if (this.command === 'fern') pool = near.filter((e) => e.def.ranged && !e.def.healer);
      else if (this.command === 'heiler') pool = near.filter((e) => e.def.healer);
      else pool = [...near].sort((a, c) => a.hp - c.hp).slice(0, 1);
      if (pool.length) return pool.sort((a, c) => dist(a) - dist(c))[0];
    }
    // stick to the current prey unless another one is clearly closer
    const old = foes.find((e) => e.id === b.goalId);
    if (old && cost(old) < nd + 1.2) return old;
    return nearest;
  }

  private startAction(b: Fighter, part: PartId, t: { id: number; x: number; z: number }, dur: number) {
    const a: Action = { part, t: 0, dur, target: t.id, tx: t.x, tz: t.z, fx: b.x, fz: b.z, done: 0, hit: [] };
    b.cds[part] = this.cooldownOf(part) * (this.encore ? 0.45 : 1) + dur * 0.5;
    this.emit({ e: 'attack', who: b.id, part, dur, tx: t.x, tz: t.z });
    return a;
  }

  private targetById(id: number): Enemy | Meteor | undefined {
    return this.enemies.find((e) => e.id === id && e.alive) ?? this.meteors.find((m) => m.id === id && !m.burst);
  }

  private fighterStep(b: Fighter, dt: number) {
    if (!b.alive) return;
    if (!this.encore) {
      if (b.slow > 0) b.slow -= dt;
      if (b.daze > 0) b.daze = Math.max(0, b.daze - dt);
      if (b.dazeLock > 0) b.dazeLock = Math.max(0, b.dazeLock - dt);
      if (b.poison > 0) {
        b.poison -= dt; b.poisonAcc += b.poisonDps * dt;
        const n = Math.floor(b.poisonAcc);
        if (n >= 1) { b.poisonAcc -= n; this.poisonBlob(b, n); }
        if (b.poison <= 0) b.poisonAcc = 0;
        if (!b.alive) return;
      }
      if (b.bleed > 0) {
        b.bleed -= dt; b.bleedAcc += b.bleedDps * b.bleedN * dt;
        const n = Math.floor(b.bleedAcc);
        if (n >= 1) { b.bleedAcc -= n; this.bleedBlob(b, n); }
        if (b.bleed <= 0) { b.bleed = 0; b.bleedN = 0; b.bleedAcc = 0; }
        if (!b.alive) return;
      }
    }
    const crawl = b.slow > 0;
    for (const k in b.cds) b.cds[k as PartId]! -= dt * (crawl ? MOD.slowCd : 1);
    const target = this.pickTarget(b);
    b.goalId = target?.id ?? 0;
    const stats = this.stats();
    // hypnoblick: dazed, no part starts a new attack (what is already running ends)
    const dazed = b.daze > 0;
    const allowed = (p: PartId) => !dazed && this.has(p) && (!this.encore || this.encore.part === p) && (b.cds[p] ?? 0) <= 0;
    const busy = b.body !== null;
    let gap = 1e9, ang = b.yaw;
    if (target) {
      gap = Math.hypot(target.x - b.x, target.z - b.z) - target.r - b.r;
      ang = Math.atan2(target.x - b.x, target.z - b.z);
    }
    const isMeteor = target ? 'burst' in target : false;
    const calm = this.encore && this.encore.t < 0.55;

    if (target && !calm) {
      if (!busy) {
        if (allowed('fluegel') && !isMeteor && gap > 0.8 && gap < PARTS.fluegel.range) b.body = this.startAction(b, 'fluegel', target, 0.95);
        else if (allowed('panzer') && !isMeteor && gap < PARTS.panzer.range) b.body = this.startAction(b, 'panzer', target, 0.8);
        else if (allowed('tackle') && gap < PARTS.tackle.range) b.body = this.startAction(b, 'tackle', target, 0.66);
      }
      const side = (p: PartId) => !b.overlays.some((o) => o.part === p);
      if (allowed('schere') && side('schere') && gap < PARTS.schere.range) b.overlays.push(this.startAction(b, 'schere', target, 0.46));
      if (allowed('sporen') && side('sporen') && gap < PARTS.sporen.range && !isMeteor) b.overlays.push(this.startAction(b, 'sporen', target, 0.34));
      if (allowed('fuehler') && side('fuehler') && gap < PARTS.fuehler.range && !isMeteor) b.overlays.push(this.startAction(b, 'fuehler', target, 0.46));
    }

    if (b.body) this.bodyStep(b, b.body, dt);
    for (const o of b.overlays) this.overlayStep(b, o, dt);
    b.overlays = b.overlays.filter((o) => o.t < o.dur);

    // walking
    let want = 0, mx = 0, mz = 0;
    if (!b.body && target) {
      const reach = this.has('schere') ? 0.55 : 0.8;
      if (gap > reach) {
        want = stats.bew * (gap < 1.4 ? 0.6 : 1) * (crawl ? MOD.slowWalk : 1) * (dazed ? MOD.hypWalk : 1);
        [mx, mz] = this.steer(b.x, b.z, b.r, target.x, target.z, b.side, this.flying);
      }
    }
    const k = 1 - Math.exp(-7 * dt);
    b.vx += (mx * want - b.vx) * k; b.vz += (mz * want - b.vz) * k;
    if (!b.body || b.body.part === 'panzer') { b.x += b.vx * dt; b.z += b.vz * dt; }
    b.x += b.kx * dt; b.z += b.kz * dt;
    const drag = Math.exp(-6 * dt); b.kx *= drag; b.kz *= drag;
    const face = b.body ? Math.atan2(b.body.tx - b.body.fx, b.body.tz - b.body.fz) : target ? (want > 0 && gap > 2 ? Math.atan2(mx, mz) : ang) : b.yaw;
    let d = (face - b.yaw) % TAU;
    if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
    b.yaw += d * (1 - Math.exp(-10 * dt));
    this.contain(b, this.flying);

    // unstick: try the other way round
    b.stuck += dt;
    if (b.stuck > 1.6) {
      if (want > 0 && Math.hypot(b.x - b.lastX, b.z - b.lastZ) < 1.0) b.side = -b.side;
      b.stuck = 0; b.lastX = b.x; b.lastZ = b.z;
    }
    if (!this.encore && b.poison <= 0 && b.bleed <= 0) b.hp = Math.min(b.max, b.hp + dt * 2);
  }

  private bodyStep(b: Fighter, a: Action, dt: number) {
    const speed = this.stats().tempo;
    const before = a.t;
    a.t += dt * Math.min(1.4, speed);
    const t = this.targetById(a.target);
    if (a.part === 'tackle') {
      if (a.t < 0.26 && t) { a.tx = t.x; a.tz = t.z; a.fx = b.x; a.fz = b.z; }
      const reach = (u: number) => {
        const len = Math.hypot(a.tx - a.fx, a.tz - a.fz) || 1;
        const go = Math.max(0, Math.min(len - b.r - 0.15, 2.4));
        const k = clamp((u - 0.26) / 0.15);
        return [a.fx + ((a.tx - a.fx) / len) * go * k * (2 - k), a.fz + ((a.tz - a.fz) / len) * go * k * (2 - k)];
      };
      if (a.t >= 0.26 && before < 0.42) { [b.x, b.z] = reach(a.t); }
      if (a.t >= 0.4 && !a.done) {
        a.done = 1;
        if (t && Math.hypot(t.x - b.x, t.z - b.z) < b.r + t.r + 0.55) {
          if ('burst' in t) this.hitMeteor(t);
          else {
            const { dmg, crit } = this.strikeDamage('tackle', b);
            this.hurtEnemy(t, dmg, crit, 'tackle', b.x, b.z, 5 + this.lvl('tackle') * 1.5);
            if (this.lvl('tackle') >= 3) {
              this.emit({ e: 'burst', x: t.x, z: t.z, foe: false, r: 1.8 });
              for (const o of this.enemies) if (o !== t && o.alive && Math.hypot(o.x - t.x, o.z - t.z) < 1.8) this.hurtEnemy(o, Math.round(dmg * 0.5), false, 'tackle', t.x, t.z, 3);
            }
          }
          b.kx = -Math.sin(b.yaw) * 3.2; b.kz = -Math.cos(b.yaw) * 3.2;
        } else this.emit({ e: 'miss', x: b.x, z: b.z });
      }
    } else if (a.part === 'fluegel') {
      const dives = this.lvl('fluegel') >= 3 ? 2 : 1;
      if (a.t < 0.28 && t) { a.tx = t.x; a.tz = t.z; a.fx = b.x; a.fz = b.z; }
      const len = Math.hypot(a.tx - a.fx, a.tz - a.fz) || 1;
      const ux = (a.tx - a.fx) / len, uz = (a.tz - a.fz) / len, go = len + 1.5;
      if (before < 0.28 && a.t >= 0.28) this.emit({ e: 'dive', who: b.id });
      if (a.t >= 0.28 && before < 0.62) {
        const k = clamp((a.t - 0.28) / 0.32), s = k * k * (3 - 2 * k);
        b.x = a.fx + ux * go * s; b.z = a.fz + uz * go * s;
        for (const e of this.enemies) {
          if (!e.alive || a.hit.includes(e.id) || Math.hypot(e.x - b.x, e.z - b.z) > b.r + e.r + 0.5) continue;
          a.hit.push(e.id);
          const { dmg, crit } = this.strikeDamage('fluegel', b);
          this.hurtEnemy(e, dmg, crit, 'fluegel', a.fx, a.fz, 4);
        }
      }
      if (dives === 2 && a.t >= 0.7 && !a.done) {
        a.done = 1; a.t = 0.2; a.hit = []; a.fx = b.x; a.fz = b.z;
        if (t) { a.tx = t.x; a.tz = t.z; }
      }
    } else if (a.part === 'panzer') {
      if (a.t >= 0.46 && !a.done) {
        a.done = 1;
        const r = 2.3 + this.lvl('panzer') * 0.4;
        this.emit({ e: 'slam', x: b.x, z: b.z, r });
        for (const e of this.enemies) {
          if (!e.alive || Math.hypot(e.x - b.x, e.z - b.z) > r + e.r) continue;
          const { dmg, crit } = this.strikeDamage('panzer', b);
          this.hurtEnemy(e, dmg, crit, 'panzer', b.x, b.z, 7);
        }
      }
    }
    if (a.t >= a.dur) b.body = null;
  }

  private overlayStep(b: Fighter, a: Action, dt: number) {
    a.t += dt * Math.min(1.5, this.stats().tempo);
    const t = this.targetById(a.target);
    if (t) { a.tx = t.x; a.tz = t.z; }
    const lv = this.lvl(a.part);
    if (a.part === 'schere') {
      const strikes = lv >= 3 ? 2 : 1;
      if (a.done < strikes && a.t >= 0.2 + a.done * 0.16) {
        a.done++;
        if (t && Math.hypot(t.x - b.x, t.z - b.z) < b.r + t.r + PARTS.schere.range + 0.4) {
          if ('burst' in t) this.hitMeteor(t);
          else { const { dmg, crit } = this.strikeDamage('schere', b); this.hurtEnemy(t, dmg, crit, 'schere', b.x, b.z, 2); }
        }
      }
    } else if (a.part === 'sporen') {
      if (!a.done && a.t >= 0.12 && t) {
        a.done = 1;
        const d = Math.hypot(t.x - b.x, t.z - b.z) || 1, sp = 10.5;
        const { dmg, crit } = this.strikeDamage('sporen', b);
        const s: Shot = { id: this.nextId++, x: b.x, z: b.z, vx: ((t.x - b.x) / d) * sp, vz: ((t.z - b.z) / d) * sp, life: 1.2, foe: false, dmg, target: t.id, source: 'sporen', crit, split: lv, skip: 0 };
        this.shots.push(s);
        this.emit({ e: 'shot', shot: s.id, foe: false });
      }
    } else if (a.part === 'fuehler') {
      if (!a.done && a.t >= 0.2 && t && !('burst' in t)) {
        a.done = 1;
        const jumps = lv === 1 ? 3 : lv === 2 ? 4 : 6;
        const seen = new Set<number>();
        const pts: [number, number][] = [[b.x, b.z]];
        let cur: Enemy | undefined = t;
        while (cur && seen.size < jumps) {
          seen.add(cur.id); pts.push([cur.x, cur.z]);
          const from: Enemy = cur;
          const { dmg, crit } = this.strikeDamage('fuehler', b);
          this.hurtEnemy(from, dmg, crit, 'fuehler', pts[pts.length - 2][0], pts[pts.length - 2][1], 1.2);
          const heal = Math.round(b.max * 0.015);
          b.hp = Math.min(b.max, b.hp + heal);
          cur = this.enemies.filter((e) => e.alive && !seen.has(e.id) && Math.hypot(e.x - from.x, e.z - from.z) < 4.2)
            .sort((p, q) => Math.hypot(p.x - from.x, p.z - from.z) - Math.hypot(q.x - from.x, q.z - from.z))[0];
        }
        this.emit({ e: 'zap', pts, who: b.id });
      }
    }
  }

  // ---------------------------------------------------------------- enemies
  private enemyStep(e: Enemy, dt: number) {
    const drag = Math.exp(-7 * dt);
    e.x += e.kx * dt; e.z += e.kz * dt; e.kx *= drag; e.kz *= drag;
    e.speedNow = 0;
    if (e.dummy) return;
    e.cd -= dt; e.healCd -= dt; e.t += dt; e.jumpCd -= dt;
    if (e.hp < e.max && this.modOn(e, 'leucht')) e.hp = Math.min(e.max, e.hp + e.max * MOD.glow * dt); // leuchtkörper
    let prey: Fighter | null = null, pd = 1e9;
    for (const b of this.blobs) { if (!b.alive) continue; const d = Math.hypot(b.x - e.x, b.z - e.z); if (d < pd) { pd = d; prey = b; } }
    if (!prey) return;
    const mods = e.def.mods;
    if (mods) {
      // wut: below 30 % life faster and harder (red); ends when healed back above
      if (mods.includes('wut')) {
        const raging = e.hp > 0 && e.hp / e.max < MOD.rageBelow;
        if (raging && !e.rage) this.emit({ e: 'mod', mod: 'wut', id: e.id, x: e.x, z: e.z });
        e.rage = raging;
      }
      // ruft hilfe: once, when hurt
      if (mods.includes('ruft') && !e.called && e.aggro && e.hp / e.max < MOD.callBelow) {
        e.called = true;
        this.emit({ e: 'mod', mod: 'ruft', id: e.id, x: e.x, z: e.z });
        this.spawnHelpers(e, 1, 'ruft');
      }
    }
    const elite = e.variant === 'elite';
    const reach = e.def.range + (this.modOn(e, 'augen') ? MOD.sightReach : 0) + (this.modOn(e, 'zwickhand') ? MOD.zwickReach : 0) + (elite ? VAR.eliteReach : 0);
    const spd = this.speedOf(e);
    const sight = this.modOn(e, 'augen') ? MOD.sight : 5.4;
    // hypnoaugen: it sees you from very far and sets off alone (its group wakes when you come close, as always); the elite sees further still
    const alone = Math.max(this.modOn(e, 'hypnoaugen') ? MOD.hypSight : 0, elite ? sight : 0) + (elite ? VAR.eliteSight : 0);
    if (!e.aggro && pd < sight) { for (const o of this.enemies) if (o.group === e.group) o.aggro = true; }
    else if (!e.aggro && pd < alone) e.aggro = true;
    const hyp = e.variant === 'hypnose', hypRange = hyp ? VAR.hypRange : MOD.hypRange;
    const gap = pd - prey.r - e.r;
    let gx = e.hx, gz = e.hz, want = 0;
    if (e.def.healer && e.healCd <= 0) {
      const hurt = this.enemies.filter((o) => o.alive && !o.dummy && o !== e && o.hp < o.max && Math.hypot(o.x - e.x, o.z - e.z) < 5).sort((a, c) => a.hp / a.max - c.hp / c.max)[0];
      if (hurt) {
        const amount = Math.min(hurt.max - hurt.hp, 9 + e.level * 2);
        hurt.hp += amount; e.healCd = 3.2;
        this.emit({ e: 'mend', from: e.id, to: hurt.id, amount });
      }
    }
    if (e.aggro && this.stares(e)) e.hypCd -= dt;
    if (!e.aggro) {
      const a = e.t * 0.4 + e.id;
      gx = e.hx + Math.cos(a) * 1.1; gz = e.hz + Math.sin(a * 1.3) * 1.1; want = spd * 0.3;
      e.state = 'idle';
    } else if (e.stare > 0) {
      // hypnoblick: it stands and stares (the warning); then the blob is dazed, unless it is still guarded from the last time
      e.stare -= dt;
      if (e.stare <= 0) {
        e.stare = 0;
        // the hypnotic variant dazes every blob close by (the split ones too), longer; each one is guarded afterwards as always
        const daze = hyp ? VAR.hypDaze : MOD.hypDaze;
        const caught = (b: Fighter) => b.alive && b.dazeLock <= 0 && Math.hypot(b.x - e.x, b.z - e.z) - b.r - e.r < hypRange + 1.5;
        const hit = hyp ? this.blobs.filter(caught) : caught(prey) ? [prey] : [];
        for (const b of hit) { b.daze = daze; b.dazeLock = daze + MOD.hypGuard; this.emit({ e: 'hypno', id: e.id, who: b.id, dazed: true }); }
        if (hit.length) { e.sure = true; e.cd = Math.min(e.cd, 0.15); }
        else this.emit({ e: 'hypno', id: e.id, who: prey.id, dazed: false });
      }
    } else if (e.state === 'windup') {
      if (e.t >= (e.def.ranged ? 0.55 : 0.5)) {
        e.state = 'recover'; e.t = 0; e.cd = e.def.cd;
        const sure = e.sure;
        e.sure = false;
        this.emit({ e: 'strike', id: e.id });
        let dmg = e.def.dmg * DMG_BY_LEVEL[e.level];
        if (mods) {
          if (mods.includes('scheren')) dmg *= MOD.scheren;
          if (mods.includes('riese')) dmg *= MOD.giantDmg;
          if (mods.includes('glas')) dmg *= MOD.glassDmg;
          if (mods.includes('hoerner') && !e.def.ranged) dmg *= MOD.hoerner;
          if (e.rage) dmg *= MOD.rageDmg;
        }
        if (e.variant === 'blutung') dmg *= VAR.bloodDmg;
        const venom = this.modOn(e, 'gift'), sticky = this.modOn(e, 'saugnapf'), bleed = this.bleeds(e);
        if (e.def.ranged) {
          const d = pd || 1, sp = e.def.healer ? 5.5 : 7;
          // the shot must be able to reach the far end of the range (workshop allows up to 8); factory ranges keep 1.6 s
          const life = Math.max(1.6, (reach + e.r + prey.r + 1) / sp);
          const s: Shot = { id: this.nextId++, x: e.x, z: e.z, vx: ((prey.x - e.x) / d) * sp, vz: ((prey.z - e.z) / d) * sp, life, foe: true, dmg, target: prey.id, source: 'tackle', crit: false, split: 0, skip: 0 };
          if (venom) s.venom = true;
          if (sticky) s.sticky = true;
          if (bleed) s.bleed = true;
          this.shots.push(s);
          this.emit({ e: 'shot', shot: s.id, foe: true });
        } else if (gap < reach + (sure ? MOD.hypReach + MOD.hypSure : this.modOn(e, 'zwickhand') ? MOD.zwickSure : 0.55)) {
          e.kx += ((prey.x - e.x) / pd) * 2.5; e.kz += ((prey.z - e.z) / pd) * 2.5;
          this.hurtBlob(prey, dmg, e.x, e.z);
          if (this.modOn(e, 'hoerner') && prey.alive) {
            prey.kx += ((prey.x - e.x) / pd) * MOD.hoernerKnock; prey.kz += ((prey.z - e.z) / pd) * MOD.hoernerKnock;
            this.emit({ e: 'mod', mod: 'hoerner', id: e.id, x: e.x, z: e.z });
          }
          this.afflict(prey, dmg, venom, sticky, bleed);
        }
      }
    } else {
      if (e.state === 'recover' && e.t > 0.45) e.state = 'chase';
      if (e.state === 'idle') e.state = 'chase';
      // hypnoblick: when the blob is in sight and not guarded, it starts to stare instead of walking on
      if (e.state === 'chase' && e.hypCd <= 0 && this.stares(e) && gap < hypRange && prey.dazeLock <= 0 && !e.sure) {
        e.stare = MOD.hypWarn; e.hypCd = hyp ? VAR.hypCd : MOD.hypCd;
        this.emit({ e: 'stare', id: e.id, who: prey.id });
      } else if (gap < reach + (e.sure ? MOD.hypReach : 0) && e.cd <= 0 && e.state === 'chase') { e.state = 'windup'; e.t = 0; }
      else if (e.state === 'chase') {
        gx = prey.x; gz = prey.z;
        const keep = e.def.ranged ? reach * 0.8 : reach * 0.5;
        if (gap > keep) want = spd;
        // backing off only makes sense when the range is long enough; a shooter with a short range (workshop) stands its ground
        else if (e.def.ranged && gap < Math.min(2.2, reach * 0.5)) { gx = e.x * 2 - prey.x; gz = e.z * 2 - prey.z; want = spd * 0.7; }
        // sprungbeine: a leap towards the prey from a distance
        if (mods && e.jumpCd <= 0 && mods.includes('sprung') && gap > Math.max(2.4, reach + 0.5) && gap < 7.5) {
          e.jumpCd = MOD.jumpCd;
          e.kx += ((prey.x - e.x) / (pd || 1)) * MOD.jumpPush; e.kz += ((prey.z - e.z) / (pd || 1)) * MOD.jumpPush;
          this.emit({ e: 'mod', mod: 'sprung', id: e.id, x: e.x, z: e.z });
        }
      }
    }
    if (want > 0 && Math.hypot(gx - e.x, gz - e.z) > 0.1) {
      const [mx, mz] = this.steer(e.x, e.z, e.r, gx, gz, e.side, !!e.def.flies);
      e.x += mx * want * dt; e.z += mz * want * dt; e.speedNow = want;
    }
    const face = e.aggro ? Math.atan2(prey.x - e.x, prey.z - e.z) : want > 0 ? Math.atan2(gx - e.x, gz - e.z) : e.yaw;
    let d = (face - e.yaw) % TAU;
    if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
    e.yaw += d * (1 - Math.exp(-8 * dt));
    for (const o of this.enemies) {
      if (o === e || !o.alive) continue;
      const ox = e.x - o.x, oz = e.z - o.z, od = Math.hypot(ox, oz), min = e.r + o.r;
      if (od < min && od > 1e-4) { e.x += (ox / od) * (min - od) * 0.5; e.z += (oz / od) * (min - od) * 0.5; }
    }
    for (const b of this.blobs) {
      if (!b.alive || b.body?.part === 'fluegel') continue;
      const ox = e.x - b.x, oz = e.z - b.z, od = Math.hypot(ox, oz), min = e.r + b.r * 0.85;
      if (od < min && od > 1e-4) { e.x += (ox / od) * (min - od) * 0.8; e.z += (oz / od) * (min - od) * 0.8; }
    }
    this.contain(e, !!e.def.flies);
  }

  private shotStep(s: Shot, dt: number) {
    const t = s.foe ? this.blobs.find((b) => b.id === s.target && b.alive) : this.enemies.find((e) => e.id === s.target && e.alive);
    if (t) {
      const dx = t.x - s.x, dz = t.z - s.z, d = Math.hypot(dx, dz) || 1, sp = Math.hypot(s.vx, s.vz);
      const turn = 1 - Math.exp(-(s.foe ? 1.2 : 9) * dt);
      s.vx += ((dx / d) * sp - s.vx) * turn; s.vz += ((dz / d) * sp - s.vz) * turn;
    }
    s.x += s.vx * dt; s.z += s.vz * dt; s.life -= dt;
    if (s.foe) {
      for (const b of this.blobs) {
        if (!b.alive || Math.hypot(b.x - s.x, b.z - s.z) > b.r + 0.18) continue;
        s.life = 0;
        this.emit({ e: 'burst', x: s.x, z: s.z, foe: true, r: 0.6 });
        this.hurtBlob(b, s.dmg, s.x - s.vx, s.z - s.vz);
        this.afflict(b, s.dmg, !!s.venom, !!s.sticky, !!s.bleed);
        break;
      }
      return;
    }
    for (const e of this.enemies) {
      if (!e.alive || e.id === s.skip || Math.hypot(e.x - s.x, e.z - s.z) > e.r + 0.25) continue;
      s.life = 0;
      this.emit({ e: 'burst', x: e.x, z: e.z, foe: false, r: s.split >= 2 ? 1.5 : 0.7 });
      this.hurtEnemy(e, s.dmg, s.crit, s.source, s.x - s.vx, s.z - s.vz, 2.2);
      if (s.split >= 2) for (const o of this.enemies) if (o !== e && o.alive && Math.hypot(o.x - e.x, o.z - e.z) < 1.5 + o.r) this.hurtEnemy(o, Math.round(s.dmg * 0.4), false, s.source, e.x, e.z, 2);
      if (s.split >= 3) {
        const a = Math.atan2(s.vx, s.vz);
        for (const k of [-0.9, 0, 0.9]) {
          const c: Shot = { ...s, id: this.nextId++, x: e.x, z: e.z, vx: Math.sin(a + k) * 9, vz: Math.cos(a + k) * 9, life: 0.55, dmg: Math.round(s.dmg * 0.45), target: 0, split: 0, skip: e.id };
          this.shots.push(c);
          this.emit({ e: 'shot', shot: c.id, foe: false });
        }
      }
      break;
    }
  }

  /** no stage can hang: when nothing has been fought for a while, the running wave comes by itself, and what is still far away (stuck
   * behind something, out of reach) is put on free ground near the blob. A guardian keeps waiting while others of its wave are left. */
  private safety(dt: number) {
    if (this.over) return;
    this.quiet += dt;
    if (this.quiet < SAFETY.wake) return;
    const mine = this.enemies.filter((e) => e.alive && !e.dummy && e.wave === this.wave);
    if (!mine.length) return;
    const plain = mine.some((e) => !e.unique);
    const moving = mine.filter((e) => !e.unique || !plain);
    for (const e of moving) e.aggro = true;
    if (this.quiet < SAFETY.warp) return;
    this.quiet = SAFETY.wake;
    const b = this.main;
    for (const e of moving) {
      if (Math.hypot(e.x - b.x, e.z - b.z) < SAFETY.near) continue;
      const ox = e.x, oz = e.z, a = this.rnd() * TAU;
      const spot = { x: b.x + Math.sin(a) * SAFETY.spot, z: b.z + Math.cos(a) * SAFETY.spot, r: e.r };
      this.contain(spot, false);
      e.x = e.hx = spot.x; e.z = e.hz = spot.z; e.kx = e.kz = 0;
      this.emit({ e: 'warp', id: e.id, x: ox, z: oz });
    }
  }

  /** positions of the orbiting star shards, for the picture and the damage */
  starAt(i: number): [number, number] {
    const b = this.main, a = this.time * 2.6 + (i * TAU) / 3;
    return [b.x + Math.cos(a) * 1.75, b.z + Math.sin(a) * 1.75];
  }

  step(dt: number) {
    if (this.over) return;
    if (this.encore) {
      this.encore.t += dt;
      for (const b of this.blobs) this.fighterStep(b, dt);
      for (const e of this.enemies) if (e.dummy) this.enemyStep(e, dt);
      for (const s of this.shots) this.shotStep(s, dt);
      this.shots = this.shots.filter((s) => s.life > 0);
      if (this.encore.t >= 3.4) this.endEncore();
      return;
    }
    this.time += dt;
    this.healCd = Math.max(0, this.healCd - dt);
    if (this.splitLeft > 0) {
      this.splitLeft -= dt;
      if (this.splitLeft <= 0) this.merge();
    } else this.splitCd = Math.max(0, this.splitCd - dt);

    for (const b of this.blobs) this.fighterStep(b, dt);
    for (let i = 0; i < this.blobs.length; i++) for (let j = i + 1; j < this.blobs.length; j++) {
      const a = this.blobs[i], c = this.blobs[j];
      // bodies never overlap, and wings and claws get room too: a soft push keeps the three readable
      const ox = a.x - c.x, oz = a.z - c.z, od = Math.hypot(ox, oz), touch = a.r + c.r, room = touch * 2.4;
      if (od < room && od > 1e-4) { const push = Math.max(0, touch - od) * 0.5 + (room - Math.max(od, touch)) * 0.5 * Math.min(1, dt * 11); a.x += (ox / od) * push; a.z += (oz / od) * push; c.x -= (ox / od) * push; c.z -= (oz / od) * push; }
    }
    for (const e of this.enemies) if (e.alive) this.enemyStep(e, dt);
    for (const s of this.shots) this.shotStep(s, dt);
    this.shots = this.shots.filter((s) => s.life > 0);

    if (this.artefacts.has('sterne')) {
      for (const [k, v] of this.starCd) { if (v - dt <= 0) this.starCd.delete(k); else this.starCd.set(k, v - dt); }
      for (let i = 0; i < 3; i++) {
        const [sx, sz] = this.starAt(i);
        for (const e of this.enemies) {
          if (!e.alive || this.starCd.has(e.id) || Math.hypot(e.x - sx, e.z - sz) > e.r + 0.3) continue;
          this.starCd.set(e.id, 0.7);
          this.hurtEnemy(e, 6, false, 'sterne', this.main.x, this.main.z, 2);
        }
      }
    }
    for (const p of this.pendingArtefact) {
      p.t -= dt;
      if (p.t <= 0) { this.artefacts.add(p.a); this.emit({ e: 'artefact', artefact: p.a }); }
    }
    this.pendingArtefact = this.pendingArtefact.filter((p) => p.t > 0);
    this.enemies = this.enemies.filter((e) => e.alive);

    // newcomers: the swarm round the blob, a stage at its places
    for (const q of this.spawnQueue) {
      q.t -= dt;
      if (q.t > 0) continue;
      let spot: { x: number; z: number; r: number };
      if (q.x === undefined || q.z === undefined) {
        const b = this.main;
        const a = this.rnd() * TAU, d = 4 + this.rnd() * 1.6;
        spot = { x: b.x + Math.sin(a) * d, z: b.z + Math.cos(a) * d, r: 0.7 };
      } else spot = { x: q.x, z: q.z, r: 0.7 };
      this.contain(spot, false);
      const e = this.spawn(q.sp, spot.x, spot.z, q.level, q.group, { tune: q.tune, unique: q.unique, wave: q.wave });
      if (q.aggro) e.aggro = true;
      this.emit({ e: 'spawn', id: e.id });
    }
    this.spawnQueue = this.spawnQueue.filter((q) => q.t > 0);

    // the running wave is gone: next stage (or the encounter between, or the finale)
    if (!this.swarmed && !this.over && !this.enemies.some((e) => e.alive && !e.dummy && e.wave === this.wave) && !this.spawnQueue.some((q) => q.wave === this.wave)) this.advance();
    this.safety(dt);

    if (this.swarmed && !this.spawnQueue.length && !this.enemies.some((e) => e.alive)) {
      if (this.splitLeft > 0) this.merge();
      this.over = 'win';
      this.emit({ e: 'win' });
    }
  }
}
