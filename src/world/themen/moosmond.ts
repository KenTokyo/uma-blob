/** Planet-Thema Moosmond (Gespräch 11, Leitbild docs/entwuerfe/planet-1-moosmond.jpg): a painted picture-book glade.
 *
 * - Ground: rich moss in several greens laid on in soft brush dabs and strokes, cushion grain, warm earth patches with pebbles, little clover
 *   trefoils, a few earth hollows with a moss rim; at run time light dapples drift over it and dew glints twinkle.
 * - Things (on the level's own places, src/game/layout.ts): SPORE_PLANTS → a group of tall fiddleheads (one holds a glass dew drop with a little
 *   seedling inside) among fern fronds; STALKS → a pair of small fiddleheads; BOULDERS → grey stones under thick moss cushions; a map's bushes →
 *   fern clumps, its flowers → umbrella leaves with a dew drop and pale mushrooms. Strewn: clover, ferns, pale mushrooms with orange stems,
 *   umbrella leaves, moss tufts, small mossy stones, pebbles. Beyond the edge: big mossy rocks, ferns, gnarled roots, tall fiddleheads, mushrooms.
 * - Pond: clear turquoise, lily pads, a little waterfall out of a root cave at the far shore (inside the pond's own obstacle – the field stays).
 * - Motion: ferns, leaves and pads sway (the lit material's sway), water flows and foams, dew drops twinkle, motes drift, soft shafts of light.
 * Everything soft and round with vertex colour gradients, no neon. The level (places, lanes, collisions, seeds) is untouched. */
import * as THREE from 'three';
import { noise3, rng, TAU } from '../../core/math.ts';
import { at, ball, Builder, cap, col, mixCol, rockGeo, tube } from '../../gfx/builder.ts';
import { litMaterial } from '../../gfx/materials.ts';
import { GROUPS } from '../../game/data.ts';
import {
  BOULDERS, CATERPILLAR, DEKO, groundHeight, HALF_X, HALF_Z, HAS_CATERPILLAR, HAS_POND, LANDING, METEORS, POND, pondRadius, SPORE_PLANTS, STALKS,
} from '../../game/layout.ts';
import { streuen, type Glow } from '../props.ts';
import type { Thema } from './index.ts';
import { fall, lichtStrahlen, schwebeLichter, tropfen } from './stoffe.ts';

const V3 = THREE.Vector3;
const v = (x: number, y: number, z: number) => new V3(x, y, z);
const UP = new V3(0, 1, 0);
const tmp = new THREE.Color();

// ================================================================ the ground
const MALEN = /* glsl */ `
// moss from deep shade (0) to sunlit tips (1)
vec3 mm_moss(float k) {
  vec3 a = vec3(0.17, 0.30, 0.10), b = vec3(0.30, 0.48, 0.15), c = vec3(0.47, 0.64, 0.21), d = vec3(0.66, 0.76, 0.31);
  k = clamp(k, 0.0, 1.0);
  return k < 0.34 ? mix(a, b, k / 0.34) : k < 0.68 ? mix(b, c, (k - 0.34) / 0.34) : mix(c, d, (k - 0.68) / 0.32);
}
void themaBoden(vec2 w, vec2 warp, float big, float mid, float grit, inout vec3 col, inout float h) {
  // the relief is only the small things (the walkable slopes light themselves): broad slopes in 8 bits would show contour rings
  h = 0.5 + (mid - 0.5) * 0.06;
  // broad patches laid on in soft dabs, brush strokes along a slowly turning direction
  float tone = fbm(w * 0.2 + warp * 1.2);
  float dab = fbm(w * 0.85 + warp * 2.0 + 5.0);
  float ang = fbm(w * 0.05 + 12.0) * 6.2832;
  vec2 dir = vec2(cos(ang), sin(ang));
  float stroke = vnoise(vec2(dot(w, dir), dot(w, vec2(-dir.y, dir.x))) * vec2(1.2, 4.6));
  float k = tone * 0.8 + dab * 0.34 + (stroke - 0.5) * 0.24 - 0.16;
  // soft steps: layers of paint, not a smooth gradient
  float st = k * 5.0;
  k = (floor(st) + smoothstep(0.3, 0.7, fract(st))) / 5.0;
  col = mm_moss(k);
  // moss cushions: a bump in every little cell, dark gaps between, lit tips
  vec3 tuft = cells(w * 3.1 + warp * 0.7);
  float dome = 1.0 - smoothstep(0.0, 0.55, tuft.x);
  float gap = 1.0 - smoothstep(0.02, 0.1, tuft.y);
  col *= 0.84 + dome * 0.24;
  col = mix(col, col * vec3(0.8, 0.88, 0.74), gap * 0.3);
  col += vec3(0.09, 0.09, 0.02) * smoothstep(0.7, 0.9, vnoise(w * 13.0 + 3.0)) * dome;
  h += dome * 0.08 - gap * 0.05;
  // pools of sun on the moss (painted in, the light at run time drifts over them)
  float sun = smoothstep(0.6, 0.74, fbm(w * 0.11 + 300.0));
  col = mix(col, col * vec3(1.14, 1.1, 0.9) + vec3(0.03, 0.03, 0.0), sun * 0.55);
  // warm earth patches with ragged edges and a brighter moss rim
  float en = fbm(w * 0.3 + warp * 1.6 + 41.0) + (dab - 0.5) * 0.22;
  float earth = smoothstep(0.69, 0.725, en);
  float rim = smoothstep(0.635, 0.69, en) * (1.0 - earth);
  vec3 ec = mix(vec3(0.48, 0.35, 0.19), vec3(0.66, 0.52, 0.30), smoothstep(0.3, 0.7, mid)) * (0.9 + grit * 0.2);
  vec3 eg = cells(w * 5.5);
  float pebble = step(0.86, eg.z) * (1.0 - smoothstep(0.1, 0.19, eg.x));
  ec = mix(ec, vec3(0.60, 0.58, 0.56) * (0.9 + eg.z * 0.15), pebble * 0.85);
  ec = mix(ec, col, smoothstep(0.6, 0.85, vnoise(w * 3.0)) * 0.3);
  col = mix(col, col * 1.12 + vec3(0.04, 0.05, 0.0), rim * 0.6);
  col = mix(col, ec, earth);
  h = mix(h, 0.42 + pebble * 0.12 + (grit - 0.5) * 0.05, earth);
  // little clover trefoils, here and there in small crowds
  vec2 g = w * 1.4;
  vec2 gi = floor(g);
  float pick = hash21(gi + 7.7) * (0.55 + fbm(w * 0.3 + 61.0) * 0.9);
  if (pick > 0.8 && earth < 0.3) {
    vec2 ctr = gi + 0.32 + hash22(gi + 1.3) * 0.36;
    float rr = 0.14 + hash21(gi + 2.9) * 0.08;
    float a0 = hash21(gi + 5.2) * 6.2832;
    float d = 9.0;
    for (int i = 0; i < 3; i++) {
      float a = a0 + float(i) * 2.0944;
      d = min(d, length(g - ctr - vec2(cos(a), sin(a)) * rr * 0.6) - rr * 0.5);
    }
    float leaf = 1.0 - smoothstep(-0.012, 0.012, d);
    vec3 lc = mix(vec3(0.30, 0.55, 0.18), vec3(0.50, 0.74, 0.30), 1.0 - smoothstep(0.0, rr, length(g - ctr)));
    col = mix(col, col * 0.72, (1.0 - smoothstep(0.0, 0.07, d)) * 0.4);
    col = mix(col, lc, leaf);
    col = mix(col, vec3(0.18, 0.33, 0.11), (1.0 - smoothstep(0.0, 0.03, abs(d + 0.012))) * 0.45);
    h += leaf * 0.05;
  }
  // a few earth hollows with a moss rim
  vec2 hg = w / 6.0;
  vec2 hi = floor(hg);
  if (hash21(hi + 91.0) > 0.74) {
    vec2 hc = (hi + 0.3 + hash22(hi + 4.0) * 0.4) * 6.0;
    float hr = 0.5 + hash21(hi + 8.0) * 0.4;
    float dd = length(w - hc) / hr + (vnoise(w * 3.0) - 0.5) * 0.18;
    float pit = 1.0 - smoothstep(0.84, 1.0, dd);
    float ring = exp(-pow((dd - 1.14) / 0.17, 2.0));
    vec3 pc = mix(vec3(0.27, 0.18, 0.10), vec3(0.56, 0.41, 0.23), smoothstep(0.0, 0.95, dd));
    col = mix(col, mm_moss(0.78) * (0.9 + grit * 0.2), ring * 0.8);
    col = mix(col, pc, pit);
    h += ring * 0.18 - pit * (1.0 - dd) * 0.35;
  }
}`;

