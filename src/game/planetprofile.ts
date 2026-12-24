/** Planet profiles: what makes each planet play differently. Pure data and logic – no DOM, no three.
 *
 * Today there is only ONE battlefield (src/game/layout.ts). Every planet plays on it, but with its own climate (colours, particles), world
 * rules, difficulty, enemy pool, waves and artefacts. Moosmond's factory profile is neutral: the run plays exactly as before.
 *
 * ## The model (one `PlanetSet`, saved as a whole)
 * - `planets[id]` → `PlanetProfile` for every planet of the lobby (`PLANETS`, src/ui/lobbydata.ts):
 *   - `klima`: a short line and the look in the fight – `boden` (ground recolour, `bodenK` 0–1 how strong), `licht` (tint of the whole
 *     picture, '#ffffff' = none), `nebel` (haze colour, `nebelK` 0–1), `himmel` (clear colour behind everything), `teilchen` (weather
 *     particles: keine | schnee | asche | leuchten | staub).
 *   - `welt`: `wind` {staerke 0–1, richtung 0–359° (the way it blows: 0 = +z / towards the player, 90 = +x / right), boeen 0–1},
 *     `schwerkraft` (factor 0.3–2: less = blows throw further, leaps and dives go further, fliers are quicker), `strahlung` {dps 0–20 (0 = off),
 *     ueberall (true = the whole field), zonen [{x, z, r}] (at most 6)}, `eis` 0–1 (slipping), `tagNacht` {modus aus | tag | nacht | wechsel,
 *     dauer 20–600 s for one whole day in `wechsel`}. Night darkens the picture and shortens how far the enemies see.
 *   - `schwierigkeit`: factors on every enemy – `leben`, `schaden` (0.25–4), `tempo` (0.5–2: walking and attack pause).
 *   - `gegner[species]`: {an, modus 'faktor' | 'fest', faktor 0–4, zahl 0–40}. `an` false = this species never comes (groups, guardians,
 *     encounters, swarm). 'faktor' scales its count in every group, every swarm wave and every encounter (fractions are rounded by the seeded
 *     dice). 'fest' = exactly `zahl` of it in the stages and the swarm together (spread over the places it stands in the factory level;
 *     where it never stands, over all groups); encounters between stages keep their own count then.
 *   - `wellen`: the final swarm – `anzahl` waves (1–10), `abstand` s until the next one comes at the latest (3–120; it comes earlier when the
 *     field is empty), `spawnrate` s between two newcomers of a wave (0.05–3), `gegnerJeWelle` (0 = the swarm list as it is, else that many,
 *     the list repeated).
 * - `artefacts[id]` (Sternenkranz `sterne`, Glutkern `glut`, Zeitperle `zeit`): `staerke` (effect factor 0–3), `chance` (0–100 % that its
 *   meteor gives it), `seltenheit` (gewoehnlich ×1 | selten ×0.7 | episch ×0.45 | legendaer ×0.25 on the chance), `planeten` (where it can
 *   drop). A meteor whose artefact is not available on a planet carries another one that is (or nothing).
 * - `seed`: a whole number 1 – 2147483646 for every next run (null = a new random one each run). Same seed + same planet + same settings =
 *   the same fight.
 *
 * ## API (sim.ts, game.ts, the GM pages)
 * - `FACTORY_PLANETS` (frozen) / `factoryPlanets()` (a copy) / `factoryProfile(id)`.
 * - `sanitizePlanets(raw)` – ANY input (broken, old, foreign, JSON text) → a valid set; never throws. `cleanProfile(raw, id)` for one planet.
 * - `loadPlanets(storage?)` (once at start, src/main.ts), `currentPlanets()`, `savePlanets(set)`, `updatePlanets(fn)`, `resetPlanets()`,
 *   `resetPlanet(id)`, `onPlanets(fn)` (returns the way to stop), `isFactoryPlanets(set?)`, `exportPlanets()` / `importPlanets(text)`.
 * - `profileOf(id, set?)` – the profile to play (unknown ids → Moosmond's); `artefactsOn(id, set?)` – the artefacts that can drop there.
 * - Seed: `setSeed(n | null)`, `seedNow()`, `runSeed()` (the seed for the next run: the fixed one or a fresh random one), `cleanSeed(raw)`.
 * - Test run (GM): `setTestRun({ planet, seed? })`, `peekTestRun()`, `takeTestRun()` (once; Game.start reads it), `clearTestRun()`,
 *   `testRunFromUrl(search)` (`?planet=glutklumpen&seed=42`, only used on an unlocked GM device).
 * - Test profiles: `snapshotAll(name?)` → `TestProfile` (planets + artefacts + seed, the encounter set of src/game/encounters.ts and the
 *   workshop changes of src/game/aliens.ts); `applySnapshot(raw)` cleans and makes it count (all three stores, listeners called);
 *   `sanitizeSnapshot(raw)`; `diffSnapshots(a, b)` → the paths that differ (for the compare page).
 * - For the fight (sim.ts): `shapeMap(map, profile, rnd)`, `shapeCount(sp, n, profile, rnd)`, `waveList(list, profile)`, `planMeteors(...)`,
 *   `nightAt(profile, t)`, `windAt(profile, t)`, `inRadiation(profile, x, z)`, `rarityFactor`, `dropChance(setting)`.
 *
 * Storage: localStorage key `ab.planets.v1`, the set as JSON; nothing is stored while it equals the factory. The test run lives in memory only. */
import { clamp } from '../core/math.ts';
import { ARTEFACTS, BASE_SPECIES, type ArtefactId, type Species } from './data.ts';
import { NEUE_ARTEFAKTE } from './erweiterungDaten.ts';
import { meilensteinGewaehrt } from './galaxien.ts';
import { HALF_X, HALF_Z, weit } from './layout.ts';
import { PLANETS } from '../ui/lobbydata.ts';
import { cleanText, currentSet, sameSet, sanitize as sanitizeEncounters, saveEncounters, type EncounterSet, type MapDef } from './encounters.ts';
import {
  FIELD_IDS, FLAGS, SLOT_IDS, SPECIES_IDS, patchOf, resetAll, setFarbe, setField, setFlag, setSlot, setVariant,
  type AlienPatch, type AlienSave, type FarbeChoice, type VariantChoice,
} from './aliens.ts';

// ---------------------------------------------------------------- types
export type Teilchen = 'keine' | 'schnee' | 'asche' | 'leuchten' | 'staub';
export type TagNacht = 'aus' | 'tag' | 'nacht' | 'wechsel';
export type Seltenheit = 'gewoehnlich' | 'selten' | 'episch' | 'legendaer';
export type GegnerModus = 'faktor' | 'fest';

