/** Planet-Thema Kristallgarten (Gespräch 11, Leitbild docs/entwuerfe/planet-4-kristallgarten.jpg): a painted garden of crystal and pearl.
 *
 * - Ground: turquoise that seems to have flowed – bands of teal laid side by side, each its own shade, pale current lines between them that
 *   fade in and out like brush strokes; ragged banks of violet clover and moss with a dark hem toward the flow; fine crystal grit. At run time
 *   light runs along the current lines, the grit glints and little rainbows (light broken by the crystals) come and go on the ground.
 * - Things (on the level's own places, src/game/layout.ts): SPORE_PLANTS → a big crystal flower: faceted pink and lilac petals round a pearl,
 *   broad glossy leaves, crystal stems beside it; STALKS → crystal stems (a green stem forking into crystal buds) with a little cluster;
 *   BOULDERS → broken-open amethyst geodes (slate rock, agate bands of white, lilac and pink, a cavity full of amethyst points, the open face
 *   toward the eye); a map's flowers → small crystal flowers, its bushes → teal ferns. Strewn: violet clover, teal ferns, rose and lilac crystal
 *   clusters, crystal stems, small crystal flowers, moss, violet stones. Beyond the edge: big geodes, leafy bushes, ferns, crystal flowers.
 * - Pond: the mother-of-pearl spring – pale water with a rainbow film that swirls out from where a stream pours from a geode lying on its side at
 *   the far shore (inside the pond's own obstacle – the field stays), bubbles over it, a wreath of violet stones, moss and crystals.
 * - Motion: leaves and ferns sway (the lit material's sway), crystals, petals and pearls in their own material (src/world/themen/kristallgarten.ts
 *   `kristallStoff`) shimmer in thin-film rainbow colours as the eye moves and their facets flash now and then, the pearl film on the pond swirls,
 *   the stream flows and foams, pink sparkles drift.
 * Everything soft and painted (vertex colour gradients, faceted only where it is crystal). The level (places, lanes, collisions, seeds) is untouched. */
import * as THREE from 'three';
import { noise3, rng, TAU } from '../../core/math.ts';
import { along, at, ball, Builder, col, grad3, mixCol, rockGeo, tube } from '../../gfx/builder.ts';
import { litMaterial } from '../../gfx/materials.ts';
import { LIGHT_GLSL, NOISE_GLSL, SHARED } from '../../gfx/shared.ts';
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
const fract = (x: number) => x - Math.floor(x);

// ================================================================ the ground
const MALEN = /* glsl */ `
// the turquoise of the flowing ground, from the deep channels (0) to the pale shallows (1)
vec3 kg_teal(float k) {
  vec3 a = vec3(0.06, 0.27, 0.31), b = vec3(0.10, 0.39, 0.41), c = vec3(0.16, 0.50, 0.49), d = vec3(0.26, 0.60, 0.56);
  k = clamp(k, 0.0, 1.0);
  return k < 0.34 ? mix(a, b, k / 0.34) : k < 0.68 ? mix(b, c, (k - 0.34) / 0.34) : mix(c, d, (k - 0.68) / 0.32);
}
// the distance to a clover trefoil round ctr (leaf radius rr, turned a0)
float kg_klee(vec2 g, vec2 ctr, float rr, float a0) {
  float d = 9.0;
  for (int i = 0; i < 3; i++) {
    float a = a0 + float(i) * 2.0944;
    d = min(d, length(g - ctr - vec2(cos(a), sin(a)) * rr * 0.6) - rr * 0.5);
  }
  return d;
}
void themaBoden(vec2 w, vec2 warp, float big, float mid, float grit, inout vec3 col, inout float h) {
  // the relief is only the small things (the walkable slopes light themselves)
  h = 0.5 + (mid - 0.5) * 0.05;
  // the flow: a slope across the field, meandering slowly; its contour lines run long and side by side (the current lines),
  // between them lie bands of teal, each its own shade
  vec2 q = w * 0.045 + warp * 0.35;
  float fl = dot(w, vec2(0.052, 0.07)) + fbm(q) * 1.5 + fbm(q * 2.3 + 17.0) * 0.1;
  float s = fl * 5.5;
  float band = floor(s), fs = fract(s);
  float bh = hash21(vec2(band, 3.7));
  float tone = fbm(w * 0.16 + warp * 1.2 + 3.0);
  float k = tone * 0.78 + (bh - 0.5) * 0.34 + 0.1 + smoothstep(0.0, 1.0, fs) * 0.08;
  // soft steps: layers of paint, not a smooth gradient
  float st = k * 4.0;
  k = (floor(st) + smoothstep(0.3, 0.7, fract(st))) / 4.0;
  col = kg_teal(k);
  // brush grain along the flow
  col *= 0.95 + (vnoise(w * vec2(2.3, 0.9) + warp * 3.0) - 0.5) * 0.1 + (grit - 0.5) * 0.04;
  // the pale current lines on the band edges: thin, they fade in and out like strokes; a fainter one in the middle of some bands
  float brk = smoothstep(0.25, 0.6, vnoise(w * 0.33 + 8.0));
  float edge = min(fs, 1.0 - fs);
  float ln = 1.0 - smoothstep(0.02 + brk * 0.018, 0.045 + brk * 0.03, edge);
  float ln2 = (1.0 - smoothstep(0.012, 0.035, abs(fs - 0.5))) * step(0.55, bh) * (1.0 - brk);
  col = mix(col, col * vec3(0.84, 0.92, 0.94), (1.0 - smoothstep(0.05, 0.12, edge)) * (1.0 - ln) * 0.2);
  col = mix(col, vec3(0.55, 0.83, 0.77), ln * (0.18 + brk * 0.52));
  col = mix(col, vec3(0.36, 0.68, 0.64), ln2 * 0.35);
  h += ln * 0.035 + (bh - 0.5) * 0.03;
  // fine crystal grit
  vec3 cg = cells(w * 5.0 + 3.0);
  float speck = step(0.94, cg.z) * (1.0 - smoothstep(0.03, 0.07, cg.x));
  col = mix(col, mix(vec3(0.96, 0.80, 0.96), vec3(0.84, 0.95, 1.0), fract(cg.z * 37.0)), speck * 0.8);
  // ragged banks of violet clover and moss, a dark hem toward the flow
  float bn = fbm(w * 0.12 + warp * 1.1 + 40.0) + (fbm(w * 0.9 + 5.0) - 0.5) * 0.2;
  float bank = smoothstep(0.695, 0.72, bn);
  float hem = smoothstep(0.645, 0.695, bn) * (1.0 - bank);
  col = mix(col, col * vec3(0.66, 0.74, 0.84), hem * 0.55);
  if (bank > 0.0) {
    float moss = smoothstep(0.45, 0.62, fbm(w * 0.35 + 70.0));
    vec3 bc = mix(vec3(0.27, 0.21, 0.44), vec3(0.26, 0.38, 0.2), moss) * (0.88 + mid * 0.26);
    float lift = 0.0;
    // two layers of clover, the upper one shifted, so the leaves crowd and overlap
    for (int L = 0; L < 2; L++) {
      vec2 g = w * 1.7 + float(L) * vec2(0.5, 0.37);
      vec2 gi = floor(g) + float(L) * 31.0;
      vec2 ctr = floor(g) + 0.3 + hash22(gi + 1.3) * 0.4;
      float rr = 0.22 + hash21(gi + 2.9) * 0.12;
      float d = kg_klee(g, ctr, rr, hash21(gi + 5.2) * 6.2832);
      float there = step(0.12 + float(L) * 0.25, hash21(gi + 7.7));
      float leaf = (1.0 - smoothstep(-0.015, 0.015, d)) * there;
      float lk = 1.0 - smoothstep(0.0, rr, length(g - ctr));
      vec3 vio = mix(vec3(0.38, 0.27, 0.64), vec3(0.62, 0.49, 0.88), lk);
      vec3 grn = mix(vec3(0.34, 0.53, 0.24), vec3(0.64, 0.78, 0.33), lk);
      float green = mix(step(0.78, hash21(gi + 9.9)), step(0.3, hash21(gi + 9.9)), moss);
      bc = mix(bc, bc * 0.6, (1.0 - smoothstep(0.0, 0.06, d)) * 0.45 * there);
      bc = mix(bc, mix(vio, grn, green), leaf);
      bc = mix(bc, bc * 0.62, (1.0 - smoothstep(0.0, 0.04, abs(d + 0.015))) * 0.45 * there);
      lift = max(lift, leaf);
    }
    col = mix(col, bc, bank);
    h = mix(h, 0.52 + lift * 0.06 + (grit - 0.5) * 0.04, bank);
  }
}`;

