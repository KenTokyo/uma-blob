/** The strewing kit every planet theme builds its things with (Gespräch 11; before: the one alien look of all planets).
 *
 * `streuen()` hands a theme everything the old builder knew about the level, so each theme only says WHAT grows, never WHERE it may stand:
 * - `into(x, z)`: the Builder of the 14 m chunk at that place – one draw call per chunk, all with one lit material (`done()`).
 * - `free(x, z, pad)`: off the bare lanes the blob hunts along (from the landing from group to group, on a map along its spawns), off the landing,
 *   the pond, a map's water, meteors, the map's plants, bushes, flowers, secrets and the caterpillar.
 * - `scatter(n, pad, fn, plant)`: `n` things at free places inside the field (`n` is meant for 33 × 41 and grows with the field, capped;
 *   `plant` = not on ice / lava).
 * - `frame(fn)`: the ring beyond the field's edge (as many places as the edge is long, capped; on a map nothing leans into water at the edge);
 *   `near` = the low edge between the eye and the blob (keep it low there).
 * - `giants(fn)`: the five big places just outside the edge where the old giant plants stood.
 * - `pondRing(n, fn)`: `n` places round the round pond's shore (nothing without a pond).
 * - `r` / `between`: the factory random sequence (`rng(99)`); a theme that draws its numbers in the same order strews the same every time.
 * Where the level's own things stand (SPORE_PLANTS, STALKS, BOULDERS, DEKO, POND …) the theme reads from src/game/layout.ts itself. */
import * as THREE from 'three';
import { rng } from '../core/math.ts';
import { Builder } from '../gfx/builder.ts';
import { litMaterial } from '../gfx/materials.ts';
import { baueFallen } from './fallen.ts';
import { GROUPS } from '../game/data.ts';
import {
  CATERPILLAR, DEKO, GRID, groundChar, HALF_X, HALF_Z, HAS_CATERPILLAR, HAS_POND, LANDING, METEORS, POND, pondRadius, RADIANT_STONES, SECRETS, SNARE_PLANTS, SPAWNS,
  SPORE_PLANTS, waterAmount,
} from '../game/layout.ts';

/** the field the strewn amounts are meant for (the factory field as first drawn, 33 × 41); a bigger field (a map, or Gespräch 7's wider
 * factory field) gets more, by area (at most `MEHR_MAX` times), and a longer frame, by edge length (at most `RAND_MAX` places) */
export const WERK_HALF_X = 16.5, WERK_HALF_Z = 20.5;
export const MEHR_MAX = 2.4, RAND_MAX = 640;
/** how deep the frame beyond the field's edge reaches (metres: at the sides, before and behind) */
export const RAND_X = 6, RAND_Z = 8;

/** a standing light (src/gfx/fx.ts `makeGlows`): a soft sprite at x, y, z with radius r, and a light pool on the ground when `pool` > 0 */
export interface Glow { x: number; y: number; z: number; r: number; colour: THREE.Color; pool: number }

/** what a theme's builder gives back (src/world/themen/index.ts `Thema.gegenstaende`) */
export interface Gegenstaende { group: THREE.Group; glows: Glow[] }

export type Streu = ReturnType<typeof streuen>;