export interface Klima {
  /** one short line for the GM page and the banner */
  text: string;
  boden: string; bodenK: number;
  licht: string;
  nebel: string; nebelK: number;
  himmel: string;
  teilchen: Teilchen;
}
export interface Zone { x: number; z: number; r: number }
export interface Welt {
  wind: { staerke: number; richtung: number; boeen: number };
  schwerkraft: number;
  strahlung: { dps: number; ueberall: boolean; zonen: Zone[] };
  eis: number;
  tagNacht: { modus: TagNacht; dauer: number };
}
export interface Schwierigkeit { leben: number; schaden: number; tempo: number }
export interface GegnerArt { an: boolean; modus: GegnerModus; faktor: number; zahl: number }
export interface Wellen { anzahl: number; abstand: number; spawnrate: number; gegnerJeWelle: number }
export interface PlanetProfile {
  id: string; name: string;
  klima: Klima; welt: Welt; schwierigkeit: Schwierigkeit;
  gegner: Record<Species, GegnerArt>;
  wellen: Wellen;
}
export interface ArtefactSetting { staerke: number; chance: number; seltenheit: Seltenheit; planeten: string[] }
export interface PlanetSet { version: 1; planets: Record<string, PlanetProfile>; artefacts: Record<ArtefactId, ArtefactSetting>; seed: number | null }

// ---------------------------------------------------------------- limits and names
export const LIMITS = {
  bodenK: [0, 1], nebelK: [0, 1],
  wind: [0, 1], richtung: [0, 359], boeen: [0, 1], schwerkraft: [0.3, 2], dps: [0, 20], zonen: 6, zoneR: [0.5, 8],
  zoneX: [-HALF_X, HALF_X], zoneZ: [-HALF_Z, HALF_Z], eis: [0, 1], dauer: [20, 600],
  leben: [0.25, 4], schaden: [0.25, 4], tempo: [0.5, 2],
  faktor: [0, 4], zahl: [0, 40],
  anzahl: [1, 10], abstand: [3, 120], spawnrate: [0.05, 3], gegnerJeWelle: [0, 40],
  staerke: [0, 3], chance: [0, 100],
  seed: [1, 2147483646], text: 120, name: 32,
} as const;

export const TEILCHEN: readonly Teilchen[] = ['keine', 'schnee', 'asche', 'leuchten', 'staub'];
export const TEILCHEN_NAMES: Record<Teilchen, string> = { keine: 'Keine', schnee: 'Schnee', asche: 'Asche', leuchten: 'Leuchtfunken', staub: 'Sturmstaub' };
export const TAGNACHT: readonly TagNacht[] = ['aus', 'tag', 'nacht', 'wechsel'];
export const TAGNACHT_NAMES: Record<TagNacht, string> = { aus: 'Aus', tag: 'Immer Tag', nacht: 'Immer Nacht', wechsel: 'Tag und Nacht' };
export const SELTENHEITEN: readonly Seltenheit[] = ['gewoehnlich', 'selten', 'episch', 'legendaer'];
export const SELTENHEIT_NAMES: Record<Seltenheit, string> = { gewoehnlich: 'Gewöhnlich', selten: 'Selten', episch: 'Episch', legendaer: 'Legendär' };
/** the rarity lowers the drop chance by this factor */
export const rarityFactor: Record<Seltenheit, number> = { gewoehnlich: 1, selten: 0.7, episch: 0.45, legendaer: 0.25 };
export const ARTEFACT_IDS = Object.keys(ARTEFACTS) as ArtefactId[];
export const PLANET_IDS: readonly string[] = PLANETS.map((p) => p.id);
export const DEFAULT_PLANET = 'moosmond';
const SPECIES_LIST = Object.keys(BASE_SPECIES) as Species[];

/** what the world rules do in numbers (sim.ts reads these; the GM page may show them) */
export const WORLD = {
  /** wind push in m/s at strength 1; fliers feel more, the heavy armoured beetle less, shots a little */
  wind: 1.1, windFly: 1.4, windHeavy: 0.5, windShot: 0.8,
  /** night: enemies see this much less far at full night; the picture is this much darker away from the blob */
  nightSight: 0.35,
  /** ice: how much of the grip is lost at full ice (blob and enemies keep sliding) */
  iceGrip: 0.85,
} as const;

// ---------------------------------------------------------------- the factory setting
const allOn = (over: Partial<Record<Species, Partial<GegnerArt>>> = {}): Record<Species, GegnerArt> =>
  Object.fromEntries(SPECIES_LIST.map((sp) => [sp, { an: true, modus: 'faktor', faktor: 1, zahl: 8, ...over[sp] }])) as Record<Species, GegnerArt>;
const calm = (): Welt => ({
  wind: { staerke: 0, richtung: 0, boeen: 0 }, schwerkraft: 1, strahlung: { dps: 0, ueberall: false, zonen: [] }, eis: 0,
  tagNacht: { modus: 'aus', dauer: 120 },
});

const zone = (x: number, z: number, r: number): Zone => ({ x: weit(x), z: weit(z), r: weit(r) });

