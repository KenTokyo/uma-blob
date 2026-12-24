/** The level: where everything stands. Pure data and ground height, shared by simulation and picture.
 *
 * Gespräch 8, Schritt 2: the values are LIVE. The factory level (the values below, `WERK_LAYOUT`) plays unless a run starts on a planet with a
 * map of its own (src/game/karte.ts `aktiveKarte`): then `setLayout(data)` (called by src/game/kartenspiel.ts `spieleKarte`, which the Sim
 * calls when it is given `opts.karte`) replaces them – `HALF_X` / `HALF_Z` / `LAYOUT_KEY` are `export let` (live bindings, read them where you
 * need them, never copy them at module load), the arrays and objects are replaced IN PLACE (same object, new content). `setLayout(null)` puts
 * the factory level back exactly (same numbers, same order).
 * - `GRID`: the map's ground cells (null on the factory level): `groundChar(x, z)` → the cell's character (karte.ts `BODEN_ZEICHEN`) or ''
 *   outside / without a map; `isWater(x, z)`; `dryPoint(x, z)` → the nearest point on walkable ground.
 * - `HAS_POND` / `HAS_CATERPILLAR`: whether the round pond (`POND`) and the giant caterpillar stand in this level (a map has no round pond:
 *   its water is the cells of `GRID`; the caterpillar only when the map places one).
 * - `DEKO` (bushes and flowers of the map), `SECRETS` (the map's secrets, step 3 finds them), `SPAWNS` (the map's enemy places) – empty on
 *   the factory level. */
import { noise2, smooth } from '../core/math.ts';
import type { ArtefactId, Species } from './data.ts';
import type { Aussehen, Belohnung, DekoArt, Sichtbarkeit } from './karte.ts';

/** Gespräch 7 (Lowkey): every map is 30 % wider than first drawn – each distance on the ground × `WEITE` (the factory level below, a map's
 * cell `ZELLE` in src/game/karte.ts, the factory groups / guardians / radiation zones). What stands there (blob, enemies, plants, rocks, the
 * caterpillar, meteors, decor) keeps its size. `weit(v)` = a drawn distance on today's ground (2 decimals). */
export const WEITE = 1.3;
export const weit = (v: number) => Math.round(v * WEITE * 100) / 100;
const w = weit;

/** the factory field: drawn 33 × 41, played 42.9 × 53.3 */
export let HALF_X = w(16.5);
export let HALF_Z = w(20.5);
export const LANDING = { x: 0, z: w(4.5) };

/** the pond is ground, so it grows with the field */
export const POND = { x: w(-4.7), z: w(-0.5), r: w(3.5) };
/** wobbly outline of the pond: radius at an angle */
export const pondRadius = (a: number) => POND.r * (1 + 0.14 * Math.sin(a * 2 + 0.6) + 0.08 * Math.sin(a * 5 + 2) - 0.04 * Math.sin(a * 3));

export const CATERPILLAR = { x: w(3.8), z: w(-9.2) };

export interface MeteorSpot { x: number; z: number; artefact: ArtefactId }
export const METEORS: MeteorSpot[] = ([
  { x: 4.6, z: 9.6, artefact: 'sterne' },
  { x: -9.5, z: -11.5, artefact: 'glut' },
  { x: 11.8, z: 0.8, artefact: 'zeit' },
] as MeteorSpot[]).map((m) => ({ ...m, x: w(m.x), z: w(m.z) }));

export interface PlantSpot { x: number; z: number; s: number; r: number; seed: number }
export const SPORE_PLANTS: PlantSpot[] = ([
  { x: -5.2, z: -8.2, s: 1.25, r: 1.0, seed: 3 },
  { x: 6.1, z: -0.4, s: 1.12, r: 0.9, seed: 11 },
  { x: -10.8, z: 9.4, s: 1.05, r: 0.85, seed: 23 },
  { x: 9.6, z: 14.8, s: 1.2, r: 0.95, seed: 31 },
  { x: -12.6, z: -17.2, s: 1.35, r: 1.1, seed: 47 },
  { x: 13.2, z: -17.6, s: 0.95, r: 0.8, seed: 53 },
  { x: -2.6, z: 17.8, s: 0.9, r: 0.75, seed: 61 },
] as PlantSpot[]).map((p) => ({ ...p, x: w(p.x), z: w(p.z) }));

