/** Planet-Thema Zuckerfrost (Gespräch 11, Leitbild docs/entwuerfe/planet-2-zuckerfrost.jpg): a painted picture-book land of ice and sugar.
 *
 * - Ground: pale-blue ice laid on in soft washes and brush strokes, big plates with thin white cracks and finer cracks inside, painted
 *   snowflakes and little air bubbles under the surface; soft lilac-white snow banks along the field's edge, round the pond and in drifts, with
 *   sugar grains and a warm pink blush. At run time a slow sheen glides over the ice and glitter twinkles on ice and snow.
 * - Things (on the level's own places, src/game/layout.ts): SPORE_PLANTS → cotton-candy flowers (pink fluffy heads on mint-and-cream striped
 *   stems, snowflake crystals on the heads, a candy-floss wisp, big snow-dusted mint leaves); STALKS → a pair of small cotton-candy flowers;
 *   BOULDERS → sugar cubes with a snow cap and icicles, every third a layered sugar slab (snow, pink, cream, pink, ice, dripping);
 *   a map's flowers → pink shell flowers, its bushes → mint leaf rosettes with a candy bud. Strewn: shell flowers, small cotton buds, sugar
 *   cubes and crumbs, snow mounds, ice shards, leaf rosettes. Beyond the edge: snow banks, layered sugar terraces, ice blocks, tall cotton candy.
 * - Pond: pink syrup (thick, slow), sugar cubes floating in it, a snowy sugar shore; at the far shore an ice cave with icicles, out of which the
 *   syrup pours and drips (inside the pond's own obstacle – the field stays).
 * - Motion: cotton heads, wisps, leaves and shell flowers sway, syrup flows and churns, drips hang, glitter twinkles, snow motes drift.
 * No sunflecks (no canopy above). The level (places, lanes, collisions, seeds) is untouched; only `s.r` / `s.between` / `rng(seed)`. */
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { noise3, rng, TAU } from '../../core/math.ts';
import { at, Builder, col, mixCol, rockGeo, tube } from '../../gfx/builder.ts';
import { litMaterial } from '../../gfx/materials.ts';
import { GROUPS } from '../../game/data.ts';
import {
  BOULDERS, CATERPILLAR, DEKO, groundHeight, HALF_X, HALF_Z, HAS_CATERPILLAR, HAS_POND, LANDING, METEORS, POND, pondRadius, SPORE_PLANTS, STALKS,
} from '../../game/layout.ts';
import { streuen, type Glow } from '../props.ts';
import type { Thema } from './index.ts';
import { fall, schwebeLichter, tropfen } from './stoffe.ts';

const V3 = THREE.Vector3;
const v = (x: number, y: number, z: number) => new V3(x, y, z);
const UP = new V3(0, 1, 0);
/** the game's eye looks from +z, from above: flat crystals turn their face toward it */
const TO_EYE = new V3(0, 0.75, 0.66).normalize();
/** the second axis in the plane facing the eye */
const EYE_UP = new V3().crossVectors(TO_EYE, new V3(1, 0, 0)).normalize();