const FACTORY_SET: PlanetSet = {
  version: 1,
  planets: {
    // neutral: plays exactly as the game did before planet profiles
    moosmond: {
      id: 'moosmond', name: 'Moosmond',
      klima: { text: 'Mildes Moos, Leuchtteich und Sporen in der Luft', boden: '#6fd04a', bodenK: 0, licht: '#ffffff', nebel: '#8affc8', nebelK: 0, himmel: '#1c0f2a', teilchen: 'keine' },
      welt: calm(),
      schwierigkeit: { leben: 1, schaden: 1, tempo: 1 },
      gegner: allOn(),
      wellen: { anzahl: 1, abstand: 14, spawnrate: 0.28, gegnerJeWelle: 0 },
    },
    // ice and snow wind: the blob slides, fliers and armoured beetles like the cold
    zuckerfrost: {
      id: 'zuckerfrost', name: 'Zuckerfrost',
      klima: { text: 'Gefrorene Seen, Schneetreiben – der Boden ist glatt', boden: '#d8f2ff', bodenK: 0.6, licht: '#e4f4ff', nebel: '#bfe8ff', nebelK: 0.32, himmel: '#14284a', teilchen: 'schnee' },
      welt: { ...calm(), wind: { staerke: 0.35, richtung: 250, boeen: 0.35 }, eis: 0.65 },
      schwierigkeit: { leben: 0.92, schaden: 0.97, tempo: 1 },
      gegner: allOn({ falter: { faktor: 1.3 }, panzer: { faktor: 1.2 }, spucker: { faktor: 0.8 }, nippel: { faktor: 0.7 } }),
      wellen: { anzahl: 2, abstand: 14, spawnrate: 0.32, gegnerJeWelle: 0 },
    },
    // heat: glowing fields that burn, ash falls, shooters and armour thrive
    glutklumpen: {
      id: 'glutklumpen', name: 'Glutklumpen',
      klima: { text: 'Lavaströme und Aschefall – meide die strahlenden Glutfelder', boden: '#ff6a2a', bodenK: 0.45, licht: '#ffe2cc', nebel: '#ff7a3a', nebelK: 0.28, himmel: '#2a0c14', teilchen: 'asche' },
      welt: {
        ...calm(), wind: { staerke: 0.15, richtung: 90, boeen: 0.2 }, schwerkraft: 1.1,
        strahlung: { dps: 4, ueberall: false, zonen: [{ x: weit(-8.5), z: weit(10), r: weit(2.6) }, { x: weit(8.6), z: weit(-4.2), r: weit(2.4) }, { x: weit(-2.2), z: weit(-14.5), r: weit(3) }] },
      },
      schwierigkeit: { leben: 0.93, schaden: 0.99, tempo: 1.01 },
      gegner: allOn({ spucker: { faktor: 1.5 }, panzer: { faktor: 1.3 }, falter: { faktor: 0.6 } }),
      wellen: { anzahl: 2, abstand: 12, spawnrate: 0.25, gegnerJeWelle: 0 },
    },
    // eternal night: the crystals glow, the enemies see less far, healers and starers are many
    kristallgarten: {
      id: 'kristallgarten', name: 'Kristallgarten',
      klima: { text: 'Ewige Nacht, leuchtende Splitter – die Gegner sehen dich spät', boden: '#c060e0', bodenK: 0.4, licht: '#cfc0ff', nebel: '#3a1a7a', nebelK: 0.4, himmel: '#0c0620', teilchen: 'leuchten' },
      welt: { ...calm(), schwerkraft: 0.9, eis: 0.15, tagNacht: { modus: 'nacht', dauer: 120 } },
      schwierigkeit: { leben: 0.94, schaden: 1.01, tempo: 1.01 },
      gegner: allOn({ heiler: { faktor: 1.5 }, nippel: { faktor: 1.5 }, falter: { faktor: 1.2 }, zwick: { faktor: 0.8 }, panzer: { faktor: 0.8 } }),
      wellen: { anzahl: 2, abstand: 16, spawnrate: 0.28, gegnerJeWelle: 0 },
    },
    // storm and thin air: strong wind, low gravity (blows throw far), day and night change, many fliers
    sturmriese: {
      id: 'sturmriese', name: 'Sturmriese',
      klima: { text: 'Wirbelstürme und dünne Luft – Treffer schleudern weit', boden: '#ff9a5a', bodenK: 0.35, licht: '#fff0e2', nebel: '#b88aff', nebelK: 0.3, himmel: '#241a40', teilchen: 'staub' },
      welt: { ...calm(), wind: { staerke: 0.8, richtung: 30, boeen: 0.6 }, schwerkraft: 0.55, tagNacht: { modus: 'wechsel', dauer: 90 } },
      schwierigkeit: { leben: 0.95, schaden: 1.03, tempo: 1.02 },
      gegner: allOn({ falter: { faktor: 1.6 }, spucker: { faktor: 1.2 }, panzer: { faktor: 0.7 } }),
      wellen: { anzahl: 3, abstand: 12, spawnrate: 0.22, gegnerJeWelle: 0 },
    },
    ewigschein: {
      id: 'ewigschein', name: 'Ewigschein',
      klima: { text: 'Auf der Nachtseite leuchten die heißen Felder der Taggrenze', boden: '#ffcf7a', bodenK: 0.35, licht: '#fff3d6', nebel: '#ffb86a', nebelK: 0.22, himmel: '#1a1430', teilchen: 'leuchten' },
      welt: {
        ...calm(), wind: { staerke: 0.45, richtung: 0, boeen: 0.3 }, schwerkraft: 0.95, eis: 0.1, tagNacht: { modus: 'nacht', dauer: 120 },
        strahlung: { dps: 3, ueberall: false, zonen: [zone(-9, 12.5, 2.5), zone(3, -2.5, 2.4), zone(5.5, -15.5, 3)] },
      },
      schwierigkeit: { leben: 0.96, schaden: 1.05, tempo: 1.02 },
      gegner: allOn({ spucker: { faktor: 1.3 }, falter: { faktor: 1.2 }, zwick: { faktor: 0.9 } }),
      wellen: { anzahl: 2, abstand: 14, spawnrate: 0.26, gegnerJeWelle: 0 },
    },
    eisvii: {
      id: 'eisvii', name: 'Eis-VII-Mond',
      klima: { text: 'Schnee fegt über hartes Druckeis – du rutschst lange weiter', boden: '#bfe8ff', bodenK: 0.65, licht: '#eaf8ff', nebel: '#9adcff', nebelK: 0.35, himmel: '#0c1e3a', teilchen: 'schnee' },
      welt: { ...calm(), wind: { staerke: 0.3, richtung: 200, boeen: 0.25 }, schwerkraft: 0.9, eis: 0.85 },
      schwierigkeit: { leben: 0.97, schaden: 1.07, tempo: 1.03 },
      gegner: allOn({ panzer: { faktor: 1.4 }, falter: { faktor: 1.2 }, spucker: { faktor: 0.8 }, nippel: { faktor: 0.8 } }),
      wellen: { anzahl: 2, abstand: 14, spawnrate: 0.28, gegnerJeWelle: 0 },
    },
    quasarnarbe: {
      id: 'quasarnarbe', name: 'Quasarnarbe',
      klima: { text: 'Im violetten Sternenstaub glühen vier gefährliche Strahlenfelder', boden: '#5a2a8a', bodenK: 0.45, licht: '#f2e0ff', nebel: '#ff5ad0', nebelK: 0.32, himmel: '#180828', teilchen: 'leuchten' },
      welt: {
        ...calm(), wind: { staerke: 0.5, richtung: 120, boeen: 0.4 },
        strahlung: { dps: 5, ueberall: false, zonen: [zone(-12, 13.5, 2.8), zone(-4, 6.5, 2.2), zone(7.5, -4.5, 2.6), zone(8.5, -17, 2.5)] },
      },
      schwierigkeit: { leben: 0.98, schaden: 1.09, tempo: 1.03 },
      gegner: allOn({ spucker: { faktor: 1.4 }, nippel: { faktor: 1.3 }, panzer: { faktor: 0.9 } }),
      wellen: { anzahl: 2, abstand: 13, spawnrate: 0.25, gegnerJeWelle: 0 },
    },
    pulsartakt: {
      id: 'pulsartakt', name: 'Pulsartakt',
      klima: { text: 'Im blauen Pulslicht dauert ein ganzer Tag nur eine Minute', boden: '#2a4a9a', bodenK: 0.4, licht: '#dff0ff', nebel: '#7ad0ff', nebelK: 0.3, himmel: '#06102a', teilchen: 'leuchten' },
      welt: {
        ...calm(), wind: { staerke: 0.35, richtung: 300, boeen: 0.5 }, schwerkraft: 1.05, tagNacht: { modus: 'wechsel', dauer: 60 },
        strahlung: { dps: 3, ueberall: false, zonen: [zone(10, 11, 2.5), zone(-12.5, 5.5, 2.6), zone(-2.5, -11.5, 2.8)] },
      },
      schwierigkeit: { leben: 0.99, schaden: 1.11, tempo: 1.04 },
      gegner: allOn({ falter: { faktor: 1.5 }, zwick: { faktor: 1.2 }, heiler: { faktor: 1.2 } }),
      wellen: { anzahl: 3, abstand: 12, spawnrate: 0.24, gegnerJeWelle: 0 },
    },
    eisenregen: {
      id: 'eisenregen', name: 'Eisenregen',
      klima: { text: 'Glühendes Eisen fällt durch die Asche – meide die heißen Stellen', boden: '#8a4a3a', bodenK: 0.5, licht: '#ffe4cc', nebel: '#c86a4a', nebelK: 0.35, himmel: '#221018', teilchen: 'asche' },
      welt: {
        ...calm(), wind: { staerke: 0.4, richtung: 60, boeen: 0.35 }, schwerkraft: 1.15,
        strahlung: { dps: 4, ueberall: false, zonen: [zone(-7, 10, 2.2), zone(7.5, -4.5, 2.8), zone(2.5, -17, 2.5)] },
      },
      schwierigkeit: { leben: 1, schaden: 1.13, tempo: 1.04 },
      gegner: allOn({ panzer: { faktor: 1.4 }, spucker: { faktor: 1.3 }, heiler: { faktor: 1.1 } }),
      wellen: { anzahl: 2, abstand: 13, spawnrate: 0.25, gegnerJeWelle: 0 },
    },
    glaswind: {
      id: 'glaswind', name: 'Glaswind',
      klima: { text: 'Scharfe Glassplitter im Seitenwind – Böen treiben dich nach rechts', boden: '#5aa8a0', bodenK: 0.45, licht: '#e8fffa', nebel: '#a8f0e8', nebelK: 0.32, himmel: '#0e2030', teilchen: 'staub' },
      welt: { ...calm(), wind: { staerke: 0.95, richtung: 90, boeen: 0.7 }, schwerkraft: 0.8, eis: 0.2 },
      schwierigkeit: { leben: 1.01, schaden: 1.15, tempo: 1.05 },
      gegner: allOn({ falter: { faktor: 1.5 }, spucker: { faktor: 1.3 }, zwick: { faktor: 0.9 }, panzer: { faktor: 0.8 } }),
      wellen: { anzahl: 3, abstand: 12, spawnrate: 0.22, gegnerJeWelle: 0 },
    },
    methanmond: {
      id: 'methanmond', name: 'Methanmond',
      klima: { text: 'Bernsteinfarbener Dunst über den Methanseen – nachts ist der Boden glatt', boden: '#c88a4a', bodenK: 0.5, licht: '#ffe2b8', nebel: '#e8a85a', nebelK: 0.35, himmel: '#1a1420', teilchen: 'staub' },
      welt: { ...calm(), wind: { staerke: 0.3, richtung: 40, boeen: 0.3 }, schwerkraft: 0.85, eis: 0.25, tagNacht: { modus: 'nacht', dauer: 120 } },
      schwierigkeit: { leben: 1.02, schaden: 1.17, tempo: 1.05 },
      gegner: allOn({ nippel: { faktor: 1.4 }, heiler: { faktor: 1.3 }, falter: { faktor: 1.1 }, panzer: { faktor: 0.9 } }),
      wellen: { anzahl: 2, abstand: 14, spawnrate: 0.25, gegnerJeWelle: 0 },
    },
    diamantschauer: {
      id: 'diamantschauer', name: 'Diamantschauer',
      klima: { text: 'Diamanten prasseln auf den glatten Boden – meide die funkelnden Felder', boden: '#8a6ad8', bodenK: 0.45, licht: '#f0e8ff', nebel: '#c8b8ff', nebelK: 0.3, himmel: '#120a2a', teilchen: 'leuchten' },
      welt: {
        ...calm(), wind: { staerke: 0.35, richtung: 150, boeen: 0.45 }, schwerkraft: 0.9, eis: 0.35,
        strahlung: { dps: 4, ueberall: false, zonen: [zone(-0.5, 15, 2.5), zone(-12, -1.5, 2.2), zone(3, -2.5, 2.6), zone(5.5, -15.5, 2.8)] },
      },
      schwierigkeit: { leben: 1.03, schaden: 1.19, tempo: 1.06 },
      gegner: allOn({ panzer: { faktor: 1.5 }, nippel: { faktor: 1.3 }, spucker: { faktor: 1.2 }, falter: { faktor: 0.9 } }),
      wellen: { anzahl: 3, abstand: 12, spawnrate: 0.22, gegnerJeWelle: 0 },
    },
    eisfontaenen: {
      id: 'eisfontaenen', name: 'Eisfontänen',
      klima: { text: 'Vier Geysire sprühen heißen Dampf über die glatte Eiskruste', boden: '#a8e0e8', bodenK: 0.55, licht: '#e8fbff', nebel: '#b8f0f8', nebelK: 0.36, himmel: '#0c2230', teilchen: 'schnee' },
      welt: {
        ...calm(), wind: { staerke: 0.55, richtung: 270, boeen: 0.4 }, schwerkraft: 0.8, eis: 0.65,
        strahlung: { dps: 3, ueberall: false, zonen: [zone(-9, 12.5, 2.4), zone(5, 4.5, 2.2), zone(-2.5, -11.5, 2.6), zone(11, -9.5, 2.1)] },
      },
      schwierigkeit: { leben: 1.04, schaden: 1.21, tempo: 1.06 },
      gegner: allOn({ falter: { faktor: 1.3 }, spucker: { faktor: 1.4 }, heiler: { faktor: 1.2 }, panzer: { faktor: 1.1 } }),
      wellen: { anzahl: 3, abstand: 12, spawnrate: 0.22, gegnerJeWelle: 0 },
    },
    sturmzonen: {
      id: 'sturmzonen', name: 'Sturmzonen',
      klima: { text: 'Zwischen Morgen und Abend schleudern dich Sturmböen weit', boden: '#d89a5a', bodenK: 0.4, licht: '#fff0dc', nebel: '#f0b07a', nebelK: 0.3, himmel: '#1c1430', teilchen: 'staub' },
      welt: {
        ...calm(), wind: { staerke: 0.9, richtung: 20, boeen: 0.75 }, schwerkraft: 0.6, eis: 0.1, tagNacht: { modus: 'wechsel', dauer: 80 },
        strahlung: { dps: 3, ueberall: false, zonen: [zone(10, 11, 2.6), zone(-12.5, 5.5, 2.8), zone(7.5, -4.5, 3), zone(-4.5, -17.5, 2.2)] },
      },
      schwierigkeit: { leben: 1.05, schaden: 1.23, tempo: 1.07 },
      gegner: allOn({ falter: { faktor: 1.6 }, spucker: { faktor: 1.3 }, zwick: { faktor: 1.1 }, nippel: { faktor: 0.9 } }),
      wellen: { anzahl: 3, abstand: 11, spawnrate: 0.2, gegnerJeWelle: 0 },
    },
  },
  // as before: each meteor always gives its artefact; every artefact is on Moosmond, the others carry what suits them
  artefacts: {
    sterne: { staerke: 1, chance: 100, seltenheit: 'gewoehnlich', planeten: [
      'moosmond', 'zuckerfrost', 'kristallgarten', 'sturmriese',
      'ewigschein', 'eisvii', 'pulsartakt', 'glaswind', 'methanmond', 'eisfontaenen', 'sturmzonen',
    ] },
    glut: { staerke: 1, chance: 100, seltenheit: 'gewoehnlich', planeten: [
      'moosmond', 'glutklumpen', 'sturmriese',
      'quasarnarbe', 'pulsartakt', 'eisenregen', 'diamantschauer', 'eisfontaenen', 'sturmzonen',
    ] },
    zeit: { staerke: 1, chance: 100, seltenheit: 'gewoehnlich', planeten: [
      'moosmond', 'zuckerfrost', 'glutklumpen', 'kristallgarten',
      'ewigschein', 'eisvii', 'pulsartakt', 'glaswind', 'methanmond', 'diamantschauer', 'eisfontaenen', 'sturmzonen',
    ] },
    // Gespräch 2: 20 neue Artefakte, je zwei gehören zu ihrem neuen Planeten
    ...Object.fromEntries(Object.entries(NEUE_ARTEFAKTE).map(([id, a]) => [id, { staerke: 1, chance: 100, seltenheit: 'gewoehnlich', planeten: [a.planet] }])),
  },
  seed: null,
};