const LEBEN = /* glsl */ `
vec3 themaLeben(vec3 c, vec3 albedo, vec3 N, vec3 V, vec2 w, float s, float wild) {
  float lit = (1.0 - s * 0.75) * wild;
  // light runs along the pale current lines (only they are this pale aqua in the painting)
  float ln = smoothstep(0.38, 0.5, albedo.r) * smoothstep(0.68, 0.8, albedo.g) * step(albedo.r, albedo.b + 0.05);
  float run = vnoise(w * 0.35 + vec2(uTime * 0.12, -uTime * 0.09));
  float pulse = smoothstep(0.5, 0.95, sin(dot(w, vec2(0.55, 0.83)) * 1.6 - uTime * 1.1 + run * 7.0) * 0.5 + 0.5);
  c += vec3(0.5, 0.95, 0.86) * ln * (0.08 + pulse * 0.34) * lit;
  // the crystal grit glints, each speck in its own colour
  vec2 g = floor(w * 4.0);
  float hs = hash21(g + 3.1);
  vec2 f = fract(w * 4.0) - 0.5 - (hash22(g) - 0.5) * 0.6;
  float tw = max(0.0, sin(uTime * (1.3 + hs * 2.2) + hs * 50.0));
  float spark = step(0.955, hs) * (1.0 - smoothstep(0.0, 0.08, length(f))) * tw * tw * tw * tw;
  vec3 sc = 0.6 + 0.4 * cos(6.2832 * (hs * 7.0 + vec3(0.0, 0.33, 0.67)));
  c += mix(vec3(1.0), sc, 0.5) * spark * 0.8 * lit;
  // little rainbows on the ground (light broken by the crystals): they come and go
  vec2 rg = floor(w / 4.5);
  float rh = hash21(rg + 77.0);
  if (rh > 0.7) {
    vec2 d = w - (rg + 0.25 + hash22(rg + 5.0) * 0.5) * 4.5;
    vec2 ax = vec2(0.86, -0.51);
    float u = dot(d, ax), vv = dot(d, vec2(-ax.y, ax.x));
    float L = 0.45 + (rh - 0.7) * 2.0;
    float streak = (1.0 - smoothstep(0.55, 1.0, abs(u) / L)) * (1.0 - smoothstep(0.05, 0.12, abs(vv)));
    vec3 rb = 0.5 + 0.5 * cos(6.2832 * (vv * 4.5 + vec3(0.0, 0.33, 0.67)));
    float breathe = smoothstep(0.1, 0.9, 0.5 + 0.5 * sin(uTime * 0.5 + rh * 40.0));
    c += rb * streak * breathe * 0.3 * lit;
  }
  return c;
}`;

// ================================================================ the crystal material: petals, points, pearls (one draw call for all)
const KRISTALL_VS = /* glsl */ `
attribute vec3 color;
attribute vec3 aProp;
uniform float uTime;
varying vec3 vColor, vN, vW, vProp;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  // the same sway as the lit material, so a petal moves with its leaves
  float s = aProp.z;
  w.x += s * (sin(uTime * 1.5 + w.x * 0.9 + w.z * 0.7) * 0.11 + sin(uTime * 3.1 + w.z * 1.9) * 0.025);
  w.z += s * cos(uTime * 1.2 + w.x * 0.6 - w.z * 0.8) * 0.08;
  w.y += s * sin(uTime * 1.9 + w.x + w.z) * 0.03;
  vColor = color; vProp = aProp; vW = w.xyz;
  vN = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const KRISTALL_FS = /* glsl */ `