// ================================================================ the ground
const MALEN = /* glsl */ `
// ice from deep (0) to pale (1)
vec3 zf_eis(float k) {
  vec3 a = vec3(0.15, 0.31, 0.55), b = vec3(0.23, 0.45, 0.68), c = vec3(0.37, 0.6, 0.8), d = vec3(0.56, 0.76, 0.9);
  k = clamp(k, 0.0, 1.0);
  return k < 0.34 ? mix(a, b, k / 0.34) : k < 0.68 ? mix(b, c, (k - 0.34) / 0.34) : mix(c, d, (k - 0.68) / 0.32);
}
// a six-armed snowflake, p in units of its radius: 0 (none) … 1 (on a line)
float zf_flocke(vec2 p) {
  float r = length(p);
  if (r > 1.05) return 0.0;
  float a = mod(atan(p.y, p.x) + 0.5236, 1.0472) - 0.5236;
  vec2 q = vec2(cos(a), abs(sin(a))) * r;
  float arm = (1.0 - smoothstep(0.035, 0.07, q.y)) * (1.0 - smoothstep(0.86, 0.96, q.x));
  vec2 dd = vec2(0.5, 0.866);
  vec2 b1 = q - vec2(0.42, 0.0);
  float br1 = 1.0 - smoothstep(0.03, 0.06, length(b1 - dd * clamp(dot(b1, dd), 0.0, 0.3)));
  vec2 b2 = q - vec2(0.66, 0.0);
  float br2 = 1.0 - smoothstep(0.03, 0.06, length(b2 - dd * clamp(dot(b2, dd), 0.0, 0.19)));
  float hub = 1.0 - smoothstep(0.08, 0.12, abs(r - 0.16));
  return max(max(arm, hub), max(br1, br2));
}
void themaBoden(vec2 w, vec2 warp, float big, float mid, float grit, inout vec3 col, inout float h) {
  // the relief is only the small things (broad slopes in 8 bits would show contour rings)
  h = 0.5 + (mid - 0.5) * 0.04;
  // the ice: broad washes of blue laid on in soft dabs, brush strokes along a slowly turning direction
  float tone = fbm(w * 0.16 + warp * 1.2);
  float dab = fbm(w * 0.8 + warp * 2.0 + 5.0);
  float ang = fbm(w * 0.05 + 17.0) * 6.2832;
  vec2 dir = vec2(cos(ang), sin(ang));
  float stroke = vnoise(vec2(dot(w, dir), dot(w, vec2(-dir.y, dir.x))) * vec2(0.9, 5.0));
  float k = tone * 0.85 + dab * 0.3 + (stroke - 0.5) * 0.14 - 0.1;
  float st = k * 5.0;
  k = (floor(st) + smoothstep(0.25, 0.75, fract(st))) / 5.0;
  col = zf_eis(k);
  // pale streaks of reflected sky under the surface
  col += vec3(0.08, 0.1, 0.1) * smoothstep(0.7, 0.86, stroke) * (0.3 + dab);
  // big plates: each a touch its own tone, thin white cracks, a blue shade beside them, finer cracks here and there
  vec3 pl = cells(w * 0.3 + warp * 0.35);
  float crack = 1.0 - smoothstep(0.006, 0.026, pl.y);
  float side = (1.0 - smoothstep(0.026, 0.11, pl.y)) * (1.0 - crack);
  col *= 1.0 - (pl.z - 0.5) * 0.09;
  col = mix(col, col * vec3(0.84, 0.9, 0.97), side * 0.5);
  vec3 fc = cells(w * 0.95 + warp * 0.6 + 3.0);
  float fine = (1.0 - smoothstep(0.004, 0.02, fc.y)) * smoothstep(0.45, 0.62, vnoise(w * 0.7 + 9.0));
  col = mix(col, vec3(0.74, 0.88, 1.0), max(crack * 0.8, fine * 0.4));
  h += crack * 0.04 - side * 0.03;
  // little air bubbles caught in the ice: flat ovals of light
  vec2 bg = w * 0.9;
  vec2 bi = floor(bg);
  if (hash21(bi + 3.3) > 0.88) {
    vec2 bc = bi + 0.25 + hash22(bi + 1.1) * 0.5;
    vec2 e = (bg - bc) * vec2(1.0, 2.1);
    float rr = 0.1 + hash21(bi + 6.0) * 0.12;
    float ring = 1.0 - smoothstep(0.0, 0.03, abs(length(e) - rr));
    float fill = 1.0 - smoothstep(rr * 0.5, rr, length(e));
    col = mix(col, vec3(0.72, 0.86, 1.0), ring * 0.6 + fill * 0.14);
  }
  // snowflakes frozen into the ice, faint white line drawings
  vec2 sg = w / 2.3;
  vec2 si = floor(sg);
  float sp = hash21(si + 12.7);
  if (sp > 0.7) {
    vec2 sc = (si + 0.3 + hash22(si + 4.4) * 0.4) * 2.3;
    float sr = 0.3 + hash21(si + 8.8) * 0.42;
    float a = hash21(si + 2.2) * 1.0472;
    vec2 p = (w - sc) / sr;
    float ca = cos(a), sa = sin(a);
    float f = zf_flocke(vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca));
    col = mix(col, vec3(0.78, 0.9, 1.0), f * (0.42 + (sp - 0.7) * 1.2));
    h += f * 0.03;
  }
  // snow: banks along the edge and round the pond, drifts here and there
  vec2 pd = w - uPond.xy;
  float pq = uPond.w > 0.5 ? length(pd) / pondRadius(atan(pd.y, pd.x)) : 9.0;
  float edge = max(abs(w.x) - uEdge.x, abs(w.y) - uEdge.y);
  float sn = fbm(w * 0.13 + warp * 1.4 + 31.0) + (dab - 0.5) * 0.18 + smoothstep(-7.5, 0.5, edge) * 0.48 + (1.0 - smoothstep(1.05, 1.9, pq)) * 0.34 - 0.07;
  float snow = smoothstep(0.66, 0.69, sn);
  float rim = smoothstep(0.6, 0.66, sn) * (1.0 - snow);
  float dr = fbm(w * 0.55 + warp + 50.0);
  float sl = smoothstep(0.25, 0.75, dr + (sn - 0.69) * 1.2 + (stroke - 0.5) * 0.2);
  vec3 sc2 = sl < 0.5 ? mix(vec3(0.44, 0.45, 0.76), vec3(0.66, 0.66, 0.88), sl * 2.0) : mix(vec3(0.66, 0.66, 0.88), vec3(0.86, 0.86, 0.96), sl * 2.0 - 1.0);
  sc2 = mix(sc2, sc2 * vec3(1.08, 0.86, 0.96), smoothstep(0.62, 0.82, fbm(w * 0.3 + 77.0)) * 0.6);
  sc2 += vec3(0.1, 0.1, 0.08) * step(0.86, grit);
  // the bank throws a soft blue shade onto the ice, a frosty white line where it starts
  col = mix(col, col * vec3(0.7, 0.76, 0.92), rim * 0.7);
  col = mix(col, vec3(0.8, 0.86, 0.98), exp(-pow((sn - 0.672) / 0.008, 2.0)) * 0.5);
  col = mix(col, sc2, snow);
  h = mix(h, 0.6 + (dr - 0.5) * 0.22 + (grit - 0.5) * 0.03, snow);
}`;

const LEBEN = /* glsl */ `
vec3 themaLeben(vec3 c, vec3 albedo, vec3 N, vec3 V, vec2 w, float s, float wild) {
  float ice = smoothstep(0.1, 0.28, albedo.b - albedo.r);
  // a slow sheen gliding over the ice
  float sheen = pow(max(dot(reflect(-V, N), uLight), 0.0), 10.0);
  float drift = vnoise(w * 0.12 + vec2(uTime * 0.05, uTime * 0.03));
  c += vec3(0.72, 0.86, 1.0) * ice * (sheen * 0.2 + smoothstep(0.55, 0.85, drift) * 0.07) * (1.0 - s * 0.8) * wild;
  // glitter: tiny stars twinkling on snow and ice
  vec2 g = floor(w * 6.0);
  float hs = hash21(g);
  vec2 f = fract(w * 6.0) - 0.5 - (hash22(g) - 0.5) * 0.6;
  float tw = max(0.0, sin(uTime * (1.6 + hs * 2.4) + hs * 50.0));
  float star = (1.0 - smoothstep(0.0, 0.05, length(f))) + (1.0 - smoothstep(0.0, 0.012, min(abs(f.x), abs(f.y)))) * (1.0 - smoothstep(0.0, 0.16, length(f))) * 0.6;
  float spark = step(mix(0.95, 0.972, ice), hs) * star * tw * tw * tw;
  return c + vec3(0.95, 0.97, 1.0) * spark * 0.85 * wild * (1.0 - s * 0.6);
}`;