const deepFreeze = <T>(o: T): T => { if (o && typeof o === 'object') { for (const v of Object.values(o)) deepFreeze(v); Object.freeze(o); } return o; };
const copy = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

export const FACTORY_PLANETS: Readonly<PlanetSet> = deepFreeze(copy(FACTORY_SET));
export const factoryPlanets = (): PlanetSet => copy(FACTORY_SET);
/** a fresh copy of one planet's factory profile (unknown ids → a neutral copy of Moosmond's under that id) */
export const factoryProfile = (id: string): PlanetProfile => {
  const fac = FACTORY_SET.planets[id];
  if (fac) return copy(fac);
  const m = copy(FACTORY_SET.planets[DEFAULT_PLANET]);
  m.id = id; m.name = PLANETS.find((p) => p.id === id)?.name ?? id;
  return m;
};

// ---------------------------------------------------------------- cleaning
type Raw = Record<string, unknown>;
const obj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const round2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown, [lo, hi]: readonly [number, number], def: number, int = false): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return def;
  const n = int ? Math.round(v) : round2(v);
  return Math.min(hi, Math.max(lo, n));
};
const bool = (v: unknown, def: boolean) => (typeof v === 'boolean' ? v : def);
const oneOf = <T extends string>(v: unknown, list: readonly T[], def: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? v as T : def);
/** '#rgb' / '#rrggbb' (any case) → '#rrggbb'; anything else → the default */
export const cleanColour = (v: unknown, def: string): string => {
  if (typeof v !== 'string') return def;
  const s = v.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return def;
};
/** a seed: a whole number inside the limits, or null (= random each run). Text with a number counts too. */
export const cleanSeed = (v: unknown): number | null => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v.trim()) : v;
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  const k = Math.round(Math.abs(n));
  if (k < LIMITS.seed[0]) return null;
  return Math.min(LIMITS.seed[1], k);
};
/** an angle in degrees, wrapped into 0 – 359 */
const angle = (v: unknown, def: number) => (typeof v === 'number' && Number.isFinite(v) ? ((Math.round(v) % 360) + 360) % 360 : def);

