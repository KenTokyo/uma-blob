/** The fight without any picture: the blob hunts by itself, the player only nudges. Emits events the view acts on. */
import { sanitizeRun, startProgress, type RunProgress, type RunState } from './run.ts';
import { captureRun, progressOf, restoreCharacter } from './runSim.ts';
import { clamp, rng, TAU } from '../core/math.ts';
import {
  MUTATION_WERTE, PARTS, SPECIES, MAX_LEVEL,
  isHeroSource, tableSource, type ArtefactId, type Command, type HeroSource, type HitSource, type PartId, type PerkId, type Source, type Species, type SpeciesDef,
} from './data.ts';
import { dryPoint, GRID, HALF_X, HALF_Z, isWerk, LANDING, METEORS, OBSTACLES, RADIANT_STONES, SECRETS, SNARE_PLANTS, SPAWNS, type SecretSpot } from './layout.ts';
import { bodenHier, spieleKarte } from './kartenspiel.ts';
import { BODEN_INFO, FANGPFLANZE, STRAHLSTEIN, type Belohnung, type Karte } from './karte.ts';
import { SECRET_REACH } from './geheimnis.ts';
import { RunMessung, type Sonderquelle, type Treffer } from './runverstehen.ts';
import { modDef, type ModId, type VariantId } from './aliens.ts';
import { NEUE_ARTEFAKTE } from './erweiterungDaten.ts';
import { poisFuer, POND_POI_ID, type PoiDef } from './pois.ts';
import { cleanMods, currentSet, DEFAULT_MAP, freeSpot, mapOf, mergeMods, pickEncounter, rollMutations, rollSetMutant, sanitize, stageSize, type EncounterSet, type LeaderDef, type MapDef } from './encounters.ts';
import { allSets, mutantName, setById, SET_MUTANT, type AlienSetDef } from './alienSets.ts';
import { MONSTER_MUTATIONEN, pruefeTheorie } from './monsterMutations.ts';
import { modFrei } from './freischalt.ts';
import { currentPlanets, inRadiation, nightAt, planMeteors, profileOf, sanitizePlanets, shapeCount, shapeMap, waveList, windAt, WORLD, type PlanetProfile, type PlanetSet } from './planetprofile.ts';
import { currentBlob, dmgFactor, regenPerSecond, sanitizeBlob, startParts, takenAfter, type BlobProfile } from './blobprofile.ts';
import { ABLAUF, COMBAT, currentHero, heroOf, keineBoni, PERK_HERO, type AttrBoni, type AttrId, type HeroDef, type HeroId, type SpecialKind } from './helden.ts';
import { ablaufPlan, ablaufSchritte, attrAngebot, schrittGroesse, zufallsWert, type KampfArt, type Schritt, type WahlArt } from './ablauf.ts';
import { HeroFight, type Aim } from './heldenkampf.ts';
import { FAEHIGKEITEN, BOSS_TIMES, bossFor, bosseFuerPlanet, currentBosse, sanitizeBoss, type BossSet, type FaehigkeitId } from './boss.ts';
import { expeditionsPlan, stufenPlan, type AbschnittArt, type StufenPlan } from './stufen.ts';
import { GEGNER_KI, GEGNER_TYPEN, isGegnerTyp, rolleAus, type GegnerTypId, type Rolle } from './gegnertypen.ts';
import { dnaFuerGegner, type DnaPosten } from './dna.ts';
import type { EvoBoni } from './evolution.ts';
import { SkillLauf, type SkillHost, type SkillProfil } from './skilltree/lauf.ts';
import { EXPEDITION_BONUS, type StartWahl } from './spielmodi.ts';
import { stationAbschliessenById, stationById, stationGesamtGegner, stationLauf, stationLaufById, stationVorschauById, stationWellenAnzahl, stationenVon, welleDaten, welleGegner, welleGegnerAnzahl, type StationAbschluss, type StationGegner, type StationLauf } from './stationen.ts';
import { HP_BY_LEVEL, currentErfahrung, kumulierteXp, xpFuerGegner, xpFuerLevel } from './erfahrung.ts';
import { OVERNIGHT_SET_BONI, OVERNIGHT_SETS, overnightSetFuerStation } from './overnightInhalte.ts';
import { ovAngriffTempoFaktor, ovBeiSieg, ovBewegungFaktor, ovNeuerLauf, ovSchadenFaktor, ovSchutzFaktor, type OvLauf } from './overnightBegegnungen.ts';

/** the safety against a stage that hangs: after `wake` s without any fight (no blow either way) the enemies of the running wave come by
 * themselves (a guardian only when it is the last of its wave); after `warp` s the ones still far away are put on free ground near the
 * blob, then again every `warp - wake` s */
export const SAFETY = { wake: 25, warp: 40, near: 6, spot: 4 } as const;
/** Gespräch 7: how much farther than before newcomers break out round the blob on the 30 % wider field (4–5.6 m × this) */
export const RING = 1.15;
/** group numbers: stage groups count up from 0 (the factory's eight are 0–7 as before), guardians from `GUARD_GROUP`, the swarm is 99,
 * echo dummies -1, places -2 */
const GUARD_GROUP = 1000;
const SWARM_GROUP = 99;
/** each encounter between stages is one group (all of it wakes together), counted from here */
const ENC_GROUP = 2000;
/** what the GM places in a test run (src/game/gmlive.ts): each tap or call its own group, counted from here */
const GM_GROUP = 3000;
/** the boss and its brood (src/game/boss.ts) */
const BOSS_GROUP = 4000;
const BROOD_GROUP = 4001;
/** Phase 3: each fight step of the run's script (src/game/ablauf.ts) its own group, counted from here */
const ABL_GROUP = 5000;
/** the boss's moves: wind-up (s) of its simple blow, stamp, salvo, charge, whirl, shield; the time between two shots of a salvo; how fast a
 * charge runs (m/s) and its shots fly; how far the whirl reaches beyond its body; the time between two whirl hits; the blow's pause and reach.
 * `knock`: how much of a push it takes (it is heavy) */
export const BOSS_MOVES = {
  hieb: 0.55, stampf: 0.9, salve: 0.6, ansturm: 0.75, wirbel: 0.45, schild: 0.4,
  salveGap: 0.13, salveSpread: 0.9, shotSpeed: 7.5, rush: 13, whirlReach: 1.7, whirlTick: 0.4, blowCd: 1.7, reach: 0.9,
  knock: 0.25, recover: 0.5, come: 6, comeFast: 1.2,
} as const;
/** an encounter between stages: its enemies break out of the ground round the blob one after the other (first after `first` s, then every
 * `gap` s, the leader `lead` s after the last); each change a mutant wears gives `xp` more experience */
export const ENCOUNTER = { first: 0.9, gap: 0.3, lead: 0.5, xp: 0.25 } as const;
/** an angle brought into −π … π */
const wrapAngle = (a: number) => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };

/** what makes one enemy special on top of its species: changes in slots (replace the species' own in that slot), a fixed variant
 * (missing = the species' choice as usual), factors at spawn time. Its `def` is a copy built from the live species table plus this
 * (`Sim.tuned`), rebuilt when the workshop changes the species (`refitEnemies`). Guardians have one; the mutated enemies of an encounter too. */
export interface Tune { mods: readonly ModId[]; variant?: VariantId | null; hpMul: number; dmgMul: number; sizeMul: number; xpMul: number;
  /** Gespräch 5 (set mutant): `mods` is the WHOLE look – the species' own changes do not stay underneath */
  whole?: boolean;
  /** Runde 3, Schritt 3: the enemy type it is (src/game/gegnertypen.ts) – its role in the fight; missing = the role from species and switches */
  typ?: GegnerTypId;
  /** Runde 3, Schritt 4: its blows come this much sooner after each other (time between two attacks × `cdMul`; the wave's `tempo`) */
  cdMul?: number }
/** Runde 3, Schritt 3: what an enemy's brain keeps between steps (src/game/gegnertypen.ts `GEGNER_KI` has the numbers). Built on its first step */
export interface GegnerKi {
  rolle: Rolle;
  /** the walking velocity it really has (follows the wish softly: no twitching) */
  vx: number; vz: number;
  /** ring round the hero (melee): its place (angle, `atan2(dx, dz)` round the prey), where the place is heading, inner ring 0 / waiting ring 1,
   * and whether it takes part now */
  slot: number; slotZiel: number; ring: number; imRing: boolean;
  /** Runde 3, Schritt 4: s that a melee blob has been going for it (close, `ring.stellt`) without hitting it, and its life when that began */
  gejagt?: number; gejagtHp?: number;
  /** where it wants to be (x, z) and whether it wants to walk there now (the checks read these: stuck = wanting and not getting anywhere);
   * where it wants to end up (a ring member: the blob – the way search after getting stuck aims there) */
  gx: number; gz: number; will: boolean; zx: number; zz: number;
  /** arrived (stands until the goal is `GEGNER_KI.los` away again) */
  ruht: boolean;
  /** ranged: -1 backing off, 0 holding, 1 closing in; seconds backed off in a row; no backing off for `rast` s */
  band: -1 | 0 | 1; weg: number; rast: number;
  /** tank: in the fight (true) or holding the line before its back row */
  front: boolean;
  /** healer: the ally it looks after (0 = none) */
  schuetz: number;
  /** stuck: seconds without progress, seconds left of the detour, where it stood; when it was stuck last (s of `Sim.time`); the way round
   * it found then (waypoints, followed for at most `stecken.pfadZeit` s) */
  steckT: number; umweg: number; lx: number; lz: number; soll: number; steckZ: number; pfad: [number, number][] | null; pfadT: number;
  /** the side it goes round each obstacle in its way (index in OBSTACLES → ±1), kept while that obstacle is in the way: no back and forth */
  um: Map<number, number>;
  /** springer: the leap under way (ansage = the wind-up with the mark, flug = in the air); from (f), mark (t), landing (l) */
  sprung: { phase: 'ansage' | 'flug'; t: number; fx: number; fz: number; tx: number; tz: number; lx: number; lz: number } | null;
  /** summoner: seconds to the next call, seconds left of the call under way (0 = none) */
  ruf: number; rufT: number;
  /** Trampelfüße: seconds left until the stomp lands (0 = none); Würgeschleim / Stachelkamm: the throw told, seconds until it leaves */
  stampf: number; wurf: { mod: 'wuerg' | 'kamm'; t: number } | null;
}
export const tuneOf = (g: LeaderDef | PoiDef): Tune => ({ mods: g.mods, variant: g.variant, hpMul: g.hpMul, dmgMul: g.dmgMul, sizeMul: g.sizeMul, xpMul: g.xpMul });

export interface SimOptions {
  /** Fortsetzung eines Planetenversuchs. Der Stand bestimmt Station und Charakter. */
  run?: RunState;
  /** Leere Testarenen können Ortswächter ausschließen. Im Spiel sind sie standardmäßig aktiv. */
  ohnePois?: boolean;
  /** Nur isolierter GM-Testkampf: Faktoren nach der Stationsauswahl, eigene Würfel, keine Fortschrittsbuchung. */
  testkampf?: PlanetProfile['schwierigkeit'];
  /** the stages, guardians and encounters (cleaned again here); missing = what counts now (`currentSet()`, the factory without storage) */
  set?: EncounterSet;
  /** the planet id of the lobby; unknown ids play area 1 */
  map?: string;
  /** the planet that plays (its profile, src/game/planetprofile.ts); missing = `map`, then Moosmond. Unknown ids play Moosmond's profile */
  planet?: string;
  /** the planet profiles and artefacts (cleaned again here); missing = what counts now (`currentPlanets()`, the factory without storage) */
  planets?: PlanetSet;
  /** the player's blob (GM character editor, src/game/blobprofile.ts; cleaned again here); missing = what counts now (the factory without storage) */
  blob?: BlobProfile;
  /** the boss (GM boss editor, src/game/boss.ts; cleaned again here); missing = what counts now; false = no boss in this run */
  boss?: BossSet | false;
  /** Gespräch 8: the map this run plays (src/game/karte.ts; game.ts passes `aktiveKarte(planet)` at the start of a run): given = the level
   * (src/game/layout.ts) is set from it first (null = the factory level), its spawn places make the stage groups, its ground acts
   * (`GROUND_EFFECT`). Missing = the level stays as it is set now (the factory one unless a run set a map) – checks and side sims */
  karte?: Karte | null;
  /** Gespräch 10: the hero who fights (src/game/helden.ts); missing = the one chosen in the lobby (`currentHero()`; without storage – checks,
   * side sims in node – always 'uma') */
  hero?: HeroId;
  /** Gespräch 10, Phase 3: the player's whole run (src/game/ablauf.ts, numbers in helden.ts `ABLAUF`): no stage groups, no swarm, no boss –
   * waves round the blob, the mutation choice after stage 1, the elite, the upgrade, a test wave; level-ups offer values (`ATTR_UP`) */
  ablauf?: boolean;
  /** Explizite Spielerwahl hat Vorrang vor dem alten Moosmond-Skript. */
  startWahl?: StartWahl | null;
  /** Runde 3, Phase 2/3: the bought evolution (src/game/evolution.ts `evoBoni`); game.ts gives it to player runs only (never a GM test run).
   * Missing = none, everything as before */
  evo?: EvoBoni | null;
  /** Gespräch 6: aktive Situations-Skills (src/game/skilltree/lauf.ts); nur Spieler-Läufe, nie GM-Testläufe */
  skills?: SkillProfil | null;
  /** Gespräch 6 (Overnight 3/3): permanente Sternenshop-Ränge (nur Spieler-Läufe, nie GM-Testläufe) */
  shop?: import('./sternshopWerte.ts').ShopRanks | null;
  /** Auftrag 005: a station run (src/game/stationen.ts) – own closed run of three waves (station 7 then the planet boss). The station is
   * named by planet + number (or id), or given ready-made; missing = the planet as always (old level / old run script) */
  station?: string | { planet: string; nr: number } | StationLauf;
  /** Auftrag 006: im NPC-Dialog außerhalb eines Laufs gekaufte Artefakte, die für diesen Lauf starten */
  startArtefakte?: readonly ArtefactId[] | null;
  /** Gespräch 14: Charaktererfahrung aus vorigen Stationen eines zusammenhängenden Planeten-Runs (Level + Rest-XP) */
  startErfahrung?: { level: number; xp: number } | null;
}

/** Gespräch 8: what the map's ground does in a run (src/game/karte.ts `BODEN_INFO` gives tempo / rutsch / dps per cell). Fliers feel none
 * of it. Enemies take `enemyShare` of the poison; the blob's poison damage comes as 'hurt' with `by: GROUND_BY` (the fight analysis names it). */
export const GROUND_EFFECT = { enemyShare: 0.5 } as const;
export const GROUND_BY = -8;
/** Auftrag 004: how a blob was hurt – `nah` melee blow / boss blow, `fern` enemy shot, `flaeche` area (leap, stomp, boss wave), `effekt` anything
 * else (thorns, shock, explosion, ground, poison, bleeding, radiation) */
export type HurtArt = 'nah' | 'fern' | 'flaeche' | 'effekt';
/** a secret of the map in this run (step 3 lets the blob find it: `found`) */
export interface SimSecret { id: string; x: number; z: number; def: SecretSpot; found: boolean }

/** Gespräch 8: the stages on a map's level. The factory level: the map as it is. A map with spawn places: they are the stage groups (`stufe`
 * N → stage N, the last one when there are fewer, and level N; the kinds taken in turn, `anzahl` members); without spawn places the groups
 * of the encounter set stay. Every group and guardian is pulled onto free ground of the map (`freeSpot`: inside, off obstacles and water). */
function onMap(map: MapDef): MapDef {
  if (isWerk()) return map;
  const out = JSON.parse(JSON.stringify(map)) as MapDef;
  const n = out.stages.length;
  if (SPAWNS.length && n) {
    for (const st of out.stages) st.groups = [];
    for (const s of SPAWNS) {
      const at = freeSpot(s.x, s.z);
      const list = Array.from({ length: s.anzahl }, (_, j) => s.arten[j % s.arten.length]);
      out.stages[Math.min(s.stufe, n) - 1].groups.push({ x: at.x, z: at.z, list, level: s.stufe });
    }
  } else for (const st of out.stages) for (const g of st.groups) Object.assign(g, freeSpot(g.x, g.z));
  for (const st of out.stages) for (const gd of st.guardians) Object.assign(gd, freeSpot(gd.x, gd.z));
  return out;
}

/** a queued newcomer: round the blob (the swarm) or at a fixed place (a stage) */
interface Queued { sp: Species; t: number; level: number; wave: number; group: number; x?: number; z?: number; aggro?: boolean; tune?: Tune; unique?: Enemy['unique']; /** set by the GM live bar: comes at its own time, whatever the spawn rate */ gm?: boolean; /** thrown out by the boss */ brood?: boolean;
  /** Runde 3: how far round the blob it breaks out (m, from–to; missing = 4–5.6 × `RING`) */ ring?: readonly [number, number] }

/** enemy blow by level, times the species' damage (enemy life by level comes from src/game/erfahrung.ts) */
const DMG_BY_LEVEL = [0.55, 0.55, 0.75, 0.9, 1.05, 1.2, 1.35, 1.5, 1.65, 1.8, 1.95];

/** the numbers behind the workshop changes (the sentences in `MODS`, src/game/aliens.ts, say the same in words).
 * Nothing here is used by an alien without a change in its slots, so the factory fight stays as it was. */