// ================================================================ shapes (templates, only copied into the builders, never drawn themselves)
/** finish a hand-made geometry: weld, smooth normals */
function smooth(g: THREE.BufferGeometry) {
  if (g.getAttribute('uv')) g.deleteAttribute('uv');
  if (g.getAttribute('normal')) g.deleteAttribute('normal');
  const w = mergeVertices(g, 1e-4);
  g.dispose();
  w.computeVertexNormals();
  return w;
}
/** a soft block (a rounded cube, `n` higher = sharper edges, half size 1), a little hand-made wobble */
function klotzGeo(seed: number, n: number, wob: number, wide = 16, high = 12) {
  const g = new THREE.SphereGeometry(1, wide, high);
  const p = g.getAttribute('position'), P = new V3();
  for (let i = 0; i < p.count; i++) {
    P.fromBufferAttribute(p, i);
    const k = Math.pow(Math.abs(P.x) ** n + Math.abs(P.y) ** n + Math.abs(P.z) ** n, 1 / n);
    P.divideScalar(k || 1);
    P.multiplyScalar(1 + (noise3(P.x * 1.6 + seed, P.y * 1.6, P.z * 1.6 - seed) - 0.5) * wob);
    p.setXYZ(i, P.x, P.y, P.z);
  }
  return smooth(g);
}
/** a fluffy cotton-candy head: a ball of soft clumps */
function watteGeo(seed: number, detail: number) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.getAttribute('position'), P = new V3();
  for (let i = 0; i < p.count; i++) {
    P.fromBufferAttribute(p, i);
    const k = 1 + (noise3(P.x * 1.9 + seed, P.y * 1.9, P.z * 1.9 - seed) - 0.5) * 0.46 + (noise3(P.x * 5 - seed, P.y * 5, P.z * 5) - 0.5) * 0.16;
    P.multiplyScalar(k);
    p.setXYZ(i, P.x, P.y, P.z);
  }
  return smooth(g);
}
/** a flat six-armed snow crystal in the x/y plane (radius 1, facing +z) */
function sternGeo() {
  const pos: number[] = [], idx: number[] = [];
  const bar = (ax: number, ay: number, bx: number, by: number, w: number) => {
    const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * w * 0.5, ny = (dx / l) * w * 0.5;
    const b = pos.length / 3;
    pos.push(ax + nx, ay + ny, 0, ax - nx, ay - ny, 0, bx - nx * 0.35, by - ny * 0.35, 0, bx + nx * 0.35, by + ny * 0.35, 0);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU, c = Math.cos(a), s = Math.sin(a);
    bar(0, 0, c, s, 0.14);
    for (const [k, l] of [[0.42, 0.32], [0.68, 0.2]]) for (const sg of [-1, 1]) {
      const b2 = a + (sg * Math.PI) / 3;
      bar(c * k, s * k, c * k + Math.cos(b2) * l, s * k + Math.sin(b2) * l, 0.09);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  g.setIndex(idx);
  return g;
}
/** a broad leaf along +x (0 … 1), across z (−0.5 … 0.5), the edges cupped up, the tip drooping */
function blattGeo(along: number, round: number, droop: number) {
  const pos: number[] = [], idx: number[] = [], K = [-1, -0.5, 0, 0.5, 1];
  for (let i = 0; i <= along; i++) {
    const x = i / along, w = Math.pow(Math.sin(Math.PI * Math.min(1, x * 0.94 + 0.03)), round) * 0.5;
    for (const k of K) pos.push(x, 0.22 * k * k * w - droop * x * x + (k === 0 ? 0.03 : 0) * Math.sin(Math.PI * x), k * w);
  }
  const n = K.length;
  for (let i = 0; i < along; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + n; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** a ribbed shell fan in the x/y plane opening toward +y (radius 1), cupped toward −z, a scalloped rim */
function faecherGeo(ribs: number, span: number) {
  const pos: number[] = [], idx: number[] = [], U = 4, A = 14;
  for (let i = 0; i <= U; i++) for (let j = 0; j <= A; j++) {
    const u = 0.06 + (0.94 * i) / U, a = -span + (2 * span * j) / A;
    const r = u * (1 + 0.09 * Math.abs(Math.cos((a * ribs) / 2)) * u);
    pos.push(Math.sin(a) * r, Math.cos(a) * r, -0.32 * r * r + 0.05 * r * Math.cos(a * ribs));
  }
  for (let i = 0; i < U; i++) for (let j = 0; j < A; j++) { const a = i * (A + 1) + j, b = a + A + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** an icicle: the base at y 0, the tip at y −1 */
function zapfenGeo() {
  const g = new THREE.ConeGeometry(1, 1, 6, 2);
  g.rotateX(Math.PI);
  g.translate(0, -0.5, 0);
  return g;
}

// ================================================================ colours (painters of the builder: local position and normal)
const ta = new THREE.Color(), tb = new THREE.Color();
const n3 = (p: THREE.Vector3, k: number, o = 0) => noise3(p.x * k + o, p.y * k, p.z * k - o);
const schneeTon = (p: THREE.Vector3, n: THREE.Vector3) => {
  if (n3(p, 9, 2) > 0.8) return col('#f8f8ff');
  return mixCol('#9294d2', '#ececf8', 0.2 + n.y * 0.72 + (n3(p, 3.5) - 0.5) * 0.45);
};
const zuckerTon = (p: THREE.Vector3, n: THREE.Vector3) => {
  if (n.y + (n3(p, 2.5, 3) - 0.5) * 0.7 > 0.74 && p.y > 0.25) return schneeTon(p, n);
  if (n3(p, 7) > 0.76) return col('#f6f4ff');
  // the edges catch the light, the faces stay lilac with a pink glow deep inside
  const ax = Math.abs(p.x), ay = Math.abs(p.y), az = Math.abs(p.z), mid = ax + ay + az - Math.max(ax, ay, az) - Math.min(ax, ay, az);
  const k = 0.1 + p.y * 0.12 + n.y * 0.5 + (n3(p, 2.2, 5) - 0.5) * 0.4 + Math.max(0, mid - 0.72) * 1.8;
  return k < 0.35 ? mixCol('#8a7ec4', '#b8b0e0', k / 0.35) : mixCol('#b8b0e0', '#e6e2f6', (k - 0.35) / 0.65);
};
const eisTon = (p: THREE.Vector3, n: THREE.Vector3) => {
  if (n3(p, 6, 1) > 0.76) return col('#eaf6ff');
  return mixCol('#3f74c4', '#c4e0fa', 0.18 + n.y * 0.36 + p.y * 0.12 + (n3(p, 3) - 0.5) * 0.6);
};
const zapfenTon = (p: THREE.Vector3) => mixCol('#7fb0e8', '#eef6ff', 0.9 + p.y * 0.8);
/** the layers of a sugar slab by its local height (snow, pink, cream, pink, ice at the foot) */
const schichtTon = (seed: number) => (p: THREE.Vector3, n: THREE.Vector3) => {
  const k = p.y + (noise3(p.x * 1.8 + seed, 0.3, p.z * 1.8 - seed) - 0.5) * 0.24;
  if (n.y > 0.5 && p.y > 0.5) return schneeTon(p, n);
  if (k > 0.62) return mixCol('#dcdcf2', '#ffffff', (k - 0.62) * 2.5 + n.y * 0.3);
  if (k > 0.3) return mixCol('#e46f98', '#f9b9cd', 0.2 + ((k - 0.3) / 0.32) * 0.7);
  if (k > 0.0) return mixCol('#efe2ea', '#fff9f5', k / 0.3);
  if (k > -0.32) return mixCol('#d55a87', '#f197b4', (k + 0.32) / 0.32);
  return mixCol('#9fbbe8', '#e2edfc', (k + 1) / 0.7 + (n3(p, 5) - 0.5) * 0.3);
};
const watteTon = (p: THREE.Vector3, n: THREE.Vector3) => {
  if (n.y > 0.62 && n3(p, 6, 1) > 0.6) return col('#fff3f8');
  const fib = Math.sin(p.x * 14 + p.y * 9 + n3(p, 3) * 9) * 0.5 + 0.5;
  return mixCol('#ea6699', '#ffd9e8', 0.28 + n.y * 0.3 + fib * 0.25 + (n3(p, 4, 7) - 0.5) * 0.4);
};
const blattTon = (q: THREE.Vector3) => {
  if (q.x > 0.86 || n3(q, 7, 4) > 0.66) return mixCol('#e6eefc', '#ffffff', q.x);
  return mixCol('#4c9c82', '#a9ddc4', 0.25 + q.x * 0.5 + (Math.abs(q.z) < 0.02 ? 0.18 : 0));
};

// ================================================================ the things
function gegenstaende() {
  const s = streuen();
  const { r, between, into, glows } = s;
  /** syrup drops and sugar pearls (glass beads) */
  const drops: { x: number; y: number; z: number; r: number }[] = [];
  const glow = (x: number, y: number, z: number, rr: number, c: string, pool: number) => glows.push({ x, y, z, r: rr, colour: col(c).clone(), pool } satisfies Glow);

  const CUBES = [klotzGeo(1, 8, 0.06), klotzGeo(2, 7, 0.08), klotzGeo(3, 9, 0.05)];
  const CUBE_LO = klotzGeo(4, 7, 0.07, 8, 6);
  const SLAB = klotzGeo(5, 4.5, 0.08, 16, 18);
  const PUFF = [watteGeo(1, 4), watteGeo(2, 4)], PUFF_S = [watteGeo(3, 2), watteGeo(4, 2)];
  const SNOW = [rockGeo(11, 1, 0.16), rockGeo(12, 1, 0.18), rockGeo(13, 1, 0.14)], SNOW_FINE = rockGeo(14, 2, 0.15);
  const SHARD = [rockGeo(21, 0, 0.3), rockGeo(22, 0, 0.26)], ICE = [rockGeo(23, 1, 0.24), rockGeo(24, 1, 0.22)], SHELF = klotzGeo(31, 3.2, 0.34, 20, 10);
  const STAR = sternGeo(), LEAF = blattGeo(6, 0.7, 0.35), LEAF_S = blattGeo(4, 0.7, 0.25), FAN = faecherGeo(9, 1.15), ICICLE = zapfenGeo();
  const templates = [SHELF, ...CUBES, CUBE_LO, SLAB, ...PUFF, ...PUFF_S, ...SNOW, SNOW_FINE, ...SHARD, ...ICE, STAR, LEAF, LEAF_S, FAN, ICICLE];
  const basis = new THREE.Matrix4();
  /** a template placed with its x along `dx`, y along `dy` (z follows), scaled lx, ly, lz, at `p` */
  const place = (p: THREE.Vector3, dx: THREE.Vector3, dy: THREE.Vector3, lx: number, ly: number, lz: number) => {
    const x = dx.clone().normalize();
    const y = dy.clone().addScaledVector(x, -dy.dot(x)).normalize();
    const z = new V3().crossVectors(x, y);
    basis.makeBasis(x.multiplyScalar(lx), y.multiplyScalar(ly), z.multiplyScalar(lz)).setPosition(p);
    return basis.clone();
  };
  /** a snow crystal at `p`, facing the eye, turned by `turn` */
  const star = (b: Builder, p: THREE.Vector3, size: number, turn: number, sway: number) => {
    const dx = v(Math.cos(turn), 0, 0).addScaledVector(EYE_UP, Math.sin(turn));
    b.add(STAR, place(p, dx, new V3().crossVectors(TO_EYE, dx), size, size, size), (q) => mixCol('#ffffff', '#cfe4ff', Math.hypot(q.x, q.y) * 0.9), 0.6, 0.55, sway);
  };
  /** icicles hanging down from `p` (a list), lengths `len` ± 40 % */
  const icicles = (b: Builder, list: THREE.Vector3[], len: number, thick: number, q: () => number, drip = 0) => {
    for (const p of list) {
      const l = len * (0.6 + q() * 0.8), w = thick * (0.7 + q() * 0.5);
      b.add(ICICLE, at(p.x, p.y, p.z, (q() - 0.5) * 0.15, q() * TAU, (q() - 0.5) * 0.15, w, l, w), zapfenTon, 0.85, 0.3);
      if (q() < drip) drops.push({ x: p.x, y: p.y - l - w * 0.9, z: p.z, r: w * 0.8 });
    }
  };

  // ---------------------------------------------------------------- snow, ice, sugar
  /** a snow mound (flat when `low`), a smaller lump at its side */
  function schnee(x: number, z: number, sc: number, q: () => number = r, low = false, fine = false) {
    const b = into(x, z), y = groundHeight(x, z), turn = q() * TAU;
    const g = fine ? SNOW_FINE : SNOW[Math.floor(q() * SNOW.length)];
    const sy = low ? 0.28 + q() * 0.14 : 0.5 + q() * 0.2;
    b.add(g, at(x, y + sc * sy * 0.2, z, 0, turn, 0, sc, sc * sy, sc * (0.75 + q() * 0.3)), schneeTon, 0.3, 0);
    if (q() < 0.6) {
      const a = turn + 1.5, k = sc * (0.6 + q() * 0.3), xs = x + Math.cos(a) * k, zs = z + Math.sin(a) * k;
      const sc2 = sc * (0.35 + q() * 0.2);
      b.add(SNOW[Math.floor(q() * SNOW.length)], at(xs, groundHeight(xs, zs) + sc2 * 0.1, zs, 0, q() * TAU, 0, sc2, sc2 * sy, sc2), schneeTon, 0.3, 0);
    }
  }
  /** sugar cubes: a big one with a snow cap and icicles, smaller ones and crumbs round it */
  function wuerfel(x: number, z: number, sc: number, q: () => number = r, small = 2, fine = true) {
    const b = into(x, z), y = groundHeight(x, z), turn = q() * TAU;
    const h = sc * (0.85 + q() * 0.25), tilt = (q() - 0.5) * 0.12;
    const m = at(x, y + h * 0.88, z, tilt, turn, (q() - 0.5) * 0.12, sc, h, sc * (0.88 + q() * 0.2));
    b.add(fine ? CUBES[Math.floor(q() * CUBES.length)] : CUBE_LO, m, zuckerTon, 0.65, 0.05);
    // snow cushion on top, icicles along two edges
    b.add(SNOW[Math.floor(q() * SNOW.length)], at(x, y + h * 1.72, z, 0, turn, 0, sc * 0.86, sc * 0.13, sc * 0.82), schneeTon, 0.3, 0);
    const list: THREE.Vector3[] = [];
    for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
      if (q() < 0.3) continue;
      list.push(v(side * 0.98, 0.9, -0.7 + i * 0.7 + (q() - 0.5) * 0.3).applyMatrix4(m));
    }
    icicles(b, list, sc * 0.32, sc * 0.07, q);
    for (let i = 0; i < small; i++) {
      const a = turn + 0.9 + i * 2.2 + q() * 0.6, k = sc * (1.25 + q() * 0.35), sx = x + Math.cos(a) * k, sz = z + Math.sin(a) * k;
      const s2 = sc * (0.3 + q() * 0.2);
      b.add(CUBE_LO, at(sx, groundHeight(sx, sz) + s2 * 0.85, sz, (q() - 0.5) * 0.4, q() * TAU, (q() - 0.5) * 0.4, s2), zuckerTon, 0.6, 0.12);
    }
    for (let i = 0; i < 3; i++) {
      const a = q() * TAU, k = sc * (1.1 + q() * 0.6), sx = x + Math.cos(a) * k, sz = z + Math.sin(a) * k;
      shard(b, sx, sz, sc * (0.08 + q() * 0.07), q);
    }
  }
  /** a little clear ice shard or sugar crumb */
  function shard(b: Builder, x: number, z: number, sc: number, q: () => number = r) {
    const y = groundHeight(x, z);
    if (q() < 0.5) b.add(SHARD[Math.floor(q() * SHARD.length)], at(x, y + sc * 0.3, z, (q() - 0.5) * 0.6, q() * TAU, (q() - 0.5) * 0.6, sc, sc * (0.8 + q() * 0.6), sc), eisTon, 0.85, 0.22);
    else b.add(CUBE_LO, at(x, y + sc * 0.7, z, (q() - 0.5) * 0.5, q() * TAU, (q() - 0.5) * 0.5, sc), zuckerTon, 0.6, 0.15);
  }
  /** a slab of layered sugar (snow, pink, cream, pink, ice) – one or two stacked, snow on top, icy drips */
  function schicht(x: number, z: number, sc: number, q: () => number = r, tiers = 2) {
    const b = into(x, z), y = groundHeight(x, z), turn = q() * TAU;
    let base = y - sc * 0.05, w = sc * (1.0 + q() * 0.2), d = sc * (0.8 + q() * 0.2);
    for (let t = 0; t < tiers; t++) {
      const hh = sc * (0.34 + q() * 0.1), ox = t ? (q() - 0.5) * sc * 0.3 : 0, oz = t ? (q() - 0.5) * sc * 0.3 : 0;
      const m = at(x + ox, base + hh, z + oz, 0, turn + (t ? (q() - 0.5) * 0.4 : 0), 0, w, hh, d);
      b.add(SLAB, m, schichtTon(t * 7 + 3), 0.45, 0.1);
      // drips over the front and the sides
      const list: THREE.Vector3[] = [];
      for (let i = 0; i < 6; i++) {
        const a = q() * TAU, rim = v(Math.cos(a) * 0.96, -0.55 + q() * 0.3, Math.sin(a) * 0.96);
        list.push(rim.applyMatrix4(m));
      }
      icicles(b, list, sc * 0.18, sc * 0.05, q, 0.15);
      base += hh * 1.9;
      w *= 0.72; d *= 0.72;
    }
    b.add(SNOW[Math.floor(q() * SNOW.length)], at(x, base - sc * 0.02, z, 0, turn, 0, w * 1.15, sc * 0.18, d * 1.15), schneeTon, 0.3, 0.06);
  }
  /** a block of clear ice */
  function eisblock(x: number, z: number, sc: number, q: () => number = r) {
    const b = into(x, z), y = groundHeight(x, z);
    b.add(ICE[Math.floor(q() * ICE.length)], at(x, y + sc * 0.45, z, (q() - 0.5) * 0.2, q() * TAU, (q() - 0.5) * 0.2, sc * 0.9, sc * (0.9 + q() * 0.5), sc * 0.8), eisTon, 0.85, 0.24);
    b.add(SNOW[Math.floor(q() * SNOW.length)], at(x, y + sc * 1.1, z, 0, q() * TAU, 0, sc * 0.6, sc * 0.16, sc * 0.55), schneeTon, 0.3, 0.06);
  }

  // ---------------------------------------------------------------- cotton candy
  /** a striped stem along `pts` (mint and cream, the stripes winding round it) */
  function stiel(b: Builder, pts: THREE.Vector3[], rad: number, foot: number, H: number, swayTop: number) {
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += pts[i].distanceTo(pts[i - 1]);
    const n = Math.max(3, Math.round(len / (rad * 5.5)));
    const g = tube(pts, (t) => rad * (1 - t * 0.3), Math.min(40, n * 4), 7);
    const uv = g.getAttribute('uv');
    let c = 0;
    b.add(g, at(0, 0, 0), (p) => {
      const i = Math.min(c++, uv.count - 1), s2 = (uv.getX(i) * n + uv.getY(i)) % 1;
      const k = 0.35 + (p.y - foot) / H * 0.4;
      return s2 < 0.5 ? mixCol('#55ab8a', '#8fd2b2', k) : mixCol('#e6df9e', '#fbf6d4', k);
    }, 0.4, 0, (p) => Math.max(0, (p.y - foot) / H) * swayTop);
    g.dispose();
  }
  /** big snow-dusted mint leaves round a foot */
  function blaetter(b: Builder, x: number, z: number, sc: number, n: number, q: () => number, small = false) {
    const y = groundHeight(x, z), turn = q() * TAU;
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU + (q() - 0.5) * 0.6, L = sc * (0.75 + q() * 0.4);
      const dir = v(Math.cos(a), 0.55 + q() * 0.3, Math.sin(a));
      b.add(small ? LEAF_S : LEAF, place(v(x, y + 0.02, z), dir, UP, L, L, L * 0.62), blattTon, 0.35, 0.04, (p) => p.x * 0.3);
    }
  }
  /** a cotton-candy flower: a striped stem bending up to a fluffy pink head, snow crystals on it, a wisp, leaves at its foot */
  function watte(b: Builder, x: number, z: number, H: number, q: () => number, o: { stars: number; wisp: boolean; leaves: number; fine: boolean }) {
    const y = groundHeight(x, z) - 0.03, a = q() * TAU, lx = Math.cos(a), lz = Math.sin(a), bend = 0.18 + q() * 0.2;
    const top = v(x + lx * H * bend, y + H, z + lz * H * bend);
    const pts = [v(x, y, z), v(x - lx * H * bend * 0.4, y + H * 0.35, z - lz * H * bend * 0.4), v(x + lx * H * bend * 0.3, y + H * 0.7, z + lz * H * bend * 0.3), top];
    stiel(b, pts, H * 0.04, y, H, 0.32);
    const R = H * (o.fine ? 0.33 + q() * 0.06 : 0.3 + q() * 0.06), sw = 0.34;
    const cy = top.y + R * 0.55;
    b.add((o.fine ? PUFF : PUFF_S)[Math.floor(q() * 2)], at(top.x, cy, top.z, (q() - 0.5) * 0.4, q() * TAU, (q() - 0.5) * 0.4, R, R * 0.9, R), watteTon, 0.08, 0.2, sw);
    for (let i = 0; i < o.stars; i++) {
      const sa = q() * TAU, sl = 0.35 + q() * 0.5;
      const p = v(top.x + Math.cos(sa) * R * 0.8 * Math.cos(sl), cy + R * 0.75 * Math.sin(sl) + R * 0.1, top.z + Math.sin(sa) * R * 0.8 * Math.cos(sl) + R * 0.15);
      star(b, p, R * (0.32 + q() * 0.18), q() * TAU, sw);
    }
    if (o.wisp) {
      // a strand of candy floss drifting off the head, curling
      const wa = (q() < 0.5 ? 0 : Math.PI) + (q() - 0.5) * 0.6, wd = v(Math.cos(wa), 0, Math.sin(wa));
      const wp = [v(top.x, cy, top.z).addScaledVector(wd, R * 0.8)];
      for (let i = 1; i <= 4; i++) wp.push(wp[0].clone().addScaledVector(wd, R * 0.6 * i).add(v(0, Math.sin(i * 1.7) * R * 0.18 + i * R * 0.08, Math.cos(i * 1.9) * R * 0.25)));
      const g = tube(wp, (t) => R * 0.065 * (1 - t * 0.8), 14, 5);
      b.add(g, at(0, 0, 0), (p) => mixCol('#ffd0e2', '#ffffff', p.distanceTo(wp[0]) / (R * 2.2)), 0.1, 0.3, (p) => sw + p.distanceTo(wp[0]) / R * 0.35);
      g.dispose();
    }
    if (o.leaves) blaetter(b, x, z, H * 0.34, o.leaves, q, !o.fine);
    return { x: top.x, y: cy, z: top.z, r: R };
  }

  // ---------------------------------------------------------------- shell flowers, leaves
  /** a cluster of pink shell flowers: ribbed fans opening up and out, a warm heart */
  function muscheln(x: number, z: number, sc: number, q: () => number = r) {
    const b = into(x, z), y = groundHeight(x, z), n = 4 + Math.floor(q() * 3), turn = q() * TAU;
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU + (q() - 0.5) * 0.5, o = v(Math.cos(a), 0, Math.sin(a));
      const L = sc * (0.3 + q() * 0.16), p = v(x, y + 0.01, z).addScaledVector(o, sc * 0.06);
      b.add(FAN, place(p, v(-o.z, 0, o.x), o.clone().multiplyScalar(0.7).add(v(0, 0.75 + q() * 0.3, 0)), L, L, L), (qq) => {
        const rr = Math.hypot(qq.x, qq.y), aa = Math.atan2(qq.x, qq.y), rib = Math.cos(aa * 9) > 0.55 ? 0.14 : 0;
        return rr < 0.2 ? mixCol('#f7c0a8', '#ffe6dc', rr * 5) : mixCol('#de5a86', '#ffd2dc', rr * 0.85 - 0.08 + rib);
      }, 0.45, 0.1, (qq) => Math.hypot(qq.x, qq.y) * 0.22);
    }
  }
  /** a rosette of mint leaves with a little candy bud in the middle */
  function rosette(x: number, z: number, sc: number, q: () => number = r) {
    const b = into(x, z);
    blaetter(b, x, z, sc * 0.5, 4 + Math.floor(q() * 2), q, true);
    if (q() < 0.7) watte(b, x, z, sc * (0.35 + q() * 0.2), q, { stars: 0, wisp: false, leaves: 0, fine: false });
  }

  // ================================================================ the level's own places
  SPORE_PLANTS.forEach((p) => {
    // a group of cotton-candy flowers: the tallest with snow crystals and a wisp, leaves and shell flowers at its feet
    const q = rng(p.seed * 13 + 7), b = into(p.x, p.z);
    const n = 2 + Math.floor(q() * 2), face = Math.atan2(LANDING.z - p.z, LANDING.x - p.x);
    for (let i = 0; i < n; i++) {
      const a = face + Math.PI + (i - (n - 1) / 2) * 1.1, dd = i === 0 ? 0 : p.s * 0.42;
      const head = watte(b, p.x + Math.cos(a) * dd, p.z + Math.sin(a) * dd, p.s * (i === 0 ? 2.0 : 1.05 + q() * 0.45), q, { stars: i === 0 ? 3 : 1, wisp: i === 0, leaves: i === 0 ? 5 : 2, fine: true });
      if (i === 0) {
        glow(head.x, head.y, head.z, head.r * 1.8, '#ffc0dc', head.r * 2.4);
        drops.push({ x: head.x + head.r * 0.3, y: head.y - head.r * 0.95, z: head.z + head.r * 0.4, r: head.r * 0.13 });
      }
    }
    muscheln(p.x + Math.cos(face) * p.s * 0.85, p.z + Math.sin(face) * p.s * 0.85, 0.95, q);
  });
  STALKS.forEach(([x, z, sc]) => {
    const q = rng(Math.round(x * 31 + z * 17) + 101), b = into(x, z), ang = q() * TAU;
    watte(b, x, z, sc * (1.0 + q() * 0.3), q, { stars: q() < 0.6 ? 1 : 0, wisp: false, leaves: 3, fine: false });
    watte(b, x + Math.cos(ang) * 0.18 * sc, z + Math.sin(ang) * 0.18 * sc, sc * 0.6, q, { stars: 0, wisp: false, leaves: 0, fine: false });
  });
  BOULDERS.forEach(([x, z, sc], i) => {
    if (i % 3 === 1) schicht(x, z, sc * 0.95, r, 2);
    else wuerfel(x, z, sc * 0.72, r, 1 + Math.floor(r() * 2), true);
  });
  DEKO.forEach((d) => {
    const q = rng(d.seed * 7 + 5);
    if (d.art === 'blume') muscheln(d.x, d.z, 1.15, q);
    else rosette(d.x, d.z, 1.1, q);
  });

  // ================================================================ strewn in the field
  s.scatter(26, 0.3, (x, z) => muscheln(x, z, between(0.8, 1.25)));
  s.scatter(15, 0.4, (x, z) => { const q = rng(Math.round(x * 13 + z * 7)); watte(into(x, z), x, z, between(0.6, 1.1), q, { stars: q() < 0.4 ? 1 : 0, wisp: false, leaves: 2, fine: false }); });
  s.scatter(16, 0.4, (x, z) => wuerfel(x, z, between(0.18, 0.36), r, r() < 0.5 ? 1 : 0, false), false);
  s.scatter(12, 0.4, (x, z) => schnee(x, z, between(0.35, 0.7), r, true), false);
  s.scatter(40, 0, (x, z) => shard(into(x, z), x, z, between(0.06, 0.14)), false);
  s.scatter(10, 0.4, (x, z) => rosette(x, z, between(0.9, 1.3)));

  // ================================================================ the pond: a snowy sugar shore, floating cubes, the ice cave
  s.pondRing(32, (x, z, a, i) => {
    const ox = Math.cos(a), oz = Math.sin(a);
    // a low snow bank along the shore: long flat drifts lying along it, overlapping
    const sx = x + ox * 0.3, sz = z + oz * 0.3, sc = between(0.55, 0.85);
    into(sx, sz).add(SNOW[i % SNOW.length], at(sx, groundHeight(sx, sz) + sc * 0.02, sz, 0, -a - Math.PI / 2, 0, sc * 1.35, sc * between(0.18, 0.28), sc * 0.75), schneeTon, 0.3, 0);
    if (i % 3 === 2) shard(into(x, z), x - ox * 0.1, z - oz * 0.1, between(0.1, 0.18));
    if (i % 5 === 1) muscheln(x + ox * 0.6, z + oz * 0.6, between(0.8, 1.05));
    else if (i % 7 === 4) wuerfel(x + ox * 0.55, z + oz * 0.55, between(0.14, 0.22), r, 0, false);
  });
  const extra: THREE.Object3D[] = [];
  if (HAS_POND) {
    const cave = eishoehle();
    // sugar cubes floating in the syrup, away from where it pours in
    for (let i = 0, tries = 0; i < 4 && tries < 40; tries++) {
      const a = r() * TAU, k = between(0.25, 0.75), rr = pondRadius(a) * k;
      const x = POND.x + Math.cos(a) * rr, z = POND.z + Math.sin(a) * rr;
      if (Math.hypot(x - cave.x, z - cave.z) < 1.8) continue;
      const sc = between(0.16, 0.26);
      into(x, z).add(CUBES[i % CUBES.length], at(x, -0.16 + sc * 0.35, z, (r() - 0.5) * 0.3, r() * TAU, (r() - 0.5) * 0.3, sc), zuckerTon, 0.6, 0.12, 0.05);
      i++;
    }
    extra.push(cave.mesh);
  }

  /** an ice cave at the pond's far shore, where nothing of the level stands: syrup pours out of it and drips from its icicles */
  function eishoehle() {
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
    const gy = (p: THREE.Vector3) => Math.max(groundHeight(p.x, p.z), -0.3);
    const q = rng(4243);
    const at2 = (k: number, side: number) => M.clone().addScaledVector(d, k).addScaledVector(t, side);
    const b = into(M.x, M.z);
    const face = Math.atan2(-d.z, d.x);
    // the back: a mass of clear ice the shelf grows out of
    const back = at2(1.7, 0);
    b.add(ICE[0], at(back.x, gy(back) + 0.45, back.z, 0, face, 0, 1.15, 1.2, 1.55), eisTon, 0.85, 0.24);
    b.add(SNOW_FINE, at(back.x, gy(back) + 1.5, back.z, 0, face, 0, 0.95, 0.16, 1.25), schneeTon, 0.3, 0);
    // the shelf: a thick tongue of ice leaning out over the syrup, its lip dipping toward the pond, a thin snow cover on its back
    const shelf = at2(0.8, 0);
    const sm = at(shelf.x, 1.3, shelf.z, 0, face, 0.2, 1.15, 0.26, 1.5);
    b.add(SHELF, sm, eisTon, 0.85, 0.24);
    b.add(SNOW[1], at(shelf.x + d.x * 0.45, 1.6, shelf.z + d.z * 0.45, 0, face, 0.2, 0.7, 0.07, 1.0), schneeTon, 0.3, 0);
    // the hollow under it: deep blue shade
    const hollow = at2(1.05, 0).setY(0.5);
    b.add(SNOW[0], at(hollow.x, hollow.y, hollow.z, 0, face, 0, 0.5, 0.62, 1.05), (p) => mixCol('#28367a', '#5a78c0', p.y * 0.4 + 0.35), 0.5, 0.1);
    // icicles along the lip and down the sides
    const lip = (u: number, h: number, s2: number) => v(u, h, s2).applyMatrix4(sm);
    const tips: THREE.Vector3[] = [];
    for (let i = 0; i < 8; i++) tips.push(lip(-0.92 + Math.abs(i - 3.5) * 0.03, -0.35, -0.8 + (1.6 * i) / 7));
    for (const sg of [-1, 1]) tips.push(lip(-0.45, -0.6, sg * 0.88), lip(0.05, -0.62, sg * 0.92));
    icicles(b, tips, 0.58, 0.09, q, 0.5);
    // crystal clusters and snow banks at its sides
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const p = at2(0.8 + q() * 0.5, side * (1.35 + q() * 0.35));
        b.add(SHARD[i % SHARD.length], at(p.x, gy(p) + 0.3, p.z, (q() - 0.5) * 0.5, q() * TAU, side * (0.15 + q() * 0.3), 0.2 + q() * 0.08, 0.55 + q() * 0.35, 0.2), eisTon, 0.85, 0.26);
      }
      const sb = at2(0.15, side * 1.75), bb = at2(2.3, side * 1.0);
      schnee(sb.x, sb.z, 0.6, q, true);
      schnee(bb.x, bb.z, 0.9, q);
    }
    // syrup: a thick column pouring off the lip into the pond, thin strands beside it, and a slow stream out of the hollow over the shore
    const W = (k: number, h: number) => at2(k, 0).setY(h);
    const top = lip(-0.95, -0.25, 0.05), low = top.clone().setY(-0.16);
    const strand = (s2: number) => { const a = lip(-0.9, -0.3, s2); return { punkte: [a, a.clone().setY(a.y * 0.5), a.clone().setY(-0.15)], breite: 0.06 }; };
    const bands = [
      { punkte: [top, top.clone().lerp(low, 0.35).addScaledVector(d, -0.04), top.clone().lerp(low, 0.75).addScaledVector(d, -0.08), low.clone().addScaledVector(d, -0.1)], breite: (k: number) => 0.3 + k * 0.18 },
      strand(-0.45), strand(0.5),
      { punkte: [...[1.0, 0.7, 0.42, 0.18].map((k) => W(k, gy(W(k, 0)) + 0.05)), W(-0.05, -0.06), W(-0.3, -0.14)], breite: (k: number) => 0.42 + k * 0.3 },
    ];
    const foot = low.clone().addScaledVector(d, -0.1);
    const foam = [{ x: foot.x, y: -0.15, z: foot.z, r: 0.55 }, { x: W(-0.35, 0).x, y: -0.15, z: W(-0.35, 0).z, r: 0.5 }];
    const mesh = fall(bands, foam, { hell: '#ff9cc8', dunkel: '#c42a68', schaum: '#ffd4e6', tempo: 0.6 });
    glow(foot.x, 0.1, foot.z, 0.7, '#ffb0d4', 1.0);
    glow(hollow.x, hollow.y + 0.2, hollow.z, 0.8, '#b8dcff', 0.6);
    return { mesh, x: foot.x, z: foot.z };
  }

  // ================================================================ the frame beyond the edge
  s.frame((x, z, near, pick) => {
    if (near) {
      if (pick < 0.5) schnee(x, z, between(0.4, 0.8), r, true);
      else if (pick < 0.75) muscheln(x, z, between(0.9, 1.3));
      else shard(into(x, z), x, z, between(0.12, 0.25));
      return;
    }
    if (pick < 0.4) schnee(x, z, between(0.8, 1.9));
    else if (pick < 0.56) schicht(x, z, between(0.8, 1.5), r, r() < 0.5 ? 2 : 1);
    else if (pick < 0.68) eisblock(x, z, between(0.5, 1.1));
    else if (pick < 0.8) watte(into(x, z), x, z, between(1.3, 2.4), r, { stars: r() < 0.5 ? 1 : 0, wisp: false, leaves: 2, fine: false });
    else if (pick < 0.9) wuerfel(x, z, between(0.35, 0.7), r, 1, false);
    else rosette(x, z, between(1.1, 1.6));
  });
  // giant cotton-candy flowers beyond the edge, crystals on their heads, snow at their feet
  s.giants((x, z, sc, seed) => {
    const q = rng(seed + 900), b = into(x, z), face = Math.atan2(-z, -x);
    const head = watte(b, x, z, sc * 2.4, q, { stars: 3, wisp: true, leaves: 5, fine: true });
    glow(head.x, head.y, head.z, head.r * 1.6, '#ffc4de', head.r * 2);
    watte(b, x + Math.cos(face + 1.4) * 0.8, z + Math.sin(face + 1.4) * 0.8, sc * 1.3, q, { stars: 1, wisp: false, leaves: 2, fine: true });
    schnee(x + Math.cos(face - 1.2) * 1.1, z + Math.sin(face - 1.2) * 1.1, sc * 0.7, q, true);
  });

  // ================================================================ light: syrup drops, glitter and snow motes
  extra.push(tropfen(drops, '#ffb6d4'));
  extra.push(schwebeLichter(90, { x0: -HALF_X - 2, x1: HALF_X + 2, z0: -HALF_Z - 2, z1: HALF_Z + 2, y0: 0.3, y1: 3.0 }, '#eef4ff', 0.07, 0.85, 17));
  const out = s.done(extra, litMaterial({ double: true }));
  for (const g of templates) g.dispose();
  return out;
}

export const ZUCKERFROST: Thema = {
  id: 'zuckerfrost',
  name: 'Zuckerfrost',
  boden: {
    malen: MALEN,
    leben: LEBEN,
    farben: {
      grund: '#a6c8ea',
      himmel: '#8a92b4', erde: '#8c7c9c', sonne: '#fff2ea',
      schatten: '#4a4220',
      nass: '#e6c4d8',
      algen: ['#f09ac0', '#fde2ee'],
      bett: ['#d890b0', '#8e3c68'],
      krater: '#7f9acc', kraterStaub: '#c8d6f2',
      nacht: '#7880a6',
    },
  },
  wasser: { flach: '#dc86aa', tief: '#a2406e', himmel: ['#eab0c8', '#fff0f5'], licht: '#ffe0ee', schaum: '#ffe6f0', klar: 0.1 },
  gegenstaende,
};