/** [x, z, size] – the place moves out with the field, the size stays */
const spread = (list: [number, number, number][]): [number, number, number][] => list.map(([x, z, s]) => [w(x), w(z), s]);

export const STALKS: [number, number, number][] = spread([
  [-6.9, -4.9, 1.15], [8.4, 5.4, 1.0], [-8.6, 4.2, 0.9],
  [1.4, -6.2, 1.1], [-11.6, -5.2, 1.2], [12.4, 7.8, 1.1], [-5.4, 13.2, 1.0], [3.2, 14.2, 0.85], [10.4, -13.2, 1.15], [-1.2, -15.6, 1.0], [14.2, 12.4, 0.9],
]);

export const BOULDERS: [number, number, number][] = spread([
  [3.3, 1.9, 0.75], [-2.9, -4.6, 0.62], [7.4, 6.9, 0.55], [-7.6, 6.6, 0.7], [1.9, -12.3, 0.85], [-4.1, 9.8, 0.6],
  [11.2, -6.4, 0.8], [-13.4, 1.4, 0.95], [5.8, 16.9, 0.7], [-8.8, 16.2, 0.85], [-6.6, -15.2, 0.7], [13.8, -10.4, 0.65],
  [-13.1, -10.8, 0.8], [0.8, 11.9, 0.45], [13.4, 17.8, 0.9],
]);

export interface Obstacle { x: number; z: number; r: number; low: boolean }
/** the obstacles the caterpillar's body makes round its place */
const caterpillarObstacles = (c: { x: number; z: number }): Obstacle[] => [
  { x: c.x - 2.6, z: c.z + 0.5, r: 1.5, low: false },
  { x: c.x - 0.4, z: c.z - 0.4, r: 2.0, low: false },
  { x: c.x + 2.2, z: c.z - 0.9, r: 1.9, low: false },
  { x: c.x + 4.6, z: c.z - 0.6, r: 1.4, low: false },
];
/** what walkers go around; `low` ones can be flown over */
export const OBSTACLES: Obstacle[] = [
  ...SPORE_PLANTS.map((p) => ({ x: p.x, z: p.z, r: p.r, low: false })),
  ...BOULDERS.map(([x, z, s]) => ({ x, z, r: s * 0.85, low: true })),
  ...STALKS.map(([x, z, s]) => ({ x, z, r: s * 0.22, low: true })),
  { x: POND.x, z: POND.z, r: POND.r * 0.98, low: true },
  ...caterpillarObstacles(CATERPILLAR),
];

// ---------------------------------------------------------------- the map's extras (empty on the factory level)
export interface HazardSpot { x: number; z: number }
export interface DekoSpot { x: number; z: number; art: DekoArt; seed: number }
export interface SecretSpot {
  id: string; x: number; z: number; cx: number; cz: number;
  aussehen: Aussehen; sichtbarkeit: Sichtbarkeit; text: string; belohnung: Belohnung; menge: number; artefakt: ArtefactId;
}
export interface SpawnSpot { x: number; z: number; arten: Species[]; anzahl: number; stufe: number }
/** the ground cells of a map: `rows[cz][cx]` one character per cell (karte.ts `BODEN_ZEICHEN`), cell `cell` units, centred on 0,0 */
export interface Grid { breite: number; hoehe: number; cell: number; rows: string[] }

export let HAS_POND = true;
export let HAS_CATERPILLAR = true;
export let GRID: Grid | null = null;
export const RADIANT_STONES: HazardSpot[] = [];
export const SNARE_PLANTS: HazardSpot[] = [];
export const DEKO: DekoSpot[] = [];
export const SECRETS: SecretSpot[] = [];
export const SPAWNS: SpawnSpot[] = [];
/** what is set now: 'werk' for the factory level, else a text that changes whenever the map's content changes (the world is rebuilt then) */
export let LAYOUT_KEY = 'werk';