function cleanKlima(raw: unknown, fac: Klima): Klima {
  const r = obj(raw) ? raw : {};
  return {
    text: cleanText(r.text, LIMITS.text, fac.text, true),
    boden: cleanColour(r.boden, fac.boden), bodenK: num(r.bodenK, LIMITS.bodenK, fac.bodenK),
    licht: cleanColour(r.licht, fac.licht),
    nebel: cleanColour(r.nebel, fac.nebel), nebelK: num(r.nebelK, LIMITS.nebelK, fac.nebelK),
    himmel: cleanColour(r.himmel, fac.himmel),
    teilchen: oneOf(r.teilchen, TEILCHEN, fac.teilchen),
  };
}

function cleanZone(raw: unknown): Zone | null {
  if (!obj(raw)) return null;
  if (typeof raw.x !== 'number' || typeof raw.z !== 'number' || !Number.isFinite(raw.x) || !Number.isFinite(raw.z)) return null;
  return { x: num(raw.x, LIMITS.zoneX, 0), z: num(raw.z, LIMITS.zoneZ, 0), r: num(raw.r, LIMITS.zoneR, 2) };
}

function cleanWelt(raw: unknown, fac: Welt): Welt {
  const r = obj(raw) ? raw : {};
  const w = obj(r.wind) ? r.wind : {}, s = obj(r.strahlung) ? r.strahlung : {}, t = obj(r.tagNacht) ? r.tagNacht : {};
  const zonen = Array.isArray(s.zonen) ? s.zonen.slice(0, LIMITS.zonen * 4).map(cleanZone).filter((z): z is Zone => !!z).slice(0, LIMITS.zonen) : copy(fac.strahlung.zonen);
  return {
    wind: { staerke: num(w.staerke, LIMITS.wind, fac.wind.staerke), richtung: angle(w.richtung, fac.wind.richtung), boeen: num(w.boeen, LIMITS.boeen, fac.wind.boeen) },
    schwerkraft: num(r.schwerkraft, LIMITS.schwerkraft, fac.schwerkraft),
    strahlung: { dps: num(s.dps, LIMITS.dps, fac.strahlung.dps), ueberall: bool(s.ueberall, fac.strahlung.ueberall), zonen },
    eis: num(r.eis, LIMITS.eis, fac.eis),
    tagNacht: { modus: oneOf(t.modus, TAGNACHT, fac.tagNacht.modus), dauer: num(t.dauer, LIMITS.dauer, fac.tagNacht.dauer, true) },
  };
}

