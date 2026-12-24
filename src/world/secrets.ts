/** A map's secrets (Gespräch 8, Schritt 2): one plain shape per `SECRETS` entry in the look of the world – kristall, truhe, pilz, stein,
 * leuchtpunkt. `sichtbar` = the full shape, `halb` = paler, smaller, half sunk into the ground, `unsichtbar` = nothing to see, only an empty
 * Object3D at the place. Every object carries `userData.secretId`. No tapping, no reward here (step 3: src/game/geheimnis.ts, `Sim.findSecret`,
 * game.ts); a found one is put away by src/world/world.ts `showSecret` (its shape and its lights, `glowsOf`). */
import * as THREE from 'three';
import { rng, TAU } from '../core/math.ts';
import { along, at, ball, Builder, cap, col, cone, mixCol, rockGeo, torus, tube, type Paint } from '../gfx/builder.ts';
import { litMaterial } from '../gfx/materials.ts';
import { groundHeight, SECRETS, type SecretSpot } from '../game/layout.ts';
import type { Glow } from './props.ts';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// shapes that are only copied into the builders (never drawn themselves)
const BOX = new THREE.BoxGeometry(1, 1, 1);
/** half a cylinder: round side up once it lies along x */
const HALF_CYL = new THREE.CylinderGeometry(1, 1, 1, 14, 1, false, 0, Math.PI);
const STONE = rockGeo(77, 1, 0.32);

const PALE = new THREE.Color('#8f86a0');
const scratch = new THREE.Color();

/** a stable number from a secret's id (its turn and the small randomness of its shape) */
function seedOf(id: string) {
  let h = 7;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 100003;
  return h + 1;
}

/** paint one secret into `b` (centred on 0,0, its foot at y = 0); `pale` washes the colours out, `dim` scales the glow */
function shape(s: SecretSpot, b: Builder, glows: Glow[], pale: boolean, place: THREE.Vector3, scale: number, turn: number) {
  const dim = pale ? 0.4 : 1;
  const paint = (p: Paint): Paint => {
    if (!pale) return p;
    return (pt, n) => scratch.copy(typeof p === 'string' ? col(p) : p(pt, n)).lerp(PALE, 0.45);
  };
  const glow = (x: number, y: number, z: number, r: number, c: string, pool: number) => {
    // the shape is turned and scaled round its foot: the light follows
    const cs = Math.cos(turn), sn = Math.sin(turn);
    glows.push({
      x: place.x + (x * cs + z * sn) * scale, y: place.y + y * scale, z: place.z + (-x * sn + z * cs) * scale,
      r: r * scale * (pale ? 0.6 : 1), colour: col(c).clone().multiplyScalar(pale ? 0.6 : 1), pool: pool * scale * (pale ? 0.5 : 1),
    });
  };
  const q = rng(seedOf(s.id));
  switch (s.aussehen) {
    case 'kristall': {
      b.add(STONE, at(0, 0.05, 0, 0, q() * TAU, 0, 0.36, 0.2, 0.32), paint('#3a2a52'), 0.3);
      const spikes: [number, number, number, number][] = [[0, 0, 0.95, 0.15], [0.17, 0.05, 0.6, 0.1], [-0.15, 0.1, 0.55, 0.09], [0.04, -0.17, 0.48, 0.08], [-0.08, -0.12, 0.4, 0.07]];
      for (const [x, z, h, r] of spikes) {
        const dir = v(x * 1.6 + (q() - 0.5) * 0.15, 1, z * 1.6 + (q() - 0.5) * 0.15);
        b.add(cone, along(v(x, 0.08, z), dir, r, h, r), paint((p: THREE.Vector3) => mixCol('#3a7fd0', '#c8f4ff', p.y)), 0.95, (p) => (0.35 + p.y * 0.55) * dim);
      }
      glow(0, 0.55, 0, 0.55, '#8fe4ff', 1.2);
      break;
    }
    case 'truhe': {
      const wood = (p: THREE.Vector3) => mixCol('#5a2e3e', '#a8603a', p.y + 0.5 + Math.sin(p.x * 22) * 0.08);
      b.add(BOX, at(0, 0.23, 0, 0, 0, 0, 0.78, 0.46, 0.5), paint(wood), 0.35);
      b.add(HALF_CYL, at(0, 0.46, 0, 0, 0, Math.PI / 2, 0.25, 0.78, 0.25), paint((p: THREE.Vector3) => mixCol('#6a3446', '#c27848', p.x)), 0.45);
      for (const x of [-0.27, 0.27]) {
        b.add(BOX, at(x, 0.23, 0, 0, 0, 0, 0.07, 0.48, 0.52), paint('#e8b84a'), 0.8, 0.1 * dim);
        b.add(HALF_CYL, at(x, 0.46, 0, 0, 0, Math.PI / 2, 0.265, 0.07, 0.265), paint('#e8b84a'), 0.8, 0.1 * dim);
      }
      b.add(BOX, at(0, 0.4, 0.26, 0, 0, 0, 0.12, 0.14, 0.04), paint('#ffd86a'), 0.9, 0.5 * dim);
      b.add(ball(10, 8), at(0, 0.39, 0.285, 0, 0, 0, 0.03), paint('#3a1a2a'), 0.6);
      glow(0, 0.4, 0.3, 0.3, '#ffcf5a', 0.7);
      break;
    }
    case 'pilz': {
      const lean = (q() - 0.5) * 0.12;
      b.add(tube([v(0, -0.02, 0), v(lean * 0.5, 0.25, 0), v(lean, 0.48, 0)], (t) => 0.1 - t * 0.035, 10, 8), at(0, 0, 0), paint('#efe0f0'), 0.3, 0.1 * dim);
      b.add(cap(1.7, 18, 8), at(lean, 0.44, 0, 0, 0, 0, 0.36, 0.3, 0.36), paint((p: THREE.Vector3) => mixCol('#6a2fd0', '#ff7ad8', p.y)), 0.8, 0.35 * dim);
      for (let j = 0; j < 7; j++) {
        const a = (j / 7) * TAU + q() * 0.4, k = 0.45 + q() * 0.35;
        b.add(ball(8, 6), at(lean + Math.cos(a) * 0.36 * k, 0.44 + 0.3 * Math.sqrt(1 - k * k * 0.85), Math.sin(a) * 0.36 * k, 0, 0, 0, 0.045, 0.025, 0.045), paint('#bafcff'), 0.6, dim);
      }
      glow(lean, 0.6, 0, 0.45, '#d890ff', 0.9);
      break;
    }
    case 'stein': {
      b.add(STONE, at(0, 0.18, 0, 0.1, q() * TAU, -0.08, 0.55, 0.5, 0.48),
        paint((p: THREE.Vector3, n: THREE.Vector3) => mixCol('#2e1e42', '#7a5e8a', n.y * 0.6 + 0.3 + p.y * 0.14)), 0.35);
      b.add(torus, at(0, 0.22, 0, Math.PI / 2, 0, 0, 0.52, 0.52, 0.3), paint('#7ffbe6'), 0.7, 0.85 * dim);
      for (let j = 0; j < 4; j++) {
        const a = (j / 4) * TAU + 0.4;
        b.add(BOX, at(Math.cos(a) * 0.5, 0.3, Math.sin(a) * 0.46, 0, -a, 0, 0.03, 0.12, 0.1), paint('#aafff0'), 0.6, dim);
      }
      glow(0, 0.3, 0, 0.5, '#5af0d8', 1.1);
      break;
    }
    case 'leuchtpunkt': {
      const y = pale ? 0.35 : 0.62;
      b.add(ball(16, 12), at(0, y, 0, 0, 0, 0, 0.17), paint('#7ffbe6'), 0.9, 0.85 * dim, 0.35);
      b.add(ball(10, 8), at(0, y, 0, 0, 0, 0, 0.1), paint('#ffffff'), 1, dim, 0.35);
      for (let j = 0; j < 3; j++) {
        const a = (j / 3) * TAU + q();
        b.add(ball(6, 5), at(Math.cos(a) * 0.32, y + (q() - 0.5) * 0.2, Math.sin(a) * 0.32, 0, 0, 0, 0.035), paint('#dffffa'), 0.8, dim, 0.6);
      }
      glow(0, y, 0, 0.75, '#6af8e8', 1.3);
      break;
    }
  }
}