/** everything a level is made of (src/game/kartenspiel.ts builds it from a map) */
export interface LayoutData {
  key: string;
  halfX: number; halfZ: number;
  landing: { x: number; z: number };
  /** null = no round pond */
  pond: { x: number; z: number; r: number } | null;
  /** null = no caterpillar */
  caterpillar: { x: number; z: number } | null;
  meteors: MeteorSpot[]; plants: PlantSpot[]; stalks: [number, number, number][]; boulders: [number, number, number][];
  stones: HazardSpot[]; snares: HazardSpot[];
  deko: DekoSpot[]; secrets: SecretSpot[]; spawns: SpawnSpot[];
  grid: Grid | null;
  /** extra obstacles (the shore cells of the water) */
  extra: Obstacle[];
}

const copyOf = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;
/** the factory level, frozen in its own copy (the map editor's `werkskarte()` reads this, never the live values) */
export const WERK_LAYOUT: Readonly<LayoutData> = Object.freeze(copyOf<LayoutData>({
  key: 'werk', halfX: HALF_X, halfZ: HALF_Z, landing: LANDING, pond: POND, caterpillar: CATERPILLAR,
  meteors: METEORS, plants: SPORE_PLANTS, stalks: STALKS, boulders: BOULDERS, stones: [], snares: [], deko: [], secrets: [], spawns: [], grid: null, extra: [],
}));
/** the factory obstacles in their order (setLayout(null) puts exactly these back) */
const WERK_OBSTACLES: readonly Obstacle[] = copyOf(OBSTACLES);

const fill = <T>(list: T[], items: readonly T[]) => { list.length = 0; for (const it of items) list.push(copyOf(it)); };

/** set the level that plays: `null` = the factory level (exactly as before), else the data of a map. Called once at the start of a run. */
export function setLayout(d: LayoutData | null) {
  const src = d ?? WERK_LAYOUT;
  HALF_X = src.halfX; HALF_Z = src.halfZ;
  Object.assign(LANDING, src.landing);
  HAS_POND = !!src.pond;
  Object.assign(POND, src.pond ?? { x: 0, z: 0, r: 0 });
  HAS_CATERPILLAR = !!src.caterpillar;
  Object.assign(CATERPILLAR, src.caterpillar ?? { x: 0, z: 0 });
  fill(METEORS, src.meteors); fill(SPORE_PLANTS, src.plants); fill(STALKS, src.stalks); fill(BOULDERS, src.boulders);
  fill(RADIANT_STONES, src.stones); fill(SNARE_PLANTS, src.snares);
  fill(DEKO, src.deko); fill(SECRETS, src.secrets); fill(SPAWNS, src.spawns);
  GRID = src.grid ? copyOf(src.grid) : null;
  water = GRID ? waterOf(GRID) : null;
  if (!d) fill(OBSTACLES, WERK_OBSTACLES);
  else fill(OBSTACLES, [
    ...SPORE_PLANTS.map((p) => ({ x: p.x, z: p.z, r: p.r, low: false })),
    ...BOULDERS.map(([x, z, s]) => ({ x, z, r: s * 0.85, low: true })),
    ...STALKS.map(([x, z, s]) => ({ x, z, r: s * 0.22, low: true })),
    ...(HAS_POND ? [{ x: POND.x, z: POND.z, r: POND.r * 0.98, low: true }] : []),
    ...(HAS_CATERPILLAR ? caterpillarObstacles(CATERPILLAR) : []),
    ...src.extra,
  ]);
  LAYOUT_KEY = src.key;
}
/** true while the factory level plays */
export const isWerk = () => LAYOUT_KEY === 'werk';