precision highp float;
${LIGHT_GLSL}
varying vec3 vColor, vN, vW, vProp;
void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vW);
  float nv = clamp(dot(N, V), 0.0, 1.0);
  vec3 c = shade(vColor, N, V, vProp.x, 1.0);
  // light caught inside: a soft glow from within, strongest on the faces turned away (light shining through)
  c += vColor * vProp.y * (0.45 + 0.55 * (1.0 - nv));
  // a thin film of rainbow: the hue turns with the angle, the place and slowly with time (mother-of-pearl)
  float ph = nv * 1.6 + dot(vW, vec3(0.23, 0.31, 0.17)) + uTime * 0.07;
  vec3 rb = 0.55 + 0.45 * cos(6.2832 * (ph + vec3(0.0, 0.33, 0.67)));
  c = mix(c, c * rb * 1.2, 0.12 + pow(1.0 - nv, 2.0) * 0.5);
  // now and then a facet flashes
  vec3 fc = floor(N * 5.0) + floor(vW * 0.8) * 0.37;
  float hs = fract(sin(dot(fc, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  float tw = pow(max(0.0, sin(uTime * (0.9 + hs * 2.1) + hs * 47.0)), 16.0) * step(0.55, hs);
  float sp = pow(max(dot(N, normalize(uLight + V)), 0.0), 28.0);
  c += vec3(1.0, 0.96, 1.0) * (tw * 0.8 + sp * 0.35) * vProp.x;
  gl_FragColor = vec4(c, 1.0);
}`;

function kristallStoff() {
  return new THREE.ShaderMaterial({ uniforms: { ...SHARED }, vertexShader: KRISTALL_VS, fragmentShader: KRISTALL_FS, side: THREE.DoubleSide });
}

// ================================================================ the mother-of-pearl film on the pond
const PERLMUTT_VS = /* glsl */ `
attribute float aQ;
varying vec3 vW;
varying float vQ;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vQ = aQ;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const PERLMUTT_FS = /* glsl */ `
precision highp float;
uniform float uTime;
uniform vec2 uQuell;
varying vec3 vW;
varying float vQ;
${NOISE_GLSL}
void main() {
  vec2 p = vW.xz;
  vec2 d = p - uQuell;
  float r = length(d);
  // rings spreading from where the stream falls in, turning slowly, broken by the water's own drift
  float sw = sin(r * 5.0 - uTime * 1.4 + atan(d.y, d.x) + vnoise(p * 1.3 + uTime * 0.2) * 3.0);
  float film = vnoise(p * 0.9 + vec2(uTime * 0.07, -uTime * 0.05)) + r * 0.3 + sw * 0.1;
  vec3 rb = 0.5 + 0.5 * cos(6.2832 * (film * 1.4 + vec3(0.0, 0.33, 0.67)));
  vec3 V = normalize(cameraPosition - vW);
  float fr = pow(1.0 - clamp(V.y, 0.0, 1.0), 1.5);
  float ring = smoothstep(0.3, 0.95, sw * 0.5 + 0.5);
  float edge = 1.0 - smoothstep(0.82, 1.0, vQ);
  vec3 c = mix(rb, vec3(1.0), 0.2) * (0.035 + ring * 0.08 + fr * 0.05) * edge;
  gl_FragColor = vec4(c, 1.0);
}`;

/** the pearl film over the pond (additive), its rings spreading from `qx, qz` */
function perlmutt(qx: number, qz: number) {
  const pos: number[] = [POND.x, -0.15, POND.z], q: number[] = [0], idx: number[] = [];
  const RINGS = 6, SIDES = 56;
  for (let i = 1; i <= RINGS; i++) for (let j = 0; j < SIDES; j++) {
    const a = (j / SIDES) * TAU, k = i / RINGS, rr = pondRadius(a) * k;
    pos.push(POND.x + Math.cos(a) * rr, -0.15, POND.z + Math.sin(a) * rr);
    q.push(k);
  }
  const ring = (i: number, j: number) => 1 + (i - 1) * SIDES + (j % SIDES);
  for (let j = 0; j < SIDES; j++) idx.push(0, ring(1, j + 1), ring(1, j));
  for (let i = 1; i < RINGS; i++) for (let j = 0; j < SIDES; j++) {
    idx.push(ring(i, j), ring(i, j + 1), ring(i + 1, j), ring(i, j + 1), ring(i + 1, j + 1), ring(i + 1, j));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aQ', new THREE.Float32BufferAttribute(q, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: SHARED.uTime, uQuell: { value: new THREE.Vector2(qx, qz) } },
    vertexShader: PERLMUTT_VS, fragmentShader: PERLMUTT_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = 2;
  mesh.name = 'perlmutt';
  return mesh;
}

// ================================================================ shapes (templates, only copied into the builders, never drawn themselves)
/** a leaf blade along +x (0 … 1), across z (−0.5 … 0.5 at its widest), the middle rib a little raised; `droop` bends it down toward the tip */
function bladeGeo(alongN: number, round: number, droop = 0) {
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= alongN; i++) {
    const x = i / alongN, w = Math.pow(Math.sin(Math.PI * Math.min(1, x * 0.94 + 0.03)), round) * 0.5;
    for (const k of [-1, 0, 1]) pos.push(x, (k === 0 ? 0.08 : -0.02) * Math.sin(Math.PI * x) - droop * x * x, k * w);
  }
  for (let i = 0; i < alongN; i++) for (let j = 0; j < 2; j++) { const a = i * 3 + j, b = a + 3; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** a round leaf in the x/z plane, radius 1, a notch toward +x, domed by `cup` */
function discGeo(notch: number, wide: number, cup: number, sides = 12, rings = 2) {
  const pos: number[] = [0, cup, 0], idx: number[] = [];
  for (let i = 1; i <= rings; i++) for (let j = 0; j < sides; j++) {
    const a = -Math.PI + ((j + 0.5) / sides) * TAU, k = i / rings;
    const r = k * (1 - notch * Math.exp(-((a / wide) ** 2)));
    pos.push(Math.cos(a) * r, cup * (1 - k * k), Math.sin(a) * r);
  }
  const P = (i: number) => new V3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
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
/** flat-shaded triangles from a list of corners (every face its own normal: crystal facets) */
function facetGeo(pos: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
/** a faceted crystal petal along +x (0 … 1), across z (±0.42), a raised ridge down the middle, the tip lifted by `tipUp`; facing up */
function petalGeo(tipUp: number) {
  const pos: number[] = [];
  const tri = (a: number[], b: number[], c: number[]) => {
    const n = new V3().crossVectors(v(b[0] - a[0], b[1] - a[1], b[2] - a[2]), v(c[0] - a[0], c[1] - a[1], c[2] - a[2]));
    pos.push(...a, ...(n.y >= 0 ? b : c), ...(n.y >= 0 ? c : b));
  };
  const B = [0, 0, 0], T = [1, tipUp, 0], M1 = [0.3, 0.1, 0], M2 = [0.64, 0.13 + tipUp * 0.4, 0];
  for (const s of [-1, 1]) {
    const P1 = [0.14, 0.03, 0.17 * s], S = [0.42, 0.085 + tipUp * 0.15, 0.2 * s], P2 = [0.42, 0.04 + tipUp * 0.1, 0.42 * s], P3 = [0.75, 0.05 + tipUp * 0.55, 0.3 * s];
    tri(B, P1, M1); tri(P1, S, M1); tri(P1, P2, S); tri(S, M2, M1); tri(S, P2, M2); tri(P2, P3, M2); tri(P3, T, M2);
  }
  return facetGeo(pos);
}
/** a crystal point: a prism of `sides` (radius 1) from y −0.25 up to 1 − tipH, then a point at y 1 (a little off the axis by `off`) */
function crystalGeo(sides: number, tipH: number, off: number) {
  const pos: number[] = [];
  const body = 1 - tipH, tip = v(off, 1, off * 0.5);
  const ring = (y: number, j: number) => v(Math.cos((j / sides) * TAU), y, Math.sin((j / sides) * TAU));
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, ref: THREE.Vector3) => {
    const n = new V3().crossVectors(b.clone().sub(a), c.clone().sub(a));
    const out = a.clone().add(b).add(c).multiplyScalar(1 / 3).sub(ref);
    const [p, q] = n.dot(out) >= 0 ? [b, c] : [c, b];
    pos.push(a.x, a.y, a.z, p.x, p.y, p.z, q.x, q.y, q.z);
  };
  for (let j = 0; j < sides; j++) {
    const b0 = ring(-0.25, j), b1 = ring(-0.25, j + 1), t0 = ring(body, j), t1 = ring(body, j + 1);
    tri(b0, t0, b1, v(0, (body - 0.25) / 2, 0)); tri(b1, t0, t1, v(0, (body - 0.25) / 2, 0));
    tri(t0, tip, t1, v(0, body - 0.4, 0));
  }
  return facetGeo(pos);
}

/** the plane a geode is broken along (in its own frame): open toward +z and up */
const CUT_N = v(0, 0.55, 0.83).normalize();
const CUT = 0.16;
const CUT_E1 = v(1, 0, 0), CUT_E2 = new V3().crossVectors(CUT_N, CUT_E1).normalize();
interface Geode { geo: THREE.BufferGeometry; k: Float32Array; rim: (a: number) => number }
/** a lumpy stone cut open along CUT_N: the cut face flat, its middle sunk into a bowl (the cavity). `k` per corner: 0–1 across the face
 * (middle → rim), 1.2 just below the rim (the crust), 2 the outside */
function geodeGeo(seed: number, detail: number): Geode {
  const g = rockGeo(seed, detail, 0.26);
  const p = g.getAttribute('position');
  const BINS = 36, rimR = new Array<number>(BINS).fill(0.3);
  const P = new V3(), k = new Float32Array(p.count), face: boolean[] = [];
  const bin = (a: number) => ((Math.round((a / TAU) * BINS) % BINS) + BINS) % BINS;
  for (let i = 0; i < p.count; i++) {
    P.fromBufferAttribute(p, i);
    const d = P.dot(CUT_N);
    face[i] = d > CUT;
    if (face[i]) {
      P.addScaledVector(CUT_N, CUT - d);
      p.setXYZ(i, P.x, P.y, P.z);
      const u = P.dot(CUT_E1), w = P.dot(CUT_E2), b = bin(Math.atan2(w, u));
      rimR[b] = Math.max(rimR[b], Math.hypot(u, w));
    }
    k[i] = face[i] ? 0 : d > CUT - 0.07 ? 1.2 : 2;
  }
  const sm = rimR.map((_, i) => (rimR[(i + BINS - 1) % BINS] + rimR[i] * 2 + rimR[(i + 1) % BINS]) / 4);
  const rim = (a: number) => { const f = ((a / TAU) * BINS % BINS + BINS) % BINS, i = Math.floor(f), t = f - i; return sm[i % BINS] * (1 - t) + sm[(i + 1) % BINS] * t; };
  for (let i = 0; i < p.count; i++) {
    if (!face[i]) continue;
    P.fromBufferAttribute(p, i);
    const u = P.dot(CUT_E1), w = P.dot(CUT_E2), kk = Math.min(1, Math.hypot(u, w) / rim(Math.atan2(w, u)));
    k[i] = kk;
    if (kk < 0.7) { P.addScaledVector(CUT_N, -0.34 * (1 - (kk / 0.7) ** 2)); p.setXYZ(i, P.x, P.y, P.z); }
  }
  g.computeVertexNormals();
  return { geo: g, k, rim };
}

// ================================================================ the things
function gegenstaende() {
  const s = streuen();
  const { r, between, into, glows } = s;
  /** everything of crystal (petals, points, pearls, buds): one builder, one mesh in the crystal material */
  const kb = new Builder();
  const drops: { x: number; y: number; z: number; r: number }[] = [];
  const LEAF = bladeGeo(6, 0.75, 0.4), LEAF_S = bladeGeo(4, 0.8, 0.25), BLADE_S = bladeGeo(3, 0.8);
  const HEART = discGeo(0.32, 0.5, 0.06, 10, 2);
  const PETAL = petalGeo(0.12), PETAL_UP = petalGeo(0.28);
  const CRYS = [crystalGeo(6, 0.3, 0), crystalGeo(6, 0.4, 0.1), crystalGeo(5, 0.28, -0.08)];
  const stones = [rockGeo(1, 1), rockGeo(2, 1), rockGeo(3, 1, 0.4), rockGeo(4, 1)];
  const pebbleG = rockGeo(8, 0, 0.25);
  const GEO_FINE = [geodeGeo(11, 3), geodeGeo(12, 3), geodeGeo(13, 3)], GEO_LO = [geodeGeo(21, 2), geodeGeo(22, 2)];
  const templates = [LEAF, LEAF_S, BLADE_S, HEART, PETAL, PETAL_UP, ...CRYS, ...stones, pebbleG, ...GEO_FINE.map((x) => x.geo), ...GEO_LO.map((x) => x.geo)];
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

  // ---------------------------------------------------------------- crystal
  const TONE = {
    rosa: ['#b8569e', '#e08ed0', '#fcd8f2'],
    lila: ['#7a4cc4', '#b890ec', '#eedcff'],
    amethyst: ['#3a1264', '#7a3cc0', '#c898f0'],
  } as const;
  type Ton = keyof typeof TONE;
  const crystPaint = (t: Ton) => (p: THREE.Vector3, n: THREE.Vector3) => {
    const facet = fract(n.x * 2.31 + n.z * 1.73 + n.y * 0.61);
    return grad3(TONE[t][0], TONE[t][1], TONE[t][2], ((p.y + 0.25) / 1.25) * 0.8 + facet * 0.3 - 0.06);
  };
  const twist = new THREE.Matrix4();
  /** one crystal point from `base` along `dir` (radius, length), into the crystal builder; `m` = a frame it lives in (a geode) */
  function point(base: THREE.Vector3, dir: THREE.Vector3, rad: number, len: number, t: Ton, q: () => number, sway = 0, m?: THREE.Matrix4) {
    const g = CRYS[Math.floor(q() * CRYS.length)];
    let mm = along(base, dir, rad, len, rad).multiply(twist.makeRotationY(q() * TAU));
    if (m) mm = m.clone().multiply(mm);
    kb.add(g, mm, crystPaint(t), 0.8, 0.16, sway);
  }
  /** a pearl (opaque, the crystal material gives it its rainbow) */
  function pearl(p: THREE.Vector3, rad: number, sway = 0) {
    kb.add(ball(14, 10), at(p.x, p.y, p.z, 0, 0, 0, rad), (pp) => mixCol('#e6d8ee', '#fffafd', pp.y * 0.5 + 0.55), 0.95, 0.14, sway);
  }
  /** a cluster of crystal points standing out of the ground round x, z */
  function cluster(x: number, z: number, sc: number, t: Ton, q: () => number = r, glowIt = false) {
    const y = groundHeight(x, z) - 0.03, n = 3 + Math.floor(q() * 4);
    for (let i = 0; i < n; i++) {
      const a = q() * TAU, dd = i === 0 ? 0 : sc * (0.05 + q() * 0.12);
      const lean = i === 0 ? 0.12 : 0.35 + q() * 0.45;
      const dir = v(Math.cos(a) * lean, 1, Math.sin(a) * lean);
      const len = sc * (i === 0 ? 0.42 : 0.18 + q() * 0.2);
      point(v(x + Math.cos(a) * dd, y, z + Math.sin(a) * dd), dir, len * (0.2 + q() * 0.06), len, t, q);
    }
    if (glowIt) glow(x, y + sc * 0.25, z, sc * 0.5, t === 'rosa' ? '#ffc4ee' : '#dcc4ff', sc * 0.8);
  }

  // ---------------------------------------------------------------- leaves, ferns, clover, moss
  const leafPaint = (q: THREE.Vector3) => grad3('#164a34', '#36905a', '#b4dc68', 0.12 + q.x * 0.55 + (Math.abs(q.z) < 0.01 ? 0.22 : 0) - Math.abs(q.z) * 0.3);
  /** broad glossy leaves round x, z (the crystal flower's) */
  function leaves(b: Builder, x: number, z: number, n: number, len: number, q: () => number, lift = 0.95) {
    const y = groundHeight(x, z), turn = q() * TAU;
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU + (q() - 0.5) * 0.6, L = len * (0.8 + q() * 0.4);
      b.add(LEAF, place(v(x, y + 0.02, z), v(Math.cos(a), lift * (0.8 + q() * 0.4), Math.sin(a)), UP, L, L * 0.55, L * 0.26), leafPaint, 0.55, 0, (p) => p.x * 0.4);
    }
  }
  /** one arching fern frond from `base` toward `ang`; `gelb` = the yellow-green ferns, else teal */
  function frond(b: Builder, base: THREE.Vector3, ang: number, len: number, lift: number, gelb: boolean) {
    const d = v(Math.cos(ang), 0, Math.sin(ang)), side = v(-d.z, 0, d.x);
    const pts = [base.clone(), base.clone().addScaledVector(d, len * 0.22).addScaledVector(UP, len * lift * 0.85),
      base.clone().addScaledVector(d, len * 0.6).addScaledVector(UP, len * lift), base.clone().addScaledVector(d, len).addScaledVector(UP, len * lift * 0.5)];
    const curve = new THREE.CatmullRomCurve3(pts);
    const ribG = tube(pts, (t) => len * 0.02 * (1 - t * 0.7), 7, 4);
    b.add(ribG, at(0, 0, 0), (p) => mixCol(gelb ? '#3f6a22' : '#1c5a4c', gelb ? '#8fb83a' : '#56a888', (p.y - base.y) / (len * lift + 0.01)), 0.25, 0, (p) => Math.min(1, p.distanceTo(base) / len) * 0.8);
    ribG.dispose();
    const pairs = 6, P = new V3(), T = new V3();
    const lo = gelb ? '#4f8a2a' : '#1b6a5c', hi = gelb ? '#cfe468' : '#86dcb6';
    for (let i = 0; i <= pairs; i++) {
      const t = 0.14 + (0.84 * i) / pairs;
      curve.getPointAt(t, P); curve.getTangentAt(t, T);
      const L = len * 0.36 * (1 - t * 0.78) * Math.min(1, t / 0.2);
      for (const sg of i === pairs ? [0] : [-1, 1]) {
        const dir = sg === 0 ? T.clone() : side.clone().multiplyScalar(sg * 0.85).addScaledVector(T, 0.55).addScaledVector(UP, 0.1);
        b.add(BLADE_S, place(P, dir, UP, sg === 0 ? L * 0.9 : L, L, L * 0.34), (q) => mixCol(lo, hi, 0.15 + q.x * 0.55 + (Math.abs(q.z) < 0.01 ? 0.2 : 0) + t * 0.15), 0.3, 0, 0.18 + t * 0.7);
      }
    }
  }
  function fern(x: number, z: number, sc: number, q: () => number = r, gelb = false, few = false) {
    const b = into(x, z), y = groundHeight(x, z), n = (few ? 4 : 5) + Math.floor(q() * 3), turn = q() * TAU;
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU + (q() - 0.5) * 0.5;
      frond(b, v(x + Math.cos(a) * 0.06 * sc, y + 0.02, z + Math.sin(a) * 0.06 * sc), a, sc * (0.75 + q() * 0.45), 0.5 + q() * 0.3, gelb);
    }
  }
  /** a crowd of clover: three hearts on a short stem each; violet or green */
  function clover(x: number, z: number, sc: number, q: () => number = r, violet = true) {
    const b = into(x, z), n = 2 + Math.floor(q() * 3);
    const lo = violet ? '#4a2f86' : '#2f7a46', hi = violet ? '#a886e6' : '#8cd070', vein = violet ? 0.2 : 0.25;
    for (let i = 0; i < n; i++) {
      const px = x + (q() - 0.5) * 0.5 * sc, pz = z + (q() - 0.5) * 0.5 * sc, py = groundHeight(px, pz);
      const h = sc * (0.08 + q() * 0.1), lr = sc * (0.08 + q() * 0.04), turn = q() * TAU;
      const st = tube([v(px, py - 0.02, pz), v(px, py + h, pz)], () => sc * 0.011, 2, 4);
      b.add(st, at(0, 0, 0), '#3f7a3a', 0.2, 0, 0.3);
      st.dispose();
      for (let k = 0; k < 3; k++) {
        const a = turn + (k / 3) * TAU, o = v(Math.cos(a), 0, Math.sin(a));
        b.add(HEART, place(v(px, py + h, pz).addScaledVector(o, lr * 0.82), o, UP.clone().addScaledVector(o, -0.35), lr, lr, lr),
          (p) => { const rr = Math.hypot(p.x, p.z); return mixCol(lo, hi, 0.2 + (1 - rr) * 0.5 + (rr > 0.35 && rr < 0.5 ? vein : 0)); }, 0.4, 0, 0.35);
      }
    }
  }
  const mossTone = (p: THREE.Vector3, k: number) => mixCol('#2c4c1e', '#86a43c', k * 0.85 + (noise3(p.x * 14, p.y * 14, p.z * 14) - 0.5) * 0.5);
  function tuft(x: number, z: number, sc: number) {
    const b = into(x, z), n = 3 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const px = x + between(-0.22, 0.22) * sc, pz = z + between(-0.22, 0.22) * sc, rr = sc * between(0.1, 0.22);
      b.add(ball(9, 6), at(px, groundHeight(px, pz) + rr * 0.1, pz, 0, r() * TAU, 0, rr, rr * between(0.45, 0.65), rr), (p) => mossTone(p, 0.3 + p.y * 0.55), 0.1);
    }
  }
  /** a bush of broad yellow-green leaves (the frame's foliage) */
  function bush(x: number, z: number, sc: number, q: () => number = r) {
    const b = into(x, z), y = groundHeight(x, z), n = 7 + Math.floor(q() * 5), turn = q() * TAU;
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU + (q() - 0.5) * 0.7, L = sc * (0.7 + q() * 0.5);
      b.add(LEAF_S, place(v(x, y + 0.02, z), v(Math.cos(a), 0.7 + q() * 0.9, Math.sin(a)), UP, L, L * 0.5, L * 0.42),
        (p) => grad3('#2e5e1e', '#7fb236', '#e2ec84', 0.15 + p.x * 0.6 + (Math.abs(p.z) < 0.01 ? 0.15 : 0)), 0.4, 0, (p) => p.x * 0.45);
    }
  }

  // ---------------------------------------------------------------- stones and geodes
  const slate = (p: THREE.Vector3, n: THREE.Vector3) => grad3('#24223e', '#43426c', '#73739e', n.y * 0.38 + 0.38 + p.y * 0.1 + (noise3(p.x * 3, p.y * 3, p.z * 3) - 0.5) * 0.45);
  /** a violet stone, `moss` 0–1 how much moss sits on it */
  function stone(x: number, z: number, sc: number, moss: number, q: () => number = r) {
    const b = into(x, z), y = groundHeight(x, z), g = stones[Math.floor(q() * stones.length)];
    b.add(g, at(x, y + sc * 0.18, z, (q() - 0.5) * 0.3, q() * TAU, 0, sc, sc * (0.6 + q() * 0.25), sc * (0.8 + q() * 0.25)), (p, n) => {
      const m = n.y * 0.95 + p.y * 0.4 + (noise3(p.x * 2.6 + 9, p.y * 2.6, p.z * 2.6) - 0.5) * 0.9;
      return m > 1.35 - moss * 0.55 ? mossTone(p, 0.3 + (m - 0.8) * 0.6) : slate(p, n);
    }, 0.2);
  }
  function pebble(x: number, z: number, sc: number) {
    const b = into(x, z), y = groundHeight(x, z);
    b.add(pebbleG, at(x, y + sc * 0.2, z, 0, r() * TAU, 0, sc, sc * between(0.5, 0.75), sc * between(0.8, 1.05)), slate, 0.2);
  }
  /** the face of a geode: the crust at the rim, agate bands of white, lilac and pink, the cavity deep violet */
  const geodeFace = (k: number, p: THREE.Vector3) => {
    const kk = k + (noise3(p.x * 5 + 2, p.y * 5, p.z * 5) - 0.5) * 0.08;
    if (kk > 0.93) return mixCol('#56487a', '#9284b8', noise3(p.x * 9, p.y * 9, p.z * 9));
    if (kk > 0.7) {
      const zone = (kk - 0.7) / 0.23, b = Math.sin(zone * 26) * 0.5 + 0.5;
      return zone > 0.58 ? mixCol('#cdbce6', '#fcf8ff', b) : zone > 0.28 ? mixCol('#a684dc', '#e4c4f2', b) : mixCol('#da8ed0', '#f8c8ec', b);
    }
    return grad3('#2a0c52', '#5c249a', '#a06ade', kk / 0.7 + (noise3(p.x * 12, p.y * 12, p.z * 12) - 0.5) * 0.4);
  };
  /** a broken-open geode: `m` its frame (the template's radius 1), `T` its template, `n` amethyst points in the cavity, `moss` on its back */
  function geode(m: THREE.Matrix4, T: Geode, n: number, moss: number, q: () => number, b: Builder) {
    let c = 0;
    b.add(T.geo, m, (p, nn) => {
      const k = T.k[c++];
      if (k <= 1) return geodeFace(k, p);
      if (k < 1.5) return mixCol('#4a3e70', '#8a7cb0', noise3(p.x * 7, p.y * 7, p.z * 7));
      const mm = nn.y * 0.9 + (noise3(p.x * 2.6 + 4, p.y * 2.6, p.z * 2.6) - 0.5) * 0.9;
      return mm > 1.25 - moss * 0.6 ? mossTone(p, 0.3 + (mm - 0.7) * 0.6) : slate(p, nn);
    }, 0.3, () => (T.k[c - 1] < 0.7 ? 0.08 : 0));
    // the amethyst points: out of the bowl's wall toward the open face
    for (let i = 0; i < n; i++) {
      const a = q() * TAU, u = Math.sqrt(q()) * 0.62, rr = u * T.rim(a);
      const depth = 0.34 * (1 - (u / 0.7) ** 2);
      const radial = CUT_E1.clone().multiplyScalar(Math.cos(a)).addScaledVector(CUT_E2, Math.sin(a));
      const base = CUT_N.clone().multiplyScalar(CUT - depth - 0.03).addScaledVector(radial, rr);
      const dir = CUT_N.clone().addScaledVector(radial, -(u / 0.7) * 0.7 + (q() - 0.5) * 0.4).addScaledVector(CUT_E1, (q() - 0.5) * 0.3);
      const len = depth * 0.75 + 0.1 + q() * 0.12;
      point(base, dir, len * (0.26 + q() * 0.08), len, u < 0.3 && q() < 0.45 ? 'lila' : 'amethyst', q, 0, m);
    }
  }
  /** a geode lying on the ground at x, z, its open face turned toward `yaw` (0 = toward the eye) */
  function geodeAt(x: number, z: number, sc: number, yaw: number, q: () => number, fine: boolean, moss = 0.6) {
    const y = groundHeight(x, z), T = (fine ? GEO_FINE : GEO_LO)[Math.floor(q() * (fine ? GEO_FINE.length : GEO_LO.length))];
    const m = at(x, y + sc * 0.22, z, (q() - 0.5) * 0.15, yaw, (q() - 0.5) * 0.15, sc, sc * (0.92 + q() * 0.12), sc);
    geode(m, T, fine ? 34 : 15, moss, q, into(x, z));
  }

  // ---------------------------------------------------------------- crystal flowers and stems
  /** a crystal flower: faceted petals round a pearl on a short stem, broad leaves below; `big` = the level's own plant */
  function flower(x: number, z: number, sc: number, q: () => number, big: boolean) {
    const b = into(x, z), y = groundHeight(x, z), turn = q() * TAU;
    leaves(b, x, z, big ? 7 : 3, sc * (big ? 1.05 : 0.7), q);
    const H = sc * (big ? 0.58 : 0.36), lean = v((q() - 0.5) * 0.2, 1, (q() - 0.5) * 0.2);
    const head = v(x + lean.x * H, y + H, z + lean.z * H);
    const swayAt = (yy: number) => Math.max(0, yy - y) / H * 0.08;
    const st = tube([v(x, y - 0.02, z), v(x + lean.x * H * 0.4, y + H * 0.55, z + lean.z * H * 0.4), head], (t) => sc * (0.035 - t * 0.012), 6, 5);
    b.add(st, at(0, 0, 0), (p) => mixCol('#2e6e3a', '#9ccc56', (p.y - y) / H), 0.35, 0, (p) => swayAt(p.y));
    st.dispose();
    const sw = swayAt(head.y);
    // outer petals open wide, inner ones stand up round the pearl
    const nO = big ? 6 : 5, Lo = sc * (big ? 0.86 : 0.55);
    for (let i = 0; i < nO; i++) {
      const a = turn + (i / nO) * TAU + (q() - 0.5) * 0.25, L = Lo * (0.85 + q() * 0.3), up = 0.5 + q() * 0.3;
      const t: Ton = q() < 0.7 ? 'rosa' : 'lila';
      kb.add(PETAL, place(head, v(Math.cos(a), up, Math.sin(a)), UP, L, L, L * 0.8), petalPaint(t), 0.6, 0.16, sw);
    }
    for (let i = 0; i < 3; i++) {
      const a = turn + 0.5 + (i / 3) * TAU, L = Lo * 0.55;
      kb.add(PETAL_UP, place(head, v(Math.cos(a), 1.5, Math.sin(a)), UP, L, L, L * 0.75), petalPaint('rosa'), 0.6, 0.18, sw);
    }
    const pr = sc * (big ? 0.11 : 0.08);
    pearl(v(head.x, head.y + pr * 0.9, head.z), pr, sw);
    if (big) {
      glow(head.x, head.y + pr, head.z, sc * 0.75, '#f6c0f0', sc * 1.1);
      // a dew drop on one petal
      const a = turn + 0.1, L = Lo * 0.6;
      drops.push({ x: head.x + Math.cos(a) * L, y: head.y + L * 0.55 + 0.03, z: head.z + Math.sin(a) * L, r: sc * 0.1 });
    }
  }
  const petalPaint = (t: Ton) => (p: THREE.Vector3, n: THREE.Vector3) => {
    const facet = fract(n.x * 3.1 + n.z * 2.3 + n.y * 1.7);
    return grad3(TONE[t][0], TONE[t][1], TONE[t][2], 0.08 + p.x * 0.3 + facet * 0.42 + (Math.abs(p.z) < 0.01 ? 0.15 : 0));
  };
  /** a crystal stem: a green stem forking into 2–3 branches, each ending in a crystal bud on two little sepals */
  function stem(x: number, z: number, H: number, q: () => number) {
    const b = into(x, z), y = groundHeight(x, z), turn = q() * TAU;
    const fork = v(x + (q() - 0.5) * 0.06 * H, y + H * 0.55, z + (q() - 0.5) * 0.06 * H);
    const swayAt = (yy: number) => Math.max(0, yy - y) / H * 0.3;
    const paint = (p: THREE.Vector3) => mixCol('#3d7a2e', '#bcd85a', (p.y - y) / H);
    const g0 = tube([v(x, y - 0.02, z), v(x, y + H * 0.3, z), fork], (t) => H * (0.03 - t * 0.008), 5, 5);
    b.add(g0, at(0, 0, 0), paint, 0.35, 0, (p) => swayAt(p.y));
    g0.dispose();
    const n = 2 + (q() < 0.65 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * TAU, out = n === 3 && i === 0 ? 0.02 : 0.2 + q() * 0.06;
      const tip = v(fork.x + Math.cos(a) * H * out, y + H * (0.92 + q() * 0.12) - (i === 0 && n === 3 ? -0.06 * H : 0), fork.z + Math.sin(a) * H * out);
      const mid = v(fork.x + Math.cos(a) * H * out * 0.85, fork.y + H * 0.12, fork.z + Math.sin(a) * H * out * 0.85);
      const g = tube([fork, mid, tip], () => H * 0.018, 5, 4);
      b.add(g, at(0, 0, 0), paint, 0.35, 0, (p) => swayAt(p.y));
      g.dispose();
      const sw = swayAt(tip.y);
      for (const sg of [-1, 1]) {
        const d = v(Math.cos(a + sg * 1.4), 0.9, Math.sin(a + sg * 1.4));
        b.add(BLADE_S, place(tip, d, UP, H * 0.1, H * 0.08, H * 0.05), (qq) => mixCol('#4f8a2e', '#c8e070', qq.x), 0.4, 0, sw);
      }
      const dir = tip.clone().sub(mid).normalize().add(v(0, 1.2, 0));
      point(tip.clone().addScaledVector(UP, -H * 0.01), dir, H * 0.05, H * 0.2, 'rosa', q, sw);
    }
  }

  // ================================================================ the level's own places
  SPORE_PLANTS.forEach((p) => {
    // the big crystal flower, crystal stems at its side, clover at its foot
    const q = rng(p.seed * 13 + 7);
    flower(p.x, p.z, p.s * 1.05, q, true);
    const face = Math.atan2(LANDING.z - p.z, LANDING.x - p.x);
    for (let i = 0; i < 2; i++) {
      const a = face + Math.PI + (i ? 0.9 : -0.9) + (q() - 0.5) * 0.4, dd = p.s * (0.55 + q() * 0.2);
      stem(p.x + Math.cos(a) * dd, p.z + Math.sin(a) * dd, p.s * (0.7 + q() * 0.35), q);
    }
    const ca = face + (q() - 0.5) * 1.2;
    clover(p.x + Math.cos(ca) * p.s * 0.95, p.z + Math.sin(ca) * p.s * 0.95, 1.1, q, true);
    cluster(p.x + Math.cos(ca + 2.2) * p.s * 0.85, p.z + Math.sin(ca + 2.2) * p.s * 0.85, 0.7, 'rosa', q);
  });
  STALKS.forEach(([x, z, sc]) => {
    const q = rng(Math.round(x * 31 + z * 17) + 101);
    stem(x, z, sc * (0.75 + q() * 0.25), q);
    const a = q() * TAU;
    cluster(x + Math.cos(a) * 0.22 * sc, z + Math.sin(a) * 0.22 * sc, sc * 0.55, q() < 0.6 ? 'rosa' : 'lila', q);
    clover(x - Math.cos(a) * 0.25 * sc, z - Math.sin(a) * 0.25 * sc, 0.8, q, true);
  });
  BOULDERS.forEach(([x, z, sc]) => {
    const q = rng(Math.round(x * 17 - z * 29) + 303);
    geodeAt(x, z, sc * 1.05, (q() - 0.5) * 1.6, q, true, 0.3);
    const a = q() * TAU;
    clover(x + Math.cos(a) * sc * 1.05, z + Math.sin(a) * sc * 1.05, 0.9, q, q() < 0.75);
    if (q() < 0.6) cluster(x + Math.cos(a + 2.4) * sc * 1.0, z + Math.sin(a + 2.4) * sc * 1.0, 0.55, 'rosa', q);
  });
  DEKO.forEach((d) => {
    const q = rng(d.seed * 7 + 5);
    if (d.art === 'blume') { flower(d.x, d.z, 0.85, q, false); cluster(d.x + 0.35, d.z + 0.25, 0.5, 'rosa', q); }
    else fern(d.x, d.z, 1.05, q, q() < 0.3);
  });

  // ================================================================ strewn in the field
  s.scatter(48, 0.3, (x, z) => clover(x, z, between(0.8, 1.25), r, r() < 0.72));
  s.scatter(16, 0.5, (x, z) => fern(x, z, between(0.6, 0.95), r, r() < 0.3));
  s.scatter(20, 0.35, (x, z) => cluster(x, z, between(0.45, 0.85), r() < 0.6 ? 'rosa' : 'lila', r, r() < 0.3));
  s.scatter(10, 0.35, (x, z) => stem(x, z, between(0.55, 0.85), r));
  s.scatter(7, 0.5, (x, z) => flower(x, z, between(0.6, 0.85), r, false));
  s.scatter(14, 0.3, (x, z) => tuft(x, z, between(0.8, 1.3)), false);
  s.scatter(12, 0.45, (x, z) => stone(x, z, between(0.2, 0.4), r() < 0.5 ? 0.8 : 0.2), false);
  s.scatter(50, 0, (x, z) => pebble(x, z, between(0.05, 0.11)), false);

  // ================================================================ the pond: a wreath of violet stones, moss and crystals, the pearl spring
  s.pondRing(40, (x, z, a, i) => {
    const b = into(x, z), y = groundHeight(x, z), sc = between(0.18, 0.32);
    b.add(ball(12, 8), at(x, y + sc * 0.2, z, 0, r() * TAU, 0, sc, sc * between(0.55, 0.7), sc * between(0.8, 1.0)), (p, n) => {
      const m = n.y + (noise3(p.x * 2.2 + 5, p.y * 2.2, p.z * 2.2) - 0.5) * 0.9;
      return m > 1.15 ? mossTone(p, 0.35 + p.y * 0.3) : slate(p, n);
    }, 0.35);
    const ox = Math.cos(a), oz = Math.sin(a);
    if (i % 2 === 0) tuft(x + ox * 0.3, z + oz * 0.3, between(0.5, 0.8));
    if (i % 5 === 1) cluster(x + ox * 0.5, z + oz * 0.5, between(0.4, 0.6), 'rosa');
    else if (i % 4 === 3) clover(x + ox * 0.5, z + oz * 0.5, 0.9, r, i % 3 !== 0);
  });
  const extra: THREE.Object3D[] = [];
  if (HAS_POND) {
    const q = quelle();
    extra.push(q.mesh, perlmutt(q.x, q.z));
  }

  /** the pearl spring: a geode lying on its side at the pond's far shore pours a silver stream into the water (where nothing of the level stands) */
  function quelle() {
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
    const at2 = (k: number, side: number) => M.clone().addScaledVector(d, k).addScaledVector(t, side);
    const q = rng(4243);
    // the geode: on its side, its open face toward the pond and a little down
    const S = 1.25, C = at2(1.5, 0).setY(1.45);
    const nW = d.clone().negate().addScaledVector(UP, -0.18).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(CUT_N, nW);
    // turn it round its open face so its long side lies level
    quat.premultiply(new THREE.Quaternion().setFromAxisAngle(nW, q() * 0.4));
    const m = new THREE.Matrix4().compose(C, quat, v(S, S * 0.9, S));
    geode(m, GEO_FINE[0], 40, 0, q, into(C.x, C.z));
    // its bed: violet stones under and beside it, moss, crystals, ferns behind
    const gy = (p: THREE.Vector3) => groundHeight(p.x, p.z);
    for (const [k, side, sc, tall] of [[2.05, 0, 0.9, 1.35], [1.55, 1.05, 0.62, 1.1], [1.5, -1.1, 0.65, 1.05], [2.3, 1.1, 0.6, 0.9], [0.95, 1.5, 0.42, 0.7], [0.9, -1.55, 0.4, 0.7]] as const) {
      const p = at2(k, side), g = stones[Math.floor(q() * stones.length)];
      into(p.x, p.z).add(g, at(p.x, Math.max(gy(p), -0.3) + sc * 0.25 * tall, p.z, 0, q() * TAU, 0, sc, sc * tall, sc), (pp, n) => {
        const mm = n.y * 0.95 + pp.y * 0.4 + (noise3(pp.x * 2.6, pp.y * 2.6, pp.z * 2.6) - 0.5) * 0.8;
        return mm > 1.55 ? mossTone(pp, 0.3 + (mm - 0.8) * 0.6) : slate(pp, n);
      }, 0.25);
    }
    cluster(at2(0.75, 1.9).x, at2(0.75, 1.9).z, 0.75, 'rosa', q, true);
    cluster(at2(0.7, -1.95).x, at2(0.7, -1.95).z, 0.6, 'rosa', q);
    cluster(at2(2.2, -0.9).x, at2(2.2, -0.9).z, 0.8, 'lila', q);
    fern(at2(2.4, 0.4).x, at2(2.4, 0.4).z, 1.0, q, false);
    tuft(at2(1.0, 1.5).x, at2(1.0, 1.5).z, 0.8);
    // the stream: from inside the cavity over its lower lip, out and down into the pond
    const nS = nW.clone().multiplyScalar(S);
    const down = UP.clone().negate().addScaledVector(nW, nW.y).normalize();
    const start = C.clone().addScaledVector(nS, CUT - 0.2).addScaledVector(down, 0.25 * S);
    const lip = C.clone().addScaledVector(nS, CUT + 0.03).addScaledVector(down, 0.38 * S);
    const out = lip.clone().addScaledVector(d, -0.38).addScaledVector(UP, -0.08);
    const land = lip.clone().addScaledVector(d, -0.95).setY(-0.17);
    const fallMid = out.clone().lerp(land, 0.55).addScaledVector(d, -0.08);
    const band = { punkte: [start, lip, out, fallMid, land], breite: (k: number) => 0.42 + k * 0.26 };
    const foam = [{ x: land.x, y: -0.15, z: land.z, r: 0.7 }];
    const mesh = fall([band], foam, { hell: '#ffffff', dunkel: '#b4c4ee', schaum: '#fbf6ff', tempo: 1.4, glow: 0.15 });
    glow(land.x, 0.1, land.z, 0.7, '#ecdcff', 1.0);
    glow(C.x + nW.x * 0.3, C.y, C.z + nW.z * 0.3, 0.7, '#d8a8ff', 0.6);
    // bubbles rising round the stream
    for (let i = 0; i < 9; i++) {
      const k = q();
      const p = lip.clone().lerp(land, k).addScaledVector(t, (q() - 0.5) * 1.2).addScaledVector(d, -q() * 0.4);
      p.y = Math.max(p.y, -0.05) + 0.15 + q() * 0.7;
      drops.push({ x: p.x, y: p.y, z: p.z, r: 0.03 + q() * 0.045 });
    }
    return { mesh, x: land.x, z: land.z };
  }

  // ================================================================ the frame beyond the edge
  s.frame((x, z, near, pick) => {
    if (near) {
      if (pick < 0.35) stone(x, z, between(0.3, 0.6), 0.7);
      else if (pick < 0.65) clover(x, z, between(0.9, 1.3), r, r() < 0.7);
      else if (pick < 0.82) cluster(x, z, between(0.5, 0.8), r() < 0.6 ? 'rosa' : 'lila');
      else fern(x, z, between(0.6, 0.9), r, r() < 0.4);
      return;
    }
    if (pick < 0.2) geodeAt(x, z, between(0.7, 1.6), Math.atan2(-x, HALF_Z + 6 - z) + between(-0.5, 0.5), r, false, 0.8);
    else if (pick < 0.38) stone(x, z, between(0.5, 1.3), 0.9);
    else if (pick < 0.54) fern(x, z, between(1.0, 1.6), r, r() < 0.4, true);
    else if (pick < 0.68) bush(x, z, between(0.9, 1.5));
    else if (pick < 0.78) cluster(x, z, between(0.8, 1.5), r() < 0.5 ? 'rosa' : 'lila', r, r() < 0.25);
    else if (pick < 0.86) stem(x, z, between(0.8, 1.4), r);
    else if (pick < 0.92) flower(x, z, between(0.9, 1.4), r, false);
    else clover(x, z, between(1.0, 1.5), r, true);
  });
  // giant crystal flowers beyond the edge, a geode and leafy bushes at their feet
  s.giants((x, z, sc, seed) => {
    const q = rng(seed + 900), face = Math.atan2(-z, -x);
    flower(x, z, sc * 1.6, q, true);
    stem(x + Math.cos(face + 1.3) * 0.9, z + Math.sin(face + 1.3) * 0.9, sc * 1.1, q);
    geodeAt(x + Math.cos(face - 1.4) * 1.5 * sc, z + Math.sin(face - 1.4) * 1.5 * sc, sc * 0.9, Math.atan2(-x, HALF_Z + 6 - z), q, false, 0.8);
    bush(x - Math.cos(face) * 1.0, z - Math.sin(face) * 1.0, sc * 0.9, q);
  });

  // ================================================================ the crystal mesh, bubbles and drops, sparkles
  const crystals = new THREE.Mesh(kb.build(), kristallStoff());
  crystals.name = 'kristalle';
  crystals.matrixAutoUpdate = false;
  crystals.layers.enable(2);
  extra.push(crystals);
  extra.push(tropfen(drops, '#efe6ff'));
  extra.push(schwebeLichter(64, { x0: -HALF_X - 2, x1: HALF_X + 2, z0: -HALF_Z - 2, z1: HALF_Z + 2, y0: 0.3, y1: 2.4 }, '#ffd6f6', 0.075, 0.85, 17));
  const outp = s.done(extra, litMaterial({ double: true }));
  for (const g of templates) g.dispose();
  return outp;
}

export const KRISTALLGARTEN: Thema = {
  id: 'kristallgarten',
  name: 'Kristallgarten',
  boden: {
    malen: MALEN,
    leben: LEBEN,
    farben: {
      grund: '#2a8a86',
      himmel: '#7c88a0', erde: '#62547a', sonne: '#fff0e0',
      schatten: '#4a4224',
      nass: '#8890b4',
      algen: ['#4a8a5a', '#b48ee0'],
      bett: ['#3c9ea6', '#24306a'],
      krater: '#2a1a40', kraterStaub: '#b494d0',
      nacht: '#5c5c84',
    },
  },
  wasser: { flach: '#78ccc8', tief: '#5258a0', himmel: ['#b49ae0', '#f4eaff'], licht: '#e8dcff', schaum: '#ece2ff', klar: 0.6 },
  gegenstaende,
};