function cleanGegner(raw: unknown, fac: Record<Species, GegnerArt>): Record<Species, GegnerArt> {
  const r = obj(raw) ? raw : {};
  const out = {} as Record<Species, GegnerArt>;
  for (const sp of SPECIES_LIST) {
    const g = obj(r[sp]) ? r[sp] as Raw : {}, f = fac[sp] ?? { an: true, modus: 'faktor', faktor: 1, zahl: 8 };
    out[sp] = {
      an: bool(g.an, f.an),
      modus: oneOf(g.modus, ['faktor', 'fest'] as const, f.modus),
      faktor: num(g.faktor, LIMITS.faktor, f.faktor),
      zahl: num(g.zahl, LIMITS.zahl, f.zahl, true),
    };
  }
  // never a planet without any enemy kind: the first one comes back on
  if (!SPECIES_LIST.some((sp) => out[sp].an)) out[SPECIES_LIST[0]].an = true;
  return out;
}

/** one planet's profile, cleaned against its factory profile (missing parts from there) */
export function cleanProfile(raw: unknown, id: string): PlanetProfile {
  const fac = factoryProfile(id);
  const r = obj(raw) ? raw : {};
  const sw = obj(r.schwierigkeit) ? r.schwierigkeit : {}, wl = obj(r.wellen) ? r.wellen : {};
  return {
    id,
    name: cleanText(r.name, LIMITS.name, fac.name),
    klima: cleanKlima(r.klima, fac.klima),
    welt: cleanWelt(r.welt, fac.welt),
    schwierigkeit: {
      leben: num(sw.leben, LIMITS.leben, fac.schwierigkeit.leben),
      schaden: num(sw.schaden, LIMITS.schaden, fac.schwierigkeit.schaden),
      tempo: num(sw.tempo, LIMITS.tempo, fac.schwierigkeit.tempo),
    },
    gegner: cleanGegner(r.gegner, fac.gegner),
    wellen: {
      anzahl: num(wl.anzahl, LIMITS.anzahl, fac.wellen.anzahl, true),
      abstand: num(wl.abstand, LIMITS.abstand, fac.wellen.abstand),
      spawnrate: num(wl.spawnrate, LIMITS.spawnrate, fac.wellen.spawnrate),
      gegnerJeWelle: num(wl.gegnerJeWelle, LIMITS.gegnerJeWelle, fac.wellen.gegnerJeWelle, true),
    },
  };
}

function cleanArtefact(raw: unknown, fac: ArtefactSetting): ArtefactSetting {
  const r = obj(raw) ? raw : {};
  const list = Array.isArray(r.planeten) ? PLANET_IDS.filter((p) => (r.planeten as unknown[]).includes(p)) : [...fac.planeten];
  return {
    staerke: num(r.staerke, LIMITS.staerke, fac.staerke),
    chance: num(r.chance, LIMITS.chance, fac.chance),
    seltenheit: oneOf(r.seltenheit, SELTENHEITEN, fac.seltenheit),
    planeten: list,
  };
}

/** THE safety net: any data → a valid set. Every planet of the lobby has a profile (missing / broken parts from the factory), unknown
 * planets and keys fall away, numbers inside `LIMITS`, colours as '#rrggbb', at least one enemy kind on per planet. Never throws. */
export function sanitizePlanets(raw: unknown): PlanetSet {
  try {
    let data = raw;
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch { return factoryPlanets(); } }
    if (!obj(data)) return factoryPlanets();
    const rp = obj(data.planets) ? data.planets : {}, ra = obj(data.artefacts) ? data.artefacts : {};
    const planets: Record<string, PlanetProfile> = {};
    for (const id of PLANET_IDS) planets[id] = cleanProfile(rp[id], id);
    const artefacts = {} as Record<ArtefactId, ArtefactSetting>;
    for (const a of ARTEFACT_IDS) artefacts[a] = cleanArtefact(ra[a], FACTORY_SET.artefacts[a]);
    return { version: 1, planets, artefacts, seed: cleanSeed(data.seed) };
  } catch {
    return factoryPlanets();
  }
}

// ---------------------------------------------------------------- storage
export const PLANETS_KEY = 'ab.planets.v1';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
let store: Store | null = null;
let current: PlanetSet = factoryPlanets();
const listeners = new Set<() => void>();
const FACTORY_TEXT = JSON.stringify(sanitizePlanets(FACTORY_SET));
const defaultStore = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

export const isFactoryPlanets = (set: PlanetSet = current): boolean => JSON.stringify(sanitizePlanets(set)) === FACTORY_TEXT;

function persist() {
  try {
    if (isFactoryPlanets(current)) store?.removeItem(PLANETS_KEY);
    else store?.setItem(PLANETS_KEY, JSON.stringify(current));
  } catch { /* storage full or blocked: the set still counts until the page closes */ }
  listeners.forEach((fn) => { try { fn(); } catch { /* a listener must not break saving */ } });
}

