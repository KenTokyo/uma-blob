/** Die Urzeit-Schicht (Gespräch 6, Lowkey): prehistoric plants and prints in the ground, laid over EVERY planet theme (src/world/themen/) –
 * built by src/world/world.ts right after the theme's things (`urzeitSchicht(thema.id)`), freed with the rest of the world.
 *
 * „Nicht übertrieben“: a few well-made pieces, mostly in the ring beyond the field's edge and loosely between the level's things:
 * - in the field (`scatter`, wide off the lanes and the obstacles): a few low horsetail tufts and ferns, a low fern at some boulders;
 * - the frame beyond the edge: horsetail clumps, ferns with croziers, cycads with their cones, now and then a scale tree far out;
 *   on the near edge between the eye and the blob (`near`) only low ferns and short horsetails, lower things at the sides near the eye;
 * - the giants' places: a scale tree beside each one away from the eye, a horsetail clump at the one near it.
 * The look per planet and how much grows (`dichte`, 0 = off): src/world/urzeit/pflanzen.ts `URZEIT_STILE`.
 * The prints in the ground come from src/world/urzeit/abdruecke.ts (same `s`, drawn after the plants).
 * The plants cost four draw calls (one per quarter of the world) and stay under ~110 000 triangles on the factory level.
 * Same picture every time: its own `streuen(URZEIT_SEED)` sequence (not the themes' 99), drawn in the same order. */
import * as THREE from 'three';
import { TAU } from '../../core/math.ts';
import { litMaterial } from '../../gfx/materials.ts';
import { BOULDERS, HALF_X, HALF_Z, OBSTACLES } from '../../game/layout.ts';
import { streuen, type Gegenstaende, type Streu } from '../props.ts';
import { abdruecke } from './abdruecke.ts';
import { Flora, urzeitStil, type UrzeitStil } from './pflanzen.ts';

/** the random sequence of the layer (the themes use 99) */
export const URZEIT_SEED = 4711;

/** the prehistoric layer over planet `planet`'s theme: one group (to hang into the world) and its standing lights (to put BEHIND the others) */
export function urzeitSchicht(planet: string): Gegenstaende {
  const s = streuen(URZEIT_SEED);
  const stil = urzeitStil(planet);
  const material = litMaterial({ double: true });
  const orte: Flora['orte'] = [];
  const extra: THREE.Object3D[] = stil.dichte > 0 ? pflanzen(s, stil, material, orte) : [];
  // the prints in the ground (fern and wing fossils, pebbles, moss tufts – src/world/urzeit/abdruecke.ts, its own look per planet)
  extra.push(...abdruecke(planet, s));
  const out = s.done(extra, material);
  out.group.name = 'urzeit';
  out.group.userData.orte = orte;
  return out;
}

/** where the plants stand (see the top of this file) */
function pflanzen(s: Streu, stil: UrzeitStil, material: THREE.Material, orte: Flora['orte']): THREE.Mesh[] {
  const { r, between } = s, D = Math.min(1, stil.dichte);
  const flora = new Flora(stil, s.glows, r);
  /** off the obstacles walkers go round (boulders, stalks, spore plants, the pond, the caterpillar) */
  const abseits = (x: number, z: number, pad: number) => OBSTACLES.every((o) => Math.hypot(x - o.x, z - o.z) > o.r + pad);

  // ---------------------------------------------------------------- in the field: few and low, wide off the lanes
  s.scatter(4 * D, 0.9, (x, z) => { if (abseits(x, z, 0.5)) flora.schachtelhalme(x, z, between(0.45, 0.8), 2 + Math.floor(r() * 2)); });
  s.scatter(4 * D, 0.8, (x, z) => { if (abseits(x, z, 0.4)) flora.farn(x, z, between(0.4, 0.58), 0.7); });
  // a low fern leaning at some boulders
  for (const [bx, bz, bs] of BOULDERS) {
    if (r() > 0.45 * D) continue;
    const a = r() * TAU, d = bs * 0.95 + 0.3, x = bx + Math.cos(a) * d, z = bz + Math.sin(a) * d;
    if (Math.abs(x) < HALF_X - 0.5 && Math.abs(z) < HALF_Z - 0.5 && s.free(x, z, 0.15)) flora.farn(x, z, between(0.34, 0.48), 0.5, true);
  }

  // ---------------------------------------------------------------- the frame beyond the edge
  const share = 0.09 * D, L_Z = HALF_Z + 0.5;
  s.frame((x, z, near, pick) => {
    if (pick >= share) return;
    const k = pick / share, out = Math.max(Math.abs(x) - HALF_X, Math.abs(z) - HALF_Z);
    if (near) {
      if (k < 0.75) flora.farn(x, z, between(0.4, 0.62), 0.4, true);
      else flora.schachtelhalme(x, z, between(0.32, 0.5), 2);
      return;
    }
    // the sides near the eye stay lower
    const low = z > HALF_Z * 0.55, tall = low ? 0.6 : 1;
    // behind the field (what the eye sees most of the frame) they stand taller, over the theme's stones
    if (k < 0.45) flora.schachtelhalme(x, z, between(0.9, 1.5 + out * 0.12) * tall * (z < -L_Z ? 1.3 : 1), 3 + Math.floor(r() * 3), !low);
    else if (k < 0.75) flora.farn(x, z, between(0.6, 1.0) * (low ? 0.8 : 1), 0.6);
    else if (k < 0.94 || low || out < 3) flora.zapfenpflanze(x, z, between(0.8, 1.2) * tall, !low);
    else flora.schuppenbaum(x, z, between(0.8, 1.0), Math.atan2(-z, -x));
  });
  // the giants' places: a scale tree beside each one away from the eye (a little farther out), a clump of horsetails at the one near it
  s.giants((x, z, sc, seed) => {
    const side = Math.abs(x) > HALF_X;
    if (z > HALF_Z * 0.45) { flora.schachtelhalme(x + Math.sign(x) * 2.2, z - 1.2, sc * 0.75, 5); return; }
    const ox = side ? Math.sign(x) * 2.8 : (seed % 2 ? 1.8 : -1.8), oz = side ? -1.6 : -2.8;
    flora.schuppenbaum(x + ox, z + oz, sc * 0.72, Math.atan2(-z, -x));
    flora.zapfenpflanze(x + ox * 0.45 + (side ? 0 : 1.4), z + oz * 0.45 + (side ? 1.6 : 0), sc * 0.75);
  });
  orte.push(...flora.orte);
  return flora.lager.meshes(material);
}