const LEBEN = /* glsl */ `
vec3 themaLeben(vec3 c, vec3 albedo, vec3 N, vec3 V, vec2 w, float s, float wild) {
  // (the drifting sunflecks are the shared lichtflecken) – dew glints twinkling here and there
  vec2 g = floor(w * 5.0);
  float hs = hash21(g);
  vec2 f = fract(w * 5.0) - 0.5 - (hash22(g) - 0.5) * 0.6;
  float tw = max(0.0, sin(uTime * (1.4 + hs * 2.0) + hs * 40.0));
  float spark = step(0.968, hs) * (1.0 - smoothstep(0.0, 0.07, length(f))) * tw * tw * tw * tw;
  return c + vec3(0.85, 1.0, 0.95) * spark * 0.7 * wild * (1.0 - s * 0.7);
}`;

// ================================================================ shapes (templates, only copied into the builders, never drawn themselves)
/** a leaf blade along +x (0 … 1), across z (−0.5 … 0.5 at its widest), the middle rib a little raised */
function bladeGeo(along: number, round: number) {
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= along; i++) {
    const x = i / along, w = Math.pow(Math.sin(Math.PI * Math.min(1, x * 0.94 + 0.03)), round) * 0.5;
    for (const k of [-1, 0, 1]) pos.push(x, (k === 0 ? 0.08 : -0.02) * Math.sin(Math.PI * x), k * w);
  }
  for (let i = 0; i < along; i++) for (let j = 0; j < 2; j++) { const a = i * 3 + j, b = a + 3; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** a round leaf in the x/z plane, radius 1, a notch toward +x (`notch` deep, `wide` radians), domed by `cup` (negative = a bowl) */
function discGeo(notch: number, wide: number, cup: number, sides = 16, rings = 3) {
  const pos: number[] = [0, cup, 0], idx: number[] = [];
  for (let i = 1; i <= rings; i++) for (let j = 0; j < sides; j++) {
    const a = -Math.PI + ((j + 0.5) / sides) * TAU, k = i / rings;
    const r = k * (1 - notch * Math.exp(-((a / wide) ** 2)));
    pos.push(Math.cos(a) * r, cup * (1 - k * k), Math.sin(a) * r);
  }
  const P = (i: number) => new V3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  // every triangle faces up
  const tri = (a: number, b: number, c: number) => {
    const n = new V3().crossVectors(P(b).sub(P(a)), P(c).sub(P(a)));
    if (n.y >= 0) idx.push(a, b, c); else idx.push(a, c, b);
  };
  const ring = (i: number, j: number) => 1 + (i - 1) * sides + (j % sides);
  for (let j = 0; j < sides; j++) tri(0, ring(1, j), ring(1, j + 1));
  for (let i = 1; i < rings; i++) for (let j = 0; j < sides; j++) {
    tri(ring(i, j), ring(i + 1, j), ring(i, j + 1));
    tri(ring(i, j + 1), ring(i + 1, j), ring(i + 1, j + 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ================================================================ the things
function gegenstaende() {
  const s = streuen();
  const { r, between, into, glows } = s;
  const drops: { x: number; y: number; z: number; r: number }[] = [];
  const BLADE = bladeGeo(5, 0.85), BLADE_S = bladeGeo(3, 0.8);
  const HEART = discGeo(0.32, 0.5, 0.06, 12, 2), PAD = discGeo(0.95, 0.14, 0.03, 18, 3), BOWL = discGeo(0.22, 0.35, -0.12, 16, 3);
  // fine stones for the field, coarser ones for the small stones and the frame (seen from far above), a simple pebble
  const stones = [rockGeo(1), rockGeo(2), rockGeo(3, 1, 0.4), rockGeo(4), rockGeo(5, 1)];
  const stonesLo = [rockGeo(1, 1), rockGeo(2, 1), rockGeo(3, 1, 0.4), rockGeo(4, 1), rockGeo(5, 1)];
  const pebbleG = rockGeo(8, 0, 0.25), CAP = cap(1.75, 10, 4);
  const templates = [BLADE, BLADE_S, HEART, PAD, BOWL, CAP, ...stones, ...stonesLo, pebbleG];
  const glow = (x: number, y: number, z: number, rr: number, c: string, pool: number) => glows.push({ x, y, z, r: rr, colour: col(c).clone(), pool } satisfies Glow);
  const basis = new THREE.Matrix4();
  /** a template placed with its x along `dx`, y along `dy` (z follows), scaled lx, ly, lz, at `p` */
  const place = (p: THREE.Vector3, dx: THREE.Vector3, dy: THREE.Vector3, lx: number, ly: number, lz: number) => {
    const x = dx.clone().normalize();
    const y = dy.clone().addScaledVector(x, -dy.dot(x)).normalize();
    const z = new V3().crossVectors(x, y);
    basis.makeBasis(x.multiplyScalar(lx), y.multiplyScalar(ly), z.multiplyScalar(lz)).setPosition(p);
    return basis.clone();
  };

  // ---------------------------------------------------------------- fern fronds
  /** one arching frond from `base` toward angle `ang`, `len` long, rising `lift` (share of its length) */
  function frond(b: Builder, base: THREE.Vector3, ang: number, len: number, lift: number, light = 0.5, swayK = 1) {
    const d = v(Math.cos(ang), 0, Math.sin(ang)), side = v(-d.z, 0, d.x);
    const pts = [base.clone(), base.clone().addScaledVector(d, len * 0.22).addScaledVector(UP, len * lift * 0.85),
      base.clone().addScaledVector(d, len * 0.6).addScaledVector(UP, len * lift), base.clone().addScaledVector(d, len).addScaledVector(UP, len * lift * 0.5)];
    const curve = new THREE.CatmullRomCurve3(pts);
    const ribG = tube(pts, (t) => len * 0.022 * (1 - t * 0.7), 8, 4);
    b.add(ribG, at(0, 0, 0), (p) => mixCol('#3f6a22', '#7fae3a', (p.y - base.y) / (len * lift + 0.01)), 0.25, 0, (p) => Math.min(1, p.distanceTo(base) / len) * 0.8 * swayK);
    ribG.dispose();
    const pairs = 6, P = new V3(), T = new V3();
    const lo = light > 0.6 ? '#5a9230' : '#3f7426', hi = light > 0.6 ? '#b7da58' : '#93c444';
    for (let i = 0; i <= pairs; i++) {
      const t = 0.14 + (0.84 * i) / pairs;
      curve.getPointAt(t, P); curve.getTangentAt(t, T);
      const L = len * 0.36 * (1 - t * 0.78) * Math.min(1, t / 0.2);
      const sway = (0.18 + t * 0.7) * swayK;
      const ends = i === pairs ? [0] : [-1, 1];
      for (const sg of ends) {
        const dir = sg === 0 ? T.clone() : side.clone().multiplyScalar(sg * 0.85).addScaledVector(T, 0.55).addScaledVector(UP, 0.1);
        const m = place(P, dir, UP, sg === 0 ? L * 0.9 : L, L, L * 0.34);
        b.add(BLADE_S, m, (q) => mixCol(lo, hi, 0.2 + q.x * 0.55 + (Math.abs(q.z) < 0.01 ? 0.18 : 0) + t * 0.15), 0.3, 0, sway);
      }
    }
  }
  /** a clump of fronds round x, z */
  function fern(x: number, z: number, sc: number, q: () => number, light = 0.5, few = false) {
    const b = into(x, z), y = groundHeight(x, z), n = (few ? 4 : 5) + Math.floor(q() * 3), turn = q() * TAU;
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU + (q() - 0.5) * 0.5;
      frond(b, v(x + Math.cos(a) * 0.06 * sc, y + 0.02, z + Math.sin(a) * 0.06 * sc), a, sc * (0.75 + q() * 0.45), 0.5 + q() * 0.3, light);
    }
    // a little curl in the heart of the clump
    if (q() < 0.6) fiddle(b, x, z, sc * 0.42, q() * TAU, q, { drop: false, beads: 0 });
  }

  // ---------------------------------------------------------------- fiddleheads
  /** an unrolling fern: a stem that curls over into a spiral; `drop`: a glass dew drop hangs under the curl (with a seedling in it) */
  function fiddle(b: Builder, x: number, z: number, H: number, ang: number, q: () => number, o: { drop: boolean; beads: number }) {
    const y = groundHeight(x, z) - 0.04, d = v(Math.cos(ang), 0, Math.sin(ang));
    const R0 = H * 0.31, cu = R0 * 1.05, cv = H - R0;
    const P = (u: number, w: number) => v(x + d.x * u, y + w, z + d.z * u);
    const pts = [P(0, 0), P(H * 0.05, H * 0.28), P(-H * 0.03, H * 0.55), P(-H * 0.01, cv - R0 * 0.2)];
    const k = 0.2, turns = 1.5;
    for (let i = 0; i <= 22; i++) {
      const th = Math.PI - (i / 22) * turns * TAU, rr = R0 * Math.exp(-k * (Math.PI - th));
      pts.push(P(cu + Math.cos(th) * rr, cv + Math.sin(th) * rr));
    }
    const Rs = H * 0.055;
    const g = tube(pts, (t) => Rs * (1 - 0.6 * t ** 1.2), 36, 6);
    const uv = g.getAttribute('uv');
    let c = 0;
    b.add(g, at(0, 0, 0), (p) => {
      const t = uv.getX(Math.min(c++, uv.count - 1));
      const fuzz = noise3(p.x * 22, p.y * 22, p.z * 22) - 0.5;
      return mixCol('#4a7a24', '#b8d856', 0.2 + t * 0.55 + fuzz * 0.5 + Math.max(0, p.y - y - cv) / H);
    }, 0.3, 0, (p) => Math.max(0, (p.y - y) / H) * 0.22);
    g.dispose();
    // a few dew beads along the curl
    for (let i = 0; i < o.beads; i++) {
      const th = Math.PI - (0.1 + q() * 0.75) * TAU, rr = R0 * Math.exp(-k * (Math.PI - th)) + Rs * 0.9;
      const p = P(cu + Math.cos(th) * rr, cv + Math.sin(th) * rr);
      drops.push({ x: p.x, y: p.y, z: p.z, r: H * (0.012 + q() * 0.01) });
    }
    if (!o.drop) return;
    // the dew drop under the curl, a thin thread to it, a seedling inside
    const th = -Math.PI / 2, rr = R0 * Math.exp(-k * (Math.PI - th));
    const hang = P(cu + Math.cos(th) * rr, cv + Math.sin(th) * rr - Rs * 0.5);
    const dr = R0 * 0.62;
    const cDrop = hang.clone().addScaledVector(UP, -(dr + H * 0.04));
    const thread = tube([hang, cDrop.clone().addScaledVector(UP, dr * 0.92)], () => Rs * 0.28, 3, 5);
    b.add(thread, at(0, 0, 0), '#9cc84a', 0.4, 0, 0.15);
    thread.dispose();
    drops.push({ x: cDrop.x, y: cDrop.y, z: cDrop.z, r: dr });
    const foot = cDrop.clone().addScaledVector(UP, -dr * 0.62);
    const stem = tube([foot, foot.clone().addScaledVector(UP, dr * 0.55)], (t) => dr * 0.05 * (1 - t * 0.4), 3, 5);
    b.add(stem, at(0, 0, 0), '#7cc040', 0.4, 0.25, 0.15);
    stem.dispose();
    const top = foot.clone().addScaledVector(UP, dr * 0.5);
    for (const sg of [-1, 1]) {
      const dir = new V3().copy(d).multiplyScalar(sg).applyAxisAngle(UP, 0.6).addScaledVector(UP, 0.45);
      b.add(BLADE_S, place(top, dir, UP, dr * 0.5, dr * 0.5, dr * 0.32), (q2) => mixCol('#6cbc38', '#c8ee70', q2.x), 0.45, 0.3, 0.15);
    }
    glow(cDrop.x, cDrop.y, cDrop.z, dr * 2.4, '#bff6ec', dr * 2.2);
  }

  // ---------------------------------------------------------------- mossy stones
  const stoneTone = (p: THREE.Vector3, n: THREE.Vector3) => {
    const lich = noise3(p.x * 6.5 + 3, p.y * 6.5, p.z * 6.5);
    const base = mixCol('#454656', '#8b8d9e', n.y * 0.45 + 0.42 + p.y * 0.12 + (noise3(p.x * 3, p.y * 3, p.z * 3) - 0.5) * 0.5);
    return lich > 0.72 ? tmp.copy(base).lerp(col('#9aa46c'), 0.55) : base;
  };
  const mossTone = (p: THREE.Vector3, k: number) => mixCol('#355e1c', '#98c240', k + (noise3(p.x * 14, p.y * 14, p.z * 14) - 0.5) * 0.45);
  /** a grey stone; `moss` 0–1 how much moss grows on it, `cushions` thick moss pillows on top */
  function mossStone(x: number, z: number, sc: number, moss: number, cushions: number, q: () => number = r, fine = false) {
    const b = into(x, z), y = groundHeight(x, z);
    const g = (fine ? stones : stonesLo)[Math.floor(q() * stones.length)];
    const pillow = fine ? ball(14, 9) : ball(10, 7);
    const sy = 0.72 + q() * 0.25, sz = 0.8 + q() * 0.25, turn = q() * TAU;
    b.add(g, at(x, y + sc * 0.2, z, (q() - 0.5) * 0.3, turn, (q() - 0.5) * 0.3, sc, sc * sy, sc * sz), (p, n) => {
      const m = n.y * 0.95 + p.y * 0.4 + (noise3(p.x * 2.6 + 9, p.y * 2.6, p.z * 2.6) - 0.5) * 0.9;
      return m > 1.32 - moss * 0.55 ? mossTone(p, 0.3 + (m - 0.8) * 0.6) : stoneTone(p, n);
    }, 0.18);
    const topY = y + sc * 0.2 + sc * sy * 0.62;
    for (let i = 0; i < cushions; i++) {
      const a = turn + (i / Math.max(1, cushions)) * TAU + q() * 0.8, dd = sc * (i === 0 ? 0.05 : 0.22 + q() * 0.16);
      const cr = sc * (i === 0 ? 0.46 : 0.24 + q() * 0.14);
      const cx = x + Math.cos(a) * dd, cz = z + Math.sin(a) * dd * sz;
      b.add(pillow, at(cx, topY - (i === 0 ? 0 : sc * 0.08), cz, 0, q() * TAU, 0, cr, cr * (0.34 + q() * 0.12), cr * 0.9),
        (p) => mossTone(p, 0.12 + p.y * 0.5), 0.12, 0, 0.02);
    }
  }
  function pebble(x: number, z: number, sc: number) {
    const b = into(x, z), y = groundHeight(x, z);
    b.add(pebbleG, at(x, y + sc * 0.2, z, 0, r() * TAU, 0, sc, sc * between(0.5, 0.75), sc * between(0.8, 1.05)), stoneTone, 0.15);
  }

  // ---------------------------------------------------------------- small greens
  /** a crowd of clover: three hearts on a short stem each */
  function clover(x: number, z: number, sc: number, q: () => number = r) {
    const b = into(x, z), n = 2 + Math.floor(q() * 3);
    for (let i = 0; i < n; i++) {
      const px = x + (q() - 0.5) * 0.5 * sc, pz = z + (q() - 0.5) * 0.5 * sc, py = groundHeight(px, pz);
      const h = sc * (0.1 + q() * 0.12), lr = sc * (0.08 + q() * 0.04), turn = q() * TAU;
      const st = tube([v(px, py - 0.02, pz), v(px, py + h, pz)], () => sc * 0.012, 2, 4);
      b.add(st, at(0, 0, 0), '#5c8f2c', 0.2, 0, 0.3);
      st.dispose();
      for (let k = 0; k < 3; k++) {
        const a = turn + (k / 3) * TAU, o = v(Math.cos(a), 0, Math.sin(a));
        b.add(HEART, place(v(px, py + h, pz).addScaledVector(o, lr * 0.82), o.clone().addScaledVector(UP, 0.0), UP.clone().addScaledVector(o, -0.35), lr, lr, lr),
          (p) => { const rr = Math.hypot(p.x, p.z); return mixCol('#3f7a26', '#8cc650', 0.25 + (1 - rr) * 0.5 + (rr > 0.35 && rr < 0.5 ? 0.25 : 0)); }, 0.35, 0, 0.35);
      }
      if (q() < 0.18) drops.push({ x: px, y: py + h + lr * 0.25, z: pz, r: lr * 0.32 });
    }
  }
  /** umbrella leaves on stems, a dew drop in the bowl of the biggest */
  function umbrella(x: number, z: number, sc: number, q: () => number = r) {
    const b = into(x, z), n = 2 + Math.floor(q() * 2);
    for (let i = 0; i < n; i++) {
      const px = x + (q() - 0.5) * 0.5 * sc, pz = z + (q() - 0.5) * 0.5 * sc, py = groundHeight(px, pz);
      const h = sc * (0.3 + q() * 0.4) * (i === 0 ? 1.25 : 1), lr = sc * (0.2 + q() * 0.1) * (i === 0 ? 1.2 : 1);
      const lean = v((q() - 0.5) * 0.25, 1, (q() - 0.5) * 0.25);
      const top = v(px + lean.x * h, py + h, pz + lean.z * h);
      const st = tube([v(px, py - 0.02, pz), v(px + lean.x * h * 0.3, py + h * 0.55, pz + lean.z * h * 0.3), top], (t) => sc * (0.022 - t * 0.008), 6, 5);
      b.add(st, at(0, 0, 0), (p) => mixCol('#4c7d26', '#9ccc4c', (p.y - py) / h), 0.25, 0, (p) => Math.max(0, p.y - py) / h * 0.45);
      st.dispose();
      const tilt = q() * TAU;
      b.add(BOWL, place(top, v(Math.cos(tilt), 0.12, Math.sin(tilt)), v(lean.x * 0.4, 1, lean.z * 0.4), lr, lr, lr), (p) => {
        const rr = Math.hypot(p.x, p.z), a = Math.atan2(p.z, p.x);
        const vein = Math.abs(Math.sin(a * 4.5)) < 0.12 && rr > 0.15 ? 0.22 : 0;
        return mixCol('#4f8a2a', '#bfe070', 0.75 - rr * 0.55 + vein);
      }, 0.45, 0, 0.45);
      if (i === 0) drops.push({ x: top.x, y: top.y - lr * 0.05 + lr * 0.12, z: top.z, r: lr * 0.24 });
    }
  }
  /** pale mushrooms with orange stems; `glowing`: a soft warm light over them */
  function mushrooms(x: number, z: number, sc: number, q: () => number = r) {
    const b = into(x, z), n = 3 + Math.floor(q() * 4);
    let hx = x, hy = 0, hz = z;
    for (let i = 0; i < n; i++) {
      const px = x + (q() - 0.5) * 0.55 * sc, pz = z + (q() - 0.5) * 0.45 * sc, py = groundHeight(px, pz);
      const h = sc * (0.28 + q() * 0.42), bx = (q() - 0.5) * 0.18 * sc, bz = (q() - 0.5) * 0.18 * sc;
      const top = v(px + bx, py + h, pz + bz);
      const st = tube([v(px, py - 0.02, pz), v(px + bx * 0.3, py + h * 0.6, pz + bz * 0.3), top], (t) => sc * (0.034 - t * 0.01), 6, 5);
      b.add(st, at(0, 0, 0), (p) => mixCol('#c9561f', '#f2a85c', (p.y - py) / h), 0.35, 0.1, (p) => Math.max(0, p.y - py) / h * 0.25);
      st.dispose();
      const cr = sc * (0.08 + q() * 0.07);
      b.add(CAP, at(top.x, top.y - cr * 0.2, top.z, (q() - 0.5) * 0.3, 0, (q() - 0.5) * 0.3, cr, cr * 0.78, cr),
        (p) => mixCol('#d9a86a', '#fbf1da', p.y * 1.1 + 0.1), 0.5, (p) => 0.08 + Math.max(0, p.y) * 0.16, 0.25);
      if (h > hy) { hx = top.x; hy = top.y; hz = top.z; }
    }
    if (q() < 0.5) glow(hx, hy, hz, sc * 0.32, '#ffd690', sc * 0.5);
  }
  /** a little hummock of moss */
  function tuft(x: number, z: number, sc: number) {
    const b = into(x, z), n = 3 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const px = x + between(-0.22, 0.22) * sc, pz = z + between(-0.22, 0.22) * sc, rr = sc * between(0.12, 0.26);
      b.add(ball(10, 7), at(px, groundHeight(px, pz) + rr * 0.1, pz, 0, r() * TAU, 0, rr, rr * between(0.45, 0.65), rr), (p) => mossTone(p, 0.3 + p.y * 0.55), 0.1);
    }
  }

  /** a smooth round stone of the pond's wreath, a little moss on top */
  function roundStone(x: number, z: number, sc: number) {
    const b = into(x, z), y = groundHeight(x, z);
    b.add(ball(14, 10), at(x, y + sc * 0.2, z, 0, r() * TAU, 0, sc, sc * between(0.55, 0.7), sc * between(0.8, 1.0)), (p, n) => {
      const m = n.y + (noise3(p.x * 2.2 + 5, p.y * 2.2, p.z * 2.2) - 0.5) * 0.9;
      return m > 0.95 ? mossTone(p, 0.35 + p.y * 0.3) : mixCol('#5e5c6e', '#a4a1b4', 0.35 + n.y * 0.4 + (noise3(p.x * 4, p.y * 4, p.z * 4) - 0.5) * 0.35);
    }, 0.3);
  }
  /** a little yellow flower: five round petals round an orange heart, two leaves */
  function flower(x: number, z: number, sc: number) {
    const b = into(x, z), y = groundHeight(x, z), h = sc * 0.09, turn = r() * TAU;
    for (let k = 0; k < 2; k++) {
      const a = turn + k * 2.6;
      b.add(BLADE_S, place(v(x, y + 0.02, z), v(Math.cos(a), 0.25, Math.sin(a)), UP, sc * 0.26, sc * 0.2, sc * 0.12), (q) => mixCol('#3f7a26', '#8cc650', q.x), 0.3, 0, 0.3);
    }
    for (let k = 0; k < 5; k++) {
      const a = turn + (k / 5) * TAU;
      b.add(ball(8, 6), at(x + Math.cos(a) * sc * 0.075, y + h, z + Math.sin(a) * sc * 0.075, 0, -a, 0, sc * 0.075, sc * 0.03, sc * 0.06),
        (p) => mixCol('#f4c21e', '#fff3a0', p.x * 0.5 + 0.5), 0.5, 0.15, 0.3);
    }
    b.add(ball(8, 6), at(x, y + h + sc * 0.015, z, 0, 0, 0, sc * 0.04, sc * 0.03, sc * 0.04), '#f08a22', 0.5, 0.25, 0.3);
  }

  // ---------------------------------------------------------------- gnarled roots
  /** a root snaking from a to b over the ground, arching up and diving in; moss sits on its back */
  function root(ax: number, az: number, bx: number, bz: number, thick: number, arch: number, q: () => number = r) {
    const pts: THREE.Vector3[] = [];
    const n = 7, dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1, sx = -dz / len, sz = dx / len;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), wig = Math.sin(t * 7 + q() * 2) * 0.25 * thick * 4;
      const x = ax + dx * t + sx * wig, z = az + dz * t + sz * wig;
      pts.push(v(x, groundHeight(x, z) - thick * 0.6 + Math.sin(t * Math.PI) * arch + thick * 0.5, z));
    }
    const b = into((ax + bx) / 2, (az + bz) / 2);
    const g = tube(pts, (t) => thick * (1.15 - t * 0.6) * (1 + 0.14 * Math.sin(t * 29)), 26, 7);
    const uv = g.getAttribute('uv');
    let c = 0;
    b.add(g, at(0, 0, 0), (p, nn) => {
      const t = uv.getX(Math.min(c++, uv.count - 1));
      const bark = mixCol('#4a2e1c', '#9a6a40', 0.35 + nn.y * 0.3 + Math.sin(t * 70 + p.x * 3) * 0.12 + (noise3(p.x * 5, p.y * 5, p.z * 5) - 0.5) * 0.4);
      const m = nn.y + (noise3(p.x * 3 + 4, p.y * 3, p.z * 3) - 0.5) * 0.9;
      return m > 0.72 ? mossTone(p, 0.3 + (m - 0.7)) : bark;
    }, 0.2);
    g.dispose();
    // a rootlet or two
    for (let k = 0; k < 2; k++) {
      const t = 0.25 + q() * 0.5, i = Math.min(n - 2, Math.floor(t * (n - 1))), p0 = pts[i];
      const side = q() < 0.5 ? -1 : 1, l = thick * (3 + q() * 4);
      const e = v(p0.x + sx * side * l + dx / len * l * 0.4, 0, p0.z + sz * side * l + dz / len * l * 0.4);
      e.y = groundHeight(e.x, e.z) - thick * 0.3;
      const mid = p0.clone().lerp(e, 0.5).setY(Math.max(p0.y, e.y) + thick * 0.4);
      const rg = tube([p0, mid, e], (tt) => thick * 0.45 * (1 - tt * 0.7), 8, 5);
      b.add(rg, at(0, 0, 0), (p, nn) => mixCol('#4a2e1c', '#8d5f3a', 0.4 + nn.y * 0.3 + (noise3(p.x * 6, p.y * 6, p.z * 6) - 0.5) * 0.3), 0.2);
      rg.dispose();
    }
  }

  // ================================================================ the level's own places
  SPORE_PLANTS.forEach((p) => {
    // a group of tall fiddleheads among ferns: the tallest holds the drop
    const q = rng(p.seed * 13 + 7), y = groundHeight(p.x, p.z);
    const b = into(p.x, p.z);
    const n = 2 + Math.floor(q() * 2), face = Math.atan2(LANDING.z - p.z, LANDING.x - p.x) + (q() - 0.5) * 0.8;
    for (let i = 0; i < n; i++) {
      const a = face + Math.PI + (i - (n - 1) / 2) * 0.9, dd = i === 0 ? 0 : p.s * 0.35;
      fiddle(b, p.x + Math.cos(a) * dd, p.z + Math.sin(a) * dd, p.s * (i === 0 ? 1.85 : 0.9 + q() * 0.5), face + (q() - 0.5) * 0.6, q, { drop: i === 0, beads: i === 0 ? 7 : 3 });
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + q() * 0.5;
      frond(b, v(p.x + Math.cos(a) * 0.12, y + 0.02, p.z + Math.sin(a) * 0.12), a, p.s * (0.9 + q() * 0.4), 0.45 + q() * 0.25, 0.4);
    }
    clover(p.x + Math.cos(face) * p.s * 0.9, p.z + Math.sin(face) * p.s * 0.9, 1, q);
  });
  STALKS.forEach(([x, z, sc]) => {
    const q = rng(Math.round(x * 31 + z * 17) + 101), b = into(x, z), y = groundHeight(x, z);
    const ang = q() * TAU;
    fiddle(b, x, z, sc * (1.0 + q() * 0.3), ang, q, { drop: q() < 0.45, beads: 3 });
    fiddle(b, x + Math.cos(ang + 2) * 0.16 * sc, z + Math.sin(ang + 2) * 0.16 * sc, sc * 0.6, ang + 2.4, q, { drop: false, beads: 1 });
    for (let i = 0; i < 3; i++) frond(b, v(x, y + 0.02, z), ang + 1 + i * 2.1, sc * 0.55, 0.5, 0.6);
  });
  BOULDERS.forEach(([x, z, sc]) => {
    mossStone(x, z, sc, 1, 3 + Math.floor(r() * 2), r, true);
    const a = r() * TAU;
    clover(x + Math.cos(a) * sc * 1.0, z + Math.sin(a) * sc * 1.0, 0.9);
  });
  DEKO.forEach((d) => {
    const q = rng(d.seed * 7 + 5);
    if (d.art === 'blume') { umbrella(d.x, d.z, 1.1, q); mushrooms(d.x + 0.35, d.z + 0.25, 0.8, q); }
    else fern(d.x, d.z, 1.05, q, 0.6);
  });

  // ================================================================ strewn in the field
  s.scatter(40, 0.3, (x, z) => clover(x, z, between(0.8, 1.2)));
  s.scatter(14, 0.5, (x, z) => fern(x, z, between(0.6, 0.95), r, r()));
  s.scatter(12, 0.4, (x, z) => mushrooms(x, z, between(0.75, 1.1)));
  s.scatter(8, 0.5, (x, z) => umbrella(x, z, between(0.8, 1.15)));
  s.scatter(18, 0.3, (x, z) => tuft(x, z, between(0.8, 1.3)), false);
  s.scatter(14, 0.5, (x, z) => mossStone(x, z, between(0.22, 0.42), 0.8, r() < 0.6 ? 1 : 0), false);
  s.scatter(80, 0, (x, z) => pebble(x, z, between(0.05, 0.12)), false);
  s.scatter(12, 0.3, (x, z) => flower(x, z, between(0.9, 1.3)));

  // ================================================================ the pond: mossy shore, lily pads, the waterfall
  // a wreath of round stones round the pond, moss between them, yellow flowers and clover just outside (the overall look, gesamtlook-figuren.jpg)
  s.pondRing(46, (x, z, a, i) => {
    roundStone(x, z, between(0.2, 0.34));
    const ox = Math.cos(a), oz = Math.sin(a);
    if (i % 2 === 0) tuft(x + ox * 0.32, z + oz * 0.32, between(0.5, 0.8));
    if (i % 4 === 1) flower(x + ox * 0.55, z + oz * 0.55, between(0.8, 1.1));
    else if (i % 7 === 3) clover(x + ox * 0.5, z + oz * 0.5, 0.9);
  });
  const extra: THREE.Object3D[] = [];
  if (HAS_POND) {
    const wf = cascade();
    // lily pads, away from where the water falls in
    for (let i = 0, tries = 0; i < 9 && tries < 60; tries++) {
      const a = r() * TAU, k = between(0.25, 0.8), rr = pondRadius(a) * k;
      const x = POND.x + Math.cos(a) * rr, z = POND.z + Math.sin(a) * rr;
      if (Math.hypot(x - wf.x, z - wf.z) < 1.6) continue;
      const pr = between(0.28, 0.48), turn = r() * TAU;
      into(x, z).add(PAD, at(x, -0.145, z, 0, turn, 0, pr, pr, pr), (p) => {
        const d = Math.hypot(p.x, p.z), a2 = Math.atan2(p.z, p.x);
        return mixCol('#3f7a2c', '#a4d060', 0.7 - d * 0.45 + (Math.abs(Math.sin(a2 * 5)) < 0.1 && d > 0.2 ? 0.15 : 0) - (d > 0.9 ? 0.2 : 0));
      }, 0.55, 0, 0.12);
      if (i % 3 === 0) drops.push({ x: x + Math.cos(turn) * pr * 0.3, y: -0.11, z: z - Math.sin(turn) * pr * 0.3, r: pr * 0.16 });
      i++;
    }
    extra.push(wf.mesh);
  }

  /** a little waterfall out of a root cave at the pond's far shore, where nothing of the level stands */
  function cascade() {
    const centre = v(POND.x, 0, POND.z);
    const avoid: { x: number; z: number; r: number }[] = [
      ...SPORE_PLANTS.map((p) => ({ x: p.x, z: p.z, r: p.r + 0.6 })), ...STALKS.map(([x, z, sc]) => ({ x, z, r: sc * 0.4 + 0.6 })),
      ...BOULDERS.map(([x, z, sc]) => ({ x, z, r: sc + 0.5 })), ...METEORS.map((m) => ({ x: m.x, z: m.z, r: 1.8 })),
      { x: LANDING.x, z: LANDING.z, r: 2.5 }, ...GROUPS.map((g) => ({ x: g.x, z: g.z, r: 1.5 })),
      ...(HAS_CATERPILLAR ? [{ x: CATERPILLAR.x, z: CATERPILLAR.z, r: 4 }] : []),
    ];
    // the far side (away from the eye), turned a little toward the nearer side of the field
    let best = -Math.PI / 2, score = -Infinity;
    for (let a = -Math.PI + 0.3; a <= -0.3; a += 0.05) {
      const rr = pondRadius(a) + 1.0, x = POND.x + Math.cos(a) * rr, z = POND.z + Math.sin(a) * rr;
      const room = Math.min(...avoid.map((o) => Math.hypot(x - o.x, z - o.z) - o.r), HALF_X - Math.abs(x), HALF_Z - Math.abs(z));
      const sc = Math.min(room, 1.4) - Math.sin(a) * 2;
      if (sc > score) { score = sc; best = a; }
    }
    const d = v(Math.cos(best), 0, Math.sin(best)), t = v(-d.z, 0, d.x), rim = pondRadius(best);
    const M = centre.clone().addScaledVector(d, rim * 0.86);
    const gy = (p: THREE.Vector3) => groundHeight(p.x, p.z);
    const q = rng(4242);
    const at2 = (k: number, side: number) => M.clone().addScaledVector(d, k).addScaledVector(t, side);
    // the rocks: a big one behind (the cave's roof), two flanking the stream, a step in front
    // [outward k, sideways, size, height, moss]: the roof rock's front face stands just behind the cave mouth, the steps beside the stream
    const rocks: [number, number, number, number, number][] = [[1.35, 0, 1.2, 1.25, 1], [0.45, 1.0, 0.6, 0.8, 0.7], [0.4, -1.02, 0.64, 0.75, 0.7], [-0.22, 0.75, 0.38, 0.5, 0.6], [-0.3, -0.78, 0.36, 0.45, 0.6]];
    for (const [k, side, sc, tall, moss] of rocks) {
      const p = at2(k, side), b = into(p.x, p.z);
      const g = stones[Math.floor(q() * stones.length)];
      b.add(g, at(p.x, Math.max(gy(p), -0.3) + sc * 0.25 * tall, p.z, 0, q() * TAU, 0, sc, sc * tall, sc), (pp, n) => {
        const m = n.y * 0.95 + pp.y * 0.4 + (noise3(pp.x * 2.6, pp.y * 2.6, pp.z * 2.6) - 0.5) * 0.8;
        return m > 1.32 - moss * 0.55 ? mossTone(pp, 0.3 + (m - 0.8) * 0.6) : stoneTone(pp, n);
      }, 0.2);
      if (k > 1) b.add(ball(14, 9), at(p.x, Math.max(gy(p), -0.3) + sc * 0.25 * tall + sc * tall * 0.86, p.z, 0, q() * TAU, 0, sc * 0.7, sc * 0.28, sc * 0.66), (pp) => mossTone(pp, 0.15 + pp.y * 0.5), 0.12);
    }
    // the cave: a dark hollow under the roof rock, roots arching over its mouth
    const mouth = at2(0.4, 0).setY(0.92);
    into(mouth.x, mouth.z).add(ball(14, 10), at(mouth.x, mouth.y, mouth.z, 0, Math.atan2(-d.z, d.x), 0, 0.5, 0.48, 0.4), (p) => mixCol('#120f12', '#2c2620', p.y * 0.5 + 0.3), 0.05);
    // two roots: one arching over the cave mouth from side to side, one coming over the roof and diving in beside the stream
    const barkMoss = (p: THREE.Vector3, nn: THREE.Vector3) => (nn.y + (noise3(p.x * 3, p.y * 3, p.z * 3) - 0.5) * 0.8 > 0.75 ? mossTone(p, 0.5) : mixCol('#4a2e1c', '#9a6a40', 0.35 + nn.y * 0.3 + (noise3(p.x * 6, p.y * 6, p.z * 6) - 0.5) * 0.4));
    const arches = [
      [at2(0.62, -1.3).setY(-0.05), at2(0.45, -0.8).setY(1.25), at2(0.36, 0).setY(1.68), at2(0.45, 0.8).setY(1.25), at2(0.62, 1.3).setY(-0.05)],
      [at2(2.3, 0.6).setY(gy(at2(2.3, 0.6)) - 0.1), at2(1.5, 0.4).setY(1.95), at2(0.7, 0.55).setY(1.5), at2(0.1, 0.62).setY(0.45), at2(-0.15, 0.66).setY(-0.25)],
    ];
    for (const pts of arches) {
      const g = tube(pts, (tt) => 0.13 * (1.15 - Math.abs(tt - 0.5) * 0.6) * (1 + 0.15 * Math.sin(tt * 23)), 20, 7);
      into(M.x, M.z).add(g, at(0, 0, 0), barkMoss, 0.2);
      g.dispose();
    }
    root(at2(2.4, 1.6).x, at2(2.4, 1.6).z, at2(0.9, 0.5).x, at2(0.9, 0.5).z, 0.11, 0.5, q);
    root(at2(2.2, -1.9).x, at2(2.2, -1.9).z, at2(0.8, -0.6).x, at2(0.8, -0.6).z, 0.1, 0.45, q);
    // ferns and mushrooms on the cave
    frond(into(M.x, M.z), at2(0.9, 0.7).setY(1.45), best + 2.2, 0.9, 0.45, 0.7);
    frond(into(M.x, M.z), at2(0.9, -0.7).setY(1.45), best - 2.2, 0.85, 0.45, 0.7);
    mushrooms(at2(0.95, -0.9).x, at2(0.95, -0.9).z, 0.7, q);
    // the water: out of the cave, over the lip, onto the step, into the pond
    const W = (k: number, h: number) => at2(k, 0).setY(h);
    const band = { punkte: [W(0.42, 0.98), W(0.18, 0.96), W(0.0, 0.84), W(-0.08, 0.5), W(-0.16, 0.33), W(-0.36, 0.31), W(-0.52, 0.1), W(-0.64, -0.17)], breite: (k: number) => 0.62 + k * 0.36 };
    const foam = [{ x: W(-0.74, 0).x, y: -0.15, z: W(-0.74, 0).z, r: 0.75 }, { x: W(-0.14, 0).x, y: 0.33, z: W(-0.14, 0).z, r: 0.3 }];
    const mesh = fall([band], foam, { hell: '#bff4ec', dunkel: '#3aa6a4', schaum: '#f6fffb', tempo: 1.7 });
    glow(W(-0.62, 0).x, 0.05, W(-0.62, 0).z, 0.6, '#a8f0e4', 0.9);
    return { mesh, x: W(-0.6, 0).x, z: W(-0.6, 0).z };
  }

  // ================================================================ the frame beyond the edge
  s.frame((x, z, near, pick) => {
    if (near) {
      if (pick < 0.45) mossStone(x, z, between(0.3, 0.7), 0.9, 1);
      else if (pick < 0.75) clover(x, z, between(0.9, 1.3));
      else fern(x, z, between(0.6, 0.9), r, 0.7);
      return;
    }
    if (pick < 0.42) mossStone(x, z, between(0.5, 1.6), 1, 2 + Math.floor(r() * 2));
    else if (pick < 0.6) fern(x, z, between(1.0, 1.7), r, r(), true);
    else if (pick < 0.72) {
      // a root reaching in toward the field
      const ix = Math.max(-HALF_X + 0.2, Math.min(HALF_X - 0.2, x * 0.86)), iz = Math.max(-HALF_Z + 0.2, Math.min(HALF_Z - 0.2, z * 0.9));
      const tx = Math.abs(x) > HALF_X ? Math.sign(x) * (HALF_X - 0.3) : ix, tz = Math.abs(z) > HALF_Z ? Math.sign(z) * (HALF_Z - 0.3) : iz;
      root(x, z, tx + between(-1.5, 1.5) * (Math.abs(x) > HALF_X ? 0 : 1), tz + between(-1.5, 1.5) * (Math.abs(z) > HALF_Z ? 0 : 1), between(0.1, 0.2), between(0.2, 0.55));
    } else if (pick < 0.82) fiddle(into(x, z), x, z, between(1.4, 2.6), r() * TAU, r, { drop: r() < 0.3, beads: 2 });
    else if (pick < 0.91) mushrooms(x, z, between(1.1, 1.7));
    else umbrella(x, z, between(1.2, 1.8));
  });
  // giant fiddleheads beyond the edge, each with its drop, ferns at their feet
  s.giants((x, z, sc, seed) => {
    const q = rng(seed + 900), b = into(x, z), face = Math.atan2(-z, -x);
    fiddle(b, x, z, sc * 2.1, face + (q() - 0.5) * 0.5, q, { drop: true, beads: 8 });
    fiddle(b, x + Math.cos(face + 1.4) * 0.6, z + Math.sin(face + 1.4) * 0.6, sc * 1.2, face + 0.8, q, { drop: q() < 0.5, beads: 3 });
    fern(x + Math.cos(face) * 0.6, z + Math.sin(face) * 0.6, sc * 0.9, q, 0.6);
  });

  // ================================================================ light: drops, motes, shafts
  extra.push(tropfen(drops, '#d4f2ea'));
  extra.push(schwebeLichter(70, { x0: -HALF_X - 2, x1: HALF_X + 2, z0: -HALF_Z - 2, z1: HALF_Z + 2, y0: 0.35, y1: 2.6 }, '#fff0b4', 0.085, 0.85, 11));
  extra.push(lichtStrahlen([
    { x: HALF_X - 3, y: 0, z: -HALF_Z + 5, w: 1.2, len: 11 }, { x: -HALF_X + 4, y: 0, z: -HALF_Z + 9, w: 0.9, len: 10 },
    { x: HALF_X + 1.5, y: 0, z: 1.5, w: 1.4, len: 12 }, { x: -HALF_X - 1, y: 0, z: 9, w: 1.0, len: 10 }, { x: 3, y: 0, z: -HALF_Z - 1.5, w: 1.3, len: 12 },
  ], '#fff1c8', 0.06));
  const out = s.done(extra, litMaterial({ double: true }));
  for (const g of templates) g.dispose();
  return out;
}

export const MOOSMOND: Thema = {
  id: 'moosmond',
  name: 'Moosmond',
  boden: {
    malen: MALEN,
    leben: LEBEN,
    lichtflecken: { farbe: '#ffdca0', staerke: 0.5, groesse: 1.15, tempo: 0.03, wind: 1 },
    farben: {
      grund: '#56803a',
      himmel: '#848c70', erde: '#6b5c45', sonne: '#fff0c8',
      schatten: '#2e3f1c',
      nass: '#7f9a8c',
      algen: ['#5e8a2a', '#a8c848'],
      bett: ['#3fb8a8', '#0e5a68'],
      krater: '#3a2814', kraterStaub: '#a7864e',
      nacht: '#5c6a54',
    },
  },
  wasser: { flach: '#47d6c4', tief: '#0f6f80', himmel: ['#8fd0c0', '#fff6dc'], licht: '#d8fff0', schaum: '#f4fffa', klar: 0.75 },
  gegenstaende,
};