/** read the saved set (cleaned) and make it the current one; call once at start. Without storage (checks) it is the factory. */
export function loadPlanets(storage: Store | null = defaultStore()): PlanetSet {
  store = storage;
  let text: string | null = null;
  try { text = store?.getItem(PLANETS_KEY) ?? null; } catch { text = null; }
  current = text ? sanitizePlanets(text) : factoryPlanets();
  return current;
}
/** the set that counts now (do not change it in place: use `updatePlanets`) */
export const currentPlanets = (): PlanetSet => current;
export function savePlanets(set: unknown): PlanetSet { current = sanitizePlanets(set); persist(); return current; }
/** change a copy of the current set in `fn` (or return a new one), then clean and save it */
export function updatePlanets(fn: (draft: PlanetSet) => PlanetSet | void): PlanetSet {
  const draft = copy(current);
  let next: unknown = draft;
  try { next = fn(draft) ?? draft; } catch { return current; }
  return savePlanets(next);
}
export function resetPlanets(): PlanetSet { current = factoryPlanets(); persist(); return current; }
/** one planet back to its factory profile (the artefacts and the seed stay) */
export function resetPlanet(id: string): PlanetSet { return updatePlanets((d) => { if (PLANET_IDS.includes(id)) d.planets[id] = factoryProfile(id); }); }
/** call `fn` after every change; returns the way to stop */
export function onPlanets(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export const exportPlanets = (): string => JSON.stringify(current, null, 2);
export const importPlanets = (text: string): PlanetSet => savePlanets(sanitizePlanets(text));

// ---------------------------------------------------------------- reading
/** the profile to play: unknown ids play Moosmond's profile */
export const profileOf = (id: string = DEFAULT_PLANET, set: PlanetSet = current): PlanetProfile =>
  set.planets[id] ?? set.planets[DEFAULT_PLANET] ?? factoryProfile(DEFAULT_PLANET);
/** the artefacts that can drop on a planet */
export const artefactsOn = (id: string, set: PlanetSet = current): ArtefactId[] => ARTEFACT_IDS.filter((a) => {
  if (!set.artefacts[a]?.planeten.includes(id)) return false;
  const ov = NEUE_ARTEFAKTE[a];
  if (ov?.nurMeilenstein && !meilensteinGewaehrt(ov.nurMeilenstein.galaxie, ov.nurMeilenstein.schwelle)) return false;
  return true;
});
/** the chance (0 – 1) that an artefact's meteor gives it: chance × rarity */
export const dropChance = (a: ArtefactSetting): number => clamp((a.chance / 100) * rarityFactor[a.seltenheit], 0, 1);

// ---------------------------------------------------------------- seed and the GM's test run
export function setSeed(seed: unknown): PlanetSet { const s = cleanSeed(seed); return updatePlanets((d) => { d.seed = s; }); }
export const seedNow = (): number | null => current.seed;
/** the seed for the next run: the fixed one, or a fresh random one */
export const runSeed = (): number => current.seed ?? Math.floor(Math.random() * 1e6) + 1;

export interface TestRun { planet: string; seed: number | null }
let testRun: TestRun | null = null;
/** the GM's next run: this planet (also a locked one) and, if given, this seed (else the set's seed / a random one). Unknown planet → false. */
export function setTestRun(run: { planet: unknown; seed?: unknown }): boolean {
  if (typeof run?.planet !== 'string' || !PLANET_IDS.includes(run.planet)) return false;
  testRun = { planet: run.planet, seed: cleanSeed(run.seed) };
  return true;
}
export const peekTestRun = (): TestRun | null => (testRun ? { ...testRun } : null);
/** the test run, once: the next start takes it and it is gone */
export function takeTestRun(): TestRun | null { const t = testRun; testRun = null; return t; }
export function clearTestRun() { testRun = null; }
/** `?planet=glutklumpen&seed=42` (or `#planet=…`) → a test run; true when one was set */
export function testRunFromUrl(search: string): boolean {
  try {
    const q = new URLSearchParams(String(search ?? '').replace(/^[?#]/, ''));
    const planet = q.get('planet');
    return planet ? setTestRun({ planet, seed: q.get('seed') ?? undefined }) : false;
  } catch { return false; }
}

// ---------------------------------------------------------------- what the fight reads (sim.ts)
/** scale a count by the profile: off → 0, 'faktor' → n × faktor (a fraction is rounded up with its own chance, the seeded dice decide),
 * 'fest' → n unchanged (the fixed number is placed by `shapeMap`). The dice are only asked when there is a fraction, so a factor of 1 draws
 * nothing and the fight stays the same as without a profile. */
export function shapeCount(sp: Species, n: number, prof: PlanetProfile, rnd: () => number): number {
  const g = prof.gegner[sp];
  if (!g) return n;
  if (!g.an) return 0;
  if (g.modus === 'fest') return n;
  const f = n * g.faktor;
  let k = Math.floor(f + 1e-9);
  const frac = f - k;
  if (frac > 1e-6 && rnd() < frac) k++;
  return k;
}

/** a list of species (a group, the swarm) scaled by the profile: kinds in the order they first stand, each repeated to its new count */
function shapeList(list: readonly Species[], prof: PlanetProfile, rnd: () => number): Species[] {
  const order: Species[] = [], count = new Map<Species, number>();
  for (const sp of list) { if (!count.has(sp)) order.push(sp); count.set(sp, (count.get(sp) ?? 0) + 1); }
  // same species stay where they were in the list when nothing changes (factor 1: the list comes back as it was)
  const same = order.every((sp) => { const g = prof.gegner[sp]; return !g || (g.an && g.modus === 'faktor' && g.faktor === 1); });
  if (same) return [...list];
  const out: Species[] = [];
  for (const sp of order) { const n = shapeCount(sp, count.get(sp)!, prof, rnd); for (let i = 0; i < n; i++) out.push(sp); }
  return out;
}
/** at most this many in one group after scaling (they stand on a small circle) */
export const GROUP_MAX = 16;

/** the level as this planet plays it: kinds that are off fall away (guardians too), counts scaled, fixed numbers spread over the places the
 * kind stands in (or over all groups), empty groups dropped. A stage may become empty: the run then goes straight on (it never hangs). */
export function shapeMap(map: MapDef, prof: PlanetProfile, rnd: () => number): MapDef {
  const out = copy(map);
  for (const st of out.stages) {
    for (const g of st.groups) g.list = shapeList(g.list, prof, rnd).slice(0, GROUP_MAX);
    st.guardians = st.guardians.filter((gd) => prof.gegner[gd.sp]?.an !== false);
  }
  out.finale.swarm = shapeList(out.finale.swarm, prof, rnd).slice(0, LIMITS.zahl[1]);
  // fixed numbers: take the kind out everywhere, remember where it stood, and deal the number out again round-robin
  for (const sp of SPECIES_LIST) {
    const g = prof.gegner[sp];
    if (!g || !g.an || g.modus !== 'fest') continue;
    type Place = { list: Species[] };
    const places: Place[] = [];
    for (const st of out.stages) for (const gr of st.groups) { const had = gr.list.filter((s) => s === sp).length; gr.list = gr.list.filter((s) => s !== sp); for (let i = 0; i < had; i++) places.push(gr); }
    { const had = out.finale.swarm.filter((s) => s === sp).length; out.finale.swarm = out.finale.swarm.filter((s) => s !== sp); for (let i = 0; i < had; i++) places.push({ get list() { return out.finale.swarm; }, set list(v) { out.finale.swarm = v; } }); }
    const pool: Place[] = places.length ? places : out.stages.flatMap((st) => st.groups);
    if (!pool.length) pool.push({ get list() { return out.finale.swarm; }, set list(v) { out.finale.swarm = v; } });
    for (let i = 0; i < g.zahl; i++) pool[i % pool.length].list.push(sp);
  }
  for (const st of out.stages) st.groups = st.groups.filter((g) => g.list.length > 0);
  return out;
}

/** the list of one swarm wave: `gegnerJeWelle` 0 = the list as it is, else that many, the list repeated (empty stays empty) */
export function waveList(list: readonly Species[], prof: PlanetProfile): Species[] {
  const n = prof.wellen.gegnerJeWelle;
  if (!n || !list.length) return [...list];
  return Array.from({ length: n }, (_, i) => list[i % list.length]);
}

/** what each meteor carries on this planet: its own artefact when it can drop here, else another one that can (and is not taken yet), else
 * none (`loot` 0). `loot` = the chance (0 – 1) that it gives it when it bursts; `power` = its effect factor. */
export function planMeteors(own: readonly ArtefactId[], planet: string, set: PlanetSet = current): { artefact: ArtefactId; loot: number }[] {
  const here = artefactsOn(planet, set), taken = new Set<ArtefactId>();
  const plan = own.map((a) => (here.includes(a) ? (taken.add(a), a) : null));
  return plan.map((a, i) => {
    let pick = a;
    if (!pick) { pick = here.find((h) => !taken.has(h)) ?? null; if (pick) taken.add(pick); }
    return pick ? { artefact: pick, loot: dropChance(set.artefacts[pick]) } : { artefact: own[i], loot: 0 };
  });
}

/** how dark it is at fight time `t` (0 = day, 1 = full night); 'wechsel' starts in the day and goes round once per `dauer` */
export function nightAt(prof: PlanetProfile, t: number): number {
  const tn = prof.welt.tagNacht;
  if (tn.modus === 'nacht') return 1;
  if (tn.modus !== 'wechsel') return 0;
  return 0.5 - 0.5 * Math.cos((t / Math.max(1, tn.dauer)) * Math.PI * 2);
}
/** the wind at fight time `t` in m/s along x and z (with its gusts); [0, 0] when calm */
export function windAt(prof: PlanetProfile, t: number): [number, number] {
  const w = prof.welt.wind;
  if (!(w.staerke > 0)) return [0, 0];
  const gust = 1 + w.boeen * (0.45 * Math.sin(t * 0.9) + 0.25 * Math.sin(t * 2.3 + 1.7));
  const a = (w.richtung * Math.PI) / 180, k = w.staerke * WORLD.wind * Math.max(0, gust);
  return [Math.sin(a) * k, Math.cos(a) * k];
}
/** does radiation burn at (x, z)? */
export function inRadiation(prof: PlanetProfile, x: number, z: number): boolean {
  const s = prof.welt.strahlung;
  if (!(s.dps > 0)) return false;
  return s.ueberall || s.zonen.some((q) => Math.hypot(x - q.x, z - q.z) < q.r);
}

// ---------------------------------------------------------------- test profiles (everything the GM set, under a name)
export interface TestProfile {
  version: 1;
  name: string;
  /** when it was taken (ISO text; '' when unknown) */
  at: string;
  planets: PlanetSet;
  encounters: EncounterSet;
  aliens: AlienSave;
}

const cleanAliens = (raw: unknown): AlienSave => {
  const out: AlienSave = {};
  if (!obj(raw)) return out;
  for (const sp of SPECIES_IDS) {
    const p = raw[sp];
    if (!obj(p)) continue;
    const c: AlienPatch = {};
    for (const f of FIELD_IDS) if (typeof p[f] === 'number' && Number.isFinite(p[f])) (c as Record<string, number>)[f] = p[f] as number;
    for (const f of FLAGS) if (typeof p[f] === 'boolean') (c as Record<string, boolean>)[f] = p[f] as boolean;
    if (obj(p.slots)) {
      const slots: Partial<Record<(typeof SLOT_IDS)[number], string | null>> = {};
      for (const s of SLOT_IDS) { const v = p.slots[s]; if (typeof v === 'string' || v === null) slots[s] = v; }
      if (Object.keys(slots).length) c.slots = slots;
    }
    if (typeof p.variant === 'string') c.variant = p.variant as AlienPatch['variant'];
    if (typeof p.farbe === 'string') c.farbe = p.farbe as AlienPatch['farbe'];
    if (Object.keys(c).length) out[sp] = c;
  }
  return out;
};

/** any input → a valid test profile (broken parts → the factory of that part); never throws */
export function sanitizeSnapshot(raw: unknown): TestProfile {
  let data = raw;
  if (typeof data === 'string') { try { data = JSON.parse(data); } catch { data = {}; } }
  const r = obj(data) ? data : {};
  return {
    version: 1,
    name: cleanText(r.name, LIMITS.name, 'Testprofil'),
    at: typeof r.at === 'string' && !Number.isNaN(Date.parse(r.at)) ? new Date(r.at).toISOString() : '',
    planets: sanitizePlanets(r.planets),
    encounters: sanitizeEncounters(r.encounters),
    aliens: cleanAliens(r.aliens),
  };
}

/** everything the GM has set now, as one object (copy, safe to keep and to store as JSON) */
export function snapshotAll(name = 'Testprofil'): TestProfile {
  const aliens: AlienSave = {};
  for (const sp of SPECIES_IDS) { const p = patchOf(sp); if (Object.keys(p).length) aliens[sp] = copy(p); }
  return sanitizeSnapshot({ version: 1, name, at: new Date().toISOString(), planets: copy(current), encounters: copy(currentSet()), aliens });
}

/** make a test profile count: planets, encounters and the workshop are replaced by it (cleaned; each store saves and tells its listeners) */
export function applySnapshot(raw: unknown): TestProfile {
  const snap = sanitizeSnapshot(raw);
  savePlanets(snap.planets);
  if (!sameSet(snap.encounters, currentSet())) saveEncounters(snap.encounters);
  resetAll();
  for (const sp of SPECIES_IDS) {
    const p = snap.aliens[sp];
    if (!p) continue;
    for (const f of FIELD_IDS) if (p[f] !== undefined) setField(sp, f, p[f]!);
    for (const f of FLAGS) if (p[f] !== undefined) setFlag(sp, f, p[f]!);
    if (p.slots) for (const s of SLOT_IDS) if (s in p.slots) setSlot(sp, s, p.slots[s] ?? null);
    if (p.variant) setVariant(sp, p.variant as VariantChoice);
    if (p.farbe) setFarbe(sp, p.farbe as FarbeChoice);
  }
  return snap;
}

/** where two test profiles (or any two values) differ: dotted paths with both values (`name` and `at` are left out) */
export function diffSnapshots(a: unknown, b: unknown): { path: string; a: unknown; b: unknown }[] {
  const out: { path: string; a: unknown; b: unknown }[] = [];
  const walk = (x: unknown, y: unknown, path: string) => {
    if (out.length > 500) return;
    if (obj(x) && obj(y)) {
      for (const k of [...new Set([...Object.keys(x), ...Object.keys(y)])].sort()) {
        if (!path && (k === 'name' || k === 'at')) continue;
        walk(x[k], y[k], path ? `${path}.${k}` : k);
      }
    } else if (Array.isArray(x) && Array.isArray(y) && x.length === y.length) {
      x.forEach((v, i) => walk(v, y[i], `${path}[${i}]`));
    } else if (JSON.stringify(x) !== JSON.stringify(y)) out.push({ path, a: x, b: y });
  };
  walk(a, b, '');
  return out;
}