/** every secret of the level that plays now: the group, `id → Object3D` and the standing lights of the visible ones */
export function buildSecrets() {
  const group = new THREE.Group();
  group.name = 'secrets';
  const map = new Map<string, THREE.Object3D>();
  const glows: Glow[] = [];
  /** Schritt 3: the lights of each secret (a found one puts them out, src/world/world.ts `showSecret`) */
  const glowsOf = new Map<string, Glow[]>();
  let material: ReturnType<typeof litMaterial> | null = null;
  for (const s of SECRETS) {
    if (!s.id || map.has(s.id)) continue;
    const y = groundHeight(s.x, s.z);
    const turn = (seedOf(s.id) % 628) / 100;
    let obj: THREE.Object3D;
    if (s.sichtbarkeit === 'unsichtbar') {
      obj = new THREE.Object3D();
      obj.position.set(s.x, y, s.z);
    } else {
      const pale = s.sichtbarkeit === 'halb';
      const scale = pale ? 0.7 : 1;
      // half hidden: sunk into the ground by about a third of its height
      const place = new THREE.Vector3(s.x, y - (pale ? 0.16 : 0), s.z);
      const b = new Builder();
      const first = glows.length;
      shape(s, b, glows, pale, place, scale, turn);
      glowsOf.set(s.id, glows.slice(first));
      material ??= litMaterial();
      const mesh = new THREE.Mesh(b.build(), material);
      mesh.position.copy(place);
      mesh.rotation.y = turn;
      mesh.scale.setScalar(scale);
      mesh.layers.enable(2);
      obj = mesh;
    }
    obj.name = `secret:${s.id}`;
    obj.userData.secretId = s.id;
    obj.userData.aussehen = s.aussehen;
    obj.userData.sichtbarkeit = s.sichtbarkeit;
    group.add(obj);
    map.set(s.id, obj);
  }
  return { group, map, glows, glowsOf };
}
