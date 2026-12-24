/** Planet-Thema Sturmriese (Gespräch 11, Leitbild docs/entwuerfe/planet-5-sturmriese.jpg): a painted, wind-swept rust desert on a giant's back.
 *
 * - Ground: rust-orange layered rock laid on in flowing bands along the wind (left → right), pale cream sand streaks, fine wind ripples, grey
 *   slate plates with cracks and a dark rim, pebbles, a few yellow lichen dabs; at run time dust streaks blow over it.
 * - Things (on the level's own places, src/game/layout.ts): SPORE_PLANTS → a storm tree (dark twisted trunk bent downwind, splayed roots,
 *   big glowing amber leaves with veins, red pennant bands streaming from the leaf tips); STALKS → a storm sapling with feather grass;
 *   BOULDERS → a sand-ochre pumice stone full of holes (some with a small one floating above); a map's bushes → feather grass and lichen,
 *   its flowers → pink pearl plants. Strewn: feather grass, pearl plants, lichen cushions, grey slate plates, pebbles, small pumice.
 *   Beyond the edge: layered rust rock terraces (the edge to the sky), pumice, storm trees, grass; five giant storm trees.
 * - Pond: clear sky-blue; a water fountain springs out of a grey pumice stone at the far shore in an arc into the pond, tiny lightning crackles
 *   round the jet, spray beads hang in the air.
 * - Beyond the edge: a red storm vortex with grey-violet clouds and lightning lies over the ridge right behind the rock terraces of the far
 *   edge (two greyer ones at the sides) – the game camera sees only a few metres past the field, so the storm starts there; its eye shows
 *   when the camera pulls back.
 * - Motion: everything sways in the wind (the lit material's sway), the bands flutter (own shader), pumice stones float up and down with soft
 *   shadows, the vortex turns, lightning flickers, small harmless wind creatures circle over the rim (decoration only, no game logic).
 * The level (places, lanes, collisions, seeds) is untouched; all numbers come from `s.r` / `s.between` / `rng(seed)`. GLSL helpers: `sr_…`. */
import * as THREE from 'three';
import { noise3, rng, smooth, TAU } from '../../core/math.ts';
import { at, ball, Builder, col, grad3, mixCol, rockGeo, tube } from '../../gfx/builder.ts';
import { litMaterial } from '../../gfx/materials.ts';
import { LIGHT, LIGHT_GLSL, NOISE_GLSL, SHARED } from '../../gfx/shared.ts';
import { GROUPS } from '../../game/data.ts';
import {
  BOULDERS, CATERPILLAR, DEKO, groundHeight, HALF_X, HALF_Z, HAS_CATERPILLAR, HAS_POND, LANDING, METEORS, POND, pondRadius, SPORE_PLANTS, STALKS,
} from '../../game/layout.ts';
import { streuen, type Glow } from '../props.ts';
import type { Thema } from './index.ts';
import { fall, tropfen } from './stoffe.ts';

const V3 = THREE.Vector3;
type V3 = THREE.Vector3;
const v = (x: number, y: number, z: number) => new V3(x, y, z);
const UP = new V3(0, 1, 0);
/** the storm blows from left to right, a little away from the eye */
const WIND = new V3(1, 0, -0.26).normalize();
const C1 = new THREE.Color(), C2 = new THREE.Color();
const T = new V3();
const hash1 = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// ================================================================ the ground
const MALEN = /* glsl */ `
// rust rock from deep shade (0) to sunlit sand (1)
vec3 sr_fels(float k) {
  vec3 a = vec3(0.44, 0.21, 0.13), b = vec3(0.66, 0.35, 0.17), c = vec3(0.81, 0.50, 0.26), d = vec3(0.91, 0.69, 0.45);
  k = clamp(k, 0.0, 1.0);
  return k < 0.34 ? mix(a, b, k / 0.34) : k < 0.68 ? mix(b, c, (k - 0.34) / 0.34) : mix(c, d, (k - 0.68) / 0.32);
}
void themaBoden(vec2 w, vec2 warp, float big, float mid, float grit, inout vec3 col, inout float h) {
  h = 0.5 + (mid - 0.5) * 0.05;
  // flowing coordinates: along / across the wind, bent slowly so the layers meander like the painted strata
  vec2 q = w + warp * 2.2 + vec2(fbm(w * 0.05 + 3.0), fbm(w * 0.05 + 17.0)) * 8.0;
  vec2 dir = vec2(0.968, -0.252);
  float along = dot(q, dir), across = dot(q, vec2(-dir.y, dir.x));
  // layered strata: bands across the flow, each its own tone, soft painted steps between them
  float band = across * 0.38 + fbm(vec2(along * 0.045, across * 0.07) + 8.0) * 3.2;
  float bi = floor(band), bf = fract(band);
  float t0 = hash21(vec2(bi, 3.1)), t1 = hash21(vec2(bi + 1.0, 3.1));
  float k = mix(t0, t1, smoothstep(0.74, 0.94, bf)) * 0.62 + fbm(w * 0.2 + warp) * 0.36 + 0.06;
  // long brush streaks along the wind
  float streak = vnoise(vec2(along * 0.32, across * 3.4));
  k += (streak - 0.5) * 0.3;
  float st = k * 5.0;
  k = (floor(st) + smoothstep(0.25, 0.75, fract(st))) / 5.0;
  col = sr_fels(k);
  // pale cream sand drifts and a darker rust wash
  float cream = smoothstep(0.66, 0.84, vnoise(vec2(along * 0.16, across * 1.5) + 40.0) * 0.7 + fbm(w * 0.33 + 9.0) * 0.4);
  col = mix(col, vec3(0.96, 0.81, 0.60), cream * 0.5);
  col *= 0.86 + big * 0.22;
  // the lip of every layer: a thin dark line and a small step
  float lip = smoothstep(0.86, 0.92, bf) * (1.0 - smoothstep(0.92, 0.99, bf));
  col *= 1.0 - lip * 0.2;
  h += (bf - 0.5) * 0.05 - lip * 0.05;
  // fine wind ripples across the flow
  float rip = sin(along * 7.0 + vnoise(w * 0.9) * 5.0);
  col *= 1.0 + rip * 0.025 * (1.0 - cream * 0.5);
  h += rip * 0.015;
  col *= 0.93 + grit * 0.14;
  // grey slate plates with cracks and a dark rim
  float pn = fbm(w * 0.15 + warp * 1.3 + 71.0) + (mid - 0.5) * 0.14;
  float plate = smoothstep(0.695, 0.72, pn);
  float prim = smoothstep(0.655, 0.695, pn) * (1.0 - plate);
  vec3 pc = cells(w * 0.85 + warp * 0.5);
  float crack = 1.0 - smoothstep(0.012, 0.045, pc.y);
  vec3 slate = mix(vec3(0.40, 0.37, 0.46), vec3(0.64, 0.61, 0.69), 0.3 + pc.z * 0.45 + (big - 0.5) * 0.4) * (0.92 + grit * 0.14);
  slate = mix(slate, slate * 1.12 + vec3(0.03), smoothstep(0.5, 0.9, vnoise(w * 2.3)) * 0.4);
  slate = mix(slate, vec3(0.25, 0.21, 0.28), crack * 0.75);
  col = mix(col, col * vec3(0.66, 0.6, 0.62), prim * 0.7);
  col = mix(col, slate, plate);
  h = mix(h, 0.6 - crack * 0.14 + (grit - 0.5) * 0.03, plate);
  // pebbles: grey-violet and dark rust
  vec3 pg = cells(w * 2.6 + 5.0);
  float peb = step(0.86, pg.z) * (1.0 - smoothstep(0.07, 0.13, pg.x));
  vec3 pcol = pg.z > 0.93 ? vec3(0.56, 0.50, 0.56) : vec3(0.48, 0.25, 0.14);
  col = mix(col, pcol * (0.85 + grit * 0.3), peb * (1.0 - plate));
  h += peb * 0.1;
  // a few dabs of yellow lichen
  float li = smoothstep(0.8, 0.84, fbm(w * 0.7 + 23.0) * 0.8 + vnoise(w * 4.0) * 0.3) * (1.0 - plate);
  col = mix(col, vec3(0.86, 0.66, 0.18) * (0.85 + grit * 0.3), li * 0.6);
  h += li * 0.04;
}`;

const LEBEN = /* glsl */ `
vec3 themaLeben(vec3 c, vec3 albedo, vec3 N, vec3 V, vec2 w, float s, float wild) {
  // dust blowing over the rock with the wind: long soft streaks drifting left to right
  vec2 dir = vec2(0.968, -0.252);
  float a = dot(w, dir), b = dot(w, vec2(-dir.y, dir.x));
  float d1 = vnoise(vec2(a * 0.2 - uTime * 0.95, b * 1.2));
  float d2 = vnoise(vec2(a * 0.55 - uTime * 2.1, b * 3.3 + 7.0));
  float dust = smoothstep(0.58, 0.95, d1 * 0.65 + d2 * 0.35);
  return mix(c, c * 0.62 + vec3(0.42, 0.33, 0.24), dust * 0.26 * wild);
}`;

