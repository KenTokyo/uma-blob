/** The one level: where everything stands. Pure data and ground height, shared by simulation and picture. */
import { noise2, smooth } from '../core/math.ts';

export const HALF_X = 16.5;
export const HALF_Z = 20.5;
export const LANDING = { x: 0, z: 4.5 };

export const POND = { x: -4.7, z: -0.5, r: 3.5 };
/** wobbly outline of the pond: radius at an angle */
export const pondRadius = (a: number) => POND.r * (1 + 0.14 * Math.sin(a * 2 + 0.6) + 0.08 * Math.sin(a * 5 + 2) - 0.04 * Math.sin(a * 3));

export const CATERPILLAR = { x: 3.8, z: -9.2 };

export const METEORS = [
  { x: 4.6, z: 9.6, artefact: 'sterne' },
  { x: -9.5, z: -11.5, artefact: 'glut' },
  { x: 11.8, z: 0.8, artefact: 'zeit' },
] as const;

export interface PlantSpot { x: number; z: number; s: number; r: number; seed: number }
export const SPORE_PLANTS: PlantSpot[] = [
  { x: -5.2, z: -8.2, s: 1.25, r: 1.0, seed: 3 },
  { x: 6.1, z: -0.4, s: 1.12, r: 0.9, seed: 11 },
  { x: -10.8, z: 9.4, s: 1.05, r: 0.85, seed: 23 },
  { x: 9.6, z: 14.8, s: 1.2, r: 0.95, seed: 31 },
  { x: -12.6, z: -17.2, s: 1.35, r: 1.1, seed: 47 },
  { x: 13.2, z: -17.6, s: 0.95, r: 0.8, seed: 53 },
  { x: -2.6, z: 17.8, s: 0.9, r: 0.75, seed: 61 },
];

export const STALKS: [number, number, number][] = [
  [-6.9, -4.9, 1.15], [8.4, 5.4, 1.0], [-8.6, 4.2, 0.9],
  [1.4, -6.2, 1.1], [-11.6, -5.2, 1.2], [12.4, 7.8, 1.1], [-5.4, 13.2, 1.0], [3.2, 14.2, 0.85], [10.4, -13.2, 1.15], [-1.2, -15.6, 1.0], [14.2, 12.4, 0.9],
];

export const BOULDERS: [number, number, number][] = [
  [3.3, 1.9, 0.75], [-2.9, -4.6, 0.62], [7.4, 6.9, 0.55], [-7.6, 6.6, 0.7], [1.9, -12.3, 0.85], [-4.1, 9.8, 0.6],
  [11.2, -6.4, 0.8], [-13.4, 1.4, 0.95], [5.8, 16.9, 0.7], [-8.8, 16.2, 0.85], [-6.6, -15.2, 0.7], [13.8, -10.4, 0.65],
  [-13.1, -10.8, 0.8], [0.8, 11.9, 0.45], [13.4, 17.8, 0.9],
];

export interface Obstacle { x: number; z: number; r: number; low: boolean }
/** what walkers go around; `low` ones can be flown over */
export const OBSTACLES: Obstacle[] = [
  ...SPORE_PLANTS.map((p) => ({ x: p.x, z: p.z, r: p.r, low: false })),
  ...BOULDERS.map(([x, z, s]) => ({ x, z, r: s * 0.85, low: true })),
  ...STALKS.map(([x, z, s]) => ({ x, z, r: s * 0.22, low: true })),
  { x: POND.x, z: POND.z, r: POND.r * 0.98, low: true },
  { x: CATERPILLAR.x - 2.6, z: CATERPILLAR.z + 0.5, r: 1.5, low: false },
  { x: CATERPILLAR.x - 0.4, z: CATERPILLAR.z - 0.4, r: 2.0, low: false },
  { x: CATERPILLAR.x + 2.2, z: CATERPILLAR.z - 0.9, r: 1.9, low: false },
  { x: CATERPILLAR.x + 4.6, z: CATERPILLAR.z - 0.6, r: 1.4, low: false },
];

/** ground height; the pond is a basin, the meteors sit in craters, the level ends in a rising ridge */
export function groundHeight(x: number, z: number) {
  let h = (noise2(x * 0.23 + 3.1, z * 0.23 - 1.7) - 0.5) * 0.55 + (noise2(x * 0.71, z * 0.71) - 0.5) * 0.14;
  const dx = x - POND.x, dz = z - POND.z, d = Math.hypot(dx, dz);
  if (d < POND.r * 1.7) {
    const edge = pondRadius(Math.atan2(dz, dx));
    const q = d / edge;
    h = h * smooth(0.95, 1.45, q) - 1.25 * (1 - smooth(0.45, 1.06, q)) + 0.14 * Math.exp(-(((q - 1.13) / 0.1) ** 2));
  }
  for (const m of METEORS) {
    const r = Math.hypot(x - m.x, z - m.z);
    if (r < 3) h += -0.22 * Math.exp(-((r / 0.95) ** 2)) + 0.17 * Math.exp(-(((r - 1.45) / 0.36) ** 2));
  }
  const out = Math.max(Math.abs(x) - HALF_X + 0.6, Math.abs(z) - HALF_Z + 0.6, 0);
  if (out > 0) h += Math.min(out, 6) ** 1.35 * (z > HALF_Z - 0.6 ? 0.14 : 0.42) * (0.6 + noise2(x * 0.45, z * 0.45));
  return h;
}