/** the kit for one build of the live level (see the top of this file); `seed` 99 = the factory sequence */
export function streuen(seed = 99) {
  const CHUNK = 14;
  const chunks = new Map<string, Builder>();
  const glows: Glow[] = [];
  const r = rng(seed);
  const between = (a: number, b: number) => a + r() * (b - a);
  const into = (x: number, z: number) => {
    const k = `${Math.floor(x / CHUNK)}:${Math.floor(z / CHUNK)}`;
    let b = chunks.get(k);
    if (!b) { b = new Builder(); chunks.set(k, b); }
    return b;
  };

  // the lanes the blob hunts along stay bare: from the landing from group to group (on a map: along its spawns)
  const lanes: { x: number; z: number }[] = GRID ? [LANDING, ...SPAWNS] : [LANDING, ...GROUPS];
  const onLane = (x: number, z: number, width: number) => lanes.some((a, i) => lanes.slice(i + 1, i + 3).some((b) => {
    const vx = b.x - a.x, vz = b.z - a.z;
    const k = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz || 1)));
    return Math.hypot(x - a.x - vx * k, z - a.z - vz * k) < width;
  }));
  const free = (x: number, z: number, pad: number) => {
    if (onLane(x, z, 0.7 + pad)) return false;
    if (Math.hypot(x - LANDING.x, z - LANDING.z) < 2) return false;
    if (HAS_POND) {
      const dx = x - POND.x, dz = z - POND.z;
      if (Math.hypot(dx, dz) < pondRadius(Math.atan2(dz, dx)) * 1.08 + pad) return false;
    }
    if (GRID) {
      // off the water, with room for the thing's own width
      const k = 0.55 + pad;
      if (waterAmount(x, z) > 0.04 || waterAmount(x + k, z) > 0.04 || waterAmount(x - k, z) > 0.04 || waterAmount(x, z + k) > 0.04 || waterAmount(x, z - k) > 0.04) return false;
    }
    if (RADIANT_STONES.some((p) => Math.hypot(x - p.x, z - p.z) < 1 + pad)) return false;
    if (SNARE_PLANTS.some((p) => Math.hypot(x - p.x, z - p.z) < 1 + pad)) return false;
    if (METEORS.some((m) => Math.hypot(x - m.x, z - m.z) < 1.5 + pad)) return false;
    if (SPORE_PLANTS.some((p) => Math.hypot(x - p.x, z - p.z) < p.s * 1.5 + pad)) return false;
    if (DEKO.some((d) => Math.hypot(x - d.x, z - d.z) < 0.8 + pad)) return false;
    if (SECRETS.some((s) => Math.hypot(x - s.x, z - s.z) < 0.9 + pad)) return false;
    return !(HAS_CATERPILLAR && Math.abs(x - CATERPILLAR.x - 1) < 5.6 && Math.abs(z - CATERPILLAR.z + 0.2) < 2.2);
  };
  // the amounts grow with the field (at most MEHR_MAX times)
  const many = Math.min(MEHR_MAX, (HALF_X * HALF_Z) / (WERK_HALF_X * WERK_HALF_Z));
  const count = (n: number) => Math.max(1, Math.round(n * many));
  /** `n` (scaled with `count`) things at free places in the field; `plant`: never on ice or lava */
  const scatter = (n: number, pad: number, fn: (x: number, z: number) => void, plant = true) => {
    const want = count(n);
    for (let i = 0, tries = 0; i < want && tries < want * 14; tries++) {
      const x = between(-HALF_X + 0.5, HALF_X - 0.5), z = between(-HALF_Z + 0.5, HALF_Z - 0.5);
      if (!free(x, z, pad)) continue;
      if (plant && GRID) { const c = groundChar(x, z); if (c === 'e' || c === 'l') continue; }
      fn(x, z); i++;
    }
  };
  /** the frame beyond the level; `pick` 0–1 chooses what stands there, `near` = the near edge (keep it low) */
  const frame = (fn: (x: number, z: number, near: boolean, pick: number) => void) => {
    const n = Math.min(RAND_MAX, Math.round((300 * (HALF_X + HALF_Z)) / (WERK_HALF_X + WERK_HALF_Z)));
    for (let i = 0; i < n; i++) {
      const side = r() < 0.55;
      const x = side ? (r() < 0.5 ? -1 : 1) * between(HALF_X, HALF_X + RAND_X) : between(-HALF_X - RAND_X, HALF_X + RAND_X);
      const z = side ? between(-HALF_Z - RAND_Z, HALF_Z + RAND_Z) : (r() < 0.5 ? -1 : 1) * between(HALF_Z, HALF_Z + RAND_Z);
      const pick = r();
      // on a map nothing of the frame leans into water at the edge
      if (GRID && Math.abs(x) < HALF_X + 2.2 && Math.abs(z) < HALF_Z + 2.2) {
        const ix = Math.max(-HALF_X + 0.75, Math.min(HALF_X - 0.75, x)), iz = Math.max(-HALF_Z + 0.75, Math.min(HALF_Z - 0.75, z));
        if (waterAmount(ix, iz) > 0.15) continue;
      }
      fn(x, z, z > HALF_Z - 0.5, pick);
    }
  };
  // places just beyond the edge: as far outside the live edge as beside the factory one
  const edgeX = (x: number) => (Math.abs(x) > WERK_HALF_X ? Math.sign(x) * (HALF_X + Math.abs(x) - WERK_HALF_X) : (x * HALF_X) / WERK_HALF_X);
  const edgeZ = (z: number) => (Math.abs(z) > WERK_HALF_Z ? Math.sign(z) * (HALF_Z + Math.abs(z) - WERK_HALF_Z) : (z * HALF_Z) / WERK_HALF_Z);
  /** the five big places beyond the edge (x, z, size, a seed) */
  const giants = (fn: (x: number, z: number, s: number, seed: number) => void) => {
    for (const [x, z, s] of [[-18, -6, 1.7], [18.5, 5, 1.6], [-18, 14, 1.4], [6, -23.5, 1.5], [-6, -23, 1.2]] as const) fn(edgeX(x), edgeZ(z), s, Math.round(x * 7 + z));
  };
  /** `n` places round the shore of the round pond: angle, the shore radius there and x, z a little outside it (`out` 1.02–1.16 like before) */
  const pondRing = (n: number, fn: (x: number, z: number, a: number, i: number) => void) => {
    if (!HAS_POND) return;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + between(-0.07, 0.07), rr = pondRadius(a) * between(1.02, 1.16);
      fn(POND.x + Math.cos(a) * rr, POND.z + Math.sin(a) * rr, a, i);
    }
  };
  /** one mesh per chunk (layer 2: the static shadow sees it); `extra` meshes of the theme (own materials) go into the same group */
  const done = (extra: THREE.Object3D[] = [], material: THREE.Material = litMaterial()): Gegenstaende => {
    baueFallen(into, glows);
    const group = new THREE.Group();
    for (const b of chunks.values()) {
      if (b.empty) continue;
      const mesh = new THREE.Mesh(b.build(), material);
      mesh.matrixAutoUpdate = false;
      mesh.layers.enable(2);
      group.add(mesh);
    }
    for (const o of extra) group.add(o);
    // a material no chunk took is freed right away (nothing else would)
    if (!group.children.some((o) => (o as THREE.Mesh).material === material)) material.dispose();
    return { group, glows };
  };
  return { r, between, into, glows, free, count, scatter, frame, edgeX, edgeZ, giants, pondRing, done };
}