// ================================================================ own materials (one draw call each)
/** lit like the shared material (vertex colour, gloss, glow), for the things that move on their own */
const LIT_FS = /* glsl */ `
precision highp float;
${LIGHT_GLSL}
varying vec3 vColor, vN, vW, vProp;
void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vW);
  float ao = mix(0.7, 1.0, smoothstep(-0.15, 0.85, vW.y));
  vec3 c = shade(vColor, N, V, vProp.x, ao);
  c = mix(c, vColor * 1.05, clamp(vProp.y, 0.0, 1.0));
  gl_FragColor = vec4(c, 1.0);
}`;

/** the red pennant bands: they follow their leaf's sway at the root and flutter along their length */
const BAND_VS = /* glsl */ `
attribute vec3 color;
attribute vec4 aBand;
attribute vec3 aWurzel;
uniform float uTime;
uniform float uSway;
varying vec3 vColor, vN, vW, vProp;
void main() {
  float t = aBand.x, L = aBand.y, ph = aBand.z * 6.2832;
  float k = uTime * 5.0 + ph - t * 7.0;
  float wave = sin(k) * 0.75 + sin(k * 1.7 + 1.3) * 0.25;
  vec3 p = position + normal * wave * t * (0.05 + L * 0.09);
  p.y += sin(uTime * 1.9 + ph - t * 2.5) * t * t * L * 0.08;
  vec3 r = aWurzel;
  float s = aBand.w * uSway;
  p.x += s * (sin(uTime * 1.5 + r.x * 0.9 + r.z * 0.7) * 0.11 + sin(uTime * 3.1 + r.z * 1.9) * 0.025);
  p.z += s * cos(uTime * 1.2 + r.x * 0.6 - r.z * 0.8) * 0.08;
  p.y += s * sin(uTime * 1.9 + r.x + r.z) * 0.03;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vColor = color * (0.84 + 0.16 * cos(k));
  vProp = vec3(0.3, 0.22, 0.0);
  vW = w.xyz;
  vN = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/** what floats and flies (one draw call): pumice stones bobbing up and down and rocking (aFlug2.x = 0: aFlug.xyz = the stone's middle,
 * aFlug2.y its phase), and harmless little wind creatures circling over the rim (aFlug = their loop's middle and radius, aFlug2 = turns per
 * second (signed), phase, size, the loop's wave): fins beat (sway slot = how much), tails wave */
const SCHWEBER_VS = /* glsl */ `
attribute vec3 color;
attribute vec3 aProp;
attribute vec4 aFlug;
attribute vec4 aFlug2;
uniform float uTime;
varying vec3 vColor, vN, vW, vProp;
vec3 sr_umX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c); }
vec3 sr_umY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c); }
vec3 sr_umZ(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z); }
void main() {
  float ph = aFlug2.y;
  vec3 p, n;
  if (aFlug2.x == 0.0) {
    // a floating stone
    float up = sin(uTime * 0.75 + ph * 6.2832) * 0.14 + sin(uTime * 0.31 + ph * 12.566) * 0.06;
    float tilt = sin(uTime * 0.5 + ph * 18.85) * 0.07;
    p = aFlug.xyz + sr_umZ(position - aFlug.xyz, tilt) + vec3(0.0, up, 0.0);
    n = sr_umZ(normal, tilt);
  } else {
    // a wind creature
    float side = position.z < 0.0 ? -1.0 : 1.0;
    float beat = sin(uTime * 6.0 + ph * 40.0) * 0.65 * aProp.z;
    p = sr_umX(position, -beat * side);
    n = sr_umX(normal, -beat * side);
    float tail = max(0.0, -position.x - 0.18);
    p.y += sin(uTime * 7.0 + ph * 20.0 + position.x * 9.0) * tail * 0.35;
    p.z += cos(uTime * 5.0 + ph * 13.0 + position.x * 7.0) * tail * 0.2;
    float a = uTime * aFlug2.x + ph * 6.2832;
    float R = aFlug.w;
    vec3 c = aFlug.xyz + vec3(cos(a) * R, sin(a * 2.0 + ph * 6.0) * aFlug2.w + sin(uTime * 1.7 + ph * 9.0) * 0.12, sin(a) * R * 0.62);
    vec3 d = vec3(-sin(a) * R, 0.0, cos(a) * R * 0.62) * sign(aFlug2.x);
    float hd = atan(d.z, d.x);
    float bank = 0.22 * sign(aFlug2.x);
    p = sr_umX(p, bank); n = sr_umX(n, bank);
    p = c + sr_umY(p * aFlug2.z, hd); n = sr_umY(n, hd);
  }
  vec4 w = modelMatrix * vec4(p, 1.0);
  vColor = color; vProp = vec3(aProp.xy, 0.0); vW = w.xyz;
  vN = mat3(modelMatrix) * n;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/** lightning: zigzag strokes facing the eye that strike now and then (two shapes take turns), additive */
const BLITZ_VS = /* glsl */ `
attribute vec4 aTan;
attribute vec4 aBlitz;
uniform float uTime;
varying float vX, vOn;
void main() {
  vec3 V = normalize(cameraPosition - position);
  vec3 s = normalize(cross(aTan.xyz, V));
  vec3 p = position + s * aBlitz.x * aBlitz.y;
  float slot = mod(floor(uTime * 9.0 + aBlitz.z * 31.0), 997.0);
  float r1 = fract(sin(slot * 12.9898 + aBlitz.z * 78.233) * 43758.5453);
  float shape = mod(slot, 2.0);
  vOn = step(aTan.w, r1) * (1.0 - abs(shape - aBlitz.w));
  vX = aBlitz.x;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}`;
const BLITZ_FS = /* glsl */ `
precision highp float;
uniform vec3 uKern, uHof;
varying float vX, vOn;
void main() {
  float x = abs(vX);
  float core = 1.0 - smoothstep(0.08, 0.32, x);
  float halo = (1.0 - x) * (1.0 - x);
  gl_FragColor = vec4((uKern * core + uHof * halo * 0.55) * vOn, 1.0);
}`;

/** the air (one draw call, see-through): the soft shadows of the floating stones on the ground (aLuft.x = 1; they pale when the stone
 * rises) and the storm vortex beyond the edge (aLuft.x = 0): red spiral arms and grey-violet clouds turning round a bright eye, a puffy edge.
 * aLuft = kind, the storm's art (0 red … 1 grey), the shadow's phase, its strength; uv = the disc's own coordinates (−1 … 1) */
const LUFT_VS = /* glsl */ `
attribute vec4 aLuft;
uniform float uTime;
varying vec2 vP;
varying vec4 vLuft;
void main() {
  vP = uv; vLuft = aLuft;
  if (aLuft.x > 0.5) {
    float ph = aLuft.z * 6.2832;
    float up = sin(uTime * 0.75 + ph) * 0.14 + sin(uTime * 0.31 + ph * 2.0) * 0.06;
    vLuft.w = aLuft.w * (1.0 - up * 1.2);
  }
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}`;
const LUFT_FS = /* glsl */ `
precision highp float;
uniform float uTime;
varying vec2 vP;
varying vec4 vLuft;
${NOISE_GLSL}
vec2 sr_dreh(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
void main() {
  float r = length(vP);
  if (vLuft.x > 0.5) {
    float sh = 1.0 - smoothstep(0.15, 1.0, r);
    gl_FragColor = vec4(0.26, 0.11, 0.12, sh * sh * vLuft.w);
    return;
  }
  float art = vLuft.y;
  float twist = 4.6 * (1.0 - r) * (1.0 - r * 0.5);
  vec2 q = sr_dreh(vP, uTime * (0.09 + art * 0.05) + twist + art * 2.0);
  float cl = fbm(q * 2.2 + art * 9.0) * 0.62 + fbm(q * 5.3 + 4.0) * 0.38;
  float a = atan(q.y, q.x);
  float arm = 0.5 + 0.5 * sin(2.0 * a + (cl - 0.5) * 3.2);
  float red = smoothstep(0.42, 0.82, arm) * (1.0 - art * 0.7) * smoothstep(0.02, 0.2, r);
  vec3 cloud = mix(vec3(0.40, 0.33, 0.47), vec3(0.80, 0.71, 0.78), smoothstep(0.3, 0.75, cl));
  vec3 storm = mix(vec3(0.50, 0.12, 0.20), vec3(0.90, 0.33, 0.26), smoothstep(0.35, 0.8, cl));
  vec3 c = mix(cloud, storm, red);
  c += vec3(0.22, 0.16, 0.12) * smoothstep(0.6, 0.8, cl);
  // the bright eye
  c = mix(c, vec3(1.0, 0.84, 0.6), exp(-r * r * 26.0) * 0.9);
  // lightning lights the clouds now and then
  float fl = step(0.9, fract(sin(mod(floor(uTime * 7.0 + art * 13.0), 997.0) * 12.9898) * 43758.5453));
  c += vec3(0.28, 0.25, 0.42) * fl * cl * (1.0 - r);
  float edge = 1.0 - smoothstep(0.6, 1.0, r + (cl - 0.5) * 0.55);
  gl_FragColor = vec4(c, edge * 0.97);
}`;

const lit = (vs: string, name: string) => {
  const m = new THREE.ShaderMaterial({ uniforms: { uTime: SHARED.uTime, uLight: SHARED.uLight, uSway: { value: 1 } }, vertexShader: vs, fragmentShader: LIT_FS, side: THREE.DoubleSide });
  m.name = name;
  return m;
};

/** many small builds glued into one geometry; every build carries its own constant extra attributes (its middle, its phase …) */
function kleben(teile: { geo: THREE.BufferGeometry; extra: Record<string, number[]> }[]): THREE.BufferGeometry {
  const out: Record<string, number[]> = {}, size: Record<string, number> = {};
  const idx: number[] = [];
  let base = 0;
  for (const t of teile) {
    const g = t.geo, n = g.getAttribute('position').count;
    for (const nm of ['position', 'normal', 'color', 'aProp']) {
      const a = g.getAttribute(nm), arr = (out[nm] ??= []);
      size[nm] = a.itemSize;
      for (let i = 0; i < a.array.length; i++) arr.push(a.array[i]);
    }
    for (const [nm, val] of Object.entries(t.extra)) {
      const arr = (out[nm] ??= []);
      size[nm] = val.length;
      for (let i = 0; i < n; i++) for (const x of val) arr.push(x);
    }
    const ix = g.getIndex()!;
    for (let i = 0; i < ix.count; i++) idx.push(base + ix.getX(i));
    base += n;
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  for (const [nm, arr] of Object.entries(out)) geo.setAttribute(nm, new THREE.Float32BufferAttribute(arr, size[nm]));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

// ================================================================ shapes (templates)
/** the storm leaf's half width along its length (0 stem … 1 tip) and its curve (rising belly, drooping tip) */
const leafW = (u: number) => Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(u, 0.72) * 0.98 + 0.01)), 0.8) * 0.44;
const leafY = (u: number) => Math.sin(Math.PI * u) * 0.07 - u * u * u * 0.14;
/** a broad leaf along +x (0 … 1), across z, the edges curled up like a sail's belly */
function leafGeo(along: number, across: number) {
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= along; i++) {
    const u = i / along, w = leafW(u);
    for (let j = 0; j <= across; j++) {
      const k = (j / across) * 2 - 1;
      pos.push(u, leafY(u) + k * k * w * 0.32, k * w);
    }
  }
  const row = across + 1;
  for (let i = 0; i < along; i++) for (let j = 0; j < across; j++) { const a = i * row + j, b = a + row; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** glowing amber leaf: pale gold heart, orange veins, red-orange rim */
const leafPaint = (p: V3) => {
  const u = Math.min(1, Math.max(0, p.x)), w = leafW(u) + 1e-3, k = Math.min(1, Math.abs(p.z) / w);
  C1.copy(grad3('#ffd862', '#ff9c34', '#de4a26', k * 0.82 + u * 0.26 - 0.04));
  const ph = (u - Math.abs(p.z) * 1.5) * 7.5, f = ph - Math.floor(ph);
  if (k < 0.9 && u > 0.08 && (f < 0.15 || f > 0.92)) C1.lerp(col('#d0601a'), 0.5);
  if (k < 0.16 && u < 0.94) C1.lerp(col('#c8641c'), 0.55 * (1 - k / 0.16));
  if (k > 0.9) C1.lerp(col('#d8442a'), (k - 0.9) * 6);
  return C1;
};
/** a flat strip along a curve (feather grass, tails): `breite(t)`, its face across `seite(t, tangent)`; t is kept in uv.x */
function stripGeo(pts: V3[], segs: number, breite: (t: number) => number, seite: (t: number, tan: V3) => V3) {
  const curve = new THREE.CatmullRomCurve3(pts);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const p = new V3(), tan = new V3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPointAt(t, p); curve.getTangentAt(t, tan);
    const s = seite(t, tan).normalize(), w = breite(t);
    for (let j = 0; j <= 2; j++) { const k = j / 2 - 0.5; pos.push(p.x + s.x * w * k, p.y + s.y * w * k, p.z + s.z * w * k); uv.push(t, j / 2); }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < 2; j++) { const a = i * 3 + j, c = a + 3; idx.push(a, c, a + 1, a + 1, c, c + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** a pumice stone: a lumpy rock with round holes pressed into its upper half and sides; `loch(p)` tells how deep in a hole (0–1) or on a
 * hole's rim (negative) a point of the template lies */
function pumiceGeo(seed: number, detail: number, holes: number, rough = 0.28) {
  const g = rockGeo(seed, detail, rough);
  const q = rng(seed * 31 + 5);
  const list: { d: V3; a: number; tief: number }[] = [];
  for (let i = 0; i < holes; i++) {
    const y = q() * 1.05 - 0.12, a = q() * TAU, rr = Math.sqrt(Math.max(0, 1 - y * y));
    list.push({ d: v(Math.cos(a) * rr, y, Math.sin(a) * rr).normalize(), a: 0.12 + q() * q() * 0.2, tief: 0.22 + q() * 0.16 });
  }
  const p = g.getAttribute('position'), P = new V3(), U = new V3();
  for (let i = 0; i < p.count; i++) {
    P.fromBufferAttribute(p, i); U.copy(P).normalize();
    let k = 1;
    for (const h of list) {
      const ang = U.angleTo(h.d);
      if (ang < h.a) { const x = ang / h.a; k -= h.tief * (1 - x * x); } else if (ang < h.a * 1.35) k += 0.025 * Math.sin(((ang - h.a) / (h.a * 0.35)) * Math.PI);
    }
    P.multiplyScalar(k);
    p.setXYZ(i, P.x, P.y, P.z);
  }
  g.computeVertexNormals();
  const loch = (pp: V3) => {
    U.copy(pp).normalize();
    let best = 0;
    for (const h of list) {
      const ang = U.angleTo(h.d);
      if (ang < h.a) best = Math.max(best, 1 - ang / h.a);
      else if (ang < h.a * 1.3 && best <= 0) best = Math.min(best, -(1 - (ang - h.a) / (h.a * 0.3)));
    }
    return best;
  };
  return { geo: g, loch };
}
type Pumice = ReturnType<typeof pumiceGeo>;

// ================================================================ the things
function gegenstaende() {
  const s = streuen();
  const { r, between, into, glows } = s;
  const drops: { x: number; y: number; z: number; r: number }[] = [];
  const wimpel: { wurzel: V3; dir: V3; len: number; breit: number; sway: number; ph: number }[] = [];
  const schweber: { x: number; y: number; z: number; sc: number; grau: boolean }[] = [];
  const blitze: { a: V3; b: V3; w: number; oft: number }[] = [];
  const LEAF = leafGeo(18, 8), LEAF_LO = leafGeo(10, 6);
  const PUM = [pumiceGeo(1, 5, 26), pumiceGeo(2, 5, 22), pumiceGeo(3, 5, 28), pumiceGeo(4, 5, 24)];
  const PUM_LO = [pumiceGeo(5, 3, 14), pumiceGeo(6, 3, 16), pumiceGeo(7, 3, 13)];
  /** the frame's terraces: coarse (seen from far, there are many) */
  const PUM_RAND = [pumiceGeo(14, 1, 2, 0.13), pumiceGeo(15, 1, 2, 0.13), pumiceGeo(16, 1, 1, 0.13)];
  const slabs = [rockGeo(11, 1, 0.22), rockGeo(12, 1, 0.22), rockGeo(13, 1, 0.22)];
  const pebbleG = rockGeo(8, 0, 0.25);
  const templates = [LEAF, LEAF_LO, ...PUM.map((p) => p.geo), ...PUM_LO.map((p) => p.geo), ...PUM_RAND.map((p) => p.geo), ...slabs, pebbleG];
  const glow = (x: number, y: number, z: number, rr: number, c: string, pool: number) => glows.push({ x, y, z, r: rr, colour: col(c).clone(), pool } satisfies Glow);
  const basis = new THREE.Matrix4();
  /** a template placed with its x along `dx`, y along `dy` (z follows), scaled lx, ly, lz, at `p` */
  const place = (p: V3, dx: V3, dy: V3, lx: number, ly: number, lz: number) => {
    const x = dx.clone().normalize();
    const y = dy.clone().addScaledVector(x, -dy.dot(x)).normalize();
    const z = new V3().crossVectors(x, y);
    basis.makeBasis(x.multiplyScalar(lx), y.multiplyScalar(ly), z.multiplyScalar(lz)).setPosition(p);
    return basis.clone();
  };

  // ---------------------------------------------------------------- stone paints
  /** sand-ochre pumice: dark warm holes with a pale rim */
  const sandPaint = (h: Pumice) => (p: V3, n: V3) => {
    const L = h.loch(p);
    if (L > 0) return C1.copy(col('#8e4a1e')).lerp(col('#3c1c0c'), Math.min(1, L * 1.5));
    C1.copy(mixCol('#9c4e24', '#e8a65a', 0.38 + n.y * 0.36 + p.y * 0.14 + (noise3(p.x * 4, p.y * 4, p.z * 4) - 0.5) * 0.4));
    if (L < 0) C1.lerp(col('#ffe2a8'), -L * 0.65);
    return C1;
  };
  /** grey-violet pumice (the fountain's stone) */
  const greyPaint = (h: Pumice) => (p: V3, n: V3) => {
    const L = h.loch(p);
    if (L > 0) return C1.copy(col('#4a4062')).lerp(col('#221c30'), Math.min(1, L * 1.3));
    C1.copy(mixCol('#55506e', '#aaa5c6', 0.4 + n.y * 0.36 + p.y * 0.12 + (noise3(p.x * 4, p.y * 4, p.z * 4) - 0.5) * 0.4));
    if (L < 0) C1.lerp(col('#cfcbe2'), -L * 0.5);
    return C1;
  };
  /** layered rust rock: strata bands by height, a sandy top, holes in the faces */
  const STRATA = ['#b25428', '#d0703c', '#e8984e', '#c06034', '#f0b874', '#9a4626', '#dc8446'];
  const strataPaint = (h: Pumice, seed: number) => (p: V3, n: V3) => {
    const band = p.y * 5.5 + (noise3(p.x * 1.3 + seed, p.y * 1.3, p.z * 1.3) - 0.5) * 1.6;
    const i = Math.floor(band), f = band - i;
    C1.copy(col(STRATA[Math.floor(hash1(i + seed) * STRATA.length)])).lerp(col(STRATA[Math.floor(hash1(i + 1 + seed) * STRATA.length)]), smooth(0.72, 0.95, f));
    C1.multiplyScalar(0.85 + n.y * 0.12 + (noise3(p.x * 5, p.y * 5, p.z * 5) - 0.5) * 0.2);
    if (f > 0.93) C1.multiplyScalar(0.8);
    if (n.y > 0.6) C1.lerp(col('#eab878'), (n.y - 0.6) * 1.6);
    const L = h.loch(p);
    if (L > 0) C1.lerp(col('#5a2a14'), Math.min(1, 0.4 + L));
    else if (L < 0) C1.lerp(col('#f6d29a'), -L * 0.4);
    return C1;
  };
  const slatePaint = (p: V3, n: V3) => {
    const k = 0.3 + n.y * 0.45 + (noise3(p.x * 3, p.y * 3, p.z * 3) - 0.5) * 0.4;
    C1.copy(mixCol('#57506a', '#b2acbe', k));
    if (Math.abs(noise3(p.x * 2.2 + 4, p.y * 2.2, p.z * 2.2) - 0.5) < 0.025 && n.y > 0.4) C1.multiplyScalar(0.62);
    return C1;
  };

  // ---------------------------------------------------------------- stones
  function pumice(x: number, z: number, sc: number, fine: boolean, q: () => number = r) {
    const b = into(x, z), y = groundHeight(x, z);
    const list = fine ? PUM : PUM_LO, h = list[Math.floor(q() * list.length)];
    b.add(h.geo, at(x, y + sc * 0.18, z, (q() - 0.5) * 0.2, q() * TAU, (q() - 0.5) * 0.2, sc, sc * (0.55 + q() * 0.2), sc * (0.72 + q() * 0.2)), sandPaint(h), 0.12);
  }
  function slab(x: number, z: number, sc: number, q: () => number = r) {
    const b = into(x, z), y = groundHeight(x, z);
    b.add(slabs[Math.floor(q() * slabs.length)], at(x, y + sc * 0.04, z, (q() - 0.5) * 0.12, q() * TAU, (q() - 0.5) * 0.12, sc, sc * (0.2 + q() * 0.1), sc * (0.65 + q() * 0.25)), slatePaint, 0.2);
  }
  function pebble(x: number, z: number, sc: number) {
    const b = into(x, z), y = groundHeight(x, z), grey = r() < 0.5;
    b.add(pebbleG, at(x, y + sc * 0.2, z, 0, r() * TAU, 0, sc, sc * between(0.5, 0.75), sc * between(0.8, 1.05)),
      (p, n) => mixCol(grey ? '#5c566a' : '#7e3c20', grey ? '#a6a0b4' : '#d0824a', 0.35 + n.y * 0.45), 0.15);
  }
  /** a terrace of layered rust rock: two to four slabs stacked, each a little smaller (the edge between the field and the sky) */
  function terrace(x: number, z: number, sc: number) {
    const b = into(x, z);
    let yy = groundHeight(x, z) - 0.2, w = sc;
    const layers = 2 + Math.floor(r() * 3), turn = r() * TAU, seed = Math.floor(r() * 50);
    let cx = x, cz = z;
    for (let i = 0; i < layers; i++) {
      const h = PUM_RAND[Math.floor(r() * PUM_RAND.length)], hh = sc * between(0.24, 0.34);
      b.add(h.geo, at(cx, yy + hh * 0.35, cz, 0, turn + between(-0.3, 0.3), 0, w * 1.25, hh, w * between(0.8, 1.0)), strataPaint(h, seed + i * 3), 0.12);
      yy += hh * 0.95; w *= between(0.62, 0.8);
      cx += between(-0.2, 0.2) * sc; cz += between(-0.2, 0.2) * sc;
    }
  }

  // ---------------------------------------------------------------- small plants
  /** a yellow lichen cushion */
  function lichen(x: number, z: number, sc: number, q: () => number = r) {
    const b = into(x, z), n = 3 + Math.floor(q() * 4);
    for (let i = 0; i < n; i++) {
      const px = x + (q() - 0.5) * 0.4 * sc, pz = z + (q() - 0.5) * 0.4 * sc, rr = sc * (0.05 + q() * 0.07);
      b.add(ball(8, 6), at(px, groundHeight(px, pz) + rr * 0.15, pz, 0, q() * TAU, 0, rr, rr * 0.55, rr),
        (p) => mixCol('#b8861e', '#f4d25a', 0.3 + p.y * 0.6 + (noise3(p.x * 9 + px, p.y * 9, p.z * 9) - 0.5) * 0.5), 0.15, 0.05, 0.05);
    }
  }
  /** feather grass: thin stems that bend downwind into pale feathery plumes */
  function grass(x: number, z: number, sc: number, q: () => number = r, low = false) {
    const b = into(x, z), n = 5 + Math.floor(q() * 5);
    for (let i = 0; i < n; i++) {
      const bx = x + (q() - 0.5) * 0.22 * sc, bz = z + (q() - 0.5) * 0.22 * sc, by = groundHeight(bx, bz) - 0.02;
      const h = sc * (0.38 + q() * 0.38) * (low ? 0.65 : 1);
      const bend = WIND.clone().applyAxisAngle(UP, (q() - 0.5) * 1.0);
      const B = v(bx, by, bz);
      const pts = [B.clone(), B.clone().addScaledVector(UP, h * 0.45).addScaledVector(bend, h * 0.05),
        B.clone().addScaledVector(UP, h * 0.82).addScaledVector(bend, h * 0.32), B.clone().addScaledVector(UP, h * 0.86).addScaledVector(bend, h * 0.78)];
      const g = stripGeo(pts, 8, (t) => (t < 0.4 ? sc * 0.013 : sc * 0.095 * Math.pow(Math.sin((Math.PI * (t - 0.4)) / 0.6), 0.7) + sc * 0.008),
        (_t, tan) => new V3().crossVectors(tan, UP).lengthSq() < 1e-4 ? v(1, 0, 0) : new V3().crossVectors(tan, UP));
      const uv = g.getAttribute('uv');
      let c = 0, tt = 0;
      b.add(g, at(0, 0, 0), () => {
        tt = uv.getX(Math.min(c, uv.count - 1)); const edge = uv.getY(Math.min(c, uv.count - 1)) !== 0.5; c++;
        if (tt < 0.4) return mixCol('#a08452', '#d2b87e', tt / 0.4);
        return mixCol('#e6d2aa', '#fffaf0', 0.45 + Math.sin(tt * 46) * 0.25 + (edge ? 0.2 : 0));
      }, 0.25, 0.12, () => Math.pow(tt, 1.3) * 0.95);
      g.dispose();
    }
  }
  /** pink pearl plants: thin stems with a glossy pearl on top, lichen at the foot */
  function pearls(x: number, z: number, sc: number, q: () => number = r) {
    const b = into(x, z), n = 3 + Math.floor(q() * 4);
    lichen(x, z, sc * 0.8, q);
    for (let i = 0; i < n; i++) {
      const px = x + (q() - 0.5) * 0.35 * sc, pz = z + (q() - 0.5) * 0.35 * sc, py = groundHeight(px, pz);
      const h = sc * (0.22 + q() * 0.34);
      const lean = WIND.clone().multiplyScalar(h * 0.18).add(v((q() - 0.5) * 0.12 * h, 0, (q() - 0.5) * 0.12 * h));
      const top = v(px + lean.x, py + h, pz + lean.z);
      const st = tube([v(px, py - 0.02, pz), v(px + lean.x * 0.3, py + h * 0.55, pz + lean.z * 0.3), top], (t) => sc * (0.016 - t * 0.006), 5, 4);
      b.add(st, at(0, 0, 0), (p) => mixCol('#8a5a46', '#e0a088', (p.y - py) / h), 0.25, 0, (p) => Math.max(0, p.y - py) / h * 0.6);
      st.dispose();
      const pr = sc * (0.055 + q() * 0.035);
      b.add(ball(10, 8), at(top.x, top.y + pr * 0.6, top.z, 0, 0, 0, pr), (p) => mixCol('#e26a82', '#ffd6c8', 0.35 + p.y * 0.45 + p.x * 0.15), 0.7, 0.16, 0.6);
      if (q() < 0.4) {
        // a smaller pearl on a side twig
        const mid = v(px + lean.x * 0.5, py + h * 0.6, pz + lean.z * 0.5), off = v((q() - 0.5) * 0.14 * sc, h * 0.12, (q() - 0.5) * 0.14 * sc);
        const tw = tube([mid, mid.clone().add(off)], () => sc * 0.007, 2, 4);
        b.add(tw, at(0, 0, 0), '#c88a76', 0.25, 0, 0.36);
        tw.dispose();
        const sp = mid.clone().add(off);
        b.add(ball(8, 6), at(sp.x, sp.y + pr * 0.4, sp.z, 0, 0, 0, pr * 0.6), (p) => mixCol('#e26a82', '#ffd6c8', 0.35 + p.y * 0.45), 0.7, 0.16, 0.4);
      }
    }
  }

  // ---------------------------------------------------------------- storm trees
  /** a storm tree: dark trunk bent downwind, splayed roots, branches with big glowing leaves, bands streaming from the tips */
  function baum(x: number, z: number, H: number, q: () => number, o: { blaetter: number; baender: number; fein: boolean; leuchten?: boolean }) {
    const b = into(x, z), y = groundHeight(x, z) - 0.06;
    const W = WIND.clone().applyAxisAngle(UP, (q() - 0.5) * 0.6);
    const S = v(-W.z, 0, W.x);
    const base = v(x, y, z);
    const lean = 0.5 + q() * 0.25;
    const P = (h: number, out: number) => base.clone().addScaledVector(UP, h * H).addScaledVector(W, out * H);
    const trunk = [P(0, 0), P(0.28, -0.04), P(0.58, lean * 0.18), P(0.82, lean * 0.55), P(0.92, lean * 1.0)];
    const sway = (p: V3) => Math.min(1.3, Math.pow(Math.max(0, p.y - y) / H, 1.6) * 0.45 + Math.pow(Math.hypot(p.x - x, p.z - z) / H, 1.25) * 0.8);
    const bark = (p: V3, n: V3) => mixCol('#3a2430', '#8c6470', 0.28 + n.y * 0.25 + Math.sin(p.y * 26 + p.x * 9) * 0.08 + (noise3(p.x * 6, p.y * 6, p.z * 6) - 0.5) * 0.4);
    const tg = tube(trunk, (t) => H * 0.075 * (1 - t * 0.66) * (1 + 0.12 * Math.sin(t * 21)), o.fein ? 16 : 9, o.fein ? 7 : 5);
    b.add(tg, at(0, 0, 0), bark, 0.15, 0, sway);
    tg.dispose();
    // roots splaying over the ground
    const nr = o.fein ? 5 : 3, r0 = q() * TAU;
    for (let i = 0; i < nr; i++) {
      const a = r0 + (i / nr) * TAU + (q() - 0.5) * 0.6, d = v(Math.cos(a), 0, Math.sin(a)), R = H * (0.2 + q() * 0.14);
      const pt = (k: number, lift: number) => { const p = base.clone().addScaledVector(d, R * k); p.y = groundHeight(p.x, p.z) + lift; return p; };
      const pts = [base.clone().addScaledVector(UP, H * 0.06).addScaledVector(d, H * 0.02), pt(0.35, H * 0.05), pt(0.75, H * 0.015), pt(1, -H * 0.02)];
      const rg = tube(pts, (t) => H * 0.034 * (1 - t * 0.7), 7, 5);
      b.add(rg, at(0, 0, 0), bark, 0.15);
      rg.dispose();
    }
    // branches and leaves, from the upper trunk out toward the wind's side
    const curve = new THREE.CatmullRomCurve3(trunk);
    let topLeaf = base;
    for (let i = 0; i < o.blaetter; i++) {
      const t = Math.min(1, 0.5 + (0.5 * (i + 0.5)) / o.blaetter + (q() - 0.5) * 0.06);
      const C = curve.getPointAt(t);
      const sideK = (i % 2 === 0 ? 1 : -1) * (0.35 + q() * 0.65);
      const E = C.clone().addScaledVector(W, H * (0.06 + q() * 0.14)).addScaledVector(S, sideK * H * 0.32).addScaledVector(UP, H * (0.04 + q() * 0.14));
      const bg = tube([C, C.clone().lerp(E, 0.5).addScaledVector(UP, H * 0.04), E], (tt) => H * 0.017 * (1 - tt * 0.5), 5, 4);
      b.add(bg, at(0, 0, 0), bark, 0.15, 0, sway);
      bg.dispose();
      // the leaf streams downwind, its face up toward the eye
      const L = H * (0.5 + q() * 0.14) * (i === o.blaetter - 1 ? 1.12 : 1);
      const dir = W.clone().addScaledVector(UP, 0.12 + q() * 0.3).addScaledVector(S, sideK * 0.6 + (q() - 0.5) * 0.3);
      const up = UP.clone().addScaledVector(v(0, 0, 1), 0.35).addScaledVector(S, -sideK * 0.4);
      const m = place(E, dir, up, L, L, L);
      b.add(o.fein ? LEAF : LEAF_LO, m, leafPaint, 0.35, (pp) => 0.2 + pp.x * 0.14, (pp) => sway(T.copy(pp).applyMatrix4(m)));
      if (i < o.baender) {
        const tip = v(0.97, leafY(0.97), 0).applyMatrix4(m);
        wimpel.push({ wurzel: tip, dir: W.clone().addScaledVector(UP, -0.12).addScaledVector(S, (q() - 0.5) * 0.4), len: H * (0.5 + q() * 0.4), breit: H * (0.06 + q() * 0.025), sway: sway(tip), ph: q() });
      }
      if (E.y > topLeaf.y) topLeaf = E;
    }
    if (o.leuchten) glow(topLeaf.x + W.x * H * 0.2, topLeaf.y, topLeaf.z + W.z * H * 0.2, H * 0.28, '#ffc45c', H * 0.4);
  }

  // ================================================================ the level's own places
  SPORE_PLANTS.forEach((p) => {
    const q = rng(p.seed * 13 + 7);
    baum(p.x, p.z, p.s * 3.0, q, { blaetter: 4 + Math.floor(q() * 2), baender: 5, fein: true, leuchten: true });
    grass(p.x - WIND.x * p.s * 0.8, p.z - WIND.z * p.s * 0.8 + 0.3, 0.9, q);
    if (q() < 0.6) pearls(p.x + p.s * 0.7, p.z + p.s * 0.6, 0.9, q);
  });
  STALKS.forEach(([x, z, sc]) => {
    const q = rng(Math.round(x * 31 + z * 17) + 101);
    baum(x, z, sc * 1.7, q, { blaetter: 2 + Math.floor(q() * 2), baender: 2, fein: true });
    grass(x + 0.25, z + 0.2, sc * 0.75, q, true);
  });
  BOULDERS.forEach(([x, z, sc], i) => {
    pumice(x, z, sc, true);
    const a = r() * TAU;
    if (i % 3 === 0) slab(x + Math.cos(a) * sc * 1.05, z + Math.sin(a) * sc * 1.05, sc * 0.6);
    else lichen(x + Math.cos(a) * sc * 0.9, z + Math.sin(a) * sc * 0.9, 0.9);
    if (i % 3 === 1) schweber.push({ x: x + between(-0.2, 0.2), y: groundHeight(x, z) + sc * 0.9 + between(1.0, 1.5), z: z + between(-0.2, 0.2), sc: sc * between(0.28, 0.4), grau: false });
  });
  DEKO.forEach((d) => {
    const q = rng(d.seed * 7 + 5);
    if (d.art === 'blume') pearls(d.x, d.z, 1.1, q);
    else { grass(d.x, d.z, 1.05, q); lichen(d.x + 0.3, d.z + 0.2, 0.9, q); }
  });

  // ================================================================ strewn in the field
  s.scatter(30, 0.4, (x, z) => grass(x, z, between(0.9, 1.4)));
  s.scatter(16, 0.4, (x, z) => pearls(x, z, between(1.0, 1.5)));
  s.scatter(22, 0.3, (x, z) => lichen(x, z, between(0.7, 1.2)), false);
  s.scatter(14, 0.5, (x, z) => slab(x, z, between(0.35, 0.75)), false);
  s.scatter(10, 0.5, (x, z) => pumice(x, z, between(0.18, 0.36), false), false);
  s.scatter(70, 0, (x, z) => pebble(x, z, between(0.05, 0.12)), false);

  // ================================================================ the pond: the fountain out of a grey pumice stone
  const quelle = HAS_POND ? ort() : null;
  s.pondRing(40, (x, z, a, i) => {
    if (quelle && Math.hypot(x - quelle.x, z - quelle.z) < 1.9) return;
    const ox = Math.cos(a), oz = Math.sin(a);
    if (i % 3 === 0) slab(x, z, between(0.3, 0.5));
    else if (i % 3 === 1) pumice(x, z, between(0.18, 0.3), false);
    if (i % 4 === 1) pearls(x + ox * 0.5, z + oz * 0.5, between(0.7, 0.95));
    else if (i % 4 === 3) grass(x + ox * 0.55, z + oz * 0.55, between(0.6, 0.85));
    else lichen(x + ox * 0.35, z + oz * 0.35, between(0.6, 0.9));
  });
  const extra: THREE.Object3D[] = [];
  if (quelle) extra.push(fountain(quelle));

  /** the fountain's place: the pond's far shore, where nothing of the level stands (like Moosmond's waterfall) */
  function ort() {
    const avoid: { x: number; z: number; r: number }[] = [
      ...SPORE_PLANTS.map((p) => ({ x: p.x, z: p.z, r: p.r + 0.6 })), ...STALKS.map(([x, z, sc]) => ({ x, z, r: sc * 0.4 + 0.6 })),
      ...BOULDERS.map(([x, z, sc]) => ({ x, z, r: sc + 0.5 })), ...METEORS.map((m) => ({ x: m.x, z: m.z, r: 1.8 })),
      { x: LANDING.x, z: LANDING.z, r: 2.5 }, ...GROUPS.map((g) => ({ x: g.x, z: g.z, r: 1.5 })),
      ...(HAS_CATERPILLAR ? [{ x: CATERPILLAR.x, z: CATERPILLAR.z, r: 4 }] : []),
    ];
    let best = -Math.PI / 2, score = -Infinity;
    for (let a = -Math.PI + 0.3; a <= -0.3; a += 0.05) {
      const rr = pondRadius(a) + 1.0, x = POND.x + Math.cos(a) * rr, z = POND.z + Math.sin(a) * rr;
      const room = Math.min(...avoid.map((o) => Math.hypot(x - o.x, z - o.z) - o.r), HALF_X - Math.abs(x), HALF_Z - Math.abs(z));
      const sc = Math.min(room, 1.4) - Math.sin(a) * 2;
      if (sc > score) { score = sc; best = a; }
    }
    const d = v(Math.cos(best), 0, Math.sin(best)), rim = pondRadius(best);
    const M = v(POND.x, 0, POND.z).addScaledVector(d, rim * 0.97);
    return { x: M.x, z: M.z, d, M };
  }
  function fountain(o: { x: number; z: number; d: V3; M: V3 }) {
    const { d, M } = o, t = v(-d.z, 0, d.x), q = rng(5151);
    const gy = Math.max(groundHeight(M.x, M.z), -0.45);
    // the big grey pumice stone, a hole on its top where the water springs out
    const h = pumiceGeo(21, 5, 24), sc = 1.0;
    templates.push(h.geo);
    const b = into(M.x, M.z);
    b.add(h.geo, at(M.x, gy + 0.15, M.z, 0, q() * TAU, 0, sc * 1.05, sc * 0.95, sc * 0.9), greyPaint(h), 0.18);
    const mouth = M.clone().setY(gy + 0.15 + sc * 0.95 * 0.88);
    b.add(ball(12, 8), at(mouth.x, mouth.y, mouth.z, 0, 0, 0, 0.24, 0.1, 0.24), (p) => mixCol('#1c1828', '#3a3450', p.y + 0.5), 0.05);
    // two smaller grey stones beside it, lichen, pearls and grass behind
    const side = (k: number, sd: number) => M.clone().addScaledVector(d, k).addScaledVector(t, sd);
    for (const [k, sd, ss] of [[0.5, 1.0, 0.45], [0.4, -1.05, 0.38], [-0.2, 0.85, 0.24]] as const) {
      const p = side(k, sd), hh = PUM_LO[Math.floor(q() * PUM_LO.length)];
      into(p.x, p.z).add(hh.geo, at(p.x, Math.max(groundHeight(p.x, p.z), -0.4) + ss * 0.2, p.z, 0, q() * TAU, 0, ss, ss * 0.75, ss * 0.85), greyPaint(hh), 0.18);
    }
    lichen(side(0.9, 0.6).x, side(0.9, 0.6).z, 1.0, q);
    lichen(side(0.8, -0.7).x, side(0.8, -0.7).z, 0.9, q);
    pearls(side(1.2, 1.1).x, side(1.2, 1.1).z, 1.0, q);
    pearls(side(1.1, -1.2).x, side(1.1, -1.2).z, 0.9, q);
    grass(side(1.6, 0.2).x, side(1.6, 0.2).z, 1.0, q);
    // the jet: up out of the hole and in an arc into the pond, a thinner second jet beside it
    const J = (k: number, hgt: number, sd = 0) => M.clone().addScaledVector(d, -k).addScaledVector(t, sd + k * 0.5).setY(hgt);
    const top = mouth.y;
    const main = [J(-0.02, top - 0.05), J(0.25, top + 0.75), J(0.75, top + 1.35), J(1.35, top + 1.45), J(1.95, top + 0.95), J(2.45, top - 0.1), J(2.75, -0.15)];
    const thin = [J(0.0, top - 0.05, 0.05), J(0.2, top + 0.55, 0.15), J(0.6, top + 0.95, 0.35), J(1.05, top + 0.85, 0.55), J(1.45, top + 0.2, 0.7), J(1.65, -0.15, 0.78)];
    const land = J(2.8, -0.15), land2 = J(1.7, -0.15, 0.8);
    const mesh = fall([{ punkte: main, breite: (k: number) => 0.32 + k * 0.36 }, { punkte: thin, breite: (k: number) => 0.14 + k * 0.16 }],
      [{ x: land.x, y: -0.15, z: land.z, r: 0.62 }, { x: land2.x, y: -0.15, z: land2.z, r: 0.34 }, { x: mouth.x, y: mouth.y + 0.02, z: mouth.z, r: 0.3 }],
      { hell: '#d2f8ff', dunkel: '#38aee0', schaum: '#ffffff', tempo: 2.3 });
    // spray beads hanging round the jet
    const curve = new THREE.CatmullRomCurve3(main);
    for (let i = 0; i < 22; i++) {
      const p = curve.getPointAt(0.15 + q() * 0.8);
      p.addScaledVector(t, (q() - 0.5) * 0.9).addScaledVector(UP, (q() - 0.3) * 0.5).addScaledVector(d, -(q() - 0.3) * 0.4);
      drops.push({ x: p.x, y: p.y, z: p.z, r: i < 3 ? 0.1 + q() * 0.04 : 0.03 + q() * 0.05 });
    }
    // little lightning round the jet
    for (let i = 0; i < 5; i++) {
      const p = curve.getPointAt(0.1 + i * 0.17 + q() * 0.06);
      const dir = t.clone().multiplyScalar(q() < 0.5 ? -1 : 1).addScaledVector(UP, (q() - 0.3) * 1.2).addScaledVector(d, (q() - 0.5) * 0.8).normalize();
      const a = p.clone().addScaledVector(dir, 0.12);
      blitze.push({ a, b: a.clone().addScaledVector(dir, 0.35 + q() * 0.35), w: 0.07, oft: 0.82 });
    }
    glow(J(1.2, 0).x, top + 0.9, J(1.2, 0).z, 0.9, '#a8ecff', 1.3);
    glow(land.x, 0.1, land.z, 0.5, '#c8f6ff', 0.8);
    return mesh;
  }

  // ================================================================ the storm beyond the edge
  // The game camera sees only a few metres past the field before the rising ridge hides the rest: the storm clouds lie over the ridge
  // (following the ground), starting just behind the rock terraces of the edge – their rim, arms and lightning show in play, the eye when
  // the camera pulls back. x, z = the middle, rx / rz = the half widths, art = 0 red … 1 grey.
  const stuerme = [
    { x: HALF_X * 0.2, z: -HALF_Z - 3.1, rx: HALF_X * 0.7, rz: 3.7, art: 0 },
    { x: -HALF_X - 2.7, z: -HALF_Z * 0.35, rx: 3.0, rz: 8.5, art: 0.5 },
    { x: HALF_X + 2.7, z: HALF_Z * 0.2, rx: 2.8, rz: 7.5, art: 0.7 },
  ];
  /** how deep inside a storm a place lies (0 outside … 1 its eye) */
  const sturm = (x: number, z: number) => Math.max(0, ...stuerme.map((st) => 1 - Math.hypot((x - st.x) / st.rx, (z - st.z) / st.rz)));
  /** the cloud's height over the ground at a place k (0 eye … 1 rim) of its disc */
  const wolke = (x: number, z: number, k: number) => groundHeight(x, z) + 0.3 + 0.9 * (1 - k * k);
  for (const st of stuerme) {
    const n = st.art === 0 ? 10 : 5;
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, k = between(0.3, 0.85), x = st.x + Math.cos(a) * st.rx * k, z = st.z + Math.sin(a) * st.rz * k;
      const da = r() * TAU, len = between(1.4, 3.2), x2 = x + Math.cos(da) * len, z2 = z + Math.sin(da) * len;
      const k2 = Math.min(1, Math.hypot((x2 - st.x) / st.rx, (z2 - st.z) / st.rz));
      blitze.push({ a: v(x, wolke(x, z, k) + 0.25, z), b: v(x2, wolke(x2, z2, k2) + 0.25, z2), w: between(0.16, 0.26), oft: 0.86 });
    }
  }

  // ================================================================ the frame beyond the edge
  s.frame((x, z, near, pick) => {
    if (near) {
      if (pick < 0.3) slab(x, z, between(0.3, 0.6));
      else if (pick < 0.62) grass(x, z, between(0.6, 0.9), r, true);
      else if (pick < 0.84) lichen(x, z, between(0.6, 1.0));
      else pearls(x, z, between(0.6, 0.9));
      return;
    }
    // under the clouds only a few low slabs; along the edge layered rock terraces (the lip to the sky)
    if (sturm(x, z) > 0.42) { if (pick < 0.3) slab(x, z, between(0.6, 1.2)); return; }
    const out = Math.max(Math.abs(x) - HALF_X, Math.abs(z) - HALF_Z);
    const lip = out < 3 ? 0.5 : 0.3;
    if (pick < lip) terrace(x, z, between(0.9, 2.0));
    else if (pick < lip + 0.12) pumice(x, z, between(0.5, 1.3), false);
    else if (pick < lip + 0.22) baum(x, z, between(1.8, 3.0), r, { blaetter: 3 + Math.floor(r() * 2), baender: 2, fein: false });
    else if (pick < lip + 0.42) grass(x, z, between(0.8, 1.3));
    else if (pick < lip + 0.54) pearls(x, z, between(0.8, 1.2));
    else slab(x, z, between(0.5, 1.1));
  });
  // giant storm trees beyond the edge, pumice at their feet, a stone floating near each
  s.giants((x, z, sc, seed) => {
    const q = rng(seed + 900);
    baum(x, z, sc * 3.0, q, { blaetter: 6 + Math.floor(q() * 2), baender: 6, fein: true, leuchten: true });
    const a = q() * TAU;
    pumice(x + Math.cos(a) * sc * 1.1, z + Math.sin(a) * sc * 1.1, sc * 0.5, false, q);
    grass(x - Math.cos(a) * sc * 0.9, z - Math.sin(a) * sc * 0.9, sc * 0.8, q);
    schweber.push({ x: x - WIND.x * sc * 1.5, y: groundHeight(x, z) + sc * 2.0 + q(), z: z - WIND.z * sc * 1.5 + 0.8, sc: sc * (0.35 + q() * 0.2), grau: q() < 0.3 });
  });
  // more stones floating over the rim, where the camera sees them
  for (let i = 0; i < 16; i++) {
    const sideX = r() < 0.5;
    const x = sideX ? (r() < 0.5 ? -1 : 1) * between(HALF_X + 0.6, HALF_X + 3.5) : between(-HALF_X, HALF_X);
    const z = sideX ? between(-HALF_Z, HALF_Z * 0.6) : -between(HALF_Z + 0.8, HALF_Z + 4);
    schweber.push({ x, y: groundHeight(x, z) + between(1.5, 3.2), z, sc: between(0.35, 1.0), grau: r() < 0.3 });
  }

  extra.push(luftMesh(schweber));
  extra.push(blitzMesh(blitze));
  extra.push(schweberMesh(schweber));
  extra.push(wimpelMesh(wimpel));
  extra.push(tropfen(drops, '#d6f6ff'));
  const out = s.done(extra, litMaterial({ double: true }));
  for (const g of templates) g.dispose();
  return out;

  // ---------------------------------------------------------------- the meshes with their own materials
  /** the floating stones and the wind creatures in one mesh */
  function schweberMesh(list: typeof schweber) {
    const teile = list.map((st) => {
      const b = new Builder(), q = rng(Math.round(st.x * 13 + st.z * 7 + 3)), h = PUM_LO[Math.floor(q() * PUM_LO.length)];
      b.add(h.geo, at(st.x, st.y, st.z, (q() - 0.5) * 0.3, q() * TAU, (q() - 0.5) * 0.3, st.sc, st.sc * 0.5, st.sc * 0.78), st.grau ? greyPaint(h) : sandPaint(h), 0.12);
      return { geo: b.build(), extra: { aFlug: [st.x, st.y, st.z, 0], aFlug2: [0, hash1(st.x * 3.1 + st.z * 1.7), 0, 0] } };
    });
    const mesh = new THREE.Mesh(kleben([...teile, ...wesen()]), lit(SCHWEBER_VS, 'sr_schweber'));
    mesh.name = 'schweber';
    mesh.frustumCulled = false;
    return mesh;
  }
  /** the stones' shadows on the ground (first) and the storms beyond the edge in one see-through mesh */
  function luftMesh(list: typeof schweber) {
    const pos: number[] = [], uv: number[] = [], luft: number[] = [], idx: number[] = [];
    const RING = 3, SIDE = 16;
    for (const st of list) {
      const g0 = groundHeight(st.x, st.z), hgt = st.y - g0;
      if (hgt > 6) continue;
      // where the sun throws it
      const cx = st.x - (LIGHT.x / LIGHT.y) * hgt, cz = st.z - (LIGHT.z / LIGHT.y) * hgt, rr = st.sc * 1.05;
      const phase = hash1(st.x * 3.1 + st.z * 1.7), k = Math.max(0.12, 0.42 - hgt * 0.06);
      const base = pos.length / 3;
      for (let i = 0; i <= RING; i++) for (let j = 0; j < SIDE; j++) {
        const a = (j / SIDE) * TAU, f = i / RING, x = cx + Math.cos(a) * rr * f, z = cz + Math.sin(a) * rr * 0.8 * f;
        pos.push(x, groundHeight(x, z) + 0.05, z);
        uv.push(Math.cos(a) * f, Math.sin(a) * f); luft.push(1, 0, phase, k);
        if (i === 0) break;
      }
      for (let j = 0; j < SIDE; j++) idx.push(base, base + 1 + ((j + 1) % SIDE), base + 1 + j);
      for (let i = 1; i < RING; i++) for (let j = 0; j < SIDE; j++) {
        const a = base + 1 + (i - 1) * SIDE + j, b2 = base + 1 + (i - 1) * SIDE + ((j + 1) % SIDE), c = a + SIDE, e = b2 + SIDE;
        idx.push(a, b2, c, b2, e, c);
      }
    }
    // the storms: discs laid over the ridge, a dome of cloud over the ground
    const SR = 12, SS = 48;
    for (const st of stuerme) {
      const base = pos.length / 3;
      pos.push(st.x, wolke(st.x, st.z, 0), st.z); uv.push(0, 0); luft.push(0, st.art, 0, 0);
      for (let i = 1; i <= SR; i++) for (let j = 0; j < SS; j++) {
        const a = (j / SS) * TAU, k = i / SR, cx = Math.cos(a) * k, cy = Math.sin(a) * k;
        const x = st.x + cx * st.rx, z = st.z + cy * st.rz;
        pos.push(x, wolke(x, z, k), z); uv.push(cx, -cy); luft.push(0, st.art, 0, 0);
      }
      const ring = (i: number, j: number) => base + 1 + (i - 1) * SS + (j % SS);
      for (let j = 0; j < SS; j++) idx.push(base, ring(1, j), ring(1, j + 1));
      for (let i = 1; i < SR; i++) for (let j = 0; j < SS; j++) idx.push(ring(i, j), ring(i + 1, j), ring(i, j + 1), ring(i, j + 1), ring(i + 1, j), ring(i + 1, j + 1));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('aLuft', new THREE.Float32BufferAttribute(luft, 4));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const mat = new THREE.ShaderMaterial({ uniforms: { uTime: SHARED.uTime }, vertexShader: LUFT_VS, fragmentShader: LUFT_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'sturmwirbel';
    mesh.renderOrder = 1;
    mesh.frustumCulled = false;
    return mesh;
  }
  function wimpelMesh(list: typeof wimpel) {
    const pos: number[] = [], nor: number[] = [], rgb: number[] = [], band: number[] = [], root: number[] = [], idx: number[] = [];
    const SEG = 12;
    const PALS = [['#b81e34', '#e8462c', '#ffb23c'], ['#c42a5a', '#f05a3a', '#ffc85a'], ['#a81c2c', '#d83a2a', '#f88a34']];
    for (const w of list) {
      const d = w.dir.clone().normalize(), across = v(-d.z, 0, d.x).normalize();
      const side0 = across.clone().multiplyScalar(0.8).addScaledVector(UP, 0.6).normalize();
      const pal = PALS[Math.floor(w.ph * 997) % PALS.length];
      const base = pos.length / 3, c = new V3(), sd = new V3(), n = new V3();
      for (let i = 0; i <= SEG; i++) {
        const t = i / SEG;
        c.copy(w.wurzel).addScaledVector(d, w.len * t).addScaledVector(UP, -w.len * 0.16 * t * t).addScaledVector(across, Math.sin(t * Math.PI * 1.3 + w.ph * 6) * w.len * 0.07 * t);
        sd.copy(side0).applyAxisAngle(d, Math.sin(t * 2.4 + w.ph * 5) * 0.7);
        n.crossVectors(d, sd).normalize();
        const wd = w.breit * (1 - t * 0.5);
        const colour = grad3(pal[0], pal[1], pal[2], t * 1.05);
        for (const k of [-0.5, 0, 0.5]) {
          const p = c.clone().addScaledVector(sd, wd * k);
          // a swallow-tail at the end
          if (i === SEG && k === 0) p.addScaledVector(d, -w.breit * 0.9);
          pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); rgb.push(colour.r, colour.g, colour.b);
          band.push(t, w.len, w.ph, w.sway); root.push(w.wurzel.x, w.wurzel.y, w.wurzel.z);
        }
      }
      for (let i = 0; i < SEG; i++) for (let j = 0; j < 2; j++) { const a = base + i * 3 + j, cc = a + 3; idx.push(a, cc, a + 1, a + 1, cc, cc + 1); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
    geo.setAttribute('aBand', new THREE.Float32BufferAttribute(band, 4));
    geo.setAttribute('aWurzel', new THREE.Float32BufferAttribute(root, 3));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, lit(BAND_VS, 'sr_band'));
    mesh.name = 'wimpel';
    mesh.frustumCulled = false;
    return mesh;
  }
  function blitzMesh(list: typeof blitze) {
    const pos: number[] = [], tan: number[] = [], bl: number[] = [], idx: number[] = [];
    list.forEach((bz, bi) => {
      const seed = hash1(bi * 7.3 + 1);
      for (const shape of [0, 1]) {
        const q = rng(bi * 17 + shape * 5 + 3);
        const len = bz.a.distanceTo(bz.b), dir = bz.b.clone().sub(bz.a).normalize();
        const perp = new V3().crossVectors(dir, Math.abs(dir.y) > 0.9 ? v(1, 0, 0) : UP).normalize();
        const perp2 = new V3().crossVectors(dir, perp);
        const N = 7, pts: V3[] = [];
        for (let i = 0; i <= N; i++) {
          const k = i / N, j = i === 0 || i === N ? 0 : (q() - 0.5) * len * 0.28;
          pts.push(bz.a.clone().lerp(bz.b, k).addScaledVector(perp, j).addScaledVector(perp2, j * 0.5));
        }
        const lines = [pts];
        // a fork from the middle
        const f0 = pts[3], fd = dir.clone().addScaledVector(perp, q() < 0.5 ? 0.8 : -0.8).normalize();
        lines.push([f0, f0.clone().addScaledVector(fd, len * 0.2).addScaledVector(perp, len * 0.05), f0.clone().addScaledVector(fd, len * 0.38)]);
        lines.forEach((ln, li) => {
          const base = pos.length / 3, w = bz.w * (li ? 0.6 : 1);
          for (let i = 0; i < ln.length; i++) {
            const tg = (i < ln.length - 1 ? ln[i + 1].clone().sub(ln[i]) : ln[i].clone().sub(ln[i - 1])).normalize();
            for (const x of [-1, 1]) { pos.push(ln[i].x, ln[i].y, ln[i].z); tan.push(tg.x, tg.y, tg.z, bz.oft); bl.push(x, w * (1 - (i / ln.length) * 0.5), seed, shape); }
          }
          for (let i = 0; i < ln.length - 1; i++) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
        });
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aTan', new THREE.Float32BufferAttribute(tan, 4));
    geo.setAttribute('aBlitz', new THREE.Float32BufferAttribute(bl, 4));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: SHARED.uTime, uKern: { value: new THREE.Color('#f4f8ff') }, uHof: { value: new THREE.Color('#8ab4ff') } },
      vertexShader: BLITZ_VS, fragmentShader: BLITZ_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'blitze';
    mesh.renderOrder = 6;
    mesh.frustumCulled = false;
    return mesh;
  }
  /** six little wind creatures: a round cream body with a violet spotted back, big soft fins, two golden ribbon tails, a friendly face */
  function wesen() {
    const q = rng(777);
    const body = new Builder();
    const FIN = leafGeo(6, 4);
    body.add(ball(14, 10), at(0, 0, 0, 0, 0, 0, 0.26, 0.19, 0.21), (p, n) => {
      const back = n.y + (noise3(p.x * 3, p.y * 3, p.z * 3) - 0.5) * 0.5;
      if (back > 0.25) {
        const spot = noise3(p.x * 9 + 2, p.y * 9, p.z * 9) > 0.66;
        return spot ? col('#e2b4ee') : mixCol('#8a58a8', '#b37ccc', back);
      }
      return mixCol('#f4e2d2', '#fff8ee', 0.5 + n.y);
    }, 0.45, 0.06);
    for (const sd of [-1, 1]) {
      body.add(ball(8, 6), at(0.228, 0.05, sd * 0.085, 0, 0, 0, 0.034), '#2a1830', 0.8);
      body.add(ball(6, 4), at(0.255, 0.066, sd * 0.09, 0, 0, 0, 0.012), '#ffffff', 0.5, 1);
      body.add(ball(6, 4), at(0.2, -0.02, sd * 0.13, 0, 0, 0, 0.03, 0.014, 0.03), '#ff9ab4', 0.3, 0.5);
      // a fin to each side, beating (sway slot = how much it beats)
      const m = place(v(-0.02, 0.06, sd * 0.13), v(-0.35, 0.12, sd), UP, 0.42, 0.3, 0.42);
      body.add(FIN, m, (p) => mixCol('#a874cc', '#f6c8f0', p.x * 0.9 + 0.1), 0.35, 0.15, (p) => p.x);
      // a golden ribbon tail
      const tail = stripGeo([v(-0.2, 0.02, sd * 0.04), v(-0.38, 0.04, sd * 0.09), v(-0.6, 0.0, sd * 0.12), v(-0.78, 0.03, sd * 0.1)], 8, (t) => 0.05 * (1 - t * 0.6), () => v(0, 0.3, 1));
      const uv = tail.getAttribute('uv');
      let c = 0;
      body.add(tail, at(0, 0, 0), () => mixCol('#ffd84a', '#ff7a34', uv.getX(Math.min(c++, uv.count - 1))), 0.4, 0.3);
      tail.dispose();
    }
    // a little crest on the head
    body.add(FIN, place(v(0.08, 0.16, 0), v(-1, 0.6, 0), v(0, 0, 1), 0.2, 0.2, 0.16), (p) => mixCol('#c48ad8', '#ffd0f0', p.x), 0.35, 0.15);
    FIN.dispose();
    const one = body.build();
    // where they fly: loose loops over the rim and in front of the storm
    const paths: [number, number, number, number][] = [
      [-HALF_X - 1, -HALF_Z * 0.3, 3, 3], [HALF_X + 1, HALF_Z * 0.25, 3, 3], [HALF_X * 0.25, -HALF_Z - 1.5, 4, 3.4],
      [-HALF_X * 0.5, -HALF_Z - 2, 3, 4], [HALF_X + 0.5, -HALF_Z * 0.6, 2.6, 3.2], [-HALF_X - 0.5, HALF_Z * 0.45, 2.4, 2.8],
    ];
    const teile = paths.map(([x, z, R, lift], i) => {
      let gy = -Infinity;
      for (let a = 0; a < TAU; a += TAU / 8) gy = Math.max(gy, groundHeight(x + Math.cos(a) * R, z + Math.sin(a) * R * 0.62));
      const geo = one.clone();
      return { geo, extra: { aFlug: [x, gy + lift, z, R], aFlug2: [(i % 2 ? -1 : 1) * (0.35 + q() * 0.2), q(), 1.5 + q() * 0.4, 0.3 + q() * 0.3] } };
    });
    one.dispose();
    return teile;
  }
}

export const STURMRIESE: Thema = {
  id: 'sturmriese',
  name: 'Sturmriese',
  boden: {
    malen: MALEN,
    leben: LEBEN,
    farben: {
      grund: '#c8743a',
      himmel: '#a492a8', erde: '#7a4a2c', sonne: '#ffe4bc',
      schatten: '#3c5028',
      nass: '#8a6656',
      algen: ['#c09a34', '#ecc85a'],
      bett: ['#52cce2', '#145e80'],
      krater: '#4a2614', kraterStaub: '#c8884c',
      nacht: '#6e5250',
    },
  },
  wasser: { flach: '#58d6ec', tief: '#156a8e', himmel: ['#b8a0bc', '#ffe8d0'], licht: '#e2fbff', schaum: '#f6ffff', klar: 0.72 },
  gegenstaende,
};
