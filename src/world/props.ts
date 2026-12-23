/** Everything that grows and lies around: plump spore plants with glowing bulbs, striped stalks, leaf rosettes, mushrooms, tube corals, stones. */
import * as THREE from 'three';
import { noise3, rng, TAU } from '../core/math.ts';
import { at, along, ball, Builder, cap, col, cone, grad3, mixCol, rockGeo, torus, tube } from '../gfx/builder.ts';
import { litMaterial } from '../gfx/materials.ts';
import { GROUPS } from '../game/data.ts';
import { BOULDERS, CATERPILLAR, groundHeight, HALF_X, HALF_Z, LANDING, METEORS, POND, pondRadius, SPORE_PLANTS, STALKS } from '../game/layout.ts';

export interface Glow { x: number; y: number; z: number; r: number; colour: THREE.Color; pool: number }

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function buildProps() {
  const CHUNK = 11;
  const chunks = new Map<string, Builder>();
  const into = (x: number, z: number) => {
    const k = `${Math.floor(x / CHUNK)}:${Math.floor(z / CHUNK)}`;
    let b = chunks.get(k);
    if (!b) { b = new Builder(); chunks.set(k, b); }
    return b;
  };
  const glows: Glow[] = [];
  const r = rng(99);
  const between = (a: number, b: number) => a + r() * (b - a);

  function sporePlant(x: number, z: number, s: number, seed: number) {
    const b = into(x, z), q = rng(seed), y = groundHeight(x, z);
    // root skirt of dark leaves
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + q();
      b.add(ball(12, 8), at(x + Math.cos(a) * 0.72 * s, y + 0.05, z + Math.sin(a) * 0.72 * s, 0, -a, 0, 0.62 * s, 0.1 * s, 0.3 * s),
        (p) => mixCol('#355a45', '#7f9a3a', (p.x + 1) * 0.5), 0.3, 0, (p) => (p.x + 1) * 0.18);
    }
    // stalks that swell into bulbs
    const arms = 8 + Math.floor(q() * 2);
    for (let i = 0; i < arms; i++) {
      const a = (i / arms) * TAU + q() * 0.35;
      const len = (1.35 + q() * 0.55) * s, high = (0.55 + q() * 0.75) * s;
      const cx = Math.cos(a), cz = Math.sin(a);
      const p0 = v(x + cx * 0.3 * s, y + 0.35 * s, z + cz * 0.3 * s);
      const p1 = v(x + cx * len * 0.55, y + high * 0.45, z + cz * len * 0.55);
      const p2 = v(x + cx * len * 0.9, y + high * 0.62, z + cz * len * 0.9);
      const p3 = v(x + cx * len, y + high * 1.05, z + cz * len);
      const g = tube([p0, p1, p2, p3], (t) => (0.2 - t * 0.085 + Math.sin(t * 38) * 0.012) * s, 22, 9);
      const uv = g.getAttribute('uv');
      let k = 0;
      b.add(g, at(0, 0, 0), () => { const t = uv.getX(Math.min(k++, uv.count - 1)); return mixCol(Math.sin(t * 30) > 0.35 ? '#d8d24e' : '#6f8a2e', '#e9c23c', t * t); }, 0.4, 0, () => uv.getX(Math.min(k, uv.count - 1)));
      const br = (0.27 + q() * 0.08) * s;
      // cup of sepals
      for (let j = 0; j < 5; j++) {
        const sa = (j / 5) * TAU;
        b.add(ball(8, 6), at(p3.x + Math.cos(sa) * br * 0.7, p3.y + br * 0.05, p3.z + Math.sin(sa) * br * 0.7, 0, -sa, 0.75, br * 0.62, br * 0.17, br * 0.34), '#8fae36', 0.4, 0, 1);
      }
      b.add(ball(18, 14), at(p3.x, p3.y + br * 0.72, p3.z, 0, 0, 0, br, br * 1.2, br),
        (p) => grad3('#b82a30', '#ff6a14', '#ff9e2c', (p.y + 1) * 0.5), 0.85, (p) => 0.18 + Math.max(0, p.y) * 0.22, 1);
      for (let j = 0; j < 5; j++) {
        const th = q() * TAU, ph = q() * 1.1;
        const d = v(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th));
        b.add(ball(6, 5), at(p3.x + d.x * br * 0.96, p3.y + br * 0.72 + d.y * br * 1.16, p3.z + d.z * br * 0.96, 0, 0, 0, br * 0.11), '#fff2b0', 0.5, 0.9, 1);
      }
      glows.push({ x: p3.x, y: p3.y + br * 0.8, z: p3.z, r: br * 2.7, colour: col('#ff6410').clone(), pool: br * 3.6 });
    }
    // the plump heart
    b.add(ball(28, 18), at(x, y + 0.34 * s, z, 0, 0, 0, 0.72 * s, 0.46 * s, 0.72 * s),
      (p, n) => mixCol(Math.sin(Math.atan2(p.z, p.x) * 11) > 0.55 && n.y < 0.86 ? '#7a8f2c' : '#a9b83a', '#f1d453', Math.max(0, p.y - 0.25) * 1.5), 0.45);
    b.add(torus, at(x, y + 0.74 * s, z, Math.PI / 2, 0, 0, 0.3 * s, 0.3 * s, 0.34 * s), '#e8a52f', 0.6);
    b.add(ball(16, 10), at(x, y + 0.73 * s, z, 0, 0, 0, 0.26 * s, 0.14 * s, 0.26 * s), '#ffd45e', 0.7, 0.55);
    for (let j = 0; j < 12; j++) {
      const a = (j / 12) * TAU + q();
      b.add(ball(8, 6), at(x + Math.cos(a) * 0.52 * s, y + 0.63 * s, z + Math.sin(a) * 0.52 * s, 0, 0, 0, 0.055 * s), '#f6e486', 0.5, 0.3);
    }
  }

  function stalk(x: number, z: number, s: number) {
    const b = into(x, z), y = groundHeight(x, z);
    let py = y, px = x, pz = z;
    const lean = between(-0.12, 0.12), leanZ = between(-0.12, 0.12);
    for (let i = 0; i < 5; i++) {
      const rr = (0.27 - i * 0.026) * s;
      b.add(ball(14, 10), at(px, py + rr * 0.55, pz, 0, 0, 0, rr, rr * 0.7, rr), i % 2 ? '#e7d65a' : '#5f9b46', 0.5, 0, i * 0.12);
      py += rr * 0.95; px += lean * s * 0.1 * i; pz += leanZ * s * 0.1 * i;
    }
    for (const side of [-1, 1]) {
      const tip = v(px + side * 0.34 * s, py + 0.36 * s, pz + 0.05);
      b.add(tube([v(px, py, pz), v(px + side * 0.1 * s, py + 0.3 * s, pz), tip], (t) => (0.05 - t * 0.022) * s, 10, 6), at(0, 0, 0), '#9cb83a', 0.4, 0, 0.8);
      b.add(ball(10, 8), at(tip.x, tip.y, tip.z, 0, 0, 0, 0.1 * s), '#ffb23a', 0.8, 0.6, 0.9);
      glows.push({ x: tip.x, y: tip.y, z: tip.z, r: 0.34 * s, colour: col('#ffa632').clone(), pool: 0 });
    }
  }

  function rosette(x: number, z: number, s: number) {
    const b = into(x, z), y = groundHeight(x, z);
    const n = 5 + Math.floor(r() * 3), turn = r() * TAU;
    const [lo, hi] = r() < 0.72 ? ['#6f8f2c', '#c9dc4c'] : ['#2f7a6a', '#7fe0b4'];
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU;
      const l = s * between(0.34, 0.5);
      b.add(ball(14, 8), at(x + Math.cos(a) * l * 0.82, y + 0.08 + l * 0.12, z + Math.sin(a) * l * 0.82, 0, -a, between(0.1, 0.34), l, l * 0.24, l * 0.66),
        (p) => mixCol(lo, hi, p.x * 0.5 + 0.5 + (Math.abs(p.z) < 0.09 ? 0.25 : 0)), 0.45, 0, (p) => (p.x + 1) * 0.22);
    }
    b.add(ball(10, 8), at(x, y + 0.12, z, 0, 0, 0, s * 0.15), '#f3e36a', 0.6, 0.25);
  }

  function mushroom(x: number, z: number, s: number) {
    const b = into(x, z), count = 2 + Math.floor(r() * 2);
    for (let i = 0; i < count; i++) {
      const px = x + between(-0.35, 0.35) * s, pz = z + between(-0.3, 0.3) * s, py = groundHeight(px, pz);
      const h = s * between(0.35, 0.75), bend = between(-0.14, 0.14);
      b.add(tube([v(px, py, pz), v(px + bend * 0.5, py + h * 0.6, pz), v(px + bend, py + h, pz)], (t) => s * (0.06 - t * 0.025), 8, 7), at(0, 0, 0), '#e9c9c4', 0.3, 0, (p) => (p.y - py) * 0.5);
      const cr = s * between(0.14, 0.22);
      b.add(cap(1.75, 16, 7), at(px + bend, py + h - cr * 0.15, pz, 0, 0, 0, cr, cr * 0.85, cr), (p) => mixCol('#e2504f', '#ff9a45', p.y), 0.8, 0.12, 0.55);
      for (let j = 0; j < 4; j++) {
        const a = r() * TAU;
        b.add(ball(6, 5), at(px + bend + Math.cos(a) * cr * 0.6, py + h - cr * 0.15 + cr * 0.62, pz + Math.sin(a) * cr * 0.6, 0, 0, 0, cr * 0.16, cr * 0.09, cr * 0.16), '#fff0dc', 0.4, 0.2, 0.55);
      }
    }
  }

  function tubes(x: number, z: number, s: number) {
    const b = into(x, z);
    for (let i = 0; i < 5; i++) {
      const px = x + between(-0.4, 0.4) * s, pz = z + between(-0.4, 0.4) * s, py = groundHeight(px, pz);
      const h = s * between(0.3, 0.95), top = v(px + between(-0.2, 0.2), py + h, pz + between(-0.2, 0.2));
      b.add(tube([v(px, py - 0.05, pz), v(px, py + h * 0.6, pz), top], (t) => s * (0.12 - t * 0.04), 10, 9), at(0, 0, 0), (p) => mixCol('#46245f', '#a4579f', (p.y - py) / h), 0.55, 0, (p) => Math.max(0, p.y - py) * 0.3);
      b.add(torus, at(top.x, top.y + 0.02, top.z, Math.PI / 2, 0, 0, s * 0.082), '#d98ad0', 0.7, 0.15, 0.4);
      b.add(ball(10, 6), at(top.x, top.y + 0.02, top.z, 0, 0, 0, s * 0.065, s * 0.03, s * 0.065), '#7ffbe6', 0.5, 1, 0.4);
      if (i < 2) glows.push({ x: top.x, y: top.y + 0.05, z: top.z, r: 0.32 * s, colour: col('#4af0d8').clone(), pool: 0.7 * s });
    }
  }

  const stones = [rockGeo(1), rockGeo(2), rockGeo(3, 1, 0.4), rockGeo(4), rockGeo(5, 1)];
  const pebble = rockGeo(8, 1, 0.25);
  function rock(x: number, z: number, s: number, big = true) {
    const b = into(x, z), y = groundHeight(x, z);
    const tone = r();
    const lo = tone < 0.5 ? '#2e1e42' : '#38203e', hi = tone < 0.5 ? '#7a5e8a' : '#8e5e7e';
    const g = big ? stones[Math.floor(r() * stones.length)] : pebble;
    b.add(g, at(x, y + s * 0.2, z, between(-0.15, 0.15), r() * TAU, between(-0.15, 0.15), s, s * between(0.55, 0.8), s * between(0.8, 1.05)),
      (p, n) => mixCol(lo, hi, n.y * 0.6 + 0.3 + p.y * 0.14 + (noise3(p.x * 3.2, p.y * 3.2, p.z * 3.2) - 0.5) * 0.7), big ? 0.38 : 0.2);
    if (big && s > 0.55 && r() < 0.6) {
      for (let i = 0; i < 3; i++) {
        const a = r() * TAU, h = s * between(0.28, 0.6);
        const base = v(x + Math.cos(a) * s * 0.72, y, z + Math.sin(a) * s * 0.72);
        b.add(cone, along(base, v(Math.cos(a) * 0.4, 1, Math.sin(a) * 0.4), s * 0.1, h, s * 0.1), (p) => mixCol('#6a3bb0', '#e6b4ff', p.y), 0.9, (p) => p.y * 0.55);
      }
      glows.push({ x, y: y + s * 0.3, z, r: s * 0.7, colour: col('#a566ff').clone(), pool: s * 1.5 });
    }
  }

  SPORE_PLANTS.forEach((p) => sporePlant(p.x, p.z, p.s, p.seed));
  STALKS.forEach(([x, z, s]) => stalk(x, z, s));
  BOULDERS.forEach(([x, z, s]) => rock(x, z, s));

  // the lanes the blob hunts along stay bare: from the landing from group to group
  const lanes = [LANDING, ...GROUPS];
  const onLane = (x: number, z: number, width: number) => lanes.some((a, i) => lanes.slice(i + 1, i + 3).some((b) => {
    const vx = b.x - a.x, vz = b.z - a.z;
    const k = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz)));
    return Math.hypot(x - a.x - vx * k, z - a.z - vz * k) < width;
  }));
  const free = (x: number, z: number, pad: number) => {
    if (onLane(x, z, 0.7 + pad)) return false;
    if (Math.hypot(x - LANDING.x, z - LANDING.z) < 2) return false;
    const dx = x - POND.x, dz = z - POND.z;
    if (Math.hypot(dx, dz) < pondRadius(Math.atan2(dz, dx)) * 1.08 + pad) return false;
    if (METEORS.some((m) => Math.hypot(x - m.x, z - m.z) < 1.5 + pad)) return false;
    if (SPORE_PLANTS.some((p) => Math.hypot(x - p.x, z - p.z) < p.s * 1.5 + pad)) return false;
    return !(Math.abs(x - CATERPILLAR.x - 1) < 5.6 && Math.abs(z - CATERPILLAR.z + 0.2) < 2.2);
  };
  const scatter = (n: number, pad: number, fn: (x: number, z: number) => void) => {
    for (let i = 0, tries = 0; i < n && tries < n * 14; tries++) {
      const x = between(-HALF_X + 0.5, HALF_X - 0.5), z = between(-HALF_Z + 0.5, HALF_Z - 0.5);
      if (!free(x, z, pad)) continue;
      fn(x, z); i++;
    }
  };
  scatter(32, 0.5, (x, z) => rosette(x, z, between(0.5, 0.95)));
  scatter(11, 0.5, (x, z) => mushroom(x, z, between(0.65, 1.05)));
  scatter(8, 0.8, (x, z) => tubes(x, z, between(0.6, 1.0)));
  scatter(14, 0.5, (x, z) => rock(x, z, between(0.22, 0.42)));
  scatter(170, 0, (x, z) => rock(x, z, between(0.045, 0.11), false));

  // stones and lime pads around the pond
  for (let i = 0; i < 38; i++) {
    const a = (i / 38) * TAU + between(-0.07, 0.07), rr = pondRadius(a) * between(1.02, 1.16);
    const x = POND.x + Math.cos(a) * rr, z = POND.z + Math.sin(a) * rr;
    if (i % 4 === 1) rosette(x, z, between(0.42, 0.68));
    else rock(x, z, between(0.14, 0.38));
  }

  // the frame beyond the level: a ridge of big stones, tall growths and giant plants
  for (let i = 0; i < 300; i++) {
    const side = r() < 0.55;
    const x = side ? (r() < 0.5 ? -1 : 1) * between(HALF_X, HALF_X + 6) : between(-HALF_X - 6, HALF_X + 6);
    const z = side ? between(-HALF_Z - 8, HALF_Z + 8) : (r() < 0.5 ? -1 : 1) * between(HALF_Z, HALF_Z + 8);
    const pick = r();
    // the near edge stays low so nothing big stands between the eye and the blob
    if (z > HALF_Z - 0.5) { if (pick < 0.7) rock(x, z, between(0.35, 0.8)); else rosette(x, z, between(0.6, 1.0)); continue; }
    if (pick < 0.62) rock(x, z, between(0.5, 1.7));
    else if (pick < 0.8) tubes(x, z, between(1.0, 1.9));
    else if (pick < 0.92) rosette(x, z, between(0.8, 1.35));
    else mushroom(x, z, between(1.2, 2.0));
  }
  for (const [x, z, s] of [[-18, -6, 1.7], [18.5, 5, 1.6], [-18, 14, 1.4], [6, -23.5, 1.5], [-6, -23, 1.2]] as const) sporePlant(x, z, s, Math.round(x * 7 + z));

  const group = new THREE.Group();
  const material = litMaterial();
  for (const b of chunks.values()) {
    if (b.empty) continue;
    const mesh = new THREE.Mesh(b.build(), material);
    mesh.matrixAutoUpdate = false;
    mesh.layers.enable(2);
    group.add(mesh);
  }
  return { group, glows };
}