const MOD = {
  hoerner: 1.3, hoernerKnock: 3.5, sight: 9, sightReach: 0.6, helmFront: 0.6, helmSide: 0.9,
  glow: 0.03, glass: 0.7, glassDmg: 1.5, skin: 3, giant: 1.3, giantDmg: 1.25, giantSpeed: 0.9,
  scheren: 1.4, poisonTime: 4, poisonMin: 1.5, poisonShare: 0.5, slowTime: 2.5, slowWalk: 0.5, slowCd: 0.7,
  platten: 1.5, plattenSpeed: 0.8, thorns: 0.3, wings: 1.15, dodge: 0.25,
  flink: 1.35, rageBelow: 0.3, rageSpeed: 1.35, rageDmg: 1.5,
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
  // ---- Gespräch 5 (Lowkeys Namensliste). "Its blow" = what its plain blow would do now (`blowOf`). Every pause starts after `modFirst` s
  /** the first use of a timed change after it wakes */
  modFirst: 1.5,
  /** Kreischmaul: every `kreischCd` s when the blob is within `kreischR` (gap); every blob that close is slow `kreischSlow` s */
  kreischCd: 7, kreischR: 3.4, kreischSlow: 1.6,
  /** Schwabbelleib: `wabbelPads` cushions halve a blow each (`wabbelShare` lands), one grows back every `wabbelBack` s; pushes land `wabbelKnock` */
  wabbelPads: 3, wabbelShare: 0.5, wabbelBack: 4, wabbelKnock: 0.3,
  /** Elektrohaut: a close blow on it shocks the hitter (share of its blow, at least `elektroMin`), slow `elektroSlow` s, once per `elektroCd` s */
  elektroShare: 0.6, elektroMin: 2, elektroCd: 1.2, elektroSlow: 0.8,
  /** Fressmaul: the share of the life it takes that it gets back */
  fress: 0.5,
  /** Würgeschleim: a sticky glob every `wuergCd` s from `wuergMin` to `wuergMax` away (gap), `wuergShare` of its blow, flies `wuergSpeed` */
  wuergCd: 6, wuergMin: 1.2, wuergMax: 6.5, wuergShare: 0.5, wuergSpeed: 6.5,
  /** Stachelkamm: `kammN` spikes in a fan (`kammSpread` rad apart) every `kammCd` s up to `kammMax` away, `kammShare` of its blow each */
  kammCd: 5, kammN: 3, kammSpread: 0.32, kammMax: 7, kammShare: 0.35, kammSpeed: 8.5,
  /** Schattenschleier: veiled `schleierTime` s, then `schleierCd` s until the next; while veiled a blow misses with `schleierDodge` */
  schleierCd: 6, schleierTime: 2.2, schleierDodge: 0.5,
  /** Trampelfüße: a stomp every `trampelCd` s when the blob is within `trampelNear` (gap); hits blobs within `trampelR` of its edge, pushes them */
  trampelCd: 4.5, trampelNear: 1.4, trampelR: 2.3, trampelShare: 0.6, trampelPush: 4,
  /** Zickzack-Beine: faster; one blow every `zickCd` s is dodged by a hop to the side; while chasing a random hop every `zickHopCd` s */
  zickSpeed: 1.1, zickCd: 3.5, zickHop: 9, zickHopCd: 1.3,
  /** Schreckhaft: once below `schreckBelow` life it runs away `schreckTime` s at `schreckSpeed`, healing `schreckHeal` of its life on the way */
  schreckBelow: 0.35, schreckTime: 2.5, schreckSpeed: 1.6, schreckHeal: 0.3,
  /** Unbeugsam: after the blow it survived it takes no damage for `unbeugGuard` s */
  unbeugGuard: 0.5,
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
/** GM test bar (Gespräch 6, step 2; src/game/gmtest.ts) reads the change numbers (life thresholds of Wut / Ruft Hilfe, the leap) – read only */
export const MOD_NUMBERS = MOD;
/** Phänotyp des Bosses (dieselben Veränderungen wie bei den Aliens, auf seinen eigenen Körper gerechnet) */
const bossLifeMul = (mods: readonly ModId[]) => (mods.includes('platten') ? MOD.platten : 1) * (mods.includes('glas') ? MOD.glass : 1) * (mods.includes('nippelbauch') ? MOD.belly : 1);
const bossDmgMul = (mods: readonly ModId[]) => (mods.includes('scheren') ? MOD.scheren : 1) * (mods.includes('riese') ? MOD.giantDmg : 1) * (mods.includes('glas') ? MOD.glassDmg : 1);
const bossSpeedMul = (mods: readonly ModId[]) => (mods.includes('flink') ? MOD.flink : 1) * (mods.includes('riese') ? MOD.giantSpeed : 1) * (mods.includes('platten') ? MOD.plattenSpeed : 1) * (mods.includes('minifuesse') ? MOD.miniFeet : 1) * (mods.includes('fluegelchen') ? MOD.wings : 1) * (mods.includes('zickzack') ? MOD.zickSpeed : 1);
const bossSizeMul = (mods: readonly ModId[]) => (mods.includes('riese') ? 1.15 : 1);
export const HYPNO = { warn: MOD.hypWarn, daze: MOD.hypDaze, guard: MOD.hypGuard, cd: MOD.hypCd } as const;
/** only blows from close by throw spikes back */
const CONTACT: ReadonlySet<Source> = new Set<Source>(['tackle', 'schere', 'fluegel', 'panzer', 'sterne']);
/** Gespräch 2: wie lange eine geliehene neue Mutation braucht (s, wie ihre Grundmutation) */
const NEU_DAUER: Record<string, number> = { schere: 0.46, sporen: 0.34, fuehler: 0.46, stachelruecken: 0.36, platzkapsel: 0.38, rammfaust: 0.5 };

export type BodyPart = 'tackle' | 'panzer' | 'sprungfuesse';
export interface Action { part: PartId; t: number; dur: number; target: number; tx: number; tz: number; fx: number; fz: number; done: number; hit: number[] }

export interface Fighter {
  id: number; main: boolean; x: number; z: number; vx: number; vz: number; yaw: number;
  hp: number; max: number; r: number; alive: boolean;
  body: Action | null; overlays: Action[]; cds: Partial<Record<PartId, number>>;
  /** knock and launch velocity that decays */
  kx: number; kz: number;
  side: number; stuck: number; lastX: number; lastZ: number; goalId: number;
  /** poison (giftstachel): seconds left, damage per second, the part of a point not yet paid; slow (saugnapf): seconds left */
  giftVon?: string; blutVon?: string;
  poison: number; poisonDps: number; poisonAcc: number; slow: number;
  /** Fangpflanze: only movement slows, attacks keep their usual rhythm. */
  snaredUntil?: number;
  /** hypnoblick: seconds left dazed (no new attacks, half pace); seconds until it can be dazed again (daze + guard) */
  daze: number; dazeLock: number;
  /** blutzwicker: seconds left bleeding, open wounds (1..bleedMax), life lost per second per wound, the part of a point not yet paid */
  bleed: number; bleedN: number; bleedDps: number; bleedAcc: number;
  /** Gespräch 10 (src/game/heldenkampf.ts): PIP's aimed shot (null = none); when the target last changed (s of `Sim.time`) and how often it
   * changed while the old one still lived; metres backed off in a row (PIP); seconds on this strafing side; seconds of sideways dodging left;
   * `meteorT`: when the target last changed to or from a meteor (a short pause before running to a rock again) */
  aim: Aim | null; switchT: number; switches: number; backed: number; strafeT: number; evade: number; meteorT?: number;
}

/** Optional guardians and their helpers stay outside the stage / station plan. */
export const POI_WAVE = -2;
const activeWaveFoe = (e: Enemy) => e.alive && !e.dummy && e.wave !== POI_WAVE;

export interface Enemy {
  poi?: Pick<PoiDef, 'id' | 'x' | 'z' | 'aggroRadius' | 'leashRadius'>;
  id: number; sp: Species; def: SpeciesDef; level: number; x: number; z: number; yaw: number;
  hp: number; max: number; r: number; alive: boolean; dummy: boolean;
  /** Runde 3, Schritt 3: 'leap' = a springer's announced leap (wind-up with its mark, then in the air), 'ruf' = a summoner calls */
  state: 'idle' | 'chase' | 'windup' | 'recover' | 'leap' | 'ruf'; t: number; cd: number; healCd: number; aggro: boolean; group: number;
  hx: number; hz: number; kx: number; kz: number; born: number; speedNow: number; side: number;
  /** workshop changes: a little helper (split / call, no experience, no changes of its own), glowing with rage, help already called, leap pause */
  mini: boolean; rage: boolean; called: boolean; jumpCd: number;
  /** hypnoblick: seconds left of the stare (the warning; 0 = none), pause until the next one, the next pinch is charged */
  stare: number; hypCd: number; sure: boolean;
  /** Gespräch 5 (set only when it wears such a change): the pauses of its timed changes (s left), Schwabbelleib's cushions and the time
   * to the next, seconds left veiled (Schattenschleier; the picture reads it), running away (Schreckhaft: `flee` s left, `scared` = done),
   * Unbeugsam used (`spared`) and its guard after it (s) */
  modCd?: Record<string, number>; pads?: number; padT?: number; veil?: number; flee?: number; scared?: boolean; spared?: boolean; guard?: number;
  /** only for a helper: the change that made it (the picture gives a helper from "Teilen" the seam of its parent) */
  via?: ModId; gegner?: string; angriff?: string; teil?: boolean;
  /** the variant this one is (null = standard) and the workshop choice it was picked from (a new choice picks again) */
  variant: VariantId | null; vset: string;
  /** the wave it belongs to (a stage, an encounter between stages, the finale; -1 = echo dummy): a stage is over when its wave is gone */
  wave: number;
  /** the boss (src/game/boss.ts, `Sim.boss`): it moves by its own brain, its `def` is its own; brood: thrown out by the boss; add: companion that came with the boss */
  boss?: boolean; brood?: boolean; add?: boolean;
  /** a guardian (unique alien): its id in the set, its name over the life bar, its line in the banner; `lead`: the leader of an
   * encounter between stages (not a guardian of a stage) */
  unique?: { id: string; name: string; text: string; lead?: boolean; /** Phase 3: the elite of the run's script */ elite?: boolean;
    /** Gespräch 5: a set mutant of an encounter – the set it wears and its colour (ring, shimmer, name tag) */
    set?: { id: string; colour: string } };
  /** its own values on top of the species (guardians, an encounter's mutated enemies); `def` is then its own copy */
  tune?: Tune;
  /** Runde 3, Schritt 3: its brain (role, ring place, band, leap, call …; built on its first step) and – a summoner's helper – who called it */
  ki?: GegnerKi; herr?: number;
  /** Auftrag 004 (Klettfüße): seconds left stuck in the glue – it walks slower while this runs (sim.ts `speedOf`) */
  klebT?: number;
}

export interface Shot { id: number; x: number; z: number; vx: number; vz: number; life: number; foe: boolean; dmg: number; target: number; source: HitSource; crit: boolean; split: number; skip: number; venom?: boolean; sticky?: boolean; bleed?: boolean; /** an enemy's shot: who shot it (the fight analysis names it) */ by?: number;
  /** Gespräch 5: the change that threw it (Würgeschleim's glob, Stachelkamm's spike): the picture paints it in that colour */
  via?: ModId; gegner?: string; angriff?: string; teil?: boolean;
  /** Gespräch 10: a hero's shot (PIP's Bio Shot 'primary', Organic Barrage 'barrage'): it follows only its target, hits only that one, once,
   * and fizzles when the target is gone; `splash`: bursts on the hit (Tackle level 3) */
  hero?: 'primary' | 'barrage'; splash?: boolean }
/** `loot`: the chance (0 – 1) that it gives its artefact when it bursts (the planet's artefact table; 1 = always, as before) */
export interface Meteor { id: number; x: number; z: number; hp: number; burst: boolean; artefact: ArtefactId; r: number; loot: number }

export type Offer =
  | { kind: 'neu'; part: PartId }
  | { kind: 'stufe'; part: PartId; to: number }
  | { kind: 'wert'; perk: PerkId }
  /** Phase 3: a value level-up (helden.ts `ATTR_UP`) */
  | { kind: 'attr'; attr: AttrId };

export type Ev =
  /** a body move starts (the hero's melee primary comes as part 'tackle', right after its 'windup'); `dur` = the whole move */
  | { e: 'attack'; who: number; part: PartId; dur: number; tx: number; tz: number }
  /** a blow / shot lands on an enemy: `amount` after its own armour, `crit` = a critical hit (× COMBAT.critMul), `source` who dealt it
   * (the column of the damage table: 'tackle' = the hero's attacks, else a part or artefact); `hero` (Gespräch 10): which of the hero's own
   * attacks it was beyond its primary Tackle – 'bioshot' = PIP's shot, 'slam' / 'barrage' = the specials (missing = none of these) */
  | { e: 'hit'; id: number; x: number; z: number; amount: number; crit: boolean; source: Source; dx: number; dz: number; dummy: boolean; hero?: HeroSource }
  /** `by`: the enemy whose blow, shot, spikes or bang it was (0 = unknown; read by the fight analysis, src/game/kampfanalyse.ts).
   * `amount`: life really lost (after BORK's reduction and the shield – 0 when the shield took all of it); `shield`: what the shield took */
  | { e: 'hurt'; who: number; amount: number; x: number; z: number; dx: number; dz: number; by?: number; shield?: number }
  // ---- Gespräch 10: the heroes' fight (src/game/heldenkampf.ts)
  /** the primary attack winds up: the blob gathers itself for `dur` s, then the melee impact lands (kind 'melee') or the shot leaves ('shot');
   * `target` = the enemy (or meteor) id, (x, z) where it stood */
  | { e: 'windup'; who: number; kind: 'melee' | 'shot'; dur: number; target: number; x: number; z: number }
  /** the wind-up was broken off: its target died (or vanished) before the impact / the shot */
  | { e: 'abort'; who: number; target: number }
  /** a hero's shot fizzles without a hit: its target is gone, or it flew out of range */
  | { e: 'fizzle'; shot: number; x: number; z: number }
  /** a special: `start` (slam: the leap to (x, z), lands after `dur` s, radius `r`; barrage: `dur` until the last shot; fortress: the shield
   * for `dur` s), slam `land` (impact at (x, z), radius `r`, `n` enemies hit = `hits`), barrage `shot` (`n` = shots out so far) and `end`,
   * fortress `end` (the time is up) */
  | { e: 'special'; kind: SpecialKind; phase: 'start' | 'land' | 'shot' | 'end'; who: number; x: number; z: number; r: number; dur: number; n?: number; hits?: number[] }
  /** BORK's shield: `an` (built, `amount` = `max` points), `treffer` (it took `amount`, `left` remain), `zerbrochen` (used up by a hit),
   * `aus` (the time ran out, `amount` = what was left) */
  | { e: 'shield'; state: 'an' | 'treffer' | 'zerbrochen' | 'aus'; who: number; amount: number; left: number; max: number }
  /** mana: `spent` on the special (ready false), or the special just became ready again (`ready` true). Not every step: read `sim.mana` */
  | { e: 'mana'; mana: number; max: number; ready: boolean; spent?: number }
  | { e: 'miss'; x: number; z: number }
  // ---- Runde 3, Schritt 3: the enemies tell what comes (only for the picture and the checks – the damage comes later, at its own moment)
  /** an enemy winds up: `art` 'nah' (its blow lands after `dur` s – 'strike'), 'fern' (its shot leaves after `dur` s), 'stampf' (Trampelfüße:
   * the quake of radius `r` round it after `dur` s – 'mod' trampel), 'wurf' (Würgeschleim / Stachelkamm: the throw leaves after `dur` s –
   * 'mod' wuerg / kamm). (x, z) where it stands, (tx, tz) what it aims at */
  | { e: 'ausholen'; id: number; art: 'nah' | 'fern' | 'stampf' | 'wurf'; dur: number; x: number; z: number; tx: number; tz: number; r: number }
  /** a springer's leap: `ansage` (it crouches; the mark at (tx, tz), radius `r`, it takes off after `dur` s), `flug` (in the air for `dur` s
   * from (x, z) to the landing next to the mark), `landung` (down at (x, z); `hits` = the blobs it hit – damage only now) */
  | { e: 'sprung'; id: number; phase: 'ansage' | 'flug' | 'landung'; x: number; z: number; tx: number; tz: number; r: number; dur: number; hits?: number[] }
  /** a summoner: `ansage` (it calls for `dur` s), `ruf` (the helpers `ids` break out round it; `n` = how many of its own live now) */
  | { e: 'beschwoeren'; id: number; phase: 'ansage' | 'ruf'; x: number; z: number; dur: number; n: number; ids?: number[] }
  /** `unique`: the name of a guardian or of an encounter's leader (`lead` true) */
  | { e: 'kill'; id: number; sp: Species; x: number; z: number; xp: number; dna: number; unique?: string; lead?: boolean; /** Phase 3: the elite */ elite?: boolean; /** Gespräch 5: a set mutant (its set's colour) */ set?: string; /** the boss itself / its brood (neither counts in `kills`) */ boss?: boolean; brood?: boolean }
  | { e: 'die'; id: number; x: number; z: number }
  /** a shot leaves (`hero`: the hero's Bio Shot / Barrage – `crit` is already known then; its damage lands on impact) */
  | { e: 'shot'; shot: number; foe: boolean; hero?: 'primary' | 'barrage'; crit?: boolean }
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
  /** a meteor bursts; `none`: it gave nothing this time (the planet's drop chance) */
  | { e: 'meteor'; id: number; artefact: ArtefactId; none?: boolean }
  | { e: 'artefact'; artefact: ArtefactId }
  /** Gespräch 8, Schritt 3: a secret of the map is found (once per run) – `who` walked over it or it was tapped (`tapped`); `menge` = what it
   * really gave (EP, LP – never above the maximum –, crystals; 0 for keine / artefakt), `artefakt` comes as 'artefact' a moment later */
  | { e: 'secret'; id: string; who: number; x: number; z: number; tapped: boolean; text: string; belohnung: Belohnung; menge: number; artefakt?: ArtefactId }
  | { e: 'spawn'; id: number }
  | { e: 'swarm' }
  /** a later wave of the final swarm (`index` from 1; the first one is 'swarm'): `of` waves in all, `n` enemies in it */
  | { e: 'wave'; index: number; of: number; n: number }
  /** Planet or Strahlstein radiation. Stones warn half a second before each pulse. */
  | { e: 'radiate'; who: number; amount: number; x: number; z: number; stone?: true }
  | { e: 'stoneWarning' }
  | { e: 'stoneHit'; id: number; amount: number; x: number; z: number }
  | { e: 'snare'; who: number; x: number; z: number }
  /** the next stage begins (`index` from 0): its enemies break out of the ground at their places round (x, z) */
  | { e: 'stage'; index: number; name: string; x: number; z: number }
  /** an encounter between stages comes after stage `after` (from 0): `n` enemies (the leader counted) break out of the ground round the
   * blob at (x, z); `leader` = its leader's name ('' = none) */
  | { e: 'encounter'; id: string; name: string; text: string; after: number; n: number; leader: string; x: number; z: number }
  /** the encounter is beaten (the next stage or the finale follows in the same step) */
  | { e: 'encounterEnd'; id: string; name: string }
  /** Auftrag 002 (src/game/stufen.ts): the player's stage of the planet goes up from `von` to `nr` (of `gesamt`, never more than
   * STUFEN_PRO_PLANET) as the section `name` / `art` begins. Draws no dice, changes nothing in the run; comes before that section's own event */
  | { e: 'stufe'; nr: number; von: number; gesamt: number; name: string; art: AbschnittArt }
  /** the safety put a stuck enemy on free ground near the blob; (x, z) is where it was */
  | { e: 'warp'; id: number; x: number; z: number }
  /** GM live bar (src/game/gmlive.ts): the GM took this enemy off the field (no kill: no experience, nothing counted); (x, z) where it stood */
  | { e: 'vanish'; id: number; x: number; z: number }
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
  // ---- the boss (src/game/boss.ts; `Sim.boss`): its enemy has `boss: true`, its brood `brood: true`
  /** the boss is coming: banner and rumble at (x, z), it breaks out there after `BOSS_TIMES.AUFTRITT` s ('spawn' then 'bossArrive') */
  | { e: 'bossIntro'; name: string; text: string; x: number; z: number; phases: number; strength: number }
  | { e: 'bossArrive'; id: number; x: number; z: number }
  /** a move begins (the warning): `kind`, how long the wind-up is, where it aims (x, z) / which way (dx, dz), its size `r` (stamp: radius,
   * charge: length, whirl: radius, salvo: shots, shield: block share) */
  | { e: 'bossTell'; id: number; kind: BossMove; dur: number; x: number; z: number; dx: number; dz: number; r: number }
  /** the move lands (stamp crashes, charge starts running, whirl starts, salvo fires, shield closes, blow lands) */
  | { e: 'bossAct'; id: number; kind: BossMove; x: number; z: number; dx: number; dz: number; r: number }
  /** the shield opens again */
  | { e: 'bossShieldEnd'; id: number }
  /** a blow was (partly) held off by the shield or the transformation */
  | { e: 'bossBlock'; id: number; x: number; z: number }
  /** the next phase begins (`index` from 0): the transformation (`BOSS_TIMES.WANDEL` s, no damage), blobs close by are pushed away */
  | { e: 'bossPhase'; id: number; index: number; of: number; name: string; x: number; z: number }
  /** it throws out `n` brood (their 'spawn' follows a moment later round it) */
  | { e: 'bossBrood'; id: number; n: number; sp: Species; x: number; z: number }
  | { e: 'bossHeal'; id: number; amount: number; brood: number }
  /** the boss is beaten ('kill' with `boss: true` came just before); its brood bursts with it */
  | { e: 'bossDown'; id: number; name: string; x: number; z: number; time: number }
  // ---- Phase 3: the run's script (src/game/ablauf.ts)
  /** a fight step begins: wave `nr` of `von` in stage `stufe` (from 1, of `gesamt`), `n` enemies break out round (x, z); 'elite' brings the
   * elite (named `name`) with its escort, 'test' the short test wave */
  | { e: 'welle'; art: KampfArt; stufe: number; gesamt: number; nr: number; von: number; n: number; name: string; x: number; z: number }
  /** the run waits for a choice: 1 of 3 mutations / strengthen one (`sim.wahlOffers()`, then `choose`) */
  | { e: 'wahl'; art: WahlArt }
  | { e: 'win' }
  | { e: 'lose' };

/** what the boss does now: its simple blow ('hieb') or one of the abilities of src/game/boss.ts */
export type BossMove = FaehigkeitId | 'hieb';
/** a move on its way: wind-up until `hitAt`, then the effect (a charge / whirl / salvo keeps going until `end`), done at `dur` */
export interface BossAct { kind: BossMove; t: number; hitAt: number; end: number; dur: number; tx: number; tz: number; dx: number; dz: number; r: number; dmg: number; done: number; hit: number[]; tick: number }
/** the boss of this run, while it plays (the picture and the HUD read it; the fight analysis reads `stats`) */
export interface BossRun {
  name: string; text: string;
  /** warten: not yet (stages, swarm); auftritt: the banner is up, it breaks out in `t` s; kampf: on the field; tot: beaten (the win comes `t` s later) */
  state: 'warten' | 'auftritt' | 'kampf' | 'tot';
  t: number;
  /** where it breaks out */
  x: number; z: number;
  /** its enemy id (0 before it is there) */
  id: number;
  /** the running phase (from 0), how many in all, seconds in this phase */
  phase: number; of: number; phaseT: number;
  /** life shares (0–1) where a later phase begins by its life trigger, one per phase from the second (-1 = another trigger) – the bar's marks */
  marks: number[];
  /** seconds left of the transformation (no damage) */
  wandel: number;
  act: BossAct | null;
  /** seconds left of the shield and the share it holds off */
  shield: number; block: number;
  /** cool-downs of the running phase's abilities (same order), time to the next brood and the next heal pulse */
  cds: number[]; broodT: number; healT: number;
  /** brood thrown in this phase */
  broodN: number;
  strength: number;
  /** for the fight analysis: damage the boss took / dealt, time it came, each phase's start and length (s of fight time) */
  stats: { taken: number; dealt: number; came: number; phases: { name: string; start: number; dauer: number }[] };
}

/** Auftrag 005: one step of a station run: choose a mutation / upgrade before the three waves, then the waves (with reinforcement) and on
 * station 7 the boss. */
export type StationSchritt = { art: 'wahl'; wahl: WahlArt } | { art: 'welle'; nr: number; von: number } | { art: 'boss' };
export interface StationRunState { schritte: StationSchritt[]; i: number; t: number; seit: number; haltT: number }
/** Auftrag 005: Station 7 is the existing boss, scaled to the short station run (three waves, one mutation, one upgrade): its life and
 * damage times these factors; the station's GM difficulty applies on top. Phases, moves, brood and experience stay as they are. */
export const STATION_BOSS = { leben: 0.62, schaden: 0.78 } as const;

export class Sim {
  readonly messung = new RunMessung();
  rnd: () => number;
  // Nur im Test: Kampf, Karten und Effekte dürfen die geplanten Gegner nicht verschieben.
  private testWurf?: { plan: () => number; variante: () => number; ring: () => number };
  private get planWurf() { return this.testWurf?.plan ?? this.rnd; }
  /** In bilanz.geheilt enthaltene effektive Leuchtfühler-HP. */
  fuehlerHeilung = 0;
  blobs: Fighter[] = [];
  enemies: Enemy[] = [];
  readonly pondGuarded: boolean;
  shots: Shot[] = [];
  meteors: Meteor[] = METEORS.map((m, i) => ({ id: 9000 + i, x: m.x, z: m.z, hp: 4, burst: false, artefact: m.artefact, r: 0.85, loot: 1 }));
  parts = new Map<PartId, number>([['tackle', 1]]);
  perks: Record<PerkId, number> = { leben: 0, kraft: 0, krit: 0, tempo: 0 };
  artefacts = new Set<ArtefactId>();
  /** Overnight 01: Messwerte für die planeteneigenen dritten Sternziele (Prozentwerte 0–100) */
  zielDaten = { heilungen: 0, bossHeilungen: 0, bossKampfzeit: 0, bossHpPct: 100, minStationHpPct: 100, artefakteBoss: 0, mutationenBoss: 0, eliteTag: 0, eliteNacht: 0, markierteKills: 0, impulszyklen: 0, bossPhase: 0 };
  damage: Partial<Record<Source, number>> = {};
  /** Gespräch 10: the hero's Bio Shot / Body Slam / Organic Barrage apart (in `damage` they count as 'tackle' too) */
  heroDamage: Partial<Record<HeroSource, number>> = {};
  /** Runde 4 (Charakterinventar): nur mitgeschrieben für Statistik/Übersicht – ändert nichts am Kampf.
   * `erlitten` = Leben, das Blobs durch Treffer, Gift, Blutung, Strahlung verloren haben; `schild` = von Schilden abgefangen;
   * `geheilt` = tatsächlich zurückgewonnenes Leben */
  readonly bilanz = { erlitten: 0, schild: 0, geheilt: 0 };
  /** Runde 4: die während dieses Laufs über Karten erhaltenen Mutationen (neu oder verbessert) – für den Reiter „Upgrades“ */
  readonly partWahl: { part: PartId; art: 'neu' | 'stufe'; to: number }[] = [];
  /** Overnight 01: laufendeBegegnungs-Wirkungen (Angriffstempo, Schutz, Schattenhändler, Molli …) und geliehene Teile (Bö, Spiegler) */
  ov: OvLauf = ovNeuerLauf();
  readonly ovLeih = new Map<PartId, number>();
  private heilEigen = false;
  killedKinds = new Set<Species>();
  /** Gespräch 11: jede Art, die in diesem Lauf aufgetaucht ist (für die Erfolge) */
  seenKinds = new Set<Species>();
  events: Ev[] = [];
  time = 0;
  xp = 0;
  level = 1;
  pending = 0;
  dna = 0;
  kills = 0;
  /** Included in kills, excluded from the wave total. */
  poiKills = 0;
  command: Command = 'nah';
  focus = 0;
  healCd = 0;
  splitCd = 0;
  splitLeft = 0;
  /** Gespräch 11 (Erfolge): Teilung einmal benutzt, einmal bei knappem Leben geheilt */
  usedSplit = false;
  healedLow = false;
  /** Gespräch 6 (Overnight 2/3): so oft wurde geheilt / bei knappem Leben geheilt (Erfolge, Herausforderungen) */
  healCount = 0;
  healLowCount = 0;
  swarmed = false;
  over: 'win' | 'lose' | null = null;
  encore: { part: PartId; t: number } | null = null;
  private nextId = 1;
  private pendingArtefact: { a: ArtefactId; t: number }[] = [];
  private starCd = new Map<number, number>();
  private spawnQueue: Queued[] = [];
  private schimmerT = 0;

  // ---------------------------------------------------------------- stages (src/game/encounters.ts)
  /** the cleaned set this run plays, and its map */
  readonly set: EncounterSet;
  readonly mapDef: MapDef;
  /** the player's blob of this run (src/game/blobprofile.ts): start values, mutations, Heilen / Teilen and their waits */
  readonly blob: BlobProfile;
  /** Gespräch 10: the hero of this run (src/game/helden.ts) and its fight – primary attack, special, mana, shield, targeting (src/game/heldenkampf.ts) */
  readonly hero: HeroDef;
  readonly held: HeroFight;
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
  /** Auftrag 002 (src/game/stufen.ts): the planet's stages of this run (built once, no dice) and the one the player is on (1 … `stufen.gesamt`;
   * every run begins on 1). Only `zuAbschnitt` moves it, forward only */
  readonly stufen: StufenPlan;
  stufe = 1;
  /** the section of `stufen.abschnitte` reached last (-1 = none yet) */
  private abschnitt = -1;
  private groupNo = 0;

  // ---------------------------------------------------------------- Phase 3: the run's script (src/game/ablauf.ts; null = the planet as always)
  /** the steps, the one reached last (-1 = none yet) and the seconds until the next one may begin */
  /** `t`: the pause before the next step (counts while the field is clear; 0 = now); `seit`: s since the running step began; `haltT`: s the
   * tutorial held the run so far (Runde 3, Schritt 4: at most `ABLAUF.tutorial`) */
  readonly ablauf: { schritte: Schritt[]; i: number; t: number; seit: number; haltT: number } | null;
  /** Auftrag 005: this run is a station (null = old level / old script); its configuration snapshot, script and last completion result */
  readonly startWahl: StartWahl | null;
  station: StationLauf | null = null;
  stationRun: StationRunState | null = null;
  stationErgebnis: StationAbschluss | null = null;
  /** true for the old run script (ablauf) and for a station run: level-ups offer values, choices do not eat waiting level-ups */
  get skript() { return !!this.ablauf || !!this.stationRun; }
  /** the choice the run waits for (null = none): the game shows `wahlOffers()`, `choose` ends it */
  wahl: WahlArt | null = null;
  /** Gespräch 6 Genmanipulation: so oft wurden die Verbesserungs-Karten schon neu gemischt (0 = wie immer) */
  neuRotation = 0;
  /** true: no next step begins by itself (the tutorial holds the run while it explains) */
  halt = false;
  /** how often each value counts (helden.ts `ATTR_UP`): the cards chosen plus the random gifts on top (Auftrag 003) */
  boni: AttrBoni = keineBoni();
  /** Runde 3, Phase 2/3: the evolution of this run (null = none: GM test runs, checks, the lobby's world) – heldenkampf.ts `heroValues` reads it */
  evo: EvoBoni | null = null;
  /** Gespräch 6 (Overnight 3/3): permanente Sternenshop-Ränge dieses Laufs (null = keine: GM-Testlauf, Prüfungen) */
  shop: import('./sternshopWerte.ts').ShopRanks | null = null;
  /** Gespräch 6: die aktiven Situations-Skills und ihr Lauf-Zustand (null = keine: GM-Testläufe, Prüfungen ohne Profil) */
  skills: SkillProfil | null = null;
  skill: SkillLauf | null = null;
  /** Auftrag 003: how often each value was chosen by card – only these raise its chance as the random gift (ablauf.ts `zufallsChancen`) */
  gewaehlt: AttrBoni = keineBoni();
  /** Auftrag 003: the random gifts so far, one after every value choice (the last one is what the game shows) */
  zufaelle: AttrId[] = [];
  /** level-ups per stage of the script (index = stage from 0) */
  levelups: number[] = [];
  private guardNo = 0;
  private encNo = 0;

  // ---------------------------------------------------------------- the boss (src/game/boss.ts)
  /** the bosses of this run in order (cleaned; a boss with `anzahl` > 1 is repeated); empty = none on this planet */
  private bossQueue: { set: BossSet; strength: number }[] = [];
  /** the current boss of this run (cleaned), null = none on this planet (off there, or `boss: false`) */
  get bossSet(): BossSet | null { return this.bossQueue[0]?.set ?? null; }
  /** the boss while it plays (null = none): see `BossRun` */
  boss: BossRun | null = null;
  /** builds the run state for one boss of the queue */
  private makeBossRun(S: BossSet, strength: number): BossRun {
    return {
      name: S.name, text: S.text, state: 'warten', t: 0, x: 0, z: 0, id: 0, phase: 0, of: S.phasen.length, phaseT: 0,
      marks: S.phasen.slice(1).map((p) => (p.ausloeser.art === 'leben' ? p.ausloeser.wert / 100 : -1)),
      wandel: 0, act: null, shield: 0, block: 0, cds: [], broodT: 0, healT: 0, broodN: 0, strength,
      stats: { taken: 0, dealt: 0, came: 0, phases: [] },
    };
  }
  /** the shield's spark is not told more often than this (s left) */
  private blockT = 0;

  // ---------------------------------------------------------------- the planet (src/game/planetprofile.ts)
  /** the planet profiles and artefacts of this run (cleaned), and the profile that plays */
  readonly planets: PlanetSet;
  readonly planet: PlanetProfile;
  /** night now (0 day – 1 full night) and the wind now (m/s along x / z); kept up to date every step */
  night = 0; windX = 0; windZ = 0;
  /** waves of the final swarm: how many in all, the index of the next one, how many are still to come (only `startFinale` sets it) */
  swarmWaves = 1; swarmNext = 0; swarmLeft = 0;
  /** seconds until the next swarm wave comes at the latest */
  private swarmT = 0;
  /** gravity: blows, leaps and dives throw `kn` times as far, knocks fade `grip` times as fast (ice too), fliers are `flyK` times as quick;
   * ice: `walkGrip` of the grip when walking; night: enemies see `seeK` times as far */
  private kn = 1; private grip = 1; private flyK = 1; private walkGrip = 1; private seeK = 1;
  /** ice: the way each enemy keeps sliding; radiation: the part of a point not yet paid per blob */
  private slide = new Map<number, [number, number]>();
  private rads = new Map<number, number>();
  /** Gespräch 8: the map's secrets in this run (empty on the factory level; step 3 finds them) and the part of a poison point not yet paid
   * per blob / enemy (the map's Gift/Lava ground) */
  secrets: SimSecret[] = [];
  /** Gespräch 8, Schritt 3: the crystals the secrets gave in this run (game.ts adds them to the lobby's wallet) */
  secretCrystals = 0;

  // ---------------------------------------------------------------- Gespräch 7, Wunsch 2: the end picture (Hud.results) – only counted, the fight never reads these
  /** the strongest single blow of this run: the number that flew off the enemy (before its last life cut it short – Lowkey: „versuchter
   * Schaden“), the row of the damage table it counts in, the hero's attack (Bio Shot, Body Slam, …) and whether it was a crit; null = none yet.
   * Every run is a new Sim, so a new run starts at null */
  topHit: { dmg: number; source: Source; hero?: HeroSource; crit: boolean } | null = null;
  /** all DNA and all experience this run gave (never less after spending or a level-up; `dna` / `xp` are what is left) */
  dnaGained = 0;
  /** Runde 3, Phase 2/3: the DNA of the kills by source (src/game/dna.ts – normal / elite / zwischenboss / endboss), for the run's bill */
  dnaQuellen: DnaPosten = {};
  xpGained = 0;
  /** Beute im Ergebnisblatt, einschließlich der Kristalle für die vollständige Expedition. */
  get beute() {
    const bonus = this.startWahl?.modus === 'expedition' && this.over === 'win' ? EXPEDITION_BONUS.kristalle : 0;
    return { dna: this.dnaGained, xp: this.xpGained, kristalle: this.secretCrystals + bonus };
  }
  private burns = new Map<number, number>();
  private nextStonePulse = 1;
  private readonly snares: { x: number; z: number; readyAt: number }[];

  // ---------------------------------------------------------------- GM test bar (Gespräch 6; src/game/gmtest.ts, src/ui/gmtest.ts) – nothing else reads these
  /** the seed this run was built from ("Gleicher Kampf nochmal" starts it again) */
  readonly seed: number;
  /** only ever set by the GM test bar on an unlocked device, never for players. `god`: the blobs (the split ones too) lose no life – blows,
   * poison and bleeding still come as events ('hurt', 'poison', 'bleed'), only `hp` does not sink, so nobody dies */
  gm?: { god: boolean };

  // ---------------------------------------------------------------- GM live bar (Gespräch 1, Schritt 6; src/game/gmlive.ts, src/ui/gmlive.ts)
  /** only set by the live bar in a GM test run, never for players (missing = everything as always). `god`: the blobs lose no life (its own
   * switch beside `gm.god`, so the two bars never undo each other); `rate`: how fast the run's own newcomers come – the queue of a stage, an
   * encounter or the swarm and the pause between swarm waves (1 = as always; 0 = held: no stage, wave or encounter comes by itself, the GM
   * brings them with "Welle jetzt"). What the GM places comes at its own time. */
  live?: { god: boolean; rate: number };
  /** group numbers of what the GM places (each tap its own group, so they wake one by one) */
  private gmNo = 0;
  private get flow() { return this.live ? this.live.rate : 1; }

  private runProgress?: RunProgress;
  private savedThreshold?: { level: number; need: number };

  /** Explizite Momentaufnahme, ohne Speicherung oder Vergabe von Belohnungen. */
  runState(): RunState {
    this.runProgress ??= startProgress(this.station?.planet ?? this.planet.id, this.startWahl?.grad ?? 'mittel', this.station?.id);
    return captureRun(this, this.runProgress);
  }

  constructor(seed = 7, opts: SimOptions = {}) {
    const run = opts.run && sanitizeRun(opts.run);
    if (opts.run && (!run?.stationId || run.hp <= 0 || opts.testkampf)) throw new Error('Run nicht fortsetzbar');
    if (run) {
      this.runProgress = progressOf(run);
      this.savedThreshold = { level: run.level, need: run.xpNeed };
      // Die Run-Uhr steuert auch laufende NPC-Zeitfenster. Steinpulse beginnen auf der neuen Karte neu.
      this.time = run.kampfzeit;
      this.nextStonePulse = this.time + 1;
      opts = { ...opts, station: opts.station ?? run.stationId!, hero: run.hero, blob: run.blob, evo: run.evo,
        shop: run.shop, skills: run.skill?.profil ?? null, startErfahrung: null, startArtefakte: null };
    }
    this.seed = seed;
    this.rnd = rng(seed);
    if (opts.testkampf) this.testWurf = { plan: rng(seed ^ 0x57454c4c), variante: rng(seed ^ 0x56415249), ring: rng(seed ^ 0x52494e47) };
    // Gespräch 8: the map of this run sets the level first (null = the factory level); the meteors then stand where the level has them
    if (opts.karte !== undefined) {
      spieleKarte(opts.karte);
      this.meteors = METEORS.map((m, i) => ({ id: 9000 + i, x: m.x, z: m.z, hp: 4, burst: false, artefact: m.artefact, r: 0.85, loot: 1 }));
    }
    this.snares = SNARE_PLANTS.map((p) => ({ x: p.x, z: p.z, readyAt: 0 }));
    this.secrets = SECRETS.map((s) => ({ id: s.id, x: s.x, z: s.z, def: { ...s }, found: false }));
    this.set = sanitize(opts.set ?? currentSet());
    // the planet's profile: its enemy kinds and counts shape the level, its rules the fight. Moosmond's factory profile changes nothing and
    // draws no dice, so the run plays exactly as before
    this.planets = opts.planets ? sanitizePlanets(opts.planets) : currentPlanets();
    // Auftrag 005: resolve the station (if any) before the planet: id / planet+nr / ready-made config; unknown = no station run
    this.startWahl = opts.startWahl ? { ...opts.startWahl } : null;
    const wahl = this.startWahl;
    const sopt = opts.station;
    let st: StationLauf | null = null;
    if (wahl) {
      if (wahl.modus === 'einzelmission') st = stationLauf(wahl.planet, wahl.station);
    } else if (typeof sopt === 'string') { const d = stationById(sopt); if (d && d.aktiv !== false) st = stationLaufById(sopt); }
    else if (sopt) st = 'gegner' in sopt ? (sopt as StationLauf) : stationLauf(sopt.planet, sopt.nr);
    if (run && (st?.id !== run.stationId || st?.planet !== run.planet)) throw new Error('Falsche Run-Station');
    this.station = st;
    for (const a of opts.startArtefakte ?? []) if ((!st || st.artefakte.includes(a)) && (a === 'sterne' || a === 'glut' || a === 'zeit' || a in NEUE_ARTEFAKTE)) this.artefacts.add(a);
    const where = wahl?.planet ?? st?.planet ?? opts.planet ?? opts.map ?? DEFAULT_MAP;
    const prof = profileOf(where, this.planets);
    // GM difficulty of the station replaces the planet's factors for this run (standard = factory planet factors)
    this.planet = st ? { ...prof, schwierigkeit: { ...st.schwierigkeit } } : prof;
    if (opts.testkampf) {
      const f = opts.testkampf, d = this.planet.schwierigkeit;
      const schwierigkeit = { leben: d.leben * f.leben, schaden: d.schaden * f.schaden, tempo: d.tempo * f.tempo };
      this.planet = { ...this.planet, schwierigkeit };
      if (st) this.station = st = { ...st, schwierigkeit };
    }
    const shaped = shapeMap(onMap(mapOf(this.set, wahl?.planet ?? opts.map ?? where)), this.planet, this.rnd);
    shaped.finale.swarm = waveList(shaped.finale.swarm, this.planet);
    this.mapDef = shaped;
    const expedition = wahl?.modus === 'expedition' ? expeditionsPlan(shaped, this.planet, this.set.encounters) : null;
    const g = this.planet.welt.schwerkraft, ice = this.planet.welt.eis;
    this.kn = 1 / Math.sqrt(g); this.grip = Math.sqrt(g) * (1 - 0.6 * ice); this.flyK = g ** -0.25; this.walkGrip = 1 - WORLD.iceGrip * ice;
    this.swarmWaves = this.mapDef.finale.swarm.length ? this.planet.wellen.anzahl : 1;
    this.worldStep();
    planMeteors(this.meteors.map((m) => m.artefact), this.planet.id, this.planets).forEach((p, i) => { this.meteors[i].artefact = p.artefact; this.meteors[i].loot = p.loot; });
    // Auftrag 005/006: Dropchancen (Prozent) und erlaubte Artefakte der Station bestimmen, ob ein Meteor sein Artefakt gibt
    if (st) for (const m of this.meteors) {
      m.loot = st.artefakte && !st.artefakte.includes(m.artefact) && !(m.artefact in NEUE_ARTEFAKTE) ? 0 : Math.max(0, Math.min(1, (st.drop[m.artefact] ?? 100) / 100));
    }
    this.blobs.push(this.fighter(LANDING.x, LANDING.z, true));
    // Gespräch 14: Charaktererfahrung aus vorigen Stationen desselben Planeten-Runs übernehmen (Rest-XP bleibt vollständig)
    if (opts.startErfahrung) {
      const lv = Math.max(1, Math.min(MAX_LEVEL, Math.round(opts.startErfahrung.level)));
      const rest = Math.max(0, Math.round(opts.startErfahrung.xp));
      this.level = lv; this.xp = rest; this.xpGained = kumulierteXp(lv, currentErfahrung()) + rest;
    }
    // the player's blob as the GM built it (the factory = as before): life, parts and level-up values it starts with
    this.blob = sanitizeBlob(opts.blob ?? currentBlob());
    this.parts = new Map(startParts(this.blob));
    this.perks = { ...this.blob.perks };
    // Gespräch 10: the hero's values (the GM profile on top as a surcharge, src/game/heldenkampf.ts `heroValues`)
    this.hero = heroOf(opts.hero ?? currentHero());
    this.evo = opts.evo ?? null;
    this.shop = opts.shop ?? null;
    this.skills = opts.skills ?? null;
    this.messung.primaer = this.hero.primary.name;
    this.held = new HeroFight(this, {
      emit: (ev) => this.emit(ev),
      hurtEnemy: (e, dmg, crit, source, fx, fz, knock, teil) => this.hurtEnemy(e, dmg, crit, source, fx, fz, knock, teil ? 'Teilstücke' : undefined),
      hitMeteor: (m) => this.hitMeteor(m),
      contain: (u, low) => this.contain(u, low),
      steer: (x, z, r, gx, gz, side, low) => this.steer(x, z, r, gx, gz, side, low),
      nextId: () => this.nextId++,
      kn: () => this.kn,
    }, this.hero);
    this.skill = this.skills ? new SkillLauf(this as unknown as SkillHost, this.skills) : null;
    this.blobs[0].max = this.blobs[0].hp = this.held.values().hp;
    // the old run script (tests/GM probes) and the station script (Auftrag 005) share the choice/level-up machinery above
    this.ablauf = !wahl && !st && opts.ablauf ? { schritte: ablaufSchritte(), i: -1, t: ABLAUF.start, seit: 0, haltT: 0 } : null;
    if (st) {
      const nW = stationWellenAnzahl(st);
      const schritte: StationSchritt[] = [{ art: 'wahl', wahl: 'mutation' }, { art: 'wahl', wahl: 'verbesserung' },
        ...Array.from({ length: nW }, (_, i) => ({ art: 'welle' as const, nr: i + 1, von: nW }))];
      if (st.boss) schritte.push({ art: 'boss' });
      this.stationRun = { schritte, i: -1, t: ABLAUF.start, seit: 0, haltT: 0 };
    }
    // the bosses of this planet (factory: one Krustula on every planet; they come after the last swarm wave). Draws no dice here.
    // Station/expedition: one boss (the first assigned to this planet, else the first in the collection). A boss with `anzahl`
    // appears that many times in a row; every boss assigned to the planet comes, in collection order. `opts.boss` = this one boss only.
    const ohneBoss = this.ablauf || (st && !st.boss) || (!wahl && opts.boss === false);
    const queue: { set: BossSet; strength: number }[] = [];
    if (!ohneBoss) {
      if (opts.boss) {
        const bs = sanitizeBoss(opts.boss), bp = bossFor(bs, this.planet.id);
        if (bp.an || wahl || (st && opts.testkampf)) queue.push({ set: bs, strength: bp.staerke });
      } else if (wahl || st) {
        const first = currentBosse()[0];
        if (first) { const bs = sanitizeBoss(first); queue.push({ set: bs, strength: bossFor(bs, this.planet.id).staerke }); }
      } else {
        for (const b of bosseFuerPlanet(this.planet.id)) for (let n = 0; n < b.anzahl; n++) queue.push({ set: b.set, strength: b.staerke });
      }
    }
    this.bossQueue = queue;
    if (queue.length) this.boss = this.makeBossRun(queue[0].set, queue[0].strength);
    // Auftrag 002: the planet's stages (src/game/stufen.ts) – pure, draws no dice, so the run stays exactly as before.
    // Auftrag 005: a station run shows its station number among the seven stations of the planet (HUD/chat); the station script includes it.
    this.stufen = this.ablauf ? ablaufPlan(this.planet.id)
      : st ? { planet: st.planetNr, gesamt: Math.max(1, stationenVon(st.planet).length), abschnitte: stationenVon(st.planet).map((d, i) => ({ art: 'stufe' as const, name: d.name, index: i, nr: i + 1 })) }
      : expedition ?? stufenPlan(this.mapDef, this.planet, !!this.bossSet, this.set.encounters);
    // Stage 1 stands at the start. Phase 3 / station: only guardians at first, the first wave comes after
    // `ABLAUF.start` s (station: after the mutation and upgrade cards at the start)
    if (st) { this.stufe = st.nr; this.stage = st.nr - 1; this.abschnitt = st.nr - 1; }
    else if (this.ablauf) { this.stage = 0; this.zuAbschnitt('stufe', 0); } else this.startStage(0, true);
    if (run) restoreCharacter(this, run);
    const places = opts.ohnePois ? [] : poisFuer(this.planet.id);
    this.pondGuarded = places.some(p => p.id === POND_POI_ID);
    for (const p of places) this.spawnPoi(p);
  }

  private spawnPoi(p: PoiDef) {
    const { id, aggroRadius, leashRadius, species, level } = p;
    const tune = tuneOf(p);
    const radius = this.radiusOf({ def: this.tuned(species, tune) });
    const { x, z } = freeSpot(p.x, p.z, radius);
    const poi = { id, x, z, aggroRadius, leashRadius };
    for (let i = 0; i < p.count; i++) {
      const offset = i === 0 ? 0 : (i === 1 ? 1 : -1) * Math.min(leashRadius, radius * 2.1);
      const spot = freeSpot(x + offset, z, radius);
      const home = Math.hypot(spot.x - x, spot.z - z) <= leashRadius ? spot : poi;
      const unique = { id, name: p.displayName || SPECIES[species].name, text: 'Bewacht den Ort „' + p.name + '“' };
      const e = this.spawn(species, home.x, home.z, level, POI_WAVE, { tune, unique, wave: POI_WAVE, aggro: false });
      e.poi = poi;
      this.emit({ e: 'spawn', id: e.id });
    }
  }

  get stageCount() { return this.mapDef.stages.length; }
  get stageName() { return this.mapDef.stages[this.stage]?.name ?? ''; }

  /** put stage `i` on the field: groups round their centres, guardians at their places. `now`: at once (the start), else they break out
   * of the ground one after the other (queued, with 'spawn' events) and a 'stage' event announces them. An empty stage says nothing. */
  private startStage(i: number, now: boolean) {
    this.stage = i; this.phase = 'stage'; this.wave++; this.quiet = 0;
    this.zuAbschnitt('stufe', i);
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
    const enc = pickEncounter(this.set, this.mapDef.id, after, this.planWurf);
    if (!enc) return false;
    // the planet's enemy pool: kinds that are off stay away (the leader too), a factor scales the count (`shapeCount`; 1 draws no dice)
    const list = enc.enemies.filter((q) => Object.hasOwn(SPECIES, q.sp) && Number.isInteger(q.n) && q.n > 0)
      .map((q) => ({ ...q, n: shapeCount(q.sp, q.n, this.planet, this.planWurf) })).filter((q) => q.n > 0);
    const lead = enc.guardian && Object.hasOwn(SPECIES, enc.guardian.sp) && this.planet.gegner[enc.guardian.sp]?.an !== false ? enc.guardian : null;
    // Das Profil kann alle gezogenen Gegner herausfiltern. Eine geplante Expeditionsstation bleibt spielbar.
    if (!list.length && !lead && this.startWahl?.modus === 'expedition'
        && this.stufen.abschnitte.some(a => a.art === 'begegnung' && a.index === after)) {
      list.push({ sp: this.mapDef.finale.swarm[0], n: 3, level: this.mapDef.finale.level });
    }
    const n = list.reduce((k, q) => k + q.n, 0) + (lead ? 1 : 0);
    // a draw without anyone to bring (cannot happen after sanitize): go on as if there were none
    if (n <= 0) return false;
    this.wave++; this.quiet = 0;
    const group = ENC_GROUP + this.encNo++;
    // Gespräch 5: perhaps one of them is a set mutant. Its dice come from a stream of their own (seed and encounter number), so the run's
    // own dice – and with them every other enemy, change and level-up – stay exactly as they were without set mutants
    const own = rng((Math.imul((this.seed >>> 0) ^ 0x5e7a11, 2654435761) + Math.imul(group, 40503)) >>> 0);
    const at = rollSetMutant(enc, n - (lead ? 1 : 0), own);
    const set = at >= 0 ? this.pickMutantSet(enc.setMutant.sets, own) : null;
    let k = 0;
    for (const q of list) {
      for (let i = 0; i < q.n; i++) {
        const mods = rollMutations(enc, this.planWurf);
        const tune: Tune | undefined = mods.length ? { mods, hpMul: 1, dmgMul: 1, sizeMul: 1, xpMul: 1 + ENCOUNTER.xp * mods.length } : undefined;
        if (set && k === at) {
          const M = SET_MUTANT;
          this.queueFoe(q.sp, q.level, {
            t: ENCOUNTER.first + k++ * ENCOUNTER.gap, group, aggro: true,
            tune: { mods: set.mods, whole: true, hpMul: M.hpMul, dmgMul: M.dmgMul, sizeMul: M.sizeMul, xpMul: M.xpMul },
            unique: { id: `set-${set.id}-${group}`, name: mutantName(set, q.sp), text: set.text, set: { id: set.id, colour: set.colour } },
          });
          continue;
        }
        this.queueFoe(q.sp, q.level, { t: ENCOUNTER.first + k++ * ENCOUNTER.gap, group, aggro: true, tune });
      }
    }
    if (lead) {
      this.queueFoe(lead.sp, lead.level, { t: ENCOUNTER.first + k * ENCOUNTER.gap + ENCOUNTER.lead, group, aggro: true, tune: tuneOf(lead), unique: { id: lead.id, name: lead.name, text: lead.text, lead: true } });
    }
    this.extra += n;
    this.encounter = { id: enc.id, name: enc.name, after };
    // the encounter after the running stage counts as its own stage (one the GM calls from another stage's pool does not move it)
    if (after === this.stage) this.zuAbschnitt('begegnung', after);
    const b = this.main;
    this.emit({ e: 'encounter', id: enc.id, name: enc.name, text: enc.text, after, n, leader: lead?.name ?? '', x: b.x, z: b.z });
    return true;
  }

  /** Gespräch 5: the set a set mutant wears – from the encounter's list (empty = every set), sets that no longer exist fall away, only the
   * changes the player has unlocked (like `rollMutations`); a set with nothing left is skipped. null: none fits. */
  private pickMutantSet(ids: readonly string[], rnd: () => number): AlienSetDef | null {
    const list = (ids.length ? ids.map((id) => setById(id)) : allSets())
      .filter((s): s is AlienSetDef => !!s).map((s) => ({ ...s, mods: s.mods.filter(modFrei) })).filter((s) => s.mods.length > 0);
    return list.length ? list[Math.floor(clamp(rnd(), 0, 0.999999) * list.length)] : null;
  }

  /** queue one newcomer of the running wave at (x, z) – or round the blob when x / z are missing – with optional own values */
  queueFoe(sp: Species, level: number, opts: { x?: number; z?: number; t?: number; group?: number; aggro?: boolean; tune?: Tune; unique?: Enemy['unique']; ring?: readonly [number, number] } = {}) {
    this.spawnQueue.push({ sp, level, t: opts.t ?? 0.5, wave: this.wave, group: opts.group ?? SWARM_GROUP, x: opts.x, z: opts.z, aggro: opts.aggro, tune: opts.tune, unique: opts.unique, ...(opts.ring ? { ring: opts.ring } : {}) });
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

  /** Auftrag 002: the section `art` (of map stage `index`) begins: the next one like it in the plan becomes the current one; when its stage
   * number is higher, `stufe` follows and a 'stufe' event comes. Not in the plan (an empty stage, a skipped encounter): nothing changes.
   * Draws no dice and changes nothing else */
  private zuAbschnitt(art: AbschnittArt, index?: number) {
    const A = this.stufen.abschnitte;
    for (let k = this.abschnitt + 1; k < A.length; k++) {
      const a = A[k];
      if (a.art !== art || (index !== undefined && a.index !== index)) continue;
      this.abschnitt = k;
      if (art === 'stufe') {
        const b = this.blobs.find((v) => v.main && v.alive) ?? this.main;
        if (b && b.max > 0) this.zielDaten.minStationHpPct = Math.min(this.zielDaten.minStationHpPct, Math.max(0, Math.min(100, Math.round((b.hp / b.max) * 1000) / 10)));
      }
      const nr = Math.min(a.nr, this.stufen.gesamt);
      if (nr > this.stufe) {
        const von = this.stufe;
        this.stufe = nr;
        this.emit({ e: 'stufe', nr, von, gesamt: this.stufen.gesamt, name: a.name, art: a.art });
      }
      return;
    }
  }

  /** the last wave breaks out of the ground around the blob */
  private startFinale() {
    this.swarmed = true; this.phase = 'finale';
    this.zuAbschnitt('schwarm');
    this.swarmNext = 0; this.swarmLeft = this.swarmWaves;
    this.launchWave();
  }

  /** one wave of the final swarm breaks out of the ground round the blob, one after the other every `spawnrate` s (the planet's `wellen`;
   * the factory: one wave, 0.28 s apart, as before). The first one is announced as 'swarm', later ones as 'wave'. */
  private launchWave() {
    this.wave++; this.quiet = 0;
    const fin = this.mapDef.finale, gap = this.planet.wellen.spawnrate, k = this.swarmNext++;
    this.swarmLeft = Math.max(0, this.swarmLeft - 1);
    this.swarmT = this.planet.wellen.abstand;
    fin.swarm.forEach((sp, i) => this.spawnQueue.push({ sp, t: 0.9 + i * gap, level: fin.level, wave: this.wave, group: SWARM_GROUP, aggro: true }));
    if (!fin.swarm.length) { this.swarmLeft = 0; return; }
    if (k === 0) this.emit({ e: 'swarm' });
    else this.emit({ e: 'wave', index: k, of: this.swarmWaves, n: fin.swarm.length });
  }

  /** the planet's world now: night (wechsel goes round) and the wind with its gusts */
  private worldStep() {
    const p = this.planet;
    this.night = nightAt(p, this.time); this.seeK = 1 - WORLD.nightSight * this.night;
    [this.windX, this.windZ] = windAt(p, this.time);
  }

  /** the planet's radiation: a blob in a zone (or anywhere) loses whole points of life; armour does not help, nothing is pushed */
  private radiate(dt: number) {
    const dps = this.planet.welt.strahlung.dps;
    for (const b of [...this.blobs]) {
      if (!b.alive || this.over) continue;
      if (!inRadiation(this.planet, b.x, b.z)) { this.rads.delete(b.id); continue; }
      const acc = (this.rads.get(b.id) ?? 0) + dps * dt, n = Math.floor(acc);
      this.rads.set(b.id, acc - n);
      if (n >= 1) this.radiationHit(b, n);
    }
  }

  private gegnerName(e?: Enemy) {
    if (!e) return 'Unbekannt';
    const typ = e.tune?.typ;
    return (e.boss ? this.boss?.name : e.unique?.name) || (typ && GEGNER_TYPEN[typ]?.name) || e.def.name;
  }

  /** Vor Schildbruch, HP-Abzug, Statusbereinigung und möglicher Rettung. */
  private eingang(b: Fighter, hit: number, gegner: string, angriff: string) {
    const vorher = b.hp, cooldown = this.healCd, bereit = this.heilBereit();
    const { lost, shielded } = this.held.takeDamage(b, hit);
    const treffer: Treffer = { vorher, cooldown, bereit, gegner, angriff, verloren: 0, schild: shielded };
    this.messung.treffer(treffer, !b.main);
    return { lost, shielded, treffer };
  }

  private radiationHit(b: Fighter, n: number, stone?: true) {
    this.quiet = 0;
    const { lost, treffer } = this.eingang(b, n, stone ? 'Strahlstein' : this.planet.name, 'Strahlung');
    if (lost <= 0) return;
    this.loseLife(b, lost, treffer);
    this.skill?.getroffen(b);
    this.emit({ e: 'radiate', who: b.id, amount: lost, x: b.x, z: b.z, stone });
    if (b.hp <= 0) this.downBlob(b, treffer);
  }

  /** an artefact's effect factor on this planet (the artefact table; 1 = as before) */
  artPower(a: ArtefactId) { return this.planets.artefacts[a]?.staerke ?? 1; }
  /** Zeitperle: what every wait is multiplied by (0.75 at strength 1, as before; never below 0.25) */
  get zeitK() { return this.artefacts.has('zeit') ? Math.max(0.25, 1 - 0.25 * this.artPower('zeit')) : 1; }
  /** an artefact's damage: its base times its strength */
  private artDmg(a: ArtefactId, base: number) { return Math.max(0, Math.round(base * this.artPower(a))); }

  // ---------------------------------------------------------------- Gespräch 2: die neuen Mutationen und Artefakte
  /** Summe eines passiven Werts über alle getragenen neuen Mutationen (Stufe 1–3, mit Synergie-Zuschlag) */
  passivSumme(art: string, anteil?: (p: PartId, wert: number) => void): number {
    let sum = 0;
    const teile = new Set<PartId>([...this.parts.keys(), ...this.ovLeih.keys()]);
    for (const p of teile) {
      const ps = PARTS[p].passiv;
      if (!ps || ps.art !== art) continue;
      const i = Math.min(2, Math.max(0, Math.round(this.lvl(p)) - 1));
      const mit = PARTS[p].synergieMit;
      const syn = mit && this.hatTeil(mit) ? 1 + (PARTS[p].synergieBonus ?? 0.25) : 1;
      const beitrag = (ps.werte[i] ?? 0) * syn;
      sum += beitrag;
      anteil?.(p, beitrag);
    }
    // Overnight 01: Setbonus, wenn beide Teile eines Sets getragen werden (Stufe = niedrigste Stufe der beiden)
    for (const st of OVERNIGHT_SETS) {
      const boni = OVERNIGHT_SET_BONI[st.planet]; if (!boni || boni.art !== art) continue;
      const a = st.mutationen[0].id as PartId, b = st.mutationen[1].id as PartId;
      if (!this.hatTeil(a) || !this.hatTeil(b)) continue;
      const i = Math.min(2, Math.max(0, Math.round(Math.min(this.lvl(a), this.lvl(b))) - 1));
      sum += boni.werte[i] ?? 0;
    }
    return sum;
  }
  /** Summe der neuen Artefakte einer Wirkung (Basiswert × Effektstärke des Planeten) */
  artSumme(eff: string): number {
    let sum = 0;
    for (const a of this.artefacts) { const d = NEUE_ARTEFAKTE[a]; if (d && d.effekt === eff) sum += d.basis * this.artPower(a); }
    return sum;
  }
  /** trägt der Blob ein neues Artefakt dieser Wirkung? */
  artHat(eff: string): boolean { for (const a of this.artefacts) if (NEUE_ARTEFAKTE[a]?.effekt === eff) return true; return false; }
  /** Verhalten eines Teils: sein eigenes oder das geliehene der neuen Mutation */
  private artOf(p: PartId): PartId { return (PARTS[p].art ?? p) as PartId; }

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
    if (t.cdMul !== undefined && t.cdMul !== 1) def.cd = base.cd * t.cdMul;
    const mods = t.whole ? cleanMods(t.mods) : mergeMods(base.mods, t.mods);
    if (mods.length) def.mods = mods; else delete def.mods;
    // a fixed variant: the workshop's choice does not count for this one
    if (t.variant !== undefined) delete def.variant;
    return def;
  }

  private fighter(x: number, z: number, main: boolean): Fighter {
    return { id: this.nextId++, main, x, z, vx: 0, vz: 0, yaw: Math.PI, hp: 170, max: 170, r: 0.72, alive: true, body: null, overlays: [], cds: {}, kx: 0, kz: 0, side: 1, stuck: 0, lastX: x, lastZ: z, goalId: 0, poison: 0, poisonDps: 0, poisonAcc: 0, slow: 0, daze: 0, dazeLock: 0, bleed: 0, bleedN: 0, bleedDps: 0, bleedAcc: 0, aim: null, switchT: -1e9, switches: 0, backed: 0, strafeT: 0, evade: 0 };
  }

  private modOn(e: { def: SpeciesDef }, id: ModId) { return e.def.mods?.includes(id) ?? false; }
  /** life of an enemy: species life by level (platten: half as much again) */
  private maxOf(e: { def: SpeciesDef; level: number; variant?: VariantId | null }) { return Math.max(1, Math.round(e.def.hp * HP_BY_LEVEL[e.level] * (this.modOn(e, 'platten') ? MOD.platten : 1) * (this.modOn(e, 'glas') ? MOD.glass : 1) * (this.modOn(e, 'nippelbauch') ? MOD.belly : 1) * (e.variant === 'elite' ? VAR.eliteHp : 1) * this.planet.schwierigkeit.leben)); }
  /** the variant of a new one from the workshop choice: fixed, none, or (gemischt) now and then a random one */
  private pickVariant(def: SpeciesDef): VariantId | null {
    const v = def.variant, draw = this.testWurf?.variante ?? this.rnd;
    if (v === 'hypnose' || v === 'blutung' || v === 'elite') return v;
    if (v !== 'gemischt' || draw() >= VAR.mixShare) return null;
    const sum = VAR.mixWeights.reduce((n, [, w]) => n + w, 0);
    let k = draw() * sum;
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
    // Auftrag 004: Klettfüße – an enemy glued by your sticky soles walks slower while `e.klebT` runs
    const kl = this.lvl('klettfuesse'), kleb = (e.klebT ?? 0) > 0 && kl > 0 ? 1 - MUTATION_WERTE.klettfuesse.langsam[Math.min(2, Math.max(0, Math.round(kl) - 1))] : 1;
    return d.speed * kleb * (this.modOn(e, 'riese') ? MOD.giantSpeed : 1) * (this.modOn(e, 'platten') ? MOD.plattenSpeed : 1) * (this.modOn(e, 'flink') ? MOD.flink : 1) * (this.modOn(e, 'fluegelchen') ? MOD.wings : 1) * (this.modOn(e, 'minifuesse') ? MOD.miniFeet : 1) * (this.modOn(e, 'zickzack') ? MOD.zickSpeed : 1) * (e.rage ? MOD.rageSpeed : 1) * this.planet.schwierigkeit.tempo * (d.flies ? this.flyK : 1);
  }
  /** Gespräch 5: what its plain blow would do now (level, planet) – the changes that hurt by themselves count in parts of it */
  private blowOf(e: Enemy) { return e.def.dmg * DMG_BY_LEVEL[e.level] * this.planet.schwierigkeit.schaden; }
  /** Gespräch 5: the pause of a timed change: true (and the pause starts again) when it is over; the first one comes `modFirst` s after waking */
  private modReady(e: Enemy, id: string, cd: number) {
    const c = (e.modCd ??= {});
    if (c[id] === undefined) c[id] = MOD.modFirst;
    if (c[id] > 0) return false;
    c[id] = cd;
    return true;
  }
  /** Gespräch 5: a thing thrown at the blob by a change (`turn`: rad off the straight line, for a fan); it flies like an enemy's shot */
  private throwAt(e: Enemy, prey: Fighter, dmg: number, speed: number, turn: number, via: ModId, sticky = false) {
    const a = Math.atan2(prey.x - e.x, prey.z - e.z) + turn;
    const life = Math.max(1.6, (Math.hypot(prey.x - e.x, prey.z - e.z) + 2) / speed);
    const s: Shot = { id: this.nextId++, x: e.x, z: e.z, vx: Math.sin(a) * speed, vz: Math.cos(a) * speed, life, foe: true, dmg: Math.max(1, dmg), target: prey.id, source: 'tackle', crit: false, split: 0, skip: 0, by: e.id, via, gegner: this.gegnerName(e), angriff: modDef(via)?.name };
    if (sticky) s.sticky = true;
    this.shots.push(s);
    this.emit({ e: 'shot', shot: s.id, foe: true });
  }
  /** Gespräch 5: the changes that act by themselves now and then (awake, not while it stares, winds up or runs away) */
  private modMoves(e: Enemy, prey: Fighter, gap: number, pd: number) {
    const mods = e.def.mods!;
    // kreischmaul: a shriek – every blob close by is slow for a moment
    if (mods.includes('kreisch') && gap < MOD.kreischR && this.modReady(e, 'kreisch', MOD.kreischCd)) {
      this.emit({ e: 'mod', mod: 'kreisch', id: e.id, x: e.x, z: e.z });
      for (const b of this.blobs) if (b.alive && Math.hypot(b.x - e.x, b.z - e.z) - b.r - e.r < MOD.kreischR) { b.slow = Math.max(b.slow, MOD.kreischSlow); this.emit({ e: 'afflict', who: b.id, kind: 'saugnapf' }); }
    }
    // würgeschleim: a sticky glob from a distance (close by it bites as usual)
    // Runde 3: both throws are told first ('ausholen' wurf) and leave `GEGNER_KI.wurf` s later (`werfen`, from enemyStep)
    if (mods.includes('wuerg') && gap > MOD.wuergMin && gap < MOD.wuergMax && !e.ki?.wurf && this.modReady(e, 'wuerg', MOD.wuergCd)) this.wurfAnsage(e, prey, 'wuerg');
    // stachelkamm: the crest stands up and spikes fly in a fan
    if (mods.includes('kamm') && gap < MOD.kammMax && !e.ki?.wurf && this.modReady(e, 'kamm', MOD.kammCd)) this.wurfAnsage(e, prey, 'kamm');
    // trampelfüße: a stomp close by, a quake round it pushes the blobs away. Runde 3: told first ('ausholen' stampf), it lands
    // `GEGNER_KI.stampf` s later (`stampfen`, from enemyStep)
    if (mods.includes('trampel') && gap < MOD.trampelNear && !(e.ki?.stampf) && this.modReady(e, 'trampel', MOD.trampelCd)) {
      this.kiOf(e).stampf = GEGNER_KI.stampf;
      this.emit({ e: 'ausholen', id: e.id, art: 'stampf', dur: GEGNER_KI.stampf, x: e.x, z: e.z, tx: prey.x, tz: prey.z, r: MOD.trampelR + e.r });
    }
    // schattenschleier: now and then it wraps itself in shadow
    if (mods.includes('schleier') && this.modReady(e, 'schleier', MOD.schleierCd + MOD.schleierTime)) {
      e.veil = MOD.schleierTime;
      this.emit({ e: 'mod', mod: 'schleier', id: e.id, x: e.x, z: e.z });
    }
    // zickzack-beine: on the way it hops to one side or the other, you never know which
    if (mods.includes('zickzack') && e.state === 'chase' && gap > 1.5 && this.modReady(e, 'zickhop', MOD.zickHopCd)) {
      const s = this.rnd() < 0.5 ? -1 : 1, ux = (prey.x - e.x) / (pd || 1), uz = (prey.z - e.z) / (pd || 1), k = MOD.zickHop * 0.6 * this.kn;
      e.kx += -uz * s * k; e.kz += ux * s * k;
    }
  }

  /** a new enemy. `own`: a ready copy of the species (a helper from split / call: fewer life and blow, smaller, no experience, no changes);
   * `mini`: it is such a helper (gives nothing, counts for nothing); `tune`: its own values on top of the species (a guardian, a mutated
   * enemy – NOT a helper); `variant`: fixed (a helper keeps its parent's); `wave`: missing = the running one */
  private spawn(sp: Species, x: number, z: number, level: number, group: number, o: { aggro?: boolean; dummy?: boolean; own?: SpeciesDef; mini?: boolean; variant?: VariantId | null; tune?: Tune; unique?: Enemy['unique']; wave?: number } = {}): Enemy {
    this.seenKinds.add(sp);
    const dummy = !!o.dummy;
    const def = o.own ?? (o.tune ? this.tuned(sp, o.tune) : SPECIES[sp]);
    const fixed = o.variant !== undefined ? o.variant : o.tune?.variant;
    // ghosts of the encore are plain
    const vset = def.variant ?? '', v = dummy ? null : fixed !== undefined ? fixed : this.pickVariant(def);
    const hp = this.maxOf({ def, level, variant: v });
    const e: Enemy = { id: this.nextId++, sp, def, level, x, z, yaw: this.rnd() * TAU, hp, max: hp, r: this.radiusOf({ def }), alive: true, dummy, state: 'idle', t: this.rnd(), cd: 0.6 + this.rnd(), healCd: 2, aggro: o.aggro ?? !dummy, group, hx: x, hz: z, kx: 0, kz: 0, born: this.time, speedNow: 0, side: this.rnd() < 0.5 ? -1 : 1, mini: !!o.mini, rage: false, called: false, jumpCd: 0, stare: 0, hypCd: MOD.hypFirst, sure: false, variant: v, vset, wave: dummy ? -1 : o.wave ?? this.wave };
    if (o.tune) e.tune = o.tune;
    if (o.unique) e.unique = { ...o.unique };
    this.enemies.push(e);
    return e;
  }

  /** the workshop changed a species: living enemies follow (their `def` is the live table, so damage already does) –
   * Life is rescaled to the new base and keeps its share (a half-dead beetle stays half-dead). */
  refitEnemies() {
    for (const e of this.enemies) {
      if (!e.alive || e.boss) continue;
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
    const here = this.enemies.filter(e => activeWaveFoe(e) && !e.boss && !e.brood && !e.add).length
      + this.spawnQueue.filter(q => !q.brood).length;
    if (this.stationRun && this.station) {
      const R = this.stationRun, st = this.station;
      const later = R.schritte.slice(R.i + 1).reduce((n, s) => n + (s.art === 'welle' ? welleGegnerAnzahl(st, s.nr) : 0), 0);
      return here + later;
    }
    if (this.ablauf) {
      const A = this.ablauf, later = A.schritte.slice(A.i + 1).reduce((n, s) => n + schrittGroesse(s), 0);
      return here + later;
    }
    const per = this.mapDef.finale.swarm.length;
    const later = this.swarmed ? this.swarmLeft * per : this.mapDef.stages.slice(this.stage + 1).reduce((n, s) => n + stageSize(s), 0) + per * this.swarmWaves;
    // the boss and its brood count by themselves (`Sim.boss`): not in `remaining`, `total`, `kills`
    return here + later;
  }
  /** all enemies of the run: every stage, the finale and what came on top (`extra`) */
  get total() {
    if (this.stationRun && this.station) return stationGesamtGegner(this.station) + this.extra;
    if (this.ablauf) return this.ablauf.schritte.reduce((n, s) => n + schrittGroesse(s), 0) + this.extra;
    return this.mapDef.stages.reduce((n, s) => n + stageSize(s), 0) + this.mapDef.finale.swarm.length * this.swarmWaves + this.extra; }
  get xpNeed() { return this.savedThreshold?.level === this.level ? this.savedThreshold.need : xpFuerLevel(this.level); }
  /** Gespräch 14: Charakterstand für die nächste Station desselben Planeten-Runs */
  erfahrungStand() { return { level: this.level, xp: this.xp, gesamt: kumulierteXp(this.level, currentErfahrung()) + this.xp, levelups: this.level - 1 }; }
  has(p: PartId) { return this.parts.has(p); }
  /** Overnight 01: eigene Teile und für diesen Kampf geliehene (Bö/Spiegler) zählen fürs Kampfverhalten */
  private hatTeil(p: PartId) { return this.parts.has(p) || this.ovLeih.has(p); }
  lvl(p: PartId) { return this.parts.get(p) ?? this.ovLeih.get(p) ?? 0; }
  /** Overnight 01: Anteil des Haupt-Blobs am Maximalleben (0–1) für die Schwellen der NPC-Wirkungen */
  private mainHpAnteil() { const m = this.main; return m && m.max > 0 ? m.hp / m.max : 0; }
  /** Overnight 01: Startschild aus einer Begegnung (z. B. Rußberts Startschutz), nutzt den vorhandenen Schild */
  ovStartSchild(pct: number, dauer: number) {
    const m = this.main; if (!m) return;
    const amount = Math.max(1, Math.round(m.max * Math.max(0, Math.min(100, pct)) / 100));
    this.held.shield = this.held.shieldMax = amount; this.held.shieldT = Math.max(0, dauer);
    this.emit({ e: 'shield', state: 'an', who: m.id, amount, left: amount, max: amount });
  }
  /** Overnight 01 (Molli): ein kostenloses Neu-Ziehen der Mutationskarten verbrauchen */
  verbraucheOvMolliNeu(): boolean { if ((this.ov.molliNeu ?? 0) <= 0) return false; this.ov.molliNeu = (this.ov.molliNeu ?? 0) - 1; return true; }
  get flying() { return this.has('fluegel') || this.has('schimmerfluegel'); }

  /** the fight values now (Gespräch 10: the hero's, src/game/heldenkampf.ts `heroValues`): life, `schaden` = the mutations' base damage,
   * `tempo` = attack speed factor, `vert` = flat defence, `krit`, `bew` = walking speed (m/s), and the hero's STR / INT / AGI / mana */
  stats() {
    const v = this.held.values();
    // Gespräch 2: die passiven neuen Mutationen und Artefakte stecken schon in `held.values()` (src/game/heldenkampf.ts)
    return { leben: this.main.max, schaden: v.partBase, tempo: v.atk * (this.skill ? this.skill.tempoFaktor(this.main) : 1) * ovAngriffTempoFaktor(this.ov, this.time), vert: v.armour, krit: v.crit, kritMul: v.critMul, bew: v.speed, str: v.str, int: v.int, agi: v.agi, mana: v.mana };
  }

  /** the wait of a part; 'tackle' = the hero's primary attack (its interval) */
  cooldownOf(p: PartId) { return (p === 'tackle' ? this.hero.primary.interval : PARTS[p].cd) / this.stats().tempo * this.zeitK * (this.skill ? this.skill.mutationsTempo(p) : 1); }

  // ---------------------------------------------------------------- Gespräch 10: the hero's special (src/game/heldenkampf.ts)
  /** the special by button: false when mana is short, it still cools down, the blob is down, the level-up choice is open, the show runs,
   * the run is over, it is still going on – or (Barrage) there is nobody to shoot at */
  useSpecial(): boolean { return this.held.useSpecial(); }
  get mana() { return this.held.mana; }
  get manaMax() { return this.held.manaMax; }
  /** seconds until the special can come again / its full wait */
  get specialCd() { return this.held.specialCd; }
  get specialCdMax() { return this.held.specialCdMax; }
  get specialReady() { return this.held.ready; }
  /** BORK's shield: points left, points it had when built, seconds until it falls */
  get shield() { return this.held.shield; }
  get shieldMax() { return this.held.shieldMax; }
  get shieldLeft() { return this.held.shieldT; }

  private ovSiegFertig = false;
  private emit(ev: Ev) {
    if (ev.e === 'win' && !this.ovSiegFertig) { this.ovSiegFertig = true; ovBeiSieg(this); }
    if (ev.e === 'levelup' && (this.ablauf || this.stationRun)) this.levelups[this.stufe - 1] = (this.levelups[this.stufe - 1] ?? 0) + 1;
    if (ev.e === 'heal' && !this.heilEigen) this.bilanz.geheilt += Math.max(0, ev.amount);
    if (ev.e === 'shield' && (ev.state === 'treffer' || ev.state === 'zerbrochen')) this.bilanz.schild += Math.max(0, ev.amount);
    if (!this.encore) this.messung.event(ev);
    this.events.push(ev);
  }

  // ---------------------------------------------------------------- player nudges
  /** Gespräch 8, Schritt 3: find a secret of the map – once per run. `who` = the blob that walked over it (its life is healed), `tapped` =
   * the player tapped it (never an invisible one; the main blob gets the life). true = found now. Draws no dice. */
  findSecret(id: string, who = this.main.id, tapped = false): boolean {
    const s = this.secrets.find((v) => v.id === id);
    if (!s || s.found || this.over || this.encore) return false;
    if (tapped && s.def.sichtbarkeit === 'unsichtbar') return false;
    s.found = true;
    const d = s.def;
    let menge = 0;
    switch (d.belohnung) {
      case 'erfahrung': {
        // Gespräch 14: Charaktererfahrung gibt es nur für besiegte UMAs – Geheimnisse (Gegenstände) geben keine EP mehr.
        menge = 0;
        break;
      }
      case 'heilung': {
        const b = this.blobs.find((v) => v.id === who && v.alive) ?? this.main;
        const got = Math.max(0, Math.min(Math.round(d.menge), b.max - b.hp));
        b.hp += got;
        this.messung.heilung('Geheimnis', Math.round(d.menge), got, !b.main);
        this.bilanz.geheilt += got;
        if (got > 0) this.skill?.geheilt();
        menge = Math.round(got);
        break;
      }
      case 'artefakt': this.pendingArtefact.push({ a: d.artefakt, t: 0.9 }); break;
      case 'kristalle': menge = Math.max(0, Math.round(d.menge)); this.secretCrystals += menge; break;
      default: break;
    }
    this.emit({ e: 'secret', id, who, x: s.x, z: s.z, tapped, text: d.text, belohnung: d.belohnung, menge, ...(d.belohnung === 'artefakt' ? { artefakt: d.artefakt } : {}) });
    return true;
  }

  /** every step: a blob (or a split one) that comes within `SECRET_REACH` of a secret finds it */
  private secretStep() {
    for (const s of this.secrets) {
      if (s.found) continue;
      for (const b of this.blobs) {
        if (b.alive && Math.hypot(b.x - s.x, b.z - s.z) <= SECRET_REACH) { this.findSecret(s.id, b.id); break; }
      }
    }
  }

  /** a present from the world: some life back for the main blob */
  gift(amount: number) {
    const b = this.main;
    const got = Math.max(0, Math.min(amount, b.max - b.hp));
    b.hp += got;
    this.messung.heilung('Geschenk', amount, got, !b.main);
    this.bilanz.geheilt += got;
    if (got > 0) this.skill?.geheilt();
    this.skill?.ueberschuss(b, Math.max(0, amount - got));
    return Math.round(got);
  }

  /** Heilung: jeder Held hat sie – gibt `heal` Leben (Werk 50), stillt Gift und Blutung, wartet danach `healCd` (Werk 30 s) */
  private heilBereit() { return this.healCd <= 0 && !this.over && !this.encore; }
  heal() {
    if (!this.heilBereit()) return false;
    const hv = this.held.values();
    const knapp = this.blobs.some((b) => b.alive && b.hp / b.max <= 0.45);
    for (const b of this.blobs) {
      if (!b.alive) continue;
      const amount = hv.heal, vor = b.hp;
      b.hp = Math.min(b.max, b.hp + amount);
      this.messung.heilung('Heilknopf', amount, b.hp - vor, !b.main);
      this.bilanz.geheilt += Math.max(0, b.hp - vor);
      this.skill?.ueberschuss(b, Math.max(0, amount - (b.hp - vor)));
      b.giftVon = b.blutVon = undefined;
      if (b.poison > 0) this.messung.status('Gift entfernt');
      if (b.bleed > 0) this.messung.status('Blutung gestillt');
      b.poison = 0; b.poisonAcc = 0;
      b.bleed = 0; b.bleedN = 0; b.bleedAcc = 0;
      this.heilEigen = true;
      this.emit({ e: 'heal', who: b.id, amount });
      this.heilEigen = false;
    }
    this.skill?.geheilt();
    this.zielDaten.heilungen++;
    if (this.boss?.state === 'kampf') this.zielDaten.bossHeilungen++;
    this.healCd = hv.healCd * this.zeitK;
    this.healCount++;
    if (knapp) { this.healedLow = true; this.healLowCount++; }
    return true;
  }

  split() {
    if (!this.blob.abilities.split || this.splitCd > 0 || this.splitLeft > 0 || this.over || this.encore) return false;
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
    this.splitLeft = this.blob.abilities.splitTime;
    this.usedSplit = true;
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
    this.splitCd = this.blob.abilities.splitCd * this.zeitK;
    this.emit({ e: 'merge', into: keep.id, gone });
  }

  setCommand(c: Command) { this.command = c; this.focus = 0; for (const b of this.blobs) b.goalId = 0; }
  setFocus(id: number) {
    const e = this.enemies.find((v) => v.id === id && v.alive);
    if (!e) return;
    this.focus = id; if (!e.poi) e.aggro = true;
    this.emit({ e: 'command', id });
  }

  // ---------------------------------------------------------------- choices
  /** Monsterarten, die in den kommenden/ersten Wellen dieses Laufs vorkommen (und bereits besiegte) – nur ihre Mutationen werden angeboten. */
  private wellenArten(): Set<Species> {
    const out = new Set<Species>();
    for (const sp of this.killedKinds) out.add(sp);
    if (this.stationRun && this.station) {
      for (const g of this.station.gegner) { const sp = GEGNER_TYPEN[g.typ]?.sp; if (sp) out.add(sp); }
      for (const w of this.station.wellenInhalte ?? []) for (const g of w.gegner) { const sp = GEGNER_TYPEN[g.typ]?.sp; if (sp) out.add(sp); }
    } else {
      for (const st of this.mapDef.stages.slice(this.stage)) {
        for (const gr of st.groups) for (const sp of gr.list) out.add(sp);
        for (const gd of st.guardians) if (gd?.sp) out.add(gd.sp);
      }
      for (const sp of this.mapDef.finale.swarm) out.add(sp);
      for (const e of this.enemies) if (e.alive && !e.dummy && !e.mini && !e.boss) out.add(e.sp);
    }
    return out;
  }
  /** die Mutationen, die Monster dieses Laufs tatsächlich besitzen */
  allowedMutations(): Set<PartId> {
    const allowed = new Set<PartId>();
    for (const sp of this.wellenArten()) for (const p of MONSTER_MUTATIONEN[sp] ?? []) allowed.add(p);
    // Overnight 01: die Set-Mutationen des Planeten gibt es nur auf ihren beiden Quellenstationen (Station 2/3)
    const quelle = this.station ? overnightSetFuerStation(this.station.id) : null;
    if (quelle) for (const p of quelle.teile) { if (PARTS[p as PartId]) allowed.add(p as PartId); }
    return allowed;
  }
  offers(): Offer[] {
    // Phase 3: a level-up offers three different values (src/game/ablauf.ts `attrAngebot`)
    if (this.ablauf || this.stationRun) return attrAngebot(this.rnd).map((attr) => ({ kind: 'attr', attr }));
    const pick = <T>(list: T[]) => list.splice(Math.floor(this.rnd() * list.length), 1)[0];
    const allowed = this.allowedMutations();
    const fresh = (Object.keys(PARTS) as PartId[]).filter((p) => p !== 'tackle' && allowed.has(p) && !this.has(p) && !this.slotTaken(p));
    const known = fresh.filter((p) => !!PARTS[p].from && this.killedKinds.has(PARTS[p].from!));
    const rest = fresh.filter((p) => !known.includes(p));
    const ups: Offer[] = [...this.parts].filter(([, l]) => l < 3).map(([part, l]) => ({ kind: 'stufe', part, to: l + 1 }));
    const perks: Offer[] = (['leben', 'kraft', 'krit', 'tempo'] as PerkId[]).map((perk) => ({ kind: 'wert', perk }));
    const out: Offer[] = [];
    // Auftrag 004: the very first new part (only the Tackle so far) is one that attacks – a level-up should always feel like a step
    // forward; the later cards of the legacy offer (no run script) stay mixed, and `wahlOffers` of the run offers every mutation anyway
    const newOne = () => {
      const l = known.length ? known : rest;
      if (!l.length) return false;
      let idx = Math.floor(this.rnd() * l.length);
      if (this.parts.size === 1) {
        const atk = l.map((p, i) => (PARTS[p].power > 0 ? i : -1)).filter((i) => i >= 0);
        if (atk.length) idx = atk[Math.floor(this.rnd() * atk.length)];
      }
      out.push({ kind: 'neu', part: l.splice(idx, 1)[0] }); return true;
    };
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

  /** Auftrag 004: is the place of `p` already taken by another mutation the blob owns? (`tackle` has no place) */
  private slotTaken(p: PartId): boolean {
    const slot = PARTS[p].slot;
    if (!slot) return false;
    for (const q of this.parts.keys()) if (q !== p && PARTS[q].slot === slot) return !(this.skill?.slotErlaubt(p) ?? false);
    return false;
  }
  /** Phase 3: the cards of the open choice – 'mutation': three new mutations on free slots (first those of kinds already beaten); fewer
   * than three new ones → upgrades of the blob's own mutations fill up. 'verbesserung': one level up for a part the blob has (mutations
   * first, then its primary attack), at most three. Empty: nothing to choose (`skipWahl`) */
  wahlOffers(): Offer[] {
    if (this.wahl === 'mutation') {
      const erlaubt = this.station?.mutationen;
      const allowed = this.allowedMutations();
      const fresh = (Object.keys(PARTS) as PartId[]).filter((p) => p !== 'tackle' && allowed.has(p) && (!erlaubt || erlaubt.includes(p)) && !this.has(p) && !this.slotTaken(p));
      const known = fresh.filter((p) => !!PARTS[p].from && this.killedKinds.has(PARTS[p].from!)), rest = fresh.filter((p) => !known.includes(p));
      const out: Offer[] = [];
      for (const l of [known, rest]) while (out.length < 3 && l.length) out.push({ kind: 'neu', part: l.splice(Math.floor(this.rnd() * l.length), 1)[0] });
      if (out.length < 3) {
        const ups = [...this.parts].filter(([, l]) => l < 3).sort(([a], [b]) => Number(a === 'tackle') - Number(b === 'tackle'));
        for (const [part, l] of ups) { if (out.length >= 3) break; out.push({ kind: 'stufe', part, to: l + 1 }); }
      }
      return out;
    }
    if (this.wahl === 'verbesserung') {
      const own = [...this.parts].filter(([, l]) => l < 3).sort(([a], [b]) => Number(a === 'tackle') - Number(b === 'tackle'));
      // Genmanipulation: nach dem Neuwürfeln rückt die Liste weiter (andere drei Karten, wenn es mehr als drei gibt)
      if (this.neuRotation > 0 && own.length > 1) own.push(...own.splice(0, this.neuRotation % own.length));
      return own.slice(0, 3).map(([part, l]) => ({ kind: 'stufe', part, to: l + 1 }));
    }
    return [];
  }
  /** Phase 3: the open choice goes without a card (there was nothing to offer) */
  skipWahl() { this.wahl = null; }
  /** Gespräch 6 Genmanipulation: einmal pro Run die Verbesserungs-Karten neu mischen (andere Auswahl/Reihenfolge) */
  neuWuerfeln(): boolean {
    if (this.wahl !== 'verbesserung' || !this.skill || !this.skill.neuWuerfeln()) return false;
    this.neuRotation++;
    this.emit({ e: 'wahl', art: 'verbesserung' });
    return true;
  }

  choose(o: Offer) {
    // Phase 3: a mutation / upgrade card ends the open choice; every other card uses up one waiting level-up
    if ((this.ablauf || this.stationRun) && o.kind !== 'attr' && this.wahl) this.wahl = null;
    else this.pending = Math.max(0, this.pending - 1);
    if (o.kind === 'neu') {
      // Auftrag 004: at most one mutation per slot – a new one in a taken slot replaces the old one (player offers never do that).
      // Gespräch 6 Chimera: zwei kompatible Angriffs-Mutationen im selben Bereich bleiben nebeneinander (die zweite mit 40 %).
      const slot = PARTS[o.part].slot;
      if (slot) {
        const belegt = [...this.parts.keys()].filter((q) => q !== o.part && PARTS[q].slot === slot);
        if (belegt.length && this.skill?.slotErlaubt(o.part)) this.skill.merkeZweitTeil(o.part);
        else for (const q of belegt) this.parts.delete(q);
      }
      this.parts.set(o.part, 1);
      this.partWahl.push({ part: o.part, art: 'neu', to: 1 });
      this.skill?.beiNeuerMutation(o.part);
    } else if (o.kind === 'stufe') {
      this.parts.set(o.part, o.to);
      this.partWahl.push({ part: o.part, art: 'stufe', to: o.to });
    }
    else if (o.kind === 'attr') {
      // the new value counts at once; then one random value on top (Auftrag 003: weighted by the choices so far, this one included)
      this.gewaehlt[o.attr]++;
      this.attrPlus(o.attr);
      const z = zufallsWert(this.rnd, this.gewaehlt);
      this.attrPlus(z);
      this.zufaelle.push(z);
    } else {
      this.perks[o.perk]++;
      if (o.perk === 'leben') for (const b of this.blobs) {
        if (this.testWurf) this.bilanz.geheilt += Math.max(0, b.max - b.hp);
        this.messung.heilung('Lebensbonus', b.max - b.hp, b.max - b.hp, !b.main);
        b.max += PERK_HERO.leben; b.hp = b.max;
      }
    }
    if (!this.testWurf) pruefeTheorie(this);
    for (const b of this.blobs) {
      const menge = Math.round(b.max * 0.15), vor = b.hp;
      b.hp = Math.min(b.max, b.hp + menge);
      this.messung.heilung('Aufstieg', menge, b.hp - vor, !b.main);
      if (this.testWurf) this.bilanz.geheilt += Math.max(0, b.hp - vor);
      this.skill?.ueberschuss(b, Math.max(0, menge - (b.hp - vor)));
    }
  }

  /** one more step of a value (a card or the random gift): it counts at once; life and mana grow by what was added */
  private attrPlus(id: AttrId) {
    const before = this.held.values();
    this.boni[id]++;
    const after = this.held.values();
    if (id === 'hp') for (const b of this.blobs) { b.max += after.hp - before.hp; b.hp += after.hp - before.hp; }
    if (id === 'mana') this.held.mana = Math.min(after.mana, this.held.mana + after.mana - before.mana);
  }

  /** a short show of what was just grown: echo dummies appear around the blob */
  startEncore(part: PartId) {
    const b = this.main;
    this.held.beforeEncore();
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
    for (const f of this.blobs) f.aim = null;
    this.emit({ e: 'encoreEnd' });
  }

  // ---------------------------------------------------------------- damage
  private strikeDamage(part: PartId, b: Fighter) {
    const s = this.stats();
    const crit = this.rnd() < s.krit;
    const split = this.splitLeft > 0 && b ? COMBAT.splitShare : 1;
    // Auftrag 004: Sprungfüße treffen mit Flügeln 25 % härter (named synergy on both cards)
    const pair = part === 'sprungfuesse' && this.has('fluegel') ? 1 + MUTATION_WERTE.sprungfuesse.fluegelBonus : 1;
    // Gespräch 2: die neuen Mutationen nennen eine Synergie – liegt der Partner-Teil daneben, trifft dieser Teil härter
    const mit = PARTS[part].synergieMit;
    const syn = mit && this.has(mit) ? 1 + (PARTS[part].synergieBonus ?? 0.25) : 1;
    const dmg = s.schaden * PARTS[part].power * (1 + 0.45 * (this.lvl(part) - 1)) * split * pair * syn * (crit ? s.kritMul : 1) * (0.9 + this.rnd() * 0.2) * dmgFactor(this.blob, b.hp / b.max);
    return { dmg: Math.max(1, Math.round(dmg)), crit };
  }

  /** Also for environmental damage, which must respect death guards and boss phases without triggering player attacks. */
  private enemyLifeLoss(e: Enemy, dmg: number, real: number) {
    e.hp -= dmg;
    // unbeugsam: the first blow that would end it leaves it standing with 1 life (the boss too: one blow before its phases end it)
    if (e.hp <= 0 && !e.spared && this.modOn(e, 'unbeugsam')) {
      e.hp = 1; e.spared = true; e.guard = MOD.unbeugGuard;
      this.emit({ e: 'mod', mod: 'unbeugsam', id: e.id, x: e.x, z: e.z });
    }
    if (e.boss && this.boss) {
      this.boss.stats.taken += real;
      // it dies only in its last phase: a blow that would end it sooner starts the next one (every phase is reached)
      if (e.hp <= 0 && this.boss.phase + 1 < this.boss.of) { e.hp = Math.max(1, Math.round(e.max * BOSS_TIMES.REST)); this.bossEnterPhase(e, this.boss.phase + 1, true); }
    }
  }

  private hurtEnemy(e: Enemy, dmg: number, crit: boolean, from: HitSource, fromX: number, fromZ: number, knock: number, quelle?: Sonderquelle) {
    // Gespräch 10: once the blob is down nothing hurts an enemy any more (a shot still in the air in that step would count a kill after the end)
    if (!e.alive || this.over === 'lose') return;
    const source = tableSource(from), hero = isHeroSource(from) ? from : undefined;
    const d = Math.hypot(e.x - fromX, e.z - fromZ) || 1;
    const dx = (e.x - fromX) / d, dz = (e.z - fromZ) / d;
    // Gespräch 2: neue Artefakte (Magnetbolzen / Diamantnadel: Zusatzschaden je Treffer) und stärkerer Rückstoß
    if (dmg > 0) { const zusatz = this.artSumme('biss'); if (zusatz > 0) dmg += Math.round(zusatz); }
    if (dmg > 0 && !e.dummy) { const ovF = ovSchadenFaktor(this.ov, this.mainHpAnteil()); if (ovF !== 1) dmg = Math.max(1, Math.round(dmg * ovF)); }
    const schubK = 1 + this.artSumme('schub') + this.passivSumme('knock');
    if (schubK !== 1) knock *= schubK;
    if (this.skill && !e.dummy && dmg > 0) dmg = this.skill.schadenVorher(e, dmg, crit, from, hero);
    let verstaerkt = false;
    if (this.has('schimmerfuehler') && !e.dummy && (source === 'sporen' || source === 'schimmerbeine' || source === 'dornenpanzer' || source === 'klettfuesse')) {
      const st = Math.min(2, Math.max(0, Math.round(this.lvl('schimmerfuehler')) - 1));
      const vor = dmg;
      dmg = Math.max(1, Math.round(dmg * (1 + MUTATION_WERTE.schimmerfuehler.bonus[st] * Math.max(0, 1 - e.hp / Math.max(1, e.max)))));
      verstaerkt = dmg > vor;
    }
    let heavy = e.sp === 'panzer' ? 0.45 : 1;
    e.aggro = true;
    if (e.boss) {
      // the boss: no damage while it changes (or is not quite there), the shield holds off its share; it is heavy
      const B = this.boss;
      if (!B || B.state !== 'kampf' || B.wandel > 0) { this.bossBlock(e); return; }
      if (B.shield > 0) { dmg = Math.max(1, Math.round(dmg * (1 - B.block))); this.bossBlock(e); }
      heavy *= BOSS_MOVES.knock;
    }
    if (!e.dummy) {
      // flügelchen: every fourth blow goes wide
      if (this.modOn(e, 'fluegelchen') && this.rnd() < MOD.dodge) { this.emit({ e: 'mod', mod: 'fluegelchen', id: e.id, x: e.x, z: e.z }); return; }
      // Gespräch 5 – unbeugsam: right after the blow it survived nothing gets through; schattenschleier: veiled, every second blow misses
      if ((e.guard ?? 0) > 0 || ((e.veil ?? 0) > 0 && this.modOn(e, 'schleier') && this.rnd() < MOD.schleierDodge)) { this.emit({ e: 'miss', x: e.x, z: e.z }); return; }
      // zickzack-beine: one blow every few seconds goes into thin air – it hops aside (the other way each time)
      if (this.modOn(e, 'zickzack') && this.modReady(e, 'zickzack', MOD.zickCd)) {
        e.side = -e.side;
        e.kx += -dz * e.side * MOD.zickHop * this.kn; e.kz += dx * e.side * MOD.zickHop * this.kn;
        this.emit({ e: 'mod', mod: 'zickzack', id: e.id, x: e.x, z: e.z });
        return;
      }
      // helm: from the front (the way it looks) half-way blocked, from the side a little
      if (this.modOn(e, 'helm')) {
        const front = (Math.sin(e.yaw) * -dx + Math.cos(e.yaw) * -dz) > 0.2;
        dmg = Math.max(1, Math.round(dmg * (front ? MOD.helmFront : MOD.helmSide)));
        if (front) this.emit({ e: 'mod', mod: 'helm', id: e.id, x: e.x, z: e.z });
      }
      // dicke haut: every blow loses a little
      if (this.modOn(e, 'dickhaut')) dmg = Math.max(1, dmg - MOD.skin);
      // schwabbelleib: a cushion takes half of the blow (they grow back in enemyStep)
      if (this.modOn(e, 'schwabbel') && (e.pads ?? MOD.wabbelPads) > 0) {
        e.pads = (e.pads ?? MOD.wabbelPads) - 1;
        dmg = Math.max(1, Math.round(dmg * MOD.wabbelShare));
        this.emit({ e: 'mod', mod: 'schwabbel', id: e.id, x: e.x, z: e.z });
      }
    }
    // saugfüße: stands fast; schwabbelleib: the push sinks into the jelly
    const grip = this.modOn(e, 'saugfuesse') ? 0 : this.modOn(e, 'schwabbel') ? MOD.wabbelKnock : 1;
    e.kx += dx * knock * heavy * grip * this.kn; e.kz += dz * knock * heavy * grip * this.kn;
    if (!e.dummy) {
      this.quiet = 0;
      const real = Math.min(dmg, e.hp);
      this.messung.schaden(from, real, dmg, quelle);
      if (verstaerkt) this.messung.wirkung('schimmerfuehler').verstaerkt++;
      this.damage[source] = (this.damage[source] ?? 0) + real;
      if (hero) this.heroDamage[hero] = (this.heroDamage[hero] ?? 0) + real;
      // Gespräch 7: the strongest blow (the first one keeps a tie)
      if (dmg > (this.topHit?.dmg ?? 0)) this.topHit = hero ? { dmg, source, hero, crit } : { dmg, source, crit };
      this.enemyLifeLoss(e, dmg, real);
      for (const o of this.enemies) if (o.group === e.group && o.group >= 0) o.aggro = true;
    }
    this.emit(hero ? { e: 'hit', id: e.id, x: e.x, z: e.z, amount: dmg, crit, source, dx, dz, dummy: e.dummy, hero } : { e: 'hit', id: e.id, x: e.x, z: e.z, amount: dmg, crit, source, dx, dz, dummy: e.dummy });
    // the blow that ends it counts first (Gespräch 10: before, thorns could fell the blob in the same blow and the kill came after 'lose')
    if (e.hp <= 0) this.kill(e);
    if (this.skill && !e.dummy) this.skill.treffer(e, dmg, crit, from, hero);
    // stacheln: the one who hits from close by gets a part of it back (PIP's shots are not close by; UMA's slam is)
    const contact = hero ? hero === 'slam' : CONTACT.has(source);
    if (!e.dummy && !this.over && contact && this.modOn(e, 'stacheln')) {
      let near: Fighter | null = null, nd = 1e9;
      for (const b of this.blobs) { const bd = Math.hypot(b.x - e.x, b.z - e.z) - b.r - e.r; if (b.alive && bd < nd) { nd = bd; near = b; } }
      if (near && nd < 1.6) {
        this.emit({ e: 'mod', mod: 'stacheln', id: e.id, x: e.x, z: e.z });
        this.hurtBlob(near, Math.max(1, dmg * MOD.thorns), e.x, e.z, e.id, 'effekt', 'Stacheln');
      }
    }
    // Gespräch 5 – elektrohaut: the one who hits it from close by gets a shock (a part of its own blow, not of yours) and twitches slow
    if (!e.dummy && !this.over && contact && this.modOn(e, 'elektro') && (e.modCd?.elektro ?? 0) <= 0) {
      let near: Fighter | null = null, nd = 1e9;
      for (const b of this.blobs) { const bd = Math.hypot(b.x - e.x, b.z - e.z) - b.r - e.r; if (b.alive && bd < nd) { nd = bd; near = b; } }
      if (near && nd < 1.6) {
        (e.modCd ??= {}).elektro = MOD.elektroCd;
        this.emit({ e: 'mod', mod: 'elektro', id: e.id, x: e.x, z: e.z });
        this.hurtBlob(near, Math.max(MOD.elektroMin, this.blowOf(e) * MOD.elektroShare), e.x, e.z, e.id, 'effekt', 'Elektrohaut');
        if (near.alive) { near.slow = Math.max(near.slow, MOD.elektroSlow); this.emit({ e: 'afflict', who: near.id, kind: 'saugnapf' }); }
      }
    }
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
    if (e.unique?.elite === true || e.variant === 'elite') {
      if (this.planet && this.night > 0.5) this.zielDaten.eliteNacht++; else this.zielDaten.eliteTag++;
    }
    if (e.boss) {
      const b = this.blobs.find((v) => v.main && v.alive) ?? this.main;
      const hpPct = b && b.max > 0 ? Math.max(0, Math.min(100, Math.round((b.hp / b.max) * 1000) / 10)) : 0;
      const came = this.boss?.stats.came ?? this.time;
      this.zielDaten.bossKampfzeit = Math.max(0, this.time - came);
      this.zielDaten.bossHpPct = hpPct;
      this.zielDaten.minStationHpPct = Math.min(this.zielDaten.minStationHpPct, hpPct);
      this.zielDaten.artefakteBoss = this.artefacts.size;
      this.zielDaten.mutationenBoss = Math.max(0, [...this.parts.keys()].filter((p) => p !== 'tackle').length);
      this.zielDaten.bossPhase = this.boss?.phase ?? 0;
    }
    // helpers (split / call) give nothing: no experience, no DNA, no count
    // the boss and its brood count by themselves (`Sim.boss`), not among the enemies of the level (the brood still gives experience)
    if (!e.mini && !e.boss && !e.brood && !e.add) { this.kills++; if (e.poi) this.poiKills++; this.killedKinds.add(e.sp); }
    this.skill?.beiTod(e);
    // Gespräch 14: Charakter-XP nur für besiegte UMAs – je Art/Klasse fest, ohne Skalierung mit dem Spielerlevel; Multiplikatoren
    // (global, Planet, Station, Schwierigkeitsgrad) und der Evolutionswert „Erfahrung“ wirken darauf; beschworene Helfer geben keine EP.
    const erfCfg = currentErfahrung();
    const xp = xpFuerGegner(e.sp, {
      typ: e.tune?.typ, elite: e.variant === 'elite' || e.unique?.elite === true, boss: e.boss === true,
      lead: e.unique?.lead === true, mini: e.mini, brood: e.brood, add: e.add, herr: e.herr !== undefined,
      bossXp: e.boss ? e.def.xp : undefined, evoEp: this.evo ? this.held.values().ep : 1, level: e.level,
    }, erfCfg, { planet: this.planet.id, stationId: this.station?.id, grad: this.runProgress?.grad ?? this.startWahl?.grad ?? 'mittel' });
    // Runde 3, Phase 2/3: DNA from the one table (src/game/dna.ts); helpers, the summoner's and the boss's brood give none
    const { quelle, dna } = dnaFuerGegner(e);
    if (quelle) { const q = this.dnaQuellen[quelle] ??= { n: 0, dna: 0 }; q.n++; q.dna += dna; }
    this.dna += dna;
    this.xp += xp;
    this.dnaGained += dna;
    this.xpGained += xp;
    if (this.focus === e.id) this.focus = 0;
    this.emit(e.unique ? { e: 'kill', id: e.id, sp: e.sp, x: e.x, z: e.z, xp, dna, unique: e.unique.name, ...(e.unique.lead ? { lead: true } : {}), ...(e.unique.elite ? { elite: true } : {}), ...(e.unique.set ? { set: e.unique.set.colour } : {}) } : e.boss ? { e: 'kill', id: e.id, sp: e.sp, x: e.x, z: e.z, xp, dna, boss: true } : (e.brood || e.add) ? { e: 'kill', id: e.id, sp: e.sp, x: e.x, z: e.z, xp, dna, brood: true } : { e: 'kill', id: e.id, sp: e.sp, x: e.x, z: e.z, xp, dna });
    while (this.level < MAX_LEVEL && this.xp >= this.xpNeed) {
      this.xp -= this.xpNeed; this.level++; this.pending++;
      this.emit({ e: 'levelup', level: this.level });
    }
    if (this.artefacts.has('glut')) {
      this.emit({ e: 'burst', x: e.x, z: e.z, foe: false, r: 2.2 });
      for (const o of this.enemies) if (o.alive && !o.dummy && Math.hypot(o.x - e.x, o.z - e.z) < 2.2 + o.r) this.hurtEnemy(o, this.artDmg('glut', 14), false, 'glut', e.x, e.z, 4);
    }
    // Gespräch 2: neue Artefakte – Explosion im Tod (Gasblüte) und Heilung im Tod (Dämmerglas, Echopfad)
    if (this.artHat('glutn')) {
      const r = 2.6, d = Math.max(1, Math.round(this.artSumme('glutn')));
      this.emit({ e: 'burst', x: e.x, z: e.z, foe: false, r });
      for (const o of [...this.enemies]) if (o.alive && !o.dummy && o !== e && Math.hypot(o.x - e.x, o.z - e.z) < r + o.r) this.hurtEnemy(o, d, false, 'glut', e.x, e.z, 3, 'Artefakt-Explosion');
    }
    const segen = this.artSumme('segen');
    if (segen > 0 && this.main.alive && !this.over) {
      const vor = this.main.hp;
      this.main.hp = Math.min(this.main.max, this.main.hp + Math.max(1, Math.round(segen)));
      this.messung.heilung('Artefakt', Math.max(1, Math.round(segen)), this.main.hp - vor);
      this.bilanz.geheilt += Math.max(0, this.main.hp - vor);
    }
    if (e.boss) this.bossDown(e, true);
    if (e.mini || e.dummy) return;
    if (this.modOn(e, 'explosion')) {
      // explodiert: the bang hurts the blobs close by (not the other beetles)
      const dmg = Math.max(3, e.def.dmg * DMG_BY_LEVEL[e.level] * MOD.boom * this.planet.schwierigkeit.schaden);
      this.emit({ e: 'mod', mod: 'explosion', id: e.id, x: e.x, z: e.z });
      this.emit({ e: 'burst', x: e.x, z: e.z, foe: true, r: MOD.boomR });
      for (const b of [...this.blobs]) if (b.alive && Math.hypot(b.x - e.x, b.z - e.z) < MOD.boomR + b.r) this.hurtBlob(b, dmg, e.x, e.z, e.id, 'effekt', 'Explosion');
    }
    if (this.modOn(e, 'teilen')) {
      this.emit({ e: 'mod', mod: 'teilen', id: e.id, x: e.x, z: e.z });
      this.spawnHelpers(e, 2, 'teilen');
    }
    // Runde 3: a summoner falls – the helpers it called fall apart with it
    if (e.ki?.rolle === 'beschwoerer') for (const o of this.enemies) if (o.alive && o.herr === e.id) this.kill(o);
  }

  /** life goes (GM test bar / GM live bar: unverwundbar – the events still come). Only after `held.takeDamage` (reduction, shield) */
  private loseLife(b: Fighter, n: number, treffer: Treffer) {
    if (n > 0) this.bilanz.erlitten += n;
    if (!this.gm?.god && !this.live?.god) b.hp -= n;
    treffer.verloren = treffer.vorher - Math.max(0, b.hp);
  }

  /** what hurt a blob (Auftrag 004): a direct melee blow, a shot, an area attack, or something else (enemy thorns, explosion, ground, poison,
   * bleeding, radiation – never triggers the player's return damage; keeps the reactions free of chains). Returns the life really lost. */
  private hurtBlob(b: Fighter, raw: number, fromX: number, fromZ: number, by = 0, art: HurtArt = 'effekt',
    angriff = ({ nah: 'Schlag', fern: 'Schuss', flaeche: 'Fläche', effekt: 'Effekt' })[art],
    gegner = this.gegnerName(this.enemies.find(e => e.id === by))): number {
    if (!b.alive || this.over) return 0;
    const original = raw;
    // Auftrag 004 – Flügel: on level 2/3 a share of direct attacks misses (only then is the dice asked: runs without wings stay step by step the same)
    if ((art === 'nah' || art === 'fern' || art === 'flaeche') && !this.encore && this.has('fluegel')) {
      const i = Math.min(2, Math.max(0, Math.round(this.lvl('fluegel')) - 1));
      const dodge = MUTATION_WERTE.fluegel.ausweichen[i];
      if (dodge > 0 && this.rnd() < dodge) {
        this.messung.ausweichen(original, gegner + ' · ' + angriff, true);
        this.emit({ e: 'miss', x: b.x, z: b.z }); return 0;
      }
    }
    // Auftrag 004 – Klettfüße: melee blows against the sticky soles lose a share before armour (card: Schutz)
    if (art === 'nah' && this.has('klettfuesse')) {
      const ki = Math.min(2, Math.max(0, Math.round(this.lvl('klettfuesse')) - 1));
      raw *= 1 - Math.min(0.9, MUTATION_WERTE.klettfuesse.schutz[ki] * (this.skill?.mutWert('klettfuesse') ?? 1));
    }
    // Gespräch 2: passive Ausweichen-Mutationen lassen direkte Angriffe danebengehen
    const ausw = this.passivSumme('ausweichen');
    if (ausw > 0 && (art === 'nah' || art === 'fern' || art === 'flaeche') && !this.encore && this.rnd() < Math.min(0.7, ausw)) {
      this.messung.ausweichen(original, gegner + ' · ' + angriff, false);
      this.emit({ e: 'miss', x: b.x, z: b.z }); return 0;
    }
    if (original > raw) this.messung.wirkung('klettfuesse').schutz += original - raw;
    { const ovF = ovSchutzFaktor(this.ov, this.time, this.mainHpAnteil()); if (ovF !== 1) raw *= ovF; }
    let hit = Math.max(1, Math.round(takenAfter(this.blob, raw - this.stats().vert * COMBAT.armourPerPoint)));
    // Gespräch 6 Manamembran: unter 30 % Leben nimmt Mana einen Teil des Treffers auf
    const vorMana = hit;
    if (this.skill) hit = Math.max(0, this.skill.manamembran(b, hit));
    this.messung.membran(vorMana - hit);
    // Gespräch 10: BORK's reduction and the shield (the one place for every way of taking damage)
    const { lost: amount, shielded, treffer } = this.eingang(b, hit, gegner, angriff);
    this.quiet = 0;
    this.loseLife(b, amount, treffer);
    this.skill?.getroffen(b);
    if (by && this.boss && by === this.boss.id) this.boss.stats.dealt += amount;
    const d = Math.hypot(b.x - fromX, b.z - fromZ) || 1;
    const dx = (b.x - fromX) / d, dz = (b.z - fromZ) / d;
    b.kx += dx * 1.6 * this.kn; b.kz += dz * 1.6 * this.kn;
    this.emit(shielded ? { e: 'hurt', who: b.id, amount, x: b.x, z: b.z, dx, dz, by, shield: shielded } : { e: 'hurt', who: b.id, amount, x: b.x, z: b.z, dx, dz, by });
    // Gespräch 5 – fressmaul: the one who took the bite gets half of it back (whatever way it hurt the blob: blow, shot, stomp)
    if (by > 0 && amount > 0) {
      const f = this.enemies.find((o) => o.id === by);
      if (f && f.alive && !f.dummy && this.modOn(f, 'fress') && f.hp < f.max) {
        f.hp = Math.min(f.max, f.hp + Math.max(1, Math.round(amount * MOD.fress)));
        this.emit({ e: 'mod', mod: 'fress', id: f.id, x: f.x, z: f.z });
      }
    }
    if (b.hp <= 0) { this.downBlob(b, treffer); return amount; }
    // Auftrag 004: only a living blob answers an attack; after its death nothing hurts the enemies any more
    this.reactToAttack(b, by, art, amount);
    return amount;
  }

  /** Auftrag 004 – the player's return damage after a received attack: Klettfüße glue a melee attacker, Spiegelhaut throws a share of the
   * ranged damage back at the living shooter, Dornenpanzer stings all enemies within 3 m with fixed damage (no crit, no STR). All of it goes
   * through `hurtEnemy` with its own source (so the damage table, floaters, analysis, kills and experience count it); none of these sources is
   * a contact blow, so they never set off enemy thorns / shocks in turn – no chains. */
  private reactToAttack(b: Fighter, by: number, art: HurtArt, amount: number) {
    if (!by || this.over || !b.alive || (art !== 'nah' && art !== 'fern' && art !== 'flaeche')) return;
    const foe = this.enemies.find((o) => o.id === by && o.alive && !o.dummy);
    if (!foe) return;
    const idx = (part: PartId) => Math.min(2, Math.max(0, Math.round(this.lvl(part)) - 1));
    // Klettfüße: whoever hits in melee sticks to the soles (bosses are too big to stick)
    if (art === 'nah' && this.has('klettfuesse') && !foe.boss) {
      this.messung.wirkung('klettfuesse').kontakte++;
      this.messung.status('Klettfüße · ' + this.gegnerName(foe) + ' verlangsamt');
      foe.klebT = Math.max(foe.klebT ?? 0, MUTATION_WERTE.klettfuesse.dauer[idx('klettfuesse')] * (this.skill?.mutWert('klettfuesse') ?? 1));
    }
    // Spiegelhaut: only ranged damage that really cost life, only to a living shooter, rounded, at least 1
    if (art === 'fern' && this.has('spiegelhaut') && amount > 0) {
      const back = Math.max(1, Math.round(amount * Math.min(1, MUTATION_WERTE.spiegelhaut.anteil[idx('spiegelhaut')] * (this.skill?.mutWert('spiegelhaut') ?? 1))));
      this.hurtEnemy(foe, back, false, 'spiegelhaut', b.x, b.z, 0);
      if (this.over || !b.alive) return;
    }
    // Gespräch 2: Dornen-Artefakte (Rostpanzer, Orkanauge) – Angreifer im Nahkampf bekommen Schaden zurück
    const rache = this.artSumme('dornen');
    if (rache > 0) this.hurtEnemy(foe, Math.max(1, Math.round(rache)), false, 'dornenpanzer', b.x, b.z, 0, 'Artefakt-Dornen');
    if (this.over || !b.alive) return;
    // Dornenpanzer: fixed damage to every enemy within 3 m, independent of STR and crit
    if (this.has('dornenpanzer')) {
      const dmg = Math.round(MUTATION_WERTE.dornenpanzer.schaden[idx('dornenpanzer')] * (this.skill?.mutWert('dornenpanzer') ?? 1)), r = MUTATION_WERTE.dornenpanzer.radius;
      for (const o of [...this.enemies]) {
        if (!o.alive || o.dummy || Math.hypot(o.x - b.x, o.z - b.z) > r + 1e-6) continue;
        this.hurtEnemy(o, dmg, false, 'dornenpanzer', b.x, b.z, 0);
        if (this.over || !b.alive) break;
      }
    }
  }

  /** giftstachel / saugnapf: what a blow from such an enemy leaves behind */
  private afflict(b: Fighter, raw: number, venom: boolean, sticky: boolean, bleed = false, von = 'Unbekannt') {
    if (!b.alive || this.over) return;
    if (bleed) {
      // one more wound (never more than bleedMax), the time starts again; the strongest blow sets how hard each wound bleeds
      const dps = Math.max(MOD.bleedMin, raw * MOD.bleedShare);
      if (b.bleed <= 0 || dps > b.bleedDps) b.blutVon = von;
      b.bleedDps = b.bleed > 0 ? Math.max(b.bleedDps, dps) : dps;
      b.bleedN = b.bleed > 0 ? Math.min(MOD.bleedMax, b.bleedN + 1) : 1;
      b.bleed = MOD.bleedTime;
      this.emit({ e: 'afflict', who: b.id, kind: 'blut' });
    }
    if (venom) {
      const dps = Math.max(MOD.poisonMin, raw * MOD.poisonShare);
      if (b.poison <= 0 || dps > b.poisonDps) b.giftVon = von;
      b.poisonDps = b.poison > 0 ? Math.max(b.poisonDps, dps) : dps;
      b.poison = MOD.poisonTime;
      this.emit({ e: 'afflict', who: b.id, kind: 'gift' });
    }
    if (sticky) { b.slow = MOD.slowTime; this.emit({ e: 'afflict', who: b.id, kind: 'saugnapf' }); }
  }

  /** poison eats whole points of life, armour does not help, nothing is pushed */
  /** bleeding eats whole points of life like poison: armour does not help, nothing is pushed */
  private bleedBlob(b: Fighter, raw: number) {
    if (!b.alive || this.over) return;
    const vorMana = raw;
    if (this.skill) raw = this.skill.manamembran(b, raw);
    this.messung.membran(vorMana - raw);
    if (raw <= 0) return;
    const { lost: amount, treffer } = this.eingang(b, raw, b.blutVon ?? 'Unbekannt', 'Blutung');
    if (amount <= 0) return;
    this.loseLife(b, amount, treffer);
    this.skill?.getroffen(b);
    this.emit({ e: 'bleed', who: b.id, amount, x: b.x, z: b.z, wounds: b.bleedN });
    if (b.hp <= 0) this.downBlob(b, treffer);
  }

  private poisonBlob(b: Fighter, raw: number) {
    if (!b.alive || this.over) return;
    const vorMana = raw;
    if (this.skill) raw = this.skill.manamembran(b, raw);
    this.messung.membran(vorMana - raw);
    if (raw <= 0) return;
    const { lost: amount, treffer } = this.eingang(b, raw, b.giftVon ?? 'Unbekannt', 'Gift');
    if (amount <= 0) return;
    this.loseLife(b, amount, treffer);
    this.skill?.getroffen(b);
    this.emit({ e: 'poison', who: b.id, amount, x: b.x, z: b.z });
    if (b.hp <= 0) this.downBlob(b, treffer);
  }

  private downBlob(b: Fighter, treffer?: Treffer) {
    // Gespräch 6 Lazarus: einmal pro Run nach tödlichem Treffer mit 20 % Leben zurück
    if (this.skill && this.skill.lazarus(b)) {
      if (treffer) treffer.ausgang = 'Lazarus';
      b.giftVon = b.blutVon = undefined;
      this.messung.gerettet();
      this.messung.heilung('Lazarus', b.hp, b.hp, !b.main);
      return;
    }
    if (treffer) treffer.ausgang = 'Gefallen';
    b.hp = 0; b.alive = false;
    this.emit({ e: 'die', id: b.id, x: b.x, z: b.z });
    const left = this.blobs.filter((v) => v.alive);
    if (!left.length) {
      if (treffer) treffer.ausgang = 'Tödlich';
      this.over = 'lose'; this.emit({ e: 'lose' }); return;
    }
    if (b.main) { b.main = false; left[0].main = true; }
    if (left.length === 1) this.merge();
  }

  private hitMeteor(m: Meteor) {
    if (m.burst) return;
    m.hp--;
    this.emit({ e: 'crack', id: m.id, hp: m.hp });
    if (m.hp <= 0) {
      m.burst = true;
      // the planet's drop chance: the dice are only asked below 100 %, so the factory run stays as before
      const got = m.loot >= 1 || (m.loot > 0 && this.rnd() < m.loot);
      this.emit(got ? { e: 'meteor', id: m.id, artefact: m.artefact } : { e: 'meteor', id: m.id, artefact: m.artefact, none: true });
      if (got) this.pendingArtefact.push({ a: m.artefact, t: 1.3 });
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

  /** Runde 3, Schritt 3: how an enemy steers round obstacles – like `steer`, but round each one on the side its way already leans to
   * (the short way; only dead ahead its own `side`); `forced`: always its own side (after it got stuck: the other way round) */
  private lenken(x: number, z: number, r: number, gx: number, gz: number, side: number, low: boolean, forced: boolean, um: Map<number, number>) {
    let dx = gx - x, dz = gz - z;
    const dist = Math.hypot(dx, dz) || 1;
    dx /= dist; dz /= dist;
    const ux = dx, uz = dz;
    for (let i = 0; i < OBSTACLES.length; i++) {
      const o = OBSTACLES[i];
      if (low && o.low) continue;
      const ox = o.x - x, oz = o.z - z, od = Math.hypot(ox, oz) || 1;
      const gap = od - o.r - r;
      // out of the way (with room to spare): the side for it is forgotten
      if (gap > 2.2 || od > dist + o.r + 0.5) { um.delete(i); continue; }
      if (gap > 1.6 || od > dist + o.r) continue;
      const ahead = (ox * ux + oz * uz) / od;
      if (ahead < 0.15) continue;
      const lean = (ox * uz - oz * ux) / od;
      let s = um.get(i);
      if (forced) s = side;
      else if (s === undefined) s = Math.abs(lean) < 0.12 ? side : Math.sign(lean);
      um.set(i, s);
      const w = clamp(1 - gap / 1.6) * ahead * 2.4;
      dx += (-oz / od) * s * w; dz += (ox / od) * s * w;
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
    // Gespräch 8: walkers never stand on a map's water (fliers cross it; the factory level has no GRID)
    if (!low && GRID) {
      const p = dryPoint(u.x, u.z);
      u.x = clamp(p.x, -HALF_X + 0.8, HALF_X - 0.8); u.z = clamp(p.z, -HALF_Z + 0.8, HALF_Z - 0.8);
    }
  }

  /** Gespräch 8: the map's ground under a walker (null on the factory level, outside the field and for fliers) and the grip it walks with
   * (its ice on top of the planet's) */
  private groundAt(x: number, z: number, flies: boolean) { return GRID && !flies ? bodenHier(x, z) : null; }
  private gripOn(g: { rutsch: number } | null) { return g && g.rutsch > 0 ? Math.min(this.walkGrip, 1 - WORLD.iceGrip * g.rutsch) : this.walkGrip; }

  /** Boss walking and the return to a POI used to ignore the ground. Keep that for the older surfaces. */
  private specialWalkTempo(e: Enemy) {
    const g = this.groundAt(e.x, e.z, !!e.def.flies);
    return g === BODEN_INFO.schnell || g === BODEN_INFO.zaeh ? g.tempo : 1;
  }

  /** Every stone in range contributes, including against fliers. Only scan on the pulse. */
  private stoneDamage(x: number, z: number) {
    let damage = 0;
    for (let i = 0; i < RADIANT_STONES.length; i++) {
      const p = RADIANT_STONES[i], dx = p.x - x, dz = p.z - z;
      if (dx * dx + dz * dz <= STRAHLSTEIN.radius ** 2) damage += STRAHLSTEIN.schaden;
    }
    return damage;
  }

  private stoneStep(dt: number) {
    const now = this.time + 1e-8, warn = this.nextStonePulse - 0.5;
    if (now >= warn && now - dt < warn) this.emit({ e: 'stoneWarning' });
    if (now < this.nextStonePulse) return;
    this.nextStonePulse++;
    // A death can replace this.blobs or add helpers. Only hit those present at the pulse.
    const blobs = this.blobs;
    for (let i = 0; i < blobs.length && !this.over; i++) {
      const b = blobs[i];
      if (!b.alive) continue;
      const n = this.stoneDamage(b.x, b.z);
      if (n) this.radiationHit(b, n, true);
    }
    for (let i = 0, count = this.enemies.length; i < count && !this.over; i++) {
      const e = this.enemies[i];
      if (!e.alive || e.dummy || (e.guard ?? 0) > 0) continue;
      let n = this.stoneDamage(e.x, e.z);
      if (!n) continue;
      if (e.boss) {
        const B = this.boss;
        if (!B || B.state !== 'kampf' || B.wandel > 0) continue;
        if (B.shield > 0) n = Math.max(1, Math.round(n * (1 - B.block)));
      }
      const amount = Math.min(n, e.hp);
      this.enemyLifeLoss(e, n, amount);
      this.emit({ e: 'stoneHit', id: e.id, amount, x: e.x, z: e.z });
      if (e.hp <= 0) this.kill(e);
    }
  }

  private trySnare(b: Fighter) {
    for (let i = 0; i < this.snares.length; i++) {
      const p = this.snares[i];
      if (p.readyAt > this.time) continue;
      const dx = b.x - p.x, dz = b.z - p.z;
      if (dx * dx + dz * dz > FANGPFLANZE.radius ** 2) continue;
      p.readyAt = this.time + FANGPFLANZE.pause;
      b.snaredUntil = this.time + FANGPFLANZE.dauer;
      b.vx *= FANGPFLANZE.tempo; b.vz *= FANGPFLANZE.tempo;
      this.emit({ e: 'snare', who: b.id, x: p.x, z: p.z });
      break;
    }
  }

  /** Gespräch 8: Gift/Lava of the map burns whoever walks on it (whole points, like the radiation; armour does not help, nothing is pushed).
   * The blob's comes as 'hurt' with `by: GROUND_BY`; enemies take `GROUND_EFFECT.enemyShare` of it and can die of it. */
  private groundBurn(dt: number) {
    const pay = (key: number, dps: number) => {
      const acc = (this.burns.get(key) ?? 0) + dps * dt, n = Math.floor(acc);
      this.burns.set(key, acc - n);
      return n;
    };
    for (const b of [...this.blobs]) {
      if (!b.alive || this.over) continue;
      const g = this.groundAt(b.x, b.z, this.flying);
      if (!g || g.dps <= 0) { this.burns.delete(b.id); continue; }
      const n = pay(b.id, g.dps);
      if (n < 1) continue;
      this.quiet = 0;
      const { lost, treffer } = this.eingang(b, n, g.name, 'Bodenschaden');
      if (lost <= 0) continue;
      this.loseLife(b, lost, treffer);
      this.skill?.getroffen(b);
      this.emit({ e: 'hurt', who: b.id, amount: lost, x: b.x, z: b.z, dx: 0, dz: 0, by: GROUND_BY });
      if (b.hp <= 0) this.downBlob(b, treffer);
    }
    for (const e of this.enemies) {
      if (!e.alive || e.dummy || this.over) continue;
      const g = this.groundAt(e.x, e.z, !!e.def.flies);
      if (!g || g.dps <= 0) { this.burns.delete(-e.id); continue; }
      const n = pay(-e.id, g.dps * GROUND_EFFECT.enemyShare);
      if (n < 1) continue;
      e.hp -= n;
      if (e.hp <= 0) this.kill(e);
    }
  }

  // ---------------------------------------------------------------- blob brain
  private pickTarget(b: Fighter): Enemy | Meteor | null {
    if (this.encore) {
      let best: Enemy | null = null, bd = 1e9;
      for (const e of this.enemies) { if (!e.dummy) continue; const d = Math.hypot(e.x - b.x, e.z - b.z); if (d < bd) { bd = d; best = e; } }
      return best;
    }
    // Gespräch 10: the five priorities with hysteresis (src/game/heldenkampf.ts)
    return this.held.pickTarget(b);
  }

  private startAction(b: Fighter, part: PartId, t: { id: number; x: number; z: number }, dur: number) {
    // Gespräch 10: the Tackle is the hero's primary (also when the GM test bar forces it)
    if (part === 'tackle') return this.held.startMelee(b, t);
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
      if (b.slow > 0 && b.slow <= dt) this.messung.status('Verlangsamung beendet');
      if (b.daze > 0 && b.daze <= dt) this.messung.status('Benommenheit beendet');
      if (b.slow > 0) b.slow -= dt;
      if (b.daze > 0) b.daze = Math.max(0, b.daze - dt);
      if (b.dazeLock > 0) b.dazeLock = Math.max(0, b.dazeLock - dt);
      if (b.poison > 0) {
        b.poison -= dt; b.poisonAcc += b.poisonDps * dt;
        const n = Math.floor(b.poisonAcc);
        if (n >= 1) { b.poisonAcc -= n; this.poisonBlob(b, n); }
        if (b.poison <= 0) {
          b.poisonAcc = 0;
          if (b.alive && b.giftVon) this.messung.status('Gift beendet');
          b.giftVon = undefined;
        }
        if (!b.alive) return;
      }
      if (b.bleed > 0) {
        b.bleed -= dt; b.bleedAcc += b.bleedDps * b.bleedN * dt;
        const n = Math.floor(b.bleedAcc);
        if (n >= 1) { b.bleedAcc -= n; this.bleedBlob(b, n); }
        if (b.bleed <= 0) {
          b.bleed = 0; b.bleedN = 0; b.bleedAcc = 0;
          if (b.alive && b.blutVon) this.messung.status('Blutung beendet');
          b.blutVon = undefined;
        }
        if (!b.alive) return;
      }
    }
    const crawl = b.slow > 0;
    for (const k in b.cds) b.cds[k as PartId]! -= dt * (crawl ? MOD.slowCd : 1);
    // Gespräch 10: in the air (Body Slam) the leap moves the blob (src/game/heldenkampf.ts); no attack, no walking
    if (this.held.airborne(b)) return;
    const target = this.pickTarget(b);
    // hypnoblick: dazed, no part starts a new attack (what is already running ends)
    const dazed = b.daze > 0;
    const allowed = (p: PartId) => !dazed && this.hatTeil(p) && (!this.encore || this.encore.part === p) && (b.cds[p] ?? 0) <= 0;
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
        if (allowed('sprungfuesse') && !isMeteor && gap > 0.8 && gap < PARTS.sprungfuesse.range) b.body = this.startAction(b, 'sprungfuesse', target, 0.95);
        else if (allowed('panzer') && !isMeteor && gap < PARTS.panzer.range) b.body = this.startAction(b, 'panzer', target, 0.8);
        // Gespräch 10: the hero's primary – melee (Tackle / Heavy Tackle) as a body move
        else if (allowed('tackle') && this.hero.primary.kind === 'melee') this.held.tryPrimary(b, target, gap);
      }
      // PIP's Bio Shot: aims and shoots while walking (not a body move)
      if (allowed('tackle') && this.hero.primary.kind === 'shot' && !b.aim) this.held.tryPrimary(b, target, gap);
      const side = (p: PartId) => !b.overlays.some((o) => o.part === p);
      if (allowed('schere') && side('schere') && gap < PARTS.schere.range) b.overlays.push(this.startAction(b, 'schere', target, 0.46));
      if (allowed('rammfaust') && side('rammfaust') && gap < PARTS.rammfaust.range) b.overlays.push(this.startAction(b, 'rammfaust', target, 0.5));
      if (allowed('sporen') && side('sporen') && gap < PARTS.sporen.range && !isMeteor) b.overlays.push(this.startAction(b, 'sporen', target, 0.34));
      if (allowed('stachelruecken') && side('stachelruecken') && gap < PARTS.stachelruecken.range && !isMeteor) b.overlays.push(this.startAction(b, 'stachelruecken', target, 0.36));
      if (allowed('fuehler') && side('fuehler') && gap < PARTS.fuehler.range && !isMeteor) b.overlays.push(this.startAction(b, 'fuehler', target, 0.46));
      if (allowed('platzkapsel') && side('platzkapsel') && gap < PARTS.platzkapsel.range && !isMeteor) b.overlays.push(this.startAction(b, 'platzkapsel', target, 0.38));
      // Gespräch 2: die neuen aktiven Mutationen leihen sich Verhalten und Dauer ihrer Grundmutation
      const ovTeile = this.ovLeih.size ? [...new Set<PartId>([...this.parts.keys(), ...this.ovLeih.keys()])] : [...this.parts.keys()];
      for (const p of ovTeile) {
        const art = PARTS[p].art;
        if (!art || art === 'passiv' || !allowed(p)) continue;
        if (art === 'sprungfuesse') { if (!isMeteor && !b.body && gap > 0.8 && gap < PARTS[p].range) b.body = this.startAction(b, p, target, 0.95); continue; }
        if (art === 'panzer') { if (!isMeteor && !b.body && gap < PARTS[p].range) b.body = this.startAction(b, p, target, 0.8); continue; }
        if (side(p) && gap < PARTS[p].range && !isMeteor) b.overlays.push(this.startAction(b, p, target, NEU_DAUER[art] ?? 0.4));
      }
    }

    if (b.aim) this.held.aimStep(b, dt);
    if (b.body) this.bodyStep(b, b.body, dt);
    for (const o of b.overlays) this.overlayStep(b, o, dt);
    b.overlays = b.overlays.filter((o) => o.t < o.dur);

    // walking
    // Gespräch 10: melee heroes walk up to the target, PIP keeps its distance (src/game/heldenkampf.ts `walk`)
    let [mx, mz, want] = this.held.walk(b, target, gap, dt, (crawl ? MOD.slowWalk : 1) * (dazed ? MOD.hypWalk : 1) * ovBewegungFaktor(this.ov));
    // stuck before: a short sideways dodge (see the unstick below)
    if (b.evade > 0 && want > 0) {
      b.evade = Math.max(0, b.evade - dt);
      const c = Math.cos(1.05 * b.side), s = Math.sin(1.05 * b.side);
      [mx, mz] = [mx * c - mz * s, mx * s + mz * c];
    }
    // Gespräch 8: the map's ground under the blob (Moor / Sand slow, Eis slides; nothing on the factory level)
    const gb = this.groundAt(b.x, b.z, this.flying);
    if (gb) want *= gb.tempo;
    const snared = (b.snaredUntil ?? 0) > this.time;
    if (snared) want *= FANGPFLANZE.tempo;
    const beforeX = b.x, beforeZ = b.z;
    // ice: less grip, the blob keeps sliding (walkGrip 1 = as before)
    const k = 1 - Math.exp(-7 * this.gripOn(gb) * dt);
    b.vx += (mx * want - b.vx) * k; b.vz += (mz * want - b.vz) * k;
    if (!b.body || b.body.part === 'panzer') { b.x += b.vx * dt; b.z += b.vz * dt; }
    b.x += b.kx * dt; b.z += b.kz * dt;
    const drag = Math.exp(-6 * this.grip * dt); b.kx *= drag; b.kz *= drag;
    // wind: a soft push (more for a flier)
    if (this.windX || this.windZ) { const w = this.flying ? WORLD.windFly : 1; b.x += this.windX * w * dt; b.z += this.windZ * w * dt; }
    // a shooter looks at its target while it is in range (also when it backs off)
    const lookFar = this.hero.primary.kind === 'shot' ? this.hero.primary.range : 2;
    const face = b.body ? Math.atan2(b.body.tx - b.body.fx, b.body.tz - b.body.fz) : target ? (want > 0 && gap > lookFar ? Math.atan2(mx, mz) : ang) : b.yaw;
    let d = (face - b.yaw) % TAU;
    if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
    b.yaw += d * (1 - Math.exp(-10 * dt));
    this.contain(b, this.flying);
    if (this.snares.length && !snared && !this.encore && gb && want > 0 && (!b.body || b.body.part === 'panzer')
      && (b.x !== beforeX || b.z !== beforeZ)) this.trySnare(b);

    // unstick (Gespräch 10, COMBAT.stuckTime / stuckDist): wanting to walk but hardly moving → the other way round and a short dodge sideways
    b.stuck += dt;
    if (b.stuck > COMBAT.stuckTime) {
      const moved = Math.hypot(b.x - b.lastX, b.z - b.lastZ);
      if (want > 0 && !b.body && moved < COMBAT.stuckDist + want * COMBAT.stuckTime * 0.2) { b.side = -b.side; b.evade = 0.5; }
      b.stuck = 0; b.lastX = b.x; b.lastZ = b.z;
    }
    if (!this.encore) {
      const extra = b.poison <= 0 && b.bleed <= 0 ? (this.passivSumme('regen') + this.artSumme('regen')) * dt : 0;
      const reg = (this.skill ? this.skill.regenFuer(b, dt) : (b.poison <= 0 && b.bleed <= 0 ? dt * (this.evo ? this.held.values().regen : COMBAT.lifeRegen) : 0)) + extra;
      if (reg > 0) {
        const vor = b.hp;
        b.hp = Math.min(b.max, b.hp + reg);
        const gut = b.hp - vor;
        this.messung.heilung('Regeneration', reg, gut, !b.main);
        // Gemeinsame Regeneration: den gutgeschriebenen Anteil proportional auf die Quellen verteilen.
        if (extra > 0 && gut > 0) this.passivSumme('regen', (p, wert) => {
          this.messung.wirkung(p).heilung += gut * (wert * dt / reg);
        });
        this.bilanz.geheilt += Math.max(0, b.hp - vor);
      }
    }
  }

  private bodyStep(b: Fighter, a: Action, dt: number) {
    // Gespräch 10: the hero's melee primary (wind-up, impact exactly at `windup`, src/game/heldenkampf.ts)
    if (a.part === 'tackle') { this.held.meleeStep(b, a, dt); return; }
    const speed = this.stats().tempo;
    const before = a.t;
    a.t += dt * Math.min(1.4, speed);
    const t = this.targetById(a.target);
    const art = this.artOf(a.part);
    if (art === 'sprungfuesse') {
      const dives = this.lvl(a.part) >= 3 ? 2 : 1;
      if (a.t < 0.28 && t) { a.tx = t.x; a.tz = t.z; a.fx = b.x; a.fz = b.z; }
      const len = Math.hypot(a.tx - a.fx, a.tz - a.fz) || 1;
      const ux = (a.tx - a.fx) / len, uz = (a.tz - a.fz) / len, go = len + 1.5 * this.kn;
      if (before < 0.28 && a.t >= 0.28) this.emit({ e: 'dive', who: b.id });
      if (a.t >= 0.28 && before < 0.62) {
        const k = clamp((a.t - 0.28) / 0.32), s = k * k * (3 - 2 * k);
        b.x = a.fx + ux * go * s; b.z = a.fz + uz * go * s;
        for (const e of this.enemies) {
          if (!e.alive || a.hit.includes(e.id) || Math.hypot(e.x - b.x, e.z - b.z) > b.r + e.r + 0.5) continue;
          a.hit.push(e.id);
          const { dmg, crit } = this.strikeDamage(a.part, b);
          this.hurtEnemy(e, dmg, crit, a.part, a.fx, a.fz, 4, b.main ? undefined : 'Teilstücke');
        }
      }
      if (dives === 2 && a.t >= 0.7 && !a.done) {
        a.done = 1; a.t = 0.2; a.hit = []; a.fx = b.x; a.fz = b.z;
        if (t) { a.tx = t.x; a.tz = t.z; }
      }
    } else if (art === 'panzer') {
      if (a.t >= 0.46 && !a.done) {
        a.done = 1;
        const r = 2.3 + this.lvl(a.part) * 0.4;
        this.emit({ e: 'slam', x: b.x, z: b.z, r });
        for (const e of this.enemies) {
          if (!e.alive || Math.hypot(e.x - b.x, e.z - b.z) > r + e.r) continue;
          const { dmg, crit } = this.strikeDamage(a.part, b);
          this.hurtEnemy(e, dmg, crit, a.part, b.x, b.z, 7, b.main ? undefined : 'Teilstücke');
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
    const art = this.artOf(a.part); // Gespräch 2: neue Mutationen laufen unter dem Verhalten ihrer Grundmutation
    if (art === 'schere') {
      const strikes = lv >= 3 ? 2 : 1;
      if (a.done < strikes && a.t >= 0.2 + a.done * 0.16) {
        a.done++;
        if (t && Math.hypot(t.x - b.x, t.z - b.z) < b.r + t.r + PARTS[a.part].range + 0.4) {
          if ('burst' in t) this.hitMeteor(t);
          else { const { dmg, crit } = this.strikeDamage(a.part, b); this.hurtEnemy(t, dmg, crit, a.part, b.x, b.z, 2, b.main ? undefined : 'Teilstücke'); }
        }
      }
    } else if (art === 'sporen') {
      if (!a.done && a.t >= 0.12 && t) {
        a.done = 1;
        const d = Math.hypot(t.x - b.x, t.z - b.z) || 1, sp = 10.5;
        const { dmg, crit } = this.strikeDamage(a.part, b);
        const s: Shot = { id: this.nextId++, x: b.x, z: b.z, vx: ((t.x - b.x) / d) * sp, vz: ((t.z - b.z) / d) * sp, life: 1.2, foe: false, dmg, target: t.id, source: a.part, teil: !b.main, crit, split: lv, skip: 0 };
        this.shots.push(s);
        this.emit({ e: 'shot', shot: s.id, foe: false });
      }
    } else if (art === 'fuehler') {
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
          this.hurtEnemy(from, dmg, crit, a.part, pts[pts.length - 2][0], pts[pts.length - 2][1], 1.2, b.main ? undefined : 'Teilstücke');
          const heal = Math.round(b.max * 0.015);
          const vor = b.hp;
          b.hp = Math.min(b.max, b.hp + heal);
          this.bilanz.geheilt += Math.max(0, b.hp - vor);
          if (!this.encore) this.messung.heilung(PARTS[a.part].name, heal, b.hp - vor, !b.main, a.part);
          this.fuehlerHeilung += Math.max(0, b.hp - vor);
          cur = this.enemies.filter((e) => e.alive && !seen.has(e.id) && Math.hypot(e.x - from.x, e.z - from.z) < 4.2)
            .sort((p, q) => Math.hypot(p.x - from.x, p.z - from.z) - Math.hypot(q.x - from.x, q.z - from.z))[0];
        }
        this.emit({ e: 'zap', pts, who: b.id });
      }
    } else if (art === 'rammfaust') {
      if (!a.done && a.t >= 0.2 && t) {
        a.done = 1;
        const st = Math.max(1, Math.min(3, Math.round(lv)));
        if ('burst' in t) this.hitMeteor(t);
        else {
          const { dmg, crit } = this.strikeDamage(a.part, b);
          const knock = MUTATION_WERTE.rammfaust.knock[st - 1], r = MUTATION_WERTE.rammfaust.radius[st - 1];
          this.hurtEnemy(t, dmg, crit, a.part, b.x, b.z, knock, b.main ? undefined : 'Teilstücke');
          const side = Math.max(1, Math.round(dmg * MUTATION_WERTE.rammfaust.anteil));
          for (const e of [...this.enemies]) {
            if (!e.alive || e === t || e.dummy || Math.hypot(e.x - t.x, e.z - t.z) > r + e.r) continue;
            this.hurtEnemy(e, side, false, a.part, t.x, t.z, knock * 0.6, b.main ? undefined : 'Teilstücke');
          }
        }
      }
    } else if (art === 'stachelruecken') {
      if (!a.done && a.t >= 0.18) {
        a.done = 1;
        const st = Math.max(1, Math.min(3, Math.round(lv)));
        const n = MUTATION_WERTE.stachelruecken.anzahl[st - 1], reach = PARTS[a.part].range, sp = MUTATION_WERTE.stachelruecken.tempo;
        const targets = this.enemies.filter((e) => e.alive && !e.dummy && Math.hypot(e.x - b.x, e.z - b.z) - e.r - b.r <= reach)
          .sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z));
        if (targets.length) for (let i = 0; i < n; i++) {
          const tar = targets[i % targets.length];
          // fewer targets than spines: the spare ones fan out slightly around the same target (each is its own shot)
          const off = targets.length < n ? (Math.floor(i / targets.length) - 0.5) * 0.18 : 0;
          const ang = Math.atan2(tar.x - b.x, tar.z - b.z) + off;
          const { dmg, crit } = this.strikeDamage(a.part, b);
          const s: Shot = { id: this.nextId++, x: b.x, z: b.z, vx: Math.sin(ang) * sp, vz: Math.cos(ang) * sp, life: (reach + 1.5) / sp, foe: false, dmg, target: tar.id, source: a.part, teil: !b.main, crit, split: 0, skip: 0 };
          this.shots.push(s);
          this.emit({ e: 'shot', shot: s.id, foe: false });
        }
      }
    } else if (art === 'platzkapsel') {
      if (!a.done && a.t >= 0.2 && t) {
        a.done = 1;
        const st = Math.max(1, Math.min(3, Math.round(lv)));
        if ('burst' in t) this.hitMeteor(t);
        else {
          const cx = t.x, cz = t.z, r = MUTATION_WERTE.platzkapsel.radius[st - 1], knock = MUTATION_WERTE.platzkapsel.knock[st - 1];
          this.emit({ e: 'burst', x: cx, z: cz, foe: false, r });
          for (const e of [...this.enemies]) {
            if (!e.alive || e.dummy || Math.hypot(e.x - cx, e.z - cz) > r + e.r) continue;
            const { dmg, crit } = this.strikeDamage(a.part, b);
            this.hurtEnemy(e, dmg, crit, a.part, cx, cz, knock, b.main ? undefined : 'Teilstücke');
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------- Runde 3, Schritt 3: the enemies' brains (numbers: src/game/gegnertypen.ts `GEGNER_KI`)
  /** its brain (built on its first step) */
  private kiOf(e: Enemy): GegnerKi {
    if (e.ki) return e.ki;
    const m = this.main, a = Math.atan2(e.x - m.x, e.z - m.z);
    e.ki = {
      rolle: rolleAus(e.sp, e.def, e.tune?.typ), vx: 0, vz: 0, slot: a, slotZiel: a, ring: 0, imRing: false, gx: e.x, gz: e.z, will: false, zx: e.x, zz: e.z, ruht: false,
      band: 0, weg: 0, rast: 0, front: false, schuetz: 0, steckT: 0, umweg: 0, lx: e.x, lz: e.z, soll: 0, steckZ: -99, pfad: null, pfadT: 0, um: new Map(), sprung: null,
      ruf: GEGNER_KI.beschwoerer.erst, rufT: 0, stampf: 0, wurf: null,
    };
    return e.ki;
  }
  /** the role an enemy fights in now (its type, else species and workshop switches – they always count) */
  rolleOf(e: Enemy): Rolle { return rolleAus(e.sp, e.def, e.tune?.typ); }
  /** the blob an enemy goes for: the nearest living one */
  private preyOf(e: Enemy): Fighter | null {
    let prey: Fighter | null = null, pd = 1e9;
    for (const b of this.blobs) {
      if (!b.alive) continue;
      if (e.poi && Math.hypot(b.x - e.poi.x, b.z - e.poi.z) > (e.aggro ? e.poi.leashRadius : e.poi.aggroRadius)) continue;
      const d = Math.hypot(b.x - e.x, b.z - e.z);
      if (d < pd) { pd = d; prey = b; }
    }
    return prey;
  }
  /** a summoner's helpers that live now */
  helferVon(e: Enemy) { let n = 0; for (const o of this.enemies) if (o.alive && o.herr === e.id) n++; return n; }
  /** can a body of radius `r` walk to (x, z)? (inside, off obstacles and meteors, a walker not on water) */
  private frei(x: number, z: number, r: number, flies: boolean) {
    if (!this.walkable(x, z, r)) return false;
    if (!flies && GRID) { const p = dryPoint(x, z); if (Math.hypot(p.x - x, p.z - z) > 0.05) return false; }
    return true;
  }
  /** Runde 3: a way round what blocks it – A* on a coarse grid (`stecken.raster` m) over the ground a body of radius `r` can stand on (the
   * nearest free cells to start and goal); only asked when it got stuck twice in a row. Waypoints from start to goal, null = none found */
  private wegSuche(x: number, z: number, r: number, gx: number, gz: number, flies: boolean): [number, number][] | null {
    const C = GEGNER_KI.stecken.raster, X0 = -HALF_X + 0.8, Z0 = -HALF_Z + 0.8;
    const nx = Math.floor((HALF_X - 0.8 - X0) / C) + 1, nz = Math.floor((HALF_Z - 0.8 - Z0) / C) + 1;
    const pos = (i: number): [number, number] => [X0 + (i % nx) * C, Z0 + Math.floor(i / nx) * C];
    const memo = new Map<number, boolean>();
    const clear = (i: number) => {
      let v = memo.get(i);
      if (v !== undefined) return v;
      const [px, pz] = pos(i);
      v = true;
      for (const o of OBSTACLES) if ((!flies || !o.low) && Math.hypot(px - o.x, pz - o.z) < o.r + r * 0.9) { v = false; break; }
      if (v) for (const m of this.meteors) if (!m.burst && Math.hypot(px - m.x, pz - m.z) < m.r + r * 0.9) { v = false; break; }
      if (v && !flies && GRID) { const d = dryPoint(px, pz); if (Math.hypot(d.x - px, d.z - pz) > 0.05) v = false; }
      memo.set(i, v);
      return v;
    };
    const cell = (px: number, pz: number) => clamp(Math.round((px - X0) / C), 0, nx - 1) + clamp(Math.round((pz - Z0) / C), 0, nz - 1) * nx;
    const near = (c: number) => {
      if (clear(c)) return c;
      const cx = c % nx, cz = Math.floor(c / nx);
      for (let rad = 1; rad < 6; rad++) for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== rad) continue;
        const ix = cx + dx, iz = cz + dz;
        if (ix >= 0 && iz >= 0 && ix < nx && iz < nz && clear(ix + iz * nx)) return ix + iz * nx;
      }
      return -1;
    };
    const a = near(cell(x, z)), b = near(cell(gx, gz));
    if (a < 0 || b < 0) return null;
    const [bx, bz] = pos(b);
    const g = new Map<number, number>([[a, 0]]), from = new Map<number, number>(), open: [number, number][] = [[Math.hypot(pos(a)[0] - bx, pos(a)[1] - bz), a]], done = new Set<number>();
    let n = 0;
    while (open.length && n++ < 6000) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
      const [, c] = open.splice(bi, 1)[0];
      if (c === b) {
        const out: [number, number][] = [];
        for (let k = b; k !== a; k = from.get(k)!) out.push(pos(k));
        return out.reverse();
      }
      if (done.has(c)) continue;
      done.add(c);
      const cx = c % nx, cz = Math.floor(c / nx);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const ix = cx + dx, iz = cz + dz;
        if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) continue;
        const o = ix + iz * nx;
        if (done.has(o) || !clear(o) || (dx && dz && (!clear(cx + dx + cz * nx) || !clear(cx + (cz + dz) * nx)))) continue;
        const cost = g.get(c)! + (dx && dz ? Math.SQRT2 : 1) * C;
        if (cost >= (g.get(o) ?? Infinity)) continue;
        g.set(o, cost); from.set(o, c);
        const [ox, oz] = pos(o);
        open.push([cost + Math.hypot(ox - bx, oz - bz), o]);
      }
    }
    return null;
  }
  /** how long it winds up before its blow lands / its shot leaves */
  private ausholOf(e: Enemy) { return e.def.ranged ? GEGNER_KI.ausholen.fern : GEGNER_KI.ausholen.nah; }

  /** the melee ring: every `ring.plan` s the ring members round each blob get their places – evenly round it in the order they stand (so
   * nobody crosses anybody), the whole ring turned so that everyone moves least; who does not fit waits on the outer ring */
  private kiT = 0;
  private kiPlan(dt: number) {
    if ((this.kiT -= dt) > 0) return;
    const G = GEGNER_KI.ring;
    this.kiT = G.plan;
    const groups = new Map<Fighter, { e: Enemy; a: number; d: number }[]>();
    for (const e of this.enemies) {
      if (!e.alive || e.dummy || e.boss) continue;
      const k = this.kiOf(e), prey = this.preyOf(e);
      k.rolle = rolleAus(e.sp, e.def, e.tune?.typ);
      const on = !!prey && e.aggro && !e.flee && (k.rolle === 'nah' || k.rolle === 'springer' || (k.rolle === 'tank' && k.front));
      if (!on || !prey) { k.imRing = false; k.ring = 0; continue; }
      const a = Math.atan2(e.x - prey.x, e.z - prey.z);
      if (!k.imRing) { k.slot = a; k.slotZiel = a; k.imRing = true; }
      const list = groups.get(prey) ?? [];
      list.push({ e, a, d: Math.hypot(e.x - prey.x, e.z - prey.z) - (k.ring === 0 ? 1 : 0) });
      groups.set(prey, list);
    }
    for (const [p, list] of groups) {
      const rAvg = list.reduce((n, v) => n + v.e.r, 0) / list.length;
      const cap = Math.max(3, Math.floor((TAU * (p.r + rAvg + 0.3)) / (2 * rAvg + G.platz)));
      list.sort((u, v) => u.d - v.d);
      this.verteilen(list.slice(0, cap), 0, p, p.r + rAvg + 0.4);
      this.verteilen(list.slice(cap), 1, p, p.r + rAvg + 0.4 + G.ring2);
      // Runde 3, Schritt 4: the one a melee blob goes for stands its ground when it has been chased close by for `stelltNach` s without
      // being hit (no endless circling round a slow blob – one run hung for 5 minutes)
      const melee = this.held.def.primary.kind === 'melee';
      for (const v of list) {
        const k = v.e.ki!;
        if (!melee || v.e.id !== p.goalId || Math.hypot(v.e.x - p.x, v.e.z - p.z) - p.r - v.e.r >= G.stellt) { k.gejagt = 0; k.gejagtHp = undefined; continue; }
        if (k.gejagtHp === undefined || v.e.hp < k.gejagtHp) k.gejagt = 0;
        k.gejagtHp = v.e.hp;
        k.gejagt = (k.gejagt ?? 0) + G.plan;
        if (k.gejagt >= G.stelltNach) { k.slot = k.slotZiel = v.a; k.ring = 0; }
      }
    }
  }
  /** places on one ring of radius `R` round `p`: only where a body can stand (not behind the edge, in a stone or the water) – all round
   * when it is free, else spread over the free arc(s), in the order they stand */
  private verteilen(list: { e: Enemy; a: number }[], ring: number, p: Fighter, R: number) {
    if (!list.length) return;
    const n = list.length, N = 36, rAvg = list.reduce((s, v) => s + v.e.r, 0) / n;
    const ok: boolean[] = [];
    for (let i = 0; i < N; i++) { const a = -Math.PI + (i * TAU) / N; ok.push(this.frei(p.x + Math.sin(a) * R, p.z + Math.cos(a) * R, rAvg * 0.8, list.every((v) => !!v.e.def.flies))); }
    const nFree = ok.filter(Boolean).length;
    if (nFree === N || nFree === 0) {
      list.sort((u, v) => u.a - v.a);
      const step = TAU / n;
      let sx = 0, sz = 0;
      list.forEach((v, i) => { sx += Math.sin(v.a - i * step); sz += Math.cos(v.a - i * step); });
      const o0 = n > 1 ? Math.atan2(sx, sz) : list[0].a;
      list.forEach((v, i) => { const k = v.e.ki!; k.slotZiel = wrapAngle(o0 + i * step); k.ring = ring; });
      return;
    }
    // the free angles in a row, starting right after a blocked one; the enemies in the same order round the circle
    const start = ok.findIndex((f, i) => !f && ok[(i + 1) % N]) + 1;
    const free: number[] = [];
    for (let j = 0; j < N; j++) { const i = (start + j) % N; if (ok[i]) free.push(-Math.PI + (i * TAU) / N); }
    const a0 = -Math.PI + (start * TAU) / N, rel = (a: number) => { const d = (a - a0) % TAU; return d < 0 ? d + TAU : d; };
    list.sort((u, v) => rel(u.a) - rel(v.a));
    // evenly along the free angles; of the possible shifts the one that moves everybody least (so the places stay put while the blob stands)
    const F = free.length, step = F / n;
    let best = 0, bestCost = Infinity;
    for (let o = 0; o < step; o++) {
      let cost = 0;
      list.forEach((v, i) => { cost += Math.abs(wrapAngle(free[Math.floor(o + i * step) % F] - v.a)); });
      if (cost < bestCost - 1e-9) { bestCost = cost; best = o; }
    }
    list.forEach((v, i) => { const k = v.e.ki!; k.slotZiel = free[Math.floor(best + i * step) % F]; k.ring = ring; });
  }

  /** arriving: slower close to the goal, stands within `ruhe` m and walks again only beyond `los` m (no trembling on the spot) */
  private ankommen(e: Enemy, k: GegnerKi, gx: number, gz: number, spd: number) {
    const d = Math.hypot(gx - e.x, gz - e.z), G = GEGNER_KI;
    if (k.ruht) { if (d > G.los) k.ruht = false; } else if (d < G.ruhe) k.ruht = true;
    return k.ruht ? 0 : spd * clamp(d / G.bremse, 0.3, 1);
  }
  /** where a ring member goes: its place turns towards its goal (never faster than `dreh`), it walks round the blob a little at a time
   * (`bogen`) and comes in on a spiral – never straight through the blob */
  private ringPunkt(e: Enemy, k: GegnerKi, prey: Fighter, pd: number, reach: number, dt: number): [number, number] {
    const G = GEGNER_KI.ring;
    k.slot = wrapAngle(k.slot + clamp(wrapAngle(k.slotZiel - k.slot), -G.dreh * dt, G.dreh * dt));
    const stand = Math.max(G.stehMin, reach * G.steh) + (k.ring ? G.ring2 : 0);
    const R = prey.r + e.r + stand;
    const phi = Math.atan2(e.x - prey.x, e.z - prey.z);
    const a = phi + clamp(wrapAngle(k.slot - phi), -G.bogen, G.bogen);
    const rad = Math.max(R, pd - 1.5);
    return [prey.x + Math.sin(a) * rad, prey.z + Math.cos(a) * rad];
  }
  /** keep the gap to the blob within lo – hi (edge to edge): closer in when beyond hi (until the middle), back off below lo (at most
   * `fern.weg` s in a row, then `fern.rast` s not; at the edge or before an obstacle sideways), else hold */
  private imBand(e: Enemy, k: GegnerKi, prey: Fighter, pd: number, gap: number, lo: number, hi: number, spd: number, dt: number): [number, number, number] {
    const F = GEGNER_KI.fern, mid = (lo + hi) / 2, flies = !!e.def.flies;
    k.rast = Math.max(0, k.rast - dt);
    if (k.band === 1 && gap <= mid) k.band = 0;
    else if (k.band === -1 && gap >= mid) { k.band = 0; k.weg = 0; }
    if (k.band === 0) { if (gap > hi) k.band = 1; else if (gap < lo && k.rast <= 0) k.band = -1; }
    const ux = (e.x - prey.x) / (pd || 1), uz = (e.z - prey.z) / (pd || 1);
    if (k.band === 1) { const d = prey.r + e.r + mid; return [prey.x + ux * d, prey.z + uz * d, spd]; }
    if (k.band === -1) {
      let ax = ux, az = uz;
      if (!this.frei(e.x + ax * F.rand, e.z + az * F.rand, e.r, flies)) {
        let found = false;
        for (const s of [e.side, -e.side]) {
          const sx = -uz * s + ux * 0.3, sz = ux * s + uz * 0.3, l = Math.hypot(sx, sz);
          if (this.frei(e.x + (sx / l) * F.rand, e.z + (sz / l) * F.rand, e.r, flies)) { ax = sx / l; az = sz / l; e.side = s; found = true; break; }
        }
        // cornered: it stops backing off and fights where it stands
        if (!found) { k.band = 0; k.weg = 0; k.rast = F.rast; return [e.x, e.z, 0]; }
      }
      return [e.x + ax * 2, e.z + az * 2, spd * 0.8];
    }
    return [e.x, e.z, 0];
  }
  /** a healer's ward: the most hurt ally it can see; a new one only when it is `wechsel` worse off than the old one */
  private schuetzling(e: Enemy, k: GegnerKi): Enemy | null {
    const H = GEGNER_KI.heiler;
    let best: Enemy | null = null, bq = 1;
    for (const o of this.enemies) {
      if (o === e || !o.alive || o.dummy || o.hp >= o.max || Math.hypot(o.x - e.x, o.z - e.z) > H.blick) continue;
      const q = o.hp / o.max;
      if (q < bq) { bq = q; best = o; }
    }
    const cur = this.enemies.find((o) => o.id === k.schuetz && o !== e && o.alive && o.hp < o.max && Math.hypot(o.x - e.x, o.z - e.z) <= H.blick) ?? null;
    if (!cur || (best && bq < cur.hp / cur.max - H.wechsel)) k.schuetz = best?.id ?? 0;
    return k.schuetz ? (k.schuetz === cur?.id ? cur : best) : null;
  }
  /** heal: the ward when it is in reach, else the most hurt one in reach */
  private heilen(e: Enemy, k: GegnerKi) {
    const H = GEGNER_KI.heiler;
    const near = (o: Enemy) => o !== e && o.alive && !o.dummy && o.hp < o.max && Math.hypot(o.x - e.x, o.z - e.z) < H.reich;
    const ward = this.schuetzling(e, k);
    let to: Enemy | null = ward && near(ward) ? ward : null;
    if (!to) for (const o of this.enemies) if (near(o) && (!to || o.hp / o.max < to.hp / to.max)) to = o;
    if (!to) return;
    const amount = Math.min(to.max - to.hp, H.menge + e.level * H.jeLevel);
    to.hp += amount; e.healCd = H.cd;
    this.emit({ e: 'mend', from: e.id, to: to.id, amount });
  }
  /** the back row a tank stands before: the middle of its awake shooters, healers and summoners close by (null = none) */
  private hinterreihe(e: Enemy): { x: number; z: number } | null {
    let x = 0, z = 0, n = 0;
    for (const o of this.enemies) {
      if (o === e || !o.alive || o.dummy || !o.aggro || !o.ki || Math.hypot(o.x - e.x, o.z - e.z) > 12) continue;
      const r = o.ki.rolle;
      if (r === 'fern' || r === 'heiler' || r === 'beschwoerer') { x += o.x; z += o.z; n++; }
    }
    return n ? { x: x / n, z: z / n } : null;
  }
  /** where an awake enemy that is free to move wants to go now, by its role: [x, z, tempo] */
  private wohin(e: Enemy, k: GegnerKi, prey: Fighter, pd: number, gap: number, reach: number, spd: number, dt: number): [number, number, number] {
    const F = GEGNER_KI.fern;
    switch (k.rolle) {
      case 'fern': return this.imBand(e, k, prey, pd, gap, reach * F.nah, reach * F.fern, spd, dt);
      case 'beschwoerer': return this.imBand(e, k, prey, pd, gap, GEGNER_KI.beschwoerer.band[0], GEGNER_KI.beschwoerer.band[1], spd, dt);
      case 'heiler': {
        // behind the one it looks after (seen from the blob), else behind the middle of the front; never closer than its band
        const H = GEGNER_KI.heiler, ward = this.schuetzling(e, k);
        let ax = 0, az = 0, n = 0;
        if (ward) { ax = ward.x; az = ward.z; n = 1; }
        else for (const o of this.enemies) if (o !== e && o.alive && !o.dummy && o.aggro && o.ki && (o.ki.rolle === 'nah' || o.ki.rolle === 'tank' || o.ki.rolle === 'springer')) { ax += o.x; az += o.z; n++; }
        if (!n) return this.imBand(e, k, prey, pd, gap, reach * F.nah, reach * F.fern, spd, dt);
        ax /= n; az /= n;
        const vx = ax - prey.x, vz = az - prey.z, vd = Math.hypot(vx, vz) || 1;
        const d = Math.max(vd + H.hinter, prey.r + e.r + reach * F.nah);
        const gx = prey.x + (vx / vd) * d, gz = prey.z + (vz / vd) * d;
        return [gx, gz, this.ankommen(e, k, gx, gz, spd)];
      }
      case 'tank': {
        const T = GEGNER_KI.tank, back = this.hinterreihe(e);
        if (!back) { k.front = true; break; }
        if (!k.front && gap < T.greift) k.front = true;
        else if (k.front && gap > T.loest) k.front = false;
        if (k.front) break;
        // before its back row, towards the blob
        const vx = prey.x - back.x, vz = prey.z - back.z, vd = Math.hypot(vx, vz) || 1;
        const stand = Math.min(T.vor, Math.max(0, vd - (prey.r + e.r + 0.4)));
        const gx = back.x + (vx / vd) * stand, gz = back.z + (vz / vd) * stand;
        return [gx, gz, this.ankommen(e, k, gx, gz, spd)];
      }
      default: break;
    }
    // melee (and a springer between its leaps, a tank in the fight): its place in the ring
    if (!k.imRing) { k.slot = k.slotZiel = Math.atan2(e.x - prey.x, e.z - prey.z); }
    const [gx, gz] = this.ringPunkt(e, k, prey, pd, reach, dt);
    k.zx = prey.x; k.zz = prey.z;
    return [gx, gz, this.ankommen(e, k, gx, gz, spd)];
  }

  /** what its blow does now (level, planet, changes, rage, variant) */
  private schlagSchaden(e: Enemy) {
    let dmg = e.def.dmg * DMG_BY_LEVEL[e.level] * this.planet.schwierigkeit.schaden;
    const mods = e.def.mods;
    if (mods) {
      if (mods.includes('scheren')) dmg *= MOD.scheren;
      if (mods.includes('riese')) dmg *= MOD.giantDmg;
      if (mods.includes('glas')) dmg *= MOD.glassDmg;
      if (mods.includes('hoerner') && !e.def.ranged) dmg *= MOD.hoerner;
      if (e.rage) dmg *= MOD.rageDmg;
    }
    if (e.variant === 'blutung') dmg *= VAR.bloodDmg;
    return dmg;
  }
  /** the wind-up is over: the blow lands (only now, only when the blob is still close enough) or the shot leaves */
  private schlagen(e: Enemy, prey: Fighter, pd: number, gap: number, reach: number) {
    e.state = 'recover'; e.t = 0; e.cd = e.def.cd / this.planet.schwierigkeit.tempo;
    const sure = e.sure;
    e.sure = false;
    this.emit({ e: 'strike', id: e.id });
    const dmg = this.schlagSchaden(e);
    const venom = this.modOn(e, 'gift'), sticky = this.modOn(e, 'saugnapf'), bleed = this.bleeds(e);
    if (e.def.ranged) {
      const d = pd || 1, sp = e.def.healer ? 5.5 : 7;
      // the shot must be able to reach the far end of the range (workshop allows up to 8); factory ranges keep 1.6 s
      const life = Math.max(1.6, (reach + e.r + prey.r + 1) / sp);
      const s: Shot = { id: this.nextId++, x: e.x, z: e.z, vx: ((prey.x - e.x) / d) * sp, vz: ((prey.z - e.z) / d) * sp, life, foe: true, dmg, target: prey.id, source: 'tackle', crit: false, split: 0, skip: 0, by: e.id, gegner: this.gegnerName(e) };
      if (venom) s.venom = true;
      if (sticky) s.sticky = true;
      if (bleed) s.bleed = true;
      this.shots.push(s);
      this.emit({ e: 'shot', shot: s.id, foe: true });
    } else if (gap < reach + (sure ? MOD.hypReach + MOD.hypSure : this.modOn(e, 'zwickhand') ? MOD.zwickSure : 0.55)) {
      e.kx += ((prey.x - e.x) / (pd || 1)) * 2.5; e.kz += ((prey.z - e.z) / (pd || 1)) * 2.5;
      this.hurtBlob(prey, dmg, e.x, e.z, e.id, 'nah');
      if (this.modOn(e, 'hoerner') && prey.alive) {
        prey.kx += ((prey.x - e.x) / (pd || 1)) * MOD.hoernerKnock; prey.kz += ((prey.z - e.z) / (pd || 1)) * MOD.hoernerKnock;
        this.emit({ e: 'mod', mod: 'hoerner', id: e.id, x: e.x, z: e.z });
      }
      this.afflict(prey, dmg, venom, sticky, bleed, this.gegnerName(e));
    }
  }

  /** a springer crouches: the mark is where the blob stands now (on free ground), it will land just short of it */
  private sprungAnsage(e: Enemy, k: GegnerKi, prey: Fighter) {
    const S = GEGNER_KI.springer, flies = !!e.def.flies;
    const mark = { x: prey.x, z: prey.z, r: e.r };
    this.contain(mark, flies);
    const d = Math.hypot(mark.x - e.x, mark.z - e.z) || 1, back = Math.min(d, e.r + prey.r + 0.05);
    const land = { x: mark.x - ((mark.x - e.x) / d) * back, z: mark.z - ((mark.z - e.z) / d) * back, r: e.r };
    this.contain(land, flies);
    k.sprung = { phase: 'ansage', t: 0, fx: e.x, fz: e.z, tx: mark.x, tz: mark.z, lx: land.x, lz: land.z };
    e.state = 'leap'; e.t = 0; e.jumpCd = S.cd; k.vx = 0; k.vz = 0; k.ruht = false;
    this.emit({ e: 'sprung', id: e.id, phase: 'ansage', x: e.x, z: e.z, tx: mark.x, tz: mark.z, r: S.radius, dur: S.ansage });
  }
  /** the leap under way: crouch (it stands, looks at its mark), fly (over everything, no push), land (damage now, only round the mark) */
  private sprungStep(e: Enemy, k: GegnerKi, dt: number) {
    const S = GEGNER_KI.springer, L = k.sprung;
    if (!L) { e.state = 'chase'; return; }
    L.t += dt;
    if (L.phase === 'ansage') {
      const a = Math.atan2(L.tx - e.x, L.tz - e.z);
      e.yaw += wrapAngle(a - e.yaw) * (1 - Math.exp(-10 * dt));
      if (L.t < S.ansage) return;
      L.phase = 'flug'; L.t = 0; L.fx = e.x; L.fz = e.z; e.kx = 0; e.kz = 0;
      this.emit({ e: 'sprung', id: e.id, phase: 'flug', x: e.x, z: e.z, tx: L.lx, tz: L.lz, r: S.radius, dur: S.flug });
      this.emit({ e: 'mod', mod: 'sprung', id: e.id, x: e.x, z: e.z });
      return;
    }
    const s = clamp(L.t / S.flug), w = s * s * (3 - 2 * s);
    e.x = L.fx + (L.lx - L.fx) * w; e.z = L.fz + (L.lz - L.fz) * w;
    e.speedNow = Math.hypot(L.lx - L.fx, L.lz - L.fz) / S.flug;
    if (L.t < S.flug) return;
    // down: whoever stands round the mark is hit (not a blob in the air), and pushed away from it
    k.sprung = null; e.state = 'recover'; e.t = 0;
    this.contain(e, !!e.def.flies);
    const dmg = this.schlagSchaden(e) * S.anteil, hits: Fighter[] = [];
    for (const b of this.blobs) if (b.alive && !this.held.airborne(b) && b.body?.part !== 'sprungfuesse' && Math.hypot(b.x - L.tx, b.z - L.tz) - b.r < S.radius) hits.push(b);
    this.emit({ e: 'sprung', id: e.id, phase: 'landung', x: e.x, z: e.z, tx: L.tx, tz: L.tz, r: S.radius, dur: 0, hits: hits.map((b) => b.id) });
    const venom = this.modOn(e, 'gift'), sticky = this.modOn(e, 'saugnapf'), bleed = this.bleeds(e);
    for (const b of hits) {
      this.hurtBlob(b, dmg, e.x, e.z, e.id, 'flaeche', 'Sprungbeine');
      if (!b.alive) continue;
      const d = Math.hypot(b.x - e.x, b.z - e.z) || 1;
      b.kx += ((b.x - e.x) / d) * S.stoss * this.kn; b.kz += ((b.z - e.z) / d) * S.stoss * this.kn;
      this.afflict(b, dmg, venom, sticky, bleed, this.gegnerName(e));
    }
    e.cd = Math.max(e.cd, S.erholt);
  }
  /** a summoner's call is done: `n` helpers break out round it (never more than `limit` of its own alive) */
  private beschwoeren(e: Enemy) {
    const B = GEGNER_KI.beschwoerer, base = SPECIES[B.art], n = Math.min(B.n, B.limit - this.helferVon(e)), ids: number[] = [];
    const own: SpeciesDef = { ...base, hp: Math.max(3, Math.round(base.hp * B.leben)), dmg: Math.max(1, Math.round(base.dmg * B.schlag * 100) / 100), r: Math.max(0.3, base.r * B.groesse), xp: 1 };
    delete own.mods; delete own.variant;
    for (let i = 0; i < n; i++) {
      const a = this.rnd() * TAU, spot = { x: e.x + Math.sin(a) * (e.r + own.r + 0.4), z: e.z + Math.cos(a) * (e.r + own.r + 0.4), r: own.r };
      this.contain(spot, !!own.flies);
      const m = this.spawn(B.art, spot.x, spot.z, e.level, e.group, { own, mini: true, variant: null, wave: e.wave });
      m.aggro = true; m.herr = e.id;
      ids.push(m.id);
      this.emit({ e: 'spawn', id: m.id });
    }
    this.emit({ e: 'beschwoeren', id: e.id, phase: 'ruf', x: e.x, z: e.z, dur: 0, n: this.helferVon(e), ids });
  }
  /** Würgeschleim / Stachelkamm: the throw is told (it rears up), it leaves `GEGNER_KI.wurf` s later */
  private wurfAnsage(e: Enemy, prey: Fighter, mod: 'wuerg' | 'kamm') {
    this.kiOf(e).wurf = { mod, t: GEGNER_KI.wurf };
    this.emit({ e: 'ausholen', id: e.id, art: 'wurf', dur: GEGNER_KI.wurf, x: e.x, z: e.z, tx: prey.x, tz: prey.z, r: 0 });
  }
  /** the told throw leaves now, at the blob nearest now: Würgeschleim's sticky glob, or Stachelkamm's fan of spikes */
  private werfen(e: Enemy, mod: 'wuerg' | 'kamm', prey: Fighter) {
    this.emit({ e: 'mod', mod, id: e.id, x: e.x, z: e.z });
    if (mod === 'wuerg') this.throwAt(e, prey, this.blowOf(e) * MOD.wuergShare, MOD.wuergSpeed, 0, 'wuerg', true);
    else for (let i = 0; i < MOD.kammN; i++) this.throwAt(e, prey, this.blowOf(e) * MOD.kammShare, MOD.kammSpeed, (i - (MOD.kammN - 1) / 2) * MOD.kammSpread, 'kamm');
  }
  /** Trampelfüße: the stomp lands (its wind-up was told by 'ausholen' `stampf`) – the quake round it, pushes the blobs away */
  private stampfen(e: Enemy) {
    this.emit({ e: 'mod', mod: 'trampel', id: e.id, x: e.x, z: e.z });
    const dmg = this.blowOf(e) * MOD.trampelShare;
    for (const b of [...this.blobs]) {
      const d = Math.hypot(b.x - e.x, b.z - e.z);
      if (!b.alive || d - b.r - e.r > MOD.trampelR) continue;
      this.hurtBlob(b, Math.max(1, dmg), e.x, e.z, e.id, 'flaeche', 'Trampelfüße');
      if (b.alive) { b.kx += ((b.x - e.x) / (d || 1)) * MOD.trampelPush * this.kn; b.kz += ((b.z - e.z) / (d || 1)) * MOD.trampelPush * this.kn; }
    }
  }
  /** GM test bar: the leap now (announced as always), whatever the distance and the pause. false: it cannot (no blob, busy, a boss) */
  gegnerSprung(e: Enemy): boolean {
    const prey = this.preyOf(e);
    if (!prey || !e.alive || e.dummy || e.boss || e.state === 'leap') return false;
    e.aggro = true;
    this.sprungAnsage(e, this.kiOf(e), prey);
    return true;
  }

  /** no body stands in another: after everyone moved, a few rounds of pushing apart (bigger bodies give less, the boss not at all, the blob
   * only `trennung.held` of it); a springer in the air and a diving / leaping blob are left out */
  private trennen() {
    const T = GEGNER_KI.trennung;
    const list = this.enemies.filter((e) => e.alive && !e.dummy && e.ki?.sprung?.phase !== 'flug');
    const blobs = this.blobs.filter((b) => b.alive && b.body?.part !== 'sprungfuesse' && !this.held.airborne(b));
    // who an obstacle or the edge held back in the round before: it does not give way any more, the other one takes all of it
    let fest = new Set<Enemy>();
    for (let n = 0; n < T.runden; n++) {
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        for (let j = i + 1; j < list.length; j++) {
          const c = list[j];
          let ox = a.x - c.x, oz = a.z - c.z, od = Math.hypot(ox, oz);
          const min = a.r + c.r;
          if (od >= min) continue;
          if (od < 1e-4) { const t = (a.id * 2.399) % TAU; ox = Math.sin(t); oz = Math.cos(t); od = 1e-4; } else { ox /= od; oz /= od; }
          const fa = a.boss || (fest.has(a) && !fest.has(c)), fc = c.boss || (fest.has(c) && !fest.has(a));
          const push = min - od, wa = fa ? 0 : fc ? 1 : (c.r * c.r) / (a.r * a.r + c.r * c.r);
          a.x += ox * push * wa; a.z += oz * push * wa; c.x -= ox * push * (1 - wa); c.z -= oz * push * (1 - wa);
        }
        if (a.boss) continue;
        for (const b of blobs) {
          let ox = a.x - b.x, oz = a.z - b.z, od = Math.hypot(ox, oz);
          const min = a.r + b.r;
          if (od >= min) continue;
          if (od < 1e-4) { const t = (a.id * 2.399) % TAU; ox = Math.sin(t); oz = Math.cos(t); od = 1e-4; } else { ox /= od; oz /= od; }
          const push = min - od, held = fest.has(a) ? 1 : T.held;
          a.x += ox * push * (1 - held); a.z += oz * push * (1 - held); b.x -= ox * push * held; b.z -= oz * push * held;
        }
      }
      const next = new Set<Enemy>();
      for (const e of list) { const x = e.x, z = e.z; this.contain(e, !!e.def.flies); if (Math.abs(e.x - x) + Math.abs(e.z - z) > 1e-4) next.add(e); }
      fest = next;
    }
    // what an obstacle held fast is left: the blob gives way the rest
    for (const a of list) {
      if (a.boss) continue;
      for (const b of blobs) {
        const ox = b.x - a.x, oz = b.z - a.z, od = Math.hypot(ox, oz), min = a.r + b.r;
        if (od >= min || od < 1e-4) continue;
        b.x += (ox / od) * (min - od); b.z += (oz / od) * (min - od);
      }
    }
    for (const b of blobs) this.contain(b, this.flying);
  }

  // ---------------------------------------------------------------- enemies
  /** Break off even a pending strike, leap or summon when the last blob leaves. */
  private returnHome(e: Enemy, k: GegnerKi, dt: number) {
    e.aggro = false;
    e.state = 'idle';
    e.stare = e.kx = e.kz = 0;
    e.sure = false;
    k.sprung = k.wurf = k.pfad = null;
    k.stampf = k.rufT = k.vx = k.vz = 0;
    k.will = k.imRing = false;
    this.slide.delete(e.id);
    const d = Math.hypot(e.hx - e.x, e.hz - e.z);
    if (d < 0.05) { e.x = e.hx; e.z = e.hz; return; }
    const flies = !!e.def.flies;
    const [dx, dz] = this.lenken(e.x, e.z, e.r, e.hx, e.hz, e.side, flies, false, k.um);
    e.speedNow = Math.min(d / Math.max(dt, 1e-6), this.speedOf(e) * this.specialWalkTempo(e));
    e.x += dx * e.speedNow * dt; e.z += dz * e.speedNow * dt;
    e.yaw += wrapAngle(Math.atan2(dx, dz) - e.yaw) * (1 - Math.exp(-8 * dt));
    this.contain(e, flies);
  }

  /** Last word after knockback, leaps and crowd separation. */
  private limitPoi(e: Enemy) {
    const p = e.poi!;
    const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz);
    if (d <= p.leashRadius) return;
    e.x = p.x + dx * p.leashRadius / d; e.z = p.z + dz * p.leashRadius / d;
    if (!this.frei(e.x, e.z, e.r, !!e.def.flies)) { e.x = e.hx; e.z = e.hz; }
  }

  private enemyStep(e: Enemy, dt: number) {
    const drag = Math.exp(-7 * this.grip * dt);
    const k = e.dummy ? null : this.kiOf(e);
    // a springer in the air flies its own way (no push, no knock)
    if (k?.sprung?.phase !== 'flug') { e.x += e.kx * dt; e.z += e.kz * dt; }
    e.kx *= drag; e.kz *= drag;
    e.speedNow = 0;
    if (e.dummy || !k) return;
    e.cd -= dt; e.healCd -= dt; e.t += dt; e.jumpCd -= dt;
    if (e.klebT) {
      if (this.has('klettfuesse')) this.messung.wirkung('klettfuesse').langsam += Math.min(dt, e.klebT);
      e.klebT = Math.max(0, e.klebT - dt);
    }
    if (e.hp < e.max && this.modOn(e, 'leucht')) e.hp = Math.min(e.max, e.hp + e.max * MOD.glow * dt); // leuchtkörper
    const prey = this.preyOf(e);
    if (e.poi) {
      if (!prey) return this.returnHome(e, k, dt);
      e.aggro = true;
    }
    if (!prey) return;
    const pd = Math.hypot(prey.x - e.x, prey.z - e.z);
    const mods = e.def.mods;
    // Gespräch 5: the pauses of the timed changes run while it is awake; the guard of Unbeugsam, the veil, the flight run out
    if (e.modCd && e.aggro) for (const id in e.modCd) e.modCd[id] -= dt;
    if (e.guard) e.guard = Math.max(0, e.guard - dt);
    if (e.veil) e.veil = Math.max(0, e.veil - dt);
    if (e.flee) {
      e.flee = Math.max(0, e.flee - dt);
      // schreckhaft: it mends on the way
      e.hp = Math.min(e.max, e.hp + e.max * MOD.schreckHeal / MOD.schreckTime * dt);
    }
    if (mods) {
      // schwabbelleib: a used cushion grows back
      if (mods.includes('schwabbel') && (e.pads ?? MOD.wabbelPads) < MOD.wabbelPads) {
        e.padT = (e.padT ?? 0) + dt;
        if (e.padT >= MOD.wabbelBack) { e.padT = 0; e.pads = (e.pads ?? 0) + 1; }
      }
      // schreckhaft: once, low on life, it gives a start and runs away (not in the middle of a leap)
      if (mods.includes('schreck') && !e.scared && e.aggro && e.hp > 0 && e.hp / e.max < MOD.schreckBelow && e.state !== 'leap') {
        e.scared = true; e.flee = MOD.schreckTime; e.state = 'chase'; e.stare = 0; e.sure = false;
        this.emit({ e: 'mod', mod: 'schreck', id: e.id, x: e.x, z: e.z });
      }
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
    k.rolle = rolleAus(e.sp, e.def, e.tune?.typ);
    const reach = this.reachOf(e);
    const spd = this.speedOf(e);
    if (!e.aggro) { // only explicitly sleeping GM placements
      const [sight, alone] = this.sightOf(e);
      if (pd < sight) { for (const o of this.enemies) if (o.group === e.group && !o.poi) o.aggro = true; }
      else if (pd < alone) e.aggro = true;
    }
    const hyp = e.variant === 'hypnose', hypRange = hyp ? VAR.hypRange : MOD.hypRange;
    const gap = pd - prey.r - e.r;
    let gx = e.hx, gz = e.hz, want = 0;
    // a healer heals (the most hurt one first; also a shooter or a melee the workshop made a healer)
    if (e.def.healer && e.healCd <= 0) this.heilen(e, k);
    if (e.aggro && this.stares(e)) e.hypCd -= dt;
    if (e.aggro && k.ruf > 0) k.ruf -= dt;
    // backing off (ranged, summoner, healer without a front) counts in real time, its wind-ups too: never longer than `fern.weg` s in a row
    if (k.band === -1 && (k.weg += dt) > GEGNER_KI.fern.weg) { k.band = 0; k.weg = 0; k.rast = GEGNER_KI.fern.rast; }
    // Trampelfüße: the stomp told before lands now; Würgeschleim / Stachelkamm: the throw told before leaves now
    if (k.stampf > 0 && (k.stampf -= dt) <= 0) { k.stampf = 0; this.stampfen(e); }
    if (k.wurf && (k.wurf.t -= dt) <= 0) { const w = k.wurf; k.wurf = null; if (e.aggro && !e.flee) this.werfen(e, w.mod, prey); }
    if (e.state === 'leap') {
      // Runde 3: the announced leap (crouch with the mark, fly, land)
      this.sprungStep(e, k, dt);
      k.will = false; k.gx = e.x; k.gz = e.z; k.vx = 0; k.vz = 0;
      if (e.state === 'leap') return;
    }
    if (!e.aggro) {
      const a = e.t * 0.4 + e.id;
      gx = e.hx + Math.cos(a) * 1.1; gz = e.hz + Math.sin(a * 1.3) * 1.1; want = spd * 0.3;
      e.state = 'idle';
    } else if (e.state === 'ruf') {
      // Runde 3: a summoner calls (it stands); then its helpers come
      if ((k.rufT -= dt) <= 0) { k.rufT = 0; k.ruf = GEGNER_KI.beschwoerer.cd; e.state = 'chase'; this.beschwoeren(e); }
    } else if (e.flee) {
      // Gespräch 5 – schreckhaft: away from the blob, fast (no blow on the way)
      gx = e.x * 2 - prey.x; gz = e.z * 2 - prey.z; want = spd * MOD.schreckSpeed;
      e.state = 'chase';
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
      if (e.t >= this.ausholOf(e)) this.schlagen(e, prey, pd, gap, reach);
    } else {
      if (e.state === 'recover' && e.t > 0.45) e.state = 'chase';
      if (e.state === 'idle') e.state = 'chase';
      const S = GEGNER_KI.springer;
      // hypnoblick: when the blob is in sight and not guarded, it starts to stare instead of walking on
      if (e.state === 'chase' && e.hypCd <= 0 && this.stares(e) && gap < hypRange && prey.dazeLock <= 0 && !e.sure) {
        e.stare = MOD.hypWarn; e.hypCd = hyp ? VAR.hypCd : MOD.hypCd;
        this.emit({ e: 'stare', id: e.id, who: prey.id });
      } else if (gap < reach + (e.sure ? MOD.hypReach : 0) && e.cd <= 0 && e.state === 'chase') {
        // Runde 3: the wind-up is told – the blow lands (or the shot leaves) after `dur` s ('strike')
        e.state = 'windup'; e.t = 0;
        this.emit({ e: 'ausholen', id: e.id, art: e.def.ranged ? 'fern' : 'nah', dur: this.ausholOf(e), x: e.x, z: e.z, tx: prey.x, tz: prey.z, r: 0 });
      } else if (e.state === 'chase' && mods?.includes('sprung') && !e.def.ranged && e.jumpCd <= 0 && gap > Math.max(S.min, reach + 0.5) && gap < S.max) {
        // sprungbeine (Runde 3: announced – mark, crouch, leap; damage only on landing)
        this.sprungAnsage(e, k, prey);
        k.will = false; k.gx = e.x; k.gz = e.z;
        return;
      } else if (e.state === 'chase' && k.rolle === 'beschwoerer' && k.ruf <= 0 && this.helferVon(e) < GEGNER_KI.beschwoerer.limit) {
        // a summoner starts to call (told: the helpers come after `dur` s)
        e.state = 'ruf'; e.t = 0; k.rufT = GEGNER_KI.beschwoerer.ruf;
        this.emit({ e: 'beschwoeren', id: e.id, phase: 'ansage', x: e.x, z: e.z, dur: k.rufT, n: this.helferVon(e) });
      } else if (e.state === 'chase') { k.zx = NaN; [gx, gz, want] = this.wohin(e, k, prey, pd, gap, reach, spd, dt); if (Number.isNaN(k.zx)) { k.zx = gx; k.zz = gz; } }
    }
    // Gespräch 5: the changes that act by themselves (shriek, glob, spikes, stomp, veil, hops)
    if (mods && e.aggro && e.alive && e.stare <= 0 && e.state !== 'windup' && e.state !== 'ruf' && !e.flee) this.modMoves(e, prey, gap, pd);
    // Gespräch 8: the map's ground under it (Moor / Sand slow, Eis slides; nothing on the factory level)
    const flies = !!e.def.flies, eg = this.groundAt(e.x, e.z, flies), wg = this.gripOn(eg);
    k.gx = gx; k.gz = gz; k.will = e.aggro && want > 0;
    // a way round found after getting stuck: its next waypoint first (until it is used up, too old, or the goal is free to walk to)
    if (k.pfad && want > 0) {
      k.pfadT += dt;
      while (k.pfad.length && Math.hypot(k.pfad[0][0] - e.x, k.pfad[0][1] - e.z) < 0.6) k.pfad.shift();
      if (!k.pfad.length || k.pfadT > GEGNER_KI.stecken.pfadZeit) k.pfad = null;
      else { gx = k.pfad[0][0]; gz = k.pfad[0][1]; want = Math.max(want, this.speedOf(e) * 0.8); }
    } else if (want <= 0) k.pfad = null;
    let dx = 0, dz = 0;
    if (want > 0 && Math.hypot(gx - e.x, gz - e.z) > 0.05) {
      let [mx, mz] = this.lenken(e.x, e.z, e.r, gx, gz, e.side, flies, k.umweg > 0, k.um);
      // stuck before: a short detour sideways (the other side round the obstacle)
      if (k.umweg > 0) {
        k.umweg = Math.max(0, k.umweg - dt);
        const c = Math.cos(1.1 * e.side), s = Math.sin(1.1 * e.side);
        [mx, mz] = [mx * c - mz * s, mx * s + mz * c];
      }
      const w = eg ? want * eg.tempo : want;
      dx = mx * w; dz = mz * w;
    }
    // soft steering: the way it really walks follows the wish (it turns and stops smoothly, no twitching)
    const f = 1 - Math.exp(-GEGNER_KI.lenk * dt);
    k.vx += (dx - k.vx) * f; k.vz += (dz - k.vz) * f;
    let mvx = k.vx, mvz = k.vz;
    if (wg < 1) {
      // ice: it keeps part of its way and turns slowly
      const s = this.slide.get(e.id) ?? [0, 0], ki = 1 - Math.exp(-7 * wg * dt);
      s[0] += (mvx - s[0]) * ki; s[1] += (mvz - s[1]) * ki;
      this.slide.set(e.id, s);
      mvx = s[0]; mvz = s[1];
    } else if (GRID) this.slide.delete(e.id);
    if (mvx || mvz) { e.x += mvx * dt; e.z += mvz * dt; e.speedNow = Math.hypot(mvx, mvz); }
    // stuck: wanting to walk but getting less than `anteil` of the way for `zeit` s → the other side round it and a short detour
    const ST = GEGNER_KI.stecken;
    if (k.will && want > 0.2) {
      // Progress on sticky ground is intentionally below the usual stuck threshold.
      k.steckT += dt; k.soll += want * (eg === BODEN_INFO.zaeh ? eg.tempo : 1) * dt;
      if (k.steckT >= ST.zeit) {
        if (Math.hypot(e.x - k.lx, e.z - k.lz) < k.soll * ST.anteil) {
          // the first time: the other side round it; again soon after: look for a way round (a narrow place it does not fit through)
          if (this.time - k.steckZ < ST.wieder && !k.pfad) { k.pfad = this.wegSuche(e.x, e.z, e.r, k.zx, k.zz, flies); k.pfadT = 0; k.umweg = 0; }
          else { e.side = -e.side; k.umweg = ST.umweg; }
          k.steckZ = this.time;
        }
        k.steckT = 0; k.soll = 0; k.lx = e.x; k.lz = e.z;
      }
    } else { k.steckT = 0; k.soll = 0; k.lx = e.x; k.lz = e.z; }
    // wind: fliers feel it more, the armoured beetle less
    if (this.windX || this.windZ) { const w = flies ? WORLD.windFly : e.sp === 'panzer' ? WORLD.windHeavy : 1; e.x += this.windX * w * dt; e.z += this.windZ * w * dt; }
    const face = e.aggro && !e.flee ? Math.atan2(prey.x - e.x, prey.z - e.z) : want > 0 ? Math.atan2(gx - e.x, gz - e.z) : e.yaw;
    e.yaw += wrapAngle(face - e.yaw) * (1 - Math.exp(-8 * dt));
    // Runde 3: pushing apart comes for everyone at once after all have moved (`trennen`)
    this.contain(e, flies);
  }

  /** how far an enemy's blow or shot reaches (from its edge to the blob's edge); the GM's debug view draws it too */
  reachOf(e: Enemy) {
    const elite = e.variant === 'elite';
    return e.def.range + (this.modOn(e, 'augen') ? MOD.sightReach : 0) + (this.modOn(e, 'zwickhand') ? MOD.zwickReach : 0) + (elite ? VAR.eliteReach : 0);
  }

  /** how far an enemy sees (from its middle to the blob's): `sight` wakes its whole group, `alone` (0 = none) only itself. Night shortens
   * both; the GM's debug view draws them */
  sightOf(e: Enemy): [number, number] {
    if (e.poi) return [e.poi.aggroRadius, 0];
    const elite = e.variant === 'elite';
    // night: every enemy sees less far
    const sight = (this.modOn(e, 'augen') ? MOD.sight : 5.4) * this.seeK;
    // hypnoaugen: it sees you from very far and sets off alone (its group wakes when you come close, as always); the elite sees further still
    const alone = Math.max(this.modOn(e, 'hypnoaugen') ? MOD.hypSight * this.seeK : 0, elite ? sight : 0) + (elite ? VAR.eliteSight * this.seeK : 0);
    return [sight, alone];
  }

  private shotStep(s: Shot, dt: number) {
    // Gespräch 10: the hero's own shots fly by their own rule (only their target, once; fizzle when it is gone)
    if (s.hero) { this.held.shotStep(s, dt); return; }
    const t = s.foe ? this.blobs.find((b) => b.id === s.target && b.alive) : this.enemies.find((e) => e.id === s.target && e.alive);
    if (t) {
      const dx = t.x - s.x, dz = t.z - s.z, d = Math.hypot(dx, dz) || 1, sp = Math.hypot(s.vx, s.vz);
      const turn = 1 - Math.exp(-(s.foe ? 1.2 : 9) * dt);
      s.vx += ((dx / d) * sp - s.vx) * turn; s.vz += ((dz / d) * sp - s.vz) * turn;
    }
    s.x += s.vx * dt; s.z += s.vz * dt; s.life -= dt;
    if (this.windX || this.windZ) { s.x += this.windX * WORLD.windShot * dt; s.z += this.windZ * WORLD.windShot * dt; }
    if (s.foe) {
      for (const b of this.blobs) {
        if (!b.alive || Math.hypot(b.x - s.x, b.z - s.z) > b.r + 0.18) continue;
        s.life = 0;
        this.emit({ e: 'burst', x: s.x, z: s.z, foe: true, r: 0.6 });
        this.hurtBlob(b, s.dmg, s.x - s.vx, s.z - s.vz, s.by, 'fern', s.angriff, s.gegner);
        this.afflict(b, s.dmg, !!s.venom, !!s.sticky, !!s.bleed, s.gegner);
        break;
      }
      return;
    }
    for (const e of this.enemies) {
      if (!e.alive || e.id === s.skip || Math.hypot(e.x - s.x, e.z - s.z) > e.r + 0.25) continue;
      s.life = 0;
      this.emit({ e: 'burst', x: e.x, z: e.z, foe: false, r: s.split >= 2 ? 1.5 : 0.7 });
      this.hurtEnemy(e, s.dmg, s.crit, s.source, s.x - s.vx, s.z - s.vz, 2.2, s.teil ? 'Teilstücke' : undefined);
      if (s.split >= 2) for (const o of this.enemies) if (o !== e && o.alive && Math.hypot(o.x - e.x, o.z - e.z) < 1.5 + o.r) this.hurtEnemy(o, Math.round(s.dmg * 0.4), false, s.source, e.x, e.z, 2, s.teil ? 'Teilstücke' : undefined);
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

  // ---------------------------------------------------------------- GM live bar: what the GM does in a test run (src/game/gmlive.ts calls these)
  /** can an enemy of radius `r` stand at (x, z)? Inside the field, not in a plant, a stone, the pond, the caterpillar or a whole meteor */
  walkable(x: number, z: number, r = 0.7): boolean {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    if (Math.abs(x) > HALF_X - 0.8 || Math.abs(z) > HALF_Z - 0.8) return false;
    for (const o of OBSTACLES) if (Math.hypot(x - o.x, z - o.z) < o.r + r * 0.5) return false;
    for (const m of this.meteors) if (!m.burst && Math.hypot(x - m.x, z - m.z) < m.r + r * 0.5) return false;
    return true;
  }

  /** a new group number for what the GM places (enemies of one group wake together) */
  gmGroup() { return GM_GROUP + this.gmNo++; }

  /** GM: one enemy breaks out of the ground at (x, z) – round the blob when they are missing – after `t` s (queued, so the picture gets its 'spawn'
   * with the usual break-out). It joins the running wave (the stage waits for it like for its own; `extra` keeps `total` true), in a group of its
   * own (`group` to share one), awake unless `aggro: false`, with `mods` on top of the species' own (each gives more experience, like an encounter's mutant).
   * false: unknown kind, level outside 1–3, the run is over, or (x, z) is not walkable. */
  gmPlace(sp: Species, level: number, o: { x?: number; z?: number; mods?: readonly ModId[]; aggro?: boolean; t?: number; group?: number } = {}): boolean {
    if (!Object.hasOwn(SPECIES, sp) || !Number.isInteger(level) || level < 1 || level > 3 || this.over) return false;
    const at = o.x !== undefined && o.z !== undefined;
    if (at && !this.walkable(o.x!, o.z!, SPECIES[sp].r)) return false;
    const mods = [...new Set(o.mods ?? [])];
    const tune: Tune | undefined = mods.length ? { mods, hpMul: 1, dmgMul: 1, sizeMul: 1, xpMul: 1 + ENCOUNTER.xp * mods.length } : undefined;
    const t = Number.isFinite(o.t) ? Math.max(0.02, o.t!) : 0.05;
    this.spawnQueue.push({ sp, level, t, wave: this.wave, group: o.group ?? this.gmGroup(), x: at ? o.x : undefined, z: at ? o.z : undefined, aggro: o.aggro, tune, gm: true });
    this.extra++;
    return true;
  }

  /** GM: a group of `n` breaks out of the ground round the blob, one after the other, awake (Verstärkung); returns how many come */
  gmReinforce(sp: Species, level: number, n: number, mods: readonly ModId[] = []): number {
    const group = this.gmGroup();
    let k = 0;
    for (let i = 0; i < n; i++) if (this.gmPlace(sp, level, { mods, aggro: true, t: ENCOUNTER.first + i * ENCOUNTER.gap, group })) k++;
    return k;
  }

  /** take one off the field: no kill (no experience, no DNA, nothing counted), `extra` shrinks so `total` stays true; 'vanish' tells the picture */
  private vanish(e: Enemy) {
    e.alive = false; e.hp = 0;
    // the boss and its brood are not in `extra` (they count by themselves)
    if (!e.mini && !e.boss && !e.brood) this.extra--;
    if (this.focus === e.id) this.focus = 0;
    this.emit({ e: 'vanish', id: e.id, x: e.x, z: e.z });
    if (e.boss) this.bossDown(e, false);
  }

  /** GM: take a wave enemy off the field. Dummies and optional guardians stay. */
  gmRemove(id: number): boolean {
    const e = this.enemies.find((v) => v.id === id && activeWaveFoe(v));
    if (!e) return false;
    this.vanish(e);
    return true;
  }

  /** GM: take every wave enemy off (`wave` given: only that wave's), the newcomers still on their way too; returns how many went. Nothing hangs: the empty
   * wave ends as always in the next step (unless the spawn rate holds the run, then "Welle jetzt" goes on) */
  gmRemoveAll(wave?: number): number {
    let n = 0;
    for (const e of this.enemies) if (activeWaveFoe(e) && (wave === undefined || e.wave === wave)) { this.vanish(e); n++; }
    const keep = wave === undefined ? [] : this.spawnQueue.filter((q) => q.wave !== wave);
    // the boss's brood is not in `extra`
    const gone = this.spawnQueue.length - keep.length, broods = this.spawnQueue.filter((q) => q.brood && !keep.includes(q)).length;
    this.spawnQueue = keep;
    this.extra -= gone - broods;
    return n + gone;
  }

  /** GM: the blobs (the split ones too) get all their life back; poison, bleeding, slow and daze end. Comes as 'heal' (the picture's heal light) */
  gmHealFull(): number {
    if (this.over) return 0;
    let sum = 0;
    for (const b of this.blobs) {
      if (!b.alive) continue;
      const amount = Math.max(0, Math.round(b.max - b.hp));
      b.giftVon = b.blutVon = undefined;
      this.messung.heilung('GM', b.max - b.hp, b.max - b.hp, !b.main);
      b.hp = b.max;
      b.poison = 0; b.poisonAcc = 0; b.bleed = 0; b.bleedN = 0; b.bleedAcc = 0; b.slow = 0; b.snaredUntil = 0; b.daze = 0;
      sum += amount;
      this.emit({ e: 'heal', who: b.id, amount });
    }
    return sum;
  }

  /** GM: one level up now (the experience the step needs is given; the level-up choice follows as always). false: already at the top */
  gmLevelUp(): boolean {
    if (this.over || this.level >= MAX_LEVEL) return false;
    this.xpGained += Math.max(0, this.xpNeed - this.xp);
    this.xp = Math.max(this.xp, this.xpNeed);
    while (this.level < MAX_LEVEL && this.xp >= this.xpNeed) {
      this.xp -= this.xpNeed; this.level++; this.pending++;
      this.emit({ e: 'levelup', level: this.level });
    }
    return true;
  }

  /** GM: a random encounter now (drawn like the one after a stage: the running stage's pool first, then the other stages'). The enemies still on the
   * field stay; when the encounter is beaten the next stage follows. false: none can be drawn, one is on already, or the finale runs */
  gmEncounter(): boolean {
    if (this.over || this.encore || this.swarmed || this.encounter) return false;
    const before = this.phase, n = this.stageCount;
    this.phase = 'between';
    for (let k = 0; k < n; k++) if (this.startBetween((this.stage + k) % n)) return true;
    this.phase = before;
    return false;
  }

  /** GM "Welle jetzt": what comes next comes now – the next stage (an encounter on the field is left unfinished), after the last stage the finale, in the
   * finale its next swarm wave. The enemies on the field stay. null: nothing left to come */
  gmWaveNow(): 'stage' | 'finale' | 'wave' | null {
    if (this.over || this.encore) return null;
    if (this.swarmed) {
      if (this.swarmLeft <= 0) return null;
      this.launchWave();
      return 'wave';
    }
    this.encounter = null;
    if (this.stage + 1 < this.stageCount) { this.startStage(this.stage + 1, false); return 'stage'; }
    this.startFinale();
    return 'finale';
  }

  /** GM "Stufe überspringen": the running wave goes off the field (with its newcomers), then the next one comes now. 'end': it was the last */
  gmSkip(): 'stage' | 'finale' | 'wave' | 'end' | null {
    if (this.over || this.encore) return null;
    this.gmRemoveAll(this.wave);
    return this.gmWaveNow() ?? 'end';
  }

  /** BOSSPHASE (GM live bar, "Bossphase auslösen"): true while there is something to call – the boss is still to come (or on its way), or it is
   * on the field and has a later phase. Without a boss on this planet always false (the button stays grey). */
  get bossReady(): boolean {
    const B = this.boss;
    return !!B && !this.over && !this.encore && (B.state === 'warten' || B.state === 'auftritt'
      || (B.state === 'tot' && this.bossQueue.length > 1) || (B.state === 'kampf' && B.phase + 1 < B.of && B.wandel <= 0));
  }
  /** GM: the boss now – still to come: its entrance starts at once (stages, encounters and swarm waves still to come are skipped; the enemies on the
   * field stay); on its way: it breaks out now; on the field: its next phase begins now. false: nothing to call (see `bossReady`) */
  startBossPhase(): boolean {
    const B = this.boss;
    if (!B || !this.bossReady) return false;
    if (B.state === 'warten') {
      this.encounter = null;
      this.swarmed = true; this.phase = 'finale'; this.swarmLeft = 0;
      this.spawnQueue = this.spawnQueue.filter((q) => q.gm || q.wave === this.wave);
      this.bossIntro(true);
      return true;
    }
    if (B.state === 'auftritt') { B.t = Math.min(B.t, 0.02); return true; }
    if (B.state === 'tot') {
      if (this.bossQueue.length <= 1) return false;
      B.t = 0;
      this.nextBoss();
      const N = this.boss;
      if (!N) return false;
      if (N.state === 'warten') {
        this.encounter = null; this.swarmed = true; this.phase = 'finale'; this.swarmLeft = 0;
        this.spawnQueue = this.spawnQueue.filter((q) => q.gm || q.wave === this.wave);
        this.bossIntro(true);
      }
      return true;
    }
    const e = this.enemies.find((v) => v.id === B.id && v.alive);
    if (!e) return false;
    this.bossEnterPhase(e, B.phase + 1, true);
    return true;
  }

  // ---------------------------------------------------------------- the boss (src/game/boss.ts)
  /** brood on the field and on its way */
  broodCount() { return this.enemies.filter((e) => e.alive && e.brood).length + this.spawnQueue.filter((q) => q.brood).length; }
  /** does phase `i` throw brood here (on, and its kind is not off on this planet)? */
  private broodOn(i: number) { const b = this.bossSet?.phasen[i]?.brut; return !!b && b.an && this.planet.gegner[b.sp]?.an !== false; }

  /** a hit on the boss that the shield or the change held off: a spark, not more often than every 0.25 s */
  private bossBlock(e: Enemy) {
    if (this.blockT > 0) return;
    this.blockT = 0.25;
    this.emit({ e: 'bossBlock', id: e.id, x: e.x, z: e.z });
  }

  /** the boss's entrance: banner and rumble now, it breaks out `AUFTRITT` s later (`fast`: 1.2 s, the GM's call) a few metres from the blob,
   * towards the middle of the field, on free ground */
  private bossIntro(fast: boolean) {
    const B = this.boss!, S = this.bossSet!;
    this.wave++; this.quiet = 0;
    B.state = 'auftritt'; B.t = fast ? BOSS_MOVES.comeFast : BOSS_TIMES.AUFTRITT;
    this.zuAbschnitt('boss');
    const b = this.main, r = S.groesse;
    const toMid = Math.atan2(-b.x, -b.z) + (this.rnd() - 0.5) * 1.2;
    let spot = { x: b.x, z: b.z + BOSS_MOVES.come, r };
    for (let k = 0; k < 12; k++) {
      const a = toMid + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.55;
      const s = { x: b.x + Math.sin(a) * BOSS_MOVES.come, z: b.z + Math.cos(a) * BOSS_MOVES.come, r };
      this.contain(s, false);
      spot = s;
      if (this.walkable(s.x, s.z, r) && Math.hypot(s.x - b.x, s.z - b.z) > BOSS_MOVES.come * 0.6) break;
    }
    B.x = spot.x; B.z = spot.z;
    this.emit({ e: 'bossIntro', name: S.name, text: S.text, x: B.x, z: B.z, phases: B.of, strength: B.strength });
  }

  /** it breaks out of the ground: its own values (life and blow times the planet's strength), awake, phase 1 */
  /** Auftrag 005: factors of a station boss (the existing boss scaled to the short station run; station difficulty applies on top) */
  private bossLifeK() { return this.station ? STATION_BOSS.leben * (this.station.schwierigkeit.leben ?? 1) : 1; }
  private bossDmgK() { return this.station ? STATION_BOSS.schaden * (this.station.schwierigkeit.schaden ?? 1) : 1; }
  private bossSpawn() {
    const B = this.boss!, S = this.bossSet!, k = B.strength;
    const mods = S.mods ?? [];
    const own: SpeciesDef = {
      name: S.name, hp: Math.max(1, Math.round(S.leben * k * this.bossLifeK() * bossLifeMul(mods))),
      dmg: S.schaden * k * this.bossDmgK() * bossDmgMul(mods), speed: S.tempo, r: S.groesse * bossSizeMul(mods), xp: S.erfahrung,
      cd: BOSS_MOVES.blowCd, range: BOSS_MOVES.reach, gives: 'panzer', colour: '#ff8a3a',
    };
    if (mods.length) own.mods = [...mods];
    // its species is only a stand-in (the picture, the HUD and the analysis know it by `boss`): the armoured beetle, or a kind that is on here
    const SP = Object.keys(SPECIES) as Species[];
    const sp: Species = this.planet.gegner.panzer?.an !== false ? 'panzer' : SP.find((q) => this.planet.gegner[q]?.an !== false) ?? 'panzer';
    const e = this.spawn(sp, B.x, B.z, 1, BOSS_GROUP, { own, variant: null });
    e.boss = true; e.aggro = true; e.hp = e.max = own.hp; e.r = own.r; e.cd = 1.2;
    if (mods.includes('schwabbel')) { e.pads = MOD.wabbelPads; e.padT = MOD.wabbelBack; }
    B.state = 'kampf'; B.id = e.id; B.stats.came = this.time;
    this.emit({ e: 'spawn', id: e.id });
    this.emit({ e: 'bossArrive', id: e.id, x: e.x, z: e.z });
    this.bossPush(e, 2.2, 7);
    this.bossEnterPhase(e, 0, false);
    // Adds: Begleiter, die mit ihm am Auftritt erscheinen und mit ihm zerfallen
    if (S.adds.an) {
      for (let i = 0; i < S.adds.anzahl; i++) {
        const a = (i / Math.max(1, S.adds.anzahl)) * TAU + this.rnd() * 0.5, d = e.r + 1.2 + (i % 2) * 0.55;
        const spot = { x: e.x + Math.sin(a) * d, z: e.z + Math.cos(a) * d, r: 0.7 };
        this.contain(spot, false);
        const ad = this.spawn(S.adds.sp, spot.x, spot.z, S.adds.level, BOSS_GROUP, { wave: this.wave });
        ad.add = true; ad.aggro = true;
        ad.kx = Math.sin(a) * 2.4 * this.kn; ad.kz = Math.cos(a) * 2.4 * this.kn;
        this.emit({ e: 'spawn', id: ad.id });
      }
    }
  }

  /** the next boss of this planet's queue waits for its entrance */
  private nextBoss() {
    if (this.bossQueue.length <= 1) return;
    this.bossQueue.shift();
    this.blockT = 0;
    const cur = this.bossQueue[0];
    this.boss = this.makeBossRun(cur.set, cur.strength);
  }

  /** blobs close by are thrown away from the boss (its arrival, a change of phase, the stamp) */
  private bossPush(e: Enemy, reach: number, force: number) {
    for (const b of this.blobs) {
      if (!b.alive) continue;
      const d = Math.hypot(b.x - e.x, b.z - e.z) || 1;
      if (d > e.r + b.r + reach) continue;
      b.kx += ((b.x - e.x) / d) * force * this.kn; b.kz += ((b.z - e.z) / d) * force * this.kn;
    }
  }

  /** phase `i` begins (`change`: a change of phase – the transformation, the event; else the first one at the arrival) */
  private bossEnterPhase(e: Enemy, i: number, change: boolean) {
    const B = this.boss!, S = this.bossSet!, P = S.phasen[i];
    const last = B.stats.phases[B.stats.phases.length - 1];
    if (last) last.dauer = this.time - last.start;
    B.phase = i; B.phaseT = 0; B.act = null; B.shield = 0; B.block = 0;
    B.cds = P.faehigkeiten.map((_, j) => 1.4 + j * 1.1);
    B.broodT = change ? 1.4 : 3; B.broodN = 0; B.healT = BOSS_TIMES.HEIL_TAKT;
    e.state = 'chase'; e.cd = Math.max(e.cd, 0.8);
    B.stats.phases.push({ name: P.name, start: this.time, dauer: 0 });
    if (!change) return;
    B.wandel = BOSS_TIMES.WANDEL;
    this.quiet = 0;
    this.emit({ e: 'bossPhase', id: e.id, index: i, of: B.of, name: P.name, x: e.x, z: e.z });
    this.bossPush(e, 2.5, 8);
  }

  /** has the next phase's trigger come? */
  private bossTrigger(e: Enemy): boolean {
    const B = this.boss!, next = this.bossSet!.phasen[B.phase + 1];
    if (!next) return false;
    const a = next.ausloeser;
    if (a.art === 'leben') return (e.hp / e.max) * 100 <= a.wert;
    if (a.art === 'zeit') return B.phaseT >= a.wert;
    // all brood gone (and some was thrown in this phase, unless this phase throws none), not before `wert` s
    return B.phaseT >= a.wert && this.broodCount() === 0 && (B.broodN > 0 || !this.broodOn(B.phase));
  }

  /** the boss is beaten (`killed`) or was taken off by the GM: the analysis gets its numbers, its brood bursts with it (killed: counted) */
  private bossDown(e: Enemy, killed: boolean) {
    const B = this.boss;
    if (!B || B.state === 'tot') return;
    B.state = 'tot'; B.act = null; B.shield = 0; B.wandel = 0; B.t = BOSS_TIMES.NACHHALL;
    const last = B.stats.phases[B.stats.phases.length - 1];
    if (last) last.dauer = this.time - last.start;
    this.spawnQueue = this.spawnQueue.filter((q) => !q.brood);
    this.emit({ e: 'bossDown', id: e.id, name: B.name, x: e.x, z: e.z, time: this.time - B.stats.came });
    for (const o of this.enemies) if (o.alive && (o.brood || o.add)) { if (killed) this.kill(o); else this.vanish(o); }
  }

  /** the boss's brain, in place of `enemyStep`: phase triggers, healing, brood, its moves and its walk */
  private bossStep(e: Enemy, dt: number) {
    const drag = Math.exp(-7 * this.grip * dt);
    e.x += e.kx * dt; e.z += e.kz * dt; e.kx *= drag; e.kz *= drag;
    e.speedNow = 0; e.t += dt;
    const B = this.boss, S = this.bossSet;
    if (!B || !S || B.state !== 'kampf') { this.contain(e, false); return; }
    const P = S.phasen[B.phase];
    const mods = S.mods ?? [], has = (id: ModId) => mods.includes(id);
    B.phaseT += dt;
    // worn out after MUEDE s: no healing, no shield, no new brood (a fight can never last for ever)
    const tired = this.time - B.stats.came > BOSS_TIMES.MUEDE;
    let prey: Fighter | null = null, pd = 1e9;
    for (const b of this.blobs) { if (!b.alive) continue; const d = Math.hypot(b.x - e.x, b.z - e.z); if (d < pd) { pd = d; prey = b; } }
    if (!prey) return;
    if (B.shield > 0) { B.shield = tired ? 0 : B.shield - dt; if (B.shield <= 0) { B.shield = 0; B.block = 0; this.emit({ e: 'bossShieldEnd', id: e.id }); } }
    // Phänotyp: Leuchtkörper (Regeneration), Schwabbelleib (Polster wachsen nach), Schattenschleier, Ruf, Schreck, Wut
    if (!tired && has('leucht') && e.hp < e.max) e.hp = Math.min(e.max, e.hp + e.max * MOD.glow * dt);
    if (has('schwabbel')) {
      e.padT = (e.padT ?? MOD.wabbelBack) - dt;
      if (e.padT <= 0) { e.padT += MOD.wabbelBack; if ((e.pads ?? 0) < MOD.wabbelPads) e.pads = (e.pads ?? 0) + 1; }
    }
    if (has('schleier')) {
      const cd = (e.modCd ??= {});
      if ((e.veil ?? 0) > 0) {
        e.veil = Math.max(0, e.veil! - dt);
        if (e.veil <= 0) { cd.schleier = MOD.schleierCd; this.emit({ e: 'mod', mod: 'schleier', id: e.id, x: e.x, z: e.z }); }
      } else if (B.wandel <= 0) {
        cd.schleier = (cd.schleier ?? MOD.modFirst) - dt;
        if (cd.schleier <= 0) { e.veil = MOD.schleierTime; this.emit({ e: 'mod', mod: 'schleier', id: e.id, x: e.x, z: e.z }); }
      }
    }
    if (has('ruft') && !e.called && e.hp / e.max < MOD.callBelow) { e.called = true; this.spawnHelpers(e, 1, 'ruft'); }
    if (has('schreck') && !e.scared && e.hp > 0 && e.hp / e.max < MOD.schreckBelow && B.wandel <= 0) {
      e.scared = true; e.flee = MOD.schreckTime;
      const add = Math.min(e.max - e.hp, Math.round(e.max * MOD.schreckHeal));
      if (add > 0) { e.hp += add; this.emit({ e: 'bossHeal', id: e.id, amount: add, brood: this.enemies.filter((o) => o.alive && o.brood).length }); }
      this.emit({ e: 'mod', mod: 'schreck', id: e.id, x: e.x, z: e.z });
    }
    const raging = has('wut') && e.hp / e.max < MOD.rageBelow;
    if (raging !== e.rage) { e.rage = raging; if (raging) this.emit({ e: 'mod', mod: 'wut', id: e.id, x: e.x, z: e.z }); }
    const speedK = bossSpeedMul(mods) * (e.rage ? MOD.rageSpeed : 1) * ((e.flee ?? 0) > 0 ? MOD.schreckSpeed : 1);
    // healing: a pulse every HEIL_TAKT s (always / below a share of life / for each living brood)
    if (P.heilung.an && !tired) {
      B.healT -= dt;
      if (B.healT <= 0) {
        B.healT += BOSS_TIMES.HEIL_TAKT;
        const h = P.heilung, brood = this.enemies.filter((o) => o.alive && o.brood).length;
        const k = h.bedingung === 'brut' ? brood : h.bedingung === 'unter' ? (e.hp / e.max) * 100 < h.wert ? 1 : 0 : 1;
        const amount = Math.min(e.max - e.hp, Math.round(e.max * (h.menge / 100) * k));
        if (amount > 0) { e.hp += amount; this.emit({ e: 'bossHeal', id: e.id, amount, brood }); }
      }
    }
    // brood: every `abstand` s up to `anzahl`, never more than `max` at once
    if (this.broodOn(B.phase) && B.wandel <= 0 && !tired) {
      B.broodT -= dt;
      if (B.broodT <= 0) {
        B.broodT = P.brut.abstand;
        const n = Math.min(P.brut.anzahl, P.brut.max - this.broodCount());
        if (n > 0) {
          this.emit({ e: 'bossBrood', id: e.id, n, sp: P.brut.sp, x: e.x, z: e.z });
          for (let i = 0; i < n; i++) {
            const a = this.rnd() * TAU, d = e.r + 1 + this.rnd() * 0.8;
            this.spawnQueue.push({ sp: P.brut.sp, level: P.brut.level, t: 0.45 + i * 0.15, wave: this.wave, group: BROOD_GROUP, x: e.x + Math.sin(a) * d, z: e.z + Math.cos(a) * d, aggro: true, brood: true });
          }
          B.broodN += n;
        }
      }
    }
    // the next phase?
    if (B.wandel <= 0 && B.phase + 1 < B.of && this.bossTrigger(e)) { this.bossEnterPhase(e, B.phase + 1, true); return this.bossBody(e, prey, false); }
    // the transformation: it stands and changes
    if (B.wandel > 0) { B.wandel = Math.max(0, B.wandel - dt); e.state = 'idle'; return this.bossBody(e, prey, false); }
    const tk = dt * P.tempo;
    for (let j = 0; j < B.cds.length; j++) B.cds[j] -= tk;
    e.cd -= tk;
    const gap = pd - prey.r - e.r;
    const fleeing = (e.flee ?? 0) > 0;
    if (fleeing) e.flee = Math.max(0, e.flee! - dt);
    const rageK = e.rage ? MOD.rageDmg : 1;
    let want = 0, gx = fleeing ? e.x * 2 - prey.x : prey.x, gz = fleeing ? e.z * 2 - prey.z : prey.z;
    if (!B.act && !fleeing) {
      for (let j = 0; j < P.faehigkeiten.length; j++) {
        const f = P.faehigkeiten[j];
        if (B.cds[j] > 0 || (tired && f.id === 'schild') || !this.bossFits(f.id, f.wert, pd, gap, e)) continue;
        B.cds[j] = f.pause;
        this.bossStart(e, prey, f.id, f.schaden * B.strength * P.schaden * this.bossDmgK() * bossDmgMul(mods) * rageK, f.wert, pd);
        break;
      }
      if (!B.act && gap < BOSS_MOVES.reach && e.cd <= 0) {
        e.cd = BOSS_MOVES.blowCd;
        this.bossStart(e, prey, 'hieb', e.def.dmg * P.schaden * (has('hoerner') ? MOD.hoerner : 1) * rageK, BOSS_MOVES.reach, pd);
      }
    }
    const A = B.act;
    if (A) {
      e.state = A.t < A.hitAt ? 'windup' : 'recover';
      this.bossActStep(e, A, prey, dt);
      if (A.kind === 'wirbel' && A.t >= A.hitAt && A.t < A.end) want = e.def.speed * P.tempo * 0.55 * speedK;
      if (A.t >= A.dur) B.act = null;
    } else {
      e.state = 'chase';
      if (gap > 0.35 || fleeing) want = e.def.speed * P.tempo * speedK;
    }
    const rushing = A?.kind === 'ansturm' && A.t >= A.hitAt && A.t < A.end;
    if (want > 0 && !rushing && Math.hypot(gx - e.x, gz - e.z) > 0.1) {
      const [mx, mz] = this.steer(e.x, e.z, e.r, gx, gz, e.side, false);
      want *= this.specialWalkTempo(e);
      e.x += mx * want * dt; e.z += mz * want * dt; e.speedNow = want;
    }
    this.bossBody(e, prey, rushing);
  }

  /** does a move suit the distance now? (`pd` middle to middle, `gap` edge to edge) */
  private bossFits(id: FaehigkeitId, wert: number, pd: number, gap: number, e: Enemy): boolean {
    switch (id) {
      case 'stampf': return pd < wert * 0.85 + 0.4;
      case 'salve': return pd > 2.5 && pd < 13;
      case 'ansturm': return gap > 2 && pd < wert + e.r + 2;
      case 'wirbel': return gap < BOSS_MOVES.whirlReach + 0.4;
      case 'schild': return e.hp < e.max;
    }
  }

  /** a move begins: its wind-up, told as 'bossTell' (the warning) */
  private bossStart(e: Enemy, prey: Fighter, kind: BossMove, dmg: number, wert: number, pd: number) {
    const M = BOSS_MOVES, d = pd || 1, dx = (prey.x - e.x) / d, dz = (prey.z - e.z) / d;
    const hitAt = M[kind];
    let end = hitAt, r = wert;
    if (kind === 'salve') { const n = Math.max(1, Math.round(wert)); end = hitAt + (n - 1) * M.salveGap; r = n; }
    else if (kind === 'ansturm') end = hitAt + wert / M.rush;
    else if (kind === 'wirbel') { end = hitAt + wert; r = e.r + M.whirlReach; }
    else if (kind === 'schild') r = wert / 100;
    else if (kind === 'hieb') r = M.reach;
    const A: BossAct = { kind, t: 0, hitAt, end, dur: end + M.recover + (kind === 'stampf' ? 0.2 : 0), tx: prey.x, tz: prey.z, dx, dz, r, dmg, done: 0, hit: [], tick: 0 };
    this.boss!.act = A;
    e.yaw = Math.atan2(dx, dz);
    this.emit({ e: 'bossTell', id: e.id, kind, dur: hitAt, x: kind === 'ansturm' || kind === 'salve' ? prey.x : e.x, z: kind === 'ansturm' || kind === 'salve' ? prey.z : e.z, dx, dz, r: kind === 'ansturm' ? wert : r });
  }

  /** a move on its way: aims during the wind-up, then lands */
  private bossActStep(e: Enemy, A: BossAct, prey: Fighter, dt: number) {
    const M = BOSS_MOVES, before = A.t;
    A.t += dt;
    // aiming: the charge locks its way a moment before it runs; the others follow the blob
    if (A.t < A.hitAt - (A.kind === 'ansturm' ? 0.2 : 0)) {
      const d = Math.hypot(prey.x - e.x, prey.z - e.z) || 1;
      A.dx = (prey.x - e.x) / d; A.dz = (prey.z - e.z) / d; A.tx = prey.x; A.tz = prey.z;
    }
    const landed = before < A.hitAt && A.t >= A.hitAt;
    if (landed) this.emit({ e: 'bossAct', id: e.id, kind: A.kind, x: e.x, z: e.z, dx: A.dx, dz: A.dz, r: A.r });
    switch (A.kind) {
      case 'hieb': {
        if (!landed) break;
        const gap = Math.hypot(prey.x - e.x, prey.z - e.z) - prey.r - e.r;
        if (gap < M.reach + 0.6) {
          this.hurtBlob(prey, A.dmg, e.x, e.z, e.id, 'nah', 'Hieb');
          if (prey.alive) {
            const venom = this.modOn(e, 'gift'), sticky = this.modOn(e, 'saugnapf'), bleed = this.bleeds(e);
            this.afflict(prey, A.dmg, venom, sticky, bleed, this.gegnerName(e));
            const knock = this.modOn(e, 'hoerner') ? MOD.hoernerKnock : 0;
            prey.kx += A.dx * (3 + knock) * this.kn; prey.kz += A.dz * (3 + knock) * this.kn;
            if (knock) this.emit({ e: 'mod', mod: 'hoerner', id: e.id, x: e.x, z: e.z });
          }
        }
        break;
      }
      case 'stampf': {
        if (!landed) break;
        for (const b of [...this.blobs]) {
          if (!b.alive || Math.hypot(b.x - e.x, b.z - e.z) > A.r + b.r) continue;
          this.hurtBlob(b, A.dmg, e.x, e.z, e.id, 'flaeche', FAEHIGKEITEN.stampf.name);
          if (b.alive) this.afflict(b, A.dmg, this.modOn(e, 'gift'), this.modOn(e, 'saugnapf'), this.bleeds(e), this.gegnerName(e));
        }
        this.bossPush(e, A.r, 6);
        break;
      }
      case 'salve': {
        // shot k leaves at hitAt + k·gap, fanned out round the aim
        const n = Math.max(1, Math.round(A.r));
        while (A.done < n && A.t >= A.hitAt + A.done * M.salveGap) {
          const k = A.done++, off = n > 1 ? (k / (n - 1) - 0.5) * M.salveSpread : 0;
          const base = Math.atan2(A.dx, A.dz) + off, sp = M.shotSpeed;
          const s: Shot = { id: this.nextId++, x: e.x + Math.sin(base) * e.r * 0.8, z: e.z + Math.cos(base) * e.r * 0.8, vx: Math.sin(base) * sp, vz: Math.cos(base) * sp, life: 2.4, foe: true, dmg: A.dmg, target: 0, source: 'tackle', crit: false, split: 0, skip: 0, by: e.id, gegner: this.gegnerName(e), angriff: FAEHIGKEITEN.salve.name };
          this.shots.push(s);
          this.emit({ e: 'shot', shot: s.id, foe: true });
        }
        break;
      }
      case 'ansturm': {
        if (A.t < A.hitAt || before >= A.end) break;
        const run = Math.min(A.t, A.end) - Math.max(before, A.hitAt);
        if (run > 0) { e.x += A.dx * M.rush * run; e.z += A.dz * M.rush * run; e.speedNow = M.rush; }
        for (const b of [...this.blobs]) {
          if (!b.alive || A.hit.includes(b.id) || Math.hypot(b.x - e.x, b.z - e.z) > e.r + b.r + 0.25) continue;
          A.hit.push(b.id);
          this.hurtBlob(b, A.dmg, e.x, e.z, e.id, 'flaeche', FAEHIGKEITEN.ansturm.name);
          if (b.alive) {
            this.afflict(b, A.dmg, this.modOn(e, 'gift'), this.modOn(e, 'saugnapf'), this.bleeds(e), this.gegnerName(e));
            const side = (b.x - e.x) * A.dz - (b.z - e.z) * A.dx >= 0 ? 1 : -1; b.kx += (A.dx * 5 + A.dz * side * 6) * this.kn; b.kz += (A.dz * 5 - A.dx * side * 6) * this.kn;
          }
        }
        break;
      }
      case 'wirbel': {
        if (A.t < A.hitAt || before >= A.end) break;
        A.tick -= dt;
        if (A.tick > 0) break;
        A.tick = M.whirlTick;
        for (const b of [...this.blobs]) {
          if (!b.alive || Math.hypot(b.x - e.x, b.z - e.z) > A.r + b.r) continue;
          this.hurtBlob(b, A.dmg, e.x, e.z, e.id, 'flaeche', FAEHIGKEITEN.wirbel.name);
          if (b.alive) this.afflict(b, A.dmg, this.modOn(e, 'gift'), this.modOn(e, 'saugnapf'), this.bleeds(e), this.gegnerName(e));
        }
        break;
      }
      case 'schild': {
        if (!landed) break;
        this.boss!.shield = BOSS_TIMES.SCHILD_DAUER; this.boss!.block = A.r;
        break;
      }
    }
  }

  /** where it looks, the others make room (it is heavy: the blobs are pushed, not it), inside the field */
  private bossBody(e: Enemy, prey: Fighter, rushing: boolean) {
    const A = this.boss?.act;
    const face = rushing || (A && A.t < A.hitAt) ? Math.atan2(A!.dx, A!.dz) : Math.atan2(prey.x - e.x, prey.z - e.z);
    let d = (face - e.yaw) % TAU;
    if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
    e.yaw += d * (A?.kind === 'wirbel' ? 0.02 : 0.12);
    for (const b of this.blobs) {
      if (!b.alive || b.body?.part === 'sprungfuesse') continue;
      const ox = b.x - e.x, oz = b.z - e.z, od = Math.hypot(ox, oz), min = e.r + b.r * 0.85;
      if (od < min && od > 1e-4) { b.x += (ox / od) * (min - od); b.z += (oz / od) * (min - od); this.contain(b, this.flying); }
    }
    this.contain(e, false);
  }

  /** positions of the orbiting star shards, for the picture and the damage */
  starAt(i: number): [number, number] {
    const b = this.main, a = this.time * 2.6 + (i * TAU) / 3;
    return [b.x + Math.cos(a) * 1.75, b.z + Math.sin(a) * 1.75];
  }

  // ---------------------------------------------------------------- Auftrag 005: the station run (src/game/stationen.ts)
  /** the station's win: merge split blobs, mark the station done (first completion only; replays change nothing) and emit 'win' */
  private stationWin() {
    if (this.over) return;
    if (this.splitLeft > 0) this.merge();
    this.over = 'win';
    // Bei expliziter Startwahl verbucht DnaLauf den Fortschritt zusammen mit der Lauf-ID; die Vorschau steht schon fürs Ergebnisbild da.
    if (this.station && !this.testWurf) this.stationErgebnis = this.startWahl ? stationVorschauById(this.station.id) : stationAbschliessenById(this.station.id);
    this.emit({ e: 'win' });
  }
  /** every step of a station run: mutation and upgrade cards first (before the waves), then three waves from the station's values (with
   * reinforcement like the old stages: the next wave follows when one enemy is left or `ABLAUF.nachschub.nach` s passed), then on station 7
   * the planet's boss. After the third wave (or the boss) the station is done. `halt` (the tutorial) holds the next wave back. */
  private stationStep(dt: number) {
    const R = this.stationRun, st = this.station;
    if (!R || !st || this.over || this.wahl) return;
    const S = R.schritte, cur = S[R.i], next = S[R.i + 1];
    R.seit += dt;
    if (cur && cur.art === 'boss') {
      const B = this.boss;
      if (!this.bossSet || !B || (B.state === 'tot' && B.t <= 0 && !this.spawnQueue.length && !this.enemies.some(activeWaveFoe))) this.stationWin();
      return;
    }
    const N = ABLAUF.nachschub;
    const nachschub = !!cur && cur.art === 'welle' && !!next && next.art === 'welle';
    if (nachschub) {
      const rest = this.enemies.reduce((n, e) => n + (activeWaveFoe(e) && !e.herr ? 1 : 0), 0) + this.spawnQueue.length;
      if (rest > N.rest && R.seit < N.nach && R.t > 0) return;
    } else {
      if (this.enemies.some(activeWaveFoe) || this.spawnQueue.length) return;
      if (R.i >= S.length - 1) { this.stationWin(); return; }
    }
    if (this.flow <= 0) return;
    if (this.halt && R.i >= 0 && R.haltT < ABLAUF.tutorial) { R.haltT += dt; return; }
    if (!nachschub && (R.t -= dt) > 0) return;
    const s = S[++R.i];
    R.t = ABLAUF.pause; R.seit = 0;
    if (s.art === 'wahl') { this.wahl = s.wahl; this.emit({ e: 'wahl', art: s.wahl }); return; }
    if (s.art === 'boss') {
      if (this.boss && this.boss.state === 'warten') this.bossIntro(false);
      return;
    }
    // a wave from the station's current values (enemies weighted by their share, each with its own level; seed dice for the pick)
    this.wave++; this.quiet = 0;
    const group = ABL_GROUP + R.i, P = ABLAUF.spawn;
    const welle = welleDaten(st, s.nr);
    const list = welleGegner(st, this.planWurf, s.nr);
    const abstand = welle.abstand ?? P.abstand;
    const eliteChance = Math.max(0, Math.min(100, welle.eliteChance ?? 0)) / 100;
    const ring = welle.ring ?? P.ring;
    list.forEach((g: StationGegner, k: number) => {
      const T = GEGNER_TYPEN[g.typ] ?? GEGNER_TYPEN.kebo;
      const elite = g.elite === true || (eliteChance > 0 && this.planWurf() < eliteChance);
      const tune: Tune = { mods: [...T.mods], hpMul: T.hpMul, dmgMul: T.dmgMul, sizeMul: T.sizeMul, xpMul: T.xpMul, typ: T.id, ...(elite ? { variant: 'elite' as const } : {}) };
      const unique = elite && !(T.id && /e$/.test(T.id) && T.id !== 'gweep') ? { id: `elite-${T.id}`, name: `Elite-${T.name}`, text: 'Elitegegner: zäh und gefährlich', elite: true } : undefined;
      if (welle.spawn) {
        const a = (k / Math.max(1, list.length)) * TAU, rad = list.length > 1 ? 0.9 : 0;
        this.queueFoe(T.sp, g.level, { t: P.erst + k * abstand, group, aggro: true, tune, unique, x: welle.spawn.x + Math.cos(a) * rad, z: welle.spawn.z + Math.sin(a) * rad });
      } else {
        this.queueFoe(T.sp, g.level, { t: P.erst + k * abstand, group, aggro: true, tune, unique, ring });
      }
    });
    const b = this.main;
    this.emit({ e: 'welle', art: 'welle', stufe: st.nr, gesamt: stationWellenAnzahl(st), nr: s.nr, von: s.von, n: list.length, name: st.name, x: b.x, z: b.z });
  }

  // ---------------------------------------------------------------- Phase 3: the run's script
  /** every step: when the running wave is gone (and no choice is open), the next step begins after `ABLAUF.pause` s – a fight (its enemies
   * break out round the blob, awake), or a choice (the run waits for `choose`). The last fight beaten = won. `halt` (the tutorial) and a held
   * GM live bar keep the next step back. */
  private ablaufStep(dt: number) {
    const A = this.ablauf!;
    if (this.over || this.wahl) return;
    const S = A.schritte, cur = S[A.i], next = S[A.i + 1];
    A.seit += dt;
    // Runde 3, Schritt 4 (Pacing): within a stage the next wave comes as reinforcement – as soon as only `nachschub.rest` of the running
    // ones are left (a summoner's helpers do not count) or `nachschub.nach` s after the running one began – the field never runs empty.
    // Before a choice, the elite, the test wave and the end the field must be clear (then `pause` s).
    const N = ABLAUF.nachschub;
    const nachschub = !!cur && !!next && cur.art === 'welle' && next.art === 'welle' && next.stufe === cur.stufe;
    if (nachschub) {
      const rest = this.enemies.reduce((n, e) => n + (activeWaveFoe(e) && !e.herr ? 1 : 0), 0) + this.spawnQueue.length;
      if (rest > N.rest && A.seit < N.nach && A.t > 0) return;
    } else {
      if (this.enemies.some(activeWaveFoe) || this.spawnQueue.length) return;
      if (A.i >= S.length - 1) {
        if (this.splitLeft > 0) this.merge();
        this.stufe = this.stufen.gesamt;
        this.over = 'win';
        this.emit({ e: 'win' });
        return;
      }
    }
    if (this.flow <= 0) return;
    // the tutorial holds the next wave – at most `ABLAUF.tutorial` s in the whole run, then the fight goes on (the bubbles stay)
    if (this.halt && A.i >= 0 && A.haltT < ABLAUF.tutorial) { A.haltT += dt; return; }
    if (!nachschub && (A.t -= dt) > 0) return;
    const s = S[++A.i];
    A.t = ABLAUF.pause; A.seit = 0;
    if (s.art === 'wahl') { this.wahl = s.wahl; this.emit({ e: 'wahl', art: s.wahl }); return; }
    this.wave++; this.quiet = 0;
    this.stage = s.stufe;
    this.zuAbschnitt('stufe', s.stufe);
    const group = ABL_GROUP + A.i;
    // the stage's strength (life and blow; the experience stays) – as own values on top of the species, like an encounter's mutants
    const st = ABLAUF.stufen[s.stufe];
    // Runde 3, Schritt 3: each one is an enemy type (src/game/gegnertypen.ts): its species, role, changes and factors, the stage's on top
    const P = ABLAUF.spawn, leben = st?.leben ?? 1, schaden = st?.schaden ?? 1;
    s.arten.forEach((id, k) => {
      const T = isGegnerTyp(id) ? GEGNER_TYPEN[id] : GEGNER_TYPEN.kebo;
      const tune: Tune = { mods: [...T.mods], hpMul: T.hpMul * leben, dmgMul: T.dmgMul * schaden, sizeMul: T.sizeMul, xpMul: T.xpMul, typ: T.id, cdMul: 1 / s.tempo };
      this.queueFoe(T.sp, s.level, { t: P.erst + k * P.abstand, group, aggro: true, tune, ring: P.ring });
    });
    if (s.art === 'elite') {
      const E = ABLAUF.elite;
      this.queueFoe(E.sp, E.level, {
        t: P.erst + s.arten.length * P.abstand + P.elite, group, aggro: true, ring: P.ring,
        tune: { mods: [], variant: 'elite', hpMul: E.hpMul * (st?.leben ?? 1), dmgMul: E.dmgMul * (st?.schaden ?? 1), sizeMul: E.sizeMul, xpMul: E.xpMul, cdMul: 1 / s.tempo },
        unique: { id: 'elite', name: E.name, text: E.text, elite: true },
      });
    }
    const b = this.main;
    const name = s.art === 'elite' ? ABLAUF.elite.name : s.art === 'test' ? 'Testwelle' : this.stufen.abschnitte[s.stufe]?.name ?? '';
    this.emit({ e: 'welle', art: s.art, stufe: s.stufe + 1, gesamt: this.stufen.gesamt, nr: s.nr, von: s.von, n: schrittGroesse(s), name, x: b.x, z: b.z });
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
    this.messung.tick(this.time);
    this.skill?.step(dt);
    this.worldStep();
    this.healCd = Math.max(0, this.healCd - dt);
    // "Leuchtkörper" from the character editor: every blob heals a little by itself (not while poisoned)
    const regen = regenPerSecond(this.blob);
    if (regen > 0) for (const b of this.blobs) if (b.alive && b.poison <= 0 && b.hp < b.max) {
      const vor = b.hp;
      b.hp = Math.min(b.max, b.hp + b.max * regen * dt);
      this.messung.heilung('Regeneration', b.max * regen * dt, b.hp - vor, !b.main);
      if (this.testWurf) this.bilanz.geheilt += b.hp - vor;
    }
    if (this.splitLeft > 0) {
      this.splitLeft -= dt;
      if (this.splitLeft <= 0) this.merge();
    } else this.splitCd = Math.max(0, this.splitCd - dt);

    // Gespräch 10: mana, the special's wait, the shield, the leap and the salvo (before the blobs move: a landing blob fights on at once)
    this.held.step(dt);
    for (const b of this.blobs) this.fighterStep(b, dt);
    if (this.planet.welt.strahlung.dps > 0) this.radiate(dt);
    if (GRID) this.groundBurn(dt);
    if (RADIANT_STONES.length && !this.over) this.stoneStep(dt);
    if (this.secrets.length) this.secretStep(); // Gespräch 8, Schritt 3: walking over a secret finds it
    for (let i = 0; i < this.blobs.length; i++) for (let j = i + 1; j < this.blobs.length; j++) {
      const a = this.blobs[i], c = this.blobs[j];
      // bodies never overlap, and wings and claws get room too: a soft push keeps the three readable
      const ox = a.x - c.x, oz = a.z - c.z, od = Math.hypot(ox, oz), touch = a.r + c.r, room = touch * 2.4;
      if (od < room && od > 1e-4) { const push = Math.max(0, touch - od) * 0.5 + (room - Math.max(od, touch)) * 0.5 * Math.min(1, dt * 11); a.x += (ox / od) * push; a.z += (oz / od) * push; c.x -= (ox / od) * push; c.z -= (oz / od) * push; }
    }
    if (this.blockT > 0) this.blockT -= dt;
    // Runde 3, Schritt 3: the melee ring is planned for all at once, then everyone moves, then no body stays in another
    this.kiPlan(dt);
    for (const e of this.enemies) if (e.alive) { if (e.boss) this.bossStep(e, dt); else this.enemyStep(e, dt); }
    this.trennen();
    for (const e of this.enemies) if (e.alive && e.poi) this.limitPoi(e);
    if (this.has('schimmerbeine')) {
      this.schimmerT -= dt;
      if (this.schimmerT <= 0) {
        this.schimmerT = 0.45;
        const st = Math.min(2, Math.max(0, Math.round(this.lvl('schimmerbeine')) - 1));
        const dmg = MUTATION_WERTE.schimmerbeine.schaden[st], R = MUTATION_WERTE.schimmerbeine.radius;
        // Auch unter Teilstücken bleibt die Giftspur ein eigener Effekt.
        for (const b of this.blobs) if (b.alive) for (const e of [...this.enemies]) if (e.alive && !e.dummy && Math.hypot(e.x - b.x, e.z - b.z) <= R + e.r) this.hurtEnemy(e, dmg, false, 'schimmerbeine', b.x, b.z, 0);
      }
    }
    for (const s of this.shots) this.shotStep(s, dt);
    this.shots = this.shots.filter((s) => s.life > 0);

    if (this.artefacts.has('sterne')) {
      for (const [k, v] of this.starCd) { if (v - dt <= 0) this.starCd.delete(k); else this.starCd.set(k, v - dt); }
      for (let i = 0; i < 3; i++) {
        const [sx, sz] = this.starAt(i);
        for (const e of this.enemies) {
          if (!e.alive || this.starCd.has(e.id) || Math.hypot(e.x - sx, e.z - sz) > e.r + 0.3) continue;
          this.starCd.set(e.id, 0.7);
          this.hurtEnemy(e, this.artDmg('sterne', 6), false, 'sterne', this.main.x, this.main.z, 2);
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
      // GM live bar: its spawn rate scales the run's own newcomers (1 = as always; held = 0: what was called still comes at 1×),
      // what the GM placed comes at its own time
      q.t -= q.gm ? dt : dt * (this.flow || 1);
      if (q.t > 0) continue;
      let spot: { x: number; z: number; r: number };
      if (q.x === undefined || q.z === undefined) {
        const b = this.main;
        // Gespräch 7: on the 30 % wider field the ring round the blob grows a little, 4–5.6 → 4.6–6.4 m (the full 30 % made the fights clearly
        // harder: ranged ones shoot longer before they are reached); the groups, guardians and a map's spawns use the whole wider field
        const ring = this.testWurf?.ring ?? this.rnd;
        const a = ring() * TAU, d = q.ring ? q.ring[0] + ring() * (q.ring[1] - q.ring[0]) : (4 + ring() * 1.6) * RING;
        spot = { x: b.x + Math.sin(a) * d, z: b.z + Math.cos(a) * d, r: 0.7 };
      } else spot = { x: q.x, z: q.z, r: 0.7 };
      this.contain(spot, false);
      const e = this.spawn(q.sp, spot.x, spot.z, q.level, q.group, { tune: q.tune, unique: q.unique, wave: q.wave, aggro: q.aggro });
      if (q.brood) e.brood = true;
      this.emit({ e: 'spawn', id: e.id });
    }
    this.spawnQueue = this.spawnQueue.filter((q) => q.t > 0);

    // the running wave is gone: next stage (or the encounter between, or the finale); station runs have their own script
    if (this.stationRun) this.stationStep(dt);
    else if (this.ablauf) this.ablaufStep(dt);
    else if (!this.swarmed && !this.over && !this.enemies.some((e) => e.alive && !e.dummy && e.wave === this.wave) && !this.spawnQueue.some((q) => q.wave === this.wave) && this.flow > 0) this.advance();
    this.safety(dt);

    // more waves of the final swarm: the next one comes after `abstand` s, sooner (1.5 s) when the field is empty
    if (this.swarmed && !this.over && this.swarmLeft > 0) {
      if (!this.spawnQueue.length && !this.enemies.some(activeWaveFoe)) this.swarmT = Math.min(this.swarmT, 1.5);
      this.swarmT -= dt * this.flow;
      if (this.swarmT <= 0) this.launchWave();
    }
    // the boss's entrance: it breaks out when its time is up; after its death the next boss of the queue comes
    let B = this.boss;
    if (B?.state === 'auftritt' && !this.over) { B.t -= dt; if (B.t <= 0) this.bossSpawn(); }
    if (B?.state === 'tot') { if (B.t > 0) B.t -= dt; if (B.t <= 0 && this.bossQueue.length > 1) { this.nextBoss(); B = this.boss; } }
    if (this.swarmed && this.swarmLeft <= 0 && !this.spawnQueue.length && !this.enemies.some((e) => e.alive && e.wave !== POI_WAVE) && !this.over) {
      // the last swarm is gone: the boss comes (not while the GM holds the run); won only when there is none or the last one is beaten
      if (B?.state === 'warten') { if (this.flow > 0) this.bossIntro(false); }
      else if (!B || (B.state === 'tot' && B.t <= 0 && this.bossQueue.length <= 1)) {
        if (this.splitLeft > 0) this.merge();
        // Auftrag 002: won = the planet's last stage is done (a section that fell away at the end does not hold the count back)
        this.stufe = this.stufen.gesamt;
        this.over = 'win';
        this.emit({ e: 'win' });
      }
    }
  }
}