// ---------------------------------------------------------------- the map's ground
/** 1 per water cell, read by the ground height (a basin) and the walkers (never on water) */
let water: Uint8Array | null = null;
function waterOf(g: Grid) {
  const w = new Uint8Array(g.breite * g.hoehe);
  for (let z = 0; z < g.hoehe; z++) for (let x = 0; x < g.breite; x++) w[z * g.breite + x] = g.rows[z][x] === 'w' ? 1 : 0;
  return w;
}
/** the cell under a world point, or -1 outside / without a map */
function cellIndex(x: number, z: number): number {
  const g = GRID;
  if (!g || !Number.isFinite(x) || !Number.isFinite(z)) return -1;
  const cx = Math.floor((x + (g.breite * g.cell) / 2) / g.cell), cz = Math.floor((z + (g.hoehe * g.cell) / 2) / g.cell);
  return cx >= 0 && cz >= 0 && cx < g.breite && cz < g.hoehe ? cz * g.breite + cx : -1;
}
/** the ground character under a world point ('' on the factory level and outside the field) */
export function groundChar(x: number, z: number): string {
  const i = cellIndex(x, z);
  return i < 0 ? '' : GRID!.rows[Math.floor(i / GRID!.breite)][i % GRID!.breite];
}
export const isWater = (x: number, z: number): boolean => { const i = cellIndex(x, z); return i >= 0 && water![i] === 1; };
/** the nearest point on walkable ground (a point that is not on water comes back as it is) */
export function dryPoint(x: number, z: number): { x: number; z: number } {
  const g = GRID;
  if (!g || !isWater(x, z)) return { x, z };
  const hx = (g.breite * g.cell) / 2, hz = (g.hoehe * g.cell) / 2;
  const cx = Math.floor((x + hx) / g.cell), cz = Math.floor((z + hz) / g.cell);
  let best: { x: number; z: number } | null = null, bd = Infinity;
  const max = Math.max(g.breite, g.hoehe);
  for (let r = 1; r <= max && !best; r++) {
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= g.breite || nz >= g.hoehe || water![nz * g.breite + nx]) continue;
      // the nearest point of that cell, a little inside it
      const lo = nx * g.cell - hx + 0.05, hi = lo + g.cell - 0.1, loz = nz * g.cell - hz + 0.05, hiz = loz + g.cell - 0.1;
      const px = Math.min(hi, Math.max(lo, x)), pz = Math.min(hiz, Math.max(loz, z)), d = Math.hypot(px - x, pz - z);
      if (d < bd) { bd = d; best = { x: px, z: pz }; }
    }
  }
  return best ?? { x, z };
}
/** 0–1: how much water lies round a point (bilinear over the cell centres; 1 in the middle of a pool, 0.5 on a shore line) */
export function waterAmount(x: number, z: number): number {
  const g = GRID;
  if (!g || !water) return 0;
  const fx = (x + (g.breite * g.cell) / 2) / g.cell - 0.5, fz = (z + (g.hoehe * g.cell) / 2) / g.cell - 0.5;
  const x0 = Math.floor(fx), z0 = Math.floor(fz), tx = fx - x0, tz = fz - z0;
  const at = (cx: number, cz: number) => (cx < 0 || cz < 0 || cx >= g.breite || cz >= g.hoehe ? 0 : water![cz * g.breite + cx]);
  return (at(x0, z0) * (1 - tx) + at(x0 + 1, z0) * tx) * (1 - tz) + (at(x0, z0 + 1) * (1 - tx) + at(x0 + 1, z0 + 1) * tx) * tz;
}

/** ground height; the pond (or the map's water) is a basin, the meteors sit in craters, the level ends in a rising ridge */
export function groundHeight(x: number, z: number) {
  let h = (noise2(x * 0.23 + 3.1, z * 0.23 - 1.7) - 0.5) * 0.55 + (noise2(x * 0.71, z * 0.71) - 0.5) * 0.14;
  const dx = x - POND.x, dz = z - POND.z, d = Math.hypot(dx, dz);
  if (d < POND.r * 1.7) {
    const edge = pondRadius(Math.atan2(dz, dx));
    const q = d / edge;
    h = h * smooth(0.95, 1.45, q) - 1.25 * (1 - smooth(0.45, 1.06, q)) + 0.14 * Math.exp(-(((q - 1.13) / 0.1) ** 2));
  }
  if (water) {
    const w = waterAmount(x, z);
    if (w > 0) h = h * (1 - smooth(0.2, 0.6, w)) - 1.1 * smooth(0.25, 0.85, w);
  }
  for (const m of METEORS) {
    const r = Math.hypot(x - m.x, z - m.z);
    if (r < 3) h += -0.22 * Math.exp(-((r / 0.95) ** 2)) + 0.17 * Math.exp(-(((r - 1.45) / 0.36) ** 2));
  }
  const out = Math.max(Math.abs(x) - HALF_X + 0.6, Math.abs(z) - HALF_Z + 0.6, 0);
  if (out > 0) h += Math.min(out, 6) ** 1.35 * (z > HALF_Z - 0.6 ? 0.14 : 0.42) * (0.6 + noise2(x * 0.45, z * 0.45));
  return h;
}
